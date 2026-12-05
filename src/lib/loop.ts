import type { MountOptions } from "../types";

const PREVIEW_FPS = 30;

export interface Loop {
  stop(): void;
  /**
   * Re-render after something invalidated the canvas (e.g. a resize clears it).
   * Only needed for the single still frame drawn under reduced motion.
   */
  redraw(): void;
}

/**
 * Runs `frame` every animation frame (throttled for previews). With reduced
 * motion it draws a single still frame instead.
 */
export function startLoop(
  frame: (time: number, dt: number) => void,
  opts: MountOptions,
): Loop {
  if (opts.reducedMotion) {
    frame(0, 0);
    return { stop() {}, redraw: () => frame(0, 0) };
  }
  // Small tolerance so a 60Hz display reliably lands on every other frame.
  const minInterval = opts.preview ? 1000 / PREVIEW_FPS - 2 : 0;
  let id = 0;
  let last = -1;

  const tick = (now: number) => {
    id = requestAnimationFrame(tick);
    if (last >= 0 && now - last < minInterval) return;
    // Clamp dt so a backgrounded tab doesn't cause a huge jump on return.
    const dt = last < 0 ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    frame(now / 1000, dt);
  };
  id = requestAnimationFrame(tick);
  return { stop: () => cancelAnimationFrame(id), redraw() {} };
}
