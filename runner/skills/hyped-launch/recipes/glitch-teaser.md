# Recipe: Glitch Teaser (`glitch-teaser`)

A loud, digital teaser before a launch. Default: 15 s, vertical, cinematic tone, a library track, no voiceover. Made
for Reels, Shorts, TikTok and X. The real UI flickers in through a glitch, fast glimpses cut on the beat with glitch
transitions, fragments of words build a line, then everything resolves into the clean logo and tagline, and the date
or the address.

Like the Teaser, it hides what the product does: real glimpses, never the whole product. Read
[teaser.md](teaser.md)'s glimpse rules (close crops, `--scale 3`, no name or logo until the end); this recipe changes
the style, not those rules. Read [../look.md](../look.md) for type and the end; its "no dip to black" holds, and its
cross-fades become glitch cuts here.

## Before you build

- **Captures**: the home page and two or three product pages at `desktop` with `--scale 3` (close crops stay sharp),
  and `--viewport mobile` for a vertical video.
- **Glimpses**: 5-7 close crops of real elements, each a different part of the product (the main field with its
  caret, a chart's line, a button's edge with its label, a card sliding into a list); never the whole window, never the
  name or logo legible.
- **Copy**: 3-4 fragments of 1-3 words that build toward the tagline (`Every invoice.` / `Every reminder.` /
  `Handled.`), the tagline (the site's own, at most 8 words), and the date (only if the brief or site gives one) or the
  address.
- **The beats**: from the track's cue file; every cut is on a beat, the lock on the strongest cue.

## The glitch kit

Built in the page (canvas or CSS), each a pure function of `t`; ffmpeg only encodes.

- **RGB split**: the frame drawn three times in red, green and blue channels, offset 4-16 px horizontally, for
  2-6 frames around a cut.
- **Block displacement**: 3-8 horizontal slices of the frame shifted sideways by 10-80 px for 1-3 frames.
- **Scan lines and noise**: fine horizontal lines at 4-8% opacity and moving grain, throughout; a brief burst of
  static (2 frames) on a strong cut.
- **Datamosh smear**: a slice of the previous shot dragged into the next for 3-5 frames, on one cut only.
- **Flicker**: brightness jumps of at most 30% on single frames.
- **Safety**: never more than three full-frame flashes (a jump of over 50% brightness across the frame) in any one
  second, and no red-and-black flashing. Glitches are on the cuts and in short bursts, not continuous.

## Beat sheet at 15 s

| Beat | Time | What it must do |
|---|---|---|
| Signal | 0-3 | The real UI flickers in through a glitch; the first fragment |
| Bursts | 3-9 | 4-6 glimpses, each entered by a glitch cut on a beat; fragments build the line |
| Lock | 9-12 | The glitch resolves: the clean logo and tagline lock in on a strong beat |
| When | 12-15 | The date or the address, settled and held |

### Signal (0-3 s)
- Frame 1: noise and scan lines with the first glimpse breaking through in slices; it steadies by 0.6 s. The first
  fragment arrives with an RGB split that settles, by 1 s, held settled at least 0.3 s a word plus 0.5 s.
- Sound: `synth/glitch.ogg` under the break-through, quiet.

### Bursts (3-9 s)
- Glimpses of 0.8-1.4 s, each entered on a beat by one glitch from the kit (vary them; the datamosh once). Inside a
  glimpse the camera pushes in hard on its element (`drift: 0.05`), with the scan lines on top.
- Fragments land on beats, each on a solid or blurred backing, readable for its time; the last fragment is the line's
  turn ("Handled.").
- Sound: a short glitch or `synth/shutter.ogg` on two or three cuts (not all); `synth/riser.ogg` ending exactly on the
  Lock.

### Lock (9-12 s)
- On the strongest cue, every glitch stops at once: a clean frame, the logo (the site's own file) sharp in the centre
  with look.md's settle, then the tagline word by word on the beats under it. The calm after the noise is the point:
  no glitch in this beat except one 2-frame RGB tick on the logo at about 11 s.
- Sound: one firm impact on the lock (`impact/`, medium), the track carrying the rest.

### When (12-15 s)
- The date if the brief or the site states it (`Launching Dec 12`), else `Coming soon · tillbird.app` or the site's
  own pre-launch button words. Settled by 12.4 s and held; the music fades over the last 1.5 s.

## Other lengths and formats

| Length | Shape |
|---|---|
| 10 s | Signal 0-2 · Bursts 2-6 (three glimpses) · Lock 6-8 · When 8-10 |
| 20 s | Signal 0-3 · Bursts 3-12 (six glimpses, a fragment card mid-way) · Lock 12-16 · When 16-20 |

- **Landscape**: letterbox to about 2.39:1 for a film feel; crops wider but still partial.
- **Square**: crops centred; the tagline in two balanced lines.

## Common failures

| Failure | Fix |
|---|---|
| Glitch on every frame: unwatchable | Glitches on cuts and in short bursts; clean glimpses between |
| Flashing that could trigger seizures | At most three full-frame flashes a second; no red-and-black flashing |
| The whole product shown, or the name in a glimpse | Close crops only; the name and logo only at the Lock |
| Fragments unreadable under the noise | A backing behind each fragment; settled before the next cut |
| The lock still glitching | Everything clean at the Lock, one tiny tick at most |
| A made-up launch date | The date only from the brief or the site |

## Done when
- [ ] A real UI glimpse breaks through by 0.6 s and the first fragment is settled by 1 s.
- [ ] Every cut is on a beat; glitches never exceed three full-frame flashes in a second.
- [ ] No frame shows the whole product; the name and logo appear first at the Lock.
- [ ] The Lock is clean; the date or address is settled by 12.4 s (at 15 s) and held.
