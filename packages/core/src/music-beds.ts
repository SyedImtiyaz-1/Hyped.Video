// A reel's sound beyond the voice and the sound effects: background noise cleaned out of the voice, and a music bed.
// The beds are the licensed library's tracks (runner/audio/music: Sascha Ende, CC BY 4.0, credit waived, not in
// Content ID), looped to the reel's length under the voice and ducked while it speaks. The editor plays AAC copies of
// them (public/reels/music) at the same level, so the preview sounds like the export.

export type ReelMusic = "upbeat" | "steady" | "drive" | "bright" | "calm";
export const REEL_MUSIC_IDS: readonly ReelMusic[] = ["upbeat", "steady", "drive", "bright", "calm"];
export const REEL_MUSIC: Record<ReelMusic, { label: string; mood: string; file: string; bpm: number; seconds: number }> = {
  upbeat: { label: "Upbeat", mood: "Energetic and playful", file: "happy-beats-business-moves-vol-1-by-ende-dot-app.mp3", bpm: 120, seconds: 163 },
  steady: { label: "Steady", mood: "Easy-going, for explaining", file: "happy-beats-business-moves-vol-9-by-ende-dot-app.mp3", bpm: 115, seconds: 113 },
  drive: { label: "Drive", mood: "Punchy, for tech and launches", file: "happy-beats-business-moves-vol-10-by-ende-dot-app.mp3", bpm: 110, seconds: 60 },
  bright: { label: "Bright", mood: "Light and friendly", file: "happy-beats-business-moves-vol-11-by-ende-dot-app.mp3", bpm: 115, seconds: 87 },
  calm: { label: "Calm", mood: "Soft, for stories and tips", file: "happy-beats-business-moves-vol-12-by-ende-dot-app.mp3", bpm: 110, seconds: 117 },
};
export const isReelMusic = (v: unknown): v is ReelMusic => REEL_MUSIC_IDS.includes(v as ReelMusic);
export const musicPreviewUrl = (music: ReelMusic) => `/reels/music/${music}.m4a`;

/** The bed's level, from the volume slider (0-1): dB under the mastered track, before ducking. 0.5 is about -19 dB. */
export const musicGainDb = (volume: number) => Math.round((-31 + 24 * Math.min(1, Math.max(0, volume))) * 10) / 10;
/** How far the bed dips while the voice speaks (the preview's ducking; the render uses a sidechain compressor). */
export const MUSIC_DUCK_DB = -9;
export const MUSIC_DEFAULT_VOLUME = 0.5;

/**
 * A product video's own soundtrack, as it was made (its narration, music and sound effects): its music, in place of a
 * library bed. Changing it to a bed (or none) keeps the narration only, when it was kept on its own.
 */
export const ORIGINAL_MUSIC = "original";

/**
 * A song from the music library (Epidemic Sound's, through its API: docs/MUSIC_LIBRARY.md), picked in the editor's
 * Audio tab: `track` is SONG_MUSIC and `song` says which. Its MP3 is downloaded once, when it's picked, into the private
 * VIDEOS bucket (songKey), which the editor's preview plays (songFileUrl) and the render will read.
 */
export const SONG_MUSIC = "song";
export type Song = { source: "epidemic"; id: string; title: string; artist: string; bpm: number | null; seconds: number; cover: string | null };
const SONG_ID = /^[A-Za-z0-9-]{4,64}$/;
/** A song read back defensively (from a saved edit, or a request). */
export function cleanSong(value: unknown): Song | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.source !== "epidemic" || typeof v.id !== "string" || !SONG_ID.test(v.id) || typeof v.title !== "string" || !v.title.trim()) return null;
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.round(x) : null);
  const cover = typeof v.cover === "string" && /^https:\/\/cdn\.epidemicsound\.com\//.test(v.cover) ? v.cover.slice(0, 500) : null;
  return { source: "epidemic", id: v.id, title: text(v.title, 120), artist: text(v.artist, 120), bpm: num(v.bpm), seconds: num(v.seconds) ?? 0, cover };
}
/** Where a picked song's MP3 is kept in the VIDEOS bucket (never served by serveMedia). */
export const songKey = (id: string) => `music/epidemic/${id}.mp3`;
/** The editor's copy of a picked song (the web app reads it from the bucket, for signed-in users). */
export const songFileUrl = (id: string) => `/api/music/file/${encodeURIComponent(id)}`;

export type ReelBed = ReelMusic | typeof ORIGINAL_MUSIC | typeof SONG_MUSIC;
export const isReelBed = (v: unknown): v is ReelBed => v === ORIGINAL_MUSIC || v === SONG_MUSIC || isReelMusic(v);

/** Clean: background noise taken out of the voice. Music: a bed and its volume (0-1), or none; a library song carries `song`. */
export type ReelAudio = { clean: boolean; music: { track: ReelBed; volume: number; song?: Song } | null };
export const REEL_AUDIO_NONE: ReelAudio = { clean: false, music: null };
/** A bed's name as the editor shows it: a library track's, a song's, or the video's own soundtrack. */
export const bedLabel = (track: ReelBed, song?: Song | null) => (track === ORIGINAL_MUSIC ? "Its own soundtrack" : track === SONG_MUSIC ? (song?.title ?? "A song") : REEL_MUSIC[track].label);
/** The music's name, or null for none. */
export const musicLabel = (music: ReelAudio["music"]) => (music ? bedLabel(music.track, music.song) : null);
/** One of the five built-in beds, or null (none, a song from the library, or a product video's own soundtrack). */
export const libraryBed = (music: ReelAudio["music"]): { track: ReelMusic; volume: number } | null => (music && isReelMusic(music.track) ? { track: music.track, volume: music.volume } : null);
/** A song from the music library, or null. */
export const songBed = (music: ReelAudio["music"]): { song: Song; volume: number } | null => (music?.track === SONG_MUSIC && music.song ? { song: music.song, volume: music.volume } : null);
/** What the editor's preview loops under the video: a built-in bed's or a song's file, at its volume. */
export function bedFile(music: ReelAudio["music"]): { url: string; volume: number } | null {
  const bed = libraryBed(music);
  if (bed) return { url: musicPreviewUrl(bed.track), volume: bed.volume };
  const song = songBed(music);
  return song ? { url: songFileUrl(song.song.id), volume: song.volume } : null;
}

/** A reel's audio settings read back defensively: reels from before had no clean-up and no music. */
export function parseAudio(value: unknown): ReelAudio {
  if (!value || typeof value !== "object") return { ...REEL_AUDIO_NONE };
  const v = value as { clean?: unknown; music?: unknown };
  const m = v.music as { track?: unknown; volume?: unknown; song?: unknown } | null | undefined;
  const song = m?.track === SONG_MUSIC ? cleanSong(m.song) : null;
  const volume = typeof m?.volume === "number" && Number.isFinite(m.volume) ? Math.min(1, Math.max(0, Math.round(m.volume * 100) / 100)) : MUSIC_DEFAULT_VOLUME;
  // A song without its details can't be played: read as no music.
  const music = m && isReelBed(m.track) && (m.track !== SONG_MUSIC || song) ? { track: m.track, volume, ...(song ? { song } : {}) } : null;
  return { clean: v.clean === true, music };
}
