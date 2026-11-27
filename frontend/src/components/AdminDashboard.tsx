import React, { useEffect, useState } from 'react';
import {
  Check,
  Ban,
  RefreshCw,
  Upload,
  Download,
  SlidersHorizontal,
  ShieldCheck,
  FileSpreadsheet,
} from 'lucide-react';
import { ModelSummary, SystemLogItem, UserProfile } from '../types';
import { ModelComparisonBars, TermAccuracyBarChart } from './GpaCharts';
import { exportPredictionsCsv, exportPredictionsPdf, exportPredictionsXlsx, ExportRow } from '../utils/exportReports';

interface AdminDashboardProps {
  token: string;
  onModelUpdated: (model: ModelSummary) => void;
}

type AdminSection = 'operations' | 'users' | 'models' | 'logs';

export function AdminDashboard({ token, onModelUpdated }: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('operations');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<SystemLogItem[]>([]);
  const [artifact, setArtifact] = useState<ModelSummary | null>(null);
  const [predictionsReport, setPredictionsReport] = useState<ExportRow[]>([]);
  const [riskStats, setRiskStats] = useState<Array<{ risk_level: string; count: number }>>([]);

  const [lowMin, setLowMin] = useState('3.00');
  const [medMin, setMedMin] = useState('2.30');

  // Upload & Retrain state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAdminOverview = async () => {
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setUsers(data.users || []);
      setLogs(data.logs || []);
      setArtifact(data.artifact);
      setPredictionsReport(data.predictions_report || []);
      setRiskStats(data.risk_stats || []);
      if (data.thresholds) {
        setLowMin(Number(data.thresholds.lowMin).toFixed(2));
        setMedMin(Number(data.thresholds.mediumMin).toFixed(2));
      }
    }
  };

  useEffect(() => {
    loadAdminOverview();
  }, [token]);

  const handleUserStatus = async (userId: number, accountStatus: string) => {
    setErrorMsg(null);
    const res = await fetch(`/api/admin/users/${userId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ account_status: accountStatus }),
    });
    if (res.ok) {
      setStatusMsg(`User #${userId} status updated to ${accountStatus}.`);
      await loadAdminOverview();
    }
  };

  const handleAssignAdvisor = async (studentId: number, advisorId: string) => {
    const res = await fetch(`/api/admin/users/${studentId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ assigned_advisor_id: advisorId ? Number(advisorId) : null }),
    });
    if (res.ok) {
      setStatusMsg(`Updated advisor assignment for Student #${studentId}.`);
      await loadAdminOverview();
    }
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        risk_low_min_gpa: Number(lowMin),
        risk_medium_min_gpa: Number(medMin),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || 'Could not update thresholds.');
      return;
    }
    setStatusMsg('Risk classification thresholds updated.');
    await loadAdminOverview();
  };

  const handleUploadOrRetrain = async (triggerRetrain: boolean) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let fileBase64: string | undefined;
      let fileName: string | undefined;
      if (selectedFile) {
        if (selectedFile.size > 20 * 1024 * 1024) {
          setErrorMsg('Dataset exceeds maximum 20 MB limit (FR-2.1).');
          return;
        }
        const buf = await selectedFile.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        fileBase64 = btoa(binary);
        fileName = selectedFile.name;
      }

      const res = await fetch('/api/admin/upload-retrain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          file_name: fileName,
          file_base64: fileBase64,
          trigger_retrain: triggerRetrain,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Operation failed.');
        return;
      }
      setStatusMsg(data.message);
      if (data.artifact) {
        setArtifact(data.artifact);
        onModelUpdated(data.artifact);
      }
      await loadAdminOverview();
    } catch {
      setErrorMsg('Failed to process dataset or retrain model.');
    } finally {
      setBusy(false);
    }
  };

  const pendingUsers = users.filter((u) => u.account_status === 'PENDING_ADMIN_VERIFICATION');
  const advisors = users.filter((u) => u.role === 'Advisor' && u.account_status === 'ACTIVE');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            System Administrator Dashboard · Governance & ML Lifecycle
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1 text-balance">
            Manage users, datasets, and model performance.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportPredictionsCsv(predictionsReport, 'institutional_gpa_report.csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportPredictionsXlsx(predictionsReport, 'institutional_gpa_report.xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportPredictionsPdf(
                predictionsReport,
                'Institutional GPA Prediction & Risk Audit Report',
                'institutional_gpa_report.pdf'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-2 text-xs font-medium text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF Report</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
        {(
          [
            ['operations', 'Upload & Retrain'],
            ['users', `User Management (${pendingUsers.length} Pending)`],
            ['models', '6-Model Benchmarks'],
            ['logs', 'Audit Logs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              section === key
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* SECTION 1: System Operations (Matches SDD Figure 3.8) */}
      {section === 'operations' && artifact && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Upload Academic Dataset */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Upload Academic Dataset</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Upload CSV or XLSX files (max 20 MB) to preprocess and update the ML training pool.
                </p>

                <label className="mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-8 text-center cursor-pointer hover:border-blue-500 transition-colors">
                  <Upload className="w-7 h-7 text-blue-600 mb-2" />
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {selectedFile ? selectedFile.name : 'Select Academic Dataset (CSV / XLSX)'}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Required columns: Student ID, Semester, Previous GPA, Attendance, Assignment Score
                  </span>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy || !selectedFile}
                  onClick={() => handleUploadOrRetrain(false)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Validate & Preprocess</span>
                </button>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  Current Pool: {artifact.total_records.toLocaleString()} records (80/20 split)
                </span>
              </div>
            </div>

            {/* Right: Model Performance & Retraining */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Model Performance</h2>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {artifact.meets_accuracy_target ? 'Target >= 85% Met' : 'Below 85% Target'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Active model: {artifact.best_model_name} · Version {artifact.version}
                </p>

                <div className="mt-4 flex items-baseline gap-3">
                  <span className="text-4xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {artifact.best_metrics.accuracy_pct.toFixed(1)}%
                  </span>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    R² {artifact.best_metrics.r2.toFixed(4)} · MAE {artifact.best_metrics.mae.toFixed(4)} · RMSE {artifact.best_metrics.rmse.toFixed(4)}
                  </span>
                </div>

                <div className="mt-3">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Accuracy by Term
                  </div>
                  <TermAccuracyBarChart currentAccuracy={artifact.best_metrics.accuracy_pct} />
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => handleUploadOrRetrain(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm py-2.5 px-4 transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                <span>{busy ? 'Retraining ML Pipeline...' : 'Retrain Model with New Data'}</span>
              </button>
            </div>
          </div>

          {/* Risk Threshold Configuration + Cohort Risk Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveThresholds}
              className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Configurable Risk Classification Thresholds (FR-3.3)
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Low Risk Min GPA (&ge;)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="1.0"
                    max="4.0"
                    value={lowMin}
                    onChange={(e) => setLowMin(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Medium Risk Min GPA (&ge;)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.5"
                    max="3.5"
                    value={medMin}
                    onChange={(e) => setMedMin(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2"
              >
                Save Thresholds
              </button>
            </form>

            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                Institutional Risk Distribution
              </h3>
              <div className="grid grid-cols-3 gap-3">
                {(['Low', 'Medium', 'High'] as const).map((tier) => {
                  const found = riskStats.find((r) => r.risk_level === tier)?.count ?? 0;
                  const tone =
                    tier === 'High'
                      ? 'text-rose-700 dark:text-rose-400'
                      : tier === 'Medium'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400';
                  return (
                    <div
                      key={tier}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    >
                      <div className={`text-xs font-semibold ${tone}`}>{tier} Risk</div>
                      <div className="text-2xl font-bold font-mono tabular-nums mt-1">{found}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: User Account Management (FR-1.5) */}
      {section === 'users' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role & Dept</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Assigned Advisor</th>
                  <th className="py-3 px-4 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{u.full_name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {u.role} · {u.department}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono font-semibold">{u.account_status}</td>
                    <td className="py-3 px-4">
                      {u.role === 'Student' ? (
                        <select
                          value={u.assigned_advisor_id || ''}
                          onChange={(e) => handleAssignAdvisor(u.user_id, e.target.value)}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        >
                          <option value="">Unassigned (Pool)</option>
                          {advisors.map((adv) => (
                            <option key={adv.user_id} value={adv.user_id}>
                              {adv.full_name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.role !== 'Admin' && (
                        <div className="inline-flex items-center gap-1.5">
                          {u.account_status !== 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => handleUserStatus(u.user_id, 'ACTIVE')}
                              className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                          )}
                          {u.account_status === 'PENDING_ADMIN_VERIFICATION' && (
                            <button
                              type="button"
                              onClick={() => handleUserStatus(u.user_id, 'REJECTED')}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium"
                            >
                              Reject
                            </button>
                          )}
                          {u.account_status !== 'BANNED' && (
                            <button
                              type="button"
                              onClick={() => handleUserStatus(u.user_id, 'BANNED')}
                              className="inline-flex items-center gap-1 rounded border border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-400 px-2.5 py-1 text-xs font-medium"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Ban</span>
                            </button>
                          )}
                        </div>
                      )}
                      {u.role === 'Admin' && (
                        <span className="inline-flex items-center gap-1 text-xs text-blue-600 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>System Admin</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 3: 6-Algorithm ML Comparison (FR-3.1) */}
      {section === 'models' && artifact && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Supervised ML Algorithms Evaluation (80/20 Train-Test Split)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Trained on {artifact.train_records} records and evaluated on {artifact.test_records} hold-out records.
            </p>
          </div>
          <ModelComparisonBars
            models={artifact.models_comparison}
            activeModelId={artifact.best_model_id}
          />
        </div>
      )}

      {/* SECTION 4: Audit Logs (Table 4.4) */}
      {section === 'logs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action Performed</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {logs.map((l) => (
                  <tr key={l.log_id}>
                    <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {l.created_at}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                      {l.actor_name || l.actor_role}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                      {l.action_performed}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{l.details || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
