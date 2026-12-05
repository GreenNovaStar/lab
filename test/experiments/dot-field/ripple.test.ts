import { describe, expect, it } from "vitest";
import {
  rippleForce,
  type RippleShape,
} from "../../../src/experiments/dot-field/ripple";

const shape: RippleShape = {
  speed: 500,
  band: 50,
  strength: 10_000,
  decay: 1,
  life: 2,
};

describe("rippleForce", () => {
  it("pushes out just ahead of the ring and pulls back just behind", () => {
    // At 0.4s the ring is 200px out.
    expect(rippleForce(225, 0.4, shape)).toBeGreaterThan(0);
    expect(rippleForce(175, 0.4, shape)).toBeLessThan(0);
  });

  it("nets out to roughly zero across the ring", () => {
    let sum = 0;
    for (let d = 150; d <= 250; d++) sum += rippleForce(d, 0.4, shape);
    expect(Math.abs(sum)).toBeLessThan(shape.strength * 0.01);
  });

  it("leaves dots ahead of and behind the ring alone", () => {
    expect(rippleForce(400, 0.4, shape)).toBe(0);
    expect(rippleForce(50, 0.4, shape)).toBe(0);
  });

  it("travels outward over time", () => {
    expect(rippleForce(300, 0.2, shape)).toBe(0);
    expect(rippleForce(325, 0.6, shape)).toBeGreaterThan(0);
  });

  it("weakens as it spreads and stops after its lifetime", () => {
    expect(rippleForce(525, 1, shape)).toBeLessThan(
      rippleForce(125, 0.2, shape),
    );
    expect(rippleForce(1100, 2.2, shape)).toBe(0);
  });
});
