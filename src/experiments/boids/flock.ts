/** Pure flocking simulation: no DOM, no canvas, randomness injected. */

export type Random = () => number;

export interface Boid {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0 = far, 1 = near; only affects drawing. */
  depth: number;
}

export interface Hawk {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

export interface FlockParams {
  /** Radius within which boids align and cohere; also the grid cell size. */
  perception: number;
  /** Boids closer than this push each other apart. */
  separation: number;
  minSpeed: number;
  maxSpeed: number;
  /** Cap on steering acceleration (px/s²), which is what makes turns smooth. */
  maxForce: number;
  weights: { separation: number; alignment: number; cohesion: number };
  /** Boids start turning back this far from an edge. */
  margin: number;
  pointerRadius: number;
  fleeRadius: number;
  hawkSpeed: number;
  /** Seconds a hawk hunts before it leaves. */
  hawkLife: number;
  /** Seconds a leaving hawk takes to fade out. */
  hawkFade: number;
}

export const DEFAULT_PARAMS: FlockParams = {
  perception: 42,
  separation: 16,
  minSpeed: 55,
  maxSpeed: 150,
  maxForce: 260,
  weights: { separation: 1.8, alignment: 1, cohesion: 0.75 },
  margin: 50,
  pointerRadius: 110,
  fleeRadius: 170,
  hawkSpeed: 185,
  hawkLife: 10,
  hawkFade: 2,
};

export const MAX_HAWKS = 3;

/** Small seeded PRNG (mulberry32) so stills and tests are reproducible. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Uniform grid over the canvas, stored as per-cell linked lists of indices so a
 * rebuild allocates nothing once the arrays are big enough.
 */
export class SpatialGrid {
  cols = 1;
  rows = 1;
  private head = new Int32Array(1);
  private next = new Int32Array(0);

  readonly cell: number;

  constructor(cell: number) {
    this.cell = cell;
  }

  private cellOf(v: number, n: number) {
    return Math.min(n - 1, Math.max(0, Math.floor(v / this.cell)));
  }

  rebuild(points: readonly { x: number; y: number }[], w: number, h: number) {
    this.cols = Math.max(1, Math.ceil(w / this.cell));
    this.rows = Math.max(1, Math.ceil(h / this.cell));
    const cells = this.cols * this.rows;
    if (this.head.length < cells) this.head = new Int32Array(cells);
    this.head.fill(-1, 0, cells);
    if (this.next.length < points.length)
      this.next = new Int32Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const c =
        this.cellOf(points[i].y, this.rows) * this.cols +
        this.cellOf(points[i].x, this.cols);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
  }

  /** Indices of points within `r` of (x, y), written into `out` (which is cleared). */
  query(
    points: readonly { x: number; y: number }[],
    x: number,
    y: number,
    r: number,
    out: number[],
  ): number[] {
    out.length = 0;
    const c0 = this.cellOf(x - r, this.cols);
    const c1 = this.cellOf(x + r, this.cols);
    const r0 = this.cellOf(y - r, this.rows);
    const r1 = this.cellOf(y + r, this.rows);
    const r2 = r * r;
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        for (
          let i = this.head[row * this.cols + col];
          i >= 0;
          i = this.next[i]
        ) {
          const dx = points[i].x - x;
          const dy = points[i].y - y;
          if (dx * dx + dy * dy <= r2) out.push(i);
        }
      }
    }
    return out;
  }
}

export function createFlock(
  count: number,
  w: number,
  h: number,
  random: Random,
  params: FlockParams = DEFAULT_PARAMS,
): Boid[] {
  return Array.from({ length: count }, () => {
    const a = random() * Math.PI * 2;
    const s = params.minSpeed + random() * (params.maxSpeed - params.minSpeed);
    return {
      x: random() * w,
      y: random() * h,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      depth: random(),
    };
  });
}

/** Rescale a vector to `len`; zero vectors stay zero. */
function setLength(x: number, y: number, len: number): [number, number] {
  const m = Math.hypot(x, y);
  return m > 1e-9 ? [(x / m) * len, (y / m) * len] : [0, 0];
}

