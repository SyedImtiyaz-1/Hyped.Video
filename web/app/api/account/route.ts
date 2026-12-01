import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { requireUser } from "@/lib/user";

// The account settings kept on the server, by Settings → Notifications and Profile (Taibanaz, 1 Dec 2026): which emails
// a finished job sends, and whether their videos may appear in "Made with Hyped".
const SWITCHES = ["notifyReady", "notifyFailed", "notifyLowCredits", "notifyNews", "showcaseOk"] as const;
type Switch = (typeof SWITCHES)[number];

/** Changes some of the switches: `{ notifyReady: false }` and so on; anything else in the body is ignored. */
export async function PATCH(req: Request) {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in again, then try." }, { status: 401 });
  if (isDemo) return NextResponse.json({ error: "Demo mode has no account to save to." }, { status: 400 });
  const body = (await req.json().catch(() => null)) as Partial<Record<Switch, unknown>> | null;
  const data: Partial<Record<Switch, boolean>> & { showcaseAt?: Date | null } = {};
  for (const key of SWITCHES) if (typeof body?.[key] === "boolean") data[key] = body[key] as boolean;
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  // When they said yes to the gallery, as a record of it; cleared when they take it back.
  if (data.showcaseOk !== undefined) data.showcaseAt = data.showcaseOk ? new Date() : null;
  const saved = await (await getDb()).user.update({
    where: { id: user.id },
    data,
    select: { notifyReady: true, notifyFailed: true, notifyLowCredits: true, notifyNews: true, showcaseOk: true },
  });
  return NextResponse.json(saved);
}
