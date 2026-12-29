'use client';

import { createContext, useContext } from 'react';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  message: string;
  action?: ToastAction;
  durationMs: number;
  variant?: 'default' | 'warning';
}

export interface ShowToastInput {
  message: string;
  action?: ToastAction;
  durationMs?: number;
  variant?: 'default' | 'warning';
}

export interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (input: ShowToastInput | string) => string;
  dismissToast: (id: string) => void;
}

export const ToastContext = createContext<ToastContextValue>({
  toasts: [],
  showToast: () => '',
  dismissToast: () => undefined,
});

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
