# 06 — Implementation Plan

> The build order for `wjs / spotify`. Each phase ends with **acceptance checks** that must pass before the next phase starts. The paste-ready prompts for each phase are in [07_BUILD_PROMPTS.md](./07_BUILD_PROMPTS.md).

---

## Phase -1 — Owner actions (manual, before any code)

> [!CAUTION]
> The **client secret is visible in the dashboard screenshot** shared in chat. Treat it as compromised. In the Spotify dashboard, click **Rotate client secret** *before* development starts, and only ever paste the new value into `.env.local` and Vercel's env settings. Never paste it into chat, docs, or code.

| # | Action | Where |
|---|---|---|
| 1 | Rotate the client secret | developer.spotify.com → Winston1 → Settings |
| 2 | Redirect URIs: **add** `https://spotify-wjs.vercel.app/callback`, **keep** `http://127.0.0.1:8888/callback`, **remove** the bare `https://spotify-wjs.vercel.app` | Same page → Edit |
| 3 | Add up to 5 users (name and Spotify email) under **User Management**, and note their Spotify user IDs for `ALLOWED_SPOTIFY_USER_IDS` | Dashboard → User Management |
| 4 | Create a Supabase project (region `ap-southeast-1` Singapore, closest to Jakarta). Copy the URL and service-role key | supabase.com |
| 5 | Create an Upstash Redis database (same region). Copy the REST URL and token | upstash.com |
| 6 | Generate secrets: `TOKEN_ENC_KEY`, `IP_HASH_SALT`, `CRON_SECRET` (each `openssl rand -base64 32`) | Local terminal |
| 7 | Confirm the owner account has **Spotify Premium** (required for playback control, the web player, and Personal-tier dev apps) | — |

## Target file tree

```
spotify/
├─ app/
│  ├─ layout.tsx                    # fonts, nonce, providers, transport bar slot
│  ├─ page.tsx                      # landing
│  ├─ denied/page.tsx
│  ├─ callback/route.ts             # OAuth callback (matches dashboard URI)
│  ├─ (app)/                        # authenticated group (layout calls requireUser)
│  │  ├─ layout.tsx                 # nav + transport bar + footer
│  │  ├─ dashboard/page.tsx
│  │  ├─ stats/page.tsx
│  │  ├─ recent/page.tsx
│  │  ├─ player/page.tsx
│  │  ├─ library/page.tsx
│  │  ├─ playlists/page.tsx
│  │  ├─ playlists/new/page.tsx
│  │  ├─ playlists/[id]/page.tsx
│  │  ├─ playlists/[id]/edit/page.tsx
│  │  ├─ search/page.tsx
│  │  ├─ album/[id]/page.tsx · artist/[id]/page.tsx · show/[id]/page.tsx · audiobook/[id]/page.tsx
│  │  └─ settings/page.tsx
│  ├─ actions/                      # server actions (player, library, follow, playlists, prefs)
│  └─ api/
│     ├─ auth/login/route.ts · auth/logout/route.ts
│     ├─ me/route.ts
│     ├─ player/{state,devices,queue,sdk-token}/route.ts · player/[action]/route.ts
│     ├─ top/route.ts · recent/route.ts
│     ├─ library/[kind]/route.ts · library/contains/route.ts
│     ├─ following/artists/route.ts
│     ├─ playlists/route.ts · playlists/[id]/route.ts · playlists/[id]/cover/route.ts
│     ├─ search/route.ts · catalog/[type]/[id]/route.ts
│     ├─ account/{sessions,export,delete}/route.ts
│     └─ cron/cleanup/route.ts
├─ components/
│  ├─ chrome/  (TopNav, TransportBar, Footer, SpotifyAttribution)
│  ├─ catalog/ (GridCard, CatalogGrid, TrackList, TrackRow, HeroBand, RankLabel)
│  ├─ player/  (Controls, ProgressLine, VolumeSlider, DevicePicker, QueuePanel, WebPlayerProvider)
│  ├─ ui/      (Button, Input, Segmented, Modal, Toast, WarningTriangle, Skeleton, Icon)
│  └─ menus/   (ItemActionMenu, AddToPlaylistModal)
├─ lib/
│  ├─ env.ts                        # zod-validated env (server-only)
│  ├─ security.ts                   # verifySameOrigin, isSafeInternalPath, sanitizeSingleLine, hashIp
│  ├─ crypto/vault.ts               # AES-256-GCM encrypt/decrypt (server-only)
│  ├─ auth/{session,oauth,require-user,tokens}.ts
│  ├─ db/{client,users,credentials,sessions,oauth,preferences,snapshots,audit,capabilities,account}.ts
│  ├─ spotify/{client,scopes,ids,schemas,capabilities,errors}.ts
│  ├─ spotify/endpoints/{me,player,top,recent,library,follow,playlists,search,catalog}.ts
│  ├─ rate-limit.ts · log.ts · html-entities.ts · image/cover.ts
│  └─ query/ (TanStack keys, hooks: usePlayerState, useSaved, ...)
├─ middleware.ts                    # nonce CSP + session-presence redirect
├─ supabase/migrations/0001_init.sql · 0002_functions.sql · seed.sql
├─ scripts/probe-spotify.ts · scripts/reencrypt-tokens.ts · scripts/check-bundle-secrets.ts
├─ tests/unit/** · tests/integration/** · tests/e2e/** · tests/mocks/spotify/**
├─ styles/globals.css               # @theme tokens
├─ public/fonts/Inter-Variable.woff2 · public/brand/spotify-logo-{black,white}.svg
├─ next.config.ts · vercel.json · .env.example · .gitignore · SECURITY_AUDIT.md
└─ docs/ (these 7 files)
```

