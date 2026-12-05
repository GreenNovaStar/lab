/** Distance (px) at which a path's influence stops being dominated by its nearest segment. */
const SOFTEN = 30;
/** How strongly particles are pulled toward the path, relative to flowing along it. */
const PULL = 0.6;
/** Distance (px) over which the pull ramps up; closer than this, particles mostly flow along. */
const PULL_RANGE = 160;
/** Distance (px) over which the glow near the path falls off. */
const GLOW_RANGE = 45;
/** Time constant (s) for easing toward a new path; ~95% of the way after 3× this. */
const EASE_S = 1.6;
/** Minimum pointer travel (px) between recorded path points. */
const MIN_STEP = 6;

export interface FieldSample {
  /** Drawn-flow vector; length ≤ 1, 0 where nothing is drawn yet. */
  x: number;
  y: number;
  /** 0–1 closeness to the drawn path, for brightening particles on it. */
  glow: number;
}

/**
 * A flow field defined by a drawn path. Every point flows along the nearest
 * part of the path, with a pull toward it, so the whole field takes the shape
 * of what was drawn: a line becomes a stream, a spiral becomes a vortex.
 *
 * Drawing happens in two stages: a draft is built while dragging and has no
 * effect, then `commit()` makes it the destination and the field eases toward it.
 */
export class PathField {
  private readonly cell: number;
  private cols = 0;
  private rows = 0;
  private points: number[] = [];
  private draft: number[] = [];
  private eased = 1;
  private dirty = false;
  // Target field (from the current path) and the eased field particles actually follow.
  private tx = new Float32Array(0);
  private ty = new Float32Array(0);
  private tg = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private vg = new Float32Array(0);

  constructor(cell: number) {
    this.cell = cell;
  }

  get hasPath(): boolean {
    return this.points.length >= 4;
  }

  /** The committed destination path as flat [x0, y0, x1, y1, ...]. */
  get pathPoints(): readonly number[] {
    return this.points;
  }

  /** The path being drawn but not yet committed, flat [x0, y0, ...]. */
  get draftPoints(): readonly number[] {
    return this.draft;
  }

  /** 0 right after a commit or clear, approaching 1 as the field settles. */
  get progress(): number {
    return this.eased;
  }

  resize(width: number, height: number): void {
    this.cols = Math.max(2, Math.ceil(width / this.cell) + 1);
    this.rows = Math.max(2, Math.ceil(height / this.cell) + 1);
    const n = this.cols * this.rows;
    for (const key of ["tx", "ty", "tg", "vx", "vy", "vg"] as const) {
      this[key] = new Float32Array(n);
    }
    this.dirty = true;
  }

  /** Start drafting a new path. The live field is unaffected until `commit()`. */
  begin(x: number, y: number): void {
    this.draft = [x, y];
  }

  extend(x: number, y: number): void {
    const n = this.draft.length;
    if (n === 0) return this.begin(x, y);
    const lx = this.draft[n - 2];
    const ly = this.draft[n - 1];
    if (Math.hypot(x - lx, y - ly) < MIN_STEP) return;
    this.draft.push(x, y);
  }

  /** Make the draft the new destination; the field starts easing toward it. */
  commit(): void {
    const draft = this.draft;
    this.draft = [];
    if (draft.length < 4) return;
    this.points = draft;
    this.retarget();
  }

  /** Throw away the draft, keeping the current destination. */
  cancel(): void {
    this.draft = [];
  }

  /** Forget everything; the field eases back to nothing. */
  clear(): void {
    this.draft = [];
    this.points = [];
    this.retarget();
  }

  private retarget(): void {
    this.dirty = true;
    this.eased = 0;
  }

