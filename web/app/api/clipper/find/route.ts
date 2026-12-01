import { NextResponse } from "next/server";
import { cleanMoments, CLIPPER_MAX_MINUTES, CLIPPER_SCHEMA, clipperMessages, youtubeId } from "@launchreel/core/clipper";
import { REEL_PLAN_MODEL } from "@launchreel/core";
import { localCompletion } from "@/lib/local-openai";
import { requireUser } from "@/lib/user";

/**
 * The Clipper's first step (docs/CLIPPER.md): a YouTube link (and the tick that it's theirs to clip) in, its best
 * moments out, in seconds: the captions are read without downloading the video, and one model call picks the moments.
 * Local development reads YouTube with yt-dlp on this computer and asks the model with the root .env's key; on the live
 * site the render container does it (the plan's step 5), so until then it says so.
 */
export async function POST(req: Request) {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in again, then try." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { url?: unknown; owned?: unknown } | null;
  const id = typeof body?.url === "string" ? youtubeId(body.url) : null;
  if (!id) return NextResponse.json({ error: "That doesn't look like a YouTube video link." }, { status: 400 });
  if (body?.owned !== true) return NextResponse.json({ error: "Tick that the video is yours to clip first." }, { status: 400 });
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Clipping YouTube links is coming with the next update." }, { status: 503 });

  let video;
  try {
    // Loaded only here, in local development: it runs yt-dlp on this computer.
    const { readYouTube } = await import("@/lib/youtube-local");
    video = await readYouTube(id);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't read that video." }, { status: 502 });
  }
  if (video.duration > CLIPPER_MAX_MINUTES * 60) return NextResponse.json({ error: `That video is ${Math.round(video.duration / 60)} minutes. The Clipper takes videos up to ${CLIPPER_MAX_MINUTES} minutes.` }, { status: 400 });
  if (video.duration && video.duration < 90) return NextResponse.json({ error: `That video is already short (${Math.round(video.duration)} seconds). Paste a longer one: a podcast, talk, interview or stream.` }, { status: 400 });
  if (video.lines.length < 5) return NextResponse.json({ error: "Nobody speaks in that video, or it has no captions, so there are no moments to find. The Clipper works on talking videos: podcasts, talks, interviews, streams." }, { status: 422 });

  let raw: unknown;
  try {
    const text = await localCompletion({
      model: REEL_PLAN_MODEL,
      reasoning_effort: "low",
      messages: clipperMessages({ title: video.title, duration: video.duration }, video.lines),
      response_format: { type: "json_schema", json_schema: { name: "clips", strict: true, schema: CLIPPER_SCHEMA } },
    });
    raw = (JSON.parse(text) as { clips?: unknown }).clips;
  } catch {
    return NextResponse.json({ error: "Finding the moments didn't work. Try again in a moment." }, { status: 502 });
  }
  const clips = cleanMoments(raw, video.lines, video.duration);
  if (!clips.length) return NextResponse.json({ error: "No clear moments in that video. Try a talk, podcast or interview." }, { status: 422 });
  return NextResponse.json({
    video: { id: video.id, title: video.title, channel: video.channel, duration: video.duration },
    clips,
  });
}
