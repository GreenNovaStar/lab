/** Gray-Scott reaction-diffusion on a wrapping (toroidal) grid. */

export interface Preset {
  name: string;
  feed: number;
  kill: number;
}

/** Feed/kill pairs from the well-known regions of the Gray-Scott parameter map. */
export const PRESETS: readonly Preset[] = [
  { name: "Coral", feed: 0.0545, kill: 0.062 },
  { name: "Mitosis", feed: 0.0367, kill: 0.0649 },
  { name: "Fingerprint", feed: 0.037, kill: 0.06 },
  { name: "Maze", feed: 0.029, kill: 0.057 },
  { name: "Worms", feed: 0.078, kill: 0.061 },
];

/** Diffusion rates; A spreads twice as fast as B, the classic choice. */
export const DIFFUSE_A = 1;
export const DIFFUSE_B = 0.5;

export interface Grid {
  cols: number;
  rows: number;
  /** Current concentrations, row-major. */
  a: Float32Array;
  b: Float32Array;
  /** Scratch buffers for the next step; swapped with `a`/`b` after each step. */
  na: Float32Array;
  nb: Float32Array;
}

/** A grid at the stable rest state: all A, no B. */
export function createGrid(cols: number, rows: number): Grid {
  const n = cols * rows;
  const a = new Float32Array(n).fill(1);
  return {
    cols,
    rows,
    a,
    b: new Float32Array(n),
    na: new Float32Array(n),
    nb: new Float32Array(n),
  };
}

/**
 * Grid dimensions for a `width`×`height` CSS-pixel area: about one cell per
 * `cellPx`, but with cells grown as needed to stay under `maxCells`.
 */
export function gridSize(
  width: number,
  height: number,
  cellPx: number,
  maxCells: number,
): { cols: number; rows: number } {
  const cell = Math.max(cellPx, Math.sqrt((width * height) / maxCells));
  return {
    cols: Math.max(1, Math.floor(width / cell)),
    rows: Math.max(1, Math.floor(height / cell)),
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Advances the simulation `iterations` steps (dt = 1) with a 9-point Laplacian.
 * Edges wrap, so patterns flow seamlessly off one side and onto the other.
 */
export function step(g: Grid, preset: Preset, iterations = 1): void {
  const { cols, rows } = g;
  const { feed, kill } = preset;
  const decay = feed + kill;
  for (let it = 0; it < iterations; it++) {
    const { a, b, na, nb } = g;
    for (let y = 0; y < rows; y++) {
      const mid = y * cols;
      const up = (y === 0 ? rows - 1 : y - 1) * cols;
      const down = (y === rows - 1 ? 0 : y + 1) * cols;
      for (let x = 0; x < cols; x++) {
        const l = x === 0 ? cols - 1 : x - 1;
        const r = x === cols - 1 ? 0 : x + 1;
        const i = mid + x;
        const av = a[i];
        const bv = b[i];
        const lapA =
          0.2 * (a[mid + l] + a[mid + r] + a[up + x] + a[down + x]) +
          0.05 * (a[up + l] + a[up + r] + a[down + l] + a[down + r]) -
          av;
        const lapB =
          0.2 * (b[mid + l] + b[mid + r] + b[up + x] + b[down + x]) +
          0.05 * (b[up + l] + b[up + r] + b[down + l] + b[down + r]) -
          bv;
        const abb = av * bv * bv;
        na[i] = clamp01(av + DIFFUSE_A * lapA - abb + feed * (1 - av));
        nb[i] = clamp01(bv + DIFFUSE_B * lapB + abb - decay * bv);
      }
    }
    g.a = na;
    g.b = nb;
    g.na = a;
    g.nb = b;
  }
}

/** Drops chemical B in a disc around cell (`cx`, `cy`), wrapping at the edges. */
export function paint(g: Grid, cx: number, cy: number, radius: number): void {
  const { cols, rows, a, b } = g;
  const r = Math.max(0.5, radius);
  const r2 = r * r;
  const span = Math.ceil(r);
  const ox = Math.round(cx);
  const oy = Math.round(cy);
  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const x = (((ox + dx) % cols) + cols) % cols;
      const y = (((oy + dy) % rows) + rows) % rows;
      const i = y * cols + x;
      b[i] = Math.max(b[i], 0.9);
      a[i] = Math.min(a[i], 0.4);
    }
  }
}

/** Paints discs along a segment so fast drags leave a continuous stroke. */
export function paintLine(
  g: Grid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
): void {
  const steps = Math.max(
    1,
    Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (radius * 0.5)),
  );
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    paint(g, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius);
  }
}

/** Resets to the rest state and drops a few random blobs of B to grow from. */
export function seed(g: Grid, random: () => number): void {
  g.a.fill(1);
  g.b.fill(0);
  const cells = g.cols * g.rows;
  const count = Math.min(24, Math.max(4, Math.round(cells / 2500)));
  const base = Math.max(2, Math.min(g.cols, g.rows) * 0.03);
  for (let n = 0; n < count; n++) {
    paint(
      g,
      random() * g.cols,
      random() * g.rows,
      base * (0.6 + random() * 0.8),
    );
  }
}

/** Nearest-neighbour copy of `old` into a new grid of a different size. */
export function resample(old: Grid, cols: number, rows: number): Grid {
  const g = createGrid(cols, rows);
  for (let y = 0; y < rows; y++) {
    const sy = Math.min(old.rows - 1, Math.floor((y / rows) * old.rows));
    for (let x = 0; x < cols; x++) {
      const sx = Math.min(old.cols - 1, Math.floor((x / cols) * old.cols));
      g.a[y * cols + x] = old.a[sy * old.cols + sx];
      g.b[y * cols + x] = old.b[sy * old.cols + sx];
    }
  }
  return g;
}

export type Rgb = readonly [number, number, number];

/** Deep sea → teal → coral → cream, indexed by how much B is present. */
export const RAMP: readonly Rgb[] = [
  [6, 10, 24],
  [12, 54, 74],
  [32, 128, 128],
  [232, 98, 74],
  [252, 196, 120],
  [255, 244, 222],
];

/** B rarely tops this in a settled pattern, so it maps to the top of the ramp. */
export const B_MAX = 0.42;

/** A 256-entry RGB lookup table (flat, 3 bytes per entry) spanning `stops` evenly. */
export function buildRamp(stops: readonly Rgb[]): Uint8Array {
  const lut = new Uint8Array(256 * 3);
  const segments = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * segments;
    const s = Math.min(segments - 1, Math.floor(t));
    const f = t - s;
    for (let c = 0; c < 3; c++) {
      lut[i * 3 + c] = Math.round(
        stops[s][c] + (stops[s + 1][c] - stops[s][c]) * f,
      );
    }
  }
  return lut;
}

/** Writes the grid's colours into RGBA pixel data of the same dimensions. */
export function shade(g: Grid, lut: Uint8Array, data: Uint8ClampedArray): void {
  const { b } = g;
  const scale = 255 / B_MAX;
  for (let i = 0, p = 0; i < b.length; i++, p += 4) {
    const v = Math.min(255, Math.round(b[i] * scale)) * 3;
    data[p] = lut[v];
    data[p + 1] = lut[v + 1];
    data[p + 2] = lut[v + 2];
    data[p + 3] = 255;
  }
}
