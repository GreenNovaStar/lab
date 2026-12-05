import { describe, expect, it } from "vitest";
import { BrushField } from "../../../src/experiments/flow-field/brush";

const field = () => {
  const f = new BrushField(20, 80);
  f.resize(400, 300);
  return f;
};

describe("BrushField", () => {
  it("is empty before anything is drawn", () => {
    expect(field().sample(200, 150)).toEqual([0, 0]);
  });

  it("points along the drag where it was drawn", () => {
    const f = field();
    for (let i = 0; i < 5; i++) f.stroke(150, 150, 250, 150);
    const [x, y] = f.sample(200, 150);
    expect(x).toBeGreaterThan(0.8);
    expect(Math.abs(y)).toBeLessThan(0.01);
  });

  it("leaves areas far from the stroke untouched", () => {
    const f = field();
    f.stroke(20, 20, 60, 20);
    expect(f.sample(350, 250)).toEqual([0, 0]);
  });

  it("never exceeds unit length", () => {
    const f = field();
    for (let i = 0; i < 50; i++) f.stroke(100, 100, 300, 200);
    for (let x = 0; x <= 400; x += 13) {
      for (let y = 0; y <= 300; y += 11) {
        expect(Math.hypot(...f.sample(x, y))).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it("clears", () => {
    const f = field();
    f.stroke(150, 150, 250, 150);
    f.clear();
    expect(f.sample(200, 150)).toEqual([0, 0]);
  });

  it("handles points outside the canvas", () => {
    const f = field();
    f.stroke(-50, -50, 450, 350);
    for (const [x, y] of [
      [-100, -100],
      [1000, 1000],
      [0, 0],
    ] as const) {
      expect(f.sample(x, y).every(Number.isFinite)).toBe(true);
    }
  });
});
