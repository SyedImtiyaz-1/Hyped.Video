// The skills pipeline's server side (docs/SKILLS_PIPELINE.md, step 1): versions of each skill saved as JSON packs in
// the private VIDEOS bucket (skills/<skill>/v<n>.json, never served by serveMedia) with a row each in SkillVersion.
// For the skills team: ADMIN_USER_IDS and the people invited on the Team page (SkillMember). In local `next dev` the
// bucket is next dev's own R2, which is all step 1 needs; step 2 hands a version to the render Worker.
//
// Who does what (Taibanaz, 1 Dec 2026): a contributor reads every skill, starts drafts, edits and discards their own,
// imports single folders, and submits a draft for review; an admin can also edit any draft, review others' versions
// (approve, or ask for changes), import the baseline as live, and manage the team. Nobody reviews their own version.
import { lintSkill, skillPackKey, skillSlot, type SkillLint, type SkillPack } from "@launchreel/core/skills";
import { getDb } from "./db";
import { isDemo } from "./demo";
import { videoBucket } from "./reel-uploads";
import { isAdmin, requireUser } from "./user";

export type SkillRole = "admin" | "contributor";
export const SKILL_ROLES: readonly SkillRole[] = ["contributor", "admin"];
type DbUser = Awaited<ReturnType<typeof requireUser>>;

/** A person's role on the skills team, or null: ADMIN_USER_IDS are admins; others by their sign-in email's invite. */
export async function skillRole(user: Pick<DbUser, "id" | "email">): Promise<SkillRole | null> {
  if (isDemo) return null;
  if (isAdmin(user.id)) return "admin";
  const email = user.email?.trim().toLowerCase();
  if (!email) return null;
  const member = await (await getDb()).skillMember.findUnique({ where: { email } }).catch(() => null);
  return member ? (member.role === "admin" ? "admin" : "contributor") : null;
}

/** The signed-in member of the skills team with their role, or null for anyone else (and in demo mode). */
export async function skillsUser(): Promise<(DbUser & { role: SkillRole }) | null> {
  if (isDemo) return null;
  const user = await requireUser().catch(() => null);
  const role = user ? await skillRole(user) : null;
  return user && role ? { ...user, role } : null;
}

/** The signed-in skills admin, or null for contributors and everyone else. */
export async function adminUser() {
  const user = await skillsUser();
  return user?.role === "admin" ? user : null;
}

/** Whether this person may change a draft: its author, or an admin. */
export const canEdit = (user: { id: string; role: SkillRole }, row: { authorId: string; status: string }) =>
  row.status === "draft" && (user.role === "admin" || row.authorId === user.id);

/** Whether this person may review a version: an admin who didn't write it, while it waits for review. */
export const canReview = (user: { id: string; role: SkillRole }, row: { authorId: string; status: string }) =>
  row.status === "review" && user.role === "admin" && row.authorId !== user.id;

export type ReviewAction = "submit" | "withdraw" | "approve" | "changes";

/**
 * A step in a version's review: its author (or an admin) submits a draft whose check passes, or takes it back while it
 * waits; an admin who didn't write it approves it or sends it back to draft with a note saying what to change.
 */
export async function reviewStep(user: { id: string; role: SkillRole; email?: string | null }, versionId: string, action: ReviewAction, note: string | null) {
  const db = await getDb();
  const row = await db.skillVersion.findUnique({ where: { id: versionId } });
  if (!row) return { error: "Version not found", status: 404 } as const;
  const mine = row.authorId === user.id;
  const clean = note?.trim().slice(0, 500) || null;
  // Each step moves only from the status it expects (updateMany with it in the filter), so two clicks can't both land.
  const move = async (from: string, data: Parameters<typeof db.skillVersion.update>[0]["data"]) => {
    const { count } = await db.skillVersion.updateMany({ where: { id: row.id, status: from }, data });
    return count ? ({ ok: true } as const) : ({ error: "Someone changed this version just now. Reload and try again.", status: 409 } as const);
  };
  switch (action) {
    case "submit": {
      if (row.status !== "draft") return { error: "Only a draft can be sent for review.", status: 409 } as const;
      if (!mine && user.role !== "admin") return { error: "Only its author can send this draft.", status: 403 } as const;
      if (!(row.lint as unknown as SkillLint).ok) return { error: "Fix what the check found first, then send it.", status: 400 } as const;
      return move("draft", { status: "review", submittedAt: new Date(), reviewedBy: null, reviewNote: null });
    }
    case "withdraw":
      if (row.status !== "review") return { error: "It isn't waiting for review.", status: 409 } as const;
      if (!mine && user.role !== "admin") return { error: "Only its author can take it back.", status: 403 } as const;
      return move("review", { status: "draft", submittedAt: null });
    case "approve":
    case "changes": {
      if (!canReview({ id: user.id, role: user.role }, row)) {
        return { error: mine ? "Someone other than its author reviews a version." : row.status !== "review" ? "It isn't waiting for review." : "Only an admin reviews.", status: 403 } as const;
      }
      if (action === "changes" && !clean) return { error: "Say what to change.", status: 400 } as const;
      const reviewer = user.email?.split("@")[0] ?? user.id;
      return move("review", action === "approve" ? { status: "approved", reviewedBy: reviewer, reviewNote: clean } : { status: "draft", reviewedBy: reviewer, reviewNote: clean, submittedAt: null });
    }
  }
}

