import React from 'react';
import { DiffBadge, Badge } from '../Badge/Badge';
import { Button } from '../ui';
import type { MCQQuestion } from '../../types';

export interface QuestionCardProps {
  q: MCQQuestion;
  index: number;
  total: number;
  selectedAnswer?: number;
  isReviewed?: boolean;
  onAnswer: (qid: number, idx: number) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToggleReview: (qid: number) => void;
}

export default function QuestionCard({
  q,
  index,
  total,
  selectedAnswer,
  isReviewed,
  onAnswer,
  onPrev,
  onNext,
  onToggleReview,
}: QuestionCardProps) {
  return (
    <div className="flex-1 p-4 sm:p-6 overflow-y-auto">
      <div className="h-1.5 bg-surface-3 rounded-full overflow-hidden max-w-190 mx-auto mb-4">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${(index / total) * 100}%` }}
        />
      </div>
      <div className="bg-surface border border-line rounded-xl p-5 sm:p-6 max-w-190 mx-auto shadow-card">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className="text-[11px] text-muted font-semibold uppercase tracking-[0.8px]">
            Q {index + 1}/{total}
          </span>
          {isReviewed && <Badge cls="b-yellow">Marked</Badge>}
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
            const selected = selectedAnswer === i;
            return (
              <div
                key={i}
                className={`flex items-center gap-3 p-3 px-3.5 border rounded-lg cursor-pointer transition-colors mb-2.5 ${
                  selected
                    ? 'border-primary bg-primary-light'
                    : 'bg-surface-2 border-line-strong hover:border-primary hover:bg-surface'
                }`}
                onClick={() => onAnswer(q.id, i)}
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
          <Button size="sm" variant="secondary" disabled={index === 0} onClick={onPrev}>
            ← Prev
          </Button>
          <Button size="sm" variant="warning" onClick={() => onToggleReview(q.id)}>
            <i className="ti ti-flag text-[13px]" aria-hidden="true" />
            {isReviewed ? 'Marked for Review' : 'Mark for Review'}
          </Button>
          <Button size="sm" variant="primary" disabled={index === total - 1} onClick={onNext}>
            Next →
          </Button>
        </div>
      </div>
    </div>
  );
}
