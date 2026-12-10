// A clip handed from one page to the next in this tab (the prompt box to the editor on a clip from this computer):
// kept in memory, which a navigation inside the app keeps, so even a big file opens at once without being copied. A
// reload loses it, and the editor asks for the clip again.
let handed: File | null = null;

/** What was said to Ask AI in the empty editor before the clip, going with it: the messages, and a request kept for the clip. */
export type HandedChat = { messages: { from: "you" | "ai"; text: string }[]; ask?: string };
let said: HandedChat | null = null;
const CLIPPER_BATCH = "hyped:clipper:batch";
const CLIPPER_OPEN = "hyped:clipper:open";

export function handClip(file: File, chat?: HandedChat) {
  handed = file;
  said = chat ?? null;
  // A clip handed on its own isn't one of the Clipper's: the Library shows no earlier batch with it (the Clipper keeps its
  // batch right after handing its clip).
  try {
    sessionStorage.removeItem(CLIPPER_BATCH);
    sessionStorage.removeItem(CLIPPER_OPEN);
  } catch {}
}

export function takeClip(): File | null {
  const file = handed;
  handed = null;
  return file;
}

/** The conversation handed with the clip, once. */
export function takeChat(): HandedChat | null {
  const chat = said;
  said = null;
  return chat;
}

/** A clip the Clipper cut in this tab (local development: a file on this computer), for the editor's Library. */
export type ClipperClip = { title: string; path: string; length: number; thumb: string };


/** The clips picked and cut together, kept for this tab, so the editor's Library shows them all; `open` is the one opening. */
export function keepClipperClips(clips: ClipperClip[], open: string) {
  try {
    sessionStorage.setItem(CLIPPER_BATCH, JSON.stringify(clips));
    sessionStorage.setItem(CLIPPER_OPEN, open);
  } catch {}
}

/** The path of the Clipper's clip open in the editor (this tab), or null. */
export function clipperOpen(): string | null {
  try {
    return sessionStorage.getItem(CLIPPER_OPEN);
  } catch {
    return null;
  }
}

export function clipperClips(): ClipperClip[] {
  try {
    const kept = JSON.parse(sessionStorage.getItem(CLIPPER_BATCH) ?? "[]") as ClipperClip[];
    return Array.isArray(kept) ? kept.filter((c) => typeof c?.path === "string" && typeof c.title === "string") : [];
  } catch {
    return [];
  }
}

/** A path's file name, either slash. */
export const fileName = (path: string) => path.split(/[\/]/).pop() ?? path;
