# Recipe: Kinetic Type (`kinetic-type`)

Type is the picture. Default: 15 s, vertical (any format works), cinematic tone, a library track, no voiceover. Made
for Reels, Shorts, TikTok, X and LinkedIn, where it plays muted. Huge words turn into place in 3D on the beat, the real
product shows through the letters, three short lines say what it is, then the name builds and the address holds.

Read [../look.md](../look.md) first. Here the type is bigger than look.md's minimum (the hero words fill the frame's
width), and words turn in 3D rather than only rising; everything else holds.

## Before you build

- **Copy** (from the site's own words; the skill's banned list applies):
  - the hook: the promise in 2-4 words (`Invoices chase themselves.`);
  - three lines of 2-5 words: what it does, who it's for, one real proof (a number or detail copied exactly);
  - the product's name, and the address as people type it.
- **Captures**: the home page and one page of the product working, at `desktop` (`--scale 2`). They fill the
  letters and give the one full-frame flash.
- **Brand**: its colours (background, text, accent) and display face from the site (download the font files); the
  look's serif only when the brand has no display face.
- **The beats**: from the track's cue file; each word gets a beat, the big landings get strong cues.

## Building the type

One HTML page, each frame a pure function of `t`, with a stage using `perspective: 1200px` and
`transform-style: preserve-3d`.

- **Words as objects**: each word its own element, placed in 3D. Entrances: a word turns in from 70-90° on X or Y to
  0°, or flies in from far `translateZ` with a blur that clears, over 0.3-0.45 s, easing out; a tiny overshoot
  (1-2°) and settle. Vary the entrance between lines; keep one style within a line.
- **Scale**: the hook's words fill 80-92% of the frame's width, one or two words a line, tight leading (0.85-0.95).
  The three lines are smaller but still the format's headline size or bigger.
- **The product inside the letters**: in the hook, the biggest word is filled with the real capture (a CSS
  `background-clip: text` or an SVG mask), the capture drifting slowly inside it. Readable as a product by 1.5 s.
- **Colour**: the brand's background (or the look's dark stage), words in the brand's text colour, one accent word a
  line in the brand's accent.
- **Camera**: a camera transform on the whole stage: between lines it travels (a pan, a dolly through the last
  word's counter, a 90° roll of the plane), 0.4-0.6 s, eased, starting on a beat. At most one roll per video.
- **Exits**: words leave by the camera moving past them, or by a fast turn away; never a fade on every word.

## Beat sheet at 15 s

| Beat | Time | What it must do |
|---|---|---|
| Hook | 0-3 | The promise in huge words, each on a beat; the real UI inside the biggest word |
| Lines | 3-9 | Three lines, one camera move each; every word on a beat |
| Name | 9-12 | The name builds in its colours; the logo locks in |
| CTA | 12-15 | The address, settled and held |

### Hook (0-3 s)
- The first word is turning in at frame 1; the hook is complete by 2 s and holds to the end of the beat.
- On a strong beat near 2.4 s, one full-frame flash of the real product (0.25-0.4 s, the capture at full strength,
  then back to type), so nobody doubts it's a real product.
- Sound: a soft hit (`impact/`, light) on the first word, the track carrying the rest.

### Lines (3-9 s)
- Three lines, about 2 s each. Each enters with the camera's move, its words landing one per beat, settled for at
  least 0.3 s a word plus 0.5 s. The proof line keeps the site's figure exactly as written (`12,000+`).
- Between lines, the camera move is the cut: no dissolves.
- Sound: a whoosh (`synth/whoosh.ogg`) on the first and last moves only.

### Name (9-12 s)
- The name builds letter by letter (each letter turning in, 40-60 ms apart) or snaps in from scattered letters, in
  the brand's colours, large; the logo file locks in beside or above it on the strongest beat with look.md's settle.
- Sound: `synth/riser.ogg` ending on the lock-in, and one soft impact on it.

### CTA (12-15 s)
- The address under the name, large, the name part in the accent. Settled by 12.4 s, held, the music fading over
  the last 1.5 s.

## Other lengths and formats

| Length | Shape |
|---|---|
| 10 s | Hook 0-2.5 · two lines 2.5-6.5 · Name 6.5-8.5 · CTA 8.5-10 |
| 30 s | Hook 0-3 · five lines 3-20 (two more features, a second proof) with one mid-video roll · Name 20-25 · CTA 25-30 |

- **Landscape**: two to three words a line for the hook, the camera's travel sideways rather than down.
- **Square**: the hook in two or three stacked lines; moves shorter.

## Common failures

| Failure | Fix |
|---|---|
| Words fading in one after another, flat: a lyric video | 3D turns and fly-ins, a camera that travels between lines |
| Type too small to be the picture | The hook fills 80-92% of the width; lines at headline size or bigger |
| No sign of the real product | The UI inside the hook's biggest word, and the one full-frame flash |
| Words between beats, or all at once | One word a beat; a line's words never arrive together |
| A different entrance on every word | One entrance style a line; vary between lines |
| Spinning type that's hard to read | Words settle flat to the camera and hold before anything moves again |

## Done when
- [ ] The first word is moving at frame 1; the hook is complete by 2 s; the real UI shows in it by 1.5 s.
- [ ] Every word lands on a beat and is settled long enough to read.
- [ ] The proof is copied exactly from the site.
- [ ] The name and logo are the brand's own; the address is settled by 12.4 s (at 15 s) and held.
