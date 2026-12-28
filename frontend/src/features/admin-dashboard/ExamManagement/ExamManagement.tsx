import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card } from '../../../components/ui';
import { checkAccess } from '../../../utils/helpers';
import { approveExam, closeExam, openExam, toggleExamResult, deleteExam } from '../../../services/examService';
import { fetchExamResults } from '../../../services/resultService';
import type { Exam, ExamResultSummary, ApiResult } from '../../../types';

type FilterId = 'all' | 'active' | 'pending_approval' | 'draft' | 'rejected' | 'closed';

export default function ExamManagement() {
  const { state, dispatch } = useAuth();
  const { exams } = state;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [resultsByExamId, setResultsByExamId] = useState<Record<number, ExamResultSummary[]>>({});

  useEffect(() => {
    let cancelled = false;
    if (exams.length === 0) { setResultsByExamId({}); return; }
    Promise.all(exams.map(e => fetchExamResults(e.id).then(rs => [e.id, rs] as const).catch(() => [e.id, [] as ExamResultSummary[]] as const)))
      .then(pairs => { if (!cancelled) setResultsByExamId(Object.fromEntries(pairs)); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams.length]);

  const filtered = exams.filter(e => {
    const matchSearch = e.title.toLowerCase().includes(search.toLowerCase()) || (e.createdBy || '').toLowerCase().includes(search.toLowerCase());
    const matchFilter = filter === 'all' || e.status === filter;
    return matchSearch && matchFilter;
  });

  const FILTERS: Array<{ id: FilterId; label: string; count: number }> = [
    { id: 'all', label: 'All', count: exams.length },
    { id: 'active', label: 'Active', count: exams.filter(e => e.status === 'active').length },
    { id: 'pending_approval', label: 'Pending', count: exams.filter(e => e.status === 'pending_approval').length },
    { id: 'draft', label: 'Draft', count: exams.filter(e => e.status === 'draft').length },
    { id: 'rejected', label: 'Rejected', count: exams.filter(e => e.status === 'rejected').length },
    { id: 'closed', label: 'Closed', count: exams.filter(e => e.status === 'closed').length },
  ];

  const runAction = async (id: number, fn: (id: number) => Promise<ApiResult<{ exam: Exam }>>) => {
    setBusyId(id);
    const res = await fn(id);
    setBusyId(null);
    if (!res.success) { alert(res.error || 'That action failed.'); return; }
    dispatch({ type: 'SET', payload: { exams: exams.map(e => e.id === id ? res.exam : e) } });
  };

  const doDelete = async () => {
    if (deleteId === null) return;
    setBusyId(deleteId);
    const res = await deleteExam(deleteId);
    setBusyId(null);
    if (!res.success) { alert(res.error || 'Could not delete exam.'); return; }
    dispatch({ type: 'SET', payload: { exams: exams.filter(e => e.id !== deleteId) } });
    setDeleteId(null);
  };

  return (
    <div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <div className="font-display text-[15px] font-bold text-foreground">Exam Management</div>
            <div className="text-[11.5px] text-muted mt-0.5">View, control, and oversee all exams across all faculty</div>
          </div>
          <div className="flex items-center gap-2 bg-surface-2 border border-line-strong rounded-lg px-3 py-1.5 w-full sm:w-64 transition-colors focus-within:border-primary focus-within:bg-surface">
            <i className="ti ti-search text-faint text-sm" aria-hidden="true" />
            <input
              className="bg-transparent border-none outline-none text-foreground text-[13px] flex-1 font-sans placeholder:text-faint"
              placeholder="Search exams or faculty…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Filter tabs */}
        <div className="flex flex-wrap gap-1 bg-surface-2 border border-line p-1 rounded-lg w-fit mb-4">
          {FILTERS.map(f => (
            <button
              key={f.id}
              className={`px-3 py-1.5 border-none rounded-md cursor-pointer font-sans text-[12px] font-semibold transition-colors ${
                filter === f.id ? 'bg-primary text-white' : 'bg-transparent text-muted hover:text-foreground'
              }`}
              onClick={() => setFilter(f.id)}
            >
              {f.label} ({f.count})
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="text-center py-8 text-[13px] text-muted">No exams match this filter.</div>
        ) : (
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Title</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Faculty</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Mode</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Duration</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Questions</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Submissions</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Result</th>
                  <th className="px-3.5 py-2.5 text-center text-[11px] font-bold text-muted tracking-[.4px] uppercase">Status</th>
                  <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(e => {
                  const a = checkAccess(e);
                  const closed = e.status === 'closed';
                  const totalQ = (e.mcqQ || []).length + (e.codingP || []).length + (e.sqlP || []).length + (e.webP || []).length;
                  const examResults = resultsByExamId[e.id] || [];
                  const submissions = examResults.length;
                  const rowBusy = busyId === e.id;
                  return (
                    <tr key={e.id} className="hover:bg-surface-2 transition-colors">
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground font-semibold max-w-52">
                        <span>{e.title}</span>
                        {e.isFinalExam && <Badge cls="b-red" className="ml-1.5">Final</Badge>}
                      </td>
                      <td className="px-3.5 py-2.5 text-[12px] border-t border-line text-muted">{e.createdBy || '—'}</td>
                      <td className="px-3.5 py-2.5 border-t border-line"><Badge cls="b-purple">{e.mode.toUpperCase()}</Badge></td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">{e.duration} min</td>
                      <td className="px-3.5 py-2.5 text-[12px] border-t border-line text-foreground whitespace-nowrap">{totalQ} Qs</td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                        <span className="font-bold">{submissions}</span>
                        {submissions > 0 && (
                          <span className="text-[11px] text-muted ml-1">({examResults.filter(r => r.pass).length} pass)</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 border-t border-line">
                        <Badge cls={e.showResult !== false ? 'b-green' : 'b-yellow'}>
                          {e.showResult !== false ? 'Visible' : 'Hidden'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 border-t border-line text-center">
                        <div className="flex flex-col items-center gap-1">
                          {(e.status === 'active' || e.status === 'closed') && (
                            e.reviewedById === e.createdById
                              ? <Badge cls="b-purple">Self Approved</Badge>
                              : <Badge cls="b-green">Approved</Badge>
                          )}
                          {e.status === 'pending_approval' && <Badge cls="b-yellow">Pending</Badge>}
                          {e.status === 'rejected' && <Badge cls="b-red">Rejected</Badge>}
                          {e.status === 'draft' && <Badge cls="b-blue">Draft</Badge>}
                          {e.status === 'active' && (a.ok ? <Badge cls="b-green">Live</Badge> : a.status === 'upcoming' ? <Badge cls="b-blue">Soon</Badge> : <Badge cls="b-yellow">Expired</Badge>)}
                          {closed && <Badge cls="b-red">Closed</Badge>}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 border-t border-line">
                        <div className="flex gap-1.5 flex-wrap">
                          {e.status === 'pending_approval' && (
                            <Button variant="success" size="sm" disabled={rowBusy} title="Approve" onClick={() => runAction(e.id, approveExam)}>✓</Button>
                          )}
                          {e.status === 'active' && (
                            <Button variant="warning" size="sm" disabled={rowBusy} title="Close exam" onClick={() => runAction(e.id, closeExam)}>Close</Button>
                          )}
                          {closed && (
                            <Button variant="success" size="sm" disabled={rowBusy} title="Reopen exam" onClick={() => runAction(e.id, openExam)}>Reopen</Button>
                          )}
                          <Button
                            variant={e.showResult !== false ? 'secondary' : 'primary'}
                            size="sm"
                            disabled={rowBusy}
                            title={e.showResult !== false ? 'Hide results from students' : 'Release results to students'}
                            onClick={() => runAction(e.id, toggleExamResult)}
                          >
                            {e.showResult !== false ? 'Hide' : 'Release'}
                          </Button>
                          <Button variant="danger" size="sm" disabled={rowBusy} title="Delete exam" onClick={() => setDeleteId(e.id)}>
                            <i className="ti ti-trash" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {deleteId && (
        <div className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-500 flex items-center justify-center p-4">
          <div className="bg-surface border border-line-strong rounded-xl p-6 max-h-[88vh] overflow-y-auto shadow-card-xl w-full max-w-sm text-center">
            <div className="w-11 h-11 rounded-full bg-[rgba(185,28,28,0.1)] text-danger flex items-center justify-center text-xl mx-auto mb-3">
              <i className="ti ti-alert-triangle" aria-hidden="true" />
            </div>
            <div className="font-display text-[16px] font-bold text-foreground mb-2">Delete this exam?</div>
            <div className="text-[13px] text-muted mb-5">
              This will permanently remove the exam and all student submissions. This cannot be undone.
            </div>
            <div className="flex gap-2 justify-center">
              <Button variant="danger" disabled={busyId === deleteId} onClick={doDelete}>
                {busyId === deleteId ? 'Deleting…' : 'Yes, Delete'}
              </Button>
              <Button variant="secondary" onClick={() => setDeleteId(null)}>Cancel</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
