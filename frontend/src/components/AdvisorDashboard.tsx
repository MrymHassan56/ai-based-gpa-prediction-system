import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Download,
  Flag,
  Send,
  ShieldAlert,
  Search,
  X,
} from 'lucide-react';
import { CohortStudent, CounsellingSession, UserProfile } from '../types';
import { FactorImpactBars } from './GpaCharts';
import { exportPredictionsCsv, exportPredictionsPdf, exportPredictionsXlsx } from '../utils/exportReports';

interface AdvisorDashboardProps {
  token: string;
  user: UserProfile;
  onNotificationsSync?: (unreadCount: number) => void;
}

export function AdvisorDashboard({ token, user, onNotificationsSync }: AdvisorDashboardProps) {
  const [students, setStudents] = useState<CohortStudent[]>([]);
  const [sessions, setSessions] = useState<CounsellingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [riskFilter, setRiskFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CohortStudent | null>(null);

  // Intervention messaging & counselling state
  const [msgSubject, setMsgSubject] = useState('Academic Advising Follow-up');
  const [msgBody, setMsgBody] = useState('');
  const [sessionDate, setSessionDate] = useState('2026-12-02 10:30');
  const [sessionTopic, setSessionTopic] = useState('Mid-Semester GPA Recovery Plan');
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchCaseload = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ risk: riskFilter, search });
      const res = await fetch(`/api/advisor/students?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setStudents(data.students || []);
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
    fetchCaseload();
  }, [token, riskFilter]);

  const handleToggleFlag = async (student: CohortStudent) => {
    if (!student.user_id) return;
    const nextFlag = !student.flagged_for_review;
    await fetch('/api/advisor/flag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ student_id: student.user_id, flagged: nextFlag }),
    });
    setActionNotice(
      nextFlag
        ? `${student.full_name} flagged for intervention review.`
        : `Intervention flag cleared for ${student.full_name}.`
    );
    await fetchCaseload();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected?.user_id || !msgBody.trim()) return;
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ receiver_id: selected.user_id, subject: msgSubject, body: msgBody }),
    });
    if (res.ok) {
      setMsgBody('');
      setActionNotice(`Intervention message delivered to ${selected.full_name}.`);
    }
  };

  const handleScheduleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected?.user_id) return;
    const res = await fetch('/api/advisor/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        student_id: selected.user_id,
        scheduled_at: sessionDate,
        topic: sessionTopic,
      }),
    });
    if (res.ok) {
      setActionNotice(`Counselling session scheduled with ${selected.full_name} on ${sessionDate}.`);
      await fetchCaseload();
    }
  };

  const visibleStudents = students.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (s.full_name || '').toLowerCase().includes(q) ||
      (s.student_code || '').toLowerCase().includes(q) ||
      (s.department || '').toLowerCase().includes(q)
    );
  });

  const highCount = students.filter((s) => s.risk_level === 'High').length;
  const medCount = students.filter((s) => s.risk_level === 'Medium').length;
  const lowCount = students.filter((s) => s.risk_level === 'Low').length;

  const renderRiskBadge = (risk?: string) => {
    if (risk === 'High') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>High Risk</span>
        </span>
      );
    }
    if (risk === 'Medium') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Medium Risk</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Low Risk</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Academic Advisor Caseload · {user.department}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1 text-balance">
            A clearer view of your assigned students.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportPredictionsCsv(visibleStudents, 'advisor_caseload.csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportPredictionsXlsx(visibleStudents, 'advisor_caseload.xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportPredictionsPdf(visibleStudents, 'Advisor Caseload Risk Report', 'advisor_caseload.pdf')
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-2 text-xs font-medium text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Assigned Students</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{students.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-rose-700 dark:text-rose-400 font-medium">High Risk Priority</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-rose-700 dark:text-rose-400">
            {highCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">Medium Watchlist</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-700 dark:text-amber-400">
            {medCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">On Track (Low)</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
            {lowCount}
          </div>
        </div>
      </div>

      {actionNotice && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="text-blue-600 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(['All', 'High', 'Medium', 'Low'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setRiskFilter(tier)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                riskFilter === tier
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tier === 'All' ? 'All Students' : `${tier} Risk`}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, or department..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      {/* Assigned Students Table (SDD Figure 3.7) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Student ID</th>
                <th className="py-3 px-4 text-right">Current GPA</th>
                <th className="py-3 px-4 text-right">Attendance</th>
                <th className="py-3 px-4 text-right">Predicted GPA</th>
                <th className="py-3 px-4">Risk Level</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                    Loading student predictions...
                  </td>
                </tr>
              ) : visibleStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                    No assigned students match the current filter.
                  </td>
                </tr>
              ) : (
                visibleStudents.map((s) => (
                  <tr
                    key={s.student_code || s.user_id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{s.full_name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{s.department}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {s.student_code}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {s.previous_gpa != null ? Number(s.previous_gpa).toFixed(2) : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {s.attendance != null ? `${Number(s.attendance).toFixed(0)}%` : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {s.predicted_gpa != null ? Number(s.predicted_gpa).toFixed(2) : '-'}
                    </td>
                    <td className="py-3 px-4">{renderRiskBadge(s.risk_level)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleFlag(s)}
                          title="Flag for intervention"
                          className={`p-2 rounded-lg border text-xs ${
                            s.flagged_for_review
                              ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelected(s)}
                          className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                        >
                          View Details
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upcoming Counselling Sessions */}
      {sessions.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            Scheduled Counselling Sessions
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sessions.map((sess) => (
              <div
                key={sess.session_id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {sess.student_name} ({sess.student_code})
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{sess.topic}</div>
                </div>
                <span className="text-xs font-mono text-blue-600 dark:text-blue-400 shrink-0">
                  {sess.scheduled_at}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Student Intervention Drawer Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 h-full overflow-y-auto p-6 border-l border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono text-slate-500">{selected.student_code} · {selected.department}</div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{selected.full_name}</h2>
                <div className="mt-2">{renderRiskBadge(selected.risk_level)}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Previous GPA</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                  {Number(selected.previous_gpa).toFixed(2)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Predicted GPA</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-blue-600">
                  {Number(selected.predicted_gpa).toFixed(2)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">Attendance</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                  {Number(selected.attendance).toFixed(0)}%
                </div>
              </div>
            </div>

            {selected.factor_breakdown && selected.factor_breakdown.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                  Factor Impact Breakdown
                </h3>
                <FactorImpactBars factors={selected.factor_breakdown} />
              </div>
            )}

            {/* Send Personalized Message (FR-5.2) */}
            <form onSubmit={handleSendMessage} className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Send Intervention Message</h3>
              <input
                type="text"
                required
                value={msgSubject}
                onChange={(e) => setMsgSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                required
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Write personalized academic advice for this student..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Message</span>
              </button>
            </form>

            {/* Schedule Counselling Session (SDD 2.5.2) */}
            <form onSubmit={handleScheduleSession} className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Schedule Counselling Session</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  placeholder="YYYY-MM-DD HH:MM"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  required
                  value={sessionTopic}
                  onChange={(e) => setSessionTopic(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Schedule Session</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
