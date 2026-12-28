import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { checkAccess } from '../../../utils/helpers';
import { DiffBadge, Badge } from '../../../components/Badge/Badge';
import { fetchExamResults, fetchResultAnalysis } from '../../../services/resultService';
import { fetchExamAnalyticsFull } from '../../../services/analyticsService';
import type { Exam, User, ExamResultSummary, ResultAnalysis, FullExamAnalytics } from '../../../types';
import type { Action } from '../../../store/reducer';
import { Card, CardHead, Button, StatCard } from '@/components/ui';

type Dispatch = React.Dispatch<Action>;

/**
 * Faculty/Head Admin exam results dashboard. Fetches real per-exam results via
 * GET /api/results/exam/{id} and computes stats/pass-rate/student lookup from that.
 */
export default function ResultPage() {
  const { state, dispatch } = useAuth();
  const { exams, adminViewExamId, adminViewStudentResult, users } = state;
  const [resultsByExam, setResultsByExam] = useState<Record<number, ExamResultSummary[] | null>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const visibleExams = exams.filter(e => e.status === 'active' || e.status === 'closed');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    Promise.all(
      visibleExams.map(e =>
        fetchExamResults(e.id)
          .then(rs => [e.id, rs] as const)
          .catch(() => [e.id, null] as const),
      ),
    ).then(pairs => {
      if (cancelled) return;
      setResultsByExam(Object.fromEntries(pairs));
      if (pairs.some(([, rs]) => rs === null))
        setLoadError('Some exams\u2019 results could not be loaded — showing what did load.');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams]);

  if (adminViewExamId !== null) {
    const exam = visibleExams.find(e => e.id === adminViewExamId);
    const results = resultsByExam[adminViewExamId] || [];
    if (exam) {
      if (adminViewStudentResult !== null) {
        const r = results[adminViewStudentResult];
        if (r) return <AdminStudentAnswerSheet exam={exam} r={r} dispatch={dispatch} />;
      }
      return <AdminExamDetail exam={exam} results={results} users={users} dispatch={dispatch} />;
    }
  }

  const visibleExamIds = new Set(visibleExams.map(e => e.id));
  const allResults = Object.entries(resultsByExam)
    .filter(([id]) => visibleExamIds.has(Number(id)))
    .flatMap(([, results]) => results ?? []);
  const totalSubmissions = allResults.length;
  const passRate =
    totalSubmissions > 0
      ? Math.round((allResults.filter(r => r.pass).length / totalSubmissions) * 100)
      : null;
  const avgScore =
    totalSubmissions > 0
      ? Math.round(allResults.reduce((s, r) => s + r.pct, 0) / totalSubmissions)
      : null;

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-4">
        <StatCard
          icon={<i className="ti ti-circle-check text-lg" aria-hidden="true" />}
          label="Pass Rate"
          value={passRate !== null ? `${passRate}%` : '—'}
          accent="var(--ac3)"
        />
        <StatCard
          icon={<i className="ti ti-chart-bar text-lg" aria-hidden="true" />}
          label="Avg Score"
          value={avgScore !== null ? `${avgScore}%` : '—'}
          accent="var(--ac)"
        />
        <StatCard
          icon={<i className="ti ti-file-check text-lg" aria-hidden="true" />}
          label="Submissions"
          value={totalSubmissions}
          accent="var(--ac2)"
        />
      </div>

      {loadError && (
        <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-4 py-2.5 text-[12.5px] text-danger mb-4">
          {loadError}
        </div>
      )}

      <Card>
        <CardHead title="Exam-wise Results" className="pb-3 border-b border-line" />
        {loading && <div className="text-center py-6 text-[13px] text-muted">Loading results…</div>}
        {!loading && visibleExams.length === 0 && (
          <div className="text-center py-6 text-[13px] text-muted">No approved exams yet.</div>
        )}
        {!loading &&
          visibleExams.map((e, idx, arr) => {
            const results = resultsByExam[e.id] || [];
            const passed = results.filter(r => r.pass).length;
            const avg =
              results.length > 0
                ? Math.round(results.reduce((s, r) => s + r.pct, 0) / results.length)
                : null;
            const a = checkAccess(e);
            return (
              <div
                key={e.id}
                className={`py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 ${
                  idx === arr.length - 1 ? '' : 'border-b border-line'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-foreground">{e.title}</div>
                  <div className="text-xs text-muted mt-0.5">
                    {e.mode.toUpperCase()} · {e.duration} min · {e.date || '—'}
                  </div>
                  <div className="flex gap-1.5 mt-2 flex-wrap">
                    <Badge cls={e.status === 'closed' ? 'b-red' : a.ok ? 'b-green' : 'b-blue'}>
                      {e.status === 'closed' ? 'Closed' : a.ok ? 'Live' : 'Upcoming'}
                    </Badge>
                    <Badge cls="b-blue">{results.length} submissions</Badge>
                    {results.length > 0 && (
                      <Badge cls="b-green">
                        {passed}/{results.length} passed
                      </Badge>
                    )}
                    {avg !== null && <Badge cls="b-purple">Avg: {avg}%</Badge>}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => dispatch({ type: 'SET', payload: { adminViewExamId: e.id } })}
                >
                  <i className="ti ti-chart-bar" aria-hidden="true" />
                  View Results
                </Button>
              </div>
            );
          })}
      </Card>

      <Card>
        <CardHead
          title="Registered Students — Latest Performance"
          action={
            <Button variant="secondary" size="sm">
              <i className="ti ti-download" aria-hidden="true" />
              Export
            </Button>
          }
        />
        {loading ? (
          <div className="text-center py-6 text-[13px] text-muted">Loading results…</div>
        ) : (() => {
          const hasAttemptableExam = visibleExams.length > 0;
          const students = users.filter(u => u.role === 'student');
          if (students.length === 0)
            return <div className="text-center py-6 text-[13px] text-muted">No students registered yet.</div>;
          return (
            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-surface-2">
                    <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Student</th>
                    <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Email</th>
                    <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Latest Exam</th>
                    <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Latest Score</th>
                    <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Certificate</th>
                    <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map(s => {
                    const mine = allResults
                      .filter(r => r.studentId === s.id)
                      .sort(
                        (a, b) =>
                          (b.submittedAt ? new Date(b.submittedAt).getTime() : 0) -
                          (a.submittedAt ? new Date(a.submittedAt).getTime() : 0),
                      );
                    const latest = mine[0];
                    const hasCertificate = mine.some(r => r.certificateIssued);
                    return (
                      <tr key={s.id} className="hover:bg-surface-2 transition-colors">
                        <td className="font-semibold px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                          {s.name}
                        </td>
                        <td className="font-mono text-xs px-3.5 py-2.5 border-t border-line text-muted whitespace-nowrap">
                          {s.email}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground">
                          {latest ? (
                            <>
                              <div className="font-medium">{latest.examTitle}</div>
                              <div className="text-xs text-muted">{latest.date}</div>
                            </>
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                          {!hasAttemptableExam ? (
                            <span className="text-xs text-muted">—</span>
                          ) : latest ? (
                            <span
                              className={`font-bold ${
                                latest.pct >= 80 ? 'text-accent' : latest.pct >= 60 ? 'text-warning' : 'text-danger'
                              }`}
                            >
                              {latest.pct}%
                            </span>
                          ) : (
                            <Badge cls="b-red">Not Attempted</Badge>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                          {!hasAttemptableExam ? (
                            <span className="text-xs text-muted">—</span>
                          ) : hasCertificate ? (
                            <Badge cls="b-yellow">Issued</Badge>
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                          {!hasAttemptableExam ? (
                            <span className="text-xs text-muted">—</span>
                          ) : latest ? (
                            <Badge cls={latest.pass ? 'b-green' : 'b-red'}>
                              {latest.pass ? 'PASS' : 'FAIL'}
                            </Badge>
                          ) : (
                            <Badge cls="b-red">Not Attempted</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}
      </Card>
    </div>
  );
}

function AdminExamDetail({
  exam,
  results,
  users,
  dispatch,
}: {
  exam: Exam;
  results: ExamResultSummary[];
  users: User[];
  dispatch: Dispatch;
}) {
  const allStudents = (users || []).filter(u => u.role === 'student');
  const mcqQ = exam.mcqQ || [];
  const codingP = exam.codingP || [];
  const sqlP = exam.sqlP || [];
  const webP = exam.webP || [];
  const attemptedIds = results.map(r => r.studentId);
  const canHaveAttempts = exam.status === 'active' || exam.status === 'closed';
  const notAttempted = canHaveAttempts ? allStudents.filter(s => !attemptedIds.includes(s.id)) : [];
  const passed = results.filter(r => r.pass).length;
  const avg = results.length > 0 ? Math.round(results.reduce((s, r) => s + r.pct, 0) / results.length) : 0;
  const [analytics, setAnalytics] = useState<FullExamAnalytics | null>(null);

  useEffect(() => {
    fetchExamAnalyticsFull(exam.id).then(setAnalytics).catch(console.error);
  }, [exam.id]);

  const sumMarks = (qs: Array<{ marks?: number }>) => qs.reduce((s, q) => s + (q.marks || 1), 0);
  const mcqMax = sumMarks(mcqQ);
  const codeMax = sumMarks(codingP);
  const sqlMax = sumMarks(sqlP);
  const webMax = sumMarks(webP);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="font-display text-[17px] font-bold text-foreground">{exam.title}</div>
          <Badge cls={exam.status === 'closed' ? 'b-red' : 'b-green'}>
            {exam.status === 'closed' ? 'Closed' : 'Active'}
          </Badge>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => dispatch({ type: 'SET', payload: { adminViewExamId: null } })}
        >
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-4">
        <StatCard icon={<i className="ti ti-users text-lg" aria-hidden="true" />} label="Attempted" value={results.length} accent="var(--ac)" />
        <StatCard icon={<i className="ti ti-circle-check text-lg" aria-hidden="true" />} label="Passed" value={passed} accent="var(--ac3)" />
        <StatCard icon={<i className="ti ti-chart-bar text-lg" aria-hidden="true" />} label="Avg Score" value={`${avg}%`} accent="var(--ac2)" />
        <StatCard icon={<i className="ti ti-user-off text-lg" aria-hidden="true" />} label="Not Attempted" value={notAttempted.length} accent="var(--danger)" />
      </div>

      {results.length === 0 ? (
        <Card>
          <div className="text-center py-8 text-muted text-[13px]">
            No students have completed this exam yet.
          </div>
        </Card>
      ) : (
        <Card>
          <CardHead
            title="Student Submissions"
            subtitle={`${results.length} total · ${passed} passed`}
            action={
              <Button variant="secondary" size="sm">
                <i className="ti ti-download" aria-hidden="true" />
                Export
              </Button>
            }
          />
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Student</th>
                  <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Date</th>
                  {mcqQ.length > 0 && <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">MCQ</th>}
                  {codingP.length > 0 && <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Coding</th>}
                  {sqlP.length > 0 && <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">SQL</th>}
                  {webP.length > 0 && <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Web</th>}
                  <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Total</th>
                  <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Grade</th>
                  <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Flags</th>
                  <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Review</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={r.id ?? i} className="hover:bg-surface-2 transition-colors">
                    <td className="font-semibold px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                      {r.studentName || 'Student'}
                    </td>
                    <td className="text-xs text-muted px-3.5 py-2.5 text-center border-t border-line whitespace-nowrap">
                      {r.date} {r.time}
                    </td>
                    {mcqQ.length > 0 && <td className="font-bold px-3.5 py-2.5 text-center text-[13px] border-t border-line text-foreground">{r.mcqScore}/{mcqMax}</td>}
                    {codingP.length > 0 && <td className="font-bold px-3.5 py-2.5 text-center text-[13px] border-t border-line text-foreground">{r.codeScore}/{codeMax}</td>}
                    {sqlP.length > 0 && <td className="font-bold px-3.5 py-2.5 text-center text-[13px] border-t border-line text-foreground">{r.sqlScore}/{sqlMax}</td>}
                    {webP.length > 0 && <td className="font-bold px-3.5 py-2.5 text-center text-[13px] border-t border-line text-foreground">{r.webScore}/{webMax}</td>}
                    <td className="px-3.5 py-2.5 text-center border-t border-line">
                      <span className={`font-display font-extrabold text-sm ${r.pct >= 80 ? 'text-accent' : r.pct >= 60 ? 'text-warning' : 'text-danger'}`}>
                        {r.pct}%
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-center border-t border-line">
                      <Badge cls={r.pass ? 'b-green' : 'b-red'}>{r.grade}</Badge>
                    </td>
                    <td className="text-[11px] px-3.5 py-2.5 border-t border-line text-center whitespace-nowrap">
                      {r.submitReason === 'tabLimit' && <span className="text-danger font-semibold mr-1">Tab Limit</span>}
                      {r.tabCount > 0 && <span className="text-warning font-semibold">{r.tabCount} switch</span>}
                      {!r.submitReason && !r.tabCount && <span className="text-accent font-semibold">Clean</span>}
                    </td>
                    <td className="px-3.5 py-2.5 text-center border-t border-line">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => dispatch({ type: 'SET', payload: { adminViewStudentResult: i } })}
                      >
                        <i className="ti ti-eye" aria-hidden="true" />
                        Review
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {notAttempted.length > 0 && (
        <Card>
          <CardHead
            title="Not Attempted"
            subtitle={`${notAttempted.length} registered student${notAttempted.length !== 1 ? 's' : ''} did not attempt this exam`}
            action={<Badge cls="b-red">{notAttempted.length}</Badge>}
          />
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase">Student</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase">Email</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {notAttempted.map(s => (
                  <tr key={s.id} className="hover:bg-surface-2 transition-colors">
                    <td className="font-semibold px-3.5 py-2.5 text-[13px] border-t border-line text-foreground">{s.name}</td>
                    <td className="text-xs text-muted font-mono px-3.5 py-2.5 border-t border-line">{s.email}</td>
                    <td className="px-3.5 py-2.5 border-t border-line"><Badge cls="b-red">Not Attempted</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {mcqQ.length > 0 && results.length > 0 && (
        <Card>
          <CardHead title="Question-wise Analysis" />
          {mcqQ.map((q, qi, arr) => {
            const total = results.length;
            const qa = analytics?.questionAnalytics?.find(x => x.questionId === q.id);
            const correct = qa?.correct ?? 0;
            const accuracy = qa?.percentage ?? 0;
            return (
              <div key={q.id} className={`py-3 ${qi === arr.length - 1 ? '' : 'border-b border-line'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div className="text-[13px] font-semibold flex-1 min-w-0 text-foreground">
                    Q{qi + 1}: {q.q}
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <DiffBadge d={q.diff} />
                    <Badge cls={accuracy >= 60 ? 'b-green' : 'b-red'}>
                      {correct}/{total} ({accuracy}%)
                    </Badge>
                  </div>
                </div>
                <div className="h-1.5 bg-surface-2 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${accuracy}%`,
                      background: accuracy >= 60 ? 'var(--ac3)' : 'var(--danger)',
                    }}
                  />
                </div>
                <div className="text-[11px] text-accent mt-1.5 font-medium">
                  Correct: {q.opts[q.ans ?? -1]}
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}

function AdminStudentAnswerSheet({
  exam,
  r,
  dispatch,
}: {
  exam: Exam;
  r: ExamResultSummary;
  dispatch: Dispatch;
}) {
  const [analysis, setAnalysis] = useState<ResultAnalysis | null>(null);

  useEffect(() => {
    fetchResultAnalysis(r.id).then(setAnalysis);
  }, [r.id]);

  if (!analysis) {
    return (
      <Card>
        <div className="p-8 text-center text-[13px] text-muted">Loading answer sheet…</div>
      </Card>
    );
  }
  const mcqQ = analysis.questionReview;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="font-display text-[17px] font-bold text-foreground">
            {r.studentName || 'Student'} — Answer Sheet
          </div>
          <Badge cls={r.pass ? 'b-green' : 'b-red'}>
            {r.pct}% · Grade {r.grade}
          </Badge>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => dispatch({ type: 'SET', payload: { adminViewStudentResult: null } })}
        >
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back to Exam Results
        </Button>
      </div>

      <Card>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {([
            ['Exam', exam.title],
            ['Date', `${r.date} ${r.time}`],
            ['Tab Switches', r.tabCount],
            [
              'Submission',
              r.submitReason === 'manual'
                ? 'Manual'
                : r.submitReason === 'tabLimit'
                  ? 'Tab Limit'
                  : r.submitReason === 'time'
                    ? 'Time Up'
                    : 'Manual',
            ],
          ] as Array<[string, string | number]>).map(([k, v]) => (
            <div key={k}>
              <div className="text-xs text-muted">{k}</div>
              <div className="font-semibold mt-0.5 text-foreground text-[13.5px]">{String(v)}</div>
            </div>
          ))}
        </div>
      </Card>

      {mcqQ.length > 0 && (
        <Card>
          <CardHead
            title={`MCQ Answer Review (${mcqQ.filter(q => q.status === 'correct').length}/${mcqQ.length} correct)`}
          />
          {mcqQ.map((q, i) => {
            const ua = q.selectedIndex === null ? undefined : q.selectedIndex;
            const pass = q.status === 'correct';
            return (
              <div
                key={q.questionId}
                className={`p-3.5 rounded-lg mb-2.5 border ${
                  ua === undefined
                    ? 'border-line-strong bg-surface-2'
                    : pass
                      ? 'border-[rgba(15,118,110,0.3)] bg-[rgba(15,118,110,0.05)]'
                      : 'border-[rgba(185,28,28,0.25)] bg-[rgba(185,28,28,0.04)]'
                }`}
              >
                <div className="flex items-start gap-2.5 mb-2.5">
                  <i
                    className={`ti ${
                      ua === undefined ? 'ti-square' : pass ? 'ti-circle-check text-accent' : 'ti-circle-x text-danger'
                    } text-base mt-0.5 shrink-0`}
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] font-semibold text-foreground">
                      Q{i + 1}: {q.questionText}
                    </div>
                    <div className="flex gap-1.5 mt-1.5 flex-wrap">
                      <DiffBadge d={q.difficulty as 'Easy' | 'Medium' | 'Hard'} />
                      <Badge cls="b-blue">{q.marks}m</Badge>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((o, oi) => {
                    const isCorrect = oi === q.correctIndex;
                    const isYours = oi === ua;
                    return (
                      <div
                        key={oi}
                        className={`rounded-lg px-2.5 py-2 text-[12.5px] flex items-center gap-2 border ${
                          isCorrect && isYours
                            ? 'bg-[rgba(15,118,110,0.12)] border-[rgba(15,118,110,0.4)]'
                            : isCorrect
                              ? 'bg-[rgba(15,118,110,0.07)] border-[rgba(15,118,110,0.3)]'
                              : isYours
                                ? 'bg-[rgba(185,28,28,0.08)] border-[rgba(185,28,28,0.3)]'
                                : 'bg-surface border-line'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                            isCorrect
                              ? 'bg-accent text-white'
                              : isYours && !isCorrect
                                ? 'bg-danger text-white'
                                : 'bg-surface-3 text-muted'
                          }`}
                        >
                          {String.fromCharCode(65 + oi)}
                        </span>
                        <span className="flex-1 text-foreground">{o}</span>
                        {isCorrect && isYours && <span className="text-[10.5px] text-accent font-bold">Correct</span>}
                        {isCorrect && !isYours && <span className="text-[10.5px] text-accent font-bold">Answer</span>}
                        {isYours && !isCorrect && <span className="text-[10.5px] text-danger font-bold">Yours</span>}
                      </div>
                    );
                  })}
                </div>
                {ua === undefined && <div className="text-xs text-muted mt-2 italic">Not attempted</div>}
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
