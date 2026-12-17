import { createSurface } from "../../lib/canvas";
import { h } from "../../lib/dom";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  PRESETS,
  RAMP,
  buildRamp,
  createGrid,
  gridSize,
  paintLine,
  resample,
  seed,
  shade,
  step,
  type Grid,
} from "./sim";
import "./style.css";

interface Settings {
  cellPx: number;
  maxCells: number;
  stepsPerFrame: number;
  /** Steps run right after seeding, so the first frame already shows structure. */
  warmup: number;
}

// Cell caps bound the per-frame cost: cells × stepsPerFrame stays near 500k updates.
const FULL: Settings = {
  cellPx: 3,
  maxCells: 50_000,
  stepsPerFrame: 10,
  warmup: 80,
};
const PREVIEW: Settings = {
  cellPx: 3,
  maxCells: 9_000,
  stepsPerFrame: 12,
  warmup: 400,
};
// Reduced motion simulates once up front, so it uses coarser cells to keep that quick.
const STILL: Settings = {
  cellPx: 4,
  maxCells: 16_000,
  stepsPerFrame: 0,
  warmup: 2_500,
};

const BRUSH_CELLS = 3;

const experiment: Experiment = {
  meta: {
    title: "Reaction diffusion",
    description:
      "Gray-Scott chemistry grows coral, cells and fingerprints on its own. Drag to paint, pick a preset with the chips or P, and press R or double-click to reseed.",
    tags: ["canvas", "generative", "pointer", "color"],
    created: "2026-12-16",
  },

  mount(el, opts) {
    const { preview, reducedMotion } = opts;
    const settings = reducedMotion ? STILL : preview ? PREVIEW : FULL;
    const random = Math.random;
    const lut = buildRamp(RAMP);
    let presetIndex = 0;
    let grid: Grid | undefined;
    let loop: Loop | undefined;

    const buffer = document.createElement("canvas");
    const bctx = buffer.getContext("2d");
    let image: ImageData | undefined;

    const resizeBuffer = (g: Grid) => {
      buffer.width = g.cols;
      buffer.height = g.rows;
      const img = bctx?.createImageData(g.cols, g.rows);
      // Guarded so a stubbed or missing canvas (as in tests) just skips drawing.
      image = img && img.data instanceof Uint8ClampedArray ? img : undefined;
    };

    const reseed = () => {
      if (!grid) return;
      seed(grid, random);
      step(grid, PRESETS[presetIndex], settings.warmup);
      loop?.redraw();
    };

    const surface = createSurface(el, (w, hgt) => {
      if (!w || !hgt) return;
      const { cols, rows } = gridSize(
        w,
        hgt,
        settings.cellPx,
        settings.maxCells,
      );
      if (grid && grid.cols === cols && grid.rows === rows) {
        loop?.redraw();
        return;
      }
      if (grid && !reducedMotion) {
        // Keep the grown pattern rather than starting over on every resize.
        grid = resample(grid, cols, rows);
        resizeBuffer(grid);
      } else {
        grid = createGrid(cols, rows);
        resizeBuffer(grid);
        reseed();
      }
      loop?.redraw();
    });
    const { ctx, canvas } = surface;

    const draw = () => {
      const { width: w, height: hgt } = surface;
      if (!grid || !w || !hgt) return;
      if (image && bctx) {
        shade(grid, lut, image.data);
        bctx.putImageData(image, 0, 0);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(buffer, 0, 0, w, hgt);
    };

    loop = startLoop(() => {
      if (grid && settings.stepsPerFrame)
        step(grid, PRESETS[presetIndex], settings.stepsPerFrame);
      draw();
    }, opts);

    if (preview) {
      return () => {
        loop?.stop();
        surface.destroy();
      };
    }

    const chips = PRESETS.map((p, i) =>
      h("button", {
        type: "button",
        className: "rd-chip",
        textContent: p.name,
        title: `${p.name} (${i + 1})`,
        onclick: () => choose(i),
      }),
    );
    const bar = h("div", { className: "rd-chips" }, ...chips);
    el.append(bar);

    function choose(i: number) {
      presetIndex = (i + PRESETS.length) % PRESETS.length;
      markChips();
      // A still can't morph into the new pattern, so grow it afresh.
      if (reducedMotion) reseed();
    }
    function markChips() {
      chips.forEach((c, j) =>
        c.setAttribute("aria-pressed", String(j === presetIndex)),
      );
    }
    markChips();

    let last: { x: number; y: number } | null = null;
    const toCell = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const g = grid;
      if (!g || !rect.width || !rect.height) return null;
      return {
        x: ((e.clientX - rect.left) / rect.width) * g.cols,
        y: ((e.clientY - rect.top) / rect.height) * g.rows,
      };
    };
    const brush = (
      from: { x: number; y: number },
      to: { x: number; y: number },
    ) => {
      if (!grid) return;
      paintLine(grid, from.x, from.y, to.x, to.y, BRUSH_CELLS);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const p = toCell(e);
      if (!p) return;
      canvas.setPointerCapture?.(e.pointerId);
      brush(p, p);
      last = p;
    };
    const onMove = (e: PointerEvent) => {
      if (!last) return;
      const p = toCell(e);
      if (!p) return;
      brush(last, p);
      last = p;
    };
    const onUp = () => {
      last = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "r") reseed();
      else if (key === "p") choose(presetIndex + (e.shiftKey ? -1 : 1));
      else if (/^[1-9]$/.test(key) && Number(key) <= PRESETS.length)
        choose(Number(key) - 1);
    };

    // A still has nothing to paint into, so only the full animated view takes strokes.
    if (!reducedMotion) {
      canvas.addEventListener("pointerdown", onDown);
      canvas.style.touchAction = "none";
      canvas.style.cursor = "crosshair";
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);
    }
    canvas.addEventListener("dblclick", reseed);
    window.addEventListener("keydown", onKey);

    return () => {
      loop?.stop();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("dblclick", reseed);
      window.removeEventListener("keydown", onKey);
      bar.remove();
      surface.destroy();
    };
  },
};

export default experiment;
