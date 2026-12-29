'use client';

import { timeRangeLabel } from '@/lib/query/format';
import type {
  ArtistDto,
  GenreRankDto,
  TimeRange,
  TrackDto,
} from '@/lib/types/spotify-dto';

export interface SpecCardInput {
  range: TimeRange;
  tracks: readonly TrackDto[];
  artists: readonly ArtistDto[];
  genres: readonly GenreRankDto[];
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generates and downloads a 1080×1920 Listening Spec Card PNG
 * purely on the client canvas (zero external requests, zero PII).
 */
export async function downloadListeningSpecCard({
  range,
  tracks,
  artists,
  genres,
}: SpecCardInput): Promise<void> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const logoImg = await loadImage('/brand/winskify-logo.png');

  // Base Canvas Mist
  ctx.fillStyle = '#f6f8f7';
  ctx.fillRect(0, 0, width, height);

  // Top Carbon vitrine hero band
  ctx.fillStyle = '#0f0e12';
  ctx.fillRect(0, 0, width, 420);

  // Winskify logo mark
  if (logoImg) {
    ctx.drawImage(logoImg, 72, 62, 46, 46);
  } else {
    ctx.fillStyle = '#f0a800';
    ctx.fillRect(72, 76, 18, 18);
  }

  // Brand header
  ctx.fillStyle = '#f6f8f7';
  ctx.font = '500 32px Inter, system-ui, sans-serif';
  ctx.fillText('Winskify', logoImg ? 132 : 106, 97);

  ctx.fillStyle = '#b8b8c0';
  ctx.font = '400 22px ui-monospace, monospace';
  const dateLabel = new Date().toISOString().slice(0, 10);
  ctx.fillText(`SPEC SHEET · ${timeRangeLabel(range).toUpperCase()} · ${dateLabel}`, 72, 160);

  ctx.fillStyle = '#f6f8f7';
  ctx.font = '300 76px Inter, system-ui, sans-serif';
  ctx.fillText('listening', 72, 265);
  ctx.fillText('catalogue.', 72, 345);

  const margin = 72;
  const contentWidth = width - margin * 2;
  let y = 485;

  const drawSectionHeader = (code: string, title: string, countLabel: string) => {
    ctx.fillStyle = '#0a0a0c';
    ctx.font = '500 22px ui-monospace, monospace';
    ctx.fillText(`${code} / ${title}`, margin, y);
    ctx.fillStyle = '#4a4a50';
    const countWidth = ctx.measureText(countLabel).width;
    ctx.fillText(countLabel, width - margin - countWidth, y);
    y += 16;
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(margin, y, contentWidth, 3);
    y += 42;
  };

  // Section 01: Top Tracks
  const topTracks = tracks.slice(0, 5);
  drawSectionHeader('01', 'TOP TRACKS', `${String(topTracks.length).padStart(2, '0')} ITEMS`);
  topTracks.forEach((track, idx) => {
    ctx.fillStyle = idx === 0 ? '#f0a800' : '#4a4a50';
    ctx.font = '500 24px ui-monospace, monospace';
    ctx.fillText(String(idx + 1).padStart(2, '0'), margin, y);

    ctx.fillStyle = '#0a0a0c';
    ctx.font = '500 28px Inter, system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, track.name, contentWidth - 70), margin + 56, y);

    ctx.fillStyle = '#4a4a50';
    ctx.font = '400 22px Inter, system-ui, sans-serif';
    const artistsStr = track.artists.map((a) => a.name).join(', ');
    ctx.fillText(truncateText(ctx, artistsStr, contentWidth - 70), margin + 56, y + 32);

    y += 66;
    ctx.fillStyle = '#d8dad9';
    ctx.fillRect(margin, y - 16, contentWidth, 1);
    y += 16;
  });

  y += 28;

  // Section 02: Top Artists
  const topArtists = artists.slice(0, 5);
  drawSectionHeader('02', 'TOP ARTISTS', `${String(topArtists.length).padStart(2, '0')} ITEMS`);
  topArtists.forEach((artist, idx) => {
    ctx.fillStyle = idx === 0 ? '#f0a800' : '#4a4a50';
    ctx.font = '500 24px ui-monospace, monospace';
    ctx.fillText(String(idx + 1).padStart(2, '0'), margin, y);

    ctx.fillStyle = '#0a0a0c';
    ctx.font = '500 28px Inter, system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, artist.name, contentWidth - 70), margin + 56, y);

    y += 46;
    ctx.fillStyle = '#d8dad9';
    ctx.fillRect(margin, y - 14, contentWidth, 1);
    y += 14;
  });

  y += 28;

  // Section 03: Top Genres
  const topGenres = genres.slice(0, 5);
  drawSectionHeader('03', 'TOP GENRES', `${String(topGenres.length).padStart(2, '0')} TAGS`);
  const maxW = topGenres[0]?.weight ?? 1;
  topGenres.forEach((g, idx) => {
    ctx.fillStyle = '#0a0a0c';
    ctx.font = '500 24px Inter, system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, g.genre, 320), margin, y);

    const barX = margin + 350;
    const barMaxW = contentWidth - 450;
    ctx.fillStyle = '#d8dad9';
    ctx.fillRect(barX, y - 14, barMaxW, 12);
    ctx.fillStyle = idx === 0 ? '#f0a800' : '#0a0a0c';
    ctx.fillRect(barX, y - 14, Math.max(12, Math.round((g.weight / maxW) * barMaxW)), 12);

    ctx.fillStyle = '#0a0a0c';
    ctx.font = '400 22px ui-monospace, monospace';
    const pctText = `${g.sharePercent}%`;
    ctx.fillText(pctText, width - margin - ctx.measureText(pctText).width, y);

    y += 48;
  });

  // Footer Carbon band
  ctx.fillStyle = '#0f0e12';
  ctx.fillRect(0, height - 120, width, 120);
  ctx.fillStyle = '#f6f8f7';
  ctx.font = '400 22px ui-monospace, monospace';
  ctx.fillText('WINSKIFY · SPOTIFY LISTENING CONSOLE', margin, height - 52);
  ctx.fillStyle = '#b8b8c0';
  const rightTag =
    (typeof window !== 'undefined' && window.location.host
      ? window.location.host
      : 'winskify.vercel.app'
    ).toUpperCase();
  ctx.fillText(rightTag, width - margin - ctx.measureText(rightTag).width, height - 52);

  const link = document.createElement('a');
  link.download = `winskify-card-${range}-${dateLabel}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
