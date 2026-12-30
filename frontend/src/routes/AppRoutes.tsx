import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { checkAccess, getErrorMessage } from '../utils/helpers';
import { Badge } from '../components/Badge/Badge';
import { startExamAttempt } from '../services/examService';
import {
  clearActiveAdaptiveSessionRef,
  loadActiveAdaptiveSessionRef,
  saveActiveAdaptiveSessionRef,
  startAdaptiveExam,
} from '../services/adaptiveService';
import { fetchMyResults } from '../services/resultService';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import type { Exam } from '../types';
import type { Action, CodeStateEntry, WebCodeEntry } from '../store/reducer';

import Login from '../features/auth/Login/Login';
import Sidebar from '../components/Sidebar/Sidebar';
import Navbar from '../components/Navbar/Navbar';
import AdminDashboard from '../features/faculty-dashboard/AdminDashboard/AdminDashboard';
import StudentDashboard from '../features/student-dashboard/StudentDashboard/StudentDashboard';
import SuperAdminDashboard from '../features/admin-dashboard/SuperAdminDashboard/SuperAdminDashboard';
import UserManagement from '../features/admin-dashboard/UserManagement/UserManagement';
import ExamApprovals from '../features/admin-dashboard/ExamApprovals/ExamApprovals';
import Certificates from '../features/admin-dashboard/Certificates/Certificates';
import QuestionBank from '../features/shared/QuestionBank/QuestionBank';
import ExamConfig from '../features/faculty-dashboard/ExamConfig/ExamConfig';
import ResultPage from '../features/shared/ResultPage/ResultPage';
import StudentList from '../features/faculty-dashboard/StudentList/StudentList';
import Analytics from '../features/shared/Analytics/Analytics';
import ExamAnalysis from '../features/student-dashboard/ExamAnalysis/ExamAnalysis';
import Profile from '../features/shared/Profile/Profile';
import ChangePw from '../features/shared/ChangePw/ChangePw';
import MyResults from '../features/student-dashboard/MyResults/MyResults';
import ExamPage from '../features/student-dashboard/ExamPage/ExamPage';
import ExamManagement from '../features/admin-dashboard/ExamManagement/ExamManagement';
import MyCertificates from '../features/student-dashboard/MyCertificates/MyCertificates';
import FacultyApprovalCenter from '../features/faculty-dashboard/FacultyApprovalCenter/FacultyApprovalCenter';
import LiveMonitor from '../features/shared/LiveMonitor/LiveMonitor';
import SkillGapAnalytics from '../features/shared/SkillGapAnalytics/SkillGapAnalytics';
import PlagiarismAnalysis from '../features/shared/PlagiarismAnalysis/PlagiarismAnalysis';
import PerformanceReport from '../features/student-dashboard/PerformanceReport/PerformanceReport';
import FacultyPerformanceReports from '../features/shared/PerformanceReport/FacultyPerformanceReports';
import AdaptiveExamPage from '../features/student-dashboard/AdaptiveExamPage/AdaptiveExamPage';
import AdaptiveMonitoring from '../features/shared/AdaptiveMonitoring/AdaptiveMonitoring';

