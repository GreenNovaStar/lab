/**
 * A coarse grid of direction vectors painted by dragging. Particles blend this
 * with the generated field, so strokes steer the current where they were drawn.
 */
export class BrushField {
  private cols = 0;
  private rows = 0;
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);

  private readonly cell: number;
  private readonly radius: number;

  constructor(cell: number, radius: number) {
    this.cell = cell;
    this.radius = radius;
  }

  resize(width: number, height: number): void {
    this.cols = Math.max(1, Math.ceil(width / this.cell) + 1);
    this.rows = Math.max(1, Math.ceil(height / this.cell) + 1);
    this.vx = new Float32Array(this.cols * this.rows);
    this.vy = new Float32Array(this.cols * this.rows);
  }

  clear(): void {
    this.vx.fill(0);
    this.vy.fill(0);
  }

  /** Paint the drag from (x0, y0) to (x1, y1), stamping along it so fast drags leave no gaps. */
  stroke(x0: number, y0: number, x1: number, y1: number): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) return;
    const ux = dx / len;
    const uy = dy / len;
    const stamps = Math.max(1, Math.ceil(len / (this.cell / 2)));
    for (let i = 1; i <= stamps; i++) {
      this.stamp(x0 + (dx * i) / stamps, y0 + (dy * i) / stamps, ux, uy);
    }
  }

  private stamp(x: number, y: number, ux: number, uy: number): void {
    const { cell, radius, cols, rows } = this;
    const c0 = Math.max(0, Math.floor((x - radius) / cell));
    const c1 = Math.min(cols - 1, Math.ceil((x + radius) / cell));
    const r0 = Math.max(0, Math.floor((y - radius) / cell));
    const r1 = Math.min(rows - 1, Math.ceil((y + radius) / cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const dist = Math.hypot(c * cell - x, r * cell - y);
        if (dist >= radius) continue;
        const w = (1 - dist / radius) ** 2 * 0.5;
        const i = r * cols + c;
        let nx = this.vx[i] + (ux - this.vx[i]) * w;
        let ny = this.vy[i] + (uy - this.vy[i]) * w;
        // Cap at unit length so repeated strokes steer without overpowering everything.
        const mag = Math.hypot(nx, ny);
        if (mag > 1) {
          nx /= mag;
          ny /= mag;
        }
        this.vx[i] = nx;
        this.vy[i] = ny;
      }
    }
  }

  /** Bilinearly interpolated brush vector at (x, y); [0, 0] where nothing was drawn. */
  sample(x: number, y: number): [number, number] {
    const { cell, cols, rows } = this;
    const fx = Math.min(Math.max(x / cell, 0), cols - 1);
    const fy = Math.min(Math.max(y / cell, 0), rows - 1);
    const c = Math.min(Math.floor(fx), cols - 2);
    const r = Math.min(Math.floor(fy), rows - 2);
    if (c < 0 || r < 0) return [this.vx[0] ?? 0, this.vy[0] ?? 0];
    const tx = fx - c;
    const ty = fy - r;
    const i = r * cols + c;
    const lerp2 = (a: Float32Array) =>
      (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) +
      (a[i + cols] * (1 - tx) + a[i + cols + 1] * tx) * ty;
    return [lerp2(this.vx), lerp2(this.vy)];
  }
}
