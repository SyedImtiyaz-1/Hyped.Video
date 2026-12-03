"use client";
// The Looks tab, as Cardboard's Effects panel works (Taibanaz, 3 Dec 2026): every look and texture shown on a frame of
// the customer's own clip, previewed on the video while the pointer is over it, then the colour sliders (exact values,
// the same ones Ask AI sets) and the textures.
import { useEffect, useState, type CSSProperties } from "react";
import { NO_EFFECT } from "@launchreel/core/effects";
import { ADJUSTMENTS, adjusted, FILTERS, NO_ADJUST, REEL_FILTERS, type ReelAdjustKey, type ReelPicture, type ReelTexture } from "@launchreel/core/picture";
import { cn } from "@/lib/cn";
import { PictureLayers, useVideoFilter } from "./picture-layers";

const SAMPLE = "/reels/sample-frame.jpg";

/** A frame (the clip's, or the shared sample) through a picture, as the render colours it. */
function Thumb({ picture, still, aspect }: { picture: ReelPicture; still: string | null; aspect: number }) {
  const { filter: css, svg } = useVideoFilter(picture, NO_EFFECT, 80);
  const box: CSSProperties = { aspectRatio: String(aspect) };
  return (
    <span className="relative block w-full overflow-hidden rounded-md bg-[#1a1d24]" style={box}>
      {svg}
      {/* eslint-disable-next-line @next/next/no-img-element -- a frame of the clip, or the shared sample still */}
      <img src={still ?? SAMPLE} alt="" className="absolute inset-0 size-full object-cover" style={{ filter: css }} loading="lazy" decoding="async" />
      <PictureLayers picture={picture} fx={NO_EFFECT} />
    </span>
  );
}

const TEXTURE_LABEL: Record<ReelTexture, [string, string]> = {
  grain: ["Film grain", "Fine moving grain, like film"],
  scanlines: ["Scan lines", "Fine lines across, like an old screen"],
  halation: ["Halation", "A warm glow around the brightest parts"],
  vignette: ["Vignette", "Darker toward the corners"],
  letterbox: ["Letterbox", "Black bars top and bottom, cinema-style"],
};
const TEXTURE_ORDER: ReelTexture[] = ["grain", "halation", "scanlines", "vignette", "letterbox"];

type Props = {
  picture: ReelPicture;
  onChange: (patch: Partial<ReelPicture>, group?: string) => void;
  /** Shows a picture on the video while the pointer is over its tile (null: back to the reel's own). */
  onPreview?: (patch: Partial<ReelPicture> | null) => void;
  /** A frame of the clip now, as a data URL, or null when it can't be read yet. */
  grab?: () => string | null;
  /** The frame's width over its height. */
  aspect?: number;
};

