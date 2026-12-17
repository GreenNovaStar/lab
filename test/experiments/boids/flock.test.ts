import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARAMS,
  MAX_HAWKS,
  SpatialGrid,
  addHawk,
  boidCount,
  clampSpeed,
  createFlock,
  hawkAlpha,
  nearestBoid,
  seeded,
  step,
  type Boid,
  type FlockParams,
  type Hawk,
} from "../../../src/experiments/boids/flock";

const W = 800;
const H = 600;
const boid = (x: number, y: number, vx: number, vy: number): Boid => ({
  x,
  y,
  vx,
  vy,
  depth: 0.5,
});

function run(
  boids: Boid[],
  steps: number,
  extra: {
    hawks?: Hawk[];
    pointer?: { x: number; y: number } | null;
    params?: FlockParams;
  } = {},
) {
  const grid = new SpatialGrid(DEFAULT_PARAMS.perception);
  let hawks = extra.hawks ?? [];
  for (let i = 0; i < steps; i++) {
    hawks = step({
      boids,
      hawks,
      width: W,
      height: H,
      dt: 1 / 60,
      pointer: extra.pointer ?? null,
      grid,
      params: extra.params,
    });
  }
  return hawks;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe("SpatialGrid", () => {
  it("finds exactly the points a brute-force search finds", () => {
    const pts = createFlock(400, W, H, seeded(1));
    const grid = new SpatialGrid(40);
    grid.rebuild(pts, W, H);
    const out: number[] = [];
    const random = seeded(2);
    for (let k = 0; k < 50; k++) {
      const x = random() * W;
      const y = random() * H;
      const r = 10 + random() * 60;
      const expected = pts
        .map((p, i) => [p, i] as const)
        .filter(([p]) => Math.hypot(p.x - x, p.y - y) <= r)
        .map(([, i]) => i)
        .sort((a, b) => a - b);
      expect([...grid.query(pts, x, y, r, out)].sort((a, b) => a - b)).toEqual(
        expected,
      );
    }
  });

  it("copes with points on or past the edges and an empty canvas", () => {
    const pts = [
      { x: -5, y: -5 },
      { x: W, y: H },
    ];
    const grid = new SpatialGrid(40);
    grid.rebuild(pts, W, H);
    expect(grid.query(pts, 0, 0, 10, [])).toEqual([0]);
    expect(grid.query(pts, W, H, 1, [])).toEqual([1]);
    grid.rebuild([], 0, 0);
    expect(grid.query([], 0, 0, 10, [])).toEqual([]);
  });
});

describe("flocking rules", () => {
  it("separation pushes crowded boids apart", () => {
    const a = boid(400, 300, 0, -100);
    const b = boid(404, 300, 0, -100);
    run([a, b], 20);
    expect(dist(a, b)).toBeGreaterThan(10);
  });

  it("alignment converges headings", () => {
    const random = seeded(3);
    // A tight cluster, so every boid sees all the others.
    // Headings spread over ±70°, so the group has a mean direction to agree on.
    const boids = Array.from({ length: 6 }, (_, i) => {
      const ang = (random() - 0.5) * Math.PI * 0.78;
      return boid(
        400 + Math.cos(i) * 8,
        300 + Math.sin(i) * 8,
        Math.cos(ang) * 100,
        Math.sin(ang) * 100,
      );
    });
    // Length of the mean unit heading: 1 when everyone flies the same way.
    const order = () => {
      let x = 0;
      let y = 0;
      for (const b of boids) {
        const s = Math.hypot(b.vx, b.vy);
        x += b.vx / s;
        y += b.vy / s;
      }
      return Math.hypot(x, y) / boids.length;
    };
    const before = order();
    // Alignment alone, so separation and cohesion can't mask it.
    run(boids, 60, {
      params: {
        ...DEFAULT_PARAMS,
        weights: { separation: 0, alignment: 1, cohesion: 0 },
      },
    });
    expect(before).toBeLessThan(0.9);
    expect(order()).toBeGreaterThan(0.97);
  });

  it("cohesion draws a neighbour closer", () => {
    const a = boid(400, 300, 0, -100);
    const b = boid(436, 300, 0, -100);
    run([a, b], 15);
    expect(dist(a, b)).toBeLessThan(36);
  });

  it("keeps every boid within the speed limits and on the canvas", () => {
    const boids = createFlock(200, W, H, seeded(4));
    run(boids, 120, { pointer: { x: 400, y: 300 } });
    for (const b of boids) {
      const s = Math.hypot(b.vx, b.vy);
      expect(s).toBeGreaterThanOrEqual(DEFAULT_PARAMS.minSpeed - 1e-6);
      expect(s).toBeLessThanOrEqual(DEFAULT_PARAMS.maxSpeed * 1.35 + 1e-6);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(W);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(H);
    }
  });

  it("moves at the same speed regardless of frame rate", () => {
    const at = (dt: number, steps: number) => {
      const b = boid(100, 300, 100, 0);
      const grid = new SpatialGrid(DEFAULT_PARAMS.perception);
      for (let i = 0; i < steps; i++)
        step({
          boids: [b],
          hawks: [],
          width: W,
          height: H,
          dt,
          pointer: null,
          grid,
        });
      return b.x;
    };
    expect(at(1 / 30, 30)).toBeCloseTo(at(1 / 120, 120), 0);
  });

  it("scatters boids away from the cursor", () => {
    const b = boid(420, 300, 0, -100);
    const before = dist(b, { x: 400, y: 300 });
    run([b], 20, { pointer: { x: 400, y: 300 } });
    expect(dist(b, { x: 400, y: 300 })).toBeGreaterThan(before + 20);
  });
});

describe("clampSpeed", () => {
  it("clamps fast and slow vectors but keeps heading", () => {
    const [fx, fy] = clampSpeed(300, 400, 50, 100);
    expect(Math.hypot(fx, fy)).toBeCloseTo(100);
    expect(fy / fx).toBeCloseTo(4 / 3);
    const [sx, sy] = clampSpeed(3, 4, 50, 100);
    expect(Math.hypot(sx, sy)).toBeCloseTo(50);
    expect(clampSpeed(60, 0, 50, 100)).toEqual([60, 0]);
  });
});

describe("hawks", () => {
  const hawk = (x: number, y: number, age = 0): Hawk => ({
    x,
    y,
    vx: 0,
    vy: 0,
    age,
  });

  it("boids flee a nearby hawk", () => {
    // Flying past the hawk, a boid veers away from it.
    const b = boid(440, 300, 0, -100);
    run([b], 20, { hawks: [hawk(400, 300)] });
    expect(b.x).toBeGreaterThan(460);
  });

  it("chases the nearest boid", () => {
    const near = boid(500, 300, 0, -60);
    const far = boid(100, 100, 0, 60);
    const h = hawk(400, 300);
    expect(nearestBoid([far, near], h.x, h.y)).toBe(1);
    const grid = new SpatialGrid(DEFAULT_PARAMS.perception);
    step({
      boids: [far, near],
      hawks: [h],
      width: W,
      height: H,
      dt: 0.1,
      pointer: null,
      grid,
    });
    expect(h.vx).toBeGreaterThan(0);
  });

  it("hunts for its lifetime, then fades out and is removed", () => {
    const h = hawk(400, 300);
    const boids = [boid(100, 100, 60, 0)];
    let hawks = run(boids, 60 * 9, { hawks: [h] });
    expect(hawks).toHaveLength(1);
    expect(hawkAlpha(hawks[0])).toBe(1);
    hawks = run(boids, 60 * 2, { hawks });
    expect(hawks).toHaveLength(1);
    expect(hawkAlpha(hawks[0])).toBeLessThan(1);
    hawks = run(boids, 60 * 2, { hawks });
    expect(hawks).toHaveLength(0);
  });

  it("keeps at most MAX_HAWKS, dropping the oldest", () => {
    const random = seeded(5);
    let hawks: Hawk[] = [];
    for (let i = 0; i < MAX_HAWKS + 2; i++)
      hawks = addHawk(hawks, i * 10, 0, random);
    expect(hawks).toHaveLength(MAX_HAWKS);
    expect(hawks[0].x).toBe(20);
  });
});

describe("boidCount", () => {
  it("scales with area and is capped", () => {
    expect(boidCount(400, 300, false)).toBeLessThan(boidCount(800, 600, false));
    expect(boidCount(3840, 2160, false)).toBe(600);
    expect(boidCount(3840, 2160, true)).toBeLessThan(600);
    expect(boidCount(0, 0, false)).toBe(0);
  });
});

describe("seeded", () => {
  it("is reproducible and in [0, 1)", () => {
    const a = seeded(9);
    const b = seeded(9);
    for (let i = 0; i < 100; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
