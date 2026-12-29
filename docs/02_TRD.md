# 02 — Technical Requirements Document (TRD)

> Implements the [PRD](./01_PRD.md). Security controls map 1:1 to the [Security Bible](../SECURITY_BIBLE.md) (`SB-#` = Bible item number).

---

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router) + React 19 + TypeScript `strict`** | Server Components keep Spotify calls and tokens on the server. Same stack as the Bible's reference implementation |
| Styling | **Tailwind CSS v4** with `@theme` tokens from DESIGN.md | Token parity, zero runtime |
| Font | **Inter** variable (weights 100/300 only), self-hosted via `next/font/local` | Substitute for `te-20/te-40`. No third-party font requests (CSP) |
| Data fetching (client) | **TanStack Query v5** | Polling now-playing, optimistic mutations, rollback |
| Validation | **Zod** | Every route/action input (SB-11, SB-14) |
| DB | **Supabase Postgres** (no Supabase Auth). Accessed **server-only** with the service-role key | Sessions, encrypted tokens, preferences, audit |
| Rate limit | **Upstash Redis** + `@upstash/ratelimit` | Sliding window per user/IP (SB-22) |
| Images | `next/image` with Spotify CDN remote patterns; `sharp` for cover re-encoding | |
| Testing | **Vitest** (unit), **Playwright** (e2e with mocked Spotify), **MSW** (Spotify API mocks) | |
| Hosting | **Vercel** (Node runtime for API routes; Edge only for middleware) | |
| Package manager | **pnpm** | |

> [!IMPORTANT]
> Don't use Supabase Auth. Spotify is the identity provider. The app issues its own opaque session cookie (§4). All Supabase access goes through `lib/db/*`, which starts with `import 'server-only'`.

## 2. Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React UI (RSC + client islands)"]
    SDK["Web Playback SDK (sdk.scdn.co)"]
  end
  subgraph Vercel["Vercel (Next.js server)"]
    MW["middleware.ts: nonce CSP, session presence gate"]
    RH["Route Handlers /api/*"]
    SA["Server Actions"]
    SC["lib/spotify/client.ts (server-only)"]
    AUTH["lib/auth/* sessions + token vault"]
  end
  DB[("Supabase Postgres, RLS deny-all")]
  RL[("Upstash Redis rate limits")]
  SP["accounts.spotify.com"]
  API["api.spotify.com/v1"]

  UI -->|same-origin fetch + cookie| MW --> RH
  UI --> SA
  RH --> AUTH
  SA --> AUTH
  AUTH --> DB
  RH --> RL
  RH --> SC --> API
  AUTH --> SP
  SDK -->|"short-lived token from /api/player/sdk-token"| API
```

**Principle: Backend-for-Frontend (BFF).** The browser never talks to `api.spotify.com` directly. The **only** exception is the Web Playback SDK, which requires an access token in the browser (§4.6).

## 3. Spotify OAuth

### 3.1 Flow
Authorization Code flow with **PKCE (S256)** in a **confidential** client: the server holds `SPOTIFY_CLIENT_SECRET` and sends it with Basic auth during the token exchange. PKCE adds code-interception defense.

1. `GET /api/auth/login?next=/stats`
   - Rate limit: 10/min per IP.
   - Validate `next` with `isSafeInternalPath()` (SB-19). Fall back to `/dashboard`.
   - Generate `state` (32 random bytes, base64url) and `code_verifier` (64 random bytes, base64url). Derive `code_challenge = base64url(sha256(verifier))`.
   - Insert into `oauth_states`: `state_hash = sha256(state)`, `code_verifier` **encrypted**, `next_path`, expiry 10 min.
   - Set cookie `__Host-oauth_state=<state>` (HttpOnly, Secure, SameSite=Lax, Path=/, Max-Age=600).
   - 302 to `https://accounts.spotify.com/authorize?response_type=code&client_id=…&scope=…&redirect_uri=…&state=…&code_challenge_method=S256&code_challenge=…`
