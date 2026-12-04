"use client";

import { Pipette } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

type EyeDropperClass = new () => { open: () => Promise<{ sRGBHex: string }> };

/**
 * An eyedropper beside a colour choice (as Cardboard's colour picker has): pick a colour from anywhere on the screen,
 * the video included, so a caption can take a colour from the shot. Only where the browser has one (Chrome, Edge);
 * nothing elsewhere.
 */
export function EyeDropperButton({ onPick, label, className }: { onPick: (hex: string) => void; label: string; className?: string }) {
  const [Dropper, setDropper] = useState<EyeDropperClass | null>(null);
  useEffect(() => setDropper(() => (window as unknown as { EyeDropper?: EyeDropperClass }).EyeDropper ?? null), []);
  if (!Dropper) return null;
  return (
    <button
      type="button"
      title={`${label}: pick from the screen`}
      aria-label={`${label}: pick from the screen`}
      onClick={() =>
        new Dropper()
          .open()
          .then((r) => onPick(r.sRGBHex.startsWith("#") ? r.sRGBHex.toUpperCase() : rgbToHex(r.sRGBHex)))
          .catch(() => {})
      }
      className={cn("flex size-6 items-center justify-center rounded-full border border-gray-alpha-500 text-gray-900 hover:text-gray-1000", className)}
    >
      <Pipette className="size-3.5" />
    </button>
  );
}

// Some browsers answer rgb(…) instead of #RRGGBB.
function rgbToHex(rgb: string) {
  const [r, g, b] = (rgb.match(/\d+/g) ?? ["0", "0", "0"]).map(Number);
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
