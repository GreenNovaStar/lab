import { describe, expect, it } from "vitest";
import {
  assignHands,
  clockwiseDelta,
  clockwiseTo,
  PATTERNS,
} from "../../../src/experiments/clock-of-clocks/angles";
import {
  DIGIT_COLS,
  DIGIT_ROWS,
  DIGITS,
  GLYPH_ANGLES,
  timeDigits,
  type Glyph,
} from "../../../src/experiments/clock-of-clocks/digits";

const DIRS: Record<number, [dr: number, dc: number]> = {
  0: [-1, 0],
  90: [0, 1],
  180: [1, 0],
  270: [0, -1],
};

describe("digit map", () => {
  it("has ten 4×6 digits made of known glyphs", () => {
    expect(DIGITS).toHaveLength(10);
    for (const digit of DIGITS) {
      expect(digit).toHaveLength(DIGIT_ROWS);
      for (const row of digit) {
        expect([...row]).toHaveLength(DIGIT_COLS);
        for (const ch of row) expect(GLYPH_ANGLES).toHaveProperty(ch);
      }
    }
  });

  // Every hand must point at a neighbour whose hand points straight back, or the outline breaks.
  it.each(DIGITS.map((d, i) => [i, d] as const))(
    "digit %i is a closed, connected outline",
    (_, digit) => {
      const glyph = (r: number, c: number) => [...digit[r]][c] as Glyph;
      for (let r = 0; r < DIGIT_ROWS; r++) {
        for (let c = 0; c < DIGIT_COLS; c++) {
          const g = glyph(r, c);
          if (g === " ") continue;
          for (const angle of GLYPH_ANGLES[g]) {
            const [dr, dc] = DIRS[angle];
            const nr = r + dr;
            const nc = c + dc;
            expect(
              nr >= 0 && nr < DIGIT_ROWS && nc >= 0 && nc < DIGIT_COLS,
            ).toBe(true);
            const back = (angle + 180) % 360;
            expect(GLYPH_ANGLES[glyph(nr, nc)]).toContain(back);
          }
        }
      }
    },
  );
});

describe("timeDigits", () => {
  const at = (h: number, m: number) => new Date(2026, 0, 1, h, m);

  it("formats 24-hour time", () => {
    expect(timeDigits(at(9, 5), false)).toEqual([0, 9, 0, 5]);
    expect(timeDigits(at(23, 59), false)).toEqual([2, 3, 5, 9]);
  });

  it("formats 12-hour time with a blank leading digit", () => {
    expect(timeDigits(at(9, 41), true)).toEqual([null, 9, 4, 1]);
    expect(timeDigits(at(0, 0), true)).toEqual([1, 2, 0, 0]);
    expect(timeDigits(at(13, 7), true)).toEqual([null, 1, 0, 7]);
  });
});

describe("hand angles", () => {
  it("always moves clockwise", () => {
    for (const current of [0, 45, 359, 720, 1000]) {
      for (const target of [0, 90, 180, 270, 225]) {
        const next = clockwiseTo(current, target);
        expect(next).toBeGreaterThanOrEqual(current);
        expect(next - current).toBeLessThan(360);
        expect(((next % 360) + 360) % 360).toBe(target);
      }
    }
  });

  it("adds whole extra turns", () => {
    expect(clockwiseTo(90, 90, 1)).toBe(450);
    expect(clockwiseTo(350, 10, 2)).toBe(370 + 720);
  });

  it("pairs hands to minimise travel", () => {
    expect(assignHands(0, 180, [180, 0])).toEqual([0, 180]);
    expect(assignHands(90, 270, [90, 270])).toEqual([90, 270]);
    const [a, b] = assignHands(10, 200, [180, 0]);
    expect(clockwiseDelta(10, a) + clockwiseDelta(200, b)).toBeLessThanOrEqual(
      clockwiseDelta(10, b) + clockwiseDelta(200, a),
    );
  });

  it("patterns produce angles in [0, 360)", () => {
    for (const pattern of PATTERNS) {
      for (let r = 0; r < DIGIT_ROWS; r++) {
        for (let c = 0; c < 16; c++) {
          for (const deg of pattern(r, c, DIGIT_ROWS, 16)) {
            expect(deg).toBeGreaterThanOrEqual(0);
            expect(deg).toBeLessThan(360);
          }
        }
      }
    }
  });
});
