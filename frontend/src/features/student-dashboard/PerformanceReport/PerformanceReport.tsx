import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card, CardHead, Skeleton } from '@/components/ui';
import { ApiError } from '../../../services/apiClient';
import { fetchMyPerformanceReport } from '../../../services/performanceReportService';
import { getErrorMessage } from '../../../utils/helpers';
import PerformanceSummaryHeader from '../../shared/PerformanceReport/PerformanceSummaryHeader';
import ExamTrendChart from '../../shared/PerformanceReport/ExamTrendChart';
import CodingPerformanceCard from '../../shared/PerformanceReport/CodingPerformanceCard';
import RecommendationsList from '../../shared/PerformanceReport/RecommendationsList';
import type { StudentReport, TopicSkill } from '../../../types';

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds < 0) return '—';
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function TopicGroup({
  title,
  badgeCls,
  emptyText,
  topics,
}: {
  title: string;
  badgeCls: string;
  emptyText: string;
  topics: TopicSkill[];
}) {
  return (
    <div className="bg-surface-2 border border-line rounded-lg p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-foreground">{title}</span>
        <Badge cls={badgeCls}>{topics.length}</Badge>
      </div>
      {topics.length === 0 ? (
        <div className="text-[12px] text-muted">{emptyText}</div>
      ) : (
        <div className="flex flex-col gap-2">
          {topics.map(t => (
            <div key={t.topic} className="bg-surface border border-line rounded-md px-3 py-2 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="font-semibold text-foreground truncate" title={t.topic}>{t.topic}</span>
                <span className="font-bold text-foreground tabular-nums shrink-0">{t.accuracyPct.toFixed(1)}%</span>
              </div>
              <div className="text-[11px] text-muted tabular-nums">
                {t.earnedMarks}/{t.maxMarks} marks · {t.examsCovered} exam{t.examsCovered === 1 ? '' : 's'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PerformanceReport() {
  const { state } = useAuth();
  const isStudent = state.role === 'student';

  const [report, setReport] = useState<StudentReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!isStudent) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyPerformanceReport();
      setReport(data);
    } catch (err) {
      setReport(null);
      if (err instanceof ApiError && err.status === 401) {
        setError('Your session has expired. Please sign in again to view your performance report.');
      } else if (err instanceof ApiError && err.status === 403) {
        setError('You do not have permission to view this performance report.');
      } else {
        setError(getErrorMessage(err, 'Could not load your performance report right now.'));
      }
    } finally {
      setLoading(false);
    }
  }, [isStudent]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (!isStudent) {
    return (
      <Card>
        <div className="py-10 text-center">
          <div className="w-12 h-12 rounded-full bg-primary-light text-primary flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-lock text-xl" aria-hidden="true" />
          </div>
          <div className="font-display text-[17px] font-semibold text-foreground mb-1">
            Student-only Report
          </div>
          <div className="text-[13px] text-muted max-w-md mx-auto">
            This personal performance report page is available only to authenticated student accounts.
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-[1300px] mx-auto">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted m-0">
            Consolidated view of your released exam results, coding evaluation metrics, topic strengths, and rule-based improvement suggestions.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadReport()} disabled={loading}>
          <i className="ti ti-refresh" aria-hidden="true" />
          {loading ? 'Refreshing…' : 'Refresh report'}
        </Button>
      </div>

      {loading && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      )}

      {!loading && error && (
        <Card>
          <div className="flex flex-col items-center text-center py-8 gap-3">
            <div className="w-11 h-11 rounded-full bg-[rgba(185,28,28,0.08)] text-danger flex items-center justify-center">
              <i className="ti ti-alert-circle text-xl" aria-hidden="true" />
            </div>
            <div className="text-[13.5px] text-danger max-w-lg">{error}</div>
            <Button variant="secondary" size="sm" onClick={() => void loadReport()}>
              Try again
            </Button>
          </div>
        </Card>
      )}

      {!loading && !error && report && report.summary.examsAnalyzed === 0 && (
        <Card>
          <div className="py-10 text-center">
            <div className="w-12 h-12 rounded-full bg-primary-light text-primary flex items-center justify-center mx-auto mb-3">
              <i className="ti ti-report-analytics text-2xl" aria-hidden="true" />
            </div>
            <div className="font-display text-[17px] font-semibold text-foreground mb-1">
              No Released Exam Results Yet
            </div>
            <div className="text-[13px] text-muted max-w-md mx-auto">
              Your performance report will populate once you complete exams whose results have been released by faculty.
              {report.dataQuality.hiddenResultsExcluded > 0
                ? ` (${report.dataQuality.hiddenResultsExcluded} completed exam result${report.dataQuality.hiddenResultsExcluded === 1 ? ' is' : 's are'} currently hidden.)`
                : ''}
            </div>
          </div>
        </Card>
      )}

      {!loading && !error && report && report.summary.examsAnalyzed > 0 && (
        <>
          <PerformanceSummaryHeader
            studentName={report.studentName}
            summary={report.summary}
            generatedAt={report.generatedAt}
          />

          <ExamTrendChart
            history={report.examHistory}
            trendAvailable={report.dataQuality.trendAvailable}
            trendDirection={report.summary.trendDirection}
            trendDeltaPct={report.summary.trendDeltaPct}
          />

          {/* Exam History */}
          <Card>
            <CardHead
              title="Exam history"
              subtitle="Released completed exams ordered chronologically from oldest to newest."
            />
            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-surface-2">
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Date</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Exam</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Mode</th>
                    <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Marks</th>
                    <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Score %</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Grade</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Status</th>
                    <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Time used</th>
                  </tr>
                </thead>
                <tbody>
                  {report.examHistory.map(item => (
                    <tr key={item.resultId} className="border-t border-line hover:bg-surface-2 transition-colors">
                      <td className="px-3.5 py-2.5 text-[12.5px] text-muted whitespace-nowrap">
                        {formatDate(item.submittedAt)}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] font-semibold text-foreground">
                        {item.examTitle || (item.examId ? `Exam #${item.examId}` : 'Exam')}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12px] uppercase text-muted">
                        {item.mode || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] text-right tabular-nums text-foreground">
                        {item.totalScore}/{item.maxScore}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] text-right tabular-nums font-semibold text-foreground">
                        {item.percentage.toFixed(1)}%
                      </td>
                      <td className="px-3.5 py-2.5 text-[12.5px] font-semibold text-foreground">
                        {item.grade || '—'}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge cls={item.passed ? 'b-green' : 'b-red'}>
                          {item.passed ? 'Pass' : 'Fail'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-[12.5px] text-right tabular-nums text-muted whitespace-nowrap">
                        {formatDuration(item.timeUsedSeconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Topic / Skill Breakdown (reuses backend SkillGapService payload directly) */}
          <Card>
            <CardHead
              title="Topic strengths & improvement areas"
              subtitle="Reused directly from the Skill Gap Analysis backend calculation (Strong ≥ 75%, Developing 50–74.9%, Needs Improvement < 50%)."
            />
            {!report.skillBreakdown || report.skillBreakdown.topics.length === 0 ? (
              <div className="bg-surface-2 border border-line rounded-lg px-4 py-7 text-center text-[13px] text-muted">
                No topic-level scoring details are available yet for your released exams.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <TopicGroup
                  title="Strong topics"
                  badgeCls="b-green"
                  emptyText="No topics at or above 75% yet."
                  topics={report.skillBreakdown.strongTopics}
                />
                <TopicGroup
                  title="Developing topics"
                  badgeCls="b-yellow"
                  emptyText="No topics currently between 50% and 74.9%."
                  topics={report.skillBreakdown.developingTopics}
                />
                <TopicGroup
                  title="Needs improvement"
                  badgeCls="b-red"
                  emptyText="No topics currently below 50%."
                  topics={report.skillBreakdown.needsImprovementTopics}
                />
              </div>
            )}
          </Card>

          <CodingPerformanceCard coding={report.codingPerformance} />

          <RecommendationsList recommendations={report.recommendations} />

          {/* Data Quality / Transparency */}
          <Card>
            <CardHead
              title="Data quality & transparency"
              subtitle="Summary of the exact records included in this report. Missing or unscorable metrics are excluded rather than treated as zero."
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
              <div className="bg-surface-2 border border-line rounded-lg p-3">
                <div className="text-[11px] text-muted font-medium">Exams analyzed</div>
                <div className="text-[17px] font-bold text-foreground tabular-nums mt-0.5">
                  {report.dataQuality.examsAnalyzed}
                </div>
              </div>
              <div className="bg-surface-2 border border-line rounded-lg p-3">
                <div className="text-[11px] text-muted font-medium">Hidden results excluded</div>
                <div className="text-[17px] font-bold text-foreground tabular-nums mt-0.5">
                  {report.dataQuality.hiddenResultsExcluded}
                </div>
              </div>
              <div className="bg-surface-2 border border-line rounded-lg p-3">
                <div className="text-[11px] text-muted font-medium">Duplicates ignored</div>
                <div className="text-[17px] font-bold text-foreground tabular-nums mt-0.5">
                  {report.dataQuality.duplicateResultsIgnored}
                </div>
              </div>
              <div className="bg-surface-2 border border-line rounded-lg p-3">
                <div className="text-[11px] text-muted font-medium">Unscorable skipped</div>
                <div className="text-[17px] font-bold text-foreground tabular-nums mt-0.5">
                  {report.dataQuality.unscorableQuestionsSkipped}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              <Badge cls={report.dataQuality.trendAvailable ? 'b-green' : 'b-purple'}>
                Trend: {report.dataQuality.trendAvailable ? 'Available' : 'Insufficient data'}
              </Badge>
              <Badge cls={report.dataQuality.codingDataAvailable ? 'b-green' : 'b-purple'}>
                Coding submissions: {report.dataQuality.codingDataAvailable ? 'Available' : 'Unavailable'}
              </Badge>
              <Badge cls={report.dataQuality.testCaseDataAvailable ? 'b-green' : 'b-purple'}>
                Aggregate test counts: {report.dataQuality.testCaseDataAvailable ? 'Available' : 'Unavailable'}
              </Badge>
            </div>

            {report.dataQuality.notes.length > 0 && (
              <ul className="m-0 pl-4 text-[12px] text-muted space-y-1">
                {report.dataQuality.notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
