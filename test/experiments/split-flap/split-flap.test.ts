import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import experiment from "../../../src/experiments/split-flap/index";
import {
  DEPARTURES,
  formatDate,
  normalize,
  timeCells,
} from "../../../src/experiments/split-flap/board";

let frames: Map<number, FrameRequestCallback>;
let clock = 0;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 10, 9, 41, 20));
  frames = new Map();
  clock = 0;
  let nextId = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Advance the wall clock and animation frames together. */
function run(seconds: number) {
  for (let t = 0; t < seconds * 60; t++) {
    vi.advanceTimersByTime(1000 / 60);
    clock += 1000 / 60;
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(clock);
  }
}

const read = (el: HTMLElement, kind: string) =>
  [...el.querySelectorAll(`.sf-cell--${kind} .sf-top span`)]
    .map((s) => s.textContent)
    .join("");

const hour12 =
  new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
    .hour12 ?? false;

function mount(reducedMotion = false) {
  const el = document.createElement("div");
  document.body.append(el);
  const cleanup = experiment.mount(el, { preview: false, reducedMotion });
  return { el, cleanup };
}

const key = (k: string) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k }));

describe("split-flap board", () => {
  it("spins up and settles on the current time and date", () => {
    const { el, cleanup } = mount();
    run(1);
    expect(read(el, "digit")).not.toBe(timeCells(new Date(), hour12).digits);
    run(6);
    const now = new Date();
    expect(read(el, "digit")).toBe(timeCells(now, hour12).digits);
    expect(read(el, "text")).toBe(normalize(formatDate(now)));
    if (hour12) expect(read(el, "meridiem")).toBe("AM");
    cleanup();
  });

  it("keeps ticking after the intro", () => {
    const { el, cleanup } = mount();
    run(20);
    expect(read(el, "digit")).toBe(timeCells(new Date(), hour12).digits);
    cleanup();
  });

  it("updates a cell whose flip starts and lands within one long frame", () => {
    const { el, cleanup } = mount();
    run(7);
    // A backgrounded tab returns with one huge frame (dt is clamped to 0.1s).
    vi.advanceTimersByTime(1000);
    clock += 1000;
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(clock);
    expect(read(el, "digit")).toBe(timeCells(new Date(), hour12).digits);
    cleanup();
  });

  it("shows typed text, then reverts to the date", () => {
    const { el, cleanup } = mount();
    run(7);
    for (const k of "hello") key(k);
    key("Backspace");
    run(3);
    expect(read(el, "text")).toBe(normalize("HELL"));
    run(5);
    expect(read(el, "text")).toBe(normalize(formatDate(new Date())));
    cleanup();
  });

  it("turns into a departure board on the Konami code", () => {
    const { el, cleanup } = mount();
    run(7);
    for (const k of [
      "ArrowUp",
      "ArrowUp",
      "ArrowDown",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowLeft",
      "ArrowRight",
      "b",
      "a",
    ]) {
      key(k);
    }
    run(2.8);
    expect(read(el, "text")).toBe(normalize(DEPARTURES[0]));
    cleanup();
  });

  it("shows a muted speaker until sound is turned on, then sound waves", () => {
    const close = vi.fn(() => Promise.resolve());
    // jsdom has no Web Audio; this fake is just enough to construct the clatter.
    class FakeAudioContext {
      sampleRate = 8000;
      currentTime = 0;
      destination = {};
      createBuffer = () => ({ getChannelData: () => new Float32Array(240) });
      resume = () => Promise.resolve();
      close = close;
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const { el, cleanup } = mount();
    const button = el.querySelector<HTMLButtonElement>(".sf-sound")!;
    const strokes = () => button.querySelectorAll("svg path").length;

    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.title).toBe("Turn sound on");
    expect(button.querySelector('path[d^="M16.5 9.5l5 5"]')).not.toBeNull();

    button.click();
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.title).toBe("Turn sound off");
    expect(button.querySelector('path[d^="M16.5 9.5l5 5"]')).toBeNull();
    expect(strokes()).toBe(3);

    button.click();
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(close).toHaveBeenCalledOnce();
    expect(strokes()).toBe(2);
    cleanup();
  });

  it("snaps straight to the time under reduced motion", () => {
    const { el, cleanup } = mount(true);
    expect(read(el, "digit")).toBe(timeCells(new Date(), hour12).digits);
    key("h");
    key("i");
    expect(read(el, "text")).toBe(normalize("HI"));
    vi.advanceTimersByTime(3000);
    expect(read(el, "digit")).toBe(timeCells(new Date(), hour12).digits);
    cleanup();
  });
});
