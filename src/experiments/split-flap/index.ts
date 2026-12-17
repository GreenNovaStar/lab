import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  DRUMS,
  KONAMI,
  TEXT_WIDTH,
  departureText,
  normalize,
  sequenceMatcher,
  textFor,
  timeCells,
} from "./board";
import {
  advance,
  createFlap,
  currentChar,
  nextChar,
  setTarget,
  snap,
  spin,
  type Flap,
} from "./flaps";
import "./style.css";

const TYPED_HOLD_MS = 5000;
const KONAMI_MS = 16_000;

interface Cell {
  flap: Flap;
  spans: [
    top: HTMLElement,
    bottom: HTMLElement,
    leafTop: HTMLElement,
    leafBottom: HTMLElement,
  ];
  leafTop: HTMLElement;
  leafBottom: HTMLElement;
  shown: string[];
  wasMoving: boolean;
}

function half(className: string): [HTMLElement, HTMLElement] {
  const el = document.createElement("div");
  el.className = className;
  const span = document.createElement("span");
  el.append(span);
  return [el, span];
}

function createCell(
  drum: readonly string[],
  flipTime: number,
  modifier: string,
): [HTMLElement, Cell] {
  const el = document.createElement("div");
  el.className = `sf-cell sf-cell--${modifier}`;
  const [top, topSpan] = half("sf-half sf-top");
  const [bottom, bottomSpan] = half("sf-half sf-bottom");
  const [leafTop, leafTopSpan] = half("sf-leaf sf-leaf-top");
  const [leafBottom, leafBottomSpan] = half("sf-leaf sf-leaf-bottom");
  el.append(top, bottom, leafTop, leafBottom);
  // A little jitter so a row of identical flaps doesn't move in lockstep.
  const flap = createFlap(drum, flipTime * (0.9 + Math.random() * 0.2));
  return [
    el,
    {
      flap,
      spans: [topSpan, bottomSpan, leafTopSpan, leafBottomSpan],
      leafTop,
      leafBottom,
      shown: ["", "", "", ""],
      wasMoving: true,
    },
  ];
}

function render(cell: Cell): void {
  const { flap } = cell;
  const moving = flap.progress > 0;
  // A long frame can start and land a flip in one go, so also check what's shown.
  if (!moving && !cell.wasMoving && cell.shown[0] === currentChar(flap)) return;
  cell.wasMoving = moving;

  const cur = currentChar(flap);
  const next = nextChar(flap);
  // Static halves: the next character is revealed on top as the leaf falls away,
  // the current one stays on the bottom until the lower leaf lands over it.
  const texts = moving ? [next, cur, cur, next] : [cur, cur, cur, cur];
  texts.forEach((text, i) => {
    if (cell.shown[i] !== text) {
      cell.shown[i] = text;
      cell.spans[i].textContent = text;
    }
  });

  const p = flap.progress;
  const upper = moving && p < 0.5;
  const lower = moving && p >= 0.5;
  cell.leafTop.style.visibility = upper ? "visible" : "hidden";
  cell.leafBottom.style.visibility = lower ? "visible" : "hidden";
  if (upper) {
    cell.leafTop.style.transform = `rotateX(${-p * 180}deg)`;
    cell.leafTop.style.setProperty("--shade", String(p * 2));
  }
  if (lower) {
    cell.leafBottom.style.transform = `rotateX(${(1 - p) * 180}deg)`;
    cell.leafBottom.style.setProperty("--shade", String((1 - p) * 2));
  }
}

/** Synthesised flap clatter: one short filtered noise burst, louder when more flaps land. */
class Clatter {
  private readonly ctx = new AudioContext();
  private readonly buffer: AudioBuffer;
  private last = 0;

  constructor() {
    const length = Math.floor(this.ctx.sampleRate * 0.03);
    this.buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / length) * 9);
    }
  }

  play(flips: number): void {
    const now = this.ctx.currentTime;
    if (flips === 0 || now - this.last < 0.025) return;
    this.last = now;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = 0.8 + Math.random() * 0.5;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 2400 + Math.random() * 1200;
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.5, 0.12 + flips * 0.03);
    source.connect(filter).connect(gain).connect(this.ctx.destination);
    source.start(now);
  }

  resume(): void {
    void this.ctx.resume();
  }

  close(): void {
    void this.ctx.close();
  }
}

const SPEAKER = `<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/>`;
const SOUND_ICONS = {
  on: `${SPEAKER}<path d="M16 9.5a3.5 3.5 0 0 1 0 5"/><path d="M18.5 7a7 7 0 0 1 0 10"/>`,
  off: `${SPEAKER}<path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>`,
};

