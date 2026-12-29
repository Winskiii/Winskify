# 07 — Build Prompts

> Paste-ready prompts for building `wjs / spotify` with an AI coding agent (Antigravity, etc.).
> **How to use:** paste the **Master Context Prompt** first in a fresh conversation, then send the phase prompts **one at a time**, in order. Don't start the next phase until the current phase's acceptance checks pass. Each phase prompt ends with a verification request.

> [!CAUTION]
> Never paste the Spotify client secret, Supabase service key, or any other secret into a prompt. The agent only ever writes `.env.example` with placeholders. You fill in `.env.local` yourself.

---

## 0. Master Context Prompt (send once, first)

```text
You are a senior full-stack + security engineer building "wjs / spotify", a private, secure Spotify
listening console. The workspace already contains these documents. They are the source of truth;
read ALL of them fully before writing any code, and follow them exactly:

- DESIGN.md                      (visual style reference: teenage engineering)
- SECURITY_BIBLE.md              (mandatory security controls, numbered SB-1..SB-26)
- docs/01_PRD.md                 (features, scope→feature matrix, acceptance criteria)
- docs/02_TRD.md                 (stack, OAuth, sessions, token vault, Spotify client, endpoints, headers, rate limits, env)
- docs/03_APP_FLOW.md            (routes, flows, states)
- docs/04_DESIGN_BRIEF.md        (tokens, components, layouts, a11y, Spotify brand rules, copy)
- docs/05_BACKEND_SCHEMA.md      (SQL migrations, functions, repositories, Redis keys)
- docs/06_IMPLEMENTATION_PLAN.md (phases, file tree, acceptance checks)

Non-negotiable rules:
1. Stack: Next.js 15 App Router, React 19, TypeScript strict, Tailwind v4, Zod, TanStack Query v5,
   Supabase Postgres via service-role key (server-only; NO Supabase Auth), Upstash Redis, pnpm, Vercel.
2. Secrets: never hardcode or print secrets. Only `.env.example` with placeholders. Any module that touches
   secrets, the DB, tokens, or Spotify starts with `import 'server-only'`. Never prefix a secret with NEXT_PUBLIC_.
3. Browser never calls api.spotify.com directly, except the Web Playback SDK using /api/player/sdk-token.
4. Every route handler and server action: requireUser() (except login/callback/cron), Zod `.strict()` input
   validation, rate limit, and verifySameOrigin() on mutations. user_id ALWAYS comes from the session.
5. All Spotify fetches: hardcoded base URL, `cache: 'no-store'`, 8s timeout, 401 refresh-retry once,
   429 Retry-After handling, 403 → capability registry. Validate every Spotify ID/URI with the TRD regexes.
6. Use the 2026 Spotify API shapes: `/playlists/{id}/items` (not /tracks), `POST /me/playlists`,
   search limit ≤ 10, unified `/me/library` with legacy fallback chosen by capability.
7. Design: 0px radius everywhere, no shadows, no gradients, only the Design Brief palette, Inter weights
   100/300 only, lowercase UI chrome (never alter Spotify metadata), album art edge-to-edge as the card.
8. Accessibility: WCAG 2.2 AA, keyboard operable, visible 0-radius focus rings, reduced-motion support.
9. Never use eval/new Function/child_process/dangerouslySetInnerHTML (except the nonce'd theme script).
10. Work phase by phase as I send them. At the end of each phase: run typecheck, lint, tests, and build;
    fix all failures; then report (a) files created/changed, (b) acceptance checks with pass/fail evidence,
    (c) any deviation from the docs and why. If a doc is ambiguous or Spotify behaves differently from the
    docs, STOP and ask me instead of guessing.

Reply only with: a 10-line summary of your understanding of the product, the security model, and the
design language, plus any blocking questions. Do not write code yet.
```

---

## Phase 0 — Scaffold and security baseline

