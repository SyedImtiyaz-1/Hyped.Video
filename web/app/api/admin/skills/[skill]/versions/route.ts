import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { authorName, createVersion, readPack, skillsUser } from "@/lib/skills";

/**
 * A new draft of a skill, copied from one of its versions (`from`, a version number), so a change is a small diff, with
 * an optional `note` saying what it will change. Anyone on the skills team.
 */
export async function POST(req: Request, { params }: { params: Promise<{ skill: string }> }) {
  const user = await skillsUser();
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { skill } = await params;
  const body = (await req.json().catch(() => null)) as { from?: unknown; note?: unknown } | null;
  const from = Number(body?.from);
  if (!Number.isInteger(from)) return NextResponse.json({ error: "Say which version to start from." }, { status: 400 });
  const db = await getDb();
  const source = await db.skillVersion.findUnique({ where: { skillId_version: { skillId: skill, version: from } } });
  if (!source) return NextResponse.json({ error: "Version not found" }, { status: 404 });
  const pack = await readPack(source.r2Key);
  if (!pack) return NextResponse.json({ error: "That version's files are missing from storage." }, { status: 500 });
  const row = await createVersion({ skillId: skill, pack, parentId: source.id, note: typeof body?.note === "string" ? body.note : null, author: { id: user.id, name: authorName(user) } });
  return NextResponse.json({ version: row.version });
}
