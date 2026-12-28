import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button, Skeleton } from '@/components/ui';
import {
  fetchExamSkillGap,
  fetchExamStudentSkillSummaries,
  fetchStudentSkillGap,
} from '../../../services/skillGapService';
import { getErrorMessage } from '../../../utils/helpers';
import type {
  ExamSkillReport,
  StudentSkillSummary,
  StudentSkillReport,
  SkillLevel,
  SkillTrend,
  TopicSkill,
} from '../../../types';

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

function AccuracyRing({ pct, size = 104, stroke = 10, label = 'Class Avg' }: { pct: number; size?: number; stroke?: number; label?: string }) {
  const clamped = Math.min(Math.max(pct, 0), 100);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);
  const color = clamped >= 75 ? 'var(--ac3)' : clamped >= 50 ? 'var(--warn)' : 'var(--danger)';

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-label={`${label} ${clamped}%`}>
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
        <span className="font-display text-[19px] font-extrabold leading-none" style={{ color }}>{clamped}%</span>
        <span className="text-[10px] text-muted mt-0.5">{label}</span>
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

function TopicHighlights({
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
    <div className="bg-surface-2 border border-line rounded-xl p-3.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-[13px] font-bold text-foreground">{icon} {title}</span>
        <Badge cls={badgeCls}>{topics.length}</Badge>
      </div>
      {topics.length === 0 ? (
        <div className="text-[12px] text-muted">{emptyText}</div>
      ) : (
        <div className="flex flex-col gap-2">
          {topics.map(t => (
            <div key={t.topic} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[12px] gap-2">
                <span className="font-semibold text-foreground truncate" title={t.topic}>{t.topic}</span>
                <span className="font-bold shrink-0" style={{ color: LEVEL_COLOR[t.level] }}>{t.accuracyPct}%</span>
              </div>
              <ProgressBar pct={t.accuracyPct} level={t.level} />
              <div className="text-[10.5px] text-muted">
                {t.earnedMarks}/{t.maxMarks} marks · {t.questionsAttempted} responses
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SkillGapAnalytics() {
  const { state } = useAuth();
  const { exams, role } = state;

  const eligibleExams = useMemo(
    () => exams.filter(e => e.status === 'active' || e.status === 'closed'),
    [exams],
  );

  const [examSearch, setExamSearch] = useState('');
  const [selectedExamId, setSelectedExamId] = useState<number | null>(
    eligibleExams.length > 0 ? eligibleExams[0].id : null,
  );
  const [examReport, setExamReport] = useState<ExamSkillReport | null>(null);
  const [studentSummaries, setStudentSummaries] = useState<StudentSkillSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [topicSearch, setTopicSearch] = useState('');
  const [topicLevelFilter, setTopicLevelFilter] = useState<'all' | SkillLevel>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentLevelFilter, setStudentLevelFilter] = useState<'all' | SkillLevel>('all');
  const [sortAsc, setSortAsc] = useState(true);

  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [studentDetail, setStudentDetail] = useState<StudentSkillReport | null>(null);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);
  const activeStudentRef = useRef<number | null>(null);

  useEffect(() => {
    if (selectedExamId == null && eligibleExams.length > 0) {
      setSelectedExamId(eligibleExams[0].id);
    } else if (selectedExamId != null && !eligibleExams.some(e => e.id === selectedExamId)) {
      setSelectedExamId(eligibleExams.length > 0 ? eligibleExams[0].id : null);
    }
  }, [eligibleExams, selectedExamId]);

  const loadExamData = useCallback(async (examId: number) => {
    setLoading(true);
    setError(null);
    setSelectedStudentId(null);
    setStudentDetail(null);
    setStudentError(null);
    try {
      const [rep, students] = await Promise.all([
        fetchExamSkillGap(examId),
        fetchExamStudentSkillSummaries(examId),
      ]);
      setExamReport(rep);
      setStudentSummaries(students);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load skill gap analytics for this exam.'));
      setExamReport(null);
      setStudentSummaries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedExamId == null) return;
    let active = true;
    setLoading(true);
    setError(null);
    setSelectedStudentId(null);
    setStudentDetail(null);
    setStudentError(null);
    Promise.all([
      fetchExamSkillGap(selectedExamId),
      fetchExamStudentSkillSummaries(selectedExamId),
    ])
      .then(([rep, students]) => {
        if (!active) return;
        setExamReport(rep);
        setStudentSummaries(students);
      })
      .catch(err => {
        if (!active) return;
        setError(getErrorMessage(err, 'Could not load skill gap analytics for this exam.'));
        setExamReport(null);
        setStudentSummaries([]);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedExamId]);

  const openStudentProfile = async (studentId: number) => {
    if (selectedStudentId === studentId) {
      activeStudentRef.current = null;
      setSelectedStudentId(null);
      setStudentDetail(null);
      setStudentError(null);
      return;
    }
    activeStudentRef.current = studentId;
    setSelectedStudentId(studentId);
    setStudentLoading(true);
    setStudentDetail(null);
    setStudentError(null);
    try {
      const detail = await fetchStudentSkillGap(studentId);
      if (activeStudentRef.current === studentId) setStudentDetail(detail);
    } catch (err) {
      if (activeStudentRef.current === studentId) {
        setStudentError(getErrorMessage(err, 'Could not load this student’s skill profile.'));
      }
    } finally {
      if (activeStudentRef.current === studentId) setStudentLoading(false);
    }
  };

  const filteredExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return q ? eligibleExams.filter(e => e.title.toLowerCase().includes(q)) : eligibleExams;
  }, [eligibleExams, examSearch]);

  const filteredTopics = useMemo(() => {
    if (!examReport) return [];
    const q = topicSearch.trim().toLowerCase();
    return examReport.topics.filter(t => {
      const matchSearch = !q || t.topic.toLowerCase().includes(q);
      const matchLevel = topicLevelFilter === 'all' || t.level === topicLevelFilter;
      return matchSearch && matchLevel;
    });
  }, [examReport, topicSearch, topicLevelFilter]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const list = studentSummaries.filter(s => {
      const matchSearch = !q || s.studentName.toLowerCase().includes(q);
      const matchLevel = studentLevelFilter === 'all' || s.level === studentLevelFilter;
      return matchSearch && matchLevel;
    });
    return [...list].sort((a, b) => {
      const av = a.overallAccuracyPct ?? (sortAsc ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
      const bv = b.overallAccuracyPct ?? (sortAsc ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
      return sortAsc ? av - bv : bv - av;
    });
  }, [studentSummaries, studentSearch, studentLevelFilter, sortAsc]);

  if (eligibleExams.length === 0) {
    return (
      <Card>
        <CardHead title="🎯 Skill Gap Analytics" />
        <div className="text-center py-10 text-muted text-[13px]">
          <div className="text-[38px] mb-2">📊</div>
          <div className="font-display text-[15px] font-bold text-foreground mb-1">No Published Exams Yet</div>
          <div>Publish or close an exam with student submissions to analyze topic skill gaps.</div>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Exam Selector */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <div className="font-display text-[15px] font-bold text-secondary">🎯 Skill Gap Analytics</div>
            <div className="text-[11.5px] text-muted mt-0.5">
              {role === 'superadmin'
                ? 'Analyze topic mastery across all published and completed exams.'
                : 'Analyze topic mastery and student skill gaps for exams you created.'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Filter exams…"
              value={examSearch}
              onChange={e => setExamSearch(e.target.value)}
              className="bg-surface-2 border border-line-strong rounded-[9px] px-3 py-1.5 text-[12px] text-foreground outline-none w-44 focus:border-primary"
            />
            {selectedExamId != null && (
              <Button variant="secondary" size="sm" onClick={() => loadExamData(selectedExamId)}>↻ Refresh</Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {filteredExams.length === 0 ? (
            <div className="text-[12px] text-muted">No exams match "{examSearch}".</div>
          ) : (
            filteredExams.map(e => (
              <button
                key={e.id}
                onClick={() => setSelectedExamId(e.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer border transition-colors ${
                  selectedExamId === e.id
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface-2 text-muted border-line hover:border-primary hover:bg-primary-light hover:text-primary'
                }`}
              >
                {e.title} <span className="opacity-75 text-[10.5px]">({e.mode.toUpperCase()})</span>
              </button>
            ))
          )}
        </div>
      </Card>

      {/* Loading State */}
      {loading && (
        <Card>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
          <Skeleton className="h-40 w-full rounded-xl" />
        </Card>
      )}

      {/* Error State */}
      {!loading && error && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-[13px] text-danger">⚠️ {error}</div>
            {selectedExamId != null && (
              <Button variant="secondary" size="sm" onClick={() => loadExamData(selectedExamId)}>Retry</Button>
            )}
          </div>
        </Card>
      )}

      {/* Empty Submissions State */}
      {!loading && !error && examReport && (examReport.studentsAnalyzed === 0 || examReport.topics.length === 0) && (
        <Card>
          <div className="text-center py-8 text-muted text-[13px]">
            <div className="text-[32px] mb-2">📭</div>
            <div className="font-display text-[14px] font-bold text-foreground mb-1">No Scored Submissions Yet</div>
            <div>Topic skill gaps will populate once students complete this exam with graded questions.</div>
          </div>
        </Card>
      )}

      {/* Loaded Report */}
      {!loading && !error && examReport && examReport.studentsAnalyzed > 0 && examReport.topics.length > 0 && (
        <>
          {/* 1. Overall Class Skill Summary */}
          <Card>
            <CardHead title={`Class Skill Overview — ${examReport.examTitle}`} />
            <div className="bg-surface-2 border border-line rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
              {examReport.classAccuracyPct !== null && <AccuracyRing pct={examReport.classAccuracyPct} />}
              <div className="flex-1 w-full grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="bg-surface border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-foreground">{examReport.studentsAnalyzed}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">Students Analyzed</div>
                </div>
                <div className="bg-surface border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-primary">
                    {examReport.totalEarnedMarks}/{examReport.totalMaxMarks}
                  </div>
                  <div className="text-[10.5px] text-muted mt-0.5">Total Marks</div>
                </div>
                <div className="bg-surface border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-accent">{examReport.strongTopics.length}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">Strong Topics (≥75%)</div>
                </div>
                <div className="bg-surface border border-line rounded-lg p-3 text-center">
                  <div className="font-display text-[18px] font-extrabold text-danger">{examReport.needsImprovementTopics.length}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">Struggling (&lt;50%)</div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
              <TopicHighlights
                title="Strong Topics"
                icon="✅"
                badgeCls="b-green"
                emptyText="No topics reached 75% class average yet."
                topics={examReport.strongTopics}
              />
              <TopicHighlights
                title="Developing Topics"
                icon="📈"
                badgeCls="b-yellow"
                emptyText="No topics in the 50–74% range."
                topics={examReport.developingTopics}
              />
              <TopicHighlights
                title="Commonly Struggled"
                icon="⚠️"
                badgeCls="b-red"
                emptyText="No topics fell below 50% class average."
                topics={examReport.needsImprovementTopics}
              />
            </div>
            {examReport.dataNotes?.length > 0 && (
              <div className="mt-3 flex flex-col gap-1">
                {examReport.dataNotes.map((n, i) => (
                  <div key={i} className="text-[11px] text-muted">ℹ️ {n}</div>
                ))}
              </div>
            )}
          </Card>

          {/* 2. Filterable Topic-wise Average Performance */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
              <div className="font-display text-[14.5px] font-bold text-secondary">Topic-wise Average Performance</div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Search topic…"
                  value={topicSearch}
                  onChange={e => setTopicSearch(e.target.value)}
                  className="bg-surface-2 border border-line-strong rounded-[8px] px-2.5 py-1.5 text-[12px] text-foreground outline-none w-40 focus:border-primary"
                />
                <select
                  value={topicLevelFilter}
                  onChange={e => setTopicLevelFilter(e.target.value as 'all' | SkillLevel)}
                  className="bg-surface-2 border border-line-strong rounded-[8px] px-2.5 py-1.5 text-[12px] text-foreground outline-none"
                >
                  <option value="all">All Levels</option>
                  <option value="Strong">Strong (≥75%)</option>
                  <option value="Developing">Developing (50–74%)</option>
                  <option value="Needs Improvement">Needs Improvement (&lt;50%)</option>
                </select>
              </div>
            </div>
            {filteredTopics.length === 0 ? (
              <div className="text-[12.5px] text-muted text-center py-5">No topics match the current filter.</div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {filteredTopics.map(t => (
                  <div key={t.topic} className="bg-surface-2 border border-line rounded-xl px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[13px] text-foreground">{t.topic}</span>
                        <Badge cls={LEVEL_BADGE[t.level]}>{t.level}</Badge>
                      </div>
                      <div className="text-[12px]">
                        <span className="font-extrabold" style={{ color: LEVEL_COLOR[t.level] }}>{t.accuracyPct}%</span>
                        <span className="text-muted ml-1.5">({t.earnedMarks}/{t.maxMarks} marks)</span>
                      </div>
                    </div>
                    <ProgressBar pct={t.accuracyPct} level={t.level} />
                    <div className="flex flex-wrap gap-x-3 text-[10.5px] text-muted mt-1.5">
                      <span>{t.questionsAttempted} responses</span>
                      <span>Full: {t.questionsCorrectOrFull}</span>
                      <span>Partial: {t.questionsPartial}</span>
                      <span>Zero/Skipped: {t.questionsSkippedOrZero}</span>
                      <span>Weighted: {t.difficultyWeightedPct}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* 3. Individual Student Skill Analysis */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
              <div>
                <div className="font-display text-[14.5px] font-bold text-secondary">Student Skill Breakdown</div>
                <div className="text-[11px] text-muted">Click any student to inspect their topic, type, and tag skill profile.</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Search student…"
                  value={studentSearch}
                  onChange={e => setStudentSearch(e.target.value)}
                  className="bg-surface-2 border border-line-strong rounded-[8px] px-2.5 py-1.5 text-[12px] text-foreground outline-none w-40 focus:border-primary"
                />
                <select
                  value={studentLevelFilter}
                  onChange={e => setStudentLevelFilter(e.target.value as 'all' | SkillLevel)}
                  className="bg-surface-2 border border-line-strong rounded-[8px] px-2.5 py-1.5 text-[12px] text-foreground outline-none"
                >
                  <option value="all">All Levels</option>
                  <option value="Needs Improvement">Needs Improvement</option>
                  <option value="Developing">Developing</option>
                  <option value="Strong">Strong</option>
                </select>
                <Button variant="secondary" size="sm" onClick={() => setSortAsc(s => !s)}>
                  {sortAsc ? '↑ Weakest First' : '↓ Strongest First'}
                </Button>
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="text-[12.5px] text-muted text-center py-5">No students match the current filter.</div>
            ) : (
              <div className="overflow-x-auto border border-line rounded-[10px]">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-surface-2">
                      <th className="px-3.5 py-2.5 text-left text-[10px] font-bold text-muted uppercase tracking-[.5px]">Student</th>
                      <th className="px-3.5 py-2.5 text-left text-[10px] font-bold text-muted uppercase tracking-[.5px]">Accuracy</th>
                      <th className="px-3.5 py-2.5 text-left text-[10px] font-bold text-muted uppercase tracking-[.5px]">Level</th>
                      <th className="px-3.5 py-2.5 text-left text-[10px] font-bold text-muted uppercase tracking-[.5px]">Weakest Topic</th>
                      <th className="px-3.5 py-2.5 text-left text-[10px] font-bold text-muted uppercase tracking-[.5px]">Topics (S/D/N)</th>
                      <th className="px-3.5 py-2.5 text-right text-[10px] font-bold text-muted uppercase tracking-[.5px]">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStudents.map(s => (
                      <React.Fragment key={s.studentId}>
                        <tr className="hover:bg-surface-2 transition-colors border-t border-line">
                          <td className="px-3.5 py-2.5 text-[13px] font-semibold text-foreground">{s.studentName}</td>
                          <td className="px-3.5 py-2.5 text-[13px]">
                            {s.overallAccuracyPct !== null ? (
                              <span className="font-bold" style={{ color: s.level ? LEVEL_COLOR[s.level] : 'inherit' }}>
                                {s.overallAccuracyPct}%
                              </span>
                            ) : '—'}
                            <span className="text-[11px] text-muted ml-1.5">({s.totalEarnedMarks}/{s.totalMaxMarks})</span>
                          </td>
                          <td className="px-3.5 py-2.5">
                            {s.level ? <Badge cls={LEVEL_BADGE[s.level]}>{s.level}</Badge> : <span className="text-[11px] text-muted">—</span>}
                          </td>
                          <td className="px-3.5 py-2.5 text-[12px] text-foreground">
                            {s.weakestTopic ? `${s.weakestTopic} (${s.weakestAccuracyPct}%)` : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 text-[12px] text-muted">
                            <span className="text-accent font-semibold">{s.strongTopicsCount}</span> /{' '}
                            <span className="text-warning font-semibold">{s.developingTopicsCount}</span> /{' '}
                            <span className="text-danger font-semibold">{s.needsImprovementTopicsCount}</span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <Button variant="secondary" size="sm" onClick={() => openStudentProfile(s.studentId)}>
                              {selectedStudentId === s.studentId ? 'Hide' : 'View Profile'}
                            </Button>
                          </td>
                        </tr>
                        {selectedStudentId === s.studentId && (
                          <tr className="bg-surface-2 border-t border-line">
                            <td colSpan={6} className="p-4">
                              {studentLoading && <Skeleton className="h-24 w-full rounded-lg" />}
                              {studentError && <div className="text-[12.5px] text-danger">⚠️ {studentError}</div>}
                              {!studentLoading && !studentError && studentDetail && (
                                <div className="flex flex-col gap-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="font-display text-[13.5px] font-bold text-foreground">
                                      {studentDetail.studentName} — Skill Profile
                                      <span className="text-[11px] font-normal text-muted ml-2">
                                        ({studentDetail.examsAnalyzed} exam{studentDetail.examsAnalyzed !== 1 ? 's' : ''} in scope: {studentDetail.scope === 'FACULTY_EXAMS' ? 'Your Exams' : 'All Exams'})
                                      </span>
                                    </div>
                                    {studentDetail.overallDifficultyWeightedPct !== null && (
                                      <Badge cls="b-blue">Weighted: {studentDetail.overallDifficultyWeightedPct}%</Badge>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {studentDetail.topics.map(t => {
                                      const tm = TREND_META[t.trend] || TREND_META.INSUFFICIENT_DATA;
                                      return (
                                        <div key={t.topic} className="bg-surface border border-line rounded-lg p-2.5">
                                          <div className="flex items-center justify-between gap-1.5 text-[12px] mb-1">
                                            <span className="font-semibold text-foreground truncate">{t.topic}</span>
                                            <span className="font-bold shrink-0" style={{ color: LEVEL_COLOR[t.level] }}>{t.accuracyPct}%</span>
                                          </div>
                                          <ProgressBar pct={t.accuracyPct} level={t.level} />
                                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] text-muted">
                                            <span>{t.earnedMarks}/{t.maxMarks}m</span>
                                            {tm.label && <Badge cls={tm.cls}>{tm.label}</Badge>}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                  {(studentDetail.questionTypes.length > 0 || studentDetail.tags.length > 0) && (
                                    <div className="flex flex-wrap gap-2">
                                      {studentDetail.questionTypes.map(qt => (
                                        <Badge key={qt.questionType} cls={LEVEL_BADGE[qt.level]}>
                                          {qt.questionType}: {qt.accuracyPct}%
                                        </Badge>
                                      ))}
                                      {studentDetail.tags.map(tag => (
                                        <Badge key={tag.tag} cls="b-purple">
                                          #{tag.tag}: {tag.accuracyPct}%
                                        </Badge>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
