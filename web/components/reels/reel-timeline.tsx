"use client";
import { AudioLines, Captions, MessageSquare, Diamond, Eye, EyeOff, Film, Magnet, Maximize, Minimize, Music, Pause, Play, Redo2, Scissors, SkipBack, SkipForward, Smile, Sparkles, Undo2, Video, X, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { CaptionLine } from "@launchreel/core/captions";
import { EFFECTS, effectSpan } from "@launchreel/core/effects";
import { bedLabel } from "@launchreel/core/music-beds";
import type { ReelEdit } from "@launchreel/core/reel";
import { REEL_SOUNDS } from "@launchreel/core/sounds";
import { emojiShows, type ZoomWindow } from "@launchreel/core/timeline";
import { TRANSITIONS, type TransitionJoint } from "@launchreel/core/transitions";
import { cn } from "@/lib/cn";

export type TimelineItem =
  | { kind: "line"; word: number }
  | { kind: "effect"; index: number }
  | { kind: "zoom"; word: number }
  | { kind: "emoji"; word: number }
  | { kind: "sound"; index: number }
  | { kind: "trim"; index: number }
  | { kind: "broll"; index: number }
  | { kind: "music" }
  | { kind: "transition"; at: number }
  /** A clip of the video: a kept stretch between cuts and the creator's splits (`start`, on the recording's clock). */
  | { kind: "clip"; start: number };

/** One line of the timeline's right-click menu. */
export type TimelineMenuItem = { label: string; keys?: string; onSelect: () => void; danger?: boolean } | "-";

/**
 * The video's clips, as the Video track shows them: the stretches kept between the cuts, divided again at the creator's
 * splits. Each is [start, end] on the recording's clock.
 */
export function videoClips(edit: Pick<ReelEdit, "duration" | "trims"> & { splits?: readonly number[] }): [number, number][] {
  const trims = [...edit.trims].sort((a, b) => a.start - b.start);
  const kept: [number, number][] = [];
  let from = 0;
  for (const t of trims) {
    if (t.start - from > 0.01) kept.push([from, t.start]);
    from = Math.max(from, t.end);
  }
  if (edit.duration - from > 0.01) kept.push([from, edit.duration]);
  const splits = edit.splits ?? [];
  return kept.flatMap(([a, b]) => {
    const inside = splits.filter((s) => s > a + 0.05 && s < b - 0.05);
    const points = [a, ...inside, b];
    return points.slice(0, -1).map((p, i): [number, number] => [p, points[i + 1]]);
  });
}
/** A B-roll shot's span on the recording's clock (it plays straight over any cut inside it). */
export type BrollSpan = { index: number; start: number; end: number; query: string };
/** A piece being dragged: by its body (moved) or by an edge (resized), `delta` seconds from where the drag began. */
export type TimelineDrag = { item: TimelineItem; mode: "move" | "start" | "end"; delta: number; copy?: boolean };
/**
 * The header's controls, where Cardboard's editor has them: the time and undo, redo and snap on the left; back, play and
 * forward in the middle (back and forward go a caption line); zoom and full screen on the right.
 */
export type TimelineControls = {
  now: string;
  total: string;
  playing: boolean;
  onPlay: () => void;
  onBack: () => void;
  onForward: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  snap: boolean;
  onSnap: () => void;
  full: boolean;
  onFull: () => void;
  /** Split the video at the playhead (as Cardboard's "Split at playhead"), when there's a clip to split there. */
  onSplit?: () => void;
};

const TRIM_NAME = { pause: "Pause", filler: "Filler", retake: "Retake", cut: "Cut" } as const;

// The tracks' names on the left, with the playhead's timecode over them.
const LABEL = 104;
// 1×: the whole reel fits (Fit); up to 16× closer. The buttons step by half again; the slider is on a log scale.
const MAX_ZOOM = 16;
const ZOOM_STEP = 1.5;
// The ruler's spacing: the closest of these that leaves room for its labels.
const TICK_STEPS = [0.5, 1, 2, 5, 10, 30, 60];
const TICK_PX = 56;
// A press that moves less than this is a click, not a drag.
const DRAG_PX = 3;
// Whether empty tracks are hidden, remembered in this browser.
const HIDE_EMPTY_KEY = "hyped:timeline-hide-empty";
const TRACK_ICON: Record<string, LucideIcon> = { Cuts: Scissors, Captions, "B-roll": Film, Transitions: Diamond, Zooms: ZoomIn, Effects: Sparkles, Emojis: Smile, Sounds: AudioLines, Music };
// The playhead as a timecode, 00:00:01.250.
const timecode = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
};
// A header button: an icon, its name in the tooltip.
const TOOL = "flex size-7 items-center justify-center rounded-md text-gray-900 transition-colors hover:bg-gray-alpha-200 hover:text-gray-1000 disabled:opacity-40 disabled:hover:bg-transparent";

const same = (a: TimelineItem | null | undefined, b: TimelineItem) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The reel along time, CapCut-style, on the recording's clock: the video, what's cut (hatched across every track), the
 * captions, the B-roll, the transitions (a marker at each joint), the effects and punch-ins, the emojis, the sounds and the music, the shot changes marked across
 * them, and the playhead. Click or drag the ruler to move the playhead; click a piece to select it and edit it.
 *
 * Editing on it, as Cardboard's and CapCut's timelines do: drag a B-roll shot, an effect, a sound or a cut to move it,
 * and the edge of a shot, an effect or a cut to change its length (`onDrag` while it moves, live; `onDragEnd` after);
 * drag across the video to select a stretch (`onRange`) and cut it out (`onCutRange`).
 */