2. `GET /callback?code&state` (path chosen to match the existing dashboard URI)
   - If `error` is present, redirect to `/?error=denied`.
   - Compare the cookie state with the query `state` using `timingSafeEqual` on sha256 digests.
   - Load `oauth_states` by hash, require `consumed_at IS NULL AND expires_at > now()`, and **mark it consumed atomically** (`UPDATE … WHERE consumed_at IS NULL RETURNING`).
   - `POST https://accounts.spotify.com/api/token` with `grant_type=authorization_code`, `code`, `redirect_uri`, `code_verifier`, and Basic auth.
   - `GET /v1/me`. **Allowlist check:** if `me.id` isn't in `ALLOWED_SPOTIFY_USER_IDS`, discard the tokens, write audit `login_denied`, and redirect to `/denied`.
   - Upsert `app_users`, upsert `spotify_credentials` (encrypted), create a session (§4), and delete the oauth cookie.
   - Redirect to `next_path` (validated again).
3. **Scopes requested** (space-separated constant in `lib/spotify/scopes.ts`):
   `user-read-private user-read-email user-top-read user-read-recently-played user-read-playback-state user-read-currently-playing user-modify-playback-state streaming user-read-playback-position user-library-read user-library-modify user-follow-read user-follow-modify playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private ugc-image-upload` plus `playlist-read playlist-modify user-modify` **only if the Phase-0 probe shows they're accepted and needed**. `app-remote-control` is never requested.
4. After the exchange, store `granted_scopes` (from the token response `scope`). Features whose scope wasn't granted are disabled.

### 3.2 Redirect URIs (dashboard action required)
| Env | Register exactly | Notes |
|---|---|---|
| Production | `https://spotify-wjs.vercel.app/callback` | Replaces the bare root URI currently registered |
| Local | `http://127.0.0.1:8888/callback` | Already registered. Run `next dev -H 127.0.0.1 -p 8888`. Spotify no longer accepts `localhost` |

`SPOTIFY_REDIRECT_URI` comes from env and must exactly match one of these.

## 4. Sessions and token vault

### 4.1 Session cookie
- 32 random bytes, base64url, in the cookie **`__Host-sid`** (prod) / `sid` (dev on http). Flags: `HttpOnly; Secure (prod); SameSite=Lax; Path=/`.
- The DB stores only `token_hash = sha256(sid)`. A database leak doesn't yield usable cookies.
- Idle expiry is 7 days (sliding, but the row is updated at most once per 5 minutes). Absolute expiry is 30 days.
- `getSession()` in `lib/auth/session.ts`: hash the cookie, run `SELECT … WHERE token_hash=$1 AND revoked_at IS NULL AND idle_expires_at>now() AND absolute_expires_at>now()`, and join the user. **Every** route handler and server action calls `requireUser()` (SB-10). Middleware only does a cheap presence redirect.
- Sign-in rotates the session (a new ID each login, SB-8 session fixation).

### 4.2 Token encryption (SB-9)
- AES-256-GCM via Node `crypto`. `TOKEN_ENC_KEY` holds 32 bytes, base64-encoded. Each ciphertext is `v1.<iv_b64>.<tag_b64>.<ct_b64>` with a random 12-byte IV. AAD is `user_id`, which binds each ciphertext to its owner.
- A `key_version` column supports rotation (`TOKEN_ENC_KEY_PREVIOUS` is accepted for decryption).

### 4.3 Getting a valid access token (`getAccessToken(userId)`)
1. Read the credentials. If `access_token_expires_at - 60s > now()`, return the decrypted token.
2. Otherwise **single-flight refresh**: `UPDATE spotify_credentials SET refresh_lock_until = now()+15s WHERE user_id=$1 AND (refresh_lock_until IS NULL OR refresh_lock_until < now()) RETURNING *`.
   - Lock acquired: `POST /api/token grant_type=refresh_token` (Basic auth). Store the new access token and its expiry. **If the response includes a new `refresh_token`, replace the old one.** Clear the lock.
   - Lock not acquired: wait 300 ms and re-read, up to 10 tries.
3. On `400 invalid_grant`: delete the credentials, revoke all of the user's sessions, audit `token_refresh_failed`, and throw `ReauthRequired`. The client shows the re-connect screen.
4. A warning banner appears when `refresh_token_issued_at + 173 days < now()` (7 days left before the 180-day hard limit).

