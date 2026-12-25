# Scroll Response (dsh-scroll-response)

[简体中文](README.md) | English

[![npm](https://img.shields.io/npm/v/dsh-scroll-response)](https://www.npmjs.com/package/dsh-scroll-response)
![license](https://img.shields.io/badge/license-MIT-blue)
[![dsh](https://img.shields.io/badge/dsh-%E2%89%A50.2.0--rc.2-4b8dff)](https://github.com/deepseek-ai/deepseek-harness)
[![stars](https://img.shields.io/github/stars/yeziwen1017/dsh-scroll-response?style=flat&label=stars)](https://github.com/yeziwen1017/dsh-scroll-response/stargazers)

**Make DSH's scrolling smooth — and give the whole interface a live-tunable liquid-glass finish.**

The character-by-character stutter of streaming output, the "snap" to the bottom when an answer ends, and the instant flash of jumps are all replaced with smooth animation. While streaming, DSH keeps following with its own native `scrollTop`; the plugin layers a compositor-driven `translateY` visual cushion on top (it never intercepts or writes `scrollTop`, and never changes layout). When an answer ends, a quintic ease glides back to its first line; sidebar toggles, thinking-fold expand/collapse and session switches are all left to DSH natively. Meanwhile the sidebar capsules, timeline rail, pinned outline popover, composer and bottom-right arrow all share one neutral liquid-glass material: dark and light themes are tuned independently, and every appearance control takes effect immediately in **Settings → Scroll Response**.

### Real UI screenshots (v0.8.91)

The same session and the same settings, in dark and light themes:

| Dark theme | Light theme |
| --- | --- |
| ![Dark theme: sidebar capsule, timeline rail, conversation and blue composer focus ring](docs/preview-dark.jpg) | ![Light theme: the same session, with clear glass layers and a blue composer focus ring on white](docs/preview-light.jpg) |

The bottom-right arrow glass and the pinned outline popover (same version):

| Arrow glass · Dark | Arrow glass · Light |
| --- | --- |
| ![Dark arrow glass: three-bar outline button, jump-to-bottom arrow and 28 px highlight marker](docs/arrow-glass-dark.png) | ![Light arrow glass: three-bar outline button and jump-to-bottom arrow](docs/arrow-glass-light.png) |

| Pinned outline · Dark | Pinned outline · Light |
| --- | --- |
| ![Dark pinned outline: this turn's question on top, H2/H3 rows and a hovered glass capsule below](docs/outline-dark.jpg) | ![Light pinned outline: this turn's question on top, H2/H3 rows and a hovered glass capsule below](docs/outline-light.png) |

## Installation

Requires DSH (≥ 0.2.0-rc.2) installed and the Web GUI successfully started at least once. Install from the plugin market:

```bash
dsh plugin --profile web add dsh-scroll-response
```

Local directory install (as a bundle; `package.json` declares `dsh.bundle.patch`, which the plugin manager takes over — do not manually edit the profile's `package.json` / `cordis.patch.yml`):

```bash
plugin_manager install_bundle  target = <absolute path to this directory>
```

**Refresh the Web page** after installing to take effect. Settings entry: **Settings panel → Scroll Response** (a dedicated page alongside "General"). Uninstall: remove `dsh-scroll-response` from the profile's `dsh.profile.bundles`, or use the plugin manager.

## What it changes

Centered on "smoother scrolling", it reworks several rough spots in DSH's native scrolling one by one. Each can be toggled independently; turning one off restores DSH's default behaviour.

- **Streaming tail follow: one-step jumps → continuous rise (Streaming Smooth Follow · new)** — Natively, `scrollTop` is written once each time content grows a little, jumping tens of pixels a frame. With this on, DSH keeps following with native `scrollTop` while the plugin layers a Web-Animations-driven `translateY` visual cushion on `[data-chat-flow]` (exponential decay, `smoothMs` sets the softness), plus an equal-and-opposite translate on the bottom running bar so it stays put — text appears to rise continuously. The cushion cap is "gap between the last line and the running bar × 0.7" (max 28px), so the last line always stays above the composer/running bar, exactly like native DSH. No `scrollTop` writes, no bottom padding, no layout changes; wheel/touch, sidebar toggles, folds and session switches clear the cushion at once. Available in Back to start only; Fixed at start has its own hold easing, and DSH default never takes over.
- **Answer end: pinned to bottom → smooth return to answer start (core)** — Natively an answer ends at the bottom and long answers need a big manual scroll up; with this on, when you wait at the bottom, the answer smoothly scrolls back to its first line as soon as it ends, so you read from the top. Landing point can be "Answer start" or "Your question"; an overly long question auto-adjusts so both are visible.
- **Session-switch restore: delegated to DSH** — The plugin no longer takes over where you were reading when switching away and back; DSH restores position by its own semantic anchor. The plugin keeps smooth streaming follow, returning to the answer start when a turn ends, and the independent arrow, outline and appearance features.
- **Scroll rhythm: follow or stay at the top, your choice (three modes)** — "Return to start": if you have not scrolled away or interrupted via the outline/arrow, a quintic ease returns to the chosen start when done (independent of the smooth-follow switch); "Pin to start": pins the chosen start while streaming, and hands back to DSH as soon as you scroll away or click the arrow/outline; "DSH default": the plugin never takes over scrolling (arrow, outline and other features still work).
- **Jump-to-bottom arrow: hard-pop button → liquid glass + smooth appearance** — The native arrow pops in and out abruptly; reworked into a neutral translucent lens with frame-by-frame appearance animation (float up, fade in place or appear at once), with adjustable duration, post-click scroll speed and "Liquid glass opacity": further right is more solid and holds the highlight better, further left is more transparent; dark and light themes are tinted independently. If you dislike the glass look, switch to frosted glass or a near-native plain style. Hovering the arrow only brightens its thin rim highlight: no blue tint, no lift, no shadow change. A single 28 px highlight-only marker (top reflection + a 0.35 px conic rim, no second glass layer or backdrop-filter) slides to whichever icon is selected — the chevron or the three-bar button — stretching along its travel and springing back on arrival; the send button's icon swap is a pure opacity crossfade with no scaling.
- **Timeline navigation: plain text hint → clickable glass card** — Hover a turn's mark on the right-hand timeline to open a card with that turn's question on top and the answer's section headings below; click one to smoothly glide there; older unloaded turns show a preview, preload silently on hover, and clicking pages in that history first. Clicking the timeline mark itself also glides to that turn (since 0.8.33; an unloaded turn is paged in silently first). Switchable between frosted and liquid glass, with adjustable glass intensity and text colour. **First-hover delay** (400 ms by default, adjustable): when sliding in from the session list, the pointer must rest on a mark for the set duration before the card opens, avoiding accidental opens while merely passing over; once open, moving along the rail to another mark switches immediately, and after leaving the rail the delay is re-armed.
- **Outline inside the arrow: a hover-revealed three-bar button → a pinned outline popover** — With the Timeline outline card switch on, hovering the bottom-right jump arrow widens it into a capsule that reveals a three-bar button; click it to open a pinned outline popover above the arrow (this turn's question + the answer's headings, click any row to glide there). The popover stays open while you scroll the conversation and swaps its rows for whichever turn is at the top of the viewport (scroll-spy); click the three-bar button again, press `Esc`, or click outside to close. Clicking the arrow itself still jumps to the bottom. The active outline row sits on a translucent glass capsule that glides to the next row — stretching along the direction of travel while it moves, springing back on arrival, with a thin highlight rim.
- **Sidebar capsule: session rows + workspace rows** — Session rows and workspace-folder rows in the left "Workspaces" sidebar both get the same translucent glass capsule as outline rows: it rests on the currently selected session and glides to whichever session or workspace row the pointer is over (stretching along the direction of travel and springing back on arrival); while the pointer is on another row, the selected session shows DSH's own selected shadow again. When the pointer leaves the sidebar the capsule fades and shrinks at its last position, then springs back onto the selected session. While the sidebar is scrolling the capsule holds its on-screen position (it does not follow the list); once the scroll ends it glides to the row under the pointer if there is one, otherwise it stays where it is. DSH's own flat hover/selected background is suppressed on those rows so it doesn't double up with the capsule. When the pointer re-enters the sidebar on a row, the capsule appears directly on that row instead of sliding over from the active one. The global panel list above the workspaces (插件 / 插件市场 / … / 更多) wears the same capsule and is linked with the workspace one: entering the panel fades the workspace capsule where it is and gives the selected session DSH’s own selected shadow back; entering the workspace fades the panel capsule the same way; whichever list you enter, the capsule appears directly on the row under the pointer and stays on the active item after a click, and scrolling the panel follows the same scroll rules as the workspace.
- **DSH workspace liquid-glass effects** — The same glass capsule also covers a few more spots of DSH's own UI: the "More session views" three-dot button (a glass plate while hovered / with its menu open), the items of popup menus / listboxes including composer popups (the "+" command list, the model and permission menus; one glass capsule follows the pointer between them with a spring, then fades out), and the left-hand nav items of the settings dialog (the active item keeps the capsule; hovering another item springs the capsule there and restores DSH's own selected shadow on the active one; leaving the item area behaves like the workspace sidebar). Appearance only — no click logic changes, and a state that turns on and off natively still does. One switch, "DSH workspace liquid-glass effects", in Settings → Scroll Response turns it all on/off; off restores the stock DSH look.
- **Extras on the settings page** — a GitHub Star button at the top-right shows the current star count and lets you star the repo directly; a Diagnostic logs switch at the bottom (off by default) records scroll and session-switch diagnostics when enabled, showing an Export diagnostic logs button at the bottom-left; exporting clears the current capture and starts a fresh one.

**Boundary**: take-over only happens when you were "at the bottom" to begin with; scrolling up through history will never yank you back to the bottom when an answer ends, and a failed turn does not jump — it stays at the natural bottom above the composer. All switches live on the dedicated "Settings → Scroll Response" page.

## DSH interface liquid-glass update (0.8.5 → 0.8.91)

Starting from the scroll widgets, the liquid glass spread over the whole DSH interface: the sidebar and composer surfaces, a capsule for every button, the Start-page guide cards, the settings dialog navigation, popup menus, and the action bar under each message. Later releases refined the material — removing the blue tint, thinning the rim highlight, separating blur from fill opacity, and improving visibility in the light theme — with dark and light palettes tuned independently. Item-by-item details and all screenshots: [DSH interface liquid-glass update](docs/UI-GLASS.en.md).

![Full window: liquid glass on the sidebar, composer and message action bar](docs/ui-glass-window.jpg)

| Where | Effect | Image |
| --- | --- | --- |
| Sidebar / conversation / composer | Three independently tuneable canvases (hue / saturation / lightness / blend strength), following DSH's native dark and light base colours by default, with an adjustable soft texture | [dark](docs/settings-glass-dark.png) · [light](docs/settings-glass-light.png) |
| Buttons (sidebar / composer / title bar / more session views) | Same-size glass capsule on hover; press compress + specular glint + spring rebound; fades on leave | see above (hovered "Select model") |
| Start-page guide cards | One sliding capsule per grid, never covering icons or text; independent per split pane | [image](docs/ui-glass-guide.png) |
| Settings dialog navigation | Sliding nav capsule: follows on hover, springs back when you leave | [image](docs/ui-glass-settings.png) |
| Popup menus / popovers | Menu options, rewind popover options, feedback category chips all get capsules | [image](docs/ui-glass-popover.png) |
| Message action bar | The button row under each message shares one capsule | [image](docs/ui-glass-actionbar.png) |

![Message action bar: the glass capsule over "good answer"](docs/ui-glass-actionbar.png)

## Design tradeoffs

There are already many plugins that claim to make DSH scrolling "smooth". Compared with them, this plugin's Streaming Smooth Follow deliberately stays low-intrusion: **DSH keeps owning `scrollTop`, follow intent and layout; the plugin only layers a visual compositor `transform` cushion on top, without taking over the scroll state machine or message rendering.**

It never intercepts or writes `scrollTop`, never adds bottom padding and never changes element sizes; a wheel, touch, keyboard gesture, outline/arrow jump clears the cushion and hands control back at once. Sidebar toggles, thinking folds and session switches are all left to DSH natively. The tradeoff: a `transform` cushion does not change the real `scrollTop`, so the scrollbar does not move; the cushion cap comes from the existing free gap between the last line and the running bar (max 28px, briefly raised for 320ms after a structural row insertion so it yields smoothly), so it never steals composer space. See [design notes](docs/STREAM-ENGINE-DESIGN.md) · [0.9.16 test report](docs/TEST-REPORT-0.9.16.md).

## Settings

The dedicated "Settings → Scroll Response" page, grouped by effect into six titled cards; changes take effect immediately and persist:

| Settings · Dark | Settings · Light |
| --- | --- |
| ![Settings page in dark theme: six cards grouped by effect and glass previews](docs/settings-glass-dark.png) | ![Settings page in light theme: the same controls with clear layering on white](docs/settings-glass-light.png) |

**1. Scroll & positioning** — how an answer scrolls and lands, plus the streaming tail rhythm

| Setting | Default | Description |
| --- | --- | --- |
| Scroll mode `mode` | Back to start | Back to start (quintic ease back to the chosen start when done, unless interrupted) / Fixed at start (pins the chosen start while streaming; hands back to DSH when you scroll away) / DSH default (never takes over scrolling) |
| Landing point `target` | Answer start | Answer start / This turn's question (auto-adjusted for long questions); used by both Back to start and Fixed at start |
| Streaming smooth follow `smooth` | On | Visual cushion during streaming (Back to start) and hold easing (Fixed at start); off means DSH follows natively during streaming, while Back to start still returns to the start when the turn ends |
| Smooth duration `smoothMs` | 180 ms | 40–600 ms (step 10) with presets "Snappy 80", "Balanced 180", "Soft 340", shown only when Streaming smooth follow is on |

**2. Liquid glass appearance** — glass intensity and lighting of the arrow, outline, capsules and composer

| Setting | Default | Description |
| --- | --- | --- |
| Arrow style `style` | Liquid glass | Liquid glass / Frosted glass / Plain |
| Liquid glass opacity `arrowAlpha` | 30% | 0–100%, further right is more opaque and solid; shown only for Liquid glass |
| Card style `outlineStyle` | Liquid glass | Liquid glass / Frosted glass; shown only when the timeline outline is on |
| Liquid glass opacity `outlineAlpha` | 30% | 0–100%, further right is more opaque; shown only when the outline is on and its style is Liquid glass |
| DSH workspace liquid-glass effects `uiCapsule` | On | Sliding sidebar session / workspace row capsules + settings left-nav capsule + "More session views" button + popup menu / list glass plates + liquid-glass sidebar and composer surfaces; off restores the stock DSH look |
| Capsule opacity `capsuleAlpha` | 55% | 0–100%, further right is more opaque; shown only when DSH workspace liquid-glass effects are on |
| Icon while sending `sendIcon` | Cloud + arrow | What the send button's icon turns into after you press send: the custom cloud + arrow, or the rounded square (DSH's own stop button); shown only when DSH workspace liquid-glass effects are on |
| Blue focus ring on the composer `focusRing` | On | Shows the blue focus ring and glow when the composer is focused; off hides the blue ring (hover highlight and the red error ring still work) |
| Rainbow glow on the composer `focusRainbow` | On | Shows a rotating rainbow rim and a coloured glow around all four sides when the composer is focused; works together with or independently of the blue focus ring |

**3. Timeline outline** — the glass outline card opened by hovering a mark on the right-hand timeline

| Setting | Default | Description |
| --- | --- | --- |
| Timeline outline card `outline` | On | Independent switch, separate from the master switch |
| Card text colour `outlineTextColor` | Auto | Auto / White / Dark; shown only when the outline is on and its style is Liquid glass |
| Outline scroll duration `outlineScrollMs` | 360 ms | 0–1200 ms (step 60), 0 = instant; independent of the arrow scroll duration |
| First-hover delay `outlineHoverDelay` | 400 ms | 0–1500 ms (step 50), 0 = instant; switching between marks is instant once open, and the delay re-arms after leaving the rail |
| Capsule reveal `pillReveal` | On hover | On hover / Automatic; in Automatic mode the capsule opens by itself once the outline is loaded, and collapses back into the arrow before disappearing at the bottom |
| Collapse delay `pillLeaveMs` | 0 ms | 0–1500 ms (step 50), shown only for On hover; how long the capsule lingers after the pointer leaves before collapsing back into the round arrow, 0 = immediately |
| Outline dismissal `outlineClose` | Default | Default / Auto-hide on leave (only for the card opened from the arrow capsule) |
| Auto-hide delay `outlineLeaveMs` | 800 ms | 200–3000 ms (step 100), shown only for Auto-hide on leave |

**4. Arrow animation** — entrance / exit motion and scroll speed of the jump-to-bottom arrow

| Setting | Default | Description |
| --- | --- | --- |
| Appearance animation `anim` | Move & fade | Move & fade (float up and grow) / Fade in place (icon stays put, opacity only) / Instant |
| Move animation duration `moveMs` | 220 ms | 60–1200 ms (step 40), shown only for Move & fade |
| Fade animation duration `fadeMs` | 180 ms | 60–1200 ms (step 40), shown only for Fade in place |
| Arrow scroll duration `returnMs` | 360 ms | 0–1200 ms (step 60), 0 = instant |

**5. Background colours** — customise the main conversation canvas per theme

| Setting | Default | Description |
| --- | --- | --- |
| Dark theme background `bgDark` | Follow DSH | Colour swatch + hex input + Reset to follow DSH; applies immediately |
| Light theme background `bgLight` | Follow DSH | Same, stored separately for light theme |

**6. Diagnostics** — record scroll / session-switch / restore events when investigating a problem

| Setting | Default | Description |
| --- | --- | --- |
| Diagnostic logs `diag` | Off | Shows an Export diagnostic logs button at the bottom-left; exporting clears the current capture and starts a fresh one |

Settings are stored in `localStorage` under `dsh-scroll-response.config`, with missing fields auto-filled by defaults; the UI follows DSH's display language (中文 / English).

Paired sliders in the settings page appear only for the matching choice: Liquid glass (arrow) reveals the arrow's Liquid glass opacity; Liquid glass (card) reveals the outline's Liquid glass opacity; Move & fade shows just the move duration, Fade in place shows just the fade duration; On hover reveals Collapse delay; Auto-hide on leave reveals Auto-hide delay.

## Timeline outline card

The turn's question on top, the answer's section headings below — click any row to glide there.

![Timeline outline card in dark theme: the question on top, H2/H3 heading rows below, the hovered row on a glass capsule](docs/outline-dark.jpg)

Equally readable in light theme:

![Timeline outline card in light theme: the question on top, H2/H3 heading rows below, the hovered row on a glass capsule](docs/outline-light.png)

### Where the leading marks come from

The small mark in front of each row is **one of three, mutually exclusive**, decided by that turn's answer body:

| Mark | When it appears |
| --- | --- |
| `H2` / `H3` … | The answer **contains Markdown headings**. The mark is the heading level (`H` + level number), not a sequence number. |
| `·` dot | The answer **has no headings at all**, so it falls back to paragraph openings — the first line of each paragraph, at most 12. |
| No mark | The top row is **your question for that turn**; it never carries a prefix. |

Because "if there are headings, list only headings and never mix in paragraphs", a single card is either all `H2`-style marks or all dots — the difference is between turns, not within one card. If the heading text itself contains "1." or "①", that is the answer's own Markdown; the plugin only adds `H` + the level number. Older unloaded turns show the timeline's preview text (with a dot); clicking pages that history in first, then jumps.

### Outline on the arrow button

With the Timeline outline card switch on, the bottom-right jump arrow becomes a capsule: hovering expands a three-bar button, and clicking it opens a **pinned outline popover above the arrow** (this turn's question + the answer's headings; click a row to glide there).

- The default Capsule reveal is On hover: the arrow widens left into a capsule and reveals the three-bar outline button; after the pointer leaves, the capsule lingers for the Collapse delay before collapsing back into the round arrow (0 ms by default = immediately). Or pick Automatic: the capsule opens by itself once the outline is loaded, no hover needed.
- Outline dismissal can be Auto-hide on leave: the card closes once the pointer has been away from it for the Auto-hide delay; while the pointer is on the card it stays open.
- The popover stays put: scrolling the conversation keeps it open and swaps its rows for whichever turn is at the top of the viewport (scroll-spy).
- Click the three-bar button again, press `Esc`, or click outside to close; after `Esc` focus returns to the three-bar button, so `Enter` / Space reopens it.
- Clicking the arrow itself still jumps to the bottom.
- When you reach the bottom and the arrow is about to vanish: an expanded capsule first collapses left→right back into the round arrow (its right edge stays put), then fades out.
- The popover is capped at 70% of the viewport height and scrolls inside when the list is longer.

**Arrow materials**: frosted glass is even, soft and understated; liquid glass genuinely refracts the content behind it, with a thin rim highlight, brighter on top, and a faint chromatic fringe along the bevelled edge — with no blue tint. One button recolours itself per theme — the higher the opacity, the deeper it goes in dark theme and the whiter in light theme.

| Dark | Light |
| --- | --- |
| ![](docs/arrow-glass-dark.png) | ![](docs/arrow-glass-light.png) |

For illustrated details see [Chinese detail](docs/DETAIL.zh.md) / [English detail](docs/DETAIL.md).

## Known limitations / Compatibility

- Requires DSH ≥ 0.2.0-rc.2; depends on the chat view's `data-chat-*` DOM contract, which will break if DSH renames those attributes in an upgrade (the arrow matches by class-name substring, so it is more resilient).
- Liquid glass has a high `backdrop-filter` cost on some machines and may look blurred or drop frames: switch to "Frosted glass" or "Plain".
- If text is hard to read on the lens: set the card's "Text colour" to white or dark; the plugin adds a text shadow automatically to keep contrast.
- Session-switch re-landing is entirely DSH's own restore; the plugin does not write scroll position during a session switch.
- "Streaming smooth follow" layers a visual cushion in Back to start mode and softens the hold easing in Fixed at start; DSH default never takes over. When installed alongside similar smooth-scroll plugins they may both animate the page during streaming, so choose one.
- Respects `prefers-reduced-motion`: animations turn off automatically when the system's reduce-motion setting is on.
