"use client";
// The music library's previews (docs/MUSIC_LIBRARY.md): a song plays from Epidemic Sound's HLS stream (hls.js, or the
// browser's own HLS where it has one), one at a time. The stream's address is asked of our server only on play, since
// each costs credits on the free plan.
import type Hls from "hls.js";

type State = { id: string | null; loading: boolean; error: string | null };
let state: State = { id: null, loading: false, error: null };
const listeners = new Set<(s: State) => void>();
let element: HTMLAudioElement | null = null;
let hls: Hls | null = null;
let turn = 0;

function set(next: State) {
  state = next;
  for (const l of listeners) l(state);
}

/** Follows which song is playing (for the list's play buttons); returns the unsubscribe. */
export function onSongPreview(listener: (s: State) => void): () => void {
  listeners.add(listener);
  listener(state);
  return () => void listeners.delete(listener);
}

/** Stops whatever song is previewing. */
export function stopSongPreview() {
  turn++;
  hls?.destroy();
  hls = null;
  if (element) {
    element.pause();
    element.removeAttribute("src");
    element.load();
  }
  if (state.id || state.loading) set({ id: null, loading: false, error: null });
}

/** Plays a song's preview from its start (at a gentle level, as a bed sits under a voice). */
export async function playSongPreview(id: string) {
  stopSongPreview();
  const mine = ++turn;
  set({ id, loading: true, error: null });
  try {
    const res = await fetch(`/api/music/stream/${encodeURIComponent(id)}`);
    const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (mine !== turn) return;
    if (!res.ok || !body.url) throw new Error(body.error ?? "Couldn't play this song.");
    element ??= new Audio();
    element.volume = 0.6;
    element.onended = () => mine === turn && set({ id: null, loading: false, error: null });
    element.onplaying = () => mine === turn && set({ id, loading: false, error: null });
    if (element.canPlayType("application/vnd.apple.mpegurl")) element.src = body.url;
    else {
      const { default: Player } = await import("hls.js");
      if (mine !== turn) return;
      if (!Player.isSupported()) throw new Error("This browser can't play previews.");
      hls = new Player({ maxBufferLength: 20 });
      hls.on(Player.Events.ERROR, (_e, data) => data.fatal && mine === turn && (stopSongPreview(), set({ id: null, loading: false, error: "Couldn't play this song." })));
      hls.loadSource(body.url);
      hls.attachMedia(element);
    }
    await element.play();
  } catch (e) {
    if (mine !== turn) return;
    stopSongPreview();
    set({ id: null, loading: false, error: e instanceof Error ? e.message : "Couldn't play this song." });
  }
}
