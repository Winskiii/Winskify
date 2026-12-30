import 'server-only';
import { z } from 'zod';
import { spotifyFetch } from '@/lib/spotify/client';
import { SpotifyApiError } from '@/lib/spotify/errors';
import {
  spotifyContextUriSchema,
  spotifyDeviceIdSchema,
  spotifyPlayableUriSchema,
} from '@/lib/spotify/ids';
import {
  mapDevice,
  mapPlaybackState,
  mapQueue,
  rawDevicesResponseSchema,
  rawPlaybackStateSchema,
  rawQueueResponseSchema,
} from '@/lib/spotify/schemas';
import type { DeviceDto, PlaybackStateDto, QueueDto } from '@/lib/types/spotify-dto';

const playOffsetSchema = z.union([
  z.object({ position: z.number().int().min(0) }).strict(),
  z.object({ uri: spotifyPlayableUriSchema }).strict(),
]);

export const playerActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('play'),
      deviceId: spotifyDeviceIdSchema.optional(),
      contextUri: spotifyContextUriSchema.optional(),
      uris: z.array(spotifyPlayableUriSchema).min(1).max(100).optional(),
      offset: playOffsetSchema.optional(),
      positionMs: z.number().int().min(0).max(86_400_000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('pause'),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('next'),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('previous'),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('seek'),
      positionMs: z.number().int().min(0).max(86_400_000),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('volume'),
      volumePercent: z.number().int().min(0).max(100),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('shuffle'),
      state: z.boolean(),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('repeat'),
      state: z.enum(['off', 'track', 'context']),
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('transfer'),
      deviceId: spotifyDeviceIdSchema,
      play: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('queue'),
      uri: spotifyPlayableUriSchema,
      deviceId: spotifyDeviceIdSchema.optional(),
    })
    .strict(),
]);

export type PlayerActionInput = z.infer<typeof playerActionSchema>;

export async function getPlaybackState(userId: string): Promise<PlaybackStateDto | null> {
  try {
    const raw = await spotifyFetch(userId, '/me/player', {
      query: { additional_types: 'episode' },
      schema: rawPlaybackStateSchema.nullable(),
      isPlayerEndpoint: true,
    });
    if (!raw) return null;
    return mapPlaybackState(raw);
  } catch (err) {
    // Fallback to /me/player/currently-playing if /me/player returns 404 or 403
    if (
      err instanceof SpotifyApiError &&
      (err.code === 'no_active_device' || err.code === 'forbidden')
    ) {
      try {
        const fallback = await spotifyFetch(userId, '/me/player/currently-playing', {
          query: { additional_types: 'episode' },
          schema: rawPlaybackStateSchema.nullable(),
          isPlayerEndpoint: true,
        });
        if (!fallback) return null;
        return mapPlaybackState(fallback);
      } catch (fallbackErr) {
        if (
          fallbackErr instanceof SpotifyApiError &&
          fallbackErr.code === 'no_active_device'
        ) {
          return null;
        }
        throw fallbackErr;
      }
    }
    throw err;
  }
}

export async function getDevices(userId: string): Promise<{ devices: DeviceDto[] }> {
  const raw = await spotifyFetch(userId, '/me/player/devices', {
    schema: rawDevicesResponseSchema,
    isPlayerEndpoint: true,
  });
  return {
    devices: raw.devices.map(mapDevice),
  };
}

export async function getQueue(userId: string): Promise<QueueDto> {
  const raw = await spotifyFetch(userId, '/me/player/queue', {
    schema: rawQueueResponseSchema,
    capability: 'queue',
    isPlayerEndpoint: true,
  });
  return mapQueue(raw);
}

