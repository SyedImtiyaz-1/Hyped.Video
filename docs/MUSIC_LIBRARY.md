# Music library (Epidemic Sound)

Taibanaz, 2 Dec 2026, after Syed shared Epidemic Sound's developer API: a real music library in the editor, as
Cardboard has, beside the five built-in beds (Sascha Ende, CC BY 4.0), which stay the default and cost nothing.

## How it works

- **Key.** `EPIDEMIC_API_KEY`: the root `.env` in local development, a secret on the web Worker in production. The
  browser never sees it, and the render containers stay keyless.
- **Browse.** The Audio tab's "Music library" opens on Epidemic's collections (Now Trending, Viral Reels, …) and moods,
  with a search box. `/api/music/shelves` and `/api/music?q|mood|collection&offset`. Lists are cached for 55 minutes
  (Epidemic allows up to 60).
- **Preview.** Play asks `/api/music/stream/<id>` for the song's HLS address, which the browser plays straight from
  Epidemic's CDN (CORS is open) with hls.js. It's asked only on play, since each costs credits on the free plan.
- **Pick.** Use: `POST /api/music/pick/<id>` reads the song's details from Epidemic, downloads its MP3 (128 kbps) the
  first time anyone picks it, and keeps it in the private VIDEOS bucket at `music/epidemic/<id>.mp3`. The edit saves
  `audio.music = { track: "song", volume, song: {source, id, title, artist, bpm, seconds, cover} }`.
- **Editor.** The preview loops the picked song under the voice, ducked like a bed, from `/api/music/file/<id>`
  (signed-in users only). The timeline, the Media tab and Ask AI name it. Ask AI can change its volume (`"song"` keeps
  it) or swap it for a bed. Picking a new song happens in the Audio tab.
- **Export.** Not yet: an export with a song is refused with a clear message (step 3).

## Steps

1. **Done (branch `launch/epidemic-music`).** Browse, preview, pick, the editor's preview.
2. **Render (Syed).** The render Worker gives the container the song's file from the bucket, as it gives the clip, and
   `mixAudio` (runner/src/reel.ts) loops it like a bed. Then lift the export guard. Report each export to Epidemic: `POST /v0/usage`
   with `eventType: EXPORTED` and `platform: LOCAL` (the user downloads the MP4) and the track ids.
3. **Later.** Ask AI picks songs ("put something upbeat"), cuts on the beat (`/v0/tracks/<id>/beats`), the song's best
   stretch (`/highlights`), sound effects, product videos' music from the library.

## Costs and licence (Epidemic's public pages, 2 Dec 2026)

- Free plan: 25,000 credits, for prototyping only ("can't go live on it", no commercial licence). Preview 100 credits,
  download 1,000, sound effect 100.
- Going live needs the **Scale** plan (custom price by download volume, through sales): commercial licence and
  sub-licensing for Hyped's users. Content ID and safelisting (a paid add-on) aren't covered on the public pages.
- To ask sales: the price per download; whether a song downloaded once may serve every user who picks it; Content ID
  and safelisting for users' YouTube videos.

## Decisions

- Who holds the Epidemic account (made 2 Dec under Taibanaz's work email, app "hyped", Free plan), and the Scale plan:
  Syed.
- Who gets library songs in exports: all plans, or paid plans only (each new song downloaded costs us). Recommended:
  previews for everyone, exports with a library song on paid plans.
