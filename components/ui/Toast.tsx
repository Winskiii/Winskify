'use client';

import type { ToastItem } from '@/lib/query/useToast';
import { Icon } from '@/components/ui/Icon';
import { WarningTriangle } from '@/components/ui/WarningTriangle';

export interface ToastProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

/**
 * Carbon status bar toast, 13/100 canvas text, optional "undo" text link.
 */
export function Toast({ toast, onDismiss }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-surface="carbon"
      className="rounded-[8px] bg-carbon text-canvas-mist border border-canvas-mist/15 shadow-[0_14px_34px_rgba(15,14,18,0.3)] px-[15px] py-2.5 flex items-center justify-between gap-[15px] min-w-[240px] max-w-[420px]"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {toast.variant === 'warning' ? (
          <WarningTriangle size="sm" label="attention" />
        ) : null}
        <span className="text-[13px] leading-[1.5] font-thin text-canvas-mist break-words">
          {toast.message}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
            className="text-[13px] leading-[1.5] font-light text-canvas-mist underline underline-offset-4 cursor-pointer min-h-[24px] px-1"
          >
            {toast.action.label}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="dismiss notification"
          onClick={() => onDismiss(toast.id)}
          className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-graphite hover:text-canvas-mist cursor-pointer"
        >
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  );
}