### 4.4 Logout
`POST /api/auth/logout` runs a same-origin check, revokes the session row, clears the cookie, and clears client caches (`queryClient.clear()`, `sessionStorage`). Spotify has no token revocation API, so Settings links to https://www.spotify.com/account/apps.

### 4.5 Allowlist
`ALLOWED_SPOTIFY_USER_IDS` is a comma-separated list read server-side and checked at login **and** on every `requireUser()`. Removing an ID locks that user out immediately.

### 4.6 Web Playback SDK token exception
- `GET /api/player/sdk-token` requires a session, same-origin (`Sec-Fetch-Site: same-origin`), and a rate limit of 30/min/user. It returns `{ accessToken, expiresAt }` with `Cache-Control: no-store`.
- The token lives only in memory inside the SDK's `getOAuthToken` callback. It is **never** written to storage.
- Mitigation: nonce CSP with no `unsafe-inline` or `unsafe-eval` scripts, and no third-party scripts besides `sdk.scdn.co`.

## 5. Spotify API client (`lib/spotify/client.ts`, server-only)

- `spotifyFetch<T>(userId, path, { method, query, body, schema })`:
  - Base URL is hardcoded to `https://api.spotify.com/v1` (SB-4: no user-supplied hosts). `path` must start with `/` and match `^/[a-z0-9/_\-{}]+$`. Path params are inserted only via validated IDs.
  - Always uses `cache: 'no-store'`. **Never use the Next.js data cache for user-scoped responses** (that risks cross-user leakage).
  - Timeout 8 s via `AbortSignal.timeout`.
  - On `401`: force one refresh and retry once.
  - On `429`: read `Retry-After`. If it's ≤ 5 s, wait and retry once. Otherwise return `RateLimited` to the client with a retry hint.
  - On `403`: map to `Forbidden` and record it in the capability registry (§6) when the body shows an endpoint/tier restriction (as opposed to a Premium restriction such as `PREMIUM_REQUIRED`).
  - On `404` for player endpoints: return `NoActiveDevice`.
  - Responses are parsed with Zod schemas that **pick only the fields used** (smaller payloads, safe rendering).
- **ID validation** (`lib/spotify/ids.ts`):
  - Base62 ID: `^[0-9A-Za-z]{22}$`
  - URI: `^spotify:(track|episode|album|artist|playlist|show|audiobook):[0-9A-Za-z]{22}$`
  - User ID: `^[A-Za-z0-9._-]{1,64}$`
  - Device ID: `^[A-Za-z0-9_-]{1,128}$`
  - Playlist snapshot ID: `^[A-Za-z0-9+/=_-]{1,128}$`
- Errors returned to the browser are generic (`{ error: 'code' }`). Spotify error bodies are logged server-side without tokens.

## 6. Capability registry (2026 API volatility)

Spotify's 2026 changes (Personal/Development tier limits, search `limit` max 10, `/playlists/{id}/items` replacing `/tracks`, `POST /me/playlists` replacing `/users/{id}/playlists`, unified `/me/library` save/remove, removal of artist top tracks for restricted tiers) mean that **feature availability must be data-driven**.

- `lib/spotify/capabilities.ts` defines a `Capability` enum, for example `artistTopTracks`, `libraryUnified`, `followArtists`, `playlistCover`, `audiobooks`, `episodes`, `queue`, `webPlayback`.
- The `endpoint_capabilities` table (global) records `available | forbidden | unknown` plus `checked_at`. It's refreshed by `scripts/probe-spotify.ts` (Phase 0) and updated lazily when a `403` appears.
- The UI reads capabilities from a server component and hides or disables controls, with a hairline note: "not available on this api tier".
- The library client implements **both** strategies: the unified `PUT/DELETE /me/library?uris=` and `GET /me/library/contains`, with a fallback to legacy per-type endpoints. The probe chooses which one to use.

## 7. Endpoint mapping (BFF → Spotify)

All BFF routes: session required, Zod-validated, rate limited. Mutations also require a same-origin check (SB-3).

