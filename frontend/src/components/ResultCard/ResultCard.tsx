import React from 'react';
import { Badge } from '../Badge/Badge';
import { Button, Card } from '../ui';

export interface ResultCardData {
  examTitle: string;
  date: string;
  time: string;
  mode: string;
  showResult?: boolean;
  pct: number;
  grade: string;
  pass: boolean;
  mcqScore?: number; mcqTotal?: number;
  codeScore?: number; codeTotal?: number;
  sqlScore?: number; sqlTotal?: number;
  webScore?: number; webTotal?: number;
}

export interface ResultCardProps {
  r: ResultCardData;
  onView?: (r: ResultCardData) => void;
}

export default function ResultCard({ r, onView }: ResultCardProps) {
  const hidden = r.showResult === false;
  const pctColor = r.pct >= 80 ? 'text-accent' : r.pct >= 60 ? 'text-primary' : 'text-danger';
  return (
    <Card>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div>
          <div className="font-display text-[15px] font-bold text-foreground">{r.examTitle}</div>
          <div className="text-xs text-muted mt-0.5">
            {r.date} · {r.time} · {r.mode.toUpperCase()}
          </div>
        </div>
        {!hidden && (
          <div className="flex items-center gap-3">
            <div className="sm:text-right">
              <div className={`font-display text-[22px] font-extrabold leading-none ${pctColor}`}>{r.pct}%</div>
              <div className="text-[10.5px] text-muted mt-0.5">
                Grade: <strong className="text-foreground">{r.grade}</strong>
              </div>
            </div>
            <Badge cls={r.pass ? 'b-green' : 'b-red'}>{r.pass ? 'PASS' : 'FAIL'}</Badge>
          </div>
        )}
      </div>
      {!hidden && (
        <div className="flex gap-1.5 flex-wrap mb-3">
          {!!r.mcqTotal && <Badge cls="b-blue">{r.mcqScore}/{r.mcqTotal} MCQ</Badge>}
          {!!r.codeTotal && <Badge cls="b-green">{r.codeScore}/{r.codeTotal} Coding</Badge>}
          {!!r.sqlTotal && <Badge cls="b-yellow">{r.sqlScore}/{r.sqlTotal} SQL</Badge>}
          {!!r.webTotal && <Badge cls="b-purple">{r.webScore}/{r.webTotal} Web Dev</Badge>}
        </div>
      )}
      {hidden ? (
        <div className="text-xs text-muted bg-surface-2 border border-line rounded-lg px-3 py-2">
          Results not yet released by your instructor.
        </div>
      ) : (
        <Button size="sm" variant="primary" onClick={() => onView?.(r)}>
          View Detailed Results →
        </Button>
      )}
    </Card>
  );
}