async function dispatchPlayerAction(
  userId: string,
  input: PlayerActionInput,
  overrideDeviceId?: string
): Promise<void> {
  const targetDeviceId =
    overrideDeviceId ?? ('deviceId' in input ? input.deviceId : undefined);

  switch (input.action) {
    case 'play': {
      const body: Record<string, unknown> = {};
      if (input.contextUri) body.context_uri = input.contextUri;
      if (input.uris) body.uris = input.uris;
      if (input.offset) body.offset = input.offset;
      if (input.positionMs !== undefined) body.position_ms = input.positionMs;

      await spotifyFetch<null>(userId, '/me/player/play', {
        method: 'PUT',
        query: { device_id: targetDeviceId },
        body: Object.keys(body).length > 0 ? body : undefined,
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'pause': {
      await spotifyFetch<null>(userId, '/me/player/pause', {
        method: 'PUT',
        query: { device_id: targetDeviceId },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'next': {
      await spotifyFetch<null>(userId, '/me/player/next', {
        method: 'POST',
        query: { device_id: targetDeviceId },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'previous': {
      await spotifyFetch<null>(userId, '/me/player/previous', {
        method: 'POST',
        query: { device_id: targetDeviceId },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'seek': {
      await spotifyFetch<null>(userId, '/me/player/seek', {
        method: 'PUT',
        query: {
          position_ms: input.positionMs,
          device_id: targetDeviceId,
        },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'volume': {
      await spotifyFetch<null>(userId, '/me/player/volume', {
        method: 'PUT',
        query: {
          volume_percent: input.volumePercent,
          device_id: targetDeviceId,
        },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'shuffle': {
      await spotifyFetch<null>(userId, '/me/player/shuffle', {
        method: 'PUT',
        query: {
          state: input.state,
          device_id: targetDeviceId,
        },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'repeat': {
      try {
        await spotifyFetch<null>(userId, '/me/player/repeat', {
          method: 'PUT',
          query: {
            state: input.state,
            device_id: targetDeviceId,
          },
          isPlayerEndpoint: true,
        });
      } catch (err) {
        // When playing a single searched track with no context, Spotify rejects state="context"
        // with 403 restriction violated — automatically fall back to repeating that single track.
        if (
          input.state === 'context' &&
          err instanceof SpotifyApiError &&
          (err.code === 'forbidden' || err.code === 'forbidden_tier')
        ) {
          await spotifyFetch<null>(userId, '/me/player/repeat', {
            method: 'PUT',
            query: {
              state: 'track',
              device_id: targetDeviceId,
            },
            isPlayerEndpoint: true,
          });
          return;
        }
        throw err;
      }
      return;
    }

    case 'transfer': {
      await spotifyFetch<null>(userId, '/me/player', {
        method: 'PUT',
        body: {
          device_ids: [input.deviceId],
          ...(input.play !== undefined ? { play: input.play } : {}),
        },
        isPlayerEndpoint: true,
      });
      return;
    }

    case 'queue': {
      await spotifyFetch<null>(userId, '/me/player/queue', {
        method: 'POST',
        query: {
          uri: input.uri,
          device_id: targetDeviceId,
        },
        capability: 'queue',
        isPlayerEndpoint: true,
      });
      return;
    }
  }
}

export async function executePlayerAction(
  userId: string,
  rawInput: PlayerActionInput
): Promise<void> {
  const input = playerActionSchema.parse(rawInput);

  try {
    await dispatchPlayerAction(userId, input);
  } catch (err) {
    // Auto-recover from transient 404 "no active device" when no explicit deviceId was sent:
    // look up available devices once and target the active (or first non-restricted) device.
    const explicitDeviceId = 'deviceId' in input ? input.deviceId : undefined;
    if (
      err instanceof SpotifyApiError &&
      err.code === 'no_active_device' &&
      !explicitDeviceId &&
      input.action !== 'transfer'
    ) {
      const { devices } = await getDevices(userId).catch(() => ({ devices: [] as DeviceDto[] }));
      const fallback =
        devices.find((d) => d.isActive && !d.isRestricted && d.id) ??
        devices.find((d) => !d.isRestricted && d.id);
      if (fallback?.id) {
        await dispatchPlayerAction(userId, input, fallback.id);
        return;
      }
    }
    throw err;
  }
}