| BFF route / action | Method | Spotify endpoint | Scope |
|---|---|---|---|
| `/api/me` | GET | `GET /me` | user-read-private, user-read-email |
| `/api/player/state` | GET | `GET /me/player` (fallback `GET /me/player/currently-playing`) with `additional_types=episode` | user-read-playback-state / currently-playing |
| `/api/player/devices` | GET | `GET /me/player/devices` | user-read-playback-state |
| `/api/player/queue` | GET | `GET /me/player/queue` | user-read-playback-state |
| `playerAction` (server action) / `POST /api/player/[action]` | POST | `PUT /me/player/play` · `PUT /me/player/pause` · `POST /me/player/next` · `POST /me/player/previous` · `PUT /me/player/seek` · `PUT /me/player/volume` · `PUT /me/player/shuffle` · `PUT /me/player/repeat` · `PUT /me/player` (transfer) · `POST /me/player/queue` | user-modify-playback-state |
| `/api/player/sdk-token` | GET | none (vault) | streaming |
| `/api/top` `?type=tracks\|artists&range=short_term\|medium_term\|long_term&offset` | GET | `GET /me/top/{type}` | user-top-read |
| `/api/recent` `?before` | GET | `GET /me/player/recently-played?limit=50` | user-read-recently-played |
| `/api/library/[kind]` `kind∈tracks,albums,shows,episodes,audiobooks` | GET | `GET /me/{kind}` | user-library-read |
| `/api/library/contains` `?uris=` (≤40) | GET | `GET /me/library/contains` or per-type `/contains` | user-library-read |
| `librarySave` / `libraryRemove` | POST | `PUT`/`DELETE /me/library?uris=` (≤40) or per-type | user-library-modify (+user-modify if probed) |
| `/api/following/artists` `?after` | GET | `GET /me/following?type=artist` | user-follow-read |
| `follow` / `unfollow` | POST | `PUT`/`DELETE /me/following` (artist/user) · `PUT`/`DELETE /playlists/{id}/followers` | user-follow-modify |
| `/api/playlists` | GET | `GET /me/playlists` | playlist-read-private/-collaborative |
| `/api/playlists/[id]` | GET | `GET /playlists/{id}` + `GET /playlists/{id}/items` | playlist-read-* |
| `createPlaylist` | POST | `POST /me/playlists` | playlist-modify-* |
| `updatePlaylistDetails` | POST | `PUT /playlists/{id}` | playlist-modify-* |
| `addItems` / `removeItems` / `reorderItems` | POST | `POST` / `DELETE` / `PUT /playlists/{id}/items` | playlist-modify-* |
| `POST /api/playlists/[id]/cover` | POST (multipart) | `PUT /playlists/{id}/images` (base64 JPEG body) | ugc-image-upload |
| `/api/search` `?q&types` | GET | `GET /search?limit=10` | none |
| `/api/catalog/[type]/[id]` | GET | `GET /albums/{id}`, `/artists/{id}`, `/artists/{id}/albums`, `/artists/{id}/top-tracks` (capability), `/shows/{id}`, `/audiobooks/{id}`, `/tracks/{id}`, `/episodes/{id}` | none (+playback-position for resume) |
| `/api/account/sessions` | GET/DELETE | none (DB) | — |
| `/api/account/export` | GET | none (DB) | — |
| `/api/account/delete` | POST | none (DB) | — |
| `/api/cron/cleanup` | GET | none (DB) | Bearer `CRON_SECRET` |

## 8. Real-time now-playing strategy
- When the Web Playback SDK is the active device, use its `player_state_changed` events (no polling).
- Otherwise TanStack Query polls `/api/player/state`: every **5 s** while the tab is visible and playing, **15 s** when paused, and **stopped** when the document is hidden. Progress is interpolated locally with `requestAnimationFrame` (or a 1 s tick when reduced motion is on).
- After a control action, invalidate and re-poll at +400 ms and +1500 ms.
- Rate limit `/api/player/state` at 30/min/user (enough headroom for 5 s polling).

## 9. Security controls (Bible mapping)

