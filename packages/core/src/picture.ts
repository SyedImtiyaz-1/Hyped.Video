// The picture's look for reels: a colour filter and overlays (grain, vignette, letterbox). Each filter is one colour
// matrix with offsets, applied to gamma-encoded RGB: the render through ffmpeg's colorchannelmixer (the alpha column
// carries the offsets), the editor through an SVG feColorMatrix in sRGB, so both land on the same colours.

// Taibanaz, 3 Dec 2026, toward Cardboard's editor: more looks, colour sliders on top of the look (exposure to blur, as
// exact values from the Looks tab or Ask AI), and texture (scan lines and halation beside grain, vignette, letterbox).

export type ReelFilter =
  | "none" | "vivid" | "bright" | "warm" | "cool" | "cinematic" | "moody" | "retro" | "vintage" | "faded" | "dreamy" | "bw" | "noir" | "oldreel" | "vhs";
export const REEL_FILTERS: readonly ReelFilter[] = ["none", "vivid", "bright", "warm", "cool", "cinematic", "moody", "retro", "vintage", "faded", "dreamy", "bw", "noir", "oldreel", "vhs"];

/** The colour sliders, applied after the look. Whole numbers; 0 changes nothing. */
export type ReelAdjustKey = "exposure" | "brightness" | "contrast" | "saturation" | "temperature" | "tint" | "fade" | "blur";
export type ReelAdjust = Record<ReelAdjustKey, number>;
export const ADJUSTMENTS: { key: ReelAdjustKey; label: string; hint: string; min: number; max: number }[] = [
  { key: "exposure", label: "Exposure", hint: "Brighter or darker, like opening the lens (±1 stop)", min: -100, max: 100 },
  { key: "brightness", label: "Brightness", hint: "Lifts or lowers every tone evenly", min: -100, max: 100 },
  { key: "contrast", label: "Contrast", hint: "Flatter or punchier", min: -100, max: 100 },
  { key: "saturation", label: "Saturation", hint: "From black and white to twice the colour", min: -100, max: 100 },
  { key: "temperature", label: "Temperature", hint: "Cooler (blue) or warmer (orange)", min: -100, max: 100 },
  { key: "tint", label: "Tint", hint: "Greener or more magenta", min: -100, max: 100 },
  { key: "fade", label: "Fade", hint: "Washed-out blacks, like old film", min: 0, max: 100 },
  { key: "blur", label: "Blur", hint: "Softens the whole picture", min: 0, max: 100 },
];
export const ADJUST_KEYS: readonly ReelAdjustKey[] = ADJUSTMENTS.map((a) => a.key);
export const NO_ADJUST: ReelAdjust = { exposure: 0, brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, fade: 0, blur: 0 };

/** The picture: a filter and how strongly it applies (0 to 1), the colour sliders, and the texture overlays. */
export type ReelPicture = {
  filter: ReelFilter;
  strength: number;
  adjust: ReelAdjust;
  grain: boolean;
  vignette: boolean;
  letterbox: boolean;
  scanlines: boolean;
  halation: boolean;
};
export const PICTURE_DEFAULTS: ReelPicture = { filter: "none", strength: 1, adjust: { ...NO_ADJUST }, grain: false, vignette: false, letterbox: false, scanlines: false, halation: false };
/** The texture overlays, in the order they're drawn over the picture. */
export const TEXTURES = ["grain", "scanlines", "halation", "vignette", "letterbox"] as const;
export type ReelTexture = (typeof TEXTURES)[number];

/** A colour matrix, row by row: [rr, rg, rb, r offset, gr, gg, gb, g offset, br, bg, bb, b offset], offsets in 0-1. */
export type Matrix = readonly number[];

const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** `b` after `a`. */
function then(a: Matrix, b: Matrix): Matrix {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) out.push(b[r * 4] * a[c] + b[r * 4 + 1] * a[4 + c] + b[r * 4 + 2] * a[8 + c]);
    out.push(b[r * 4] * a[3] + b[r * 4 + 1] * a[7] + b[r * 4 + 2] * a[11] + b[r * 4 + 3]);
  }
  return out;
}
const chain = (...steps: Matrix[]) => steps.reduce(then, IDENTITY);

