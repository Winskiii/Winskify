'use client';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  surface?: 'canvas' | 'carbon';
  className?: string;
}

/**
 * Industrial ruled segmented toggle: row of text buttons separated by 1px rules.
 * Active = solid black fill and canvas text (inverted on Carbon).
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  surface = 'canvas',
  className = '',
}: SegmentedProps<T>) {
  const isDark = surface === 'carbon';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={[
        'inline-flex items-stretch border',
        isDark ? 'border-canvas-mist' : 'border-ink-black',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {options.map((opt, idx) => {
        const isActive = opt.value === value;
        const borderLeft =
          idx > 0
            ? isDark
              ? 'border-l border-canvas-mist'
              : 'border-l border-ink-black'
            : '';

        const activeStyles = isActive
          ? isDark
            ? 'bg-canvas-mist text-carbon font-light'
            : 'bg-ink-black text-canvas-mist font-light'
          : isDark
            ? 'bg-transparent text-canvas-mist font-thin hover:bg-canvas-mist/10'
            : 'bg-transparent text-ink-black font-thin hover:bg-steel-gray/50';

        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            aria-pressed={isActive}
            onClick={() => {
              if (!opt.disabled && opt.value !== value) {
                onChange(opt.value);
              }
            }}
            className={[
              'px-3 py-1.5 min-h-[30px] text-[13px] leading-[1.5] cursor-pointer select-none transition-opacity duration-[120ms] ease-linear disabled:opacity-40 disabled:cursor-not-allowed',
              borderLeft,
              activeStyles,
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
