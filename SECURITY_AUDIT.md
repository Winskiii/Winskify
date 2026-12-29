# Security Audit & Compliance Report — `wjs / spotify`

> **Product:** `wjs / spotify` — Private Spotify Listening Console & Opt-In Public Display  
> **Audit Phase:** Phase 9 — Hardening, QA & Launch Readiness  
> **Baseline:** [SECURITY_BIBLE.md](./SECURITY_BIBLE.md) (SB-1 .. SB-26), [TRD](./docs/02_TRD.md), [Design Brief](./docs/04_DESIGN_BRIEF.md)  
> **Date:** 2026-12-29

---

## 1. Security Bible Compliance Matrix (SB-1 .. SB-26)

| SB # | Vulnerability Class | CWE / OWASP | Status | Primary Controls, Exact Files & Functions | Proving Tests |
|---|---|---|---|---|---|
| **SB-1** | SQL Injection | CWE-89 / A03 | **Protected** | Parameterized Supabase PostgREST queries and Postgres RPCs only (`lib/db/*`, `supabase/migrations/0002_functions.sql` with `set search_path = ''`); strict base62/URI/UUID/token regex validation (`lib/spotify/ids.ts`, `SHARE_TOKEN_REGEX` in `lib/db/shares.ts`); Postgres `CHECK` constraints (`supabase/migrations/0001_init.sql`). | `tests/integration/spotify-client.test.ts` (ID/URI/path regex guards), `tests/unit/security.test.ts` |
| **SB-2** | Cross-Site Scripting (XSS) | CWE-79 / A03 | **Protected** | React automatic text escaping; zero `dangerouslySetInnerHTML` anywhere in runtime code (enforced by ESLint `react/no-danger: error`); Spotify HTML-entity playlist descriptions decoded to plain text (`decodeHtmlEntities()` in `lib/html-entities.ts`) with anchor tags stripped; external Spotify links validated strictly to `https://open.spotify.com/` (`isSafeSpotifyUrl()` in `lib/security.ts` & `lib/query/format.ts`); strict per-request nonce CSP (`middleware.ts`). | `tests/unit/html-entities.test.ts`, `tests/e2e/visual-and-security.spec.ts` (CSP headers + 0 CSP violations) |
| **SB-3** | Cross-Site Request Forgery (CSRF) | CWE-352 / A01 | **Protected** | `verifySameOrigin()` (`lib/security.ts`) + `requireMutatingUser()` (`lib/spotify/errors.ts`) checking `Origin`, `Referer`, and `Sec-Fetch-Site` on every `POST`/`PUT`/`PATCH`/`DELETE` API route (fails closed when missing/mismatched and audits `csrf_blocked`); Next.js Server Action built-in Origin verification (`app/actions/*`); `SameSite=Lax` cookies (`lib/auth/cookies.ts`); zero state-changing `GET` endpoints. | `tests/integration/csrf-sweep.test.ts` (all mutating API routes auto-enumerated), `tests/e2e/visual-and-security.spec.ts` (`POST /api/account/delete` cross-origin -> 403), `tests/unit/security.test.ts` |
| **SB-4** | Server-Side Request Forgery (SSRF) | CWE-918 / A10 | **Protected** | Zero user-supplied server `fetch()` base URLs; hardcoded origins (`https://api.spotify.com/v1` in `lib/spotify/client.ts`, `https://accounts.spotify.com` in `lib/auth/oauth.ts`, env-bound Supabase & Upstash URLs); `buildSpotifyUrl()` enforces `PATH_GUARD_REGEX` (`^\/[a-zA-Z0-9/_\-]+$`), blocks `..`, and re-verifies `url.origin === 'https://api.spotify.com'`; playlist covers uploaded strictly as multipart file bytes, never remote URLs (`app/api/playlists/[id]/cover/route.ts`). | `tests/integration/spotify-client.test.ts` (rejects full URL & `..` traversal with 400) |
| **SB-5** | Misconfigured CORS | CWE-942 / A05 | **Protected** | Same-origin default; zero `Access-Control-Allow-Origin` headers anywhere in `next.config.ts`, `middleware.ts`, or `app/api/**`. | Static scan verified 0 occurrences of `Access-Control-Allow-Origin` |
| **SB-6** | Remote Code Execution (RCE) | CWE-94 / A03 | **Protected** | Zero `eval()`, `new Function()`, `child_process`, `exec()`, or `spawn()` anywhere in runtime code; enforced by ESLint `no-eval`, `no-implied-eval`, `no-new-func` (`eslint.config.mjs`). | `pnpm lint` + static code scan |
| **SB-7** | Prompt Injection | OWASP LLM01 | **Not Exposed / N/A** | Zero runtime LLMs or autonomous AI tool execution in the application. | Architectural N/A |
| **SB-8** | Session Hijacking | CWE-384 / A07 | **Protected** | Opaque 32-byte random session tokens (`generateSessionToken()` in `lib/db/sessions.ts`) stored strictly as SHA-256 `bytea` hashes in Postgres; `__Host-sid` cookie in prod (`HttpOnly; Secure; SameSite=Lax; Path=/`, `lib/auth/cookies.ts`); fresh session rotated on every login (session fixation defense); 7-day sliding idle / 30-day absolute expiry enforced in `resolve_session()` (`0002_functions.sql`); HSTS `max-age=63072000; includeSubDomains; preload` (`next.config.ts`); `Cache-Control: no-store` on all auth/API responses. | `tests/unit/auth-tokens.test.ts`, `tests/e2e/visual-and-security.spec.ts` (headers + `/dashboard` redirect) |
| **SB-9** | Exposed API Keys & Secrets | CWE-798 / A02 | **Protected** | `.env*` gitignored (`!.env.example` in `.gitignore`); `import 'server-only'` on all server modules (`lib/env.ts`, `lib/crypto/vault.ts`, `lib/auth/*`, `lib/db/*`, `lib/spotify/*`, `lib/rate-limit.ts`, `lib/log.ts`, `lib/security.ts`, `lib/image/cover.ts`); AES-256-GCM token vault with 12-byte random IV & user-bound AAD (`lib/crypto/vault.ts`); ESLint `no-restricted-syntax` bans `NEXT_PUBLIC_*` secret names (`eslint.config.mjs`); structured log redaction (`redact()` in `lib/log.ts`); post-build bundle secret scanner (`scripts/check-bundle-secrets.ts`). | `pnpm check:secrets`, `pnpm lint`, `tests/unit/vault.test.ts` |
| **SB-10** | Unauthenticated Endpoints | CWE-306 / A01 | **Protected** | Defense in depth: `middleware.ts` presence gate redirects unauthenticated `(app)` routes to `/?next=...`, AND every `(app)` layout/page (`requirePageUser()`), API route (`requireUser()` / `requireMutatingUser()`), and Server Action (`app/actions/*`) independently verifies the DB session and re-checks `ALLOWED_SPOTIFY_USER_IDS` (`lib/auth/require-user.ts`). `/api/cron/cleanup` enforces constant-time `CRON_SECRET` Bearer auth and fails closed (`500`) in prod if unset. Public `/api/share/[token]/*` endpoints require valid 32–64 char enabled tokens and return `404` otherwise. | `tests/integration/unauthenticated-sweep.test.ts` (all API routes auto-enumerated), `tests/e2e/visual-and-security.spec.ts` |
| **SB-11** | Mass Assignment | CWE-915 / A04 | **Protected** | Strict Zod `.strict()` schemas on every mutating route and Server Action (`playerActionSchema`, `createPlaylistSchema`, `updatePlaylistDetailsSchema`, `addPlaylistItemsSchema`, `removePlaylistItemsSchema`, `reorderPlaylistItemsSchema`, `preferencesPatchSchema`, `publicSharePatchSchema`, `deleteAccountSchema`, `deleteBodySchema`); explicit server-side Spotify request payload construction (`lib/spotify/endpoints/*`). | `tests/integration/spotify-client.test.ts` (`playerActionSchema` rejects unknown fields like `offsetUri`) |
| **SB-12** | Unverified Webhooks / Cron Auth | CWE-345 / A08 | **Protected** | Spotify Web API exposes no webhooks. OAuth state comparison (`app/callback/route.ts`) and Vercel Cron Bearer verification (`app/api/cron/cleanup/route.ts`) use `timingSafeEqualStr()` (SHA-256 digest + `crypto.timingSafeEqual` in `lib/security.ts`). OAuth states are single-use via atomic `consume_oauth_state()` RPC (`0002_functions.sql`). | `tests/unit/security.test.ts`, `tests/integration/unauthenticated-sweep.test.ts` |
| **SB-13** | Public Storage Buckets | CWE-732 / A01 | **Protected** | Zero Supabase Storage buckets are created or used; playlist covers are processed in memory via `sharp` and transmitted directly to Spotify `PUT /playlists/{id}/images`. | `supabase/migrations/0001_init.sql`, `app/api/playlists/[id]/cover/route.ts` |
| **SB-14** | No Input Validation | CWE-20 / A03 | **Protected** | Strict Zod schemas on every API route query/body and Server Action (`app/api/**`, `app/actions/**`) with bounded string lengths, numeric ranges, array limits (`<=40` library URIs, `<=100` playlist items, search `limit <= 10`), and regex IDs; mirrored by Postgres `CHECK` constraints across all 9 tables (`0001_init.sql`). | `tests/integration/spotify-client.test.ts`, `tests/unit/security.test.ts` |
| **SB-15** | No File Upload Validation | CWE-434 / A04 | **Protected** | `processPlaylistCover()` (`lib/image/cover.ts`) + `app/api/playlists/[id]/cover/route.ts`: enforces `<= 4 MB` raw limit, verifies magic bytes strictly (`FF D8 FF` JPEG or `89 50 4E 47 0D 0A 1A 0A` PNG — rejects SVG, GIF, WebP, HTML, empty), validates decoded `sharp` metadata with pixel cap (`limitInputPixels`), auto-rotates, center-crops to 640×640, strips all EXIF/IPTC/XMP/ICC metadata, and steps down JPEG quality until base64 `<= 256 KB` (413 if uncompressible); rate limited 5 / 10 min. | `tests/integration/cover.test.ts` (8 tests: JPEG EXIF strip, PNG re-encode, fake JPEG/HTML, SVG, GIF, WebP, >4 MB, quality step-down & 413) |
| **SB-16** | Excessive AI Permission | OWASP LLM06 | **Not Exposed / N/A** | Zero autonomous AI agents or tool calls in production runtime. | Architectural N/A |
| **SB-17** | Privilege Escalation (IDOR / BOLA) | CWE-639 / A01 | **Protected** | Postgres RLS enabled + forced with zero policies and `REVOKE ALL` from `anon, authenticated` on all 9 tables (`0001_init.sql`); `userId` derived strictly from server-verified session (`requireUser()`); session revocation scopes by BOTH `id` AND `user_id` (`revokeSession()` in `lib/db/sessions.ts`); every playlist mutation & cover upload enforces `assertPlaylistOwnership()` (`owner.id === me.spotify_user_id || collaborative`) server-side BEFORE calling Spotify (`lib/spotify/endpoints/playlists.ts`). | `tests/integration/spotify-client.test.ts` (blocks non-owner playlist mutations with 403 before Spotify call), `supabase/migrations/0001_init.sql` |
| **SB-18** | Authentication Bypass | CWE-287 / A07 | **Protected** | Server-verified DB session on every private request (`resolve_session`); allowlist re-checked on every `requireUser()` call (`isSpotifyUserAllowed()`); zero dev auth-bypass routes; `MOCK_SPOTIFY=1` fails closed (throws error) if ever set in production (`lib/env.ts`); `/dev/kitchen-sink` calls `notFound()` in production (`app/dev/kitchen-sink/page.tsx`); `/api/player/sdk-token` requires `Sec-Fetch-Site: same-origin` (fails closed if missing in production). | `tests/integration/unauthenticated-sweep.test.ts`, `tests/unit/auth-tokens.test.ts` |
| **SB-19** | Open Redirect | CWE-601 / A01 | **Protected** | `isSafeInternalPath()` (`lib/security.ts`) applied at `/api/auth/login`, `/callback`, `app/page.tsx`, `lib/db/oauth.ts`, and `requirePageUser()`, rejecting `//evil.com`, `/\evil.com`, `%2F%2F`, `%5C`, control chars, schemes, and double-encoded tricks; mirrored by Postgres `CHECK` constraint on `oauth_states.next_path` (`0001_init.sql`). | `tests/unit/security.test.ts` (exhaustive open-redirect vector matrix) |
| **SB-20** | HTTP / Email Header Injection (CRLF) | CWE-93 / A03 | **Protected** | `sanitizeSingleLine()` (`lib/security.ts`) strips `\r`, `\n`, `\0`, and ASCII control chars on `Content-Disposition` export filenames (`app/api/account/export/route.ts`), `device_label`, and share `headline`. | `tests/unit/security.test.ts` |
| **SB-21** | CSV Formula Injection | CWE-1236 | **Not Exposed / N/A** | Data export is JSON only (`application/json`, `app/api/account/export/route.ts`); no CSV export exists. | Architectural N/A |
| **SB-22** | Brute Force / API DoS | CWE-770 | **Protected** | Upstash Redis sliding-window rate limiter (`lib/rate-limit.ts`) applied across all 12 buckets (`auth:login`, `auth:callback`, `player:state`, `player:action`, `player:sdk-token`, `read`, `search`, `write`, `cover`, `account:export`, `account:delete`, `share:view`); fails closed in production if Upstash credentials are missing (`lib/env.ts` & `lib/rate-limit.ts`); client IPs salted HMAC-SHA256 hashed (`hashIpHex()`); Spotify `429 Retry-After` gated per user via Redis `ra:{uid}`. | `tests/integration/spotify-client.test.ts` (429 inline retry + `ra:{uid}` gate) |
| **SB-23** | Clickjacking & Missing Security Headers | CWE-1021 / A05 | **Protected** | `middleware.ts` sets per-request nonce `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `upgrade-insecure-requests` in prod) and `X-Robots-Tag: noindex, nofollow` on protected/API/share routes; `next.config.ts` enforces `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` (`strict-origin-when-cross-origin` globally, `no-referrer` on `/share/:path*` and `/api/share/:path*`), `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, and `poweredByHeader: false`. | `tests/e2e/visual-and-security.spec.ts` (verifies every header on `/` and `/share/AAAA...`) |
| **SB-24** | Race Conditions & Replay Attacks | CWE-362 | **Protected** | OAuth state consumed atomically once (`consume_oauth_state` `WHERE consumed_at IS NULL RETURNING`); Spotify token refresh serialized via DB single-flight lock (`claim_refresh_lock` + bounded retry loop in `lib/auth/tokens.ts`); playlist edits pass `snapshot_id` for conflict detection (`409`). | `tests/unit/auth-tokens.test.ts` (single-flight refresh + `invalid_grant` revocation) |
| **SB-25** | Client-Side PII Leakage & Privacy | UU PDP / CWE-200 | **Protected** | Logout & account deletion disconnect Web Playback SDK, call `queryClient.clear()`, and clear `sessionStorage` (`SettingsClient.tsx`); SDK access token kept strictly in JS closure memory (never `localStorage`/`sessionStorage`, `WebPlayerProvider.tsx`); client IPs salted HMAC-SHA256 hashed (`hashIp()`); zero analytics scripts loaded by default (`analytics_consent = false`); full JSON export (`GET /api/account/export` excluding ciphertexts, hashes, and share tokens) & cascading account deletion (`POST /api/account/delete` -> `delete_user_data()` RPC); daily rank snapshots are opt-in and store base62 IDs + integer ranks only. | `tests/integration/spotify-client.test.ts` (public share PII audit), `lib/db/account.ts`, `components/player/WebPlayerProvider.tsx` |
| **SB-26** | Supply Chain & Dead Attack Surface | CWE-1104 / A06 | **Protected** | Minimal production dependency tree; `sharp` upgraded to `^0.35.6`, `zod` upgraded to `^4.6.7`, `postcss` pinned via `pnpm.overrides` (`>=8.5.35`); `pnpm audit --prod` reports **0 known vulnerabilities**; lockfile committed; zero unused payment/auth SDKs. | `pnpm audit --prod` (0 vulnerabilities, exit 0) |

