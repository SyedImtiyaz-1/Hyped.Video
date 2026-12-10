// Builds and deploys the web Worker without shipping local secrets.
//
//   npm run deploy:web                (deploy the render Worker first; after the first deploy, run `npm run secrets`)
//   npm run deploy:web -- --check     build and check the bundle, but don't deploy
//
// OpenNext bundles every value in the repo's .env files into the Worker: the root .env (local model keys, the
// dev bridge token, the dev encryption key) and web/.env.local (Clerk keys) alike. So this script hides those
// files during the build, gives the build and the Worker only public NEXT_PUBLIC_* settings, refuses to deploy
// if anything else ended up in the bundle, and always puts the files back. Secrets reach the Worker only as
// Cloudflare secrets (npm run secrets).
//
// Production-only settings live in web/.env.production.local (git-ignored): the live Clerk keys, so local development
// keeps the dev instance in web/.env.local. Its NEXT_PUBLIC_* values override web/.env.local's, and its
// CLERK_SECRET_KEY is uploaded with the new version itself, so the publishable and secret keys always switch together.
// The live publishable key alone is enough once the site is live: it's public (every page of hyped.video carries it),
// and the Worker keeps the live CLERK_SECRET_KEY it already has, so the secret never has to leave Clerk's dashboard.
// And the development keys never go to hyped.video: the live site signs in with the live instance, so a deploy with the
// dev publishable key beside the live secret would break sign-in for everyone.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderSource } from "./render-source.mjs";

// The site's address (the routes in web/wrangler.jsonc). APP_URL=… overrides it, e.g. for a workers.dev-only deploy.
const APP_URL = process.env.APP_URL ?? "https://hyped.video";

const ROOT = new URL("../", import.meta.url);
const WEB = new URL("../web/", import.meta.url);
const ENV_FILES = [".env", ".env.local", ".env.production", ".env.production.local"].flatMap((f) => [new URL(f, ROOT), new URL(f, WEB)]);
const hidden = (file) => new URL(`${file.href}.deploy-hidden`);

