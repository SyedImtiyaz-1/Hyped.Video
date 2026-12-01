import { NextResponse } from "next/server";
import { addSkill, skillsUser } from "@/lib/skills";

/** Adds a skill (`{ name, about }`) with a starter version 1 draft (lib/skills.ts, addSkill). Anyone on the skills team. */
export async function POST(req: Request) {
  const user = await skillsUser();
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { name?: unknown; about?: unknown } | null;
  const result = await addSkill(user, { name: typeof body?.name === "string" ? body.name : "", about: typeof body?.about === "string" ? body.about : "" });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
