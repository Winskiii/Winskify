'use client';

import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  description?: string;
  surface?: 'canvas' | 'carbon';
}

/**
 * 13×13 square checkbox with 1px black border, filled black when checked.
 * Wraps in a ≥24×24px accessible hit target.
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, surface = 'canvas', id, checked, disabled, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const isDark = surface === 'carbon';

  return (
    <label
      htmlFor={inputId}
      className={[
        'inline-flex items-start gap-3 min-h-[24px] py-0.5 select-none',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="relative inline-flex items-center justify-center w-[24px] h-[24px] -ml-1 shrink-0">
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          className="peer sr-only"
          {...rest}
        />
        <span
          aria-hidden="true"
          className={[
            'w-[13px] h-[13px] border inline-flex items-center justify-center transition-opacity duration-[120ms] ease-linear',
            isDark
              ? 'border-canvas-mist peer-checked:bg-canvas-mist'
              : 'border-ink-black peer-checked:bg-ink-black',
            isDark
              ? 'peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-canvas-mist peer-focus-visible:outline-offset-2'
              : 'peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-ink-black peer-focus-visible:outline-offset-2',
          ].join(' ')}
        />
      </span>
      {label || description ? (
        <span className="flex flex-col pt-0.5">
          {label ? (
            <span
              className={`text-[13px] leading-[1.5] font-light ${
                isDark ? 'text-canvas-mist' : 'text-ink-black'
              }`}
            >
              {label}
            </span>
          ) : null}
          {description ? (
            <span
              className={`text-[13px] leading-[1.5] font-thin ${
                isDark ? 'text-graphite' : 'text-graphite-ink'
              }`}
            >
              {description}
            </span>
          ) : null}
        </span>
      ) : null}
    </label>
  );
});
