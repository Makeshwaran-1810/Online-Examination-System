import React, { useEffect, useRef, useCallback, useState, useMemo } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { fmtTime, getErrorMessage } from '../../../utils/helpers';
import { setupAntiCheat, MAX_TABS } from '../../../utils/antiCheat';
import { DiffBadge, Badge } from '../../../components/Badge/Badge';
import ScoreRing from '../../../components/ScoreRing/ScoreRing';
import WebcamMonitor from '../../../components/WebcamMonitor/WebcamMonitor';
import { useWebcam } from '../../../hooks/useWebcam';
import Certificate from '../../../components/Certificate/Certificate';
import { Button, Textarea } from '@/components/ui';
import { submitExamAttempt } from '../../../services/examService';
import { fetchResultAnalysis } from '../../../services/resultService';
import { runCode, LANGUAGE_IDS } from '../../../services/judgeService';
import { runSqlQuery } from '../../../services/sqlService';
import { connectWs, subscribeWs, publishWs } from '../../../services/wsClient';
import type { AppState, Action, CodeStateEntry, WebCodeEntry } from '../../../store/reducer';
import type { MCQQuestion, CodingQuestion, SqlQuestion, WebDevQuestion, SubmitPayload } from '../../../types';

type Dispatch = React.Dispatch<Action>;
interface PhaseProps { state: AppState; dispatch: Dispatch }

export default function ExamPage() {
  const { state, dispatch } = useAuth();
  const { examPhase } = state;
  if (examPhase === 'instructions') return <ExamInstructions state={state} dispatch={dispatch} />;
  if (examPhase === 'webcam_check') return <WebcamCheck state={state} dispatch={dispatch} />;
  if (examPhase === 'result') return <ExamResult state={state} dispatch={dispatch} />;
  if (examPhase === 'feedback') return <ExamFeedback state={state} dispatch={dispatch} />;
  if (examPhase === 'cert') return <ExamCert state={state} dispatch={dispatch} />;
  return <ExamFrame state={state} dispatch={dispatch} />;
}

// ── INSTRUCTIONS ──────────────────────────────────────────────────────────────
function ExamInstructions({ state, dispatch }: PhaseProps) {
  const e = state.activeExam!;
  const mcqQ = e.mcqQ || [];
  const codingP = e.codingP || [];
  const sqlP = e.sqlP || [];
  const webP = e.webP || [];
  const secs = [mcqQ.length > 0 && 'MCQ', codingP.length > 0 && 'Coding', sqlP.length > 0 && 'SQL', webP.length > 0 && 'Web Dev'].filter(Boolean);
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 max-w-xl w-full text-center shadow-card-lg">
        <div className="font-display text-[11px] font-bold tracking-[1.4px] uppercase text-primary mb-2">
          Exam Instructions
        </div>
        <div className="font-display text-[22px] font-bold mb-1 text-foreground">{e.title}</div>
        <div className="text-[13px] text-muted mb-5">Sections: {secs.join(' → ')}</div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
          {mcqQ.length > 0 && (
            <div className="bg-surface-2 rounded-lg p-3 border border-line">
              <div className="font-display text-[20px] font-extrabold text-primary">{mcqQ.length}</div>
              <div className="text-[10.5px] text-muted mt-0.5">MCQ Questions</div>
            </div>
          )}
          {codingP.length > 0 && (
            <div className="bg-surface-2 rounded-lg p-3 border border-line">
              <div className="font-display text-[20px] font-extrabold text-primary">{codingP.length}</div>
              <div className="text-[10.5px] text-muted mt-0.5">Coding</div>
            </div>
          )}
          {sqlP.length > 0 && (
            <div className="bg-surface-2 rounded-lg p-3 border border-line">
              <div className="font-display text-[20px] font-extrabold text-primary">{sqlP.length}</div>
              <div className="text-[10.5px] text-muted mt-0.5">SQL</div>
            </div>
          )}
          {webP.length > 0 && (
            <div className="bg-surface-2 rounded-lg p-3 border border-line">
              <div className="font-display text-[20px] font-extrabold text-primary">{webP.length}</div>
              <div className="text-[10.5px] text-muted mt-0.5">Web Dev</div>
            </div>
          )}
          <div className="bg-surface-2 rounded-lg p-3 border border-line">
            <div className="font-display text-[20px] font-extrabold text-primary">{e.duration || 75}m</div>
            <div className="text-[10.5px] text-muted mt-0.5">Duration</div>
          </div>
        </div>

        <div className="text-left bg-surface-2 rounded-lg p-4 mb-5 border border-line">
          {([
            e.webcamEnabled !== false && 'Webcam proctoring with face detection is active throughout',
            `Switching tabs ${e.maxTabSwitches || MAX_TABS} times will auto-submit your exam`,
            'The exam runs in fullscreen — exiting prompts you to return',
            'Right-click and copy shortcuts are disabled',
            'Use “Mark for review” to flag MCQs you want to revisit',
            'A short feedback form appears after you submit',
          ] as Array<string | false>)
            .filter(Boolean)
            .map(r => (
              <div key={r as string} className="flex items-start gap-2.5 py-1.5 text-[12.5px] text-foreground">
                <i className="ti ti-chevron-right text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>{r}</span>
              </div>
            ))}
        </div>

        {e.instructions && (
          <div className="text-left bg-primary-light rounded-lg p-4 mb-5 border border-[rgba(112,31,59,0.22)]">
            <div className="font-bold text-xs mb-1.5 text-primary flex items-center gap-1.5">
              <i className="ti ti-info-circle text-sm" aria-hidden="true" />
              Instructions from your faculty
            </div>
            <div className="text-[12.5px] text-foreground whitespace-pre-wrap leading-relaxed">{e.instructions}</div>
          </div>
        )}

        <Button
          variant="primary"
          fullWidth
          className="py-2.5 text-[14px]"
          onClick={() => {
            const fullTime = (e.duration || 75) * 60;
            let timeLeft = fullTime;
            // If exam has a defined endTime today, cap by how much time is left in window
            if (e.date && e.endTime) {
              const [endH, endM] = e.endTime.split(':').map(Number);
              const now = new Date();
              const end = new Date(now);
              end.setHours(endH, endM, 0, 0);
              const remainingMs = end.getTime() - now.getTime();
              if (remainingMs > 0 && remainingMs < fullTime * 1000) {
                timeLeft = Math.floor(remainingMs / 1000);
              }
            }
            dispatch({ type: 'SET', payload: { examPhase: e.webcamEnabled !== false ? 'webcam_check' : 'mcq', timeLeft } });
          }}
        >
          {e.webcamEnabled !== false ? 'Continue to camera check' : 'Continue to exam'}
        </Button>

        <Button
          variant="secondary"
          fullWidth
          className="mt-2.5 py-2.5"
          onClick={() => dispatch({ type: 'SET', payload: { screen: 'app', page: 'exam', activeExam: null } })}
        >
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back
        </Button>
      </div>
    </div>
  );
}

