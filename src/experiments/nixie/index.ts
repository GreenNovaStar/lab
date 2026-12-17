import type { Experiment } from "../../types";
import {
  STACK_ORDER,
  cycleCharAt,
  cycleDuration,
  stackDepth,
  timeChars,
} from "./tubes";
import "./style.css";

const TUBES = 6;
const FLICKER_MS = 180;
const CYCLE_FRAME_MS = 16;

interface Tube {
  el: HTMLElement;
  cathodes: HTMLElement[];
  lit: string;
}

function createTube(): Tube {
  const el = document.createElement("div");
  el.className = "nx-tube";
  const mesh = document.createElement("div");
  mesh.className = "nx-mesh";
  el.append(mesh);
  const cathodes: HTMLElement[] = [];
  // Back to front in DOM order, so the front cathode paints last.
  for (const digit of [...STACK_ORDER].reverse()) {
    const span = document.createElement("span");
    span.className = "nx-cathode";
    span.textContent = String(digit);
    span.style.setProperty("--depth", String(stackDepth(digit)));
    el.append(span);
    cathodes[digit] = span;
  }
  const glass = document.createElement("div");
  glass.className = "nx-glass";
  el.append(glass);
  return { el, cathodes, lit: " " };
}

function light(tube: Tube, char: string): boolean {
  if (tube.lit === char) return false;
  const prev = Number(tube.lit);
  if (tube.lit !== " ") tube.cathodes[prev].classList.remove("nx-lit");
  if (char !== " ") tube.cathodes[Number(char)].classList.add("nx-lit");
  tube.lit = char;
  return true;
}

const experiment: Experiment = {
  meta: {
    title: "Nixie",
    description:
      "A clock in glowing Nixie tubes that flicker between digits. Click to run the cathode-cleaning cycle.",
    tags: ["time", "dom", "css"],
    created: "2026-12-16",
  },

  mount(el, { preview, reducedMotion }) {
    const hour12 =
      new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
        .hour12 ?? false;
    const animate = !reducedMotion;

    const root = document.createElement("div");
    root.className = "nx";
    if (reducedMotion) root.classList.add("nx--static");
    const row = document.createElement("div");
    row.className = "nx-row";
    root.append(row);

    const tubes: Tube[] = [];
    for (let i = 0; i < TUBES; i++) {
      if (i === 2 || i === 4) {
        const sep = document.createElement("div");
        sep.className = "nx-sep";
        sep.append(document.createElement("i"), document.createElement("i"));
        row.append(sep);
      }
      const tube = createTube();
      row.append(tube.el);
      tubes.push(tube);
    }
    el.append(root);

    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    const flicker = (tube: Tube) => {
      if (!animate) return;
      // Restart the animation if it's already running.
      tube.el.classList.remove("nx-flicker");
      void tube.el.offsetWidth;
      tube.el.classList.add("nx-flicker");
      later(() => tube.el.classList.remove("nx-flicker"), FLICKER_MS);
    };

    let cycleStart = -1;
    let cycleTimer = 0;

    const showTime = () => {
      const chars = timeChars(new Date(), hour12);
      const elapsed = cycleStart < 0 ? Infinity : Date.now() - cycleStart;
      tubes.forEach((tube, i) => {
        const cycling = cycleCharAt(i, elapsed);
        if (light(tube, cycling ?? chars[i]) && cycling === null) flicker(tube);
      });
    };

    const stopCycle = () => {
      window.clearInterval(cycleTimer);
      cycleTimer = 0;
      cycleStart = -1;
      root.classList.remove("nx--cycling");
    };

    const runCycle = () => {
      if (!animate || cycleTimer) return;
      cycleStart = Date.now();
      root.classList.add("nx--cycling");
      const total = Math.max(...tubes.map((_, i) => cycleDuration(i)));
      cycleTimer = window.setInterval(() => {
        const done = Date.now() - cycleStart >= total;
        showTime();
        if (done) stopCycle();
      }, CYCLE_FRAME_MS);
    };

    // Wake on each second boundary so the seconds tube changes on time.
    const tick = () => {
      const now = new Date();
      showTime();
      if (now.getSeconds() === 0) runCycle();
      later(tick, 1000 - (now.getTime() % 1000) + 5);
    };

    // Now and then one tube's gas stutters for a moment.
    const randomFlicker = () => {
      const lit = tubes.filter((t) => t.lit !== " ");
      if (!cycleTimer && lit.length) {
        flicker(lit[Math.floor(Math.random() * lit.length)]);
      }
      later(randomFlicker, 4000 + Math.random() * 6000);
    };

    if (animate) {
      // Power-on: sweep through every digit before settling on the time.
      runCycle();
      showTime();
      later(tick, 1000 - (Date.now() % 1000) + 5);
      if (!preview) later(randomFlicker, 3000);
    } else tick();

    const onClick = () => runCycle();
    if (!preview && animate) el.addEventListener("click", onClick);

    return () => {
      stopCycle();
      for (const id of timers) window.clearTimeout(id);
      el.removeEventListener("click", onClick);
      root.remove();
    };
  },
};

export default experiment;
