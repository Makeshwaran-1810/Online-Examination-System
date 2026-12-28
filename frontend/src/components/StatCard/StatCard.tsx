import React, { type ReactNode, type CSSProperties } from 'react';

export interface StatCardProps {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  color: string;
}

export default function StatCard({ icon, label, value, color }: StatCardProps) {
  return (
    <div
      className="relative overflow-hidden bg-surface border border-line rounded-xl p-4.5 shadow-card after:content-[''] after:absolute after:top-0 after:left-0 after:right-0 after:h-[2px] after:bg-[var(--sc,var(--ac))]"
      style={{ '--sc': color } as CSSProperties}
    >
      <div className="w-9 h-9 rounded-lg flex items-center justify-center text-base mb-2.5" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>{icon}</div>
      <div className="font-display text-[24px] font-extrabold leading-none mb-1" style={{ color }}>{value}</div>
      <div className="text-[11.5px] text-muted">{label}</div>
    </div>
  );
}
