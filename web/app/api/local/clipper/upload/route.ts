import { appendFile, mkdir, rm } from "node:fs/promises";
import { NextResponse } from "next/server";
import { LOCAL_UPLOAD, localUploadPath, uploadsDir } from "@/lib/clipper-local";
import { requireUser } from "@/lib/user";

// A part's most: the middleware reads request bodies up to 10 MB.
const PART_MAX = 8 * 1024 * 1024;

/**
 * Local development only (the Clipper with an upload): the video arrives in parts of up to 8 MB (?file=<id>.<ext>,
 * &part=0 first), appended in order to Videos\Hyped clips\uploads. Signed-in only (middleware); 404 in production.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  await requireUser();
  const url = new URL(req.url);
  const file = url.searchParams.get("file") ?? "";
  const part = Number(url.searchParams.get("part"));
  if (!LOCAL_UPLOAD.test(file) || !Number.isInteger(part) || part < 0) return NextResponse.json({ error: "Bad part" }, { status: 400 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > PART_MAX) return NextResponse.json({ error: "Bad part" }, { status: 413 });
  await mkdir(uploadsDir(), { recursive: true });
  if (part === 0) await rm(localUploadPath(file), { force: true });
  await appendFile(localUploadPath(file), bytes);
  return NextResponse.json({ ok: true });
}
