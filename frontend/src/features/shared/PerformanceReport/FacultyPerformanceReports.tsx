import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card, CardHead, Input, Select, Skeleton, Spinner } from '@/components/ui';
import { ApiError } from '../../../services/apiClient';
import {
  fetchExamPerformanceReport,
  fetchExamStudentPerformanceSummaries,
  fetchStudentPerformanceReport,
} from '../../../services/performanceReportService';
import { getErrorMessage } from '../../../utils/helpers';
import PerformanceSummaryHeader from './PerformanceSummaryHeader';
import ExamTrendChart from './ExamTrendChart';
import CodingPerformanceCard from './CodingPerformanceCard';
import RecommendationsList from './RecommendationsList';
import type { ExamReport, SkillLevel, StudentReport, StudentSummaryRow, TopicSkill } from '../../../types';

const LEVEL_BADGE: Record<SkillLevel, string> = {
  Strong: 'b-green',
  Developing: 'b-yellow',
  'Needs Improvement': 'b-red',
};

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}%`;
}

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

function describeError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Your session has expired. Please sign in again.';
    if (err.status === 403) return 'Access denied. You do not have permission to view this report.';
    if (err.status === 404) return err.message || 'The requested exam or student record was not found.';
  }
  return getErrorMessage(err, fallback);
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
                {t.earnedMarks}/{t.maxMarks} marks · {t.questionsAttempted} responses
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FacultyPerformanceReports() {
  const { state } = useAuth();
  const { role, exams } = state;
  const isSuperAdmin = role === 'superadmin';
  const isAuthorized = role === 'faculty' || isSuperAdmin;

  const [selectedExamId, setSelectedExamId] = useState<number | null>(
    exams.length > 0 ? exams[0].id : null,
  );
  const [examReport, setExamReport] = useState<ExamReport | null>(null);
  const [studentRows, setStudentRows] = useState<StudentSummaryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [studentDetail, setStudentDetail] = useState<StudentReport | null>(null);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);

  const examReqRef = useRef(0);
  const studentReqRef = useRef(0);

  useEffect(() => {
    if (selectedExamId == null && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    } else if (selectedExamId != null && exams.length > 0 && !exams.some(e => e.id === selectedExamId)) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  const loadExam = useCallback(async (examId: number) => {
    const reqId = ++examReqRef.current;
    studentReqRef.current++;
    setLoading(true);
    setError(null);
    setSelectedStudentId(null);
    setStudentDetail(null);
    setStudentError(null);
    setStudentLoading(false);

    try {
      const [rep, rows] = await Promise.all([
        fetchExamPerformanceReport(examId),
        fetchExamStudentPerformanceSummaries(examId),
      ]);
      if (examReqRef.current !== reqId) return;
      setExamReport(rep);
      setStudentRows(rows);
    } catch (err) {
      if (examReqRef.current !== reqId) return;
      setExamReport(null);
      setStudentRows([]);
      setError(describeError(err, 'Could not load performance report for this exam.'));
    } finally {
      if (examReqRef.current === reqId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorized || selectedExamId == null) return;
    setStudentSearch('');
    void loadExam(selectedExamId);
  }, [isAuthorized, selectedExamId, loadExam]);

  const handleOpenStudent = async (studentId: number) => {
    const reqId = ++studentReqRef.current;
    setSelectedStudentId(studentId);
    setStudentLoading(true);
    setStudentError(null);
    setStudentDetail(null);
    try {
      const detail = await fetchStudentPerformanceReport(studentId);
      if (studentReqRef.current !== reqId) return;
      setStudentDetail(detail);
    } catch (err) {
      if (studentReqRef.current !== reqId) return;
      setStudentError(describeError(err, 'Could not load this student performance report.'));
    } finally {
      if (studentReqRef.current === reqId) setStudentLoading(false);
    }
  };

  // Preserve backend weakest-first ordering while filtering by name or ID.
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return studentRows;
    return studentRows.filter(
      row =>
        (row.studentName || '').toLowerCase().includes(q) ||
        String(row.studentId).includes(q),
    );
  }, [studentRows, studentSearch]);

  if (!isAuthorized) {
    return (
      <Card>
        <div className="py-10 text-center">
          <div className="w-12 h-12 rounded-full bg-primary-light text-primary flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-lock text-xl" aria-hidden="true" />
          </div>
          <div className="font-display text-[17px] font-semibold text-foreground mb-1">
            Access Restricted
          </div>
          <div className="text-[13px] text-muted max-w-md mx-auto">
            Class and student performance reports are available only to authorized Faculty and Head Admin accounts.
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-[1400px] mx-auto">
      {/* Header & scope badge */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted m-0">
            Review class-level score summaries, topic gaps, coding evaluation metrics, and rule-based improvement guidance.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium px-2.5 py-1 rounded-full bg-primary-light text-primary border border-primary/20 w-fit shrink-0">
          <i className={`ti ${isSuperAdmin ? 'ti-shield-check' : 'ti-user-check'} text-[13px]`} aria-hidden="true" />
          {isSuperAdmin ? 'Head Admin: All exams across faculty' : 'Faculty scope: Your exams only'}
        </span>
      </div>

      {/* Exam selector */}
      <Card>
        <CardHead
          title="Select exam"
          subtitle="Exams are loaded from your authorized AssessIQ exam list."
          action={
            selectedExamId != null ? (
              <Button variant="secondary" size="sm" onClick={() => void loadExam(selectedExamId)} disabled={loading}>
                <i className="ti ti-refresh" aria-hidden="true" />
                Refresh
              </Button>
            ) : undefined
          }
        />
        {exams.length === 0 ? (
          <div className="text-[13px] text-muted py-4">
            No exams are currently available under your account.
          </div>
        ) : (
          <div className="max-w-xl">
            <label htmlFor="faculty-pr-exam" className="block text-[12px] font-medium text-muted mb-1">
              Exam
            </label>
            <Select
              id="faculty-pr-exam"
              value={selectedExamId ?? ''}
              onChange={e => setSelectedExamId(e.target.value ? Number(e.target.value) : null)}
            >
              {exams.map(exam => (
                <option key={exam.id} value={exam.id}>
                  {exam.title}
                </option>
              ))}
            </Select>
          </div>
        )}
      </Card>

      {loading && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      )}

      {!loading && error && (
        <Card>
          <div className="flex flex-col items-center text-center py-8 gap-3">
            <div className="w-11 h-11 rounded-full bg-[rgba(185,28,28,0.08)] text-danger flex items-center justify-center">
              <i className="ti ti-alert-circle text-xl" aria-hidden="true" />
            </div>
            <div className="text-[13.5px] text-danger max-w-lg">{error}</div>
            {selectedExamId != null && (
              <Button variant="secondary" size="sm" onClick={() => void loadExam(selectedExamId)}>
                Try again
              </Button>
            )}
          </div>
        </Card>
      )}

      {!loading && !error && examReport && (
        <>
          {/* Class KPI strip */}
          <div className="bg-surface border border-line rounded-xl grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-line overflow-hidden">
            <div className="p-4 flex flex-col gap-1 border-r lg:border-r-0 border-line">
              <span className="text-[11.5px] font-medium text-muted">Students analyzed</span>
              <span className="text-[24px] font-bold text-foreground tabular-nums">{examReport.studentsAnalyzed}</span>
              <span className="text-[11px] text-muted">{examReport.studentsPassed} passed</span>
            </div>
            <div className="p-4 flex flex-col gap-1">
              <span className="text-[11.5px] font-medium text-muted">Class average</span>
              <span className="text-[24px] font-bold text-primary tabular-nums">{fmtPct(examReport.classAveragePct)}</span>
            </div>
            <div className="p-4 flex flex-col gap-1 border-r lg:border-r-0 border-line">
              <span className="text-[11.5px] font-medium text-muted">Pass rate</span>
              <span className="text-[24px] font-bold text-accent tabular-nums">{fmtPct(examReport.passRatePct)}</span>
            </div>
            <div className="p-4 flex flex-col gap-1">
              <span className="text-[11.5px] font-medium text-muted">Highest score</span>
              <span className="text-[24px] font-bold text-foreground tabular-nums">{fmtPct(examReport.highestPct)}</span>
            </div>
            <div className="p-4 flex flex-col gap-1 col-span-2 lg:col-span-1">
              <span className="text-[11.5px] font-medium text-muted">Lowest score</span>
              <span className="text-[24px] font-bold text-foreground tabular-nums">{fmtPct(examReport.lowestPct)}</span>
            </div>
          </div>

          {/* Section breakdown */}
          <Card>
            <CardHead
              title={`Section performance — ${examReport.examTitle || `Exam #${examReport.examId}`}`}
              subtitle="Sections with zero assessed marks are shown as Not assessed."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {([
                { label: 'MCQ', pct: examReport.mcqSectionPct },
                { label: 'Coding', pct: examReport.codingSectionPct },
                { label: 'SQL', pct: examReport.sqlSectionPct },
                { label: 'Web Dev', pct: examReport.webSectionPct },
              ] as const).map(sec => {
                const assessed = sec.pct !== null;
                const width = assessed ? Math.min(Math.max(sec.pct as number, 0), 100) : 0;
                const color = !assessed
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
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
                    </div>
                    <div className="text-[11px] text-muted">
                      {assessed ? 'Class section average' : 'Not assessed'}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Student Performance Table (weakest-first from backend) */}
          <Card>
            <CardHead
              title="Student performance summary"
              subtitle="Ordered weakest-first by the backend. Select a student to view their authorized performance report."
              action={
                <div className="w-full sm:w-60">
                  <Input
                    type="text"
                    placeholder="Search student name or ID…"
                    value={studentSearch}
                    onChange={e => setStudentSearch(e.target.value)}
                    aria-label="Search students by name or ID"
                  />
                </div>
              }
            />
            {studentRows.length === 0 ? (
              <div className="bg-surface-2 border border-line rounded-lg px-4 py-8 text-center text-[13px] text-muted">
                No completed student results are available for this exam yet.
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="bg-surface-2 border border-line rounded-lg px-4 py-8 text-center text-[13px] text-muted">
                No students match &ldquo;{studentSearch}&rdquo;.
              </div>
            ) : (
              <div className="overflow-x-auto border border-line rounded-lg">
                <table className="w-full border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-surface-2">
                      <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Student</th>
                      <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Marks</th>
                      <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Score %</th>
                      <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Coding</th>
                      <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Weakest topic</th>
                      <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Skill level</th>
                      <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStudents.map(row => {
                      const isSelected = row.studentId === selectedStudentId;
                      return (
                        <tr
                          key={row.studentId}
                          className={isSelected ? 'bg-primary-light/60' : 'border-t border-line hover:bg-surface-2 transition-colors'}
                        >
                          <td className="px-3.5 py-2.5 border-t border-line">
                            <div className="text-[13px] font-semibold text-foreground">
                              {row.studentName || `Student #${row.studentId}`}
                            </div>
                            <div className="text-[11px] text-muted tabular-nums">ID #{row.studentId}</div>
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-right text-[13px] tabular-nums text-foreground">
                            {row.totalScore}/{row.maxScore}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-right">
                            <span className="text-[13px] font-semibold tabular-nums text-foreground">
                              {fmtPct(row.overallPct)}
                            </span>
                            <div className="text-[10.5px] text-muted">
                              {row.grade || '—'} · {row.passed ? 'Pass' : 'Fail'}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-[12px] text-foreground tabular-nums">
                            {row.codingSubmissions > 0 ? (
                              <>
                                {row.codingAccepted}/{row.codingSubmissions} accepted
                                <div className="text-[10.5px] text-muted">
                                  Accept: {fmtPct(row.codingAcceptanceRatePct)}
                                </div>
                              </>
                            ) : (
                              <span className="text-muted">Not assessed</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-[12.5px] text-foreground">
                            {row.weakestTopic ? (
                              <>
                                <span>{row.weakestTopic}</span>
                                <span className="text-muted tabular-nums"> ({fmtPct(row.weakestAccuracyPct)})</span>
                              </>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line">
                            {row.skillLevel ? (
                              <Badge cls={LEVEL_BADGE[row.skillLevel]}>{row.skillLevel}</Badge>
                            ) : (
                              <span className="text-[12px] text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-right">
                            <Button
                              variant={isSelected ? 'primary' : 'secondary'}
                              size="sm"
                              onClick={() => void handleOpenStudent(row.studentId)}
                            >
                              View report
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Individual Student Drill-down */}
          {selectedStudentId != null && (
            <div className="border-2 border-primary/25 rounded-xl bg-surface p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 flex-wrap border-b border-line pb-3">
                <div>
                  <h2 className="font-display text-[19px] font-semibold text-foreground m-0">
                    Student Performance Report
                    {studentDetail?.studentName ? ` — ${studentDetail.studentName}` : ` #${selectedStudentId}`}
                  </h2>
                  <p className="text-[12px] text-muted mt-1 m-0">
                    {isSuperAdmin
                      ? 'Scope: ALL_EXAMS (all completed exams across faculty).'
                      : 'Scope: FACULTY_EXAMS (strictly restricted to exams you created).'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    studentReqRef.current++;
                    setSelectedStudentId(null);
                    setStudentDetail(null);
                    setStudentError(null);
                  }}
                >
                  <i className="ti ti-x" aria-hidden="true" />
                  Close student report
                </Button>
              </div>

              {studentLoading && (
                <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-muted">
                  <Spinner size={18} />
                  Loading student report…
                </div>
              )}

              {!studentLoading && studentError && (
                <div className="rounded-md border border-danger/25 bg-[rgba(185,28,28,0.06)] px-4 py-3 text-[13px] text-danger">
                  {studentError}
                </div>
              )}

              {!studentLoading && !studentError && studentDetail && (
                <>
                  <PerformanceSummaryHeader
                    studentName={studentDetail.studentName}
                    summary={studentDetail.summary}
                    generatedAt={studentDetail.generatedAt}
                  />

                  <ExamTrendChart
                    history={studentDetail.examHistory}
                    trendAvailable={studentDetail.dataQuality.trendAvailable}
                    trendDirection={studentDetail.summary.trendDirection}
                    trendDeltaPct={studentDetail.summary.trendDeltaPct}
                  />

                  <Card>
                    <CardHead
                      title="Scoped exam history"
                      subtitle={
                        studentDetail.scope === 'ALL_EXAMS'
                          ? 'Completed exams across all faculty.'
                          : 'Completed exams created by your faculty account only.'
                      }
                    />
                    <div className="overflow-x-auto border border-line rounded-lg">
                      <table className="w-full border-collapse min-w-[660px]">
                        <thead>
                          <tr className="bg-surface-2">
                            <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase">Date</th>
                            <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase">Exam</th>
                            <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase">Marks</th>
                            <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase">Score %</th>
                            <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase">Grade</th>
                            <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase">Status</th>
                            <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase">Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {studentDetail.examHistory.map(item => (
                            <tr key={item.resultId} className="border-t border-line">
                              <td className="px-3.5 py-2 text-[12px] text-muted whitespace-nowrap">
                                {formatDate(item.submittedAt)}
                              </td>
                              <td className="px-3.5 py-2 text-[13px] font-medium text-foreground">
                                {item.examTitle || (item.examId ? `Exam #${item.examId}` : 'Exam')}
                              </td>
                              <td className="px-3.5 py-2 text-[13px] text-right tabular-nums text-foreground">
                                {item.totalScore}/{item.maxScore}
                              </td>
                              <td className="px-3.5 py-2 text-[13px] text-right tabular-nums font-semibold text-foreground">
                                {item.percentage.toFixed(1)}%
                              </td>
                              <td className="px-3.5 py-2 text-[12.5px] font-semibold text-foreground">
                                {item.grade || '—'}
                              </td>
                              <td className="px-3.5 py-2">
                                <Badge cls={item.passed ? 'b-green' : 'b-red'}>
                                  {item.passed ? 'Pass' : 'Fail'}
                                </Badge>
                              </td>
                              <td className="px-3.5 py-2 text-[12px] text-right tabular-nums text-muted whitespace-nowrap">
                                {formatDuration(item.timeUsedSeconds)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>

                  <Card>
                    <CardHead
                      title="Student topic strengths & weaknesses"
                      subtitle="Reused directly from backend skillBreakdown."
                    />
                    {!studentDetail.skillBreakdown || studentDetail.skillBreakdown.topics.length === 0 ? (
                      <div className="text-[13px] text-muted">No topic-level scoring details available.</div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        <TopicGroup
                          title="Strong topics"
                          badgeCls="b-green"
                          emptyText="No topics ≥ 75%."
                          topics={studentDetail.skillBreakdown.strongTopics}
                        />
                        <TopicGroup
                          title="Developing topics"
                          badgeCls="b-yellow"
                          emptyText="No topics 50–74.9%."
                          topics={studentDetail.skillBreakdown.developingTopics}
                        />
                        <TopicGroup
                          title="Needs improvement"
                          badgeCls="b-red"
                          emptyText="No topics < 50%."
                          topics={studentDetail.skillBreakdown.needsImprovementTopics}
                        />
                      </div>
                    )}
                  </Card>

                  <CodingPerformanceCard coding={studentDetail.codingPerformance} />
                  <RecommendationsList recommendations={studentDetail.recommendations} />
                </>
              )}
            </div>
          )}

          {/* Class Topic Breakdown */}
          <Card>
            <CardHead
              title="Class topic breakdown"
              subtitle="Reused directly from backend skillBreakdown (Strong ≥ 75%, Developing 50–74.9%, Needs Improvement < 50%)."
            />
            {!examReport.skillBreakdown || examReport.skillBreakdown.topics.length === 0 ? (
              <div className="bg-surface-2 border border-line rounded-lg px-4 py-7 text-center text-[13px] text-muted">
                No topic-level scoring data available for this exam yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <TopicGroup
                  title="Strong topics"
                  badgeCls="b-green"
                  emptyText="No topics ≥ 75%."
                  topics={examReport.skillBreakdown.strongTopics}
                />
                <TopicGroup
                  title="Developing topics"
                  badgeCls="b-yellow"
                  emptyText="No topics 50–74.9%."
                  topics={examReport.skillBreakdown.developingTopics}
                />
                <TopicGroup
                  title="Needs improvement"
                  badgeCls="b-red"
                  emptyText="No topics < 50%."
                  topics={examReport.skillBreakdown.needsImprovementTopics}
                />
              </div>
            )}
          </Card>

          <CodingPerformanceCard coding={examReport.codingPerformance} />
          <RecommendationsList recommendations={examReport.recommendations} />

          {/* Class data quality */}
          <Card>
            <CardHead
              title="Data quality & transparency"
              subtitle="Missing or unscorable metrics are excluded rather than treated as zero."
            />
            {examReport.dataQuality.notes.length === 0 ? (
              <div className="text-[12.5px] text-muted">No additional data-quality notices.</div>
            ) : (
              <ul className="m-0 pl-4 text-[12px] text-muted space-y-1">
                {examReport.dataQuality.notes.map((note, idx) => (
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
