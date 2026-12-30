import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card, Modal, Spinner } from '@/components/ui';
import { ApiError } from '../../../services/apiClient';
import {
  clearActiveAdaptiveSessionRef,
  fetchAdaptiveSession,
  finishAdaptiveSession,
  loadActiveAdaptiveSessionRef,
  saveActiveAdaptiveSessionRef,
  submitAdaptiveAnswer,
} from '../../../services/adaptiveService';
import { fetchMyResults } from '../../../services/resultService';
import { fmtTime, getErrorMessage } from '../../../utils/helpers';
import type { AdaptiveStudentStateResponse } from '../../../types';

const COMPLETION_META: Record<string, { label: string; desc: string; badge: string }> = {
  TARGET_REACHED: {
    label: 'Assessment Completed',
    desc: 'You have completed all scheduled questions for this adaptive assessment.',
    badge: 'b-green',
  },
  POOL_EXHAUSTED: {
    label: 'Assessment Completed Early',
    desc: 'No additional eligible questions remained under the exam rules. Your official score is based strictly on the questions you answered.',
    badge: 'b-blue',
  },
  MANUAL_FINISH: {
    label: 'Submitted Early',
    desc: 'You finished the assessment early. Unanswered target questions count toward the maximum marks.',
    badge: 'b-yellow',
  },
  TIME_EXPIRED: {
    label: 'Time Expired',
    desc: 'Your allotted exam time ended and the session was finalized automatically.',
    badge: 'b-red',
  },
  LOCKED: {
    label: 'Session Locked',
    desc: 'This exam session is currently locked. Please contact your instructor.',
    badge: 'b-red',
  },
};

function friendlyApiError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'You do not have permission to access this adaptive session.';
    if (err.status === 404) return 'This adaptive session could not be found.';
    if (err.status === 409) return err.message || 'This session state no longer allows that action.';
    if (err.status === 0) return 'Network error — could not reach the AssessIQ server. You can safely retry.';
    return err.message;
  }
  return getErrorMessage(err, 'An unexpected error occurred.');
}

