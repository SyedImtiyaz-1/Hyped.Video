import { NextResponse } from "next/server";
import { adminUser, inviteMember, removeMember, type SkillRole } from "@/lib/skills";

/** Invites someone to the skills team (or changes their role): `{ email, role }`. Admins only. */
export async function POST(req: Request) {
  const user = await adminUser();
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { email?: unknown; role?: unknown } | null;
  const result = await inviteMember(user, typeof body?.email === "string" ? body.email : "", body?.role as SkillRole);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ email: result.member.email, role: result.member.role });
}

/** Takes someone off the team: `{ email }`. Admins only; nobody removes themselves, so the team keeps an admin. */
export async function DELETE(req: Request) {
  const user = await adminUser();
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email) return NextResponse.json({ error: "Say who to remove." }, { status: 400 });
  if (email === user.email?.trim().toLowerCase()) return NextResponse.json({ error: "You can't remove yourself." }, { status: 400 });
  await removeMember(email);
  return NextResponse.json({ ok: true });
}
