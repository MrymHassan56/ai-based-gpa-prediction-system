import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import * as XLSX from 'xlsx';
import { getDb, hashPassword, verifyPassword, hashOtp } from './database/db.ts';
import {
  loadTrainedArtifact,
  predictWithModel,
  retrainOnRows,
  AcademicInput,
} from './backend/ml_service.ts';

const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionUser {
  user_id: number;
  email: string;
  role: 'Student' | 'Advisor' | 'Admin';
  full_name: string;
  exp: number;
}

interface AuthedRequest extends Request {
  user?: SessionUser;
}

function signToken(payload: Omit<SessionUser, 'exp'>): string {
  const full: SessionUser = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionUser;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include at least one special character.';
  return null;
}

function getRiskThresholds(): { lowMin: number; mediumMin: number } {
  const db = getDb();
  const rows = db
    .prepare(`SELECT config_key, config_value FROM system_config WHERE config_key IN ('risk_low_min_gpa', 'risk_medium_min_gpa')`)
    .all() as Array<{ config_key: string; config_value: string }>;
  let lowMin = 3.0;
  let mediumMin = 2.3;
  for (const r of rows) {
    if (r.config_key === 'risk_low_min_gpa') lowMin = Number(r.config_value) || 3.0;
    if (r.config_key === 'risk_medium_min_gpa') mediumMin = Number(r.config_value) || 2.3;
  }
  return { lowMin, mediumMin };
}

function logSystemAction(adminId: number | null, actorRole: string, action: string, details?: string) {
  const db = getDb();
  db.prepare(`INSERT INTO system_logs (admin_id, actor_role, action_performed, details) VALUES (?, ?, ?, ?)`).run(
    adminId,
    actorRole,
    action,
    details || null
  );
}

// Simple in-memory rate limiter per IP + path bucket
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxReqs: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const cur = rateBuckets.get(key);
    if (!cur || cur.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (cur.count >= maxReqs) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    cur.count += 1;
    return next();
  };
}

function requireAuth(allowedRoles?: Array<'Student' | 'Advisor' | 'Admin'>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const token = authHeader.slice(7).trim();
    const session = verifyToken(token);
    if (!session) {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }
    const db = getDb();
    const dbUser = db
      .prepare(`SELECT user_id, account_status, role, full_name, email FROM users WHERE user_id = ?`)
      .get(session.user_id) as { user_id: number; account_status: string; role: 'Student' | 'Advisor' | 'Admin'; full_name: string; email: string } | undefined;

    if (!dbUser || dbUser.account_status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Account is not active.' });
    }
    if (allowedRoles && !allowedRoles.includes(dbUser.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient permissions for this role.' });
    }
    req.user = {
      user_id: dbUser.user_id,
      email: dbUser.email,
      role: dbUser.role,
      full_name: dbUser.full_name,
      exp: session.exp,
    };
    return next();
  };
}

