import { PageBody } from "@/components/ui/page";
import { ClipperStart } from "./clipper-start";

export const metadata = { title: "Clipper" };

/**
 * The Clipper (Taibanaz, 1 Dec 2026; docs/CLIPPER.md): a YouTube link or an upload in, the best moments out as clips to
 * pick, each opening in the editor. This page is where it starts; finding the moments comes in the next steps.
 */
export default function ClipperPage() {
  return (
    <>
      {/* No page header (Taibanaz, 1 Dec 2026): the bar already says Clipper, and the steps below say what it does. */}
      <PageBody className="space-y-8 pt-6 md:pt-8">
        <ClipperStart />
        <section className="grid gap-3 sm:grid-cols-3">
          {[
            ["1", "Bring a long video", "A YouTube link or an upload: a podcast, webinar, talk or stream, up to 60 minutes."],
            ["2", "Hyped finds the moments", "Each clip 15 to 60 seconds, with a title, its hook and why it stands out."],
            ["3", "Pick and edit", "Keep the clips you like. Each opens in the editor with captions, ready to polish."],
          ].map(([n, title, text]) => (
            <div key={n} className="rounded-xl border border-gray-alpha-400 p-4">
              <span className="flex size-6 items-center justify-center rounded-full bg-gray-alpha-200 text-xs font-semibold text-gray-1000">{n}</span>
              <p className="mt-3 text-sm font-medium text-gray-1000">{title}</p>
              <p className="mt-1 text-[13px] text-gray-900">{text}</p>
            </div>
          ))}
        </section>
      </PageBody>
    </>
  );
}
