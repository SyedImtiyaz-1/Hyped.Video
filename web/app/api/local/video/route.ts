import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { NextResponse } from "next/server";
import { cleanVideoAsk } from "@launchreel/core/project-chat";
import { requireUser } from "@/lib/user";

/**
 * Local development only, on Windows: a video made on this computer from what Ask AI proposed in the empty editor
 * (packages/core/src/project-chat.ts), when there's no render Worker to start a job (Wrangler can't run containers on
 * Windows). It runs scripts/docker-video.ps1, the runner image's own pipeline in Docker with the root .env's key (about
 * $1–4 of OpenAI and 20–40 minutes a video, as measured on 3 Dec), one at a time. GET says whether it can run here
 * (`available`), or how a run is going (`?id=`): its last step and, once made, the video's path for /api/local/file.
 * Never in production.
 */

type Run = { id: string; started: number; state: "running" | "done" | "failed"; step: string; lines: string[]; file: string | null; error: string | null };

const ROOT = resolve(process.cwd(), "..");
const OUT = join(ROOT, "measurements");
// A run's state lives in a file (measurements\_runs\<id>.json), not in memory: the dev server reloads this module when
// files change, and a run kept in memory was lost that way (3 Dec) while the video itself went on being made.
const RUNS = join(OUT, "_runs");
const runFile = (id: string) => join(RUNS, `${id}.json`);
function save(run: Run) {
  mkdirSync(RUNS, { recursive: true });
  writeFileSync(runFile(run.id), JSON.stringify(run));
}
async function load(id: string): Promise<Run | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return JSON.parse(await readFile(runFile(id), "utf8").catch(() => "null")) as Run | null;
}
/** Whether a run is still going: one started in the last 90 minutes that hasn't finished. */
async function busy(): Promise<boolean> {
  for (const name of await readdir(RUNS).catch(() => [] as string[])) {
    const run = await load(name.replace(/\.json$/, ""));
    if (run?.state === "running" && Date.now() - run.started < 90 * 60_000) return true;
  }
  return false;
}

const notHere = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** Whether Docker is running and the runner image is built (docker image inspect answers). */
function dockerReady(): Promise<string | null> {
  if (process.platform !== "win32") return Promise.resolve("Making a video on this computer needs Windows with Docker; elsewhere, run the full stack (npm run dev:all).");
  return new Promise((done) =>
    execFile("docker", ["image", "inspect", "hyped-runner-local", "--format", "{{.Id}}"], { timeout: 20_000, windowsHide: true }, (err, _out, errOut) => {
      if (!err) return done(null);
      const text = `${errOut ?? ""}`;
      done(/daemon|pipe|connect/i.test(text) ? "Docker isn't running: start Docker Desktop, then press Make it again." : /No such image/i.test(text) ? "The runner image isn't built yet: docker build -t hyped-runner-local -f runner/Dockerfile runner" : "Docker isn't available on this computer.");
    }),
  );
}

/** The newest video the run made: measurements\<stamp>\<name>.mp4, written after it started. */
async function madeVideo(since: number): Promise<string | null> {
  let best: { path: string; at: number } | null = null;
  for (const dir of await readdir(OUT, { withFileTypes: true }).catch(() => [])) {
    if (!dir.isDirectory() || dir.name.startsWith("_")) continue;
    for (const entry of await readdir(join(OUT, dir.name), { withFileTypes: true }).catch(() => [])) {
      if (!entry.isFile() || !entry.name.endsWith(".mp4")) continue;
      const path = join(OUT, dir.name, entry.name);
      const at = (await stat(path).catch(() => null))?.mtimeMs ?? 0;
      if (at >= since && (!best || at > best.at)) best = { path, at };
    }
  }
  return best?.path ?? null;
}

// The run's own words, shortened to a step for the editor: the pipeline's "· …" lines, else the script's.
function stepOf(line: string): string | null {
  const text = line.trim();
  if (!text) return null;
  if (text.startsWith("·")) return text.slice(1).trim().slice(0, 140);
  if (/^(Preparing|Making|Getting|Done)/.test(text)) return text.slice(0, 140);
  return null;
}

export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production") return notHere();
  await requireUser();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    const problem = await dockerReady();
    return NextResponse.json({ available: !problem, problem, windows: process.platform === "win32" });
  }
  const run = await load(id);
  if (!run) return NextResponse.json({ error: "That video run isn't on this computer. Look in the measurements folder." }, { status: 404 });
  return NextResponse.json({ state: run.state, step: run.step, seconds: Math.round((Date.now() - run.started) / 1000), file: run.file, error: run.error });
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return notHere();
  await requireUser();
  const video = cleanVideoAsk(await req.json().catch(() => null));
  if (!video) return NextResponse.json({ error: "That video couldn't be read: it needs a public website or GitHub repo." }, { status: 400 });
  if (await busy()) return NextResponse.json({ error: "A video is already being made on this computer. Wait for it to finish." }, { status: 429 });
  const problem = await dockerReady();
  if (problem) return NextResponse.json({ error: problem }, { status: 503 });

  const run: Run = { id: randomUUID(), started: Date.now(), state: "running", step: "Starting…", lines: [], file: null, error: null };
  save(run);
  // Arguments as an array, no shell: the link and the template can't run anything. The notes go in through the
  // environment (the script passes them on to the container), never on a command line.
  const proc = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", join(ROOT, "scripts", "docker-video.ps1"), video.url, "-Template", video.template, "-Format", video.format, "-Duration", String(video.durationSec), "-NoOpen"],
    { cwd: ROOT, windowsHide: true, env: { ...process.env, HYPED_NOTES: video.notes ?? "" } },
  );
  const read = (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      if (!line.trim()) continue;
      run.lines = [...run.lines.slice(-40), line];
      const step = stepOf(line);
      if (step) run.step = step;
    }
    save(run);
  };
  proc.stdout.on("data", read);
  proc.stderr.on("data", read);
  proc.on("close", async (code) => {
    const file = code === 0 ? await madeVideo(run.started) : null;
    if (file) Object.assign(run, { state: "done", file, step: "Made" });
    else {
      // The pipeline's own reason when it gave one (its "❌" line), else the last words it printed.
      const failed = [...run.lines].reverse().find((l) => l.includes("❌")) ?? run.lines.at(-1) ?? "";
      Object.assign(run, { state: "failed", error: `The video wasn't made${failed ? `: ${failed.trim().slice(0, 300)}` : "."}` });
    }
    save(run);
    console.log(`[local-video] ${run.id} ${run.state}${run.file ? ` ${run.file}` : ""}`);
  });
  proc.on("error", (err) => save(Object.assign(run, { state: "failed" as const, error: `PowerShell didn't start: ${err.message}` })));
  console.log(`[local-video] ${run.id} ${video.template} ${video.format} ${video.durationSec}s ${video.url}`);
  return NextResponse.json({ id: run.id });
}
