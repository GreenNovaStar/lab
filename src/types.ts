export interface ExperimentMeta {
  title: string;
  description: string;
  tags: string[];
  /** ISO date (YYYY-MM-DD); the gallery shows newest first. */
  created: string;
}

export interface MountOptions {
  /** Small, throttled gallery thumbnail rather than the fullscreen view. */
  preview: boolean;
  /** User asked for reduced motion; render a still or near-still version. */
  reducedMotion: boolean;
}

/**
 * Every experiment default-exports one of these from `src/experiments/<slug>/index.ts`.
 * `mount` renders into `el` (a sized, positioned container) and returns a cleanup
 * function that must undo everything it created: DOM, listeners, timers, animation frames.
 */
export interface Experiment {
  meta: ExperimentMeta;
  mount(el: HTMLElement, opts: MountOptions): () => void;
}

export interface RegisteredExperiment extends Experiment {
  /** Derived from the folder name, so it's unique by construction. */
  slug: string;
}
