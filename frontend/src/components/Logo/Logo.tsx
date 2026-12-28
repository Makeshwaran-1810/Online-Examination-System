import React from 'react';

/**
 * AssessIQ brand mark — crisp SVG academic cap mark for burgundy/white UI.
 */
export function LogoMark({ size = 22, color = '#ffffff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none"
      xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M16 5 30 11 16 17 2 11 16 5Z" fill={color} />
      <path d="M8 14.2v5.1c0 2.2 3.6 4 8 4s8-1.8 8-4v-5.1L16 18 8 14.2Z"
        fill={color} opacity="0.82" />
      <path d="M27.5 11.6v5.4" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="27.5" cy="18.4" r="1.5" fill={color} />
    </svg>
  );
}

/**
 * Full AssessIQ typographic lockup (mark + serif wordmark + tagline).
 */
export function LogoFull({ className = '' }: { maxWidth?: number; className?: string }) {
  return (
    <div className={['flex flex-col items-center text-center', className].join(' ')}>
      <div className="flex items-center gap-2.5 mb-2">
        <div className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center shrink-0">
          <LogoMark size={24} />
        </div>
        <span className="font-display text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-none">
          AssessIQ
        </span>
      </div>
      <div className="text-[12.5px] font-medium text-primary">
        Assess. Analyze. Improve.
      </div>
      <div className="text-[12px] text-muted mt-1 leading-snug max-w-72">
        Intelligent Coding Assessment and Skill Evaluation Platform
      </div>
    </div>
  );
}

export default LogoMark;
