// The skills pipeline's server side (docs/SKILLS_PIPELINE.md, step 1): versions of each skill saved as JSON packs in
// the private VIDEOS bucket (skills/<skill>/v<n>.json, never served by serveMedia) with a row each in SkillVersion.
// For the skills team: ADMIN_USER_IDS and the people invited on the Team page (SkillMember). In local `next dev` the
// bucket is next dev's own R2, which is all step 1 needs; step 2 hands a version to the render Worker.
//
// Who does what (Taibanaz, 1 Dec 2026): a contributor reads every skill, starts drafts, edits and discards their own,
// imports single folders, and submits a draft for review; an admin can also edit any draft, review others' versions
// (approve, or ask for changes), import the baseline as live, and manage the team. Nobody reviews their own version.
import { lintSkill, SKILL_SLOTS, skillPackKey, skillSlot, type SkillLint, type SkillPack, type SkillSlot } from "@launchreel/core/skills";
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

/** The Skill row for a built-in slot, made on first use; a skill the team added already has its row. */
async function ensureSkill(skillId: string) {
  const db = await getDb();
  const slot = skillSlot(skillId);
  if (slot) return db.skill.upsert({ where: { id: slot.id }, update: {}, create: { id: slot.id, name: slot.name } });
  const added = await db.skill.findFirst({ where: { id: skillId, createdBy: { not: null } } });
  if (!added) throw new Error(`No skill "${skillId}"`);
  return added;
}

/** A skill as the pages show it: a built-in slot, or one the team added (Taibanaz, 1 Dec 2026). */
export type SkillInfo = SkillSlot & { added: boolean; addedBy: string | null };

const addedInfo = (row: { id: string; name: string; about: string | null; folder: string | null; createdBy: string | null }): SkillInfo => ({
  id: row.id,
  name: row.name,
  folder: row.folder ?? row.id,
  kind: "scenario",
  about: row.about ?? "",
  added: true,
  addedBy: row.createdBy,
});

/** Every skill: the built-in ones first, then the ones the team added, oldest first. */
export async function allSkills(): Promise<SkillInfo[]> {
  const added = await (await getDb()).skill.findMany({ where: { createdBy: { not: null } }, orderBy: { createdAt: "asc" } });
  return [...SKILL_SLOTS.map((s) => ({ ...s, added: false, addedBy: null })), ...added.map(addedInfo)];
}

/** One skill by its id, built-in or added; null when there's none. */
export async function findSkill(id: string): Promise<SkillInfo | null> {
  const slot = skillSlot(id);
  if (slot) return { ...slot, added: false, addedBy: null };
  const row = await (await getDb()).skill.findFirst({ where: { id, createdBy: { not: null } } });
  return row ? addedInfo(row) : null;
}

// Ids the admin pages use as addresses, which a skill can't take.
const RESERVED = new Set(["new", "team", "import", "economics"]);

/** A skill's id and folder from its name: "Podcast clips" → podcast-clips, hyped-podcast-clips. */
export const skillIdFor = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");

/**
 * Adds a skill: its row, and version 1 as a draft with a starter SKILL.md (its frontmatter's name is the folder, its
 * description what the skill is for, which is how the agent will pick it). Anyone on the skills team; the draft goes
 * through review like any other.
 */
export async function addSkill(user: { id: string; email?: string | null }, input: { name: string; about: string }) {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 40);
  const about = input.about.replace(/\s+/g, " ").trim().slice(0, 300);
  const id = skillIdFor(name);
  if (name.length < 2 || !id) return { error: "Give the skill a name of a few letters.", status: 400 } as const;
  if (about.length < 10) return { error: "Say what the skill is for in a sentence: the agent picks skills by it.", status: 400 } as const;
  if (RESERVED.has(id) || skillSlot(id) || SKILL_SLOTS.some((s) => s.folder === `hyped-${id}`)) return { error: `"${name}" is taken. Pick another name.`, status: 409 } as const;
  const db = await getDb();
  const folder = `hyped-${id}`;
  const by = authorName(user) ?? user.id;
  try {
    await db.skill.create({ data: { id, name, about, folder, createdBy: by } });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return { error: `There's already a skill called "${name}".`, status: 409 } as const;
    throw err;
  }
  const starter = [
    "---",
    `name: ${folder}`,
    `description: ${about}`,
    "---",
    "",
    `# ${name}`,
    "",
    "## When to use it",
    "",
    "Say which videos this skill is for, and which it isn't for.",
    "",
    "## The story",
    "",
    "The scenes in order: what each one shows and says, and how long it runs.",
    "",
    "## The look",
    "",
    "Type, colour, motion and pace. Link a reference file here if it has one.",
    "",
  ].join("\n");
  const row = await createVersion({ skillId: id, pack: { folder, files: { "SKILL.md": starter } }, note: "Added the skill", author: { id: user.id, name: by } });
  return { skillId: id, version: row.version } as const;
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
