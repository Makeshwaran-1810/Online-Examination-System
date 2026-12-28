import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { fetchDashboardStats, fetchExamAnalyticsFull } from '../../../services/analyticsService';
import type { DashboardStats, FullExamAnalytics, Exam } from '../../../types';
import { Card, CardHead, Spinner, StatCard } from '@/components/ui';

interface ExamStat {
  exam: Exam;
  analytics: FullExamAnalytics;
}

/**
 * All numbers here are real, fetched from GET /analytics/dashboard and
 * GET /analytics/exam/{id}.
 */
export default function Analytics() {
  const { state } = useAuth();
  const { exams, allQ } = state;
  const [dashboard, setDashboard] = useState<DashboardStats | null>(null);
  const [examStats, setExamStats] = useState<ExamStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  useEffect(() => {
    setLoading(true);
    setLoadErr('');
    Promise.all([
      fetchDashboardStats(),
      Promise.all(exams.map(e => fetchExamAnalyticsFull(e.id).then(a => ({ exam: e, analytics: a })))),
    ])
      .then(([dash, perExam]) => {
        setDashboard(dash);
        setExamStats(perExam.filter(x => x.analytics.totalSubmissions > 0));
      })
      .catch(err => setLoadErr(err.message || 'Could not load analytics.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams.length]);

  if (loading) {
    return (
      <Card>
        <div className="flex items-center justify-center gap-2.5 py-10 text-[13px] text-muted">
          <Spinner size={18} />
          <span>Loading analytics…</span>
        </div>
      </Card>
    );
  }
  if (loadErr) {
    return (
      <Card>
        <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-4 py-3 text-[13px] text-danger">
          {loadErr}
        </div>
      </Card>
    );
  }
  if (!dashboard) return null;

  // Merge real score histograms across every exam for an overall distribution.
  const mergedHistogram: Record<string, number> = {};
  examStats.forEach(({ analytics }) => {
    Object.entries(analytics.scoreHistogram || {}).forEach(([bucket, count]) => {
      mergedHistogram[bucket] = (mergedHistogram[bucket] || 0) + count;
    });
  });
  const scoreRanges = [
    { label: '90–100%', color: 'var(--ac3)', count: mergedHistogram['90-100'] || 0 },
    { label: '75–89%', color: 'var(--ac)', count: (mergedHistogram['70-80'] || 0) + (mergedHistogram['80-90'] || 0) },
    { label: '60–74%', color: 'var(--warn)', count: mergedHistogram['60-70'] || 0 },
    {
      label: 'Below 60%',
      color: 'var(--danger)',
      count: ['0-10', '10-20', '20-30', '30-40', '40-50', '50-60'].reduce(
        (s, k) => s + (mergedHistogram[k] || 0),
        0,
      ),
    },
  ];
  const maxCount = Math.max(...scoreRanges.map(s => s.count), 1);
  const totalViolations = examStats.reduce(
    (s, { analytics }) => s + (analytics.totalTabSwitchEvents || 0) + (analytics.totalFaceViolations || 0),
    0,
  );

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-4">
        <StatCard
          icon={<i className="ti ti-chart-bar text-lg" aria-hidden="true" />}
          label="Total Submissions"
          value={dashboard.totalSubmissions}
          accent="var(--ac)"
        />
        <StatCard
          icon={<i className="ti ti-circle-check text-lg" aria-hidden="true" />}
          label="Pass Rate"
          value={`${dashboard.overallPassRate}%`}
          accent="var(--ac3)"
        />
        <StatCard
          icon={<i className="ti ti-users text-lg" aria-hidden="true" />}
          label="Total Students"
          value={dashboard.totalStudents}
          accent="var(--ac2)"
        />
        <StatCard
          icon={<i className="ti ti-clipboard-list text-lg" aria-hidden="true" />}
          label="Total Exams"
          value={dashboard.totalExams}
          accent="var(--warn)"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <Card className="mb-0">
          <CardHead title="Score Distribution" subtitle="Aggregated across all submitted exams" />
          {dashboard.totalSubmissions === 0 ? (
            <div className="text-center py-8 text-muted text-[13px]">
              No exam data yet. Results appear after students submit exams.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {scoreRanges.map(({ label, color, count }) => (
                <div key={label}>
                  <div className="flex justify-between text-[12.5px] mb-1.5">
                    <span className="text-foreground font-medium">{label}</span>
                    <span className="font-bold" style={{ color }}>
                      {count} submission{count !== 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="h-2 bg-surface-2 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${(count / maxCount) * 100}%`, background: color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="mb-0">
          <CardHead title="Exam Performance" subtitle="Average percentage and pass count" className="pb-3 border-b border-line" />
          {examStats.length === 0 ? (
            <div className="text-center py-8 text-muted text-[13px]">No submissions yet.</div>
          ) : (
            examStats.map(({ exam, analytics }, idx, arr) => (
              <div key={exam.id} className={`py-3 ${idx === arr.length - 1 ? '' : 'border-b border-line'}`}>
                <div className="flex flex-wrap justify-between items-start gap-2 mb-1">
                  <div className="font-semibold text-[13px] flex-1 min-w-0 text-foreground">{exam.title}</div>
                  <div className="flex gap-1.5 shrink-0 flex-wrap">
                    <Badge cls="b-blue">Avg: {analytics.averagePercentage}%</Badge>
                    <Badge cls="b-green">
                      {analytics.passCount}/{analytics.totalSubmissions} pass
                    </Badge>
                  </div>
                </div>
                <div className="text-[11px] text-muted">
                  {exam.mode.toUpperCase()} · {analytics.totalSubmissions} submissions ·{' '}
                  {analytics.suspiciousSubmissions} with tab-switch activity
                </div>
                <div className="h-1.5 bg-surface-2 rounded-full overflow-hidden mt-2">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${analytics.averagePercentage}%`,
                      background: analytics.averagePercentage >= 60 ? 'var(--ac3)' : 'var(--danger)',
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </Card>
      </div>

      {dashboard.recentSubmissions?.length > 0 && (
        <Card>
          <CardHead title="Recent Submissions" />
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Student</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Exam</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Score</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Grade</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Result</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.recentSubmissions.map(r => (
                  <tr key={r.resultId} className="hover:bg-surface-2 transition-colors">
                    <td className="font-semibold px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                      {r.studentName}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground">
                      {r.examTitle}
                    </td>
                    <td className="font-bold px-3.5 py-2.5 text-[13px] border-t border-line text-primary">
                      {r.percentage}%
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      <Badge cls="b-purple">{r.grade}</Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      <Badge cls={r.passed ? 'b-green' : 'b-red'}>{r.passed ? 'Pass' : 'Fail'}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {totalViolations > 0 && (
        <Card>
          <CardHead title="Proctoring Activity (All Exams)" className="pb-3 border-b border-line mb-3" />
          <div className="text-[13px] text-muted flex items-center gap-2">
            <i className="ti ti-alert-triangle text-warning text-base" aria-hidden="true" />
            <span>
              <strong className="text-foreground">{totalViolations}</strong> total tab-switch / face-violation event
              {totalViolations !== 1 ? 's' : ''} logged across {examStats.length} exam
              {examStats.length !== 1 ? 's' : ''} with submissions.
            </span>
          </div>
        </Card>
      )}

      <Card>
        <CardHead title="Question Bank Analytics" subtitle="Distribution by question type and difficulty" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {([
            ['mcq', 'MCQ Questions', 'ti-list-check', 'var(--ac)'],
            ['coding', 'Coding Problems', 'ti-code', 'var(--ac3)'],
            ['sql', 'SQL Problems', 'ti-database', 'var(--warn)'],
            ['webdev', 'Web Dev Problems', 'ti-browser', 'var(--ac2)'],
          ] as const).map(([type, lbl, icon, color]) => {
            const count = allQ.filter(q => q.type === type).length;
            const easy = allQ.filter(q => q.type === type && q.diff === 'Easy').length;
            const medium = allQ.filter(q => q.type === type && q.diff === 'Medium').length;
            const hard = allQ.filter(q => q.type === type && q.diff === 'Hard').length;
            return (
              <div
                key={type}
                className="relative overflow-hidden bg-surface-2 border border-line rounded-xl p-4"
              >
                <span
                  className="absolute top-0 left-0 right-0 h-0.75"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                <div className="flex items-center justify-between mb-2">
                  <div className="font-display text-[26px] font-extrabold leading-none" style={{ color }}>
                    {count}
                  </div>
                  <i className={`ti ${icon} text-lg text-muted`} aria-hidden="true" />
                </div>
                <div className="text-xs font-semibold text-foreground">{lbl}</div>
                {count > 0 && (
                  <div className="mt-1.5 text-[11px] text-muted">
                    {easy} Easy · {medium} Medium · {hard} Hard
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
