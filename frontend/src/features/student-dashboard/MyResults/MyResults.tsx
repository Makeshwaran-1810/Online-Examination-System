import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button } from '@/components/ui';
import { previewCertificateUrl, downloadCertificate } from '../../../services/certificateService';
import { fetchResultAnalysis } from '../../../services/resultService';
import { analyzeBySubject, getErrorMessage } from '../../../utils/helpers';
import type { ExamResultSummary, ResultAnalysis } from '../../../types';
import type { Action } from '../../../store/reducer';

const pctColor = (p: number) => (p >= 80 ? 'var(--ac3)' : p >= 60 ? 'var(--ac)' : 'var(--danger)');

function ScoreBar({ label, correct, total, color }: { label: string; correct: number; total: number; color: string }) {
  const pct = total ? Math.round((correct / total) * 100) : 0;
  return (
    <div className="mb-2.5">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-muted font-medium">{label}</span>
        <span className="font-bold text-foreground">
          {correct}/{total} <span className="text-muted font-normal">({pct}%)</span>
        </span>
      </div>
      <div className="bg-surface-2 rounded-full h-2 overflow-hidden">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

function ExamAnalysisPanel({
  r,
  analysis,
  loading,
  loadErr,
  dispatch,
}: {
  r: ExamResultSummary;
  analysis: ResultAnalysis | null;
  loading: boolean;
  loadErr: string;
  dispatch: React.Dispatch<Action>;
}) {
  const hidden = r.showResult === false;

  if (hidden) {
    return (
      <div className="py-6 text-center text-muted text-[13px]">
        <i className="ti ti-lock text-2xl text-muted block mb-1.5" aria-hidden="true" />
        Results not yet released by your instructor.
      </div>
    );
  }
  if (loading) return <div className="py-6 text-center text-muted text-[13px]">Loading analysis…</div>;
  if (loadErr) return <div className="py-6 text-center text-danger text-[13px]">{loadErr}</div>;
  if (!analysis) return null;

  const mcqReview = analysis.questionReview.filter(q => q.options && q.options.length > 0);

  return (
    <div className="pt-4">
      <div className="grid gap-2.5 mb-4 grid-cols-2 sm:grid-cols-4">
        <div className="bg-surface-2 rounded-lg px-3 py-2.5 text-center border border-line">
          <div className="font-display text-[20px] font-extrabold" style={{ color: pctColor(r.pct) }}>{r.pct}%</div>
          <div className="text-[10.5px] text-muted">Overall</div>
        </div>
        {analysis.subjects.map(s => (
          <div key={s.subject} className="bg-surface-2 rounded-lg px-3 py-2.5 text-center border border-line">
            <div className="font-display text-[20px] font-extrabold text-primary">{s.correct}/{s.total}</div>
            <div className="text-[10.5px] text-muted truncate">{s.subject}</div>
          </div>
        ))}
      </div>

      {analysis.subjects.map(s => (
        <ScoreBar key={s.subject} label={s.subject} correct={s.correct} total={s.total} color="var(--ac)" />
      ))}

      {r.submitReason === 'tabLimit' && (
        <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.22)] rounded-lg px-3 py-2 text-xs text-danger mb-2.5">
          Auto-submitted: tab switch limit ({r.tabCount} switches)
        </div>
      )}
      {r.submitReason === 'time' && (
        <div className="bg-[rgba(180,83,9,0.08)] border border-[rgba(180,83,9,0.25)] rounded-lg px-3 py-2 text-xs text-warning mb-2.5">
          Auto-submitted: time ran out
        </div>
      )}

      {r.isFinalExam && r.pass && r.certificateIssued && (
        <div className="mb-3 flex flex-wrap gap-2 items-center bg-[rgba(180,83,9,0.07)] border border-[rgba(180,83,9,0.25)] rounded-lg px-3.5 py-2.5">
          <span className="text-[12.5px] font-medium text-foreground flex-1 min-w-0">
            Certificate issued{r.certId ? ` (${r.certId})` : ''}
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={async () => {
              try {
                window.open(await previewCertificateUrl(r.id), '_blank');
              } catch (err) {
                alert(getErrorMessage(err, 'Could not load your certificate.'));
              }
            }}
          >
            <i className="ti ti-eye" aria-hidden="true" />
            View
          </Button>
          <Button variant="secondary" size="sm" onClick={() => downloadCertificate(r.id, r.studentName)}>
            <i className="ti ti-download" aria-hidden="true" />
            Download
          </Button>
        </div>
      )}
      {r.isFinalExam && r.pass && !r.certificateIssued && (
        <div className="bg-surface-2 border border-line rounded-lg px-3 py-2 mb-3 text-xs text-muted">
          You passed the Final Exam! Your certificate will appear here once the Head Admin issues it.
        </div>
      )}

      {mcqReview.length > 0 && (
        <div className="mt-2">
          <div className="text-[13px] font-bold mb-2.5 text-foreground">MCQ Review</div>
          {mcqReview.map(q => {
            const pass = q.status === 'correct';
            return (
              <div
                key={q.questionId}
                className={`p-3 rounded-lg mb-2 border ${
                  q.status === 'skipped'
                    ? 'border-line-strong bg-surface-2'
                    : pass
                      ? 'border-[rgba(15,118,110,0.3)] bg-[rgba(15,118,110,0.05)]'
                      : 'border-[rgba(185,28,28,0.22)] bg-[rgba(185,28,28,0.04)]'
                }`}
              >
                <div className="flex items-start gap-2 mb-2">
                  <i
                    className={`ti ${
                      pass ? 'ti-circle-check text-accent' : q.status === 'skipped' ? 'ti-square text-muted' : 'ti-circle-x text-danger'
                    } text-base mt-0.5 shrink-0`}
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold text-foreground">
                      Q{q.index + 1}: {q.questionText}
                    </div>
                    <div className="flex gap-1.5 mt-1">
                      <Badge cls="b-blue">{q.marks}m</Badge>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {q.options.map((o, oi) => {
                    const isCorrect = oi === q.correctIndex;
                    const isYours = oi === q.selectedIndex;
                    const both = isCorrect && isYours;
                    return (
                      <div
                        key={oi}
                        className={`text-foreground rounded-md px-2.5 py-1.5 text-xs flex items-center gap-1.5 border ${
                          both
                            ? 'bg-[rgba(15,118,110,0.12)] border-[rgba(15,118,110,0.35)]'
                            : isCorrect
                              ? 'bg-[rgba(15,118,110,0.07)] border-[rgba(15,118,110,0.28)]'
                              : isYours
                                ? 'bg-[rgba(185,28,28,0.08)] border-[rgba(185,28,28,0.28)]'
                                : 'bg-surface border-line'
                        }`}
                      >
                        <span
                          className={`w-4.5 h-4.5 rounded flex items-center justify-center text-[9.5px] font-extrabold shrink-0 ${
                            isCorrect ? 'bg-accent text-white' : isYours && !isCorrect ? 'bg-danger text-white' : 'bg-surface-3 text-muted'
                          }`}
                        >
                          {String.fromCharCode(65 + oi)}
                        </span>
                        <span className="flex-1">{o}</span>
                        {isCorrect && <span className="text-[10px] text-accent font-bold">✓</span>}
                        {isYours && !isCorrect && <span className="text-[10px] text-danger font-bold">✗</span>}
                      </div>
                    );
                  })}
                </div>
                {q.status === 'skipped' && <div className="text-[11px] text-muted mt-1.5 italic">Not attempted</div>}
              </div>
            );
          })}
        </div>
      )}

      <Button
        variant="primary"
        fullWidth
        size="sm"
        className="mt-3"
        onClick={() => dispatch({ type: 'SET', payload: { page: 'examanalysis', viewingResult: null, selectedResultId: r.id } })}
      >
        <i className="ti ti-chart-line" aria-hidden="true" />
        Open Full Analysis
      </Button>
    </div>
  );
}

