import "./styles.css";
import { renderGallery } from "./gallery";
import { prefersReducedMotion } from "./lib/env";
import { experiments, findExperiment } from "./registry";
import { parseRoute } from "./router";
import { renderViewer } from "./viewer";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("#app element missing");
const root = app;

let cleanup = () => {};

function render() {
  cleanup();
  const reducedMotion = prefersReducedMotion();
  const route = parseRoute(location.hash);
  const exp =
    route.view === "experiment" ? findExperiment(route.slug) : undefined;
  if (exp) {
    cleanup = renderViewer(root, exp, reducedMotion);
  } else {
    // replaceState (not location.hash) so an unknown slug doesn't trigger another render.
    if (route.view === "experiment") history.replaceState(null, "", "#/");
    cleanup = renderGallery(root, experiments, reducedMotion);
  }
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", render);
render();
