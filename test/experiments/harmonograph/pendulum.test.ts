import { describe, expect, it } from "vitest";
import {
  BLEND,
  FINISHED_ENVELOPE,
  axisAt,
  envelope,
  finishTime,
  isFinished,
  nudge,
  penAt,
  randomHarmonograph,
  stretchPen,
  type Harmonograph,
  type Stretch,
} from "../../../src/experiments/harmonograph/pendulum";

/** Deterministic random (mulberry32) so these tests are repeatable. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const simple: Harmonograph = {
  x: [{ amp: 1, freq: 2, phase: 0, decay: 0.1 }],
  y: [{ amp: 1, freq: 3, phase: Math.PI / 2, decay: 0.1 }],
};

describe("axisAt / penAt", () => {
  it("evaluates A·sin(f·t + p)·e^(−d·t) summed over pendulums", () => {
    const ps = [
      { amp: 0.6, freq: 2, phase: 0.3, decay: 0.05 },
      { amp: 0.4, freq: 3.01, phase: 1, decay: 0.02 },
    ];
    const t = 1.7;
    const expected =
      0.6 * Math.sin(2 * t + 0.3) * Math.exp(-0.05 * t) +
      0.4 * Math.sin(3.01 * t + 1) * Math.exp(-0.02 * t);
    expect(axisAt(ps, t)).toBeCloseTo(expected, 12);
  });

  it("starts where the phases put it", () => {
    expect(penAt(simple, 0)).toEqual({ x: 0, y: 1 });
  });
});

describe("randomHarmonograph", () => {
  it("is deterministic for a given random source", () => {
    expect(randomHarmonograph(seeded(7))).toEqual(
      randomHarmonograph(seeded(7)),
    );
  });

  it("builds 2–3 pendulums per axis with near-integer frequencies and unit amplitude", () => {
    const random = seeded(42);
    for (let n = 0; n < 50; n++) {
      const h = randomHarmonograph(random);
      for (const axis of [h.x, h.y]) {
        expect(axis.length).toBeGreaterThanOrEqual(2);
        expect(axis.length).toBeLessThanOrEqual(3);
        const total = axis.reduce((s, p) => s + p.amp, 0);
        expect(total).toBeCloseTo(1, 10);
        for (const p of axis) {
          expect(p.freq).toBeGreaterThan(0.9);
          expect(p.freq).toBeLessThan(4.1);
          expect(Math.abs(p.freq - Math.round(p.freq))).toBeLessThanOrEqual(
            0.02,
          );
          expect(p.decay).toBeGreaterThan(0);
          expect(p.phase).toBeGreaterThanOrEqual(0);
          expect(p.phase).toBeLessThan(Math.PI * 2);
        }
      }
    }
  });

  it("keeps the pen within the unit square", () => {
    const random = seeded(3);
    for (let n = 0; n < 20; n++) {
      const h = randomHarmonograph(random);
      for (let t = 0; t < 200; t += 0.37) {
        const p = penAt(h, t);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(1 + 1e-9);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });
});

describe("envelope / isFinished / finishTime", () => {
  it("starts at the summed amplitude and decays monotonically", () => {
    expect(envelope(simple, 0)).toBeCloseTo(1, 12);
    expect(envelope(simple, 10)).toBeCloseTo(Math.exp(-1), 12);
    expect(envelope(simple, 20)).toBeLessThan(envelope(simple, 10));
  });

  it("is an upper bound on the pen's swing", () => {
    const h = randomHarmonograph(seeded(11));
    for (let t = 0; t < 100; t += 0.5) {
      const p = penAt(h, t);
      const env = envelope(h, t);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(env + 1e-9);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(env + 1e-9);
    }
  });

  it("finishes once the swing drops below the threshold", () => {
    expect(isFinished(simple, 0)).toBe(false);
    // e^(−0.1·t) = threshold  =>  t = −ln(threshold) / 0.1
    const exact = -Math.log(FINISHED_ENVELOPE) / 0.1;
    const t = finishTime(simple);
    expect(t).toBeGreaterThanOrEqual(exact);
    expect(t - exact).toBeLessThan(0.02);
    expect(isFinished(simple, t)).toBe(true);
    expect(isFinished(simple, t - 0.05)).toBe(false);
  });

  it("waits for the slower axis", () => {
    const h: Harmonograph = {
      x: [{ amp: 1, freq: 1, phase: 0, decay: 1 }],
      y: [{ amp: 1, freq: 1, phase: 0, decay: 0.01 }],
    };
    expect(finishTime(h)).toBeGreaterThan(200);
  });

  it("returns Infinity rather than looping when nothing decays", () => {
    const h: Harmonograph = {
      x: [{ amp: 1, freq: 1, phase: 0, decay: 0 }],
      y: [{ amp: 1, freq: 1, phase: 0, decay: 0 }],
    };
    expect(finishTime(h)).toBe(Infinity);
  });
});

describe("nudge", () => {
  it("adds energy to a decayed drawing and so delays the finish", () => {
    const t = 25;
    const before = envelope(simple, t);
    const pushed = nudge(simple, t, 0.2, 0.2);
    expect(envelope(pushed, t)).toBeGreaterThan(before);
    expect(finishTime(pushed)).toBeGreaterThan(finishTime(simple));
  });

  it("only pushes the axis that was dragged", () => {
    const pushed = nudge(simple, 5, 0.3, 0);
    expect(pushed.y).toEqual(simple.y);
    expect(pushed.x[0].phase).not.toBe(simple.x[0].phase);
  });

  it("never pushes the pen off the paper", () => {
    let h = randomHarmonograph(seeded(5));
    for (let i = 0; i < 30; i++) h = nudge(h, 2, 0.8, -0.8);
    expect(envelope(h, 2)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("does not mutate its input", () => {
    const copy = structuredClone(simple);
    nudge(simple, 3, 0.5, -0.5);
    expect(simple).toEqual(copy);
  });
});

describe("stretchPen", () => {
  const machine = randomHarmonograph(seeded(7));

  it("keeps the line continuous across a push", () => {
    const first: Stretch = { from: 0, machine };
    const t = 4.2;
    const pushed: Stretch = {
      from: t,
      machine: nudge(machine, t, 0.4, -0.3),
      prev: first,
    };
    // Without blending the pushed machine would put the pen somewhere else.
    const jump = penAt(pushed.machine, t);
    const before = stretchPen(first, t);
    expect(Math.hypot(jump.x - before.x, jump.y - before.y)).toBeGreaterThan(
      0.01,
    );
    expect(stretchPen(pushed, t)).toEqual(before);
    // And it stays smooth just after: no step bigger than the motion itself.
    const a = stretchPen(pushed, t + 0.003);
    expect(Math.hypot(a.x - before.x, a.y - before.y)).toBeLessThan(0.02);
  });

  it("settles fully on the new motion once the blend is over", () => {
    const t = 2;
    const pushed: Stretch = {
      from: t,
      machine: nudge(machine, t, 0.2, 0.2),
      prev: { from: 0, machine },
    };
    expect(stretchPen(pushed, t + BLEND)).toEqual(
      penAt(pushed.machine, t + BLEND),
    );
  });

  it("chains through several quick pushes without jumping", () => {
    let s: Stretch = { from: 0, machine };
    let worst = 0;
    for (let i = 1; i <= 30; i++) {
      const t = i * 0.04;
      const before = stretchPen(s, t);
      s = { from: t, machine: nudge(s.machine, t, 0.05, -0.04), prev: s };
      const after = stretchPen(s, t);
      worst = Math.max(
        worst,
        Math.hypot(after.x - before.x, after.y - before.y),
      );
    }
    expect(worst).toBe(0);
  });
});
