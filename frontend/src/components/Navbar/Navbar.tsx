import React from 'react';
import { useAuth } from '../../context/AuthContext';

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  questions: 'Question bank',
  exams: 'Exam configuration',
  peerapprovals: 'Approval center',
  examapprovals: 'Exam approvals',
  exammanagement: 'Exam management',
  livemonitor: 'Live monitor',
  results: 'Results',
  analytics: 'Analytics',
  skillgaps: 'Skill gap analytics',
  performancereports: 'Performance Reports',
  adaptive: 'Adaptive Assessment',
  plagiarism: 'Plagiarism detection',
  students: 'Students',
  faculty: 'Faculty',
  certificates: 'Certificates',
  exam: 'Take exam',
  myresults: 'My results',
  examanalysis: 'Performance analysis',
  performancereport: 'Performance Report',
  mycertificates: 'Certificates',
  profile: 'My profile',
  chpw: 'Change password',
};

export interface NavbarProps {
  onMenuClick?: () => void;
}

export default function Navbar({ onMenuClick }: NavbarProps) {
  const { state, dispatch } = useAuth();
  const isDark = state.theme === 'dark';

  const toggleTheme = () => dispatch({ type: 'SET', payload: { theme: isDark ? 'light' : 'dark' } });

  return (
    <header className="bg-surface border-b border-line h-14 px-4 sm:px-6 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="lg:hidden w-8.5 h-8.5 rounded-md border border-line-strong bg-surface-2 text-foreground cursor-pointer flex items-center justify-center shrink-0 hover:bg-surface-3 hover:border-primary"
        >
          <i className="ti ti-menu-2 text-[17px]" aria-hidden="true" />
        </button>
        <h1 className="font-display text-[19px] sm:text-[21px] font-semibold text-foreground tracking-[-0.01em] truncate m-0 leading-none">
          {PAGE_TITLES[state.page] || 'Portal'}
        </h1>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <span className="hidden md:inline text-[11.5px] text-faint whitespace-nowrap">
          Assess. Analyze. Improve.
        </span>
        <button
          type="button"
          className="w-8 h-8 rounded-md border border-line bg-surface-2 text-foreground cursor-pointer flex items-center justify-center transition-colors duration-150 hover:bg-surface-3 hover:border-primary"
          onClick={toggleTheme}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle light/dark theme"
        >
          <i className={`ti ${isDark ? 'ti-sun' : 'ti-moon'} text-[15px]`} aria-hidden="true" />
        </button>
        <div
          className="w-7.5 h-7.5 rounded-full bg-primary flex items-center justify-center text-xs font-semibold text-white font-sans shrink-0"
          aria-hidden="true"
        >
          {(state.userName || 'U')[0]}
        </div>
      </div>
    </header>
  );
}