// The steps filters are made of (CSS's filter functions, as matrices).
const saturate = (s: number): Matrix => [
  0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0,
  0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0,
  0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0,
];
const contrast = (c: number): Matrix => [c, 0, 0, 0.5 - 0.5 * c, 0, c, 0, 0.5 - 0.5 * c, 0, 0, c, 0.5 - 0.5 * c];
const gain = (r: number, g: number, b: number): Matrix => [r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0];
const lift = (r: number, g: number, b: number): Matrix => [1, 0, 0, r, 0, 1, 0, g, 0, 0, 1, b];
const sepia = (a: number): Matrix => {
  const s = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];
  const m: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) m.push((r === c ? 1 - a : 0) + a * s[r * 3 + c]);
    m.push(0);
  }
  return m;
};

export const FILTERS: Record<ReelFilter, { label: string; matrix: Matrix }> = {
  none: { label: "None", matrix: IDENTITY },
  vivid: { label: "Vivid", matrix: chain(saturate(1.35), contrast(1.08)) },
  warm: { label: "Warm", matrix: chain(gain(1.06, 1, 0.9), saturate(1.08)) },
  cool: { label: "Cool", matrix: chain(gain(0.93, 1, 1.07), lift(0, 0.005, 0.02), saturate(0.95)) },
  cinematic: { label: "Cinematic", matrix: chain(contrast(1.1), gain(1.08, 1, 0.9), lift(-0.01, 0.02, 0.05), saturate(1.05)) },
  vintage: { label: "Vintage", matrix: chain(sepia(0.35), contrast(0.9), lift(0.04, 0.03, 0.02), saturate(0.85)) },
  faded: { label: "Faded", matrix: chain(contrast(0.82), lift(0.06, 0.06, 0.07), saturate(0.8)) },
  bw: { label: "B&W", matrix: chain(saturate(0), contrast(1.1)) },
  noir: { label: "Noir", matrix: chain(saturate(0), contrast(1.45), gain(0.95, 0.95, 0.95)) },
  bright: { label: "Bright", matrix: chain(gain(1.08, 1.08, 1.08), lift(0.02, 0.02, 0.02), contrast(0.97), saturate(1.1)) },
  moody: { label: "Moody", matrix: chain(saturate(0.72), contrast(1.15), gain(0.92, 0.95, 1), lift(-0.02, 0, 0.025)) },
  retro: { label: "Retro colour", matrix: chain(saturate(1.45), contrast(1.12), gain(1.06, 1, 0.88), lift(0.01, 0, -0.02)) },
  dreamy: { label: "Dreamy", matrix: chain(contrast(0.85), lift(0.06, 0.05, 0.08), saturate(0.85), gain(1.02, 0.98, 1.03)) },
  oldreel: { label: "Old reel", matrix: chain(saturate(0), sepia(0.25), contrast(1.25), lift(0.03, 0.03, 0.03)) },
  vhs: { label: "VHS", matrix: chain(contrast(0.92), lift(0.03, 0.02, 0.04), saturate(1.15), gain(1.03, 0.97, 1.05)) },
};

/** A filter's matrix at a strength (0 none, 1 full), or null when it changes nothing. */
export function gradeMatrix(filter: ReelFilter, strength: number): Matrix | null {
  if (filter === "none" || strength <= 0) return null;
  const k = Math.min(1, strength);
  return FILTERS[filter].matrix.map((v, i) => IDENTITY[i] + (v - IDENTITY[i]) * k);
}

/** The colour sliders as one matrix (blur aside), in a fixed order: exposure, temperature, tint, contrast, brightness, saturation, fade. */
export function adjustMatrix(a: ReelAdjust): Matrix | null {
  const k = (key: ReelAdjustKey) => (a[key] ?? 0) / 100;
  const steps: Matrix[] = [];
  if (k("exposure")) steps.push(gain(2 ** k("exposure"), 2 ** k("exposure"), 2 ** k("exposure")));
  if (k("temperature")) steps.push(gain(1 + 0.12 * k("temperature"), 1, 1 - 0.12 * k("temperature")));
  if (k("tint")) steps.push(gain(1 + 0.05 * k("tint"), 1 - 0.08 * k("tint"), 1 + 0.05 * k("tint")));
  if (k("contrast")) steps.push(contrast(1 + 0.6 * k("contrast")));
  if (k("brightness")) steps.push(lift(0.15 * k("brightness"), 0.15 * k("brightness"), 0.15 * k("brightness")));
  if (k("saturation")) steps.push(saturate(1 + k("saturation")));
  if (k("fade")) steps.push(contrast(1 - 0.25 * k("fade")), lift(0.06 * k("fade"), 0.06 * k("fade"), 0.06 * k("fade")));
  return steps.length ? chain(...steps) : null;
}