/** Speaker with waves when on, struck through when muted. */
function showSoundState(button: HTMLButtonElement, on: boolean): void {
  button.setAttribute("aria-pressed", String(on));
  button.title = on ? "Turn sound off" : "Turn sound on";
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${
    on ? SOUND_ICONS.on : SOUND_ICONS.off
  }</svg>`;
}

const experiment: Experiment = {
  meta: {
    title: "Split-flap",
    description:
      "A departure-board clock whose flaps spin and settle on the time. Click to reshuffle, or just start typing.",
    tags: ["time", "dom", "css"],
    created: "2026-12-16",
  },

  mount(el, { preview, reducedMotion }) {
    const hour12 =
      new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
        .hour12 ?? false;

    const root = document.createElement("div");
    root.className = "sf";
    const board = document.createElement("div");
    board.className = "sf-board";
    const timeRow = document.createElement("div");
    timeRow.className = "sf-row sf-time";
    const textRow = document.createElement("div");
    textRow.className = "sf-row sf-text";
    board.append(timeRow, textRow);
    root.append(board);

    const digitDrums = [
      hour12 ? DRUMS.hourTens12 : DRUMS.hourTens24,
      DRUMS.ones,
      DRUMS.tens,
      DRUMS.ones,
      DRUMS.tens,
      DRUMS.ones,
    ];
    const digits = digitDrums.map((drum, i) => {
      if (i === 2 || i === 4) {
        const colon = document.createElement("div");
        colon.className = "sf-colon";
        colon.append(document.createElement("i"), document.createElement("i"));
        timeRow.append(colon);
      }
      const [cellEl, cell] = createCell(drum, 0.07, "digit");
      timeRow.append(cellEl);
      return cell;
    });
    let meridiem: Cell | null = null;
    if (hour12) {
      const [cellEl, cell] = createCell(DRUMS.meridiem, 0.12, "meridiem");
      timeRow.append(cellEl);
      meridiem = cell;
    }
    const text = Array.from({ length: TEXT_WIDTH }, () => {
      const [cellEl, cell] = createCell(DRUMS.text, 0.035, "text");
      textRow.append(cellEl);
      return cell;
    });
    const cells = [...digits, ...(meridiem ? [meridiem] : []), ...text];
    el.append(root);

    let typed = "";
    let typedAt = 0;
    let konamiAt = -Infinity;
    let lastHour = new Date().getHours();

    const shuffle = (seconds: number, withText = true) => {
      if (reducedMotion) return;
      digits.forEach((c, i) => spin(c.flap, seconds, i * 0.08));
      if (meridiem) spin(meridiem.flap, seconds, 0.5);
      if (!withText) return;
      text.forEach((c, i) => spin(c.flap, seconds * 0.6, 0.2 + i * 0.03));
    };

    const boardText = (now: Date): string => {
      const ms = now.getTime();
      if (typed && ms - typedAt < TYPED_HOLD_MS)
        return typed.slice(-TEXT_WIDTH);
      typed = "";
      if (ms - konamiAt < KONAMI_MS) return departureText(ms - konamiAt);
      return textFor(now);
    };

    const updateTargets = (now: Date) => {
      if (now.getHours() !== lastHour) {
        lastHour = now.getHours();
        shuffle(2.5);
      }
      const time = timeCells(now, hour12);
      digits.forEach((c, i) => setTarget(c.flap, time.digits[i]));
      if (meridiem && time.meridiem) setTarget(meridiem.flap, time.meridiem);
      const line = normalize(boardText(now));
      text.forEach((c, i) => setTarget(c.flap, line[i]));
    };

    let clatter: Clatter | null = null;
    let loop: Loop | null = null;
    let still = 0;

    const refreshStill = () => {
      updateTargets(new Date());
      for (const c of cells) {
        snap(c.flap);
        c.wasMoving = true;
        render(c);
      }
    };

    if (reducedMotion) {
      refreshStill();
      still = window.setInterval(refreshStill, 1000);
    } else {
      // Intro: everything spins up from blank, staggered left to right.
      digits.forEach((c, i) => spin(c.flap, 1.4, 0.15 + i * 0.12));
      if (meridiem) spin(meridiem.flap, 1.4, 0.9);
      text.forEach((c, i) => spin(c.flap, 0, 0.4 + i * 0.05));
      for (const c of cells) render(c);
      loop = startLoop(
        (_, dt) => {
          updateTargets(new Date());
          let flips = 0;
          for (const c of cells) {
            flips += advance(c.flap, dt);
            render(c);
          }
          clatter?.play(flips);
        },
        { preview, reducedMotion },
      );
    }

    const refresh = () => {
      if (reducedMotion) refreshStill();
    };

    const konami = sequenceMatcher(KONAMI);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (konami(e.key)) {
        typed = "";
        konamiAt = Date.now();
        // Digits only: the text row is busy flipping to the first departure.
        shuffle(2, false);
        refresh();
        return;
      }
      if (e.key === "Backspace" && typed) {
        typed = typed.slice(0, -1);
        typedAt = Date.now();
      } else if (e.key === "Enter") {
        typed = "";
      } else if (
        e.key.length === 1 &&
        DRUMS.text.includes(e.key.toUpperCase())
      ) {
        typed += e.key.toUpperCase();
        typedAt = Date.now();
      } else return;
      e.preventDefault();
      refresh();
    };

    const onClick = () => shuffle(1.6);

    let soundButton: HTMLButtonElement | null = null;
    const onSound = (e: MouseEvent) => {
      e.stopPropagation();
      if (clatter) {
        clatter.close();
        clatter = null;
      } else {
        clatter = new Clatter();
        clatter.resume();
      }
      if (soundButton) showSoundState(soundButton, !!clatter);
      soundButton?.blur();
    };

    if (!preview) {
      window.addEventListener("keydown", onKey);
      if (!reducedMotion) el.addEventListener("click", onClick);
      if (!reducedMotion && typeof AudioContext !== "undefined") {
        soundButton = document.createElement("button");
        soundButton.className = "sf-sound";
        soundButton.type = "button";
        soundButton.setAttribute("aria-label", "Flap sound");
        showSoundState(soundButton, false);
        soundButton.addEventListener("click", onSound);
        root.append(soundButton);
      }
    }

    return () => {
      loop?.stop();
      window.clearInterval(still);
      window.removeEventListener("keydown", onKey);
      el.removeEventListener("click", onClick);
      soundButton?.removeEventListener("click", onSound);
      clatter?.close();
      root.remove();
    };
  },
};

export default experiment;