// ── WEBCAM CHECK (pre-exam) ───────────────────────────────────────────────────
function WebcamCheck({ state, dispatch }: PhaseProps) {
  const e = state.activeExam!;
  const mcqQ = e.mcqQ || [];
  const codingP = e.codingP || [];
  const sqlP = e.sqlP || [];
  const first = mcqQ.length > 0 ? 'mcq' : codingP.length > 0 ? 'coding' : sqlP.length > 0 ? 'sql' : 'webdev';

  const { videoRef, canvasRef, camOk, faceStatus } = useWebcam(e.id);
  const [faceSeen, setFaceSeen] = useState(false);

  useEffect(() => {
    if (faceStatus === 'ok') setFaceSeen(true);
  }, [faceStatus]);

  const camPass = camOk === true;
  const facePass = camPass && faceSeen;
  const singlePass = facePass && faceStatus !== 'multiple';
  const allPass = camPass && facePass && singlePass;

  const checks = [
    {
      key: 'cam',
      label: camOk === false ? 'Camera blocked — allow access and retry' : 'Camera connected',
      state: camOk === false ? 'fail' : camPass ? 'pass' : 'pending',
    },
    {
      key: 'face',
      label: facePass ? 'Face detected' : 'Position your face in the frame',
      state: facePass ? 'pass' : 'pending',
    },
    {
      key: 'single',
      label: faceStatus === 'multiple' ? 'Multiple people detected — only you should be visible' : 'Only one person in view',
      state: faceStatus === 'multiple' ? 'fail' : singlePass ? 'pass' : 'pending',
    },
  ];

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-7 max-w-xl w-full text-center shadow-card-lg">
        <div className="font-display text-[22px] font-bold mb-1 text-foreground">Camera Check</div>
        <div className="text-[13px] text-muted mb-5">
          This exam is proctored. Allow camera access and make sure your face is clearly visible before you begin.
        </div>

        <div className="bg-[#1E1B1E] rounded-xl border border-line-strong overflow-hidden relative max-w-96 mx-auto">
          <div className="absolute top-2 left-2 bg-[rgba(30,27,30,0.82)] rounded-md px-2 py-0.5 text-[10px] font-bold flex items-center gap-1.5 z-10 text-white">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF] animate-blink" />
            LIVE
          </div>
          {camOk === null && <div className="p-8 text-[12.5px] text-[#E8E1E4] text-center">Requesting camera…</div>}
          {camOk === false && (
            <div className="p-8 text-[12.5px] text-[#FCA5A5] text-center">
              Camera access was blocked. Enable it in your browser, then retry.
            </div>
          )}
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`w-full aspect-4/3 object-cover block -scale-x-100 ${camOk === true ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full pointer-events-none z-5 -scale-x-100" />
        </div>

        <div className="text-left flex flex-col gap-2 my-4 mx-auto max-w-96">
          {checks.map(c => (
            <div
              key={c.key}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-[12.5px] font-semibold ${
                c.state === 'pass'
                  ? 'bg-[rgba(15,118,110,0.08)] border-[rgba(15,118,110,0.3)] text-accent'
                  : c.state === 'fail'
                    ? 'bg-[rgba(185,28,28,0.06)] border-[rgba(185,28,28,0.28)] text-danger'
                    : 'bg-surface-2 border-line text-muted'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] shrink-0 ${
                  c.state === 'pass'
                    ? 'bg-accent text-white'
                    : c.state === 'fail'
                      ? 'bg-danger text-white'
                      : 'bg-surface-3 text-faint'
                }`}
              >
                {c.state === 'pass' ? '✓' : c.state === 'fail' ? '✕' : '•'}
              </span>
              <span>{c.label}</span>
            </div>
          ))}
        </div>

        <div className="text-[11.5px] text-muted mb-4 leading-[1.6]">
          Your camera stays on for the duration of the exam and is monitored for proctoring.
        </div>

        {camOk === false ? (
          <Button variant="primary" fullWidth className="py-2.5" onClick={() => window.location.reload()}>
            Retry camera access
          </Button>
        ) : (
          <Button
            variant="primary"
            fullWidth
            className="py-2.5 text-[14px]"
            disabled={!allPass}
            onClick={() => dispatch({ type: 'SET', payload: { examPhase: first } })}
          >
            {allPass ? 'Begin exam' : 'Complete the checks to continue'}
          </Button>
        )}

        <Button
          variant="secondary"
          fullWidth
          className="mt-2.5 py-2.5"
          onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'instructions' } })}
        >
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back
        </Button>
      </div>
    </div>
  );
}

