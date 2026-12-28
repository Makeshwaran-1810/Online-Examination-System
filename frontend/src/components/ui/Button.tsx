import React, { type ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'success' | 'warning';
type Size = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-primary text-white border border-primary hover:bg-secondary hover:border-secondary',
  secondary:
    'bg-surface text-foreground border border-line-strong hover:bg-surface-2 hover:border-primary',
  danger:
    'bg-[rgba(185,28,28,0.06)] text-danger border border-[rgba(185,28,28,0.25)] hover:bg-[rgba(185,28,28,0.12)]',
  success:
    'bg-[rgba(15,118,110,0.08)] text-accent border border-[rgba(15,118,110,0.25)] hover:bg-[rgba(15,118,110,0.14)]',
  warning:
    'bg-[rgba(180,83,9,0.08)] text-warning border border-[rgba(180,83,9,0.25)] hover:bg-[rgba(180,83,9,0.14)]',
};

const SIZES: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-[11.5px] rounded-md',
  md: 'px-4 py-2 text-[13px] rounded-lg',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      className={[
        'inline-flex items-center gap-1.5 font-sans font-semibold whitespace-nowrap select-none cursor-pointer',
        'transition-colors duration-150',
        'disabled:opacity-45 disabled:cursor-not-allowed',
        VARIANTS[variant],
        SIZES[size],
        fullWidth ? 'w-full justify-center' : '',
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export default Button;
