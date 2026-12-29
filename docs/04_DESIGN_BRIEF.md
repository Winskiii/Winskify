# 04 — Design Brief

> Turns [DESIGN.md](../DESIGN.md) (teenage engineering style reference) into a spec for `wjs / spotify`.
> **Core idea:** *"An industrial catalogue of your listening."* Album artwork is the product: the only rich object on the page. Everything else is whispered around it in hairline type and ruled lines.

---

## 1. Design principles
1. **Artwork is the card.** Covers run edge-to-edge in their grid cell with 0 padding, 0 border, 0 radius, and no overlay text on the image.
2. **Ration everything.** Five neutrals, two weights, four spacings, zero radius, zero shadows, zero gradients.
3. **Elevation equals the dark band.** Important things (now playing, the transport bar) sit on Carbon `#0f0e12`, never on a shadow.
4. **Rules, not boxes.** Content is organized with 1 px hairlines (`#e5e5e5` structural, `#000000` emphasis), like a technical drawing.
5. **Color means state.** The only chromatic notes are amber (warning/attention) and link blue. No Spotify green as decoration.
6. **Lowercase, technical voice.** UI copy is lowercase, short, and literal ("connect spotify", "add to queue", "nothing playing").

## 2. Tokens (from DESIGN.md, extended for app states)

### 2.1 Color
| Token | Value | Use | Contrast on canvas |
|---|---|---|---|
| `--color-canvas-mist` | `#f6f8f7` | Page background | — |
| `--color-surface-white` | `#ffffff` | Artwork placeholder, modal surface | — |
| `--color-ink-black` | `#000000` | Text, emphasis rules, primary button fill | 19.5:1 ✅ |
| `--color-carbon` | `#0f0e12` | Hero band, transport bar, footer, toasts | — |
| `--color-steel-gray` | `#e5e5e5` | Structural hairlines, skeletons, inactive track of progress bar | decorative only |
| `--color-graphite` | `#b2b2b2` | Muted text **on Carbon only** (≈ 9:1). On canvas, only for disabled/decorative text (≈ 2:1 ❌ for essential copy) | ⚠️ |
| `--color-graphite-ink` *(added)* | `#6b6b6b` | Secondary text on canvas (timestamps, counts) | ≈ 5.0:1 ✅ |
| `--color-link` | `#0071bb` | Text links (hover underline) | ≈ 4.7:1 ✅ |
| `--color-amber` | `#f0a800` | Warning triangle, needs-attention states | — (always paired with black text) |
| `--color-danger-ink` *(added)* | `#000000` on amber | Destructive confirmations use the amber triangle plus black text, not red | — |

> [!IMPORTANT]
> DESIGN.md's graphite `#b2b2b2` fails WCAG contrast on the light canvas. Use it **only** on Carbon surfaces or for disabled/decorative text. Secondary text on canvas uses the added `--color-graphite-ink #6b6b6b`. This is the one sanctioned extension of the palette.

### 2.2 Typography
Font: **Inter** variable, self-hosted. It substitutes for `te-20`/`te-40`. Allowed weights are **100 and 300 only**.

| Role | Size / line height | Weight | Use |
|---|---|---|---|
| `caption` | 13 / 1.5 | 100 | Body, meta, list rows, links, labels |
| `caption-strong` | 13 / 1.5 | 300 | Interactive labels (buttons, tabs, active nav), track titles in rows |
| `subheading` | 19 / 1.15 | 300 | Nav wordmark (small screens), section titles |
| `heading-sm` | 24 / 1.15 | 300 | Wordmark, card titles in the hero |
| `heading` | 26 / 1.15 | 300 | Now-playing title, playlist name |
| `heading-lg` | 40 / 1.11 | 300 | Page titles (`stats`, `library` …) |
| `mono-label` | 13 / 1.5, `font-variant-numeric: tabular-nums`, uppercase, `letter-spacing: 0.04em` | 100 | Engraved labels: ranks `01`, time `3:42`, `NOW PLAYING` |

**Legibility mode** (Settings) raises every weight-100 role to 300. The setting is stored in `user_preferences.legibility_mode` and applied as `<html data-legible="true">`.

Rule: 13 px is the floor and 19 px is the ceiling for running copy. Never bold above 300.

### 2.3 Space, layout, shape
| Token | Value | Use |
|---|---|---|
| `--spacing-15` | 15 px | Element gap inside rows, icon/label gap |
| `--spacing-22` | 22 px | Grid gutters |
| `--spacing-33` | 33 px | Footer padding, compact section padding |
| `--spacing-66` | 66 px | Section gaps, outer horizontal padding (desktop), nav and transport height |
| `--page-max-width` | 1200 px | Centered column (hero bands are full-bleed) |
| Radius | **0 px everywhere** | Including inputs, buttons, sliders, focus rings, modals, avatars (square) |
| Shadows | **none** | |
| Gradients | **none** | Including skeleton shimmer, so use an opacity pulse instead |

