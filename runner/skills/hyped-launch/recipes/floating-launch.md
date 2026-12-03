# Recipe: Floating Launch (`floating-launch`)

Motion graphics made from the product's own screens. Default: 20 s, landscape, cinematic tone, a library music track,
no voiceover. Made for Product Hunt, X, LinkedIn and a homepage hero, where it often plays muted, so the words carry it.

The product's real pages, captured, become lit panels floating in a dark 3D space. The camera drifts and glides
through them while big words land on the beat, one screen comes flat to show the product working, then everything
gathers into a large logo reveal and the web address. It explains the product like any launch video (what it is,
proof it works, where to get it); the 3D is how it looks, not a reason to hide what it does.

Read [../look.md](../look.md) first: its stage, type, motion and end rules hold here, with one exception. In the Float
and Fly-through beats, screens tilt well past "a few degrees" (that's this recipe's look); everywhere else, including
the Hero screen, follow look.md.

## Before you build

- **Captures** (`.hyped/capture.mjs`): the home page at `desktop`, two or three inner pages that show the product
  itself (the app, a dashboard, pricing, docs, a feature page; follow the site's own links), and the home page at
  `--viewport mobile`. Six to eight panels in all. Prefer pages that show the product's UI over marketing sections.
- **Panels**: crop each capture to its most telling part with `page.json`'s boxes (a section, a card, the app's main
  view), at a landscape ratio between 16:10 and 4:3 for desktop and the phone's own ratio for mobile. Never a whole
  long page squeezed small. Each panel is a real crop of a real capture; nothing is drawn or rebuilt.
- **The hero screen**: the one page where the product visibly does its job (typing into its main field, a click that
  produces a result). Capture it with `--type "<text>"` if it has a main field.
- **The logo**: the site's own logo file (an SVG or the largest PNG it serves: the header's logo, `apple-touch-icon`,
  the manifest's icons), never redrawn or recoloured. If it only has a tiny favicon, the reveal is the product's name
  in the display face, with the favicon small beside it.
- **The beats**: read the picked track's cue file. List the beat times and the strong cues (each bar's first beat)
  for the video's length; every word, landing and cut below is placed on one of them.
- **Copy**: the hook line (at most 6 words), three labels of 2-3 words (each the feature's own name or a verb phrase
  from the site), the reveal's one line, and the call to action. Banned words from the skill still apply.
- **Crop edges**: start and end each crop on a section's or element's own edge (`page.json`'s boxes), with a little of
  its padding. A line of text sliced through at a panel's edge (half a heading showing) looks broken: move the crop.

## Building the space

One HTML page for the Float, Fly-through and Reveal beats (a single continuous camera reads better than cuts), a
separate one for the Hero screen, and the end card; each frame a pure function of `t`.

- **World**: a stage element with `perspective: 1600px` (1300-1900) and `transform-style: preserve-3d`; inside it a
  world element the camera moves; inside that, the panels, each placed with `translate3d(x, y, z) rotateX() rotateY()`.
- **Layout**: panels spread across a field about 1.6 frame-widths wide and 1.4 tall, at depths from about −1400 to
  +200 px, none overlapping another's face by more than a quarter. Tilt each by 8-24° on Y and 3-10° on X, alternating
  direction, so the field reads as a loose arc facing the viewer, not a grid. Phone panels sit among the desktop ones.
- **Fill the frame**: in every frame of the Float and Fly-through, panels cover at least 70% of the frame, spread over
  all four quarters (the lower half too, not only a band across the top), with the nearest panel at least 45% of the
  frame's width. Empty black areas larger than a quarter of the frame read as a mistake, not as space. Centre the
  field on the frame's middle (not a band along the top with the words given the empty half below): the words sit
  over the panels on their backing. Check this in the stills at 0.5 s, 2 s, 4.5 s and 6.5 s.
- **Panels as lit objects**: corner radius 14-18 px (phones 28-36 px), a 1 px light rim at about 12% white, a long
  soft shadow below and behind, and a faint glass sheen (a diagonal white gradient at 4-7% opacity). Never a device
  frame or a browser bar: the panel is the screen itself.
- **Depth of field**: blur and dim by distance from the focus plane: 0 at the panel in focus, up to 6 px and 40%
  darker for the farthest. The panel in focus is shown at full brightness (a dark UI stays as bright as it is on the
  site, never dimmed further), and the scene's average brightness stays close to the site's own, not a murky version. Compute both from each panel's distance to the camera every frame, so focus moves with it.
- **Atmosphere**: the look's dark stage, accent glow and grain; add a faint haze between the layers (a dark gradient
  plane at middle depth, 10-20% opacity). No particles or sparks unless they come from the brand.
