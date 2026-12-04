# Recipe: Bento Showcase (`bento-showcase`)

The product's features as a grid of live tiles. Default: 20 s, landscape, polished tone, a library track, no
voiceover. Made for Product Hunt, LinkedIn, X and a homepage. Tiles of the real UI snap into a grid on the beat, three
of them in turn grow to fill the frame and show their feature working, the camera pulls back to the whole grid alive,
then the logo and address.

Read [../look.md](../look.md) first: its stage, type, motion and end rules hold here.

## Before you build

- **Captures** (`.hyped/capture.mjs`): the home page and the pages that show three features working (follow the
  site's links: the app, a feature page, pricing, docs), at `desktop`, `--scale 2`; the phone layout too
  (`--viewport mobile`) if the product has a mobile view; `--type "<text>"` on a page with a main field.
- **Tiles**: 6-8 crops from those captures with `page.json`'s boxes, each one element or section whole (a chart, a
  list, a card, the main field, a toggle group), cropped on its own edges. Plus one number tile: a real figure from the
  site, copied exactly, in large type on the brand's colour. No icon-and-caption cards, no invented UI.
- **The three features**: the brief's "Must show" items first, else the three the site leads with; each has a tile
  that can show it working (a typing mark, a click, a number rising, a toggle, a list filling).
- **Copy**: the hook (at most 6 words), three labels of 2-4 words, the end's one line, the address.
- **The beats**: from the track's cue file.

## The grid

One HTML page, each frame a pure function of `t`.

- **Layout**: a bento grid filling about 88% of the frame: 6-8 tiles of different sizes (one large tile about a
  third of the grid, two or three tall or wide ones, the rest small), gaps of 14-20 px, every tile's corners 16-22 px.
  The large tile holds the hook line on a backing, over the product's best crop.
- **Tiles as surfaces**: each a crop of real UI on a slightly lifted surface (1 px light rim at 10-14%, a soft shadow),
  the number tile in the brand's accent. Light UIs stay light; the stage around the grid is the look's dark.
- **Alive**: every visible tile has a small motion of its own (a slow pan inside its crop, a cursor blinking in a
  field, a value ticking): nothing in the grid is a still picture for more than 1.5 s.

## Beat sheet at 20 s

| Beat | Time | What it must do |
|---|---|---|
| Grid | 0-3 | Tiles snap in on the beats; the hook line in the large tile |
| Tiles | 3-15 | Three tiles in turn grow to fill the frame, show their feature working, labelled, then settle back |
| All of it | 15-17 | The camera pulls back to the whole grid, every tile alive |
| CTA | 17-20 | The grid recedes; logo, one line, the address |

### Grid (0-3 s)
- The large tile is in at frame 1 with its real UI; the others snap in two or three per beat (scale from 92% and a
  short rise, 0.25 s, easing out), in an order that sweeps across the grid. The hook arrives word by word (look.md) and
  is complete by 2.2 s.
- Sound: a soft tick (`ui/` or `interface/`, light) on each beat's snap, quiet.

### Tiles (3-15 s)
- Three features, about 4 s each. On a strong beat, the feature's tile grows (0.5-0.6 s, eased) to fill at least 75%
  of the frame's width while the others dim and blur behind it; inside it, the feature works through
  `.hyped/camera.js` on its capture (`frame: "none"`): the typing mark, a cursor click with a ring, the number counting
  up to the site's exact figure. The label (2-4 words) sits in clear space beside or above the tile, never over its UI.
- After about 3.2 s the tile shrinks back into its place on a beat, and the next one grows.
- Sound: a whoosh on each grow (`synth/swoosh.ogg`), clicks and keys with the actions, a soft `synth/ding.ogg` when a
  result lands.

### All of it (15-17 s)
- The camera pulls back so the whole grid fits with margin, every tile moving in its own small way; one light sweep
  crosses the grid. This is the "look how much it does" moment: no words except, at most, a 2-4 word line.

### CTA (17-20 s)
- The grid recedes (scales down and darkens behind) while the logo lands with look.md's settle, then the one line and
  the address. Settled by 17.5 s and held; the music fades over the last 1.5 s.

## Other lengths and formats

| Length | Shape |
|---|---|
| 15 s | Grid 0-2.5 · two tiles 2.5-11 · All of it 11-12.5 · CTA 12.5-15 |
| 30 s | Grid 0-3 · four tiles 3-23 · All of it 23-26 · CTA 26-30 |

- **Square**: 5-6 tiles, the grid nearly square. **Vertical**: a tall grid of 5-6 tiles, phone crops leading; each
  tile grows to the full width.

## Common failures

| Failure | Fix |
|---|---|
| Icon-and-caption cards, like a features section | Every tile a crop of the real UI, or a real number |
| A grid of identical squares | Different sizes: one large, some tall or wide, the rest small |
| A still grid: a picture of tiles | Each tile has its own small motion; nothing still past 1.5 s |
| The grown tile shows a static crop | The feature works in it: typing, a click, a count |
| Labels typed over the tile's UI | Labels in clear space beside or above the tile |
| Tiles cropped through the middle of text | Crop each element whole, on its own edges |

## Done when
- [ ] Real UI is on screen at frame 1 and the hook is complete by 2.2 s.
- [ ] Every tile is a real crop (or a real number copied exactly); 6-8 tiles of varied sizes.
- [ ] Each of the three features grows to at least 75% of the frame's width and shows an action and its result.
- [ ] Snaps, grows and landings sit on beats; the address is settled by 17.5 s (at 20 s) and held.
