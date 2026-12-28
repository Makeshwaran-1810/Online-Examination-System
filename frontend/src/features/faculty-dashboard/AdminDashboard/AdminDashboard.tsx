import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { byType, checkAccess } from '../../../utils/helpers';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead } from '../../../components/ui/Card';
import { fetchExamResults } from '../../../services/resultService';
import type { ExamResultSummary } from '../../../types';

/** Real score-band buckets, computed from fetched results. */
function bucketize(results: ExamResultSummary[]): Array<[string, number, string]> {
  const bands: Array<[string, string, (pct: number) => boolean]> = [
    ['90–100%', 'var(--ac3)', pct => pct >= 90],
    ['75–89%', 'var(--ac)', pct => pct >= 75 && pct < 90],
    ['60–74%', 'var(--warn)', pct => pct >= 60 && pct < 75],
    ['Below 60%', 'var(--danger)', pct => pct < 60],
  ];
  const total = results.length;
  return bands.map(([label, color, test]) => {
    const count = results.filter(r => test(r.pct)).length;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return [label, pct, color];
  });
}

export default function AdminDashboard() {
  const { state, dispatch } = useAuth();
  const { allQ, exams, users } = state;
  const mc = byType(allQ, 'mcq').length;
  const cc = byType(allQ, 'coding').length;
  const sc = byType(allQ, 'sql').length;
  const wc = byType(allQ, 'webdev').length;
  const studentCount = users.filter(u => u.role === 'student').length;
  const draftCount = exams.filter(e => e.status === 'draft').length;
  const pendingCount = exams.filter(e => e.status === 'pending_approval').length;
  const activeCount = exams.filter(e => e.status === 'active').length;
  const closedCount = exams.filter(e => e.status === 'closed').length;
  const rejectedCount = exams.filter(e => e.status === 'rejected').length;

  const [allResults, setAllResults] = useState<ExamResultSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const completedExams = exams.filter(e => e.status === 'active' || e.status === 'closed');

    if (completedExams.length === 0) {
      setAllResults([]);
      setLoading(false);
      return () => { cancelled = true; };
    }

    Promise.all(completedExams.map(e => fetchExamResults(e.id).catch(() => [] as ExamResultSummary[])))
      .then(lists => {
        if (cancelled) return;
        setAllResults(lists.flat());
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [exams]);

  const recent = React.useMemo(() => [...allResults].sort((a, b) => b.id - a.id).slice(0, 6), [allResults]);
  const distribution = React.useMemo(() => bucketize(allResults), [allResults]);
  const activeExams = React.useMemo(() => exams.filter(e => e.status === 'active'), [exams]);

  return (
    <div className="flex flex-col gap-5">
      {/* Page lead */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[24px] font-semibold text-foreground tracking-[-0.015em] m-0 leading-tight">
            Faculty overview
          </h2>
          <p className="text-[13.5px] text-muted mt-1 m-0 max-w-[60ch]">
            Manage assessments, question banks, live monitoring, and student progress.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge cls="b-green">{activeCount} active</Badge>
          <Badge cls="b-blue">{draftCount} draft</Badge>
          {pendingCount > 0 && <Badge cls="b-yellow">{pendingCount} pending</Badge>}
          {rejectedCount > 0 && <Badge cls="b-red">{rejectedCount} rejected</Badge>}
          {closedCount > 0 && <Badge cls="b-purple">{closedCount} closed</Badge>}
        </div>
      </div>

      {/* Primary hairline-divided metric ledger */}
      <div className="bg-surface border border-line rounded-lg shadow-card grid grid-cols-2 lg:grid-cols-6 divide-y lg:divide-y-0 lg:divide-x divide-line overflow-hidden">
        {([
          { label: 'Students', value: studentCount, color: 'var(--ac)' },
          { label: 'Exams', value: exams.length, color: 'var(--warn)' },
          { label: 'MCQ items', value: mc, color: 'var(--ac)' },
          { label: 'Coding items', value: cc, color: 'var(--ac3)' },
          { label: 'SQL items', value: sc, color: 'var(--warn)' },
          { label: 'Web dev items', value: wc, color: 'var(--ac2)' },
        ] as const).map((m, i) => (
          <div
            key={m.label}
            className={`px-4.5 py-4 flex flex-col justify-between gap-1.5 ${i % 2 === 1 ? 'border-l border-line lg:border-l-0' : ''}`}
          >
            <div className="text-[12px] text-muted font-medium truncate">{m.label}</div>
            <div
              className="font-sans text-[26px] font-semibold tracking-[-0.025em] leading-none tabular-nums"
              style={{ color: i < 2 ? 'var(--tx)' : m.color }}
            >
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Main two-column workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <Card className="mb-0">
          <CardHead
            title="Recent results"
            subtitle={recent.length > 0 ? `Latest ${recent.length} submission${recent.length !== 1 ? 's' : ''}` : undefined}
            action={
              <button
                type="button"
                onClick={() => dispatch({ type: 'GOTO_PAGE', page: 'results' })}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer bg-transparent border-0"
              >
                View all
              </button>
            }
          />
          {loading ? (
            <div className="text-center py-8 text-[13px] text-muted">Loading results…</div>
          ) : recent.length === 0 ? (
            <div className="text-center py-8 text-[13px] text-muted border-t border-line">
              Submissions appear here once students complete an exam.
            </div>
          ) : (
            <div className="overflow-x-auto border border-line rounded-md">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-surface-2">
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-semibold text-muted">Student</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-semibold text-muted">Score</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-semibold text-muted">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r, i) => (
                    <tr key={i} className="hover:bg-surface-2 transition-colors">
                      <td className="font-semibold px-3.5 py-2.5 text-[13px] border-t border-line text-foreground">
                        {r.studentName || 'Student'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line tabular-nums">
                        <span className={`font-semibold ${r.pct >= 80 ? 'text-accent' : r.pct >= 60 ? 'text-warning' : 'text-danger'}`}>
                          {r.pct}%
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                        <Badge cls={r.pass ? 'b-green' : 'b-red'}>{r.pass ? 'Pass' : 'Fail'}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="mb-0">
          <CardHead title="Score distribution" subtitle="Across active and closed exams" />
          {allResults.length === 0 && !loading && (
            <div className="text-[12.5px] text-muted mb-3">
              Score bands populate once students submit exams.
            </div>
          )}
          <div className="flex flex-col gap-3">
            {distribution.map(([l, v, c]) => (
              <div key={l}>
                <div className="flex justify-between text-[12.5px] mb-1 tabular-nums">
                  <span className="text-foreground font-medium">{l}</span>
                  <span className="font-semibold" style={{ color: c }}>{v}%</span>
                </div>
                <div className="h-1.5 bg-surface-2 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${v}%`, background: c }} />
                </div>
              </div>
            ))}
          </div>

          <div className="h-px bg-line my-5" />

          <div className="flex items-baseline justify-between mb-2.5">
            <div className="font-display text-[16px] font-semibold text-foreground">Active exams</div>
            <button
              type="button"
              onClick={() => dispatch({ type: 'GOTO_PAGE', page: 'exams' })}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer bg-transparent border-0"
            >
              Manage exams
            </button>
          </div>
          <div className="divide-y divide-line">
            {activeExams.slice(0, 3).map(e => {
              const a = checkAccess(e);
              return (
                <div key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-semibold text-[13px] text-foreground truncate">{e.title}</div>
                    <div className="text-[11.5px] text-muted">{e.mode.toUpperCase()} · {e.duration} min</div>
                  </div>
                  <Badge cls={a.ok ? 'b-green' : a.status === 'upcoming' ? 'b-blue' : 'b-red'}>
                    {a.ok ? 'Live' : a.status === 'upcoming' ? 'Upcoming' : 'Closed'}
                  </Badge>
                </div>
              );
            })}
          </div>
          {activeCount === 0 && <div className="text-[13px] text-muted py-2">No active exams.</div>}

          <div className="h-px bg-line my-4" />
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'exams', icon: 'ti-clipboard-plus', label: 'Exam config' },
              { id: 'questions', icon: 'ti-question-mark', label: 'Questions' },
              { id: 'skillgaps', icon: 'ti-target', label: 'Skill gaps' },
            ].map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => dispatch({ type: 'GOTO_PAGE', page: item.id })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line bg-surface-2 text-[12px] font-medium text-foreground hover:border-primary hover:bg-primary-light hover:text-primary transition-colors cursor-pointer"
              >
                <i className={`ti ${item.icon} text-sm`} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
