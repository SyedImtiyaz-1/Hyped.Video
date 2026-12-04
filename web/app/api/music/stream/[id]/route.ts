import { NextResponse } from "next/server";
import { songStream, musicError } from "@/lib/epidemic";
import { requireUser } from "@/lib/user";

// A song's preview stream: an HLS address on Epidemic's CDN, asked only when someone presses play.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  try {
    return NextResponse.json({ url: await songStream(user.id, (await params).id) });
  } catch (e) {
    return musicError(e);
  }
}
