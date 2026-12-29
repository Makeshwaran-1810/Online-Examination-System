import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Spinner, Textarea } from '@/components/ui';
import {
  PLAGIARISM_DISCLAIMER,
  parseMatchRanges,
  submitPlagiarismReview,
} from '../../../services/plagiarismService';
import { getErrorMessage } from '../../../utils/helpers';
import type {
  PlagiarismComparisonDetail,
  PlagiarismComparisonRow,
  PlagiarismMatchRange,
  PlagiarismReviewDecision,
  PlagiarismReviewStatus,
  PlagiarismSeverity,
} from '../../../types';

const SEVERITY_BADGE: Record<PlagiarismSeverity, { cls: string; label: string }> = {
  HIGH: { cls: 'b-red', label: 'High' },
  MODERATE: { cls: 'b-yellow', label: 'Moderate' },
  LOW: { cls: 'b-green', label: 'Low' },
};

const REVIEW_BADGE: Record<PlagiarismReviewStatus, { cls: string; label: string }> = {
  UNREVIEWED: { cls: 'b-purple', label: 'Pending review' },
  CONFIRMED_PLAGIARISM: { cls: 'b-red', label: 'Confirmed plagiarism' },
  FALSE_POSITIVE: { cls: 'b-green', label: 'False positive' },
  NEEDS_DISCUSSION: { cls: 'b-yellow', label: 'Needs discussion' },
};

const REVIEW_DECISIONS: Array<{ value: PlagiarismReviewDecision; label: string }> = [
  { value: 'CONFIRMED_PLAGIARISM', label: 'Confirmed plagiarism' },
  { value: 'FALSE_POSITIVE', label: 'False positive' },
  { value: 'NEEDS_DISCUSSION', label: 'Needs discussion' },
];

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

function buildLineHighlightMap(
  ranges: PlagiarismMatchRange[],
  side: 'A' | 'B',
): Map<number, number> {
  const map = new Map<number, number>();
  ranges.forEach((r, idx) => {
    const start = side === 'A' ? r.startLineA : r.startLineB;
    const end = side === 'A' ? r.endLineA : r.endLineB;
    for (let line = start; line <= end; line++) {
      if (!map.has(line)) map.set(line, idx);
    }
  });
  return map;
}

