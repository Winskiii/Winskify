import 'server-only';
import sharp, { type Sharp } from 'sharp';
import { SpotifyApiError } from '@/lib/spotify/errors';

export const MAX_RAW_COVER_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_BASE64_COVER_BYTES = 256 * 1024; // 256 KB Spotify hard limit
export const COVER_DIMENSION = 640;
export const JPEG_QUALITY_STEPS = [85, 78, 70, 62, 54, 46, 40] as const;

export type AllowedCoverFormat = 'jpeg' | 'png';

export interface ProcessedCover {
  base64: string;
  base64Bytes: number;
  quality: number;
  width: number;
  height: number;
}

/**
 * Validates raw image magic bytes strictly against JPEG (FF D8 FF) and PNG (89 50 4E 47 0D 0A 1A 0A).
 * Rejects SVG, GIF, WebP, HTML, and empty buffers (Security Bible SB-15).
 */
export function detectAllowedCoverFormat(buffer: Buffer): AllowedCoverFormat | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  return null;
}

export interface ProcessCoverOptions {
  /** Override base64 byte budget (defaults to Spotify's 256 KB hard limit; useful for testing). */
  maxBase64Bytes?: number;
}

/**
 * Validates, auto-rotates, center-crops to 640×640, strips all metadata, and re-encodes
 * a playlist cover image to base64 JPEG <= 256 KB (TRD §9 SB-15).
 */
export async function processPlaylistCover(
  input: Buffer | Uint8Array,
  options: ProcessCoverOptions = {}
): Promise<ProcessedCover> {
  const maxBase64Bytes = options.maxBase64Bytes ?? MAX_BASE64_COVER_BYTES;
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);

  if (buffer.length === 0) {
    throw new SpotifyApiError('validation', 400, 'Image file is empty');
  }

  if (buffer.length > MAX_RAW_COVER_BYTES) {
    throw new SpotifyApiError('payload_too_large', 413, 'Image exceeds 4 MB maximum size');
  }

  const format = detectAllowedCoverFormat(buffer);
  if (!format) {
    throw new SpotifyApiError(
      'validation',
      400,
      'Only JPEG and PNG cover images are supported'
    );
  }

  // Decode, verify actual image structure, auto-rotate via EXIF, resize 640x640 cover, strip metadata
  let basePipeline: Sharp;
  try {
    const inspector = sharp(buffer, {
      failOn: 'error',
      limitInputPixels: 268_402_689,
    });
    const meta = await inspector.metadata();
    if (meta.format !== 'jpeg' && meta.format !== 'png') {
      throw new SpotifyApiError(
        'validation',
        400,
        'Only JPEG and PNG cover images are supported'
      );
    }

    basePipeline = sharp(buffer, {
      failOn: 'error',
      limitInputPixels: 268_402_689,
    })
      .rotate()
      .resize(COVER_DIMENSION, COVER_DIMENSION, {
        fit: 'cover',
        position: 'centre',
      });
  } catch (err) {
    if (err instanceof SpotifyApiError) {
      throw err;
    }
    throw new SpotifyApiError('validation', 400, 'Invalid or corrupted image file', {
      cause: err,
    });
  }

  for (const quality of JPEG_QUALITY_STEPS) {
    let encoded: Buffer;
    try {
      // Omitting .withMetadata() strips all EXIF, IPTC, XMP, and ICC metadata.
      encoded = await basePipeline
        .clone()
        .jpeg({
          quality,
          progressive: false,
          chromaSubsampling: '4:2:0',
        })
        .toBuffer();
    } catch (err) {
      throw new SpotifyApiError('validation', 400, 'Failed to process image file', {
        cause: err,
      });
    }

    const base64 = encoded.toString('base64');
    const base64Bytes = Buffer.byteLength(base64, 'utf8');
    if (base64Bytes <= maxBase64Bytes) {
      return {
        base64,
        base64Bytes,
        quality,
        width: COVER_DIMENSION,
        height: COVER_DIMENSION,
      };
    }
  }

  throw new SpotifyApiError(
    'payload_too_large',
    413,
    'Encoded cover image exceeds Spotify 256 KB limit'
  );
}
