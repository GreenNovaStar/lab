export interface Source {
  x: number;
  y: number;
  /** Phase offset in radians. */
  phase: number;
}

export interface Wave {
  amplitude: number;
  /** Radians per CSS px: 2π / wavelength. */
  wavenumber: number;
  /** Radians per second. */
  omega: number;
  /** Distance scale (px) of the gentle 1/sqrt(1 + r/falloff) decay. */
  falloff: number;
}

export type Mode = "amplitude" | "intensity";
export type Rgb = [number, number, number];

export const wavenumber = (wavelength: number) => (2 * Math.PI) / wavelength;

const attenuation = (r: number, falloff: number) =>
  1 / Math.sqrt(1 + r / falloff);

/** Displacement at (x, y) and time t from one source. */
export function waveAt(
  src: Source,
  x: number,
  y: number,
  t: number,
  wave: Wave,
): number {
  const r = Math.hypot(x - src.x, y - src.y);
  return (
    wave.amplitude *
    Math.sin(wave.wavenumber * r - wave.omega * t + src.phase) *
    attenuation(r, wave.falloff)
  );
}

/** Superposition of every source at (x, y). */
export function fieldAt(
  sources: readonly Source[],
  x: number,
  y: number,
  t: number,
  wave: Wave,
): number {
  let sum = 0;
  for (const s of sources) sum += waveAt(s, x, y, t, wave);
  return sum;
}

export interface Grid {
  cols: number;
  rows: number;
  /** CSS px covered by one sample. */
  cellW: number;
  cellH: number;
}

/** Sample grid of roughly one sample per `step` px, coarsened so it never exceeds `maxCells`. */
export function gridFor(
  width: number,
  height: number,
  step: number,
  maxCells: number,
): Grid {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const s = Math.max(step, Math.sqrt((w * h) / maxCells));
  const cols = Math.max(1, Math.floor(w / s));
  const rows = Math.max(1, Math.floor(h / s));
  return { cols, rows, cellW: w / cols, cellH: h / rows };
}

/** Per-sample k·r and attenuation for one source, so a frame only costs one sin per sample. */
export interface SourceTable {
  kr: Float32Array;
  att: Float32Array;
}

export function precompute(
  sources: readonly Source[],
  grid: Grid,
  wave: Wave,
): SourceTable[] {
  const n = grid.cols * grid.rows;
  return sources.map((s) => {
    const kr = new Float32Array(n);
    const att = new Float32Array(n);
    let i = 0;
    for (let row = 0; row < grid.rows; row++) {
      const dy = (row + 0.5) * grid.cellH - s.y;
      for (let col = 0; col < grid.cols; col++, i++) {
        const r = Math.hypot((col + 0.5) * grid.cellW - s.x, dy);
        kr[i] = wave.wavenumber * r;
        att[i] = wave.amplitude * attenuation(r, wave.falloff);
      }
    }
    return { kr, att };
  });
}

/** Fills `out` with the summed field at time t. `phases[i]` belongs to `tables[i]`. */
export function sampleField(
  tables: readonly SourceTable[],
  phases: readonly number[],
  t: number,
  omega: number,
  out: Float32Array,
): void {
  out.fill(0);
  tables.forEach(({ kr, att }, s) => {
    const shift = phases[s] - omega * t;
    for (let i = 0; i < out.length; i++)
      out[i] += att[i] * Math.sin(kr[i] + shift);
  });
}

const AMPLITUDE_NEG: Rgb[] = [
  [0, 0, 0],
  [18, 60, 190],
  [150, 210, 255],
];
const AMPLITUDE_POS: Rgb[] = [
  [0, 0, 0],
  [215, 85, 25],
  [255, 225, 150],
];
const INTENSITY: Rgb[] = [
  [0, 0, 0],
  [70, 20, 110],
  [215, 70, 70],
  [255, 200, 90],
  [255, 250, 225],
];

function ramp(stops: readonly Rgb[], t: number): Rgb {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [0, 1, 2].map((c) => Math.round(a[c] + (b[c] - a[c]) * f)) as Rgb;
}

/**
 * Colour for a normalised field value. Amplitude mode is diverging: troughs (−1)
 * blue, nodes (0) black, crests (+1) warm. Intensity mode maps v² onto a
 * black-to-white heat ramp. Values outside [−1, 1] are clamped.
 */
export function colorAt(v: number, mode: Mode): Rgb {
  const c = Math.min(1, Math.max(-1, Number.isFinite(v) ? v : 0));
  if (mode === "intensity") return ramp(INTENSITY, c * c);
  return ramp(c < 0 ? AMPLITUDE_NEG : AMPLITUDE_POS, Math.abs(c));
}

/** Lookup table of `size` colours (RGB triples) spanning normalised values −1..1. */
export function buildPalette(mode: Mode, size: number): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(size * 3);
  for (let i = 0; i < size; i++) {
    lut.set(colorAt((i / (size - 1)) * 2 - 1, mode), i * 3);
  }
  return lut;
}

/** Index into a `buildPalette` table for a normalised value. */
export function paletteIndex(v: number, size: number): number {
  const c = Math.min(1, Math.max(-1, v));
  return Math.round(((c + 1) / 2) * (size - 1));
}

/** Index of the nearest source within `radius` of (x, y), or −1. */
export function hitTest(
  sources: readonly Source[],
  x: number,
  y: number,
  radius: number,
): number {
  let best = -1;
  let bestD = radius;
  sources.forEach((s, i) => {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/**
 * A horizontal line of `count` sources centred on (cx, cy), phased so their
 * wavefronts add up in direction `steer` (radians from straight up, positive
 * to the right).
 */
export function phasedArray(
  count: number,
  cx: number,
  cy: number,
  spacing: number,
  steer: number,
  k: number,
): Source[] {
  return Array.from({ length: count }, (_, i) => {
    const offset = (i - (count - 1) / 2) * spacing;
    return { x: cx + offset, y: cy, phase: k * offset * Math.sin(steer) };
  });
}
