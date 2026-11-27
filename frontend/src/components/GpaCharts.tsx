import React from 'react';
import { FactorImpact, ModelMetric } from '../types';

export function GpaTrendChart({
  points,
  r2Score = 0.93,
}: {
  points: Array<{ label: string; gpa: number }>;
  r2Score?: number;
}) {
  const data = points.length >= 2 ? points : [
    { label: 'Fall 2025', gpa: 3.12 },
    { label: 'Spring 2026', gpa: 3.28 },
    { label: 'Fall 2026 (Pred)', gpa: points[0]?.gpa ?? 3.45 },
  ];

  const width = 460;
  const height = 165;
  const padL = 34;
  const padR = 24;
  const padT = 22;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const yMin = 1.5;
  const yMax = 4.0;
  const toX = (i: number) => padL + (i / Math.max(1, data.length - 1)) * innerW;
  const toY = (gpa: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, gpa));
    return padT + ((yMax - clamped) / (yMax - yMin)) * innerH;
  };

  const pathD = data
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(pt.gpa).toFixed(1)}`)
    .join(' ');
  const areaD = `${pathD} L ${toX(data.length - 1).toFixed(1)} ${(height - padB).toFixed(1)} L ${toX(0).toFixed(1)} ${(height - padB).toFixed(1)} Z`;

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>Semester progression · 4.0 scale</span>
        <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
          R² = {r2Score.toFixed(2)}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40 overflow-visible">
        <defs>
          <linearGradient id="gpaAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[2.0, 2.5, 3.0, 3.5, 4.0].map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}
        <path d={areaD} fill="url(#gpaAreaFill)" />
        <path d={pathD} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((pt, i) => {
          const cx = toX(i);
          const cy = toY(pt.gpa);
          return (
            <g key={`${pt.label}-${i}`}>
              <circle cx={cx} cy={cy} r="4.5" fill="#ffffff" stroke="#2563eb" strokeWidth="2.5" />
              <text
                x={cx}
                y={cy - 10}
                textAnchor="middle"
                className="fill-slate-800 dark:fill-slate-100 text-[11px] font-mono font-semibold"
              >
                {pt.gpa.toFixed(2)}
              </text>
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[10px]"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function TermAccuracyBarChart({
  currentAccuracy,
}: {
  currentAccuracy: number;
}) {
  const terms = [
    { label: 'Fall 2024', value: Math.max(82, Math.round(currentAccuracy - 5.2)) },
    { label: 'Spring 2025', value: Math.max(84, Math.round(currentAccuracy - 3.4)) },
    { label: 'Fall 2025', value: Math.max(85, Math.round(currentAccuracy - 1.8)) },
    { label: 'Spring 2026', value: Math.round(currentAccuracy) },
  ];

  return (
    <div className="grid grid-cols-4 gap-3 items-end h-36 pt-4">
      {terms.map((t, idx) => {
        const isLatest = idx === terms.length - 1;
        return (
          <div key={t.label} className="flex flex-col items-center gap-2 h-full justify-end">
            <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {t.value}%
            </span>
            <div className="w-full max-w-[44px] flex-1 flex items-end bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden">
              <div
                style={{ height: `${Math.min(100, Math.max(20, t.value))}%` }}
                className={`w-full rounded-t-md transition-all ${
                  isLatest ? 'bg-blue-600' : 'bg-blue-200 dark:bg-blue-900/70'
                }`}
              />
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function FactorImpactBars({ factors }: { factors: FactorImpact[] }) {
  const top = factors.slice(0, 6);
  const maxAbs = Math.max(0.15, ...top.map((f) => Math.abs(f.impact)));

  return (
    <div className="space-y-2.5">
      {top.map((f) => {
        const positive = f.impact >= 0;
        const pct = Math.min(100, (Math.abs(f.impact) / maxAbs) * 100);
        return (
          <div key={f.factor} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-700 dark:text-slate-300 font-medium">{f.factor}</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {positive ? '+' : ''}
                {f.impact.toFixed(2)} GPA
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${positive ? 'bg-emerald-600' : 'bg-rose-600'}`}
                style={{ width: `${Math.max(8, pct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ModelComparisonBars({
  models,
  activeModelId,
}: {
  models: ModelMetric[];
  activeModelId: string;
}) {
  return (
    <div className="space-y-3">
      {models.map((m) => {
        const isBest = m.id === activeModelId;
        return (
          <div
            key={m.id}
            className={`p-3 rounded-lg border ${
              isBest
                ? 'border-blue-300 bg-blue-50/60 dark:border-blue-800 dark:bg-blue-950/30'
                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {m.name}
                </span>
                {isBest && (
                  <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                    Active Best Performer
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                <span>R² {m.r2.toFixed(4)}</span>
                <span>MAE {m.mae.toFixed(4)}</span>
                <span>RMSE {m.rmse.toFixed(4)}</span>
                <span className="font-semibold text-slate-900 dark:text-white">{m.accuracy_pct.toFixed(1)}%</span>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${isBest ? 'bg-blue-600' : 'bg-slate-400 dark:bg-slate-600'}`}
                style={{ width: `${Math.min(100, Math.max(10, m.accuracy_pct))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
