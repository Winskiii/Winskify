# 01 — Product Requirements Document (PRD)

> **Product:** `wjs / spotify` — a personal, secure Spotify listening console
> **Owner:** Winston Juliand · **Spotify App:** `Winston1` (Web API tier: **Personal**)
> **Production URL:** https://spotify-wjs.vercel.app · **Version:** 1.0 (2026-12-29)
> **Companion docs:** [TRD](./02_TRD.md) · [App Flow](./03_APP_FLOW.md) · [Design Brief](./04_DESIGN_BRIEF.md) · [Backend Schema](./05_BACKEND_SCHEMA.md) · [Implementation Plan](./06_IMPLEMENTATION_PLAN.md) · [Build Prompts](./07_BUILD_PROMPTS.md)

---

## 1. Summary

A web app where Winston (plus up to 4 invited testers) signs in with Spotify and gets **one console for every feature the granted scopes allow**: live playback control, an in-browser player, listening stats, recently played, full library management, playlist editing (including cover upload), follows, search, and audiobook/podcast resume points.

It looks like a **teenage engineering product catalogue** (see [DESIGN.md](../DESIGN.md)): album artwork is the "product", and everything else is hairline type on a near-white canvas. It is built to the standard of the [Security Bible](../SECURITY_BIBLE.md).

## 2. Goals and non-goals

### Goals
| # | Goal | Success metric |
|---|---|---|
| G1 | Cover every granted scope that works on the web with at least one feature | 100% of web-usable scopes mapped (see §5) |
| G2 | Production-grade security | Security Bible pre-launch checklist 100% green; 0 secrets in client bundle |
| G3 | Feel like a physical instrument | Play/pause → UI feedback < 100 ms (optimistic); now-playing drift < 1 s |
| G4 | Reliable sessions | Silent token refresh; re-auth only when the 180-day refresh token expires or is revoked |
| G5 | Distinctive design | 100% match to the DESIGN.md tokens (0px radius, no shadows, no gradients, 5 neutrals) |

### Non-goals (v1)
- Public multi-tenant SaaS. The Personal tier allows **5 authorized users** in total.
- Recommendations, audio features/analysis, related artists, editorial/algorithmic playlists, preview clips. Spotify has **deprecated or restricted** these for new apps.
- `app-remote-control`: this scope only works with the iOS/Android App Remote SDK, so the web app can't use it. It stays registered but is **not requested** (least privilege).
- Social features between users, comments, or sharing feeds.
- Storing or redistributing Spotify audio or full catalogue metadata (Spotify Developer Policy).

## 3. Users and personas

| Persona | Description | Key needs |
|---|---|---|
| **Owner (Winston)** | Premium listener and developer | Control playback from any tab, see stats, curate playlists quickly |
| **Invited tester (≤4)** | A friend added to the dashboard allowlist | Read-only exploration plus their own playback. Must be on the app's `ALLOWED_SPOTIFY_USER_IDS` |
| **Free-tier user** | An allowed user without Premium | Graceful degradation: stats, library, and playlists work; playback control and the web player show a Premium-required notice |

## 4. Scope → feature matrix (source of truth)

Scopes registered in the dashboard (screenshot, 2026-12-29) and how the app uses each one:

| Scope | Requested? | Features it powers | Priority |
|---|---|---|---|
| `user-read-private` | ✅ | Profile: display name, country, product (premium/free), avatar; market for catalogue calls | P0 |
| `user-read-email` | ✅ | Show account email in Settings (never shown elsewhere) | P1 |
| `user-top-read` | ✅ | **Stats**: top tracks and top artists for 4 weeks / 6 months / ~1 year | P0 |
| `user-read-recently-played` | ✅ | **Recent**: last 50 plays with timestamps and context | P0 |
| `user-read-playback-state` | ✅ | Now-playing state, available devices, queue view | P0 |
| `user-read-currently-playing` | ✅ | Now-playing hero band (track/episode, progress) | P0 |
| `user-modify-playback-state` | ✅ | Play/pause, next/prev, seek, volume, shuffle, repeat, transfer device, add to queue, play a context | P0 |
| `streaming` | ✅ | **Web Playback SDK**: the browser itself becomes a Spotify Connect device ("wjs web player") | P1 |
| `user-read-playback-position` | ✅ | Resume points for podcast episodes and audiobook chapters | P2 |
| `user-library-read` | ✅ | Library: saved tracks, albums, shows, episodes, audiobooks; "is saved" heart state | P0 |
| `user-library-modify` | ✅ | Save/unsave anything (heart) from any list | P0 |
| `user-follow-read` | ✅ | Followed artists list | P1 |
| `user-follow-modify` | ✅ | Follow/unfollow artists, users, and playlists | P1 |
| `playlist-read-private` | ✅ | List and open private playlists | P0 |
| `playlist-read-collaborative` | ✅ | Include collaborative playlists | P0 |
| `playlist-read` | ✅ | New umbrella read scope shown on the dashboard (requested for forward compatibility) | P0 |
| `playlist-modify-public` | ✅ | Create/edit public playlists, add/remove/reorder items | P0 |
| `playlist-modify-private` | ✅ | Same as above for private playlists | P0 |
| `playlist-modify` | ✅ | New umbrella modify scope (forward compatibility) | P0 |
| `ugc-image-upload` | ✅ | Upload a custom playlist cover (JPEG, ≤256 KB base64) | P1 |
| `user-modify` | ⚠️ conditional | Shown on the dashboard. Request it only if the Phase-0 API probe confirms an endpoint needs it (for example, unified `/me/library` writes) | P1 |
| `app-remote-control` | ❌ | Mobile-only SDK. N/A on web | — |

