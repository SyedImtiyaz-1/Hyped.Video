"use client";
import { Check, Loader2, Play, Search, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Song } from "@launchreel/core/music-beds";
import { cn } from "@/lib/cn";
import { previewMusic } from "./sfx-player";
import { onSongPreview, playSongPreview, stopSongPreview } from "./song-preview";

type Shelf = { id: string; name: string };
type LibrarySong = Song & { moods: string[]; vocals: boolean };
/** What the list shows: a collection's songs, a mood's, or a search's. */
type Filter = { kind: "collection" | "mood"; id: string } | { kind: "search"; q: string };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * The music library in the Audio tab (docs/MUSIC_LIBRARY.md): Epidemic Sound's songs, by collection, mood or search,
 * each heard from its preview and used as the reel's music. Hidden where the library isn't set up (no API key).
 */
export function MusicLibrary({ current, disabled, onPick }: { current: Song | null; disabled?: boolean; onPick: (song: Song) => void }) {
  const [shelves, setShelves] = useState<{ collections: Shelf[]; moods: Shelf[] } | null>(null);
  const [off, setOff] = useState(false);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [typed, setTyped] = useState("");
  const [list, setList] = useState<{ songs: LibrarySong[]; next: number | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string | null; loading: boolean; error: string | null }>({ id: null, loading: false, error: null });

  useEffect(() => onSongPreview(setPreview), []);
  useEffect(() => () => stopSongPreview(), []);

  // The shelves, once: the first collection opens.
  useEffect(() => {
    let live = true;
    fetch("/api/music/shelves")
      .then((r) => r.json())
      .then((b: { on?: boolean; collections?: Shelf[]; moods?: Shelf[]; error?: string }) => {
        if (!live) return;
        if (!b.on) return setOff(true);
        setShelves({ collections: b.collections ?? [], moods: b.moods ?? [] });
        if (b.collections?.[0]) setFilter({ kind: "collection", id: b.collections[0].id });
      })
      .catch(() => live && setError("The music library didn't answer."));
    return () => void (live = false);
  }, []);

  // Typing searches, after a pause; emptied, the first collection again.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const type = (value: string) => {
    setTyped(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const q = value.trim();
      const top = shelves?.collections[0];
      setFilter(q ? { kind: "search", q } : top ? { kind: "collection", id: top.id } : null);
    }, 350);
  };
  const choose = (f: Filter) => {
    if (timer.current) clearTimeout(timer.current);
    setTyped("");
    setFilter(f);
  };

  const load = async (f: Filter, offset: number) => {
    const p = new URLSearchParams({ offset: String(offset) });
    if (f.kind === "search") p.set("q", f.q);
    else p.set(f.kind, f.id);
    const res = await fetch(`/api/music?${p}`);
    const body = (await res.json().catch(() => ({}))) as { songs?: LibrarySong[]; next?: number | null; error?: string };
    if (!res.ok) throw new Error(body.error ?? "The music library didn't answer.");
    return { songs: body.songs ?? [], next: body.next ?? null };
  };

  useEffect(() => {
    if (!filter) return;
    let live = true;
    setLoading(true);
    setError(null);
    load(filter, 0)
      .then((page) => live && setList(page))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setLoading(false));
    return () => void (live = false);
  }, [filter]);

  if (off) return null;

  const more = async () => {
    if (!filter || !list?.next) return;
    setLoading(true);
    try {
      const page = await load(filter, list.next);
      setList((l) => ({ songs: [...(l?.songs ?? []), ...page.songs.filter((s) => !l?.songs.some((x) => x.id === s.id))], next: page.next }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const hear = (id: string) => {
    void previewMusic(null);
    if (preview.id === id) stopSongPreview();
    else void playSongPreview(id);
  };

  const pick = async (song: LibrarySong) => {
    setPicking(song.id);
    setError(null);
    try {
      const res = await fetch(`/api/music/pick/${encodeURIComponent(song.id)}`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { song?: Song; error?: string };
      if (!res.ok || !body.song) throw new Error(body.error ?? "Couldn't use this song.");
      stopSongPreview();
      onPick(body.song);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPicking(null);
    }
  };

  const chips: { f: Filter; name: string }[] = [...(shelves?.collections.slice(0, 10) ?? []).map((c) => ({ f: { kind: "collection", id: c.id } as Filter, name: c.name })), ...(shelves?.moods.slice(0, 12) ?? []).map((m) => ({ f: { kind: "mood", id: m.id } as Filter, name: m.name }))];
  const same = (a: Filter | null, b: Filter) => !!a && a.kind === b.kind && (a.kind === "search" ? a.q === (b as { q: string }).q : a.id === (b as { id: string }).id);

  return (
    <div className={cn(disabled && "pointer-events-none opacity-50")}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-gray-1000">Music library</p>
        <span className="text-[11px] text-gray-900">Epidemic Sound</span>
      </div>
      <label className="flex h-9 items-center gap-2 rounded-lg border border-gray-alpha-400 px-2.5 focus-within:border-gray-alpha-600">
        <Search className="size-3.5 shrink-0 text-gray-900" />
        <input value={typed} onChange={(e) => type(e.target.value)} placeholder="Search songs, moods, genres" aria-label="Search the music library" className="min-w-0 flex-1 bg-transparent text-[13px] text-gray-1000 outline-none placeholder:text-gray-900" />
      </label>
      {chips.length > 0 && (
        <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {chips.map((c) => (
            <button
              key={`${c.f.kind}:${"id" in c.f ? c.f.id : ""}`}
              type="button"
              onClick={() => choose(c.f)}
              className={cn("h-7 shrink-0 rounded-full border px-2.5 text-xs transition-colors", same(filter, c.f) ? "border-gray-1000 bg-gray-1000 text-background-100" : "border-gray-alpha-400 text-gray-1000 hover:bg-gray-alpha-100")}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {(error || preview.error) && <p className="mt-2 text-xs text-red-900">{error ?? preview.error}</p>}

      <ul className="mt-2 space-y-1">
        {list?.songs.map((song) => {
          const using = current?.id === song.id;
          const playing = preview.id === song.id;
          return (
            <li key={song.id} className={cn("flex items-center gap-2.5 rounded-lg border px-2 py-1.5", using ? "border-gray-1000 bg-gray-alpha-100" : "border-transparent hover:bg-gray-alpha-100")}>
              <button type="button" onClick={() => hear(song.id)} aria-label={playing ? `Stop ${song.title}` : `Hear ${song.title}`} className="group relative size-10 shrink-0 overflow-hidden rounded-md bg-gray-alpha-200">
                {song.cover && <img src={song.cover} alt="" loading="lazy" className="size-full object-cover" />}
                <span className={cn("absolute inset-0 flex items-center justify-center bg-black/45 text-white transition-opacity", playing || (preview.loading && preview.id === song.id) ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
                  {preview.loading && preview.id === song.id ? <Loader2 className="size-4 animate-spin" /> : playing ? <Square className="size-3 fill-current" /> : <Play className="ml-0.5 size-3.5 fill-current" />}
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-gray-1000">{song.title}</p>
                <p className="truncate text-xs text-gray-900">
                  {[song.artist, song.bpm ? `${song.bpm} BPM` : null, song.seconds ? clock(song.seconds) : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              {using ? (
                <span className="flex h-7 shrink-0 items-center gap-1 px-1.5 text-xs font-medium text-gray-1000">
                  <Check className="size-3.5" />
                  In use
                </span>
              ) : (
                <button type="button" disabled={picking !== null} onClick={() => void pick(song)} className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-gray-alpha-400 px-2.5 text-xs font-medium text-gray-1000 hover:bg-gray-alpha-200 disabled:opacity-50">
                  {picking === song.id && <Loader2 className="size-3 animate-spin" />}
                  Use
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {loading && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-900">
          <Loader2 className="size-3.5 animate-spin" />
          Loading songs…
        </p>
      )}
      {!loading && list && list.songs.length === 0 && <p className="mt-2 text-xs text-gray-900">No songs found. Try other words.</p>}
      {!loading && list?.next != null && (
        <button type="button" onClick={() => void more()} className="mt-2 h-8 w-full rounded-md text-xs font-medium text-gray-1000 hover:bg-gray-alpha-100">
          More songs
        </button>
      )}
    </div>
  );
}
