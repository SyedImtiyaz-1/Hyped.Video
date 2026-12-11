import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { youtubeId } from "@launchreel/core/clipper";
import { REEL_PLAN_MODEL } from "@launchreel/core";
import type { FoundClips } from "@launchreel/core/youtube";
import { clipperAllowance, countYouTubeFind } from "@/lib/clipper-runs";
import { localCompletion } from "@/lib/local-openai";
import { requireUser } from "@/lib/user";

/**
 * The Clipper's first step (docs/CLIPPER.md): a YouTube link (and the tick that it's theirs to clip) in, its best
 * moments out, in seconds: the captions are read from YouTube without downloading the video, and one model call picks
 * the moments (packages/core/src/youtube.ts). The live site asks the render Worker, which holds the model's key; local
 * development does the same here with the root .env's key.
 */
export async function POST(req: Request) {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in again, then try." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { url?: unknown; owned?: unknown } | null;
  const id = typeof body?.url === "string" ? youtubeId(body.url) : null;
  if (!id) return NextResponse.json({ error: "That doesn't look like a YouTube video link." }, { status: 400 });
  if (body?.owned !== true) return NextResponse.json({ error: "Tick that the video is yours to clip first." }, { status: 400 });

  const allowed = await clipperAllowance(user.id, id).catch(() => ({ ok: true }) as const);
  if (!allowed.ok) return NextResponse.json({ error: allowed.error }, { status: 429 });

  let found: FoundClips;
  try {
    if (process.env.NODE_ENV === "development") {
      const { findYouTubeClips } = await import("@launchreel/core/youtube");
      found = await findYouTubeClips(id, REEL_PLAN_MODEL, localCompletion);
    } else {
      const { env } = await getCloudflareContext({ async: true });
      if (!env.REEL_ASSISTANT?.findClips) return NextResponse.json({ error: "Clipping YouTube links is coming with the next update." }, { status: 503 });
      found = await env.REEL_ASSISTANT.findClips({ id });
    }
  } catch (err) {
    console.error("clipper find failed", err);
    return NextResponse.json({ error: "Finding the moments didn't work. Try again in a moment." }, { status: 502 });
  }
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  await countYouTubeFind(user.id, id).catch(() => {});
  return NextResponse.json(found);
}