export default function AdaptiveExamPage() {
  const { state, dispatch } = useAuth();
  const [sessionState, setSessionState] = useState<AdaptiveStudentStateResponse | null>(
    state.activeAdaptiveState ?? null,
  );
  const [loading, setLoading] = useState(!state.activeAdaptiveState);
  const [error, setError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [displaySeconds, setDisplaySeconds] = useState<number>(
    state.activeAdaptiveState?.session.remainingSeconds ?? 0,
  );
  // Keeps the last submitted payload so a transient network error retries idempotently.
  const [pendingRetryPayload, setPendingRetryPayload] = useState<{ questionId: number; optionIndex: number } | null>(null);

  const inFlightRef = useRef(false);
  const expiryCheckedRef = useRef(false);

  const sessionId =
    sessionState?.session.sessionId ??
    state.activeAdaptiveSessionId ??
    loadActiveAdaptiveSessionRef()?.sessionId ??
    null;

  const applyServerState = useCallback(
    (next: AdaptiveStudentStateResponse) => {
      setSessionState(next);
      setDisplaySeconds(Math.max(0, Math.floor(next.session.remainingSeconds ?? 0)));
      setError(null);
      expiryCheckedRef.current = false;

      if (next.session.status === 'IN_PROGRESS') {
        saveActiveAdaptiveSessionRef(next.session.sessionId, next.session.examId);
        dispatch({
          type: 'SET',
          payload: {
            activeAdaptiveSessionId: next.session.sessionId,
            activeAdaptiveState: next,
          },
        });
      } else {
        clearActiveAdaptiveSessionRef();
        dispatch({
          type: 'SET',
          payload: {
            activeAdaptiveSessionId: next.session.sessionId,
            activeAdaptiveState: next,
          },
        });
      }
    },
    [dispatch],
  );

  // Refresh-safe recovery via GET /api/adaptive/session/{sessionId} — never calls /start.
  const loadSession = useCallback(
    async (targetSessionId: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchAdaptiveSession(targetSessionId);
        applyServerState(res);
        setSelectedOption(null);
        setPendingRetryPayload(null);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          clearActiveAdaptiveSessionRef();
        }
        setError(friendlyApiError(err));
      } finally {
        setLoading(false);
      }
    },
    [applyServerState],
  );

  useEffect(() => {
    if (state.activeAdaptiveState) {
      applyServerState(state.activeAdaptiveState);
      setLoading(false);
      return;
    }
    if (sessionId !== null) {
      void loadSession(sessionId);
    } else {
      setLoading(false);
      setError('No active adaptive session was found. Please return to the exams list.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Display countdown synchronized from backend remainingSeconds (never extends exam time).
  const isInProgress = sessionState?.session.status === 'IN_PROGRESS';
  useEffect(() => {
    if (!isInProgress) return;
    const id = window.setInterval(() => {
      setDisplaySeconds(prev => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isInProgress, sessionState?.session.sessionId, sessionState?.session.questionsServed]);

  // When display timer hits 0, re-query backend so server finalizes authoritatively as TIME_EXPIRED.
  useEffect(() => {
    if (isInProgress && displaySeconds === 0 && sessionId !== null && !expiryCheckedRef.current) {
      expiryCheckedRef.current = true;
      void loadSession(sessionId);
    }
  }, [isInProgress, displaySeconds, sessionId, loadSession]);

  const handleSubmitAnswer = async () => {
    if (!sessionState?.currentQuestion || sessionId === null) return;
    const optionToSend = pendingRetryPayload?.questionId === sessionState.currentQuestion.id
      ? pendingRetryPayload.optionIndex
      : selectedOption;
    if (optionToSend === null || inFlightRef.current) return;

    const currentQuestionId = sessionState.currentQuestion.id;
    inFlightRef.current = true;
    setSubmitting(true);
    setActionError(null);
    try {
      const next = await submitAdaptiveAnswer(sessionId, {
        questionId: currentQuestionId,
        selectedOptionIndex: optionToSend,
      });
      setPendingRetryPayload(null);
      setSelectedOption(null);
      applyServerState(next);
    } catch (err) {
      const msg = friendlyApiError(err);
      setActionError(msg);
      if (err instanceof ApiError && err.status === 0) {
        // Preserve exact choice so retry hits server idempotency safely.
        setPendingRetryPayload({ questionId: currentQuestionId, optionIndex: optionToSend });
      } else if (err instanceof ApiError && err.status === 409) {
        // Resync with authoritative backend state after conflict.
        try {
          const synced = await fetchAdaptiveSession(sessionId);
          applyServerState(synced);
          setSelectedOption(null);
          setPendingRetryPayload(null);
        } catch {
          /* retain existing error banner */
        }
      }
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const handleFinishEarly = async () => {
    if (sessionId === null || inFlightRef.current) return;
    inFlightRef.current = true;
    setFinishing(true);
    setConfirmFinishOpen(false);
    setActionError(null);
    try {
      const next = await finishAdaptiveSession(sessionId);
      setPendingRetryPayload(null);
      setSelectedOption(null);
      applyServerState(next);
    } catch (err) {
      setActionError(friendlyApiError(err));
    } finally {
      inFlightRef.current = false;
      setFinishing(false);
    }
  };

  const exitToPortal = async (targetPage: 'dashboard' | 'exam' | 'myresults') => {
    clearActiveAdaptiveSessionRef();
    try {
      const history = await fetchMyResults();
      dispatch({
        type: 'SET',
        payload: {
          screen: 'app',
          page: targetPage,
          activeAdaptiveSessionId: null,
          activeAdaptiveState: null,
          examHistory: history,
        },
      });
    } catch {
      dispatch({
        type: 'SET',
        payload: {
          screen: 'app',
          page: targetPage,
          activeAdaptiveSessionId: null,
          activeAdaptiveState: null,
        },
      });
    }
  };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center py-10">
          <Spinner />
          <div className="font-display text-[16px] font-bold text-foreground mt-4">
            Loading adaptive session…
          </div>
          <div className="text-[12.5px] text-muted mt-1">
            Restoring your current question from the server.
          </div>
        </Card>
      </div>
    );
  }

  // ── Error ──────────────────────────────────────────────────────────────────
  if (error || !sessionState) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-lg w-full text-center p-6 sm:p-8">
          <div className="w-12 h-12 rounded-full bg-[rgba(185,28,28,0.08)] flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-alert-circle text-2xl text-danger" aria-hidden="true" />
          </div>
          <div className="font-display text-[18px] font-bold text-foreground mb-1">
            Unable to Open Adaptive Exam
          </div>
          <div className="text-[13px] text-muted mb-5">
            {error || 'Session information is unavailable.'}
          </div>
          <div className="flex gap-2.5 justify-center flex-wrap">
            {sessionId !== null && (
              <Button variant="primary" onClick={() => void loadSession(sessionId)}>
                <i className="ti ti-refresh" aria-hidden="true" />
                Retry
              </Button>
            )}
            <Button variant="secondary" onClick={() => void exitToPortal('exam')}>
              <i className="ti ti-arrow-left" aria-hidden="true" />
              Back to Exams
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const { session, currentQuestion, completionReason } = sessionState;

  // ── Completed / Locked State ───────────────────────────────────────────────
  if (session.status !== 'IN_PROGRESS') {
    const key = completionReason && COMPLETION_META[completionReason]
      ? completionReason
      : (session.status === 'LOCKED' ? 'LOCKED' : session.status === 'TIME_EXPIRED' ? 'TIME_EXPIRED' : 'TARGET_REACHED');
    const meta = COMPLETION_META[key] || {
      label: 'Assessment Completed',
      desc: 'Your adaptive exam session has been finalized.',
      badge: 'b-green',
    };

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
        <Card className="max-w-xl w-full p-6 sm:p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-primary-light border border-[rgba(112,31,59,0.2)] flex items-center justify-center mx-auto mb-3">
            <i
              className={`ti ${session.status === 'LOCKED' ? 'ti-lock' : 'ti-circle-check'} text-2xl text-primary`}
              aria-hidden="true"
            />
          </div>
          <div className="mb-2">
            <Badge cls={meta.badge}>{meta.label}</Badge>
          </div>
          <h2 className="font-display text-[22px] font-bold text-foreground m-0 mb-1">
            {session.examTitle}
          </h2>
          <p className="text-[13px] text-muted leading-relaxed mb-5">{meta.desc}</p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-5 text-center">
            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="font-display text-[19px] font-extrabold text-primary tabular-nums">
                {session.questionsServed} / {session.targetCount}
              </div>
              <div className="text-[11px] text-muted mt-0.5">Questions Served</div>
            </div>
            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="font-display text-[14px] font-bold text-foreground mt-1">
                {completionReason || session.status}
              </div>
              <div className="text-[11px] text-muted mt-0.5">Completion Status</div>
            </div>
            {sessionState.showResult && sessionState.officialPercentage !== null && (
              <div className="bg-surface-2 border border-line rounded-lg p-3 col-span-2 sm:col-span-1">
                <div className="font-display text-[19px] font-extrabold text-foreground tabular-nums">
                  {sessionState.officialPercentage.toFixed(1)}%
                </div>
                <div className="text-[11px] text-muted mt-0.5">Official Score</div>
              </div>
            )}
          </div>

          {sessionState.showResult && sessionState.officialTotalScore !== null && sessionState.officialMaxScore !== null ? (
            <div className="bg-primary-light border border-[rgba(112,31,59,0.2)] rounded-lg p-4 mb-5 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold uppercase tracking-wide text-primary">
                  Official Result
                </span>
                <Badge cls={sessionState.officialPassed ? 'b-green' : 'b-red'}>
                  {sessionState.officialPassed ? 'Passed' : 'Not Passed'}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-5 mt-2 text-[13px] text-foreground">
                <div>
                  <span className="text-muted">Marks: </span>
                  <strong className="tabular-nums">
                    {sessionState.officialTotalScore} / {sessionState.officialMaxScore}
                  </strong>
                </div>
                {sessionState.officialGrade && (
                  <div>
                    <span className="text-muted">Grade: </span>
                    <strong>{sessionState.officialGrade}</strong>
                  </div>
                )}
              </div>
            </div>
          ) : session.status !== 'LOCKED' ? (
            <div className="bg-surface-2 border border-line rounded-lg p-3.5 mb-5 text-[12.5px] text-muted">
              Your responses have been recorded. Results are currently hidden by your faculty.
            </div>
          ) : null}

          <div className="flex gap-2.5 justify-center flex-wrap">
            {sessionState.showResult && session.status !== 'LOCKED' && (
              <Button variant="primary" onClick={() => void exitToPortal('myresults')}>
                <i className="ti ti-chart-bar" aria-hidden="true" />
                View My Results
              </Button>
            )}
            <Button variant="secondary" onClick={() => void exitToPortal('exam')}>
              Back to Exams
            </Button>
            <Button variant="secondary" onClick={() => void exitToPortal('dashboard')}>
              Dashboard
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // ── Active Question View ───────────────────────────────────────────────────
  const progressPct = session.targetCount > 0
    ? Math.min(100, Math.round((session.questionsServed / session.targetCount) * 100))
    : 0;
  const urgentTime = displaySeconds <= 60;
  const retryLocked = pendingRetryPayload !== null && currentQuestion !== null && pendingRetryPayload.questionId === currentQuestion.id;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Bar */}
      <header className="bg-surface border-b border-line px-4 sm:px-6 py-3 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display text-[17px] font-bold text-foreground truncate">
                {session.examTitle}
              </span>
              <Badge cls="b-purple">Adaptive MCQ</Badge>
            </div>
            <div className="text-[12px] text-muted mt-0.5 tabular-nums">
              Question {session.questionsServed} of {session.targetCount}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`px-3 py-1.5 rounded-lg border font-mono text-[14px] font-bold tabular-nums flex items-center gap-1.5 ${
                urgentTime
                  ? 'bg-[rgba(185,28,28,0.08)] border-[rgba(185,28,28,0.3)] text-danger'
                  : 'bg-primary-light border-[rgba(112,31,59,0.2)] text-primary'
              }`}
              aria-live="polite"
            >
              <i className="ti ti-clock text-sm" aria-hidden="true" />
              {fmtTime(displaySeconds)}
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={submitting || finishing}
              onClick={() => setConfirmFinishOpen(true)}
            >
              Finish Early
            </Button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="max-w-4xl mx-auto mt-2.5">
          <div className="w-full h-1.5 bg-surface-3 rounded-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-200 rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto">
          {actionError && (
            <div
              role="alert"
              className="mb-4 px-4 py-3 rounded-lg border border-[rgba(185,28,28,0.25)] bg-[rgba(185,28,28,0.06)] text-danger text-[13px] flex items-start justify-between gap-3"
            >
              <span>{actionError}</span>
              <button
                type="button"
                className="text-danger bg-transparent border-0 cursor-pointer shrink-0 font-bold"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
              >
                ×
              </button>
            </div>
          )}

          {!currentQuestion ? (
            <Card className="text-center py-10">
              <div className="text-[14px] font-semibold text-foreground mb-1">
                No active question available
              </div>
              <div className="text-[12.5px] text-muted mb-4">
                Click refresh to synchronize with the server.
              </div>
              <Button variant="primary" size="sm" onClick={() => void loadSession(session.sessionId)}>
                Refresh Session
              </Button>
            </Card>
          ) : (
            <Card className="p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-line">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-primary bg-primary-light px-2.5 py-1 rounded-md">
                    Question {session.questionsServed}
                  </span>
                  {currentQuestion.topic && (
                    <Badge cls="b-blue">{currentQuestion.topic}</Badge>
                  )}
                </div>
                <span className="text-[12px] font-semibold text-muted tabular-nums">
                  {currentQuestion.marks} {currentQuestion.marks === 1 ? 'mark' : 'marks'}
                </span>
              </div>

              <div className="text-[15px] sm:text-[16px] font-medium text-foreground leading-relaxed whitespace-pre-wrap mb-5">
                {currentQuestion.questionText}
              </div>

              <div className="flex flex-col gap-2.5 mb-6" role="radiogroup" aria-label="Answer options">
                {currentQuestion.options.map((opt, idx) => {
                  const active = (retryLocked ? pendingRetryPayload!.optionIndex : selectedOption) === idx;
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={`${currentQuestion.id}-${idx}`}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={submitting || finishing || retryLocked}
                      onClick={() => setSelectedOption(idx)}
                      className={`w-full text-left px-4 py-3 rounded-lg border transition-colors flex items-start gap-3 cursor-pointer disabled:cursor-not-allowed ${
                        active
                          ? 'border-primary bg-primary-light text-foreground'
                          : 'border-line-strong bg-surface hover:bg-surface-2 hover:border-[rgba(112,31,59,0.45)] text-foreground'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          active ? 'bg-primary text-white' : 'bg-surface-3 text-muted'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-[13.5px] leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {retryLocked && (
                <div className="mb-4 text-[12px] text-warning bg-[rgba(180,83,9,0.07)] border border-[rgba(180,83,9,0.25)] rounded-lg px-3 py-2">
                  Previous submission status is uncertain due to a network error. Click &ldquo;Retry Submit&rdquo; to safely confirm the same answer.
                </div>
              )}

              <div className="flex items-center justify-between gap-3 flex-wrap pt-3 border-t border-line">
                <span className="text-[11.5px] text-muted">
                  Each answer advances to the next selected question automatically.
                </span>
                <Button
                  variant="primary"
                  disabled={(selectedOption === null && !retryLocked) || submitting || finishing}
                  onClick={() => void handleSubmitAnswer()}
                >
                  {submitting ? (
                    <>
                      <i className="ti ti-loader-2 animate-spin" aria-hidden="true" />
                      Submitting…
                    </>
                  ) : retryLocked ? (
                    'Retry Submit'
                  ) : session.questionsServed >= session.targetCount ? (
                    'Submit & Complete'
                  ) : (
                    <>
                      Submit Answer
                      <i className="ti ti-arrow-right" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>
            </Card>
          )}
        </div>
      </main>

      <Modal open={confirmFinishOpen} title="Finish Adaptive Exam Early?" onClose={() => setConfirmFinishOpen(false)} width={440}>
        <p className="text-[13px] text-muted leading-relaxed m-0 mb-5">
          Are you sure you want to submit now? You have been served{' '}
          <strong>
            {session.questionsServed} of {session.targetCount}
          </strong>{' '}
          questions. Any unanswered target questions will count toward the exam&rsquo;s maximum marks.
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" onClick={() => setConfirmFinishOpen(false)}>
            Continue Exam
          </Button>
          <Button variant="danger" disabled={finishing} onClick={() => void handleFinishEarly()}>
            {finishing ? 'Finishing…' : 'Yes, Finish Now'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
