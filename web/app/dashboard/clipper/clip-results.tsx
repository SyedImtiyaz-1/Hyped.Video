"use client";
import { Check, LoaderCircle, Pencil, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CLIP_BATCH_MAX, type ClipMoment } from "@launchreel/core/clipper";
import { CLIP_JOIN_BEST, CLIP_JOIN_MAX, REEL_MAX_BYTES, type ReelUploadType } from "@launchreel/core/reel";
import { measureVideo } from "@/components/reels/measure";
import { uploadVideo } from "@/components/reels/upload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { handClip, keepClipperClips } from "@/lib/clip-handoff";
import { ClipPlayer, FileClipPlayer } from "./clip-player";
import { cn } from "@/lib/cn";

/**
 * The video the clips were found in: a YouTube video (its id), or the customer's upload (`upload`: its key in our bucket
 * on the live site, or its file on this computer in local development; id "upload-…").
 */
export type ClipVideo = { id: string; title: string; channel: string | null; duration: number; upload?: { key?: string; file?: string } };

/** A picked clip on its way to the editor: being cut, cut (its file on this computer), or not cut. */
type Cut = { state: "cutting"; since: number } | { state: "ready"; path: string } | { state: "failed"; error: string };

const clock = (t: number) => {
  const s = Math.floor(t);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};

// The customer's uploaded file of a video (live site), kept for this tab so picking more clips doesn't upload it again.
const UPLOAD_KEY = (video: string) => `hyped:clipper:upload:${video}`;
function keptUpload(video: string): string | null {
  try {
    return sessionStorage.getItem(UPLOAD_KEY(video));
  } catch {
    return null;
  }
}
function keepUpload(video: string, key: string | null) {
  try {
    if (key) sessionStorage.setItem(UPLOAD_KEY(video), key);
    else sessionStorage.removeItem(UPLOAD_KEY(video));
  } catch {}
}

