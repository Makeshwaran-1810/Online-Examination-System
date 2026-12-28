import React, { type ReactNode } from 'react';

type Tone = 'blue' | 'green' | 'red' | 'yellow' | 'purple';

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}

const TONES: Record<Tone, string> = {
  blue: 'bg-primary-light text-primary',
  green: 'bg-[rgba(15,118,110,0.11)] text-accent',
  red: 'bg-[rgba(185,28,28,0.1)] text-danger',
  yellow: 'bg-[rgba(180,83,9,0.11)] text-warning',
  purple: 'bg-surface-3 text-foreground',
};

export function Badge({ tone = 'blue', children, className = '' }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold',
        TONES[tone],
        className,
      ].join(' ')}
    >
      {children}
    </span>
  );
}

export default Badge;
