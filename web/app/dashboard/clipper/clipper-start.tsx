"use client";
import { Link2, LoaderCircle, Scissors, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ClipMoment } from "@launchreel/core/clipper";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ClipResults, type ClipVideo } from "./clip-results";

// The last clips found in this tab (sessionStorage).
const LAST = "hyped:clipper:last";
// A YouTube watch, short, live or share link.
const YOUTUBE = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?(.*&)?v=|shorts\/|live\/)|youtu\.be\/)[\w-]{11}/i;

/**
 * Where a Clipper job starts: a YouTube link (with the tick that the video is theirs to clip) or an upload. A link's
 * moments come back in seconds (/api/clipper/find reads the captions, not the video) and list under the form; uploads
 * are the next step (docs/CLIPPER.md).
 */
export function ClipperStart() {
  const [mode, setMode] = useState<"link" | "upload">("link");
  const [link, setLink] = useState("");
  const [owned, setOwned] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null); // when the search started
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<{ video: ClipVideo; clips: ClipMoment[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const linkOk = YOUTUBE.test(link.trim());
  const ready = mode === "link" ? linkOk && owned : Boolean(file);

  // The last clips found, kept for this tab: coming back from the editor, they're still here (none is fine).
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(LAST) ?? "null") as { video: ClipVideo; clips: ClipMoment[]; link?: string } | null;
      if (saved?.video && saved.clips?.length) {
        setResult({ video: saved.video, clips: saved.clips });
        if (saved.link) setLink(saved.link);
      }
    } catch {}
  }, []);

  // The seconds it's been working, for the line under the button.
  useEffect(() => {
    if (busy === null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [busy]);
  const seconds = busy === null ? 0 : Math.max(0, Math.round((now - busy) / 1000));

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy !== null) return;
    if (mode === "upload") return setNote("Clipping an upload comes next. For now, paste a YouTube link.");
    setNote(null);
    setResult(null);
    const at = Date.now();
    setBusy(at);
    setNow(at);
    const res = await fetch("/api/clipper/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: link.trim(), owned }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { video?: ClipVideo; clips?: ClipMoment[]; error?: string } | null;
    setBusy(null);
    if (!res?.ok || !body?.video || !body.clips) return setNote(body?.error ?? "That didn't work. Try again in a moment.");
    setResult({ video: body.video, clips: body.clips });
    try {
      sessionStorage.setItem(LAST, JSON.stringify({ video: body.video, clips: body.clips, link: link.trim() }));
    } catch {}
  };

  return (
    <div className="space-y-8">
      <form onSubmit={start} className="rounded-2xl border border-gray-alpha-400 bg-background-100 p-5 md:p-6">
        <div role="tablist" aria-label="Where the video comes from" className="inline-flex rounded-lg border border-gray-alpha-400 p-0.5">
          {(
            [
              ["link", "YouTube link", Link2],
              ["upload", "Upload", Upload],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => (setMode(id), setNote(null))}
              className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm", mode === id ? "bg-gray-alpha-200 font-medium text-gray-1000" : "text-gray-900 hover:text-gray-1000")}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>

        {mode === "link" ? (
          <div className="mt-5 space-y-3">
            <input
              id="clip-link"
              value={link}
              onChange={(e) => (setLink(e.target.value), setNote(null))}
              placeholder="https://www.youtube.com/watch?v=…"
              aria-label="YouTube link"
              className="h-11 w-full rounded-lg border border-gray-alpha-400 bg-background-100 px-3 text-sm text-gray-1000 outline-none focus:border-gray-alpha-600"
            />
            {link.trim() && !linkOk && <p className="text-xs text-red-900">That doesn&apos;t look like a YouTube video link.</p>}
            <label className="flex items-start gap-2.5 text-sm text-gray-900">
              <input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} className="mt-0.5 size-4 accent-current" />
              <span>I own this video, or I have the right to clip it.</span>
            </label>
          </div>
        ) : (
          <div className="mt-5">
            <input ref={input} type="file" accept="video/*" className="hidden" onChange={(e) => (setFile(e.target.files?.[0] ?? null), setNote(null), (e.target.value = ""))} />
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-alpha-500 px-4 py-8 text-sm text-gray-900 transition-colors hover:border-gray-alpha-600 hover:text-gray-1000"
            >
              <Upload className="size-5" />
              {file ? <span className="font-medium text-gray-1000">{file.name}</span> : "Choose a video: up to 60 minutes"}
            </button>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={!ready || busy !== null}>
            {busy !== null ? <LoaderCircle className="size-4 animate-spin" /> : <Scissors className="size-4" />}
            {busy !== null ? "Finding clips…" : "Find clips"}
          </Button>
          <span className="text-xs text-gray-900">
            {busy !== null ? `${seconds < 5 ? "Reading the video" : "Finding the best moments"} · ${seconds}s` : "Finding clips is free. Each clip you keep costs what a reel does."}
          </span>
        </div>
        {note && <p className="mt-3 rounded-lg bg-gray-alpha-100 px-3 py-2 text-sm text-gray-1000">{note}</p>}
      </form>

      {result && <ClipResults key={result.video.id} video={result.video} clips={result.clips} />}
    </div>
  );
}
