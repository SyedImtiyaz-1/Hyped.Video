// Ask AI's agent, one request at a time (reel-agent.ts; the plan: docs/ASK_AI_AGENT.md). The web route (and the eval
// script, scripts/eval-agent.ts) gives it the reel, the ask and a way to ask the model; it runs the model's turns and the
// tools (runAgentTool, on a copy of the draft), and ends with a plan for the creator to approve, a question, or the
// changes it made with a closing message. Approving sends the plan back: its changes are made here (cuts last), checked,
// fixed in at most two rounds, and returned for the editor to apply as one answer.
import { AGENT_LIMITS, agentAfterPlan, agentBrief, agentReview, checkEdit, cleanApproved, orderPlanOps, runAgentTool, type AgentCheck, type AgentEngine, type AgentEnd, type AgentMessage, type AgentPhase, type AgentPlan, type AgentResult, type AgentState, type AgentTurn, type AgentTurnInput, type FindFootage } from "./reel-agent";
import { applyChatOps, chatContext, type ChatDraft, type ChatFrame, type ChatOp, type ChatTurn } from "./reel-chat";
import type { VideoSource } from "./reel";

/** What the editor gets back: changes made (with a reply), a plan to approve, or a question; and what it did. */
export type AgentResponse = { trace: string[]; engine: AgentEngine } & ({ kind: "done"; reply: string; ops: ChatOp[]; checked?: AgentCheck[] } | { kind: "plan"; reply: string; plan: AgentPlan; ops: ChatOp[] } | { kind: "ask"; question: string; options: string[]; ops: ChatOp[] });

export type AgentRun = {
  engine: AgentEngine;
  draft: ChatDraft;
  video?: VideoSource | null;
  /** The playhead on the recording's clock. */
  playhead: number;
  /** The reel as the model reads it, with what's picked. */
  context: string;
  message: string;
  history: ChatTurn[];
  frames: ChatFrame[];
  smallEdits: boolean;
  approve?: unknown;
  findFootage?: FindFootage;
  /** For the server's log: tokens a run took. */
  label: string;
  /** One model turn: the render Worker, local development's keys, or the eval script's (null: no model to ask). */
  step: (input: AgentTurnInput) => Promise<AgentTurn | null>;
  /** Told the tokens the request took, when it ends. */
  usage?: (tokens: { input: number; output: number }) => void;
};

/** The model's turns and the tools, until the request ends (or runs out of turns or tool calls). */
async function loop(phase: AgentPhase, state: AgentState, messages: AgentMessage[], run: AgentRun, usage: { input: number; output: number }): Promise<AgentEnd | null> {
  let calls = 0;
  // The review compares settings with the request: it needs less thought than planning, and answers sooner with less.
  const effort = phase === "review" ? "low" : "medium";
  for (let turn = 0; turn < AGENT_LIMITS.turns; turn++) {
    const answer = await run.step({ engine: run.engine, phase, messages, effort });
    if (!answer) throw new Error("unavailable");
    usage.input += answer.inputTokens;
    usage.output += answer.outputTokens;
    messages.push({ role: "assistant", engine: answer.engine, text: answer.text, calls: answer.calls, raw: answer.raw });
    if (answer.stop === "refusal") return { kind: "finish", reply: "I can't help with that one. Try asking for the edit in other words." };
    if (!answer.calls.length) return { kind: "finish", reply: answer.text.trim().slice(0, 600) };
    const results: AgentResult[] = [];
    let end: AgentEnd | null = null;
    for (const call of answer.calls) {
      if (++calls > AGENT_LIMITS.calls) {
        results.push({ id: call.id, content: `That's the most tool calls for one request: call ${phase === "plan" ? "finish" : "report"} now and say what's left.`, error: true });
        continue;
      }
      const result = await runAgentTool(call.name, call.input, state, run.findFootage);
      results.push({ id: call.id, content: result.content, ...(result.error ? { error: true } : {}) });
      end ??= result.end ?? null;
    }
    if (end) return end;
    messages.push({ role: "tool", results });
  }
  return null;
}

/** The chat so far as the model reads it (plans as their text), then the reel and the ask with its frames. */
function opening(run: AgentRun, text: string, frames: ChatFrame[] = run.frames): AgentMessage[] {
  return [
    ...run.history.map((t): AgentMessage => (t.from === "you" ? { role: "user", text: t.text } : { role: "assistant", engine: run.engine, text: t.answer ? `Answer ${t.answer}${t.undone ? " (undone)" : ""}: ${t.text}` : t.text, calls: [] })),
    { role: "user", text, frames },
  ];
}

