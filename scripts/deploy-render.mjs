// Deploys the render Worker. No Docker: its container image is already in Cloudflare's registry, named by digest in
// render/wrangler.jsonc (`npm run image:runner` builds and pushes a new one when runner/ changes). Cloudflare's build
// runs this on a merge to main that changes render's files (Workers Builds, watch paths = RENDER_PATHS); by hand:
// `npm run deploy:render`.
//
// The deploy records its commit and the fingerprint of render's files (DEPLOY_COMMIT, DEPLOY_SOURCE, served at /version);
// web's build waits until render's fingerprint matches its own checkout's, so render always goes first when a merge
// changes it (scripts/render-source.mjs, scripts/deploy-web.mjs, docs/DEPLOY.md).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderEdits, renderSource } from "./render-source.mjs";

const ROOT = new URL("../", import.meta.url);
const RENDER = new URL("../render/", import.meta.url);

// A Dockerfile here would need Docker, which Cloudflare's build doesn't have: say so instead of failing halfway.
const config = readFileSync(new URL("wrangler.jsonc", RENDER), "utf8");
if (!/"image":\s*"registry\.cloudflare\.com\//.test(config)) {
  console.error("render/wrangler.jsonc doesn't name a pushed image (registry.cloudflare.com/…@sha256:…). Run `npm run image:runner` on a computer with Docker first; nothing deployed.");
  process.exit(1);
}

const root = fileURLToPath(ROOT);
// By hand, only from committed files: otherwise render would run code that no commit holds, and the next web build
// (comparing fingerprints of committed files) would wait for a render deploy that never comes.
if (process.env.WORKERS_CI !== "1" && renderEdits(root)) {
  console.error(`Render's files have edits that aren't committed:
${renderEdits(root)}
Commit them (or stash them) first; nothing deployed.`);
  process.exit(1);
}
const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).stdout?.trim() ?? "";
const commit = process.env.WORKERS_CI_COMMIT_SHA || git("rev-parse", "HEAD");
const vars = { DEPLOY_COMMIT: commit, DEPLOY_SOURCE: renderSource(root), DEPLOY_AT: new Date().toISOString() };
console.log(`Deploying hyped-render at ${commit.slice(0, 7) || "an unknown commit"} (${process.env.WORKERS_CI === "1" ? "auto" : "manual"}).`);

// On Windows npx is a .cmd, which Node won't start without a shell: npm's own npx script runs under this Node instead.
const NPX = process.platform === "win32" ? [process.execPath, [join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js")]] : ["npx", []];
const args = ["wrangler", "deploy", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])];
const result = spawnSync(NPX[0], [...NPX[1], ...args], { cwd: RENDER, stdio: "inherit" });
process.exit(result.status ?? 1);