export async function readPack(key: string): Promise<SkillPack | null> {
  const object = await (await videoBucket()).get(key);
  return object ? (JSON.parse(await object.text()) as SkillPack) : null;
}

async function writePack(key: string, pack: SkillPack) {
  await (await videoBucket()).put(key, JSON.stringify(pack), { httpMetadata: { contentType: "application/json" } });
}

/** The Skill row for a slot, made on first use. */
async function ensureSkill(skillId: string) {
  const slot = skillSlot(skillId);
  if (!slot) throw new Error(`No skill "${skillId}"`);
  const db = await getDb();
  return db.skill.upsert({ where: { id: slot.id }, update: {}, create: { id: slot.id, name: slot.name } });
}

const lintFields = (lint: SkillLint, pack: SkillPack) => ({
  bytes: lint.bytes,
  fileCount: Object.keys(pack.files).length,
  lint: lint as unknown as object,
  tools: lint.tools,
});

/**
 * A new version of a skill: the next number, its pack in R2, its lint. `live` records it as what production runs
 * today (the brag-slim baseline), which points the skill's live pointer at it when it has none.
 */
export async function createVersion(input: { skillId: string; pack: SkillPack; author: { id: string; name: string | null }; note?: string | null; parentId?: string | null; live?: boolean }) {
  await ensureSkill(input.skillId);
  const db = await getDb();
  const lint = lintSkill(input.pack);
  // Two saves at once could take the same number: the unique index refuses the second, which then retries.
  for (let attempt = 0; attempt < 3; attempt++) {
    const last = await db.skillVersion.findFirst({ where: { skillId: input.skillId }, orderBy: { version: "desc" }, select: { version: true } });
    const version = (last?.version ?? 0) + 1;
    const r2Key = skillPackKey(input.skillId, version);
    try {
      const row = await db.skillVersion.create({
        data: {
          skillId: input.skillId,
          version,
          folder: input.pack.folder,
          r2Key,
          parentId: input.parentId ?? null,
          authorId: input.author.id,
          authorName: input.author.name,
          note: input.note?.trim().slice(0, 500) || null,
          status: input.live ? "live" : "draft",
          ...lintFields(lint, input.pack),
        },
      });
      await writePack(r2Key, input.pack);
      if (input.live) {
        await db.skillLive.upsert({
          where: { skillId: input.skillId },
          update: {},
          create: { skillId: input.skillId, liveVersionId: row.id, changedBy: input.author.id, reason: "Recorded as the baseline production runs" },
        });
      }
      return row;
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002" || attempt === 2) throw err;
    }
  }
  throw new Error("Couldn't number the version");
}

/** Saves a draft's files and note in place (only drafts change; every other version is kept as it was). */
export async function saveDraft(versionId: string, pack: SkillPack, note: string | null) {
  const db = await getDb();
  const row = await db.skillVersion.findUnique({ where: { id: versionId } });
  if (!row) return { error: "Version not found", status: 404 } as const;
  if (row.status !== "draft") return { error: "Only a draft can change. Start a new draft from this version.", status: 409 } as const;
  const lint = lintSkill(pack);
  await writePack(row.r2Key, pack);
  const saved = await db.skillVersion.update({
    where: { id: versionId },
    data: { folder: pack.folder, note: note?.trim().slice(0, 500) || null, ...lintFields(lint, pack) },
  });
  return { version: saved, lint } as const;
}

/** Throws a draft away: its row and its pack. */
export async function discardDraft(versionId: string) {
  const db = await getDb();
  const row = await db.skillVersion.findUnique({ where: { id: versionId } });
  if (!row) return { error: "Version not found", status: 404 } as const;
  if (row.status !== "draft") return { error: "Only a draft can be discarded.", status: 409 } as const;
  // deleteMany, not delete: a second click that arrives after the first has removed it finds nothing, not an error.
  const { count } = await db.skillVersion.deleteMany({ where: { id: versionId, status: "draft" } });
  if (!count) return { error: "Version not found", status: 404 } as const;
  await (await videoBucket()).delete(row.r2Key);
  return { ok: true } as const;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Invites someone to the skills team by email, or changes their role if they're on it already. */
export async function inviteMember(by: { email?: string | null; id: string }, email: string, role: SkillRole) {
  const clean = email.trim().toLowerCase();
  if (!EMAIL.test(clean) || clean.length > 200) return { error: "That doesn't look like an email address.", status: 400 } as const;
  if (!SKILL_ROLES.includes(role)) return { error: "Pick Contributor or Admin.", status: 400 } as const;
  const member = await (await getDb()).skillMember.upsert({
    where: { email: clean },
    update: { role },
    create: { email: clean, role, invitedBy: by.email?.split("@")[0] ?? by.id },
  });
  return { member } as const;
}

/** Takes someone off the skills team (their versions stay, with their name on them). */
export async function removeMember(email: string) {
  await (await getDb()).skillMember.deleteMany({ where: { email: email.trim().toLowerCase() } });
  return { ok: true } as const;
}

/** The author's name for a version: their email's name, as admins have no display name of their own here. */
export const authorName = (user: { email?: string | null }) => user.email?.split("@")[0] ?? null;
