import { BROLL_LENGTH, longestShot, needsFootage, parseClip, sameClip, type BrollClip, type ChatOp, type ReelEdit } from "@launchreel/core";
import { searchStock } from "./reel-assistant";

/**
 * B-roll the assistant asked for, found: a stock search for each (four at most a message), and its first clip that's
 * long enough and not in the reel yet attached to the change. A change whose search finds nothing is dropped, and said.
 */
export async function withFootage(ops: ChatOp[], edit: ReelEdit): Promise<{ ops: ChatOp[]; missing: string[] }> {
  const used: BrollClip[] = edit.broll.map((s) => s.clip);
  const portrait = edit.height > edit.width;
  const out: ChatOp[] = [];
  const missing: string[] = [];
  let searches = 0;
  for (const op of ops) {
    if (!needsFootage(op)) {
      out.push(op);
      continue;
    }
    const answer = searches++ < 4 ? await searchStock(op.query, portrait).catch(() => null) : null;
    const need = op.op === "add_broll" ? (op.length ?? BROLL_LENGTH.default) : BROLL_LENGTH.min;
    const clip = (answer?.clips ?? []).map((c) => parseClip(c)).find((c): c is BrollClip => c !== null && longestShot(c) >= need && !used.some((u) => sameClip(u, c)));
    if (!clip) {
      missing.push(op.query);
      continue;
    }
    used.push(clip);
    out.push({ ...op, clip });
  }
  return { ops: out, missing };
}