> [!NOTE]
> **No scope needed:** Search, album/artist/show/audiobook/track detail pages, and catalogue browsing. Spotify's 2026 platform changes cap search at **10 results per type** and remove some endpoints (for example, artist top tracks) for Personal/Development apps. The TRD's **capability registry** detects each feature's availability at runtime and hides features that return `403`.

## 5. Feature requirements

### 5.1 Authentication and account (P0)
- **F-AUTH-1:** "connect spotify" signs in through the OAuth Authorization Code flow with PKCE, and the server holds the client secret.
- **F-AUTH-2:** Only Spotify user IDs on the server-side allowlist can create a session. Other users see the "not on the guest list" screen, and nothing about them is stored.
- **F-AUTH-3:** Sessions last 7 days idle and 30 days absolute. Access tokens refresh silently. When the refresh token expires or is revoked (`invalid_grant`), the session ends and the user is sent to re-connect.
- **F-AUTH-4:** Settings shows active sessions (device label, last seen). The user can revoke any session or "sign out everywhere".
- **F-AUTH-5:** **Export my data** downloads JSON of everything stored about the user. **Delete my data** purges all rows and links to spotify.com/account/apps so the user can revoke access.

### 5.2 Now playing and player (P0/P1)
- **F-PLAY-1:** A persistent **transport bar** at the bottom of every page shows the current item (artwork, title, artist), a hairline progress line, and the play/pause/prev/next/shuffle/repeat/volume controls.
- **F-PLAY-2:** The **now-playing hero** on Home is a dark Carbon band with large artwork displayed like a product in a vitrine.
- **F-PLAY-3:** The **device picker** lists available Connect devices. Picking one transfers playback.
- **F-PLAY-4:** **Queue view** shows "now playing" plus the upcoming items. Any track can be added to the queue.
- **F-PLAY-5 (P1):** The **web player** (Web Playback SDK) registers the browser as a device. Premium only.
- **F-PLAY-6:** Controls update the UI optimistically and reconcile with the server state within 1.5 s.
- **F-PLAY-7:** Clear states for no active device, Premium required, restricted action (for example, an ad playing), and offline.

### 5.3 Stats (P0)
- **F-STAT-1:** Top tracks and top artists in a 3-column catalogue grid with a time-range toggle (4 wk / 6 mo / 1 yr). Up to 50 items, paginated in pages of 24.
- **F-STAT-2:** Each item shows its rank as an engraved label (`01`, `02` …). Actions: play, save, add to queue, open in Spotify.
- **F-STAT-3 (P2, opt-in):** **Snapshots** store daily rank snapshots (IDs and ranks only) so the app can show "↑3 since last week". Off by default and deletable.

