import React from 'react';
import { Button } from '../ui';

const LANGS = [
  { id: 'python', c: '#3b82f6', lbl: 'Python' },
  { id: 'javascript', c: '#f59e0b', lbl: 'JS' },
  { id: 'java', c: '#ef4444', lbl: 'Java' },
  { id: 'cpp', c: '#8b5cf6', lbl: 'C++' },
];

export type TestResult = 'pass' | 'fail' | null;

export interface CodeEditorProps {
  code: string;
  lang: string;
  onLangChange: (lang: string) => void;
  onChange: (val: string) => void;
  onReset?: () => void;
  onRunTests?: () => void;
  onSubmit?: () => void;
  testResults?: TestResult[];
  isRunning?: boolean;
  isSubmitted?: boolean;
}

export default function CodeEditor({
  code,
  lang,
  onLangChange,
  onChange,
  onReset,
  onRunTests,
  onSubmit,
  testResults,
  isRunning,
  isSubmitted,
}: CodeEditorProps) {
  const trs = testResults || [];
  const allPass = trs.length > 0 && trs.every(t => t === 'pass');
  return (
    <div className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3.5 bg-surface-2 border-b border-line">
        <div className="flex gap-1.5 flex-wrap">
          {LANGS.map(l => (
            <button
              key={l.id}
              type="button"
              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer font-sans inline-flex items-center gap-1.5 transition-colors ${
                lang === l.id
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface border-line-strong text-muted hover:border-primary hover:text-foreground'
              }`}
              onClick={() => onLangChange(l.id)}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: l.c }} />
              {l.lbl}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={onReset} title="Reset">
            <i className="ti ti-refresh" aria-hidden="true" />
          </Button>
          <Button size="sm" variant="warning" disabled={isRunning} onClick={onRunTests}>
            {isRunning ? 'Running…' : 'Run Tests'}
          </Button>
          <Button size="sm" variant={isSubmitted ? 'success' : 'primary'} disabled={isSubmitted} onClick={onSubmit}>
            {isSubmitted ? 'Submitted' : 'Submit'}
          </Button>
        </div>
      </div>
      <textarea
        className="flex-1 bg-[#1E1B1E] font-mono text-[12.5px] leading-[1.7] text-[#F5F1F3] border-none outline-none p-4 resize-none min-h-[260px] [tab-size:2]"
        value={code}
        onChange={ev => onChange(ev.target.value)}
        spellCheck={false}
      />
      <div
        className={`bg-[#171316] border-t border-[rgba(255,255,255,0.08)] px-4 py-3 font-mono text-[11.5px] leading-[1.6] min-h-[90px] max-h-[150px] overflow-y-auto whitespace-pre-wrap ${
          trs.length === 0 ? 'text-[#A69CA1] italic' : allPass ? 'text-[#2DD4BF]' : 'text-[#F87171]'
        }`}
      >
        {trs.length === 0
          ? 'Run tests to see output…'
          : trs
              .map(
                (r, i) =>
                  `${r === 'pass' ? '✓ ' : r === 'fail' ? '✗ ' : '• '}Test ${i + 1}: ${
                    r === 'pass' ? 'PASSED' : r === null ? 'Pending…' : 'FAILED'
                  }`,
              )
              .join('\n') +
            '\n' +
            (trs.every(t => t !== null)
              ? allPass
                ? 'All public tests passed.'
                : `${trs.filter(r => r === 'pass').length}/${trs.length} passed.`
              : 'Running…')}
      </div>
    </div>
  );
}
