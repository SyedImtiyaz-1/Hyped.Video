"use client";
import { Check, LoaderCircle, Pencil, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ClipMoment } from "@launchreel/core/clipper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { handClip, keepClipperClips } from "@/lib/clip-handoff";
import { ClipPlayer } from "./clip-player";
import { cn } from "@/lib/cn";

export type ClipVideo = { id: string; title: string; channel: string | null; duration: number };

/** A picked clip on its way to the editor: being cut, cut (its file on this computer), or not cut. */
type Cut = { state: "cutting"; since: number } | { state: "ready"; path: string } | { state: "failed"; error: string };

const clock = (t: number) => {
  const s = Math.floor(t);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};

// What's been cut, kept for this tab so the Clipper still has it after the editor (sessionStorage; none is fine).
const CUT_KEY = (video: string) => `hyped:clipper:cut:${video}`;
function readCuts(video: string): Record<number, Cut> {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CUT_KEY(video)) ?? "{}") as Record<number, Cut>;
    return Object.fromEntries(Object.entries(saved).filter(([, c]) => c.state === "ready"));
  } catch {
    return {};
  }
}
function saveCuts(video: string, cuts: Record<number, Cut>) {
  try {
    sessionStorage.setItem(CUT_KEY(video), JSON.stringify(cuts));
  } catch {
    // Storage blocked: the cut clips are still in Videos\\Hyped clips.
  }
}

/**
 * The moments the Clipper found, as cards: each plays its own stretch of the video in place (YouTube's player, from
 * its start to its end, on its own 0:00 timeline: clip-player.tsx), with its title, times, score, hook and why; tick the ones to keep. Edit cuts each picked clip
 * (local development: /api/local/clipper/cut saves it to Videos\\Hyped clips) and opens the first in the editor; the
 * others wait here with Open in editor.
 */
