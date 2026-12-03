// Ask AI's agent on the web app's side (the loop itself: packages/core/src/agent-run.ts): what the editor sends, which
// models may run here, and the model turns asked of the render Worker (or local development's keys).
import { isAgentEngine, type AgentEngine } from "@launchreel/core";
import { runAgent as runCore, type AgentRun } from "@launchreel/core/agent-run";
import { z } from "zod";
import { ChatBody } from "./chat-body";
import { anthropicKey } from "./local-openai";
import { askAgentStep } from "./reel-assistant";

export type { AgentResponse } from "@launchreel/core/agent-run";

/** The editor's request: a chat message, plus the engine, whether small edits skip the plan, and a plan approved. */
export const AgentBody = ChatBody.extend({
  engine: z.enum(["openai", "claude"]).optional(),
  smallEdits: z.boolean().default(true),
  approve: z.unknown().optional(),
});

/**
 * Which engines Ask AI may run on here, and the default: OpenAI unless ASK_AI_ENGINE says otherwise; Claude only where
 * ASK_AI_ENGINES lists it (its runs cost more), or in local development with an Anthropic key in the root .env.
 */
export function agentEngines(): { default: AgentEngine; available: AgentEngine[] } {
  const listed = (process.env.ASK_AI_ENGINES ?? "openai").split(",").map((e) => e.trim()).filter(isAgentEngine);
  const available = new Set<AgentEngine>(["openai", ...listed]);
  if (process.env.NODE_ENV === "development" && anthropicKey()) available.add("claude");
  const wanted = process.env.ASK_AI_ENGINE;
  return { default: isAgentEngine(wanted) && available.has(wanted) ? wanted : "openai", available: [...available] };
}

/** The engine for a request: the one asked for when it's available here, else the default. */
export function pickEngine(asked?: AgentEngine): AgentEngine {
  const engines = agentEngines();
  return asked && engines.available.includes(asked) ? asked : engines.default;
}

/** One request through the agent, its model turns asked of the render Worker (or local development's keys). */
export const runAgent = (run: Omit<AgentRun, "step">) => runCore({ ...run, step: askAgentStep });
