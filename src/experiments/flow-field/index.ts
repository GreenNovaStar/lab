import { createSurface, type Surface } from "../../lib/canvas";
import { startLoop } from "../../lib/loop";
import type { Experiment } from "../../types";
import { PathField } from "./path-field";

interface Particle {
  x: number;
  y: number;
  age: number;
  life: number;
}

/** Steps to simulate up front when motion is reduced, so the still frame shows trails. */
const STILL_STEPS = 240;
/** How much a drawn path overrides the generated field; below 1 keeps a little organic wobble. */
const DRAWN_WEIGHT = 0.92;
/** Pointer travel (px) that turns a tap into a drag. */
const DRAG_THRESHOLD = 6;
/** Share of respawning particles placed on the drawn path, so its shape fills in. */
const FEED = 0.35;
/** Extra speed right on the drawn path (1 = twice as fast). */
const CURRENT_BOOST = 1;
/** Guide line opacity while drawing; it fades out as the flow settles onto it. */
const GUIDE_ALPHA = 0.75;

const experiment: Experiment = {
  meta: {
    title: "Flow field",
    description:
      "Particles drift along an invisible current, leaving glowing trails. Draw a path to set a new destination and the flow gradually reshapes to follow it; tap to start fresh.",
    tags: ["canvas", "generative", "particles", "pointer"],
    created: "2026-12-04",
  },

  mount(el, opts) {
    let seed = Math.random() * 1000;
    let hue = Math.random() * 360;
    let particles: Particle[] = [];
    let ready = false;
    const field = new PathField(28);

    const spawn = (p: Particle, w: number, h: number) => {
      // Feed the new path gradually, in step with the flow shifting onto it.
      const onPath =
        Math.random() < FEED * field.progress ? field.randomPoint() : null;
      [p.x, p.y] = onPath ?? [Math.random() * w, Math.random() * h];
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
      field.resize(w, h);
      // Resizing clears the canvas, so a still frame has to be re-simulated.
      if (ready && opts.reducedMotion) drawStill();
    });
    const { ctx } = surface;
    // The guide line goes on its own canvas, cleared every frame, so it doesn't
    // smear into the particle trails.
    const overlay = opts.preview ? null : createSurface(el);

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
      field.update(dt);
      // A light per-frame fade gives long trails, but 8-bit rounding stalls it
      // ~7 levels above the background, leaving a grey haze. A periodic stronger
      // fade pushes those leftovers down to an invisible level.
      frame++;
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0, 0, 0, ${frame % 8 === 0 ? 0.2 : 0.06})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const baseWidth = opts.preview ? 1 : 1.2;
      for (const p of particles) {
        const base = angleAt(p.x, p.y, t);
        // Where a path has been drawn, its field takes over from the generated one.
        const drawn = field.sample(p.x, p.y);
        const k = DRAWN_WEIGHT * Math.min(Math.hypot(drawn.x, drawn.y), 1);
        const a = Math.atan2(
          Math.sin(base) * (1 - k) + drawn.y * DRAWN_WEIGHT,
          Math.cos(base) * (1 - k) + drawn.x * DRAWN_WEIGHT,
        );
        // Particles on the path itself run faster and glow so the shape reads clearly.
        const m = drawn.glow;
        const v = speed * (1 + m * CURRENT_BOOST) * dt;
        const nx = p.x + Math.cos(a) * v;
        const ny = p.y + Math.sin(a) * v;
        ctx.lineWidth = baseWidth + m;
        ctx.strokeStyle = `hsl(${hue + a * 25} 80% ${60 + m * 12}% / ${0.35 + m * 0.4})`;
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
      if (overlay) drawGuide(overlay, w, h);
    };

    const drawGuide = (layer: Surface, w: number, h: number) => {
      const g = layer.ctx;
      g.clearRect(0, 0, w, h);
      const drafting = field.draftPoints.length >= 4;
      const pts = drafting ? field.draftPoints : field.pathPoints;
      const alpha = drafting ? GUIDE_ALPHA : GUIDE_ALPHA * (1 - field.progress);
      if (pts.length < 4 || alpha < 0.01) return;

      const color = `hsl(${hue} 85% 72% / ${alpha})`;
      g.save();
      g.strokeStyle = color;
      g.fillStyle = color;
      g.lineWidth = 2;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.shadowColor = color;
      g.shadowBlur = 10;
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.stroke();

      // Arrowhead showing which way the new flow will run. Aim from a few points
      // back so a jittery final pointer move doesn't skew it.
      const n = pts.length;
      const back = Math.max(0, n - 8);
      const ex = pts[n - 2];
      const ey = pts[n - 1];
      const ang = Math.atan2(ey - pts[back + 1], ex - pts[back]);
      const size = 12;
      g.beginPath();
      g.moveTo(
        ex + Math.cos(ang) * size * 0.6,
        ey + Math.sin(ang) * size * 0.6,
      );
      g.lineTo(
        ex + Math.cos(ang + 2.5) * size,
        ey + Math.sin(ang + 2.5) * size,
      );
      g.lineTo(
        ex + Math.cos(ang - 2.5) * size,
        ey + Math.sin(ang - 2.5) * size,
      );
      g.closePath();
      g.fill();
      g.restore();
    };

    const reshape = () => {
      seed = Math.random() * 1000;
      hue = (hue + 70 + Math.random() * 80) % 360;
      field.clear();
    };

    let drag: { x: number; y: number; drawing: boolean } | null = null;
    const local = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      drag = { ...local(e), drawing: false };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const { x, y } = local(e);
      if (!drag.drawing) {
        // Only start a new drawing once this is clearly a drag, not a tap.
        if (Math.hypot(x - drag.x, y - drag.y) < DRAG_THRESHOLD) return;
        drag.drawing = true;
        field.begin(drag.x, drag.y);
      }
      field.extend(x, y);
      drag.x = x;
      drag.y = y;
      // Sprinkle a little colour under the cursor; it drifts off with the current flow.
      for (let i = 0; i < 4; i++) {
        const p = particles[Math.floor(Math.random() * particles.length)];
        if (!p) break;
        p.x = x + (Math.random() - 0.5) * 20;
        p.y = y + (Math.random() - 0.5) * 20;
        p.age = 0;
      }
    };
    const onUp = () => {
      if (drag?.drawing) field.commit();
      else if (drag) reshape();
      drag = null;
    };
    const onCancel = () => {
      field.cancel();
      drag = null;
    };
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
      overlay?.destroy();
      surface.destroy();
    };
  },
};

export default experiment;