```text
Execute Phase 0 from docs/06_IMPLEMENTATION_PLAN.md.

Deliverables:
- Next.js 15 project in the current workspace root (keep existing DESIGN.md, SECURITY_BIBLE.md, docs/).
  tsconfig: strict, noUncheckedIndexedAccess. Scripts: dev = "next dev -H 127.0.0.1 -p 8888",
  build, start, typecheck, lint, test (vitest), test:e2e (playwright).
- .gitignore (.env* except !.env.example), .env.example listing every variable from TRD §11 with placeholders.
- lib/env.ts (zod; fail closed in production; server-only).
- lib/security.ts: verifySameOrigin(req) (Origin + Sec-Fetch-Site vs NEXT_PUBLIC_SITE_URL/host),
  isSafeInternalPath(path) (rejects //, /\, encoded variants, schemes, control chars), sanitizeSingleLine(s),
  hashIp(ip) (salted sha256), timingSafeEqualStr(a,b) (hash both then crypto.timingSafeEqual).
- lib/log.ts with recursive redaction of authorization/access_token/refresh_token/code/code_verifier/cookie.
- next.config.ts: static security headers from TRD §9.1 (not CSP), poweredByHeader:false,
  images.remotePatterns for i.scdn.co, mosaic.scdn.co, *.spotifycdn.com, *.scdn.co.
- middleware.ts: per-request nonce (crypto.randomUUID → base64), full CSP from TRD §9.1 with the nonce,
  pass nonce via request header `x-nonce`; presence-redirect for (app) routes without a session cookie
  (redirect to /?next=<path> only if isSafeInternalPath).
- styles/globals.css with Tailwind v4 @theme tokens from docs/04_DESIGN_BRIEF.md §2 (including
  --color-graphite-ink and --color-amber), global `* { border-radius: 0 !important; box-shadow: none !important; }`
  safety net, Inter variable self-hosted via next/font/local (weights 100 & 300 only), html[data-legible="true"]
  raising 100→300, prefers-reduced-motion handling.
- ESLint rules: no-eval, no-implied-eval, react/no-danger (warn → error except layout theme script),
  restricted syntax for NEXT_PUBLIC_*SECRET|KEY|TOKEN.
- Unit tests (vitest) for isSafeInternalPath (include //evil.com, /\evil.com, %2F%2Fevil.com, /%5Cevil.com,
  javascript:, https://evil.com, /ok?x=1 allowed), verifySameOrigin, sanitizeSingleLine, timingSafeEqualStr.

Then run typecheck, lint, test, build. Show me `curl -I http://127.0.0.1:8888/` headers output.
```

---

## Phase 1 — Database, vault, OAuth, sessions

```text
Execute Phase 1 from docs/06_IMPLEMENTATION_PLAN.md, implementing TRD §3–§4 and docs/05_BACKEND_SCHEMA.md exactly.

Deliverables:
- supabase/migrations/0001_init.sql, 0002_functions.sql, supabase/seed.sql copied exactly from the schema doc.
- lib/db/client.ts: a single server-only Supabase client with the service-role key (auth persistSession:false).
- lib/crypto/vault.ts: AES-256-GCM, 12-byte random IV, AAD=userId, format v<ver>.<iv>.<tag>.<ct> (base64url),
  decrypt supports TOKEN_ENC_KEY_PREVIOUS by version. Tests: round-trip, tampered ct/tag/iv throws,
  wrong AAD throws, unknown version throws.
- lib/db/{users,credentials,sessions,oauth,preferences,audit,capabilities,account}.ts per schema doc §7.
- lib/spotify/scopes.ts (TRD §3.1 list; NO app-remote-control; playlist-read/playlist-modify/user-modify
  behind a SPOTIFY_EXTRA_SCOPES env flag defaulting off).
- app/api/auth/login/route.ts, app/callback/route.ts, app/api/auth/logout/route.ts:
  PKCE S256, state cookie `__Host-oauth_state` (prod) / `oauth_state` (dev), consume_oauth_state RPC,
  token exchange with Basic auth, GET /v1/me, allowlist check (ALLOWED_SPOTIFY_USER_IDS), upsert user,
  save encrypted credentials (refresh_token_issued_at only on code exchange), create session
  (`__Host-sid` prod / `sid` dev; HttpOnly, Secure in prod, SameSite=Lax, Path=/), rotate session on login,
  audit events, redirect to validated next path. Handle ?error=access_denied.
- lib/auth/session.ts (getSession via resolve_session RPC), lib/auth/require-user.ts (also re-checks the allowlist),
  lib/auth/tokens.ts getAccessToken(userId) with claim_refresh_lock single-flight, refresh-token rotation,
  invalid_grant → delete credentials + revoke sessions + throw ReauthRequired.
- app/(app)/layout.tsx calling requireUser(); app/denied/page.tsx; minimal landing with "connect spotify".
- scripts/probe-spotify.ts: takes a user id (from DB, dev only), gets an access token via lib/auth/tokens,
  calls one representative endpoint per capability (see schema seed list), prints a table, upserts
  endpoint_capabilities. Must refuse to run when NODE_ENV=production.
