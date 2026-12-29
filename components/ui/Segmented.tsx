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
        'inline-flex items-stretch rounded-[8px] overflow-hidden border',
        isDark ? 'border-canvas-mist/30 bg-carbon-elevated' : 'border-steel-gray bg-surface-white',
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
              ? 'border-l border-canvas-mist/20'
              : 'border-l border-steel-gray'
            : '';

        const activeStyles = isActive
          ? isDark
            ? 'bg-canvas-mist text-carbon font-medium'
            : 'bg-ink-black text-canvas-mist font-medium'
          : isDark
            ? 'bg-transparent text-canvas-mist/80 font-normal hover:bg-canvas-mist/10 hover:text-canvas-mist'
            : 'bg-transparent text-ink-black/80 font-normal hover:bg-canvas-mist hover:text-ink-black';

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
              'px-3.5 py-1.5 min-h-[32px] text-[13px] leading-[1.4] cursor-pointer select-none transition-colors duration-[120ms] ease-linear disabled:opacity-40 disabled:cursor-not-allowed',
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
