// The two models Ask AI's agent can run on (reel-agent.ts): OpenAI's (the default, the Responses API with function
// tools) and Claude Opus 5.5 (the Messages API with tools, through Anthropic's SDK). One model turn at a time: the web
// route keeps the conversation in a neutral shape and runs the tools; the render Worker (production) or local
// development makes the call with its own key. Server-side only: the web app's pages never import this.
import Anthropic from "@anthropic-ai/sdk";
import { AGENT_MODEL, AGENT_SYSTEM, agentTools, type AgentCall, type AgentMessage, type AgentResult, type AgentTurn, type AgentTurnInput } from "./reel-agent";
import { cleanChatFrames } from "./reel-chat";

export type { AgentCall, AgentEffort, AgentMessage, AgentResult, AgentTurn, AgentTurnInput } from "./reel-agent";
export type AgentKeys = { openai?: string; openaiBase?: string; anthropic?: string };

/** Messages as they cross to the render Worker: checked shape, frames cleaned, at most 80. */
export function cleanAgentMessages(value: unknown): AgentMessage[] {
  if (!Array.isArray(value)) return [];
  const out: AgentMessage[] = [];
  for (const m of value.slice(-80) as Record<string, unknown>[]) {
    if (m?.role === "user" && typeof m.text === "string") out.push({ role: "user", text: m.text.slice(0, 80_000), frames: cleanChatFrames(m.frames) });
    else if (m?.role === "assistant" && (m.engine === "openai" || m.engine === "claude") && Array.isArray(m.calls))
      out.push({ role: "assistant", engine: m.engine, text: typeof m.text === "string" ? m.text : "", calls: (m.calls as AgentCall[]).filter((c) => typeof c?.id === "string" && typeof c?.name === "string"), raw: m.raw });
    else if (m?.role === "tool" && Array.isArray(m.results))
      out.push({ role: "tool", results: (m.results as AgentResult[]).filter((r) => typeof r?.id === "string").map((r) => ({ id: r.id, content: String(r.content ?? "").slice(0, 80_000), error: r.error === true })) });
  }
  return out;
}

// ---- OpenAI (the Responses API: its models take function tools with reasoning only there) ----

type OpenAIItem = Record<string, unknown>;

function openaiInput(messages: AgentMessage[]): OpenAIItem[] {
  const out: OpenAIItem[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      const frames = m.frames ?? [];
      out.push({
        role: "user",
        content: [{ type: "input_text", text: m.text }, ...frames.flatMap((f) => [{ type: "input_text", text: `Frame at ${f.at.toFixed(1)}s${f.playhead ? " (the playhead)" : ""}:` }, { type: "input_image", image_url: f.image, detail: "low" }])],
      });
    } else if (m.role === "assistant") {
      // OpenAI's own turn goes back as it came (its reasoning included); another's, or the chat so far, as text and calls.
      if (m.engine === "openai" && Array.isArray(m.raw)) out.push(...(m.raw as OpenAIItem[]));
      else {
        if (m.text) out.push({ role: "assistant", content: m.text });
        for (const c of m.calls) out.push({ type: "function_call", call_id: c.id, name: c.name, arguments: JSON.stringify(c.input ?? {}) });
      }
    } else {
      for (const r of m.results) out.push({ type: "function_call_output", call_id: r.id, output: r.error ? `Error: ${r.content}` : r.content });
    }
  }
  return out;
}