- Tests: oauth state mismatch/expiry/reuse, allowlist denial writes no app_users row, session expiry
  logic, refresh single-flight (mock DB: two concurrent calls → one refresh request).

Acceptance (report each): real login on http://127.0.0.1:8888 works; non-allowlisted → /denied;
DB shows only ciphertext; forcing access_token_expires_at into the past triggers exactly one refresh;
logout revokes the session row. Then run the probe and write docs/CAPABILITIES.md with the results.
```

---

## Phase 2 — Spotify client and read APIs

```text
Execute Phase 2 (TRD §5–§7, §10).

Deliverables:
- lib/spotify/ids.ts (regexes from TRD §5 + zod helpers), lib/spotify/errors.ts (error model TRD §12),
  lib/spotify/schemas.ts (zod schemas that PICK only the fields the UI needs: images, name, artists, album,
  duration_ms, explicit, uri, id, external_urls.spotify, owner, snapshot_id, etc.),
  lib/spotify/client.ts spotifyFetch per TRD §5 (no-store, timeout, 401 retry, 429 + Redis `ra:{uid}` gate,
  403 → markCapability, 404 player → NoActiveDevice), lib/spotify/capabilities.ts.
- lib/spotify/endpoints/{me,player,top,recent,library,follow,playlists,search,catalog}.ts.
- lib/rate-limit.ts with all buckets from TRD §10.
- lib/html-entities.ts: decode Spotify playlist description entities to plain text (no HTML rendering).
- All GET BFF routes from TRD §7 (me, player/state|devices|queue, top, recent, library/[kind],
  library/contains, following/artists, playlists, playlists/[id], search, catalog/[type]/[id]).
  Each: requireUser, zod query validation, rate limit, `Cache-Control: no-store`, generic error JSON.
- MSW handlers in tests/mocks/spotify and integration tests per route.
- tests/integration/unauthenticated-sweep.test.ts that globs app/api/**/route.ts and asserts every
  exported handler returns 401 with no cookie (allowlist: auth/login, cron/cleanup → expects 401 w/o bearer).

Acceptance: all tests pass; show a sample trimmed JSON response from /api/top and /api/player/state.
```

---

## Phase 3 — Design system and chrome

```text
Execute Phase 3 using docs/04_DESIGN_BRIEF.md as the exact spec (and DESIGN.md for intent).

Deliverables:
- components/ui: Button (primary/secondary/text/on-dark), Input, Segmented, Checkbox/Switch (square),
  Modal (focus trap, esc, return focus, flat 60% carbon backdrop), Toast (role=status, undo), WarningTriangle
  (clip-path amber triangle, sizes 20/120), Skeleton (opacity pulse, disabled on reduced motion), Icon
  (lucide-react strokeWidth={1} only, 20px, wrapper enforcing ≥24px hit area).
- components/chrome: TopNav (not sticky, icon-over-label, active underline), Footer (carbon, links,
  white Spotify logo + "content provided by spotify"), SpotifyAttribution, TransportBar shell (carbon, fixed bottom,
  66px, layout from Design Brief §3.2 — wire data in Phase 5).
- components/catalog: HeroBand, GridCard (1:1 art, flush, rank mono-label, hover ▶ square, ··· menu),
  CatalogGrid (2/3/6 cols, 1px #e5e5e5 column rules, 22px gutter), TrackList/TrackRow (Design Brief §3.5,
  playing row 2px black left rule, explicit "E" badge), RankLabel.
- public/brand/spotify-logo-black.svg & -white.svg (use the official monochrome logo files; leave a TODO
  comment with the official download URL if you cannot fetch them).
- app/dev/kitchen-sink/page.tsx (404 in production) rendering every component and state.
- Playwright test: on the kitchen sink every element's computed border-radius is 0px and box-shadow is none,
  and no computed color is outside the palette list; axe-core with 0 serious/critical violations.

Acceptance: tests pass; give me screenshots (or describe) of the kitchen sink at 375px and 1280px.
```

---

## Phase 4 — Read pages

```text
Execute Phase 4 (PRD §5.3–5.7 read parts, App Flow §4, §6, §7, §9, Design Brief §4).

