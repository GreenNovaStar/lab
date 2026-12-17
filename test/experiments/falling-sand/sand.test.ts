import { describe, expect, it } from "vitest";
import {
  EMPTY,
  FIRE,
  SAND,
  SMOKE,
  WALL,
  WATER,
  buildPalette,
  buildScene,
  clearGrid,
  count,
  createGrid,
  paint,
  paintLine,
  resizeGrid,
  setCell,
  settle,
  step,
  type Grid,
  type Material,
} from "../../../src/experiments/falling-sand/sand";

/** Small deterministic PRNG (mulberry32) so runs are repeatable. */
function rng(seed = 1): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const get = (g: Grid, x: number, y: number) => g.cells[y * g.width + x];

function columnHeights(g: Grid, material: Material, x0 = 0, x1 = g.width) {
  const out: number[] = [];
  for (let x = x0; x < x1; x++) {
    let n = 0;
    for (let y = 0; y < g.height; y++) if (get(g, x, y) === material) n++;
    out.push(n);
  }
  return out;
}

describe("sand", () => {
  it("falls to the floor", () => {
    const g = createGrid(5, 10);
    const r = rng();
    setCell(g, 2, 0, SAND, r);
    settle(g, r);
    expect(get(g, 2, 9)).toBe(SAND);
    expect(count(g, SAND)).toBe(1);
  });

  it("piles into a slope rather than a column", () => {
    const g = createGrid(41, 30);
    const r = rng(2);
    for (let i = 0; i < 200; i++) {
      setCell(g, 20, 0, SAND, r);
      step(g, r);
    }
    settle(g, r);
    const heights = columnHeights(g, SAND);
    expect(Math.max(...heights)).toBeLessThan(40);
    // Neighbouring columns differ by at most one grain: a 45° angle of repose.
    for (let x = 1; x < heights.length; x++)
      expect(Math.abs(heights[x] - heights[x - 1])).toBeLessThanOrEqual(1);
    expect(heights[20]).toBeGreaterThan(heights[5]);
  });

  it("sinks through water", () => {
    const g = createGrid(3, 10);
    const r = rng(3);
    for (let y = 4; y < 10; y++) setCell(g, 1, y, WATER, r);
    setCell(g, 0, 9, WALL, r);
    setCell(g, 2, 9, WALL, r);
    for (let y = 4; y < 9; y++) {
      setCell(g, 0, y, WALL, r);
      setCell(g, 2, y, WALL, r);
    }
    setCell(g, 1, 3, SAND, r);
    settle(g, r);
    expect(get(g, 1, 9)).toBe(SAND);
    expect(count(g, WATER)).toBe(6);
  });
});

describe("water", () => {
  it("levels out flat", () => {
    const g = createGrid(30, 20);
    const r = rng(4);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 6; x++) setCell(g, x, y, WATER, r);
    for (let s = 0; s < 400; s++) step(g, r);
    const heights = columnHeights(g, WATER);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  });
});

describe("walls", () => {
  it("stay put and hold material up", () => {
    const g = createGrid(10, 10);
    const r = rng(5);
    for (let x = 0; x < 10; x++) setCell(g, x, 5, WALL, r);
    paint(g, 5, 2, 2, SAND, r, 1);
    paint(g, 2, 1, 1, WATER, r, 1);
    const walls = g.cells.map((c) => (c === WALL ? 1 : 0));
    for (let s = 0; s < 100; s++) step(g, r);
    expect(g.cells.map((c) => (c === WALL ? 1 : 0))).toEqual(walls);
    for (let y = 6; y < 10; y++)
      for (let x = 0; x < 10; x++) expect(get(g, x, y)).toBe(EMPTY);
  });
});

describe("mass", () => {
  it("is conserved for sand, water and walls", () => {
    const g = createGrid(60, 40);
    const r = rng(6);
    buildScene(g, r);
    paint(g, 15, 5, 5, SAND, r, 0.7);
    paint(g, 45, 5, 5, WATER, r, 0.7);
    const before = [SAND, WATER, WALL].map((m) => count(g, m as Material));
    for (let s = 0; s < 300; s++) step(g, r);
    expect([SAND, WATER, WALL].map((m) => count(g, m as Material))).toEqual(
      before,
    );
  });
});

describe("brush", () => {
  it("stays in bounds at the edges", () => {
    const g = createGrid(8, 6);
    const r = rng(7);
    expect(() => paint(g, -3, -3, 6, WALL, r)).not.toThrow();
    expect(() => paint(g, 10, 10, 50, SAND, r, 1)).not.toThrow();
    expect(() => paintLine(g, -20, 3, 30, 3, 2, WATER, r)).not.toThrow();
    expect(g.cells.length).toBe(48);
    expect(
      count(g, EMPTY) + count(g, SAND) + count(g, WATER) + count(g, WALL),
    ).toBe(48);
  });

  it("paints a round footprint", () => {
    const g = createGrid(21, 21);
    const r = rng(8);
    const n = paint(g, 10, 10, 5, WALL, r);
    expect(n).toBeGreaterThan(70);
    expect(n).toBeLessThan(100);
    expect(get(g, 10, 10)).toBe(WALL);
    expect(get(g, 5, 5)).toBe(EMPTY);
  });

  it("only sprinkles loose material into empty cells, but erases anything", () => {
    const g = createGrid(9, 9);
    const r = rng(9);
    paint(g, 4, 4, 4, WALL, r);
    expect(paint(g, 4, 4, 4, SAND, r, 1)).toBe(0);
    paint(g, 4, 4, 4, EMPTY, r);
    expect(count(g, WALL)).toBe(0);
  });
});

describe("fire", () => {
  it("rises, turns to smoke and burns away", () => {
    const g = createGrid(10, 30);
    const r = rng(10);
    paint(g, 5, 27, 2, FIRE, r, 1);
    expect(count(g, FIRE)).toBeGreaterThan(0);
    settle(g, r, 2000);
    expect(count(g, FIRE)).toBe(0);
    expect(count(g, SMOKE)).toBe(0);
  });

  it("is quenched by water", () => {
    const g = createGrid(3, 3);
    const r = rng(11);
    setCell(g, 1, 1, FIRE, r);
    for (let x = 0; x < 3; x++) setCell(g, x, 2, WATER, r);
    step(g, r);
    expect(count(g, FIRE)).toBe(0);
  });
});

describe("grid helpers", () => {
  it("resizes anchored to the floor", () => {
    const g = createGrid(4, 4);
    const r = rng(12);
    setCell(g, 0, 3, SAND, r);
    const bigger = resizeGrid(g, 6, 8);
    expect(bigger.cells[7 * 6 + 1]).toBe(SAND);
    const smaller = resizeGrid(g, 2, 2);
    expect(smaller.width).toBe(2);
    expect(count(smaller, SAND)).toBe(0);
  });

  it("clears everything", () => {
    const g = createGrid(5, 5);
    const r = rng(13);
    buildScene(g, r);
    clearGrid(g);
    expect(count(g, EMPTY)).toBe(25);
  });

  it("varies colour per cell for sand", () => {
    const p = buildPalette();
    expect(p.length).toBe(6 * 256);
    expect(p[SAND * 256]).not.toBe(p[SAND * 256 + 255]);
    // Fully opaque.
    expect(p[WATER * 256 + 10] >>> 24).toBe(255);
  });
});
