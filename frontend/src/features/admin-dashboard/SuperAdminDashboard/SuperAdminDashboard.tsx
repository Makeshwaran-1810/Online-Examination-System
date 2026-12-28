import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Button, Card, CardHead, Spinner } from '../../../components/ui';
import { fetchExamResults } from '../../../services/resultService';
import { fetchStudents, fetchFaculty } from '../../../services/userService';
import type { User, Exam } from '../../../types';
import { Badge } from '@/components/Badge/Badge';

type Counts = { faculty: number; students: number; pending: number; certs: number | null };
const ZERO: Counts = { faculty: 0, students: 0, pending: 0, certs: null };

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatTime = (value?: string | null) => {
  if (!value) return '--:--';
  return new Date(value).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getTotalQuestions = (e: Exam) =>
  (e.mcqQ?.length || 0) +
  (e.codingP?.length || 0) +
  (e.sqlP?.length || 0) +
  (e.webP?.length || 0);

const getTotalMarks = (e: Exam) => {
  const sum = (arr?: { marks?: number }[]) =>
    (arr || []).reduce((t, q) => t + (q.marks || 0), 0);
  return sum(e.mcqQ) + sum(e.codingP) + sum(e.sqlP) + sum(e.webP);
};

export default function SuperAdminDashboard() {
  const { state, dispatch } = useAuth();
  const { exams, users } = state;
  const [counts, setCounts] = useState<Counts>(ZERO);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [students, faculty] = await Promise.all([fetchStudents(), fetchFaculty()]);
        const freshUsers: User[] = [...students, ...faculty];
        if (cancelled) return;
        const facultyCount = faculty.length;
        const studentCount = students.length;
        const pendingExams = exams.filter(e => e.status === 'pending_approval').length;
        const finalExams = exams.filter(e => e.isFinalExam);
        let certsIssued: number | null = 0;
        if (finalExams.length > 0) {
          try {
            const lists = await Promise.all(finalExams.map(e => fetchExamResults(e.id)));
            if (!cancelled) certsIssued = lists.flat().filter(r => r.certificateIssued).length;
          } catch {
            if (!cancelled) certsIssued = null;
          }
        }
        if (cancelled) return;
        setCounts({ faculty: facultyCount, students: studentCount, pending: pendingExams, certs: certsIssued });
        dispatch({ type: 'SET', payload: { users: freshUsers } });
        setLoading(false);
      } catch {
        if (cancelled) return;
        setCounts(users.length > 0 ? {
          faculty: users.filter(u => u.role === 'faculty').length,
          students: users.filter(u => u.role === 'student').length,
          pending: exams.filter(e => e.status === 'pending_approval').length,
          certs: null,
        } : ZERO);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams, users.length]);

  const pendingExams = React.useMemo(() => exams.filter(e => e.status === 'pending_approval'), [exams]);
  const activeCount = React.useMemo(() => exams.filter(e => e.status === 'active').length, [exams]);
  const closedCount = React.useMemo(() => exams.filter(e => e.status === 'closed').length, [exams]);
  const draftCount = React.useMemo(() => exams.filter(e => e.status === 'draft').length, [exams]);

  return (
    <div className="flex flex-col gap-5">
      {/* Page lead */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[24px] font-semibold text-foreground tracking-[-0.015em] m-0 leading-tight">
            Administration overview
          </h2>
          <p className="text-[13.5px] text-muted mt-1 m-0 max-w-[60ch]">
            Oversee faculty, students, examination approvals, and certificates across AssessIQ.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge cls="b-green">{activeCount} active</Badge>
          <Badge cls="b-yellow">{counts.pending} pending</Badge>
          <Badge cls="b-purple">{draftCount} draft</Badge>
          <Badge cls="b-red">{closedCount} closed</Badge>
        </div>
      </div>

      {/* Single hairline-divided metric ledger */}
      <div className="bg-surface border border-line rounded-lg shadow-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-line overflow-hidden">
        {([
          { label: 'Faculty members', value: loading ? <Spinner size={18} /> : counts.faculty, icon: 'ti-user-star', color: 'var(--ac)' },
          { label: 'Students', value: loading ? <Spinner size={18} /> : counts.students, icon: 'ti-users', color: 'var(--ac3)' },
          { label: 'Awaiting approval', value: counts.pending, icon: 'ti-clipboard-check', color: 'var(--warn)' },
          { label: 'Certificates issued', value: counts.certs ?? '—', icon: 'ti-certificate', color: 'var(--ac2)' },
        ] as const).map((m, i) => (
          <div
            key={m.label}
            className={`px-5 py-4.5 flex flex-col justify-between gap-2 ${i % 2 === 1 ? 'border-l border-line lg:border-l-0' : ''}`}
          >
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

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-4 items-start">
        <Card className="mb-0">
          <CardHead
            title="Exams awaiting approval"
            subtitle="Review submitted assessments before publishing them to students."
            action={<Badge cls="b-yellow">{pendingExams.length} pending</Badge>}
          />
          {pendingExams.length === 0 ? (
            <div className="text-center py-9 text-[13px] text-muted border-t border-line">
              No exams are waiting for review right now.
            </div>
          ) : (
            <div className="border-t border-line divide-y divide-line">
              {pendingExams.slice(0, 5).map(e => {
                const totalQ = getTotalQuestions(e);
                const marks = getTotalMarks(e);
                return (
                  <div key={e.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-[14.5px] text-foreground leading-snug">{e.title}</div>
                      <div className="text-[12px] text-muted mt-1 leading-relaxed">
                        {e.createdBy || 'Faculty'} · {e.mode.toUpperCase()} · {e.duration} min · {totalQ} questions · {marks} marks
                      </div>
                      <div className="text-[12px] text-muted mt-0.5 tabular-nums">
                        {formatDate(e.startTime)}, {formatTime(e.startTime)} to {formatTime(e.endTime)}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {(e.mcqQ?.length || 0) > 0 && <Badge cls="b-blue">{e.mcqQ.length} MCQ</Badge>}
                        {(e.codingP?.length || 0) > 0 && <Badge cls="b-green">{e.codingP.length} Coding</Badge>}
                        {(e.sqlP?.length || 0) > 0 && <Badge cls="b-yellow">{e.sqlP.length} SQL</Badge>}
                        {(e.webP?.length || 0) > 0 && <Badge cls="b-purple">{e.webP.length} Web</Badge>}
                        {e.webcamEnabled && <Badge cls="b-purple">Proctored</Badge>}
                        {e.isFinalExam && <Badge cls="b-red">Final exam</Badge>}
                      </div>
                    </div>
                    <Button variant="primary" size="sm" onClick={() => dispatch({ type: 'SET', payload: { page: 'examapprovals' } })}>
                      Review
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="mb-0">
          <CardHead title="Shortcuts" subtitle="Common administrative actions" />
          <div className="border-t border-line divide-y divide-line">
            {([
              { id: 'faculty', icon: 'ti-user-star', label: 'Manage faculty', hint: 'Accounts and edit permissions' },
              { id: 'students', icon: 'ti-users', label: 'Manage students', hint: 'Enrollment and bulk upload' },
              { id: 'examapprovals', icon: 'ti-clipboard-check', label: 'Review exam approvals', hint: 'Approve or return drafts' },
              { id: 'exammanagement', icon: 'ti-clipboard-list', label: 'All examinations', hint: 'Status and schedules' },
              { id: 'certificates', icon: 'ti-certificate', label: 'Issue certificates', hint: 'Final exam recipients' },
              { id: 'skillgaps', icon: 'ti-target', label: 'Skill gap analytics', hint: 'Topic mastery across classes' },
            ] as const).map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => dispatch({ type: 'SET', payload: { page: item.id } })}
                className="w-full py-2.5 px-1 flex items-center gap-3 text-left bg-transparent border-0 cursor-pointer group hover:bg-surface-2 rounded-md transition-colors"
              >
                <i className={`ti ${item.icon} text-[16px] text-primary shrink-0`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-foreground group-hover:text-primary transition-colors">
                    {item.label}
                  </span>
                  <span className="block text-[11.5px] text-muted truncate">{item.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
