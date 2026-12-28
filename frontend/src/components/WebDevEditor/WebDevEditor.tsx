import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Button } from '../ui';

const TABS = [
  { id: 'html', lbl: 'HTML', c: '#f59e0b' },
  { id: 'css', lbl: 'CSS', c: '#3b82f6' },
  { id: 'js', lbl: 'JS', c: '#0F766E' },
];

export interface WebDevCode {
  html?: string;
  css?: string;
  js?: string;
  [key: string]: string | undefined;
}

export interface WebDevEditorProps {
  code: WebDevCode;
  onCodeChange: (tab: string, val: string) => void;
  onSubmit?: () => void;
  isSubmitted?: boolean;
}

export default function WebDevEditor({ code, onCodeChange, onSubmit, isSubmitted }: WebDevEditorProps) {
  const [activeTab, setActiveTab] = useState('html');
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const updatePreview = useCallback(() => {
    if (!iframeRef.current) return;
    const sTag = 'sc' + 'ript';
    const html = `<!DOCTYPE html><html><head><style>${code.css || ''}</style></head><body>${code.html || ''}<${sTag}>${code.js || ''}</${sTag}></body></html>`;
    try {
      const d = iframeRef.current.contentDocument;
      if (d) {
        d.open();
        d.write(html);
        d.close();
      }
    } catch {
      /* ignore preview render errors */
    }
  }, [code]);

  useEffect(() => {
    updatePreview();
  }, [code, updatePreview]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-325 mx-auto">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap gap-1.5 items-center">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer flex items-center gap-1.5 transition-colors font-sans ${
                activeTab === t.id
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface border-line-strong text-muted hover:border-primary hover:text-foreground'
              }`}
              onClick={() => setActiveTab(t.id)}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.c }} />
              {t.lbl}
            </button>
          ))}
          <Button size="sm" variant={isSubmitted ? 'success' : 'primary'} className="ml-auto" disabled={isSubmitted} onClick={onSubmit}>
            {isSubmitted ? 'Submitted' : 'Submit'}
          </Button>
        </div>
        <div className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden shadow-card flex-1">
          <textarea
            className="flex-1 bg-[#1E1B1E] font-mono text-[12.5px] leading-[1.7] text-[#F5F1F3] border-none outline-none p-4 resize-none min-h-[320px] [tab-size:2]"
            value={code[activeTab] || ''}
            onChange={ev => onCodeChange(activeTab, ev.target.value)}
            spellCheck={false}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="text-[13px] font-bold text-foreground flex items-center gap-1.5">
            <i className="ti ti-eye text-primary" aria-hidden="true" />
            Live Preview
          </div>
          <Button size="sm" variant="secondary" onClick={updatePreview}>
            Refresh
          </Button>
        </div>
        <div className="flex-1 bg-white rounded-xl overflow-hidden border border-line min-h-[400px]">
          <iframe ref={iframeRef} title="preview" sandbox="allow-scripts" className="w-full h-full min-h-[400px] border-none" />
        </div>
      </div>
    </div>
  );
}