---

## 2. Public Share (`/share/[token]`) Threat Model & Zero-PII Verification

The opt-in public listening display lets the owner publish an unlisted, read-only catalogue URL (`/share/[token]`) while preserving complete privacy and preventing unauthorized actions.

### Threat Mitigations
1. **Token Guessing / Enumeration:** Share tokens are generated from 32 cryptographically random bytes (`crypto.randomBytes(32).toString('base64url')`, 256 bits of entropy, 43 characters). Format is validated via `SHARE_TOKEN_REGEX` (`^[A-Za-z0-9_-]{32,64}$`) before querying Postgres. Disabled, invalid, or rotated tokens return uniform `404 Not Found`.
2. **Search Engine Indexing & Referer Token Leakage:** Both `middleware.ts` and `next.config.ts` enforce `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer` on `/share/:path*` and `/api/share/:path*` (including 404 responses), preventing external links (e.g., `open.spotify.com`) from receiving the secret share token in HTTP `Referer` headers.
3. **Abuse / Spotify Quota Exhaustion via Public Traffic:**
   - IP-keyed sliding-window rate limit (`share:view`: 30 req/min per salted-hashed IP) enforced on `/share/[token]` and all three `/api/share/[token]/*` endpoints.
   - Server-side Redis/memory TTL caching in `lib/spotify/share-service.ts` (`nowPlaying`: 20s, `recent`: 60s, `top`/`playlists`/`summary`: 300s).
   - Cache key incorporates `share.updated_at` (`summary:${share.updated_at}`), ensuring toggling off any section or editing the headline takes effect immediately without waiting for TTL expiry.
   - Disabling sharing or rotating the token immediately revokes access because `getEnabledPublicShareByToken(token)` executes before cache lookup.
