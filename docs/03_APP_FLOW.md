# 03 — App Flow

> How the user moves through `wjs / spotify`, plus the system flows behind each screen. Routes follow the [TRD](./02_TRD.md) and visuals follow the [Design Brief](./04_DESIGN_BRIEF.md).

---

## 1. Sitemap

```mermaid
flowchart TD
  L["/ landing (public)"] -->|connect spotify| AUTH["/api/auth/login → Spotify → /callback"]
  AUTH -->|allowed| D["/dashboard"]
  AUTH -->|not allowlisted| DEN["/denied"]
  AUTH -->|user cancelled| L
  D --> ST["/stats"]
  D --> RC["/recent"]
  D --> PL["/player"]
  D --> LB["/library"]
  D --> PLS["/playlists"]
  D --> SR["/search"]
  D --> SET["/settings"]
  LB --> LBT["/library?tab=tracks|albums|artists|shows|episodes|audiobooks"]
  PLS --> PLN["/playlists/new"]
  PLS --> PLD["/playlists/[id]"]
  PLD --> PLE["/playlists/[id]/edit"]
  SR --> AL["/album/[id]"]
  SR --> AR["/artist/[id]"]
  SR --> SH["/show/[id]"]
  SR --> AB["/audiobook/[id]"]
  SR --> PLD
  SET --> SES["sessions · export · delete"]
```

**Global chrome on every authenticated page:**
- Top nav (66 px): `wjs / spotify` wordmark on the left. Icon and label entries on the right: home · stats · recent · library · playlists · search · settings.
- Transport bar fixed at the bottom (66 px): now playing, controls, device, and volume.
- Spotify logo attribution in the footer and next to content headers.

## 2. Authentication

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant B as Browser
  participant S as Next.js server
  participant DB as Postgres
  participant A as accounts.spotify.com
  participant API as api.spotify.com

  U->>B: click "connect spotify"
  B->>S: GET /api/auth/login?next=/stats
  S->>S: rate limit, isSafeInternalPath(next)
  S->>DB: insert oauth_states(state_hash, enc(verifier), next, exp 10m)
  S-->>B: 302 to Spotify authorize + Set-Cookie __Host-oauth_state
  B->>A: authorize (scopes, S256 challenge, state)
  U->>A: approve
  A-->>B: 302 /callback?code&state
  B->>S: GET /callback
  S->>S: timingSafeEqual(cookie state, query state)
  S->>DB: UPDATE oauth_states SET consumed_at=now() WHERE unconsumed & unexpired RETURNING
  S->>A: POST /api/token (code, verifier, Basic auth)
  A-->>S: access_token, refresh_token, scope, expires_in
  S->>API: GET /v1/me
  alt id not in ALLOWED_SPOTIFY_USER_IDS
    S->>DB: audit login_denied (no user row)
    S-->>B: 302 /denied
  else allowed
    S->>DB: upsert app_users, spotify_credentials (encrypted)
    S->>DB: insert sessions(token_hash)
    S-->>B: 302 next + Set-Cookie __Host-sid, clear oauth cookie
  end
```

**Edge cases**
| Case | Behavior |
|---|---|
| User presses "cancel" on Spotify | `/callback?error=access_denied` → `/` with a quiet notice "connection cancelled" |
| State mismatch, expired, or reused | 400 page "this sign-in link expired, start again". Audit `oauth_state_invalid` |
| Token exchange fails | `/` with "spotify didn't answer, try again" |
| Already signed in and visits `/` | 302 to `/dashboard` |
| Visits a private route without a session | 302 to `/?next=<path>` (validated) |

## 3. Session lifecycle and re-auth

```mermaid
stateDiagram-v2
  [*] --> Anonymous
  Anonymous --> Authenticating: connect spotify
  Authenticating --> Active: callback ok + allowlisted
  Authenticating --> Denied: not allowlisted
  Active --> Active: request (access token valid or refreshed)
  Active --> ExpiringSoon: refresh token age > 173d
  ExpiringSoon --> Active: reconnect
  Active --> ReauthRequired: invalid_grant / scopes revoked
  ExpiringSoon --> ReauthRequired: 180d reached
  Active --> Anonymous: logout / session revoked / idle 7d / absolute 30d
  ReauthRequired --> Authenticating: reconnect spotify
  Denied --> [*]
