import { NextResponse } from "next/server";
import { chatContext, cleanChatFrames, cleanChatHistory, parseReel, parseReelEdit, reelEditable } from "@launchreel/core";
import { AgentBody, pickEngine, runAgent } from "@/lib/agent-run";
import { withSelection } from "@/lib/chat-body";
import { withFootage } from "@/lib/chat-footage";
import { chatAllowed as allowed } from "@/lib/chat-limit";
import { getDb } from "@/lib/db";
import { demoJobs, isDemo } from "@/lib/demo";
import { readEdit } from "@/lib/reel-edits";
import { requireUser } from "@/lib/user";

/**
 * Ask AI as an agent (docs/ASK_AI_AGENT.md): the customer's message and their draft to the agent, which reads the reel,
 * and answers with a plan to approve (or makes a small edit, or asks); with `approve`, the plan's approved steps made,
 * checked and fixed. Its changes come back checked (parseChatOps) for the editor to apply as one answer it can undo;
 * nothing is saved until the customer exports. The same checks as /api/reels/[id]/chat.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const parsed = AgentBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That message couldn't be read." }, { status: 400 });
  const job = isDemo ? (demoJobs().find((j) => j.id === id && j.kind === "reel") ?? null) : await (await getDb()).job.findFirst({ where: { id, userId: user.id, kind: { in: ["reel", "video"] } } });
  const reel = job ? parseReel(job.reel) : null;
  if (!job || !reel) return NextResponse.json({ error: "Reel not found" }, { status: 404 });
  const editable = reelEditable(job, reel);
  if (!editable.ok && !isDemo) return NextResponse.json({ error: editable.reason }, { status: 400 });
  if (!allowed(user.id)) return NextResponse.json({ error: "That's a lot of changes in a few minutes. Give it a moment, then ask again." }, { status: 429 });

  const original = await readEdit(id);
  const edit = original && parseReelEdit(parsed.data.draft.edit, original);
  if (!edit) return NextResponse.json({ error: "The reel's edits couldn't be read. Reload the editor and try again." }, { status: 400 });
  const draft = { options: parsed.data.draft.options, edit };
  const body = parsed.data;
  try {
    const answer = await runAgent({
      engine: pickEngine(body.engine),
      draft,
      video: reel.video,
      playhead: body.time,
      context: withSelection(chatContext(draft, body.time, reel.video), body.selection),
      message: body.message,
      history: cleanChatHistory(body.history),
      frames: cleanChatFrames(body.frames),
      smallEdits: body.smallEdits,
      approve: body.approve,
      findFootage: (ops, d) => withFootage(ops, d.edit),
      label: id,
    });
    return NextResponse.json(answer);
  } catch (err) {
    console.error(`[ask-ai-agent] ${id}`, err);
    if (err instanceof Error && err.message === "unavailable") return NextResponse.json({ error: "Ask AI isn't available here yet." }, { status: 503 });
    return NextResponse.json({ error: "The assistant didn't answer. Try again in a moment." }, { status: 502 });
  }
}
