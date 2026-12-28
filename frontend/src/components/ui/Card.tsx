import React, { type ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = '' }: CardProps) {
  return (
    <div
      className={[
        'bg-surface border border-line rounded-lg p-5 mb-4 shadow-card',
        className,
      ].join(' ')}
    >
      {children}
    </div>
  );
}

interface CardHeadProps {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function CardHead({ title, subtitle, action, className = '' }: CardHeadProps) {
  return (
    <div className={['flex flex-wrap items-baseline justify-between gap-2 mb-4', className].join(' ')}>
      <div className="min-w-0">
        <div className="font-display text-[17px] font-semibold text-foreground tracking-[-0.01em] leading-snug">
          {title}
        </div>
        {subtitle && <div className="text-[12.5px] text-muted mt-0.5 leading-snug">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

export default Card;
