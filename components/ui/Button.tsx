'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'text'
  | 'on-dark'
  | 'on-dark-secondary'
  | 'on-dark-text'
  | 'icon'
  | 'on-dark-icon';

export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-ink-black text-canvas-mist font-light border border-ink-black hover:bg-carbon disabled:bg-steel-gray disabled:border-steel-gray disabled:text-graphite-ink',
  secondary:
    'bg-transparent text-ink-black font-light border border-ink-black hover:bg-ink-black hover:text-canvas-mist disabled:border-steel-gray disabled:text-graphite-ink disabled:hover:bg-transparent',
  text:
    'bg-transparent text-ink-black font-thin border-0 hover:underline underline-offset-4 disabled:text-graphite-ink disabled:no-underline',
  'on-dark':
    'bg-canvas-mist text-carbon font-light border border-canvas-mist hover:opacity-90 disabled:opacity-40',
  'on-dark-secondary':
    'bg-transparent text-canvas-mist font-light border border-canvas-mist hover:bg-canvas-mist hover:text-carbon disabled:border-graphite disabled:text-graphite disabled:hover:bg-transparent',
  'on-dark-text':
    'bg-transparent text-canvas-mist font-thin border-0 hover:underline underline-offset-4 disabled:text-graphite disabled:no-underline',
  icon:
    'bg-transparent text-ink-black font-thin border-0 min-w-[24px] min-h-[24px] hover:opacity-75 disabled:text-graphite-ink disabled:opacity-40',
  'on-dark-icon':
    'bg-transparent text-canvas-mist font-thin border-0 min-w-[24px] min-h-[24px] hover:opacity-75 disabled:text-graphite disabled:opacity-40',
};

function getSizeClasses(variant: ButtonVariant, size: ButtonSize): string {
  if (variant === 'icon' || variant === 'on-dark-icon') {
    return size === 'sm' ? 'p-1 min-w-[24px] min-h-[24px]' : 'p-1.5 min-w-[33px] min-h-[33px]';
  }
  if (variant === 'text' || variant === 'on-dark-text') {
    return size === 'sm' ? 'px-1 py-0.5 min-h-[24px]' : 'px-2 py-1 min-h-[24px]';
  }
  return size === 'sm' ? 'px-3 py-1.5 min-h-[28px]' : 'px-4 py-2 min-h-[33px]';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    active = false,
    type = 'button',
    className = '',
    children,
    ...rest
  },
  ref
) {
  const activeUnderline = active
    ? variant.startsWith('on-dark')
      ? 'underline decoration-canvas-mist underline-offset-4'
      : 'underline decoration-ink-black underline-offset-4'
    : '';

  return (
    <button
      ref={ref}
      type={type}
      className={[
        'inline-flex items-center justify-center gap-2 rounded-[6px] text-[13px] leading-[1.5] tracking-normal cursor-pointer select-none transition-colors duration-[120ms] ease-linear disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        getSizeClasses(variant, size),
        activeUnderline,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
});