function limit(x: number, y: number, max: number): [number, number] {
  const m = Math.hypot(x, y);
  return m > max ? [(x / m) * max, (y / m) * max] : [x, y];
}

/** Keep speed within [min, max] without changing heading. */
export function clampSpeed(
  vx: number,
  vy: number,
  min: number,
  max: number,
): [number, number] {
  const s = Math.hypot(vx, vy);
  if (s < 1e-9) return [min, 0];
  if (s > max) return [(vx / s) * max, (vy / s) * max];
  if (s < min) return [(vx / s) * min, (vy / s) * min];
  return [vx, vy];
}

/** Hawks still hunting (not yet leaving). */
export const isHunting = (hawk: Hawk, params: FlockParams = DEFAULT_PARAMS) =>
  hawk.age < params.hawkLife;

/** Opacity of a hawk: full while hunting, fading to 0 as it leaves. */
export function hawkAlpha(hawk: Hawk, params: FlockParams = DEFAULT_PARAMS) {
  const leaving = hawk.age - params.hawkLife;
  return leaving <= 0 ? 1 : Math.max(0, 1 - leaving / params.hawkFade);
}

/** Add a hawk at (x, y); the oldest one is dropped past MAX_HAWKS. */
export function addHawk(
  hawks: Hawk[],
  x: number,
  y: number,
  random: Random,
  params: FlockParams = DEFAULT_PARAMS,
): Hawk[] {
  const a = random() * Math.PI * 2;
  const next = [
    ...hawks,
    {
      x,
      y,
      vx: Math.cos(a) * params.hawkSpeed * 0.5,
      vy: Math.sin(a) * params.hawkSpeed * 0.5,
      age: 0,
    },
  ];
  return next.slice(-MAX_HAWKS);
}

