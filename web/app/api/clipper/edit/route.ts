import { NextResponse } from "next/server";
import { z } from "zod";
import { CLIP_BATCH_MAX, CLIP_LENGTH } from "@launchreel/core/clipper";
import { creditsForReel, grantCredits, REEL_DEFAULTS, REEL_MAX_BYTES, spendCredits, type ReelJob } from "@launchreel/core";
import { getDb, startRender } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { looksLikeVideo, ownsUploadKey, uploadStore } from "@/lib/reel-uploads";
import { requireUser } from "@/lib/user";

const Body = z.object({
  // The YouTube video the clips were found in, and the customer's own file of it, uploaded (/api/reels/uploads):
  // YouTube doesn't let servers download, so the clips are cut from the upload.
  video: z.string().regex(/^[\w-]{11}$/),
  key: z.string().max(200),
  // The customer's tick on the Clipper page: the video is theirs to clip.
  owned: z.literal(true),
  clips: z
    .array(
      z.object({
        start: z.number().min(0),
        end: z.number().positive(),
        title: z.string().trim().max(120),
      }),
    )
    .min(1)
    .max(CLIP_BATCH_MAX),
});

/** How many videos a customer may have in the making at once when the Clipper starts a batch (a reel alone allows 3). */
const CLIPPER_ACTIVE_MAX = 15;

/**
 * The Clipper's Edit on the live site (docs/CLIPPER.md): each picked clip becomes a reel of its own, charged as a reel
 * of its length. The clips were found in a YouTube video; YouTube blocks downloads from servers ("confirm you're not a
 * bot", tested 10 Dec 2026), so the customer uploads their file of it and the render container cuts each clip from
 * that (cutClip), then makes the reel as from an upload. The editor opens on the first while it's made; the others wait
 * in Projects. Credits run out part way: the clips started so far stay, and the answer says how many didn't start.
 */
export async function POST(req: Request) {
  if (isDemo) return NextResponse.json({ error: "This is the demo. Cutting clips into projects needs the live site." }, { status: 403 });
  const user = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const owned = parsed.error.issues.some((i) => i.path[0] === "owned");
    const many = parsed.error.issues.some((i) => i.path[0] === "clips" && i.code === "too_big");
    return NextResponse.json({ error: owned ? "Tick that the video is yours to clip first." : many ? `Pick up to ${CLIP_BATCH_MAX} clips at a time.` : "Those clips couldn't be read." }, { status: 400 });
  }
  const { clips, key } = parsed.data;
  if (!ownsUploadKey(user.id, key)) return NextResponse.json({ error: "Upload not found" }, { status: 404 });
  if (clips.some((c) => c.end - c.start < CLIP_LENGTH.min - 3 || c.end - c.start > CLIP_LENGTH.max + 5)) {
    return NextResponse.json({ error: `Clips are ${CLIP_LENGTH.min} to ${CLIP_LENGTH.max} seconds long.` }, { status: 400 });
  }

  const upload = await (await uploadStore()).head(key);
  if (!upload) return NextResponse.json({ error: "We couldn't find your upload. Please upload the video again." }, { status: 404 });
  if (upload.size > REEL_MAX_BYTES || !looksLikeVideo(upload.start)) return NextResponse.json({ error: "That file isn't a video we can read. Upload an MP4, MOV or WebM." }, { status: 415 });

  const db = await getDb();
  const active = await db.job.count({ where: { userId: user.id, status: { in: ["QUEUED", "RUNNING"] } } });
  if (active + clips.length > CLIPPER_ACTIVE_MAX) {
    return NextResponse.json({ error: `You have ${active} videos in progress. Pick ${Math.max(0, CLIPPER_ACTIVE_MAX - active)} clips or fewer, or wait for them to finish.` }, { status: 429 });
  }
  const paid = await db.creditEntry.count({ where: { userId: user.id, reason: { startsWith: "purchase:" } } });

  const ids: string[] = [];
  let left = { reels: user.reelCredits, credits: user.credits };
  for (const c of clips) {
    const length = Math.round((c.end - c.start) * 100) / 100;
    const cost = creditsForReel(length)!;
    // Reel credits (from a reel pack) pay first, then credits; the job remembers which, so a refund goes back there.
    const paidWith = left.reels >= cost ? "reels" : "credits";
    const title = c.title || "Clip";
    const reel: ReelJob = {
      ...REEL_DEFAULTS,
      look: {},
      fonts: [...REEL_DEFAULTS.fonts],
      key,
      fileName: `${title}.mp4`,
      bytes: 0,
      durationSec: length,
      width: null,
      height: null,
      clip: { start: c.start, end: c.end },
    };
    const job = await db.job.create({
      data: {
        userId: user.id,
        kind: "reel",
        sourceType: "UPLOAD",
        sourceUrl: title, // what lists and the video page show for a reel
        title,
        format: "vertical", // set from the clip's real shape once it's cut
        durationSec: Math.ceil(length),
        creditsCost: cost,
        watermark: paid === 0, // free trial: this account has never bought a pack
        paidWith,
        music: "none",
        reel,
        status: "QUEUED",
      },
    });
    try {
      await spendCredits(db, user.id, cost, `job:${job.id}`, paidWith);
    } catch {
      await db.job.delete({ where: { id: job.id } });
      if (!ids.length) return NextResponse.json({ error: "Not enough credits", upgrade: true }, { status: 402 });
      break;
    }
    left = paidWith === "reels" ? { ...left, reels: left.reels - cost } : { ...left, credits: left.credits - cost };
    try {
      await startRender(job.id);
      ids.push(job.id);
    } catch (err) {
      console.error(`[clipper] could not start render for ${job.id}`, err);
      await db.job.update({ where: { id: job.id }, data: { status: "FAILED", error: "Could not start the render", finishedAt: new Date() } });
      await grantCredits(db, user.id, cost, `refund:${job.id}`, `refund:${job.id}`, paidWith);
    }
  }
  if (!ids.length) return NextResponse.json({ error: "Making clips is unavailable right now. Your credits were refunded." }, { status: 503 });
  const skipped = clips.length - ids.length;
  return NextResponse.json({ ids, ...(skipped ? { note: `${skipped} clip${skipped === 1 ? "" : "s"} didn't start: not enough credits.` } : {}) });
}