Build: landing (/), /dashboard (Promise.allSettled sections: now-playing hero or last played, recent strip,
top this month, jump back in), /stats (URL-synced type + range, 24 + load more to 50), /recent (day dividers in
local timezone), /library (tabs via ?tab=, infinite scroll with IntersectionObserver, followed artists with
cursor paging), /playlists (filter chips all/mine/collaborative), /playlists/[id] (carbon header band +
TrackList, description decoded as text), /search (debounced 300ms, min 2 chars, ?q=&type=, ≤10 per type,
"/" focuses input), /album/[id], /artist/[id] (top tracks section only if capability available), /show/[id],
/audiobook/[id]. Every page: loading skeleton, empty state, error state (copy from Design Brief §8),
"open in spotify" links, Spotify attribution, one h1, metadata `robots: noindex`.

Use Server Components for initial data and TanStack Query for client-side paging. Never cache user data
across users. Acceptance: keyboard-only walkthrough works on every page; Lighthouse on /dashboard ≥ 90 perf,
100 best practices, ≥ 95 a11y; report numbers.
```

---

## Phase 5 — Playback control

```text
Execute Phase 5 (PRD §5.2, TRD §8, App Flow §5).

Build: app/actions/player.ts server action `playerAction` with a zod discriminated union
(play {context_uri?, uris? (≤50), offset? {position|uri}, position_ms?}, pause, next, previous,
seek {position_ms int ≥0}, volume {percent 0..100}, shuffle {state bool}, repeat {state track|context|off},
transfer {device_id, play bool}, queue {uri}); lib/query/usePlayerState (5s playing / 15s paused / stop when
hidden, invalidate at +400ms and +1500ms after actions, rAF progress interpolation, 1s tick under reduced motion);
TransportBar wired (optimistic + rollback, aria-live track announcements, slider a11y), DevicePicker modal,
QueuePanel, /player page; error states premium_required / no_active_device (auto-open picker once per session)
/ restricted; keyboard shortcuts per PRD §5.9 (respect preference, ignore when focus is in inputs).

Acceptance: demonstrate each control against my Premium account; show that polling stops when the tab is
hidden; show rollback when the device is disconnected mid-action.
```

---

## Phase 6 — Library, follow, playlist writes and covers

```text
Execute Phase 6 (PRD §5.5–5.6, App Flow §7–§8, TRD §9 rows 15 & 17).

Build:
- app/actions/library.ts librarySave/libraryRemove (≤40 URIs, unified /me/library or legacy per capability),
  lib/query/useSaved batching `contains` calls (collect URIs for 50ms, chunk by 40), optimistic hearts + undo.
- app/actions/follow.ts follow/unfollow for artist|user|playlist.
- app/actions/playlists.ts createPlaylist (name 1..100, description ≤300, public, collaborative → forces
  public=false), updatePlaylistDetails, addItems (≤100 URIs, duplicate warning handled in UI), removeItems
  (with snapshot_id), reorderItems (range_start, insert_before, range_length, snapshot_id). EVERY mutation
  first fetches the playlist server-side and checks owner.id === me.id || collaborative; else 403.
- AddToPlaylistModal (editable playlists only), /playlists/new, /playlists/[id]/edit, drag-and-drop reorder
  with keyboard alt+↑/↓ alternative.
- app/api/playlists/[id]/cover/route.ts + lib/image/cover.ts: multipart, ≤4MB, magic bytes JPEG FFD8FF /
  PNG 89504E47 only, sharp → 640x640 cover JPEG, strip metadata, step quality 85→40 until base64 ≤ 256KB
  else 413; PUT /playlists/{id}/images with Content-Type image/jpeg and base64 body; audit event.