/** The whole grade: the look at its strength, then the sliders; null when it changes nothing. */
export function pictureMatrix(picture: Pick<ReelPicture, "filter" | "strength" | "adjust">): Matrix | null {
  const look = gradeMatrix(picture.filter, picture.strength);
  const adjust = adjustMatrix(picture.adjust ?? NO_ADJUST);
  return look && adjust ? then(look, adjust) : look ?? adjust;
}

/** The Blur slider as a share of the frame's width (a Gaussian's sigma): at most about 6 px at 1080. */
export const adjustBlur = (a: ReelAdjust | undefined) => (Math.max(0, a?.blur ?? 0) / 100) * 0.006;

/** Scan lines: a dark line `thick` high every `every` of the height (in 1080ths), at `alpha`. */
export const SCANLINES = { every: 6 / 1080, thick: 2 / 1080, alpha: 0.22 };

/**
 * Halation: light bleeding around the brightest parts, warm, as film does. The tones over `threshold` (by luminance)
 * are kept, tinted `color` times `amount`, blurred by `blur` of the width, and laid over the picture in screen mode.
 */
export const HALATION = { threshold: 0.7, color: [1, 0.35, 0.15] as const, amount: 0.75, blur: 0.012 };
/** Halation's glow as a matrix: luminance over the threshold, stretched to 0-1, tinted (clamped after). */
export function halationMatrix(): Matrix {
  const slope = 1 / (1 - HALATION.threshold);
  const luma = [0.2126, 0.7152, 0.0722];
  const out: number[] = [];
  for (const c of HALATION.color) {
    const k = c * HALATION.amount;
    out.push(...luma.map((l) => k * slope * l), -k * slope * HALATION.threshold);
  }
  return out;
}

/** VHS beyond its colours: red and blue pulled apart (a share of the width), grain, and scan lines every 4 px of 1080. */
export const VHS = { rgb: 0.0035, noise: 0.35, lines: 4 / 1080, lineAlpha: 0.18 };

/** Grain's strength (ffmpeg's noise, 0-100) and the editor's overlay opacity for it. */
export const GRAIN = { strength: 12, opacity: 0.1 };

/** Letterbox bars, top and bottom, as a share of the height. */
export const LETTERBOX = 0.075;

/**
 * The vignette, as ffmpeg's vignette filter draws it: a lens's natural falloff, the picture times cos(angle × d)⁴, where d
 * is the distance from the middle over the distance to a corner (a circle, in pixels).
 */
export const VIGNETTE = { angle: Math.PI / 5 };
export const vignetteAlpha = (d: number) => 1 - Math.cos(VIGNETTE.angle * Math.min(1, d)) ** 4;

/** The vignette as CSS: black, as transparent as the picture is kept, in a circle out to the farthest corner. */
export function vignetteCss(): string {
  const stops = Array.from({ length: 11 }, (_, k) => `rgb(0 0 0 / ${vignetteAlpha(k / 10).toFixed(3)}) ${k * 10}%`);
  return `radial-gradient(circle farthest-corner at 50% 50%, ${stops.join(", ")})`;
}

/** The picture read back defensively. */
export function parsePicture(value: unknown): ReelPicture {
  if (!value || typeof value !== "object") return { ...PICTURE_DEFAULTS };
  const v = value as Partial<ReelPicture>;
  return {
    filter: REEL_FILTERS.includes(v.filter as ReelFilter) ? (v.filter as ReelFilter) : "none",
    strength: typeof v.strength === "number" && v.strength >= 0 && v.strength <= 1 ? Math.round(v.strength * 100) / 100 : 1,
    adjust: parseAdjust(v.adjust),
    grain: v.grain === true,
    vignette: v.vignette === true,
    letterbox: v.letterbox === true,
    scanlines: v.scanlines === true,
    halation: v.halation === true,
  };
}

/** The sliders read back: whole numbers in each one's range, 0 for anything else. */
export function parseAdjust(value: unknown): ReelAdjust {
  const v = value && typeof value === "object" ? (value as Partial<Record<ReelAdjustKey, unknown>>) : {};
  const out = { ...NO_ADJUST };
  for (const { key, min, max } of ADJUSTMENTS) {
    const n = v[key];
    if (typeof n === "number" && Number.isFinite(n)) out[key] = Math.round(Math.min(max, Math.max(min, n)));
  }
  return out;
}

/** Whether any slider is off zero. */
export const adjusted = (a: ReelAdjust | undefined) => Boolean(a) && ADJUST_KEYS.some((k) => (a![k] ?? 0) !== 0);
