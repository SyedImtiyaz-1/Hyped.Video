import { GitCommit } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const REPO = "https://github.com/SyedImtiyaz-1/Hyped.Video";

/**
 * Which code hyped.video runs (Taibanaz, 8 Dec 2026), so a merged fix can be checked without opening Cloudflare: the
 * commit (a link to it on GitHub), its title, when it went up, and how: Auto when Cloudflare's build deployed a merge
 * to main, Manual when someone ran `npm run deploy:web`. scripts/deploy-web.mjs sets the DEPLOY_* Worker vars.
 */
export function LiveVersion() {
  const commit = process.env.DEPLOY_COMMIT ?? "";
  if (!commit) {
    return <p className="text-[13px] text-gray-900">Live version: not recorded (local development, or deployed before 8 Dec 2026).</p>;
  }
  const at = process.env.DEPLOY_AT ? new Date(process.env.DEPLOY_AT) : null;
  const when = at && !Number.isNaN(at.getTime())
    ? at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + " IST"
    : null;
  // The title comes base64url-encoded (deploy-web.mjs: it goes through a shell on its way to the Worker).
  const title = process.env.DEPLOY_TITLE ? Buffer.from(process.env.DEPLOY_TITLE, "base64url").toString("utf8") : "";
  const auto = process.env.DEPLOY_BY === "auto";
  const edited = process.env.DEPLOY_EDITED === "1";
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-900">
      <GitCommit className="size-4 shrink-0" aria-hidden />
      <span className="text-gray-1000">Live:</span>
      <a href={`${REPO}/commit/${commit}`} target="_blank" rel="noreferrer" className="font-mono text-gray-1000 hover:underline">
        {commit.slice(0, 7)}
      </a>
      {title && <span className="min-w-0 max-w-[40ch] truncate">{title}</span>}
      {when && <span>· {when}</span>}
      <span>·</span>
      <span title={auto ? "Deployed by Cloudflare's build on a merge to main" : "Deployed by hand with npm run deploy:web"}>
        <Badge tone={auto ? "green" : "amber"}>{auto ? "Auto" : "Manual"}</Badge>
      </span>
      {edited && <span className="text-amber-900" title="Deployed from a copy with edits that no commit holds">with uncommitted edits</span>}
    </p>
  );
}