- Tests: cover matrix (valid jpg, valid png, html renamed .jpg, svg, gif, 5MB, png that can't fit → 413),
  ownership 403, CSRF cross-origin POST → 403 on every mutation route, zod rejects extra fields.

Acceptance: all writes work end to end on my account; report the test matrix results.
```

---

## Phase 7 — Web Playback SDK

```text
Execute Phase 7 (TRD §4.6, §9.1; App Flow §5.3).

Build: app/api/player/sdk-token/route.ts (requireUser, Sec-Fetch-Site same-origin, rate limit 30/min,
no-store, returns {accessToken, expiresAt} only); components/player/WebPlayerProvider.tsx (lazy-load
https://sdk.scdn.co/spotify-player.js via a <script nonce> using the request nonce, window.onSpotifyWebPlaybackSDKReady,
Spotify.Player name "wjs web player", getOAuthToken fetching the endpoint (memory only), activateElement() in the
user click handler, ready → transfer playback, player_state_changed → feed the player state cache and pause
polling, handle initialization/authentication/account/playback errors, disconnect on logout/unmount);
add "this browser" to DevicePicker (Premium only).

Tune CSP narrowly if the console shows violations; list every added source and why in SECURITY_AUDIT.md.
Acceptance: audio plays in Chrome and Edge; zero CSP violations; token absent from localStorage/sessionStorage.
```

---

## Phase 8 — Settings, privacy, snapshots, cron

```text
Execute Phase 8 (PRD §5.1 F-AUTH-4/5, §5.3 F-STAT-3, §5.8; App Flow §10–§11; Schema §7–§9).

Build: /settings with sections Profile, Display (legibility/reduce motion/shortcuts → updatePreferences with
zod .strict allowlist), Data (snapshots opt-in; disabling offers deletion), Sessions (list, revoke one — query
scoped by BOTH session id and user id —, sign out everywhere), Connection (refresh token expiry date =
refresh_token_issued_at + 180d, reconnect, link to https://www.spotify.com/account/apps), Danger zone
(export JSON per schema §7 with sanitized Content-Disposition; delete requires typing "delete", calls
delete_user_data, clears cookie, client clears caches, SDK disconnect). Expiry banner when < 7 days left.
Snapshots: on dashboard load, if enabled and none today, store top tracks/artists IDs+ranks for all 3 ranges;
/stats shows ↑n ↓n new — deltas vs nearest snapshot ≥7 days old. Cron: app/api/cron/cleanup/route.ts with
timing-safe Bearer CRON_SECRET (500 if unset in production) calling purge_expired; vercel.json daily 03:00 UTC.

Acceptance: export has no ciphertext/hashes; SQL proves delete removed all rows; revoking session B logs
out browser B on next request; cron returns 401 on wrong secret.
```

---

## Phase 9 — Hardening and launch

```text
Execute Phase 9.

1. Create SECURITY_AUDIT.md: a table for SB-1..SB-26 with status (Protected / N/A / Hardened), the exact
   files/functions implementing each control, and the test that proves it. Include the CSP source list
   with justification and the Spotify developer-policy compliance notes (attribution, no content caching).
2. scripts/check-bundle-secrets.ts: after `pnpm build`, scan .next/static/** for the VALUES of every
   server-only env var present at build time and for the strings SPOTIFY_CLIENT_SECRET, SUPABASE_SERVICE_ROLE,
   TOKEN_ENC_KEY, UPSTASH_REDIS_REST_TOKEN; exit 1 on any hit. Add `pnpm check:secrets`.
3. Run: pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm build && pnpm check:secrets && pnpm audit --prod.
   Fix everything.
4. Manual pentest script (document results): open-redirect payloads on /api/auth/login?next=, cross-origin
   POSTs, revoking another user's session id, oversized/extra-field payloads, 100-request bursts per bucket,
   tampered session cookie, replayed OAuth state.
5. Produce a deployment checklist for Vercel: env vars to set (names only), redirect URI verification,
   cron, domain, and a post-deploy smoke test list covering every PRD feature.

Report the full results. Do not deploy; I will deploy after reviewing.
```

---

## Utility prompts (use any time)

**Design QA**
```text
Audit the current UI against docs/04_DESIGN_BRIEF.md and DESIGN.md. List every violation (radius, shadow,
gradient, off-palette color, weight > 300, centered body text, padded artwork, missing Spotify attribution,
lowercased Spotify metadata, contrast failures) with file:line, then fix them all.
```

**Security review of a diff**
```text
Review every file changed since the last phase against SECURITY_BIBLE.md SB-1..SB-26 and TRD §9.
For each finding give severity, file:line, exploit scenario, and fix. Then apply the fixes and add a test per fix.
```

**Spotify API drift**
```text
A Spotify call is returning <status/body>. Check the current official Spotify Web API docs/changelog for this
endpoint, compare with lib/spotify/endpoints/*, update the capability registry and fallbacks, and document the
change in docs/CAPABILITIES.md. Do not widen scopes without asking me.
```

**Bug fix template**
```text
Bug: <what happened> · Expected: <what should happen> · Steps: <repro> · Logs: <redacted logs>.
Find the root cause (not a symptom patch), add a failing test first, fix it, and confirm all suites pass.
```