/** A frame of the clip for preview tiles: tried now, then every second until the video can give one (a few tries). */
export function useStill(grab?: () => string | null) {
  const [still, setStill] = useState<string | null>(null);
  useEffect(() => {
    if (!grab) return;
    let tries = 0;
    const take = () => {
      const frame = grab();
      if (frame) setStill(frame);
      return Boolean(frame);
    };
    if (take()) return;
    const timer = setInterval(() => {
      if (take() || ++tries >= 8) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [grab]);
  return still;
}

/** The whole reel's look: a colour look and how strong, the colour sliders, and textures. */
export function FiltersPanel({ picture, onChange, onPreview, grab, aspect = 9 / 16 }: Props) {
  const still = useStill(grab);
  // Leaving the tab ends any preview.
  useEffect(() => () => onPreview?.(null), [onPreview]);

  const preview = (patch: Partial<ReelPicture> | null) => onPreview?.(patch);
  const tileAspect = Math.min(1.2, Math.max(0.5625, aspect));
  const adjust = picture.adjust ?? NO_ADJUST;
  const setAdjust = (key: ReelAdjustKey, value: number) => onChange({ adjust: { ...adjust, [key]: value } }, `adjust-${key}`);

  return (
    <div className="space-y-6" onPointerLeave={() => preview(null)}>
      <section>
        <p className="mb-2 text-[13px] text-gray-900">Point at a look to see it on your video; click to use it.</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" onPointerLeave={() => preview(null)}>
          {REEL_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              aria-pressed={picture.filter === filter}
              onPointerEnter={() => preview({ filter, strength: picture.filter === filter ? picture.strength : 1 })}
              onFocus={() => preview({ filter, strength: picture.filter === filter ? picture.strength : 1 })}
              onBlur={() => preview(null)}
              onClick={() => {
                onChange({ filter, strength: picture.filter === filter ? picture.strength : 1 });
                preview(null);
              }}
              className={cn("rounded-lg border p-1.5 text-left transition-colors", picture.filter === filter ? "border-gray-1000 ring-1 ring-gray-1000" : "border-gray-alpha-400 hover:border-gray-alpha-600")}
            >
              <Thumb picture={{ ...picture, filter, strength: picture.filter === filter ? picture.strength : 1 }} still={still} aspect={tileAspect} />
              <span className="mt-1 block truncate text-[13px] font-medium text-gray-1000">{FILTERS[filter].label}</span>
            </button>
          ))}
        </div>
        {picture.filter !== "none" && (
          <label className="mt-3 flex items-center gap-3 text-[13px] text-gray-900">
            Strength
            <input type="range" min={0.1} max={1} step={0.05} value={picture.strength} onChange={(e) => onChange({ strength: Number(e.target.value) }, "strength")} className="h-1 min-w-0 flex-1 accent-[var(--ds-gray-1000)]" aria-label="Look strength" />
            <span className="w-10 text-right tabular-nums text-gray-1000">{Math.round(picture.strength * 100)}%</span>
          </label>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium text-gray-1000">Adjust</p>
          {adjusted(adjust) && (
            <button type="button" onClick={() => onChange({ adjust: { ...NO_ADJUST } })} className="text-[13px] text-gray-900 hover:text-gray-1000">
              Reset
            </button>
          )}
        </div>
        <div className="space-y-2.5">
          {ADJUSTMENTS.map(({ key, label, hint, min, max }) => {
            const value = adjust[key] ?? 0;
            return (
              <label key={key} className="grid grid-cols-[88px_1fr_40px] items-center gap-3 text-[13px] text-gray-900" title={hint}>
                <span className={cn(value !== 0 && "text-gray-1000")}>{label}</span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={1}
                  value={value}
                  onChange={(e) => setAdjust(key, Number(e.target.value))}
                  onDoubleClick={() => setAdjust(key, 0)}
                  className="h-1 min-w-0 accent-[var(--ds-gray-1000)]"
                  aria-label={label}
                />
                <span className="text-right tabular-nums text-gray-1000">{value > 0 && min < 0 ? `+${value}` : value}</span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-gray-900">Double-click a slider to put it back to 0. Ask AI can set exact values too: &ldquo;exposure +20, a bit warmer&rdquo;.</p>
      </section>

      <section>
        <p className="mb-2 text-sm font-medium text-gray-1000">Texture</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" onPointerLeave={() => preview(null)}>
          {TEXTURE_ORDER.map((key) => {
            const on = picture[key];
            const [label, hint] = TEXTURE_LABEL[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                title={hint}
                onPointerEnter={() => preview({ [key]: !on })}
                onFocus={() => preview({ [key]: !on })}
                onBlur={() => preview(null)}
                onClick={() => {
                  onChange({ [key]: !on });
                  preview(null);
                }}
                className={cn("rounded-lg border p-1.5 text-left transition-colors", on ? "border-gray-1000 ring-1 ring-gray-1000" : "border-gray-alpha-400 hover:border-gray-alpha-600")}
              >
                <Thumb picture={{ ...picture, [key]: true }} still={still} aspect={tileAspect} />
                <span className="mt-1 block truncate text-[13px] font-medium text-gray-1000">{label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