- **Camera**: move the world, not the panels: a transform on the world element (`translateZ` for the glide,
  `rotateY`/`rotateX` of at most 6° for the drift), eased with smooth curves (cubic in-out between waypoints).
  Nothing turns faster than 25° a second, and the camera never stops dead: between moves it keeps a slow drift.
- **Panels idle**: each floats on its own slow loop (2-6 px up and down, 0.5-1.5° sway, periods of 4-7 s, different
  phases), so the space is alive even when the camera holds.

## Beat sheet at 20 s

| Beat | Time | What it must do |
|---|---|---|
| Float | 0-3 | The field of real screens in depth, the camera drifting in; the hook line word by word on the beats |
| Fly-through | 3-8 | The camera glides past panels; on strong beats one comes into focus with a short label |
| Hero screen | 8-13 | One screen flat and large: the product working, a click or typing, then the result |
| Reveal | 13-16 | The panels pull back and gather; the logo lands big on the strongest beat |
| CTA | 16-20 | Logo, name, one line, the web address; settled and held |

### Float (0-3 s)
- **Screen**: the whole field visible, the camera pushing slowly forward (a glide of about 150-250 px in z). A real
  screen is clearly readable as a product by 0.5 s: one panel near the focus plane, sharp.
- **Copy**: the hook line in the look's display type, over the field's calmer side or the centre, with a soft dark
  backing (a blurred, darkened radial behind the words) so it reads over screens. Each word lands on a beat (rise and
  blur clear, as look.md says); the accent word last. Fully in by 2.2 s, settled for the rest of the beat: with a
  slow track, land words on half-beats rather than run late. Lay the line out at its final size before it animates,
  on one line where it fits and otherwise two balanced lines; never a short word ("to", "a") alone on a line.

### Fly-through (3-8 s)
- **Camera**: glides deeper through the field, passing close beside nearer panels (they slide off the frame's edge
  with motion blur: a 4-10 px blur along the motion while they move fast).
- **Focus**: on each of two or three strong beats, the camera settles on one panel for about 1.2-1.8 s: that panel
  turns a few degrees toward the viewer, sharpens and brightens, the others blur and dim. Each shows a different
  feature, the three labels' order.
- **Labels**: 2-3 words beside the panel in focus (sans, the format's label size or larger; the feature's name in the
  display face is fine too), arriving on the same beat and leaving before the next.
- **Sound**: a soft whoosh under the biggest glide (`synth/whoosh.ogg`, or `synth/swoosh.ogg`), quiet.

### Hero screen (8-13 s)
- **In**: on a strong beat, the hero panel swings flat to the camera (its rotation easing to 0 over 0.5-0.7 s) and
  scales to fill at least 75% of the frame's width; the rest of the field falls back into blur. Cut to the Hero screen page on the
  frame where it lands, matching its position exactly, so the join is invisible.
- **Screen**: the captured page on `.hyped/camera.js` without a frame (`frame: "none"`): the typing mark on the main
  field or a cursor click on the main button, then the result appearing. Rings and cursor pinned to real elements.
- **Copy**: one short line naming what just happened (at most 5 words), in clear space above or beside the screen,
  never over its rows, fields or text; if there's no clear space, shrink the screen a little to make some.
- **Motion**: the camera's slow push-in, as look.md says; nothing is still for more than 1.5 s.

### Reveal (13-16 s)
- **Out of the hero**: the hero screen shrinks back into the field (the reverse of its entrance) on a beat.
- **Gather**: the camera pulls back fast (ease-in, then a soft stop) while the panels drift toward the centre and
  further back, darkening, until they're a loose halo behind the frame's middle. The gather is short (0.8-1.2 s) and
  the logo lands as it ends. In every frame of the Reveal, either the gathered panels cover at least 40% of the frame
  or the logo is already arriving: the logo starts in while the panels are still converging, never after a lone
  small panel has sat in a dark frame.
