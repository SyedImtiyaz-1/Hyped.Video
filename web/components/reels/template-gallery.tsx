"use client";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { CAPTION_TEMPLATE_GROUPS, CAPTION_TEMPLATES, captionTemplate, type CaptionTemplate, type CaptionTemplateGroup } from "@launchreel/core/caption-templates";
import { cn } from "@/lib/cn";
import type { CaptionSample } from "./caption-preview";
import { useStill } from "./filters-panel";
import { StyleFrame, useTick } from "./style-picker";

/**
 * Ready-made caption looks, a group at a time, each previewing itself on the sample frame. Picking one sets the style,
 * its changes and (for "Behind you") the big-word fonts, which all stay editable below. `value` is the template the
 * current settings are, if any. Product videos have no speaker to put words behind, so they get no "Behind you".
 */
export function TemplateGallery({
  value,
  onPick,
  product = false,
  grab,
  sample,
  onPreview,
}: {
  value?: string;
  onPick: (template: CaptionTemplate) => void;
  product?: boolean;
  /** A frame of the customer's clip now (the editor), so the tiles show their own video. */
  grab?: () => string | null;
  /** The customer's own words, so the tiles say them (as Cardboard's tiles play your own title). */
  sample?: CaptionSample | null;
  /** Shows a template on the video while the pointer is over its tile (null: back to the reel's own). */
  onPreview?: (template: CaptionTemplate | null) => void;
}) {
  const tick = useTick();
  const still = useStill(grab);
  // Leaving the gallery ends any preview.
  useEffect(() => () => onPreview?.(null), [onPreview]);
  const groups = CAPTION_TEMPLATE_GROUPS.filter((g) => !(product && g.id === "behind"));
  const [group, setGroup] = useState<CaptionTemplateGroup>(() => {
    const current = value ? captionTemplate(value)?.group : undefined;
    return current && groups.some((g) => g.id === current) ? current : groups[0].id;
  });
  const shown = CAPTION_TEMPLATES.filter((t) => t.group === group);
  const hint = groups.find((g) => g.id === group)?.hint;
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Template groups">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={group === g.id}
            onClick={() => setGroup(g.id)}
            className={cn("h-7 shrink-0 rounded-full border px-3 text-[13px] transition-colors", group === g.id ? "border-gray-1000 bg-gray-1000 font-medium text-background-100" : "border-gray-alpha-400 text-gray-900 hover:border-gray-alpha-500 hover:text-gray-1000")}
          >
            {g.label}
          </button>
        ))}
      </div>
      {/* As many columns as the gallery's own width takes: three in the editor's narrow panel, more in the reel form. */}
      <div className="grid grid-cols-3 gap-2 @md:grid-cols-4 @2xl:grid-cols-6 @2xl:gap-3" role="radiogroup" aria-label="Caption template" onPointerLeave={() => onPreview?.(null)}>
        {shown.map((t) => {
          const selected = value === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${t.name}: ${t.hint}`}
              title={t.hint}
              onClick={() => {
                onPick(t);
                onPreview?.(null);
              }}
              onPointerEnter={() => onPreview?.(t)}
              onFocus={() => onPreview?.(t)}
              onBlur={() => onPreview?.(null)}
              className={cn(
                "relative flex min-w-0 flex-col overflow-hidden rounded-lg border text-left transition-colors",
                selected ? "border-gray-1000 ring-1 ring-gray-1000" : "border-gray-alpha-400 hover:border-gray-alpha-500",
              )}
            >
              <StyleFrame style={t.style} changes={t.look} fonts={t.fonts} tick={tick} still={still} sample={sample} />
              <span className="block border-t border-gray-alpha-400 bg-background-100 px-1.5 py-1.5 text-[12px] font-medium leading-tight text-gray-1000">{t.name}</span>
              {selected && (
                <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-white text-black">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[13px] text-gray-900">{value && captionTemplate(value) ? <><span className="font-medium text-gray-1000">{captionTemplate(value)!.name}:</span> {captionTemplate(value)!.hint}. Change anything below.</> : `${hint}. Pick one, then change anything below.`}</p>
    </div>
  );
}
