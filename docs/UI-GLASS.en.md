# DSH interface liquid-glass update (evening of 2026-12-20)

> Covers dsh-scroll-response **0.8.5 → 0.8.25**. All screenshots are the real DSH UI (macOS, dark theme, 1600×900 window).

Until 0.8.4 this plugin was mainly about *scrolling*: smooth streaming, landing positions, the timeline outline, the sidebar capsule. From 0.8.5 onwards, the same liquid-glass material spread out over the DSH interface itself — the sidebar and composer surfaces, a capsule for every button, the Start-page guide cards, the settings dialog navigation, popup menus, and the action bar under each message.

All of it is appearance only — no click logic changes. One switch controls everything: **Settings → Scroll Response → "DSH workspace liquid-glass effect"** (off restores DSH defaults).

![Full window: liquid glass on the sidebar, composer and message action bar](ui-glass-window.jpg)

## Surfaces: sidebar, composer, canvas

- **The whole sidebar column** (`.PIRFFq_sidebarCol`, including the macOS `data-platform=darwin` rule) and **the composer card** (`.JZLxKW_card`) get one shared glass recipe: a top radial highlight + a three-stop vertical gradient + `backdrop-filter: blur(22px) saturate(180%) brightness(1.02)` + inset edge highlights + a 24px inner glow (0.8.18 → 0.8.21).
- The sidebar glass was thinned later (0.8.19): the dark white layer goes `.10 → .055`, the gradient `.055/.012/.035 → .030/.006/.018`, light similarly — the background shows through more.
- **The canvas colour** `--dsw-alias-bg-base` switches from pure black/white to a neutral, softer dark `#26272a` / light `#f5f5f7` (0.8.19 cool → 0.8.20 neutral → 0.8.22 / 0.8.23 final). `body`, `.PIRFFq_frame` and macOS's `.PIRFFq_centerCol` all read this token, so the whole right side matches; glass no longer sits on pure black / white.
- Separate mixes for dark / light; text, radii, sizes and interaction remain unchanged.

## Button capsules: one piece of glass per button

Hover a button and a capsule of the same size and radius appears (`createAccountCapsule`, `data-ap-acglass`); the host's own hover background is neutralised so the glass is the only highlight; pressing scales / glints / springs back; leaving fades out. Covered buttons:

- **Sidebar**: New session, collapse sidebar, account menu, view options, add workspace, search sessions, clear search
- **Composer**: plus (commands), model, permission, voice (both states), send, more actions, show session panel, expand bottom panel
- **Title bar**: the two macOS buttons next to the traffic lights after the sidebar collapses ("open sidebar", "new session"); the right title-bar pair — new tab, split, fullscreen, collapse right sidebar, open right sidebar
- **Elsewhere**: "more session views"

Details: the capsule sits inside the button, below its icon / text; `border-radius: inherit; corner-shape: inherit` follows the host (so the send button is a true circle); a bare `<svg>` inside the collapse button is lifted above the glass. 0.8.13 / 0.8.16 fixed icons being covered by the glass and a capsule staying lit after the pointer left.

## Start-page guide cards

![Start-page guide cards: hovering Git, the glass capsule slides onto that card](ui-glass-guide.png)

The ten guide cards of the right "Start" page (Files / Side chat / Git / Clues / Task manager / Context / New terminal / Browser / Agent browser / More) share one `ap-guideCapsule` per grid (`createGuideCapsules`, added in 0.8.17 — same K520/C31 spring and the same press feedback as all other capsules):

- The glass slides between cards (and stretches along the movement), compresses and springs on press, also appears on keyboard Tab focus, and fades when the pointer leaves the grid.
- **Nothing is covered**: the grid gets `position:relative; isolation:isolate`, the capsule `z-index:1`, and the card's direct children `z-index:2` — glass above the card background but below icon and text; the host card hover background is neutralised.
- **Split panes stay independent**: every pane's grid has its own zone / capsule; switching tabs or closing a pane cleans it up.
- 0.8.18 fixes the jitter when horizontal stretch widened the container's `scrollWidth` and flashed a scrollbar (`overflow-x:hidden`).

## Settings dialog navigation

![Settings dialog: the sliding glass capsule over the left navigation](ui-glass-settings.png)

The left navigation rows of the settings dialog share one sliding glass capsule (0.7.32): hovering a row slides the capsule there in a spring, the active row regains DSH's own selected background; leaving shrinks / fades it out, then it springs back to the `aria-current` row; clicking switches and the old row's shade disappears.

- 0.8.7: the capsule lives inside an `.ap-setClip` clip layer (`position:absolute; inset:0; overflow:hidden; pointer-events:none`) so its stretch no longer widens the scrollable nav list (`scrollHeight` 656 / `scrollWidth` 188 stay constant).
- 0.8.8: the capsule gives up 3px on each side (`left:3px; width:calc(100% - 6px)`), so the appearance overshoot (peak k≈1.029) is no longer cut by the clip layer and the corners stay whole.

## Menus and popovers

![The "rewind to this message" popover: its options have their own glass capsule](ui-glass-popover.png)