4. **Zero-PII & Zero-Control Guarantee:**
   - **Never returned in `PublicShareDisplayDto` or `/api/share/[token]/*`:** `email`, `country`, `product`, internal Postgres `user_id`, `share_token`, active playback `device` (name/type/volume), playback `context` on recent plays, private playlists, or collaborative playlists (`playlist.isPublic === true && !playlist.collaborative` filter strictly enforced).
   - **Zero mutating controls:** `PublicShareView.tsx` renders read-only `<HeroBand readOnly />`, `<GridCard />` without `onPlay`/`actionMenu`, and `<TrackList readOnly />` with zero internal `(app)` route links.
   - **Automated proof:** `tests/integration/spotify-client.test.ts` serializes the full `getPublicShareDisplay()` output and asserts absence of email, country, device name/ID, private/collaborative playlist names, share token, and internal user UUID, plus verifies immediate cache invalidation on `updated_at` change.

---

## 3. Content-Security-Policy (CSP) Source-by-Source Justification

CSP is dynamically generated per request in `middleware.ts` with a 128-bit cryptographic nonce (`crypto.getRandomValues(new Uint8Array(16))`, base64-encoded). The nonce is forwarded internally via `x-nonce` on `requestHeaders` (consumed by `app/(app)/layout.tsx`) and never echoed as a separate response header.

