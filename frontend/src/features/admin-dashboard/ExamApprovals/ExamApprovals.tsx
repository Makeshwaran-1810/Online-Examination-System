import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button, Textarea } from '../../../components/ui';
import { approveExam, rejectExam } from '../../../services/examService';
import type { Exam, ExamStatus } from '../../../types';

const STATUS_BADGE: Partial<Record<ExamStatus, React.ReactElement>> = {
  pending_approval: <Badge cls="b-yellow">Pending Approval</Badge>,
  active: <Badge cls="b-green">Live</Badge>,
  rejected: <Badge cls="b-red">Rejected</Badge>,
  closed: <Badge cls="b-purple">Closed</Badge>,
};

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatTime = (value?: string | null) => {
  if (!value) return '--:--';
  return new Date(value).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const totalQuestions = (e: Exam) =>
  (e.mcqQ?.length || 0) +
  (e.codingP?.length || 0) +
  (e.sqlP?.length || 0) +
  (e.webP?.length || 0);

const totalMarks = (e: Exam) => {
  const sum = (list?: { marks?: number }[]) =>
    (list || []).reduce((t, q) => t + (q.marks || 0), 0);
  return sum(e.mcqQ) + sum(e.codingP) + sum(e.sqlP) + sum(e.webP);
};

export default function ExamApprovals() {
  const { state, dispatch } = useAuth();
  const { exams } = state;
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const pending = exams.filter(e => e.status === 'pending_approval');
  const others = exams.filter(e => e.status !== 'pending_approval');

  const replaceExam = (updated: Exam) =>
    dispatch({ type: 'SET', payload: { exams: exams.map(e => (e.id === updated.id ? updated : e)) } });

  const approve = async (id: number) => {
    setBusyId(id);
    const res = await approveExam(id);
    setBusyId(null);
    if (!res.success) {
      alert(res.error || 'Could not approve this exam.');
      return;
    }
    replaceExam(res.exam);
  };

  const reject = async (id: number) => {
    if (!reason.trim()) {
      alert('Please provide a rejection reason.');
      return;
    }
    setBusyId(id);
    const res = await rejectExam(id, reason.trim());
    setBusyId(null);
    if (!res.success) {
      alert(res.error || 'Could not reject this exam.');
      return;
    }
    replaceExam(res.exam);
    setRejectingId(null);
    setReason('');
  };

  return (
    <div>
      <Card>
        <CardHead
          title="Exam Approvals"
          subtitle="Students can only see and attempt an exam once it has been approved."
          action={<Badge cls="b-yellow">{pending.length} awaiting review</Badge>}
          className="pb-4 border-b border-line"
        />

        {pending.length === 0 ? (
          <div className="text-center py-8 px-4">
            <div className="w-10 h-10 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-2.5">
              <i className="ti ti-circle-check text-lg text-accent" aria-hidden="true" />
            </div>
            <div className="text-[13px] font-medium text-foreground">All caught up</div>
            <div className="text-xs text-muted mt-0.5">No exams waiting for approval right now.</div>
          </div>
        ) : (
          pending.map((e, idx) => {
            const mcq = (e.mcqQ || []).length;
            const coding = (e.codingP || []).length;
            const sql = (e.sqlP || []).length;
            const web = (e.webP || []).length;
            const isLast = idx === pending.length - 1;
            return (
              <div key={e.id} className={`py-4 ${isLast ? '' : 'border-b border-line'}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-[15px] text-foreground">{e.title}</div>
                    <div className="text-xs text-muted mt-1 leading-[1.6]">
                      <span>Created by: <strong className="text-foreground font-semibold">{e.createdBy || 'Faculty'}</strong></span>
                      <span className="mx-1.5 text-line-strong">·</span>
                      <span>Mode: <strong className="text-foreground font-semibold">{e.mode.toUpperCase()}</strong></span>
                      <span className="mx-1.5 text-line-strong">·</span>
                      <span>Duration: <strong className="text-foreground font-semibold">{e.duration} min</strong></span>
                      <br />
                      <span>Date: <strong className="text-foreground font-semibold">{formatDate(e.startTime || e.date)}</strong></span>
                      <span className="mx-1.5 text-line-strong">·</span>
                      <span>Window: <strong className="text-foreground font-semibold">{formatTime(e.startTime)} – {formatTime(e.endTime)}</strong></span>
                    </div>

                    <div className="flex gap-1.5 mt-2.5 flex-wrap">
                      {e.isFinalExam && <Badge cls="b-red">Final Exam</Badge>}
                      {e.webcamEnabled !== false && <Badge cls="b-green">Webcam Proctored</Badge>}
                      <Badge cls="b-yellow">Results: {e.showResult ? 'Visible' : 'Hidden'}</Badge>
                      {e.randomizeQ && <Badge cls="b-blue">Random Questions</Badge>}
                      {e.randomizeOpts && <Badge cls="b-blue">Random Options</Badge>}
                    </div>

                    <div className="flex gap-1.5 mt-2 flex-wrap">
                      {mcq > 0 && <Badge cls="b-blue">{mcq} MCQ</Badge>}
                      {coding > 0 && <Badge cls="b-green">{coding} Coding</Badge>}
                      {sql > 0 && <Badge cls="b-yellow">{sql} SQL</Badge>}
                      {web > 0 && <Badge cls="b-purple">{web} Web Dev</Badge>}
                      <Badge cls="b-purple">Total Questions: {totalQuestions(e)}</Badge>
                      <Badge cls="b-blue">Total Marks: {totalMarks(e)}</Badge>
                    </div>

                    {e.instructions && (
                      <div className="mt-2.5 text-xs text-muted bg-surface-2 rounded-lg px-3 py-2 border border-line">
                        <strong className="text-foreground">Instructions: </strong>
                        {e.instructions}
                      </div>
                    )}

                    {(mcq > 0 || coding > 0 || sql > 0 || web > 0) && (
                      <div className="mt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setExpandedId(expandedId === e.id ? null : e.id)}
                        >
                          <i
                            className={`ti ${expandedId === e.id ? 'ti-chevron-up' : 'ti-eye'}`}
                            aria-hidden="true"
                          />
                          {expandedId === e.id
                            ? 'Hide Question Paper'
                            : `View Question Paper (${totalQuestions(e)})`}
                        </Button>

                        {expandedId === e.id && (
                          <div className="mt-2.5 max-h-96 overflow-y-auto border border-line rounded-lg p-3 bg-surface-2">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                              <div className="bg-surface rounded-lg p-2 text-center border border-line">
                                <div className="font-bold text-primary">{mcq}</div>
                                <div className="text-[10.5px] text-muted uppercase tracking-wide">MCQ</div>
                              </div>
                              <div className="bg-surface rounded-lg p-2 text-center border border-line">
                                <div className="font-bold text-accent">{coding}</div>
                                <div className="text-[10.5px] text-muted uppercase tracking-wide">Coding</div>
                              </div>
                              <div className="bg-surface rounded-lg p-2 text-center border border-line">
                                <div className="font-bold text-warning">{sql}</div>
                                <div className="text-[10.5px] text-muted uppercase tracking-wide">SQL</div>
                              </div>
                              <div className="bg-surface rounded-lg p-2 text-center border border-line">
                                <div className="font-bold text-foreground">{web}</div>
                                <div className="text-[10.5px] text-muted uppercase tracking-wide">Web</div>
                              </div>
                            </div>

                            {mcq > 0 && (
                              <div className="mb-3">
                                <div className="text-[11px] font-bold text-primary mb-1.5 uppercase tracking-wider">
                                  MCQ Questions ({mcq})
                                </div>
                                {(e.mcqQ || []).map((q, i) => (
                                  <div
                                    key={i}
                                    className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs"
                                  >
                                    <div className="font-semibold mb-1.5 text-foreground">
                                      Q{i + 1}. {q.q}
                                    </div>
                                    <div className="flex gap-1.5 flex-wrap">
                                      {(q.opts || []).map((o, oi) => (
                                        <span
                                          key={oi}
                                          className={`px-2 py-0.5 rounded text-[11px] ${
                                            oi === q.ans
                                              ? 'bg-[rgba(15,118,110,0.1)] border border-[rgba(15,118,110,0.3)] text-accent font-semibold'
                                              : 'bg-surface-2 border border-line text-muted'
                                          }`}
                                        >
                                          {String.fromCharCode(65 + oi)}. {o}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {coding > 0 && (
                              <div className="mb-3">
                                <div className="text-[11px] font-bold text-accent mb-1.5 uppercase tracking-wider">
                                  Coding Questions ({coding})
                                </div>
                                {(e.codingP || []).map((q, i) => (
                                  <div
                                    key={i}
                                    className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs"
                                  >
                                    <div className="font-semibold text-foreground">
                                      P{i + 1}. {q.title || 'Coding Problem'}
                                    </div>
                                    {q.desc && <div className="text-[11px] text-muted mt-1">{q.desc}</div>}
                                  </div>
                                ))}
                              </div>
                            )}

                            {sql > 0 && (
                              <div className="mb-3">
                                <div className="text-[11px] font-bold text-warning mb-1.5 uppercase tracking-wider">
                                  SQL Questions ({sql})
                                </div>
                                {(e.sqlP || []).map((q, i) => (
                                  <div
                                    key={i}
                                    className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs"
                                  >
                                    <div className="font-semibold text-foreground">
                                      Q{i + 1}. {q.title || 'SQL Problem'}
                                    </div>
                                    {q.desc && <div className="text-[11px] text-muted mt-1">{q.desc}</div>}
                                  </div>
                                ))}
                              </div>
                            )}

                            {web > 0 && (
                              <div>
                                <div className="text-[11px] font-bold text-foreground mb-1.5 uppercase tracking-wider">
                                  Web Dev Questions ({web})
                                </div>
                                {(e.webP || []).map((q, i) => (
                                  <div
                                    key={i}
                                    className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs"
                                  >
                                    <div className="font-semibold text-foreground">
                                      P{i + 1}. {q.title || 'Web Dev Problem'}
                                    </div>
                                    {q.desc && <div className="text-[11px] text-muted mt-1">{q.desc}</div>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-row sm:flex-col lg:flex-row gap-2 shrink-0 flex-wrap">
                    <Button
                      size="sm"
                      variant="success"
                      disabled={busyId === e.id}
                      onClick={() => approve(e.id)}
                    >
                      <i className="ti ti-check" aria-hidden="true" />
                      {busyId === e.id ? 'Approving…' : 'Approve Exam'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busyId === e.id}
                      onClick={() => setRejectingId(e.id)}
                    >
                      <i className="ti ti-x" aria-hidden="true" />
                      Reject Exam
                    </Button>
                  </div>
                </div>

                {rejectingId === e.id && (
                  <div className="mt-3 bg-surface-2 border border-line rounded-lg p-3.5">
                    <label className="block text-[11.5px] text-muted mb-1.5 font-semibold tracking-[.2px]">
                      Reason for rejection (sent back to faculty)
                    </label>
                    <Textarea
                      rows={2}
                      value={reason}
                      onChange={ev => setReason(ev.target.value)}
                      placeholder="e.g. Please add more MCQ questions before resubmitting."
                      className="bg-surface"
                    />
                    <div className="flex gap-2 mt-2.5">
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyId === e.id}
                        onClick={() => reject(e.id)}
                      >
                        {busyId === e.id ? 'Rejecting…' : 'Confirm Reject'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRejectingId(null);
                          setReason('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </Card>

      <Card>
        <CardHead
          title="All Exams"
          subtitle={`${others.length} exam${others.length !== 1 ? 's' : ''} outside the pending review queue.`}
        />
        {others.length === 0 ? (
          <div className="text-center p-6 text-[13px] text-muted">No other exams yet.</div>
        ) : (
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Title</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Faculty</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Mode</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Status</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Approval</th>
                </tr>
              </thead>
              <tbody>
                {others.map(e => (
                  <tr key={e.id} className="hover:bg-surface-2 transition-colors">
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground font-semibold">
                      {e.title}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs border-t border-line text-muted">
                      {e.createdBy || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      <Badge cls="b-purple">{e.mode.toUpperCase()}</Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      {STATUS_BADGE[e.status] || <Badge cls="b-blue">{e.status}</Badge>}
                      {e.status === 'rejected' && e.rejectReason && (
                        <div className="text-[11px] text-danger mt-1">{e.rejectReason}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      {e.status === 'pending_approval' && <Badge cls="b-yellow">Pending</Badge>}
                      {e.status === 'rejected' && <Badge cls="b-red">Rejected</Badge>}
                      {e.status === 'draft' && <Badge cls="b-blue">Draft</Badge>}
                      {(e.status === 'active' || e.status === 'closed') &&
                        (e.reviewedById === state.currentUser?.id ? (
                          <Badge cls="b-green">Approved</Badge>
                        ) : (
                          <Badge cls="b-purple">Self Approved</Badge>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