// ── EXAM FRAME ────────────────────────────────────────────────────────────────
function ExamFrame({ state, dispatch }: PhaseProps) {
  const {
    activeExam: e,
    examPhase,
    mcqCur,
    mcqAnswers,
    reviews,
    cIdx,
    sIdx,
    wIdx,
    timeLeft,
    tabCount,
    codeState,
    sqlAnswers,
    sqlSubmitted,
    sqlResults,
    webCode,
    codeTestResults,
    codeLang,
    examStartRemaining,
    faceViolations,
    currentUser,
    pendingStripMsg,
  } = state;
  const exam = e!;
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const submittingRef = useRef(false);
  const isMCQ = examPhase === 'mcq';
  const isCode = examPhase === 'coding';
  const isSQL = examPhase === 'sql';
  const isWeb = examPhase === 'webdev';
  const isCodingIntro = examPhase === 'coding_intro';
  const mcqQ = exam.mcqQ || [];
  const codingP = exam.codingP || [];
  const sqlP = exam.sqlP || [];
  const webP = exam.webP || [];
  const phClr = isMCQ ? 'var(--ac)' : isCodingIntro || isCode ? 'var(--ac3)' : isSQL ? 'var(--warn)' : 'var(--ac2)';
  const maxTabs = exam.maxTabSwitches || MAX_TABS;
  const wLeft = maxTabs - tabCount;

  const doSubmit = useCallback(
    async (reason: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);

      const codeResults: SubmitPayload['codeResults'] = {};
      for (const p of codingP) {
        const trs = codeTestResults[p.id] || [];
        const cs: CodeStateEntry = codeState[p.id] || {};
        const lang = typeof cs.lang === 'string' ? cs.lang : codeLang;
        const rawSource = cs[lang];
        codeResults[p.id] = {
          passed: trs.filter(t => t === 'pass').length,
          total: (p.tests || []).length,
          lang,
          sourceCode: typeof rawSource === 'string' ? rawSource : '',
          languageId: LANGUAGE_IDS[lang] || LANGUAGE_IDS.python,
        };
      }
      const webResults: SubmitPayload['webResults'] = {};
      for (const p of webP) {
        const wc = webCode[p.id] || { html: '', css: '', js: '' };
        webResults[p.id] = { html: wc.html || '', css: wc.css || '', js: wc.js || '', submitted: !!wc.submitted };
      }

      const sqlQueries: SubmitPayload['sqlQueries'] = {};
      for (const p of sqlP) if (sqlSubmitted[p.id]) sqlQueries[p.id] = sqlAnswers[p.id] || '';

      const timeUsedSeconds = Math.max(0, (examStartRemaining ?? (exam.duration || 75) * 60) - timeLeft);

      const payload: SubmitPayload = {
        mcqAnswers,
        codeResults,
        sqlQueries,
        webResults,
        submitReason: reason as SubmitPayload['submitReason'],
        tabSwitchCount: tabCount,
        faceViolations,
        timeUsedSeconds,
        reviewedQuestionIds: reviews,
        answerSnapshot: JSON.stringify({ codeState, webCode }),
      };

      try {
        const result = await submitExamAttempt(exam.id, payload);
        let analysis = null;
        try {
          analysis = await fetchResultAnalysis(result.id);
        } catch {
          /* non-fatal */
        }
        dispatch({ type: 'SET', payload: { examPhase: 'result', submitReason: reason, lastResult: result, lastAnalysis: analysis } });
      } catch (err) {
        submittingRef.current = false;
        alert(getErrorMessage(err, 'Could not submit your exam — please check your connection and try again.'));
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [
      exam,
      mcqAnswers,
      codingP,
      codeTestResults,
      codeLang,
      webP,
      webCode,
      sqlP,
      sqlAnswers,
      sqlSubmitted,
      tabCount,
      faceViolations,
      timeLeft,
      examStartRemaining,
      reviews,
      codeState,
      dispatch,
    ],
  );

  const doSubmitRef = useRef(doSubmit);
  useEffect(() => {
    doSubmitRef.current = doSubmit;
  }, [doSubmit]);

  const timeLeftRef = useRef(timeLeft);
  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      const next = Math.max(0, timeLeftRef.current - 1);
      dispatch({ type: 'SET', payload: { timeLeft: next } });
      if (timeLeftRef.current <= 1) {
        if (timerRef.current) clearInterval(timerRef.current);
        doSubmitRef.current('time');
      }
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.id || !exam?.id) return;
    const unsubs: Array<() => void> = [];
    const disconnect = connectWs({
      onConnect: () => {
        unsubs.push(
          subscribeWs(`/topic/student/${currentUser.id}`, msgRaw => {
            const msg = msgRaw as { type: string; examId: number; remainingSeconds?: number; reason?: string };
            if (msg.type === 'TIMER_SYNC' && msg.examId === exam.id && msg.remainingSeconds != null) {
              dispatch({ type: 'SET', payload: { timeLeft: Math.max(0, Number(msg.remainingSeconds)) } });
            } else if (msg.type === 'FORCE_SUBMIT' && msg.examId === exam.id) {
              doSubmitRef.current(msg.reason || 'time');
            }
          }),
        );
      },
      onError: () => {
        /* never block student */
      },
    });
    return () => {
      unsubs.forEach(u => u());
      disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, exam?.id]);

  const tabCountRef = useRef(tabCount);
  useEffect(() => {
    tabCountRef.current = tabCount;
  }, [tabCount]);
  const pendingStripMsgRef = useRef(pendingStripMsg);
  useEffect(() => {
    pendingStripMsgRef.current = pendingStripMsg;
  }, [pendingStripMsg]);

  useEffect(() => {
    const cleanup = setupAntiCheat({
      onTabSwitch: () => {
        const violationCount = tabCountRef.current + 1;
        tabCountRef.current = violationCount;
        dispatch({ type: 'TAB_SWITCH' });
        publishWs('/app/exam.event', {
          type: 'TAB_SWITCH',
          examId: exam.id,
          studentId: currentUser?.id,
          studentName: state.userName,
          violationCount,
        });
        if (violationCount >= maxTabs) doSubmitRef.current('tabLimit');
      },
      onFullscreenExit: () => {
        publishWs('/app/exam.event', {
          type: 'FULLSCREEN_EXIT',
          examId: exam.id,
          studentId: currentUser?.id,
          studentName: state.userName,
        });
        const b = document.getElementById('fs-blocker');
        if (b) b.style.display = 'flex';
      },
    });
    const onVis = () => {
      if (!document.hidden && pendingStripMsgRef.current) {
        const strip = document.getElementById('sec-strip');
        if (strip) {
          strip.textContent = pendingStripMsgRef.current;
          strip.style.display = 'flex';
          setTimeout(() => {
            strip.style.display = 'none';
            dispatch({ type: 'CLEAR_STRIP' });
          }, 5500);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cleanup();
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reFS = () => {
    const el = document.documentElement;
    if (el.requestFullscreen) {
      el.requestFullscreen()
        .then(() => {
          const b = document.getElementById('fs-blocker');
          if (b) b.style.display = 'none';
        })
        .catch(() => {});
    }
  };

  const nextBtn = () => {
    const p = examPhase;
    if (p === 'mcq') {
      if (codingP.length > 0)
        return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'coding_intro' } })}>MCQ Done → Coding</Button>;
      if (sqlP.length > 0)
        return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'sql' } })}>MCQ Done → SQL</Button>;
      if (webP.length > 0)
        return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'webdev' } })}>MCQ Done → Web</Button>;
      return <Button size="sm" variant="danger" onClick={() => doSubmit('manual')}>Submit Exam</Button>;
    }
    if (p === 'coding_intro') {
      return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'coding' } })}>Start Coding →</Button>;
    }
    if (p === 'coding') {
      if (sqlP.length > 0)
        return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'sql' } })}>Coding Done → SQL</Button>;
      if (webP.length > 0)
        return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'webdev' } })}>Coding Done → Web</Button>;
      return <Button size="sm" variant="danger" onClick={() => doSubmit('manual')}>Submit Exam</Button>;
    }
    if (p === 'sql') {
      if (webP.length > 0)
        return <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'webdev' } })}>SQL Done → Web Dev</Button>;
      return <Button size="sm" variant="danger" onClick={() => doSubmit('manual')}>Submit Exam</Button>;
    }
    return <Button size="sm" variant="danger" onClick={() => doSubmit('manual')}>Final Submit</Button>;
  };

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      <div
        id="fs-blocker"
        className="fixed inset-0 bg-[rgba(30,27,30,0.96)] z-99999 hidden flex-col items-center justify-center gap-4 text-center p-7 text-white"
      >
        <i className="ti ti-maximize text-5xl text-[#F87171]" aria-hidden="true" />
        <h2 className="font-display text-white text-[21px] font-bold">Fullscreen Required</h2>
        <p className="text-[#C2B8BD] text-[13px] max-w-85 text-center">
          Exiting fullscreen is not allowed during the exam.
        </p>
        <Button variant="primary" onClick={reFS}>
          Return to Fullscreen
        </Button>
      </div>
      <div
        id="sec-strip"
        className="fixed top-0 left-0 right-0 z-9999 bg-danger text-white font-bold text-[12px] px-4 py-2 hidden items-center justify-center gap-2.5"
      />

      {/* Exam Top Bar */}
      <div className="bg-surface border-b border-line min-h-14 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-card">
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          <div className="font-display text-[14px] font-extrabold text-secondary">
            Assess<span className="text-primary">IQ</span>
          </div>
          <div className="flex items-center gap-1.5 bg-surface-2 border border-line-strong rounded-full px-3 py-1 text-[11.5px] font-bold text-foreground">
            <span className="w-1.5 h-1.5 rounded-full animate-blink" style={{ background: phClr }} />
            {isMCQ ? 'MCQ' : isCodingIntro ? 'Coding' : isCode ? 'Coding' : isSQL ? 'SQL' : isWeb ? 'Web Dev' : ''}
          </div>
          {(isCodingIntro || isCode) && mcqQ.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'mcq' } })}>
              ← MCQ
            </Button>
          )}
          {isSQL && codingP.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'coding' } })}>
              ← Coding
            </Button>
          )}
          {isWeb && sqlP.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'sql' } })}>
              ← SQL
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] border ${
              tabCount > 0
                ? 'bg-[rgba(185,28,28,0.08)] border-[rgba(185,28,28,0.28)] text-danger'
                : 'bg-surface-2 border-line text-muted'
            }`}
          >
            <i className={`ti ${tabCount > 0 ? 'ti-alert-triangle' : 'ti-shield-check'} text-sm`} aria-hidden="true" />
            <span className="warn-pill-count font-bold">
              {wLeft} warning{wLeft !== 1 ? 's' : ''} left
            </span>
          </div>
          <div className="flex items-center gap-1.5 bg-surface-2 border border-line rounded-lg px-3 py-1">
            <i className="ti ti-clock text-[13px] text-muted" aria-hidden="true" />
            <span
              className="font-display font-extrabold text-[14px] tracking-wider"
              style={{ color: timeLeft < 300 ? 'var(--danger)' : timeLeft < 600 ? 'var(--warn)' : 'var(--tx)' }}
            >
              {fmtTime(timeLeft)}
            </span>
          </div>
          {nextBtn()}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <div className="w-full lg:w-[256px] bg-surface border-b lg:border-b-0 lg:border-r border-line p-3 flex flex-col gap-3 overflow-y-auto shrink-0 max-h-56 lg:max-h-none">
          <WebcamMonitor
            examId={exam.id}
            onViolation={kind => {
              dispatch({ type: 'FACE_VIOLATION', kind });
            }}
            disabled={exam.webcamEnabled === false}
          />
          <QNav state={state} dispatch={dispatch} mcqQ={mcqQ} codingP={codingP} sqlP={sqlP} webP={webP} />
          <div className="text-[10.5px] text-muted grid grid-cols-2 lg:grid-cols-1 gap-1">
            {([
              ['var(--ac)', 'Answered'],
              ['var(--warn)', 'Marked Review'],
              ['var(--s3)', 'Not Attempted'],
              ['var(--ac3)', 'Submitted'],
            ] as const).map(([c, l]) => (
              <div key={l} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: c }} />
                <span>{l}</span>
              </div>
            ))}
          </div>
          <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.2)] rounded-lg px-2.5 py-1.5 text-[11px] text-danger font-semibold flex items-center gap-1.5">
            <i className="ti ti-shield-off text-[13px]" aria-hidden="true" />
            <span>Tab + fullscreen monitored</span>
          </div>
        </div>

        {isCodingIntro && (
          <div className="flex-1 bg-background flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 max-w-lg w-full text-center shadow-card-lg">
              <div className="w-12 h-12 rounded-full bg-primary-light flex items-center justify-center mx-auto mb-3">
                <i className="ti ti-code text-2xl text-primary" aria-hidden="true" />
              </div>
              <div className="font-display text-[20px] font-bold mb-1 text-foreground">MCQ Done — Coding Next</div>
              <p className="text-[13px] text-muted mb-5">Continue to the programming section when ready.</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
                <div className="bg-surface-2 rounded-lg p-3 border border-line">
                  <div className="font-display text-[20px] font-extrabold text-primary">{codingP.length}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">Problems</div>
                </div>
                <div className="bg-surface-2 rounded-lg p-3 border border-line">
                  <div className="font-display text-[20px] font-extrabold text-primary">
                    {codingP.reduce((s, p) => s + p.marks, 0)}
                  </div>
                  <div className="text-[10.5px] text-muted mt-0.5">Marks</div>
                </div>
                <div className="bg-surface-2 rounded-lg p-3 border border-line">
                  <div className="font-display text-[20px] font-extrabold text-primary">{fmtTime(timeLeft)}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">Time Left</div>
                </div>
              </div>
              <Button
                variant="primary"
                fullWidth
                className="py-2.5"
                onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'coding' } })}
              >
                Start Coding →
              </Button>
            </div>
          </div>
        )}
        {isMCQ && <MCQSection state={state} dispatch={dispatch} />}
        {isCode && <CodingSection state={state} dispatch={dispatch} />}
        {isSQL && <SQLSection state={state} dispatch={dispatch} />}
        {isWeb && <WebDevSection state={state} dispatch={dispatch} />}
      </div>
    </div>
  );
}

interface QNavProps {
  state: AppState;
  dispatch: Dispatch;
  mcqQ: MCQQuestion[];
  codingP: CodingQuestion[];
  sqlP: SqlQuestion[];
  webP: WebDevQuestion[];
}

function QNav({ state, dispatch, mcqQ, codingP, sqlP, webP }: QNavProps) {
  const { examPhase, mcqCur, mcqAnswers, reviews, cIdx, sIdx, wIdx, codeState, sqlSubmitted, webCode } = state;
  const isMCQ = examPhase === 'mcq';
  const isCode = examPhase === 'coding';
  const isSQL = examPhase === 'sql';
  const isWeb = examPhase === 'webdev';
  return (
    <div className="bg-surface-2 rounded-lg p-3 border border-line">
      {mcqQ.length > 0 && (
        <>
          <div className="text-[10px] text-muted font-bold uppercase tracking-[0.8px] mb-1.5">MCQ Nav</div>
          <div className={`grid grid-cols-5 gap-1.5 ${codingP.length > 0 || sqlP.length > 0 || webP.length > 0 ? 'mb-3' : 'mb-0'}`}>
            {mcqQ.map((q, i) => (
              <button
                key={i}
                type="button"
                className={`aspect-square rounded-md cursor-pointer text-[11px] font-bold flex items-center justify-center border-none transition-colors font-display ${
                  isMCQ && mcqCur === i
                    ? 'bg-primary text-white'
                    : reviews.includes(String(q.id))
                      ? 'bg-[rgba(180,83,9,0.2)] text-warning'
                      : mcqAnswers[q.id] !== undefined
                        ? 'bg-primary-light text-primary'
                        : 'bg-surface-3 text-muted hover:bg-surface'
                }`}
                onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'mcq', mcqCur: i } })}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </>
      )}
      {codingP.length > 0 && (
        <>
          <div className="text-[10px] text-muted font-bold uppercase tracking-[0.8px] mb-1.5">Coding Nav</div>
          <div className={`grid grid-cols-5 gap-1.5 ${sqlP.length > 0 || webP.length > 0 ? 'mb-3' : 'mb-0'}`}>
            {codingP.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`aspect-square rounded-md cursor-pointer text-[11px] font-bold flex items-center justify-center border-none transition-colors font-display ${
                  isCode && cIdx === i
                    ? 'bg-accent text-white'
                    : codeState[p.id]?.submitted
                      ? 'bg-[rgba(15,118,110,0.18)] text-accent'
                      : 'bg-surface-3 text-muted hover:bg-surface'
                }`}
                onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'coding', cIdx: i } })}
              >
                C{i + 1}
              </button>
            ))}
          </div>
        </>
      )}
      {sqlP.length > 0 && (
        <>
          <div className="text-[10px] text-muted font-bold uppercase tracking-[0.8px] mb-1.5">SQL Nav</div>
          <div className={`grid grid-cols-5 gap-1.5 ${webP.length > 0 ? 'mb-3' : 'mb-0'}`}>
            {sqlP.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`aspect-square rounded-md cursor-pointer text-[11px] font-bold flex items-center justify-center border-none transition-colors font-display ${
                  isSQL && sIdx === i
                    ? 'bg-accent text-white'
                    : sqlSubmitted[p.id]
                      ? 'bg-[rgba(15,118,110,0.18)] text-accent'
                      : 'bg-surface-3 text-muted hover:bg-surface'
                }`}
                onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'sql', sIdx: i } })}
              >
                S{i + 1}
              </button>
            ))}
          </div>
        </>
      )}
      {webP.length > 0 && (
        <>
          <div className="text-[10px] text-muted font-bold uppercase tracking-[0.8px] mb-1.5">Web Nav</div>
          <div className="grid grid-cols-5 gap-1.5">
            {webP.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`aspect-square rounded-md cursor-pointer text-[11px] font-bold flex items-center justify-center border-none transition-colors font-display ${
                  isWeb && wIdx === i
                    ? 'bg-accent text-white'
                    : webCode[p.id]?.submitted
                      ? 'bg-[rgba(15,118,110,0.18)] text-accent'
                      : 'bg-surface-3 text-muted hover:bg-surface'
                }`}
                onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'webdev', wIdx: i } })}
              >
                W{i + 1}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ── MCQ ───────────────────────────────────────────────────────────────────────
function MCQSection({ state, dispatch }: PhaseProps) {
  const { activeExam: e, mcqCur, mcqAnswers, reviews } = state;
  const mcqQ = e!.mcqQ || [];
  const q = mcqQ[mcqCur];
  if (!q) return null;
  const isRev = reviews.includes(String(q.id));
  const done = Object.keys(mcqAnswers).length;
  return (
    <div className="flex-1 p-4 sm:p-6 overflow-y-auto">
      <div className="h-1.5 bg-surface-3 rounded-full overflow-hidden max-w-190 mx-auto mb-4">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${(done / mcqQ.length) * 100}%` }}
        />
      </div>
      <div className="bg-surface border border-line rounded-xl p-5 sm:p-6 max-w-190 mx-auto shadow-card">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className="text-[11px] text-muted font-semibold uppercase tracking-[0.8px]">
            Q {mcqCur + 1}/{mcqQ.length}
          </span>
          {isRev && <Badge cls="b-yellow">Marked</Badge>}
          <span className="ml-auto flex gap-1.5">
            <DiffBadge d={q.diff} />
            <Badge cls="b-blue">{q.marks}m</Badge>
          </span>
        </div>
        <div className="font-display text-[16px] sm:text-[17px] font-bold leading-[1.55] mb-5 text-foreground">
          {q.q}
        </div>
        <div>
          {q.opts.map((o, i) => {
            const selected = mcqAnswers[q.id] === i;
            return (
              <div
                key={i}
                className={`flex items-center gap-3 p-3 px-3.5 border rounded-lg cursor-pointer transition-colors mb-2.5 ${
                  selected
                    ? 'border-primary bg-primary-light'
                    : 'bg-surface-2 border-line-strong hover:border-primary hover:bg-surface'
                }`}
                onClick={() => dispatch({ type: 'ANSWER_MCQ', qid: q.id, idx: i })}
              >
                <div
                  className={`w-6.5 h-6.5 rounded-md flex items-center justify-center text-[11px] font-extrabold shrink-0 font-display ${
                    selected ? 'bg-primary text-white' : 'bg-surface-3 text-muted'
                  }`}
                >
                  {String.fromCharCode(65 + i)}
                </div>
                <span className="text-foreground text-[13.5px] flex-1">{o}</span>
                {selected && <i className="ti ti-check ml-auto text-primary" aria-hidden="true" />}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 mt-5 pt-4 border-t border-line">
          <Button
            size="sm"
            variant="secondary"
            disabled={mcqCur === 0}
            onClick={() => dispatch({ type: 'SET', payload: { mcqCur: mcqCur - 1 } })}
          >
            ← Prev
          </Button>
          <Button
            size="sm"
            variant="warning"
            onClick={() => dispatch({ type: 'TOGGLE_REVIEW', id: String(q.id) })}
          >
            <i className="ti ti-flag text-[13px]" aria-hidden="true" />
            {isRev ? 'Marked for Review' : 'Mark for Review'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={mcqCur === mcqQ.length - 1}
            onClick={() => dispatch({ type: 'SET', payload: { mcqCur: mcqCur + 1 } })}
          >
            Next →
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── CODING ────────────────────────────────────────────────────────────────────
const LANGS = [
  { id: 'python', c: '#3b82f6', lbl: 'Python' },
  { id: 'javascript', c: '#f59e0b', lbl: 'JS' },
  { id: 'java', c: '#ef4444', lbl: 'Java' },
  { id: 'cpp', c: '#8b5cf6', lbl: 'C++' },
];
const CODE_STARTERS: Record<string, string> = {
  python: '# Modify the function parameters or return type if needed.\ndef solution():\n   # Write your code here.\n\n   return "Hello World"',
  javascript: '/* #Modify the function parameters or return type if needed. */\nfunction solution() {\n  // Write your code here.\n\n  return "Hello World";\n}',
  java: '/* #Modify the method parameters or return type if needed. */\nclass Solution {\n    public static String solution() {\n        // Write your code here.\n\n        return "Hello World";\n    }\n}',
  cpp: '/* #Modify the function parameters or return type if needed. */\n#include <string>\nusing namespace std;\nclass Solution {\npublic:\n    string solution() {\n        // Write your code here.\n\n        return "Hello World";\n    }\n};',
};

function CodingSection({ state, dispatch }: PhaseProps) {
  const { activeExam: e, cIdx, codeState, codeTestResults, codeLang } = state;
  const lang = codeLang || 'python';
  const setLang = (l: string) => dispatch({ type: 'SET', payload: { codeLang: l } });
  const [runningId, setRunningId] = useState<number | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const probs = e!.codingP || [];
  const prob = probs[cIdx];
  if (!prob) return null;
  const visibleTests = (prob.tests || []).filter(t => !t.hidden);
  const cs: CodeStateEntry = codeState[prob.id] || {};
  const starter = prob.starterCode?.[lang] ?? CODE_STARTERS[lang];
  const code = (cs[lang] as string | undefined) ?? starter;
  const trs = codeTestResults[prob.id] || [];
  const allPass = trs.length > 0 && trs.every(t => t === 'pass');

  const runTests = async () => {
    setRunningId(prob.id);
    setRunError(null);
    const pending: string[] = new Array(visibleTests.length).fill(null);
    dispatch({ type: 'SET_TEST_RESULTS', probId: prob.id, results: pending });
    try {
      const res = await runCode(prob.id, code, lang);
      if (res.error) {
        setRunError(res.error);
        dispatch({ type: 'SET_TEST_RESULTS', probId: prob.id, results: pending });
        return;
      }
      dispatch({
        type: 'SET_TEST_RESULTS',
        probId: prob.id,
        results: res.results.filter(r => !r.hidden).map(r => (r.passed ? 'pass' : 'fail')),
      });
    } catch (err) {
      setRunError(getErrorMessage(err, 'Could not run your code — check your connection and try again.'));
      dispatch({ type: 'SET_TEST_RESULTS', probId: prob.id, results: pending });
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="flex-1 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-1.5 max-w-325 mx-auto mb-3">
        {probs.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={`inline-flex items-center gap-1.5 font-sans font-semibold whitespace-nowrap select-none transition-colors px-3 py-1.5 rounded-lg text-[11.5px] border cursor-pointer ${
              cIdx === i
                ? 'bg-primary text-white border-primary'
                : 'bg-surface text-foreground border-line-strong hover:bg-surface-2 hover:border-primary'
            }`}
            onClick={() => dispatch({ type: 'SET', payload: { cIdx: i } })}
          >
            <i
              className={`ti ${codeState[p.id]?.submitted ? 'ti-circle-check text-accent' : 'ti-circle'} text-xs`}
              style={cIdx === i ? { color: '#FFFFFF' } : undefined}
              aria-hidden="true"
            />
            {p.title}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted">
          {probs.filter(p => codeState[p.id]?.submitted).length}/{probs.length} submitted
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-325 mx-auto">
        <div className="bg-surface border border-line rounded-xl p-5 overflow-y-auto lg:max-h-[calc(100vh-160px)] shadow-card">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <div className="font-display text-[15px] font-bold text-foreground">{prob.title}</div>
            <DiffBadge d={prob.diff} />
            <Badge cls="b-blue" className="ml-auto">{prob.marks}m</Badge>
          </div>
          <div className="flex gap-1.5 flex-wrap mb-3">
            {(prob.tags || []).map(t => <Badge key={t} cls="b-purple">{t}</Badge>)}
          </div>
          <div className="text-[11px] font-bold text-primary mb-1.5 mt-3 uppercase tracking-[.5px]">Problem</div>
          <div className="text-[13px] text-foreground leading-[1.65]">{prob.desc}</div>
          <div className="text-[11px] font-bold text-primary mb-1.5 mt-4 uppercase tracking-[.5px]">Examples</div>
          {(prob.examples || []).map((ex, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-2 gap-2 my-1.5">
              <div className="bg-surface-2 border border-line rounded-lg p-2.5 text-foreground">
                <span className="text-[10px] text-muted uppercase font-bold block mb-0.5">Input</span>
                <code className="font-mono text-[11.5px]">{ex.inp}</code>
              </div>
              <div className="bg-surface-2 border border-line rounded-lg p-2.5 text-foreground">
                <span className="text-[10px] text-muted uppercase font-bold block mb-0.5">Output</span>
                <code className="font-mono text-[11.5px]">{ex.out}</code>
              </div>
            </div>
          ))}
          <div className="text-[11px] font-bold text-primary mb-1.5 mt-4 uppercase tracking-[.5px]">Constraints</div>
          {(prob.constraints || []).map(c => (
            <div
              key={c}
              className="bg-surface-2 border border-line rounded-lg px-3 py-2 font-mono text-[11.5px] text-foreground leading-[1.55] my-1 whitespace-pre-wrap"
            >
              {c}
            </div>
          ))}
          <div className="text-[11px] font-bold text-primary mb-1.5 mt-4 uppercase tracking-[.5px]">Test Cases</div>
          {visibleTests.map((t, i) => (
            <div
              key={i}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-[11.5px] font-mono mb-1.5 border ${
                !trs[i]
                  ? 'bg-surface-2 text-muted border-line'
                  : trs[i] === 'pass'
                    ? 'bg-[rgba(15,118,110,0.08)] border-[rgba(15,118,110,0.3)] text-accent'
                    : 'bg-[rgba(185,28,28,0.06)] border-[rgba(185,28,28,0.28)] text-danger'
              }`}
            >
              <span>{!trs[i] ? '◦' : trs[i] === 'pass' ? '✓' : '✗'}</span>
              <span>
                Test {i + 1}: {t.inp} → {t.exp}
              </span>
            </div>
          ))}
        </div>

        <div className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3.5 bg-surface-2 border-b border-line">
            <div className="flex gap-1.5 flex-wrap">
              {LANGS.map(l => (
                <button
                  key={l.id}
                  type="button"
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer font-sans inline-flex items-center gap-1.5 transition-colors ${
                    lang === l.id
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface border-line-strong text-muted hover:border-primary hover:text-foreground'
                  }`}
                  onClick={() => setLang(l.id)}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: l.c }} />
                  {l.lbl}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                title="Reset starter code"
                onClick={() =>
                  dispatch({ type: 'SET_CODE', probId: prob.id, lang, val: prob.starterCode?.[lang] ?? CODE_STARTERS[lang] })
                }
              >
                <i className="ti ti-refresh" aria-hidden="true" />
              </Button>
              <Button size="sm" variant="warning" disabled={runningId === prob.id} onClick={runTests}>
                {runningId === prob.id ? 'Running…' : 'Run Tests'}
              </Button>
              <Button
                size="sm"
                variant={cs.submitted ? 'success' : 'primary'}
                disabled={!!cs.submitted}
                onClick={() => dispatch({ type: 'SUBMIT_CODE', probId: prob.id })}
              >
                {cs.submitted ? 'Submitted' : 'Submit'}
              </Button>
            </div>
          </div>
          <textarea
            className="flex-1 bg-[#1E1B1E] font-mono text-[12.5px] leading-[1.7] text-[#F5F1F3] border-none outline-none p-4 resize-none min-h-65 [tab-size:2]"
            value={code}
            onChange={ev => dispatch({ type: 'SET_CODE', probId: prob.id, lang, val: ev.target.value })}
            spellCheck={false}
          />
          <div
            className={`bg-[#171316] border-t border-[rgba(255,255,255,0.08)] px-4 py-3 font-mono text-[11.5px] leading-[1.6] min-h-24 max-h-40 overflow-y-auto whitespace-pre-wrap ${
              runError
                ? 'text-[#F87171]'
                : trs.length === 0
                  ? 'text-[#A69CA1] italic'
                  : allPass
                    ? 'text-[#2DD4BF]'
                    : 'text-[#F87171]'
            }`}
          >
            {runError
              ? runError
              : trs.length === 0
                ? 'Run tests to see output…'
                : trs
                    .map(
                      (r, i) =>
                        `${r === 'pass' ? '✓ ' : r === 'fail' ? '✗ ' : '• '}Test ${i + 1}: ${
                          r === 'pass' ? 'PASSED' : r === null ? 'Pending…' : 'FAILED'
                        }`,
                    )
                    .join('\n') +
                  '\n' +
                  (trs.every(t => t !== null)
                    ? allPass
                      ? 'All public tests passed.'
                      : `${trs.filter(r => r === 'pass').length}/${trs.length} passed.`
                    : 'Running…')}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── SQL ───────────────────────────────────────────────────────────────────────
function SQLSection({ state, dispatch }: PhaseProps) {
  const { activeExam: e, sIdx, sqlAnswers, sqlSubmitted, sqlResults } = state;
  const probs = e!.sqlP || [];
  const prob = probs[sIdx];
  const [running, setRunning] = useState(false);
  if (!prob) return null;
  const sql = sqlAnswers[prob.id] || '-- Write your SQL query here\n-- Check the schema panel for table/column names.';
  const res = sqlResults[prob.id];
  const subm = sqlSubmitted[prob.id] || false;

  const runSQL = async () => {
    setRunning(true);
    try {
      const { rows, error } = await runSqlQuery(prob.id, sql);
      dispatch({ type: 'SET_SQL_RESULT', probId: prob.id, result: { rows: rows || [], error: error || null } });
    } catch (err) {
      dispatch({ type: 'SET_SQL_RESULT', probId: prob.id, result: { rows: [], error: getErrorMessage(err, 'Could not run this query.') } });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex-1 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-1.5 max-w-325 mx-auto mb-3">
        {probs.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={`inline-flex items-center gap-1.5 font-sans font-semibold whitespace-nowrap select-none transition-colors px-3 py-1.5 rounded-lg text-[11.5px] border cursor-pointer ${
              sIdx === i
                ? 'bg-primary text-white border-primary'
                : 'bg-surface text-foreground border-line-strong hover:bg-surface-2 hover:border-primary'
            }`}
            onClick={() => dispatch({ type: 'SET', payload: { sIdx: i } })}
          >
            <i
              className={`ti ${sqlSubmitted[p.id] ? 'ti-circle-check text-accent' : 'ti-circle'} text-xs`}
              style={sIdx === i ? { color: '#FFFFFF' } : undefined}
              aria-hidden="true"
            />
            {p.title}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 max-w-325 mx-auto">
        <div className="bg-surface border border-line rounded-xl p-4 overflow-y-auto shadow-card">
          <div className="font-display text-[13px] font-bold text-foreground mb-2.5 flex items-center gap-1.5">
            <i className="ti ti-database text-primary" aria-hidden="true" />
            Schema
          </div>
          {Object.keys(prob.schema || {}).map(t => (
            <div key={t} className="mb-2.5">
              <div className="font-bold text-[12px] text-primary py-1 flex items-center gap-1.5">
                <i className="ti ti-table text-xs" aria-hidden="true" />
                {t}
              </div>
              {(prob.schema[t] || []).map(c => (
                <div key={c.col} className="py-0.5 pl-4 text-[11px] text-foreground flex items-center gap-2 font-mono">
                  <span>{c.col}</span>
                  <span className="text-[10px] text-muted">{c.type}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="h-px bg-line my-3" />
          <div className="font-display text-[13px] font-bold text-foreground mb-1.5">Problem</div>
          <div className="text-[12.5px] text-muted leading-[1.65]">{prob.desc}</div>
          <div className="flex gap-1.5 mt-2.5">
            <DiffBadge d={prob.diff} />
            <Badge cls="b-blue">{prob.marks}m</Badge>
          </div>
        </div>

        <div className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3.5 bg-surface-2 border-b border-line">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-warning" />
              <span className="text-xs font-bold text-foreground">SQL Editor</span>
            </div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => dispatch({ type: 'SET_SQL', probId: prob.id, val: '-- Write your SQL query here\nSELECT * FROM employees;' })}
              >
                Reset
              </Button>
              <Button size="sm" variant="warning" disabled={running} onClick={runSQL}>
                {running ? 'Running…' : 'Run Query'}
              </Button>
              <Button
                size="sm"
                variant={subm ? 'success' : 'primary'}
                disabled={subm}
                onClick={() => dispatch({ type: 'SUBMIT_SQL', probId: prob.id })}
              >
                {subm ? 'Submitted' : 'Submit'}
              </Button>
            </div>
          </div>
          <textarea
            className="flex-1 bg-[#1E1B1E] font-mono text-[12.5px] leading-[1.7] text-[#F5F1F3] border-none outline-none p-4 resize-none min-h-52 [tab-size:2]"
            value={sql}
            onChange={ev => dispatch({ type: 'SET_SQL', probId: prob.id, val: ev.target.value })}
            spellCheck={false}
          />
          {res ? (
            <div className="p-3 border-t border-line">
              {res.error ? (
                <div className="text-danger font-mono text-[11.5px]">{res.error}</div>
              ) : (
                <>
                  <div className="text-xs text-accent font-semibold mb-2">✓ {res.rows.length} row(s)</div>
                  {res.rows.length > 0 && (
                    <div className="overflow-x-auto border border-line rounded-lg">
                      <table className="w-full border-collapse font-mono text-[11.5px]">
                        <thead>
                          <tr>
                            {Object.keys(res.rows[0]).map(k => (
                              <th key={k} className="bg-surface-2 px-2.5 py-2 text-left text-[10.5px] text-muted border border-line font-sans font-bold">
                                {k}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {res.rows.map((row, i) => (
                            <tr key={i}>
                              {Object.values(row).map((v, j) => (
                                <td key={j} className="px-2.5 py-1.5 border border-line text-foreground">
                                  {String(v)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="bg-[#171316] border-t border-[rgba(255,255,255,0.08)] px-4 py-3 font-mono text-[11.5px] leading-[1.6] min-h-24 text-[#A69CA1] italic">
              Run your SQL query to see results…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── WEBDEV ────────────────────────────────────────────────────────────────────
function WebDevSection({ state, dispatch }: PhaseProps) {
  const { activeExam: e, wIdx, webCode } = state;
  const [activeTab, setActiveTab] = useState<'html' | 'css' | 'js'>('html');
  const probs = e!.webP || [];
  const prob = probs[wIdx];
  if (!prob) return null;
  const def: WebCodeEntry = { html: prob.starterHtml || '', css: '', js: '' };
  const wc = webCode[prob.id] || def;
  const subm = wc.submitted || false;
  const TABS = [
    { id: 'html' as const, lbl: 'HTML', c: '#f59e0b' },
    { id: 'css' as const, lbl: 'CSS', c: '#3b82f6' },
    { id: 'js' as const, lbl: 'JS', c: '#0F766E' },
  ];

  const previewHtml = useMemo(() => {
    let html = wc.html || '';
    html = html.replace('</head>', `<style>${wc.css || ''}</style></head>`);
    html = html.replace(
      '</body>',
      `<script>
            try{
                ${wc.js || ''}
            }catch(e){
                document.body.insertAdjacentHTML(
                    "beforeend",
                    "<pre style='color:red'>"+e+"</pre>"
                );
            }
        </script></body>`,
    );
    return html;
  }, [wc]);

  return (
    <div className="flex-1 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-1.5 max-w-325 mx-auto mb-3">
        {probs.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={`inline-flex items-center gap-1.5 font-sans font-semibold whitespace-nowrap select-none transition-colors px-3 py-1.5 rounded-lg text-[11.5px] border cursor-pointer ${
              wIdx === i
                ? 'bg-primary text-white border-primary'
                : 'bg-surface text-foreground border-line-strong hover:bg-surface-2 hover:border-primary'
            }`}
            onClick={() => dispatch({ type: 'SET', payload: { wIdx: i } })}
          >
            <i
              className={`ti ${webCode[p.id]?.submitted ? 'ti-circle-check text-accent' : 'ti-circle'} text-xs`}
              style={wIdx === i ? { color: '#FFFFFF' } : undefined}
              aria-hidden="true"
            />
            {p.title}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-325 mx-auto">
        <div className="flex flex-col gap-2.5">
          <div className="bg-surface border border-line rounded-xl p-4 shadow-card">
            <div className="font-display text-[14px] font-bold text-foreground mb-1">{prob.title}</div>
            <div className="text-[12.5px] text-muted leading-[1.6]">{prob.desc}</div>
            {prob.criteria && (
              <div className="mt-2.5">
                <div className="text-xs font-semibold text-foreground mb-1">Criteria:</div>
                {prob.criteria.map(c => (
                  <div key={c} className="text-xs text-muted py-0.5">• {c}</div>
                ))}
              </div>
            )}
            <div className="flex gap-1.5 mt-2.5">
              <DiffBadge d={prob.diff} />
              <Badge cls="b-blue">{prob.marks}m</Badge>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 items-center">
            {TABS.map(t => (
              <button
                key={t.id}
                type="button"
                className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer flex items-center gap-1.5 transition-colors font-sans ${
                  activeTab === t.id
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface border-line-strong text-muted hover:border-primary hover:text-foreground'
                }`}
                onClick={() => setActiveTab(t.id)}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.c }} />
                {t.lbl}
              </button>
            ))}
            <Button
              size="sm"
              variant={subm ? 'success' : 'primary'}
              className="ml-auto"
              disabled={subm}
              onClick={() => dispatch({ type: 'SUBMIT_WEB', probId: prob.id })}
            >
              {subm ? 'Submitted' : 'Submit'}
            </Button>
          </div>

          <div className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden shadow-card flex-1">
            <textarea
              className="flex-1 bg-[#1E1B1E] font-mono text-[12.5px] leading-[1.7] text-[#F5F1F3] border-none outline-none p-4 resize-none min-h-72 [tab-size:2]"
              value={wc[activeTab] || ''}
              onChange={ev => dispatch({ type: 'SET_WEB_CODE', probId: prob.id, tab: activeTab, val: ev.target.value })}
              spellCheck={false}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="text-[13px] font-bold text-foreground flex items-center gap-1.5">
            <i className="ti ti-eye text-primary" aria-hidden="true" />
            Live Preview
          </div>
          <div className="flex-1 bg-white rounded-xl overflow-hidden border border-line min-h-96">
            <iframe title="preview" srcDoc={previewHtml} sandbox="allow-scripts" className="w-full h-full min-h-96 border-none" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── RESULT ────────────────────────────────────────────────────────────────────
function ExamResult({ state, dispatch }: PhaseProps) {
  const { activeExam: e, tabCount, submitReason, lastResult: r, lastAnalysis: an } = state;
  const exam = e!;
  const maxTabs = exam.maxTabSwitches || MAX_TABS;

  if (!r) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
        <div className="bg-surface border border-line rounded-xl p-7 max-w-lg w-full shadow-card-lg text-center">
          <div className="w-12 h-12 rounded-full bg-[rgba(15,118,110,0.1)] flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-circle-check text-2xl text-accent" aria-hidden="true" />
          </div>
          <div className="font-display text-lg font-bold text-foreground mb-1">Exam Submitted</div>
          <div className="text-[13px] text-muted mb-5">Check My Results for your score.</div>
          <Button
            variant="secondary"
            fullWidth
            onClick={() => dispatch({ type: 'SET', payload: { screen: 'app', page: 'dashboard', activeExam: null } })}
          >
            ← Back to Dashboard
          </Button>
        </div>
      </div>
    );
  }

  const { pct, grade, mcqScore, codeScore, sqlScore, webScore } = r;
  const showResult = r.showResult !== false;
  const questionReview = (an?.questionReview || []).filter(q => q.options && q.options.length > 0);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 max-w-2xl w-full shadow-card-lg">
        {submitReason === 'tabLimit' && (
          <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.22)] rounded-lg px-3.5 py-2 mb-4 text-xs text-danger">
            Auto-submitted: {maxTabs} tab switches exceeded.
          </div>
        )}
        {submitReason === 'time' && (
          <div className="bg-[rgba(180,83,9,0.08)] border border-[rgba(180,83,9,0.25)] rounded-lg px-3.5 py-2 mb-4 text-xs text-warning">
            Auto-submitted: time ran out.
          </div>
        )}
        {!showResult ? (
          <div className="text-center px-5 py-9">
            <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-3">
              <i className="ti ti-lock text-2xl text-primary" aria-hidden="true" />
            </div>
            <div className="font-display text-lg font-bold text-foreground mb-1">Results Not Released Yet</div>
            <div className="text-[13px] text-muted">Your instructor has not released results for this exam.</div>
          </div>
        ) : (
          <>
            <div className="text-center mb-5">
              <div className="font-display text-xl text-foreground font-bold mb-0.5">
                {pct >= 80 ? 'Excellent Performance' : pct >= 60 ? 'Good Job' : 'Keep Practicing'}
              </div>
              <div className="text-[12.5px] text-muted">
                {exam.title} · Grade: <strong className="text-foreground">{grade}</strong>
              </div>
              <div className="flex justify-center my-4">
                <ScoreRing pct={pct} />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 mb-5">
              {(exam.mcqQ || []).length > 0 && (
                <div className="bg-surface-2 border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-primary">{mcqScore}</div>
                  <div className="text-[9.5px] text-muted uppercase font-bold">MCQ pts</div>
                </div>
              )}
              {(exam.codingP || []).length > 0 && (
                <div className="bg-surface-2 border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-accent">{codeScore}</div>
                  <div className="text-[9.5px] text-muted uppercase font-bold">Coding pts</div>
                </div>
              )}
              {(exam.sqlP || []).length > 0 && (
                <div className="bg-surface-2 border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-warning">{sqlScore}</div>
                  <div className="text-[9.5px] text-muted uppercase font-bold">SQL pts</div>
                </div>
              )}
              {(exam.webP || []).length > 0 && (
                <div className="bg-surface-2 border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-secondary">{webScore}</div>
                  <div className="text-[9.5px] text-muted uppercase font-bold">WebDev pts</div>
                </div>
              )}
              <div className="bg-surface-2 border border-line rounded-lg p-3 text-center">
                <div className="font-display text-[18px] font-extrabold text-warning">{maxTabs - tabCount}</div>
                <div className="text-[9.5px] text-muted uppercase font-bold">Warnings Left</div>
              </div>
              <div className="bg-surface-2 border border-line rounded-lg p-3 text-center">
                <div className={`font-display text-[18px] font-extrabold ${r.pass ? 'text-accent' : 'text-danger'}`}>
                  {r.pass ? 'PASS' : 'FAIL'}
                </div>
                <div className="text-[9.5px] text-muted uppercase font-bold">Result</div>
              </div>
            </div>

            {questionReview.length > 0 && (
              <>
                <div className="h-px bg-line my-4" />
                <div className="font-display text-[13.5px] font-bold text-foreground mb-2.5">MCQ Review</div>
                {questionReview.map(q => (
                  <div
                    key={q.questionId}
                    className={`p-3 rounded-lg mb-2 border ${
                      q.status === 'correct'
                        ? 'border-[rgba(15,118,110,0.28)] bg-[rgba(15,118,110,0.05)]'
                        : 'border-[rgba(185,28,28,0.22)] bg-[rgba(185,28,28,0.04)]'
                    }`}
                  >
                    <div className="flex items-start gap-2 mb-1 text-[13px] font-semibold text-foreground">
                      <i
                        className={`ti ${
                          q.status === 'correct' ? 'ti-circle-check text-accent' : q.status === 'skipped' ? 'ti-square text-muted' : 'ti-circle-x text-danger'
                        } text-base mt-0.5 shrink-0`}
                        aria-hidden="true"
                      />
                      <span>{q.questionText}</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs pl-6">
                      {q.status === 'wrong' && q.selectedIndex != null && (
                        <span className="text-danger">Yours: {q.options[q.selectedIndex]}</span>
                      )}
                      {q.correctIndex != null && (
                        <span className="text-accent font-medium">✓ {q.options[q.correctIndex]}</span>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
            {!an && <div className="text-[11.5px] text-muted text-center mt-2.5">Loading detailed review…</div>}
          </>
        )}

        <div className="h-px bg-line my-4" />
        <div className="flex flex-col sm:flex-row gap-2">
          <Button
            variant="primary"
            fullWidth
            onClick={() => dispatch({ type: 'SET', payload: { examPhase: 'feedback' } })}
          >
            Give Feedback →
          </Button>
          {showResult && (
            <Button
              variant="secondary"
              fullWidth
              onClick={() => dispatch({ type: 'SET', payload: { screen: 'app', page: 'examanalysis', activeExam: null, selectedResultId: r.id } })}
            >
              View Analysis
            </Button>
          )}
        </div>
        {showResult && r.pass && (
          <div className="mt-3 text-xs text-muted text-center">
            You passed. If this is a Final Exam, your certificate will appear in My Certificates once issued by the Head Admin.
          </div>
        )}
      </div>
    </div>
  );
}

// ── FEEDBACK ──────────────────────────────────────────────────────────────────
function ExamFeedback({ state, dispatch }: PhaseProps) {
  const { activeExam: e, fbRatings, fbChecks, fbComment, fbDone } = state;
  const exam = e!;
  const SL = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];

  if (fbDone) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
        <div className="bg-surface border border-line rounded-xl p-8 max-w-lg w-full shadow-card-lg text-center">
          <div className="w-12 h-12 rounded-full bg-[rgba(15,118,110,0.1)] flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-check text-2xl text-accent" aria-hidden="true" />
          </div>
          <div className="font-display text-xl font-bold mb-1.5 text-foreground">Thank You!</div>
          <div className="text-[13px] text-muted mb-5">
            Feedback submitted for <strong className="text-foreground">{exam.title}</strong>.
          </div>
          <Button
            variant="primary"
            onClick={() => dispatch({ type: 'SET', payload: { screen: 'app', page: 'dashboard', activeExam: null } })}
          >
            ← Dashboard
          </Button>
        </div>
      </div>
    );
  }

  const secs: Array<{ key: string; label: string; q: string; type: 'stars' | 'check'; opts?: string[] }> = [
    { key: 'overall', label: 'Overall Experience', q: 'How was the overall exam?', type: 'stars' },
    ...((exam.mcqQ || []).length > 0 ? [{ key: 'mcq', label: 'MCQ Section', q: 'Rate the MCQ questions', type: 'stars' as const }] : []),
    ...((exam.codingP || []).length > 0 ? [{ key: 'coding', label: 'Coding Section', q: 'Rate the coding problems', type: 'stars' as const }] : []),
    ...((exam.sqlP || []).length > 0 ? [{ key: 'sql', label: 'SQL Section', q: 'Rate the SQL problems', type: 'stars' as const }] : []),
    ...((exam.webP || []).length > 0 ? [{ key: 'webdev', label: 'Web Dev Section', q: 'Rate the web dev problems', type: 'stars' as const }] : []),
    { key: 'diff', label: 'Difficulty', q: 'Was difficulty appropriate?', type: 'stars' },
    { key: 'interface', label: 'Platform Interface', q: 'Rate the interface', type: 'stars' },
    {
      key: 'issues',
      label: 'Issues Faced',
      q: 'Select all that apply',
      type: 'check',
      opts: ['Questions unclear', 'Timer too short', 'Platform slow', 'Webcam issues', 'Fullscreen problems', 'No issues at all'],
    },
  ];

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 max-w-2xl w-full shadow-card-lg">
        <div className="font-display text-xl font-bold text-foreground mb-1">Post-Exam Feedback</div>
        <div className="text-[13px] text-muted mb-5">
          Rate your experience with <strong className="text-foreground">{exam.title}</strong>.
        </div>
        {secs.map(sec => (
          <div key={sec.key} className="mb-4 pb-4 border-b border-line">
            <label className="text-[13px] font-semibold text-primary block mb-1">{sec.label}</label>
            <div className="text-xs text-muted mb-2">{sec.q}</div>
            {sec.type === 'stars' && (
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map(s => (
                  <button
                    key={s}
                    type="button"
                    aria-label={`${s} star${s > 1 ? 's' : ''}`}
                    className={`w-8 h-8 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                      (fbRatings[sec.key] || 0) >= s
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface-2 text-muted border-line hover:border-primary'
                    }`}
                    onClick={() => dispatch({ type: 'SET', payload: { fbRatings: { ...fbRatings, [sec.key]: s } } })}
                  >
                    <i className="ti ti-star-filled text-sm" aria-hidden="true" />
                  </button>
                ))}
                {fbRatings[sec.key] && <span className="text-xs font-medium text-muted ml-2">{SL[fbRatings[sec.key]]}</span>}
              </div>
            )}
            {sec.type === 'check' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5">
                {(sec.opts || []).map(opt => {
                  const active = (fbChecks[sec.key] || []).includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      className={`flex items-center gap-2 px-3 py-2 border rounded-lg cursor-pointer text-xs text-left transition-colors ${
                        active
                          ? 'border-primary bg-primary-light text-primary font-semibold'
                          : 'bg-surface-2 border-line-strong text-foreground hover:border-primary'
                      }`}
                      onClick={() => dispatch({ type: 'TOGGLE_FB_CHECK', key: sec.key, opt })}
                    >
                      <span>{active ? '✓' : '○'}</span>
                      <span className="flex-1">{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
        <div className="mb-5">
          <label className="text-[13px] font-semibold text-foreground block mb-1.5">Additional Comments</label>
          <Textarea
            rows={4}
            placeholder="Share any specific feedback…"
            value={fbComment || ''}
            onChange={ev => dispatch({ type: 'SET', payload: { fbComment: ev.target.value } })}
          />
        </div>
        <Button variant="primary" fullWidth onClick={() => dispatch({ type: 'SET', payload: { fbDone: true } })}>
          Submit Feedback
        </Button>
      </div>
    </div>
  );
}

// ── CERTIFICATE ───────────────────────────────────────────────────────────────
function ExamCert({ state, dispatch }: PhaseProps) {
  const { certData, activeExam: e, userName } = state;
  const cert = certData as { pct: number; grade: string } | null;
  if (!cert) return null;
  return (
    <Certificate
      userName={userName}
      examTitle={e!.title}
      pct={cert.pct}
      grade={cert.grade}
      onPrint={() => window.print()}
      onBack={() => dispatch({ type: 'SET', payload: { screen: 'app', page: 'dashboard', activeExam: null } })}
    />
  );
}