- **The logo**: lands on the strongest beat in this stretch, large (about 22-30% of the frame's height for a mark,
  the format's headline size or bigger for a wordmark): from about 115% scale and 8 px blur to 100% and sharp over
  0.45 s, with look.md's small settle. One light sweep crosses it 0.2 s after it lands, and the accent glow blooms
  behind it and fades back. The product's name settles under a mark-only logo 0.3 s later. Behind the logo and name
  the gathered panels are dimmed to at most 35% brightness and blurred, so light UIs never sit right behind light
  type.
- **Sound**: `synth/riser.ogg` (1.3 s) ending exactly on the landing, and one soft impact on it (a light or medium
  file from `impact/`; check `sfx-analysis.md` for the soft ones).

### CTA (16-20 s)
- **Screen**: the logo moves up a little; under it one line (the site's own, at most 6 words) and the web address,
  large, written the way people type it. The halo of panels fades out, or stays so faint and blurred that no edge
  of a panel shows beside the logo, the name or the address: nothing but those three sits in the middle of the frame.
- **Hold**: settled by 16.5 s and held to the end; the music fades over the last 1.5 s, as look.md says.

## Other lengths

| Length | Shape |
|---|---|
| 10 s | Float 0-2 · Fly-through 2-4.5 (one focus) · Hero screen 4.5-7 · Reveal 7-8.5 · CTA 8.5-10 (the hook complete by 1.8 s; the address settled by 8.8 s) |
| 15 s | Float 0-2.5 · Fly-through 2.5-6.5 (two focuses) · Hero screen 6.5-10 · Reveal 10-12.5 · CTA 12.5-15 |
| 30 s | Float 0-3 · Fly-through 3-10 (three focuses) · Hero screen 10-17 · a second hero beat 17-22 (another feature, entered the same way) · Reveal 22-25.5 · CTA 25.5-30 |

## Other formats
- **Vertical and portrait**: phone captures lead (two or three of them), desktop panels sit deeper and smaller; the
  field is taller than wide, the camera glides down as much as in. Words in the upper third.
- **Square**: a tighter field (fewer panels, 5-6), words centred in two balanced lines.

## Voiceover or music only
- **Music only** (the default): the words carry the story; every landing is on a beat.
- **Voiceover** (if the job adds one): the voice is the clock; place focuses and the logo on the words that name them,
  keep the labels short, and keep the caption zone clear (`inset` as the tools say).

## Common failures

| Failure | Fix |
|---|---|
| Screens too far or too blurred to tell what the product is | One panel near the focus plane, sharp, from the first frame; dim the far ones, don't blur them past 6 px |
| A grid of identical tilted cards, like a slide template | Vary depth, size, tilt and spacing; mix desktop and phone panels; let the camera move through, not just past |
| Seasick camera: fast spins, constant rotation | Rotation at most 6° on the world, 25° a second; glide in z, drift slowly between moves |
| Panels bunched in a band, half the frame black | Panels over at least 70% of the frame, in all four quarters; the nearest one large |
| A murky, dimmed version of the site | The focus panel at the site's own brightness; dim only by depth, at most 40% |
| A heading sliced at a panel's edge | Crop on the section's own edges, with its padding |
| Words lost over busy screens | A soft dark backing behind the words, or place them over the field's calmer side |
| The same marketing hero cropped six times | Different pages and parts: the app, a feature, pricing, docs, the phone layout |
| One screen repeated across the field | Each panel a different crop; the same crop at most twice, never side by side |
| The hero's line typed over its rows | The line in clear space above or beside the screen |
| A grey shape next to the logo or name on the end card | Fade the panels out or blur them past recognition behind the end card |
| A visible jump where the 3D page cuts to the hero screen | Match the hero panel's last 3D frame exactly to the flat page's first |
| A redrawn, recoloured or generic logo | The site's own logo file; if there's none, the name in the display face |
| Words or landings between beats | Every landing on a listed beat from the cue file |

## Done when
- [ ] A real, readable product screen is in focus by 0.5 s, and the hook line is in by 2.2 s.
- [ ] Every panel is a crop of a real capture; no device frames, browser bars or invented screens.
- [ ] Depth reads in every frame of the Float and Fly-through: near panels sharp and bright, far ones dim and soft.
- [ ] Panels cover at least 70% of the frame in the stills at 0.5, 2, 4.5 and 6.5 s, and no crop repeats side by side.
- [ ] The hero screen is at least 75% of the frame's width and shows the product doing its job, with a cursor or
  typing; its line sits in clear space, not over the UI.
- [ ] The still at the middle of the Reveal shows the gathered panels or the logo, never a lone small panel.
- [ ] The end card shows only the logo, the name, one line and the address.
- [ ] The logo is the site's own and lands on a strong beat with the sweep and the impact.
- [ ] Words, focuses and landings sit on the track's beats; no frame is still for more than 1.5 s.
- [ ] The web address is settled by 16.5 s (at 20 s) and held to the end.
