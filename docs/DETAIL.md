![The timeline outline card: the turn's question on top, the answer's section headings listed below it by H2/H3 level and clickable to jump; the liquid-glass one-click jump-to-bottom arrow sits at bottom right](preview.jpg)

# Scroll response

No more chasing the tail. When a turn finishes, the transcript glides back so that answer's first line sits at the top of the viewport — read from the start instead of scrolling up a screen.

## Three scroll modes

- **Back to start**: if you were already at the bottom waiting, the finished answer glides back to its first paragraph.
- **Fixed at start**: during streaming the answer's start is pinned to the top; the arrow appears only when content overflows. Click it to glide to the bottom, and if streaming is still running, control is handed back to DSH to keep following.
- **Off**: the plugin leaves scrolling untouched, so the answer area follows DSH's own rules; the jump-to-bottom arrow, outline and other features keep working.

The landing spot can be the answer start or the current question; long questions auto-adjust so the question's end and the answer's start are both visible. Failed turns (out of credits, interrupted, etc.) are left untouched.

## Switching away and back

On return, the plugin remembers the reading position you left (whether after an answer landing, while streaming, or where you manually scrolled or jumped via the outline) and records it relative to an anchor row. If that history row is not mounted yet on return (DSH's virtualized paging), it hides the not-yet-ready content and automatically clicks DSH's "Load earlier" control until the anchor row is mounted, then lands back at the exact position — avoiding a wrong jump to the conversation tail. After returning, any wheel or touch gesture makes the plugin abandon that landing immediately and hand the session back to you; later switches will not pull it back again. In Off mode all scrolling is handed back to DSH.

## A breathing arrow

The jump-to-bottom button and the timeline card become a macOS-27-style liquid-glass lens: an SVG `feDisplacementMap` builds a rounded-rect displacement field sized to the element, so the rim genuinely bends the content behind it — real refraction, not just blur — on top of boosted saturation and a Fresnel rim that is brighter on the top/left flanks. The filter order is blur first, displacement second: written the other way round the displacement hits a sharp backdrop and the following blur smears the bend away, leaving plain frost. There is also a sheen that sweeps across on hover, a glow that blooms from the cursor on press, and a two-colour focus ring. The entrance can be rise-and-fade or fade-in-place, each with its own duration slider along with the glide duration.

| Dark | Light |
| --- | --- |
| ![](arrow-glass-dark.png) | ![](arrow-glass-light.png) |

## Timeline outline card

A separate switch. Turn it on and hovering one of the right-hand timeline's turn marks pops up a card: the **top** is the question you sent that turn (clamped to two lines, ending in `...`); **below** are the answer's section headings (H1–H6, indented by level), falling back to paragraph openings when there are no headings — single line, ending in `...`. The question and every entry are clickable and glide to their position with an adjustable speed (the "outline glide duration" slider, 0–1200ms, leftmost = instant). Keep the cursor on the card to click several in a row; it fades out when you move away.

**First-hover delay** (new in 0.7.4, enhanced in 0.7.7): when sliding in from the session list, the pointer must rest on the first mark for the duration set by the "first-hover delay" slider (400ms by default, 0–1500ms, 0 = instant) before the card opens, so merely passing over doesn't trigger it — sliding away during the wait cancels the open. Once the card is open, moving to another mark requires resting on the target mark for 180ms before switching (so moving diagonally doesn't accidentally trigger adjacent turn marks); leaving the rail and the card entirely for 600ms re-arms the delay, so the next visit waits again. Hovering an older unloaded turn silently preloads its full outline via DSH; clicking loads that page of history first, then jumps.

**Outline on the arrow button**: with the Timeline outline card switch on, hovering the bottom-right jump arrow widens it into a capsule that reveals a three-bar button; clicking it opens a **pinned outline popover above the arrow** (this turn's question + the answer's headings, click any row to glide there). The popover stays open while you scroll the conversation and swaps its rows for whichever turn is at the top of the viewport (scroll-spy); click the three-bar button again, press `Esc`, or click outside to close — after `Esc` focus returns to the three-bar button. Clicking the arrow itself still jumps to the bottom. If the arrow vanishes while the capsule is expanded (scrolling to the bottom), the capsule first collapses left→right back into the round arrow with its right edge pinned, then fades out. The popover is capped at 70% of the viewport height and scrolls inside when the list is longer.

