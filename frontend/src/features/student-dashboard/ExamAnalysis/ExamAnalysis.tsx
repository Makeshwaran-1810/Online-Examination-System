import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, Select } from '@/components/ui';
import { fetchResultAnalysis } from '../../../services/resultService';
import type { ExamResultSummary, ResultAnalysis } from '../../../types';

const fmtTime = (s: number) => {
  if (!s && s !== 0) return '0s';
  const m = Math.floor(s / 60);
  return m ? `${m}m ${s % 60}s` : `${s}s`;
};
const pctColor = (p: number) =>
  p >= 80 ? 'var(--ac3)' : p >= 60 ? 'var(--ac)' : p >= 40 ? 'var(--warn)' : 'var(--danger)';
const gradeColor = (g: string) =>
  ({
    'A+': 'var(--ac3)',
    A: 'var(--ac3)',
    B: 'var(--ac)',
    C: 'var(--warn)',
    F: 'var(--danger)',
  } as Record<string, string>)[g] || 'var(--tx2)';

function Ring({ pct, size = 124, stroke = 12, color = 'var(--ac)' }: { pct: number; size?: number; stroke?: number; color?: string }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(pct, 100) / 100);
  return (
    <svg width={size} height={size} className="-rotate-90">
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
  );
}

interface BarProps {
  pct: number;
  color?: string;
  label?: string;
  value?: React.ReactNode;
  total?: React.ReactNode;
  h?: number;
}
function Bar({ pct, color = 'var(--ac)', label, value, total, h = 8 }: BarProps) {
  return (
    <div className="mb-2.5">
      {(label || value !== undefined) && (
        <div className="flex justify-between text-xs mb-1">
          <span className="text-muted font-medium">{label}</span>
          <span className="font-semibold text-foreground">
            {value}
            {total !== undefined ? <span className="text-muted font-normal">/{total}</span> : ''}
          </span>
        </div>
      )}
      <div className="bg-surface-2 rounded-full overflow-hidden" style={{ height: h }}>
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{ width: `${Math.min(Math.max(pct, 0), 100)}%`, background: color }}
        />
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  color = 'var(--ac)',
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  color?: string;
}) {
  return (
    <div className="bg-surface-2 border border-line rounded-lg px-3 py-3 text-center">
      <div className="font-display text-[19px] font-extrabold leading-tight" style={{ color }}>
        {value}
      </div>
      <div className="text-[11px] text-muted mt-0.5">{label}</div>
      {sub && <div className="text-[10px] text-faint mt-0.5">{sub}</div>}
    </div>
  );
}