export function ReelTimeline({
  edit,
  lines,
  windows,
  broll,
  joints = [],
  time,
  duration,
  showEmojis,
  showZooms,
  showSounds,
  selected,
  alsoSelected = [],
  range,
  onAskRange,
  onSeek,
  onPick,
  onDrag,
  onDragEnd,
  onRange,
  onCutRange,
  onSkim,
  onTrimEdge,
  onTrimEnd,
  onSplit,
  menu,
  controls,
  video: clip,
}: {
  edit: ReelEdit;
  lines: CaptionLine[];
  windows: ZoomWindow[];
  broll: BrollSpan[];
  joints?: readonly TransitionJoint[];
  time: number;
  duration: number;
  showEmojis: boolean;
  showZooms: boolean;
  showSounds: boolean;
  selected?: TimelineItem | null;
  /** More pieces picked with Shift or ⌘/Ctrl (as Cardboard's multi-select): removed, copied or duplicated together. */
  alsoSelected?: readonly TimelineItem[];
  range?: [number, number] | null;
  /** The stretch selected, handed to Ask AI (as Cardboard's ruler range for the Director). */
  onAskRange?: () => void;
  onSeek: (t: number) => void;
  /** A piece clicked; `add` when Shift or ⌘/Ctrl was held (adds it to the pick, or takes it out). */
  onPick: (item: TimelineItem, add?: boolean) => void;
  onDrag?: (drag: TimelineDrag) => void;
  onDragEnd?: () => void;
  onRange?: (range: [number, number] | null) => void;
  onCutRange?: () => void;
  /**
   * The pointer over the tracks (no button pressed), as Cardboard's skimmer: the preview shows that moment while the
   * playhead stays; null when it leaves.
   */
  onSkim?: (t: number | null) => void;
  /** A clip's start or end edge (at `edge`) on the Video track dragged to a second: trimmed from that end (live); `onTrimEnd` after. */
  onTrimEdge?: (side: "start" | "end", edge: number, t: number) => void;
  /** Split the video into two clips at a second (✂ on the pointer's line). */
  onSplit?: (t: number) => void;
  /** The right-click menu at a second, for what's under the pointer (a piece, a clip of the video, or nothing). */
  menu?: (t: number, item: TimelineItem | null) => TimelineMenuItem[];
  onTrimEnd?: () => void;
  controls?: TimelineControls;
  /** The clip itself, for the Video track's filmstrip and its name on it, as Cardboard's track shows them. */
  video?: { src: string; name: string };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setWidth(el.clientWidth));
    resize.observe(el);
    setWidth(el.clientWidth);
    return () => resize.disconnect();
  }, []);
  const perSecond = (Math.max(200, width - LABEL - 8) / Math.max(1, duration)) * zoom;
  const frames = useFilmstrip(clip?.src, FILMSTRIP_FRAMES);
  const sound = useWaveform(clip?.src);
  const x = (t: number) => t * perSecond;
  const full = x(duration);

  // Zooming keeps one moment where it is on screen: the pointer's (scrolling with ⌘ or Ctrl, or a trackpad pinch), or
  // the playhead's (the buttons and the slider; the middle when the playhead is out of view). Fit shows the whole reel.
  const anchor = useRef<{ t: number; px: number } | null>(null);
  const zoomTo = (next: number, px?: number) => {
    const el = box.current;
    const z = Math.min(MAX_ZOOM, Math.max(1, next));
    if (!el || z === zoom) return;
    const head = LABEL + x(time) - el.scrollLeft;
    const at = px ?? (head > LABEL && head < el.clientWidth ? head : el.clientWidth / 2);
    anchor.current = { t: Math.max(0, Math.min(duration, (el.scrollLeft + at - LABEL) / perSecond)), px: at };
    setZoom(z);
  };
  useLayoutEffect(() => {
    const el = box.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = Math.max(0, LABEL + a.t * perSecond - a.px);
  }, [perSecond]);
  // React listens to the wheel passively, so it can't stop the page zooming: this listener isn't.
  const zoomer = useRef(zoomTo);
  zoomer.current = zoomTo;
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomer.current(zoomNow.current * Math.exp(-e.deltaY * 0.0025), e.clientX - el.getBoundingClientRect().left);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Keep the playhead in view while it plays (not when the scale changes: zooming keeps its own moment in place).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const at = LABEL + x(time);
    if (at < el.scrollLeft + LABEL + 16 || at > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = Math.max(0, at - LABEL - el.clientWidth * 0.3);
    // Only when the time moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time]);

  const [hideEmpty, setHideEmpty] = useState(true);
  useEffect(() => {
    try {
      setHideEmpty(localStorage.getItem(HIDE_EMPTY_KEY) !== "0");
    } catch {}
  }, []);
  const toggleEmpty = () => {
    setHideEmpty((h) => {
      try {
        localStorage.setItem(HIDE_EMPTY_KEY, h ? "0" : "1");
      } catch {}
      return !h;
    });
  };

  const seeking = useRef(false);
  const timeAt = (e: ReactPointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.max(0, Math.min(duration, (e.clientX - rect.left) / perSecond));
  };
  const capture = (e: ReactPointerEvent) => {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };
  const scrub = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("[data-piece]")) return;
      seeking.current = true;
      capture(e);
      onSeek(timeAt(e));
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (!seeking.current) return;
      const t = timeAt(e);
      onSeek(t);
      // Heard while scrubbing, as Cardboard's timeline: a short bit of the sound where the pointer is.
      sound.hear(t);
    },
    onPointerUp: () => (seeking.current = false),
  };
  // The ruler, as Cardboard's: a click moves the playhead, a drag along it marks a stretch (to cut out, or for Ask AI).
  const marking = useRef<{ from: number; x0: number; moved: boolean } | null>(null);
  const ruler = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      capture(e);
      marking.current = { from: timeAt(e), x0: e.clientX, moved: false };
      onSeek(timeAt(e));
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const m = marking.current;
      if (!m || (!m.moved && Math.abs(e.clientX - m.x0) < DRAG_PX)) return;
      m.moved = true;
      const to = timeAt(e);
      onRange?.([Math.min(m.from, to), Math.max(m.from, to)]);
    },
    onPointerUp: () => {
      if (marking.current && !marking.current.moved) onRange?.(null);
      marking.current = null;
    },
  };

  // The video track: a click moves the playhead, a drag selects the stretch to cut.
  const selecting = useRef<{ from: number; x0: number; moved: boolean } | null>(null);
  const video = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      capture(e);
      selecting.current = { from: timeAt(e), x0: e.clientX, moved: false };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const s = selecting.current;
      if (!s) return;
      if (!s.moved && Math.abs(e.clientX - s.x0) < DRAG_PX) return;
      s.moved = true;
      const to = timeAt(e);
      onRange?.([Math.min(s.from, to), Math.max(s.from, to)]);
    },
    onPointerUp: (e: ReactPointerEvent) => {
      const s = selecting.current;
      selecting.current = null;
      if (s && !s.moved) {
        // A click picks the clip there (as Cardboard's), and moves the playhead to it.
        onRange?.(null);
        const t = timeAt(e);
        onSeek(t);
        const clip = clips.find(([a, b]) => t >= a && t < b);
        if (clip) onPick({ kind: "clip", start: clip[0] }, e.shiftKey || e.metaKey || e.ctrlKey);
      }
    },
  };

  // A piece: a click picks it; a drag of its body moves it, of an edge resizes it (where `edges` allows).
  // Alt/Option held when the drag starts: a copy is dragged, and the piece stays (as Cardboard's Option-drag).
  const dragging = useRef<{ item: TimelineItem; mode: TimelineDrag["mode"]; x0: number; moved: boolean; copy: boolean } | null>(null);
  const grip = (item: TimelineItem, moves: boolean, edges: { start?: boolean; end?: boolean }) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      e.stopPropagation();
      const edge = (e.target as HTMLElement).dataset.edge as "start" | "end" | undefined;
      const mode = edge && edges[edge] ? edge : "move";
      if (mode === "move" && !moves) return void (dragging.current = { item, mode, x0: e.clientX, moved: false, copy: false });
      capture(e);
      dragging.current = { item, mode, x0: e.clientX, moved: false, copy: mode === "move" && e.altKey };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const d = dragging.current;
      if (!d || !onDrag || (d.mode === "move" && !moves)) return;
      if (!d.moved && Math.abs(e.clientX - d.x0) < DRAG_PX) return;
      d.moved = true;
      onDrag({ item: d.item, mode: d.mode, delta: (e.clientX - d.x0) / perSecond, ...(d.copy ? { copy: true } : {}) });
    },
    onPointerUp: (e: ReactPointerEvent) => {
      const d = dragging.current;
      dragging.current = null;
      if (!d) return;
      if (d.moved) onDragEnd?.();
      else onPick(d.item, e.shiftKey || e.metaKey || e.ctrlKey);
    },
  });

  // The skimmer: a line that follows the pointer over the tracks, its time over it (one preview seek a frame).
  const content = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // The right-click menu, where it opened and its lines.
  const [openMenu, setOpenMenu] = useState<{ x: number; y: number; items: TimelineMenuItem[] } | null>(null);
  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [openMenu]);
  const skimFrame = useRef(0);
  const skimTo = useRef<number | null>(null);
  const skimmer = {
    onPointerMove: (e: ReactPointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      // On the time label (with its ✂), it stays put, so its button can be reached and clicked.
      if ((e.target as HTMLElement).closest("[data-skim-label]")) return;
      const rect = content.current?.getBoundingClientRect();
      if (!rect) return;
      const px = e.clientX - rect.left - LABEL;
      const t = px < 0 ? null : Math.max(0, Math.min(duration, px / perSecond));
      setHover(t);
      skimTo.current = t;
      if (!skimFrame.current) skimFrame.current = requestAnimationFrame(() => ((skimFrame.current = 0), onSkim?.(skimTo.current)));
    },
    onPointerLeave: () => {
      setHover(null);
      cancelAnimationFrame(skimFrame.current);
      skimFrame.current = 0;
      onSkim?.(null);
    },
  };
  useEffect(() => () => cancelAnimationFrame(skimFrame.current), []);

  // The playhead taken by its handle or line and dragged (a hand over it, as Cardboard's), heard as it goes.
  const headDrag = useRef(false);
  const tAtClient = (clientX: number) => {
    const rect = content.current?.getBoundingClientRect();
    return rect ? Math.max(0, Math.min(duration, (clientX - rect.left - LABEL) / perSecond)) : time;
  };
  const head = {
    onPointerDown: (e: ReactPointerEvent) => {
      e.stopPropagation();
      capture(e);
      headDrag.current = true;
      setHover(null);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (!headDrag.current) return;
      const t = tAtClient(e.clientX);
      onSeek(t);
      sound.hear(t);
    },
    onPointerUp: () => (headDrag.current = false),
  };

  // The clip's own edges on the Video track: drag the start or the end in to trim it from that end (a cut from 0, or to
  // the end), as Cardboard's "trim from any edge".
  const clips = videoClips({ duration, trims: edit.trims, splits: edit.splits });
  const edgeDrag = useRef<{ side: "start" | "end"; at: number } | null>(null);
  const edge = (side: "start" | "end", at: number) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      capture(e);
      edgeDrag.current = { side, at };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const d = edgeDrag.current;
      if (!d || d.side !== side || d.at !== at) return;
      onTrimEdge?.(side, at, tAtClient(e.clientX));
    },
    onPointerUp: () => {
      if (edgeDrag.current) onTrimEnd?.();
      edgeDrag.current = null;
    },
  });

  const step = TICK_STEPS.find((s) => x(s) >= TICK_PX) ?? TICK_STEPS[TICK_STEPS.length - 1];
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, k) => k * step);
  // Seconds, as Cardboard's ruler counts them (5s, 10s; 1m 5s past a minute).
  const tickLabel = (t: number) => (t < 60 ? `${step < 1 ? t.toFixed(1) : Math.round(t)}s` : `${Math.floor(t / 60)}m${Math.round(t % 60) ? ` ${Math.round(t % 60)}s` : ""}`);
  const piece = (
    item: TimelineItem,
    left: number,
    w: number,
    className: string,
    title: string,
    children: React.ReactNode,
    editable: { moves?: boolean; start?: boolean; end?: boolean } = {},
  ) => {
    const on = same(selected, item) || alsoSelected.some((a) => same(a, item));
    const canEdit = Boolean(onDrag) && (editable.moves || editable.start || editable.end);
    return (
      <div
        key={JSON.stringify(item)}
        role="button"
        tabIndex={0}
        data-piece
        data-item={JSON.stringify(item)}
        title={title}
        aria-label={title}
        aria-pressed={on}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(item))}
        {...grip(item, Boolean(editable.moves), editable)}
        className={cn(
          "absolute top-1 flex h-5 touch-none select-none items-center overflow-hidden whitespace-nowrap rounded px-1 text-[11px] leading-none outline-none focus-visible:ring-2 focus-visible:ring-gray-1000",
          editable.moves && onDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
          on && "z-10 ring-2 ring-brand",
          className,
        )}
        style={{ left, width: Math.max(w, 6) }}
      >
        {canEdit && editable.start && <span data-edge="start" className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-black/0 hover:bg-black/20" />}
        <span className="pointer-events-none truncate">{children}</span>
        {canEdit && editable.end && <span data-edge="end" className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-black/0 hover:bg-black/20" />}
      </div>
    );
  };
  const shows = showEmojis ? emojiShows(edit, lines) : [];
  const music = edit.audio.music;
  // Every track this reel can have; the empty ones show only when the customer asks for them (the toggle), Captions always.
  const all: { name: string; items: React.ReactNode[]; always?: boolean }[] = [
    {
      name: "Cuts",
      items: edit.trims.map((t, i) =>
        piece({ kind: "trim", index: i }, x(t.start), x(t.end) - x(t.start), "bg-red-700/20 text-red-900 shadow-[inset_2px_0_0_var(--color-red-700)] hover:bg-red-700/30", `${TRIM_NAME[t.reason]} cut, ${(t.end - t.start).toFixed(1)} s at ${t.start.toFixed(1)} s`, TRIM_NAME[t.reason], { moves: true, start: true, end: true }),
      ),
    },
    {
      name: "Captions",
      always: true,
      items: lines.map((l) => piece({ kind: "line", word: l.words[0].i }, x(l.start), x(l.end) - x(l.start) - 1, "bg-gray-alpha-200 text-gray-1000 shadow-[inset_2px_0_0_var(--color-gray-600)] hover:bg-gray-alpha-300", l.text, l.text)),
    },
    {
      name: "B-roll",
      items: broll.map((b) =>
        piece({ kind: "broll", index: b.index }, x(b.start), x(b.end) - x(b.start) - 1, "bg-green-700/20 text-green-900 shadow-[inset_2px_0_0_var(--color-green-700)] hover:bg-green-700/30", `B-roll: ${b.query || "stock clip"} at ${b.start.toFixed(1)} s`, b.query || "B-roll", { moves: true, start: true, end: true }),
      ),
    },
    ...(joints.length
      ? [
          {
            name: "Transitions",
            // A marker on each joint (where the next shot starts), as wide as its name allows before the next.
            items: joints.map((j, i) => {
              const left = x(j.at) - 5;
              const room = (joints[i + 1] ? x(joints[i + 1].at) - 5 : Infinity) - left - 2;
              const label = TRANSITIONS[j.kind].label;
              return piece({ kind: "transition", at: j.at }, left, Math.min(Math.max(10, room), 74), "bg-pink-700/20 text-pink-900 shadow-[inset_2px_0_0_var(--color-pink-700)] hover:bg-pink-700/30", `${label} at ${j.at.toFixed(1)} s, ${j.length.toFixed(2)} s`, <>◆ {label}</>);
            }),
          },
        ]
      : []),
    ...(showZooms ? [{ name: "Zooms", items: windows.map((z) => piece({ kind: "zoom", word: z.word ?? 0 }, x(z.start), x(z.end + 0.45) - x(z.start), "bg-blue-700/20 text-blue-900 shadow-[inset_2px_0_0_var(--color-blue-700)] hover:bg-blue-700/30", `Punch-in at ${z.start.toFixed(1)} s`, "Zoom")) }] : []),
    {
      name: "Effects",
      items: edit.effects.map((e, i) => {
        const [a, b] = effectSpan(e);
        const left = x(Math.max(0, a));
        // Up to the next effect, so neighbours don't cover each other (the full name is in the tooltip).
        const room = (edit.effects[i + 1] ? x(Math.max(0, effectSpan(edit.effects[i + 1])[0])) : Infinity) - left - 2;
        return piece({ kind: "effect", index: i }, left, Math.min(Math.max(x(b) - left, 34), Math.max(10, room)), "bg-purple-700/20 text-purple-900 shadow-[inset_2px_0_0_var(--color-purple-700)] hover:bg-purple-700/30", `${EFFECTS[e.effect].label} at ${e.at.toFixed(1)} s`, EFFECTS[e.effect].label, { moves: true, end: true });
      }),
    },
    ...(showEmojis ? [{ name: "Emojis", items: shows.map((s) => piece({ kind: "emoji", word: s.word }, x(s.start), x(s.end) - x(s.start), "bg-amber-700/20 shadow-[inset_2px_0_0_var(--color-amber-700)] hover:bg-amber-700/30", `${s.emoji} at ${s.start.toFixed(1)} s`, <span className="text-[13px]">{s.emoji}</span>)) }] : []),
    ...(showSounds
      ? [
          {
            name: "Sounds",
            items: edit.sounds.map((s, i) =>
              piece({ kind: "sound", index: i }, x(s.at), Math.max(12, Math.min(60, (edit.sounds[i + 1] ? x(edit.sounds[i + 1].at) : Infinity) - x(s.at) - 2)), "bg-teal-700/20 text-teal-900 shadow-[inset_2px_0_0_var(--color-teal-700)] hover:bg-teal-700/30", `${REEL_SOUNDS[s.sound].label} at ${s.at.toFixed(1)} s`, `♪ ${REEL_SOUNDS[s.sound].label}`, { moves: true }),
            ),
          },
        ]
      : []),
    { name: "Music", items: music ? [piece({ kind: "music" }, 0, full - 1, "bg-pink-700/20 text-pink-900 shadow-[inset_2px_0_0_var(--color-pink-700)] hover:bg-pink-700/30", `Music: ${bedLabel(music.track, music.song)}, ${Math.round(music.volume * 100)}%`, `♫ ${bedLabel(music.track, music.song)} · ${Math.round(music.volume * 100)}%`)] : [] },
  ];
  const tracks = hideEmpty ? all.filter((t) => t.always || t.items.length) : all;
  const hidden = all.length - tracks.length;

  return (
    <div className="rounded-xl border border-editor-line bg-editor-panel lg:rounded-none lg:border-0">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-editor-line px-2 py-1">
        <div className="flex min-w-0 items-center gap-0.5">
          {controls && (
            <>
              <span className="mr-1.5 shrink-0 pl-1 text-xs tabular-nums text-gray-1000">
                {controls.now} <span className="text-gray-900">/ {controls.total}</span>
              </span>
              <button type="button" onClick={controls.onUndo} disabled={!controls.canUndo} aria-label="Undo" title="Undo  ⌘Z" className={TOOL}>
                <Undo2 className="size-3.5" />
              </button>
              <button type="button" onClick={controls.onRedo} disabled={!controls.canRedo} aria-label="Redo" title="Redo  ⇧⌘Z" className={TOOL}>
                <Redo2 className="size-3.5" />
              </button>
              <span className="mx-1 h-4 w-px bg-gray-alpha-400" aria-hidden />
              <button type="button" onClick={controls.onSnap} aria-pressed={controls.snap} aria-label="Snap to the playhead" title={controls.snap ? "Snapping to the playhead: on" : "Snapping to the playhead: off"} className={cn(TOOL, controls.snap && "bg-brand/15 text-brand hover:bg-brand/20 hover:text-brand")}>
                <Magnet className="size-3.5" />
              </button>
              {controls.onSplit && (
                <button type="button" onClick={controls.onSplit} aria-label="Split at the playhead" title="Split at the playhead  B" className={TOOL}>
                  <Scissors className="size-3.5" />
                </button>
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-1">
          {controls && (
            <>
              <button type="button" onClick={controls.onBack} aria-label="Previous caption line" title="Previous caption line  ↑" className={TOOL}>
                <SkipBack className="size-3.5" />
              </button>
              <button type="button" onClick={controls.onPlay} aria-label={controls.playing ? "Pause" : "Play"} title={controls.playing ? "Pause  Space" : "Play  Space"} className="flex size-8 items-center justify-center rounded-full text-gray-1000 transition-colors hover:bg-gray-alpha-200">
                {controls.playing ? <Pause className="size-4 fill-current" /> : <Play className="ml-0.5 size-4 fill-current" />}
              </button>
              <button type="button" onClick={controls.onForward} aria-label="Next caption line" title="Next caption line  ↓" className={TOOL}>
                <SkipForward className="size-3.5" />
              </button>
            </>
          )}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-0.5">
          <button
            type="button"
            onClick={toggleEmpty}
            aria-pressed={!hideEmpty}
            title={hideEmpty ? `Show empty tracks${hidden ? ` (${hidden} hidden)` : ""}` : "Hide empty tracks"}
            aria-label={hideEmpty ? "Show empty tracks" : "Hide empty tracks"}
            className={TOOL}
          >
            {hideEmpty ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
          <div className="mx-1 hidden items-center gap-1 rounded-full border border-gray-alpha-400 px-1.5 py-0.5 sm:flex">
            <button type="button" onClick={() => zoomTo(zoom / ZOOM_STEP)} disabled={zoom === 1} aria-label="Zoom the timeline out" title="Zoom out" className="flex size-5 items-center justify-center text-gray-900 hover:text-gray-1000 disabled:opacity-40">
              <ZoomOut className="size-3.5" />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={Math.log(zoom) / Math.log(MAX_ZOOM)}
              onChange={(e) => zoomTo(MAX_ZOOM ** Number(e.target.value))}
              aria-label="Timeline zoom"
              aria-valuetext={`${zoom.toFixed(1)} times`}
              className="h-1 w-24 accent-[var(--ds-gray-1000)]"
            />
            <button type="button" onClick={() => zoomTo(zoom * ZOOM_STEP)} disabled={zoom === MAX_ZOOM} aria-label="Zoom the timeline in" title="Zoom in" className="flex size-5 items-center justify-center text-gray-900 hover:text-gray-1000 disabled:opacity-40">
              <ZoomIn className="size-3.5" />
            </button>
          </div>
          <button type="button" onClick={() => setZoom(1)} disabled={zoom === 1} title="Fit the whole reel" className="h-7 rounded-md px-2 text-xs text-gray-900 hover:bg-gray-alpha-200 hover:text-gray-1000 disabled:opacity-40 disabled:hover:bg-transparent">
            Fit
          </button>
          {controls && (
            <button type="button" onClick={controls.onFull} aria-label={controls.full ? "Exit full screen" : "Full screen"} title={controls.full ? "Exit full screen  F" : "Full screen  F"} className={TOOL}>
              {controls.full ? <Minimize className="size-3.5" /> : <Maximize className="size-3.5" />}
            </button>
          )}
        </div>
      </div>
      {/* No scrollbar under the tracks, as Cardboard's: a trackpad, Shift+wheel, the ruler and the playhead move along. */}
      <div ref={box} className="relative overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div
          ref={content}
          className="relative"
          style={{ width: LABEL + full + 16 }}
          {...skimmer}
          // A press anywhere drops a skim still waiting for its frame, so it can't undo the click's new playhead.
          onPointerDownCapture={() => {
            cancelAnimationFrame(skimFrame.current);
            skimFrame.current = 0;
            setHover(null);
          }}
          onContextMenu={(e) => {
            if (!menu) return;
            const rect = content.current?.getBoundingClientRect();
            if (!rect || e.clientX - rect.left < LABEL) return;
            e.preventDefault();
            const t = tAtClient(e.clientX);
            const el = (e.target as HTMLElement).closest<HTMLElement>("[data-item]");
            const onVideo = (e.target as HTMLElement).closest("[data-video-track]");
            const clip = onVideo ? clips.find(([a, b]) => t >= a && t < b) : undefined;
            const item: TimelineItem | null = el?.dataset.item ? (JSON.parse(el.dataset.item) as TimelineItem) : clip ? { kind: "clip", start: clip[0] } : null;
            setOpenMenu({ x: e.clientX, y: e.clientY, items: menu(t, item) });
          }}
        >
          {/* The ruler. */}
          <div className="flex h-6 border-b border-gray-alpha-400">
            <div className="sticky left-0 z-20 flex shrink-0 items-center bg-editor-panel px-2 text-[10px] tabular-nums text-gray-900" style={{ width: LABEL }}>
              {timecode(time)}
            </div>
            <div className="relative cursor-pointer touch-none" style={{ width: full }} {...ruler} title="Click to move the playhead; drag to mark a stretch">
              {ticks.map((t) => (
                <span key={t} className="absolute top-0 h-full border-l border-gray-alpha-400 pl-1 text-[10px] tabular-nums leading-6 text-gray-900" style={{ left: x(t) }}>
                  {tickLabel(t)}
                </span>
              ))}
            </div>
          </div>
          {/* The video: the recording, from start to end. */}
          <div className="flex h-9 border-b border-gray-alpha-200">
            <div className="sticky left-0 z-20 flex shrink-0 items-center gap-1.5 bg-editor-panel px-2 text-[11px] text-gray-1000" style={{ width: LABEL }}>
              <Video className="size-3.5 shrink-0 text-gray-900" />
              Video
            </div>
            <div data-video-track className="group/video relative cursor-pointer touch-none" style={{ width: full }} {...video}>
              <div className="absolute inset-y-1 left-0 right-0 flex overflow-hidden rounded bg-[repeating-linear-gradient(90deg,var(--ds-gray-alpha-300)_0_2px,var(--ds-gray-alpha-200)_2px_6px)]">
                {/* The clip's frames along it (the pattern shows until they're in), its name over them. */}
                {frames.map((f, i) => (
                  <img key={i} src={f} alt="" draggable={false} className="pointer-events-none h-full min-w-0 flex-1 select-none object-cover" />
                ))}
                {clip && <span className="pointer-events-none absolute left-1 top-0.5 max-w-[90%] truncate rounded bg-black/55 px-1 text-[10px] leading-4 text-white">{clip.name}</span>}
                {/* The sound's waveform along the bottom of the clip, as Cardboard's tracks show it. */}
                {sound.peaks && (
                  <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 w-full" viewBox={`0 0 ${sound.peaks.length} 1`} preserveAspectRatio="none" aria-hidden>
                    <path d={sound.peaks.map((p, i) => `M${i + 0.5} ${1 - p}V1`).join("")} stroke="rgb(255 255 255 / 0.55)" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
              </div>
              {/* Each clip: a line where one meets the next, its outline when picked, and its two edges to drag in. */}
              {clips.map(([a, b], i) => {
                const picked = selected?.kind === "clip" && Math.abs(selected.start - a) < 0.001;
                const also = alsoSelected.some((s) => s.kind === "clip" && Math.abs(s.start - a) < 0.001);
                return (
                  <span key={`clip-${a}`}>
                    {i > 0 && Math.abs(clips[i - 1][1] - a) < 0.001 && <span className="pointer-events-none absolute inset-y-0.5 z-[6] w-[3px] -translate-x-1/2 rounded bg-editor-panel" style={{ left: x(a) }} aria-hidden />}
                    {(picked || also) && <span className="pointer-events-none absolute inset-y-0.5 z-[6] rounded ring-2 ring-brand" style={{ left: x(a) + 1, width: Math.max(2, x(b) - x(a) - 2) }} aria-hidden />}
                    {onTrimEdge && (
                      <>
                        <span
                          {...edge("start", a)}
                          role="slider"
                          aria-label={`Trim the start of clip ${i + 1}`}
                          aria-valuenow={Math.round(a * 10) / 10}
                          title="Drag to trim this clip's start"
                          className="absolute inset-y-1 z-[7] w-2 cursor-ew-resize touch-none rounded-l bg-white/0 opacity-0 shadow-[inset_3px_0_0_rgb(255_255_255/0.9)] transition-opacity hover:bg-white/25 hover:opacity-100 group-hover/video:opacity-100"
                          style={{ left: x(a) }}
                        />
                        <span
                          {...edge("end", b)}
                          role="slider"
                          aria-label={`Trim the end of clip ${i + 1}`}
                          aria-valuenow={Math.round(b * 10) / 10}
                          title="Drag to trim this clip's end"
                          className="absolute inset-y-1 z-[7] w-2 cursor-ew-resize touch-none rounded-r bg-white/0 opacity-0 shadow-[inset_-3px_0_0_rgb(255_255_255/0.9)] transition-opacity hover:bg-white/25 hover:opacity-100 group-hover/video:opacity-100"
                          style={{ left: x(b) - 8 }}
                        />
                      </>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
          {tracks.map((track) => (
            <div key={track.name} className="flex h-7 border-b border-gray-alpha-200 last:border-b-0">
              <div className="sticky left-0 z-20 flex shrink-0 items-center gap-1.5 bg-editor-panel px-2 text-[11px] text-gray-1000" style={{ width: LABEL }}>
                <TrackIcon name={track.name} />
                {track.name}
              </div>
              <div className="relative cursor-pointer touch-none" style={{ width: full }} {...scrub}>
                {track.items}
              </div>
            </div>
          ))}
          {/* What's cut, hatched across every track; shot changes and the playhead. */}
          {edit.trims.map((t) => (
            <span
              key={`trim-${t.start}`}
              className="pointer-events-none absolute bottom-0 top-6 z-[5] bg-[repeating-linear-gradient(135deg,rgb(229_72_77/0.16)_0_4px,transparent_4px_8px)]"
              style={{ left: LABEL + x(t.start), width: Math.max(2, x(t.end) - x(t.start)) }}
              aria-hidden
            />
          ))}
          {edit.cuts.map((c) => (
            <span key={c} className="pointer-events-none absolute bottom-0 top-6 z-10 border-l border-dashed border-amber-700" style={{ left: LABEL + x(c) }} title={`Cut at ${c.toFixed(1)} s`} />
          ))}
          {/* The stretch selected on the video, and what to do with it. */}
          {range && (
            <>
              <span className="pointer-events-none absolute bottom-0 top-6 z-[6] border-x-2 border-blue-700 bg-blue-700/15" style={{ left: LABEL + x(range[0]), width: Math.max(2, x(range[1]) - x(range[0])) }} aria-hidden />
              <div className="absolute top-7 z-30 flex items-center gap-1 rounded-md border border-gray-alpha-400 bg-background-100 p-0.5 shadow-lg" style={{ left: LABEL + x((range[0] + range[1]) / 2), transform: "translateX(-50%)" }}>
                <button type="button" onClick={onCutRange} className="flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium text-gray-1000 hover:bg-gray-alpha-200">
                  <Scissors className="size-3" /> Cut out {(range[1] - range[0]).toFixed(1)} s
                </button>
                {onAskRange && (
                  <button type="button" onClick={onAskRange} title="Ask AI about this stretch" className="flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium text-gray-1000 hover:bg-gray-alpha-200">
                    <MessageSquare className="size-3" /> Ask AI
                  </button>
                )}
                <button type="button" onClick={() => onRange?.(null)} aria-label="Clear the selection" className="flex size-6 items-center justify-center rounded text-gray-900 hover:bg-gray-alpha-200">
                  <X className="size-3" />
                </button>
              </div>
            </>
          )}
          {/* The skimmer: where the pointer is, with its time (the preview shows that moment). */}
          {hover !== null && Math.abs(x(hover) - x(time)) > 3 && (
            <>
              <span className="pointer-events-none absolute bottom-0 top-0 z-[11] w-px bg-white/70" style={{ left: LABEL + x(hover) }} aria-hidden />
              <span data-skim-label className="absolute top-0 z-[14] flex -translate-x-1/2 items-center gap-0.5 rounded bg-white pl-1 text-[10px] font-medium tabular-nums leading-4 text-black" style={{ left: LABEL + x(hover) }}>
                {timecode(hover).slice(3, 11)}
                {onSplit && clips.some(([a, b]) => hover > a + 0.05 && hover < b - 0.05) && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSplit(hover);
                    }}
                    aria-label="Split here"
                    title="Split here  B"
                    className="flex h-4 items-center rounded-r bg-black/10 px-1.5 hover:bg-brand"
                  >
                    <Scissors className="size-2.5" />
                  </button>
                )}
              </span>
            </>
          )}
          {/* The playhead: take its handle or its line and drag (a hand over it). */}
          <span
            {...head}
            role="slider"
            aria-label="Playhead"
            aria-valuenow={Math.round(time * 100) / 100}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration * 100) / 100}
            className="group/head absolute bottom-0 top-0 z-[13] w-3 -translate-x-1/2 cursor-grab touch-none active:cursor-grabbing"
            style={{ left: LABEL + x(time) }}
          >
            <span className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-brand group-hover/head:w-[3px]" />
            <span className="pointer-events-none absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-b-[3px] bg-brand group-hover/head:h-3 group-hover/head:w-3" />
          </span>
        </div>
      </div>
      {openMenu && <TimelineMenu at={openMenu} onClose={() => setOpenMenu(null)} />}
    </div>
  );
}

/** The right-click menu: its lines at the pointer (kept on screen), closed by a pick, a click outside or Escape. */
function TimelineMenu({ at, onClose }: { at: { x: number; y: number; items: TimelineMenuItem[] }; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPlace({ left: Math.min(at.x, window.innerWidth - width - 8), top: at.y + height > window.innerHeight - 8 ? Math.max(8, at.y - height) : at.y });
    el.querySelector<HTMLButtonElement>("button")?.focus();
  }, [at]);
  return (
    <>
      <div className="fixed inset-0 z-[60]" onPointerDown={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} aria-hidden />
      <div ref={box} role="menu" className="fixed z-[61] min-w-[220px] rounded-lg border border-editor-line bg-editor-panel p-1 text-[13px] text-gray-1000 shadow-2xl" style={place}>
        {at.items.map((item, i) =>
          item === "-" ? (
            <div key={i} className="my-1 h-px bg-editor-line" role="separator" />
          ) : (
            <button
              key={i}
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                item.onSelect();
              }}
              className={cn("flex w-full items-center justify-between gap-6 rounded px-2.5 py-1.5 text-left outline-none hover:bg-gray-alpha-200 focus-visible:bg-gray-alpha-200", item.danger && "text-red-900")}
            >
              {item.label}
              {item.keys && <span className="text-[11px] text-gray-900">{item.keys}</span>}
            </button>
          ),
        )}
      </div>
    </>
  );
}

// How many frames the Video track's filmstrip has, spread along the clip.
const FILMSTRIP_FRAMES = 14;

/**
 * Frames of a video along its length, small, made in the browser from a hidden copy of it (seek, draw, next), for the
 * Video track's filmstrip. They come in one by one; none when the video can't be read.
 */
function useFilmstrip(src: string | undefined, count: number) {
  const [frames, setFrames] = useState<string[]>([]);
  useEffect(() => {
    if (!src) return;
    let stopped = false;
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.playsInline = true;
    video.src = src;
    const made: string[] = [];
    const run = async () => {
      await new Promise((ok, fail) => {
        video.addEventListener("loadedmetadata", ok, { once: true });
        video.addEventListener("error", fail, { once: true });
      });
      const canvas = document.createElement("canvas");
      canvas.height = 64;
      canvas.width = Math.max(1, Math.round((64 * video.videoWidth) / Math.max(1, video.videoHeight)));
      const ctx = canvas.getContext("2d");
      for (let i = 0; i < count && !stopped && ctx; i++) {
        video.currentTime = Math.min(Math.max(0, video.duration - 0.05), ((i + 0.5) * video.duration) / count);
        await new Promise((ok) => video.addEventListener("seeked", ok, { once: true }));
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        made.push(canvas.toDataURL("image/jpeg", 0.6));
        if (!stopped) setFrames([...made]);
      }
    };
    run().catch(() => {});
    return () => {
      stopped = true;
      video.removeAttribute("src");
      video.load();
    };
  }, [src, count]);
  return frames;
}

// The waveform's detail: this many bars along the clip, and the largest file read for it (the whole file is fetched).
const WAVE_BARS = 600;
const WAVE_MAX_BYTES = 250 * 1024 * 1024;
const WAVE_RATE = 11_025;

/**
 * The clip's sound, read in the browser at a low rate: its waveform (peaks, 0 to 1) for the Video track, and `hear(t)`,
 * a short bit of it played while scrubbing. Nothing for a file over WAVE_MAX_BYTES, or one with no sound it can read.
 */
function useWaveform(src: string | undefined) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const buffer = useRef<AudioBuffer | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const last = useRef(0);
  useEffect(() => {
    setPeaks(null);
    buffer.current = null;
    if (!src) return;
    let stopped = false;
    const abort = new AbortController();
    (async () => {
      const res = await fetch(src, { signal: abort.signal });
      if (!res.ok || Number(res.headers.get("content-length") ?? 0) > WAVE_MAX_BYTES) return abort.abort();
      const bytes = await res.arrayBuffer();
      if (stopped || bytes.byteLength > WAVE_MAX_BYTES) return;
      const audio = await new OfflineAudioContext(1, 1, WAVE_RATE).decodeAudioData(bytes);
      if (stopped) return;
      buffer.current = audio;
      const data = audio.getChannelData(0);
      const per = Math.max(1, Math.floor(data.length / WAVE_BARS));
      const out: number[] = [];
      for (let b = 0; b < WAVE_BARS && b * per < data.length; b++) {
        let max = 0;
        for (let i = b * per, end = Math.min(data.length, (b + 1) * per); i < end; i++) max = Math.max(max, Math.abs(data[i]));
        out.push(max);
      }
      // Scaled to the loudest bar, so quiet recordings still show their shape.
      const top = Math.max(0.01, ...out);
      setPeaks(out.map((p) => Math.min(1, p / top)));
    })().catch(() => {});
    return () => {
      stopped = true;
      abort.abort();
    };
  }, [src]);
  useEffect(() => () => void ctx.current?.close().catch(() => {}), []);
  const hear = (t: number) => {
    const audio = buffer.current;
    const now = performance.now();
    if (!audio || now - last.current < 70) return;
    last.current = now;
    ctx.current ??= new AudioContext();
    const play = ctx.current.createBufferSource();
    play.buffer = audio;
    const gain = ctx.current.createGain();
    gain.gain.value = 0.8;
    play.connect(gain).connect(ctx.current.destination);
    play.start(0, Math.max(0, Math.min(audio.duration - 0.1, t)), 0.08);
  };
  return { peaks, hear };
}

/** A track's icon, by its name. */
function TrackIcon({ name }: { name: string }) {
  const Icon = TRACK_ICON[name];
  return Icon ? <Icon className="size-3.5 shrink-0 text-gray-900" /> : null;
}
