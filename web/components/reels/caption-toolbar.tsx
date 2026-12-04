"use client";
// The captions' toolbar on the video, as Cardboard's canvas toolbar works (Taibanaz, 3 Dec 2026): click a caption and
// the controls come to the words: font, size, text and highlight colours, shadow, the switch that puts the words behind
// the speaker, and a way to the templates. A reel's captions share one look, so every change restyles them all.
import { EyeDropperButton } from "./eye-dropper";
import { ChevronDown, LayoutTemplate, Minus, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import { CAPTION_FONTS, resolveLook, type CaptionFont, type CaptionPosition, type ReelLookChanges, type ReelStyle } from "@launchreel/core/captions";
import { cn } from "@/lib/cn";
import { CAPTION_FONT_CLASS, CAPTION_FONT_LABEL } from "./caption-fonts";
import { HIGHLIGHTS, TEXT_COLORS } from "./look-editor";

const SIZE = { min: 0.8, max: 1.5, step: 0.1 };
const SHADOWS: NonNullable<ReelLookChanges["shadow"]>[] = ["none", "soft", "hard"];
const SHADOW_LABEL = { none: "No shadow", soft: "Soft shadow", hard: "Hard shadow" } as const;

type Props = {
  style: ReelStyle;
  changes: ReelLookChanges;
  /** Merges a change into the look (undefined drops it). */
  onChange: (patch: ReelLookChanges) => void;
  /** "Behind you" on or off (null: not offered, as for product videos). */
  behind: boolean | null;
  onBehind: (on: boolean) => void;
  onTemplates: () => void;
  onClose: () => void;
  /** Types the whole line the clicked word is on (spoken captions only). */
  onEditLine?: () => void;
  /** Where the captions sit, so the toolbar stays clear of them. */
  position: CaptionPosition;
};

/** A colour row in a small popover. */
function ColorPop({ label, value, options, onPick }: { label: string; value: string; options: string[]; onPick: (hex: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={label} title={label} className="flex h-8 items-center gap-1 rounded-md px-1.5 hover:bg-white/10">
        <span className="size-4 rounded-full border border-white/40" style={{ background: value }} />
        <ChevronDown className="size-3 opacity-70" />
      </button>
      {open && (
        <div className="absolute left-1/2 top-full z-10 mt-1 flex -translate-x-1/2 gap-1.5 rounded-lg border border-white/10 bg-[#16181d] p-2 shadow-xl" role="radiogroup" aria-label={label}>
          {options.map((hex) => (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={value.toUpperCase() === hex}
              aria-label={hex}
              onClick={() => {
                onPick(hex);
                setOpen(false);
              }}
              className={cn("size-6 rounded-full border border-white/20", value.toUpperCase() === hex && "ring-2 ring-white ring-offset-2 ring-offset-[#16181d]")}
              style={{ background: hex }}
            />
          ))}
          <label className="relative size-6 cursor-pointer overflow-hidden rounded-full border border-dashed border-white/40" title="Any colour">
            <input type="color" value={value} onChange={(e) => onPick(e.target.value.toUpperCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={`${label}: any colour`} />
            <span className="flex size-full items-center justify-center text-[13px] leading-none text-white/70">+</span>
          </label>
          <EyeDropperButton
            label={label}
            onPick={(hex) => {
              onPick(hex);
              setOpen(false);
            }}
            className="border-white/20 text-white/70 hover:text-white"
          />
        </div>
      )}
    </div>
  );
}

export function CaptionToolbar({ style, changes, onChange, behind, onBehind, onTemplates, onClose, onEditLine, position }: Props) {
  const look = resolveLook(style, changes);
  const size = changes.size ?? 1;
  const shadowNow = changes.shadow ?? (look.stroke === "soft" ? "soft" : look.hardShadow ? "hard" : "none");
  const highlight = look.background === "band" ? look.backgroundColor : look.accent;
  const setSize = (next: number) => {
    const v = Math.round(Math.min(SIZE.max, Math.max(SIZE.min, next)) * 10) / 10;
    onChange({ size: v === 1 ? undefined : v });
  };
  // Over the captions when they sit low, under them when they sit high.
  const place = position === "bottom" ? "top-[44%]" : position === "middle" ? "top-[20%]" : "top-[34%]";
  const divider = <span className="mx-0.5 h-5 w-px bg-white/15" aria-hidden />;
  return (
    <div
      className={cn("absolute inset-x-2 z-30 flex justify-center", place)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex max-w-full flex-wrap items-center gap-0.5 rounded-xl border border-white/10 bg-[#0f1115]/95 px-1.5 py-1 text-[13px] text-white shadow-2xl backdrop-blur" role="toolbar" aria-label="Caption style (all captions)">
        {onEditLine && (
          <>
            <button type="button" onClick={onEditLine} className="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-white/10" title="Change the words of this whole line">
              <Pencil className="size-3.5" />
              Edit line
            </button>
            {divider}
          </>
        )}
        <select
          value={look.font}
          onChange={(e) => onChange({ font: e.target.value as CaptionFont })}
          aria-label="Font"
          title="Font"
          className={cn("h-8 max-w-[118px] rounded-md bg-transparent px-1.5 text-[14px] hover:bg-white/10 focus:outline-none [&>option]:bg-[#16181d] [&>option]:font-sans", CAPTION_FONT_CLASS[look.font])}
        >
          {CAPTION_FONTS.map((font) => (
            <option key={font} value={font}>
              {CAPTION_FONT_LABEL[font]}
            </option>
          ))}
        </select>
        {divider}
        <button type="button" onClick={() => setSize(size - SIZE.step)} disabled={size <= SIZE.min} aria-label="Smaller" title="Smaller" className="flex size-8 items-center justify-center rounded-md hover:bg-white/10 disabled:opacity-40">
          <Minus className="size-3.5" />
        </button>
        <span className="w-8 text-center tabular-nums" aria-label="Size">{Math.round(size * 100)}%</span>
        <button type="button" onClick={() => setSize(size + SIZE.step)} disabled={size >= SIZE.max} aria-label="Bigger" title="Bigger" className="flex size-8 items-center justify-center rounded-md hover:bg-white/10 disabled:opacity-40">
          <Plus className="size-3.5" />
        </button>
        {divider}
        <ColorPop label="Text colour" value={look.color} options={TEXT_COLORS} onPick={(color) => onChange({ color })} />
        <ColorPop label={look.background === "band" ? "Box colour" : "Highlight colour"} value={highlight} options={HIGHLIGHTS} onPick={(accent) => onChange({ accent })} />
        <button
          type="button"
          onClick={() => onChange({ caps: !(look.casing === "upper") })}
          aria-pressed={look.casing === "upper"}
          title="Capitals"
          className={cn("h-8 rounded-md px-2 font-semibold hover:bg-white/10", look.casing === "upper" && "bg-white/15")}
        >
          AA
        </button>
        <button
          type="button"
          onClick={() => onChange({ shadow: SHADOWS[(SHADOWS.indexOf(shadowNow) + 1) % SHADOWS.length] })}
          title={`${SHADOW_LABEL[shadowNow]} (click to change)`}
          aria-label={SHADOW_LABEL[shadowNow]}
          className={cn("h-8 rounded-md px-2 hover:bg-white/10", shadowNow !== "none" && "bg-white/15")}
          style={{ textShadow: shadowNow === "hard" ? "2px 2px 0 #000" : shadowNow === "soft" ? "0 1px 6px rgb(0 0 0 / 0.9)" : undefined }}
        >
          S
        </button>
        {behind !== null && (
          <>
            {divider}
            <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 hover:bg-white/10" title="Big words behind the speaker">
              <span>Behind</span>
              <span className={cn("relative h-4 w-7 rounded-full transition-colors", behind ? "bg-[#C6FF3D]" : "bg-white/25")}>
                <span className={cn("absolute top-0.5 size-3 rounded-full bg-black transition-all", behind ? "left-3.5" : "left-0.5 bg-white")} />
              </span>
              <input type="checkbox" checked={behind} onChange={(e) => onBehind(e.target.checked)} className="sr-only" />
            </label>
          </>
        )}
        {divider}
        <button type="button" onClick={onTemplates} className="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-white/10" title="All caption templates">
          <LayoutTemplate className="size-3.5" />
          Styles
        </button>
        <button type="button" onClick={onClose} aria-label="Close" title="Close" className="flex size-8 items-center justify-center rounded-md hover:bg-white/10">
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
