import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { CLIP_LENGTH, youtubeId } from "@launchreel/core/clipper";
import { clipsDir, cutLocalUpload, LOCAL_UPLOAD } from "@/lib/clipper-local";
import { requireUser } from "@/lib/user";

/**
 * Local development only (the Clipper's Edit, docs/CLIPPER.md): one picked clip cut out of its YouTube video on this
 * computer (yt-dlp downloads only that stretch) and saved to Videos\Hyped clips, for the editor to open. On the live
 * site the render container cuts the clip and starts a reel on it (the plan's step 5). Signed-in only (middleware);
 * 404 in production.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  await requireUser();
  const body = (await req.json().catch(() => null)) as { video?: unknown; file?: unknown; start?: unknown; end?: unknown; title?: unknown } | null;
  // A YouTube video's clip, or (`file`) one of a video uploaded here (/api/local/clipper/upload).
  const upload = typeof body?.file === "string" && LOCAL_UPLOAD.test(body.file) ? body.file : null;
  const id = upload ? upload.slice(0, 12) : typeof body?.video === "string" ? youtubeId(`https://youtu.be/${body.video}`) : null;
  const start = Number(body?.start);
  const end = Number(body?.end);
  if (!id || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 5 || end - start > CLIP_LENGTH.max + 5) {
    return NextResponse.json({ error: "That clip couldn't be read." }, { status: 400 });
  }
  const title = (typeof body?.title === "string" ? body.title : "Clip").replace(/[^\p{L}\p{M}\p{N} '&-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 50) || "Clip";
  const dir = clipsDir();
  const path = join(dir, `${title} (${id} ${Math.floor(start)}-${Math.ceil(end)}s).mp4`);
  // Cut once: asked again (Edit twice, or Open in editor), the file that's there is used.
  if (!(await stat(path).catch(() => null))?.size) {
    await mkdir(dir, { recursive: true });
    try {
      if (upload) await cutLocalUpload(upload, start, end, path);
      else await (await import("@/lib/youtube-local")).cutYouTube(id, start, end, path);
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't cut that clip." }, { status: 502 });
    }
  }
  return NextResponse.json({ path });
}
