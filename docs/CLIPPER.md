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

## Find clips in an upload (10 Dec 2026)

Built without a schema change. The browser checks the file (MP4, MOV or WebM, 90 s to 60 minutes, up to 4 GB) and
uploads it as reels upload (`uploads/<user>/…`). `/api/clipper/upload` writes a run (`ClipperRun`, in the private bucket
at `cache/clipper/runs/<user>/<ms>-<random>.json`) and starts the render workflow with `{clipper: {userId}}`. Render's
`findInUpload` then:

1. Takes the sound out in a container of its own, as 32 kbps mono MP3 parts of 8 minutes.
2. Hears each part with Workers AI Whisper inside the Worker, so the container holds no key.
3. Turns the segments into lines (`linesFromSegments`).
4. Picks the moments as for YouTube (`pickMoments`, shared).
5. Writes the run back as done or failed.

The page polls `GET /api/clipper/upload?run=`, and picks a running search up again after a reload. The cards play their
stretch from the file still open in the tab (`FileClipPlayer`). Edit sends the upload's key to `/api/clipper/edit`, so
the editor opens with no file to pick.

- **Daily limit.** `CLIPPER_DAILY` = 3 videos a day per customer, YouTube links and uploads together. The count runs
  over a rolling 24 hours, read from the run names. A YouTube video found again that day doesn't count twice, and
  admins aren't counted.
- **Local development.** The file goes to the dev server in 8 MB parts (`/api/local/clipper/upload`) and is saved in
  `Videos\Hyped clips\uploads`. It is heard with whisper-1 and the root .env key (`/api/local/clipper/find`); Edit cuts
  each clip from it with FFmpeg (`/api/local/clipper/cut` with `file`).
- **Tried in the demo.** A 2.5-minute Hindi test video gave 2 clips in 69 s, its card played, and Edit opened the editor
  with the second clip in the Library.
- **Not yet tried on the live site.** Workers AI Whisper and the container's audio step there.

## YouTube clips without a file (11 Dec 2026)

Syed on WhatsApp, 11 Dec, answering whether users should upload the file: "not possible, find another way". He asked
for IP rotation or a proxy, free alternatives first. The first free try is a PO token.

- **The image.** The runner image has bgutil's PO token provider, version 2.0.2 (GPL-3.0, script mode; Node 22 runs it
  per download), next to its yt-dlp plugin. yt-dlp now runs on Python 3.11 (`python3.11` from apt): since 2026.12 it
  needs 3.11, and on 3.10 pip had installed 2026.10.21, whose challenge solver (yt-dlp-ejs 0.8.0) no longer solved
  YouTube's "n challenge".
- **The download.** `cutClip` tries twice:
  1. yt-dlp's default clients. Tested in the image on 11 Dec: 1080p, no token needed.
  2. If that fails, the `mweb` client with a PO token. Tested: the token is made and the clip downloads, at 360p.

  The `web_safari` client gave no formats for the test video.
- **Edit.** On the live site, Edit sends a YouTube video's clips with no file (`/api/clipper/edit` with `video` only),
  and render downloads each one's stretch.
- **Fallback.** "Have the video file? Use it instead" still cuts clips from the customer's file. A failed download
  refunds the clip.

bgutil's README warns that a PO token "does not bypass IP-based login restrictions" (common on datacenter IPs), so it
may not be enough from Cloudflare. Only the live site can tell. If it isn't enough, these are next, in order:

1. A free server with its own IP (Oracle Cloud's Always Free tier) to download through.
2. Webshare's free proxies.
3. A paid residential proxy.

## All picked clips in one editor (11 Dec 2026)

- **Picking.** Up to `CLIP_BATCH_MAX` (5) clips an Edit. Picking stops there and says so; with more than 5 found,
  "Select all" is "Select 5".
- **The batch.** Every clip of one Edit gets the same `ReelJob.batch` {id, youtube?}. The editor page lists the
  others (`batchClips` in `web/lib/data.ts`) and opens on its Library, where each is a tile ("Making…" while it's
  cut). A click opens that clip's editor. This works for every customer; clips cut before it have no batch.
- **Songs' captions.** Workers AI Whisper's voice filter (VAD) drops singing, so a qawwali's captions stopped halfway.
  When 6 s or more (and a fifth of the sound) has no words, the runner hears it again without the filter and keeps
  the hearing that covers more. It needs a new runner image.

## One video, and no hook (14 Dec 2026)

- **No hook.** Clipper clips start without the boxed hook title. Over a song's own subtitles it looked wrong, and
  Cardboard adds a title only when asked. Ask AI adds one when wanted.
- **Separate clips or One video.** With two or more clips picked, the Edit bar offers both. Separate clips is as
  before: a project each, which is also what Cardboard does with highlights. One video joins the picked clips, in the
  order they come in the video, into one reel (`ReelClip.parts`, up to 5), priced by their total length.
- **How it's made.** Render's `cutClip` downloads (or cuts from the upload) each part, then joins them with FFmpeg's
  concat filter, each part fitted to the first one's frame and frame rate. Locally, the parts are cut as before and
  `/api/local/clipper/join` joins them.
