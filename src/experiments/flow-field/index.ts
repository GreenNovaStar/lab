import { createSurface } from "../../lib/canvas";
import { startLoop } from "../../lib/loop";
import type { Experiment } from "../../types";
import { BrushField } from "./brush";

interface Particle {
  x: number;
  y: number;
  age: number;
  life: number;
}

/** Steps to simulate up front when motion is reduced, so the still frame shows trails. */
const STILL_STEPS = 240;
/** How strongly drawn strokes override the generated field (1 = equal weight). */
const STEER = 3;
/** Pointer travel (px) that turns a tap into a drag. */
const DRAG_THRESHOLD = 6;

const experiment: Experiment = {
  meta: {
    title: "Flow field",
    description:
      "Particles drift along an invisible current, leaving glowing trails. Drag to steer the current; tap to start fresh.",
    tags: ["canvas", "generative", "particles", "pointer"],
    created: "2026-12-04",
  },

  mount(el, opts) {
    let seed = Math.random() * 1000;
    let hue = Math.random() * 360;
    let particles: Particle[] = [];
    let ready = false;
    const brush = new BrushField(24, 70);

    const spawn = (p: Particle, w: number, h: number) => {
      p.x = Math.random() * w;
      p.y = Math.random() * h;
      p.age = 0;
      p.life = 2 + Math.random() * 4;
    };

    const surface = createSurface(el, (w, h) => {
      const count = Math.min(
        opts.preview ? 350 : 2200,
        Math.round((w * h) / 700),
      );
      particles = Array.from({ length: count }, () => {
        const p = { x: 0, y: 0, age: 0, life: 0 };
        spawn(p, w, h);
        p.age = Math.random() * p.life;
        return p;
      });
      brush.resize(w, h);
      // Resizing clears the canvas, so a still frame has to be re-simulated.
      if (ready && opts.reducedMotion) drawStill();
    });
    const { ctx } = surface;

    // Cheap layered sines instead of a noise library; smooth enough for a flow field.
    const angleAt = (x: number, y: number, t: number) =>
      (Math.sin(x * 0.0042 + seed) +
        Math.cos(y * 0.0051 - seed * 0.7) +
        Math.sin((x + y) * 0.0023 + t * 0.15 + seed * 0.3)) *
      Math.PI *
      0.75;

    const speed = opts.preview ? 45 : 70;
    let frame = 0;
    const step = (t: number, dt: number) => {
      const { width: w, height: h } = surface;
      // A light per-frame fade gives long trails, but 8-bit rounding stalls it
      // ~7 levels above the background, leaving a grey haze. A periodic stronger
      // fade pushes those leftovers down to an invisible level.
      frame++;
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0, 0, 0, ${frame % 8 === 0 ? 0.2 : 0.06})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineWidth = opts.preview ? 1 : 1.2;
      for (const p of particles) {
        const base = angleAt(p.x, p.y, t);
        const [bx, by] = brush.sample(p.x, p.y);
        const a = Math.atan2(
          Math.sin(base) + by * STEER,
          Math.cos(base) + bx * STEER,
        );
        const nx = p.x + Math.cos(a) * speed * dt;
        const ny = p.y + Math.sin(a) * speed * dt;
        ctx.strokeStyle = `hsl(${hue + a * 25} 75% 60% / 0.35)`;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        p.x = nx;
        p.y = ny;
        p.age += dt;
        if (p.age > p.life || nx < 0 || ny < 0 || nx > w || ny > h) {
          spawn(p, w, h);
        }
      }
    };

    const reshape = () => {
      seed = Math.random() * 1000;
      hue = (hue + 70 + Math.random() * 80) % 360;
      brush.clear();
    };

    let drag: { x: number; y: number; travel: number } | null = null;
    const local = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      drag = { ...local(e), travel: 0 };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const { x, y } = local(e);
      brush.stroke(drag.x, drag.y, x, y);
      drag.travel += Math.hypot(x - drag.x, y - drag.y);
      drag.x = x;
      drag.y = y;
      // Seed a few particles under the cursor so the stroke shows up immediately.
      for (let i = 0; i < 4; i++) {
        const p = particles[Math.floor(Math.random() * particles.length)];
        if (!p) break;
        p.x = x + (Math.random() - 0.5) * 30;
        p.y = y + (Math.random() - 0.5) * 30;
        p.age = 0;
      }
    };
    const onUp = () => {
      if (drag && drag.travel < DRAG_THRESHOLD) reshape();
      drag = null;
    };
    const onCancel = () => (drag = null);
    const listeners = [
      ["pointerdown", onDown],
      ["pointermove", onMove],
      ["pointerup", onUp],
      ["pointercancel", onCancel],
    ] as const;
    if (!opts.preview) {
      // Without this, touch drags would scroll or zoom the page instead of drawing.
      el.style.touchAction = "none";
      for (const [type, fn] of listeners) el.addEventListener(type, fn);
    }

    function drawStill() {
      for (let i = 0; i < STILL_STEPS; i++) step(i / 60, 1 / 60);
    }

    ready = true;
    let stop = () => {};
    if (opts.reducedMotion) drawStill();
    else stop = startLoop(step, opts).stop;

    return () => {
      stop();
      for (const [type, fn] of listeners) el.removeEventListener(type, fn);
      el.style.touchAction = "";
      surface.destroy();
    };
  },
};

export default experiment;