function StudentExamList() {
  const { state, dispatch } = useAuth();
  const { exams, examHistory } = state;
  const [startingId, setStartingId] = useState<number | null>(null);
  // Exams the student has already submitted — the backend refuses to re-start these.
  const submittedExamIds = new Set((examHistory || []).map(h => h.examId));

  const getPriority = (exam: Exam) => {
    const access = checkAccess(exam);
    const submitted = submittedExamIds.has(exam.id);
    if (access.ok && !submitted) return 0;
    if (access.status === "upcoming") return 1;
    if (submitted) return 2;
    return 3;
  };

  const active = exams.filter(e => e.status === "active").sort((a, b) => {
    const diff = getPriority(a) - getPriority(b);
    if (diff !== 0) return diff;
    return (
      new Date(a.startTime || a.date || 0).getTime() -
      new Date(b.startTime || b.date || 0).getTime()
    );
  });

  const formatDate = (value?: string | null) => {
    if (!value) return '--';
    const d = new Date(value);
    return isNaN(d.getTime())
      ? '--'
      : d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
  };
  const formatTime = (value?: string | null) => {
    if (!value) return '--:--';
    const d = new Date(value);
    return isNaN(d.getTime())
      ? '--:--'
      : d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
  };

  const handleStart = async (exam: Exam) => {
    setStartingId(exam.id);
    try {
      if (exam.adaptiveEnabled) {
        const adaptiveState = await startAdaptiveExam(exam.id);
        if (adaptiveState.session.status === 'IN_PROGRESS') {
          saveActiveAdaptiveSessionRef(adaptiveState.session.sessionId, exam.id);
        } else {
          clearActiveAdaptiveSessionRef();
        }
        dispatch({
          type: 'SET',
          payload: {
            screen: 'adaptive-exam',
            activeAdaptiveSessionId: adaptiveState.session.sessionId,
            activeAdaptiveState: adaptiveState,
          },
        });
        return;
      }
      const { exam: startedExam, remainingSeconds, lateJoin } = await startExamAttempt(exam.id);
      let restoredCodeState: Record<string, CodeStateEntry> = {};
      let restoredWebCode: Record<string, WebCodeEntry> = {};
      try { restoredCodeState = JSON.parse(localStorage.getItem('testnexus_codeState') || '{}'); } catch { /* ignore */ }
      try { restoredWebCode = JSON.parse(localStorage.getItem('testnexus_webCode') || '{}'); } catch { /* ignore */ }
      dispatch({
        type: 'SET', payload: {
          screen: 'exam', activeExam: startedExam, examPhase: 'instructions',
          mcqAnswers: {}, reviews: [], mcqCur: 0, codeState: restoredCodeState, sqlAnswers: {},
          sqlSubmitted: {}, sqlResults: {}, webCode: restoredWebCode, webTab: 'html',
          cIdx: 0, sIdx: 0, wIdx: 0, codeLang: 'python', codeTestResults: {},
          timeLeft: remainingSeconds, examStartRemaining: remainingSeconds, tabCount: 0, submitReason: null,
          faceViolations: { noFace: 0, multi: 0 }, certData: null, fbDone: false,
          fbRatings: {}, fbChecks: {}, fbComment: '', pendingStripMsg: null,
          lastResult: null, lastAnalysis: null,
          lateJoinNotice: lateJoin ? 'You joined after the exam started — your remaining time has been adjusted accordingly.' : null,
        },
      });
    } catch (err) {
      // Re-fetch results so the button reflects an already-submitted state on next render.
      const message = getErrorMessage(err, '');
      const alreadySubmitted = /already submitted/i.test(message);
      alert(alreadySubmitted
        ? 'You have already submitted this exam, so it can\'t be started again.'
        : (message || 'Could not start this exam.'));
      if (alreadySubmitted) {
        try { dispatch({ type: 'SET', payload: { examHistory: await fetchMyResults() } }); } catch { /* non-fatal */ }
      }
    } finally {
      setStartingId(null);
    }
  };

  const [filter, setFilter] = useState<'all' | 'open' | 'upcoming' | 'completed'>('all');

  const categorised = active.map(e => {
    const access = checkAccess(e);
    const submitted = submittedExamIds.has(e.id);
    const group: 'open' | 'upcoming' | 'completed' = submitted || access.status === 'closed'
      ? 'completed'
      : access.ok
        ? 'open'
        : 'upcoming';
    return { exam: e, access, submitted, group };
  });

  const openList = categorised.filter(x => x.group === 'open');
  const upcomingList = categorised.filter(x => x.group === 'upcoming');
  const completedList = categorised.filter(x => x.group === 'completed');
  const shown = filter === 'all' ? categorised : categorised.filter(x => x.group === filter);

  if (!active.length) return (
    <Card>
      <div className="text-center px-5 py-12 text-muted">
        <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-3">
          <i className="ti ti-clipboard-list text-2xl text-primary" aria-hidden="true" />
        </div>
        <div className="font-display text-[16px] font-bold text-foreground mb-1">No Exams Available</div>
        <div className="text-[13px]">No approved exams are scheduled right now. Check back later.</div>
      </div>
    </Card>
  );

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="font-display text-[16px] font-bold text-foreground">Examinations</div>
          <div className="text-xs text-muted mt-0.5">
            {openList.length} open · {upcomingList.length} upcoming · {completedList.length} completed / closed
          </div>
        </div>
        <div className="flex gap-1 bg-surface border border-line p-1 rounded-lg flex-wrap w-fit">
          {([
            ['all', `All (${categorised.length})`],
            ['open', `Open (${openList.length})`],
            ['upcoming', `Upcoming (${upcomingList.length})`],
            ['completed', `Completed (${completedList.length})`],
          ] as const).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-md border-none cursor-pointer text-xs font-semibold transition-colors ${
                filter === id ? 'bg-primary text-white' : 'bg-transparent text-muted hover:bg-surface-2 hover:text-foreground'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <Card>
          <div className="text-center py-8 text-[13px] text-muted">No exams in this category.</div>
        </Card>
      ) : (
        shown.map(({ exam: e, access: a, submitted }) => (
          <Card key={e.id}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <div className="font-display text-[15px] font-bold text-foreground">{e.title}</div>
                <div className="text-[11.5px] text-muted mt-0.5">
                  {formatDate(e.date) || 'Any time'} · {e.duration} min · {e.mode.toUpperCase()}
                </div>
              </div>
              <Badge cls={submitted ? 'b-blue' : a.ok ? 'b-green' : a.status === 'upcoming' ? 'b-yellow' : 'b-red'}>
                {submitted ? 'Submitted' : a.ok ? 'Open' : a.status === 'upcoming' ? a.msg : a.msg}
              </Badge>
            </div>
            <div className="flex gap-1.5 flex-wrap mb-2.5">
              <Badge cls="b-purple">{e.mode.toUpperCase()}</Badge>
              {e.adaptiveEnabled && <Badge cls="b-purple">Adaptive</Badge>}
              {e.adaptiveEnabled
                ? e.adaptiveTargetCount != null && <Badge cls="b-blue">{e.adaptiveTargetCount} Adaptive MCQ</Badge>
                : (e.mcqQ || []).length > 0 && <Badge cls="b-blue">{e.mcqQ.length} MCQ</Badge>}
              {!e.adaptiveEnabled && (e.codingP || []).length > 0 && <Badge cls="b-green">{e.codingP.length} Coding</Badge>}
              {!e.adaptiveEnabled && (e.sqlP || []).length > 0 && <Badge cls="b-yellow">{e.sqlP.length} SQL</Badge>}
              {!e.adaptiveEnabled && (e.webP || []).length > 0 && <Badge cls="b-purple">{e.webP.length} Web Dev</Badge>}
              {e.isFinalExam && <Badge cls="b-red">Final Exam</Badge>}
              {!e.showResult && <Badge cls="b-red">Results Hidden</Badge>}
            </div>
            {(e.startTime || e.endTime) && (
              <div
                className={[
                  'rounded-lg px-3 py-2 flex items-center gap-2 text-xs mt-2 border',
                  a.ok
                    ? 'bg-[rgba(15,118,110,0.06)] border-[rgba(15,118,110,0.25)] text-accent'
                    : a.status === 'closed'
                      ? 'bg-[rgba(185,28,28,0.06)] border-[rgba(185,28,28,0.22)] text-danger'
                      : 'bg-[rgba(180,83,9,0.07)] border-[rgba(180,83,9,0.24)] text-warning',
                ].join(' ')}
              >
                <i className="ti ti-clock text-[13px]" aria-hidden="true" />
                <span>
                  Window: {formatTime(e.startTime)} – {formatTime(e.endTime)} on {formatDate(e.startTime)}
                </span>
              </div>
            )}
            <div className="mt-3.5 flex items-center gap-3 flex-wrap">
              <Button
                variant="primary"
                size="sm"
                disabled={submitted || !a.ok || startingId === e.id}
                onClick={() => handleStart(e)}
              >
                <i className={`ti ${submitted ? 'ti-check' : 'ti-player-play'}`} aria-hidden="true" />
                {submitted
                  ? 'Submitted'
                  : startingId === e.id
                    ? 'Starting…'
                    : a.ok
                      ? 'Start Exam'
                      : a.status === 'upcoming'
                        ? 'Not Open Yet'
                        : 'Exam Closed'}
              </Button>
              {!submitted && !a.ok && <span className="text-xs text-muted">{a.msg}</span>}
            </div>
          </Card>
        ))
      )}
    </div>
  );
}