## Phases

### Phase 0 — Scaffold, env, security baseline (≈ 0.5 day)
**Tasks**
1. `pnpm create next-app` (TS, App Router, ESLint, Tailwind v4, no `src/`). Turn on `strict` and `noUncheckedIndexedAccess`.
2. Install `zod @supabase/supabase-js @upstash/ratelimit @upstash/redis @tanstack/react-query server-only sharp`, and as dev dependencies `vitest @playwright/test msw`.
3. `.gitignore` covers `.env*` with `!.env.example`. Write `.env.example` with placeholder values only.
4. `lib/env.ts` (Zod, fails closed in production). `lib/security.ts`. `lib/log.ts` with redaction.
5. `next.config.ts` static headers (TRD §9.1 minus CSP) and `poweredByHeader: false`. `middleware.ts` generates a per-request nonce and sets the CSP.
6. `styles/globals.css` with every DESIGN token (Design Brief §2). Self-hosted Inter.
7. ESLint: `no-eval`, `no-implied-eval`, `react/no-danger`, and a custom `no-restricted-syntax` rule banning `NEXT_PUBLIC_` names containing `SECRET|KEY|TOKEN`.
8. `scripts/probe-spotify.ts`: with a **manually provided** dev access token, call each capability endpoint once and print a table of available/forbidden. Run it as soon as Phase 1 can produce a token.

**Acceptance:** `pnpm build` passes, securityheaders.com-equivalent check passes locally (curl `-I`), and unit tests for `isSafeInternalPath`/`verifySameOrigin` pass.

### Phase 1 — Database, crypto, OAuth, sessions (≈ 1 day)
**Tasks**
1. Apply migrations `0001`/`0002` and the seed (Backend Schema §3–5).
2. `lib/crypto/vault.ts` (AES-256-GCM, AAD = userId, versioned keys) with tests for round-trip, tamper → throws, and wrong AAD → throws.
3. `lib/db/*` repositories.
4. `/api/auth/login`, `/callback`, `/api/auth/logout`, `lib/auth/session.ts`, `requireUser()`, allowlist enforcement.
5. `lib/auth/tokens.ts`: `getAccessToken()` with single-flight refresh, `invalid_grant` handling, and refresh-token rotation.
6. `middleware.ts` presence gate for `(app)` routes. `(app)/layout.tsx` calls `requireUser()`.
7. Run `probe-spotify.ts` and record the results in `endpoint_capabilities` plus a `docs/CAPABILITIES.md` table.

**Acceptance:** real login works on `http://127.0.0.1:8888`. A non-allowlisted account lands on `/denied` with no DB row. A tampered state returns 400. The session cookie is HttpOnly. The DB shows ciphertext only. A forced expiry causes a refresh. Logout revokes the row.

### Phase 2 — Spotify client and read APIs (≈ 1 day)
**Tasks**
1. `lib/spotify/client.ts` (TRD §5): timeouts, 401 retry, 429 gate (`ra:{uid}`), 403 → capability marking, Zod response picking.
2. Endpoint modules plus BFF routes for `me`, `player/state|devices|queue`, `top`, `recent`, `library/[kind]`, `library/contains`, `following/artists`, `playlists`, `playlists/[id]`, `search`, `catalog/[type]/[id]`.
3. `lib/rate-limit.ts` buckets (TRD §10) applied to every route.
4. MSW mocks and integration tests for each route (auth required, validation errors, upstream error mapping).
5. A test that auto-enumerates `app/api/**/route.ts` and asserts 401 without a cookie (except login, callback, and cron).

**Acceptance:** all read routes return trimmed JSON. The unauthenticated sweep test passes. Search uses `limit ≤ 10`. Playlist items use `/items`.

### Phase 3 — Design system and app chrome (≈ 1 day)
**Tasks**
1. UI primitives: Button, Input, Segmented, Modal, Toast, WarningTriangle, Skeleton, Icon (Lucide at strokeWidth 1, or custom).
2. Chrome: TopNav, Footer with Spotify attribution, TransportBar shell, HeroBand, GridCard, CatalogGrid, TrackList/TrackRow, RankLabel.
3. Legibility mode and reduce-motion via `data-*` attributes on `<html>`.
4. A `/dev/kitchen-sink` page (only when `NODE_ENV!=='production'`) showing every component for visual QA.
5. A Playwright visual check asserting that computed `border-radius` is `0px` and `box-shadow` is `none` on all elements of the kitchen sink.

**Acceptance:** the kitchen sink matches the Design Brief, the radius/shadow test passes, and axe-core shows 0 serious violations.