function ExamResultRow({
  r,
  idx,
  expandedIdx,
  setExpandedIdx,
  analysisById,
  setAnalysisById,
  dispatch,
}: {
  r: ExamResultSummary;
  idx: number;
  expandedIdx: number | null;
  setExpandedIdx: (i: number | null) => void;
  analysisById: Record<number, { data: ResultAnalysis | null; loading: boolean; error: string }>;
  setAnalysisById: React.Dispatch<
    React.SetStateAction<Record<number, { data: ResultAnalysis | null; loading: boolean; error: string }>>
  >;
  dispatch: React.Dispatch<Action>;
}) {
  const hidden = r.showResult === false;
  const isOpen = expandedIdx === idx;
  const entry = analysisById[r.id];

  const toggle = () => {
    const next = isOpen ? null : idx;
    setExpandedIdx(next);
    if (next !== null && !hidden && !entry) {
      setAnalysisById(m => ({ ...m, [r.id]: { data: null, loading: true, error: '' } }));
      fetchResultAnalysis(r.id)
        .then(data => setAnalysisById(m => ({ ...m, [r.id]: { data, loading: false, error: '' } })))
        .catch(err =>
          setAnalysisById(m => ({ ...m, [r.id]: { data: null, loading: false, error: err.message || 'Could not load analysis.' } })),
        );
    }
  };

  return (
    <Card className="p-0 overflow-hidden mb-3">
      <button
        type="button"
        onClick={toggle}
        className="w-full bg-transparent border-none cursor-pointer px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-surface-2 transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="font-display text-sm font-bold text-foreground truncate">{r.examTitle}</div>
          <div className="text-[11px] text-muted mt-0.5">
            {r.date} · {r.time} · {r.mode.toUpperCase()}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {!hidden ? (
            <div className="text-right">
              <div className="font-display text-lg font-extrabold leading-none" style={{ color: pctColor(r.pct) }}>
                {r.pct}%
              </div>
              <div className="mt-1">
                <Badge cls={r.pass ? 'b-green' : 'b-red'}>{r.pass ? 'PASS' : 'FAIL'}</Badge>
              </div>
            </div>
          ) : (
            <Badge cls="b-yellow">Pending</Badge>
          )}
          <i
            className={`ti ti-chevron-down text-muted transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-line px-4 sm:px-5 pb-4">
          <ExamAnalysisPanel
            r={r}
            analysis={entry?.data ?? null}
            loading={!!entry?.loading}
            loadErr={entry?.error || ''}
            dispatch={dispatch}
          />
        </div>
      )}
    </Card>
  );
}

export default function MyResults() {
  const { state, dispatch } = useAuth();
  const { examHistory } = state;
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [analysisById, setAnalysisById] = useState<
    Record<number, { data: ResultAnalysis | null; loading: boolean; error: string }>
  >({});

  if (!examHistory.length) {
    return (
      <Card>
        <div className="text-center px-5 py-12 text-muted">
          <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-clipboard-data text-2xl text-primary" aria-hidden="true" />
          </div>
          <div className="font-display text-[16px] font-bold text-foreground mb-1">No Results Yet</div>
          <div className="text-[13px]">Complete an exam to see your results here.</div>
        </div>
      </Card>
    );
  }

  const subjectBreakdown = analyzeBySubject(examHistory);
  const filtered = examHistory
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !search || r.examTitle?.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      {subjectBreakdown.length > 0 && (
        <Card>
          <CardHead title="Strengths & Areas to Improve" subtitle="Based on your MCQ performance across attempted exams" />
          {subjectBreakdown.map(s => (
            <div key={s.subj} className="mb-2.5">
              <div className="flex justify-between text-[12.5px] mb-1">
                <span className="font-medium text-foreground">{s.subj}</span>
                <span
                  className={`font-bold ${
                    s.level === 'strong' ? 'text-accent' : s.level === 'weak' ? 'text-danger' : 'text-warning'
                  }`}
                >
                  {s.correct}/{s.total} ({s.pct}%)
                </span>
              </div>
              <div className="h-2 bg-surface-2 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${s.pct}%`,
                    background:
                      s.level === 'strong' ? 'var(--ac3)' : s.level === 'weak' ? 'var(--danger)' : 'var(--warn)',
                  }}
                />
              </div>
            </div>
          ))}
          <div className="text-[11px] text-muted mt-2">
            Strong (75%+) · Developing (50–74%) · Needs work (below 50%)
          </div>
        </Card>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3 gap-2.5">
        <div className="font-display text-[15px] font-bold text-foreground">My Exam History</div>
        <div className="flex items-center gap-2 bg-surface border border-line-strong rounded-lg px-3 py-1.5 w-full sm:w-56 focus-within:border-primary">
          <i className="ti ti-search text-faint text-sm" aria-hidden="true" />
          <input
            type="text"
            placeholder="Search exams…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="bg-transparent border-none outline-none text-foreground text-xs flex-1 font-sans placeholder:text-faint min-w-0"
          />
        </div>
      </div>

      {filtered.length === 0 && (
        <Card>
          <div className="text-center py-6 text-[13px] text-muted">No exams match &ldquo;{search}&rdquo;</div>
        </Card>
      )}

      {filtered.map(({ r, i }) => (
        <ExamResultRow
          key={r.id || i}
          r={r}
          idx={i}
          expandedIdx={expandedIdx}
          setExpandedIdx={setExpandedIdx}
          analysisById={analysisById}
          setAnalysisById={setAnalysisById}
          dispatch={dispatch}
        />
      ))}
    </div>
  );
}
