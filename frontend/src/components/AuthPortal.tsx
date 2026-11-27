import React, { useState } from 'react';
import { ShieldCheck, MailCheck, ArrowRight, KeyRound, UserPlus, LogIn, X } from 'lucide-react';
import { UserProfile } from '../types';

interface AuthPortalProps {
  adminClaimed: boolean;
  hasEnvPasscode: boolean;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onClose?: () => void;
  inline?: boolean;
}

type AuthTab = 'login' | 'register' | 'otp' | 'admin_claim';

export function AuthPortal({
  adminClaimed,
  hasEnvPasscode,
  onAuthenticated,
  onClose,
  inline = false,
}: AuthPortalProps) {
  const [tab, setTab] = useState<AuthTab>(!adminClaimed && !hasEnvPasscode ? 'admin_claim' : 'login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sandboxOtp, setSandboxOtp] = useState<string | null>(null);

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'Student' | 'Advisor'>('Student');
  const [department, setDepartment] = useState('Computer Science');
  const [semester, setSemester] = useState('Fall 2026');
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requires_otp) {
          setTab('otp');
        }
        setError(data.error || 'Sign in failed.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('Network error while connecting to server.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    setSandboxOtp(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          role,
          department,
          semester,
          phone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Registration failed.');
        return;
      }
      setNotice(data.message);
      if (data.sandbox_otp) setSandboxOtp(data.sandbox_otp);
      setTab('otp');
    } catch {
      setError('Network error during registration.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'OTP verification failed.');
        return;
      }
      setSandboxOtp(null);
      setNotice(data.message);
      setTab('login');
    } catch {
      setError('Network error during OTP verification.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not resend OTP.');
        return;
      }
      setNotice(data.message);
      if (data.sandbox_otp) setSandboxOtp(data.sandbox_otp);
    } catch {
      setError('Network error while resending OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = hasEnvPasscode ? '/api/auth/admin-passcode' : '/api/auth/claim-admin';
      const payload = hasEnvPasscode
        ? { email, passcode: adminPasscode }
        : { full_name: fullName, email, password, department };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Admin setup failed.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('Network error during Admin setup.');
    } finally {
      setLoading(false);
    }
  };

  const containerClass = inline
    ? 'w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6'
    : 'w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl relative';

  return (
    <div className={containerClass}>
      {!inline && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="mb-5">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          {tab === 'login' && 'Sign in to GPA Workspace'}
          {tab === 'register' && 'Create Institutional Account'}
          {tab === 'otp' && 'Verify 5-Minute Email OTP'}
          {tab === 'admin_claim' && (hasEnvPasscode ? 'Administrator Passcode Sign In' : 'First-Run Admin Claim')}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tab === 'login' && 'Access Student predictions, Advisor caseloads, or Admin controls.'}
          {tab === 'register' && 'Register as a Student or Academic Advisor with OTP verification.'}
          {tab === 'otp' && 'Enter the 6-digit single-use verification code issued to your email.'}
          {tab === 'admin_claim' &&
            (hasEnvPasscode
              ? 'Verify server ADMIN_PASSCODE to open the Administrator Console.'
              : 'Claim the initial Administrator account to manage users and retrain models.')}
        </p>
      </div>

      {/* Segmented Tab Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 mb-5">
        <button
          type="button"
          onClick={() => { setTab('login'); setError(null); }}
          className={`py-2 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            tab === 'login'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => { setTab('register'); setError(null); }}
          className={`py-2 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            tab === 'register' || tab === 'otp'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Register / OTP
        </button>
        <button
          type="button"
          onClick={() => { setTab('admin_claim'); setError(null); }}
          disabled={adminClaimed && !hasEnvPasscode}
          className={`py-2 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-40 ${
            tab === 'admin_claim'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Admin Setup
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {sandboxOtp && (
        <div className="mb-4 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
          <div>
            <span className="font-semibold">Sandbox Email OTP Inbox:</span>{' '}
            <span className="font-mono text-sm font-bold tracking-widest">{sandboxOtp}</span>
          </div>
          <button
            type="button"
            onClick={() => setOtpCode(sandboxOtp)}
            className="text-xs font-semibold text-blue-700 dark:text-blue-300 underline shrink-0"
          >
            Auto-fill
          </button>
        </div>
      )}

      {tab === 'login' && (
        <form onSubmit={handleLogin} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Institutional Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@comsats.edu.pk"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>
      )}

      {tab === 'register' && (
        <form onSubmit={handleRegister} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Maryam Hassan"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'Student' | 'Advisor')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="Student">Student</option>
                <option value="Advisor">Academic Advisor</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Institutional Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@comsats.edu.pk"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option>Computer Science</option>
                <option>Software Engineering</option>
                <option>Data Science</option>
                <option>Artificial Intelligence</option>
                <option>Information Systems</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Semester</label>
              <input
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Password (8+ chars, upper, lower, digit, symbol)
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="StrongPass@123"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" />
            <span>{loading ? 'Sending OTP...' : 'Create Account & Send OTP'}</span>
          </button>
        </form>
      )}

      {tab === 'otp' && (
        <form onSubmit={handleVerifyOtp} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">6-Digit OTP</label>
            <input
              type="text"
              required
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="123456"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm py-2.5 px-4 transition-colors"
            >
              <MailCheck className="w-4 h-4" />
              <span>{loading ? 'Verifying...' : 'Verify OTP'}</span>
            </button>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={loading}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Resend
            </button>
          </div>
        </form>
      )}

      {tab === 'admin_claim' && (
        <form onSubmit={handleClaimAdmin} className="space-y-3.5">
          {!hasEnvPasscode && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Administrator Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="System Administrator"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Administrator Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@comsats.edu.pk"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          {hasEnvPasscode ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Server Admin Passcode
              </label>
              <input
                type="password"
                required
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder="Enter ADMIN_PASSCODE"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Set Admin Password (8+ chars, upper, lower, digit, symbol)
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="AdminPass@2026"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white font-semibold text-sm py-2.5 px-4 transition-colors"
          >
            {hasEnvPasscode ? <KeyRound className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            <span>
              {loading
                ? 'Initializing...'
                : hasEnvPasscode
                ? 'Unlock Admin Console'
                : 'Claim Admin Workspace'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
}
