import { ArrowRight, Scissors } from "lucide-react";
import Link from "next/link";

// The moments a long video's timeline might hold: where each picked clip sits, as a share of the whole.
const MOMENTS = [
  { at: 8, w: 9 },
  { at: 31, w: 7 },
  { at: 52, w: 11 },
  { at: 78, w: 8 },
];

/**
 * The Clipper on the dashboard's home (Taibanaz, 1 Dec 2026): a section of its own that opens the Clipper's page
 * (docs/CLIPPER.md). A long video's timeline with its best moments lit, as the Clipper will find them.
 */
export function ClipperCard() {
  return (
    <Link
      href="/dashboard/clipper"
      className="group flex flex-col gap-5 rounded-2xl border border-gray-alpha-400 bg-background-100 p-5 transition-colors hover:border-gray-alpha-600 md:flex-row md:items-center md:gap-8 md:p-6"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-xs font-medium text-gray-900">
          <Scissors className="size-3.5" />
          Clipper
        </div>
        <h2 className="mt-2 text-lg font-semibold text-gray-1000 md:text-xl">Turn a long video into short clips</h2>
        <p className="mt-1 text-sm text-gray-900">Paste a YouTube link or upload a podcast, webinar or talk. Hyped finds the best moments; pick the ones you want and edit them.</p>
        <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-gray-1000">
          Start clipping
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
      {/* A long video's timeline, its best moments lit. */}
      <div aria-hidden className="w-full shrink-0 md:w-[320px]">
        <div className="relative h-12 overflow-hidden rounded-lg bg-[repeating-linear-gradient(90deg,var(--color-gray-alpha-200)_0_2px,transparent_2px_6px)]">
          {MOMENTS.map((m) => (
            <span key={m.at} className="absolute inset-y-1 rounded-md bg-brand/80 transition-transform group-hover:scale-y-110" style={{ left: `${m.at}%`, width: `${m.w}%` }} />
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          {MOMENTS.map((m, i) => (
            <span key={m.at} className="flex h-14 flex-1 items-end rounded-md border border-gray-alpha-400 bg-gray-alpha-100 p-1.5 text-[10px] font-medium text-gray-900">
              Clip {i + 1}
            </span>
          ))}
        </div>
      </div>
    </Link>
  );
}
