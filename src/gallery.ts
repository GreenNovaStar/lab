import { h } from "./lib/dom";
import { safeMount } from "./mount";
import { experimentHref } from "./router";
import type { RegisteredExperiment } from "./types";

export function renderGallery(
  root: HTMLElement,
  list: RegisteredExperiment[],
  reducedMotion: boolean,
): () => void {
  const page = h("main", { className: "gallery" });
  const header = h(
    "header",
    { className: "gallery-header" },
    h("h1", {}, "lab"),
    h("p", {}, "A growing collection of small interactive experiments."),
  );
  const filters = h("nav", {
    className: "filters",
    ariaLabel: "Filter by tag",
  });
  const grid = h("section", { className: "grid" });
  page.append(header, filters, grid);
  root.append(page);

  const cards = list.map((exp) => {
    const preview = h("div", { className: "card-preview lab-host" });
    const card = h(
      "a",
      { className: "card", href: experimentHref(exp.slug) },
      preview,
      h(
        "div",
        { className: "card-body" },
        h("h2", {}, exp.meta.title),
        h("p", {}, exp.meta.description),
        h(
          "ul",
          { className: "tags" },
          ...exp.meta.tags.map((t) => h("li", {}, t)),
        ),
      ),
    );
    grid.append(card);
    return { exp, card, preview };
  });

  // Only run previews that are on screen; with many experiments, running all would be slow.
  const running = new Map<Element, () => void>();
  const start = (preview: HTMLElement, exp: RegisteredExperiment) => {
    if (running.has(preview)) return;
    running.set(
      preview,
      safeMount(exp, preview, { preview: true, reducedMotion }),
    );
  };
  const stop = (preview: Element) => {
    running.get(preview)?.();
    running.delete(preview);
  };

  const byPreview = new Map(cards.map((c) => [c.preview as Element, c.exp]));
  const observer =
    typeof IntersectionObserver === "undefined"
      ? undefined
      : new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const exp = byPreview.get(entry.target);
              if (!exp) continue;
              if (entry.isIntersecting) start(entry.target as HTMLElement, exp);
              else stop(entry.target);
            }
          },
          { rootMargin: "100px" },
        );
  for (const { preview, exp } of cards) {
    if (observer) observer.observe(preview);
    else start(preview, exp);
  }

  const tags = [...new Set(list.flatMap((e) => e.meta.tags))].sort();
  let active: string | null = null;
  const chips = [null, ...tags].map((tag) => {
    const chip = h(
      "button",
      { type: "button", className: "chip" },
      tag ?? "all",
    );
    chip.addEventListener("click", () => {
      active = tag;
      for (const c of chips) c.el.ariaPressed = String(c.tag === active);
      // Hidden cards stop intersecting, so the observer stops their previews.
      for (const c of cards) {
        c.card.hidden = active !== null && !c.exp.meta.tags.includes(active);
      }
    });
    chip.ariaPressed = String(tag === null);
    filters.append(chip);
    return { tag, el: chip };
  });
  if (tags.length < 2) filters.hidden = true;

  return () => {
    observer?.disconnect();
    for (const preview of [...running.keys()]) stop(preview);
    page.remove();
  };
}
