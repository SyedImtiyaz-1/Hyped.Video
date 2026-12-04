// The music library (docs/MUSIC_LIBRARY.md): Epidemic Sound's catalogue through its API, with Hyped's API key, which
// stays on this server (the browser never sees it; the render container never needs it). Search, collections and
// moods are free calls; a preview stream (100 credits on the free plan) and a download (1,000) cost credits, so the
// stream is asked only when someone presses play, and a song is downloaded once, when it's picked, into the private
// VIDEOS bucket, then reused for every edit that uses it.
import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";
import { resolve } from "node:path";
import { cleanSong, songKey, type Song } from "@launchreel/core/music-beds";
import { videoBucket } from "./reel-uploads";

const API = "https://api.epidemicsound.com";

/** The key: the process's (a Worker secret in production) or, in local development, the root .env's. */
export function epidemicKey(): string | undefined {
  if (process.env.EPIDEMIC_API_KEY) return process.env.EPIDEMIC_API_KEY;
  if (process.env.NODE_ENV === "production") return undefined;
  try {
    const line = readFileSync(resolve(process.cwd(), "..", ".env"), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith("EPIDEMIC_API_KEY="));
    return line?.slice("EPIDEMIC_API_KEY=".length).trim().replace(/^["']|["']$/g, "") || undefined;
  } catch {
    return undefined;
  }
}

export class MusicError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

/** A route's answer to a failed library call. */
export function musicError(e: unknown) {
  if (e instanceof MusicError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("music library", e);
  return NextResponse.json({ error: "The music library didn't answer. Try again." }, { status: 502 });
}

/** A GET on Epidemic's API with the key, and the user it's for (their per-user attribution header). */
async function get<T>(path: string, user: string): Promise<T> {
  const key = epidemicKey();
  if (!key) throw new MusicError("The music library isn't set up here.", 503);
  const res = await fetch(`${API}${path}`, {
    headers: { accept: "application/json", authorization: `Bearer ${key}`, "x-partner-user-id": user },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res) throw new MusicError("The music library didn't answer. Try again.");
  if (res.status === 404) throw new MusicError("That song isn't in the library any more.", 404);
  if (res.status === 429) throw new MusicError("The music library is busy. Try again in a minute.", 429);
  if (!res.ok) throw new MusicError(`The music library didn't answer (${res.status}).`);
  return (await res.json()) as T;
}

type ApiTrack = { id: string; title: string; mainArtists?: string[]; featuredArtists?: string[]; bpm?: number; length?: number; images?: { XS?: string; S?: string; default?: string }; moods?: { id: string; name: string }[]; hasVocals?: boolean };

/** A song as the editor lists it: what's kept in an edit, plus its moods and whether it has vocals. */
export type LibrarySong = Song & { moods: string[]; vocals: boolean };

function toSong(t: ApiTrack): LibrarySong | null {
  const song = cleanSong({ source: "epidemic", id: t.id, title: t.title, artist: [...(t.mainArtists ?? []), ...(t.featuredArtists ?? [])].join(", "), bpm: t.bpm, seconds: t.length, cover: t.images?.XS ?? t.images?.S ?? t.images?.default ?? null });
  return song ? { ...song, moods: (t.moods ?? []).slice(0, 3).map((m) => m.name), vocals: t.hasVocals === true } : null;
}
const songs = (tracks: ApiTrack[] | undefined) => (tracks ?? []).map(toSong).filter((s): s is LibrarySong => s !== null);

// Lists are kept for at most 60 minutes, as Epidemic's terms allow for tracks and collections.
const CACHE_MS = 55 * 60_000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();
function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>;
  const value = make();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return value;
}

export type MusicShelf = { id: string; name: string };
export type MusicPage = { songs: LibrarySong[]; next: number | null };

/** What the library opens on: its featured collections and the moods to filter by. */
export async function musicShelves(user: string): Promise<{ collections: MusicShelf[]; moods: MusicShelf[] }> {
  return cached("shelves", async () => {
    const [cols, moods] = await Promise.all([
      get<{ collections?: { id: string; name: string }[] }>("/v0/collections?limit=20", user),
      get<{ moods?: { id: string; name: string }[] }>("/v0/moods?limit=30", user),
    ]);
    return {
      collections: (cols.collections ?? []).map((c) => ({ id: c.id, name: c.name })),
      moods: (moods.moods ?? []).map((m) => ({ id: m.id, name: m.name })),
    };
  });
}

const PAGE = 30;
const ID = /^[A-Za-z0-9-]{4,64}$/;

/** Songs: a search (words and/or a mood), or a collection's. */
export async function findSongs(user: string, query: { q?: string; mood?: string; collection?: string; offset?: number }): Promise<MusicPage> {
  const offset = Math.max(0, Math.min(1000, Math.floor(query.offset ?? 0)));
  if (query.collection) {
    if (!ID.test(query.collection)) throw new MusicError("No such collection.", 400);
    const col = await cached(`col:${query.collection}:${offset}`, () => get<{ tracks?: ApiTrack[] }>(`/v0/collections/${query.collection}?limit=${PAGE}&offset=${offset}`, user));
    const list = songs(col.tracks);
    return { songs: list, next: list.length === PAGE ? offset + PAGE : null };
  }
  const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
  const q = query.q?.trim().slice(0, 100);
  if (q) params.set("term", q);
  if (query.mood && /^[a-z0-9-]{2,40}$/.test(query.mood)) params.set("mood", query.mood);
  if (!q && !params.has("mood")) params.set("sort", "Popularity");
  const res = await cached(`search:${params}`, () => get<{ tracks?: ApiTrack[]; links?: { next?: string | null } }>(`/v0/tracks/search?${params}`, user));
  return { songs: songs(res.tracks), next: res.links?.next ? offset + PAGE : null };
}

/** A song's preview stream (HLS, CORS open, so the browser plays it straight from Epidemic's CDN). */
export async function songStream(user: string, id: string): Promise<string> {
  if (!ID.test(id)) throw new MusicError("No such song.", 400);
  const res = await cached(`stream:${id}`, () => get<{ url?: string }>(`/v0/tracks/${id}/stream`, user));
  if (!res.url) throw new MusicError("This song can't be previewed.");
  return res.url;
}

/** One song's details, from the library itself (so a pick never trusts the browser's copy). */
async function songDetails(user: string, id: string): Promise<LibrarySong> {
  const list = await get<ApiTrack[]>(`/v0/tracks/metadata?trackId=${encodeURIComponent(id)}`, user);
  const song = songs(Array.isArray(list) ? list : []).find((s) => s.id === id);
  if (!song) throw new MusicError("That song isn't in the library any more.", 404);
  return song;
}

/**
 * Picks a song: its MP3 (128 kbps, enough under a voice) saved in the bucket the first time anyone picks it, and its
 * details. Later picks of the same song cost nothing.
 */
export async function pickSong(user: string, id: string): Promise<LibrarySong> {
  if (!ID.test(id)) throw new MusicError("No such song.", 400);
  const song = await songDetails(user, id);
  const bucket = await videoBucket();
  const kept = await bucket.get(songKey(id), { range: { offset: 0, length: 1 } }).catch(() => null);
  if (!kept) {
    const link = await get<{ url?: string }>(`/v0/tracks/${id}/download?format=mp3&quality=normal`, user);
    if (!link.url) throw new MusicError("This song can't be downloaded.");
    const file = await fetch(link.url, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!file?.ok) throw new MusicError("Couldn't fetch the song. Try again.");
    const data = await file.arrayBuffer();
    if (data.byteLength > 40 * 1024 * 1024) throw new MusicError("That song's file is too big.");
    await bucket.put(songKey(id), data, { httpMetadata: { contentType: "audio/mpeg" } });
  }
  return song;
}
