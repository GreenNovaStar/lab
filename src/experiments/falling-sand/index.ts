import { createSurface } from "../../lib/canvas";
import { h } from "../../lib/dom";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  EMPTY,
  FIRE,
  SAND,
  WALL,
  WATER,
  buildPalette,
  buildScene,
  clearGrid,
  count,
  createGrid,
  paint,
  paintLine,
  resizeGrid,
  settle,
  step,
  type Grid,
  type Material,
} from "./sand";
import "./style.css";

/** Keeps the per-step cost bounded on very large screens. */
const MAX_CELLS = 90_000;
const STEPS_PER_S = 60;
const MAX_STEPS_PER_FRAME = 3;
const MIN_BRUSH = 1;
const MAX_BRUSH = 20;
/** Previews start over once the spouts have filled this much of the grid. */
const PREVIEW_FULL = 0.55;

const TOOLS: { key: string; label: string; material: Material }[] = [
  { key: "1", label: "Sand", material: SAND },
  { key: "2", label: "Water", material: WATER },
  { key: "3", label: "Wall", material: WALL },
  { key: "4", label: "Eraser", material: EMPTY },
];

const experiment: Experiment = {
  meta: {
    title: "Falling sand",
    description:
      "A pixel sandbox where sand piles, water levels out and grains sink through pools. Click and drag to pour, pick a material with the chips or keys 1–4, scroll or [ ] to resize the brush, C to clear.",
    tags: ["canvas", "physics", "pointer"],
    created: "2026-12-16",
  },

  mount(el, opts) {
    const { preview, reducedMotion } = opts;
    const random = Math.random;
    const cellBase = preview ? 3 : 4;
    const palette = buildPalette();

    const root = h("div", { className: "fs" });
    el.append(root);

    let grid: Grid | undefined;
    let cell = cellBase;
    let loop: Loop | undefined;
    const off = document.createElement("canvas");
    let offCtx: CanvasRenderingContext2D | null = null;
    let image: ImageData | undefined;
    let pixels = new Uint32Array(0);

    const fitGrid = (w: number, hgt: number) => {
      cell = Math.max(cellBase, Math.ceil(Math.sqrt((w * hgt) / MAX_CELLS)));
      const gw = Math.max(1, Math.ceil(w / cell));
      const gh = Math.max(1, Math.ceil(hgt / cell));
      if (!grid) {
        grid = createGrid(gw, gh);
        buildScene(grid, random);
        if (reducedMotion) settle(grid, random, 300);
      } else if (grid.width !== gw || grid.height !== gh) {
        grid = resizeGrid(grid, gw, gh);
        if (reducedMotion) settle(grid, random, 300);
      } else return;
      off.width = gw;
      off.height = gh;
      offCtx = off.getContext("2d");
      const img = offCtx?.createImageData(gw, gh);
      // Only a real ImageData exposes pixel bytes; anything else gets a private buffer.
      if (img && img.data instanceof Uint8ClampedArray) {
        image = img;
        pixels = new Uint32Array(img.data.buffer);
      } else {
        image = undefined;
        pixels = new Uint32Array(gw * gh);
      }
    };

    const surface = createSurface(root, (w, hgt) => {
      fitGrid(w, hgt);
      loop?.redraw();
    });
    const { ctx } = surface;

    let material: Material = SAND;
    let brush = preview ? 2 : 4;
    // Pointer position in CSS px; null when the pointer isn't over the canvas.
    let hover: { x: number; y: number } | null = null;
    let pouring = false;

    const render = () => {
      if (!grid) return;
      const { cells, shade, life } = grid;
      for (let i = 0; i < cells.length; i++) {
        const m = cells[i];
        const s = m === FIRE ? Math.min(255, life[i] * 7) : shade[i];
        pixels[i] = palette[(m << 8) | s];
      }
      if (image) offCtx?.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, grid.width * cell, grid.height * cell);
      if (hover && !preview) {
        ctx.strokeStyle = "rgb(255 255 255 / 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(hover.x, hover.y, (brush + 0.5) * cell, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const density = () => (material === FIRE ? 0.35 : 0.45);
    const toCell = (p: { x: number; y: number }) => ({
      x: p.x / cell,
      y: p.y / cell,
    });

    let spoutT = 0;
    const attract = () => {
      if (!grid) return;
      const { width: gw, height: gh } = grid;
      spoutT += 1;
      const sway = Math.sin(spoutT * 0.02) * gw * 0.08;
      const r = Math.max(1, gw * 0.015);
      paint(grid, gw * 0.3 + sway, 1, r, SAND, random, 0.5);
      paint(grid, gw * 0.72 - sway, 1, r, WATER, random, 0.5);
      if (count(grid, EMPTY) < gw * gh * (1 - PREVIEW_FULL))
        buildScene(grid, random);
    };

    let acc = 0;
    loop = startLoop((_, dt) => {
      if (!grid) return;
      if (!reducedMotion) {
        acc = Math.min(acc + dt * STEPS_PER_S, MAX_STEPS_PER_FRAME);
        while (acc >= 1) {
          acc -= 1;
          if (preview) attract();
          // A held pointer keeps pouring loose materials, like a tap left open.
          if (pouring && hover && material !== WALL && material !== EMPTY) {
            const c = toCell(hover);
            paint(grid, c.x, c.y, brush, material, random, density() * 0.4);
          }
          step(grid, random);
        }
      }
      render();
    }, opts);

    const local = (e: PointerEvent | WheelEvent) => {
      const rect = root.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    // Under reduced motion nothing animates, so input just updates the still frame.
    const refresh = () => {
      if (reducedMotion) loop?.redraw();
    };

    const onDown = (e: PointerEvent) => {
      if (!grid || e.button !== 0) return;
      pouring = true;
      hover = local(e);
      surface.canvas.setPointerCapture?.(e.pointerId);
      const c = toCell(hover);
      paint(grid, c.x, c.y, brush, material, random, density());
      refresh();
    };
    const onMove = (e: PointerEvent) => {
      const prev = hover;
      hover = local(e);
      if (pouring && grid && prev) {
        const a = toCell(prev);
        const b = toCell(hover);
        paintLine(grid, a.x, a.y, b.x, b.y, brush, material, random, density());
      }
      refresh();
    };
    const onUp = () => {
      if (!pouring) return;
      pouring = false;
      // Let everything drop into place at once rather than animating it.
      if (reducedMotion && grid) settle(grid, random);
      refresh();
    };
    const onLeave = () => {
      if (!pouring) hover = null;
      refresh();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      resize(e.deltaY < 0 ? 1 : -1);
      hover = local(e);
    };

    const chips = TOOLS.map((tool) => {
      const chip = h(
        "button",
        {
          type: "button",
          className: `fs-chip fs-chip--${tool.label.toLowerCase()}`,
          title: `${tool.label} (${tool.key})`,
        },
        h("span", { className: "fs-swatch" }),
        tool.label,
      );
      chip.addEventListener("click", () => select(tool.material));
      return chip;
    });
    const sizeLabel = h("span", { className: "fs-size" });

    function select(next: Material) {
      material = next;
      TOOLS.forEach((tool, i) =>
        chips[i].setAttribute("aria-pressed", String(tool.material === next)),
      );
    }
    function resize(delta: number) {
      brush = Math.min(MAX_BRUSH, Math.max(MIN_BRUSH, brush + delta));
      sizeLabel.textContent = `Brush ${brush}`;
      refresh();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tool = TOOLS.find((t) => t.key === e.key);
      if (tool) select(tool.material);
      // Not on the chips: a small surprise for whoever tries the next key.
      else if (e.key === "5") select(FIRE);
      else if (e.key === "[") resize(-1);
      else if (e.key === "]") resize(1);
      else if (e.key === "c" || e.key === "C") {
        if (grid) clearGrid(grid);
        refresh();
      } else return;
      e.preventDefault();
    };

    if (!preview) {
      root.append(h("div", { className: "fs-tools" }, ...chips, sizeLabel));
      select(SAND);
      resize(0);
      // Without this, touch drags would scroll the page instead of pouring.
      surface.canvas.style.touchAction = "none";
      surface.canvas.addEventListener("pointerdown", onDown);
      surface.canvas.addEventListener("pointermove", onMove);
      surface.canvas.addEventListener("pointerup", onUp);
      surface.canvas.addEventListener("pointercancel", onUp);
      surface.canvas.addEventListener("pointerleave", onLeave);
      surface.canvas.addEventListener("wheel", onWheel, { passive: false });
      window.addEventListener("keydown", onKey);
    }

    return () => {
      loop?.stop();
      surface.canvas.removeEventListener("pointerdown", onDown);
      surface.canvas.removeEventListener("pointermove", onMove);
      surface.canvas.removeEventListener("pointerup", onUp);
      surface.canvas.removeEventListener("pointercancel", onUp);
      surface.canvas.removeEventListener("pointerleave", onLeave);
      surface.canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      surface.destroy();
      root.remove();
    };
  },
};

export default experiment;
