"use client";
import { LoaderCircle, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// One found clip, played on its card as if it were its own video: YouTube's player without its controls (they'd show
// the whole video's timeline), under Hyped's own bar that runs from 0:00 to the clip's length. It starts at the clip's
// start, stops at its end and goes back to its start; a click on the picture plays or pauses, a click on the bar seeks
// inside the clip only.

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
};
type YTEvent = { target: YTPlayer; data: number };

declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, options: object) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

// YouTube's IFrame Player API, loaded once for the page.
let api: Promise<void> | null = null;
function loadApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  api ??= new Promise((resolve) => {
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      before?.();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
  return api;
}

const PLAYING = 1;
const ENDED = 0;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function ClipPlayer({ video, start, end, title }: { video: string; start: number; end: number; title: string }) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const length = Math.max(1, end - start);

  useEffect(() => {
    let gone = false;
    void loadApi().then(() => {
      if (gone || !host.current || !window.YT) return;
      const el = document.createElement("div");
      host.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId: video,
        host: "https://www.youtube-nocookie.com",
        width: "100%",
        height: "100%",
        playerVars: { start: Math.floor(start), end: Math.ceil(end), autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1 },
        events: {
          onReady: (e: YTEvent) => {
            if (gone) return;
            e.target.seekTo(start, true);
            e.target.playVideo();
            setReady(true);
          },
          onStateChange: (e: YTEvent) => setPlaying(e.data === PLAYING),
        },
      });
    });
    return () => {
      gone = true;
      player.current?.destroy();
      player.current = null;
    };
  }, [video, start, end]);

  // The clip's own clock, and its end: stop there and wait at its start.
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const p = player.current;
      if (!p) return;
      const now = p.getCurrentTime();
      if (now >= end - 0.15 || p.getPlayerState() === ENDED) {
        p.pauseVideo();
        p.seekTo(start, true);
        setAt(0);
        return;
      }
      setAt(Math.max(0, Math.min(length, now - start)));
    }, 200);
    return () => clearInterval(timer);
  }, [ready, start, end, length]);

  const toggle = () => {
    const p = player.current;
    if (!p) return;
    if (playing) p.pauseVideo();
    else p.playVideo();
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const p = player.current;
    if (!p) return;
    const box = e.currentTarget.getBoundingClientRect();
    const share = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    p.seekTo(start + share * length, true);
    setAt(share * length);
  };

  return (
    <div className="absolute inset-0">
      <div ref={host} className="absolute inset-0 [&>iframe]:size-full" />
      <ClipControls ready={ready} playing={playing} at={at} length={length} title={title} toggle={toggle} seek={seek} />
    </div>
  );
}

/** The clip's own controls over the picture: play or pause anywhere on it, and a bar from 0:00 to the clip's length. */
function ClipControls({ ready, playing, at, length, title, toggle, seek }: { ready: boolean; playing: boolean; at: number; length: number; title: string; toggle: () => void; seek: (e: React.MouseEvent<HTMLDivElement>) => void }) {
  return (
    <>
      {/* Over the picture: YouTube's own buttons and links stay out of reach, so the clip plays as a clip. */}
      <button type="button" onClick={toggle} aria-label={playing ? `Pause ${title}` : `Play ${title}`} className="absolute inset-0 flex items-center justify-center">
        {!ready ? (
          <LoaderCircle className="size-7 animate-spin text-white" />
        ) : (
          !playing && (
            <span className="flex size-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
              <Play className="size-5" fill="currentColor" />
            </span>
          )
        )}
      </button>
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent px-2.5 pb-2 pt-6 text-white">
        <button type="button" onClick={toggle} disabled={!ready} aria-label={playing ? "Pause" : "Play"} className="shrink-0">
          {playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4" fill="currentColor" />}
        </button>
        <div role="slider" aria-label="Seek in this clip" aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(at)} tabIndex={-1} onClick={seek} className="relative h-4 flex-1 cursor-pointer">
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/30" />
          <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-brand" style={{ width: `${(at / length) * 100}%` }} />
        </div>
        <span className="shrink-0 text-xs tabular-nums">
          {clock(at)} / {clock(length)}
        </span>
      </div>
    </>
  );
}

/**
 * The same for a clip of the customer's own upload, still on this computer: the file plays in a video element from the
 * clip's start to its end (an upload is never served back from our bucket).
 */
export function FileClipPlayer({ src, start, end, title }: { src: string; start: number; end: number; title: string }) {
  const el = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const length = Math.max(1, end - start);

  const toggle = () => {
    const v = el.current;
    if (!v || !ready) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = el.current;
    if (!v) return;
    const box = e.currentTarget.getBoundingClientRect();
    const share = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    v.currentTime = start + share * length;
    setAt(share * length);
  };

  return (
    <div className="absolute inset-0">
      <video
        ref={el}
        src={src}
        playsInline
        preload="auto"
        className="absolute inset-0 size-full object-contain"
        onLoadedMetadata={(e) => (e.currentTarget.currentTime = start)}
        onSeeked={() => {
          if (ready) return;
          setReady(true);
          void el.current?.play().catch(() => {});
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.currentTime >= end - 0.1 || v.ended) {
            v.pause();
            v.currentTime = start;
            setAt(0);
            return;
          }
          setAt(Math.max(0, Math.min(length, v.currentTime - start)));
        }}
      />
      <ClipControls ready={ready} playing={playing} at={at} length={length} title={title} toggle={toggle} seek={seek} />
    </div>
  );
}
