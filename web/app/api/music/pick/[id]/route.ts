import { NextResponse } from "next/server";
import { pickSong, musicError } from "@/lib/epidemic";
import { requireUser } from "@/lib/user";

// Picks a song for an edit: its file kept in the private bucket (downloaded the first time), and its details to save.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  try {
    const { moods: _moods, vocals: _vocals, ...song } = await pickSong(user.id, (await params).id);
    return NextResponse.json({ song });
  } catch (e) {
    return musicError(e);
  }
}