/** One Ask AI request through the agent: plan (or a small edit, or a question), or an approved plan made. */
export async function runAgent(run: AgentRun): Promise<AgentResponse> {
  const usage = { input: 0, output: 0 };
  const state: AgentState = { phase: run.approve ? "fix" : "plan", draft: run.draft, video: run.video, playhead: run.playhead, smallEdits: run.smallEdits, made: [], left: [], trace: [] };
  try {
    if (!run.approve) {
      const end = await loop("plan", state, opening(run, agentBrief({ context: run.context, message: run.message, smallEdits: run.smallEdits })), run, usage);
      if (end?.kind === "plan") return { kind: "plan", reply: end.reply, plan: end.plan, ops: state.made, trace: state.trace, engine: run.engine };
      if (end?.kind === "ask") return { kind: "ask", question: end.question, options: end.options, ops: state.made, trace: state.trace, engine: run.engine };
      let reply = end?.kind === "finish" && end.reply ? end.reply : state.made.length ? "Done." : "I couldn't work that one out. Try saying it another way.";
      let checked: AgentCheck[] | undefined;
      // A small edit made without a plan is checked too: each part of the request against the reel now, fixed if missed.
      // Not an undo alone: the editor makes it (the draft here can't show it), and the model has already said so.
      if (state.made.some((op) => op.op !== "undo_answer")) {
        const review = await check(run, state, usage, agentReview({ message: run.message, made: state.made.map(describeOp), left: state.left, issues: checkEdit(state.draft, state.video), reply }), true);
        if (review) ({ reply, checked } = { reply: review.reply || reply, checked: review.checked });
      }
      return { kind: "done", reply: withLeft(reply, state.left), ops: state.made, trace: state.trace, engine: run.engine, ...(checked?.length ? { checked } : {}) };
    }

    // An approved plan: its changes made here, cuts last, then checked and fixed.
    const plan = cleanApproved(run.approve, state);
    if (!plan) return { kind: "done", reply: "None of the plan's steps can be made on the reel as it is now. Ask again and I'll plan it afresh.", ops: [], trace: [], engine: run.engine };
    let ops = orderPlanOps(plan.steps.flatMap((s) => s.ops));
    if (ops.some((op) => op.op === "add_broll" || op.op === "swap_broll")) {
      if (run.findFootage) {
        const found = await run.findFootage(ops, state.draft);
        ops = found.ops;
        if (found.missing.length) state.left.push(`no stock footage found for ${found.missing.map((q) => `"${q}"`).join(", ")}`);
      } else {
        ops = ops.filter((op) => op.op !== "add_broll" && op.op !== "swap_broll");
        state.left.push("stock B-roll (it needs the clip uploaded)");
      }
    }
    state.draft = applyChatOps(state.draft, ops.filter((op) => op.op !== "undo_answer"));
    state.made.push(...ops);
    state.trace.push(`Made ${plan.steps.length} approved step${plan.steps.length === 1 ? "" : "s"} (${ops.length} change${ops.length === 1 ? "" : "s"})`);
    const issues = checkEdit(state.draft, state.video);
    state.trace.push(issues.length ? `Checked the reel: ${issues.length} to fix` : "Checked the reel: all good");
    const made = plan.steps.map((s) => s.what);
    const review = await check(run, state, usage, agentAfterPlan({ message: run.message, plan, made, left: state.left, issues }), false);
    return { kind: "done", reply: withLeft(review?.reply || `Done: ${made.join("; ")}.`, state.left), ops: state.made, trace: state.trace, engine: run.engine, ...(review?.checked?.length ? { checked: review.checked } : {}) };
  } finally {
    run.usage?.(usage);
    console.log(`[ask-ai-agent] ${run.label}: ${run.engine}, ${state.made.length} changes, ${usage.input}+${usage.output} tokens, ${state.trace.length} steps`);
  }
}

/**
 * The agent checks its own work, as Cardboard's does: the request against the reel as it is now, each part done or not,
 * with fixes for what didn't land (small ones only after a small edit). Not the video's frames (they show it before
 * the changes), but the creator's own pictures to match, if any, so "like this" is checked against them.
 */
async function check(run: AgentRun, state: AgentState, usage: { input: number; output: number }, brief: string, small: boolean): Promise<{ reply: string; checked?: AgentCheck[] } | null> {
  state.phase = "review";
  state.small = small;
  try {
    const end = await loop("review", state, opening(run, `${brief}\n\nThe reel now:\n${chatContext(state.draft, run.playhead, run.video)}`, run.frames.filter((f) => f.reference)), run, usage);
    return end?.kind === "finish" ? { reply: end.reply, checked: end.checked } : null;
  } catch (err) {
    // The changes made stand even when the check fails.
    console.error(`[ask-ai-agent] ${run.label}: check`, err);
    return null;
  }
}

/** A change in a few words, for the check's brief. */
const describeOp = (op: ChatOp) => {
  const { op: name, ...rest } = op;
  return `${name.replace(/_/g, " ")} ${JSON.stringify(rest).slice(0, 200)}`;
};

const withLeft = (reply: string, left: string[]) => (left.length && !/footage|b-roll/i.test(reply) ? `${reply} (Left out: ${left.join("; ")}.)` : reply);
