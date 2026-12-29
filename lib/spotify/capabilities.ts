import 'server-only';
import {
  clearCapabilitiesCacheForTest,
  getCapabilities,
  markCapability,
} from '@/lib/db/capabilities';
import { log } from '@/lib/log';
import type { CapabilityMap, CapabilityName, CapabilityStatus } from '@/lib/types/spotify-dto';

export { clearCapabilitiesCacheForTest, getCapabilities, markCapability };

/**
 * Returns the cached/DB status for a single Spotify API capability.
 */
export async function getCapabilityStatus(
  capability: CapabilityName
): Promise<CapabilityStatus> {
  const map: CapabilityMap = await getCapabilities();
  return map[capability] ?? 'unknown';
}

/**
 * Returns true unless the capability has been recorded as `forbidden`.
 * `unknown` capabilities are optimistically permitted until probed or a 403 occurs.
 */
export async function isCapabilityAvailable(capability: CapabilityName): Promise<boolean> {
  const status = await getCapabilityStatus(capability);
  return status !== 'forbidden';
}

const PREMIUM_REQUIRED_PATTERNS = [/PREMIUM_REQUIRED/i, /premium required/i];
const USER_PERMISSION_PATTERNS = [
  /insufficient client scope/i,
  /don['’]t own/i,
  /not the owner/i,
  /cannot modify another user/i,
  /private session/i,
  /restricted device/i,
  /player command failed/i,
];

export function isPremiumRequiredError(bodyText: string): boolean {
  return PREMIUM_REQUIRED_PATTERNS.some((re) => re.test(bodyText));
}

export function isUserPermissionError(bodyText: string): boolean {
  return USER_PERMISSION_PATTERNS.some((re) => re.test(bodyText));
}

/**
 * Evaluates a 403 response from Spotify. When it indicates an API tier/quota restriction
 * (as opposed to PREMIUM_REQUIRED or per-user ownership/scope denial) and a capability
 * is associated with the call, marks that capability as `forbidden` in Postgres.
 * Returns true if the 403 should be surfaced as `forbidden_tier`.
 */
export async function markForbiddenIfTierError(
  capability: CapabilityName | undefined,
  httpStatus: number,
  bodyText: string
): Promise<boolean> {
  if (httpStatus !== 403) {
    return false;
  }

  if (isPremiumRequiredError(bodyText) || isUserPermissionError(bodyText)) {
    return false;
  }

  if (!capability) {
    return false;
  }

  try {
    await markCapability(capability, 'forbidden', 403);
  } catch (err) {
    log.warn('mark_capability_failed', {
      capability,
      error: err instanceof Error ? err.message : 'unknown',
    });
  }

  return true;
}
