import { NextResponse } from "next/server";
import { findSongs, musicError } from "@/lib/epidemic";
import { requireUser } from "@/lib/user";

// The music library's songs (docs/MUSIC_LIBRARY.md): a search (?q, ?mood) or a collection's (?collection), 30 a page (?offset).
export async function GET(req: Request) {
  const user = await requireUser();
  const p = new URL(req.url).searchParams;
  try {
    return NextResponse.json(await findSongs(user.id, { q: p.get("q") ?? undefined, mood: p.get("mood") ?? undefined, collection: p.get("collection") ?? undefined, offset: Number(p.get("offset") ?? 0) || 0 }));
  } catch (e) {
    return musicError(e);
  }
}
