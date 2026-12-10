// What the render Worker is made from, as one short fingerprint. Render's deploy records it (DEPLOY_SOURCE, served at
// /version) and web's build compares it with its own checkout's: equal means render already runs this code, so web
// deploys at once; different means this merge changed render, and web waits for render's build to deploy it first.
// A merge that doesn't touch these paths doesn't redeploy render (its build watch paths are the same list), which
// keeps videos being made undisturbed.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const RENDER_PATHS = ["render", "runner", "packages/core", "package.json", "package-lock.json", "scripts/deploy-render.mjs", "scripts/render-source.mjs"];

/** The fingerprint of render's committed files under `root` (a path). Hex: safe for wrangler's --var through a shell. */
export function renderSource(root) {
  // Git's index has every tracked file's content hash, so this reads nothing but the list.
  const listed = spawnSync("git", ["ls-files", "-s", "--", ...RENDER_PATHS], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (listed.status === 0 && listed.stdout.trim()) return createHash("sha256").update(listed.stdout).digest("hex").slice(0, 16);
  // No git: hash the files themselves, leaving out what's never committed.
  const skip = new Set(["node_modules", "dist", ".wrangler", ".git", "brag"]);
  const hash = createHash("sha256");
  const walk = (rel) => {
    const abs = join(root, rel);
    if (!statSync(abs, { throwIfNoEntry: false })) return;
    if (statSync(abs).isDirectory()) {
      for (const name of readdirSync(abs).sort()) if (!skip.has(name) && !name.startsWith(".tmp-") && !name.endsWith(".tsbuildinfo")) walk(join(rel, name).replaceAll("\\", "/"));
    } else hash.update(`${rel}\0`).update(readFileSync(abs)).update("\0");
  };
  for (const p of RENDER_PATHS) walk(p);
  return "f" + hash.digest("hex").slice(0, 15);
}

/** Render's files with edits not committed (a deploy by hand from them would run code no commit holds). */
export function renderEdits(root) {
  return spawnSync("git", ["status", "--porcelain", "--untracked-files=no", "--", ...RENDER_PATHS], { cwd: root, encoding: "utf8" }).stdout?.trim() ?? "";
}
