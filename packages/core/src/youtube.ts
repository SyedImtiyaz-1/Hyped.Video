// The Clipper's Find clips (docs/CLIPPER.md), wherever fetch runs: the render Worker on the live site, the dev server
// locally. A YouTube video's title, length and captions come from YouTube's player API, without downloading the video;
// one model call then picks the moments (clipper.ts). Tested from Cloudflare on 10 Dec 2026: the Android and iOS
// clients answer with captions, while the watch page (429) and the web and TV clients ("confirm you're not a bot")
// don't, so those two are asked, in turn.
import { captionsFromJson3, cleanMoments, CLIPPER_MAX_MINUTES, CLIPPER_SCHEMA, clipperMessages, type ClipMoment, type TranscriptLine } from "./clipper";

/** A YouTube video as the Clipper reads it. */
export type ClipperVideo = { id: string; title: string; channel: string | null; duration: number; lines: TranscriptLine[]; language: string | null };

/** What Find clips answers: the video and its moments, or why there are none (with the HTTP status to answer). */
export type FoundClips =
  | { video: { id: string; title: string; channel: string | null; duration: number }; clips: ClipMoment[] }
  | { error: string; status: number };

const PLAYER = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const CLIENTS = [
  { clientName: "ANDROID", clientVersion: "20.10.38", androidSdkVersion: 30, hl: "en" },
  { clientName: "IOS", clientVersion: "20.10.4", deviceModel: "iPhone16,2", hl: "en" },
];

type Track = { baseUrl?: string; languageCode?: string; kind?: string };
type Player = {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { videoId?: string; title?: string; author?: string; lengthSeconds?: string; isLive?: boolean };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: Track[] } };
};

class Refused extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/**
 * The caption track to read: the spoken language's (the automatic track says which it is), made by people first, then
 * the automatic one; else English, else any.
 */
export function pickCaptionTrack(tracks: readonly Track[]): Track | null {
  const usable = tracks.filter((t) => typeof t.baseUrl === "string");
  const spoken = usable.find((t) => t.kind === "asr")?.languageCode;
  const human = usable.filter((t) => t.kind !== "asr");
  return (
    (spoken ? human.find((t) => t.languageCode === spoken) : undefined) ??
    usable.find((t) => t.kind === "asr") ??
    human.find((t) => t.languageCode?.startsWith("en")) ??
    usable[0] ??
    null
  );
}

const botCheck = (p: Player | null) => /bot/i.test(p?.playabilityStatus?.reason ?? "");

/**
 * The player's answer: each client in turn; and when YouTube asks to confirm it isn't a bot (it limits busy server IPs
 * for a while, then lets them through), once more after a short wait.
 */
async function askPlayer(id: string): Promise<Player | null> {
  const first = await askClients(id);
  if (!botCheck(first)) return first;
  await new Promise((r) => setTimeout(r, 2500));
  return (await askClients(id)) ?? first;
}

async function askClients(id: string): Promise<Player | null> {
  let last: Player | null = null;
  for (const client of CLIENTS) {
    const res = await fetch(PLAYER, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": BROWSER },
      body: JSON.stringify({ context: { client }, videoId: id }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    const player = res?.ok ? ((await res.json().catch(() => null)) as Player | null) : null;
    if (!player) continue;
    last = player;
    if (player.playabilityStatus?.status === "OK") break;
  }
  return last;
}

/** A YouTube video's details and caption lines (none when it has no captions). Throws Refused with what to tell the customer. */
export async function readYouTubeCaptions(id: string): Promise<ClipperVideo> {
  const player = await askPlayer(id);
  if (!player) throw new Refused("YouTube didn't answer. Try again in a moment.", 502);
  const state = player.playabilityStatus?.status;
  if (state !== "OK") {
    if (botCheck(player)) throw new Refused("YouTube is limiting our servers right now. Try again in a minute.", 503);
    throw new Refused("That video is private, removed or age-restricted, so it can't be read.", 422);
  }
  const details = player.videoDetails ?? {};
  if (details.isLive) throw new Refused("That's a live stream. Paste it again once the stream has ended.", 422);
  const track = pickCaptionTrack(player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []);
  let lines: TranscriptLine[] = [];
  if (track?.baseUrl) {
    const url = `${track.baseUrl.replace(/&fmt=[^&]*/g, "")}&fmt=json3`;
    const res = await fetch(url, { headers: { "user-agent": BROWSER }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res?.ok) lines = captionsFromJson3(await res.json().catch(() => null));
  }
  return {
    id: details.videoId ?? id,
    title: details.title ?? "YouTube video",
    channel: details.author ?? null,
    duration: Number(details.lengthSeconds) || 0,
    lines,
    language: track?.languageCode ?? null,
  };
}

/** Why a video can't be clipped, or null. */
export function clipperProblem(video: ClipperVideo): { error: string; status: number } | null {
  if (video.duration > CLIPPER_MAX_MINUTES * 60) return { error: `That video is ${Math.round(video.duration / 60)} minutes. The Clipper takes videos up to ${CLIPPER_MAX_MINUTES} minutes.`, status: 400 };
  if (video.duration && video.duration < 90) return { error: `That video is already short (${Math.round(video.duration)} seconds). Paste a longer one: a podcast, talk, interview or stream.`, status: 400 };
  if (video.lines.length < 5) return { error: "Nobody speaks in that video, or it has no captions, so there are no moments to find. The Clipper works on talking videos: podcasts, talks, interviews, streams.", status: 422 };
  return null;
}

/**
 * Find clips, start to end: the video read, checked, and its moments asked of the model through `ask` (a Chat
 * Completions request in, the answer's text out), which holds the key: the render Worker's live, the root .env's locally.
 */
export async function findYouTubeClips(id: string, model: string, ask: (request: object) => Promise<string>): Promise<FoundClips> {
  let video: ClipperVideo;
  try {
    video = await readYouTubeCaptions(id);
  } catch (err) {
    return err instanceof Refused ? { error: err.message, status: err.status } : { error: "Couldn't read that video. Check the link and try again.", status: 502 };
  }
  const problem = clipperProblem(video);
  if (problem) return problem;
  let raw: unknown;
  try {
    const text = await ask({
      model,
      reasoning_effort: "low",
      messages: clipperMessages({ title: video.title, duration: video.duration }, video.lines),
      response_format: { type: "json_schema", json_schema: { name: "clips", strict: true, schema: CLIPPER_SCHEMA } },
    });
    raw = (JSON.parse(text) as { clips?: unknown }).clips;
  } catch {
    return { error: "Finding the moments didn't work. Try again in a moment.", status: 502 };
  }
  const clips = cleanMoments(raw, video.lines, video.duration);
  if (!clips.length) return { error: "No clear moments in that video. Try a talk, podcast or interview.", status: 422 };
  return { video: { id: video.id, title: video.title, channel: video.channel, duration: video.duration }, clips };
}
