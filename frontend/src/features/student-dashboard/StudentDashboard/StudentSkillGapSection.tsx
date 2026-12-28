import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button, Skeleton } from '@/components/ui';
import { fetchMySkillGap } from '../../../services/skillGapService';
import { getErrorMessage } from '../../../utils/helpers';
import type { StudentSkillReport, TopicSkill, SkillLevel, SkillTrend } from '../../../types';

const LEVEL_COLOR: Record<SkillLevel, string> = {
  Strong: 'var(--ac3)',
  Developing: 'var(--warn)',
  'Needs Improvement': 'var(--danger)',
};

const LEVEL_BADGE: Record<SkillLevel, string> = {
  Strong: 'b-green',
  Developing: 'b-yellow',
  'Needs Improvement': 'b-red',
};

const TREND_META: Record<SkillTrend, { label: string; cls: string }> = {
  IMPROVING: { label: '↗ Improving', cls: 'b-green' },
  DECLINING: { label: '↘ Declining', cls: 'b-red' },
  STABLE: { label: '→ Stable', cls: 'b-blue' },
  INSUFFICIENT_DATA: { label: '', cls: '' },
};

function AccuracyRing({ pct, size = 104, stroke = 10 }: { pct: number; size?: number; stroke?: number }) {
  const clamped = Math.min(Math.max(pct, 0), 100);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);
  const color = clamped >= 75 ? 'var(--ac3)' : clamped >= 50 ? 'var(--warn)' : 'var(--danger)';

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-label={`Overall skill accuracy ${clamped}%`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--s2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-[stroke-dashoffset] duration-700 ease-in-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[20px] font-extrabold leading-none" style={{ color }}>
          {clamped}%
        </span>
        <span className="text-[10px] text-muted mt-0.5">Accuracy</span>
      </div>
    </div>
  );
}

function ProgressBar({ pct, level }: { pct: number; level: SkillLevel }) {
  const clamped = Math.min(Math.max(pct, 0), 100);
  return (
    <div className="h-2 bg-surface-2 rounded-full overflow-hidden">
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-in-out"
        style={{ width: `${clamped}%`, background: LEVEL_COLOR[level] }}
      />
    </div>
  );
}

