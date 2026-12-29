'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/Icon';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  subtitleNode?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Optional width constraint class, e.g. max-w-[480px] */
  maxWidthClassName?: string;
  /** Visual surface harmony: 'light' (Canvas/White) or 'carbon' (unified dark Carbon). */
  surface?: 'light' | 'carbon';
  /** Prevent dismissing with backdrop click or Escape (e.g., mandatory re-auth) */
  dismissible?: boolean;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Harmonized Winskify modal with refined 10px corners, subtle elevation,
 * seamless light or carbon surface theming, focus trap, and Escape handling.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  subtitleNode,
  children,
  footer,
  maxWidthClassName = 'max-w-[520px]',
  surface = 'light',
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

  const isDark = surface === 'carbon';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-[15px] bg-carbon/70 backdrop-blur-[2px]"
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
        data-surface={isDark ? 'carbon' : undefined}
        tabIndex={-1}
        className={[
          'w-full rounded-[10px] overflow-hidden max-h-[85vh] flex flex-col focus:outline-none shadow-[0_24px_60px_rgba(15,14,18,0.34)] border',
          maxWidthClassName,
          isDark
            ? 'bg-carbon border-canvas-mist/15 text-canvas-mist'
            : 'bg-surface-white border-steel-gray text-ink-black',
        ].join(' ')}
      >
        <div
          className={[
            'flex items-start justify-between gap-[15px] px-[22px] py-[16px] border-b',
            isDark ? 'border-canvas-mist/12 bg-carbon-elevated' : 'border-steel-gray bg-canvas-mist/60',
          ].join(' ')}
        >
          <div className="min-w-0">
            <h2
              id={titleId}
              className={[
                'text-[19px] leading-[1.2] font-medium truncate',
                isDark ? 'text-canvas-mist' : 'text-ink-black',
              ].join(' ')}
            >
              {title}
            </h2>
            {subtitleNode ? (
              <div
                className={[
                  'text-[13px] leading-[1.5] mt-1',
                  isDark ? 'text-graphite' : 'text-graphite-ink',
                ].join(' ')}
              >
                {subtitleNode}
              </div>
            ) : subtitle ? (
              <p
                className={[
                  'text-[13px] leading-[1.5] mt-1',
                  isDark ? 'text-graphite' : 'text-graphite-ink',
                ].join(' ')}
              >
                {subtitle}
              </p>
            ) : null}
          </div>
          {dismissible ? (
            <button
              type="button"
              aria-label="close dialog"
              onClick={onClose}
              className={[
                'inline-flex items-center justify-center w-[32px] h-[32px] rounded-[6px] shrink-0 transition-colors duration-[120ms] ease-linear cursor-pointer -mr-1 -mt-0.5',
                isDark
                  ? 'text-graphite hover:text-canvas-mist hover:bg-canvas-mist/10'
                  : 'text-graphite-ink hover:text-ink-black hover:bg-ink-black/10',
              ].join(' ')}
            >
              <Icon name="close" size={18} />
            </button>
          ) : null}
        </div>

        <div
          className={[
            'px-[22px] py-[20px] overflow-y-auto flex-1',
            isDark ? 'wjs-scroll-dark' : 'wjs-scroll-light',
          ].join(' ')}
        >
          {children}
        </div>

        {footer ? (
          <div
            className={[
              'px-[22px] py-[14px] border-t flex items-center justify-end gap-[15px]',
              isDark ? 'border-canvas-mist/12 bg-carbon-elevated' : 'border-steel-gray bg-canvas-mist/40',
            ].join(' ')}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
