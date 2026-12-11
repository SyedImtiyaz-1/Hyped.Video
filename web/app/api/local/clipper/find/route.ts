import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { findInLocalUpload, LOCAL_UPLOAD, localUploadPath } from "@/lib/clipper-local";
import { requireUser } from "@/lib/user";

/**
 * Local development only (the Clipper with an upload): the best moments in a video sent to /api/local/clipper/upload,
 * heard and picked on this computer (lib/clipper-local.ts). Signed-in only (middleware); 404 in production.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  await requireUser();
  const body = (await req.json().catch(() => null)) as { file?: unknown; name?: unknown } | null;
  const file = typeof body?.file === "string" ? body.file : "";
  if (!LOCAL_UPLOAD.test(file) || !(await stat(localUploadPath(file)).catch(() => null))?.size) return NextResponse.json({ error: "Upload the video again." }, { status: 404 });
  const title = (typeof body?.name === "string" ? body.name : "Video").replace(/\.[^.]+$/, "").trim().slice(0, 120) || "Video";
  try {
    const found = await findInLocalUpload(file, title);
    if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
    return NextResponse.json(found);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Finding the moments didn't work." }, { status: 502 });
  }
}
