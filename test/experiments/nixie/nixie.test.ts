import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import experiment from "../../../src/experiments/nixie/index";
import { cycleDuration, timeChars } from "../../../src/experiments/nixie/tubes";

const hour12 =
  new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
    .hour12 ?? false;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 10, 9, 41, 20, 500));
});

afterEach(() => {
  vi.useRealTimers();
});

/** What each tube shows: its lit digit, or a blank. */
function shown(el: HTMLElement): string {
  return [...el.querySelectorAll(".nx-tube")]
    .map((t) => t.querySelector(".nx-lit")?.textContent ?? " ")
    .join("");
}

function mount(opts: { preview: boolean; reducedMotion: boolean }) {
  const el = document.createElement("div");
  document.body.append(el);
  const cleanup = experiment.mount(el, opts);
  return { el, cleanup };
}

describe("nixie", () => {
  it("builds six tubes of ten cathodes and two separators", () => {
    const { el, cleanup } = mount({ preview: false, reducedMotion: true });
    expect(el.querySelectorAll(".nx-tube")).toHaveLength(6);
    expect(el.querySelectorAll(".nx-sep")).toHaveLength(2);
    for (const tube of el.querySelectorAll(".nx-tube")) {
      const digits = [...tube.querySelectorAll(".nx-cathode")].map(
        (c) => c.textContent,
      );
      expect(digits.sort()).toEqual([..."0123456789"]);
      expect(tube.querySelectorAll(".nx-lit").length).toBeLessThanOrEqual(1);
    }
    cleanup();
  });

  it("switches digits each second under reduced motion", () => {
    const { el, cleanup } = mount({ preview: false, reducedMotion: true });
    expect(shown(el)).toBe(timeChars(new Date(), hour12));
    vi.advanceTimersByTime(1000);
    expect(shown(el)).toBe(timeChars(new Date(), hour12));
    expect(shown(el).endsWith("21")).toBe(true);
    expect(el.querySelector(".nx-flicker")).toBeNull();
    cleanup();
  });

  it("powers on with a cycle, then settles on the time", () => {
    const { el, cleanup } = mount({ preview: false, reducedMotion: false });
    expect(el.querySelector(".nx--cycling")).not.toBeNull();
    vi.advanceTimersByTime(cycleDuration(5) + 100);
    expect(el.querySelector(".nx--cycling")).toBeNull();
    expect(shown(el)).toBe(timeChars(new Date(), hour12));
    cleanup();
  });

  it("cycles all tubes on click", () => {
    const { el, cleanup } = mount({ preview: false, reducedMotion: false });
    vi.advanceTimersByTime(cycleDuration(5) + 100);
    el.click();
    expect(el.querySelector(".nx--cycling")).not.toBeNull();
    const seen = new Set<string>();
    for (let t = 0; t < 600; t += 16) {
      vi.advanceTimersByTime(16);
      seen.add(shown(el)[5]);
    }
    expect(seen.size).toBeGreaterThan(5);
    vi.advanceTimersByTime(cycleDuration(5));
    expect(shown(el)).toBe(timeChars(new Date(), hour12));
    cleanup();
  });

  it("cycles at the top of each minute", () => {
    const { el, cleanup } = mount({ preview: true, reducedMotion: false });
    vi.advanceTimersByTime(cycleDuration(5) + 100);
    expect(el.querySelector(".nx--cycling")).toBeNull();
    vi.advanceTimersByTime(40_000 - cycleDuration(5) - 100 - 450);
    expect(new Date().getSeconds()).toBe(0);
    expect(el.querySelector(".nx--cycling")).not.toBeNull();
    cleanup();
  });

  it("ignores clicks in previews and under reduced motion", () => {
    for (const opts of [
      { preview: true, reducedMotion: false },
      { preview: false, reducedMotion: true },
    ]) {
      const { el, cleanup } = mount(opts);
      vi.advanceTimersByTime(cycleDuration(5) + 100);
      el.click();
      expect(el.querySelector(".nx--cycling")).toBeNull();
      cleanup();
    }
  });
});
