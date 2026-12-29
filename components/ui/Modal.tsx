'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Optional width constraint class, e.g. max-w-[480px] */
  maxWidthClassName?: string;
  /** Prevent dismissing with backdrop click or Escape (e.g., mandatory re-auth) */
  dismissible?: boolean;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Industrial modal: #ffffff surface, 1px solid #000000 border, flat #0f0e12/60 backdrop.
 * Zero blur, zero shadow, zero radius. Full focus trap + Escape + return focus on close.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClassName = 'max-w-[520px]',
  dismissible = true,
}: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialog = dialogRef.current;
    if (dialog) {
      const firstFocusable = dialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? dialog).focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;

        if (event.shiftKey) {
          if (
            document.activeElement === first ||
            !dialogRef.current.contains(document.activeElement)
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, dismissible, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-[15px] bg-carbon/60"
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${maxWidthClassName} bg-surface-white border border-ink-black text-ink-black max-h-[85vh] flex flex-col focus:outline-none`}
      >
        <div className="flex items-start justify-between gap-[15px] px-[22px] py-[15px] border-b border-steel-gray">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[19px] leading-[1.15] font-light text-ink-black"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink mt-1">
                {subtitle}
              </p>
            ) : null}
          </div>
          {dismissible ? (
            <Button
              variant="icon"
              size="sm"
              aria-label="close dialog"
              onClick={onClose}
              className="-mr-1 -mt-0.5"
            >
              <Icon name="close" size={18} />
            </Button>
          ) : null}
        </div>

        <div className="px-[22px] py-[22px] overflow-y-auto flex-1">{children}</div>

        {footer ? (
          <div className="px-[22px] py-[15px] border-t border-steel-gray flex items-center justify-end gap-[15px]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
