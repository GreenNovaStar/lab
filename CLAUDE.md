# lab

Gallery of small interactive web experiments. Vite + vanilla TypeScript (strict), no framework, no runtime deps.

## Commands

- Build: `npm run build` (tsc + vite build)
- Format: `npm run format` (Prettier, default config; check with `npm run format:check`)
- Test: `npm test` (Vitest + jsdom)
- Dev: `npm run dev`

## Architecture

- `src/main.ts`: hash router entry. `#/` is the gallery, `#/<slug>` is the fullscreen viewer. It cleans up the previous view on every route change.
- `src/registry.ts`: auto-discovers experiments via `import.meta.glob('./experiments/*/index.ts')`. The slug is the folder name. Sorted by `meta.created`, newest first.
- `src/types.ts`: the `Experiment` contract: `{ meta, mount(el, { preview, reducedMotion }) => cleanup }`.
- `src/gallery.ts`: card grid. Previews mount only while visible (IntersectionObserver). Tag filter chips.
- `src/viewer.ts`: fullscreen stage, back link, Esc to go back.
- `src/mount.ts`: `safeMount` isolates a failing experiment.
- `src/lib/`: `canvas.ts` (`createSurface`, `pixelRatio` for offscreen layers), `loop.ts` (`startLoop` with preview throttle, reduced-motion still frame, and `redraw()`), `dom.ts` (`h` element helper), `env.ts`.

## Conventions

- Tests live in `test/`, mirroring the `src/` layout (e.g. `src/experiments/dot-field/ripple.ts` → `test/experiments/dot-field/ripple.test.ts`).
- Each experiment lives in its own folder and default-exports an `Experiment`. Helper modules and `style.css` sit beside `index.ts`. Prefix CSS classes per experiment (e.g. `coc-`).
- `mount` must remove everything it created: DOM, listeners, timers, rAF. `test/experiments/experiments.test.ts` enforces this for every experiment automatically.
- Hosts are `container-type: size`, so experiments can size with `cq*` units.
- Under reduced motion, a canvas resize clears the still frame. Call `loop.redraw()` (or re-simulate) from the `createSurface` resize callback.
- `base: './'` in `vite.config.ts` plus hash routing lets the build run under any GitHub Pages path.