```

## 4. Dashboard (`/dashboard`)

Loads as a Server Component with parallel fetches using `Promise.allSettled`, so one failing section doesn't break the page:

1. **Now-playing hero** (dark Carbon band): artwork on the right, label bottom-left (`NOW PLAYING · DEVICE NAME`), with title/artist in weight 300 at 26 px.
   - Nothing playing: shows the **last played** item from recent with the label `LAST PLAYED`, plus a "resume" button.
2. **Recently played strip**: 6 items in a row, with a "see all →" link to `/recent`.
3. **Top this month**: a 3-column grid with the top 6 tracks (short_term) and a "see stats →" link.
4. **Jump back in**: 6 of the user's playlists.

## 5. Player flows

### 5.1 Device and playback state machine
```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> NoDevice: 204 / no active device
  Loading --> Playing: is_playing=true
  Loading --> Paused: is_playing=false
  NoDevice --> PickDevice: user opens device picker
  PickDevice --> Playing: transfer(device_id, play=true)
  Playing --> Paused: pause
  Paused --> Playing: play
  Playing --> Playing: next / prev / seek / volume / shuffle / repeat
  Playing --> Restricted: action disallowed (ad, restrictions)
  Restricted --> Playing: state refresh
  Loading --> PremiumRequired: product != premium
  PremiumRequired --> [*]
```

### 5.2 Control action (optimistic)
1. User presses ⏯ (or `space`).
2. Client flips `is_playing` in the TanStack cache immediately and records a snapshot.
3. A server action runs `playerAction({ action: 'pause' })`: session check, Zod validation, rate limit, then Spotify `PUT /me/player/pause`.
4. On success, invalidate `player-state` at +400 ms and +1500 ms.
5. On error, roll back to the snapshot and show the mapped error from TRD §12 (for example, the device picker for `no_active_device`).

### 5.3 Web player activation (Premium)
1. User opens the device picker and chooses "this browser (wjs web player)".
2. Client lazy-loads `https://sdk.scdn.co/spotify-player.js` using a script tag that carries the CSP nonce.
3. `new Spotify.Player({ name: 'wjs web player', getOAuthToken: cb => fetch('/api/player/sdk-token').then(r => r.json()).then(j => cb(j.accessToken)), volume: 0.5 })`.
4. On `ready({ device_id })`, transfer playback to `device_id`.
5. Listen for `player_state_changed` and pause polling while the SDK is active.
6. Errors: `initialization_error` (browser unsupported), `authentication_error` (refresh and retry once), `account_error` (Premium required), `playback_error`.
7. The browser requires a user gesture before audio starts, so call `player.activateElement()` inside the click handler.

### 5.4 Queue
`/player` → queue panel: "now playing" and "next up" (from `GET /me/player/queue`). "Add to queue" from any track's menu runs `POST /me/player/queue?uri=` and shows the toast "queued".

## 6. Stats (`/stats`)
1. The default range comes from `user_preferences.default_time_range` (medium_term).
2. Segmented toggle `4 weeks | 6 months | 1 year` updates the URL (`?range=short_term&type=tracks`) so it's shareable and works with the back button.
3. Type tabs: `tracks | artists`.
4. Grid of 24 items, with "load more" up to 50.
5. With snapshots on (P2): each item shows `↑3`, `↓2`, `new`, or `—` versus the closest snapshot at least 7 days old.

## 7. Library (`/library`)
- Tab change updates `?tab=`. Infinite scroll loads the next page through an `IntersectionObserver` sentinel.
- Heart toggle: optimistic remove. When on the "tracks" tab, the row fades to 30% with an "undo" link for 5 s, then is removed from the list.
- Artists tab: followed artists use cursor paging (`after`).
- Episodes and audiobooks: resume hairline progress plus "resume" (plays the context at the saved position).

## 8. Playlists

