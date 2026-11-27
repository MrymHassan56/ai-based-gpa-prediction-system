import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Box,
  Cpu,
  LayoutDashboard,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  User as UserIcon,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import {
  AppNotification,
  CohortStudent,
  ModelSummary,
  PredictionResult,
  UserProfile,
} from './types';
import { AuthPortal } from './components/AuthPortal';
import { StudentDashboard } from './components/StudentDashboard';
import { AdvisorDashboard } from './components/AdvisorDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { ProfileSettings } from './components/ProfileSettings';
import { AcademicLandscape3D } from './components/AcademicLandscape3D';
import { FactorImpactBars, GpaTrendChart, ModelComparisonBars } from './components/GpaCharts';

type ActiveTab = 'overview' | 'observatory' | 'benchmarks' | 'workspace' | 'profile';

export default function App() {
  const [dark, setDark] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);

  // In-memory session token & user (never written to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);

  // Public overview data from trained ML artifact + cohort preview
  const [modelSummary, setModelSummary] = useState<ModelSummary | null>(null);
  const [cohortPreview, setCohortPreview] = useState<CohortStudent[]>([]);
  const [adminClaimed, setAdminClaimed] = useState<boolean>(true);
  const [hasEnvPasscode, setHasEnvPasscode] = useState<boolean>(false);

  // Notifications dropdown
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notifOpen, setNotifOpen] = useState<boolean>(false);

  // Public Live Simulator state
  const [simPrevGpa, setSimPrevGpa] = useState<number>(3.32);
  const [simAttendance, setSimAttendance] = useState<number>(91);
  const [simStudyHours, setSimStudyHours] = useState<number>(17);
  const [simQuiz, setSimQuiz] = useState<number>(84);
  const [simAssignment, setSimAssignment] = useState<number>(86);
  const [simMidterm, setSimMidterm] = useState<number>(82);
  const [simTutoring, setSimTutoring] = useState<boolean>(false);
  const [simExtra, setSimExtra] = useState<boolean>(true);
  const [simModelId, setSimModelId] = useState<string>('neural_network');
  const [simResult, setSimResult] = useState<PredictionResult | null>(null);
  const [simLoading, setSimLoading] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const loadOverview = async () => {
    try {
      const res = await fetch('/api/public/overview');
      if (!res.ok) return;
      const data = await res.json();
      setModelSummary(data.model);
      setCohortPreview(data.cohort_preview || []);
      setAdminClaimed(Boolean(data.admin_claimed));
      setHasEnvPasscode(Boolean(data.has_env_admin_passcode));
      if (data.model?.best_model_id) {
        setSimModelId(data.model.best_model_id);
      }
    } catch {
      // Ignore transient load error during boot
    }
  };

  const runSimulation = async (overrideModelId?: string) => {
    setSimLoading(true);
    try {
      const res = await fetch('/api/public/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previous_gpa: simPrevGpa,
          attendance: simAttendance,
          study_hours_week: simStudyHours,
          quiz_scores: simQuiz,
          assignment_scores: simAssignment,
          midterm_marks: simMidterm,
          tutoring: simTutoring,
          extracurricular: simExtra,
          model_id: overrideModelId || simModelId,
        }),
      });
      if (res.ok) {
        const pred = (await res.json()) as PredictionResult;
        setSimResult(pred);
      }
    } finally {
      setSimLoading(false);
    }
  };

  const fetchNotifications = async (authToken: string) => {
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.notifications || []) as AppNotification[];
      setNotifications(list);
      setUnreadCount(list.filter((n) => !n.is_read).length);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadOverview();
    runSimulation('neural_network');
  }, []);

  useEffect(() => {
    if (token) {
      fetchNotifications(token);
    } else {
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [token]);

  const handleAuthenticated = (newToken: string, newUser: UserProfile) => {
    setToken(newToken);
    setUser(newUser);
    setShowAuthModal(false);
    setActiveTab('workspace');
    loadOverview();
  };

  const handleSignOut = () => {
    setToken(null);
    setUser(null);
    setNotifOpen(false);
    setActiveTab('overview');
  };

  const handleMarkAllRead = async () => {
    if (!token) return;
    await fetch('/api/notifications/read-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    setUnreadCount(0);
  };

  const renderRiskBadge = (risk?: string) => {
    if (risk === 'High') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>High Risk</span>
        </span>
      );
    }
    if (risk === 'Medium') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Medium Risk</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Low Risk</span>
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 pb-20 md:pb-0">
      {/* Top 3-Zone Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 text-left shrink-0"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="7" fill="#2563EB" />
              <path
                d="M7 18.5L11.5 13L15.2 16L21 9.5"
                stroke="white"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="21" cy="9.5" r="2" fill="#93C5FD" />
            </svg>
            <span className="font-display font-bold text-sm sm:text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              AI GPA Predictor
            </span>
          </button>

          {/* Zone 2: Primary Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'overview'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('observatory')}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'observatory'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              3D Observatory
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('benchmarks')}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'benchmarks'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              ML Benchmarks
            </button>
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('workspace')}
                  className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    activeTab === 'workspace'
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {user.role} Workspace
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    activeTab === 'profile'
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Profile
                </button>
              </>
            )}
          </nav>

          {/* Zone 3: Theme, Notifications & Auth CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user && token ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen((o) => !o);
                      if (!notifOpen) fetchNotifications(token);
                    }}
                    aria-label="Open notifications"
                    className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-50 p-3">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Notifications ({unreadCount} unread)
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllRead}
                            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 overflow-y-auto space-y-2">
                        {notifications.length === 0 ? (
                          <p className="text-xs text-slate-500 py-3 text-center">No notifications yet.</p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.notification_id}
                              className={`p-2.5 rounded-lg text-xs border ${
                                n.is_read
                                  ? 'border-slate-100 dark:border-slate-800 text-slate-500'
                                  : 'border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <div className="font-semibold">{n.title}</div>
                              <div className="mt-0.5 text-[11px] opacity-90">{n.message}</div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
                  <div className="text-right leading-tight">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {user.full_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{user.role}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Sign out"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3.5 py-2 whitespace-nowrap transition-colors"
              >
                <span>{!adminClaimed && !hasEnvPasscode ? 'Claim Admin / Sign In' : 'Sign In'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* TAB 1: OVERVIEW (DeepStudy-inspired Hero + Live Simulator + Auth) */}
        {activeTab === 'overview' && (
          <div className="space-y-12">
            {/* Editorial Hero Section */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 space-y-5">
                <p className="text-xs font-semibold tracking-wide uppercase text-blue-600 dark:text-blue-400">
                  Cross-Platform Academic Early-Warning System
                </p>
                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08] text-balance">
                  Predict semester GPA early, catch risk before midterms pass.
                </h1>
                <p className="text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                  Trained on 1,500 structured student performance records across six supervised ML algorithms—giving Students, Advisors, and Administrators transparent factor attribution and timely intervention workflows.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {user ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('workspace')}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-3 transition-colors min-h-[44px]"
                    >
                      <span>Open {user.role} Workspace</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowAuthModal(true)}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-3 transition-colors min-h-[44px]"
                    >
                      <span>{!adminClaimed && !hasEnvPasscode ? 'Claim Admin & Launch Portal' : 'Sign In / Register via OTP'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('observatory')}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-sm font-semibold px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[44px]"
                  >
                    <Box className="w-4 h-4 text-blue-600" />
                    <span>Explore 3D Observatory</span>
                  </button>
                </div>

                {/* Benchmark KPI Strip */}
                {modelSummary && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Best Accuracy</div>
                      <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
                        {modelSummary.best_metrics.accuracy_pct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">R² Variance</div>
                      <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-blue-600 dark:text-blue-400">
                        {modelSummary.best_metrics.r2.toFixed(3)}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Dataset Pool</div>
                      <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
                        {modelSummary.total_records.toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Trained Models</div>
                      <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
                        {modelSummary.models_comparison.length}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Hero Column: Inline Auth or Quick Session Summary */}
              <div className="lg:col-span-5">
                {user ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">{user.full_name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Signed in as {user.role} · {user.department}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Your institutional session is active in memory. Jump straight into your role workspace or inspect the 3D cohort landscape.
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('workspace')}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-2.5 px-4"
                      >
                        <LayoutDashboard className="w-4 h-4" />
                        <span>Go to {user.role} Workspace</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                ) : (
                  <AuthPortal
                    inline
                    adminClaimed={adminClaimed}
                    hasEnvPasscode={hasEnvPasscode}
                    onAuthenticated={handleAuthenticated}
                  />
                )}
              </div>
            </section>

            {/* Interactive Live ML GPA Simulator (Real Inference on Trained Weights) */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Live GPA Predictor Sandbox
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Adjust academic indicators below to test real-time inference across any of the 6 trained ML models.
                  </p>
                </div>
                {modelSummary && (
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Active Artifact: {modelSummary.best_model_name} ({modelSummary.version})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>Previous GPA</span>
                        <span className="font-mono">{simPrevGpa.toFixed(2)}</span>
                      </label>
                      <input
                        type="range"
                        min={1.0}
                        max={4.0}
                        step={0.05}
                        value={simPrevGpa}
                        onChange={(e) => setSimPrevGpa(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>Attendance</span>
                        <span className="font-mono">{simAttendance}%</span>
                      </label>
                      <input
                        type="range"
                        min={45}
                        max={100}
                        step={1}
                        value={simAttendance}
                        onChange={(e) => setSimAttendance(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>Study Hours/Wk</span>
                        <span className="font-mono">{simStudyHours}h</span>
                      </label>
                      <input
                        type="range"
                        min={2}
                        max={40}
                        step={1}
                        value={simStudyHours}
                        onChange={(e) => setSimStudyHours(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>Quiz Scores</span>
                        <span className="font-mono">{simQuiz}%</span>
                      </label>
                      <input
                        type="range"
                        min={30}
                        max={100}
                        step={1}
                        value={simQuiz}
                        onChange={(e) => setSimQuiz(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>Assignments</span>
                        <span className="font-mono">{simAssignment}%</span>
                      </label>
                      <input
                        type="range"
                        min={30}
                        max={100}
                        step={1}
                        value={simAssignment}
                        onChange={(e) => setSimAssignment(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>Midterm Marks</span>
                        <span className="font-mono">{simMidterm}%</span>
                      </label>
                      <input
                        type="range"
                        min={30}
                        max={100}
                        step={1}
                        value={simMidterm}
                        onChange={(e) => setSimMidterm(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simTutoring}
                        onChange={(e) => setSimTutoring(e.target.checked)}
                        className="accent-blue-600"
                      />
                      <span>Peer Tutoring</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simExtra}
                        onChange={(e) => setSimExtra(e.target.checked)}
                        className="accent-blue-600"
                      />
                      <span>Extracurricular</span>
                    </label>
                  </div>

                  {modelSummary && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Algorithm
                      </label>
                      <select
                        value={simModelId}
                        onChange={(e) => {
                          setSimModelId(e.target.value);
                          runSimulation(e.target.value);
                        }}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium"
                      >
                        {modelSummary.models_comparison.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (Acc {m.accuracy_pct.toFixed(1)}% · R² {m.r2.toFixed(3)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={simLoading}
                    onClick={() => runSimulation()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold py-2.5 px-4 transition-colors min-h-[44px]"
                  >
                    <span>{simLoading ? 'Running Model...' : 'Run GPA Prediction'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Live Simulator Output */}
                <div className="lg:col-span-7 space-y-5">
                  {simResult && (
                    <>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {simResult.algorithm_used} · {simResult.model_version}
                          </span>
                          {renderRiskBadge(simResult.risk_level)}
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {simResult.predicted_gpa.toFixed(2)}
                          </span>
                          <span className="text-lg font-mono text-slate-400">/ 4.00</span>
                        </div>
                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                          <div>
                            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                              Factor Attribution (BO-4)
                            </h3>
                            <FactorImpactBars factors={simResult.factor_breakdown || []} />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                              Personalized Action Plan
                            </h3>
                            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                              {(simResult.recommendations || []).map((r, i) => (
                                <li key={i} className="pb-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                                  {r}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>

                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                          Simulated Semester Progression
                        </h3>
                        <GpaTrendChart
                          points={[
                            { label: 'Prior Term', gpa: Math.max(0, simPrevGpa - 0.12) },
                            { label: 'Previous GPA', gpa: simPrevGpa },
                            { label: 'Predicted', gpa: simResult.predicted_gpa },
                          ]}
                          r2Score={simResult.r2_score ?? modelSummary?.best_metrics.r2 ?? 0.93}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: 3D ACADEMIC LANDSCAPE OBSERVATORY */}
        {activeTab === 'observatory' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Interactive WebGL Cohort Visualization · Raycast Student Inspection
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
                  3D Academic Risk & GPA Observatory
                </h1>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                Click any student trajectory pillar to inspect predicted GPA and attendance, switch camera presets, or use the Explode slider to separate structural ML layers.
              </p>
            </div>
            <AcademicLandscape3D
              students={cohortPreview}
              activeModelName={modelSummary?.best_model_name || 'Neural Network (MLP)'}
            />
          </div>
        )}

        {/* TAB 3: 6-MODEL ML BENCHMARKS & DATASET INSIGHTS */}
        {activeTab === 'benchmarks' && modelSummary && (
          <div className="space-y-6">
            <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                SDD FR-3.1 & FR-3.2 · Stratified 80/20 Evaluation on {modelSummary.total_records.toLocaleString()} Records
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
                Supervised Machine Learning Model Comparison
              </h1>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
                  Accuracy, R², MAE & RMSE Across 6 Models
                </h2>
                <ModelComparisonBars
                  models={modelSummary.models_comparison}
                  activeModelId={modelSummary.best_model_id}
                />
              </div>

              <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-600" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Global Feature Importance
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Normalized contribution weights learned from the training dataset.
                </p>
                <div className="space-y-3">
                  {modelSummary.feature_importance.map((fi) => (
                    <div key={fi.feature} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{fi.feature}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {(fi.importance * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${Math.min(100, Math.max(4, fi.importance * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: AUTHENTICATED ROLE WORKSPACE */}
        {activeTab === 'workspace' && (
          <>
            {!user || !token ? (
              <div className="max-w-md mx-auto py-8">
                <AuthPortal
                  inline
                  adminClaimed={adminClaimed}
                  hasEnvPasscode={hasEnvPasscode}
                  onAuthenticated={handleAuthenticated}
                />
              </div>
            ) : user.role === 'Student' && modelSummary ? (
              <StudentDashboard
                token={token}
                user={user}
                modelSummary={modelSummary}
                onNotificationsSync={setUnreadCount}
              />
            ) : user.role === 'Advisor' ? (
              <AdvisorDashboard
                token={token}
                user={user}
                onNotificationsSync={setUnreadCount}
              />
            ) : user.role === 'Admin' ? (
              <AdminDashboard
                token={token}
                onModelUpdated={(updated) => {
                  setModelSummary(updated);
                  loadOverview();
                }}
              />
            ) : null}
          </>
        )}

        {/* TAB 5: PROFILE & SECURITY SETTINGS */}
        {activeTab === 'profile' && user && token && (
          <ProfileSettings
            token={token}
            user={user}
            onUserUpdated={(updated) => setUser(updated)}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (>= 44px tap targets) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 h-16"
      >
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'overview' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>Predict</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('observatory')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'observatory' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
          }`}
        >
          <Box className="w-4 h-4" />
          <span>3D View</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('benchmarks')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'benchmarks' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Models</span>
        </button>
        <button
          type="button"
          onClick={() => (user ? setActiveTab('workspace') : setShowAuthModal(true))}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'workspace' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
          }`}
        >
          <UserIcon className="w-4 h-4" />
          <span>{user ? user.role : 'Sign In'}</span>
        </button>
      </nav>

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <AuthPortal
            adminClaimed={adminClaimed}
            hasEnvPasscode={hasEnvPasscode}
            onAuthenticated={handleAuthenticated}
            onClose={() => setShowAuthModal(false)}
          />
        </div>
      )}
    </div>
  );
}
