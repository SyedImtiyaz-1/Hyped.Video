// The Clipper's runs on the live site (docs/CLIPPER.md): how many videos a customer has found clips in today
// (CLIPPER_DAILY, YouTube links and uploads together), and an upload's Find clips run, kept in the private bucket under
// cache/clipper/runs/<user>/ (serveMedia never serves cache/). Local development keeps no count and finds an upload's
// clips on this computer instead (/api/local/clipper/find).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { CLIPPER_DAILY, CLIPPER_RUN_ID, clipperRunId, clipperRunKey, clipperRunsPrefix, type ClipperRun } from "@launchreel/core/clipper";
import { videoBucket, type Bucket } from "@/lib/reel-uploads";
import { isAdmin } from "@/lib/user";

const DAY_MS = 24 * 3600 * 1000;
/** A run still "running" after this long has died (its container sleeps after 15 idle minutes). */
const RUN_STALE_MS = 45 * 60 * 1000;

const live = () => process.env.NODE_ENV === "production";

/** The runs this customer started in the last 24 hours (their ids). */
async function runsToday(bucket: Bucket, userId: string): Promise<string[]> {
  const listed = await bucket.list({ prefix: clipperRunsPrefix(userId), limit: 1000 });
  const since = Date.now() - DAY_MS;
  return listed.objects
    .map((o) => o.key.slice(clipperRunsPrefix(userId).length).replace(/\.json$/, ""))
    .filter((id) => CLIPPER_RUN_ID.test(id) && Number(id.slice(0, 13)) > since);
}

/**
 * Whether this customer may find clips in one more video now: a YouTube video found in the last 24 hours doesn't count
 * again. Admins aren't counted. The message says when they can again.
 */
export async function clipperAllowance(userId: string, youtube?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!live() || isAdmin(userId)) return { ok: true };
  const runs = await runsToday(await videoBucket(), userId);
  if (youtube && runs.some((id) => id.endsWith(`-yt-${youtube}`))) return { ok: true };
  if (runs.length < CLIPPER_DAILY) return { ok: true };
  const oldest = Math.min(...runs.map((id) => Number(id.slice(0, 13))));
  const hours = Math.max(1, Math.ceil((oldest + DAY_MS - Date.now()) / 3600_000));
  return { ok: false, error: `You can find clips in ${CLIPPER_DAILY} videos a day. Try again in ${hours} hour${hours === 1 ? "" : "s"}.` };
}

/** Counts a YouTube video's Find clips toward today's (a marker; the moments themselves are kept by the render Worker). */
export async function countYouTubeFind(userId: string, youtube: string) {
  if (!live() || isAdmin(userId)) return;
  const bucket = await videoBucket();
  const runs = await runsToday(bucket, userId);
  if (runs.some((id) => id.endsWith(`-yt-${youtube}`))) return;
  await bucket.put(clipperRunKey(userId, clipperRunId(Date.now(), youtube)), "{}", { httpMetadata: { contentType: "application/json" } }).catch(() => {});
}

/** Writes an upload's run as "running" and starts the render workflow that finds its clips; returns its id. */
export async function startUploadRun(userId: string, upload: { key: string; name: string; duration: number }): Promise<string> {
  const at = Date.now();
  const id = clipperRunId(at);
  const run: ClipperRun = { status: "running", at, ...upload };
  const bucket = await videoBucket();
  await bucket.put(clipperRunKey(userId, id), JSON.stringify(run), { httpMetadata: { contentType: "application/json" } });
  const { env } = await getCloudflareContext({ async: true });
  await env.VIDEO_JOBS.create({ id: `clip-${id}`, params: { jobId: id, clipper: { userId } } });
  return id;
}

/** An upload's run as the page shows it; one stuck "running" too long reads as failed. Null when there's none. */
export async function readUploadRun(userId: string, id: string): Promise<ClipperRun | null> {
  if (!CLIPPER_RUN_ID.test(id) || id.includes("-yt-")) return null;
  const text = (await (await (await videoBucket()).get(clipperRunKey(userId, id)))?.text()) ?? null;
  const run = (() => {
    try {
      return text ? (JSON.parse(text) as ClipperRun) : null;
    } catch {
      return null;
    }
  })();
  if (run?.status === "running" && Date.now() - run.at > RUN_STALE_MS) return { ...run, status: "failed", error: "Finding clips took too long. Try again in a moment." };
  return run;
}
