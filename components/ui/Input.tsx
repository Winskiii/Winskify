'use client';

import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string | null;
  surface?: 'canvas' | 'carbon';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, error, surface = 'canvas', id, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descId = helperText || error ? `${inputId}-desc` : undefined;

  const isDark = surface === 'carbon';

  return (
    <div className="flex flex-col gap-1 w-full">
      {label ? (
        <label
          htmlFor={inputId}
          className={`text-[13px] leading-[1.5] font-light ${
            isDark ? 'text-canvas-mist' : 'text-ink-black'
          }`}
        >
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={descId}
        className={[
          'w-full h-[33px] bg-transparent border-0 border-b text-[13px] leading-[1.5] font-thin px-0 py-1 focus:border-b-2 focus:outline-none',
          isDark
            ? 'border-canvas-mist text-canvas-mist placeholder:text-graphite'
            : 'border-ink-black text-ink-black placeholder:text-graphite-ink',
          error ? 'border-b-2 border-amber' : '',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      />
      {error ? (
        <p
          id={descId}
          role="alert"
          className={`text-[13px] leading-[1.5] font-light ${
            isDark ? 'text-amber' : 'text-ink-black bg-amber px-2 py-0.5 self-start'
          }`}
        >
          {error}
        </p>
      ) : helperText ? (
        <p
          id={descId}
          className={`text-[13px] leading-[1.5] font-thin ${
            isDark ? 'text-graphite' : 'text-graphite-ink'
          }`}
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
});