- Every `role="menu"` / `role="listbox"` option shares one `ap-menuCapsule`: model / permission menus, the "+" command list, session action menus, "more session views" — including composer menus since 0.8.13 / 0.8.14.
- 0.8.6 sped up menu capsules: `composerOwned()` only looks for `anchor-name` inside the composer card (full-page scan 85–250ms → ~1ms), delay 80 → 16ms, and without moving the pointer the capsule already lands on the hovered item (menu→capsule ≈91ms, opacity 1 by 146ms).
- 0.8.102 made menus faster again: `:has()` state selectors moved to plugin-maintained `data-ap-*` mirrors (composer invalid / disabled / listbox / sending, outline focus, guide clipping), and menu and guide capsules no longer write `data-ap-capon` (the message action bar still marks its active button). Hovering the last two menu items or entering a submenu no longer triggers a page-wide style recalc: the main-thread style peak went 31ms → 14.4ms, on par with the baseline with UI glass off (16.9ms); per-frame recalcs stay at 0.5–1.2ms from 0.35–0.6ms, with no >20ms rAF gap.
- 0.8.103 drives menu capsules on the compositor: the per-frame JS spring became a CSS `translate` transition (220ms) with snapped width/height, a one-shot WAAPI scale squash along the travel axis, and a no-transition first placement (park with transition:none plus one computed-style flush, so it never slides in from 0,0). Gliding into the last rows mounts the submenu and blocks the main thread 30-50ms — the capsule keeps gliding, because CSS animations run on the compositor while the main thread stalls. Rapid boundary scans still drop ~27-31ms frames with UI glass entirely off: that residual choppiness is the host's own hover rendering, not the capsule.
- 0.8.5: when the pointer enters a menu that brings its own capsule, the sidebar / panel capsules first fade out of its way, and come back 180ms after the menu closes.
- 0.8.24: the rewind popover options and the "submit feedback" category chips (`.GSsNcq_chip`) each get a movable, pressable capsule as well.

## Message action bar

![The action bar under a message: glass capsule over "good answer"](ui-glass-actionbar.png)

The row of action buttons under every question and answer (copy / good answer / bad answer / view in context / branch in a new chat / usage / rewind to this message …) share one sliding glass capsule (`createActionCapsules`, added in 0.8.24): one per `.ZITbJG_actions` zone, same K520/C31 spring and same press feedback as menus and guide cards; buttons sit above the capsule (`z-index:1`) so icons and text are never covered. Split panes and multiple sessions keep their own bars, independently.

## Press feedback: a gentle squeeze on the glass (0.8.101: specular glint + spring rebound only)

Every capsule shares the same press effect (added 0.8.4, switched to a per-frame spring in 0.8.5):

1. **Press**: the whole capsule compresses to `scale(0.955, 0.94)` (`--ap-press-x` / `--ap-press-y`), and a 16 px pinpoint specular glint appears at the press point.
2. **Rebound (release at 220ms)**: a per-frame spring (rAF, 1/240 substeps) returns it to 1:1 — press segment K 3200 / ζ 0.85, release K 1600 / ζ 0.42, ~1% overshoot. The glint's opacity is written per frame from the same spring value p (no CSS transition, so nothing lingers at rest).
3. **0.8.101 cleanup**: removed the `.ap-capRing` light-arc ripple and its WAAPI animation — it read as a white line sweeping across the right-hand glass; the press no longer toggles `ap-capDown`, changes the `::before` rim filter / offset, or forces an `offsetWidth` read (synchronous layout). A click performs no extra style recalc, so dragging and clicking a moving capsule stays fluid.

Skipped under `prefers-reduced-motion: reduce`.

## Version timeline (evening of 2026-12-20)

| Version | What changed |
| --- | --- |
| 0.8.5 | Press rebound becomes a per-frame spring; 4px room for the outline overshoot; capsules yield to menus |
| 0.8.6 | Menu capsule responsiveness: anchor lookup only inside the composer, delay 80→16ms, lands without pointer movement |
| 0.8.7 | Clip layer for settings-nav capsule, no more scrollbar flashes |
| 0.8.8 | Settings-nav capsule gives 3px each side so overshoot isn't clipped |
| 0.8.9 | Account menu button capsule |
| 0.8.10 | "New session" button capsule |
| 0.8.11 | "Collapse sidebar" button capsule |
| 0.8.12 | Composer / title-bar button capsules (plus, model, permission, voice, send, more actions …) |
| 0.8.13 | Add view options, add workspace, open right sidebar, voice recording state, search / clear; fix covered icons; allow composer menus |
| 0.8.14 | "+" command list capsule |
| 0.8.15 | macOS title-bar pair + the four right title-bar buttons |
| 0.8.16 | Fix missed svg z-index and opacity condition from 0.8.15 |
| 0.8.17 | Start-page guide card capsules (one per grid) |
| 0.8.18 | Guide capsule no longer flashes scrollbars; liquid-glass surfaces for sidebar / composer |
| 0.8.19 | Thinner sidebar glass; softer cool canvas tint |
| 0.8.20 | Neutral canvas tint (dark `#1c1c1e` / light `#f5f5f7`) |
| 0.8.21 | Composer glass unified with the sidebar recipe |
| 0.8.22 | Dark canvas `rgb(32,33,35)` |
| 0.8.23 | Dark canvas a notch lighter: `rgb(38,39,42)` |
| 0.8.24 | Message action bar + rewind popover options + feedback category chips |
| 0.8.25 | Composer glass rebuilt in layers (gradient rim ::before + hover/focus/error/disabled states); capsule top highlight and inner/outer shadows |

Per-item implementation notes live in the matching version paragraphs of [English detail](DETAIL.md).
