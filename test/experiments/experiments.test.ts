import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { experiments } from "../../src/registry";

// jsdom has no canvas implementation. Every method of this fake returns the fake
// itself, so chained calls like createLinearGradient(...).addColorStop(...) work.
const fakeContext: object = new Proxy(
  {},
  {
    get: (_, key) => (key === "canvas" ? undefined : () => fakeContext),
    set: () => true,
  },
);

let frames: Map<number, FrameRequestCallback>;

beforeEach(() => {
  vi.useFakeTimers();
  frames = new Map();
  let nextId = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    fakeContext as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function runFrames(count: number) {
  for (let i = 1; i <= count; i++) {
    const pending = [...frames.entries()];
    frames.clear();
    for (const [, cb] of pending) cb(i * 16.7);
  }
}

const cases = experiments.flatMap((exp) =>
  [
    { preview: true, reducedMotion: false },
    { preview: false, reducedMotion: false },
    { preview: false, reducedMotion: true },
  ].map((opts) => [exp.slug, JSON.stringify(opts), exp, opts] as const),
);

describe.each(cases)("%s %s", (_, __, exp, opts) => {
  it("mounts, runs, and cleans up after itself", () => {
    const el = document.createElement("div");
    document.body.append(el);

    const cleanup = exp.mount(el, opts);
    expect(el.childElementCount).toBeGreaterThan(0);
    runFrames(5);
    vi.advanceTimersByTime(15_000);
    runFrames(5);

    cleanup();
    expect(el.childElementCount).toBe(0);
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    el.remove();
  });
});
