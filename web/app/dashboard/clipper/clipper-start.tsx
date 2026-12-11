"use client";
import { Link2, LoaderCircle, Scissors, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CLIPPER_DAILY, CLIPPER_MAX_MINUTES, type ClipMoment } from "@launchreel/core/clipper";
import { REEL_MAX_BYTES } from "@launchreel/core/reel";
import { measureVideo } from "@/components/reels/measure";
import { uploadVideo } from "@/components/reels/upload";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ClipResults, videoType, type ClipVideo } from "./clip-results";

// The last clips found in this tab (sessionStorage), and an upload's search still running (live site), to pick up again.
const LAST = "hyped:clipper:last";
const RUN = "hyped:clipper:run";
type SavedRun = { run: string; key: string; title: string; duration: number };
// Local development sends an upload to the dev server in parts this big (its middleware reads up to 10 MB a request).
const LOCAL_PART = 8 * 1024 * 1024;
const live = process.env.NODE_ENV === "production";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const remember = (key: string, value: unknown) => {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
// A YouTube watch, short, live or share link.
const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const YOUTUBE = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?(.*&)?v=|shorts\/|live\/)|youtu\.be\/)[\w-]{11}/i;

/**
 * Where a Clipper job starts: a YouTube link (with the tick that the video is theirs to clip) or an upload. A link's
 * moments come back in seconds (/api/clipper/find reads the captions, not the video) and list under the form. An
 * upload goes to our bucket and is heard there (/api/clipper/upload: a few minutes for an hour); its clips are cut from
 * it straight away on Edit, and play on their cards from the file still open here. Local development does the same on
 * this computer (/api/local/clipper/*).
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
  // An upload on its way (bytes sent of all), and the file open here for the cards to play.
  const [sending, setSending] = useState<{ sent: number; total: number } | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const gone = useRef(false);
  const linkOk = YOUTUBE.test(link.trim());
  const ready = owned && (mode === "link" ? linkOk : Boolean(file));

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  useEffect(() => () => void (fileUrl && URL.revokeObjectURL(fileUrl)), [fileUrl]);

  // The last clips found, kept for this tab: coming back from the editor, they're still here (none is fine).
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(LAST) ?? "null") as { video: ClipVideo; clips: ClipMoment[]; link?: string } | null;
      if (saved?.video && saved.clips?.length) {
        setResult({ video: saved.video, clips: saved.clips });
        if (saved.link) setLink(saved.link);
        if (saved.video.upload) setMode("upload");
      }
      // An upload's search was running when the page was left: wait for it again.
      const running = JSON.parse(sessionStorage.getItem(RUN) ?? "null") as SavedRun | null;
      if (live && running?.run) {
        setMode("upload");
        const at = Date.now();
        setBusy(at);
        setNow(at);
        void follow(running).finally(() => setBusy(null));
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  /** Shows the clips found in an upload, and keeps them for this tab. */
  function found(video: ClipVideo, clips: ClipMoment[]) {
    setResult({ video, clips });
    remember(LAST, { video, clips });
  }

  /** Waits for an upload's search on our servers (live site), then shows its clips or why there are none. */
  async function follow(run: SavedRun) {
    for (;;) {
      await wait(4000);
      if (gone.current) return;
      const res = await fetch(`/api/clipper/upload?run=${encodeURIComponent(run.run)}`).catch(() => null);
      if (!res) continue; // offline for a moment: ask again
      const body = (await res.json().catch(() => null)) as { status?: string; clips?: ClipMoment[] | null; error?: string | null; duration?: number } | null;
      if (body?.status === "running") continue;
      remember(RUN, null);
      if (!res.ok || body?.status !== "done" || !body.clips?.length) return setNote(body?.error ?? "Finding clips didn't work. Try again in a moment.");
      return found({ id: `upload-${run.run}`, title: run.title, channel: null, duration: body.duration ?? run.duration, upload: { key: run.key } }, body.clips);
    }
  }

  /** An upload: checked here, sent up, heard, and its clips shown. */
  async function findInUpload(chosen: File) {
    const type = videoType(chosen);
    if (!type) return setNote("Upload an MP4, MOV or WebM video.");
    if (chosen.size > REEL_MAX_BYTES) return setNote("That file is too big. Videos can be up to 4 GB.");
    const info = await measureVideo(chosen).catch((err: Error) => err);
    if (info instanceof Error) return setNote(info.message);
    if (info.duration > CLIPPER_MAX_MINUTES * 60 + 5) return setNote(`That video is ${Math.round(info.duration / 60)} minutes. The Clipper takes videos up to ${CLIPPER_MAX_MINUTES} minutes.`);
    if (info.duration < 90) return setNote("That video is already short. Upload a longer one: a podcast, talk, interview or stream.");
    const title = chosen.name.replace(/\.[^.]+$/, "").trim() || "Video";
    setResult(null);
    setFileUrl(null);
    remember(LAST, null);
    setSending({ sent: 0, total: chosen.size });
    try {
      if (live) {
        const { key } = await uploadVideo(chosen, type, (sent) => setSending({ sent, total: chosen.size })).done;
        setSending(null);
        const res = await fetch("/api/clipper/upload", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ key, name: chosen.name, duration: info.duration, owned }),
        }).catch(() => null);
        const body = (await res?.json().catch(() => null)) as { run?: string; error?: string } | null;
        if (!res?.ok || !body?.run) return setNote(body?.error ?? "Finding clips didn't start. Try again in a moment.");
        const run = { run: body.run, key, title, duration: info.duration };
        remember(RUN, run);
        setFileUrl(URL.createObjectURL(chosen));
        await follow(run);
        return;
      }
      // Local development: sent to the dev server in parts, then heard and picked there.
      const file = `${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("")}.${type === "video/quicktime" ? "mov" : type === "video/webm" ? "webm" : "mp4"}`;
      for (let at = 0, part = 0; at < chosen.size; at += LOCAL_PART, part++) {
        const res = await fetch(`/api/local/clipper/upload?file=${file}&part=${part}`, { method: "POST", body: chosen.slice(at, at + LOCAL_PART) }).catch(() => null);
        if (!res?.ok) return setNote("The upload didn't finish. Try again.");
        setSending({ sent: Math.min(chosen.size, at + LOCAL_PART), total: chosen.size });
      }
      setSending(null);
      const res = await fetch("/api/local/clipper/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file, name: chosen.name }) }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { duration?: number; clips?: ClipMoment[]; error?: string } | null;
      if (!res?.ok || !body?.clips?.length) return setNote(body?.error ?? "Finding clips didn't work. Try again in a moment.");
      setFileUrl(URL.createObjectURL(chosen));
      found({ id: `upload-${file.slice(0, 12)}`, title, channel: null, duration: body.duration ?? info.duration, upload: { file } }, body.clips);
    } catch (err) {
      setNote((err as Error).message || "The upload didn't finish. Try again.");
    } finally {
      setSending(null);
    }
  }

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
    setNote(null);
    const at = Date.now();
    setBusy(at);
    setNow(at);
    if (mode === "upload") {
      if (file) await findInUpload(file);
      return setBusy(null);
    }
    setResult(null);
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

        <label className="mt-3 flex items-start gap-2.5 text-sm text-gray-900">
          <input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} className="mt-0.5 size-4 accent-current" />
          <span>I own this video, or I have the right to clip it.</span>
        </label>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={!ready || busy !== null}>
            {busy !== null ? <LoaderCircle className="size-4 animate-spin" /> : <Scissors className="size-4" />}
            {sending ? "Uploading…" : busy !== null ? "Finding clips…" : "Find clips"}
          </Button>
          <span className="text-xs text-gray-900">
            {sending
              ? `Uploading your video · ${Math.round((sending.sent / Math.max(1, sending.total)) * 100)}%`
              : busy !== null && mode === "upload"
                ? `Listening to the video and finding the best moments · ${clockOf(seconds)}. A long video takes a few minutes; you can leave this page open.`
                : busy !== null
                  ? `${seconds < 5 ? "Reading the video" : "Finding the best moments"} · ${seconds}s`
                  : `Finding clips is free, in ${CLIPPER_DAILY} videos a day. Each clip you keep costs what a reel does.`}
          </span>
        </div>
        {note && <p className="mt-3 rounded-lg bg-gray-alpha-100 px-3 py-2 text-sm text-gray-1000">{note}</p>}
      </form>

      {result && <ClipResults key={result.video.id} video={result.video} clips={result.clips} fileUrl={fileUrl} />}
    </div>
  );
}
