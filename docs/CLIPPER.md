# Clipper

Taibanaz's decision, 1 Dec 2026: a Clipper in Hyped. Someone pastes a YouTube link or uploads a long video; Hyped finds
the best moments and offers them as clips; they pick the ones they want, and each opens in the editor as a reel.

## Decisions (1 Dec 2026)

| Question | Decision |
|---|---|
| Where the video comes from | Upload, or a YouTube link with a tick: "I own this video or have the right to clip it" |
| Several clips picked | Each becomes its own reel project; the editor opens on the first, the rest wait in Projects |
| Credits | Finding clips is free up to a length limit (60 minutes to start); each clip kept costs what a reel costs |
| Where it lives | A YouTube link in the dashboard's prompt box starts it (as a website link starts a launch video), plus a Clipper template in the Clipping category |

The link is the convenient path, and the risky one: YouTube's terms forbid downloading, and clipping other people's
videos is a copyright question (Hyped's rule already: no formats built on TV clips, celebrities or other people's
shows). The tick puts the ownership on the uploader, as the prompt box's line does for launch videos; upload stays the
safe path.

## How it works

1. **Source.** A `ClipSource`: an upload (to R2, as reels upload today) or a link the render container downloads
   (`yt-dlp`, audio and video at up to 1080p). Over the length limit is refused before anything is spent.
2. **Words.** Speech to text with word timings (Whisper, as reels use today), long audio in chunks.
3. **Moments.** One structured model call over the transcript (and a few frames, as Ask AI sees the video since
   PR #22) returns candidates: start and end on word boundaries, 15 to 60 seconds, a title, the hook line, a score out
   of 100 and why. Overlaps are dropped; the best 5 to 15 kept.
4. **Pick.** The Clipper page shows them as cards: a preview (the source played from start to end), title, length,
   score and why. The person ticks the ones they want and presses **Edit**.
5. **Clips.** Each picked one becomes a reel job on its own cut of the source (render: `ffmpeg` cuts the segment, then
   the reel pipeline: captions, cuts, the first edit). The editor opens on the first.

## Data

- `ClipSource`: id, userId, kind (`upload` | `link`), url, title, durationSec, status (`downloading`, `transcribing`,
  `finding`, `ready`, `failed`), error, the words (JSON), createdAt.
- `ClipCandidate`: id, sourceId, start, end, title, hook, score, reason, `jobId` once picked.

## Who builds what

| Part | Where | Who | Testable on Taibanaz's PC |
|---|---|---|---|
| Schema, APIs, Clipper page, picking | web | Taibanaz with Claude | Yes |
| Finding the moments (the model call and its checks) | core | Taibanaz with Claude | Yes, on a local video's transcript |
| Prompt box and template entry | web | Taibanaz with Claude | Yes |
| Download from a link, cut segments, long-audio transcription | render container | Syed, or the cloud dev machine | No (no container on Windows) |
| Credits per kept clip | web + render | Both | Partly |

Locally, before the container part exists, a picked clip opens in the local editor as the whole video with everything
outside the clip cut away (the editor's trims), so the flow can be tried end to end on a video from this computer.

## Steps

1. Finding the moments: the prompt, the schema it answers in, the checks (word boundaries, lengths, no overlaps),
   tried on real transcripts.
2. Schema and the APIs: create from an upload, status and candidates, pick.
3. The Clipper page: progress, candidate cards with previews, pick, Edit.
4. Entry points: the prompt box (a YouTube link) and the Clipper template.
5. Render: download, chunked transcription, segment cuts, reel jobs per picked clip (Syed).
6. Credits for kept clips, length limits, and the ownership tick stored with the source.
