"use client";
// The editor's sound effects: the same sounds the render mixes (packages/core/src/sounds.ts), from their AAC copies in
// public/reels/sfx, at the same gains, so the preview sounds like the export. Web Audio, started on the first click.
import { MUSIC_DUCK_DB, musicGainDb, musicPreviewUrl, type ReelMusic } from "@launchreel/core/music-beds";
import { REEL_SOUNDS, soundPreviewUrl, type ReelSound } from "@launchreel/core/sounds";
import type { SoundCue } from "@launchreel/core/timeline";

let context: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function audio(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume().catch(() => {});
  return context;
}

function load(url: string): Promise<AudioBuffer | null> {
  let buffer = buffers.get(url);
  if (!buffer) {
    buffer = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
      .then((data) => audio()?.decodeAudioData(data) ?? null)
      .catch(() => null);
    buffers.set(url, buffer);
  }
  return buffer;
}

/** Starts a sound's file `skip` seconds in, at its gain. */
async function start(sound: ReelSound, variant: number, skip = 0, rate = 1): Promise<AudioBufferSourceNode | null> {
  const ctx = audio();
  const buffer = await load(soundPreviewUrl(sound, variant));
  if (!ctx || !buffer || skip >= buffer.duration) return null;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  gain.gain.value = 10 ** (REEL_SOUNDS[sound].gainDb / 20);
  source.connect(gain).connect(ctx.destination);
  source.start(0, skip);
  return source;
}

/** Plays a sound once, now (the pickers' previews): a little louder than in the mix, so it's heard on its own. */
export function previewSound(sound: ReelSound) {
  void start(sound, 0).then((source) => source?.addEventListener("ended", () => source.disconnect()));
}

/** Loads a reel's sounds ahead of playing them. */
export function preloadSounds(cues: readonly SoundCue[]) {
  for (const cue of cues) void load(soundPreviewUrl(cue.sound, cue.variant));
}

/**
 * Plays a reel's sound cues in step with its video: give it the time every frame. A sound starts when the time passes its
 * start; seeking, pausing or a jump stops what's playing.
 */
export class CuePlayer {
  private last: number | null = null;
  private live = new Set<AudioBufferSourceNode>();
  cues: readonly SoundCue[] = [];

  tick(time: number, playing: boolean) {
    const last = this.last;
    this.last = time;
    if (!playing) return this.stop();
    // Just started (cues right where it starts count), or a seek or a loop: start fresh from here.
    if (last === null || time < last || time - last > 0.5) {
      this.stop();
      if (last !== null && time >= last) return;
      for (const cue of this.cues) if (cue.start <= time && cue.start > time - 0.05) this.fire(cue, time - cue.start);
      return;
    }
    for (const cue of this.cues) if (cue.start > last && cue.start <= time) this.fire(cue, time - cue.start);
  }

  /** Resets after a pause or seek, so the next frame starts fresh. */
  reset() {
    this.last = null;
    this.stop();
  }

  stop() {
    for (const source of this.live) {
      try {
        source.stop();
      } catch {}
      source.disconnect();
    }
    this.live.clear();
  }

  private fire(cue: SoundCue, late: number) {
    void start(cue.sound, cue.variant, cue.skip + late).then((source) => {
      if (!source) return;
      this.live.add(source);
      source.addEventListener("ended", () => {
        this.live.delete(source);
        source.disconnect();
      });
    });
  }
}

/**
 * The editor's music bed, in step with the video on the cut video's clock (so it plays straight on over a cut, as in the
 * export): the chosen track looped from the reel's start, at the export's level, dipping MUSIC_DUCK_DB while the voice
 * speaks (`speaking`), where the render's sidechain compressor dips it about as much. Give it the time every frame.
 */
export class MusicPlayer {
  /** A built-in bed's or a library song's file (bedFile): a product video's own soundtrack plays in the video itself. */
  music: { url: string; volume: number } | null = null;
  speaking: (time: number) => boolean = () => false;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private playingUrl: string | null = null;
  private last: number | null = null;
  private starting = false;

