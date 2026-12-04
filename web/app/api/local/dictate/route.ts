import { NextResponse } from "next/server";
import { openaiBase, openaiKey } from "@/lib/local-openai";

// A spoken request is short: 4 MB of Opus is several minutes.
const MAX_BYTES = 4 * 1024 * 1024;

// Nudges whisper-1 towards how creators talk to Ask AI: Hinglish stays in Latin letters, and the editor's words are spelt
// as the editor spells them.
const PROMPT = "Captions bade karo, upar rakho, aur har number pe zoom lagao. Make the hook yellow, add a whoosh at 0:05, cut the pauses, B-roll, punch-in.";

/**
 * Local development only: a request spoken into Ask AI's mic, written down (web/components/reels/dictation.ts), with
 * OpenAI's whisper-1 and the root .env's OPENAI_API_KEY. Never in a production build: there the browser's own speech
 * recognition does it until the render Worker has a route for it.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const key = openaiKey();
  if (!key) return NextResponse.json({ error: "Add OPENAI_API_KEY to the root .env to speak to Ask AI here." }, { status: 503 });
  const audio = (await req.formData().catch(() => null))?.get("audio");
  if (!(audio instanceof Blob) || !audio.size) return NextResponse.json({ error: "No audio" }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: "That's too long: say the request in under a few minutes." }, { status: 413 });

  const form = new FormData();
  form.append("file", audio, audio.type.includes("mp4") ? "speech.mp4" : "speech.webm");
  form.append("model", "whisper-1");
  form.append("prompt", PROMPT);
  form.append("response_format", "json");
  const res = await fetch(`${openaiBase()}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form }).catch(() => null);
  if (!res?.ok) return NextResponse.json({ error: `The transcription service didn't answer (${res?.status ?? "offline"}).` }, { status: 502 });
  const out = (await res.json()) as { text?: string };
  return NextResponse.json({ text: (out.text ?? "").trim().slice(0, 1000) });
}
