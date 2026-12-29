<p align="center">
  <img src="public/brand/winskify-logo.png" alt="Winskify Logo" width="96" height="96" />
</p>

<h1 align="center">Winskify</h1>

<p align="center">
  A fast, security-hardened Spotify listening console, deep analytics dashboard, custom <strong>Smart Shuffle</strong> engine, and opt-in public showcase built with <strong>Next.js 15</strong>, <strong>React 19</strong>, <strong>TypeScript</strong>, <strong>Tailwind CSS v4</strong>, <strong>Supabase Postgres</strong>, and <strong>Upstash Redis</strong>.
</p>

---

## Honest, Unbiased Comparison: Winskify vs. Spotify Web vs. Spotify Desktop

Every client has real strengths and real trade-offs. This comparison reflects actual technical behavior (without marketing spin) so you know exactly when Winskify shines and when Spotify's official clients are still better.

### Quick Comparison Matrix

| Dimension | Winskify (Web App) | Spotify Web (`open.spotify.com`) | Spotify Desktop App |
| :--- | :--- | :--- | :--- |
| **Runtime Architecture** | Lightweight Next.js 15 BFF + single browser tab (`~102–151 kB` First Load JS) | Heavy React SPA (multi-MB JS bundle, widgets, telemetry) | Standalone **CEF (Chromium Embedded Framework)** app (separate Chromium process) |
| **RAM & Background CPU** | **Lightest** (reuses your existing browser; zero Canvas videos; zero background polling when tab is hidden or Web SDK is active) | Moderate–Heavy (runs inside your browser, but loads heavy home feeds, animations, and background telemetry) | **Heaviest** (`300–700 MB` RAM for its own Chromium instance + background helper/updater/local-indexer processes) |
| **UI & Metadata Bandwidth** | **Lowest** (minimalist UI, no Canvas videos, TanStack Query + 25s server read cache + 7d genre cache) | Higher (promo banners, animated feeds, concert/merch widgets, telemetry) | Higher (full feed + Canvas videos + background sync) |
| **Audio Streaming Bandwidth** | ~160–256 kbps via Spotify Web Playback SDK *(no persistent SSD audio cache across reloads)* | ~160–256 kbps via browser playback *(limited temporary cache)* | Up to **320 kbps** (*Very High*) + **persistent local SSD cache** (replaying cached songs uses ~0 bandwidth) |
| **Listening Analytics (4w / 6m / 1y)** | **Full suite**: Top Tracks, Top Artists (with listening minutes), Top Genres (with song & minute totals), Mood Ring, 6-Axis Mood Radar, 24h Mood Swing Clock, Date/Month Calendar Log, Release Eras, Replay Radar | **None** (Spotify only provides annual Wrapped) | **None** (Spotify only provides annual Wrapped) |
| **Long-Term Play Archiving** | **Yes** (optional Supabase `listening_history` table accumulates plays beyond Spotify's 50-play API cap) | No | No |
| **Smart Shuffle** | **Custom Winskify Smart Shuffle** (anti-clumping artist-dispersion algorithm + 25% fresh discovery interleaving on playlists & library) | Official Spotify Smart Shuffle (uses Spotify's internal recommendation graph) | Official Spotify Smart Shuffle |
| **Synced Lyrics** | **Yes** (free LRCLIB synced lyrics with click-to-seek) | Official Musixmatch lyrics | Official Musixmatch lyrics |
| **Public Read-Only Showcase** | **Yes** (`/share/[token]` with zero PII, revocable/rotatable links) | No | No |
| **Exportable Stats & Playlist Tools** | **Yes** (1080×1920 Listening Spec Card PNG + 1-click Save Top 50 as Playlist + drag/keyboard playlist reorder + square cover upload) | Playlist editing only | Playlist editing + folders |
| **Spotify Jam / Blend / Song Radio** | Not exposed by Spotify's public Web API | **Yes** | **Yes** |
| **Offline Downloads & Equalizer** | Not possible in browser Web Playback SDK | No | **Yes** |
| **Local `.mp3`/`.flac` Playback** | Lists local playlist items (`LOCAL` badge); playback requires transferring to Spotify Desktop | Not supported | **Yes** |
| **Spotify Free Account Playback** | Read/browse stats & library works; **playback control requires Premium** | Plays with ads | Plays with ads |

### Summary: When to Use Each
- **Use Winskify** for daily work/coding/studying in your browser when you want **low RAM/CPU overhead**, zero feed distractions, **auto-connecting Web Playback**, **custom Smart Shuffle**, **deep factual listening analytics** (genres, minutes, mood swings by hour/date/month), and a **shareable public listening page**.
- **Use Spotify Web (`open.spotify.com`)** if you are on a **Spotify Free** account or want **Spotify Jam / Blend / Song Radio** in a browser.
- **Use Spotify Desktop** if you need **Offline Mode**, **320 kbps audio**, a **built-in Equalizer**, **persistent SSD audio caching** for heavy offline/repeat listening, or **local `.mp3`/`.flac` playback**.

---

## Winskify Smart Shuffle Algorithm

Spotify's public Web API does not expose official Smart Shuffle (and restricted `/recommendations` on Personal-tier apps). Winskify implements its own **two-stage Smart Shuffle engine** ([`lib/spotify/smart-shuffle.ts`](lib/spotify/smart-shuffle.ts) & [`POST /api/player/smart-shuffle`](app/api/player/smart-shuffle/route.ts)):

1. **Anti-Clumping Artist-Dispersion Scheduler:**
   - Groups your core tracks (from a chosen playlist, or from your Top Tracks + Saved Library) by primary artist and applies Fisher-Yates shuffling inside each artist bucket.
   - Uses a greedy max-spacing scheduler with a rolling artist cooldown window so **the same artist never clumps back-to-back** whenever other artists remain.
2. **Fresh Discovery Interleaving:**
   - Extracts the dominant artists and genres from your core pool, fetches fresh playable Spotify tracks not already in your core list, deduplicates URIs, and interleaves them cleanly at a musical cadence (`balanced`: 3 core → 1 fresh pick; `discovery`: 2:1; `familiar`: 5:1) while preventing adjacent artist collisions.

Available directly in the **bottom Transport Bar** (`sparkles` icon), **`/player`**, and **every Playlist page** (`smart shuffle` button).

---

## Key Features

- **Auto-Connect Web Playback SDK:** Silently connects `Winskify Web Player` on load/reload, unlocks browser audio on first interaction, and auto-recovers `no_active_device` without manual connect popups.
- **Listening Analytics (`/stats`):**
  - `tracks`, `artists` (with genre + listening minutes & top-song counts), `genres` (with exact song counts, total runtime minutes, and logged plays across `4 weeks`, `6 months`, and `1 year`), and `insights` (light-surface Bklit-inspired Mood Ring, 6-Axis Mood DNA Radar, 24-Hour Mood Swing Timeline, Date/Month Area Log, Top Albums, Release Eras, and Replay Radar).
  - 1-click **Save Top as Playlist** and **Export Spec Card PNG (1080×1920)**.
- **Catalog & Playlist Studio:** Full Library (Tracks, Albums, Artists, Shows, Episodes, Audiobooks), Artist pages with automatic free Top Tracks fallback (Spotify Search + Apple iTunes catalog), drag-and-drop + keyboard playlist reordering, and server-side re-encoded 640×640 JPEG cover upload.
- **Public Showcase (`/share/[token]`):** Opt-in, unlisted, zero-PII public display with `noindex, nofollow`, `Referrer-Policy: no-referrer`, and 1-click token rotation or revocation.

---

## Security Architecture

- **OAuth 2.0 PKCE (S256)** with single-use hashed state tokens and constant-time comparison.
- **Flexible Access Control (`ALLOWED_SPOTIFY_USER_IDS`):** Supports strict comma-separated allowlist (`id1,id2`) or explicit open multi-user mode (`*`) — always fails closed if unset.
- **Server-Only Token Vault:** Spotify access & refresh tokens are encrypted per-user with **AES-256-GCM** (AAD-bound to `user_id`) in Supabase Postgres with **`FORCE ROW LEVEL SECURITY` deny-all** for `anon`/`authenticated`.
- **Hardened HTTP & API Layer:** Per-request CSP nonces, strict same-origin CSRF enforcement on all mutating routes, Upstash Redis sliding-window rate limiting, SHA-256 hashed `HttpOnly; Secure; SameSite=Lax` sessions, and automated bundle secret scanning (`pnpm check:secrets`).

---

## Setup & Deployment

### 1. Environment Variables
Configure the following in `.env.local` (local dev) and Vercel Production Environment Variables:

```env
NEXT_PUBLIC_SITE_URL=https://winskify.winstonjs.dev
SPOTIFY_CLIENT_ID=...
SPOTIFY_CLIENT_SECRET=...
SPOTIFY_REDIRECT_URI=https://winskify.winstonjs.dev/callback
# Specific comma-separated Spotify user IDs, or "*" for open multi-user mode
ALLOWED_SPOTIFY_USER_IDS=*

# 32-byte base64 key (generate via: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
TOKEN_ENC_KEY=...
IP_HASH_SALT=... # >= 16 chars
CRON_SECRET=...  # >= 16 chars

SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...

UPSTASH_REDIS_REST_URL=https://<db>.upstash.io
UPSTASH_REDIS_REST_TOKEN=...
```

### 2. Supabase Migrations
Run the SQL files in `supabase/migrations/` in order in the Supabase SQL Editor:
1. `0001_init.sql` — Core tables + strict RLS deny-all
2. `0002_functions.sql` — Atomic OAuth, refresh lock, session resolution, and cleanup functions
3. `0003_listening_history.sql` — Optional long-term play history archive for multi-month hourly/calendar analytics

### 3. Local Development & Verification

```bash
pnpm install
pnpm dev            # http://127.0.0.1:8888
pnpm typecheck      # TypeScript strict check
pnpm lint           # ESLint
pnpm test           # Unit + integration + CSRF & auth sweeps (Vitest)
pnpm build          # Production build
pnpm check:secrets  # Verify zero secrets leaked in client bundles
pnpm test:e2e       # Playwright visual, a11y (axe-core), & security headers suite
```