  tick(time: number, playing: boolean) {
    const ctx = audio();
    if (!ctx || !playing || !this.music) return this.reset();
    const jumped = this.last === null || time < this.last || time - this.last > 0.5;
    this.last = time;
    if ((jumped || !this.source || this.playingUrl !== this.music.url) && !this.starting) void this.start(time);
    const level = 10 ** (musicGainDb(this.music.volume) / 20) * (this.speaking(time) ? 10 ** (MUSIC_DUCK_DB / 20) : 1);
    this.gain?.gain.setTargetAtTime(level, ctx.currentTime, 0.06);
  }

  /** Stops the music, so the next frame starts it fresh where the video is. */
  reset() {
    this.last = null;
    if (this.source) {
      try {
        this.source.stop();
      } catch {}
      this.source.disconnect();
    }
    this.source = null;
    this.playingUrl = null;
  }

  private async start(time: number) {
    const music = this.music;
    const ctx = audio();
    if (!music || !ctx) return;
    this.starting = true;
    const buffer = await load(music.url);
    this.starting = false;
    if (!buffer || this.music?.url !== music.url) return;
    this.reset();
    this.last = time;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 10 ** (musicGainDb(music.volume) / 20);
    source.connect(gain).connect(ctx.destination);
    source.start(0, time % buffer.duration);
    this.source = source;
    this.gain = gain;
    this.playingUrl = music.url;
  }
}

/**
 * A product video's narration alone, in step with its preview, for when its own soundtrack is swapped for a library bed
 * (the preview then plays muted). On the recording's clock, as the preview video plays: give it the video's time every
 * frame. A seek, a jump over a cut, or drift past a sixth of a second starts it again where the video is.
 */
export class TrackPlayer {
  url: string | null = null;
  private source: AudioBufferSourceNode | null = null;
  private playingUrl: string | null = null;
  private last: number | null = null;
  private starting = false;
  /** Where the track started: the video's time and the audio clock's then. */
  private anchor: { time: number; at: number } | null = null;

  tick(time: number, playing: boolean) {
    const ctx = audio();
    if (!ctx || !playing || !this.url) return this.reset();
    const jumped = this.last === null || time < this.last || time - this.last > 0.3;
    this.last = time;
    const drift = this.anchor ? Math.abs(this.anchor.time + (ctx.currentTime - this.anchor.at) - time) : 0;
    if ((jumped || drift > 0.16 || !this.source || this.playingUrl !== this.url) && !this.starting) void this.start(time);
  }

  /** Stops the track, so the next frame starts it fresh where the video is. */
  reset() {
    this.last = null;
    this.anchor = null;
    if (this.source) {
      try {
        this.source.stop();
      } catch {}
      this.source.disconnect();
    }
    this.source = null;
    this.playingUrl = null;
  }

  private async start(time: number) {
    const url = this.url;
    const ctx = audio();
    if (!url || !ctx) return;
    this.starting = true;
    const buffer = await load(url);
    this.starting = false;
    if (!buffer || this.url !== url) return;
    const last = this.last;
    this.reset();
    this.last = last ?? time;
    // Loading took a moment: start where the video is now.
    const at = this.last;
    if (at >= buffer.duration) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0, at);
    this.source = source;
    this.playingUrl = url;
    this.anchor = { time: at, at: ctx.currentTime };
  }
}

/** Plays the first seconds of a music bed (the picker's previews); playing another stops it. */
let previewing: AudioBufferSourceNode | null = null;
export async function previewMusic(track: ReelMusic | null) {
  if (previewing) {
    try {
      previewing.stop();
    } catch {}
    previewing.disconnect();
    previewing = null;
  }
  const ctx = audio();
  if (!track || !ctx) return;
  const buffer = await load(musicPreviewUrl(track));
  if (!buffer) return;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = 0.5;
  source.connect(gain).connect(ctx.destination);
  source.start(0, 0, 12);
  previewing = source;
}
