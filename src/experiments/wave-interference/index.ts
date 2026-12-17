import { createSurface } from "../../lib/canvas";
import { h } from "../../lib/dom";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  buildPalette,
  gridFor,
  hitTest,
  paletteIndex,
  phasedArray,
  precompute,
  sampleField,
  wavenumber,
  type Grid,
  type Mode,
  type Source,
  type SourceTable,
  type Wave,
} from "./field";
import "./style.css";

const MAX_SOURCES = 8;
/** Caps per-frame work (samples × sources) on big screens. */
const MAX_CELLS = 36_000;
const PALETTE_SIZE = 512;
const PHASED_COUNT = 8;
const HIT_RADIUS = 16;

const experiment: Experiment = {
  meta: {
    title: "Wave interference",
    description:
      "Circular waves from point sources interfere into shifting moiré fringes. Click to add a source, drag to move one, double- or right-click to remove it, and press M to switch to intensity.",
    tags: ["canvas", "physics", "pointer", "color"],
    created: "2026-12-16",
  },

  mount(el, opts) {
    const { preview } = opts;
    const wavelength = preview ? 16 : 30;
    const wave: Wave = {
      amplitude: 1,
      wavenumber: wavenumber(wavelength),
      omega: Math.PI * 2 * (preview ? 0.9 : 0.7),
      falloff: wavelength * 6,
    };
    const step = preview ? 5 : 4;

    const root = h("div", { className: "wi" });
    el.append(root);
    const hint = preview
      ? undefined
      : h(
          "div",
          { className: "wi-hint" },
          "click: add · drag: move · double/right-click: remove · M: ",
          h("span", { className: "wi-mode" }, "amplitude"),
        );
    if (hint) root.append(hint);
    const modeLabel = hint?.querySelector<HTMLElement>(".wi-mode");

    let mode: Mode = "amplitude";
    let palette = buildPalette(mode, PALETTE_SIZE);
    let sources: Source[] = [];
    let phased = false;
    let width = 0;
    let height = 0;
    let grid: Grid = gridFor(1, 1, step, MAX_CELLS);
    let tables: SourceTable[] = [];
    let field = new Float32Array(1);
    let image: ImageData | undefined;
    let dirty = true;
    let loop: Loop | undefined;

    const offscreen = document.createElement("canvas");
    const offCtx = offscreen.getContext("2d");

    const resetSources = (w: number, hgt: number) => {
      const gap = Math.min(wavelength * 3, w * 0.2);
      sources = [
        { x: w / 2 - gap, y: hgt / 2, phase: 0 },
        { x: w / 2 + gap, y: hgt / 2, phase: 0 },
      ];
    };

    const phasedSources = (t: number) =>
      phasedArray(
        PHASED_COUNT,
        width / 2,
        height * 0.88,
        wavelength / 2,
        // Sweeps the beam ±50° either side of straight up.
        Math.sin(t * 0.45) * 0.87,
        wave.wavenumber,
      );

    const invalidate = () => {
      dirty = true;
      loop?.redraw();
    };

    const surface = createSurface(el, (w, hgt) => {
      if (width === 0 || height === 0) resetSources(w, hgt);
      else {
        const sx = w / width;
        const sy = hgt / height;
        for (const s of sources) {
          s.x *= sx;
          s.y *= sy;
        }
      }
      width = w;
      height = hgt;
      grid = gridFor(w, hgt, step, MAX_CELLS);
      field = new Float32Array(grid.cols * grid.rows);
      offscreen.width = grid.cols;
      offscreen.height = grid.rows;
      image = offCtx?.createImageData(grid.cols, grid.rows);
      invalidate();
    });
    const { ctx } = surface;

    const active = (t: number) => (phased ? phasedSources(t) : sources);

    const render = (t: number) => {
      const shown = active(t);
      if (dirty) {
        tables = precompute(shown, grid, wave);
        dirty = false;
      }
      sampleField(
        tables,
        shown.map((s) => s.phase),
        t,
        wave.omega,
        field,
      );

      // Peaks scale roughly with sqrt(n) for incoherent overlap; clamping handles the rest.
      const norm = 0.85 * Math.sqrt(Math.max(1, shown.length));
      const data = image?.data;
      if (image && offCtx && data instanceof Uint8ClampedArray) {
        for (let i = 0, p = 0; i < field.length; i++, p += 4) {
          const c = paletteIndex(field[i] / norm, PALETTE_SIZE) * 3;
          data[p] = palette[c];
          data[p + 1] = palette[c + 1];
          data[p + 2] = palette[c + 2];
          data[p + 3] = 255;
        }
        offCtx.putImageData(image, 0, 0);
      }

      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(offscreen, 0, 0, width, height);

      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = preview ? 1 : 1.5;
      const ring = preview ? 2.5 : 5;
      for (const s of shown) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, ring, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    loop = startLoop((t) => {
      // The phased array's phases change every frame but its positions don't, so tables stay valid.
      render(t);
    }, opts);

    const toLocal = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    let dragging = -1;
    let dragPointer = -1;

    const onDown = (e: PointerEvent) => {
      if (phased) return;
      const p = toLocal(e);
      const hit = hitTest(sources, p.x, p.y, HIT_RADIUS);
      if (e.button === 2) {
        if (hit >= 0) {
          sources.splice(hit, 1);
          invalidate();
        }
        return;
      }
      if (e.button !== 0) return;
      if (hit >= 0) {
        dragging = hit;
      } else if (sources.length < MAX_SOURCES) {
        sources.push({ ...p, phase: 0 });
        dragging = sources.length - 1;
        invalidate();
      } else return;
      dragPointer = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (dragging < 0 || e.pointerId !== dragPointer) return;
      const p = toLocal(e);
      const s = sources[dragging];
      s.x = Math.min(width, Math.max(0, p.x));
      s.y = Math.min(height, Math.max(0, p.y));
      invalidate();
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== dragPointer) return;
      dragging = -1;
      dragPointer = -1;
    };
    const onDouble = (e: MouseEvent) => {
      if (phased) return;
      const p = toLocal(e);
      const hit = hitTest(sources, p.x, p.y, HIT_RADIUS);
      if (hit >= 0) {
        sources.splice(hit, 1);
        invalidate();
      }
    };
    const onContext = (e: MouseEvent) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "m") {
        mode = mode === "amplitude" ? "intensity" : "amplitude";
        palette = buildPalette(mode, PALETTE_SIZE);
        if (modeLabel) modeLabel.textContent = mode;
        loop?.redraw();
      } else if (key === "p") {
        phased = !phased;
        dragging = -1;
        invalidate();
      }
    };

    if (!preview) {
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
      el.addEventListener("dblclick", onDouble);
      el.addEventListener("contextmenu", onContext);
      window.addEventListener("keydown", onKey);
    }

    return () => {
      loop?.stop();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("dblclick", onDouble);
      el.removeEventListener("contextmenu", onContext);
      window.removeEventListener("keydown", onKey);
      surface.destroy();
      root.remove();
    };
  },
};

export default experiment;