### 5.4 Recently played (P0)
- **F-REC-1:** A ruled list of the last 50 plays with relative time ("12 min ago"), context (playlist/album), and a heart.
- **F-REC-2:** A day divider line between calendar days (in the user's local timezone).

### 5.5 Library (P0)
- **F-LIB-1:** Tabs: Tracks · Albums · Artists (followed) · Podcasts (shows) · Episodes · Audiobooks.
- **F-LIB-2:** Infinite scroll with cursor/offset paging.
- **F-LIB-3:** A save/unsave heart everywhere, with optimistic updates and rollback on error.
- **F-LIB-4 (P2):** Episodes and audiobooks show a resume-point progress hairline (`user-read-playback-position`).

### 5.6 Playlists (P0/P1)
- **F-PL-1:** Grid of the user's playlists (owned, followed, collaborative), with filter chips: all / mine / collaborative.
- **F-PL-2:** Playlist detail: header (cover, name, description, owner, count), a ruled track list, and play-from-here.
- **F-PL-3:** Create a playlist (name ≤100 chars, description ≤300 chars, public/private, collaborative).
- **F-PL-4:** Edit details. Add items (from search, stats, recent, or library). Remove items. Drag to reorder (keyboard accessible).
- **F-PL-5 (P1):** Upload a cover: JPEG or PNG input that the server re-encodes to JPEG, max 256 KB base64, at least 300×300 recommended. Includes a crop preview.
- **F-PL-6:** Follow/unfollow playlists you don't own.
- **F-PL-7:** Edit controls appear only when `owner.id === me.id` or the playlist is collaborative. The server also enforces this.

### 5.7 Search and catalogue (P0)
- **F-SRCH-1:** A single search field (debounced 300 ms, min 2 chars) with type filters: tracks, artists, albums, playlists, shows, episodes, audiobooks. Up to 10 results per type.
- **F-SRCH-2:** Detail pages for album, artist (albums plus top tracks if available), show, audiobook, and playlist.
- **F-SRCH-3:** Each result offers actions: play, queue, save, add to playlist, open in Spotify.

### 5.8 Settings (P1)
- Profile (name, email, country, plan), legibility mode (body weight 100 → 300), reduce motion, keyboard shortcuts on/off, snapshots opt-in, sessions, export, and delete.

### 5.9 Keyboard shortcuts (P2)
`space` play/pause · `←/→` seek ±10 s · `shift+←/→` prev/next · `↑/↓` volume · `/` focus search · `l` save current · `q` open queue.

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Security | Every item in the Security Bible that applies. Secrets server-only. Strict nonce CSP. CSRF origin checks. Rate limits. RLS deny-all. Encrypted tokens at rest (AES-256-GCM) |
| Privacy | Store minimal PII (Spotify ID, display name, email, country, product). Salt-hash IPs. No analytics by default (opt-in only). Data export and delete |
| Performance | LCP < 2.0 s on 4G for `/dashboard`. JS < 200 KB gzipped on first load (excluding the SDK) |
| Reliability | Respect Spotify `429 Retry-After`. Single-flight token refresh. Graceful `403` capability fallback |
| Accessibility | WCAG 2.2 AA for contrast of essential text, full keyboard operation, visible focus, `prefers-reduced-motion` |
| Compliance | Spotify Developer Terms and Design Guidelines: Spotify logo attribution, "Open in Spotify" links, unaltered artwork and metadata, no Spotify content caching beyond what operation needs |
| Browsers | Latest 2 versions of Chrome, Edge, Firefox, and Safari. Web Playback SDK in Chrome/Edge/Firefox (Safari supported with caveats) |

## 7. Constraints and assumptions
- **Personal tier:** at most 5 users, the owner must have Premium, and some endpoints are restricted (see TRD §6).
- **Refresh token lifetime:** 180 days from first authorization, **not** extended by refreshing. The app warns 7 days before expiry.
- **Redirect URIs** (dashboard update required, see TRD §3.2): `https://spotify-wjs.vercel.app/callback` and `http://127.0.0.1:8888/callback`.
- Hosting on Vercel. Database on Supabase Postgres (server-only access). Rate limiting with Upstash Redis.

## 8. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Client secret was exposed in a screenshot | Account/app impersonation | **Rotate the secret before development**, then store it only in `.env.local` and Vercel env |
| Spotify changes or removes endpoints | Features break | Capability registry, typed client with per-endpoint feature flags, Phase-0 probe script |
| Thin weight-100 type hurts legibility | Accessibility | Legibility mode, weight 300 for interactive labels ≥19 px, graphite text kept off essential copy |
| The Web Playback SDK needs the access token in the browser | Token exposure via XSS | Strict CSP with nonces, a dedicated token endpoint with short TTL, scoped rate limit, no tokens stored in `localStorage` |

## 9. Release plan
- **M1 Foundation:** auth, sessions, security headers, schema.
- **M2 Read features:** dashboard, stats, recent, library, playlists (read), search.
- **M3 Control and write:** playback control, queue, devices, save/follow, playlist editing, covers.
- **M4 Web player and polish:** SDK, keyboard shortcuts, snapshots, settings, accessibility pass.
- **M5 Hardening:** pentest checklist, audits, deploy.

## 10. Acceptance criteria (definition of done)
1. Every P0/P1 feature in §5 works for a Premium account. Free accounts see the documented degraded states.
2. `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm audit` pass.
3. Security Bible pre-launch checklist is fully checked (documented in `SECURITY_AUDIT.md`).
4. No string matching the client secret appears in `.next/static/**` (CI grep test).
5. Visual QA against DESIGN.md: 0 rounded corners, 0 shadows, 0 gradients, only approved colors.
