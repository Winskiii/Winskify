import 'server-only';

const SENSITIVE_KEY_PATTERN =
  /^(authorization|access_token|accesstoken|refresh_token|refreshtoken|code|code_verifier|codeverifier|cookie|set-cookie|token|secret|password|service_role|supabase_service_role_key|token_enc_key|cron_secret|client_secret)$/i;

const BEARER_PATTERN = /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi;
const BASIC_PATTERN = /(Basic\s+)[A-Za-z0-9._~+/=-]+/gi;

function sanitizeString(value: string): string {
  return value.replace(BEARER_PATTERN, '$1[REDACTED]').replace(BASIC_PATTERN, '$1[REDACTED]');
}

/**
 * Recursively redacts secret keys and bearer/basic tokens from objects before logging or auditing.
 */
export function redact<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return sanitizeString(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1)) as T;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(value.message),
    } as T;
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redact(entry, depth + 1);
      }
    }
    return out as T;
  }

  return value;
}

export type LogLevel = 'info' | 'warn' | 'error';

function emit(level: LogLevel, event: string, data?: Record<string, unknown>): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(data ? { data: redact(data) } : {}),
  };

  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export const log = {
  info: (event: string, data?: Record<string, unknown>) => emit('info', event, data),
  warn: (event: string, data?: Record<string, unknown>) => emit('warn', event, data),
  error: (event: string, data?: Record<string, unknown>) => emit('error', event, data),
};
