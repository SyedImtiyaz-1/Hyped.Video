# Recipe: Browser Launch (`browser-launch`)

The web address is the story. Default: 15 s, landscape (or square), polished tone, a library track, no voiceover. Made
for X, Product Hunt and LinkedIn. A clean browser window; the address typed with one small typo that gets fixed; Enter,
and the real site loads; the camera moves into it while the logo and tagline land on the beat; the address, big.

Read [../look.md](../look.md) first: its stage, type, motion and end rules hold here.

## Before you build

- **Captures** (`.hyped/capture.mjs`): the home page at `desktop` (`--scale 2`), and the page again with
  `--wait 2500` if it animates in. The page is what loads in the window.
- **The address**: the bare domain as people type it (`tillbird.app`), from the site's own URL.
- **The typo**: one letter in the name swapped or wrong, the kind a fast typist makes (`tillbrid.app`,
  `tilbird.app`), never in the ending (`.app`, `.com`) and never a word that reads as rude or as another brand.
- **The tagline**: the site's own line in two or three short beats (`Invoices. Sent. Paid.`), at most 7 words in all;
  if the site has none that short, the shortest true line it has, split at its natural pauses.
- **The logo**: the site's own file (header logo SVG, `apple-touch-icon`, the manifest's icons); never redrawn.
- **The beats**: from the track's cue file, the beat times and strong cues for the length.

## The browser window

Drawn in HTML, in a plain style of our own: a rounded window (radius 14-18 px) on the look's dark stage, a slim top
bar with three small neutral dots, one address field with a lock glyph, and nothing else. No real browser's look,
logo, tabs, bookmarks or menus. Light window chrome on a dark stage, or dark chrome for a dark site. The window fills
about 82% of the frame's width at first, with the look's soft shadow.

## Beat sheet at 15 s

| Beat | Time | What it must do |
|---|---|---|
| Typing | 0-4 | The address typed with the typo; the real site waits, blurred, in the window |
| Fix | 4-7 | Backspace, the right letter, Enter; the real site loads sharp |
| Reveal | 7-12 | The camera moves into the site; logo, then the tagline beats, one per beat |
| Go | 12-15 | The address, big, settled and held |

### Typing (0-4 s)
- **Screen**: the window from frame 1, the caret blinking in the address field from 0.2 s. The page area shows the
  real capture blurred (14-20 px) and dimmed to about 40%: the product is there from the first frame, just not sharp.
- **Typing**: one character every 70-120 ms with small human variation, a brief pause before the typo, the typo, then
  two more characters before the typist notices (so the mistake is seen). The last typed character lands near 3.3 s.
- **Camera**: a slow push toward the address field (2-4% over the beat). The field's text is large: the address at
  least the format's label size scaled up by the push, readable on a phone.
- **Sound**: soft key clicks on each character (`keyboard/`), a little quieter on repeats.

### Fix (4-7 s)
- **Fix**: on a beat the caret steps back over the extra characters (backspaces, about 60 ms each), the wrong letter
  goes, the right one is typed, the rest retyped quickly; a short "Enter" press on the next strong beat.
- **Load**: a thin loading line in the brand's accent runs across the top of the page area (0.5-0.8 s), the blur
  clears from 18 px to 0 and the page brightens to full, as one smooth move ending on a beat.
- **Sound**: the backspace clicks, then a soft `synth/ding.ogg` or light impact as the page lands.

### Reveal (7-12 s)
- **Camera**: `.hyped/camera.js` over the real capture inside the window (`frame: "none"` inside your own window
  element): a move from the whole page into its hero or its main product shot, then a slow drift.
- **Logo**: lands on the first strong beat after the page is sharp, over the page on a soft dark (or light) backing,
  with look.md's small settle.
- **Tagline**: its beats arrive one per beat under the logo, in the look's display type; settled for at least 0.3 s a
  word plus 0.5 s before the Go.

### Go (12-15 s)
- **Screen**: the window shrinks back and fades; the address in large type centred (the brand's accent on the name
  part), the logo small above it. Settled by 12.4 s and held to the end. The music fades over the last 1.5 s.

## Other lengths and formats

| Length | Shape |
|---|---|
| 20 s | Typing 0-4.5 · Fix 4.5-8 · Reveal 8-16 (one more move to a second section, with its own line) · Go 16-20 |

- **Square**: the window about 88% of the width, the address field larger; the tagline in two balanced lines.

## Common failures

| Failure | Fix |
|---|---|
| A copy of Chrome's or Safari's window | Our own plain window: three dots, one field, nothing else |
| The typo is invisible (fixed before it's seen) | Two more characters after the typo, then a beat's pause, then the fix |
| An empty white page while typing | The real page blurred behind from the first frame |
| Address too small to read on a phone | Large field text and the push toward it |
| A rude or brand-like typo | Swap two letters of the name, or drop one |
| Typing at a robotic, even speed | 70-120 ms with variation, a pause before the typo |

## Done when
- [ ] The real site is visible (blurred) from frame 1, and sharp by 6.5 s.
- [ ] The typo is seen for at least 0.4 s before the fix begins, and it's in the name, not the ending.
- [ ] The window is our own plain design; no real browser's look or logo.
- [ ] Logo and tagline beats land on beats; the address is settled by 12.4 s (at 15 s) and held.