| SB # | Control in this app |
|---|---|
| 1 SQLi | Supabase query builder / parameterized RPC only. All IDs regex-validated |
| 2 XSS | React escaping. No `dangerouslySetInnerHTML` except the nonce'd theme script. Playlist descriptions from Spotify **contain HTML entities**: decode entities into text and render as text, never as HTML. External URLs restricted to `https://open.spotify.com/` |
| 3 CSRF | `verifySameOrigin(req)` (Origin + Sec-Fetch-Site) on every POST/PUT/DELETE route. Server Actions get Next's built-in origin check. `SameSite=Lax` cookies. No GET mutations |
| 4 SSRF | Fixed hosts (`api.spotify.com`, `accounts.spotify.com`, Supabase, Upstash). Covers are uploaded as file bytes, never as URLs |
| 5 CORS | No CORS headers at all |
| 6 RCE | No `eval`, `new Function`, or `child_process`. ESLint rule `no-eval`, `no-implied-eval` |
| 8 Session | Opaque hashed sessions, HSTS preload, rotation on login, idle/absolute expiry |
| 9 Secrets | `.env*` gitignored (`!.env.example`). `server-only` on `lib/{auth,db,spotify,crypto}`. CI greps the bundle for the secret and the `SUPABASE_SERVICE_ROLE` key name |
| 10 Unauth endpoints | `requireUser()` in every handler/action. Timing-safe `CRON_SECRET` |
| 11 Mass assignment | Zod `.strict()` schemas. Explicit Spotify request bodies built server-side |
| 12 Webhooks | N/A (Spotify has no webhooks). Cron is token-protected |
| 13 Storage | No Supabase Storage buckets used. Covers stream straight to Spotify |
| 14 Validation | Zod plus Postgres `CHECK`s |
| 15 Upload | Cover: ≤ 4 MB raw input, magic bytes JPEG `FF D8 FF` / PNG `89 50 4E 47` only (no SVG/GIF/WebP), decoded and **re-encoded by `sharp`** to a 640×640 JPEG with quality stepped down until base64 ≤ 256 KB, metadata stripped |
| 17 IDOR | `user_id` always comes from the session. Playlist edits check `owner.id === me.id || collaborative` server-side **before** calling Spotify (Spotify also enforces this) |
| 18 Auth bypass | No dev bypass routes. `MOCK_SPOTIFY=1` is honored only when `NODE_ENV !== 'production'` and fails closed in production |
| 19 Open redirect | `isSafeInternalPath()` on `next` at login and callback |
| 20 CRLF | `sanitizeSingleLine()` on the `Content-Disposition` filename for the export |
| 21 CSV | If a CSV export is added: `escapeCsvCell()` |
| 22 DoS | Upstash limits (§10) |
| 23 Headers | See §9.1 |
| 25 Client PII | `queryClient.clear()` + `sessionStorage.clear()` on logout. Nothing stored in `localStorage` except non-PII UI prefs |
| 26 Supply chain | Minimal dependencies. `pnpm audit` in CI. Lockfile committed. Renovate weekly |

### 9.1 Headers (set in `middleware.ts` for CSP; the rest in `next.config.ts`)
```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'nonce-{NONCE}' 'strict-dynamic' https://sdk.scdn.co;
  style-src 'self' 'nonce-{NONCE}';
  img-src 'self' data: blob: https://i.scdn.co https://mosaic.scdn.co https://*.spotifycdn.com https://*.scdn.co;
  font-src 'self';
  connect-src 'self' https://api.spotify.com https://*.spotify.com wss://*.spotify.com https://*.scdn.co https://*.spotifycdn.com;
  frame-src https://sdk.scdn.co;
  media-src 'self' blob: https://*.scdn.co https://*.spotifycdn.com;
  object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.spotify.com;
  frame-ancestors 'none'; upgrade-insecure-requests
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), encrypted-media=(self "https://sdk.scdn.co"), autoplay=(self "https://sdk.scdn.co")
Cross-Origin-Opener-Policy: same-origin
X-Robots-Tag: noindex, nofollow   (all authenticated routes)
poweredByHeader: false
```
> [!NOTE]
> The Web Playback SDK uses EME/Widevine inside an `sdk.scdn.co` iframe. If playback fails, check the console for CSP violations and extend `connect-src`/`media-src` **narrowly**. Never fall back to `*`.

