import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card, CardHead, Input, Select, Skeleton, Spinner } from '@/components/ui';
import { ApiError } from '../../../services/apiClient';
import {
  PLAGIARISM_DISCLAIMER,
  fetchPlagiarismComparisonDetail,
  fetchPlagiarismComparisons,
  fetchPlagiarismRunById,
  fetchPlagiarismRunsForExam,
  parseSkippedSummary,
  triggerPlagiarismRun,
} from '../../../services/plagiarismService';
import { getErrorMessage } from '../../../utils/helpers';
import CodeDiffViewer from './CodeDiffViewer';
import type {
  PlagiarismComparisonDetail,
  PlagiarismComparisonFilters,
  PlagiarismComparisonRow,
  PlagiarismReviewStatus,
  PlagiarismRunStatus,
  PlagiarismRunSummary,
  PlagiarismSeverity,
} from '../../../types';

const POLL_INTERVAL_MS = 2500;

const RUN_STATUS_BADGE: Record<PlagiarismRunStatus, { cls: string; label: string }> = {
  PENDING: { cls: 'b-yellow', label: 'Pending' },
  RUNNING: { cls: 'b-blue', label: 'Running' },
  COMPLETED: { cls: 'b-green', label: 'Completed' },
  FAILED: { cls: 'b-red', label: 'Failed' },
};

const SEVERITY_BADGE: Record<PlagiarismSeverity, { cls: string; label: string }> = {
  HIGH: { cls: 'b-red', label: 'High' },
  MODERATE: { cls: 'b-yellow', label: 'Moderate' },
  LOW: { cls: 'b-green', label: 'Low' },
};

const REVIEW_BADGE: Record<PlagiarismReviewStatus, { cls: string; label: string }> = {
  UNREVIEWED: { cls: 'b-purple', label: 'Pending review' },
  CONFIRMED_PLAGIARISM: { cls: 'b-red', label: 'Confirmed' },
  FALSE_POSITIVE: { cls: 'b-green', label: 'False positive' },
  NEEDS_DISCUSSION: { cls: 'b-yellow', label: 'Needs discussion' },
};

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function similarityBarColor(severity: PlagiarismSeverity): string {
  if (severity === 'HIGH') return 'bg-danger';
  if (severity === 'MODERATE') return 'bg-warning';
  return 'bg-accent';
}