function SH({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3.5">
      <div className="font-display text-[15px] font-bold text-secondary">{title}</div>
      {sub && <div className="text-xs text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

/**
 * Full analysis body for one exam — data from GET /results/{id}/analysis.
 */
function ExamAnalysisBody({ resultSummary, analysis }: { resultSummary: ExamResultSummary; analysis: ResultAnalysis }) {
  const [subjTab, setSubjTab] = useState(0);
  const [qFilter, setQFilter] = useState({ subj: 'all', diff: 'all', status: 'all' });

  const { summary, overall, subjects, difficulty, time, insights, comparison, questionReview, examStatistics } = analysis;
  const motive =
    overall.percentage >= 90
      ? 'Outstanding — top tier performance.'
      : overall.percentage >= 75
        ? 'Great job. Keep pushing for excellence.'
        : overall.percentage >= 60
          ? 'Passed. Focus on improving weaker topics.'
          : 'Review your incorrect answers and keep practicing.';

  const filteredQ = questionReview.filter(q => {
    return (
      (qFilter.subj === 'all' || q.subject === qFilter.subj) &&
      (qFilter.diff === 'all' || (q.difficulty || '').toLowerCase() === qFilter.diff) &&
      (qFilter.status === 'all' || q.status === qFilter.status)
    );
  });
  const uniqueSubjects = [...new Set(questionReview.map(q => q.subject).filter(Boolean))];

  return (
    <div className="flex flex-col gap-3.5 pt-4">
      {/* 1. Exam Summary */}
      <div className="bg-surface-2 rounded-lg px-4 py-3 border border-line">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <div className="text-xs text-muted leading-[1.7]">
              {resultSummary.date} at {resultSummary.time} · Time Used:{' '}
              <strong className="text-foreground">{fmtTime(overall.timeUsedSeconds)}</strong> · Mode:{' '}
              <strong className="text-foreground">{summary.mode.toUpperCase()}</strong> · Questions:{' '}
              <strong className="text-foreground">{summary.totalQuestions}</strong>
            </div>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              <Badge cls="b-purple">Max: {summary.maxMarks} marks</Badge>
              <Badge cls="b-blue">Pass: {summary.passMarks} marks</Badge>
              {summary.submitReason === 'time' && <Badge cls="b-red">Auto-submitted (time)</Badge>}
              {summary.submitReason === 'tabLimit' && <Badge cls="b-red">Tab violation</Badge>}
              {summary.isFinalExam && <Badge cls="b-red">Final Exam</Badge>}
            </div>
          </div>
          <Badge cls={summary.passed ? 'b-green' : 'b-red'}>
            {summary.passed ? 'PASSED' : 'FAILED'}
          </Badge>
        </div>
      </div>

      {/* 2. Overall Performance */}
      <Card className="mb-0">
        <SH title="Overall Performance" />
        <div className="flex flex-col sm:flex-row gap-5 items-center">
          <div className="relative shrink-0">
            <Ring pct={overall.percentage} color={pctColor(overall.percentage)} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-[24px] font-black" style={{ color: pctColor(overall.percentage) }}>
                {overall.percentage}%
              </span>
              <span className="text-[10px] text-muted">Score</span>
            </div>
          </div>
          <div className="flex-1 w-full grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tile label="Grade" value={overall.grade} color={gradeColor(overall.grade)} />
            <Tile label="Rank" value={`#${overall.rank}`} sub={`of ${overall.totalStudents}`} color="var(--ac2)" />
            <Tile label="Percentile" value={`${overall.percentile}th`} color="var(--ac)" />
            <Tile label="MCQ Accuracy" value={`${overall.accuracyPct}%`} color="var(--ac3)" />
            <Tile label="Correct" value={overall.correct} color="var(--ac3)" />
            <Tile label="Wrong" value={overall.wrong} color="var(--danger)" />
            <Tile label="Skipped" value={overall.skipped} color="var(--warn)" />
            <Tile label="Time Used" value={fmtTime(overall.timeUsedSeconds)} color="var(--tx)" />
          </div>
        </div>
        <div
          className="mt-3.5 bg-surface-2 rounded-lg px-3.5 py-2.5 text-[12.5px] italic text-muted"
          style={{ borderLeft: `3px solid ${pctColor(overall.percentage)}` }}
        >
          {motive}
        </div>
      </Card>

      {/* 3. Subject-wise */}
      {subjects.length > 0 && (
        <Card className="mb-0">
          <SH title="Subject-wise MCQ Analysis" />
          <div className="flex gap-1.5 flex-wrap mb-3.5">
            {subjects.map((s, i) => (
              <button
                key={s.subject}
                type="button"
                onClick={() => setSubjTab(i)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer font-sans text-xs font-semibold border transition-colors ${
                  subjTab === i
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface-2 text-muted border-line hover:border-primary hover:text-foreground'
                }`}
              >
                {s.subject}
              </button>
            ))}
          </div>
          {subjects[subjTab] &&
            (() => {
              const s = subjects[subjTab];
              return (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-3.5">
                    <Tile label="Marks" value={`${s.marks}/${s.totalMarks}`} color="var(--ac)" />
                    <Tile label="Correct" value={s.correct} color="var(--ac3)" />
                    <Tile label="Wrong" value={s.wrong} color="var(--danger)" />
                    <Tile label="Skipped" value={s.skipped} color="var(--warn)" />
                    <Tile label="Accuracy" value={`${s.accuracyPct}%`} color="var(--ac3)" />
                    <Tile label="Time (est.)" value={fmtTime(s.estimatedTimeSeconds)} color="var(--tx)" />
                  </div>
                  <Bar pct={s.accuracyPct} color={pctColor(s.accuracyPct)} label="Accuracy" value={`${s.accuracyPct}%`} h={10} />
                  <Bar pct={s.total > 0 ? (s.correct / s.total) * 100 : 0} color="var(--ac3)" label="Correct" value={s.correct} total={s.total} />
                  <Bar pct={s.total > 0 ? (s.wrong / s.total) * 100 : 0} color="var(--danger)" label="Wrong" value={s.wrong} total={s.total} />
                  <Bar pct={s.total > 0 ? (s.skipped / s.total) * 100 : 0} color="var(--warn)" label="Skipped" value={s.skipped} total={s.total} />
                  <div className="text-[11px] text-muted mt-1">
                    * Time is estimated proportionally from your total exam duration.
                  </div>
                </>
              );
            })()}
        </Card>
      )}

      {/* 4. Difficulty */}
      {difficulty.length > 0 && (
        <Card className="mb-0">
          <SH title="Difficulty Analysis" />
          <div className="flex flex-col gap-2.5">
            {difficulty.map(d => {
              const dc = d.difficulty === 'Easy' ? 'var(--ac3)' : d.difficulty === 'Medium' ? 'var(--ac)' : 'var(--warn)';
              return (
                <div key={d.difficulty} className="bg-surface-2 rounded-lg px-3.5 py-2.5 border border-line">
                  <div className="flex justify-between items-center mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ background: dc }} />
                      <span className="font-semibold text-[13px] text-foreground">{d.difficulty}</span>
                      <span className="text-[11px] text-muted">{d.total} questions</span>
                    </div>
                    <span className="font-bold text-[13px]" style={{ color: dc }}>
                      {d.accuracyPct}%
                    </span>
                  </div>
                  <Bar pct={d.accuracyPct} color={dc} h={8} />
                  <div className="flex flex-wrap gap-3 text-xs">
                    <span className="text-accent font-medium">{d.correct} correct</span>
                    <span className="text-danger font-medium">{d.wrong} wrong</span>
                    <span className="text-warning font-medium">{d.skipped} skipped</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* 5. Time Management & 6. Accuracy Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <Card className="mb-0">
          <SH title="Time Management" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3.5">
            <Tile label="Allowed" value={fmtTime(time.allowedSeconds)} color="var(--ac)" />
            <Tile label="Used" value={fmtTime(time.usedSeconds)} color="var(--ac3)" />
            <Tile label="Saved" value={fmtTime(time.savedSeconds)} color="var(--tx)" />
          </div>
          {time.perQuestion.length > 0 ? (
            <>
              <div className="text-xs text-muted mb-1.5">Time per question</div>
              <div className="flex items-end gap-1 h-16 overflow-x-auto pb-1">
                {time.perQuestion.map(q => {
                  const maxT = Math.max(...time.perQuestion.map(t => t.seconds), 1);
                  const h = Math.max(4, Math.round((q.seconds / maxT) * 55));
                  const col = q.status === 'correct' ? 'var(--ac3)' : q.status === 'wrong' ? 'var(--danger)' : 'var(--warn)';
                  return (
                    <div
                      key={q.questionId}
                      title={`Q${q.index}: ${q.seconds}s (${q.status})`}
                      className="w-3 shrink-0 rounded-t-sm"
                      style={{ height: h, background: col }}
                    />
                  );
                })}
              </div>
              <div className="text-[10.5px] text-muted mt-1.5 flex gap-3">
                <span className="text-accent font-medium">■ Correct</span>
                <span className="text-danger font-medium">■ Wrong</span>
                <span className="text-warning font-medium">■ Skipped</span>
              </div>
            </>
          ) : (
            <div className="text-xs text-muted italic">Per-question timing wasn&apos;t recorded for this attempt.</div>
          )}
        </Card>

        <Card className="mb-0">
          <SH title="Accuracy Breakdown" />
          <div className="flex gap-5 flex-wrap items-center">
            <div className="shrink-0">
              {(() => {
                const slices = [
                  { v: overall.correct, color: 'var(--ac3)' },
                  { v: overall.wrong, color: 'var(--danger)' },
                  { v: overall.skipped, color: 'var(--warn)' },
                ];
                const total = slices.reduce((s, x) => s + x.v, 0) || 1;
                const circ = 2 * Math.PI * 44;
                let cum = 0;
                return (
                  <svg width={108} height={108} viewBox="0 0 110 110">
                    {slices.map((sl, i) => {
                      const dash = circ * (sl.v / total);
                      const el = (
                        <circle
                          key={i}
                          cx="55"
                          cy="55"
                          r="44"
                          fill="none"
                          stroke={sl.color}
                          strokeWidth="16"
                          strokeDasharray={`${dash} ${circ - dash}`}
                          strokeDashoffset={-(cum - circ / 4)}
                          className="-rotate-90 origin-[55px_55px]"
                        />
                      );
                      cum += dash;
                      return el;
                    })}
                    <circle cx="55" cy="55" r="30" fill="var(--surf)" />
                    <text x="55" y="59" textAnchor="middle" className="text-[13px] font-bold" fill="var(--tx)">
                      {overall.accuracyPct}%
                    </text>
                  </svg>
                );
              })()}
            </div>
            <div className="flex-1 min-w-36">
              {[
                { label: 'Correct', value: overall.correct, color: 'var(--ac3)' },
                { label: 'Wrong', value: overall.wrong, color: 'var(--danger)' },
                { label: 'Skipped', value: overall.skipped, color: 'var(--warn)' },
              ].map(row => (
                <div key={row.label} className="flex items-center gap-2 mb-2">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: row.color }} />
                  <span className="flex-1 text-[13px] text-foreground">{row.label}</span>
                  <span className="font-bold text-foreground">{row.value}</span>
                </div>
              ))}
              <div className="border-t border-line pt-2 mt-1 flex justify-between text-[13px]">
                <span className="text-muted">Net Score</span>
                <span className="font-extrabold" style={{ color: pctColor(overall.percentage) }}>
                  {summary.maxMarks > 0 ? Math.round((overall.percentage / 100) * summary.maxMarks) : 0}/{summary.maxMarks}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* 7. Insights */}
      <Card className="mb-0">
        <SH title="Performance Insights" sub="Based on your actual responses" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { title: 'Strengths', color: 'var(--ac3)', bg: 'rgba(15,118,110,0.06)', border: 'rgba(15,118,110,0.22)', items: insights.strengths },
            { title: 'Weaknesses', color: 'var(--danger)', bg: 'rgba(185,28,28,0.05)', border: 'rgba(185,28,28,0.2)', items: insights.weaknesses },
            { title: 'Time Insights', color: 'var(--warn)', bg: 'rgba(180,83,9,0.06)', border: 'rgba(180,83,9,0.22)', items: insights.timeInsights },
            { title: 'Recommendations', color: 'var(--ac)', bg: 'var(--ac-light)', border: 'rgba(112,31,59,0.2)', items: insights.recommendations },
          ].map(c => (
            <div key={c.title} className="rounded-lg p-3.5" style={{ background: c.bg, border: `1px solid ${c.border}` }}>
              <div className="font-bold text-[13px] mb-2" style={{ color: c.color }}>
                {c.title}
              </div>
              {!c.items || c.items.length === 0 ? (
                <div className="text-xs text-muted">Nothing to flag here.</div>
              ) : (
                c.items.map((item, i) => (
                  <div
                    key={i}
                    className="text-xs text-foreground mb-1.5 pl-2.5 leading-[1.5]"
                    style={{ borderLeft: `2px solid ${c.color}` }}
                  >
                    {item}
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* 8. Comparison */}
      {comparison.classAverage != null && (
        <Card className="mb-0">
          <SH title="Performance Comparison" sub="Your score vs class average vs top performer" />
          <div className="flex flex-col gap-2 mb-3.5">
            {[
              { label: 'You', value: comparison.you, color: 'var(--ac)' },
              { label: 'Class Average', value: comparison.classAverage as number, color: 'var(--warn)' },
              { label: 'Top Performer', value: comparison.topPerformer as number, color: 'var(--ac3)' },
            ].map(row => (
              <Bar key={row.label} pct={row.value} color={row.color} label={row.label} value={`${row.value}%`} h={10} />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-center text-xs">
            {[
              { label: 'vs Class Avg', diff: comparison.vsClassAverage ?? 0 },
              { label: 'vs Top', diff: comparison.vsTopPerformer ?? 0 },
            ].map(c => (
              <div key={c.label} className="bg-surface-2 border border-line rounded-lg px-3 py-2.5">
                <div
                  className="font-display text-[17px] font-extrabold"
                  style={{ color: c.diff >= 0 ? 'var(--ac3)' : 'var(--danger)' }}
                >
                  {c.diff >= 0 ? `+${c.diff}%` : `${c.diff}%`}
                </div>
                <div className="text-muted mt-0.5">{c.label}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 9. Ranking */}
      <Card className="mb-0">
        <SH title="Ranking" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-3.5">
          <Tile label="Overall Rank" value={`#${overall.rank}`} sub={`of ${overall.totalStudents}`} color="var(--ac)" />
          {overall.branchRank != null && (
            <Tile label="Branch Rank" value={`#${overall.branchRank}`} sub={`of ${overall.branchTotal}`} color="var(--ac2)" />
          )}
          <Tile label="Percentile" value={`${overall.percentile}th`} color="var(--warn)" />
        </div>
        <Bar pct={overall.percentile ?? 0} color="var(--ac)" label="Your Percentile" value={`${overall.percentile}th`} h={10} />
      </Card>

      {/* 10. Question Review */}
      {questionReview.length > 0 && (
        <Card className="mb-0">
          <SH title="Question Review" sub="Your answer vs the correct answer for every question" />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3.5 items-center">
            <Select
              value={qFilter.subj}
              onChange={e => setQFilter(f => ({ ...f, subj: e.target.value }))}
              className="py-1.5 text-xs"
            >
              <option value="all">All Subjects</option>
              {uniqueSubjects.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
            <Select
              value={qFilter.diff}
              onChange={e => setQFilter(f => ({ ...f, diff: e.target.value }))}
              className="py-1.5 text-xs"
            >
              <option value="all">All Difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
            <Select
              value={qFilter.status}
              onChange={e => setQFilter(f => ({ ...f, status: e.target.value }))}
              className="py-1.5 text-xs"
            >
              <option value="all">All Status</option>
              <option value="correct">Correct</option>
              <option value="wrong">Wrong</option>
              <option value="skipped">Skipped</option>
            </Select>
            <span className="text-xs text-muted sm:text-right">{filteredQ.length} questions</span>
          </div>
          <div className="flex flex-col gap-2.5">
            {filteredQ.map(q => {
              const isCorrect = q.status === 'correct';
              const isSkipped = q.status === 'skipped';
              const stColor = isCorrect ? 'var(--ac3)' : isSkipped ? 'var(--warn)' : 'var(--danger)';
              const stLabel = isCorrect ? 'Correct' : isSkipped ? 'Skipped' : 'Wrong';
              return (
                <div
                  key={q.questionId}
                  className="bg-surface-2 rounded-lg p-3.5 border border-line"
                  style={{ borderLeft: `3px solid ${stColor}` }}
                >
                  <div className="flex flex-wrap justify-between items-start gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex gap-1.5 flex-wrap mb-1.5">
                        <Badge cls="b-blue">Q{q.index}</Badge>
                        {q.subject && <Badge cls="b-purple">{q.subject}</Badge>}
                        {q.difficulty && <Badge cls="b-yellow">{q.difficulty}</Badge>}
                        {q.timeSeconds != null && <span className="text-[11px] text-muted self-center">{q.timeSeconds}s</span>}
                      </div>
                      <div className="text-[13px] font-semibold leading-[1.55] text-foreground">{q.questionText}</div>
                    </div>
                    <Badge cls={isCorrect ? 'b-green' : isSkipped ? 'b-yellow' : 'b-red'}>{stLabel}</Badge>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {(q.options || []).map((opt, oi) => {
                      const isCA = oi === q.correctIndex;
                      const isUA = oi === q.selectedIndex;
                      const cls = isCA
                        ? 'bg-[rgba(15,118,110,0.08)] border-[rgba(15,118,110,0.35)] text-accent'
                        : isUA && !isCorrect
                          ? 'bg-[rgba(185,28,28,0.08)] border-[rgba(185,28,28,0.35)] text-danger'
                          : 'bg-surface border-line text-muted';
                      return (
                        <div key={oi} className={`text-xs px-2.5 py-1.5 rounded-md border ${cls}`}>
                          <strong>{String.fromCharCode(65 + oi)}.</strong> {opt}
                          {isCA && ' ✓ Correct'}
                          {isUA && !isCorrect && ' ✗ Your answer'}
                          {isUA && isCorrect && ' (Your answer)'}
                        </div>
                      );
                    })}
                    {isSkipped && <div className="text-xs text-muted italic">Not answered.</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* 11. Exam Statistics */}
      <Card className="mb-0">
        <SH title="Exam Statistics" sub="Real statistics across everyone who attempted this exam" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          <Tile label="Highest" value={`${examStatistics.highestPct}%`} color="var(--ac3)" />
          <Tile label="Class Avg" value={`${examStatistics.classAveragePct}%`} color="var(--ac)" />
          <Tile label="Lowest" value={`${examStatistics.lowestPct}%`} color="var(--danger)" />
          <Tile label="Pass Rate" value={`${examStatistics.passRate}%`} color="var(--ac3)" />
          <Tile label="Appeared" value={examStatistics.appeared} color="var(--tx)" />
          <Tile label="Passed" value={examStatistics.passedCount} color="var(--ac3)" />
          <Tile label="Failed" value={examStatistics.failedCount} color="var(--danger)" />
        </div>
      </Card>
    </div>
  );
}

function ExamAccordionRow({ result, isOpen, onToggle }: { result: ExamResultSummary; isOpen: boolean; onToggle: () => void }) {
  const pc = pctColor(result.pct);
  const [analysis, setAnalysis] = useState<ResultAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || analysis || loading) return;
    setLoading(true);
    setError('');
    fetchResultAnalysis(result.id)
      .then(setAnalysis)
      .catch(err => setError(err.message || 'Could not load the detailed analysis for this exam.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  return (
    <Card className="p-0 overflow-hidden mb-3">
      <button
        type="button"
        onClick={onToggle}
        className={`w-full border-none cursor-pointer px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-3 transition-colors ${
          isOpen ? 'bg-surface-2' : 'bg-surface hover:bg-surface-2'
        }`}
      >
        <div className="flex-1 min-w-0">
          <div className="font-display text-sm font-bold text-foreground truncate">{result.examTitle}</div>
          <div className="text-[11px] text-muted mt-0.5">
            {result.date} · {result.time} · {result.mode.toUpperCase()}
          </div>
          <div className="flex gap-1.5 flex-wrap mt-1.5">
            <Badge cls="b-blue">Total: {result.total}/{result.maxTotal}</Badge>
            {result.isFinalExam && <Badge cls="b-red">Final</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="font-display text-xl font-extrabold leading-none" style={{ color: pc }}>
              {result.pct}%
            </div>
            <div className="mt-1">
              <Badge cls={result.pass ? 'b-green' : 'b-red'}>
                {result.pass ? 'PASS' : 'FAIL'} · {result.grade}
              </Badge>
            </div>
          </div>
          <i
            className={`ti ti-chevron-down text-muted transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-line px-4 sm:px-5 pb-4">
          {loading && <div className="text-center py-8 text-[13px] text-muted">Loading detailed analysis…</div>}
          {error && <div className="text-center py-8 text-[13px] text-danger">{error}</div>}
          {analysis && <ExamAnalysisBody resultSummary={result} analysis={analysis} />}
        </div>
      )}
    </Card>
  );
}

export default function ExamAnalysis() {
  const { state } = useAuth();
  const { examHistory, selectedResultId } = state;
  const [expandedId, setExpandedId] = useState<number | null>((selectedResultId as number | undefined) || null);
  const [search, setSearch] = useState('');

  const visible = examHistory.filter(r => r.showResult !== false);

  if (visible.length === 0) {
    return (
      <Card>
        <div className="text-center px-5 py-12 text-muted">
          <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-chart-line text-2xl text-primary" aria-hidden="true" />
          </div>
          <div className="font-display text-[16px] font-bold text-foreground mb-1">No Analysis Available</div>
          <div className="text-[13px]">Complete an exam to see your detailed performance breakdown here.</div>
        </div>
      </Card>
    );
  }

  const filtered = visible.filter(r => !search || r.examTitle?.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="font-display text-base font-bold text-foreground">My Performance Analysis</div>
          <div className="text-xs text-muted mt-0.5">
            {visible.length} exam{visible.length !== 1 ? 's' : ''} · Click any exam to expand its full breakdown
          </div>
        </div>
        <div className="flex items-center gap-2 bg-surface border border-line-strong rounded-lg px-3 py-1.5 w-full sm:w-56 focus-within:border-primary">
          <i className="ti ti-search text-faint text-sm" aria-hidden="true" />
          <input
            type="text"
            placeholder="Search exams…"
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setExpandedId(null);
            }}
            className="bg-transparent border-none outline-none text-foreground text-xs flex-1 font-sans placeholder:text-faint min-w-0"
          />
        </div>
      </div>

      {filtered.length === 0 && (
        <Card>
          <div className="text-center py-6 text-[13px] text-muted">
            No exams match &ldquo;<strong>{search}</strong>&rdquo;
          </div>
        </Card>
      )}

      {filtered.map(r => (
        <ExamAccordionRow
          key={r.id}
          result={r}
          isOpen={expandedId === r.id}
          onToggle={() => setExpandedId(expandedId === r.id ? null : r.id)}
        />
      ))}
    </div>
  );
}
