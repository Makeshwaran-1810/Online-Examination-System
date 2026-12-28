import React, { type ReactNode } from 'react';

interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  className?: string;
}

interface TableProps<T extends Record<string, unknown>> {
  columns: Column<T>[];
  rows: T[];
  empty?: ReactNode;
  rowKey?: (row: T) => string | number;
}

export function Table<T extends Record<string, unknown>>({
  columns,
  rows,
  empty = 'No records.',
  rowKey,
}: TableProps<T>) {
  return (
    <div className="overflow-x-auto border border-line rounded-lg">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-surface-2">
            {columns.map((c) => (
              <th
                key={c.key}
                className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase whitespace-nowrap"
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-3.5 py-6 text-center text-[13px] text-muted"
              >
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={rowKey ? rowKey(row) : i} className="transition-colors duration-150 hover:bg-surface-2">
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={['px-3.5 py-2.5 text-[13px] border-t border-line text-foreground', c.className].join(' ')}
                  >
                    {c.render ? c.render(row) : (row[c.key] as ReactNode)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default Table;
