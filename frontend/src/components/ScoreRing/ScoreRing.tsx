import React from 'react';

export interface ScoreRingProps {
  pct: number;
  size?: number;
  stroke?: number;
}

export default function ScoreRing({ pct, size = 112, stroke = 10 }: ScoreRingProps) {
  const clamped = Math.min(Math.max(pct, 0), 100);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = clamped >= 80 ? 'var(--ac3)' : clamped >= 60 ? 'var(--ac)' : 'var(--danger)';
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--s2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={`${(clamped / 100) * c} ${c}`}
          strokeLinecap="round"
          className="transition-[stroke-dasharray] duration-700 ease-in-out"
        />
      </svg>
      <div className="absolute text-center">
        <div className="font-display text-[22px] font-extrabold leading-none" style={{ color }}>
          {clamped}%
        </div>
        <div className="text-[10px] text-muted mt-0.5">Score</div>
      </div>
    </div>
  );
}
