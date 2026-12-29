import type { ApiErrorCode, ApiErrorResponse } from '@/lib/types/spotify-dto';

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly details?: Record<string, string[]>;

  constructor(params: {
    code: ApiErrorCode;
    status: number;
    message?: string;
    retryAfterSeconds?: number;
    details?: Record<string, string[]>;
  }) {
    super(params.message ?? params.code);
    this.name = 'ApiClientError';
    this.code = params.code;
    this.status = params.status;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.details = params.details;
  }
}

type ReauthListener = (message?: string) => void;
const reauthListeners = new Set<ReauthListener>();

/**
 * Subscribe to global `reauth_required` events emitted by `apiFetch`.
 */
export function subscribeReauthRequired(listener: ReauthListener): () => void {
  reauthListeners.add(listener);
  return () => {
    reauthListeners.delete(listener);
  };
}

export function triggerReauthRequired(message?: string): void {
  for (const listener of reauthListeners) {
    listener(message);
  }
}

function isApiErrorPayload(value: unknown): value is ApiErrorResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof (value as { error: unknown }).error === 'string'
  );
}

function defaultErrorCodeForStatus(status: number): ApiErrorCode {
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 413) return 'payload_too_large';
  if (status === 429) return 'rate_limited';
  if (status >= 400 && status < 500) return 'validation';
  return 'upstream';
}

export interface ApiFetchOptions extends RequestInit {
  /** Skip automatic redirect to `/` on 401/unauthenticated (e.g., for public share views). */
  skipAuthRedirect?: boolean;
}

/**
 * Typed client fetch wrapper for BFF endpoints.
 * - Parses `ApiErrorResponse` payloads into `ApiClientError`.
 * - Redirects to `/` on `unauthenticated` (unless `skipAuthRedirect` is set).
 * - Triggers the global re-auth overlay on `reauth_required`.
 */
export async function apiFetch<T>(url: string, init: ApiFetchOptions = {}): Promise<T> {
  const { skipAuthRedirect, headers: inputHeaders, body, ...rest } = init;
  const headers = new Headers(inputHeaders);

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  if (!isFormData && body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  if (!headers.has('accept')) {
    headers.set('accept', 'application/json');
  }

  const response = await fetch(url, {
    credentials: 'same-origin',
    ...rest,
    headers,
    body,
  });

  if (response.status === 204) {
    return null as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  let parsed: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
  } else {
    const text = await response.text().catch(() => '');
    parsed = text.length > 0 ? text : null;
  }

  if (!response.ok) {
    const apiErr: ApiErrorResponse | null = isApiErrorPayload(parsed) ? parsed : null;
    const code = apiErr?.error ?? defaultErrorCodeForStatus(response.status);
    const err = new ApiClientError({
      code,
      status: response.status,
      message: apiErr?.message,
      retryAfterSeconds: apiErr?.retryAfterSeconds,
      details: apiErr?.details,
    });

    if (typeof window !== 'undefined') {
      if (code === 'unauthenticated' && !skipAuthRedirect) {
        const nextPath = `${window.location.pathname}${window.location.search}`;
        const target =
          nextPath && nextPath !== '/'
            ? `/?next=${encodeURIComponent(nextPath)}`
            : '/';
        window.location.assign(target);
      } else if (code === 'reauth_required') {
        triggerReauthRequired(apiErr?.message);
      }
    }

    throw err;
  }

  return parsed as T;
}

export function humanizeApiError(error: unknown): string {
  if (error instanceof ApiClientError) {
    switch (error.code) {
      case 'reauth_required':
        return 'your spotify connection expired. reconnect to continue.';
      case 'premium_required':
        return 'playback control needs spotify premium.';
      case 'no_active_device':
        return 'no active device. pick a device to start playback.';
      case 'rate_limited':
        return 'slow down a moment.';
      case 'forbidden_tier':
        return 'not available on this api tier.';
      case 'payload_too_large':
        return 'file is too large (max 4 mb).';
      case 'conflict':
        return 'playlist changed elsewhere. refreshed.';
      default:
        return error.message ? error.message.toLowerCase() : 'something went wrong.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message.toLowerCase();
  }
  return 'something went wrong.';
}