### Phase 4 — Read pages (≈ 1.5 days)
**Tasks:** landing, dashboard (`Promise.allSettled` sections), stats (URL-synced toggles), recent (day dividers), library (tabs plus infinite scroll), playlists grid and detail (read), search (debounced, URL-synced), album/artist/show/audiobook detail pages (capability-gated sections), and skeleton, empty, and error states for each.

**Acceptance:** every page renders with real data, has its empty and error states, works on keyboard only, and stays within the LCP budget on the dashboard (Lighthouse ≥ 90 performance, 100 best practices).

### Phase 5 — Playback control, queue, devices (≈ 1 day)
**Tasks**
1. Server action `playerAction` (discriminated-union Zod: play {context_uri?|uris?|offset?|position_ms?}, pause, next, previous, seek {position_ms}, volume {percent 0–100}, shuffle {state}, repeat {state: track|context|off}, transfer {device_id, play}, queue {uri}).
2. `usePlayerState` polling policy (TRD §8) with interpolated progress and visibility pause.
3. TransportBar controls (optimistic plus rollback), DevicePicker modal, QueuePanel, `/player` page.
4. Error mapping: premium_required, no_active_device, restricted.
5. Keyboard shortcuts (gated by the preference, ignored while typing in inputs).

**Acceptance:** each control works against a real Premium account. Rollback works when the device goes offline. A free account shows the premium notice. Polling stops when the tab is hidden (verified in the network panel).

### Phase 6 — Library, follow, and playlist writes (≈ 1.5 days)
**Tasks**
1. `librarySave`/`libraryRemove` (unified `/me/library` with legacy fallback chosen by capability), `useSaved` batched `contains` (≤40 URIs per call, debounced batching).
2. `follow`/`unfollow` for artists, users, and playlists.
3. Playlists: create (`POST /me/playlists`), edit details, add (with duplicate warning), remove (with snapshot_id), reorder (drag plus `alt+↑/↓`), and the AddToPlaylistModal showing editable playlists only.
4. Server-side ownership check before every playlist mutation.
5. Cover upload route plus `lib/image/cover.ts` (magic bytes, sharp re-encode, base64 ≤ 256 KB) with tests (PNG, JPEG, fake JPEG with HTML body, SVG rejected, 5 MB rejected).

**Acceptance:** every write works end to end. Non-owners can't edit (UI hidden **and** the server returns 403). The cover test matrix passes. The CSRF test (cross-origin POST) gets 403 on every mutation route.

### Phase 7 — Web Playback SDK (≈ 0.5–1 day)
**Tasks:** `/api/player/sdk-token`, `WebPlayerProvider` (lazy script with the nonce, `activateElement` on click, event wiring, disconnect on logout), the "this browser" device entry, and CSP tuning (keep the allowances narrow; document each one in `SECURITY_AUDIT.md`).

**Acceptance:** audio plays in Chrome and Edge, with no CSP violations in the console. Logout disconnects the player. The token never appears in `localStorage` or `sessionStorage`.

### Phase 8 — Settings, privacy, snapshots (≈ 1 day)
**Tasks:** Settings sections (Design Brief §4 and App Flow §10), sessions list/revoke/sign-out-everywhere, export JSON, delete my data, refresh-token expiry banner, snapshots opt-in plus the daily capture (on dashboard visit, at most once per day, IDs and ranks only), deltas on `/stats`, and the cron cleanup route with timing-safe `CRON_SECRET` plus `vercel.json`.

**Acceptance:** the export contains no ciphertext or hashes. Delete removes all rows (verified with SQL). Revoking another session logs that browser out on its next request. The cron rejects a wrong or missing secret.

### Phase 9 — Hardening and launch (≈ 1 day)
**Tasks**
1. Work through the Security Bible pre-launch checklist and record evidence in `SECURITY_AUDIT.md` (a table mirroring Bible items 1–26 with a status and the file that implements each).
2. `scripts/check-bundle-secrets.ts`: build, then grep `.next/static` for env secret **values** and forbidden names. Run it in CI.
3. `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm build && pnpm audit --prod`.
4. Lighthouse and axe pass. Manual pentest: open redirect payloads, CSRF, IDOR (session-revoke another user's session ID), oversized inputs, rate-limit bursts.
5. Vercel production env vars, deploy, real login on `https://spotify-wjs.vercel.app`, and a smoke test of every feature.

**Acceptance:** all checks green and `SECURITY_AUDIT.md` complete. Production login works.

## Timeline (≈ 9–10 working days solo with AI assistance)

```mermaid
flowchart LR
  P0["P0 scaffold 0.5d"] --> P1["P1 auth+db 1d"] --> P2["P2 read APIs 1d"] --> P3["P3 design system 1d"] --> P4["P4 read pages 1.5d"] --> P5["P5 playback 1d"] --> P6["P6 writes 1.5d"] --> P7["P7 web player 0.5-1d"] --> P8["P8 settings 1d"] --> P9["P9 harden+launch 1d"]
```

## Definition of done (whole project)
Matches PRD §10. Every phase's acceptance checks pass, `SECURITY_AUDIT.md` is complete, and production is deployed.
