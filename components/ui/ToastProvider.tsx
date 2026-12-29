'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ToastContext,
  type ShowToastInput,
  type ToastItem,
} from '@/lib/query/useToast';
import { Toast } from '@/components/ui/Toast';

export interface ToastProviderProps {
  children: ReactNode;
  /** Offset bottom placement when the 66px TransportBar is present. */
  aboveTransportBar?: boolean;
}

const DEFAULT_DURATION_MS = 4_000;
const MAX_VISIBLE_TOASTS = 3;

export function ToastProvider({
  children,
  aboveTransportBar = true,
}: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const counterRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ShowToastInput | string): string => {
      const normalized: ShowToastInput =
        typeof input === 'string' ? { message: input } : input;

      counterRef.current += 1;
      const id = `toast-${Date.now()}-${counterRef.current}`;
      const durationMs = normalized.durationMs ?? DEFAULT_DURATION_MS;

      const item: ToastItem = {
        id,
        message: normalized.message,
        action: normalized.action,
        durationMs,
        variant: normalized.variant ?? 'default',
      };

      setToasts((prev) => {
        const next = [...prev, item];
        return next.length > MAX_VISIBLE_TOASTS
          ? next.slice(next.length - MAX_VISIBLE_TOASTS)
          : next;
      });

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo(
    () => ({ toasts, showToast, dismissToast }),
    [toasts, showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 ? (
        <div
          aria-label="notifications"
          className={`fixed z-40 left-[15px] md:left-[33px] lg:left-[66px] flex flex-col gap-2 pointer-events-none ${
            aboveTransportBar ? 'bottom-[81px]' : 'bottom-[22px]'
          }`}
        >
          {toasts.map((toast) => (
            <div key={toast.id} className="pointer-events-auto">
              <Toast toast={toast} onDismiss={dismissToast} />
            </div>
          ))}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}