| Directive | Production Value | Justification |
|---|---|---|
| `default-src` | `'self'` | Deny all unspecified resource origins by default. |
| `script-src` | `'self' 'nonce-{NONCE}' 'strict-dynamic' https://sdk.scdn.co` | Executes only nonce-tagged Next.js scripts and the lazily loaded Spotify Web Playback SDK (`https://sdk.scdn.co/spotify-player.js`, tagged with `script.nonce`). `'strict-dynamic'` permits Next.js chunk loading while blocking injected inline scripts (`unsafe-inline` / `unsafe-eval` absent in production; dev uses `'unsafe-eval'` strictly for Next.js Fast Refresh). |
| `style-src` | `'self' 'nonce-{NONCE}'` | Allows compiled Tailwind CSS stylesheets served from `'self'` and nonce-verified styles; blocks unauthenticated inline style injection in production (dev allows `'unsafe-inline'` for Next.js dev overlay/HMR). |
| `img-src` | `'self' data: blob: https://i.scdn.co https://mosaic.scdn.co https://*.spotifycdn.com https://*.scdn.co` | `'self'` for monochrome Spotify brand SVGs; `blob:` for local playlist cover crop preview (`URL.createObjectURL` in `PlaylistCoverUploader.tsx`); `data:` for `next/image` placeholders; Spotify CDN hosts for unmodified album/artist/playlist artwork. |
| `font-src` | `'self'` | Inter (weights 100 & 300) is self-hosted by `next/font/google` at build time into `/_next/static/media/`; zero third-party font requests at runtime. |
| `connect-src` | `'self' https://api.spotify.com https://*.spotify.com wss://*.spotify.com https://*.scdn.co https://*.spotifycdn.com` | `'self'` for BFF `/api/*` calls; Spotify HTTPS & WSS origins strictly required by the in-browser Web Playback SDK (`sdk.scdn.co`) for Spotify Connect dealer WebSockets, EME license exchange, and playback telemetry. |
| `frame-src` | `https://sdk.scdn.co` | Required by Spotify Web Playback SDK, which mounts a hidden `sdk.scdn.co` iframe for EME/Widevine DRM audio playback. |
| `media-src` | `'self' blob: https://*.scdn.co https://*.spotifycdn.com` | Required for Web Playback SDK encrypted audio streams (`blob:` MSE buffers and Spotify audio CDN segments). |
| `object-src` | `'none'` | Completely blocks Flash/Java/legacy plugins. |
| `base-uri` | `'self'` | Prevents `<base>` tag hijacking of relative URLs. |
| `form-action` | `'self' https://accounts.spotify.com` | Restricts form submissions strictly to same-origin and Spotify OAuth. |
| `frame-ancestors` | `'none'` | Prevents clickjacking (paired with `X-Frame-Options: DENY`). |
| `upgrade-insecure-requests` | *(production only)* | Automatically upgrades subresource requests to HTTPS in production. |

