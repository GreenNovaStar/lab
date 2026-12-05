import { createSurface } from "../../lib/canvas";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";

interface Dot {
  hx: number;
  hy: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
}

const STIFFNESS = 38;
const DAMPING = 7;
/** Seconds without pointer movement before the autopilot takes over again. */
const IDLE_S = 2.5;

const experiment: Experiment = {
  meta: {
    title: "Dot field",
    description:
      "A grid of springy dots that shy away from your cursor. Click to send a shockwave.",
    tags: ["canvas", "physics", "pointer"],
    created: "2026-12-04",
  },

  mount(el, opts) {
    const spacing = opts.preview ? 14 : 22;
    const radius = opts.preview ? 55 : 130;
    let dots: Dot[] = [];
    let loop: Loop | undefined;

    const surface = createSurface(el, (w, h) => {
      dots = [];
      const cols = Math.floor(w / spacing);
      const rows = Math.floor(h / spacing);
      const x0 = (w - (cols - 1) * spacing) / 2;
      const y0 = (h - (rows - 1) * spacing) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          dots.push({
            hx: x0 + c * spacing,
            hy: y0 + r * spacing,
            ox: 0,
            oy: 0,
            vx: 0,
            vy: 0,
          });
        }
      }
      loop?.redraw();
    });
    const { ctx } = surface;

    const pointer = { x: -1e4, y: -1e4, lastMove: -Infinity };
    let clock = 0;
    const toLocal = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onMove = (e: PointerEvent) => {
      Object.assign(pointer, toLocal(e), { lastMove: clock });
    };
    const onLeave = () => (pointer.lastMove = -Infinity);
    const onDown = (e: PointerEvent) => {
      const p = toLocal(e);
      for (const d of dots) {
        const dx = d.hx + d.ox - p.x;
        const dy = d.hy + d.oy - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        const kick = 900 * Math.exp(-dist / 260);
        d.vx += (dx / dist) * kick;
        d.vy += (dy / dist) * kick;
      }
    };
    if (!opts.preview) {
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerleave", onLeave);
      el.addEventListener("pointerdown", onDown);
    }

    loop = startLoop((t, dt) => {
      clock = t;
      const { width: w, height: h } = surface;

      let px = pointer.x;
      let py = pointer.y;
      if (t - pointer.lastMove > IDLE_S) {
        // Autopilot: wander a Lissajous path so the piece is alive without input.
        px = w / 2 + Math.sin(t * 0.7) * w * 0.35;
        py = h / 2 + Math.sin(t * 1.1 + 1) * h * 0.3;
      }

      ctx.fillStyle = "#0c0d10";
      ctx.fillRect(0, 0, w, h);

      for (const d of dots) {
        const dx = d.hx + d.ox - px;
        const dy = d.hy + d.oy - py;
        const dist = Math.hypot(dx, dy);
        let ax = -STIFFNESS * d.ox - DAMPING * d.vx;
        let ay = -STIFFNESS * d.oy - DAMPING * d.vy;
        if (dist < radius && dist > 0.01) {
          const push = (1 - dist / radius) ** 2 * 4200;
          ax += (dx / dist) * push;
          ay += (dy / dist) * push;
        }
        d.vx += ax * dt;
        d.vy += ay * dt;
        d.ox += d.vx * dt;
        d.oy += d.vy * dt;

        const disp = Math.min(Math.hypot(d.ox, d.oy) / spacing, 1.5);
        ctx.fillStyle = `hsl(${38 - disp * 30} ${20 + disp * 60}% ${45 + disp * 25}%)`;
        ctx.beginPath();
        ctx.arc(
          d.hx + d.ox,
          d.hy + d.oy,
          (opts.preview ? 1.3 : 1.8) + disp * 2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }, opts);

    return () => {
      loop?.stop();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerdown", onDown);
      surface.destroy();
    };
  },
};

export default experiment;
