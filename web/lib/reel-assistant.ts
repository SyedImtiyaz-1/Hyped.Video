// The reel editor's chat edits and stock B-roll searches, asked of the render Worker (it holds the model and stock keys;
// the web app has none): through the REEL_ASSISTANT service binding in production, or the render Worker's dev routes
// under `next dev`, like uploads.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { parseProjectAnswer, projectChatRequest, type ProjectAnswer, type ProjectChatInput } from "@launchreel/core/project-chat";
import type { ChatFrame, ChatTurn } from "@launchreel/core";
import type { AgentTurn, AgentTurnInput } from "@launchreel/core/agent-models";
import type { FoundClips } from "@launchreel/core/youtube";
import { anthropicKey, localCompletion, openaiBase, openaiKey } from "./local-openai";

export type AssistantAnswer = { reply: string; ops: unknown[]; inputTokens: number; outputTokens: number };
/** Stock clips for a search (checked again by the caller), or why there are none (503 not set up, 429 busy, 502 failed). */
export type StockAnswer = { clips: unknown[]; error?: string; status?: number };

declare global {
  interface CloudflareEnv {
    REEL_ASSISTANT?: {
      chat(input: { context: string; message: string; history?: ChatTurn[]; frames?: ChatFrame[] }): Promise<AssistantAnswer>;
      projectChat(input: ProjectChatInput): Promise<ProjectAnswer>;
      agentStep?(input: AgentTurnInput): Promise<AgentTurn>;
      searchBroll(input: { query: string; portrait: boolean }): Promise<StockAnswer>;
      findClips?(input: { id: string }): Promise<FoundClips>;
    };
  }
}

async function askDevRender<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${process.env.DEV_RENDER_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dev-start-token": process.env.DEV_START_TOKEN ?? "" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res?.ok) throw new Error(`The local render Worker didn't answer (${res?.status ?? "no answer"}). Is \`npm run dev:render\` running?`);
  return (await res.json()) as T;
}

/** The assistant's answer, or null when there's none to ask here (demo mode without a local render Worker). */
export async function askAssistant(context: string, message: string, history: ChatTurn[] = [], frames: ChatFrame[] = []): Promise<AssistantAnswer | null> {
  if (process.env.NODE_ENV === "development" && process.env.DEV_RENDER_URL) return askDevRender<AssistantAnswer>("/dev/reel-chat", { context, message, history, frames });
  const { env } = await getCloudflareContext({ async: true });
  return env.REEL_ASSISTANT ? env.REEL_ASSISTANT.chat({ context, message, history, frames }) : null;
}

/**
 * Ask AI in a new project, before its clip (packages/core/src/project-chat.ts), or null when there's none to ask here.
 * Local development asks the model itself with the root .env's key when the local render Worker isn't there to ask.
 */
export async function askProjectAssistant(input: ProjectChatInput): Promise<ProjectAnswer | null> {
  if (process.env.NODE_ENV === "development") {
    const here = Boolean(openaiKey());
    if (process.env.DEV_RENDER_URL) {
      const answer = await askDevRender<ProjectAnswer>("/dev/project-chat", input).catch((err: unknown) => (here ? null : Promise.reject(err)));
      if (answer) return answer;
    }
    if (here) {
      const answer = parseProjectAnswer(await localCompletion(projectChatRequest(input)));
      if (!answer) throw new Error("The assistant's answer couldn't be read.");
      return answer;
    }
  }
  const { env } = await getCloudflareContext({ async: true });
  return env.REEL_ASSISTANT ? env.REEL_ASSISTANT.projectChat(input) : null;
}

/** Stock footage for a search (Pixabay or Pexels, for the reel's orientation), or null when there's none to ask here. */
export async function searchStock(query: string, portrait: boolean): Promise<StockAnswer | null> {
  if (process.env.NODE_ENV === "development" && process.env.DEV_RENDER_URL) return askDevRender<StockAnswer>("/dev/broll-search", { query, portrait });
  const { env } = await getCloudflareContext({ async: true });
  return env.REEL_ASSISTANT ? env.REEL_ASSISTANT.searchBroll({ query, portrait }) : null;
}

/**
 * One turn of Ask AI's agent (packages/core/src/reel-agent.ts), or null when there's none to ask here. Production asks the
 * render Worker, which holds the keys; local development asks the local render Worker, or the model itself with the root
 * .env's keys when that isn't running.
 */
export async function askAgentStep(input: AgentTurnInput): Promise<AgentTurn | null> {
  if (process.env.NODE_ENV === "development") {
    const keys = { openai: openaiKey(), openaiBase: openaiBase(), anthropic: anthropicKey() };
    const here = input.engine === "claude" ? Boolean(keys.anthropic) : Boolean(keys.openai);
    if (process.env.DEV_RENDER_URL) {
      const answer = await askDevRender<AgentTurn>("/dev/agent-step", input).catch((err: unknown) => (here ? null : Promise.reject(err)));
      if (answer) return answer;
    }
    if (here) {
      // Loaded only here: in a production build this branch is dead code, so the live web app never runs the Anthropic SDK.
      const { agentTurn } = await import("@launchreel/core/agent-models");
      return agentTurn(input, keys);
    }
  }
  const { env } = await getCloudflareContext({ async: true });
  return env.REEL_ASSISTANT?.agentStep ? env.REEL_ASSISTANT.agentStep(input) : null;
}
