# lab

A growing collection of small interactive web experiments, shown as a gallery with live previews. Click any card to open it fullscreen.

| Experiment      | What it is                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clock of clocks | 96 analog clocks whose hands sweep together to spell the time. Click for an interlude.                                                             |
| Dot field       | A rainbow grid of springy dots that shy away from the cursor. Click to send a ripple outward.                                                      |
| Flow field      | Particles drifting along a current. Draw a path and the flow gradually reshapes to follow it; tap to start fresh.                                  |
| Night sky       | A slowly turning night sky: twinkling stars, the Milky Way, planets, a crescent moon, shooting stars, satellites and comets. Click to make a wish. |

Built with Vite + vanilla TypeScript. No runtime dependencies.

## Setup

```sh
npm install
npm run dev
```

## Scripts

| Command                | Does                                    |
| ---------------------- | --------------------------------------- |
| `npm run dev`          | Dev server with hot reload              |
| `npm run build`        | Type-check (`tsc`) and build to `dist/` |
| `npm run preview`      | Serve the production build              |
| `npm test`             | Run tests (Vitest + jsdom)              |
| `npm run format`       | Format with Prettier                    |
| `npm run format:check` | Check formatting                        |

## Adding an experiment

Create `src/experiments/<slug>/index.ts`. The folder name becomes the URL (`#/<slug>`), and the gallery picks it up automatically. Nothing else needs editing.

```ts
import type { Experiment } from "../../types";

const experiment: Experiment = {
  meta: {
    title: "My thing",
    description: "One sentence about it.",
    tags: ["canvas"],
    created: "2026-12-05",
  },
  mount(el, { preview, reducedMotion }) {
    // Render into `el`: a sized, positioned container (container-type: size).
    return () => {
      // Undo everything: DOM, listeners, timers, animation frames.
    };
  },
};

export default experiment;
```

- `preview: true` means a small gallery thumbnail. Keep it light and skip input handling.
- `reducedMotion: true` means render a still (or near-still) version.
- For canvas pieces, `createSurface` (`src/lib/canvas.ts`) gives a DPR-aware canvas that tracks its container, and `startLoop` (`src/lib/loop.ts`) handles the frame loop, preview throttling, and reduced motion.
- `test/experiments/experiments.test.ts` automatically mounts every experiment and checks it cleans up after itself.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which checks formatting, runs the tests, builds, and publishes `dist/` to GitHub Pages. Enable it once under **Settings → Pages → Source: GitHub Actions**.
