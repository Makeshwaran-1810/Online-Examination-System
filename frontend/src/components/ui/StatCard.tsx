import React, { type ReactNode } from 'react';

interface StatCardProps {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  accent?: string;
  className?: string;
}

export function StatCard({ icon, label, value, accent = 'var(--ac)', className = '' }: StatCardProps) {
  return (
    <div
      className={`bg-surface border border-line rounded-lg px-4.5 py-4 flex items-center gap-3.5 shadow-card ${className}`}
    >
      <div
        className="w-9.5 h-9.5 rounded-md flex items-center justify-center text-[17px] shrink-0"
        style={{ background: `color-mix(in srgb, ${accent} 10%, transparent)`, color: accent }}
        aria-hidden="true"
      >
        {icon}
      </div>
      <div className="min-w-0">
        <div className="font-sans text-[24px] font-semibold leading-none tracking-[-0.02em] text-foreground tabular-nums">
          {value}
        </div>
        <div className="text-[12px] text-muted mt-1 truncate">{label}</div>
      </div>
    </div>
  );
}

export default StatCard;
