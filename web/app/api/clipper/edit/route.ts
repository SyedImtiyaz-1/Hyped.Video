import { NextResponse } from "next/server";
import { z } from "zod";
import { CLIP_BATCH_MAX, CLIP_LENGTH } from "@launchreel/core/clipper";
import { creditsForReel, grantCredits, REEL_DEFAULTS, REEL_MAX_BYTES, spendCredits, youtubeClipKey, type ReelJob } from "@launchreel/core";
import { CLIP_JOIN_MAX } from "@launchreel/core/reel";
import { getDb, startRender } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { looksLikeVideo, ownsUploadKey, uploadStore } from "@/lib/reel-uploads";
import { requireUser } from "@/lib/user";

const Body = z.object({
  // Where the clips come from: the YouTube video they were found in (render downloads each clip's stretch), or an
  // upload (/api/reels/uploads: a video found by Find clips in an upload, or the customer's own file of the YouTube
  // video), each clip cut from it. The upload wins when both are sent.
  video: z.string().regex(/^[\w-]{11}$/).optional(),
  key: z.string().max(200).optional(),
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
  // "One video": the picked clips joined, in the video's order, into one reel instead of a reel each.
  join: z.boolean().optional(),
});

/** How many videos a customer may have in the making at once when the Clipper starts a batch (a reel alone allows 3). */
const CLIPPER_ACTIVE_MAX = 15;

/**
 * The Clipper's Edit on the live site (docs/CLIPPER.md): each picked clip becomes a reel of its own, charged as a reel
 * of its length. A YouTube video's clips are downloaded by the render container, only their stretch (cutClip: yt-dlp with
 * a PO token from bgutil, since YouTube answers server IPs "confirm you're not a bot"); an upload's are cut from it. Then
 * each is made as a reel from an upload. The editor opens on the first while it's made; the others wait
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
  const { clips, key, video, join } = parsed.data;
  if (join && clips.length > 1 && clips.reduce((sum, c) => sum + (c.end - c.start), 0) > CLIP_JOIN_MAX + 1) {
    return NextResponse.json({ error: `One video can be up to ${CLIP_JOIN_MAX / 60} minutes. Pick fewer or shorter clips.` }, { status: 400 });
  }
  if (!key && !video) return NextResponse.json({ error: "Those clips couldn't be read." }, { status: 400 });
  if (key && !ownsUploadKey(user.id, key)) return NextResponse.json({ error: "Upload not found" }, { status: 404 });
  if (clips.some((c) => c.end - c.start < CLIP_LENGTH.min - 3 || c.end - c.start > CLIP_LENGTH.max + 5)) {
    return NextResponse.json({ error: `Clips are ${CLIP_LENGTH.min} to ${CLIP_LENGTH.max} seconds long.` }, { status: 400 });
  }

  if (key) {
    const upload = await (await uploadStore()).head(key);
    if (!upload) return NextResponse.json({ error: "We couldn't find your upload. Please upload the video again." }, { status: 404 });
    if (upload.size > REEL_MAX_BYTES || !looksLikeVideo(upload.start)) return NextResponse.json({ error: "That file isn't a video we can read. Upload an MP4, MOV or WebM." }, { status: 415 });
  }

  const db = await getDb();
  const active = await db.job.count({ where: { userId: user.id, status: { in: ["QUEUED", "RUNNING"] } } });
  if (active + clips.length > CLIPPER_ACTIVE_MAX) {
    return NextResponse.json({ error: `You have ${active} videos in progress. Pick ${Math.max(0, CLIPPER_ACTIVE_MAX - active)} clips or fewer, or wait for them to finish.` }, { status: 429 });
  }
  const paid = await db.creditEntry.count({ where: { userId: user.id, reason: { startsWith: "purchase:" } } });

  const ids: string[] = [];
  // The clips made together: each one's editor shows the others in its Library.
  const batch = { id: crypto.randomUUID(), ...(video ? { youtube: video } : {}) };
  let left = { reels: user.reelCredits, credits: user.credits };
  // What becomes a reel: each clip, or (join) all of them as one video, in the order they come in the video.
  const inOrder = [...clips].sort((a, b) => a.start - b.start);
  const units: { title: string; parts: { start: number; end: number }[] }[] =
    join && clips.length > 1
      ? [{ title: clips[0].title || "Clip", parts: inOrder.map((c) => ({ start: c.start, end: c.end })) }]
      : clips.map((c) => ({ title: c.title, parts: [{ start: c.start, end: c.end }] }));
  for (const c of units) {
    const length = Math.round(c.parts.reduce((sum, p) => sum + (p.end - p.start), 0) * 100) / 100;
    const cost = creditsForReel(length)!;
    // Reel credits (from a reel pack) pay first, then credits; the job remembers which, so a refund goes back there.
    const paidWith = left.reels >= cost ? "reels" : "credits";
    const title = c.title || "Clip";
    const reel: ReelJob = {
      ...REEL_DEFAULTS,
      // No hook title over a clip (Taibanaz, 14 Dec: the big boxed title over a song's own subtitles looked wrong; Cardboard
      // adds a title only when asked). Ask AI adds one when wanted.
      hook: false,
      look: {},
      fonts: [...REEL_DEFAULTS.fonts],
      key: key ?? youtubeClipKey(video!),
      fileName: `${title}.mp4`,
      bytes: 0,
      durationSec: length,
      width: null,
      height: null,
      clip: {
        start: Math.min(...c.parts.map((p) => p.start)),
        end: Math.max(...c.parts.map((p) => p.end)),
        ...(c.parts.length > 1 ? { parts: c.parts } : {}),
        ...(key ? {} : { youtube: video }),
      },
      batch,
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
