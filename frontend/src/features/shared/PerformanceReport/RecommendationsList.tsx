import React from 'react';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead } from '@/components/ui';
import type { PerformanceRecommendation, RecommendationPriority } from '../../../types';

const PRIORITY_BADGE: Record<RecommendationPriority, { cls: string; label: string }> = {
  HIGH: { cls: 'b-red', label: 'High priority' },
  MEDIUM: { cls: 'b-yellow', label: 'Medium priority' },
  LOW: { cls: 'b-green', label: 'Low priority' },
};

function formatSource(source: string): string {
  if (source === 'RULE_BASED') return 'Rule-based';
  return source;
}

export interface RecommendationsListProps {
  recommendations: PerformanceRecommendation[];
}

export default function RecommendationsList({ recommendations }: RecommendationsListProps) {
  return (
    <Card>
      <CardHead
        title="Personalized improvement suggestions"
        subtitle="Deterministic, rule-based guidance generated directly from your recorded examination metrics. These are not predictive AI outputs."
      />

      {recommendations.length === 0 ? (
        <div className="bg-surface-2 border border-line rounded-lg px-4 py-7 text-center text-[13px] text-muted">
          No recommendations are available yet because there is insufficient graded evidence.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {recommendations.map((rec, idx) => {
            const pMeta = PRIORITY_BADGE[rec.priority] ?? { cls: 'b-purple', label: rec.priority };
            return (
              <div
                key={`${rec.category}-${rec.target}-${idx}`}
                className="bg-surface-2 border border-line rounded-lg p-4 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge cls={pMeta.cls}>{pMeta.label}</Badge>
                    <Badge cls="b-purple">{rec.category}</Badge>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-primary-light text-primary">
                      {formatSource(rec.source)}
                    </span>
                  </div>
                  <span className="text-[11.5px] font-medium text-muted">{rec.target}</span>
                </div>

                <div className="text-[14px] font-semibold text-foreground">{rec.title}</div>
                <div className="text-[12px] text-muted">
                  <span className="font-semibold text-foreground">Evidence:</span> {rec.evidence}
                </div>
                <div className="text-[12.5px] text-foreground">
                  <span className="font-semibold">Suggested action:</span> {rec.action}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