### 2.4 Breakpoints
| Name | Width | Grid | Outer padding |
|---|---|---|---|
| `sm` | < 640 | 2 columns | 15 px |
| `md` | 640–1023 | 3 columns | 33 px |
| `lg` | ≥ 1024 | 3 columns (stats/playlists), 6 (dashboard strips) | 66 px |

## 3. Components

### 3.1 Top navigation
- Height 66 px on the canvas, with a 1 px `#e5e5e5` bottom border. **Not sticky** (per DESIGN.md). The transport bar is the persistent element instead.
- Left: wordmark `wjs / spotify` in weight 300, 24 px.
- Right: entries `home · stats · recent · library · playlists · search · settings`. Each is a 20×20 hairline icon stacked over a 13 px label, 15 px apart.
- Active entry: label weight 300 plus a 1 px black underline at 4 px offset.
- On `sm`, icons only, with labels as `aria-label`. Overflow goes into a "more" square menu.

### 3.2 Transport bar (signature component)
```
┌──────────────────────────────────────────────────────────────────────────────┐ Carbon #0f0e12, 66px, fixed bottom, full-bleed
│ [■ 66×66 art] title (13/300 canvas)        ⇄  ⏮  ⏯  ⏭  ↻      device ▢   ─────○── vol │
│               artist (13/100 graphite)   0:42 ───────────●─────────── 3:51           │
└──────────────────────────────────────────────────────────────────────────────┘
```
- Artwork is flush left at 66×66 with no padding (artwork is the card).
- Controls are 20 px hairline icons in `#f6f8f7`. Active toggles (shuffle/repeat) get a 1 px canvas underline, **not color**.
- Progress is a 1 px `#b2b2b2` line with a 1 px `#f6f8f7` elapsed segment. The thumb is a 7×7 square that appears on hover/focus. Times are `mono-label`.
- Volume is the same hairline slider, 96 px wide.
- Every control is a real `<button>` with `aria-label`. The slider uses `role="slider"` with `aria-valuetext="1 minute 12 seconds of 3 minutes 51"`.

### 3.3 Now-playing hero band
- Full-bleed Carbon with 66 px vertical padding. Artwork is 360×360 on desktop, right-aligned within the 1200 px column, displayed like a product in a vitrine.
- Bottom-left: `NOW PLAYING · MACBOOK` in `mono-label` graphite. Title is `heading` canvas weight 300. Artist and album are `caption` graphite.
- Context line: "from playlist **late drive**" (link color on Carbon: underline-only canvas).

### 3.4 Catalogue grid card (tracks, artists, albums, playlists)
- Image fills the cell at a 1:1 aspect ratio. Artist images are also square (no circles).
- Below: rank (`mono-label`, `01`) at 15 px gap, then the name (`caption-strong`) and secondary line (`caption`, graphite-ink).
- 1 px `#e5e5e5` vertical rule between columns and 22 px gutter.
- Hover: image opacity 0.92 and a small black ▶ square (33×33) at the bottom-left of the image. Keyboard focus shows the same plus a focus ring.
- Overflow menu "···" opens the shared track/action menu.

### 3.5 Ruled track list (playlists, library, recent, search)
| col | content |
|---|---|
| `#` | `mono-label` index (shows ▶ on hover) |
| art | 40×40 artwork, flush |
| title / artist | `caption-strong` / `caption` graphite-ink. Explicit badge `E` as a 13 px 1 px-outlined square |
| album | `caption` (hidden on `sm`) |
| added / played | relative time, graphite-ink |
| ♡ | hairline heart. Saved = filled black |
| duration | `mono-label` |
| ··· | menu |

Rows are 48 px tall with a 1 px `#e5e5e5` bottom rule. The currently playing row shows a 2 px black left rule and its title in weight 300.

### 3.6 Buttons and inputs
| Variant | Spec |
|---|---|
| Primary | `#000` fill, `#f6f8f7` text, 13/300, padding 8×16, 0 radius. Hover → `#0f0e12` |
| Secondary | Transparent, 1 px `#000` border, black text |
| Text | Weight 100, no border, underline on hover |
| On-dark primary | `#f6f8f7` fill, `#0f0e12` text |
| Input | 1 px `#000` bottom border only, 13/100, 33 px tall, placeholder in graphite-ink. Focus: border becomes 2 px |
| Segmented toggle | Row of text buttons separated by 1 px rules. Active = black fill and canvas text |
| Checkbox/switch | 13×13 square, 1 px black border, filled black when on |

### 3.7 Warning triangle (amber, the only chromatic component)
- Amber `#f0a800` equilateral triangle (CSS `clip-path`), 120 px on overlays and 20 px inline, with a black hairline hand/exclamation glyph.
- Used for **re-auth required, premium required, rate limited (second time), destructive confirmation, and the refresh token expiring soon**.
- Message in 13/100 black. Actions: text "dismiss" plus a primary black button.

