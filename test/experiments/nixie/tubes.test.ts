import { describe, expect, it } from "vitest";
import {
  CYCLE_ROUNDS,
  STACK_ORDER,
  cycleCharAt,
  cycleDuration,
  cycleSteps,
  stackDepth,
  timeChars,
} from "../../../src/experiments/nixie/tubes";

const at = (h: number, mi: number, s: number) => new Date(2026, 0, 1, h, mi, s);

describe("timeChars", () => {
  it("formats 24-hour time with seconds", () => {
    expect(timeChars(at(9, 5, 7), false)).toBe("090507");
    expect(timeChars(at(0, 0, 0), false)).toBe("000000");
    expect(timeChars(at(23, 59, 59), false)).toBe("235959");
  });

  it("formats 12-hour time with a blank leading digit", () => {
    expect(timeChars(at(0, 0, 0), true)).toBe("120000");
    expect(timeChars(at(9, 5, 7), true)).toBe(" 90507");
    expect(timeChars(at(12, 30, 0), true)).toBe("123000");
    expect(timeChars(at(13, 7, 9), true)).toBe(" 10709");
  });

  it("always yields six digits or blanks", () => {
    for (let h = 0; h < 24; h++) {
      for (const hour12 of [true, false]) {
        expect(timeChars(at(h, 59, 59), hour12)).toMatch(/^[ \d]\d{5}$/);
      }
    }
  });
});

describe("cathode stack", () => {
  it("contains every digit once", () => {
    expect([...STACK_ORDER].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("maps digits to their depth, front first", () => {
    expect(stackDepth(1)).toBe(0);
    expect(stackDepth(3)).toBe(9);
    expect(stackDepth(0)).toBe(5);
  });
});

describe("cycle", () => {
  it("runs every tube through all ten digits each round", () => {
    for (let tube = 0; tube < 6; tube++) {
      const chars = cycleSteps(tube).map((s) => s.char);
      for (let d = 0; d < 10; d++) {
        const count = chars.filter((c) => c === String(d)).length;
        expect(count).toBeGreaterThanOrEqual(CYCLE_ROUNDS);
      }
    }
  });

  it("starts tubes on different digits", () => {
    const firsts = [0, 1, 2, 3].map((t) => cycleSteps(t)[0].char);
    expect(new Set(firsts).size).toBe(4);
  });

  it("slows down like a reel winding down", () => {
    const steps = cycleSteps(0);
    expect(steps[0].at).toBe(0);
    const gaps = steps.slice(1).map((s, i) => s.at - steps[i].at);
    for (let i = 1; i < gaps.length; i++) {
      expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1]);
    }
    expect(gaps[gaps.length - 1]).toBeGreaterThan(gaps[0] * 2);
  });

  it("settles tubes left to right", () => {
    for (let tube = 1; tube < 6; tube++) {
      expect(cycleDuration(tube)).toBeGreaterThan(cycleDuration(tube - 1));
    }
    expect(cycleDuration(5)).toBeLessThan(4000);
  });

  it("reports the digit shown at a moment, then null once settled", () => {
    const steps = cycleSteps(2);
    expect(cycleCharAt(2, 0)).toBe(steps[0].char);
    expect(cycleCharAt(2, steps[3].at)).toBe(steps[3].char);
    expect(cycleCharAt(2, steps[3].at + 1)).toBe(steps[3].char);
    expect(cycleCharAt(2, cycleDuration(2) - 1)).toBe(
      steps[steps.length - 1].char,
    );
    expect(cycleCharAt(2, cycleDuration(2))).toBeNull();
    expect(cycleCharAt(2, Infinity)).toBeNull();
  });
});