async function startServer() {
  const db = getDb();
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Ensure /api/health works immediately
  app.get('/api/health', (_req, res) => {
    const artifact = loadTrainedArtifact();
    res.json({
      status: 'ok',
      model_version: artifact.version,
      best_model: artifact.best_model_name,
      accuracy_pct: artifact.best_metrics.accuracy_pct,
    });
  });

  // Public overview: model benchmark metrics + anonymous 3D cohort preview (no PII)
  app.get('/api/public/overview', (_req, res) => {
    const artifact = loadTrainedArtifact();
    const thresholds = getRiskThresholds();
    const cohort = db
      .prepare(
        `SELECT u.student_code, u.department, u.semester, a.previous_gpa, a.attendance, a.study_hours_week, a.quiz_scores, a.assignment_scores, p.predicted_gpa, p.risk_level
         FROM users u
         JOIN academic_records a ON u.user_id = a.student_id
         JOIN prediction_logs p ON a.record_id = p.record_id
         WHERE u.role = 'Student'
         ORDER BY p.prediction_id DESC
         LIMIT 24`
      )
      .all();

    const adminCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND account_status = 'ACTIVE'`).get() as { cnt: number }).cnt;

    res.json({
      model: {
        version: artifact.version,
        trained_at: artifact.trained_at,
        total_records: artifact.total_records,
        train_records: artifact.train_records,
        test_records: artifact.test_records,
        best_model_id: artifact.best_model_id,
        best_model_name: artifact.best_model_name,
        best_metrics: artifact.best_metrics,
        meets_accuracy_target: artifact.meets_accuracy_target,
        models_comparison: artifact.models_comparison,
        feature_importance: artifact.feature_importance,
      },
      thresholds,
      cohort_preview: cohort,
      admin_claimed: adminCount > 0 || Boolean(process.env.ADMIN_PASSCODE),
      has_env_admin_passcode: Boolean(process.env.ADMIN_PASSCODE),
    });
  });

  // Public stateless simulator prediction (for landing interactive demo before login, never writes to DB)
  app.post('/api/public/simulate', rateLimit(60, 60_000), (req, res) => {
    try {
      const body = req.body as Partial<AcademicInput> & { model_id?: string };
      const input: AcademicInput = {
        previous_gpa: Number(body.previous_gpa ?? 3.2),
        attendance: Number(body.attendance ?? 88),
        study_hours_week: Number(body.study_hours_week ?? 16),
        quiz_scores: Number(body.quiz_scores ?? 82),
        assignment_scores: Number(body.assignment_scores ?? 85),
        midterm_marks: Number(body.midterm_marks ?? 80),
        tutoring: body.tutoring ? 1 : 0,
        extracurricular: body.extracurricular ? 1 : 0,
      };
      const result = predictWithModel(input, body.model_id, getRiskThresholds());
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --------------------------------------------------------------------------
  // MODULE 1: AUTHENTICATION, OTP VERIFICATION, PROFILE & ADMIN CLAIM
  // --------------------------------------------------------------------------

  app.get('/api/auth/admin-status', (_req, res) => {
    const adminCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND account_status = 'ACTIVE'`).get() as { cnt: number }).cnt;
    res.json({
      admin_claimed: adminCount > 0,
      has_env_passcode: Boolean(process.env.ADMIN_PASSCODE),
    });
  });

  // First-Run Admin Claim (only allowed once when no Admin exists & ADMIN_PASSCODE unset)
  app.post('/api/auth/claim-admin', rateLimit(10, 60_000), (req, res) => {
    const adminCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND account_status = 'ACTIVE'`).get() as { cnt: number }).cnt;
    if (adminCount > 0) {
      return res.status(409).json({ error: 'Administrator workspace is already claimed. Please sign in.' });
    }
    const { full_name, email, password, department } = req.body as {
      full_name?: string;
      email?: string;
      password?: string;
      department?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (full_name || '').trim();
    if (!cleanName || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Valid administrator name and institutional email are required.' });
    }
    const pwErr = validatePasswordStrength(password || '');
    if (pwErr) return res.status(400).json({ error: pwErr });

    const existing = db.prepare(`SELECT user_id FROM users WHERE email = ?`).get(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'This email is already registered.' });
    }

    const pwHash = hashPassword(password!);
    const info = db
      .prepare(
        `INSERT INTO users (full_name, username, email, department, password_hash, role, account_status)
         VALUES (?, ?, ?, ?, ?, 'Admin', 'ACTIVE')`
      )
      .run(cleanName, cleanEmail.split('@')[0], cleanEmail, department || 'Computer Science', pwHash);

    const adminId = Number(info.lastInsertRowid);
    logSystemAction(adminId, 'Admin', 'Administrator Workspace Claimed', `Initial Admin account created for ${cleanEmail}`);

    const token = signToken({ user_id: adminId, email: cleanEmail, role: 'Admin', full_name: cleanName });
    const user = db
      .prepare(`SELECT user_id, student_code, full_name, username, email, phone, address, department, semester, role, account_status, created_at FROM users WHERE user_id = ?`)
      .get(adminId);

    return res.status(201).json({ token, user });
  });

  // Optional env ADMIN_PASSCODE sign-in when configured in Secrets
  app.post('/api/auth/admin-passcode', rateLimit(10, 60_000), (req, res) => {
    const envCode = process.env.ADMIN_PASSCODE;
    if (!envCode) {
      return res.status(400).json({ error: 'ADMIN_PASSCODE is not configured on the server.' });
    }
    const { passcode, email } = req.body as { passcode?: string; email?: string };
    if (!passcode || passcode.length !== envCode.length || !crypto.timingSafeEqual(Buffer.from(passcode), Buffer.from(envCode))) {
      return res.status(401).json({ error: 'Invalid administrator passcode.' });
    }
    const cleanEmail = (email || 'admin@comsats.edu.pk').trim().toLowerCase();
    let admin = db.prepare(`SELECT * FROM users WHERE role = 'Admin' AND email = ?`).get(cleanEmail) as Record<string, unknown> | undefined;
    if (!admin) {
      const info = db
        .prepare(
          `INSERT INTO users (full_name, username, email, department, password_hash, role, account_status)
           VALUES ('System Administrator', 'sysadmin', ?, 'Computer Science', '!ENV_PASSCODE_AUTH', 'Admin', 'ACTIVE')`
        )
        .run(cleanEmail);
      admin = db.prepare(`SELECT * FROM users WHERE user_id = ?`).get(info.lastInsertRowid) as Record<string, unknown>;
    }
    const token = signToken({
      user_id: Number(admin.user_id),
      email: String(admin.email),
      role: 'Admin',
      full_name: String(admin.full_name),
    });
    const { password_hash: _pw, ...safeUser } = admin;
    res.json({ token, user: safeUser });
  });

  // FR-1.1 User Registration (Student or Academic Advisor)
  app.post('/api/auth/register', rateLimit(15, 60_000), (req, res) => {
    const { full_name, username, email, password, phone, address, department, semester, role } = req.body as Record<string, string>;
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (full_name || '').trim();
    const cleanRole = role === 'Advisor' ? 'Advisor' : 'Student';

    if (!cleanName || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Full name and a valid institutional email address are required.' });
    }
    const pwErr = validatePasswordStrength(password || '');
    if (pwErr) return res.status(400).json({ error: pwErr });

    const existing = db.prepare(`SELECT user_id, account_status FROM users WHERE email = ?`).get(cleanEmail) as
      | { user_id: number; account_status: string }
      | undefined;

    if (existing) {
      if (existing.account_status === 'BANNED') {
        return res.status(403).json({ error: 'This email is banned and cannot be re-registered (FR-1.5).' });
      }
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const pwHash = hashPassword(password);
    const studentCode = cleanRole === 'Student' ? `S-${21000 + Math.floor(Math.random() * 8999)}` : null;

    // Assign to an active advisor if available
    const activeAdvisor = db.prepare(`SELECT user_id FROM users WHERE role = 'Advisor' AND account_status = 'ACTIVE' LIMIT 1`).get() as
      | { user_id: number }
      | undefined;

    const info = db
      .prepare(
        `INSERT INTO users (student_code, full_name, username, email, phone, address, department, semester, password_hash, role, account_status, assigned_advisor_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OTP_PENDING', ?)`
      )
      .run(
        studentCode,
        cleanName,
        username?.trim() || cleanEmail.split('@')[0],
        cleanEmail,
        phone?.trim() || null,
        address?.trim() || null,
        department || 'Computer Science',
        semester || 'Fall 2026',
        pwHash,
        cleanRole,
        cleanRole === 'Student' && activeAdvisor ? activeAdvisor.user_id : null
      );

    const userId = Number(info.lastInsertRowid);
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString(); // BR-2: 5 min expiry

    db.prepare(
      `INSERT INTO otp_verifications (user_id, email, otp_code_hash, otp_preview_code, purpose, expires_at)
       VALUES (?, ?, ?, ?, 'REGISTRATION', ?)`
    ).run(userId, cleanEmail, hashOtp(otpCode), otpCode, expiresAt);

    logSystemAction(userId, cleanRole, 'User Registered (OTP Pending)', `Registration submitted for ${cleanEmail}`);

    const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
    res.status(201).json({
      message: 'Registration recorded. Please enter the 6-digit OTP sent to your email within 5 minutes.',
      email: cleanEmail,
      expires_at: expiresAt,
      delivery_mode: smtpConfigured ? 'smtp' : 'sandbox_inbox',
      sandbox_otp: smtpConfigured ? undefined : otpCode,
    });
  });

  // FR-1.2 Verify OTP (5-minute window, max 5 attempts, single-use)
  app.post('/api/auth/verify-otp', rateLimit(20, 60_000), (req, res) => {
    const { email, otp } = req.body as { email?: string; otp?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanOtp = (otp || '').trim();

    if (!cleanEmail || !cleanOtp) {
      return res.status(400).json({ error: 'Email and 6-digit OTP code are required.' });
    }

    const otpRow = db
      .prepare(
        `SELECT * FROM otp_verifications
         WHERE email = ? AND consumed = 0
         ORDER BY otp_id DESC LIMIT 1`
      )
      .get(cleanEmail) as
      | {
          otp_id: number;
          user_id: number;
          otp_code_hash: string;
          purpose: string;
          attempts: number;
          expires_at: string;
        }
      | undefined;

    if (!otpRow) {
      return res.status(404).json({ error: 'No active OTP found for this email. Please request a new OTP.' });
    }
    if (otpRow.attempts >= 5) {
      return res.status(429).json({ error: 'Maximum OTP attempts (5) exceeded. Please resend a new OTP.' });
    }
    if (new Date(otpRow.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'OTP has expired (5-minute limit). Please click Resend OTP.' });
    }

    if (hashOtp(cleanOtp) !== otpRow.otp_code_hash) {
      const nextAttempts = otpRow.attempts + 1;
      db.prepare(`UPDATE otp_verifications SET attempts = ? WHERE otp_id = ?`).run(nextAttempts, otpRow.otp_id);
      return res.status(400).json({
        error: `Invalid OTP code. ${Math.max(0, 5 - nextAttempts)} attempts remaining.`,
        remaining_attempts: Math.max(0, 5 - nextAttempts),
      });
    }

    db.prepare(`UPDATE otp_verifications SET consumed = 1 WHERE otp_id = ?`).run(otpRow.otp_id);

    if (otpRow.purpose === 'REGISTRATION') {
      // SDD Table 3.2: After OTP verification, state transitions to PENDING_ADMIN_VERIFICATION
      // (If no Admin exists yet, keep PENDING_ADMIN_VERIFICATION so first Admin can approve, or auto-note)
      db.prepare(`UPDATE users SET account_status = 'PENDING_ADMIN_VERIFICATION', updated_at = datetime('now') WHERE user_id = ?`).run(
        otpRow.user_id
      );
      logSystemAction(otpRow.user_id, 'User', 'OTP Verified', `${cleanEmail} transitioned to PENDING_ADMIN_VERIFICATION`);
      return res.json({
        message: 'OTP verified. Your account is pending Admin verification.',
        status: 'PENDING_ADMIN_VERIFICATION',
      });
    }

    return res.json({ message: 'OTP verified successfully.', status: 'VERIFIED' });
  });

  // Resend OTP (BR-4: max 3 attempts per hour, invalidates previous OTPs)
  app.post('/api/auth/resend-otp', rateLimit(10, 60_000), (req, res) => {
    const { email } = req.body as { email?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const user = db.prepare(`SELECT user_id, account_status FROM users WHERE email = ?`).get(cleanEmail) as
      | { user_id: number; account_status: string }
      | undefined;

    if (!user) return res.status(404).json({ error: 'No account found with this email.' });

    const recentCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM otp_verifications
           WHERE email = ? AND created_at >= datetime('now', '-1 hour')`
        )
        .get(cleanEmail) as { cnt: number }
    ).cnt;

    if (recentCount >= 4) {
      return res.status(429).json({ error: 'OTP resend limit reached (3 resends per hour).' });
    }

    db.prepare(`UPDATE otp_verifications SET consumed = 1 WHERE email = ? AND consumed = 0`).run(cleanEmail);

    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    db.prepare(
      `INSERT INTO otp_verifications (user_id, email, otp_code_hash, otp_preview_code, purpose, resend_count, expires_at)
       VALUES (?, ?, ?, ?, 'REGISTRATION', ?, ?)`
    ).run(user.user_id, cleanEmail, hashOtp(otpCode), otpCode, recentCount, expiresAt);

    const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
    res.json({
      message: 'A new 6-digit OTP has been issued (valid for 5 minutes).',
      expires_at: expiresAt,
      sandbox_otp: smtpConfigured ? undefined : otpCode,
    });
  });

  // FR-1.3 User Login
  app.post('/api/auth/login', rateLimit(20, 60_000), (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(cleanEmail) as Record<string, unknown> | undefined;
    if (!user || !verifyPassword(password, String(user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const status = String(user.account_status);
    if (status === 'OTP_PENDING') {
      return res.status(403).json({
        error: 'Email OTP verification is incomplete. Please verify your OTP first.',
        requires_otp: true,
        email: cleanEmail,
      });
    }
    if (status === 'PENDING_ADMIN_VERIFICATION') {
      return res.status(403).json({
        error: 'Your account is pending Administrator approval.',
        status,
      });
    }
    if (status !== 'ACTIVE') {
      return res.status(403).json({
        error: `Access denied. Account status is ${status}.`,
        status,
      });
    }

    const token = signToken({
      user_id: Number(user.user_id),
      email: String(user.email),
      role: user.role as 'Student' | 'Advisor' | 'Admin',
      full_name: String(user.full_name),
    });

    logSystemAction(Number(user.user_id), String(user.role), 'User Login', `${cleanEmail} signed in`);
    const { password_hash: _pw, ...safeUser } = user;
    res.json({ token, user: safeUser });
  });

  app.get('/api/auth/me', requireAuth(), (req: AuthedRequest, res) => {
    const user = db
      .prepare(`SELECT user_id, student_code, full_name, username, email, phone, address, department, semester, role, account_status, assigned_advisor_id, created_at FROM users WHERE user_id = ?`)
      .get(req.user!.user_id);
    res.json({ user });
  });

  // FR-1.4 Profile Management (email/phone changes require OTP verification)
  app.put('/api/profile', requireAuth(), (req: AuthedRequest, res) => {
    const { full_name, address, department, semester, phone, email, otp, new_password } = req.body as Record<string, string>;
    const current = db.prepare(`SELECT * FROM users WHERE user_id = ?`).get(req.user!.user_id) as Record<string, unknown>;

    const emailChanged = email && email.trim().toLowerCase() !== String(current.email);
    const phoneChanged = phone !== undefined && phone.trim() !== String(current.phone || '');

    if (emailChanged || phoneChanged) {
      if (!otp) {
        const otpCode = String(crypto.randomInt(100000, 999999));
        const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
        db.prepare(
          `INSERT INTO otp_verifications (user_id, email, otp_code_hash, otp_preview_code, purpose, expires_at)
           VALUES (?, ?, ?, ?, 'CONTACT_CHANGE', ?)`
        ).run(req.user!.user_id, String(current.email), hashOtp(otpCode), otpCode, expiresAt);
        return res.status(202).json({
          requires_otp: true,
          message: 'Changing email or phone requires OTP re-verification (FR-1.4).',
          sandbox_otp: otpCode,
        });
      }

      const otpRow = db
        .prepare(`SELECT * FROM otp_verifications WHERE user_id = ? AND purpose = 'CONTACT_CHANGE' AND consumed = 0 ORDER BY otp_id DESC LIMIT 1`)
        .get(req.user!.user_id) as { otp_id: number; otp_code_hash: string; expires_at: string } | undefined;

      if (!otpRow || new Date(otpRow.expires_at).getTime() < Date.now() || hashOtp(otp.trim()) !== otpRow.otp_code_hash) {
        return res.status(400).json({ error: 'Invalid or expired OTP for contact update.' });
      }
      db.prepare(`UPDATE otp_verifications SET consumed = 1 WHERE otp_id = ?`).run(otpRow.otp_id);
    }

    let updatedHash = String(current.password_hash);
    if (new_password) {
      const pwErr = validatePasswordStrength(new_password);
      if (pwErr) return res.status(400).json({ error: pwErr });
      updatedHash = hashPassword(new_password);
    }

    db.prepare(
      `UPDATE users SET full_name = ?, address = ?, department = ?, semester = ?, phone = ?, email = ?, password_hash = ?, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      (full_name || String(current.full_name)).trim(),
      address !== undefined ? address.trim() : ((current.address as string | null) ?? null),
      department || String(current.department),
      semester || String(current.semester),
      phone !== undefined ? phone.trim() : ((current.phone as string | null) ?? null),
      emailChanged ? email.trim().toLowerCase() : String(current.email),
      updatedHash,
      req.user!.user_id
    );

    const updated = db
      .prepare(`SELECT user_id, student_code, full_name, username, email, phone, address, department, semester, role, account_status FROM users WHERE user_id = ?`)
      .get(req.user!.user_id);

    logSystemAction(req.user!.user_id, req.user!.role, 'Profile Updated', `Updated profile for ${req.user!.email}`);
    res.json({ message: 'Profile updated successfully.', user: updated });
  });

  // --------------------------------------------------------------------------
  // MODULE 3: STUDENT ACADEMIC DATA INPUT, GPA PREDICTION & RECOMMENDATIONS
  // --------------------------------------------------------------------------

  app.get('/api/student/dashboard', requireAuth(['Student']), (req: AuthedRequest, res) => {
    const uid = req.user!.user_id;
    const records = db
      .prepare(`SELECT * FROM academic_records WHERE student_id = ? ORDER BY record_id DESC LIMIT 12`)
      .all(uid);
    const predictions = db
      .prepare(`SELECT * FROM prediction_logs WHERE student_id = ? ORDER BY prediction_id DESC LIMIT 12`)
      .all(uid)
      .map((p: Record<string, unknown>) => ({
        ...p,
        factor_breakdown: p.factor_breakdown_json ? JSON.parse(String(p.factor_breakdown_json)) : [],
        recommendations: p.recommendations_json ? JSON.parse(String(p.recommendations_json)) : [],
      }));
    const messages = db
      .prepare(
        `SELECT m.*, u.full_name AS sender_name, u.role AS sender_role
         FROM messages m JOIN users u ON m.sender_id = u.user_id
         WHERE m.receiver_id = ? OR m.sender_id = ?
         ORDER BY m.message_id DESC LIMIT 25`
      )
      .all(uid, uid);
    const notifications = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY notification_id DESC LIMIT 20`)
      .all(uid);
    const sessions = db
      .prepare(
        `SELECT s.*, u.full_name AS advisor_name
         FROM counselling_sessions s JOIN users u ON s.advisor_id = u.user_id
         WHERE s.student_id = ? ORDER BY s.scheduled_at ASC`
      )
      .all(uid);

    res.json({
      latest_record: records[0] || null,
      records,
      latest_prediction: predictions[0] || null,
      predictions,
      messages,
      notifications,
      sessions,
    });
  });

  // FR-3.2, FR-3.3, FR-3.4, FR-3.5: Student submits academic data & gets real ML prediction
  app.post('/api/student/predict', requireAuth(['Student', 'Advisor', 'Admin']), (req: AuthedRequest, res) => {
    const {
      target_student_id,
      semester,
      previous_gpa,
      attendance,
      study_hours_week,
      quiz_scores,
      assignment_scores,
      midterm_marks,
      tutoring,
      extracurricular,
      model_id,
    } = req.body as Record<string, unknown>;

    const studentId =
      req.user!.role === 'Student' ? req.user!.user_id : Number(target_student_id || req.user!.user_id);

    const prevGpa = Number(previous_gpa);
    const att = Number(attendance);
    const hrs = Number(study_hours_week ?? 14);
    const quiz = Number(quiz_scores ?? 75);
    const assign = Number(assignment_scores ?? 78);
    const mid = Number(midterm_marks ?? 75);

    if (Number.isNaN(prevGpa) || prevGpa < 0 || prevGpa > 4) {
      return res.status(400).json({ error: 'Previous GPA must be between 0.00 and 4.00.' });
    }
    if (Number.isNaN(att) || att < 0 || att > 100) {
      return res.status(400).json({ error: 'Attendance percentage must be between 0 and 100.' });
    }

    const input: AcademicInput = {
      previous_gpa: prevGpa,
      attendance: att,
      study_hours_week: hrs,
      quiz_scores: quiz,
      assignment_scores: assign,
      midterm_marks: mid,
      tutoring: tutoring ? 1 : 0,
      extracurricular: extracurricular ? 1 : 0,
    };

    const prediction = predictWithModel(input, typeof model_id === 'string' ? model_id : undefined, getRiskThresholds());

    const recInfo = db
      .prepare(
        `INSERT INTO academic_records (student_id, semester, previous_gpa, attendance, study_hours_week, quiz_scores, assignment_scores, midterm_marks, tutoring, extracurricular, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'STUDENT_INPUT')`
      )
      .run(
        studentId,
        String(semester || 'Fall 2026'),
        input.previous_gpa,
        input.attendance,
        input.study_hours_week,
        input.quiz_scores,
        input.assignment_scores,
        input.midterm_marks,
        input.tutoring,
        input.extracurricular
      );

    const recordId = Number(recInfo.lastInsertRowid);
    const predInfo = db
      .prepare(
        `INSERT INTO prediction_logs (student_id, record_id, model_version, algorithm_used, predicted_gpa, accuracy_score, risk_level, flagged_for_review, factor_breakdown_json, recommendations_json, prediction_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`
      )
      .run(
        studentId,
        recordId,
        prediction.model_version,
        prediction.algorithm_used,
        prediction.predicted_gpa,
        prediction.accuracy_score,
        prediction.risk_level,
        prediction.flagged_for_review ? 1 : 0,
        JSON.stringify(prediction.factor_breakdown),
        JSON.stringify(prediction.recommendations)
      );

    // FR-5.1: Dispatch Notification to student & assigned advisor (especially if High risk)
    const studentRow = db.prepare(`SELECT full_name, assigned_advisor_id FROM users WHERE user_id = ?`).get(studentId) as
      | { full_name: string; assigned_advisor_id: number | null }
      | undefined;

    db.prepare(
      `INSERT INTO notifications (user_id, channel, category, title, message)
       VALUES (?, 'in-app', ?, ?, ?)`
    ).run(
      studentId,
      prediction.risk_level === 'High' ? 'RISK_ALERT' : 'PREDICTION',
      `GPA Prediction: ${prediction.predicted_gpa.toFixed(2)} (${prediction.risk_level} Risk)`,
      `Predicted using ${prediction.algorithm_used} (${prediction.model_version}). ${prediction.recommendations[0] || ''}`
    );

    if (prediction.risk_level === 'High') {
      const advisorIds = studentRow?.assigned_advisor_id
        ? [{ user_id: studentRow.assigned_advisor_id }]
        : (db.prepare(`SELECT user_id FROM users WHERE role = 'Advisor' AND account_status = 'ACTIVE'`).all() as Array<{ user_id: number }>);

      for (const adv of advisorIds) {
        db.prepare(
          `INSERT INTO notifications (user_id, channel, category, title, message)
           VALUES (?, 'in-app', 'RISK_ALERT', ?, ?)`
        ).run(
          adv.user_id,
          `High-Risk Alert: ${studentRow?.full_name || 'Student'}`,
          `Predicted GPA dropped to ${prediction.predicted_gpa.toFixed(2)}/4.00. Flagged for immediate advisor intervention.`
        );
      }
    }

    logSystemAction(
      req.user!.user_id,
      req.user!.role,
      'GPA Prediction Generated',
      `Student #${studentId} predicted ${prediction.predicted_gpa} (${prediction.risk_level} Risk) via ${prediction.algorithm_used}`
    );

    res.status(201).json({
      prediction_id: Number(predInfo.lastInsertRowid),
      record_id: recordId,
      ...prediction,
    });
  });

  // --------------------------------------------------------------------------
  // MODULE 2 & 5: ACADEMIC ADVISOR MONITORING, INTERVENTIONS & MESSAGING
  // --------------------------------------------------------------------------

  app.get('/api/advisor/students', requireAuth(['Advisor', 'Admin']), (req: AuthedRequest, res) => {
    const riskFilter = String(req.query.risk || 'All');
    const search = String(req.query.search || '').trim().toLowerCase();
    const semesterFilter = String(req.query.semester || 'All');

    // Advisors see assigned students + unassigned institutional cohort students
    const rows = db
      .prepare(
        `SELECT u.user_id, u.student_code, u.full_name, u.email, u.department, u.semester, u.assigned_advisor_id,
                a.record_id, a.previous_gpa, a.attendance, a.study_hours_week, a.quiz_scores, a.assignment_scores, a.midterm_marks,
                p.prediction_id, p.predicted_gpa, p.accuracy_score, p.risk_level, p.flagged_for_review, p.algorithm_used,
                p.factor_breakdown_json, p.recommendations_json, p.prediction_date
         FROM users u
         LEFT JOIN academic_records a ON a.record_id = (
           SELECT record_id FROM academic_records WHERE student_id = u.user_id ORDER BY record_id DESC LIMIT 1
         )
         LEFT JOIN prediction_logs p ON p.prediction_id = (
           SELECT prediction_id FROM prediction_logs WHERE student_id = u.user_id ORDER BY prediction_id DESC LIMIT 1
         )
         WHERE u.role = 'Student' AND u.account_status = 'ACTIVE'
         ORDER BY
           CASE p.risk_level WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 3 ELSE 4 END,
           p.predicted_gpa ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const filtered = rows
      .filter((r) => {
        if (req.user!.role === 'Advisor' && r.assigned_advisor_id && Number(r.assigned_advisor_id) !== req.user!.user_id) {
          return false;
        }
        if (riskFilter !== 'All' && r.risk_level !== riskFilter) return false;
        if (semesterFilter !== 'All' && r.semester !== semesterFilter) return false;
        if (search) {
          const hay = `${r.full_name} ${r.student_code || ''} ${r.department} ${r.email}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((r) => ({
        ...r,
        factor_breakdown: r.factor_breakdown_json ? JSON.parse(String(r.factor_breakdown_json)) : [],
        recommendations: r.recommendations_json ? JSON.parse(String(r.recommendations_json)) : [],
      }));

    const notifications = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY notification_id DESC LIMIT 20`)
      .all(req.user!.user_id);

    const sessions = db
      .prepare(
        `SELECT s.*, u.full_name AS student_name, u.student_code
         FROM counselling_sessions s JOIN users u ON s.student_id = u.user_id
         WHERE s.advisor_id = ? ORDER BY s.scheduled_at ASC`
      )
      .all(req.user!.user_id);

    const messages = db
      .prepare(
        `SELECT m.*, u.full_name AS receiver_name
         FROM messages m JOIN users u ON m.receiver_id = u.user_id
         WHERE m.sender_id = ? OR m.receiver_id = ?
         ORDER BY m.message_id DESC LIMIT 30`
      )
      .all(req.user!.user_id, req.user!.user_id);

    res.json({ students: filtered, notifications, sessions, messages });
  });

  app.post('/api/advisor/flag', requireAuth(['Advisor', 'Admin']), (req: AuthedRequest, res) => {
    const { student_id, flagged } = req.body as { student_id: number; flagged: boolean };
    db.prepare(
      `UPDATE prediction_logs SET flagged_for_review = ?
       WHERE prediction_id = (SELECT prediction_id FROM prediction_logs WHERE student_id = ? ORDER BY prediction_id DESC LIMIT 1)`
    ).run(flagged ? 1 : 0, student_id);

    logSystemAction(
      req.user!.user_id,
      req.user!.role,
      flagged ? 'Flagged Student for Intervention' : 'Cleared Intervention Flag',
      `Student #${student_id}`
    );
    res.json({ ok: true });
  });

  // FR-5.2: Advisor-to-Student Messaging
  app.post('/api/messages', requireAuth(['Student', 'Advisor', 'Admin']), (req: AuthedRequest, res) => {
    const { receiver_id, subject, body } = req.body as { receiver_id?: number; subject?: string; body?: string };
    if (!receiver_id || !body?.trim()) {
      return res.status(400).json({ error: 'Recipient and message body are required.' });
    }
    const subj = (subject || 'Academic Advising Notice').trim();
    const info = db
      .prepare(`INSERT INTO messages (sender_id, receiver_id, subject, body) VALUES (?, ?, ?, ?)`)
      .run(req.user!.user_id, receiver_id, subj, body.trim());

    db.prepare(
      `INSERT INTO notifications (user_id, channel, category, title, message)
       VALUES (?, 'in-app', 'MESSAGE', ?, ?)`
    ).run(receiver_id, `New Message from ${req.user!.full_name}`, subj);

    logSystemAction(req.user!.user_id, req.user!.role, 'Sent Direct Message', `To user #${receiver_id}: ${subj}`);
    res.status(201).json({ message_id: Number(info.lastInsertRowid) });
  });

  // Schedule Counselling Session (SDD 2.5.2)
  app.post('/api/advisor/sessions', requireAuth(['Advisor', 'Admin']), (req: AuthedRequest, res) => {
    const { student_id, scheduled_at, topic, notes } = req.body as {
      student_id?: number;
      scheduled_at?: string;
      topic?: string;
      notes?: string;
    };
    if (!student_id || !scheduled_at || !topic?.trim()) {
      return res.status(400).json({ error: 'Student, date/time, and topic are required.' });
    }
    const info = db
      .prepare(`INSERT INTO counselling_sessions (advisor_id, student_id, scheduled_at, topic, notes) VALUES (?, ?, ?, ?, ?)`)
      .run(req.user!.user_id, student_id, scheduled_at, topic.trim(), notes?.trim() || null);

    db.prepare(
      `INSERT INTO notifications (user_id, channel, category, title, message)
       VALUES (?, 'in-app', 'COUNSELLING', ?, ?)`
    ).run(student_id, `Counselling Session Scheduled`, `${topic.trim()} on ${scheduled_at}`);

    logSystemAction(req.user!.user_id, req.user!.role, 'Scheduled Counselling Session', `With student #${student_id}`);
    res.status(201).json({ session_id: Number(info.lastInsertRowid) });
  });

  app.get('/api/notifications', requireAuth(), (req: AuthedRequest, res) => {
    const notifications = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY notification_id DESC LIMIT 25`)
      .all(req.user!.user_id);
    res.json({ notifications });
  });

  app.post('/api/notifications/read-all', requireAuth(), (req: AuthedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.user_id);
    res.json({ ok: true });
  });

  // --------------------------------------------------------------------------
  // MODULE 4: ADMINISTRATOR MANAGEMENT, DATASET UPLOAD & MODEL RETRAINING
  // --------------------------------------------------------------------------

  app.get('/api/admin/overview', requireAuth(['Admin']), (_req, res) => {
    const users = db
      .prepare(
        `SELECT user_id, student_code, full_name, username, email, phone, department, semester, role, account_status, assigned_advisor_id, created_at
         FROM users ORDER BY user_id DESC`
      )
      .all();

    const logs = db
      .prepare(
        `SELECT l.*, u.full_name AS actor_name
         FROM system_logs l LEFT JOIN users u ON l.admin_id = u.user_id
         ORDER BY l.log_id DESC LIMIT 50`
      )
      .all();

    const modelsHistory = db.prepare(`SELECT * FROM model_metadata ORDER BY model_id DESC LIMIT 12`).all();
    const artifact = loadTrainedArtifact();
    const thresholds = getRiskThresholds();

    const riskStats = db
      .prepare(
        `SELECT risk_level, COUNT(*) AS count FROM prediction_logs
         WHERE prediction_id IN (SELECT MAX(prediction_id) FROM prediction_logs GROUP BY student_id)
         GROUP BY risk_level`
      )
      .all();

    const allPredictions = db
      .prepare(
        `SELECT u.student_code, u.full_name, u.department, u.semester, a.previous_gpa, a.attendance, a.assignment_scores,
                p.predicted_gpa, p.accuracy_score, p.risk_level, p.algorithm_used, p.prediction_date
         FROM prediction_logs p
         JOIN users u ON p.student_id = u.user_id
         LEFT JOIN academic_records a ON p.record_id = a.record_id
         ORDER BY p.prediction_id DESC LIMIT 100`
      )
      .all();

    res.json({
      users,
      logs,
      models_history: modelsHistory,
      artifact: {
        version: artifact.version,
        trained_at: artifact.trained_at,
        total_records: artifact.total_records,
        train_records: artifact.train_records,
        test_records: artifact.test_records,
        best_model_id: artifact.best_model_id,
        best_model_name: artifact.best_model_name,
        best_metrics: artifact.best_metrics,
        meets_accuracy_target: artifact.meets_accuracy_target,
        models_comparison: artifact.models_comparison,
        feature_importance: artifact.feature_importance,
      },
      thresholds,
      risk_stats: riskStats,
      predictions_report: allPredictions,
    });
  });

  // FR-1.5: Approve, Reject, Suspend, Ban, or Assign Advisor
  app.post('/api/admin/users/:id/status', requireAuth(['Admin']), (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    const { account_status, assigned_advisor_id } = req.body as {
      account_status?: string;
      assigned_advisor_id?: number | null;
    };

    const allowed = ['ACTIVE', 'REJECTED', 'SUSPENDED', 'BANNED', 'PENDING_ADMIN_VERIFICATION'];
    if (account_status && !allowed.includes(account_status)) {
      return res.status(400).json({ error: 'Invalid account status.' });
    }

    if (account_status) {
      db.prepare(`UPDATE users SET account_status = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
        account_status,
        targetId
      );
      db.prepare(
        `INSERT INTO notifications (user_id, channel, category, title, message)
         VALUES (?, 'in-app', 'ACCOUNT', ?, ?)`
      ).run(targetId, `Account Status: ${account_status}`, `An administrator updated your account status to ${account_status}.`);
      logSystemAction(req.user!.user_id, 'Admin', `User Status -> ${account_status}`, `Target User #${targetId}`);
    }

    if (assigned_advisor_id !== undefined) {
      db.prepare(`UPDATE users SET assigned_advisor_id = ? WHERE user_id = ?`).run(assigned_advisor_id, targetId);
      logSystemAction(req.user!.user_id, 'Admin', 'Assigned Academic Advisor', `Student #${targetId} -> Advisor #${assigned_advisor_id}`);
    }

    res.json({ ok: true });
  });

  // Update Risk Thresholds (FR-3.3 & NFR 3.7.6 externalized config)
  app.put('/api/admin/config', requireAuth(['Admin']), (req: AuthedRequest, res) => {
    const { risk_low_min_gpa, risk_medium_min_gpa } = req.body as {
      risk_low_min_gpa?: number;
      risk_medium_min_gpa?: number;
    };
    const low = Number(risk_low_min_gpa);
    const med = Number(risk_medium_min_gpa);
    if (Number.isNaN(low) || Number.isNaN(med) || med >= low || med < 0 || low > 4) {
      return res.status(400).json({ error: 'Risk thresholds must satisfy 0 <= Medium Min < Low Min <= 4.00.' });
    }
    db.prepare(`UPDATE system_config SET config_value = ?, updated_at = datetime('now') WHERE config_key = 'risk_low_min_gpa'`).run(
      low.toFixed(2)
    );
    db.prepare(`UPDATE system_config SET config_value = ?, updated_at = datetime('now') WHERE config_key = 'risk_medium_min_gpa'`).run(
      med.toFixed(2)
    );
    logSystemAction(req.user!.user_id, 'Admin', 'Updated Risk Thresholds', `Low >= ${low.toFixed(2)}, Medium >= ${med.toFixed(2)}`);
    res.json({ ok: true, thresholds: { lowMin: low, mediumMin: med } });
  });

  // FR-2.1, FR-2.2, FR-2.3: Upload CSV/XLSX dataset (base64 or parsed rows), Preprocess & Retrain
  app.post('/api/admin/upload-retrain', requireAuth(['Admin']), (req: AuthedRequest, res) => {
    const { file_name, file_base64, trigger_retrain } = req.body as {
      file_name?: string;
      file_base64?: string;
      trigger_retrain?: boolean;
    };

    try {
      let parsedRows: Array<Record<string, unknown>> = [];
      if (file_base64 && file_name) {
        const buf = Buffer.from(file_base64, 'base64');
        if (buf.byteLength > 20 * 1024 * 1024) {
          return res.status(413).json({ error: 'File exceeds maximum 20 MB limit (FR-2.1).' });
        }
        const ext = path.extname(file_name).toLowerCase();
        if (!['.csv', '.xlsx', '.xls'].includes(ext)) {
          return res.status(400).json({ error: 'Only CSV or XLSX files are accepted (FR-2.1).' });
        }
        const workbook = XLSX.read(buf, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        parsedRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]);
      } else {
        // Allow retraining directly on accumulated DB academic_records + base dataset
        const dbRecs = db.prepare(`SELECT * FROM academic_records`).all() as Array<Record<string, unknown>>;
        parsedRows = dbRecs;
      }

      // Normalize column names flexibly (supports Student ID / student_id, Previous GPA / previous_gpa, etc.)
      const normalizeKey = (obj: Record<string, unknown>, candidates: string[], fallback: number): number => {
        for (const key of Object.keys(obj)) {
          const clean = key.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (candidates.includes(clean)) {
            const val = Number(obj[key]);
            if (!Number.isNaN(val)) return val;
          }
        }
        return fallback;
      };

      const cleanedRows = parsedRows.map((r) => ({
        previous_gpa: normalizeKey(r, ['previousgpa', 'prevgpa', 'gpa'], 2.95),
        attendance: normalizeKey(r, ['attendance', 'attendancepct', 'attendancepercentage'], 82),
        study_hours_week: normalizeKey(r, ['studyhoursweek', 'studyhours', 'studyhrs'], 14),
        quiz_scores: normalizeKey(r, ['quizscores', 'quizscore', 'quizzes'], 76),
        assignment_scores: normalizeKey(r, ['assignmentscores', 'assignmentscore', 'assignments'], 79),
        midterm_marks: normalizeKey(r, ['midtermmarks', 'midterm', 'midtermscore'], 75),
        tutoring: normalizeKey(r, ['tutoring'], 0),
        extracurricular: normalizeKey(r, ['extracurricular'], 0),
        actual_gpa: (() => {
          for (const key of Object.keys(r)) {
            const clean = key.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (['actualgpa', 'targetgpa', 'finalgpa', 'semestergpa'].includes(clean)) {
              const v = Number(r[key]);
              if (!Number.isNaN(v)) return v;
            }
          }
          return undefined;
        })(),
      }));

      logSystemAction(
        req.user!.user_id,
        'Admin',
        file_name ? 'Uploaded & Preprocessed Academic Dataset' : 'Preprocessed Accumulated Academic Records',
        `${cleanedRows.length} rows validated (${file_name || 'Database Records'}).`
      );

      if (!trigger_retrain) {
        return res.json({
          preprocessed_rows: cleanedRows.length,
          message: `Dataset validated and preprocessed (${cleanedRows.length} records ready).`,
        });
      }

      const retrainResult = retrainOnRows(cleanedRows);
      if (retrainResult.accepted) {
        const bm = retrainResult.newArtifact.best_metrics;
        db.prepare(`UPDATE model_metadata SET is_active = 0`).run();
        db.prepare(
          `INSERT INTO model_metadata (version, algorithm_name, mae, rmse, r2_score, accuracy_pct, train_records, test_records, is_active, metrics_json, trained_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          retrainResult.newArtifact.version,
          retrainResult.newArtifact.best_model_name,
          bm.mae,
          bm.rmse,
          bm.r2,
          bm.accuracy_pct,
          retrainResult.newArtifact.train_records,
          retrainResult.newArtifact.test_records,
          JSON.stringify(retrainResult.newArtifact.models_comparison),
          req.user!.user_id
        );
      }

      logSystemAction(req.user!.user_id, 'Admin', 'Model Retraining Executed', retrainResult.reason);

      return res.json({
        preprocessed_rows: cleanedRows.length,
        accepted: retrainResult.accepted,
        message: retrainResult.reason,
        artifact: {
          version: retrainResult.newArtifact.version,
          trained_at: retrainResult.newArtifact.trained_at,
          total_records: retrainResult.newArtifact.total_records,
          train_records: retrainResult.newArtifact.train_records,
          test_records: retrainResult.newArtifact.test_records,
          best_model_id: retrainResult.newArtifact.best_model_id,
          best_model_name: retrainResult.newArtifact.best_model_name,
          best_metrics: retrainResult.newArtifact.best_metrics,
          meets_accuracy_target: retrainResult.newArtifact.meets_accuracy_target,
          models_comparison: retrainResult.newArtifact.models_comparison,
          feature_importance: retrainResult.newArtifact.feature_importance,
        },
      });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  // Vite Dev Middleware or Static Production Dist
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Based GPA Prediction System server listening on http://localhost:${PORT}`);
  });
}

startServer();
