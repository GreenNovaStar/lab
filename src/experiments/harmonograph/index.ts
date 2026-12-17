import { createSurface } from "../../lib/canvas";
import { h } from "../../lib/dom";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  finishTime,
  isFinished,
  nudge,
  randomHarmonograph,
  stretchPen,
  type Stretch,
} from "./pendulum";

const PAPER = "#17130f";
/** Warm inks; each new drawing picks one. */
const INKS = [
  "rgb(255 196 128 / 0.3)",
  "rgb(240 150 96 / 0.3)",
  "rgb(255 222 170 / 0.26)",
  "rgb(228 120 100 / 0.3)",
];
/** Points per stroke. Separate strokes let overlapping passes build up density. */
const CHUNK = 48;
/** Real seconds to rest on a finished drawing before starting the next. */
const PAUSE_S = 2;
/** Upper bound on pen sub-steps per frame, so a slow frame can't snowball. */
const MAX_STEPS = 600;

const experiment: Experiment = {
  meta: {
    title: "Harmonograph",
    description:
      "Decaying pendulums trace slowly fading Lissajous curves like an old drawing machine. Drag to nudge the pendulums, double-click for a new drawing, press S to save a PNG.",
    tags: ["canvas", "generative", "pointer"],
    created: "2026-12-16",
  },

  mount(el, opts) {
    const { preview, reducedMotion } = opts;
    const random = Math.random;
    // Drawing time per real second, and pen step in drawing time.
    const speed = preview ? 9 : 2.6;
    const step = preview ? 0.02 : 0.003;
    const lineWidth = preview ? 0.6 : 0.75;

    let segments: Stretch[] = [];
    let ink = INKS[0];
    // Drawing time the pen has reached.
    let tPen = 0;
    let restUntil = -1;
    let clock = 0;
    let loop: Loop | undefined;

    const surface = createSurface(el, () => {
      // A resize wipes the canvas; replay what was drawn at the new size.
      // The first call comes before setup finishes, which paints its own paper.
      if (!loop) return;
      if (reducedMotion) loop.redraw();
      else replay();
    });
    const { ctx } = surface;

    const radius = () => Math.min(surface.width, surface.height) * 0.44;

    const paper = () => {
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, surface.width, surface.height);
    };

    /** Strokes the pen path of `stretch` from t0 to t1. */
    const trace = (stretch: Stretch, t0: number, t1: number, dt: number) => {
      if (t1 <= t0) return;
      const cx = surface.width / 2;
      const cy = surface.height / 2;
      const r = radius();
      ctx.strokeStyle = ink;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = "round";
      let p = stretchPen(stretch, t0);
      let t = t0;
      while (t < t1) {
        ctx.beginPath();
        ctx.moveTo(cx + p.x * r, cy + p.y * r);
        for (let i = 0; i < CHUNK && t < t1; i++) {
          t = Math.min(t + dt, t1);
          p = stretchPen(stretch, t);
          ctx.lineTo(cx + p.x * r, cy + p.y * r);
        }
        ctx.stroke();
      }
    };

    const replay = () => {
      if (!surface.width || !surface.height) return;
      paper();
      segments.forEach((s, i) => {
        const end = segments[i + 1]?.from ?? tPen;
        // A coarser step keeps a full replay affordable.
        trace(s, s.from, end, Math.max(step, 0.006));
      });
    };

    const newDrawing = () => {
      segments = [{ from: 0, machine: randomHarmonograph(random) }];
      ink = INKS[Math.floor(random() * INKS.length)];
      tPen = 0;
      restUntil = -1;
      if (reducedMotion) {
        const s = segments[0];
        tPen = Math.min(finishTime(s.machine), 2000);
      }
      // Before the loop exists only the paper is due; the loop's first frame draws the rest.
      if (loop) replay();
      else paper();
    };

    const current = () => segments[segments.length - 1].machine;

    newDrawing();

    loop = startLoop((t, dt) => {
      clock = t;
      if (reducedMotion) {
        replay();
        return;
      }
      if (restUntil >= 0) {
        if (t >= restUntil) newDrawing();
        return;
      }
      const stretch = segments[segments.length - 1];
      const target = tPen + Math.min(speed * dt, MAX_STEPS * step);
      trace(stretch, tPen, target, step);
      tPen = target;
      if (isFinished(stretch.machine, tPen)) restUntil = t + PAUSE_S;
    }, opts);

    let drag: { x: number; y: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = radius() || 1;
      const dx = (e.clientX - drag.x) / r;
      const dy = (e.clientY - drag.y) / r;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (!dx && !dy) return;
      // A push revives a resting drawing instead of letting it be replaced.
      restUntil = -1;
      const machine = nudge(current(), tPen, dx, dy);
      const last = segments[segments.length - 1];
      // Several moves within one frame fold into a single segment.
      if (last.from === tPen) last.machine = machine;
      else segments.push({ from: tPen, machine, prev: last });
    };
    const onUp = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) drag = null;
    };
    const onDouble = (e: MouseEvent) => {
      e.preventDefault();
      newDrawing();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "s" && e.key !== "S") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      h("a", {
        href: surface.canvas.toDataURL("image/png"),
        download: `harmonograph-${Math.round(clock * 1000)}.png`,
      }).click();
    };

    if (!preview) {
      window.addEventListener("keydown", onKey);
      el.addEventListener("dblclick", onDouble);
      if (!reducedMotion) {
        el.addEventListener("pointerdown", onDown);
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", onUp);
        el.addEventListener("pointercancel", onUp);
      }
    }

    return () => {
      loop?.stop();
      window.removeEventListener("keydown", onKey);
      el.removeEventListener("dblclick", onDouble);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      surface.destroy();
    };
  },
};

export default experiment;
