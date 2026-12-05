import { describe, expect, it } from "vitest";
import { PathField } from "../../../src/experiments/flow-field/path-field";

const W = 400;
const H = 300;

function field() {
  const f = new PathField(20);
  f.resize(W, H);
  return f;
}

function drawDraft(f: PathField, points: [number, number][]) {
  f.begin(...points[0]);
  for (const p of points.slice(1)) f.extend(...p);
}

function draw(f: PathField, points: [number, number][]) {
  drawDraft(f, points);
  f.commit();
}

const line = (x0: number, y0: number, x1: number, y1: number, n = 40) =>
  Array.from({ length: n + 1 }, (_, i): [number, number] => [
    x0 + ((x1 - x0) * i) / n,
    y0 + ((y1 - y0) * i) / n,
  ]);

/** Long enough for the eased field to fully reach its target. */
const settle = (f: PathField) => f.update(30);

describe("PathField", () => {
  it("is empty before anything is drawn", () => {
    const f = field();
    settle(f);
    expect(f.sample(200, 150)).toEqual({ x: 0, y: 0, glow: 0 });
    expect(f.hasPath).toBe(false);
    expect(f.randomPoint()).toBeNull();
  });

  it("turns the whole field to follow a vertical line drawn downward", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    settle(f);

    const on = f.sample(200, 150);
    expect(on.y).toBeGreaterThan(0.95);
    expect(on.glow).toBeGreaterThan(0.9);

    // Away from the line: still flowing down, and drifting in toward it.
    const left = f.sample(40, 150);
    const right = f.sample(360, 150);
    expect(left.y).toBeGreaterThan(0.5);
    expect(right.y).toBeGreaterThan(0.5);
    expect(left.x).toBeGreaterThan(0.2);
    expect(right.x).toBeLessThan(-0.2);
    expect(left.glow).toBeLessThan(0.1);
  });

  it("follows the rotation of a drawn circle", () => {
    const f = field();
    const pts = Array.from({ length: 73 }, (_, i): [number, number] => {
      const a = (i / 72) * Math.PI * 2;
      return [200 + Math.cos(a) * 80, 150 + Math.sin(a) * 80];
    });
    draw(f, pts);
    settle(f);
    // Drawn clockwise on screen (y down): right side flows down, left side up,
    // bottom flows left, top flows right.
    expect(f.sample(280, 150).y).toBeGreaterThan(0.9);
    expect(f.sample(120, 150).y).toBeLessThan(-0.9);
    expect(f.sample(200, 230).x).toBeLessThan(-0.9);
    expect(f.sample(200, 70).x).toBeGreaterThan(0.9);
  });

  it("eases toward a new drawing instead of snapping", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    f.update(0.1);
    const early = f.sample(200, 150).y;
    f.update(2);
    const later = f.sample(200, 150).y;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.5);
    expect(later).toBeGreaterThan(early);
  });

  it("replaces the previous drawing when a new one begins", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    settle(f);
    draw(f, line(20, 150, 380, 150));
    settle(f);
    const s = f.sample(200, 150);
    expect(s.x).toBeGreaterThan(0.95);
    expect(Math.abs(s.y)).toBeLessThan(0.05);
  });

  it("fades back to nothing when cleared", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    settle(f);
    f.clear();
    settle(f);
    const s = f.sample(200, 150);
    expect(Math.hypot(s.x, s.y)).toBeLessThan(1e-3);
  });

  it("never exceeds unit length and stays finite everywhere", () => {
    const f = field();
    draw(f, line(50, 50, 350, 250));
    settle(f);
    for (let x = -50; x <= W + 50; x += 17) {
      for (let y = -50; y <= H + 50; y += 13) {
        const s = f.sample(x, y);
        expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
        expect(Math.hypot(s.x, s.y)).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it("spawns points along the drawn path", () => {
    const f = field();
    draw(f, line(100, 150, 300, 150));
    for (let i = 0; i < 50; i++) {
      const [x, y] = f.randomPoint()!;
      expect(Math.abs(y - 150)).toBeLessThanOrEqual(8);
      expect(x).toBeGreaterThanOrEqual(92);
      expect(x).toBeLessThanOrEqual(308);
    }
  });

  it("leaves the flow alone while a path is still being drawn", () => {
    const f = field();
    drawDraft(f, line(200, 20, 200, 280));
    settle(f);
    expect(f.sample(200, 150)).toEqual({ x: 0, y: 0, glow: 0 });
    expect(f.draftPoints.length).toBeGreaterThan(4);
    expect(f.hasPath).toBe(false);
  });

  it("keeps the old destination while a new one is drafted, until commit", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    settle(f);
    drawDraft(f, line(20, 150, 380, 150));
    settle(f);
    expect(f.sample(200, 150).y).toBeGreaterThan(0.95);
    f.commit();
    expect(f.draftPoints).toHaveLength(0);
    settle(f);
    expect(f.sample(200, 150).x).toBeGreaterThan(0.95);
  });

  it("discards a cancelled draft", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    settle(f);
    drawDraft(f, line(20, 150, 380, 150));
    f.cancel();
    f.commit();
    settle(f);
    expect(f.sample(200, 150).y).toBeGreaterThan(0.95);
  });

  it("reports transition progress from 0 at commit toward 1", () => {
    const f = field();
    draw(f, line(200, 20, 200, 280));
    expect(f.progress).toBe(0);
    f.update(1);
    const mid = f.progress;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    settle(f);
    expect(f.progress).toBeGreaterThan(0.999);
  });
});