### 8.1 Create
```mermaid
flowchart LR
  A["/playlists → 'new playlist'"] --> B["form: name*, description, public, collaborative"]
  B -->|client zod| C{valid?}
  C -- no --> B
  C -- yes --> D["server action createPlaylist (zod .strict, same-origin)"]
  D --> E["POST /me/playlists"]
  E --> F["redirect /playlists/[id] + toast 'created'"]
  E -->|error| G["inline error, keep form state"]
```
Rule: `collaborative=true` forces `public=false` (Spotify rule), and the UI enforces it too.

### 8.2 Edit items
- **Add:** from any track menu → "add to playlist" → a picker modal showing editable playlists only → `POST /playlists/{id}/items` → toast.
  - Duplicate warning: if the URI is already in the loaded items, confirm "already in playlist, add anyway?".
- **Remove:** row menu → "remove" → `DELETE /playlists/{id}/items` with `{ items: [{ uri }], snapshot_id }`.
- **Reorder:** drag handle (pointer) or `alt+↑/↓` (keyboard) → `PUT /playlists/{id}/items` with `range_start`, `insert_before`, `snapshot_id`. If Spotify returns a new snapshot, store it. On conflict, refetch.
- **Edit details:** `/playlists/[id]/edit` → `PUT /playlists/{id}`.

### 8.3 Cover upload
```mermaid
flowchart TD
  A["choose file (accept=image/jpeg,image/png)"] --> B{"client checks: ≤4MB, type"}
  B -- fail --> X["inline error"]
  B -- ok --> C["square crop preview (canvas, client only)"]
  C --> D["POST /api/playlists/[id]/cover multipart"]
  D --> E["server: session, same-origin, rate limit, owner check"]
  E --> F["magic bytes JPEG/PNG"]
  F -- fail --> X
  F -- ok --> G["sharp: decode → 640x640 → JPEG, strip metadata, step quality until base64 ≤ 256KB"]
  G --> H["PUT /playlists/{id}/images (image/jpeg base64)"]
  H --> I["202 → poll playlist images up to 5x/1s → update cover"]
```

## 9. Search (`/search`)
1. The `/` key focuses the input. Typing is debounced 300 ms and requires at least 2 characters. The URL syncs to `?q=&type=`.
2. Results show in sections per type (≤10 each): tracks (ruled list), then artists, albums, playlists, shows, and audiobooks (grids).
3. Empty state: "nothing matched '…'". Error state: amber notice.
4. Clicking a result opens the detail route. The track row menu offers play · queue · save · add to playlist · open in spotify.

## 10. Settings (`/settings`)
| Section | Actions |
|---|---|
| Profile | Read-only: avatar, display name, email, country, plan |
| Display | Legibility mode, reduce motion, keyboard shortcuts |
| Data | Snapshots opt-in (off by default). Turning it off offers to delete existing snapshots |
| Sessions | List (device label, created, last seen, "this device"). Revoke one. Sign out everywhere |
| Connection | Refresh-token expiry date. "Reconnect now". Link to spotify.com/account/apps |
| Danger zone | Export my data (JSON download). Delete my data (type `delete` to confirm) → purge → logout → `/` |

## 11. Logout and delete
```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant DB as Postgres
  B->>S: POST /api/auth/logout (same-origin)
  S->>DB: UPDATE sessions SET revoked_at=now()
  S-->>B: 204 + clear __Host-sid
  B->>B: queryClient.clear(), sessionStorage.clear(), SDK player.disconnect()
  B->>B: navigate to /
  Note over B,DB: Delete data = same flow, but S calls delete_user_data(user_id) first, which cascades all rows and writes an anonymized audit
```

## 12. Global states and errors (shared components)
| State | Component | Where |
|---|---|---|
| Loading | Hairline skeleton (1 px ruled boxes, no shimmer gradient; opacity pulse only if motion is allowed) | All lists and grids |
| Empty | Engraved caption, e.g. "no saved albums yet" | Lists |
| Re-auth required | Amber triangle notice with "reconnect spotify" | Global overlay |
| Premium required | Amber triangle inside the transport bar | Player |
| No device | Device picker auto-opens once per session | Player |
| Rate limited | Small toast "slow down a moment" | Global |
| Offline | Top hairline banner "offline" | Global (`navigator.onLine`) |
| Feature unavailable on tier | Disabled control with a graphite caption | Per feature |
