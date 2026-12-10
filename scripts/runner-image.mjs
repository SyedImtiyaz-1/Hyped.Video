// Builds the runner's container image with Docker, pushes it to Cloudflare's registry and names it by digest in
// render/wrangler.jsonc. Run it on a computer with Docker (on Windows, inside WSL) whenever runner/ changes, then put
// the changed render/wrangler.jsonc in the same pull request: merging it deploys render with the new image.
//
//   npm run image:runner
//
// Only the layers that changed are uploaded (a change to runner's code is a few MB), so it takes minutes.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = new URL("../", import.meta.url);
const RENDER = new URL("../render/", import.meta.url);
const CONFIG = new URL("wrangler.jsonc", RENDER);
const NAME = "hyped-render-videosandbox";

const NPX = process.platform === "win32" ? [process.execPath, [join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js")]] : ["npx", []];
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", ...opts }).status === 0;
const out = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8" }).stdout?.trim() ?? "";
const fail = (msg) => (console.error(`\n${msg}`), process.exit(1));

const config = readFileSync(CONFIG, "utf8");
const current = config.match(/"image":\s*"registry\.cloudflare\.com\/([0-9a-f]{32})\/[^"@]+@sha256:[0-9a-f]{64}"/);
if (!current) fail("render/wrangler.jsonc has no registry image line to update.");
const account = current[1];

// The runner's bundle goes into the image (the Dockerfile copies dist/).
if (!run(process.platform === "win32" ? "npm.cmd" : "npm", ["-w", "runner", "run", "build"], { shell: process.platform === "win32" })) fail("Runner build failed; nothing pushed.");

const tag = `${NAME}:${out("git", ["rev-parse", "--short", "HEAD"]) || "local"}-${Date.now().toString(36)}`;
if (!run(NPX[0], [...NPX[1], "wrangler", "containers", "build", "runner", "-t", tag, "-p"])) fail("Image build or push failed; render/wrangler.jsonc unchanged.");

const ref = `registry.cloudflare.com/${account}/${tag}`;
const digests = JSON.parse(out("docker", ["inspect", "--format", "{{json .RepoDigests}}", ref]) || "[]");
const digest = digests.map((d) => d.split("@")[1]).find((d) => /^sha256:[0-9a-f]{64}$/.test(d ?? ""));
if (!digest) fail(`Pushed ${ref}, but Docker doesn't know its digest; render/wrangler.jsonc unchanged.`);

const image = `registry.cloudflare.com/${account}/${NAME}@${digest}`;
writeFileSync(CONFIG, config.replace(current[0], `"image": "${image}"`));
console.log(`\nPushed ${tag}.\nrender/wrangler.jsonc now names ${image}.\nCommit it with the runner change; merging deploys render with it.`);