function PageContent() {
  const { state } = useAuth();
  const { role, page } = state;
  const isSuperAdmin = role === 'superadmin';
  const isFaculty = role === 'faculty';

  if (isSuperAdmin) {
    if (page === 'dashboard') return <SuperAdminDashboard />;
    if (page === 'faculty') return <UserManagement role="faculty" />;
    if (page === 'students') return <UserManagement role="student" />;
    if (page === 'examapprovals') return <ExamApprovals />;
    if (page === 'exammanagement') return <ExamManagement />;
    if (page === 'livemonitor') return <LiveMonitor />;
    if (page === 'certificates') return <Certificates />;
    if (page === 'questions') return <QuestionBank />;
    if (page === 'results') return <ResultPage />;
    if (page === 'analytics') return <Analytics />;
    if (page === 'skillgaps') return <SkillGapAnalytics />;
    if (page === 'performancereports') return <FacultyPerformanceReports />;
    if (page === 'adaptive') return <AdaptiveMonitoring />;
    if (page === 'plagiarism') return <PlagiarismAnalysis />;
    if (page === 'profile') return <Profile />;
    if (page === 'chpw') return <ChangePw />;
  }
  if (isFaculty) {
    if (page === 'dashboard') return <AdminDashboard />;
    if (page === 'questions') return <QuestionBank />;
    if (page === 'exams') return <ExamConfig />;
    if (page === 'peerapprovals') return <FacultyApprovalCenter />;
    if (page === 'livemonitor') return <LiveMonitor />;
    if (page === 'results') return <ResultPage />;
    if (page === 'students') return <StudentList />;
    if (page === 'analytics') return <Analytics />;
    if (page === 'skillgaps') return <SkillGapAnalytics />;
    if (page === 'performancereports') return <FacultyPerformanceReports />;
    if (page === 'adaptive') return <AdaptiveMonitoring />;
    if (page === 'plagiarism') return <PlagiarismAnalysis />;
    if (page === 'profile') return <Profile />;
    if (page === 'chpw') return <ChangePw />;
  }
  // Student
  if (page === 'dashboard') return <StudentDashboard />;
  if (page === 'exam') return <StudentExamList />;
  if (page === 'myresults') return <MyResults />;
  if (page === 'mycertificates') return <MyCertificates />;
  if (page === 'examanalysis') return <ExamAnalysis />;
  if (page === 'performancereport') return <PerformanceReport />;
  if (page === 'profile') return <Profile />;
  if (page === 'chpw') return <ChangePw />;

  return <div className="text-center p-15 text-muted">Page not found.</div>;
}

