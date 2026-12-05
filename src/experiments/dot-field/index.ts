import { createSurface } from "../../lib/canvas";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import { rippleForce, type RippleShape } from "./ripple";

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
/** Rapid clicking keeps at most this many rings alive, bounding per-frame cost. */
const MAX_RIPPLES = 12;
/** Gallery previews fire a ripple this often so the effect is visible without input. */
const PREVIEW_RIPPLE_S = 2.2;

const FULL_RIPPLE: RippleShape = {
  speed: 520,
  band: 55,
  strength: 9_000,
  decay: 0.9,
  life: 3,
};
const PREVIEW_RIPPLE: RippleShape = {
  ...FULL_RIPPLE,
  speed: 240,
  band: 28,
  strength: 5_000,
};

const experiment: Experiment = {
  meta: {
    title: "Dot field",
    description:
      "A rainbow grid of springy dots that shy away from your cursor. Click to send a ripple outward.",
    tags: ["canvas", "physics", "pointer", "color"],
    created: "2026-12-04",
  },

  mount(el, opts) {
    const spacing = opts.preview ? 14 : 22;
    const radius = opts.preview ? 55 : 130;
    let dots: Dot[] = [];
    let loop: Loop | undefined;
    const ripple = opts.preview ? PREVIEW_RIPPLE : FULL_RIPPLE;
    let ripples: { x: number; y: number; born: number }[] = [];
    let nextAutoRipple = 0.6;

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

    // Parked far off-canvas when there's no pointer, so it pushes nothing.
    const OFF = -1e4;
    const pointer = { x: OFF, y: OFF };
    let clock = 0;
    const toLocal = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onMove = (e: PointerEvent) => {
      Object.assign(pointer, toLocal(e));
    };
    const onLeave = () => Object.assign(pointer, { x: OFF, y: OFF });
    const onDown = (e: PointerEvent) => {
      ripples.push({ ...toLocal(e), born: clock });
      if (ripples.length > MAX_RIPPLES) ripples.shift();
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
      if (opts.preview) {
        // Gallery thumbnails get no input, so a wandering cursor shows them off.
        // The full view stays still until the user moves.
        px = w / 2 + Math.sin(t * 0.7) * w * 0.35;
        py = h / 2 + Math.sin(t * 1.1 + 1) * h * 0.3;
      }

      if (opts.preview && t >= nextAutoRipple) {
        ripples.push({
          x: w * (0.2 + Math.random() * 0.6),
          y: h * (0.2 + Math.random() * 0.6),
          born: t,
        });
        nextAutoRipple = t + PREVIEW_RIPPLE_S;
      }
      ripples = ripples.filter((r) => t - r.born <= ripple.life);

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
        for (const r of ripples) {
          const rx = d.hx - r.x;
          const ry = d.hy - r.y;
          const rd = Math.hypot(rx, ry);
          if (rd < 0.01) continue;
          const f = rippleForce(rd, t - r.born, ripple);
          ax += (rx / rd) * f;
          ay += (ry / rd) * f;
        }
        d.vx += ax * dt;
        d.vy += ay * dt;
        d.ox += d.vx * dt;
        d.oy += d.vy * dt;

        const disp = Math.min(Math.hypot(d.ox, d.oy) / spacing, 1.5);
        // Diagonal rainbow bands drift slowly; dots dim at rest and glow when disturbed.
        const hue = (d.hx * 0.25 + d.hy * 0.15 - t * 40) % 360;
        ctx.fillStyle = `hsl(${hue} ${55 + disp * 30}% ${32 + disp * 30}%)`;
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