interface CodePaneProps {
  title: string;
  subtitle: string;
  code: string | null;
  highlightMap: Map<number, number>;
  activeMatchIdx: number | null;
  side: 'A' | 'B';
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

function CodePane({
  title,
  subtitle,
  code,
  highlightMap,
  activeMatchIdx,
  side,
  scrollContainerRef,
}: CodePaneProps) {
  const lines = useMemo(() => (code ?? '').replace(/\r\n/g, '\n').split('\n'), [code]);

  return (
    <div className="border border-line rounded-lg bg-surface flex flex-col min-w-0 overflow-hidden">
      <div className="px-3.5 py-2.5 bg-surface-2 border-b border-line flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-foreground truncate">{title}</div>
          <div className="text-[11px] text-muted truncate">{subtitle}</div>
        </div>
        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-primary-light text-primary shrink-0">
          Student {side}
        </span>
      </div>

      {!code || code.length === 0 ? (
        <div className="p-6 text-[12.5px] text-muted text-center">Source code unavailable.</div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="overflow-auto max-h-[420px] font-mono text-[12px] leading-[1.6] bg-surface"
        >
          <table className="w-full border-collapse table-fixed min-w-[420px]">
            <tbody>
              {lines.map((lineText, index) => {
                const lineNo = index + 1;
                const matchIdx = highlightMap.get(lineNo);
                const isMatched = matchIdx !== undefined;
                const isActive = isMatched && matchIdx === activeMatchIdx;
                return (
                  <tr
                    key={lineNo}
                    data-line={lineNo}
                    className={
                      isActive
                        ? 'bg-[#E9C9D5] text-foreground'
                        : isMatched
                          ? 'bg-primary-light text-foreground'
                          : 'text-foreground'
                    }
                  >
                    <td
                      className={[
                        'w-12 px-2.5 py-0.5 text-right select-none tabular-nums text-[11px] border-r align-top',
                        isActive
                          ? 'border-primary text-primary font-bold bg-[#E0B7C6]'
                          : isMatched
                            ? 'border-primary/40 text-primary font-semibold bg-primary-light'
                            : 'border-line text-faint bg-surface-2',
                      ].join(' ')}
                    >
                      {lineNo}
                    </td>
                    <td className="px-3 py-0.5 whitespace-pre font-mono align-top">
                      {lineText.length > 0 ? lineText : ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export interface CodeDiffViewerProps {
  detail: PlagiarismComparisonDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onReviewed: (updated: PlagiarismComparisonRow) => Promise<void> | void;
}

export default function CodeDiffViewer({
  detail,
  loading,
  error,
  onClose,
  onReviewed,
}: CodeDiffViewerProps) {
  const [activeMatchIdx, setActiveMatchIdx] = useState<number | null>(null);
  const [decision, setDecision] = useState<PlagiarismReviewDecision>('NEEDS_DISCUSSION');
  const [reviewNote, setReviewNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const paneARef = useRef<HTMLDivElement | null>(null);
  const paneBRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveMatchIdx(null);
    setSaveMessage(null);
    if (!detail) return;
    if (
      detail.reviewStatus === 'CONFIRMED_PLAGIARISM' ||
      detail.reviewStatus === 'FALSE_POSITIVE' ||
      detail.reviewStatus === 'NEEDS_DISCUSSION'
    ) {
      setDecision(detail.reviewStatus);
    } else {
      setDecision('NEEDS_DISCUSSION');
    }
    setReviewNote(detail.reviewNote ?? '');
  }, [detail]);

  const matchRanges = useMemo(() => parseMatchRanges(detail?.matchesJson), [detail?.matchesJson]);
  const highlightA = useMemo(() => buildLineHighlightMap(matchRanges, 'A'), [matchRanges]);
  const highlightB = useMemo(() => buildLineHighlightMap(matchRanges, 'B'), [matchRanges]);

  const scrollToMatch = (idx: number, range: PlagiarismMatchRange) => {
    setActiveMatchIdx(idx);
    const scrollLine = (container: HTMLDivElement | null, lineNo: number) => {
      if (!container) return;
      const row = container.querySelector<HTMLElement>(`tr[data-line="${lineNo}"]`);
      if (row) {
        container.scrollTo({ top: Math.max(0, row.offsetTop - 40), behavior: 'smooth' });
      }
    };
    scrollLine(paneARef.current, range.startLineA);
    scrollLine(paneBRef.current, range.startLineB);
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || saving) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      const updated = await submitPlagiarismReview(detail.id, {
        reviewStatus: decision,
        reviewNote: reviewNote.trim() ? reviewNote.trim() : null,
      });
      await onReviewed(updated);
      setSaveMessage({ type: 'ok', text: 'Review decision saved successfully.' });
    } catch (err) {
      setSaveMessage({
        type: 'err',
        text: getErrorMessage(err, 'Could not save review decision. Please try again.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 flex-wrap border-b border-line pb-3">
        <div>
          <h2 className="font-display text-[18px] font-semibold text-foreground m-0">
            Code Comparison Details
          </h2>
          {detail && (
            <div className="text-[12px] text-muted mt-1">
              {detail.questionTitle || `Question #${detail.questionId}`} ·{' '}
              <span className="uppercase font-medium">{detail.language}</span>
              {detail.examTitle ? ` · ${detail.examTitle}` : ''}
            </div>
          )}
        </div>
        <Button variant="secondary" size="sm" onClick={onClose}>
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back to comparisons
        </Button>
      </div>

      <div className="rounded-lg bg-primary-light border border-primary/20 px-3.5 py-2.5 text-[12px] text-foreground flex items-start gap-2">
        <i className="ti ti-info-circle text-primary text-[15px] shrink-0 mt-0.5" aria-hidden="true" />
        <span>{PLAGIARISM_DISCLAIMER}</span>
      </div>

      {loading && (
        <div className="py-12 flex items-center justify-center gap-2.5 text-[13px] text-muted">
          <Spinner size={18} />
          Loading comparison details…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-lg border border-danger/25 bg-[rgba(185,28,28,0.06)] px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      )}

      {!loading && !error && detail && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium">Average similarity</div>
              <div className="text-[20px] font-bold text-primary tabular-nums mt-0.5">
                {detail.avgSimilarity.toFixed(1)}%
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                Max {detail.maxSimilarity.toFixed(1)}% · Min {detail.minSimilarity.toFixed(1)}%
              </div>
            </div>
            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium">Matched tokens</div>
              <div className="text-[20px] font-bold text-foreground tabular-nums mt-0.5">
                {detail.matchedTokens}
              </div>
              <div className="text-[10.5px] text-muted">
                {matchRanges.length} highlighted block{matchRanges.length === 1 ? '' : 's'}
              </div>
            </div>
            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium mb-1">Severity</div>
              <Badge cls={SEVERITY_BADGE[detail.severity].cls}>
                {SEVERITY_BADGE[detail.severity].label}
              </Badge>
            </div>
            <div className="bg-surface-2 border border-line rounded-lg p-3">
              <div className="text-[11px] text-muted font-medium mb-1">Review status</div>
              <Badge cls={REVIEW_BADGE[detail.reviewStatus].cls}>
                {REVIEW_BADGE[detail.reviewStatus].label}
              </Badge>
            </div>
          </div>

          {matchRanges.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <div className="text-[11.5px] font-semibold text-muted">
                Matched blocks (select to jump in both panes):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {matchRanges.map((r, idx) => (
                  <button
                    key={`${r.startLineA}-${r.startLineB}-${idx}`}
                    type="button"
                    onClick={() => scrollToMatch(idx, r)}
                    className={[
                      'px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer tabular-nums transition-colors',
                      activeMatchIdx === idx
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface-2 text-foreground border-line hover:bg-primary-light hover:border-primary/40',
                    ].join(' ')}
                  >
                    Block {idx + 1}: A:{r.startLineA}–{r.endLineA} ↔ B:{r.startLineB}–{r.endLineB}
                    {r.tokenLength > 0 ? ` (${r.tokenLength} tok)` : ''}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-[12px] text-muted">
              No line-range highlight metadata is available for this pair; both source files are shown with line numbers below.
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <CodePane
              title={detail.studentAName || `Student #${detail.studentAId}`}
              subtitle={`Submission #${detail.submissionAId} · ${formatDateTime(detail.submittedAtA)}${
                detail.scoreObtainedA != null ? ` · Score: ${detail.scoreObtainedA}` : ''
              }${detail.statusA ? ` · ${detail.statusA}` : ''}`}
              code={detail.sourceCodeA}
              highlightMap={highlightA}
              activeMatchIdx={activeMatchIdx}
              side="A"
              scrollContainerRef={paneARef}
            />
            <CodePane
              title={detail.studentBName || `Student #${detail.studentBId}`}
              subtitle={`Submission #${detail.submissionBId} · ${formatDateTime(detail.submittedAtB)}${
                detail.scoreObtainedB != null ? ` · Score: ${detail.scoreObtainedB}` : ''
              }${detail.statusB ? ` · ${detail.statusB}` : ''}`}
              code={detail.sourceCodeB}
              highlightMap={highlightB}
              activeMatchIdx={activeMatchIdx}
              side="B"
              scrollContainerRef={paneBRef}
            />
          </div>

          <form
            onSubmit={handleSaveReview}
            className="border border-line rounded-lg bg-surface-2 p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-foreground m-0">
                  Human Review Decision
                </h3>
                <div className="text-[11.5px] text-muted mt-0.5">
                  Record an advisory review decision. Examination marks are never changed automatically.
                </div>
              </div>
              {detail.reviewedByName && (
                <div className="text-[11.5px] text-muted">
                  Last reviewed by <span className="font-semibold text-foreground">{detail.reviewedByName}</span>
                  {detail.reviewedAt ? ` · ${formatDateTime(detail.reviewedAt)}` : ''}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {REVIEW_DECISIONS.map(opt => {
                const selected = decision === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDecision(opt.value)}
                    className={[
                      'px-3 py-1.5 rounded-md text-[12.5px] font-semibold border cursor-pointer transition-colors',
                      selected
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-foreground border-line hover:border-primary/50 hover:bg-primary-light',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div>
              <label htmlFor="plagiarism-review-note" className="block text-[12px] font-medium text-muted mb-1">
                Review note (optional)
              </label>
              <Textarea
                id="plagiarism-review-note"
                value={reviewNote}
                onChange={e => setReviewNote(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Add rationale, observations from oral check, or context for this decision..."
              />
            </div>

            {saveMessage && (
              <div
                className={[
                  'text-[12.5px] px-3 py-2 rounded-md border',
                  saveMessage.type === 'ok'
                    ? 'bg-[rgba(15,118,110,0.08)] border-[rgba(15,118,110,0.28)] text-accent'
                    : 'bg-[rgba(185,28,28,0.06)] border-danger/25 text-danger',
                ].join(' ')}
              >
                {saveMessage.text}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button variant="primary" size="sm" type="submit" disabled={saving}>
                {saving ? <Spinner size={14} /> : <i className="ti ti-check" aria-hidden="true" />}
                {saving ? 'Saving…' : 'Save Review Decision'}
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