## 10. Rate limits (Upstash sliding window)

| Key | Limit |
|---|---|
| `auth:login:{ip}` | 10 / min |
| `auth:callback:{ip}` | 10 / min |
| `player:state:{uid}` | 30 / min |
| `player:action:{uid}` | 60 / min |
| `player:sdk-token:{uid}` | 30 / min |
| `read:{uid}` (top/recent/library/playlists/catalog) | 120 / min |
| `search:{uid}` | 60 / min |
| `write:{uid}` (library/follow/playlist edits) | 60 / min |
| `cover:{uid}` | 5 / 10 min |
| `account:export:{uid}` / `account:delete:{uid}` | 3 / hour |

IPs are taken from `x-forwarded-for` (first hop, as Vercel sets it) and are salted SHA-256 hashed before use as keys or for storage.

## 11. Environment variables

| Name | Scope | Notes |
|---|---|---|
| `SPOTIFY_CLIENT_ID` | server | Not secret, but kept server-side anyway |
| `SPOTIFY_CLIENT_SECRET` | server **secret** | **Rotate the value exposed in the screenshot first** |
| `SPOTIFY_REDIRECT_URI` | server | Exact match to the dashboard |
| `ALLOWED_SPOTIFY_USER_IDS` | server | Comma-separated |
| `TOKEN_ENC_KEY` / `TOKEN_ENC_KEY_PREVIOUS` | server **secret** | `openssl rand -base64 32` |
| `IP_HASH_SALT` | server **secret** | 32 random bytes |
| `SUPABASE_URL` | server | |
| `SUPABASE_SERVICE_ROLE_KEY` | server **secret** | Never `NEXT_PUBLIC_` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | server **secret** | |
| `CRON_SECRET` | server **secret** | Vercel Cron |
| `NEXT_PUBLIC_SITE_URL` | public | `https://spotify-wjs.vercel.app` |

`lib/env.ts` validates all of these with Zod at boot and **fails closed** in production when any is missing.

## 12. Error model (client-facing)

| Code | HTTP | UI |
|---|---|---|
| `unauthenticated` | 401 | Redirect to `/` |
| `reauth_required` | 401 | Amber-triangle notice with a "reconnect spotify" button |
| `forbidden_tier` | 403 | Hide or disable the feature with an "unavailable on this api tier" note |
| `premium_required` | 403 | "playback control needs spotify premium" |
| `no_active_device` | 404 | Device picker prompt |
| `rate_limited` | 429 | Silent backoff. Show a toast after a second hit |
| `validation` | 400 | Inline field error |
| `upstream` | 502 | "spotify didn't answer, try again" |

## 13. Testing strategy
- **Unit (Vitest):** crypto round-trip and tamper detection; `isSafeInternalPath`; ID/URI regexes; cover magic-byte validation; refresh single-flight (mocked DB); capability fallback; entity decoding.
- **Integration:** route handlers with MSW-mocked Spotify. Assert the `401` refresh-retry, `429` handling, and `403` registry update.
- **E2E (Playwright):** login (mock OAuth server in test env), dashboard render, play/pause optimistic flow, playlist create/edit/reorder, logout clears caches.
- **Security tests:** CSRF (cross-origin POST → 403), missing session → 401 on every `/api/*` (auto-enumerated from the filesystem), open-redirect payloads (`//evil.com`, `/\evil.com`, `%2F%2Fevil.com`), and a bundle secret grep.

## 14. Observability
- Structured JSON logs (`lib/log.ts`) with **redaction** of `authorization`, `access_token`, `refresh_token`, `code`, `code_verifier`, and `cookie`.
- `audit_events` table for security events.
- Vercel Analytics is off by default. Opt-in only (SB-25).

## 15. Deployment
- Vercel project `spotify-wjs`. Production env vars set in the Vercel dashboard (never committed).
- `vercel.json` cron: `/api/cron/cleanup` daily at 03:00 UTC.
- Supabase migrations in `supabase/migrations/*.sql`, applied with `supabase db push`.
- Preview deployments **don't** get production secrets. They use a separate Spotify app or `MOCK_SPOTIFY` (their redirect URIs wouldn't match anyway).