export default function AppRoutes() {
  const { state, dispatch } = useAuth();
  const { screen, role } = state;
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Refresh-safe recovery: if a logged-in student reloads mid adaptive exam, restore via GET (never /start).
  useEffect(() => {
    if (screen === 'app' && role === 'student') {
      const saved = loadActiveAdaptiveSessionRef();
      if (saved) {
        dispatch({
          type: 'SET',
          payload: {
            screen: 'adaptive-exam',
            activeAdaptiveSessionId: saved.sessionId,
            activeAdaptiveState: null,
          },
        });
      }
    }
  }, [screen, role, dispatch]);

  if (screen === 'auth') return <Login />;

  if (screen === 'exam') return <ExamPage />;

  if (screen === 'adaptive-exam') {
    if (role !== 'student') {
      return <div className="text-center p-15 text-muted">Access denied.</div>;
    }
    return <AdaptiveExamPage />;
  }

  return (
    <div className="flex h-screen w-full overflow-hidden">
      <Sidebar isOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <div className="bg-background flex-1 min-w-0 flex flex-col overflow-hidden">
        <Navbar onMenuClick={() => setMobileNavOpen(true)} />
        <div className="flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto overflow-x-hidden">
          <PageContent />
        </div>
      </div>
    </div>
  );
}
