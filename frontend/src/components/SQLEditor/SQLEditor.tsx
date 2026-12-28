import React from 'react';
import { Button } from '../ui';

export interface SqlQueryResult {
  error?: string | null;
  rows: Array<Record<string, unknown>>;
}

export interface SQLEditorProps {
  sql: string;
  onSqlChange: (val: string) => void;
  onReset?: () => void;
  onRun?: () => void;
  onSubmit?: () => void;
  result?: SqlQueryResult | null;
  isSubmitted?: boolean;
}

export default function SQLEditor({ sql, onSqlChange, onReset, onRun, onSubmit, result, isSubmitted }: SQLEditorProps) {
  return (
    <div className="bg-surface border border-line rounded-xl flex flex-col overflow-hidden shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3.5 bg-surface-2 border-b border-line">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-warning" />
          <span className="text-xs font-bold text-foreground">SQL Editor</span>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={onReset}>Reset</Button>
          <Button size="sm" variant="warning" onClick={onRun}>Run Query</Button>
          <Button size="sm" variant={isSubmitted ? 'success' : 'primary'} disabled={isSubmitted} onClick={onSubmit}>
            {isSubmitted ? 'Submitted' : 'Submit'}
          </Button>
        </div>
      </div>
      <textarea
        className="flex-1 bg-[#1E1B1E] font-mono text-[12.5px] leading-[1.7] text-[#F5F1F3] border-none outline-none p-4 resize-none min-h-[200px] [tab-size:2]"
        value={sql}
        onChange={ev => onSqlChange(ev.target.value)}
        spellCheck={false}
      />
      {result ? (
        <div className="p-3 border-t border-line">
          {result.error ? (
            <div className="text-danger font-mono text-[11.5px]">{result.error}</div>
          ) : (
            <>
              <div className="text-xs text-accent font-semibold mb-2">✓ {result.rows.length} row(s)</div>
              {result.rows.length > 0 && (
                <div className="overflow-x-auto border border-line rounded-lg">
                  <table className="w-full border-collapse font-mono text-[11.5px]">
                    <thead>
                      <tr>
                        {Object.keys(result.rows[0]).map(k => (
                          <th key={k} className="bg-surface-2 px-2.5 py-2 text-left text-[10.5px] text-muted border border-line font-sans font-bold">
                            {k}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.rows.map((row, i) => (
                        <tr key={i}>
                          {Object.values(row).map((v, j) => (
                            <td key={j} className="px-2.5 py-1.5 border border-line text-foreground">
                              {String(v)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="bg-[#171316] border-t border-[rgba(255,255,255,0.08)] px-4 py-3 font-mono text-[11.5px] leading-[1.6] min-h-[90px] text-[#A69CA1] italic">
          Run your SQL query to see results…
        </div>
      )}
    </div>
  );
}
