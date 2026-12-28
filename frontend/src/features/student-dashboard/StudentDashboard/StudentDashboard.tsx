import React from 'react';
import { useAuth } from '../../../context/AuthContext';
import { checkAccess } from '../../../utils/helpers';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button } from '@/components/ui';
import StudentSkillGapSection from './StudentSkillGapSection';

export default function StudentDashboard() {
  const { state, dispatch } = useAuth();
  const { exams, examHistory, userName, currentUser } = state;
  const liveExams = exams.filter(e => e.status === 'active');
  const submittedExamIds = new Set(examHistory.map(r => r.examId));
  const openCount = liveExams.filter(e => checkAccess(e).ok && !submittedExamIds.has(e.id)).length;
  const upcomingCount = liveExams.filter(e => checkAccess(e).status === 'upcoming' && !submittedExamIds.has(e.id)).length;
  const visibleHistory = examHistory.filter(r => r.showResult !== false);
  const passedCount = visibleHistory.filter(r => r.pass).length;
  const avgScore =
    visibleHistory.length > 0
      ? Math.round(visibleHistory.reduce((s, r) => s + r.pct, 0) / visibleHistory.length)
      : null;

  const firstName = (userName || 'Student').split(' ')[0];

  return (
    <div className="flex flex-col gap-5">
      {/* Editorial greeting header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[26px] font-semibold text-foreground tracking-[-0.015em] m-0 leading-tight truncate">
            Welcome back, {firstName}
          </h2>
          <p className="text-[13px] text-muted mt-1 m-0">
            {currentUser?.roll || 'Student'} · {currentUser?.branch || 'AssessIQ'}
            {openCount > 0 ? ` · ${openCount} open exam${openCount !== 1 ? 's' : ''} ready` : ''}
            {upcomingCount > 0 ? ` · ${upcomingCount} upcoming` : ''}
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => dispatch({ type: 'GOTO_PAGE', page: 'exam' })}>
          <i className="ti ti-pencil" aria-hidden="true" />
          Take exam
        </Button>
      </div>

      {/* Hairline-divided KPI strip (real data only) */}
      <div className="bg-surface border border-line rounded-lg shadow-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden">
        {([
          { label: 'Exams taken', value: examHistory.length, icon: 'ti-file-text', color: 'var(--ac)' },
          { label: 'Average score', value: avgScore !== null ? `${avgScore}%` : '—', icon: 'ti-chart-bar', color: 'var(--ac2)' },
          { label: 'Passed exams', value: visibleHistory.length > 0 ? `${passedCount}/${visibleHistory.length}` : '—', icon: 'ti-circle-check', color: 'var(--ac3)' },
        ] as const).map(m => (
          <div key={m.label} className="px-5 py-4.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2 text-[12.5px] text-muted font-medium">
              <span>{m.label}</span>
              <i className={`ti ${m.icon} text-[15px]`} style={{ color: m.color }} aria-hidden="true" />
            </div>
            <div className="font-sans text-[28px] font-semibold tracking-[-0.025em] leading-none text-foreground tabular-nums">
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Skill Gap Analysis Dashboard */}
      <StudentSkillGapSection studentId={currentUser?.id} refreshKey={examHistory.length} />

      {/* Recent Results & Available Exams */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <Card className="mb-0">
          <CardHead
            title="Recent results"
            subtitle={examHistory.length > 0 ? `Latest ${Math.min(examHistory.length, 3)} attempt${examHistory.length !== 1 ? 's' : ''}` : undefined}
            action={
              <Button variant="secondary" size="sm" onClick={() => dispatch({ type: 'GOTO_PAGE', page: 'myresults' })}>
                View all
              </Button>
            }
          />
          {examHistory.length === 0 ? (
            <div className="text-center py-7 text-[13px] text-muted border-t border-line">
              Results appear here once you complete an exam.
            </div>
          ) : (
            <div className="border-t border-line divide-y divide-line">
              {examHistory.slice(0, 3).map((r, i) => {
                const hidden = r.showResult === false;
                const scoreColor = hidden ? 'text-muted' : r.pass ? 'text-accent' : 'text-danger';
                return (
                  <div key={r.id ?? i} className="flex items-center gap-3.5 py-3">
                    <div
                      className={`font-sans w-13 h-10 rounded-md bg-surface-2 border border-line flex items-center justify-center font-semibold shrink-0 text-[13px] tabular-nums ${scoreColor}`}
                    >
                      {hidden ? <i className="ti ti-lock text-sm" aria-hidden="true" /> : `${r.pct}%`}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-[13.5px] text-foreground truncate">{r.examTitle}</div>
                      <div className="text-[11.5px] text-muted">
                        {r.date}
                        {!hidden && ` · Grade ${r.grade}`}
                      </div>
                    </div>
                    {hidden ? (
                      <Badge cls="b-yellow">Hidden</Badge>
                    ) : (
                      <Badge cls={r.pass ? 'b-green' : 'b-red'}>{r.pass ? 'Pass' : 'Fail'}</Badge>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="mb-0">
          <CardHead
            title="Available exams"
            subtitle="Open and upcoming scheduled assessments"
            action={
              <Button variant="primary" size="sm" onClick={() => dispatch({ type: 'GOTO_PAGE', page: 'exam' })}>
                View all
              </Button>
            }
          />
          {liveExams.length === 0 ? (
            <div className="text-center py-7 text-[13px] text-muted border-t border-line">
              No exams scheduled right now.
            </div>
          ) : (
            <div className="border-t border-line divide-y divide-line">
              {liveExams.slice(0, 4).map(e => {
                const a = checkAccess(e);
                const submitted = submittedExamIds.has(e.id);
                return (
                  <div key={e.id} className="flex items-center gap-3 py-3">
                    <div
                      className={`w-[3px] rounded-full self-stretch shrink-0 ${
                        submitted ? 'bg-primary' : a.ok ? 'bg-accent' : a.status === 'upcoming' ? 'bg-warning' : 'bg-line-strong'
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-[13.5px] text-foreground truncate">{e.title}</div>
                      <div className="text-[11.5px] text-muted">
                        {e.date || 'Open'} · {e.duration} min · {e.mode.toUpperCase()}
                      </div>
                    </div>
                    <Badge cls={submitted ? 'b-blue' : a.ok ? 'b-green' : a.status === 'upcoming' ? 'b-yellow' : 'b-red'}>
                      {submitted ? 'Done' : a.ok ? 'Open' : a.status === 'upcoming' ? 'Upcoming' : 'Closed'}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
