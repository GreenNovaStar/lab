import { describe, expect, it } from "vitest";
import {
  B_MAX,
  PRESETS,
  RAMP,
  buildRamp,
  createGrid,
  gridSize,
  paint,
  paintLine,
  resample,
  seed,
  shade,
  step,
  type Grid,
} from "../../../src/experiments/reaction-diffusion/sim";

/** Deterministic random (mulberry32) so these tests are repeatable. */
function seeded(s: number) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const coral = PRESETS[0];
const sum = (arr: Float32Array) => arr.reduce((s, v) => s + v, 0);
const count = (arr: Float32Array, min: number) =>
  arr.reduce((n, v) => n + (v > min ? 1 : 0), 0);

describe("gridSize", () => {
  it("uses about one cell per cellPx on small areas", () => {
    expect(gridSize(300, 150, 3, 1e6)).toEqual({ cols: 100, rows: 50 });
  });

  it("grows cells to stay under the cap", () => {
    const { cols, rows } = gridSize(1920, 1080, 3, 50_000);
    expect(cols * rows).toBeLessThanOrEqual(50_000);
    expect(cols / rows).toBeCloseTo(1920 / 1080, 1);
  });

  it("never returns an empty grid", () => {
    expect(gridSize(1, 1, 4, 100)).toEqual({ cols: 1, rows: 1 });
  });
});

describe("step", () => {
  it("keeps the uniform rest state unchanged", () => {
    const g = createGrid(16, 12);
    for (const p of PRESETS) step(g, p, 50);
    expect(g.a.every((v) => v === 1)).toBe(true);
    expect(g.b.every((v) => v === 0)).toBe(true);
  });

  it("spreads B outward from a seed", () => {
    const g = createGrid(64, 64);
    paint(g, 32, 32, 3);
    const before = count(g.b, 0.05);
    step(g, coral, 400);
    expect(count(g.b, 0.05)).toBeGreaterThan(before * 2);
    // Far corner was untouched at first and is still quiet this early.
    expect(g.b[0]).toBeLessThan(1e-3);
  });

  it("keeps every value within [0, 1]", () => {
    for (const p of PRESETS) {
      const g = createGrid(48, 40);
      seed(g, seeded(7));
      step(g, p, 300);
      for (const arr of [g.a, g.b])
        expect(arr.every((v) => v >= 0 && v <= 1 && Number.isFinite(v))).toBe(
          true,
        );
    }
  });

  it("wraps across edges, so a seed on one edge reaches the opposite one", () => {
    const g = createGrid(40, 40);
    paint(g, 0, 20, 3);
    expect(g.b[20 * 40 + 39]).toBeGreaterThan(0);
    step(g, coral, 200);
    expect(g.b[20 * 40 + 36]).toBeGreaterThan(0.01);
  });

  it("treats every cell alike, so a centred pattern stays symmetric", () => {
    const g = createGrid(33, 33);
    paint(g, 16, 16, 4);
    step(g, coral, 150);
    const at = (gr: Grid, x: number, y: number) => gr.b[y * 33 + x];
    expect(at(g, 10, 16)).toBeCloseTo(at(g, 22, 16), 5);
    expect(at(g, 16, 10)).toBeCloseTo(at(g, 16, 22), 5);
  });
});

describe("paint", () => {
  it("adds B in a disc and lowers A there", () => {
    const g = createGrid(20, 20);
    paint(g, 10, 10, 2);
    expect(g.b[10 * 20 + 10]).toBeGreaterThan(0.5);
    expect(g.a[10 * 20 + 10]).toBeLessThan(1);
    expect(g.b[10 * 20 + 15]).toBe(0);
  });

  it("wraps negative coordinates", () => {
    const g = createGrid(10, 10);
    paint(g, -1, -1, 0.5);
    expect(g.b[9 * 10 + 9]).toBeGreaterThan(0);
  });

  it("paintLine leaves a continuous stroke", () => {
    const g = createGrid(60, 10);
    paintLine(g, 5, 5, 55, 5, 2);
    for (let x = 5; x <= 55; x++) expect(g.b[5 * 60 + x]).toBeGreaterThan(0);
  });
});

describe("seed", () => {
  it("resets the grid and drops a few blobs", () => {
    const g = createGrid(100, 80);
    g.b.fill(0.3);
    seed(g, seeded(1));
    const covered = count(g.b, 0.5);
    expect(covered).toBeGreaterThan(0);
    expect(covered).toBeLessThan(g.b.length * 0.2);
    expect(sum(g.b)).toBeLessThan(g.b.length * 0.3 * 0.5);
  });
});

describe("resample", () => {
  it("keeps the pattern when the grid changes size", () => {
    const g = createGrid(10, 10);
    paint(g, 2, 2, 0.5);
    const big = resample(g, 20, 20);
    expect(big.cols).toBe(20);
    expect(big.b[4 * 20 + 4]).toBeGreaterThan(0.5);
    expect(big.b[15 * 20 + 15]).toBe(0);
  });
});

describe("colour ramp", () => {
  it("runs from the first stop to the last", () => {
    const lut = buildRamp(RAMP);
    expect([...lut.slice(0, 3)]).toEqual([...RAMP[0]]);
    expect([...lut.slice(255 * 3)]).toEqual([...RAMP[RAMP.length - 1]]);
  });

  it("shades empty cells dark and saturated B bright, fully opaque", () => {
    const g = createGrid(2, 1);
    g.b[1] = B_MAX;
    const data = new Uint8ClampedArray(2 * 4);
    shade(g, buildRamp(RAMP), data);
    expect([...data.slice(0, 4)]).toEqual([...RAMP[0], 255]);
    expect([...data.slice(4)]).toEqual([...RAMP[RAMP.length - 1], 255]);
  });
});