**Capsule reveal** (new in 0.7.9): the default On hover widens the arrow into a capsule and reveals the three-bar button on hover; after the pointer leaves, the capsule lingers for the Collapse delay (0–1500 ms, default 0 = immediately) before collapsing back into the round arrow. Automatic instead opens the capsule by itself once the outline is loaded — no hover needed — and at the bottom it collapses into the arrow first, then disappears with the configured appearance animation.

**Outline dismissal** (new in 0.7.9): the default keeps the card until `Esc` or a click outside; Auto-hide on leave closes it once the pointer has been away for the Auto-hide delay (200–3000 ms, default 800 ms), and coming back to the card cancels the close. Only the card opened from the arrow capsule is affected.

**Open/close motion** (reworked in 0.7.12): the card pops out of its anchor — the hovered rail mark's centre for the timeline card, or the centre of the 34 px arrow the capsule collapses back to for the arrow card. It starts as a tiny dot (scale 0.05), opens as a round disc (scale 0.32 while the radius is still 50%), then morphs its corners back to the card's 14 px radius as it springs to full size (0.42 s, a small 1.012 overshoot before settling). The whole move is one continuous curve: scale and radius are sampled every 4% into 27 linear keyframes, so the easing does not restart (and momentarily stop) at each keyframe. Dismissing it plays the same path in reverse (0.4 s): the card shrinks (scale 1 → 0.32, radius 14 px → 50%), is a round dot as it nears the anchor, then keeps shrinking into the button/mark and fades (scale → 0.03). Rows still rise in sequence at 14 ms intervals (up to 8 rows). Mark switches keep the 0.18 s soft swap, scroll-spy rebuilds stay instant, and Reduce Motion disables all of it (the card just appears/disappears).

**Settings appear by choice**: Move & fade shows only the move duration and Fade in place only the fade duration; On hover reveals Collapse delay; Auto-hide on leave reveals Auto-hide delay.

## Extras on the settings page

- The **Star** button at the top-right of the settings page shows the GitHub star count and opens the repository; you can star it directly.
- The **Diagnostic logs** switch at the bottom is off by default. When enabled, it records diagnostic events for scrolling, session switching and position restoring, and shows an **Export diagnostic logs** button at the bottom-left. Exporting downloads `dsh-scroll-diag.txt`, clears the current capture and starts a fresh one for the next investigation.

![Timeline outline card in dark theme](outline-dark.png)

![Timeline outline card in light theme](outline-light.png)

### The leading mark on each row

The mark is **one of three, mutually exclusive**, decided by that turn's answer body:

- **`H2` / `H3` …**: the answer contains Markdown headings. The mark is the heading level (`H` + level number), not a sequence number; indentation grows with the level.
- **`·` dot**: the answer has no headings at all, so it falls back to paragraph openings (`p` / `li` / a direct child `div` of the response), at most 12.
- **No mark**: the top row is your question for that turn; it never carries a prefix.

The decision is made in `headingsForTurn()` / `answerEntries()`: if there are headings, **only** headings are returned (`if (headings.length) return headings;`), never mixed with paragraphs — so a single card is either all `H` marks or all dots, and the difference only appears between turns. If the heading text itself contains "1." or "①", that is the answer's own Markdown; the plugin only adds `H` + the level number. Older unloaded turns show the timeline preview text (with a dot).

**Older turns are no longer blank**: DSH only mounts turns inside the loaded history window, so hovering an older one used to show an empty card. It now reads that turn's question/answer preview from the rail mark and shows it; clicking an entry first makes DSH page that history in, then glides to the position.

The card can be frosted or liquid glass (the same macOS-27-style optics as the arrow). If the liquid-glass lens is hard to read, set "text colour" to light or dark (auto follows the theme by default) — the plugin adds an all-direction text halo so it stays legible at any opacity, and selected text keeps a matching halo and highlight. An opacity slider is there too. Switching it off fully restores DSH's native timeline tooltip.

All settings live in the standalone Settings → Scroll response page; turning the switches off restores DSH's default behaviour.
