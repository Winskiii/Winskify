import crypto from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  COVER_DIMENSION,
  MAX_BASE64_COVER_BYTES,
  MAX_RAW_COVER_BYTES,
  detectAllowedCoverFormat,
  processPlaylistCover,
} from '@/lib/image/cover';
import { SpotifyApiError } from '@/lib/spotify/errors';

describe('playlist cover processor (SB-15)', () => {
  it('accepts a valid JPEG, resizes to 640x640, strips EXIF metadata, and keeps base64 <= 256 KB', async () => {
    const rawJpeg = await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 15, g: 14, b: 18 },
      },
    })
      .withMetadata({
        exif: {
          IFD0: {
            Artist: 'Secret Photographer PII',
            ImageDescription: 'GPS Sensitive Info',
          },
        },
      })
      .jpeg({ quality: 92 })
      .toBuffer();

    expect(detectAllowedCoverFormat(rawJpeg)).toBe('jpeg');

    const result = await processPlaylistCover(rawJpeg);
    expect(result.width).toBe(COVER_DIMENSION);
    expect(result.height).toBe(COVER_DIMENSION);
    expect(result.base64Bytes).toBeLessThanOrEqual(MAX_BASE64_COVER_BYTES);

    const decoded = Buffer.from(result.base64, 'base64');
    const outMeta = await sharp(decoded).metadata();
    expect(outMeta.format).toBe('jpeg');
    expect(outMeta.width).toBe(640);
    expect(outMeta.height).toBe(640);
    expect(outMeta.exif).toBeUndefined();
    expect(decoded.toString('latin1')).not.toContain('Secret Photographer PII');
  });

  it('accepts a valid PNG and re-encodes to 640x640 JPEG <= 256 KB', async () => {
    const rawPng = await sharp({
      create: {
        width: 500,
        height: 700,
        channels: 4,
        background: { r: 246, g: 248, b: 247, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    expect(detectAllowedCoverFormat(rawPng)).toBe('png');

    const result = await processPlaylistCover(rawPng);
    expect(result.width).toBe(640);
    expect(result.height).toBe(640);
    expect(result.base64Bytes).toBeLessThanOrEqual(MAX_BASE64_COVER_BYTES);

    const outMeta = await sharp(Buffer.from(result.base64, 'base64')).metadata();
    expect(outMeta.format).toBe('jpeg');
  });

  it('rejects HTML disguised as .jpg with 400 validation error', async () => {
    const htmlBytes = Buffer.from('<!doctype html><script>alert(1)</script>', 'utf8');
    expect(detectAllowedCoverFormat(htmlBytes)).toBeNull();

    await expect(processPlaylistCover(htmlBytes)).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });
  });

  it('rejects SVG payload with 400 validation error', async () => {
    const svgBytes = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      'utf8'
    );
    expect(detectAllowedCoverFormat(svgBytes)).toBeNull();

    await expect(processPlaylistCover(svgBytes)).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });
  });

  it('rejects GIF magic bytes with 400 validation error', async () => {
    const gifHeader = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
    expect(detectAllowedCoverFormat(gifHeader)).toBeNull();

    await expect(processPlaylistCover(gifHeader)).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });
  });

  it('rejects WebP and empty buffers with 400 validation error', async () => {
    const webpBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .webp()
      .toBuffer();

    expect(detectAllowedCoverFormat(webpBuf)).toBeNull();
    await expect(processPlaylistCover(webpBuf)).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });

    await expect(processPlaylistCover(Buffer.alloc(0))).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });
  });

  it('rejects files larger than 4 MB with 413 payload_too_large', async () => {
    const oversized = Buffer.alloc(MAX_RAW_COVER_BYTES + 1);
    // Write valid JPEG magic prefix so size limit is tested before magic check
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;

    await expect(processPlaylistCover(oversized)).rejects.toMatchObject({
      code: 'payload_too_large',
      status: 413,
    });
  });

  it('steps down JPEG quality for high-entropy images and throws 413 when uncompressible within budget', async () => {
    const rawNoise = crypto.randomBytes(640 * 640 * 3);
    const noisyPng = await sharp(rawNoise, {
      raw: { width: 640, height: 640, channels: 3 },
    })
      .png({ compressionLevel: 1 })
      .toBuffer();

    expect(noisyPng.length).toBeLessThanOrEqual(MAX_RAW_COVER_BYTES);

    // High-entropy noise forces quality step-down below the initial 85 setting
    const compressed = await processPlaylistCover(noisyPng);
    expect(compressed.quality).toBeLessThan(85);
    expect(compressed.base64Bytes).toBeLessThanOrEqual(MAX_BASE64_COVER_BYTES);

    // When even quality 40 cannot fit under the base64 byte budget -> 413 payload_too_large
    let thrown: unknown;
    try {
      await processPlaylistCover(noisyPng, { maxBase64Bytes: 8 * 1024 });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(SpotifyApiError);
    expect(thrown).toMatchObject({
      code: 'payload_too_large',
      status: 413,
    });
  });
});