/** An upload's type from the browser, or from the file name when the browser doesn't say (common for .mov). */
export function videoType(file: File): ReelUploadType | null {
  const type = file.type.toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (type === "video/mp4" || type === "video/x-m4v" || ext === "mp4" || ext === "m4v") return "video/mp4";
  if (type === "video/quicktime" || ext === "mov" || ext === "qt") return "video/quicktime";
  return type === "video/webm" || ext === "webm" ? "video/webm" : null;
}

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
export function ClipResults({ video, clips, fileUrl }: { video: ClipVideo; clips: ClipMoment[]; fileUrl?: string | null }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [playing, setPlaying] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [cuts, setCuts] = useState<Record<number, Cut>>({});
  const [working, setWorking] = useState<{ at: number; of: number } | null>(null);
  // The customer's file of the video on its way up (live site).
  const [sending, setSending] = useState<{ sent: number; total: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState<number | null>(null);
  // "One video": the picked clips joined, in the video's order, into one project (else a project each, as Cardboard's).
  const [together, setTogether] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => setCuts(readCuts(video.id)), [video.id]);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [working]);

  // Up to CLIP_BATCH_MAX clips an Edit (all of them open together in the editor): picking stops there and says so.
  const toggle = (i: number) => {
    if (!picked.has(i) && picked.size >= CLIP_BATCH_MAX) return setNote(`Pick up to ${CLIP_BATCH_MAX} clips at a time. Make more after these.`);
    setNote(null);
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };
  const many = clips.length > CLIP_BATCH_MAX;
  // "One video"'s length: the picked clips together, up to CLIP_JOIN_MAX (YouTube Shorts' 3 minutes).
  const joinedLength = [...picked].reduce((sum, i) => sum + (clips[i] ? clips[i].end - clips[i].start : 0), 0);
  const tooLong = joinedLength > CLIP_JOIN_MAX + 1;
  const full = picked.size >= Math.min(clips.length, CLIP_BATCH_MAX);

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
      body: JSON.stringify({ ...(video.upload?.file ? { file: video.upload.file } : { video: video.id }), start: c.start, end: c.end, title: c.title }),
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
  async function openInEditor(i: number, path: string, together?: { i: number; path: string }[], length?: number) {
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
    keepClipperClips(ready.map((r) => ({ title: clips[r.i].title, path: r.path, length: length ?? clips[r.i].end - clips[r.i].start, thumb: video.upload ? "" : `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg` })), path);
    router.push("/dashboard/edit/local");
  }

  /** The customer's file of the video, picked after Edit: checked against the video's length, uploaded, then the clips made. */
  async function sendFile(file: File | undefined) {
    const order = [...picked].sort((a, b) => a - b);
    if (!file || !order.length) return;
    setNote(null);
    const type = videoType(file);
    if (!type) return setNote("Upload an MP4, MOV or WebM video.");
    if (file.size > REEL_MAX_BYTES) return setNote("That file is too big. Videos can be up to 4 GB.");
    setSending({ sent: 0, total: file.size });
    let info;
    try {
      info = await measureVideo(file);
    } catch (err) {
      setSending(null);
      return setNote((err as Error).message);
    }
    if (video.duration && Math.abs(info.duration - video.duration) > Math.max(3, video.duration * 0.02)) {
      setSending(null);
      return setNote(`That file is ${clock(info.duration)} long and the YouTube video is ${clock(video.duration)}. Upload the same video.`);
    }
    try {
      const job = uploadVideo(file, type, (sent) => setSending({ sent, total: file.size }));
      const { key } = await job.done;
      keepUpload(video.id, key);
      setSending(null);
      await makeClips(order, key);
    } catch (err) {
      setSending(null);
      setNote((err as Error).message || "The upload didn't finish. Try again.");
    }
  }

  /**
   * Each picked clip a reel project on our servers, the editor opening on the first: cut from the upload (`key`), or
   * downloaded from YouTube, only its stretch (no key).
   */
  async function makeClips(order: number[], key: string | null) {
    setWorking({ at: 1, of: order.length });
    setNow(Date.now());
    const res = await fetch("/api/clipper/edit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ video: video.upload ? undefined : video.id, ...(key ? { key } : {}), owned: true, ...(together && order.length > 1 ? { join: true } : {}), clips: order.map((i) => ({ start: clips[i].start, end: clips[i].end, title: clips[i].title })) }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ids?: string[]; note?: string; error?: string; upgrade?: boolean } | null;
    if (!res?.ok || !body?.ids?.length) {
      setWorking(null);
      if (res?.status === 404) keepUpload(video.id, null); // the upload is gone: send it again next time
      if (body?.upgrade) return router.push("/dashboard/billing");
      return setNote(body?.error ?? "That didn't work. Try again in a moment.");
    }
    router.push(`/dashboard/videos/${body.ids[0]}/edit`);
  }

  // Edit: cut every picked clip in order (each a reel of its own), then open the first in the editor, the others in its Library.
  async function edit() {
    const order = [...picked].sort((a, b) => a - b);
    if (!order.length || working) return;
    setNote(null);
    // The live site: each picked clip becomes a reel project (/api/clipper/edit), downloaded from YouTube by our servers
    // or cut from the upload it was found in (or the customer's own file of the YouTube video, if they gave it); the
    // editor opens on the first while it's made, the others wait in Projects.
    if (together && order.length > 1 && tooLong) return setNote(`One video can be up to ${CLIP_JOIN_MAX / 60} minutes. Pick fewer or shorter clips.`);
    if (process.env.NODE_ENV === "production") {
      if (order.length > CLIP_BATCH_MAX) return setNote(`Pick up to ${CLIP_BATCH_MAX} clips at a time. Make more after these.`);
      return void makeClips(order, video.upload?.key ?? keptUpload(video.id));
    }
    const done: { i: number; path: string }[] = [];
    for (const [k, i] of order.entries()) {
      setWorking({ at: k + 1, of: order.length });
      setNow(Date.now());
      const path = await cutOne(i);
      if (path) done.push({ i, path });
    }
    setWorking(null);
    if (together && done.length > 1) {
      // "One video": the cut clips joined here, in the video's order, and that one opens.
      const inOrder = [...done].sort((a, b) => clips[a.i].start - clips[b.i].start);
      setWorking({ at: order.length, of: order.length });
      const res = await fetch("/api/local/clipper/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paths: inOrder.map((d) => d.path), title: clips[order[0]].title }),
      }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { path?: string; error?: string } | null;
      setWorking(null);
      if (!res?.ok || !body?.path) return setNote(body?.error ?? "Couldn't join the clips. Try again in a moment.");
      const length = inOrder.reduce((sum, d) => sum + clips[d.i].end - clips[d.i].start, 0);
      return void openInEditor(order[0], body.path, [{ i: order[0], path: body.path }], length);
    }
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
        <Button size="sm" variant="tertiary" disabled={Boolean(working)} onClick={() => (setNote(null), setPicked(full ? new Set() : new Set(clips.slice(0, CLIP_BATCH_MAX).map((_, i) => i))))}>
          {full ? "Clear all" : many ? `Select ${CLIP_BATCH_MAX}` : "Select all"}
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
                {video.upload ? (
                  fileUrl ? (
                    playing === i ? (
                      <FileClipPlayer src={fileUrl} start={c.start} end={c.end} title={c.title} />
                    ) : (
                      <button type="button" onClick={() => setPlaying(i)} className="group absolute inset-0" aria-label={`Play ${c.title}`}>
                        {/* The clip's first frame, from the file on this computer. */}
                        <video src={`${fileUrl}#t=${c.start.toFixed(1)}`} preload="metadata" muted playsInline className="size-full object-contain opacity-80 transition-opacity group-hover:opacity-100" />
                        <span className="absolute inset-0 m-auto flex size-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-transform group-hover:scale-110">
                          <Play className="size-5" fill="currentColor" />
                        </span>
                        <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
                          {clock(c.start)}–{clock(c.end)} · {length}s
                        </span>
                      </button>
                    )
                  ) : (
                    // Back on the page later, the file isn't open any more: the clip's times only.
                    <span className="absolute inset-0 flex items-center justify-center text-sm text-white/80 tabular-nums">
                      {clock(c.start)}–{clock(c.end)} · {length}s
                    </span>
                  )
                ) : playing === i ? (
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
          {sending
            ? `Uploading your video · ${Math.round((sending.sent / Math.max(1, sending.total)) * 100)}%. Then each clip is cut from it.`
            : working && process.env.NODE_ENV === "production"
              ? together && working.of > 1
                ? `Making one video of ${working.of} clips… the editor opens on it.`
                : `Making ${working.of} clip${working.of === 1 ? "" : "s"}… the editor opens on the first.`
              : working
            ? `Cutting clip ${working.at} of ${working.of} · ${seconds}s. The first opens in the editor when they're done.`
            : picked.size > 1 && together
              ? `One video · ${clock(joinedLength)}${tooLong ? ` · too long, up to ${CLIP_JOIN_MAX / 60}:00` : joinedLength > CLIP_JOIN_BEST ? " · Shorts do best under 1:00" : ""}`
              : picked.size
              ? `${picked.size} clip${picked.size === 1 ? "" : "s"} selected`
              : "Select the clips you want to keep"}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {note && <span className="text-xs text-red-900">{note}</span>}
          {/* Two or more picked: a project each (as Cardboard's clipping), or joined into one video. */}
          {picked.size > 1 && !working && !sending && (
            <div role="radiogroup" aria-label="How to make the picked clips" className="flex rounded-lg bg-gray-alpha-100 p-0.5 text-xs">
              {([[false, "Separate clips"], [true, "One video"]] as const).map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={together === value}
                  onClick={() => setTogether(value)}
                  title={value ? "Join the picked clips, in the video's order, into one video" : "Each picked clip becomes its own project"}
                  className={cn("h-7 rounded-md px-2.5 transition-colors", together === value ? "bg-background-100 text-gray-1000 shadow-sm" : "text-gray-900 hover:text-gray-1000")}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {/* Live: the customer's own file of the video, picked when Edit is pressed (YouTube doesn't let servers download). */}
          {process.env.NODE_ENV === "production" && !video.upload && picked.size > 0 && !working && !sending && (
            // If YouTube won't let our servers download a clip, the customer's own file of the video still works.
            <button type="button" onClick={() => fileInput.current?.click()} className="text-xs text-gray-900 underline-offset-2 hover:text-gray-1000 hover:underline">
              Have the video file? Use it instead
            </button>
          )}
          <input ref={fileInput} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="hidden" onChange={(e) => (void sendFile(e.target.files?.[0]), (e.target.value = ""))} />
          <Button variant="primary" disabled={!picked.size || (together && picked.size > 1 && tooLong) || Boolean(working) || Boolean(sending) || opening !== null} onClick={edit}>
            {working || sending ? <LoaderCircle className="size-4 animate-spin" /> : <Pencil className="size-4" />}
            {sending ? "Uploading…" : working ? "Cutting…" : `Edit ${picked.size || ""}`}
          </Button>
        </div>
      </div>
    </section>
  );
}
