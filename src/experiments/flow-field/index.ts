import { createSurface } from "../../lib/canvas";
import { startLoop } from "../../lib/loop";
import type { Experiment } from "../../types";

interface Particle {
  x: number;
  y: number;
  age: number;
  life: number;
}

const BG = "#0c0d10";
/** Steps to simulate up front when motion is reduced, so the still frame shows trails. */
const STILL_STEPS = 240;

const experiment: Experiment = {
  meta: {
    title: "Flow field",
    description:
      "Particles drift along an invisible current, leaving glowing trails. Click to reshape the field.",
    tags: ["canvas", "generative", "particles"],
    created: "2026-12-04",
  },

  mount(el, opts) {
    let seed = Math.random() * 1000;
    let hue = Math.random() * 360;
    let particles: Particle[] = [];
    let ready = false;

    const spawn = (p: Particle, w: number, h: number) => {
      p.x = Math.random() * w;
      p.y = Math.random() * h;
      p.age = 0;
      p.life = 2 + Math.random() * 4;
    };

    const surface = createSurface(el, (w, h, ctx) => {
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
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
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
    const step = (t: number, dt: number) => {
      const { width: w, height: h } = surface;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(12, 13, 16, 0.07)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineWidth = opts.preview ? 1 : 1.2;
      for (const p of particles) {
        const a = angleAt(p.x, p.y, t);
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

    const onDown = () => {
      seed = Math.random() * 1000;
      hue = (hue + 70 + Math.random() * 80) % 360;
    };
    if (!opts.preview) el.addEventListener("pointerdown", onDown);

    function drawStill() {
      for (let i = 0; i < STILL_STEPS; i++) step(i / 60, 1 / 60);
    }

    ready = true;
    let stop = () => {};
    if (opts.reducedMotion) drawStill();
    else stop = startLoop(step, opts).stop;

    return () => {
      stop();
      el.removeEventListener("pointerdown", onDown);
      surface.destroy();
    };
  },
};

export default experiment;