  /** Recompute the target if the path changed, and ease the live field toward it. */
  update(dt: number): void {
    if (this.dirty) this.rebuild();
    const k = 1 - Math.exp(-dt / EASE_S);
    if (k <= 0) return;
    this.eased += (1 - this.eased) * k;
    const { tx, ty, tg, vx, vy, vg } = this;
    for (let i = 0; i < vx.length; i++) {
      vx[i] += (tx[i] - vx[i]) * k;
      vy[i] += (ty[i] - vy[i]) * k;
      vg[i] += (tg[i] - vg[i]) * k;
    }
  }

  sample(x: number, y: number): FieldSample {
    const { cell, cols, rows } = this;
    const fx = Math.min(Math.max(x / cell, 0), cols - 1.001);
    const fy = Math.min(Math.max(y / cell, 0), rows - 1.001);
    const c = Math.floor(fx);
    const r = Math.floor(fy);
    const ax = fx - c;
    const ay = fy - r;
    const i = r * cols + c;
    const lerp = (a: Float32Array) =>
      (a[i] * (1 - ax) + a[i + 1] * ax) * (1 - ay) +
      (a[i + cols] * (1 - ax) + a[i + cols + 1] * ax) * ay;
    return { x: lerp(this.vx), y: lerp(this.vy), glow: lerp(this.vg) };
  }

  /** A random point on the path (with a little jitter), or null if there's no path. */
  randomPoint(random: () => number = Math.random): [number, number] | null {
    const segments = this.points.length / 2 - 1;
    if (segments < 1) return null;
    const s = Math.floor(random() * segments) * 2;
    const t = random();
    const p = this.points;
    return [
      p[s] + (p[s + 2] - p[s]) * t + (random() - 0.5) * 16,
      p[s + 1] + (p[s + 3] - p[s + 1]) * t + (random() - 0.5) * 16,
    ];
  }

  private rebuild(): void {
    this.dirty = false;
    const { cell, cols, rows, points, tx, ty, tg } = this;
    const segs: number[] = []; // ax, ay, ux, uy, len per segment
    for (let i = 0; i + 3 < points.length; i += 2) {
      const dx = points[i + 2] - points[i];
      const dy = points[i + 3] - points[i + 1];
      const len = Math.hypot(dx, dy);
      if (len > 0) segs.push(points[i], points[i + 1], dx / len, dy / len, len);
    }
    if (segs.length === 0) {
      tx.fill(0);
      ty.fill(0);
      tg.fill(0);
      return;
    }

    const soft2 = SOFTEN * SOFTEN;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = c * cell;
        const py = r * cell;
        let sx = 0;
        let sy = 0;
        let best = Infinity;
        let qx = px;
        let qy = py;
        for (let s = 0; s < segs.length; s += 5) {
          const ax = segs[s];
          const ay = segs[s + 1];
          const ux = segs[s + 2];
          const uy = segs[s + 3];
          const along = Math.min(
            Math.max((px - ax) * ux + (py - ay) * uy, 0),
            segs[s + 4],
          );
          const cx = ax + ux * along;
          const cy = ay + uy * along;
          const d2 = (px - cx) ** 2 + (py - cy) ** 2;
          // Steep falloff: nearby segments dominate, but direction still blends smoothly.
          const w = 1 / (d2 + soft2) ** 2;
          sx += ux * w;
          sy += uy * w;
          if (d2 < best) {
            best = d2;
            qx = cx;
            qy = cy;
          }
        }
        const sl = Math.hypot(sx, sy) || 1;
        let fx = sx / sl;
        let fy = sy / sl;
        const d = Math.sqrt(best);
        if (d > 0.5) {
          const pull = PULL * Math.min(d / PULL_RANGE, 1);
          fx += ((qx - px) / d) * pull;
          fy += ((qy - py) / d) * pull;
        }
        const fl = Math.hypot(fx, fy) || 1;
        const i = r * cols + c;
        tx[i] = fx / fl;
        ty[i] = fy / fl;
        tg[i] = Math.exp(-d / GLOW_RANGE);
      }
    }
  }
}
