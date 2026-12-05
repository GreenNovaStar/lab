import { describe, expect, it } from "vitest";
import {
  COMET_FADE_IN,
  cometAlpha,
  createStars,
  driftAt,
  edgeFade,
  fromSky,
  makeComet,
  makeMeteor,
  meteorAt,
  skyRadius,
  tailAngle,
  toSky,
} from "../../../src/experiments/night-sky/sky";

/** Deterministic random (mulberry32) so these tests are repeatable. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("skyRadius", () => {
  it("reaches every corner so the screen is always covered as the sky turns", () => {
    const w = 1200;
    const h = 700;
    for (const [px, py] of [
      [0, 0],
      [800, 110],
      [600, 350],
      [1200, 700],
    ]) {
      const r = skyRadius(px, py, w, h);
      const corners = [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
      ].map(([x, y]) => Math.hypot(x - px, y - py));
      for (const d of corners) expect(d).toBeLessThanOrEqual(r + 1e-9);
      expect(Math.max(...corners)).toBeCloseTo(r);
    }
  });
});

describe("createStars", () => {
  const radius = 1000;
  const stars = createStars(5000, radius, seeded(1));

  it("creates the requested number inside the sky disc", () => {
    expect(stars).toHaveLength(5000);
    for (const s of stars) {
      expect(s.r).toBeGreaterThanOrEqual(0);
      expect(s.r).toBeLessThanOrEqual(radius);
    }
  });

  it("spreads stars evenly by area rather than bunching at the pole", () => {
    // Uniform by area: half the stars lie within r = R/√2.
    const inner = stars.filter((s) => s.r < radius / Math.SQRT2).length;
    expect(inner / stars.length).toBeGreaterThan(0.46);
    expect(inner / stars.length).toBeLessThan(0.54);
  });

  it("makes faint stars far more common than bright ones", () => {
    const bright = stars.filter((s) => s.bright).length / stars.length;
    expect(bright).toBeGreaterThan(0.08);
    expect(bright).toBeLessThan(0.25);
    const faint = stars.filter((s) => s.alpha < 0.3).length / stars.length;
    expect(faint).toBeGreaterThan(0.5);
  });

  it("sorts by colour so drawing can batch fills", () => {
    for (let i = 1; i < stars.length; i++) {
      expect(stars[i].color).toBeGreaterThanOrEqual(stars[i - 1].color);
    }
    expect(new Set(stars.map((s) => s.color)).size).toBe(4);
  });
});

describe("sky coordinates", () => {
  it("round-trip between screen and sky at any rotation", () => {
    for (const rotation of [0, 0.7, -2.3, 10]) {
      const p = toSky(300, 420, 800, 110, rotation);
      const [x, y] = fromSky(p, 800, 110, rotation);
      expect(x).toBeCloseTo(300);
      expect(y).toBeCloseTo(420);
    }
  });

  it("moves points around the pole as the rotation changes", () => {
    const p = toSky(900, 110, 800, 110, 0);
    const [x, y] = fromSky(p, 800, 110, Math.PI / 2);
    expect(x).toBeCloseTo(800);
    expect(y).toBeCloseTo(210);
  });
});

describe("edgeFade", () => {
  it("fades in, holds, and fades out", () => {
    expect(edgeFade(0, 0.1)).toBe(0);
    expect(edgeFade(0.05, 0.1)).toBeCloseTo(0.5);
    expect(edgeFade(0.5, 0.1)).toBe(1);
    expect(edgeFade(1, 0.1)).toBe(0);
  });
});

describe("meteors", () => {
  it("always fall downward", () => {
    const random = seeded(2);
    for (let i = 0; i < 200; i++) {
      expect(makeMeteor(random, 1200, 700, 0).dy).toBeGreaterThan(0.3);
    }
  });

  it("start at the click point when given one", () => {
    const m = makeMeteor(seeded(3), 1200, 700, 5, [100, 200]);
    expect([m.x, m.y]).toEqual([100, 200]);
  });

  it("flash in and out over their short life", () => {
    const m = makeMeteor(seeded(4), 1200, 700, 10);
    expect(meteorAt(m, 9.9)).toBeNull();
    expect(meteorAt(m, 10 + m.life + 0.01)).toBeNull();
    const mid = meteorAt(m, 10 + m.life / 2)!;
    expect(mid.alpha).toBeCloseTo(1);
    expect(meteorAt(m, 10 + m.life * 0.05)!.alpha).toBeLessThan(0.3);
  });

  it("grow a tail that never reaches behind where they started", () => {
    const m = makeMeteor(seeded(5), 1200, 700, 0);
    for (let t = 0; t <= m.life; t += m.life / 20) {
      const f = meteorAt(m, t)!;
      const fromStart = (f.tx - m.x) * m.dx + (f.ty - m.y) * m.dy;
      expect(fromStart).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.hypot(f.hx - f.tx, f.hy - f.ty)).toBeLessThanOrEqual(
        m.length + 1e-6,
      );
    }
  });
});

describe("comets", () => {
  it("cross from beyond one edge to beyond the other", () => {
    const random = seeded(6);
    for (let i = 0; i < 20; i++) {
      const c = makeComet(random, 1200, 700, 0);
      const start = driftAt(c, 0)!;
      const end = driftAt(c, c.life)!;
      expect(start.x < 0 || start.x > 1200).toBe(true);
      expect(end.x < 0 || end.x > 1200).toBe(true);
      expect(Math.sign(end.x - start.x)).toBe(Math.sign(c.vx));
      expect(driftAt(c, c.life + 1)).toBeNull();
    }
  });

  it("point their tails away from a sun below the horizon", () => {
    const a = tailAngle(400, 200, 600, 1100);
    // Sun is below, so the tail points up (negative y on screen).
    expect(Math.sin(a)).toBeLessThan(0);
  });

  it("can start partway across and fades in from wherever it appears", () => {
    const c = makeComet(seeded(7), 1200, 700, 100, 1, 0.25);
    const at = driftAt(c, 100)!;
    expect(at.p).toBeCloseTo(0.25);
    expect(at.x).toBeGreaterThan(0);
    expect(at.x).toBeLessThan(1200);
    expect(cometAlpha(c, at.p, 100)).toBe(0);
    expect(cometAlpha(c, at.p, 100 + COMET_FADE_IN / 2)).toBeCloseTo(0.5);
    expect(cometAlpha(c, 0.5, 100 + COMET_FADE_IN)).toBe(1);
  });
});
