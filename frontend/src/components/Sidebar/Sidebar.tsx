import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { logout as authLogout } from '../../services/authService';
import { clearActiveAdaptiveSessionRef } from '../../services/adaptiveService';
import { checkAccess } from '../../utils/helpers';
import { LogoMark } from '../Logo/Logo';

const ROLE_LABEL: Record<string, string> = { superadmin: 'Head Admin', faculty: 'Faculty', student: 'Student' };
const PANEL_LABEL: Record<string, string> = { superadmin: 'Head Admin', faculty: 'Faculty portal', student: 'Student portal' };

interface NavItem {
  id: string;
  ico: string;
  lbl: string;
  badge?: number | null;
  liveBadge?: boolean;
}

interface NavSection {
  sec: string;
  items: NavItem[];
}

export interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export default function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const { state, dispatch } = useAuth();
  const { role, userName, page, exams, examHistory } = state;
  const isSuperAdmin = role === 'superadmin';
  const isFaculty = role === 'faculty';
  const liveCount = exams.filter(e => e.status === 'active' && checkAccess(e).ok).length;
  const pendingApprovals = exams.filter(e => e.status === 'pending_approval').length;
  const facultyDraftCount = exams.filter(e => e.status === 'draft' || e.status === 'rejected').length;

  const superAdminNav: NavSection[] = [
    { sec: 'Overview', items: [{ id: 'dashboard', ico: 'ti-dashboard', lbl: 'Dashboard' }, { id: 'examapprovals', ico: 'ti-clipboard-check', lbl: 'Exam approvals', badge: pendingApprovals > 0 ? pendingApprovals : null }, { id: 'exammanagement', ico: 'ti-clipboard-list', lbl: 'Exam management' }] },
    { sec: 'People', items: [{ id: 'faculty', ico: 'ti-user-star', lbl: 'Faculty' }, { id: 'students', ico: 'ti-users', lbl: 'Students' }] },
    { sec: 'Assessments', items: [{ id: 'questions', ico: 'ti-question-mark', lbl: 'Question bank' }, { id: 'results', ico: 'ti-chart-bar', lbl: 'Results' }, { id: 'analytics', ico: 'ti-chart-line', lbl: 'Analytics' }, { id: 'skillgaps', ico: 'ti-target', lbl: 'Skill gaps' }, { id: 'performancereports', ico: 'ti-report-analytics', lbl: 'Performance Reports' }, { id: 'adaptive', ico: 'ti-adjustments-horizontal', lbl: 'Adaptive Engine' }, { id: 'plagiarism', ico: 'ti-copy-check', lbl: 'Plagiarism' }, { id: 'certificates', ico: 'ti-certificate', lbl: 'Certificates' }] },
    { sec: 'Monitoring', items: [{ id: 'livemonitor', ico: 'ti-eye', lbl: 'Live monitor', liveBadge: liveCount > 0 }] },
    { sec: 'Account', items: [{ id: 'profile', ico: 'ti-user', lbl: 'My profile' }] },
  ];
  const facultyNav: NavSection[] = [
    { sec: 'Overview', items: [{ id: 'dashboard', ico: 'ti-dashboard', lbl: 'Dashboard' }] },
    { sec: 'Assessments', items: [{ id: 'questions', ico: 'ti-question-mark', lbl: 'Question bank' }, { id: 'exams', ico: 'ti-clipboard-list', lbl: 'Exam config' }, { id: 'peerapprovals', ico: 'ti-clipboard-check', lbl: 'Approval center', badge: facultyDraftCount || null }] },
    { sec: 'Monitoring', items: [{ id: 'livemonitor', ico: 'ti-eye', lbl: 'Live monitor', liveBadge: liveCount > 0 }] },
    { sec: 'Academic', items: [{ id: 'students', ico: 'ti-users', lbl: 'Students' }, { id: 'results', ico: 'ti-chart-bar', lbl: 'Results' }, { id: 'analytics', ico: 'ti-chart-line', lbl: 'Analytics' }, { id: 'skillgaps', ico: 'ti-target', lbl: 'Skill gaps' }, { id: 'performancereports', ico: 'ti-report-analytics', lbl: 'Performance Reports' }, { id: 'adaptive', ico: 'ti-adjustments-horizontal', lbl: 'Adaptive Engine' }, { id: 'plagiarism', ico: 'ti-copy-check', lbl: 'Plagiarism' }] },
    { sec: 'Account', items: [{ id: 'profile', ico: 'ti-user', lbl: 'My profile' }] },
  ];
  const studentNav: NavSection[] = [
    { sec: 'Overview', items: [{ id: 'dashboard', ico: 'ti-dashboard', lbl: 'Dashboard' }, { id: 'profile', ico: 'ti-user', lbl: 'My profile' }] },
    { sec: 'Examinations', items: [
        { id: 'exam', ico: 'ti-pencil', lbl: 'Take exam', liveBadge: liveCount > 0 },
        { id: 'myresults', ico: 'ti-chart-bar', lbl: 'My results', badge: examHistory.length > 0 ? examHistory.length : null },
        { id: 'examanalysis', ico: 'ti-chart-line', lbl: 'Performance analysis', badge: null },
        { id: 'performancereport', ico: 'ti-report-analytics', lbl: 'Performance Report', badge: null },
        { id: 'mycertificates', ico: 'ti-certificate', lbl: 'Certificates', badge: examHistory.filter(h => h.certificateIssued).length > 0 ? examHistory.filter(h => h.certificateIssued).length : null },
      ] },
    { sec: 'Account', items: [{ id: 'chpw', ico: 'ti-lock', lbl: 'Change password' }] },
  ];
  const nav = isSuperAdmin ? superAdminNav : isFaculty ? facultyNav : studentNav;

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-30 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <nav
        aria-label="Primary navigation"
        className={[
          'fixed lg:static inset-y-0 left-0 z-40 w-60 bg-surface border-r border-line flex flex-col shrink-0',
          'transition-transform duration-200 lg:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
      >
        <div className="px-4 py-4 border-b border-line flex items-center gap-2.5">
          <div className="w-8.5 h-8.5 rounded-md bg-primary flex items-center justify-center shrink-0">
            <LogoMark size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[19px] font-semibold text-foreground tracking-[-0.02em] leading-tight">
              AssessIQ
            </div>
            <div className="text-[11px] text-muted font-medium truncate">
              {PANEL_LABEL[role] || 'Portal'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="lg:hidden w-7 h-7 rounded-md bg-surface-2 border border-line text-muted flex items-center justify-center cursor-pointer hover:text-foreground"
          >
            <i className="ti ti-x text-sm" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 px-2.5 py-3 overflow-y-auto flex flex-col gap-3">
          {nav.map(s => (
            <div key={s.sec}>
              <div className="text-[11px] text-faint font-medium px-2.5 pb-1">{s.sec}</div>
              <div className="flex flex-col gap-0.5">
                {s.items.map(item => {
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => { dispatch({ type: 'GOTO_PAGE', page: item.id }); onClose?.(); }}
                      className={[
                        'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md cursor-pointer text-[13px] transition-colors duration-150 relative text-left border-0',
                        active
                          ? 'bg-primary-light text-primary font-semibold'
                          : 'bg-transparent text-muted font-medium hover:bg-surface-2 hover:text-foreground',
                      ].join(' ')}
                    >
                      {active && <span className="absolute left-0 top-[22%] h-[56%] w-[3px] bg-primary rounded-r-sm" aria-hidden="true" />}
                      <i className={`ti ${item.ico} text-[15px] shrink-0`} aria-hidden="true" />
                      <span className="truncate">{item.lbl}</span>
                      {item.liveBadge && (
                        <span className="ml-auto inline-flex items-center gap-1 bg-[rgba(185,28,28,0.1)] text-danger text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-danger animate-blink" />Live
                        </span>
                      )}
                      {item.badge && (
                        <span className="ml-auto bg-primary text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="px-2.5 py-3 border-t border-line">
          <button
            type="button"
            title="Sign out of AssessIQ"
            aria-label="Sign out"
            className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-md cursor-pointer transition-colors duration-150 hover:bg-surface-2 border-0 bg-transparent"
            onClick={async () => {
              clearActiveAdaptiveSessionRef();
              await authLogout();
              dispatch({ type: 'LOGOUT' });
            }}
          >
            <div className="w-7.5 h-7.5 rounded-full bg-primary-light text-primary flex items-center justify-center text-xs font-bold font-sans shrink-0">
              {(userName || 'U')[0]}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold text-foreground truncate">{userName}</div>
              <div className="text-[11px] text-muted truncate">{ROLE_LABEL[role] || 'Student'} · Sign out</div>
            </div>
            <i className="ti ti-logout ml-auto text-muted text-sm shrink-0" aria-hidden="true" />
          </button>
        </div>
      </nav>
    </>
  );
}