**Companion `Permissions-Policy` EME/Autoplay Allowances (`next.config.ts`):**
`camera=(), microphone=(), geolocation=(), payment=(), usb=(), encrypted-media=(self "https://sdk.scdn.co"), autoplay=(self "https://sdk.scdn.co")` — locks down all unused hardware sensors while narrowly granting `encrypted-media` and `autoplay` only to `'self'` and `https://sdk.scdn.co` for Web Playback SDK playback.

---

## 4. Spotify Developer Policy & Brand Compliance Summary

| Requirement | Implementation | Verified Location |
|---|---|---|
| **Monochrome Spotify Attribution Logo** | Official monochrome Spotify logos (`spotify-logo-black.svg` on Canvas Mist, `spotify-logo-white.svg` on Carbon) rendered at `84×24px` (`min-w-[70px]`) with clear space on landing hero, every content page header, public share page, and footer ("content provided by Spotify"). | `components/chrome/SpotifyAttribution.tsx`, `components/chrome/Footer.tsx`, `app/page.tsx` |
| **"Open in Spotify" Links** | Every track, album, artist, playlist, show, episode, and audiobook exposes a validated `https://open.spotify.com/...` link paired with the monochrome Spotify icon. | `OpenInSpotifyLink` in `components/chrome/SpotifyAttribution.tsx`, `GridCard.tsx`, `TrackRow.tsx`, `ItemActionMenu.tsx` |
| **Unaltered Artwork** | Album/artist/playlist covers render square (`1:1`), full-bleed, `0px` radius, zero filters, zero color overlays, and zero text overlaid on images. | `GridCard.tsx`, `HeroBand.tsx`, `TrackRow.tsx` |
| **Unaltered Metadata Casing** | Lowercase styling is restricted strictly to UI chrome; all Spotify track titles, artist names, album titles, playlist names, and show names preserve original Spotify casing (HTML entities decoded to plain text without altering casing). | `GridCard.tsx`, `TrackRow.tsx`, `HeroBand.tsx`, `lib/html-entities.ts` |
| **No Catalogue Persistence / Audio Redistribution** | Zero Spotify audio or catalogue metadata is persisted in Postgres. Opt-in `top_item_snapshots` stores strictly base62 Spotify IDs and integer ranks (`[{"id":"...","rank":1}]`). Public share caches live strictly in ephemeral Redis/memory TTLs (`<= 300s`). | `supabase/migrations/0001_init.sql`, `lib/db/snapshots.ts`, `lib/spotify/share-service.ts` |
| **Least-Privilege Scopes & 2026 Tier Compliance** | Mobile-only `app-remote-control` is never requested (`lib/spotify/scopes.ts`). Search `limit` is clamped `<= 10`. Playlist items use `/playlists/{id}/items` with `/tracks` fallback; library uses `/me/library` with legacy fallback; 403 tier restrictions are tracked in `endpoint_capabilities` and gracefully hidden. | `lib/spotify/scopes.ts`, `lib/spotify/capabilities.ts`, `lib/spotify/endpoints/*` |

