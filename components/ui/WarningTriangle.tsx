'use client';

import type { ReactNode } from 'react';

export interface WarningTriangleProps {
  size?: 'sm' | 'md' | 'lg';
  glyph?: 'exclamation' | 'hand';
  label?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 20, stroke: 1.4 },
  md: { box: 48, stroke: 1.5 },
  lg: { box: 120, stroke: 1.6 },
} as const;

/**
 * The sole chromatic element in the system: amber #f0a800 equilateral triangle
 * with a crisp black hairline glyph inside. Used strictly for warning/attention states.
 */
export function WarningTriangle({
  size = 'sm',
  glyph = 'exclamation',
  label = 'warning',
  className = '',
}: WarningTriangleProps) {
  const { box } = SIZE_MAP[size];

  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 ${className}`.trim()}
      style={{ width: box, height: box }}
    >
      <svg
        viewBox="0 0 120 104"
        width={box}
        height={Math.round((box * 104) / 120)}
        fill="none"
        aria-hidden="true"
      >
        <polygon points="60,2 118,102 2,102" fill="#f0a800" />
        {glyph === 'hand' ? (
          <g
            stroke="#000000"
            strokeWidth={size === 'sm' ? 6 : 3}
            strokeLinecap="square"
            strokeLinejoin="miter"
            fill="none"
          >
            <path d="M46 66 V44 M54 64 V38 M62 64 V40 M70 66 V46" />
            <path d="M46 66 L42 56 L38 59 L46 82 H70 L76 66 V46" />
          </g>
        ) : (
          <g
            stroke="#000000"
            strokeWidth={size === 'sm' ? 8 : 4}
            strokeLinecap="square"
          >
            <line x1="60" y1="36" x2="60" y2="70" />
            <line x1="60" y1="82" x2="60" y2="86" />
          </g>
        )}
      </svg>
    </span>
  );
}

export interface WarningNoticeProps {
  message: string;
  title?: string;
  size?: 'sm' | 'lg';
  glyph?: 'exclamation' | 'hand';
  actions?: ReactNode;
  className?: string;
}

/**
 * Standard amber warning block pairing WarningTriangle + 13/100 black text + inline actions.
 */
export function WarningNotice({
  message,
  title,
  size = 'sm',
  glyph = 'exclamation',
  actions,
  className = '',
}: WarningNoticeProps) {
  if (size === 'lg') {
    return (
      <div
        role="alert"
        className={`bg-surface-white border border-ink-black p-[33px] flex flex-col items-start gap-[15px] max-w-[440px] ${className}`.trim()}
      >
        <WarningTriangle size="lg" glyph={glyph} />
        {title ? (
          <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">{title}</h2>
        ) : null}
        <p className="text-[13px] leading-[1.5] font-thin text-ink-black">{message}</p>
        {actions ? <div className="flex items-center gap-[15px] pt-1">{actions}</div> : null}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`border border-ink-black bg-canvas-mist px-[15px] py-2.5 flex flex-wrap items-center justify-between gap-[15px] ${className}`.trim()}
    >
      <div className="flex items-center gap-3 min-w-0">
        <WarningTriangle size="sm" glyph={glyph} />
        <p className="text-[13px] leading-[1.5] font-thin text-ink-black">{message}</p>
      </div>
      {actions ? <div className="flex items-center gap-[15px] shrink-0">{actions}</div> : null}
    </div>
  );
}
