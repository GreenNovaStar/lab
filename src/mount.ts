import { h } from "./lib/dom";
import type { Experiment, MountOptions } from "./types";

/** Mounts an experiment, isolating failures so one broken piece can't take down the page. */
export function safeMount(
  exp: Experiment,
  el: HTMLElement,
  opts: MountOptions,
): () => void {
  try {
    return exp.mount(el, opts);
  } catch (err) {
    console.error(`Failed to mount "${exp.meta.title}"`, err);
    el.replaceChildren(h("p", { className: "lab-error" }, "Failed to load"));
    return () => el.replaceChildren();
  }
}
