// Gets one song from the music library (Epidemic Sound, docs/MUSIC_LIBRARY.md) ready for a test video on this computer:
// its MP3, its beat grid and strong cues from Epidemic's own beat data (in the shape of runner/audio/music/cues), and a
// library.json with only that song, so the runner picks it (runner/src/music.ts). scripts/docker-video.ps1 -Song uses it.
//
//   node scripts/epidemic-song.mjs "upbeat tech" --out measurements/_song --seconds 20
//   node scripts/epidemic-song.mjs 5b441e98-a98d-46fb-88d2-271b83de03c2 --out measurements/_song
//
// Uses the root .env's EPIDEMIC_API_KEY (never printed). A search is free; the download costs 1,000 credits, the
// first time only (a song already in --out is reused). For internal tests: the free plan has no commercial licence.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const what = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const out = resolve(flag("out") ?? join(ROOT, "measurements", "_song"));
const seconds = Number(flag("seconds") ?? 20);
if (!what) {
  console.log('Usage: node scripts/epidemic-song.mjs "<search words>" | <song id> [--out <folder>] [--seconds 20]');
  process.exit(1);
}

const key =
  process.env.EPIDEMIC_API_KEY ||
  readFileSync(join(ROOT, ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("EPIDEMIC_API_KEY="))
    ?.slice("EPIDEMIC_API_KEY=".length)
    .trim()
    .replace(/^["']|["']$/g, "");
if (!key) {
  console.log("No EPIDEMIC_API_KEY in the root .env.");
  process.exit(1);
}

async function api(path) {
  const res = await fetch(`https://api.epidemicsound.com${path}`, { headers: { accept: "application/json", authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`Epidemic Sound answered ${res.status} for ${path.split("?")[0]}`);
  return res.json();
}

// The song: by id, or the most fitting search result that's long enough for the video (instrumental first).
const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(what);
let track;
if (isId) {
  [track] = await api(`/v0/tracks/metadata?trackId=${what}`);
  if (!track) throw new Error("No song with that id.");
} else {
  const found = await api(`/v0/tracks/search?${new URLSearchParams({ term: what, limit: "30", vocalType: "NONE" })}`);
  track = (found.tracks ?? []).find((t) => t.length >= seconds + 4) ?? found.tracks?.[0];
  if (!track) throw new Error(`No songs for "${what}".`);
}
const artist = [...(track.mainArtists ?? []), ...(track.featuredArtists ?? [])].join(", ");
const stem = `epidemic-${track.id}`;
const file = `${stem}.mp3`;
console.log(`Song: "${track.title}" by ${artist} (${track.bpm} BPM, ${track.length}s, id ${track.id})`);

// A fresh folder holding only this song (another song left from an earlier test would compete with it).
mkdirSync(join(out, "cues"), { recursive: true });
const library = join(out, "library.json");
if (existsSync(library)) {
  for (const old of JSON.parse(readFileSync(library, "utf8"))) {
    if (old.file === file) continue;
    rmSync(join(out, old.file), { force: true });
    const oldStem = old.file.replace(/\.mp3$/, "");
    rmSync(join(out, "cues", `${oldStem}.music-cues.json`), { force: true });
    rmSync(join(out, "cues", `${oldStem}.music-cues.md`), { force: true });
  }
}

if (existsSync(join(out, file))) console.log("Already downloaded: no credits spent.");
else {
  const link = await api(`/v0/tracks/${track.id}/download?format=mp3&quality=high`);
  const res = await fetch(link.url);
  if (!res.ok) throw new Error(`The download failed (${res.status}).`);
  writeFileSync(join(out, file), Buffer.from(await res.arrayBuffer()));
  console.log("Downloaded (1,000 credits).");
}

// Epidemic's beats: every beat on the grid, each bar's first beat (the downbeat) a strong cue.
const { beats = [] } = await api(`/v0/tracks/${track.id}/beats`);
const window = Math.min(track.length, seconds + 5);
const r = (t) => Math.round(t * 10000) / 10000;
const inWindow = beats.filter((b) => b.time <= window);
const grid = beats.map((b) => ({ time: r(b.time), intensity: b.value === 1 ? 1 : 0.6, features: { downbeat: b.value === 1, positionInBar: b.value } }));
const strong = grid.filter((b) => b.features.downbeat).map((b) => ({ ...b, kind: "strong_beat" }));
const cues = {
  schemaVersion: 1,
  source: { filename: file, trackStem: stem, from: "Epidemic Sound beats API" },
  duration: track.length,
  tempo: track.bpm,
  analysis: { windowStart: 0, windowDuration: window, windowEnd: window },
  scoring: { intensityFormula: "1 on a bar's first beat (downbeat), 0.6 on the others", features: ["downbeat"] },
  beats: grid,
  strongCues: strong,
};
writeFileSync(join(out, "cues", `${stem}.music-cues.json`), JSON.stringify(cues, null, 2));
const strongIn = strong.filter((b) => b.time <= window);
const list = (xs) => xs.map((b) => `- ${b.time.toFixed(2)}s (${b.intensity.toFixed(2)}, ${b.kind})`).join("\n");
writeFileSync(
  join(out, "cues", `${stem}.music-cues.md`),
  [
    `# Music Cues: ${stem}`,
    "",
    `- Track: \`${file}\` ("${track.title}" by ${artist}, Epidemic Sound)`,
    `- Duration: ${track.length}s`,
    `- Tempo: ${track.bpm} BPM`,
    `- Planning window: 0.00-${window.toFixed(2)}s`,
    "",
    "## Useful Beat Grid",
    "",
    inWindow.map((b) => b.time.toFixed(2)).join(", "),
    "",
    "## Strong Cues In Window",
    "",
    "Each bar's first beat (downbeat):",
    "",
    list(strongIn),
    "",
    "## Reveal Candidates",
    "",
    list(strongIn.filter((b) => b.time >= window * 0.45).slice(0, 6)),
    "",
    "## Use Policy",
    "",
    "Use these as optional timing hints. Major reveals may move toward a nearby strong cue within about 0.15s; smaller entrances may align to nearby beats within about 0.10s. Ignore cues when they harm story, readability, or pacing.",
    "",
  ].join("\n"),
);

const moods = ["energetic", "tech", "corporate", "cinematic", "chill", "hiphop", "playful", "calm"];
writeFileSync(library, `[\n  ${JSON.stringify({ file, title: `${track.title} (${artist})`, moods, bpm: Math.round(track.bpm ?? 120), seconds: Math.round(track.length), source: `https://www.epidemicsound.com/track/${track.id}/`, license: "Epidemic Sound API, free plan: internal tests only" })}\n]\n`);
console.log(`Ready in ${out}: ${inWindow.length} beats and ${strongIn.length} downbeats in the first ${window}s.`);
