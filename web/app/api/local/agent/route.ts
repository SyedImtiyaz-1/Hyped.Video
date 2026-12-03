import { NextResponse } from "next/server";
import { chatContext, cleanChatFrames, cleanChatHistory, parseReelEdit } from "@launchreel/core";
import { AgentBody, pickEngine, runAgent } from "@/lib/agent-run";
import { withSelection } from "@/lib/chat-body";
import { requireUser } from "@/lib/user";

/**
 * Local development only: Ask AI's agent on a clip opened from this computer (/dashboard/edit/local), as
 * /api/reels/[id]/agent does it, with the root .env's keys. Stock B-roll is searched by the render Worker, so those
 * changes are left out and said. Never in a production build.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  await requireUser();
  const parsed = AgentBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That message couldn't be read." }, { status: 400 });
  const edit = parseReelEdit(parsed.data.draft.edit);
  if (!edit) return NextResponse.json({ error: "Ask AI needs your clip's words: wait for its captions, then ask again." }, { status: 400 });
  const draft = { options: parsed.data.draft.options, edit };
  const body = parsed.data;
  try {
    return NextResponse.json(
      await runAgent({
        engine: pickEngine(body.engine),
        draft,
        playhead: body.time,
        context: withSelection(chatContext(draft, body.time), body.selection),
        message: body.message,
        history: cleanChatHistory(body.history),
        frames: cleanChatFrames(body.frames),
        smallEdits: body.smallEdits,
        approve: body.approve,
        label: "local",
      }),
    );
  } catch (err) {
    console.error("[ask-ai-agent] local", err);
    if (err instanceof Error && err.message === "unavailable") return NextResponse.json({ error: "Add OPENAI_API_KEY to the root .env to use Ask AI here." }, { status: 503 });
    return NextResponse.json({ error: `The assistant didn't answer. ${err instanceof Error ? err.message.slice(0, 160) : ""}`.trim() }, { status: 502 });
  }
}