---

## 5. Phase 9 Audit Remediation Log

During this audit, the following bugs, security hardening improvements, and dependency vulnerabilities were identified and fixed directly in the codebase:

1. **CRITICAL Client/Server Payload Mismatch (`lib/query/usePlayerState.ts`, `components/menus/ItemActionMenu.tsx`):** `PlayerActionPayload` and `ItemActionMenu` sent flat `offsetUri` / `offsetPosition` fields to `POST /api/player/action`, while `playerActionSchema` (`.strict()`) requires `offset: { uri }` or `offset: { position }`. Fixed client payload type and caller to match the strict server schema and added a regression test in `tests/integration/spotify-client.test.ts`.
2. **Public Share Header Precedence Hardening (`next.config.ts`, `middleware.ts`):** Added explicit `/share/:path*` and `/api/share/:path*` rules after `/(.*)` in `next.config.ts` setting `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow` so the global `strict-origin-when-cross-origin` header never overrides `no-referrer`; also added `/api/share/` matching in `middleware.ts` and stopped echoing `x-nonce` in HTTP response headers (retaining it strictly on internal request headers and inside `Content-Security-Policy`).
3. **Public Share Cache Invalidation (`lib/spotify/share-service.ts`):** Keyed the public display summary cache by `share.updated_at` (`summary:${share.updated_at}`) so toggling any visibility section or editing the headline takes effect immediately (added regression test).
4. **Public Share Broken Internal Link (`components/catalog/HeroBand.tsx`, `components/share/PublicShareView.tsx`):** Added `readOnly` prop to `HeroBand` and enabled it in `PublicShareView` so clicking the currently playing album name on `/share/[token]` no longer links unauthenticated visitors to protected `/album/[id]`.
5. **Playlist Shuffle-Play Race Condition (`app/(app)/playlists/[id]/_components/PlaylistDetailClient.tsx`):** Sequenced `await mutatePlayerActionAsync({ action: 'shuffle', state: true })` before invoking `play` so Spotify Connect enables shuffle before playback starts.
6. **Unhandled Promise Rejection (`components/player/WebPlayerProvider.tsx`):** Added `.catch()` error handling with toast notification to the `activateWebPlayer` transfer `apiFetch` call.
7. **SSR Hydration Stability (`app/dev/kitchen-sink/page.tsx`):** Replaced render-time `new Date()` / `Date.now()` timestamps with deterministic static ISO timestamps to eliminate React hydration mismatch risk.
8. **Settings Copy Accuracy (`app/(app)/settings/_components/SettingsClient.tsx`):** Aligned keyboard shortcuts help text with actual `KeyboardShortcuts.tsx` bindings (`space`, `←/→`, `shift+←/→`, `↑/↓`, `/`, `l`, `q`) and export description with actual `exportUserData()` fields.
9. **Mock Mode DB Guard (`lib/db/shares.ts`, `lib/db/audit.ts`):** Guarded non-production `MOCK_SPOTIFY=1` mode cleanly when local Postgres is absent so E2E tests verify real `404` and `403` behavior deterministically without ever relaxing production enforcement (`isMockSpotify` fails closed in production).
10. **Production Dependency CVE Patches (`package.json`, `lib/image/cover.ts`):** Upgraded `sharp` (`0.33.5 -> ^0.35.6`, fixing 3 high libvips/libheif/librsvg CVEs), upgraded `zod` (`3.24.2 -> ^4.6.7`, fixing 1 high memory-exhaustion CVE), and added `pnpm.overrides` for `postcss` (`>=8.5.35`, fixing 2 high + 2 moderate PostCSS CVEs) -> **`pnpm audit --prod` reduced from 8 vulnerabilities to 0**.
11. **WCAG 2.2 AA `link-in-text-block` Accessibility Fix (`components/catalog/HeroBand.tsx`, `app/(app)/album/[id]/_components/AlbumDetailClient.tsx`):** Added persistent underline styling (`underline decoration-canvas-mist/60 hover:decoration-canvas-mist underline-offset-4`) to inline links inside Carbon paragraphs (matching Design Brief §3.3 "underline-only canvas"), resolving the axe-core serious violation and achieving 0 serious/critical a11y violations across `/dev/kitchen-sink`.

