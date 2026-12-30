import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card, CardHead, Modal, Select, Skeleton } from '@/components/ui';
import {
  fetchAdaptiveModelStatus,
  fetchAdaptiveSessionsForExam,
  fetchAdaptiveSessionTrace,
  trainAdaptiveModel,
} from '../../../services/adaptiveService';
import { getErrorMessage } from '../../../utils/helpers';
import type {
  AdaptiveModelReadinessResponse,
  AdaptiveModelTrainingResponse,
  AdaptiveSessionStatus,
  AdaptiveStaffSessionDetailResponse,
  AdaptiveStaffSessionSummary,
} from '../../../types';

const STATUS_BADGE: Record<AdaptiveSessionStatus, { cls: string; label: string }> = {
  IN_PROGRESS: { cls: 'b-blue', label: 'In Progress' },
  COMPLETED: { cls: 'b-green', label: 'Completed' },
  AUTO_SUBMITTED: { cls: 'b-yellow', label: 'Auto Submitted' },
  TIME_EXPIRED: { cls: 'b-red', label: 'Time Expired' },
  LOCKED: { cls: 'b-red', label: 'Locked' },
};

function fmtDateTime(value?: string | null): string {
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

function fmtNum(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

export default function AdaptiveMonitoring() {
  const { state } = useAuth();
  const { role, exams } = state;
  const isSuperAdmin = role === 'superadmin';
  const isAuthorized = role === 'faculty' || role === 'superadmin';

  const adaptiveExams = useMemo(
    () => exams.filter(e => !!e.adaptiveEnabled),
    [exams],
  );
  const availableExams = adaptiveExams.length > 0 ? adaptiveExams : exams;

  const [tab, setTab] = useState<'sessions' | 'model'>('sessions');
  const [selectedExamId, setSelectedExamId] = useState<number | null>(
    () => adaptiveExams[0]?.id ?? exams[0]?.id ?? null,
  );
  const [sessions, setSessions] = useState<AdaptiveStaffSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  const [trace, setTrace] = useState<AdaptiveStaffSessionDetailResponse | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);

  const [modelStatus, setModelStatus] = useState<AdaptiveModelReadinessResponse | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const [confirmTrainOpen, setConfirmTrainOpen] = useState(false);
  const [training, setTraining] = useState(false);
  const [trainingResult, setTrainingResult] = useState<AdaptiveModelTrainingResponse | null>(null);

  useEffect(() => {
    if (selectedExamId === null && availableExams.length > 0) {
      setSelectedExamId(availableExams[0].id);
    }
  }, [availableExams, selectedExamId]);

  const loadSessions = useCallback(async (examId: number) => {
    setSessionsLoading(true);
    setSessionsError(null);
    setTrace(null);
    try {
      const data = await fetchAdaptiveSessionsForExam(examId);
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      setSessions([]);
      setSessionsError(getErrorMessage(err, 'Could not load adaptive sessions.'));
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const loadModelStatus = useCallback(async () => {
    setModelLoading(true);
    setModelError(null);
    try {
      const data = await fetchAdaptiveModelStatus();
      setModelStatus(data);
    } catch (err) {
      setModelError(getErrorMessage(err, 'Could not load model readiness status.'));
    } finally {
      setModelLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorized) return;
    if (tab === 'sessions' && selectedExamId !== null) {
      void loadSessions(selectedExamId);
    }
  }, [isAuthorized, tab, selectedExamId, loadSessions]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (tab === 'model') {
      void loadModelStatus();
    }
  }, [isAuthorized, tab, loadModelStatus]);

  const openTrace = async (sessionId: number) => {
    setTraceLoading(true);
    setTraceError(null);
    try {
      const data = await fetchAdaptiveSessionTrace(sessionId);
      setTrace(data);
    } catch (err) {
      setTraceError(getErrorMessage(err, 'Could not load session trace.'));
    } finally {
      setTraceLoading(false);
    }
  };

  const handleTrain = async () => {
    setConfirmTrainOpen(false);
    setTraining(true);
    setModelError(null);
    try {
      const result = await trainAdaptiveModel();
      setTrainingResult(result);
      if (result.readiness) {
        setModelStatus(result.readiness);
      } else {
        await loadModelStatus();
      }
    } catch (err) {
      setModelError(getErrorMessage(err, 'Could not trigger model training.'));
    } finally {
      setTraining(false);
    }
  };

  if (!isAuthorized) {
    return (
      <Card>
        <div className="text-center py-10 text-muted text-[13px]">
          You do not have permission to view adaptive assessment monitoring.
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header + Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[18px] font-bold text-foreground m-0">
            Adaptive Assessment Engine
          </h2>
          <p className="text-[12.5px] text-muted m-0 mt-0.5">
            Monitor student adaptive sessions, question-selection traces, and supervised ML readiness.
          </p>
        </div>

        <div className="flex gap-1 bg-surface border border-line p-1 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={`px-3.5 py-1.5 rounded-md border-0 cursor-pointer text-[12.5px] font-semibold transition-colors ${
              tab === 'sessions'
                ? 'bg-primary text-white'
                : 'bg-transparent text-muted hover:bg-surface-2 hover:text-foreground'
            }`}
          >
            Session Monitoring
          </button>
          <button
            type="button"
            onClick={() => setTab('model')}
            className={`px-3.5 py-1.5 rounded-md border-0 cursor-pointer text-[12.5px] font-semibold transition-colors ${
              tab === 'model'
                ? 'bg-primary text-white'
                : 'bg-transparent text-muted hover:bg-surface-2 hover:text-foreground'
            }`}
          >
            Model Readiness
          </button>
        </div>
      </div>

      {/* Staff Transparency Note */}
      <div className="bg-primary-light border border-[rgba(112,31,59,0.2)] rounded-lg px-4 py-2.5 text-[12px] text-foreground flex items-start gap-2">
        <i className="ti ti-info-circle text-primary mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          Latent ability estimates (<strong>&theta;</strong>) and selection traces are staff-only analytical metrics. Official exam marks, percentages, and pass/fail grades always come from actual graded MCQ responses.
        </span>
      </div>

      {/* ── Tab 1: Sessions ─────────────────────────────────────────────────── */}
      {tab === 'sessions' && (
        <>
          <Card>
            <CardHead
              title="Adaptive Sessions"
              subtitle={
                adaptiveExams.length > 0
                  ? 'Select an adaptive exam to inspect student progress and ability trajectories.'
                  : 'No adaptive exams are configured yet. Enable Adaptive Mode when creating an MCQ exam in Exam Config.'
              }
              action={
                availableExams.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <Select
                      value={selectedExamId ?? ''}
                      onChange={e => setSelectedExamId(e.target.value ? Number(e.target.value) : null)}
                      aria-label="Select exam"
                      className="min-w-52"
                    >
                      {availableExams.map(e => (
                        <option key={e.id} value={e.id}>
                          {e.title}{e.adaptiveEnabled ? ' (Adaptive)' : ''}
                        </option>
                      ))}
                    </Select>
                    {selectedExamId !== null && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={sessionsLoading}
                        onClick={() => void loadSessions(selectedExamId)}
                        title="Refresh sessions"
                      >
                        <i className="ti ti-refresh" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ) : undefined
              }
            />

            {sessionsError && (
              <div className="mb-3 px-3.5 py-2.5 rounded-lg bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.2)] text-danger text-[12.5px]">
                {sessionsError}
              </div>
            )}

            {sessionsLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : sessions.length === 0 ? (
              <div className="text-center py-8 px-4 text-[13px] text-muted border border-dashed border-line-strong rounded-lg bg-surface-2">
                No adaptive sessions recorded for this exam yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-line rounded-lg">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-surface-2">
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Student</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Status</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Progress</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Ability (&theta; &plusmn; SE)</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Model</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Started</th>
                      <th className="px-3.5 py-2.5 text-right text-[10.5px] font-bold text-muted uppercase tracking-[.5px]">Trace</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map(s => {
                      const badge = STATUS_BADGE[s.status] || { cls: 'b-blue', label: s.status };
                      return (
                        <tr key={s.id} className="hover:bg-surface-2 transition-colors">
                          <td className="px-3.5 py-2.5 border-t border-line text-[13px] font-semibold text-foreground">
                            {s.studentName}
                            <span className="text-[11px] text-muted font-normal ml-1.5">#{s.studentId}</span>
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line">
                            <Badge cls={badge.cls}>{badge.label}</Badge>
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-[13px] text-foreground tabular-nums">
                            {s.questionsServed} / {s.targetCount}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-[13px] text-foreground font-mono tabular-nums">
                            {fmtNum(s.currentTheta, 2)} &plusmn; {fmtNum(s.currentThetaSe, 2)}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line">
                            <Badge cls={s.modelType === 'LOGISTIC_REGRESSION' ? 'b-green' : 'b-purple'}>
                              {s.modelType === 'LOGISTIC_REGRESSION' ? 'Logistic Regression' : 'IRT Online'}
                            </Badge>
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-[11.5px] text-muted whitespace-nowrap">
                            {fmtDateTime(s.startedAt)}
                          </td>
                          <td className="px-3.5 py-2.5 border-t border-line text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={traceLoading}
                              onClick={() => void openTrace(s.id)}
                            >
                              <i className="ti ti-list-details" aria-hidden="true" />
                              View Trace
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

          {traceError && (
            <div className="px-4 py-3 rounded-lg bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.2)] text-danger text-[13px]">
              {traceError}
            </div>
          )}

          {trace && (
            <Card>
              <CardHead
                title={`Session Trace — ${trace.session.studentName}`}
                subtitle={`${trace.session.examTitle} · Model: ${trace.session.modelType} · Final θ: ${fmtNum(trace.session.currentTheta, 2)} ± ${fmtNum(trace.session.currentThetaSe, 2)}`}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setTrace(null)}>
                    Close
                  </Button>
                }
              />

              {/* Compact Theta Progression Visual */}
              {trace.responses.length > 0 && (
                <div className="mb-4 p-3.5 rounded-lg bg-surface-2 border border-line">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-muted mb-2">
                    Ability Trajectory (&theta; range: &minus;2.5 to +2.5)
                  </div>
                  <div className="flex items-end gap-2 h-20 overflow-x-auto pb-1">
                    {trace.responses.map(r => {
                      const val = r.thetaAfter ?? r.thetaBefore;
                      const heightPct = Math.max(8, Math.min(100, Math.round(((val + 2.5) / 5.0) * 100)));
                      const barCls =
                        r.correct === true ? 'bg-accent' : r.correct === false ? 'bg-danger' : 'bg-muted';
                      return (
                        <div key={r.id} className="flex flex-col items-center gap-1 min-w-10">
                          <span className="text-[10px] font-mono text-muted">{fmtNum(val, 2)}</span>
                          <div className="w-6 h-12 bg-surface-3 rounded-sm flex items-end overflow-hidden">
                            <div className={`w-full rounded-sm ${barCls}`} style={{ height: `${heightPct}%` }} />
                          </div>
                          <span className="text-[10px] font-semibold text-foreground">Q{r.sequenceNumber}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-line rounded-lg">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-surface-2">
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Seq</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">QID</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Topic</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Diff</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Outcome</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Time</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">&theta; Before &rarr; After</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Pred P</th>
                      <th className="px-3 py-2 text-left text-[10.5px] font-bold text-muted uppercase">Selection Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trace.responses.map(r => (
                      <tr key={r.id} className="hover:bg-surface-2">
                        <td className="px-3 py-2 border-t border-line text-[12.5px] font-semibold tabular-nums">
                          {r.sequenceNumber}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12px] font-mono text-muted">
                          #{r.questionId}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12.5px] text-foreground">
                          {r.topic || 'General'}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12px]">
                          <Badge cls={r.itemDifficulty === 'Hard' ? 'b-red' : r.itemDifficulty === 'Easy' ? 'b-green' : 'b-yellow'}>
                            {r.itemDifficulty || '—'}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12px]">
                          {r.answeredAt === null ? (
                            <Badge cls="b-blue">Pending</Badge>
                          ) : r.correct ? (
                            <Badge cls="b-green">Correct ({r.marksEarned ?? 0}/{r.maxMarks})</Badge>
                          ) : (
                            <Badge cls="b-red">Incorrect (0/{r.maxMarks})</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12px] text-muted tabular-nums whitespace-nowrap">
                          {r.responseTimeSeconds !== null && r.responseTimeSeconds !== undefined
                            ? `${r.responseTimeSeconds}s`
                            : '—'}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12px] font-mono text-foreground whitespace-nowrap">
                          {fmtNum(r.thetaBefore, 2)} &rarr; {fmtNum(r.thetaAfter, 2)}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[12px] font-mono text-muted">
                          {r.predictedPCorrect !== null && r.predictedPCorrect !== undefined
                            ? `${Math.round(r.predictedPCorrect * 100)}%`
                            : '—'}
                        </td>
                        <td className="px-3 py-2 border-t border-line text-[11.5px] text-muted max-w-64">
                          {r.selectionReason || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ── Tab 2: Model Readiness ──────────────────────────────────────────── */}
      {tab === 'model' && (
        <Card>
          <CardHead
            title="Supervised ML Readiness &amp; Active Model"
            subtitle="L2-regularized Logistic Regression activates only once real labeled data meets all thresholds and beats the IRT baseline."
            action={
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={modelLoading || training}
                  onClick={() => void loadModelStatus()}
                >
                  <i className="ti ti-refresh" aria-hidden="true" />
                  Refresh
                </Button>
                {isSuperAdmin && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={training || modelLoading}
                    onClick={() => setConfirmTrainOpen(true)}
                  >
                    <i className="ti ti-cpu" aria-hidden="true" />
                    {training ? 'Training…' : 'Trigger Training'}
                  </Button>
                )}
              </div>
            }
          />

          {modelError && (
            <div className="mb-3 px-3.5 py-2.5 rounded-lg bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.2)] text-danger text-[12.5px]">
              {modelError}
            </div>
          )}

          {modelLoading && !modelStatus ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : modelStatus ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-lg border border-line bg-surface-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Active Model</div>
                  <div className="font-display text-[17px] font-bold text-primary mt-1">
                    {modelStatus.activeModelType === 'LOGISTIC_REGRESSION' ? 'Logistic Regression' : 'IRT Online (1PL)'}
                  </div>
                  <div className="text-[11.5px] text-muted mt-0.5">
                    {modelStatus.activeModelType === 'IRT_ONLINE'
                      ? 'Bayesian fallback active'
                      : 'Validated ML snapshot active'}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-line bg-surface-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Training Status</div>
                  <div className="mt-1.5">
                    <Badge cls={modelStatus.readyForSupervisedTraining ? 'b-green' : 'b-yellow'}>
                      {modelStatus.readyForSupervisedTraining ? 'READY' : 'NOT_READY'}
                    </Badge>
                  </div>
                  <div className="text-[11.5px] text-muted mt-1">
                    {modelStatus.readyForSupervisedTraining
                      ? 'Eligible for supervised training'
                      : 'Insufficient real response data'}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-line bg-surface-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">LR Eligibility</div>
                  <div className="font-display text-[17px] font-bold text-foreground mt-1">
                    {modelStatus.readyForSupervisedTraining ? 'Eligible' : 'Not Eligible'}
                  </div>
                  <div className="text-[11.5px] text-muted mt-0.5">
                    Requires student-aware validation gain
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-line bg-surface-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Training Action</div>
                  <div className="font-display text-[15px] font-bold text-foreground mt-1">
                    {isSuperAdmin ? 'Authorized (Head Admin)' : 'Head Admin Only'}
                  </div>
                  <div className="text-[11.5px] text-muted mt-0.5">
                    No synthetic training data is ever generated
                  </div>
                </div>
              </div>

              {/* Readiness Threshold Bars */}
              <div className="p-4 rounded-lg border border-line bg-surface">
                <div className="text-[12.5px] font-bold text-foreground mb-3">
                  Real Dataset Readiness Thresholds
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      label: 'Labeled Responses',
                      current: modelStatus.totalResponses,
                      required: modelStatus.minResponsesRequired,
                    },
                    {
                      label: 'Distinct Students',
                      current: modelStatus.distinctStudents,
                      required: modelStatus.minStudentsRequired,
                    },
                    {
                      label: 'Distinct Questions',
                      current: modelStatus.distinctQuestions,
                      required: modelStatus.minQuestionsRequired,
                    },
                  ].map(item => {
                    const pct = item.required > 0 ? Math.min(100, Math.round((item.current / item.required) * 100)) : 0;
                    const met = item.current >= item.required;
                    return (
                      <div key={item.label}>
                        <div className="flex justify-between text-[12px] mb-1">
                          <span className="font-semibold text-foreground">{item.label}</span>
                          <span className="font-mono text-muted tabular-nums">
                            {item.current} / {item.required}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-surface-3 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${met ? 'bg-accent' : 'bg-primary'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Active Validated Snapshot Metadata (only when truly trained & active) */}
              {modelStatus.activeSnapshot && (
                <div className="p-4 rounded-lg border border-[rgba(15,118,110,0.3)] bg-[rgba(15,118,110,0.05)]">
                  <div className="text-[12.5px] font-bold text-accent mb-2">
                    Active Validated Snapshot (v{modelStatus.activeSnapshot.version})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
                    <div>
                      <span className="text-muted block">Schema</span>
                      <strong className="font-mono">{modelStatus.activeSnapshot.featureSchemaVersion}</strong>
                    </div>
                    <div>
                      <span className="text-muted block">Training Rows</span>
                      <strong className="tabular-nums">{modelStatus.activeSnapshot.trainingRows}</strong>
                    </div>
                    <div>
                      <span className="text-muted block">Val Log Loss</span>
                      <strong className="font-mono">{fmtNum(modelStatus.activeSnapshot.valLogLoss, 4)}</strong>
                    </div>
                    <div>
                      <span className="text-muted block">Val Brier / AUC</span>
                      <strong className="font-mono">
                        {fmtNum(modelStatus.activeSnapshot.valBrier, 4)} / {fmtNum(modelStatus.activeSnapshot.valAuc, 3)}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {/* Latest Training Outcome */}
              {trainingResult && (
                <div
                  className={`p-3.5 rounded-lg border text-[12.5px] ${
                    trainingResult.activated
                      ? 'border-[rgba(15,118,110,0.3)] bg-[rgba(15,118,110,0.06)] text-accent'
                      : 'border-[rgba(180,83,9,0.28)] bg-[rgba(180,83,9,0.07)] text-warning'
                  }`}
                >
                  <div className="font-bold mb-0.5">
                    Training Attempt: {trainingResult.activated ? 'Activated' : trainingResult.readinessStatus}
                  </div>
                  <div>{trainingResult.message}</div>
                </div>
              )}
            </div>
          ) : null}
        </Card>
      )}

      <Modal open={confirmTrainOpen} title="Trigger Supervised Model Training?" onClose={() => setConfirmTrainOpen(false)} width={460}>
        <p className="text-[13px] text-muted leading-relaxed m-0 mb-5">
          This asks the backend to evaluate real labeled adaptive responses and train an L2-regularized Logistic Regression model. If readiness thresholds are not met or validation does not outperform the IRT baseline, nothing is activated and <strong>IRT Online</strong> remains active.
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" onClick={() => setConfirmTrainOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={training} onClick={() => void handleTrain()}>
            Confirm Training
          </Button>
        </div>
      </Modal>
    </div>
  );
}
