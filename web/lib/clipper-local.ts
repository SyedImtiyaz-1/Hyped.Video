// Local development only (the Clipper with an upload, docs/CLIPPER.md): the video is sent here in parts and saved in
// Videos\Hyped clips\uploads, its sound heard by OpenAI's whisper-1 with the root .env's key, the moments picked as on
// the live site (pickMoments), and picked clips cut from it with FFmpeg. The live site does this in the render Worker
// (findInUpload, cutClip).
import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { linesFromSegments, pickMoments, type ClipMoment, type TranscriptLine } from "@launchreel/core/clipper";
import { REEL_PLAN_MODEL } from "@launchreel/core";
import { localCompletion, openaiBase, openaiKey } from "@/lib/local-openai";
import { ffmpegPath } from "@/lib/youtube-local";

export const clipsDir = () => join(homedir(), process.platform === "darwin" ? "Movies" : "Videos", "Hyped clips");
export const uploadsDir = () => join(clipsDir(), "uploads");

/** An upload's id here (the browser makes it) and its extension. */
export const LOCAL_UPLOAD = /^[0-9a-f]{12}\.(mp4|mov|webm|m4v)$/;
export const localUploadPath = (file: string) => join(uploadsDir(), file);

/** Runs FFmpeg; resolves with what it wrote to stderr (where it prints the input's details). */
async function ffmpeg(args: string[], timeoutMs: number): Promise<{ code: number; err: string }> {
  const exe = await ffmpegPath();
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true });
    let err = "";
    const timer = setTimeout(() => (child.kill(), reject(new Error("FFmpeg took too long."))), timeoutMs);
    child.stderr.on("data", (d) => (err = (err + d).slice(-20_000)));
    child.on("error", () => (clearTimeout(timer), reject(new Error("FFmpeg didn't start."))));
    child.on("close", (code) => (clearTimeout(timer), resolve({ code: code ?? 1, err })));
  });
}

/** A video's length (seconds) from FFmpeg's own report (imageio-ffmpeg brings no ffprobe). */
async function lengthOf(path: string): Promise<number> {
  const { err } = await ffmpeg(["-hide_banner", "-i", path], 60_000);
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

const PART = 8 * 60;

/** Whisper's segments for one part of the sound (whisper-1, verbose_json). */
async function hear(path: string, key: string): Promise<{ start: number; end: number; text: string }[]> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(await readFile(path))], { type: "audio/mpeg" }), "part.mp3");
  form.append("model", "whisper-1");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "segment");
  const res = await fetch(`${openaiBase()}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form }).catch(() => null);
  if (!res?.ok) throw new Error(`The transcription service didn't answer (${res?.status ?? "offline"}).`);
  return ((await res.json()) as { segments?: { start: number; end: number; text: string }[] }).segments ?? [];
}

/** The best moments in an uploaded video here: its sound in parts, heard, then picked. */
export async function findInLocalUpload(file: string, title: string): Promise<{ duration: number; clips: ClipMoment[] } | { error: string; status: number }> {
  const key = openaiKey();
  if (!key) return { error: "Add OPENAI_API_KEY to the root .env to find clips here.", status: 503 };
  const path = localUploadPath(file);
  const duration = await lengthOf(path);
  if (!duration) return { error: "That file couldn't be read as a video.", status: 415 };
  const work = join(uploadsDir(), `${file}.audio`);
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  try {
    const cut = await ffmpeg(["-y", "-v", "error", "-i", path, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", "-f", "segment", "-segment_time", String(PART), join(work, "part%03d.mp3")], 15 * 60_000);
    if (cut.code !== 0) return { error: /matches no streams/i.test(cut.err) ? "That video has no sound, so there are no moments to find." : "Couldn't read the video's sound.", status: 422 };
    const parts = (await readdir(work)).filter((f) => /^part\d{3}\.mp3$/.test(f)).sort();
    const lines: TranscriptLine[] = [];
    for (const [i, part] of parts.entries()) lines.push(...linesFromSegments(await hear(join(work, part), key), i * PART));
    if (lines.length < 5) return { error: "Nobody speaks in that video, so there are no moments to find. The Clipper works on talking videos: podcasts, talks, interviews, streams.", status: 422 };
    const picked = await pickMoments({ title, duration }, lines, REEL_PLAN_MODEL, localCompletion);
    return "error" in picked ? picked : { duration, clips: picked.clips };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** One clip cut from an upload here, saved beside the other cut clips; cut once (asked again, the file that's there). */
export async function cutLocalUpload(file: string, start: number, end: number, out: string): Promise<void> {
  if ((await stat(out).catch(() => null))?.size) return;
  const r = await ffmpeg(
    ["-y", "-v", "error", "-ss", start.toFixed(3), "-i", localUploadPath(file), "-t", (end - start).toFixed(3), "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out],
    10 * 60_000,
  );
  if (r.code !== 0) throw new Error("Couldn't cut that clip.");
}

/**
 * "One video" here: cut clips joined end to end into `out`, each fitted to the first one's frame (at 30 fps), with their
 * sound when they have it. The live site joins them in render (cutClip).
 */
export async function joinLocalClips(paths: string[], out: string): Promise<void> {
  if ((await stat(out).catch(() => null))?.size) return;
  const { err } = await ffmpeg(["-hide_banner", "-i", paths[0]], 60_000);
  const size = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(err);
  const [w, h] = size ? [Number(size[1]), Number(size[2])] : [854, 480];
  const sound = /Audio:/.test(err);
  const fit = paths
    .map((_, k) => `[${k}:v:0]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${k}]${sound ? `;[${k}:a:0]aresample=48000,aformat=channel_layouts=stereo[a${k}]` : ""}`)
    .join(";");
  const chain = paths.map((_, k) => `[v${k}]${sound ? `[a${k}]` : ""}`).join("");
  const r = await ffmpeg(
    [
      "-y", "-v", "error",
      ...paths.flatMap((p) => ["-i", p]),
      "-filter_complex", `${fit};${chain}concat=n=${paths.length}:v=1:a=${sound ? 1 : 0}[v]${sound ? "[a]" : ""}`,
      "-map", "[v]",
      ...(sound ? ["-map", "[a]", "-c:a", "aac", "-b:a", "160k"] : []),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-movflags", "+faststart", out,
    ],
    15 * 60_000,
  );
  if (r.code !== 0) throw new Error("Couldn't join the clips.");
}