async function openaiTurn(input: AgentTurnInput, keys: AgentKeys): Promise<AgentTurn> {
  if (!keys.openai) throw new Error("OPENAI_API_KEY is not set");
  const res = await fetch(`${(keys.openaiBase ?? "https://api.openai.com/v1").replace(/\/$/, "")}/responses`, {
    method: "POST",
    headers: { authorization: `Bearer ${keys.openai}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: AGENT_MODEL.openai,
      instructions: AGENT_SYSTEM,
      input: openaiInput(input.messages),
      tools: agentTools(input.phase).map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.schema, strict: true })),
      reasoning: { effort: input.effort ?? "medium" },
      parallel_tool_calls: true,
      // Nothing kept on OpenAI's side: the reasoning comes back encrypted and goes with the next turn instead.
      store: false,
      include: ["reasoning.encrypted_content"],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`OpenAI answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as {
    model?: string;
    status?: string;
    incomplete_details?: { reason?: string } | null;
    output?: { type: string; call_id?: string; name?: string; arguments?: string; content?: { type: string; text?: string; refusal?: string }[] }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const output = body.output ?? [];
  const calls: AgentCall[] = [];
  let text = "";
  let refused = false;
  for (const item of output) {
    if (item.type === "function_call" && item.call_id && item.name) {
      let args: unknown = {};
      try {
        args = JSON.parse(item.arguments || "{}");
      } catch {
        args = { _unreadable: true };
      }
      calls.push({ id: item.call_id, name: item.name, input: args });
    } else if (item.type === "message") {
      for (const c of item.content ?? []) {
        if (c.type === "output_text") text += c.text ?? "";
        else if (c.type === "refusal") (refused = true), (text += c.refusal ?? "");
      }
    }
  }
  const stop = refused ? "refusal" : body.status === "incomplete" && body.incomplete_details?.reason === "max_output_tokens" ? "length" : calls.length ? "tools" : "end";
  return { engine: "openai", model: body.model ?? AGENT_MODEL.openai, text, calls, raw: output, stop, inputTokens: body.usage?.input_tokens ?? 0, outputTokens: body.usage?.output_tokens ?? 0 };
}

// ---- Claude (Messages API, Opus 5.5: adaptive thinking, effort, server-side fallback on a decline) ----

function claudeMessages(messages: AgentMessage[]): Anthropic.Beta.BetaMessageParam[] {
  const out: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      const frames = m.frames ?? [];
      const images: Anthropic.Beta.BetaContentBlockParam[] = frames.flatMap((f) => {
        const match = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(f.image);
        return match
          ? [
              { type: "text" as const, text: `Frame at ${f.at.toFixed(1)}s${f.playhead ? " (the playhead)" : ""}:` },
              { type: "image" as const, source: { type: "base64" as const, media_type: match[1] as "image/jpeg" | "image/png", data: match[2] } },
            ]
          : [];
      });
      out.push({ role: "user", content: [{ type: "text", text: m.text }, ...images] });
    } else if (m.role === "assistant") {
      // Claude's own turn goes back exactly as it came (thinking and fallback blocks included); another engine's, as text and calls.
      const content = m.engine === "claude" && Array.isArray(m.raw) ? (m.raw as Anthropic.Beta.BetaContentBlockParam[]) : [...(m.text ? [{ type: "text" as const, text: m.text }] : []), ...m.calls.map((c) => ({ type: "tool_use" as const, id: c.id, name: c.name, input: c.input ?? {} }))];
      out.push({ role: "assistant", content });
    } else {
      out.push({ role: "user", content: m.results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content, ...(r.error ? { is_error: true } : {}) })) });
    }
  }
  return out;
}

async function claudeTurn(input: AgentTurnInput, keys: AgentKeys): Promise<AgentTurn> {
  if (!keys.anthropic) throw new Error("ANTHROPIC_API_KEY is not set");
  const client = new Anthropic({ apiKey: keys.anthropic, timeout: 300_000, maxRetries: 2 });
  const tools = agentTools(input.phase);
  const message = await client.beta.messages.create({
    model: AGENT_MODEL.claude,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // Thinking is adaptive (always on for Opus 5.5); effort sets how much: medium, high for a big plan.
    output_config: { effort: input.effort ?? "medium" },
    // The system prompt and the tools are the same every turn of a phase: cached. The conversation is cached as it grows.
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: AGENT_SYSTEM, cache_control: { type: "ephemeral" } }],
    tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema })),
    messages: claudeMessages(input.messages),
  });
  const calls: AgentCall[] = [];
  let text = "";
  for (const block of message.content) {
    if (block.type === "tool_use") calls.push({ id: block.id, name: block.name, input: block.input });
    else if (block.type === "text") text += block.text;
  }
  const stop = message.stop_reason === "refusal" ? "refusal" : message.stop_reason === "max_tokens" ? "length" : calls.length ? "tools" : "end";
  return { engine: "claude", model: message.model, text, calls, raw: message.content, stop, inputTokens: message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0), outputTokens: message.usage.output_tokens };
}

/** One model turn on the engine asked for, with the caller's keys (the render Worker's, or local development's). */
export function agentTurn(input: AgentTurnInput, keys: AgentKeys): Promise<AgentTurn> {
  return input.engine === "claude" ? claudeTurn(input, keys) : openaiTurn(input, keys);
}
