import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { reviewStep, skillsUser, type ReviewAction } from "@/lib/skills";

const ACTIONS: readonly ReviewAction[] = ["submit", "withdraw", "approve", "changes"];

/**
 * A version's review (lib/skills.ts, reviewStep): `submit` or `withdraw` by its author, `approve` or `changes` (with a
 * note) by an admin who didn't write it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ skill: string; version: string }> }) {
  const user = await skillsUser();
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { skill, version } = await params;
  const n = Number(version);
  const body = (await req.json().catch(() => null)) as { action?: unknown; note?: unknown } | null;
  const action = ACTIONS.find((a) => a === body?.action);
  if (!Number.isInteger(n) || !action) return NextResponse.json({ error: "That request couldn't be read." }, { status: 400 });
  const row = await (await getDb()).skillVersion.findUnique({ where: { skillId_version: { skillId: skill, version: n } }, select: { id: true } });
  if (!row) return NextResponse.json({ error: "Version not found" }, { status: 404 });
  const result = await reviewStep(user, row.id, action, typeof body?.note === "string" ? body.note : null);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
