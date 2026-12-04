"use client";
// Captions the customer adds (Taibanaz, 3 Dec 2026): as many as they like, each their own words at a moment of the
// video, drawn in the reel's caption look (CaptionText in packages/core/src/captions.ts). Added at the playhead; the
// text is typed on the video, and here each one's words, time and length can change, or it can go.
import { Minus, Plus, Trash2, Type } from "lucide-react";
import { CAPTION_TEXT, type CaptionText } from "@launchreel/core/captions";
import { cn } from "@/lib/cn";

export type TextActions = {
  /** A new caption at a second (the recording's clock), or at the playhead. */
  add: (at?: number) => void;
  open: (n: number) => void;
  setText: (n: number, text: string) => void;
  setLength: (n: number, length: number) => void;
  remove: (n: number) => void;
};

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

export function CaptionTextsPanel({ texts, time, editing, actions, toCut }: { texts: readonly CaptionText[]; time: number; editing: number | null; actions: TextActions; toCut: (t: number) => number }) {
  const full = texts.length >= CAPTION_TEXT.max;
  return (
    <div className="mb-4 rounded-lg border border-gray-alpha-400 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-gray-1000">Your captions</p>
          <p className="text-xs text-gray-900">Your own words on the video, in the caption style.</p>
        </div>
        <button
          type="button"
          onClick={() => actions.add()}
          disabled={full}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-gray-1000 px-2.5 text-[13px] font-medium text-background-100 hover:opacity-90 disabled:opacity-40"
          title={full ? `${CAPTION_TEXT.max} at most` : "Add a caption at the playhead"}
        >
          <Plus className="size-3.5" />
          Add at {clock(toCut(time))}
        </button>
      </div>
      {texts.length > 0 && (
        <ul className="mt-3 space-y-2">
          {texts.map((t, n) => (
            <li key={n} className={cn("rounded-md border border-gray-alpha-400 p-2", editing === n && "ring-1 ring-gray-1000")}>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => actions.open(n)} className="flex h-7 shrink-0 items-center gap-1 rounded px-1.5 text-xs tabular-nums text-gray-900 hover:bg-gray-alpha-100 hover:text-gray-1000" title="Go there and edit it on the video">
                  <Type className="size-3.5" />
                  {clock(toCut(t.at))}
                </button>
                <input
                  value={t.text}
                  maxLength={CAPTION_TEXT.chars}
                  onChange={(e) => actions.setText(n, e.target.value)}
                  onFocus={() => actions.open(n)}
                  aria-label={`Caption at ${clock(toCut(t.at))}`}
                  className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 text-[13px] text-gray-1000 outline-none hover:border-gray-alpha-400 focus:border-gray-1000"
                />
                <button type="button" onClick={() => actions.remove(n)} aria-label="Remove this caption" title="Remove" className="flex size-7 shrink-0 items-center justify-center rounded text-gray-900 hover:bg-gray-alpha-100 hover:text-red-900">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <div className="mt-1.5 flex items-center gap-2 pl-1 text-xs text-gray-900">
                On screen for
                <button type="button" onClick={() => actions.setLength(n, t.length - 0.5)} disabled={t.length <= CAPTION_TEXT.min} aria-label="Shorter" className="flex size-6 items-center justify-center rounded border border-gray-alpha-400 hover:bg-gray-alpha-100 disabled:opacity-40">
                  <Minus className="size-3" />
                </button>
                <span className="w-9 text-center tabular-nums text-gray-1000">{t.length.toFixed(1)}s</span>
                <button type="button" onClick={() => actions.setLength(n, t.length + 0.5)} disabled={t.length >= CAPTION_TEXT.maxLength} aria-label="Longer" className="flex size-6 items-center justify-center rounded border border-gray-alpha-400 hover:bg-gray-alpha-100 disabled:opacity-40">
                  <Plus className="size-3" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-gray-900">While one shows, the spoken caption under it steps aside. Move the playhead and add as many as you like.</p>
    </div>
  );
}
