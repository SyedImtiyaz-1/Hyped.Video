// Ask AI's agent against its eval set (docs/evals/ask-ai-agent.jsonl; the plan: docs/ASK_AI_AGENT.md).
//
//   npm run eval:agent                      prints what a run would cost, and stops
//   npm run eval:agent -- --yes             runs every request on OpenAI (the default engine)
//   npm run eval:agent -- --engine claude --only bigger,cut-pauses --yes
//
// Each request runs through the same loop the editor's Ask AI uses (packages/core/src/agent-run.ts) with the root .env's
// keys, on one sample reel (below). A plan is approved whole, as a creator pressing Approve all; then the checks run on
// the reel as it ends up. Prints pass/fail per check, the steps it took, tokens and cost. A run spends model credit:
// ask Syed before running the full set on Claude, with the estimate this prints first.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { agentTurn } from "@launchreel/core/agent-models";
import { runAgent, type AgentResponse } from "@launchreel/core/agent-run";
import { applyChatOps, blankEdit, chatContext, resolveLook, trimmedWords, onCutTimeline, type AgentEngine, type ChatDraft, type ChatOp } from "@launchreel/core";

type Checks = Record<string, unknown>;
type Case = { id: string; message: string; smallEdits?: boolean; checks: Checks };

const root = resolve(import.meta.dirname, "..");
const env = readFileSync(resolve(root, ".env"), "utf8");
const envKey = (name: string) => process.env[name] ?? new RegExp(`^${name}=(.*)$`, "m").exec(env)?.[1]?.trim().replace(/^["']|["']$/g, "");

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const engine: AgentEngine = arg("engine") === "claude" ? "claude" : "openai";
const only = arg("only")?.split(",");
const limit = Number(arg("limit") ?? Infinity);
const cases = readFileSync(resolve(root, "docs/evals/ask-ai-agent.jsonl"), "utf8")
  .split(/\r?\n/)
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as Case)
  .filter((c) => !only || only.includes(c.id))
  .slice(0, limit);

// Per million tokens: Claude Opus 5.5's list price; OpenAI's from EVAL_OPENAI_PRICE="in,out" (unknown otherwise).
const PRICE: Record<AgentEngine, [number, number] | null> = {
  claude: [4, 20],
  openai: process.env.EVAL_OPENAI_PRICE ? (process.env.EVAL_OPENAI_PRICE.split(",").map(Number) as [number, number]) : null,
};
// Measured on OpenAI (3 Dec 2026): about 22,500 input tokens a model turn (the prompt and the reel), 2-4 turns a request.
const PER_CASE = { input: 70_000, output: 2_500 };
const price = PRICE[engine];
const estimate = price ? (cases.length * (PER_CASE.input * price[0] + PER_CASE.output * price[1])) / 1e6 : null;
console.log(`${cases.length} requests on ${engine}: about ${(cases.length * PER_CASE.input).toLocaleString("en-US")} input and ${(cases.length * PER_CASE.output).toLocaleString("en-US")} output tokens${estimate !== null ? `, about $${estimate.toFixed(2)} at most (less with caching)` : " (set EVAL_OPENAI_PRICE=\"in,out\" per million tokens for a dollar figure)"}.`);
if (!args.includes("--yes")) {
  console.log("Nothing run. Add --yes to run it (it spends model credit).");
  process.exit(0);
}
const keys = { openai: envKey("OPENAI_API_KEY"), openaiBase: envKey("OPENAI_BASE_URL"), anthropic: envKey("ANTHROPIC_API_KEY") };
if (engine === "claude" ? !keys.anthropic : !keys.openai) {
  console.error(`Add ${engine === "claude" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY"} to the root .env.`);
  process.exit(1);
}

// The sample reel: 34 spoken words, a long pause after "thing.", an "um" (word 18), numbers at words 7, 22 and 26.
const SCRIPT = "So here's the thing. Most people waste 3 hours a day on email. I built a tool that um cuts that to 20 minutes. It costs 9 dollars a month. Try it free today.";
let t = 0.3;
const words = SCRIPT.split(" ").map((w, i) => {
  const start = t;
  t += 0.42 + (i === 3 ? 1.6 : 0);
  return { text: w, start, end: start + 0.36 };
});
const DRAFT: ChatDraft = { options: { style: "bold", look: {}, fonts: ["classic"], emojis: false, zooms: false, sfx: false, hook: false }, edit: blankEdit(Math.round((t + 0.5) * 10) / 10, 1080, 1920, words) };

const HINGLISH = /\b(karo|kar|diya|diye|kiya|kiye|hai|hain|ko|ka|ki|ke|mein|me|aur|nahi|sirf|rakha|lagaya|lagaye|hataya|aapki|aapke|bana|banaya|dekho|thoda|abhi)\b/i;
const lang = (text: string) => (/[ऀ-ॿ]/.test(text) ? "hindi" : HINGLISH.test(text) ? "hinglish" : "en");
const cmp = (actual: unknown, expected: unknown) => {
  if (typeof expected === "string" && /^[<>]=?-?\d/.test(expected)) {
    const n = Number(expected.replace(/^[<>]=?/, ""));
    const a = Number(actual ?? 0);
    return expected.startsWith(">=") ? a >= n : expected.startsWith("<=") ? a <= n : expected.startsWith(">") ? a > n : a < n;
  }
  return typeof expected === "string" ? String(actual).toLowerCase() === expected.toLowerCase() : actual === expected;
};

/** Each check on the reel as it ends up: its name, and whether it passed (with what was there when it didn't). */
function check(checks: Checks, first: AgentResponse, last: AgentResponse, draft: ChatDraft, ops: ChatOp[]): [string, boolean, string?][] {
  const look = resolveLook(draft.options.style, draft.options.look) as unknown as Record<string, unknown>;
  const { edit, options } = draft;
  const reply = last.kind === "ask" ? last.question : last.reply;
  const out: [string, boolean, string?][] = [];
  const gone = new Set([...trimmedWords(edit.words, edit.trims), ...edit.hidden]);
  const near = (at: number, within: number) => onCutTimeline(edit).sounds.some((s) => Math.abs(s.at - at) <= within) || (at < 0.5 && Boolean(edit.hookSound));
  for (const [name, want] of Object.entries(checks)) {
    const w = want as never;
    switch (name) {
      case "kind": out.push([`kind ${w}`, first.kind === w, first.kind]); break;
      case "kindIn": out.push([`kind in ${(w as string[]).join("/")}`, (w as string[]).includes(first.kind), first.kind]); break;
      case "lang": out.push([`reply in ${w}`, lang(reply) === w, reply.slice(0, 80)]); break;
      case "look": for (const [k, v] of Object.entries(w as object)) out.push([`look ${k} ${v}`, cmp(look[k], v), String(look[k])]); break;
      case "lookChange": for (const [k, v] of Object.entries(w as object)) out.push([`look change ${k} ${v}`, cmp((options.look as Record<string, unknown>)[k], v), String((options.look as Record<string, unknown>)[k])]); break;
      case "lookChanged": for (const k of w as string[]) out.push([`look ${k} changed`, (options.look as Record<string, unknown>)[k] !== undefined]); break;
      case "anyChange": out.push(["something changed", ops.length > 0]); break;
      case "noChanges": out.push(["nothing changed", ops.length === 0, `${ops.length} changes`]); break;
      case "zoomsOn": for (const word of w as number[]) out.push([`punch-in on word ${word}`, edit.zooms.some((z) => z.word === word)]); break;
      case "emojiOn": for (const word of w as number[]) out.push([`emoji on word ${word}`, edit.emojis.some((e) => e.word === word)]); break;
      case "emojisAtLeast": out.push([`${w}+ emojis`, edit.emojis.length >= w || (options.emojis && edit.emojis.length >= w), String(edit.emojis.length)]); break;
      case "trimsAtLeast": out.push([`${w}+ cuts`, edit.trims.length >= w, String(edit.trims.length)]); break;
      case "cutDurationAtMost": out.push([`at most ${w}s after cuts`, onCutTimeline(edit).duration <= w, onCutTimeline(edit).duration.toFixed(1)]); break;
      case "wordGone": out.push([`word ${w} cut or hidden`, gone.has(w)]); break;
      case "hidden": for (const word of w as number[]) out.push([`word ${word} hidden`, edit.hidden.includes(word)]); break;
      case "hook": out.push([`hook ${w ? "on" : "off"}`, Boolean(options.hook && edit.hook) === w, edit.hook]); break;
      case "hookSound": out.push(["hook sound", Boolean(edit.hookSound) === w, String(edit.hookSound)]); break;
      case "captions": out.push([`captions ${w ? "on" : "off"}`, (options.captions !== false) === w]); break;
      case "music": out.push([`music ${w}`, edit.audio.music?.track === w, String(edit.audio.music?.track)]); break;
      case "musicVolume": out.push([`music volume ${w}`, cmp(edit.audio.music?.volume, w), String(edit.audio.music?.volume)]); break;
      case "soundNear": out.push([`a sound near ${(w as { at: number }).at}s`, near((w as { at: number }).at, (w as { within: number }).within)]); break;
      case "soundNearWord": {
        const at = edit.words[w as number].start;
        out.push([`a sound near word ${w}`, edit.sounds.some((s) => Math.abs(s.at - at) <= 1.5)]);
        break;
      }
      case "grayscale": out.push(["black and white", edit.picture.filter === "bw" || edit.picture.filter === "noir" || edit.picture.adjust?.saturation === -100, `${edit.picture.filter} sat ${edit.picture.adjust?.saturation}`]); break;
      case "adjust": for (const [k, v] of Object.entries(w as object)) out.push([`${k} ${v}`, cmp((edit.picture.adjust as Record<string, number>)?.[k], v), String((edit.picture.adjust as Record<string, number>)?.[k])]); break;
      case "filterIn": out.push([`look in ${(w as string[]).join("/")}`, (w as string[]).includes(edit.picture.filter), edit.picture.filter]); break;
      case "picture": for (const [k, v] of Object.entries(w as object)) out.push([`picture ${k} ${v}`, (edit.picture as unknown as Record<string, unknown>)[k] === v]); break;
      case "transitionsAtLeast": out.push([`${w}+ transitions`, edit.transitions.length >= w, String(edit.transitions.length)]); break;
      case "effectsAtLeast": out.push([`${w}+ effects`, edit.effects.length >= w, String(edit.effects.length)]); break;
      case "wordTextIncludes": for (const [k, v] of Object.entries(w as object)) out.push([`word ${k} says ${v}`, edit.words[Number(k)].text.toLowerCase().includes(String(v).toLowerCase()), edit.words[Number(k)].text]); break;
      default: out.push([`unknown check ${name}`, false]);
    }
  }
  return out;
}

const totals = { input: 0, output: 0, passed: 0, checks: 0, cases: 0 };
for (const c of cases) {
  const usage = { input: 0, output: 0 };
  const base = { engine, draft: DRAFT, playhead: 0, context: chatContext(DRAFT, 0), message: c.message, history: [], frames: [], smallEdits: c.smallEdits ?? true, label: c.id, step: (input: Parameters<typeof agentTurn>[0]) => agentTurn(input, keys), usage: (u: { input: number; output: number }) => ((usage.input += u.input), (usage.output += u.output)) };
  let first: AgentResponse;
  try {
    first = await runAgent(base);
  } catch (err) {
    console.log(`\n✗ ${c.id}: failed (${err instanceof Error ? err.message.slice(0, 160) : err})`);
    totals.cases++;
    continue;
  }
  let ops = [...first.ops];
  let last = first;
  if (first.kind === "plan") {
    last = await runAgent({ ...base, approve: first.plan });
    ops = [...ops, ...last.ops];
  }
  const draft = applyChatOps(DRAFT, ops.filter((op) => op.op !== "undo_answer"));
  const results = check(c.checks, first, last, draft, ops);
  const ok = results.every(([, pass]) => pass);
  totals.input += usage.input;
  totals.output += usage.output;
  totals.passed += ok ? 1 : 0;
  totals.checks += results.length;
  totals.cases++;
  console.log(`\n${ok ? "✓" : "✗"} ${c.id}: "${c.message}" → ${first.kind}${first.kind === "plan" ? ` (${first.plan.steps.length} steps)` : ""}, ${first.trace.length + (last === first ? 0 : last.trace.length)} steps, ${usage.input}+${usage.output} tokens`);
  for (const [name, pass, got] of results) if (!pass) console.log(`    ✗ ${name}${got !== undefined ? ` (got ${got})` : ""}`);
  console.log(`    reply: ${(last.kind === "ask" ? last.question : last.reply).slice(0, 160)}`);
  if (last.kind === "done" && last.checked?.length) console.log(`    checked: ${last.checked.map((x) => `${x.done ? "✓" : "✗"} ${x.asked}${x.note ? ` (${x.note})` : ""}`).join(" | ")}`);
}
const cost = price ? (totals.input * price[0] + totals.output * price[1]) / 1e6 : null;
console.log(`\n${totals.passed}/${totals.cases} requests passed on ${engine}. ${totals.input.toLocaleString("en-US")} input + ${totals.output.toLocaleString("en-US")} output tokens${cost !== null ? `, $${cost.toFixed(2)} at list price` : ""}.`);
process.exit(totals.passed === totals.cases ? 0 : 1);
