// Local development only (the Clipper, docs/CLIPPER.md): a YouTube video's details and captions, read with yt-dlp on
// this computer, without downloading the video. On the live site the render container does this (step 5 of the plan).
import { spawn } from "node:child_process";
import { captionsFromJson3, type TranscriptLine } from "@launchreel/core/clipper";

export type YouTubeVideo = { id: string; title: string; channel: string | null; duration: number; lines: TranscriptLine[]; language: string | null };

// How yt-dlp is run: YTDLP (a command, e.g. "yt-dlp") or Python's module, which `pip install --user yt-dlp` provides.
const command = () => (process.env.YTDLP ? { cmd: process.env.YTDLP, args: [] } : { cmd: process.env.PYTHON ?? "python", args: ["-m", "yt_dlp"] });

function run(args: string[], timeoutMs: number): Promise<string> {
  const { cmd, args: pre } = command();
  return new Promise((resolve, reject) => {
    // UTF-8 both ways: on Windows, Python otherwise writes titles with emoji or Hindi in the console's code page.
    const child = spawn(cmd, [...pre, ...args], { windowsHide: true, env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" } });
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => (child.kill(), reject(new Error("YouTube took too long to answer. Try again."))), timeoutMs);
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", () => (clearTimeout(timer), reject(new Error("yt-dlp isn't installed here: run `python -m pip install --user yt-dlp`."))));
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(out).toString("utf8"));
      else reject(new Error(/private|unavailable|removed|sign in/i.test(err) ? "That video is private, removed or needs a sign-in." : "Couldn't read that video. Check the link and try again."));
    });
  });
}

type Track = { ext: string; url: string };
type Info = { id: string; title: string; channel?: string; uploader?: string; duration?: number; language?: string | null; subtitles?: Record<string, Track[]>; automatic_captions?: Record<string, Track[]> };

/** The caption track to read: the video's own language first (made by people, then automatic), then English, then any. */
function pickTrack(info: Info): Track | null {
  const lang = info.language ?? "";
  const subs = info.subtitles ?? {};
  const auto = info.automatic_captions ?? {};
  const json3 = (list?: Track[]) => list?.find((t) => t.ext === "json3") ?? null;
  const order: (Track[] | undefined)[] = [
    lang ? subs[lang] : undefined,
    lang ? auto[`${lang}-orig`] : undefined,
    lang ? auto[lang] : undefined,
    subs.en,
    auto["en-orig"],
    auto.en,
    ...Object.values(subs),
  ];
  for (const list of order) {
    const track = json3(list);
    if (track) return track;
  }
  return null;
}

/** The video's title, length and caption lines (none when it has no captions). */
export async function readYouTube(id: string): Promise<YouTubeVideo> {
  // A slow computer (or one busy compiling the site) can take a while; YouTube itself answers in a few seconds.
  const info = JSON.parse(await run(["-J", "--skip-download", "--no-warnings", "--no-playlist", `https://www.youtube.com/watch?v=${id}`], 90_000)) as Info;
  const track = pickTrack(info);
  let lines: TranscriptLine[] = [];
  if (track) {
    const res = await fetch(track.url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res?.ok) lines = captionsFromJson3(await res.json().catch(() => null));
  }
  return { id: info.id, title: info.title, channel: info.channel ?? info.uploader ?? null, duration: info.duration ?? 0, lines, language: info.language ?? null };
}

// ffmpeg for yt-dlp's cuts: FFMPEG, else the one `python -m pip install --user imageio-ffmpeg` brings.
let ffmpeg: Promise<string> | null = null;
function ffmpegPath(): Promise<string> {
  if (process.env.FFMPEG) return Promise.resolve(process.env.FFMPEG);
  ffmpeg ??= new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON ?? "python", ["-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"], { windowsHide: true });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("error", () => reject(new Error("ffmpeg isn't installed here: run `python -m pip install --user imageio-ffmpeg`.")));
    child.on("close", (code) => (code === 0 && out.trim() ? resolve(out.trim()) : reject(new Error("ffmpeg isn't installed here: run `python -m pip install --user imageio-ffmpeg`."))));
  });
  ffmpeg.catch(() => (ffmpeg = null));
  return ffmpeg;
}

/**
 * One clip of a YouTube video, saved as an MP4 at `out`: only its stretch is downloaded (up to 480p), cut on the exact
 * seconds (keyframes forced there), sound and picture merged. 480p: enough to edit on this computer (the live site cuts
 * from the source at full quality). Slow connections take a minute or two a clip.
 */
export async function cutYouTube(id: string, start: number, end: number, out: string): Promise<void> {
  const range = `*${start.toFixed(2)}-${end.toFixed(2)}`;
  await run(
    [
      "--no-warnings",
      "--no-playlist",
      "-f",
      "bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4]/b",
      "--download-sections",
      range,
      "--force-keyframes-at-cuts",
      "--merge-output-format",
      "mp4",
      "--ffmpeg-location",
      await ffmpegPath(),
      "-o",
      out,
      `https://www.youtube.com/watch?v=${id}`,
    ],
    5 * 60_000,
  );
}
