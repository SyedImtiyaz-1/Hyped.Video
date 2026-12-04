import type { AgentEngine } from "@launchreel/core/reel-agent";
import type { VoiceId } from "@launchreel/core/voices";

/**
 * The customer's preferences (Settings → Preferences), kept in this browser: the voiceover a new video starts with
 * (null: none), whether pieces dragged on the timeline snap to the playhead, and Ask AI's model (null: the site's
 * default, OpenAI) and whether it makes small edits without a plan. Read after the page is in (an effect),
 * never while it renders on the server.
 */
export type Prefs = { voice: VoiceId | null; snap: boolean; askEngine: AgentEngine | null; smallEdits: boolean };

const KEY = "hyped:prefs";
const DEFAULTS: Prefs = { voice: null, snap: true, askEngine: null, smallEdits: true };

export function readPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULTS;
  }
}

export function writePrefs(change: Partial<Prefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...change }));
  } catch {
    // Storage blocked: the preference lasts this visit only.
  }
}
