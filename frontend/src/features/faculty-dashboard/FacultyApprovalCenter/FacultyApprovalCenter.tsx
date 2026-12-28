import React, { useState, useEffect } from 'react';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button } from '../../../components/ui';
import { fetchFacultyDraftExams, selfApproveExam, submitExamForApproval } from '../../../services/examService';
import type { Exam } from '../../../types';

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

export default function FacultySelfApproval() {
  const [pending, setPending] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = () => {
    setLoading(true);
    setLoadErr('');
    fetchFacultyDraftExams()
      .then(list => setPending(list))
      .catch(err => setLoadErr(err.message || 'Could not load draft examinations.'))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const selfApprove = async (id: number) => {
    setBusyId(id);
    const res = await selfApproveExam(id);
    setBusyId(null);
    if (!res.success) {
      alert(res.error || 'Could not approve this exam.');
      return;
    }
    setPending(p => p.filter(e => e.id !== id));
    load();
  };

  const submitToHeadAdmin = async (id: number) => {
    setBusyId(id);
    const res = await submitExamForApproval(id);
    setBusyId(null);
    if (!res.success) {
      alert(res.error);
      return;
    }
    setPending(list => list.filter(x => x.id !== id));
    load();
  };

  return (
    <div>
      <Card>
        <CardHead
          title="Faculty Approval Center"
          subtitle="Internal exams can be self approved. Final examinations should be submitted to the Head Administrator."
          action={<Badge cls="b-blue">{pending.length} Draft Exam{pending.length !== 1 ? 's' : ''}</Badge>}
          className="pb-4 border-b border-line"
        />

        {loading ? (
          <div className="text-center px-5 py-8 text-[13px] text-muted">Loading draft examinations…</div>
        ) : loadErr ? (
          <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-4 py-3 text-[13px] text-danger">
            {loadErr}
          </div>
        ) : pending.length === 0 ? (
          <div className="text-center px-5 py-8">
            <div className="w-10 h-10 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-2.5">
              <i className="ti ti-circle-check text-lg text-accent" aria-hidden="true" />
            </div>
            <div className="text-[13px] font-medium text-foreground">All caught up</div>
            <div className="text-xs text-muted mt-0.5">No draft examinations are available for review.</div>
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
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-[15px] text-foreground">{e.title}</div>
                    <div className="text-xs text-muted mt-1 leading-[1.6]">
                      Created by: <strong className="text-foreground font-semibold">{e.createdBy || 'Faculty'}</strong>
                      <span className="mx-1.5 text-line-strong">·</span>
                      Mode: <strong className="text-foreground font-semibold">{e.mode.toUpperCase()}</strong>
                      <span className="mx-1.5 text-line-strong">·</span>
                      Duration: <strong className="text-foreground font-semibold">{e.duration} min</strong>
                      <br />
                      Date: <strong className="text-foreground font-semibold">{formatDate(e.startTime || e.date)}</strong>
                      <span className="mx-1.5 text-line-strong">·</span>
                      Window: <strong className="text-foreground font-semibold">{formatTime(e.startTime)} – {formatTime(e.endTime)}</strong>
                    </div>

                    <div className="flex gap-1.5 mt-2.5 flex-wrap">
                      {e.isFinalExam && <Badge cls="b-red">Final Exam</Badge>}
                      {e.isFinalExam ? (
                        <Badge cls="b-red">Head Admin Approval Required</Badge>
                      ) : (
                        <Badge cls="b-green">Eligible for Self Approval</Badge>
                      )}
                      {e.webcamEnabled !== false && <Badge cls="b-green">Webcam Proctored</Badge>}
                      {e.randomizeQ && <Badge cls="b-blue">Random Questions</Badge>}
                      {e.randomizeOpts && <Badge cls="b-blue">Random Options</Badge>}
                      <Badge cls="b-yellow">Results: {e.showResult ? 'Visible' : 'Hidden'}</Badge>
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
                        <strong className="text-foreground">Instructions: </strong>{e.instructions}
                      </div>
                    )}

                    {/* Collapsible question preview */}
                    {(mcq > 0 || coding > 0 || sql > 0 || web > 0) && (
                      <div className="mt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setExpandedId(expandedId === e.id ? null : e.id)}
                        >
                          <i className={`ti ${expandedId === e.id ? 'ti-chevron-up' : 'ti-eye'}`} aria-hidden="true" />
                          {expandedId === e.id ? 'Hide Preview' : `Preview Questions (${mcq + coding + sql + web} total)`}
                        </Button>

                        {expandedId === e.id && (
                          <div className="mt-2.5 max-h-96 overflow-y-auto border border-line rounded-lg p-3 bg-surface-2">
                            {mcq > 0 && (
                              <div className="mb-3">
                                <div className="text-[11px] font-bold text-primary mb-1.5 uppercase tracking-wider">MCQ Questions ({mcq})</div>
                                {(e.mcqQ || []).map((q, i) => (
                                  <div key={i} className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs">
                                    <div className="font-semibold mb-1.5 text-foreground">Q{i + 1}. {q.q}</div>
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
                                <div className="text-[11px] font-bold text-accent mb-1.5 uppercase tracking-wider">Coding Questions ({coding})</div>
                                {(e.codingP || []).map((q, i) => (
                                  <div key={i} className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs">
                                    <div className="font-semibold text-foreground">P{i + 1}. {q.title || 'Coding Problem'}</div>
                                    {q.desc && <div className="text-[11px] text-muted mt-1">{q.desc}</div>}
                                  </div>
                                ))}
                              </div>
                            )}

                            {sql > 0 && (
                              <div className="mb-3">
                                <div className="text-[11px] font-bold text-warning mb-1.5 uppercase tracking-wider">SQL Questions ({sql})</div>
                                {(e.sqlP || []).map((q, i) => (
                                  <div key={i} className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs">
                                    <div className="font-semibold text-foreground">Q{i + 1}. {q.title || 'SQL Problem'}</div>
                                    {q.desc && <div className="text-[11px] text-muted mt-1">{q.desc}</div>}
                                  </div>
                                ))}
                              </div>
                            )}

                            {web > 0 && (
                              <div>
                                <div className="text-[11px] font-bold text-foreground mb-1.5 uppercase tracking-wider">Web Dev Questions ({web})</div>
                                {(e.webP || []).map((q, i) => (
                                  <div key={i} className="bg-surface rounded-lg px-3 py-2 mb-1.5 border border-line text-xs">
                                    <div className="font-semibold text-foreground">P{i + 1}. {q.title || 'Web Dev Problem'}</div>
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

                  <div className="flex flex-col gap-2 shrink-0 lg:min-w-52">
                    {e.status === 'rejected' && (
                      <div className="rounded-lg border border-[rgba(185,28,28,0.25)] bg-[rgba(185,28,28,0.06)] p-3 text-danger text-xs">
                        <strong>Rejected by Head Admin</strong>
                        {e.rejectReason && (
                          <div className="mt-1">
                            <strong>Reason:</strong> {e.rejectReason}
                          </div>
                        )}
                      </div>
                    )}
                    {!e.isFinalExam && (
                      <Button
                        size="sm"
                        variant="success"
                        fullWidth
                        disabled={busyId === e.id}
                        onClick={() => selfApprove(e.id)}
                      >
                        <i className="ti ti-check" aria-hidden="true" />
                        {busyId === e.id ? 'Approving…' : 'Self Approve'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      fullWidth
                      disabled={busyId === e.id}
                      onClick={() => submitToHeadAdmin(e.id)}
                    >
                      <i className="ti ti-send" aria-hidden="true" />
                      {busyId === e.id
                        ? 'Submitting…'
                        : e.isFinalExam
                          ? 'Submit to Head Admin'
                          : 'Request Head Admin Review'}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}