---

## 6. Owner Deployment Checklist (Vercel + Supabase + Upstash + Spotify)

> [!CAUTION]
> **Never paste real secret values into git, docs, chat, or `NEXT_PUBLIC_*` variables.** Rotate `SPOTIFY_CLIENT_SECRET` in the Spotify Developer Dashboard before setting production environment variables.

### Step 1 — Spotify Developer Dashboard (`developer.spotify.com`)
- [ ] Open app **Winston1** -> **Settings** -> click **Rotate client secret** and copy the new secret directly into your password manager / Vercel env UI.
- [ ] Under **Redirect URIs**:
  - Add `https://spotify-wjs.vercel.app/callback`
  - Keep `http://127.0.0.1:8888/callback` (local dev only)
  - Remove any bare root URI (`https://spotify-wjs.vercel.app`)
- [ ] Under **User Management**, add the owner and up to 4 invited testers (name + Spotify account email) and note each user's Spotify user ID.
- [ ] Confirm the owner account holds an active **Spotify Premium** subscription.

### Step 2 — Supabase Postgres (`supabase.com`)
- [ ] Create a Supabase project (recommended region: `ap-southeast-1` Singapore).
- [ ] Apply migrations in order via Supabase CLI (`supabase db push`) or SQL Editor:
  1. `supabase/migrations/0001_init.sql` (creates 9 tables, `CHECK` constraints, enables + forces RLS with zero policies, revokes `anon`/`authenticated` access)
  2. `supabase/migrations/0002_functions.sql` (creates server-only RPCs granted strictly to `service_role`)
  3. `supabase/seed.sql` (seeds initial `endpoint_capabilities` rows)
