import { NextResponse } from "next/server";
import { z } from "zod";
import { CLIPPER_MAX_MINUTES } from "@launchreel/core/clipper";
import { REEL_MAX_BYTES } from "@launchreel/core";
import { clipperAllowance, readUploadRun, startUploadRun } from "@/lib/clipper-runs";
import { isDemo } from "@/lib/demo";
import { looksLikeVideo, ownsUploadKey, uploadStore } from "@/lib/reel-uploads";
import { requireUser } from "@/lib/user";

const Body = z.object({
  // The customer's video, uploaded (/api/reels/uploads), its file name and its length as the browser measured it.
  key: z.string().max(200),
  name: z.string().trim().max(200),
  duration: z.number().positive(),
  // The customer's tick on the Clipper page: the video is theirs to clip.
  owned: z.literal(true),
});

/**
 * The Clipper's Find clips for an upload, live site (docs/CLIPPER.md): POST starts the render workflow that hears the
 * video and picks its moments (findInUpload, a few minutes for an hour); GET ?run= is how it's going. Free, CLIPPER_DAILY
 * videos a day. Local development finds an upload's clips on this computer instead (/api/local/clipper/find).
 */
export async function POST(req: Request) {
  if (isDemo) return NextResponse.json({ error: "This is the demo. Finding clips in an upload needs the live site." }, { status: 403 });
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in again, then try." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const owned = parsed.error.issues.some((i) => i.path[0] === "owned");
    return NextResponse.json({ error: owned ? "Tick that the video is yours to clip first." : "That upload couldn't be read." }, { status: 400 });
  }
  const { key, name, duration } = parsed.data;
  if (duration > CLIPPER_MAX_MINUTES * 60 + 5) return NextResponse.json({ error: `The Clipper takes videos up to ${CLIPPER_MAX_MINUTES} minutes.` }, { status: 400 });
  if (duration < 90) return NextResponse.json({ error: "That video is already short. Upload a longer one: a podcast, talk, interview or stream." }, { status: 400 });
  if (!ownsUploadKey(user.id, key)) return NextResponse.json({ error: "Upload not found" }, { status: 404 });
  const upload = await (await uploadStore()).head(key);
  if (!upload) return NextResponse.json({ error: "We couldn't find your upload. Please upload the video again." }, { status: 404 });
  if (upload.size > REEL_MAX_BYTES || !looksLikeVideo(upload.start)) return NextResponse.json({ error: "That file isn't a video we can read. Upload an MP4, MOV or WebM." }, { status: 415 });

  const allowed = await clipperAllowance(user.id);
  if (!allowed.ok) return NextResponse.json({ error: allowed.error }, { status: 429 });
  try {
    const run = await startUploadRun(user.id, { key, name, duration });
    return NextResponse.json({ run });
  } catch (err) {
    console.error("clipper upload start failed", err);
    return NextResponse.json({ error: "Finding clips didn't start. Try again in a moment." }, { status: 502 });
  }
}

export async function GET(req: Request) {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in again, then try." }, { status: 401 });
  const id = new URL(req.url).searchParams.get("run") ?? "";
  const run = await readUploadRun(user.id, id).catch(() => null);
  if (!run) return NextResponse.json({ error: "That search wasn't found. Upload the video again." }, { status: 404 });
  return NextResponse.json({ status: run.status, clips: run.clips ?? null, error: run.error ?? null, duration: run.duration });
}