/** Index of the boid nearest (x, y), or -1 for an empty flock. */
export function nearestBoid(boids: readonly Boid[], x: number, y: number) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < boids.length; i++) {
    const d = (boids[i].x - x) ** 2 + (boids[i].y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export interface StepInput {
  boids: Boid[];
  hawks: Hawk[];
  width: number;
  height: number;
  dt: number;
  /** Cursor position, or null when it's not over the canvas. */
  pointer: { x: number; y: number } | null;
  grid: SpatialGrid;
  params?: FlockParams;
}

const neighbours: number[] = [];

/**
 * Advance boids and hawks by `dt` seconds in place. Returns the hawks still
 * alive (faded-out ones are dropped).
 */
export function step(input: StepInput): Hawk[] {
  const { boids, width: w, height: h, dt, pointer, grid } = input;
  const p = input.params ?? DEFAULT_PARAMS;
  if (dt <= 0) return input.hawks;
  grid.rebuild(boids, w, h);

  // Compute every acceleration first so the update order doesn't bias the flock.
  const ax = new Float32Array(boids.length);
  const ay = new Float32Array(boids.length);
  const sep2 = p.separation * p.separation;

  for (let i = 0; i < boids.length; i++) {
    const b = boids[i];
    grid.query(boids, b.x, b.y, p.perception, neighbours);
    let n = 0;
    let avx = 0;
    let avy = 0;
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    for (const j of neighbours) {
      if (j === i) continue;
      const o = boids[j];
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const d2 = dx * dx + dy * dy;
      n++;
      avx += o.vx;
      avy += o.vy;
      cx += o.x;
      cy += o.y;
      if (d2 < sep2) {
        // Inverse-distance weighting: the closer, the harder the shove.
        const d2s = Math.max(d2, 0.01);
        sx += dx / d2s;
        sy += dy / d2s;
      }
    }

    let fx = 0;
    let fy = 0;
    if (n > 0) {
      // Reynolds steering: desired velocity minus current, each capped at maxForce.
      let [dx, dy] = setLength(avx, avy, p.maxSpeed);
      let [lx, ly] = limit(dx - b.vx, dy - b.vy, p.maxForce);
      fx += lx * p.weights.alignment;
      fy += ly * p.weights.alignment;

      [dx, dy] = setLength(cx / n - b.x, cy / n - b.y, p.maxSpeed);
      [lx, ly] = limit(dx - b.vx, dy - b.vy, p.maxForce);
      fx += lx * p.weights.cohesion;
      fy += ly * p.weights.cohesion;

      if (sx || sy) {
        [dx, dy] = setLength(sx, sy, p.maxSpeed);
        [lx, ly] = limit(dx - b.vx, dy - b.vy, p.maxForce);
        fx += lx * p.weights.separation;
        fy += ly * p.weights.separation;
      }
    }
    [fx, fy] = limit(fx, fy, p.maxForce);

    // Soft walls: push back in proportion to how deep into the margin a boid is.
    const m = p.margin;
    const wall = p.maxForce * 2.5;
    if (b.x < m) fx += wall * (1 - b.x / m);
    else if (b.x > w - m) fx -= wall * (1 - (w - b.x) / m);
    if (b.y < m) fy += wall * (1 - b.y / m);
    else if (b.y > h - m) fy -= wall * (1 - (h - b.y) / m);

    // Threats override flocking, so they sit outside the maxForce cap.
    if (pointer) {
      const dx = b.x - pointer.x;
      const dy = b.y - pointer.y;
      const d = Math.hypot(dx, dy);
      if (d < p.pointerRadius && d > 1e-6) {
        const k = (1 - d / p.pointerRadius) * p.maxForce * 4;
        fx += (dx / d) * k;
        fy += (dy / d) * k;
      }
    }
    for (const hk of input.hawks) {
      const dx = b.x - hk.x;
      const dy = b.y - hk.y;
      const d = Math.hypot(dx, dy);
      if (d < p.fleeRadius && d > 1e-6) {
        const k = (1 - d / p.fleeRadius) * p.maxForce * 6 * hawkAlpha(hk, p);
        fx += (dx / d) * k;
        fy += (dy / d) * k;
      }
    }
    ax[i] = fx;
    ay[i] = fy;
  }

  for (let i = 0; i < boids.length; i++) {
    const b = boids[i];
    // Fleeing boids get a burst of extra speed.
    const boost = Math.hypot(ax[i], ay[i]) > p.maxForce * 1.5 ? 1.35 : 1;
    [b.vx, b.vy] = clampSpeed(
      b.vx + ax[i] * dt,
      b.vy + ay[i] * dt,
      p.minSpeed,
      p.maxSpeed * boost,
    );
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Hard stop in case a threat drove a boid past the soft wall.
    if (b.x < 0) [b.x, b.vx] = [0, Math.abs(b.vx)];
    else if (b.x > w) [b.x, b.vx] = [w, -Math.abs(b.vx)];
    if (b.y < 0) [b.y, b.vy] = [0, Math.abs(b.vy)];
    else if (b.y > h) [b.y, b.vy] = [h, -Math.abs(b.vy)];
  }

  return input.hawks.filter((hk) => {
    hk.age += dt;
    if (hawkAlpha(hk, p) <= 0) return false;
    let fx = 0;
    let fy = 0;
    if (isHunting(hk, p)) {
      const t = nearestBoid(boids, hk.x, hk.y);
      if (t >= 0) {
        const [dx, dy] = setLength(
          boids[t].x - hk.x,
          boids[t].y - hk.y,
          p.hawkSpeed,
        );
        [fx, fy] = limit(dx - hk.vx, dy - hk.vy, p.maxForce * 1.2);
      }
    } else {
      // Leaving: keep heading and speed up and away.
      [fx, fy] = setLength(hk.vx, hk.vy, p.maxForce);
    }
    [hk.vx, hk.vy] = clampSpeed(
      hk.vx + fx * dt,
      hk.vy + fy * dt,
      p.hawkSpeed * 0.3,
      isHunting(hk, p) ? p.hawkSpeed : p.hawkSpeed * 1.6,
    );
    hk.x += hk.vx * dt;
    hk.y += hk.vy * dt;
    return true;
  });
}

/** How many boids suit a canvas of this size. */
export function boidCount(w: number, h: number, preview: boolean): number {
  return preview
    ? Math.min(120, Math.round((w * h) / 900))
    : Math.min(600, Math.round((w * h) / 2000));
}
