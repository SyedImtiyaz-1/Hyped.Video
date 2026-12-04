import { songKey } from "@launchreel/core/music-beds";
import { NextResponse } from "next/server";
import { videoBucket } from "@/lib/reel-uploads";
import { requireUser } from "@/lib/user";

// A picked song's MP3, from the private bucket, for the editor's preview: signed-in users only, and only songs someone
// has picked (the bucket holds nothing else under music/).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const id = (await params).id;
  if (!/^[A-Za-z0-9-]{4,64}$/.test(id)) return NextResponse.json({ error: "No such song." }, { status: 400 });
  const file = await (await videoBucket()).get(songKey(id)).catch(() => null);
  if (!file) return NextResponse.json({ error: "Pick this song again." }, { status: 404 });
  return new Response(file.body, { headers: { "content-type": "audio/mpeg", "content-length": String(file.size), "cache-control": "private, max-age=86400" } });
}
