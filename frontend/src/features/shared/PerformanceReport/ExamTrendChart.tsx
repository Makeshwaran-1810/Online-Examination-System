import React from 'react';
import { Card, CardHead } from '@/components/ui';
import type { ExamHistoryItem, PerformanceTrendDirection } from '../../../types';

export interface ExamTrendChartProps {
  history: ExamHistoryItem[];
  trendAvailable: boolean;
  trendDirection: PerformanceTrendDirection;
  trendDeltaPct: number | null;
}

export default function ExamTrendChart({
  history,
  trendAvailable,
  trendDirection,
  trendDeltaPct,
}: ExamTrendChartProps) {
  const scored = history.filter(item => item.maxScore > 0);
  const canPlot = trendAvailable && scored.length >= 2;

  const width = 640;
  const height = 210;
  const padL = 40;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = canPlot
    ? scored.map((item, idx) => {
        const x = padL + (scored.length === 1 ? plotW / 2 : (idx / (scored.length - 1)) * plotW);
        const clampedPct = Math.min(Math.max(item.percentage, 0), 100);
        const y = padT + (1 - clampedPct / 100) * plotH;
        return { x, y, item };
      })
    : [];

  const polyline = points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <Card>
      <CardHead
        title="Performance trend"
        subtitle={
          canPlot
            ? `${trendDirection.charAt(0) + trendDirection.slice(1).toLowerCase()} across ${scored.length} released exams${
                trendDeltaPct != null ? ` (${trendDeltaPct > 0 ? '+' : ''}${trendDeltaPct.toFixed(1)} pts)` : ''
              }`
            : 'Historical trend appears once at least 2 released graded exams are available.'
        }
      />

      {!canPlot ? (
        <div className="bg-surface-2 border border-line rounded-lg px-4 py-8 text-center text-[13px] text-muted">
          <i className="ti ti-chart-line text-xl text-primary block mb-2" aria-hidden="true" />
          Insufficient historical data to compute a reliable trend ({scored.length} released graded exam{scored.length === 1 ? '' : 's'} available).
        </div>
      ) : (
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[420px] max-w-full h-auto"
            role="img"
            aria-label="Exam score percentage trend across released exams"
          >
            {[0, 25, 50, 75, 100].map(tick => {
              const y = padT + (1 - tick / 100) * plotH;
              return (
                <g key={tick}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--line, #E8E1E4)" strokeDasharray="3 3" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--tx2, #77717A)">
                    {tick}%
                  </text>
                </g>
              );
            })}

            <polyline
              fill="none"
              stroke="#701F3B"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyline}
            />

            {points.map((p, idx) => {
              const titleLabel = p.item.examTitle
                ? p.item.examTitle.length > 14
                  ? `${p.item.examTitle.slice(0, 13)}…`
                  : p.item.examTitle
                : `Exam ${idx + 1}`;
              return (
                <g key={p.item.resultId ?? idx}>
                  <circle cx={p.x} cy={p.y} r="4.5" fill="#701F3B" stroke="#FFFFFF" strokeWidth="1.5">
                    <title>
                      {`${p.item.examTitle || `Exam ${idx + 1}`}: ${p.item.percentage.toFixed(1)}% (${p.item.totalScore}/${p.item.maxScore})`}
                    </title>
                  </circle>
                  <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="10" fontWeight="600" fill="#343039">
                    {p.item.percentage.toFixed(0)}%
                  </text>
                  <text x={p.x} y={height - 10} textAnchor="middle" fontSize="10" fill="#77717A">
                    {titleLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </Card>
  );
}
