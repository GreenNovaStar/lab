import type { Experiment } from "../../types";
import { PATTERNS, assignHands, clockwiseTo } from "./angles";
import {
  DIGIT_COLS,
  DIGIT_ROWS,
  GLYPH_ANGLES,
  glyphAt,
  timeDigits,
} from "./digits";
import "./style.css";

const DIGIT_COUNT = 4;
const COLS = DIGIT_COLS * DIGIT_COUNT;
const SWEEP_MS = 2400;
const STAGGER_MS = 40;
/** Time for one full sweep including the stagger across all columns. */
const STEP_MS = SWEEP_MS + STAGGER_MS * COLS + 200;

interface Clock {
  row: number;
  col: number;
  hands: [HTMLElement, HTMLElement];
  angles: [number, number];
}

const experiment: Experiment = {
  meta: {
    title: "Clock of clocks",
    description:
      "Ninety-six analog clocks whose hands sweep together to spell the time. Click for an interlude.",
    tags: ["time", "dom", "css"],
    created: "2026-12-04",
  },

  mount(el, { preview, reducedMotion }) {
    const hour12 =
      new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
        .hour12 ?? false;

    const root = document.createElement("div");
    root.className = "coc";
    root.style.setProperty("--coc-sweep", `${SWEEP_MS}ms`);
    if (reducedMotion) root.classList.add("coc--static");

    const clocks: Clock[] = [];
    for (let d = 0; d < DIGIT_COUNT; d++) {
      const digit = document.createElement("div");
      digit.className = "coc-digit";
      for (let row = 0; row < DIGIT_ROWS; row++) {
        for (let c = 0; c < DIGIT_COLS; c++) {
          const col = d * DIGIT_COLS + c;
          const face = document.createElement("div");
          face.className = "coc-clock";
          face.style.setProperty("--delay", `${col * STAGGER_MS}ms`);
          const hands: [HTMLElement, HTMLElement] = [
            document.createElement("div"),
            document.createElement("div"),
          ];
          for (const hand of hands) {
            hand.className = "coc-hand";
            face.append(hand);
          }
          digit.append(face);
          clocks.push({ row, col, hands, angles: [225, 225] });
        }
      }
      root.append(digit);
    }
    el.append(root);

    const apply = (
      targetFor: (clock: Clock) => readonly [number, number],
      extraTurns = 0,
    ) => {
      for (const clock of clocks) {
        const [a, b] = clock.angles;
        const [ta, tb] = assignHands(a, b, targetFor(clock));
        clock.angles = [
          clockwiseTo(a, ta, extraTurns),
          clockwiseTo(b, tb, extraTurns),
        ];
        clock.hands[0].style.transform = `rotate(${clock.angles[0]}deg)`;
        clock.hands[1].style.transform = `rotate(${clock.angles[1]}deg)`;
      }
    };

    const showTime = (date: Date) => {
      const digits = timeDigits(date, hour12);
      apply(({ row, col }) => {
        const glyph = glyphAt(
          digits[Math.floor(col / DIGIT_COLS)],
          row,
          col % DIGIT_COLS,
        );
        return GLYPH_ANGLES[glyph];
      });
    };

    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    let busy = false;
    let patternIndex = Math.floor(Math.random() * PATTERNS.length);
    let shownMinute = -1;

    // Sweep through a pattern, then settle on the current time.
    const interlude = () => {
      if (busy) return;
      busy = true;
      const pattern = PATTERNS[patternIndex];
      patternIndex = (patternIndex + 1) % PATTERNS.length;
      apply(({ row, col }) => pattern(row, col, DIGIT_ROWS, COLS), 1);
      later(() => {
        const now = new Date();
        shownMinute = now.getMinutes();
        showTime(now);
        later(() => (busy = false), STEP_MS);
      }, STEP_MS);
    };

    const tick = window.setInterval(() => {
      if (!busy && new Date().getMinutes() !== shownMinute) {
        if (reducedMotion) {
          shownMinute = new Date().getMinutes();
          showTime(new Date());
        } else interlude();
      }
    }, 1000);

    if (reducedMotion) {
      shownMinute = new Date().getMinutes();
      showTime(new Date());
    } else {
      // Let the idle pose paint first so the intro actually animates.
      later(interlude, preview ? 150 : 400);
    }

    const onClick = () => interlude();
    if (!preview && !reducedMotion) el.addEventListener("click", onClick);

    return () => {
      window.clearInterval(tick);
      for (const id of timers) window.clearTimeout(id);
      el.removeEventListener("click", onClick);
      root.remove();
    };
  },
};

export default experiment;
