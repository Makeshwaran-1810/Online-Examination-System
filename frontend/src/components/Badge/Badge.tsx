import React, { type ReactNode, type HTMLAttributes } from 'react';
import type { Difficulty } from '../../types';

const VARIANTS: Record<string, string> = {
  'b-blue': 'bg-primary-light text-primary',
  'b-green': 'bg-[rgba(15,118,110,0.11)] text-accent',
  'b-red': 'bg-[rgba(185,28,28,0.1)] text-danger',
  'b-yellow': 'bg-[rgba(180,83,9,0.11)] text-warning',
  'b-purple': 'bg-surface-3 text-foreground',
};
const DIFF_VARIANTS: Record<Difficulty, string> = {
  Easy: VARIANTS['b-green'],
  Medium: VARIANTS['b-yellow'],
  Hard: VARIANTS['b-red'],
};
const BASE = 'inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold';

export const DiffBadge = ({ d }: { d: Difficulty }) => (
  <span className={`${BASE} ${DIFF_VARIANTS[d]}`}>{d}</span>
);

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  cls: string;
  children: ReactNode;
}

export const Badge = ({ cls, children, className = '', ...rest }: BadgeProps) => (
  <span {...rest} className={`${BASE} ${VARIANTS[cls] || ''} ${className}`}>{children}</span>
);
