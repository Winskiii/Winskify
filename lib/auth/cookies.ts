import 'server-only';
import { getEnv } from '@/lib/env';

export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days absolute
export const OAUTH_STATE_MAX_AGE_SECONDS = 10 * 60; // 10 minutes

export function getSessionCookieName(): string {
  return getEnv().isProduction ? '__Host-sid' : 'sid';
}

export function getOAuthStateCookieName(): string {
  return getEnv().isProduction ? '__Host-oauth_state' : 'oauth_state';
}

export interface CookieConfig {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
  expires?: Date;
}

export function getSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS): CookieConfig {
  return {
    httpOnly: true,
    secure: getEnv().isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge,
    expires: new Date(Date.now() + maxAge * 1000),
  };
}

export function getOAuthStateCookieOptions(maxAge = OAUTH_STATE_MAX_AGE_SECONDS): CookieConfig {
  return {
    httpOnly: true,
    secure: getEnv().isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

export function getClearCookieOptions(): CookieConfig {
  return {
    httpOnly: true,
    secure: getEnv().isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  };
}
