import React from 'react';
import { Card, CardHead } from '@/components/ui';
import type { CodingPerformanceSummary } from '../../../types';

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}%`;
}

export interface CodingPerformanceCardProps {
  coding: CodingPerformanceSummary;
}

export default function CodingPerformanceCard({ coding }: CodingPerformanceCardProps) {
  const hasCoding = coding.totalSubmissions > 0;

  return (
    <Card>
      <CardHead
        title="Coding performance"
        subtitle="Aggregate acceptance rates, status counts, and test-case pass rates from persisted coding submissions (source code and hidden test details are excluded)."
      />

      {!hasCoding ? (
        <div className="bg-surface-2 border border-line rounded-lg px-4 py-8 text-center text-[13px] text-muted">
          <i className="ti ti-code text-xl text-primary block mb-2" aria-hidden="true" />
          No coding submission records are available for this report yet.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Status & aggregate metrics */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="bg-surface-2 border border-line rounded-lg p-3 col-span-2 md:col-span-1">
              <div className="text-[11px] text-muted font-medium">Acceptance rate</div>
              <div className="text-[20px] font-bold text-primary tabular-nums mt-0.5">
                {fmtPct(coding.acceptanceRatePct)}
              </div>
              <div className="text-[10.5px] text-muted">
                {coding.acceptanceRatePct === null ? 'No graded runs' : 'Of graded runs'}
              </div>
            </div>

            <div className="bg-surface-2 border border-line rounded-lg p-3 col-span-2 md:col-span-1">
              <div className="text-[11px] text-muted font-medium">Test-case pass</div>
              <div className="text-[20px] font-bold text-foreground tabular-nums mt-0.5">
                {fmtPct(coding.testCasePassRatePct)}
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                {coding.totalTestsCount > 0
                  ? `${coding.totalTestsPassed}/${coding.totalTestsCount} tests`
                  : 'Unavailable'}
              </div>
            </div>

            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium">Accepted</div>
              <div className="text-[20px] font-bold text-accent tabular-nums mt-0.5">{coding.acceptedCount}</div>
            </div>

            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium">Partial</div>
              <div className="text-[20px] font-bold text-warning tabular-nums mt-0.5">{coding.partialCount}</div>
            </div>

            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium">Failed</div>
              <div className="text-[20px] font-bold text-danger tabular-nums mt-0.5">{coding.failedCount}</div>
            </div>

            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium">Submitted only</div>
              <div className="text-[20px] font-bold text-foreground tabular-nums mt-0.5">{coding.submittedOnlyCount}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Language breakdown */}
            <div>
              <h4 className="text-[12.5px] font-semibold text-foreground mb-2 m-0">By programming language</h4>
              {coding.byLanguage.length === 0 ? (
                <div className="text-[12.5px] text-muted">No language breakdown available.</div>
              ) : (
                <div className="overflow-x-auto border border-line rounded-lg">
                  <table className="w-full border-collapse min-w-[380px]">
                    <thead>
                      <tr className="bg-surface-2">
                        <th className="px-3 py-2 text-left text-[11px] font-bold text-muted uppercase">Language</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Subs</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Accepted</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Accept %</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Test %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coding.byLanguage.map(row => (
                        <tr key={row.language} className="border-t border-line">
                          <td className="px-3 py-2 text-[12.5px] font-semibold text-foreground uppercase">{row.language}</td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums text-foreground">{row.submissions}</td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums text-accent">{row.acceptedCount}</td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums font-medium text-foreground">
                            {fmtPct(row.acceptanceRatePct)}
                          </td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums text-muted">
                            {fmtPct(row.testCasePassRatePct)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Difficulty breakdown */}
            <div>
              <h4 className="text-[12.5px] font-semibold text-foreground mb-2 m-0">By difficulty level</h4>
              {coding.byDifficulty.length === 0 ? (
                <div className="text-[12.5px] text-muted">No difficulty breakdown available.</div>
              ) : (
                <div className="overflow-x-auto border border-line rounded-lg">
                  <table className="w-full border-collapse min-w-[380px]">
                    <thead>
                      <tr className="bg-surface-2">
                        <th className="px-3 py-2 text-left text-[11px] font-bold text-muted uppercase">Difficulty</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Subs</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Accepted</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Accept %</th>
                        <th className="px-3 py-2 text-right text-[11px] font-bold text-muted uppercase">Test %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coding.byDifficulty.map(row => (
                        <tr key={row.difficulty} className="border-t border-line">
                          <td className="px-3 py-2 text-[12.5px] font-semibold text-foreground">{row.difficulty}</td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums text-foreground">{row.submissions}</td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums text-accent">{row.acceptedCount}</td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums font-medium text-foreground">
                            {fmtPct(row.acceptanceRatePct)}
                          </td>
                          <td className="px-3 py-2 text-[12.5px] text-right tabular-nums text-muted">
                            {fmtPct(row.testCasePassRatePct)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
