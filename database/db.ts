import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DB_DIR = path.resolve(process.cwd(), 'database');
const DB_PATH = path.join(DB_DIR, 'gpa_system.db');
const ARTIFACTS_PATH = path.resolve(process.cwd(), 'ml_model', 'artifacts', 'trained_models.json');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedInitialData(db);
  dbInstance = db;
  return db;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashOtp(otp: string): string {
  return crypto.createHash('sha256').update(otp).digest('hex');
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_code TEXT UNIQUE,
      full_name TEXT NOT NULL,
      username TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      address TEXT,
      department TEXT NOT NULL DEFAULT 'Computer Science',
      semester TEXT NOT NULL DEFAULT 'Fall 2026',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Student', 'Advisor', 'Admin')) DEFAULT 'Student',
      account_status TEXT NOT NULL CHECK (account_status IN (
        'OTP_PENDING', 'PENDING_ADMIN_VERIFICATION', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'BANNED', 'DELETED'
      )) DEFAULT 'OTP_PENDING',
      assigned_advisor_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, account_status);

    CREATE TABLE IF NOT EXISTS otp_verifications (
      otp_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      otp_code_hash TEXT NOT NULL,
      otp_preview_code TEXT,
      purpose TEXT NOT NULL CHECK (purpose IN ('REGISTRATION', 'PASSWORD_RESET', 'CONTACT_CHANGE')) DEFAULT 'REGISTRATION',
      attempts INTEGER NOT NULL DEFAULT 0,
      resend_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_otp_email ON otp_verifications(email, created_at);

    CREATE TABLE IF NOT EXISTS academic_records (
      record_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      semester TEXT NOT NULL DEFAULT 'Fall 2026',
      previous_gpa REAL NOT NULL CHECK (previous_gpa >= 0.0 AND previous_gpa <= 4.0),
      attendance REAL NOT NULL CHECK (attendance >= 0.0 AND attendance <= 100.0),
      study_hours_week REAL NOT NULL DEFAULT 15.0,
      quiz_scores REAL NOT NULL DEFAULT 75.0,
      assignment_scores REAL NOT NULL,
      midterm_marks REAL NOT NULL DEFAULT 75.0,
      tutoring INTEGER NOT NULL DEFAULT 0,
      extracurricular INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL CHECK (source IN ('STUDENT_INPUT', 'CSV_UPLOAD', 'SIS_SYNC')) DEFAULT 'STUDENT_INPUT',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_acad_student_sem ON academic_records(student_id, semester);

    CREATE TABLE IF NOT EXISTS prediction_logs (
      prediction_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      record_id INTEGER REFERENCES academic_records(record_id) ON DELETE SET NULL,
      model_version TEXT NOT NULL,
      algorithm_used TEXT NOT NULL,
      predicted_gpa REAL NOT NULL CHECK (predicted_gpa >= 0.0 AND predicted_gpa <= 4.0),
      accuracy_score REAL NOT NULL CHECK (accuracy_score >= 0.0 AND accuracy_score <= 100.0),
      risk_level TEXT NOT NULL CHECK (risk_level IN ('Low', 'Medium', 'High')),
      flagged_for_review INTEGER NOT NULL DEFAULT 0,
      factor_breakdown_json TEXT,
      recommendations_json TEXT,
      prediction_date TEXT NOT NULL DEFAULT (date('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_pred_student_date ON prediction_logs(student_id, prediction_date);
    CREATE INDEX IF NOT EXISTS idx_pred_risk ON prediction_logs(risk_level, flagged_for_review);

    CREATE TABLE IF NOT EXISTS system_logs (
      log_id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
      actor_role TEXT NOT NULL DEFAULT 'System',
      action_performed TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_syslog_time ON system_logs(created_at);

    CREATE TABLE IF NOT EXISTS model_metadata (
      model_id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT NOT NULL UNIQUE,
      algorithm_name TEXT NOT NULL,
      mae REAL NOT NULL,
      rmse REAL NOT NULL,
      r2_score REAL NOT NULL,
      accuracy_pct REAL NOT NULL,
      train_records INTEGER NOT NULL,
      test_records INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      metrics_json TEXT NOT NULL,
      trained_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      message_id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_msg_receiver ON messages(receiver_id, is_read);

    CREATE TABLE IF NOT EXISTS notifications (
      notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('in-app', 'email', 'sms')) DEFAULT 'in-app',
      category TEXT NOT NULL CHECK (category IN ('PREDICTION', 'RISK_ALERT', 'MESSAGE', 'ACCOUNT', 'COUNSELLING')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);

    CREATE TABLE IF NOT EXISTS counselling_sessions (
      session_id INTEGER PRIMARY KEY AUTOINCREMENT,
      advisor_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      scheduled_at TEXT NOT NULL,
      topic TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED')) DEFAULT 'SCHEDULED',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_config (
      config_key TEXT PRIMARY KEY,
      config_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedInitialData(db: DatabaseSync): void {
  // System config defaults
  const insertCfg = db.prepare(`INSERT OR IGNORE INTO system_config (config_key, config_value) VALUES (?, ?)`);
  insertCfg.run('risk_low_min_gpa', '3.00');
  insertCfg.run('risk_medium_min_gpa', '2.30');
  insertCfg.run('otp_expiry_minutes', '5');
  insertCfg.run('otp_max_attempts', '5');
  insertCfg.run('accuracy_target_pct', '85.0');

  // Seed initial model metadata from Phase 1 trained_models.json if not present
  const existingModels = db.prepare(`SELECT COUNT(*) AS cnt FROM model_metadata`).get() as { cnt: number };
  if (existingModels.cnt === 0 && fs.existsSync(ARTIFACTS_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(ARTIFACTS_PATH, 'utf-8'));
      const best = raw.best_metrics;
      db.prepare(`
        INSERT INTO model_metadata (version, algorithm_name, mae, rmse, r2_score, accuracy_pct, train_records, test_records, is_active, metrics_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        raw.version || 'v2.4.0',
        raw.best_model_name || 'Linear Regression',
        best.mae,
        best.rmse,
        best.r2,
        best.accuracy_pct,
        raw.train_records,
        raw.test_records,
        JSON.stringify(raw.models_comparison)
      );
      db.prepare(`
        INSERT INTO system_logs (actor_role, action_performed, details)
        VALUES ('ML Service', 'Initial ML Pipeline Trained', ?)
      `).run(`Trained 6 algorithms on ${raw.total_records} Kaggle Student Performance records. Active model: ${raw.best_model_name} (${best.accuracy_pct}% accuracy, R²=${best.r2}).`);
    } catch {
      // Artifact may be written right after startup
    }
  }

  // Seed institutional student cohort profiles (non-login unclaimed cohort records matching SDD Fig 3.7)
  // Real user logins are created securely via Register + OTP or First-Run Admin Claim.
  const existingUsers = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
  if (existingUsers.cnt === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (student_code, full_name, username, email, department, semester, password_hash, role, account_status)
      VALUES (?, ?, ?, ?, ?, ?, '!COHORT_PROFILE', ?, 'ACTIVE')
    `);

    const cohortStudents = [
      { code: 'S-20481', name: 'Maya Patel', user: 'maya.patel', email: 'maya.patel@comsats.edu.pk', dept: 'Computer Science', sem: 'Fall 2026', prev: 3.42, att: 92, hrs: 18, quiz: 85, assign: 88, mid: 84, tut: 0, ext: 1, pred: 3.58, risk: 'Low' },
      { code: 'S-20492', name: 'Ethan Brooks', user: 'ethan.brooks', email: 'ethan.brooks@comsats.edu.pk', dept: 'Data Science', sem: 'Fall 2026', prev: 2.88, att: 78, hrs: 12, quiz: 72, assign: 76, mid: 71, tut: 1, ext: 0, pred: 2.91, risk: 'Medium' },
      { code: 'S-20507', name: 'Sofia Nguyen', user: 'sofia.nguyen', email: 'sofia.nguyen@comsats.edu.pk', dept: 'Computer Science', sem: 'Fall 2026', prev: 3.76, att: 96, hrs: 22, quiz: 93, assign: 95, mid: 91, tut: 0, ext: 1, pred: 3.84, risk: 'Low' },
      { code: 'S-20518', name: 'Jordan Lee', user: 'jordan.lee', email: 'jordan.lee@comsats.edu.pk', dept: 'Information Systems', sem: 'Fall 2026', prev: 2.41, att: 59, hrs: 6, quiz: 54, assign: 58, mid: 52, tut: 0, ext: 0, pred: 2.14, risk: 'High' },
      { code: 'S-20534', name: 'Ayesha Siddiqui', user: 'ayesha.siddiqui', email: 'ayesha.siddiqui@comsats.edu.pk', dept: 'Software Engineering', sem: 'Fall 2026', prev: 3.55, att: 94, hrs: 20, quiz: 88, assign: 91, mid: 87, tut: 0, ext: 1, pred: 3.69, risk: 'Low' },
      { code: 'S-20549', name: 'Bilal Qureshi', user: 'bilal.qureshi', email: 'bilal.qureshi@comsats.edu.pk', dept: 'Artificial Intelligence', sem: 'Fall 2026', prev: 2.18, att: 56, hrs: 5, quiz: 49, assign: 52, mid: 47, tut: 1, ext: 0, pred: 1.98, risk: 'High' },
      { code: 'S-20561', name: 'Hira Malik', user: 'hira.malik', email: 'hira.malik@comsats.edu.pk', dept: 'Computer Science', sem: 'Fall 2026', prev: 2.95, att: 81, hrs: 13, quiz: 74, assign: 79, mid: 75, tut: 0, ext: 1, pred: 2.96, risk: 'Medium' },
      { code: 'S-20578', name: 'Usman Tariq', user: 'usman.tariq', email: 'usman.tariq@comsats.edu.pk', dept: 'Data Science', sem: 'Fall 2026', prev: 2.64, att: 73, hrs: 10, quiz: 66, assign: 70, mid: 65, tut: 1, ext: 0, pred: 2.61, risk: 'Medium' },
    ];

    const insertRec = db.prepare(`
      INSERT INTO academic_records (student_id, semester, previous_gpa, attendance, study_hours_week, quiz_scores, assignment_scores, midterm_marks, tutoring, extracurricular, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CSV_UPLOAD')
    `);
    const insertPred = db.prepare(`
      INSERT INTO prediction_logs (student_id, record_id, model_version, algorithm_used, predicted_gpa, accuracy_score, risk_level, flagged_for_review, factor_breakdown_json, recommendations_json, prediction_date)
      VALUES (?, ?, 'v2.4.0', 'Linear Regression', ?, 93.4, ?, ?, ?, ?, date('now'))
    `);

    for (const s of cohortStudents) {
      const uRes = insertUser.run(s.code, s.name, s.user, s.email, s.dept, s.sem, 'Student');
      const userId = Number(uRes.lastInsertRowid);
      const rRes = insertRec.run(userId, s.sem, s.prev, s.att, s.hrs, s.quiz, s.assign, s.mid, s.tut, s.ext);
      const recordId = Number(rRes.lastInsertRowid);

      // Historical trend points
      insertRec.run(userId, 'Spring 2026', Math.max(0.5, +(s.prev - 0.12).toFixed(2)), Math.min(100, s.att + 2), s.hrs, s.quiz, s.assign, s.mid, s.tut, s.ext);
      insertPred.run(
        userId,
        recordId,
        s.pred,
        s.risk,
        s.risk === 'High' ? 1 : 0,
        JSON.stringify([
          { factor: 'Previous GPA', impact: +(0.34 * (s.prev - 2.75)).toFixed(2) },
          { factor: 'Attendance %', impact: +(0.011 * (s.att - 75)).toFixed(2) },
          { factor: 'Study Hours/Wk', impact: +(0.022 * (s.hrs - 14)).toFixed(2) },
          { factor: 'Assignments & Quizzes', impact: +(0.01 * ((s.assign + s.quiz) / 2 - 72)).toFixed(2) },
        ]),
        JSON.stringify(
          s.risk === 'High'
            ? [
                'Immediate academic advisor check-in recommended within 5 business days.',
                `Raise class attendance from ${s.att}% to at least 80% to avoid probation penalty.`,
                `Increase structured weekly study time from ${s.hrs} hrs to 14+ hrs and enroll in peer tutoring.`,
              ]
            : s.risk === 'Medium'
            ? [
                'Maintain weekly quiz consistency above 80% to cross the 3.00 GPA threshold.',
                'Schedule bi-weekly office hours for upcoming midterm preparation.',
              ]
            : [
                'Strong academic trajectory. Keep attendance above 88% and current study cadence.',
                'Eligible for honors research mentorship and peer tutoring leadership.',
              ]
        )
      );
    }
  }
}
