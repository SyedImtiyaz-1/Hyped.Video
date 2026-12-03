"use client";
// Where the captions sit, as a picture of the frame (Taibanaz, 3 Dec 2026): nine places, top to bottom and left to
// right, then dragging them anywhere on the video for the rest. "Behind you" keeps its captions centred and off the top
// (its big words are there).
import { CAPTION_SHIFT, resolveLook, type CaptionPosition, type ReelLookChanges, type ReelStyle } from "@launchreel/core/captions";
import { cn } from "@/lib/cn";

const ROWS: [CaptionPosition, string][] = [
  ["top", "Top"],
  ["middle", "Middle"],
  ["bottom", "Bottom"],
];
const SIDE = Math.round(CAPTION_SHIFT * 0.8 * 100) / 100;
const COLS: [number, string][] = [
  [-SIDE, "left"],
  [0, "centre"],
  [SIDE, "right"],
];

export function CaptionPlace({ style, changes, onChange }: { style: ReelStyle; changes: ReelLookChanges; onChange: (patch: ReelLookChanges) => void }) {
  const look = resolveLook(style, changes);
  const behind = style === "behind";
  const col = look.shift < -0.04 ? 0 : look.shift > 0.04 ? 2 : 1;
  const moved = Boolean(changes.offset || changes.shift);
  return (
    <div className="flex items-start gap-4">
      <div className="grid aspect-[9/16] w-[84px] shrink-0 grid-cols-3 grid-rows-3 gap-1 rounded-lg border border-gray-alpha-400 bg-gray-alpha-100 p-1.5" role="radiogroup" aria-label="Caption position">
        {ROWS.map(([position, rowName]) =>
          COLS.map(([shift, colName], c) => {
            const allowed = !behind || (position !== "top" && shift === 0);
            const on = look.position === position && col === c;
            return (
              <button
                key={`${position}-${colName}`}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${rowName} ${colName}`}
                title={`${rowName} ${colName}`}
                disabled={!allowed}
                onClick={() => onChange({ position, offset: undefined, shift: shift || undefined })}
                className={cn("flex items-center justify-center rounded transition-colors", allowed ? "hover:bg-gray-alpha-300" : "cursor-not-allowed opacity-30")}
              >
                <span className={cn("h-1.5 rounded-full transition-all", on ? "w-6 bg-[#C6FF3D]" : "w-4 bg-gray-alpha-600")} />
              </button>
            );
          }),
        )}
      </div>
      <div className="min-w-0 space-y-2 text-[13px] text-gray-900">
        <p>Pick a place, or drag the captions anywhere on the video.</p>
        {behind && <p className="text-xs">With Behind you, captions stay centred under the big words.</p>}
        {moved && (
          <button type="button" onClick={() => onChange({ offset: undefined, shift: undefined })} className="rounded-md border border-gray-alpha-400 px-2.5 py-1 text-gray-1000 hover:bg-gray-alpha-100">
            Back to {look.position}
          </button>
        )}
      </div>
    </div>
  );
}
