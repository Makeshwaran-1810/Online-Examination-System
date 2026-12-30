import React from 'react';
import { Badge } from '../../../components/Badge/Badge';
import type { PerformanceSummary, PerformanceTrendDirection } from '../../../types';

const TREND_META: Record<PerformanceTrendDirection, { label: string; cls: string; icon: string }> = {
  IMPROVING: { label: 'Improving', cls: 'b-green', icon: 'ti-trending-up' },
  STABLE: { label: 'Stable', cls: 'b-blue', icon: 'ti-minus' },
  DECLINING: { label: 'Declining', cls: 'b-red', icon: 'ti-trending-down' },
  INSUFFICIENT_DATA: { label: 'Insufficient data', cls: 'b-purple', icon: 'ti-info-circle' },
};

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}%`;
}

function fmtSigned(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  const sign = value > 0 ? '+' : '';
  return ` (${sign}${value.toFixed(1)} pts)`;
}

export interface PerformanceSummaryHeaderProps {
  studentName?: string | null;
  summary: PerformanceSummary;
  generatedAt?: string | null;
}

export default function PerformanceSummaryHeader({
  studentName,
  summary,
  generatedAt,
}: PerformanceSummaryHeaderProps) {
  const trend = TREND_META[summary.trendDirection] ?? TREND_META.INSUFFICIENT_DATA;

  const sections = [
    { label: 'MCQ', earned: summary.mcqEarnedMarks, max: summary.mcqMaxMarks, pct: summary.mcqPct },
    { label: 'Coding', earned: summary.codingEarnedMarks, max: summary.codingMaxMarks, pct: summary.codingPct },
    { label: 'SQL', earned: summary.sqlEarnedMarks, max: summary.sqlMaxMarks, pct: summary.sqlPct },
    { label: 'Web Dev', earned: summary.webEarnedMarks, max: summary.webMaxMarks, pct: summary.webPct },
  ];

  const generatedLabel = generatedAt
    ? new Date(generatedAt).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="flex flex-col gap-4">
      {/* KPI strip */}
      <div className="bg-surface border border-line rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-line overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col gap-1 border-r lg:border-r-0 border-line">
          <span className="text-[11.5px] font-medium text-muted">Overall score</span>
          <span className="text-[26px] font-bold text-primary tabular-nums leading-tight">
            {fmtPct(summary.overallPct)}
          </span>
          <span className="text-[11.5px] text-muted tabular-nums">
            {summary.overallMaxMarks > 0
              ? `${summary.overallEarnedMarks} / ${summary.overallMaxMarks} marks`
              : 'No graded marks yet'}
          </span>
        </div>

        <div className="p-4 sm:p-5 flex flex-col gap-1">
          <span className="text-[11.5px] font-medium text-muted">Exams analyzed</span>
          <span className="text-[26px] font-bold text-foreground tabular-nums leading-tight">
            {summary.examsAnalyzed}
          </span>
          <span className="text-[11.5px] text-muted tabular-nums">
            {summary.examsAnalyzed > 0
              ? `${summary.examsPassed} passed (${fmtPct(summary.passRatePct)})`
              : 'Released exams only'}
          </span>
        </div>

        <div className="p-4 sm:p-5 flex flex-col gap-1 border-r lg:border-r-0 border-line">
          <span className="text-[11.5px] font-medium text-muted">Best / Lowest exam</span>
          <div className="text-[13px] font-semibold text-foreground leading-snug mt-0.5 truncate" title={summary.bestExamTitle ?? undefined}>
            {summary.bestExamPct != null ? (
              <span className="text-accent tabular-nums">{fmtPct(summary.bestExamPct)}</span>
            ) : '—'}
            {summary.bestExamTitle ? <span className="text-muted font-normal"> · {summary.bestExamTitle}</span> : null}
          </div>
          <div className="text-[11.5px] text-muted truncate" title={summary.lowestExamTitle ?? undefined}>
            {summary.lowestExamPct != null ? (
              <>Lowest: <span className="font-semibold text-foreground tabular-nums">{fmtPct(summary.lowestExamPct)}</span>{summary.lowestExamTitle ? ` · ${summary.lowestExamTitle}` : ''}</>
            ) : '—'}
          </div>
        </div>

        <div className="p-4 sm:p-5 flex flex-col gap-1.5">
          <span className="text-[11.5px] font-medium text-muted">Overall trend</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge cls={trend.cls}>
              <i className={`ti ${trend.icon} mr-1 text-[12px]`} aria-hidden="true" />
              {trend.label}
            </Badge>
          </div>
          <span className="text-[11px] text-muted">
            {summary.trendDirection === 'INSUFFICIENT_DATA'
              ? 'Needs ≥ 2 released exams'
              : `First vs. recent half${fmtSigned(summary.trendDeltaPct)}`}
          </span>
        </div>
      </div>

      {/* Section breakdown */}
      <div className="bg-surface border border-line rounded-xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3.5">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-foreground m-0">
              Section-wise performance{studentName ? ` — ${studentName}` : ''}
            </h3>
            <p className="text-[11.5px] text-muted mt-0.5 m-0">
              Calculated from released exam marks. Sections with zero maximum marks are shown as not assessed.
            </p>
          </div>
          {generatedLabel && (
            <span className="text-[11px] text-faint">Updated {generatedLabel}</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {sections.map(sec => {
            const assessed = sec.max > 0 && sec.pct !== null;
            const width = assessed ? Math.min(Math.max(sec.pct as number, 0), 100) : 0;
            const barColor = !assessed
              ? 'bg-surface-3'
              : (sec.pct as number) >= 75
                ? 'bg-accent'
                : (sec.pct as number) >= 50
                  ? 'bg-warning'
                  : 'bg-danger';

            return (
              <div key={sec.label} className="bg-surface-2 border border-line rounded-lg p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-foreground">{sec.label}</span>
                  <span className="text-[13px] font-bold text-foreground tabular-nums">
                    {assessed ? fmtPct(sec.pct) : '—'}
                  </span>
                </div>
                <div className="h-2 bg-surface rounded-full border border-line overflow-hidden">
                  <div className={`h-full rounded-full ${barColor}`} style={{ width: `${width}%` }} />
                </div>
                <div className="text-[11px] text-muted tabular-nums">
                  {assessed ? `${sec.earned} / ${sec.max} marks` : 'Not assessed'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
