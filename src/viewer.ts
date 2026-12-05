import { h } from "./lib/dom";
import { safeMount } from "./mount";
import type { RegisteredExperiment } from "./types";

export function renderViewer(
  root: HTMLElement,
  exp: RegisteredExperiment,
  reducedMotion: boolean,
): () => void {
  const stage = h("div", { className: "stage lab-host" });
  const bar = h(
    "header",
    { className: "viewer-bar" },
    h(
      "a",
      { href: "#/", className: "back", ariaLabel: "Back to gallery" },
      "← lab",
    ),
    h("span", { className: "viewer-title" }, exp.meta.title),
    h("span", { className: "viewer-desc" }, exp.meta.description),
  );
  const page = h("main", { className: "viewer" }, stage, bar);
  root.append(page);
  document.title = `${exp.meta.title} · lab`;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") location.hash = "#/";
  };
  window.addEventListener("keydown", onKey);
  const unmount = safeMount(exp, stage, { preview: false, reducedMotion });

  return () => {
    window.removeEventListener("keydown", onKey);
    unmount();
    page.remove();
    document.title = "lab";
  };
}
