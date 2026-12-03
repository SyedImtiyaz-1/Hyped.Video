import { NextResponse } from "next/server";
import { epidemicKey, musicShelves, musicError } from "@/lib/epidemic";
import { requireUser } from "@/lib/user";

// What the music library opens on: its collections and moods; `{ on: false }` where it isn't set up (no API key).
export async function GET() {
  const user = await requireUser();
  if (!epidemicKey()) return NextResponse.json({ on: false });
  try {
    return NextResponse.json({ on: true, ...(await musicShelves(user.id)) });
  } catch (e) {
    return musicError(e);
  }
}