export default function PlagiarismAnalysis() {
  const { state } = useAuth();
  const { role, exams } = state;
  const isAuthorized = role === 'faculty' || role === 'superadmin';

  const [selectedExamId, setSelectedExamId] = useState<number | null>(() => {
    const firstCoding = exams.find(e => (e.codingP || []).length > 0);
    return firstCoding ? firstCoding.id : (exams[0]?.id ?? null);
  });
  const [triggerQuestionId, setTriggerQuestionId] = useState<string>('');
  const [minTokenMatchInput, setMinTokenMatchInput] = useState<string>('9');
  const [triggering, setTriggering] = useState(false);
  const [triggerFeedback, setTriggerFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [runs, setRuns] = useState<PlagiarismRunSummary[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);

  // Unfiltered comparison rows for exact summary counts from real backend data.
  const [summaryRows, setSummaryRows] = useState<PlagiarismComparisonRow[] | null>(null);

  // Filtered comparison rows for the results table.
  const [comparisons, setComparisons] = useState<PlagiarismComparisonRow[]>([]);
  const [comparisonsLoading, setComparisonsLoading] = useState(false);
  const [comparisonsError, setComparisonsError] = useState<string | null>(null);

  const [filterQuestionId, setFilterQuestionId] = useState<string>('');
  const [filterLanguage, setFilterLanguage] = useState<string>('');
  const [filterMinSimilarity, setFilterMinSimilarity] = useState<string>('');
  const [filterSeverity, setFilterSeverity] = useState<PlagiarismSeverity | ''>('');
  const [filterReviewStatus, setFilterReviewStatus] = useState<PlagiarismReviewStatus | ''>('');

  const [selectedComparisonId, setSelectedComparisonId] = useState<number | null>(null);
  const [comparisonDetail, setComparisonDetail] = useState<PlagiarismComparisonDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Keep selectedExamId synced with authorized exam list.
  useEffect(() => {
    if (selectedExamId == null && exams.length > 0) {
      const firstCoding = exams.find(e => (e.codingP || []).length > 0);
      setSelectedExamId(firstCoding ? firstCoding.id : exams[0].id);
    } else if (selectedExamId != null && exams.length > 0 && !exams.some(e => e.id === selectedExamId)) {
      const firstCoding = exams.find(e => (e.codingP || []).length > 0);
      setSelectedExamId(firstCoding ? firstCoding.id : exams[0].id);
    }
  }, [exams, selectedExamId]);

  const selectedExam = useMemo(
    () => exams.find(e => e.id === selectedExamId) ?? null,
    [exams, selectedExamId],
  );
  const codingQuestions = useMemo(() => selectedExam?.codingP ?? [], [selectedExam]);

  const selectedRun = useMemo(
    () => runs.find(r => r.id === selectedRunId) ?? null,
    [runs, selectedRunId],
  );

  const activeFilters: PlagiarismComparisonFilters = useMemo(() => {
    const minNum = filterMinSimilarity.trim() !== '' ? Number(filterMinSimilarity) : null;
    return {
      questionId: filterQuestionId ? Number(filterQuestionId) : null,
      language: filterLanguage || undefined,
      minSimilarity: minNum != null && Number.isFinite(minNum) ? minNum : null,
      severity: filterSeverity,
      reviewStatus: filterReviewStatus,
    };
  }, [filterQuestionId, filterLanguage, filterMinSimilarity, filterSeverity, filterReviewStatus]);

  const resetFilters = () => {
    setFilterQuestionId('');
    setFilterLanguage('');
    setFilterMinSimilarity('');
    setFilterSeverity('');
    setFilterReviewStatus('');
  };

  const loadRuns = useCallback(async (examId: number) => {
    setRunsLoading(true);
    setRunsError(null);
    setSelectedComparisonId(null);
    setComparisonDetail(null);
    setSummaryRows(null);
    setComparisons([]);
    try {
      const data = await fetchPlagiarismRunsForExam(examId);
      if (!mountedRef.current) return;
      setRuns(data);
      setSelectedRunId(prev => {
        if (prev != null && data.some(r => r.id === prev)) return prev;
        return data.length > 0 ? data[0].id : null;
      });
    } catch (err) {
      if (!mountedRef.current) return;
      setRunsError(getErrorMessage(err, 'Could not load plagiarism run history for this exam.'));
      setRuns([]);
      setSelectedRunId(null);
    } finally {
      if (mountedRef.current) setRunsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorized || selectedExamId == null) return;
    setTriggerQuestionId('');
    setTriggerFeedback(null);
    resetFilters();
    void loadRuns(selectedExamId);
  }, [isAuthorized, selectedExamId, loadRuns]);

  const loadSummaryRows = useCallback(async (runId: number) => {
    try {
      const all = await fetchPlagiarismComparisons(runId, {});
      if (!mountedRef.current) return;
      setSummaryRows(all);
    } catch {
      if (!mountedRef.current) return;
      setSummaryRows(null);
    }
  }, []);

  const loadFilteredComparisons = useCallback(async (runId: number, filters: PlagiarismComparisonFilters) => {
    setComparisonsLoading(true);
    setComparisonsError(null);
    try {
      const rows = await fetchPlagiarismComparisons(runId, filters);
      if (!mountedRef.current) return;
      setComparisons(rows);
    } catch (err) {
      if (!mountedRef.current) return;
      setComparisonsError(getErrorMessage(err, 'Could not load similarity comparisons.'));
      setComparisons([]);
    } finally {
      if (mountedRef.current) setComparisonsLoading(false);
    }
  }, []);

  // Load unfiltered summary rows when a completed run is selected.
  useEffect(() => {
    if (!isAuthorized || !selectedRun || selectedRun.status !== 'COMPLETED') {
      setSummaryRows(null);
      setComparisons([]);
      setComparisonsError(null);
      return;
    }
    void loadSummaryRows(selectedRun.id);
  }, [isAuthorized, selectedRun?.id, selectedRun?.status, loadSummaryRows]);

  // Load filtered table rows whenever run or filters change.
  useEffect(() => {
    if (!isAuthorized || !selectedRun || selectedRun.status !== 'COMPLETED') return;
    void loadFilteredComparisons(selectedRun.id, activeFilters);
  }, [isAuthorized, selectedRun?.id, selectedRun?.status, activeFilters, loadFilteredComparisons]);

  // Poll only while any run in the selected exam is PENDING or RUNNING.
  const activePollingRunIds = useMemo(
    () => runs.filter(r => r.status === 'PENDING' || r.status === 'RUNNING').map(r => r.id),
    [runs],
  );
  const activePollingKey = activePollingRunIds.join(',');

  useEffect(() => {
    if (!isAuthorized || activePollingRunIds.length === 0) return;

    const timer = window.setInterval(async () => {
      try {
        const updates = await Promise.all(
          activePollingRunIds.map(id => fetchPlagiarismRunById(id).catch(() => null)),
        );
        if (!mountedRef.current) return;
        const byId = new Map<number, PlagiarismRunSummary>();
        updates.forEach(u => {
          if (u) byId.set(u.id, u);
        });
        if (byId.size > 0) {
          setRuns(prev => prev.map(r => byId.get(r.id) ?? r));
        }
      } catch {
        // Ignore transient poll errors; next tick or manual refresh recovers.
      }
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isAuthorized, activePollingKey]);

  const handleTriggerRun = async () => {
    if (!selectedExamId || triggering) return;
    const parsedMinToken = Number(minTokenMatchInput);
    if (!Number.isInteger(parsedMinToken) || parsedMinToken < 1 || parsedMinToken > 100) {
      setTriggerFeedback({
        type: 'err',
        text: 'Minimum token match must be a whole number between 1 and 100.',
      });
      return;
    }

    setTriggering(true);
    setTriggerFeedback(null);
    try {
      const created = await triggerPlagiarismRun(selectedExamId, {
        questionId: triggerQuestionId ? Number(triggerQuestionId) : null,
        body: { minTokenMatch: parsedMinToken },
      });
      if (!mountedRef.current) return;
      setRuns(prev => [created, ...prev.filter(r => r.id !== created.id)]);
      setSelectedRunId(created.id);
      setSelectedComparisonId(null);
      setComparisonDetail(null);
      setTriggerFeedback({
        type: 'ok',
        text: `Analysis run #${created.id} queued (${created.status}). Results run asynchronously in the background and this page will update automatically.`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && err.status === 503) {
        setTriggerFeedback({
          type: 'err',
          text: err.message || 'The plagiarism analysis service is temporarily busy (503). Please try again shortly.',
        });
        if (selectedExamId) void loadRuns(selectedExamId);
      } else if (err instanceof ApiError && err.status === 409) {
        setTriggerFeedback({
          type: 'err',
          text: err.message || 'An analysis run is already pending or running for this exam.',
        });
        if (selectedExamId) void loadRuns(selectedExamId);
      } else {
        setTriggerFeedback({
          type: 'err',
          text: getErrorMessage(err, 'Could not start plagiarism analysis.'),
        });
      }
    } finally {
      if (mountedRef.current) setTriggering(false);
    }
  };

  const handleOpenComparison = async (comparisonId: number) => {
    setSelectedComparisonId(comparisonId);
    setDetailLoading(true);
    setDetailError(null);
    setComparisonDetail(null);
    try {
      const detail = await fetchPlagiarismComparisonDetail(comparisonId);
      if (!mountedRef.current) return;
      setComparisonDetail(detail);
    } catch (err) {
      if (!mountedRef.current) return;
      setDetailError(getErrorMessage(err, 'Could not load comparison details.'));
    } finally {
      if (mountedRef.current) setDetailLoading(false);
    }
  };

  const handleReviewSaved = async (updated: PlagiarismComparisonRow) => {
    setComparisons(prev => prev.map(row => (row.id === updated.id ? { ...row, ...updated } : row)));
    setSummaryRows(prev =>
      prev ? prev.map(row => (row.id === updated.id ? { ...row, ...updated } : row)) : prev,
    );
    try {
      const refreshedDetail = await fetchPlagiarismComparisonDetail(updated.id);
      if (mountedRef.current) setComparisonDetail(refreshedDetail);
    } catch {
      if (mountedRef.current) {
        setComparisonDetail(prev => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
      }
    }
    if (selectedRun && selectedRun.status === 'COMPLETED') {
      void loadFilteredComparisons(selectedRun.id, activeFilters);
      void loadSummaryRows(selectedRun.id);
    }
  };

  const summaryCounts = useMemo(() => {
    if (!summaryRows) {
      return { high: null, moderate: null, low: null, pendingReview: null };
    }
    let high = 0;
    let moderate = 0;
    let low = 0;
    let pendingReview = 0;
    for (const row of summaryRows) {
      if (row.severity === 'HIGH') high++;
      else if (row.severity === 'MODERATE') moderate++;
      else low++;
      if (row.reviewStatus === 'UNREVIEWED') pendingReview++;
    }
    return { high, moderate, low, pendingReview };
  }, [summaryRows]);

  const skippedNotes = useMemo(
    () => parseSkippedSummary(selectedRun?.skippedSummaryJson),
    [selectedRun?.skippedSummaryJson],
  );

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    (summaryRows ?? comparisons).forEach(r => {
      if (r.language) langs.add(r.language.toLowerCase());
    });
    return Array.from(langs).sort();
  }, [summaryRows, comparisons]);

  const hasActiveRun = activePollingRunIds.length > 0;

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
            Plagiarism detection reports are available only to authorized Faculty and Head Admin accounts.
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-[1400px] mx-auto">
      {/* Header & Academic Disclaimer */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-[13px] text-muted m-0">
              Analyze coding submissions using JPlag structural token matching to surface pairs for human review.
            </p>
          </div>
          {hasActiveRun && (
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium px-2.5 py-1 rounded-full bg-primary-light text-primary border border-primary/20 w-fit">
              <Spinner size={12} />
              Live status polling active
            </span>
          )}
        </div>

        <div className="rounded-lg bg-primary-light border border-primary/20 px-4 py-3 text-[12.5px] text-foreground flex items-start gap-2.5">
          <i className="ti ti-info-circle text-primary text-[16px] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{PLAGIARISM_DISCLAIMER}</span>
        </div>
      </div>

      {/* Controls: Exam Selection & Trigger Analysis */}
      <Card>
        <CardHead
          title="Run Plagiarism Analysis"
          subtitle="Select an authorized exam and optionally limit the scan to one coding question. Analysis executes asynchronously in the background."
        />

        {exams.length === 0 ? (
          <div className="text-[13px] text-muted py-4">
            No exams are currently available under your account.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label htmlFor="plag-exam-select" className="block text-[12px] font-medium text-muted mb-1">
                  Exam
                </label>
                <Select
                  id="plag-exam-select"
                  value={selectedExamId ?? ''}
                  onChange={e => setSelectedExamId(e.target.value ? Number(e.target.value) : null)}
                >
                  {exams.map(exam => (
                    <option key={exam.id} value={exam.id}>
                      {exam.title} ({(exam.codingP || []).length} coding)
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-3">
                <label htmlFor="plag-question-select" className="block text-[12px] font-medium text-muted mb-1">
                  Question scope (optional)
                </label>
                <Select
                  id="plag-question-select"
                  value={triggerQuestionId}
                  onChange={e => setTriggerQuestionId(e.target.value)}
                  disabled={codingQuestions.length === 0}
                >
                  <option value="">All coding questions</option>
                  {codingQuestions.map(q => (
                    <option key={q.id} value={String(q.id)}>
                      {q.title || `Question #${q.id}`}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="plag-min-tokens" className="block text-[12px] font-medium text-muted mb-1">
                  Min tokens
                </label>
                <Input
                  id="plag-min-tokens"
                  type="number"
                  min={1}
                  max={100}
                  value={minTokenMatchInput}
                  onChange={e => setMinTokenMatchInput(e.target.value)}
                />
              </div>

              <div className="md:col-span-2 flex">
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full h-[38px] justify-center"
                  disabled={triggering || !selectedExamId || codingQuestions.length === 0 || hasActiveRun}
                  onClick={handleTriggerRun}
                >
                  {triggering ? <Spinner size={14} /> : <i className="ti ti-player-play" aria-hidden="true" />}
                  {triggering ? 'Submitting…' : 'Run Analysis'}
                </Button>
              </div>
            </div>

            {selectedExam && codingQuestions.length === 0 && (
              <div className="text-[12px] text-warning bg-[rgba(180,83,9,0.07)] border border-[rgba(180,83,9,0.24)] rounded-md px-3 py-2">
                This exam has no coding questions configured for JPlag comparison.
              </div>
            )}

            {hasActiveRun && !triggerFeedback && (
              <div className="text-[12px] text-muted">
                An analysis run is currently queued or in progress for this exam. Wait for completion before starting a new run.
              </div>
            )}

            {triggerFeedback && (
              <div
                className={[
                  'text-[12.5px] rounded-md border px-3 py-2',
                  triggerFeedback.type === 'ok'
                    ? 'bg-[rgba(15,118,110,0.08)] border-[rgba(15,118,110,0.28)] text-accent'
                    : 'bg-[rgba(185,28,28,0.06)] border-danger/25 text-danger',
                ].join(' ')}
              >
                {triggerFeedback.text}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Run History */}
      <Card>
        <CardHead
          title="Analysis Run History"
          subtitle="Select a run to inspect its summary metrics and comparison pairs."
          action={
            selectedExamId != null ? (
              <Button variant="secondary" size="sm" onClick={() => void loadRuns(selectedExamId)} disabled={runsLoading}>
                <i className="ti ti-refresh" aria-hidden="true" />
                Refresh
              </Button>
            ) : undefined
          }
        />

        {runsLoading && (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}

        {!runsLoading && runsError && (
          <div className="rounded-md border border-danger/25 bg-[rgba(185,28,28,0.06)] px-3.5 py-3 text-[13px] text-danger">
            {runsError}
          </div>
        )}

        {!runsLoading && !runsError && runs.length === 0 && (
          <div className="text-center py-8 text-[13px] text-muted">
            No plagiarism analysis runs have been recorded for this exam yet.
          </div>
        )}

        {!runsLoading && !runsError && runs.length > 0 && (
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Run</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Scope</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Status</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Comparisons</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Flagged</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Started</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Completed</th>
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Action</th>
                </tr>
              </thead>
              <tbody>
                {runs.map(run => {
                  const isSelected = run.id === selectedRunId;
                  const statusMeta = RUN_STATUS_BADGE[run.status];
                  return (
                    <tr
                      key={run.id}
                      className={isSelected ? 'bg-primary-light/60' : 'hover:bg-surface-2 transition-colors'}
                    >
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line font-semibold tabular-nums text-foreground">
                        #{run.id}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12.5px] border-t border-line text-foreground">
                        {run.questionTitle || (run.questionId ? `Question #${run.questionId}` : 'All coding')}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12.5px] border-t border-line">
                        <Badge cls={statusMeta.cls}>
                          {(run.status === 'PENDING' || run.status === 'RUNNING') && (
                            <span className="inline-block w-1.5 h-1.5 rounded-full bg-current mr-1.5 animate-blink" />
                          )}
                          {statusMeta.label}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line tabular-nums text-foreground">
                        {run.status === 'COMPLETED' ? run.totalPairsCompared : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line tabular-nums text-foreground">
                        {run.status === 'COMPLETED' ? run.flaggedPairsCount : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12px] border-t border-line text-muted whitespace-nowrap">
                        {formatDateTime(run.startedAt || run.createdAt)}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12px] border-t border-line text-muted whitespace-nowrap">
                        {formatDateTime(run.completedAt)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right border-t border-line">
                        <Button
                          variant={isSelected ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => {
                            setSelectedRunId(run.id);
                            setSelectedComparisonId(null);
                            setComparisonDetail(null);
                          }}
                        >
                          {isSelected ? 'Selected' : 'Open'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {selectedRun && selectedRun.status === 'FAILED' && selectedRun.errorMessage && (
          <div className="mt-3 rounded-md border border-danger/25 bg-[rgba(185,28,28,0.06)] px-3.5 py-2.5 text-[12.5px] text-danger">
            <strong>Run #{selectedRun.id} failed:</strong> {selectedRun.errorMessage}
          </div>
        )}

        {selectedRun && skippedNotes.length > 0 && (
          <div className="mt-3 rounded-md border border-line bg-surface-2 px-3.5 py-2.5">
            <div className="text-[12px] font-semibold text-foreground mb-1">
              Skipped / advisory notices ({skippedNotes.length})
            </div>
            <ul className="m-0 pl-4 text-[12px] text-muted space-y-0.5">
              {skippedNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {/* Summary Cards */}
      {selectedRun && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-surface border border-line rounded-xl p-4">
            <div className="text-[11.5px] text-muted font-medium">Total comparisons</div>
            <div className="text-[24px] font-bold text-foreground tabular-nums mt-1">
              {selectedRun.status === 'COMPLETED' ? selectedRun.totalPairsCompared : '—'}
            </div>
            <div className="text-[11px] text-muted mt-0.5 tabular-nums">
              {selectedRun.status === 'COMPLETED'
                ? `${selectedRun.totalSubmissionsAnalyzed} submissions`
                : RUN_STATUS_BADGE[selectedRun.status].label}
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4">
            <div className="text-[11.5px] text-muted font-medium">High similarity</div>
            <div className="text-[24px] font-bold text-danger tabular-nums mt-1">
              {summaryCounts.high ?? '—'}
            </div>
            <div className="text-[11px] text-muted mt-0.5 tabular-nums">
              ≥ {selectedRun.thresholdHigh}%
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4">
            <div className="text-[11.5px] text-muted font-medium">Moderate similarity</div>
            <div className="text-[24px] font-bold text-warning tabular-nums mt-1">
              {summaryCounts.moderate ?? '—'}
            </div>
            <div className="text-[11px] text-muted mt-0.5 tabular-nums">
              {selectedRun.thresholdModerate}–{(selectedRun.thresholdHigh - 0.1).toFixed(1)}%
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4">
            <div className="text-[11.5px] text-muted font-medium">Low similarity</div>
            <div className="text-[24px] font-bold text-accent tabular-nums mt-1">
              {summaryCounts.low ?? '—'}
            </div>
            <div className="text-[11px] text-muted mt-0.5 tabular-nums">
              &lt; {selectedRun.thresholdModerate}%
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4 col-span-2 md:col-span-1">
            <div className="text-[11.5px] text-muted font-medium">Review pending</div>
            <div className="text-[24px] font-bold text-primary tabular-nums mt-1">
              {summaryCounts.pendingReview ?? '—'}
            </div>
            <div className="text-[11px] text-muted mt-0.5">
              Unreviewed pairs
            </div>
          </div>
        </div>
      )}

      {/* Comparison Detail & Human Review Viewer */}
      {selectedComparisonId != null && (
        <CodeDiffViewer
          detail={comparisonDetail}
          loading={detailLoading}
          error={detailError}
          onClose={() => {
            setSelectedComparisonId(null);
            setComparisonDetail(null);
            setDetailError(null);
          }}
          onReviewed={handleReviewSaved}
        />
      )}

      {/* Comparison Results Table */}
      {selectedRun && selectedRun.status === 'COMPLETED' && (
        <Card>
          <CardHead
            title={`Comparison Results (Run #${selectedRun.id})`}
            subtitle="Source code is excluded from this list for performance and privacy. Click View Details to inspect a pair side by side."
            action={
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
            <div>
              <label htmlFor="plag-filter-q" className="block text-[11.5px] font-medium text-muted mb-1">
                Question
              </label>
              <Select
                id="plag-filter-q"
                value={filterQuestionId}
                onChange={e => setFilterQuestionId(e.target.value)}
              >
                <option value="">All questions</option>
                {codingQuestions.map(q => (
                  <option key={q.id} value={String(q.id)}>
                    {q.title || `Question #${q.id}`}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="plag-filter-lang" className="block text-[11.5px] font-medium text-muted mb-1">
                Language
              </label>
              <Select
                id="plag-filter-lang"
                value={filterLanguage}
                onChange={e => setFilterLanguage(e.target.value)}
              >
                <option value="">All languages</option>
                {availableLanguages.map(lang => (
                  <option key={lang} value={lang}>
                    {lang.toUpperCase()}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="plag-filter-min" className="block text-[11.5px] font-medium text-muted mb-1">
                Min similarity (%)
              </label>
              <Input
                id="plag-filter-min"
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 50"
                value={filterMinSimilarity}
                onChange={e => setFilterMinSimilarity(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="plag-filter-sev" className="block text-[11.5px] font-medium text-muted mb-1">
                Severity
              </label>
              <Select
                id="plag-filter-sev"
                value={filterSeverity}
                onChange={e => setFilterSeverity(e.target.value as PlagiarismSeverity | '')}
              >
                <option value="">All severities</option>
                <option value="HIGH">High</option>
                <option value="MODERATE">Moderate</option>
                <option value="LOW">Low</option>
              </Select>
            </div>

            <div>
              <label htmlFor="plag-filter-rev" className="block text-[11.5px] font-medium text-muted mb-1">
                Review status
              </label>
              <Select
                id="plag-filter-rev"
                value={filterReviewStatus}
                onChange={e => setFilterReviewStatus(e.target.value as PlagiarismReviewStatus | '')}
              >
                <option value="">All statuses</option>
                <option value="UNREVIEWED">Pending review</option>
                <option value="CONFIRMED_PLAGIARISM">Confirmed plagiarism</option>
                <option value="FALSE_POSITIVE">False positive</option>
                <option value="NEEDS_DISCUSSION">Needs discussion</option>
              </Select>
            </div>
          </div>

          {comparisonsLoading && (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          )}

          {!comparisonsLoading && comparisonsError && (
            <div className="rounded-md border border-danger/25 bg-[rgba(185,28,28,0.06)] px-3.5 py-3 text-[13px] text-danger">
              {comparisonsError}
            </div>
          )}

          {!comparisonsLoading && !comparisonsError && comparisons.length === 0 && (
            <div className="text-center py-8 text-[13px] text-muted">
              No comparison pairs match the current selection.
            </div>
          )}

          {!comparisonsLoading && !comparisonsError && comparisons.length > 0 && (
            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full border-collapse min-w-[860px]">
                <thead>
                  <tr className="bg-surface-2">
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Student 1</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Student 2</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Question</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Language</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Similarity</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Tokens</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Severity</th>
                    <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Review</th>
                    <th className="px-3.5 py-2.5 text-right text-[11px] font-bold text-muted uppercase tracking-[0.4px]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisons.map(row => {
                    const sevMeta = SEVERITY_BADGE[row.severity];
                    const revMeta = REVIEW_BADGE[row.reviewStatus];
                    const isOpen = row.id === selectedComparisonId;
                    return (
                      <tr
                        key={row.id}
                        className={isOpen ? 'bg-primary-light/60' : 'hover:bg-surface-2 transition-colors'}
                      >
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line font-medium text-foreground">
                          {row.studentAName || `Student #${row.studentAId}`}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line font-medium text-foreground">
                          {row.studentBName || `Student #${row.studentBId}`}
                        </td>
                        <td className="px-3.5 py-2.5 text-[12.5px] border-t border-line text-foreground">
                          {row.questionTitle || `Question #${row.questionId}`}
                        </td>
                        <td className="px-3.5 py-2.5 text-[12px] border-t border-line uppercase font-medium text-muted">
                          {row.language}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                          <div className="flex items-center gap-2 min-w-[100px]">
                            <span className="font-semibold tabular-nums text-foreground w-12">
                              {row.avgSimilarity.toFixed(1)}%
                            </span>
                            <div className="flex-1 h-1.5 bg-surface-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${similarityBarColor(row.severity)}`}
                                style={{ width: `${Math.min(Math.max(row.avgSimilarity, 0), 100)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line tabular-nums text-foreground">
                          {row.matchedTokens}
                        </td>
                        <td className="px-3.5 py-2.5 border-t border-line">
                          <Badge cls={sevMeta.cls}>{sevMeta.label}</Badge>
                        </td>
                        <td className="px-3.5 py-2.5 border-t border-line">
                          <Badge cls={revMeta.cls}>{revMeta.label}</Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right border-t border-line">
                          <Button
                            variant={isOpen ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => void handleOpenComparison(row.id)}
                          >
                            View Details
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
      )}
    </div>
  );
}
