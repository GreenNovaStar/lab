import { describe, expect, it } from "vitest";
import {
  buildPalette,
  colorAt,
  fieldAt,
  gridFor,
  hitTest,
  paletteIndex,
  phasedArray,
  precompute,
  sampleField,
  wavenumber,
  type Source,
  type Wave,
} from "../../../src/experiments/wave-interference/field";

const LAMBDA = 20;
const wave: Wave = {
  amplitude: 1,
  wavenumber: wavenumber(LAMBDA),
  omega: 3,
  falloff: 1e9,
};

const pair: Source[] = [
  { x: -50, y: 0, phase: 0 },
  { x: 50, y: 0, phase: 0 },
];

/** Peak |field| at a point over one full period. */
function peak(sources: Source[], x: number, y: number, w = wave): number {
  let max = 0;
  const period = (2 * Math.PI) / w.omega;
  for (let i = 0; i < 64; i++) {
    max = Math.max(max, Math.abs(fieldAt(sources, x, y, (i / 64) * period, w)));
  }
  return max;
}

describe("superposition", () => {
  it("is constructive on the perpendicular bisector of in-phase sources", () => {
    for (const y of [30, 137, 400]) expect(peak(pair, 0, y)).toBeCloseTo(2, 2);
  });

  it("cancels where the path difference is half a wavelength", () => {
    // On the axis between the sources, moving λ/4 off-centre makes the path difference λ/2.
    expect(peak(pair, LAMBDA / 4, 0)).toBeLessThan(1e-6);
    expect(peak(pair, -LAMBDA / 4, 0)).toBeLessThan(1e-6);
  });

  it("turns constructive into destructive when one source is π out of phase", () => {
    const anti = [pair[0], { ...pair[1], phase: Math.PI }];
    expect(peak(anti, 0, 100)).toBeLessThan(1e-6);
  });

  it("decays with distance through the falloff term", () => {
    const decaying = { ...wave, falloff: 50 };
    const one = [{ x: 0, y: 0, phase: 0 }];
    expect(peak(one, 0, 400, decaying)).toBeLessThan(
      peak(one, 0, 40, decaying),
    );
  });
});

describe("grid sampling", () => {
  it("uses about one sample per step and respects the cap", () => {
    expect(gridFor(400, 200, 4, 1e6)).toMatchObject({ cols: 100, rows: 50 });
    const big = gridFor(4000, 2000, 4, 10_000);
    expect(big.cols * big.rows).toBeLessThanOrEqual(10_000);
    expect(big.cellW * big.cols).toBeCloseTo(4000);
  });

  it("matches the analytic field at each sample centre", () => {
    const grid = gridFor(100, 60, 10, 1e6);
    const sources: Source[] = [
      { x: 20, y: 30, phase: 0.4 },
      { x: 70, y: 10, phase: 0 },
    ];
    const out = new Float32Array(grid.cols * grid.rows);
    const t = 0.37;
    sampleField(
      precompute(sources, grid, wave),
      sources.map((s) => s.phase),
      t,
      wave.omega,
      out,
    );
    for (const [col, row] of [
      [0, 0],
      [3, 2],
      [9, 5],
    ]) {
      const x = (col + 0.5) * grid.cellW;
      const y = (row + 0.5) * grid.cellH;
      expect(out[row * grid.cols + col]).toBeCloseTo(
        fieldAt(sources, x, y, t, wave),
        4,
      );
    }
  });
});

describe("colour map", () => {
  const inRange = ([r, g, b]: number[]) =>
    [r, g, b].every((c) => Number.isInteger(c) && c >= 0 && c <= 255);

  it("stays within 0..255 for any input, including out of range and NaN", () => {
    for (const v of [-5, -1, -0.3, 0, 0.5, 1, 7, NaN, Infinity]) {
      expect(inRange(colorAt(v, "amplitude"))).toBe(true);
      expect(inRange(colorAt(v, "intensity"))).toBe(true);
    }
  });

  it("is diverging: black nodes, blue troughs, warm crests", () => {
    expect(colorAt(0, "amplitude")).toEqual([0, 0, 0]);
    const [tr, , tb] = colorAt(-1, "amplitude");
    const [cr, , cb] = colorAt(1, "amplitude");
    expect(tb).toBeGreaterThan(tr);
    expect(cr).toBeGreaterThan(cb);
    expect(colorAt(3, "amplitude")).toEqual(colorAt(1, "amplitude"));
  });

  it("maps intensity symmetrically from black to bright", () => {
    expect(colorAt(0, "intensity")).toEqual([0, 0, 0]);
    expect(colorAt(-0.6, "intensity")).toEqual(colorAt(0.6, "intensity"));
    expect(colorAt(1, "intensity").every((c) => c > 200)).toBe(true);
  });

  it("builds a lookup table indexed by normalised value", () => {
    const lut = buildPalette("amplitude", 256);
    expect(lut.length).toBe(256 * 3);
    expect(paletteIndex(-1, 256)).toBe(0);
    expect(paletteIndex(1, 256)).toBe(255);
    expect(paletteIndex(9, 256)).toBe(255);
    const i = paletteIndex(1, 256) * 3;
    expect([...lut.slice(i, i + 3)]).toEqual(colorAt(1, "amplitude"));
  });
});

describe("hitTest", () => {
  const sources: Source[] = [
    { x: 10, y: 10, phase: 0 },
    { x: 30, y: 10, phase: 0 },
  ];

  it("returns the nearest source within the radius", () => {
    expect(hitTest(sources, 12, 11, 8)).toBe(0);
    expect(hitTest(sources, 22, 10, 15)).toBe(1);
  });

  it("returns -1 when nothing is close enough", () => {
    expect(hitTest(sources, 20, 40, 8)).toBe(-1);
    expect(hitTest([], 0, 0, 100)).toBe(-1);
  });
});

describe("phasedArray", () => {
  it("lines sources up and steers the beam toward the requested angle", () => {
    const k = wave.wavenumber;
    const steer = 0.5;
    const array = phasedArray(8, 0, 0, LAMBDA / 2, steer, k);
    expect(array.map((s) => s.y)).toEqual(Array(8).fill(0));
    const far = 5000;
    const along = peak(array, far * Math.sin(steer), -far * Math.cos(steer));
    const across = peak(array, far * Math.sin(-steer), -far * Math.cos(steer));
    expect(along).toBeGreaterThan(7.5);
    expect(across).toBeLessThan(along / 3);
  });
});