### 3.8 Toasts
Carbon bar, 13/100 canvas text, bottom-left above the transport bar. Auto-dismiss after 4 s, with `role="status"` and an optional "undo" text link.

### 3.9 Modals (add to playlist, device picker, confirm)
White `#ffffff` surface with a 1 px black border. No backdrop blur: the backdrop is `#0f0e12` at 60% opacity (flat, not a gradient). Focus is trapped, `esc` closes it, and focus returns to the trigger.

### 3.10 Icons
20×20, 1 px stroke (weight-100 feel), square caps, geometric, no fills (except the saved heart and play triangle). Use a custom set or Lucide at `strokeWidth={1}`. Mixing icon families isn't allowed.

### 3.11 Footer
Full-bleed Carbon, 33 px vertical padding, 66 px horizontal. Row of 13/100 canvas links: `privacy · spotify account access · github`. Right side: the **Spotify logo (white, monochrome)** with "content provided by spotify".

## 4. Page layouts

### `/` landing (public)
```
nav (wordmark only)
──────────────────────────────────────────────────────────── 1px #e5e5e5
█████████████████████ CARBON HERO (full-bleed) █████████████████████████
█  heading-lg canvas: "your listening,                                   █
█                      catalogued."                                      █
█  caption graphite: "a private console for one spotify account."        █
█  [ connect spotify ]  ← on-dark primary                                █
█                                                   (spotify logo white) █
█  mono-label bottom-left: "WJS / SPOTIFY · V1"                          █
████████████████████████████████████████████████████████████████████████████
3-col feature catalogue (icon + caption): stats · player · library · playlists · search · privacy
footer
```

### `/dashboard`
nav → now-playing hero band → "recently played" (6-col strip) → "top this month" (3-col grid, 6 items) → "jump back in" (playlists 6-col strip) → footer → transport bar.

### `/stats`
`heading-lg "stats"`, then a ruled row of toggles `[tracks | artists]` with `[4 weeks | 6 months | 1 year]` right-aligned, then the 3-col catalogue grid with ranks, then "load more".

### `/playlists/[id]`
Carbon header band: square cover on the left at 240 px, flush. Right: `mono-label "PLAYLIST · PUBLIC"`, a `heading-lg` name, the description (decoded, plain text), and `owner · 42 tracks · 2 h 31 min`. Actions: ▶ play, shuffle, follow/edit, ··· . Below that, the ruled track list.

### `/settings`
Single 720 px column of ruled sections. Each section is a 13 px uppercase `mono-label` title over 1 px black rules.

## 5. Motion
- Default transitions: 120 ms `linear` for opacity and transform. No springs or bounces.
- Progress line: the transform updates every frame while playing. With `prefers-reduced-motion` or the setting on, it updates every 1 s with no animation.
- Skeletons: opacity pulse from 1 to 0.6 over 1.2 s (disabled under reduced motion).
- Page transitions: none (catalogue pages, not app flips).

## 6. Accessibility checklist
- Essential text meets ≥ 4.5:1 contrast (see the token table). Graphite only on Carbon.
- Focus ring: 1 px solid black (canvas surfaces) or canvas (Carbon surfaces) with a 2 px offset and 0 radius. Never removed.
- All icon-only buttons have `aria-label`. Toggles use `aria-pressed`.
- Live region `aria-live="polite"` announces track changes ("now playing: title by artist").
- Hit targets are ≥ 24×24 px (WCAG 2.2) even when the glyph is 20 px.
- Every action is keyboard reachable, including playlist reordering (`alt+↑/↓`).
- `lang="en"` and logical heading order (one `h1` per page).

## 7. Spotify brand compliance (required by the Developer Terms)
- Show the **Spotify logo** (monochrome black on canvas, white on Carbon, minimum 70 px wide, with clear space) wherever Spotify content appears: the footer plus the header of content pages.
- Every track/album/artist/playlist offers **"open in spotify"** (links to `https://open.spotify.com/...`), labelled with the Spotify icon.
- **Don't** crop, filter, overlay text on, or recolor album artwork. Square display is allowed, and 0 px radius is compliant.
- Display metadata (titles, artist names) without alteration. Lowercase styling applies to **UI chrome only, never to Spotify metadata**.
- No Spotify green is required. The monochrome logo is an approved variant, which keeps the palette rationed.

## 8. Copy guide
| Context | Copy |
|---|---|
| CTA | `connect spotify` |
| Empty now-playing | `nothing playing. pick a device or press play.` |
| Premium required | `playback control needs spotify premium.` |
| Re-auth | `your spotify connection expired. reconnect to continue.` |
| Tier unavailable | `not available on this api tier.` |
| Denied | `this console is private. ask winston for access.` |
| Delete confirm | `this removes everything stored about you here. spotify itself is untouched. type delete to confirm.` |