function parse(text) {
  const vars = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) vars.set(m[1], m[2].replace(/^(['"])(.*)\1$/, "$2"));
  }
  return vars;
}

// Public settings only: Clerk's publishable key and sign-in routes from web/.env.local (overridden by
// web/.env.production.local), plus the app's URL.
const read = (name) => (existsSync(new URL(name, WEB)) ? parse(readFileSync(new URL(name, WEB), "utf8")) : new Map());
const local = read(".env.local");
const production = read(".env.production.local");
// On Cloudflare's build server (Workers Builds: every push to main) there are no env files: the dashboard's build
// variables (NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, the live pk_live_…) come in as the environment and count as production's.
for (const [k, v] of Object.entries(process.env)) if (k.startsWith("NEXT_PUBLIC_") && v) production.set(k, v);

// Live Clerk keys are used only once they can work: both keys saved, and Clerk's production domain (inside the
// publishable key) answering, which needs its DNS records and certificate. Until then the dev keys stay, so a deploy
// never breaks sign-in; the first deploy after that switches both keys together.
async function liveClerk() {
  const publishable = production.get("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  if (!publishable?.startsWith("pk_live_")) return null;
  const secret = production.get("CLERK_SECRET_KEY");
  // No live secret here: the Worker's own (set when the live keys first went up) stays as it is.
  const keep = !secret?.startsWith("sk_live_");
  const host = Buffer.from(publishable.slice("pk_live_".length), "base64").toString("utf8").replace(/\$$/, "");
  // A real answer from Clerk is JSON; Cloudflare's error pages (e.g. while Clerk is still verifying) are HTML.
  const ok = await fetch(`https://${host}/v1/environment`, { headers: { origin: APP_URL }, signal: AbortSignal.timeout(10_000) })
    .then((r) => r.ok && (r.headers.get("content-type") ?? "").includes("json"))
    .catch(() => false);
  if (!ok) return (console.log(`Clerk production: ${host} isn't answering yet (add Clerk's DNS records in Cloudflare, DNS only, and let Clerk verify them); deploying with the development keys.`), null);
  return { publishable, secret: keep ? null : secret };
}
const live = await liveClerk();

const publicEnv = {};
for (const [k, v] of local) if (k.startsWith("NEXT_PUBLIC_") && v) publicEnv[k] = v;
if (live) for (const [k, v] of production) if (k.startsWith("NEXT_PUBLIC_") && v) publicEnv[k] = v;
publicEnv.NEXT_PUBLIC_APP_URL = APP_URL;
if (!publicEnv.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
  console.error("No NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY (web/.env.local, or a build variable on Cloudflare), or Clerk's production domain didn't answer; nothing deployed.");
  process.exit(1);
}
const liveSecret = live?.secret;
if (live) console.log(liveSecret ? "Clerk production: using the live keys (the secret key is uploaded with this version)." : "Clerk production: using the live publishable key; the Worker keeps the live secret key it already has.");
// hyped.video signs in with the live instance: never put the development keys there (--check only builds, so it may).
if (APP_URL === "https://hyped.video" && !publicEnv.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith("pk_live_") && !process.argv.includes("--check")) {
  console.error("Refusing to deploy hyped.video with Clerk's development keys: sign-in would break. Put the live publishable key (pk_live_…, the one hyped.video's pages carry) in web/.env.production.local as NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY; nothing deployed.");
  process.exit(1);
}

const restore = () => {
  for (const file of ENV_FILES) if (existsSync(hidden(file))) renameSync(hidden(file), file);
};
restore(); // a previous run that was killed may have left files hidden
process.on("SIGINT", () => (restore(), process.exit(130)));
process.on("SIGTERM", () => (restore(), process.exit(143)));

// On Windows npx is a .cmd, which Node won't start without a shell (and a shell would mangle the --var values), so
// npm's own npx script runs under this Node instead.
const NPX = process.platform === "win32" ? [process.execPath, [join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js")]] : ["npx", []];
const npx = (args, env = {}) => spawnSync(NPX[0], [...NPX[1], ...args], { cwd: WEB, stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

let built;
for (const file of ENV_FILES) if (existsSync(file)) renameSync(file, hidden(file));
try {
  // Next.js 15 is past its two years of support (Dec 2026), and OpenNext's build refuses it without this flag. The live
  // site already runs on it; moving to Next.js 16 is its own piece of work.
  built = npx(["opennextjs-cloudflare", "build", "--dangerouslyUseUnsupportedNextVersion"], publicEnv);
} finally {
  restore();
}
if (!built) {
  console.error("\nBuild failed; nothing deployed.");
  process.exit(1);
}

// The bundle may carry public settings only.
const bundled = await import(`${new URL(".open-next/cloudflare/next-env.mjs", WEB).href}?t=${Date.now()}`);
const leaked = [...new Set(Object.values(bundled).flatMap((vars) => Object.keys(vars ?? {})))].filter((k) => !k.startsWith("NEXT_PUBLIC_"));
if (leaked.length) {
  console.error(`\nRefusing to deploy: the bundle contains ${leaked.join(", ")}.`);
  process.exit(1);
}

if (process.argv.includes("--check")) {
  console.log("\nBundle checked: public settings only. Not deployed (--check).");
  process.exit(0);
}

// The same public settings as Worker vars, for code that reads them at runtime rather than at build time.
// And what this deploy is, for the line on /admin (Taibanaz, 8 Dec 2026): the commit, its title, when, and whether
// Cloudflare's build deployed it on a merge to main (Workers Builds sets WORKERS_CI and the commit) or a person did.
const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).stdout?.trim() ?? "";
const deploy = {
  DEPLOY_COMMIT: process.env.WORKERS_CI_COMMIT_SHA || git("rev-parse", "HEAD"),
  // Base64url: a title has spaces, "#" and quotes, and OpenNext hands these values to wrangler through a shell.
  DEPLOY_TITLE: Buffer.from(git("log", "-1", "--format=%s").slice(0, 120)).toString("base64url"),
  DEPLOY_AT: new Date().toISOString(),
  DEPLOY_BY: process.env.WORKERS_CI === "1" ? "auto" : "manual",
  // A deploy by hand from a copy with edits not committed runs code that no commit holds.
  DEPLOY_EDITED: git("status", "--porcelain", "--untracked-files=no") ? "1" : "",
};
// Render first: on a merge that changes render, Cloudflare builds web and render at the same time, and web calls
// render's methods. So web's build compares render's files here with what render runs (/version's fingerprint,
// scripts/render-source.mjs): equal, it deploys at once; different, it waits for render's build to deploy them, and
// deploys nothing if that never happens (render's build failed: both keep their versions). SKIP_RENDER_WAIT=1 as a
// build variable turns this off in an emergency.
if (process.env.WORKERS_CI === "1" && process.env.SKIP_RENDER_WAIT !== "1") {
  const want = renderSource(fileURLToPath(ROOT));
  const until = Date.now() + 14 * 60_000; // a build may run 20 minutes, and web's own takes 2–3
  for (;;) {
    const live = await fetch("https://media.hyped.video/version", { signal: AbortSignal.timeout(10_000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (live?.source === want) {
      console.log(`Render runs these files (${want}, deployed from ${live.commit?.slice(0, 7) ?? "?"}): deploying web.`);
      break;
    }
    if (Date.now() > until) {
      console.error(`
Render runs ${live?.source ?? "unknown files"}, not this merge's ${want}: its build failed or hasn't finished. Web not deployed (render goes first); hyped.video keeps its version.`);
      process.exit(1);
    }
    console.log(`Waiting for render to deploy this merge's files (${want}; it runs ${live?.source ?? "?"})…`);
    await new Promise((r) => setTimeout(r, 20_000));
  }
}
console.log(`Deploying ${deploy.DEPLOY_COMMIT.slice(0, 7) || "an unknown commit"} (${deploy.DEPLOY_BY}).`);
// OpenNext runs wrangler with `shell: true`, so a value with a space, "#", a quote or a bracket would be split or cut
// (8 Dec 2026: "Merge pull request #32 …" became DEPLOY_TITLE "Merge", and everything after "#" was dropped). Values
// here are keys, URLs, times and hashes; refuse anything else rather than deploy half the settings.
const unsafe = Object.entries({ ...publicEnv, ...deploy }).filter(([, v]) => !/^[A-Za-z0-9_.:\/@+=,%-]*$/.test(String(v)));
if (unsafe.length) {
  console.error(`Refusing to deploy: ${unsafe.map(([k]) => k).join(", ")} would be split by the shell OpenNext runs wrangler in.`);
  process.exit(1);
}
const vars = Object.entries({ ...publicEnv, ...deploy }).flatMap(([k, v]) => ["--var", `${k}:${v}`]);
// The live Clerk secret goes up with this version, from a private temp file that's deleted straight after.
const secretsDir = liveSecret ? mkdtempSync(join(tmpdir(), "hyped-deploy-")) : null;
const secretsArgs = [];
if (secretsDir) {
  writeFileSync(join(secretsDir, "secrets.json"), JSON.stringify({ CLERK_SECRET_KEY: liveSecret }), { mode: 0o600 });
  secretsArgs.push("--secrets-file", join(secretsDir, "secrets.json"));
}
let deployed;
try {
  deployed = npx(["opennextjs-cloudflare", "deploy", "--", ...vars, ...secretsArgs]);
} finally {
  if (secretsDir) rmSync(secretsDir, { recursive: true, force: true });
}
if (!deployed) process.exit(1);
console.log(`\nDeployed ${APP_URL}. First deploy? Run \`npm run secrets\` to give it its secrets.`);
