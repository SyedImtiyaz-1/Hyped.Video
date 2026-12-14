import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { NextResponse } from "next/server";
import { CLIP_PARTS_MAX } from "@launchreel/core/reel";
import { clipsDir, joinLocalClips } from "@/lib/clipper-local";
import { requireUser } from "@/lib/user";

/**
 * Local development only (the Clipper's "One video"): clips already cut here (/api/local/clipper/cut, in Videos\Hyped
 * clips) joined into one video there, for the editor to open. On the live site render joins them (cutClip). Signed-in
 * only (middleware); 404 in production.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  await requireUser();
  const body = (await req.json().catch(() => null)) as { paths?: unknown; title?: unknown } | null;
  const dir = resolve(clipsDir());
  const paths = Array.isArray(body?.paths) ? body.paths.filter((p): p is string => typeof p === "string").map((p) => resolve(p)) : [];
  // Only clips the Clipper cut here, in its own folder.
  const inside = (p: string) => {
    const rel = relative(dir, p);
    return !!rel && !rel.startsWith("..") && !rel.split(/[\\/]/).includes("uploads") && /\.mp4$/i.test(p);
  };
  if (paths.length < 2 || paths.length > CLIP_PARTS_MAX || !paths.every(inside)) return NextResponse.json({ error: "Those clips couldn't be joined." }, { status: 400 });
  for (const p of paths) if (!(await stat(p).catch(() => null))?.size) return NextResponse.json({ error: "A clip is missing. Cut it again." }, { status: 404 });
  const title = (typeof body?.title === "string" ? body.title : "Clips").replace(/[^\p{L}\p{M}\p{N} '&-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 50) || "Clips";
  const tag = createHash("sha1").update(paths.join("|")).digest("hex").slice(0, 8);
  const out = join(dir, `${title} (one video ${tag}).mp4`);
  try {
    await joinLocalClips(paths, out);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't join the clips." }, { status: 502 });
  }
  return NextResponse.json({ path: out });
}
