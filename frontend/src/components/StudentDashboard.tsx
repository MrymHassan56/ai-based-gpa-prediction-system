import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Calendar,
  MessageSquare,
} from 'lucide-react';
import {
  AcademicRecord,
  CounsellingSession,
  DirectMessage,
  ModelSummary,
  PredictionResult,
  UserProfile,
} from '../types';
import { FactorImpactBars, GpaTrendChart } from './GpaCharts';

interface StudentDashboardProps {
  token: string;
  user: UserProfile;
  modelSummary: ModelSummary;
  onNotificationsSync?: (unreadCount: number) => void;
}

export function StudentDashboard({
  token,
  user,
  modelSummary,
  onNotificationsSync,
}: StudentDashboardProps) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form inputs (FR-3.5)
  const [previousGpa, setPreviousGpa] = useState('3.35');
  const [attendance, setAttendance] = useState('92');
  const [studyHours, setStudyHours] = useState('18');
  const [quizScores, setQuizScores] = useState('85');
  const [assignmentScores, setAssignmentScores] = useState('87');
  const [midtermMarks, setMidtermMarks] = useState('84');
  const [tutoring, setTutoring] = useState(false);
  const [extracurricular, setExtracurricular] = useState(true);
  const [selectedModelId, setSelectedModelId] = useState(modelSummary.best_model_id);

  const [latestPrediction, setLatestPrediction] = useState<PredictionResult | null>(null);
  const [predictionsHistory, setPredictionsHistory] = useState<PredictionResult[]>([]);
  const [records, setRecords] = useState<AcademicRecord[]>([]);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [sessions, setSessions] = useState<CounsellingSession[]>([]);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/student/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        if (data.latest_record) {
          setPreviousGpa(String(data.latest_record.previous_gpa));
          setAttendance(String(data.latest_record.attendance));
          setStudyHours(String(data.latest_record.study_hours_week));
          setQuizScores(String(data.latest_record.quiz_scores));
          setAssignmentScores(String(data.latest_record.assignment_scores));
          setMidtermMarks(String(data.latest_record.midterm_marks));
          setTutoring(Boolean(data.latest_record.tutoring));
          setExtracurricular(Boolean(data.latest_record.extracurricular));
        }
        setLatestPrediction(data.latest_prediction);
        setPredictionsHistory(data.predictions || []);
        setRecords(data.records || []);
        setMessages(data.messages || []);
        setSessions(data.sessions || []);
        if (onNotificationsSync && Array.isArray(data.notifications)) {
          onNotificationsSync(data.notifications.filter((n: { is_read: number }) => !n.is_read).length);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [token]);

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/student/predict', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          semester: user.semester || 'Fall 2026',
          previous_gpa: Number(previousGpa),
          attendance: Number(attendance),
          study_hours_week: Number(studyHours),
          quiz_scores: Number(quizScores),
          assignment_scores: Number(assignmentScores),
          midterm_marks: Number(midtermMarks),
          tutoring,
          extracurricular,
          model_id: selectedModelId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Prediction failed.');
        return;
      }
      setLatestPrediction(data);
      await loadDashboard();
    } catch {
      setError('Failed to connect to prediction service.');
    } finally {
      setSubmitting(false);
    }
  };

  const riskBadge = (risk?: string) => {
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

  const trendPoints = [
    ...records
      .slice(0, 3)
      .reverse()
      .map((r, idx) => ({ label: r.semester || `Term ${idx + 1}`, gpa: Number(r.previous_gpa) })),
    ...(latestPrediction ? [{ label: 'Predicted', gpa: Number(latestPrediction.predicted_gpa) }] : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header Overview */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Student Academic Overview · {user.department} · {user.semester}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1 text-balance">
            A clearer view of your potential, {user.full_name.split(' ')[0]}.
          </h1>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Student ID: {user.student_code || `U-${user.user_id}`}
        </div>
      </div>

      {/* Main 2-column Split matching SDD Figure 3.6 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Academic Data */}
        <form
          onSubmit={handlePredict}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Input Academic Data</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enter your current semester indicators for a real-time ML GPA forecast.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Previous GPA (0.0 – 4.0)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="4"
                required
                value={previousGpa}
                onChange={(e) => setPreviousGpa(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Attendance %
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                value={attendance}
                onChange={(e) => setAttendance(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Study Hours / Week
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="60"
                required
                value={studyHours}
                onChange={(e) => setStudyHours(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Quiz Scores (/100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                value={quizScores}
                onChange={(e) => setQuizScores(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Assignment Scores (/100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                value={assignmentScores}
                onChange={(e) => setAssignmentScores(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Midterm Marks (/100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                value={midtermMarks}
                onChange={(e) => setMidtermMarks(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={tutoring}
                onChange={(e) => setTutoring(e.target.checked)}
                className="rounded border-slate-300 accent-blue-600"
              />
              <span>Attending Peer Tutoring</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={extracurricular}
                onChange={(e) => setExtracurricular(e.target.checked)}
                className="rounded border-slate-300 accent-blue-600"
              />
              <span>Extracurricular Activity</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              ML Prediction Model
            </label>
            <select
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium"
            >
              {modelSummary.models_comparison.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (Acc: {m.accuracy_pct.toFixed(1)}% · R²: {m.r2.toFixed(3)})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-60 min-h-[44px]"
          >
            <span>{submitting ? 'Predicting GPA...' : 'Predict My GPA'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Right: Prediction Result + Trend Chart + Factor Explainability */}
        <div className="lg:col-span-7 space-y-5">
          {/* Prediction Result Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            {loading ? (
              <div className="h-28 flex items-center justify-center text-sm text-slate-400">
                Loading prediction profile...
              </div>
            ) : latestPrediction ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Your Prediction · {latestPrediction.algorithm_used} ({latestPrediction.model_version})
                  </span>
                  {riskBadge(latestPrediction.risk_level)}
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                    {Number(latestPrediction.predicted_gpa).toFixed(2)}
                  </span>
                  <span className="text-lg font-mono text-slate-400">/ 4.00</span>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                  {latestPrediction.risk_level === 'Low' &&
                    "You're on track for a strong semester. Maintain your attendance and weekly study rhythm."}
                  {latestPrediction.risk_level === 'Medium' &&
                    'Moderate risk detected. Targeted improvements in weekly quizzes and study hours can raise your GPA above 3.00.'}
                  {latestPrediction.risk_level === 'High' &&
                    'Early warning triggered: your current indicators place you at academic probation risk. Review recommendations and connect with your advisor.'}
                </p>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Model Accuracy: {Number(latestPrediction.accuracy_score).toFixed(1)}%</span>
                  <span>Predictions Logged: {predictionsHistory.length}</span>
                </div>
              </div>
            ) : (
              <div className="py-4">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">No prediction generated yet</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Submit your current attendance, study hours, quiz, and assignment scores on the left to generate your first AI GPA forecast.
                </p>
              </div>
            )}
          </div>

          {/* GPA Trend Chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Your GPA Trend</h3>
            <GpaTrendChart points={trendPoints} r2Score={modelSummary.best_metrics.r2} />
          </div>
        </div>
      </div>

      {/* Personalized Recommendations + Factor Attribution (BO-4 & FR-3.4) */}
      {latestPrediction && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
              Key Factors Influencing Your Predicted GPA
            </h3>
            <FactorImpactBars factors={latestPrediction.factor_breakdown || []} />
          </div>

          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
              Small Habits, Meaningful Progress (Recommendations)
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              {(latestPrediction.recommendations || []).map((rec, i) => (
                <li key={i} className="pb-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  {rec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Advisor Messages & Counselling Sessions (Module 2 & 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <MessageSquare className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Advisor Messages</h3>
          </div>
          {messages.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No advisor messages yet.</p>
          ) : (
            <div className="space-y-3">
              {messages.map((m) => (
                <div key={m.message_id} className="pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{m.sender_name}</span>
                    <span className="font-mono">{m.created_at.slice(0, 10)}</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white mt-0.5">{m.subject}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{m.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Scheduled Counselling Sessions</h3>
          </div>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No counselling sessions scheduled.</p>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div key={s.session_id} className="pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">{s.topic}</span>
                    <span className="font-mono text-blue-600 dark:text-blue-400">{s.scheduled_at}</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Advisor: {s.advisor_name} · {s.status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