function TopicBucket({
  title,
  icon,
  badgeCls,
  emptyText,
  topics,
}: {
  title: string;
  icon: string;
  badgeCls: string;
  emptyText: string;
  topics: TopicSkill[];
}) {
  return (
    <div className="bg-surface-2 border border-line rounded-xl p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-[13px] font-bold text-foreground">
          {icon} {title}
        </span>
        <Badge cls={badgeCls}>{topics.length}</Badge>
      </div>
      {topics.length === 0 ? (
        <div className="text-[12px] text-muted">{emptyText}</div>
      ) : (
        <div className="flex flex-col gap-2">
          {topics.map(t => (
            <div key={t.topic} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-foreground truncate" title={t.topic}>{t.topic}</span>
                <span className="font-bold shrink-0" style={{ color: LEVEL_COLOR[t.level] }}>
                  {t.accuracyPct}%
                </span>
              </div>
              <ProgressBar pct={t.accuracyPct} level={t.level} />
              <div className="text-[10.5px] text-muted">
                {t.earnedMarks}/{t.maxMarks} marks · {t.questionsAttempted} Q{t.questionsAttempted !== 1 ? 's' : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Deterministic recommendations derived strictly from backend skill metrics (no AI). */
function buildRecommendations(report: StudentSkillReport): string[] {
  const recs: string[] = [];

  report.needsImprovementTopics.slice(0, 3).forEach(t => {
    const weakestDiff = [...(t.difficulties || [])]
      .filter(d => d.maxMarks > 0 && d.accuracyPct < 50)
      .sort((a, b) => a.accuracyPct - b.accuracyPct)[0];
    const diffHint = weakestDiff ? ` (especially ${weakestDiff.difficulty} questions at ${weakestDiff.accuracyPct}%)` : '';
    recs.push(
      `Prioritize revising ${t.topic}: currently ${t.accuracyPct}% (${t.earnedMarks}/${t.maxMarks} marks)${diffHint}.`,
    );
  });

  report.topics
    .filter(t => t.trend === 'DECLINING')
    .slice(0, 2)
    .forEach(t => {
      recs.push(`${t.topic} shows a declining trend across recent attempts — review mistakes from your latest exam.`);
    });

  if (report.needsImprovementTopics.length === 0 && report.developingTopics.length > 0) {
    const topDev = report.developingTopics[0];
    recs.push(
      `Push ${topDev.topic} from Developing (${topDev.accuracyPct}%) to Strong (75%+) with targeted practice.`,
    );
  }

  const weakTag = (report.tags || []).find(tag => tag.accuracyPct < 50);
  if (weakTag) {
    recs.push(`Practice coding problems tagged "${weakTag.tag}" (${weakTag.accuracyPct}% accuracy).`);
  }

  if (recs.length === 0 && report.strongTopics.length > 0) {
    recs.push('All analyzed topics are currently at Strong (75%+) mastery. Continue tackling harder problems to maintain performance.');
  }

  return recs;
}

export interface StudentSkillGapSectionProps {
  studentId?: number | null;
  refreshKey?: number;
}

export default function StudentSkillGapSection({ studentId, refreshKey = 0 }: StudentSkillGapSectionProps) {
  const [report, setReport] = useState<StudentSkillReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMySkillGap();
      setReport(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your skill gap analysis.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchMySkillGap()
      .then(data => { if (active) setReport(data); })
      .catch(err => { if (active) setError(getErrorMessage(err, 'Could not load your skill gap analysis.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [studentId, refreshKey]);

  const recommendations = useMemo(() => (report ? buildRecommendations(report) : []), [report]);

  if (loading) {
    return (
      <Card className="mt-3.5 mb-4">
        <CardHead title="🎯 Skill Gap Analysis" subtitle="Loading performance across your completed exams…" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
        <Skeleton className="h-32 w-full rounded-xl mt-3" />
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="mt-3.5 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-display text-[15px] font-bold text-secondary">🎯 Skill Gap Analysis</div>
            <div className="text-[12.5px] text-danger mt-1">⚠️ {error}</div>
          </div>
          <Button variant="secondary" size="sm" onClick={load}>Retry</Button>
        </div>
      </Card>
    );
  }

  if (!report || report.examsAnalyzed === 0 || report.topics.length === 0) {
    return (
      <Card className="mt-3.5 mb-4">
        <CardHead title="🎯 Skill Gap Analysis" />
        <div className="text-center py-6 px-4">
          <div className="text-[32px] mb-2">📊</div>
          <div className="font-display text-[14px] font-bold text-foreground mb-1">No Skill Data Yet</div>
          <div className="text-[12.5px] text-muted max-w-md mx-auto">
            {report && report.hiddenResultsExcluded > 0
              ? `You have ${report.hiddenResultsExcluded} completed exam(s) awaiting result release. Your skill profile will appear once results are published.`
              : 'Complete a graded exam to see your topic-wise strengths, developing areas, and skill gaps.'}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="mt-3.5 mb-4">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <div className="font-display text-[15px] font-bold text-secondary">🎯 Skill Gap Analysis</div>
          <div className="text-[11.5px] text-muted mt-0.5">
            Based on {report.examsAnalyzed} completed exam{report.examsAnalyzed !== 1 ? 's' : ''} · Strong ≥ 75% · Developing 50–74% · Needs Improvement &lt; 50%
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={load}>↻ Refresh</Button>
      </div>

      {/* 1. Overall Skill Summary */}
      <div className="bg-surface-2 border border-line rounded-xl p-4 mb-4 flex flex-col sm:flex-row items-center gap-4">
        {report.overallAccuracyPct !== null && <AccuracyRing pct={report.overallAccuracyPct} />}
        <div className="flex-1 w-full grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-surface border border-line rounded-lg p-3 text-center">
            <div className="font-display text-[18px] font-extrabold text-foreground">
              {report.totalEarnedMarks}/{report.totalMaxMarks}
            </div>
            <div className="text-[10.5px] text-muted mt-0.5">Marks Earned</div>
          </div>
          <div className="bg-surface border border-line rounded-lg p-3 text-center">
            <div className="font-display text-[18px] font-extrabold text-primary">
              {report.overallDifficultyWeightedPct !== null ? `${report.overallDifficultyWeightedPct}%` : '—'}
            </div>
            <div className="text-[10.5px] text-muted mt-0.5">Difficulty-Weighted</div>
          </div>
          <div className="bg-surface border border-line rounded-lg p-3 text-center">
            <div className="font-display text-[18px] font-extrabold text-accent">{report.strongTopics.length}</div>
            <div className="text-[10.5px] text-muted mt-0.5">Strong Topics</div>
          </div>
          <div className="bg-surface border border-line rounded-lg p-3 text-center">
            <div className="font-display text-[18px] font-extrabold text-danger">{report.needsImprovementTopics.length}</div>
            <div className="text-[10.5px] text-muted mt-0.5">Needs Improvement</div>
          </div>
        </div>
      </div>

      {/* 2. Categorized Topic Buckets */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <TopicBucket
          title="Strong"
          icon="✅"
          badgeCls="b-green"
          emptyText="No topics at 75% or above yet."
          topics={report.strongTopics}
        />
        <TopicBucket
          title="Developing"
          icon="📈"
          badgeCls="b-yellow"
          emptyText="No topics currently in the 50–74% range."
          topics={report.developingTopics}
        />
        <TopicBucket
          title="Needs Improvement"
          icon="⚠️"
          badgeCls="b-red"
          emptyText="Great job — no topics below 50%."
          topics={report.needsImprovementTopics}
        />
      </div>

      {/* 3. Detailed Topic-wise Performance */}
      <div className="mb-4">
        <div className="font-display text-[13.5px] font-bold text-foreground mb-2.5">Topic-wise Breakdown</div>
        <div className="flex flex-col gap-2.5">
          {report.topics.map(t => {
            const trendMeta = TREND_META[t.trend] || TREND_META.INSUFFICIENT_DATA;
            return (
              <div key={t.topic} className="bg-surface-2 border border-line rounded-xl px-3.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-[13px] text-foreground">{t.topic}</span>
                    <Badge cls={LEVEL_BADGE[t.level]}>{t.level}</Badge>
                    {trendMeta.label && <Badge cls={trendMeta.cls}>{trendMeta.label}</Badge>}
                  </div>
                  <div className="text-[12px] shrink-0">
                    <span className="font-extrabold" style={{ color: LEVEL_COLOR[t.level] }}>{t.accuracyPct}%</span>
                    <span className="text-muted ml-1.5">({t.earnedMarks}/{t.maxMarks} marks)</span>
                  </div>
                </div>
                <ProgressBar pct={t.accuracyPct} level={t.level} />
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-muted mt-1.5">
                  <span>{t.questionsAttempted} question{t.questionsAttempted !== 1 ? 's' : ''}</span>
                  <span>{t.examsCovered} exam{t.examsCovered !== 1 ? 's' : ''}</span>
                  <span>Weighted: {t.difficultyWeightedPct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Question Types & Coding Tags (only shown when present) */}
      {(report.questionTypes.length > 0 || report.tags.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-4">
          {report.questionTypes.length > 0 && (
            <div className="bg-surface-2 border border-line rounded-xl p-3.5">
              <div className="font-display text-[13px] font-bold text-foreground mb-2">By Question Type</div>
              <div className="grid grid-cols-2 gap-2">
                {report.questionTypes.map(qt => (
                  <div key={qt.questionType} className="bg-surface border border-line rounded-lg p-2.5">
                    <div className="flex items-center justify-between text-[11.5px] mb-1">
                      <span className="font-bold text-foreground">{qt.questionType}</span>
                      <span className="font-extrabold" style={{ color: LEVEL_COLOR[qt.level] }}>{qt.accuracyPct}%</span>
                    </div>
                    <ProgressBar pct={qt.accuracyPct} level={qt.level} />
                    <div className="text-[10px] text-muted mt-1">{qt.earnedMarks}/{qt.maxMarks} marks</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.tags.length > 0 && (
            <div className="bg-surface-2 border border-line rounded-xl p-3.5">
              <div className="font-display text-[13px] font-bold text-foreground mb-2">Coding Skill Tags</div>
              <div className="flex flex-wrap gap-1.5">
                {report.tags.map(tag => (
                  <Badge key={tag.tag} cls={LEVEL_BADGE[tag.level]}>
                    {tag.tag} · {tag.accuracyPct}%
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. Data-based Focus Recommendations */}
      {recommendations.length > 0 && (
        <div className="bg-primary-light border border-[rgba(112,31,59,0.2)] rounded-xl p-3.5">
          <div className="font-display text-[13px] font-bold text-primary mb-2 flex items-center gap-1.5">
            <i className="ti ti-bulb text-sm" aria-hidden="true" />
            Recommended Focus Areas
          </div>
          <ul className="flex flex-col gap-1.5 m-0 pl-4 text-[12.5px] text-foreground">
            {recommendations.map((rec, i) => (
              <li key={i} className="leading-relaxed">{rec}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 6. Transparency Notes */}
      {report.dataNotes && report.dataNotes.length > 0 && (
        <div className="mt-3 flex flex-col gap-1">
          {report.dataNotes.map((note, i) => (
            <div key={i} className="text-[11px] text-muted">ℹ️ {note}</div>
          ))}
        </div>
      )}
    </Card>
  );
}