- [ ] Verify in Supabase Dashboard -> **Authentication -> Policies** that all 9 tables show RLS **Enabled** with **0 policies**.
- [ ] Copy Project URL (`SUPABASE_URL`) and `service_role` key (`SUPABASE_SERVICE_ROLE_KEY`).

### Step 3 — Upstash Redis (`upstash.com`)
- [ ] Create a regional Upstash Redis database (same region as Supabase/Vercel, e.g., `ap-southeast-1`).
- [ ] Enable TLS (default) and copy REST URL (`UPSTASH_REDIS_REST_URL`) and REST Token (`UPSTASH_REDIS_REST_TOKEN`).

### Step 4 — Generate Cryptographic Secrets (Local Terminal)
Run `openssl rand -base64 32` three separate times to generate independent 256-bit secrets for:
- [ ] `TOKEN_ENC_KEY`
- [ ] `IP_HASH_SALT`
- [ ] `CRON_SECRET`

### Step 5 — Vercel Project Environment Variables (Production Scope Only)
Set the following environment variables in Vercel Project Settings -> **Environment Variables** (Production scope only — do **not** expose production secrets to Preview deployments):

| Variable Name | Scope | Value Source / Format |
|---|---|---|
| `SPOTIFY_CLIENT_ID` | Server | Spotify Dashboard -> Client ID |
| `SPOTIFY_CLIENT_SECRET` | Server (Secret) | **Newly rotated** Spotify Client Secret |
| `SPOTIFY_REDIRECT_URI` | Server | `https://spotify-wjs.vercel.app/callback` |
| `ALLOWED_SPOTIFY_USER_IDS` | Server | Comma-separated allowlisted Spotify user IDs |
| `TOKEN_ENC_KEY` | Server (Secret) | Generated 32-byte base64 key |
| `TOKEN_ENC_KEY_PREVIOUS` | Server (Secret, Optional) | Leave unset until key rotation |
| `IP_HASH_SALT` | Server (Secret) | Generated 32-byte random secret |
| `SUPABASE_URL` | Server | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server (Secret) | Supabase `service_role` key (NEVER `NEXT_PUBLIC_`) |
| `UPSTASH_REDIS_REST_URL` | Server (Secret) | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Server (Secret) | Upstash Redis REST Token |
| `CRON_SECRET` | Server (Secret) | Generated 32-byte random secret (Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` for `vercel.json` crons) |
| `NEXT_PUBLIC_SITE_URL` | Public | `https://spotify-wjs.vercel.app` (no trailing slash) |

Ensure `MOCK_SPOTIFY` is **NOT** set in Production (the server fails closed if it is).

### Step 6 — Deploy & Post-Deploy Smoke Test
- [ ] Deploy to Vercel (`main` branch). Confirm `vercel.json` registers daily cron `GET /api/cron/cleanup` at `0 3 * * *`.
- [ ] Verify HTTP headers on `https://spotify-wjs.vercel.app/` (`CSP` with nonce, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, no `X-Powered-By`).
- [ ] Sign in via `connect spotify` -> verify redirect to `/dashboard`, HttpOnly `__Host-sid` cookie, encrypted tokens in `spotify_credentials`.
- [ ] Verify `/dev/kitchen-sink` returns `404` in production.
- [ ] Verify `/share/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` returns `404` with `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`.
- [ ] Run `npx tsx scripts/probe-spotify.ts` once with a fresh token to populate `endpoint_capabilities` for the current Spotify API tier.
- [ ] Test Web Playback SDK ("this browser") in Chrome/Edge with DevTools Console open to confirm zero CSP violations.