export function ClipResults({ video, clips }: { video: ClipVideo; clips: ClipMoment[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [playing, setPlaying] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [cuts, setCuts] = useState<Record<number, Cut>>({});
  const [working, setWorking] = useState<{ at: number; of: number } | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => setCuts(readCuts(video.id)), [video.id]);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [working]);

  const toggle = (i: number) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const update = (i: number, cut: Cut) =>
    setCuts((c) => {
      const next = { ...c, [i]: cut };
      saveCuts(video.id, next);
      return next;
    });

  /** Cuts one clip (or finds it already cut) and returns its file's path. */
  async function cutOne(i: number): Promise<string | null> {
    const done = cuts[i];
    if (done?.state === "ready") return done.path;
    update(i, { state: "cutting", since: Date.now() });
    const c = clips[i];
    const res = await fetch("/api/local/clipper/cut", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ video: video.id, start: c.start, end: c.end, title: c.title }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { path?: string; error?: string } | null;
    if (!res?.ok || !body?.path) {
      update(i, { state: "failed", error: body?.error ?? "Couldn't cut this clip." });
      return null;
    }
    update(i, { state: "ready", path: body.path });
    return body.path;
  }

  /** Opens a cut clip in the editor: its file comes from this computer (/api/local/file) and is handed over in memory. */
  async function openInEditor(i: number, path: string, together?: { i: number; path: string }[]) {
    setOpening(i);
    setNote(null);
    const res = await fetch("/api/local/file", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path }) }).catch(() => null);
    if (!res?.ok) {
      setOpening(null);
      return setNote("Couldn't open the clip. It's in Videos\\Hyped clips; import it in a new project.");
    }
    const name = decodeURIComponent(res.headers.get("x-file-name") ?? `${clips[i].title}.mp4`);
    handClip(new File([await res.blob()], name, { type: res.headers.get("content-type") ?? "video/mp4" }));
    // Every clip cut here goes to the editor's Library with it (this tab), to open in turn.
    const ready = together ?? [...Object.entries(cuts).flatMap(([k, c]) => (c.state === "ready" && Number(k) !== i ? [{ i: Number(k), path: c.path }] : [])), { i, path }].sort((a, b) => a.i - b.i);
    keepClipperClips(ready.map((r) => ({ title: clips[r.i].title, path: r.path, length: clips[r.i].end - clips[r.i].start, thumb: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg` })), path);
    router.push("/dashboard/edit/local");
  }

  // Edit: cut every picked clip in order (each a reel of its own), then open the first in the editor, the others in its Library.
  async function edit() {
    const order = [...picked].sort((a, b) => a - b);
    if (!order.length || working) return;
    setNote(null);
    // The live site: each picked clip becomes a reel project (/api/clipper/edit; the render container downloads only its
    // stretch), and the editor opens on the first while it's made; the others wait in Projects.
    if (process.env.NODE_ENV === "production") {
      setWorking({ at: 1, of: order.length });
      setNow(Date.now());
      const res = await fetch("/api/clipper/edit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ video: video.id, owned: true, clips: order.map((i) => ({ start: clips[i].start, end: clips[i].end, title: clips[i].title })) }),
      }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { ids?: string[]; note?: string; error?: string; upgrade?: boolean } | null;
      if (!res?.ok || !body?.ids?.length) {
        setWorking(null);
        if (body?.upgrade) return router.push("/dashboard/billing");
        return setNote(body?.error ?? "That didn't work. Try again in a moment.");
      }
      router.push(`/dashboard/videos/${body.ids[0]}/edit`);
      return;
    }
    const done: { i: number; path: string }[] = [];
    for (const [k, i] of order.entries()) {
      setWorking({ at: k + 1, of: order.length });
      setNow(Date.now());
      const path = await cutOne(i);
      if (path) done.push({ i, path });
    }
    setWorking(null);
    if (done.length) await openInEditor(done[0].i, done[0].path, done);
    else setNote("None of the clips could be cut. Try again in a moment.");
  }

  const cutting = Object.values(cuts).find((c): c is Extract<Cut, { state: "cutting" }> => c.state === "cutting");
  const seconds = cutting ? Math.max(0, Math.round((now - cutting.since) / 1000)) : 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-gray-1000">{clips.length} {clips.length === 1 ? "clip" : "clips"} found</h2>
          <p className="truncate text-sm text-gray-900">
            {video.title}
            {video.channel ? ` · ${video.channel}` : ""} · {clock(video.duration)}
          </p>
        </div>
        <Button size="sm" variant="tertiary" disabled={Boolean(working)} onClick={() => setPicked(picked.size === clips.length ? new Set() : new Set(clips.map((_, i) => i)))}>
          {picked.size === clips.length ? "Clear all" : "Select all"}
        </Button>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {clips.map((c, i) => {
          const on = picked.has(i);
          const cut = cuts[i];
          const length = Math.round(c.end - c.start);
          return (
            <li key={`${c.start}-${c.end}`} className={cn("overflow-hidden rounded-2xl border bg-background-100 transition-colors", on ? "border-brand" : "border-gray-alpha-400")}>
              <div className="relative aspect-video bg-black">
                {playing === i ? (
                  <ClipPlayer video={video.id} start={c.start} end={c.end} title={c.title} />
                ) : (
                  <button type="button" onClick={() => setPlaying(i)} className="group absolute inset-0" aria-label={`Play ${c.title}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail */}
                    <img src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`} alt="" className="size-full object-cover opacity-80 transition-opacity group-hover:opacity-100" />
                    <span className="absolute inset-0 m-auto flex size-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-transform group-hover:scale-110">
                      <Play className="size-5" fill="currentColor" />
                    </span>
                    <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
                      {clock(c.start)}–{clock(c.end)} · {length}s
                    </span>
                  </button>
                )}
              </div>
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-[15px] font-semibold leading-snug text-gray-1000">{c.title}</h3>
                  <Badge tone={c.score >= 90 ? "green" : c.score >= 75 ? "teal" : "gray"}>{c.score}</Badge>
                </div>
                {c.hook && <p className="text-[13px] text-gray-1000">&ldquo;{c.hook}&rdquo;</p>}
                {c.reason && <p className="text-xs text-gray-900">{c.reason}</p>}
                {cut?.state === "ready" ? (
                  <Button size="sm" variant="secondary" className="mt-1 w-full" disabled={opening !== null || Boolean(working)} onClick={() => openInEditor(i, cut.path)}>
                    {opening === i ? <LoaderCircle className="size-4 animate-spin" /> : <Pencil className="size-4" />}
                    {opening === i ? "Opening…" : "Open in editor"}
                  </Button>
                ) : cut?.state === "cutting" ? (
                  <p className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border border-gray-alpha-400 px-3 py-1.5 text-sm text-gray-1000">
                    <LoaderCircle className="size-4 animate-spin" />
                    Cutting · {seconds}s
                  </p>
                ) : (
                  <>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={Boolean(working)}
                      onClick={() => toggle(i)}
                      className={cn("mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:opacity-60", on ? "border-brand bg-brand text-brand-ink" : "border-gray-alpha-400 text-gray-1000 hover:bg-gray-alpha-100")}
                    >
                      {on && <Check className="size-4" />}
                      {on ? "Selected" : "Select"}
                    </button>
                    {cut?.state === "failed" && <p className="text-xs text-red-900">{cut.error}</p>}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Picked clips, and Edit: each is cut, then the first opens in the editor. */}
      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-alpha-400 bg-background-100/95 px-4 py-3 shadow-lg backdrop-blur">
        <span className="text-sm text-gray-1000">
          {working
            ? `Cutting clip ${working.at} of ${working.of} · ${seconds}s. The first opens in the editor when they're done.`
            : picked.size
              ? `${picked.size} clip${picked.size === 1 ? "" : "s"} selected`
              : "Select the clips you want to keep"}
        </span>
        <div className="flex items-center gap-3">
          {note && <span className="text-xs text-red-900">{note}</span>}
          <Button variant="primary" disabled={!picked.size || Boolean(working) || opening !== null} onClick={edit}>
            {working ? <LoaderCircle className="size-4 animate-spin" /> : <Pencil className="size-4" />}
            {working ? "Cutting…" : `Edit ${picked.size || ""}`}
          </Button>
        </div>
      </div>
    </section>
  );
}
