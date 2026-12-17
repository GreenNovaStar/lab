import { createSurface } from "../../lib/canvas";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  SpatialGrid,
  addHawk,
  boidCount,
  createFlock,
  DEFAULT_PARAMS,
  hawkAlpha,
  seeded,
  step,
  type Boid,
  type Hawk,
} from "./flock";

/** Steps simulated before the reduced-motion still, enough for loose groups to form. */
const STILL_STEPS = 420;
/** Previews get no clicks, so a hawk drops in this often to show the scatter. */
const PREVIEW_HAWK_S = 7;
const BACKGROUND = "#0a0f1c";
/** Far-to-near tints; nearer boids are also larger and brighter. */
const TINTS = ["#3c5a86", "#6f97c4", "#bfe0ff"];
const HAWK_RGB = "255 128 64";
const bandOf = (b: Boid) =>
  Math.min(TINTS.length - 1, Math.floor(b.depth * TINTS.length));

const experiment: Experiment = {
  meta: {
    title: "Boids",
    description:
      "A few hundred birds flock by separation, alignment and cohesion. Move the cursor to scatter them, and click to drop a hawk that hunts the flock for a while.",
    tags: ["canvas", "physics", "pointer", "particles"],
    created: "2026-12-16",
  },

  mount(el, opts) {
    const { preview, reducedMotion } = opts;
    const random = Math.random;
    const grid = new SpatialGrid(DEFAULT_PARAMS.perception);
    let boids: Boid[] = [];
    let hawks: Hawk[] = [];
    let pointer: { x: number; y: number } | null = null;
    let nextPreviewHawk = 2;
    let loop: Loop | undefined;
    const scale = preview ? 0.75 : 1;

    const surface = createSurface(el, (w, h) => {
      const count = boidCount(w, h, preview);
      if (reducedMotion) {
        // Same seed every time so a resize re-forms the same-looking flock.
        boids = createFlock(count, w, h, seeded(16));
        for (let i = 0; i < STILL_STEPS; i++)
          step({
            boids,
            hawks,
            width: w,
            height: h,
            dt: 1 / 60,
            pointer,
            grid,
          });
      } else if (count > boids.length) {
        boids.push(...createFlock(count - boids.length, w, h, random));
      } else {
        boids.length = count;
        for (const b of boids) {
          b.x = Math.min(b.x, w);
          b.y = Math.min(b.y, h);
        }
      }
      loop?.redraw();
    });
    const { ctx } = surface;

    const draw = (w: number, h: number) => {
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(0, 0, w, h);
      ctx.lineCap = "round";

      // One path per depth band keeps style changes to a handful per frame.
      for (let band = 0; band < TINTS.length; band++) {
        const size = (3 + band * 1.6) * scale;
        ctx.strokeStyle = TINTS[band];
        ctx.fillStyle = TINTS[band];
        ctx.lineWidth = (0.6 + band * 0.4) * scale;

        // Short tail along the velocity reads as a motion trail.
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        for (const b of boids) {
          if (bandOf(b) !== band) continue;
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - b.vx * 0.07, b.y - b.vy * 0.07);
        }
        ctx.stroke();

        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        for (const b of boids) {
          if (bandOf(b) !== band) continue;
          const s = Math.hypot(b.vx, b.vy) || 1;
          const ux = b.vx / s;
          const uy = b.vy / s;
          ctx.moveTo(b.x + ux * size, b.y + uy * size);
          ctx.lineTo(
            b.x - ux * size * 0.7 - uy * size * 0.45,
            b.y - uy * size * 0.7 + ux * size * 0.45,
          );
          ctx.lineTo(
            b.x - ux * size * 0.7 + uy * size * 0.45,
            b.y - uy * size * 0.7 - ux * size * 0.45,
          );
          ctx.closePath();
        }
        ctx.fill();
      }

      for (const hk of hawks) {
        const a = hawkAlpha(hk);
        const s = Math.hypot(hk.vx, hk.vy) || 1;
        const ux = hk.vx / s;
        const uy = hk.vy / s;
        const size = 11 * scale;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgb(${HAWK_RGB} / ${0.35 * a})`;
        ctx.lineWidth = 2.5 * scale;
        ctx.beginPath();
        ctx.moveTo(hk.x, hk.y);
        ctx.lineTo(hk.x - hk.vx * 0.12, hk.y - hk.vy * 0.12);
        ctx.stroke();
        ctx.fillStyle = `rgb(${HAWK_RGB} / ${a})`;
        ctx.beginPath();
        ctx.moveTo(hk.x + ux * size, hk.y + uy * size);
        ctx.lineTo(
          hk.x - ux * size * 0.6 - uy * size * 0.8,
          hk.y - uy * size * 0.6 + ux * size * 0.8,
        );
        ctx.lineTo(hk.x - ux * size * 0.25, hk.y - uy * size * 0.25);
        ctx.lineTo(
          hk.x - ux * size * 0.6 + uy * size * 0.8,
          hk.y - uy * size * 0.6 - ux * size * 0.8,
        );
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    loop = startLoop((t, dt) => {
      const { width: w, height: h } = surface;
      if (preview && t >= nextPreviewHawk && hawks.length === 0) {
        // Enter from just outside a random side edge so it swoops in.
        const fromLeft = random() < 0.5;
        hawks = addHawk(
          hawks,
          fromLeft ? -10 : w + 10,
          h * (0.2 + random() * 0.6),
          random,
        );
        hawks[0].vx = Math.abs(hawks[0].vx) * (fromLeft ? 1 : -1);
        nextPreviewHawk = t + PREVIEW_HAWK_S + DEFAULT_PARAMS.hawkLife;
      }
      hawks = step({ boids, hawks, width: w, height: h, dt, pointer, grid });
      draw(w, h);
    }, opts);

    const toLocal = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onMove = (e: PointerEvent) => {
      pointer = toLocal(e);
    };
    const onLeave = () => {
      pointer = null;
    };
    const onDown = (e: PointerEvent) => {
      const at = toLocal(e);
      hawks = addHawk(hawks, at.x, at.y, random);
    };
    const listeners = [
      ["pointermove", onMove],
      ["pointerleave", onLeave],
      ["pointercancel", onLeave],
      ["pointerdown", onDown],
    ] as const;
    // The still frame can't react, so reduced motion gets no listeners either.
    const interactive = !preview && !reducedMotion;
    if (interactive) {
      // Keeps touch drags steering the flock instead of scrolling the page.
      el.style.touchAction = "none";
      for (const [type, fn] of listeners) el.addEventListener(type, fn);
    }

    return () => {
      loop?.stop();
      for (const [type, fn] of listeners) el.removeEventListener(type, fn);
      if (interactive) el.style.touchAction = "";
      surface.destroy();
    };
  },
};

export default experiment;
