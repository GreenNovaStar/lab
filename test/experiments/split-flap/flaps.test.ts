import { describe, expect, it } from "vitest";
import {
  advance,
  createFlap,
  currentChar,
  drumIndex,
  isMoving,
  nextChar,
  setTarget,
  snap,
  spin,
} from "../../../src/experiments/split-flap/flaps";

const DIGITS = [..."0123456789"];

/** Run until the flap rests, returning the total number of flips. */
function settle(flap: ReturnType<typeof createFlap>, dt = 0.016): number {
  let flips = 0;
  for (let i = 0; i < 100_000 && (isMoving(flap) || flap.delay > 0); i++) {
    flips += advance(flap, dt);
  }
  return flips;
}

describe("flap", () => {
  it("rests until it has a different target", () => {
    const flap = createFlap(DIGITS, 0.1);
    expect(isMoving(flap)).toBe(false);
    expect(advance(flap, 1)).toBe(0);
    expect(currentChar(flap)).toBe("0");
  });

  it("only flips forward, wrapping around the drum", () => {
    const flap = createFlap(DIGITS, 0.1);
    flap.index = 5;
    setTarget(flap, "3");
    expect(settle(flap)).toBe(8);
    expect(currentChar(flap)).toBe("3");
    expect(flap.progress).toBe(0);
  });

  it("completes several flips in one long frame", () => {
    const flap = createFlap(DIGITS, 0.03);
    setTarget(flap, "9");
    expect(advance(flap, 0.1)).toBe(3);
    expect(currentChar(flap)).toBe("3");
    expect(flap.progress).toBeCloseTo(1 / 3);
  });

  it("stops exactly on the target even when a frame overshoots", () => {
    const flap = createFlap(DIGITS, 0.03);
    setTarget(flap, "2");
    expect(advance(flap, 0.1)).toBe(2);
    expect(currentChar(flap)).toBe("2");
    expect(isMoving(flap)).toBe(false);
  });

  it("makes whole extra turns when spun, decrementing only on landing", () => {
    const flap = createFlap(DIGITS, 0.1);
    setTarget(flap, "4");
    flap.spins = 2;
    expect(advance(flap, 0.35)).toBe(3);
    expect(flap.spins).toBe(2);
    expect(advance(flap, 0.1)).toBe(1);
    expect(flap.spins).toBe(1);
    expect(settle(flap) + 4).toBe(4 + 2 * 10);
    expect(currentChar(flap)).toBe("4");
  });

  it("keeps spinning when retargeted mid-spin", () => {
    const flap = createFlap(DIGITS, 0.1);
    setTarget(flap, "4");
    spin(flap, 2); // 2s / (10 × 0.1s) = 2 turns
    expect(flap.spins).toBe(2);
    advance(flap, 0.25);
    setTarget(flap, "5");
    // Two turns plus the five flips from 0 to 5 in total.
    expect(settle(flap) + 2).toBe(25);
    expect(currentChar(flap)).toBe("5");
  });

  it("shows the next character while a flip is in progress", () => {
    const flap = createFlap(DIGITS, 0.1);
    flap.index = 9;
    setTarget(flap, "1");
    advance(flap, 0.05);
    expect(currentChar(flap)).toBe("9");
    expect(nextChar(flap)).toBe("0");
    // Retargeting mid-flip still finishes the flip under way.
    setTarget(flap, "9");
    expect(advance(flap, 0.06)).toBe(1);
    expect(currentChar(flap)).toBe("0");
  });

  it("waits out its delay, carrying the leftover time into the flip", () => {
    const flap = createFlap(DIGITS, 0.1);
    setTarget(flap, "5");
    spin(flap, 0, 0.5);
    expect(flap.spins).toBe(0);
    expect(advance(flap, 0.4)).toBe(0);
    expect(currentChar(flap)).toBe("0");
    expect(advance(flap, 0.25)).toBe(1);
    expect(flap.progress).toBeCloseTo(0.5);
  });

  it("keeps moving when spun again mid-flip instead of freezing for the delay", () => {
    const flap = createFlap(DIGITS, 0.1);
    setTarget(flap, "5");
    spin(flap, 2);
    advance(flap, 0.05);
    // Repeated clicks re-spin with a stagger delay every time.
    for (let i = 0; i < 10; i++) {
      spin(flap, 2, 0.5);
      const before = flap.progress + flap.index;
      advance(flap, 0.02);
      expect(flap.progress + flap.index).not.toBe(before);
    }
    expect(flap.delay).toBe(0);
  });

  it("snaps straight to the target", () => {
    const flap = createFlap(DIGITS, 0.1);
    setTarget(flap, "7");
    spin(flap, 3, 1);
    snap(flap);
    expect(currentChar(flap)).toBe("7");
    expect(isMoving(flap)).toBe(false);
    expect(flap.delay).toBe(0);
  });

  it("maps unknown characters to the first drum entry", () => {
    expect(drumIndex(DIGITS, "x")).toBe(0);
    expect(drumIndex(DIGITS, "7")).toBe(7);
  });
});
