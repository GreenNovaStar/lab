/** Digit cathodes front to back, as stacked in a typical IN-14 style tube. */
export const STACK_ORDER = [1, 6, 2, 7, 5, 0, 4, 9, 8, 3] as const;

/** 0 for the front cathode, 9 for the one at the back. */
export function stackDepth(digit: number): number {
  return STACK_ORDER.indexOf(digit as (typeof STACK_ORDER)[number]);
}

/**
 * HH:MM:SS as six characters. In 12-hour mode the hour is 1-12 and a leading
 * zero becomes a blank, which leaves that tube unlit.
 */
export function timeChars(date: Date, hour12: boolean): string {
  let hours = date.getHours();
  if (hour12) hours = hours % 12 || 12;
  const pad = (n: number) => String(n).padStart(2, "0");
  const hh = hour12 && hours < 10 ? ` ${hours}` : pad(hours);
  return hh + pad(date.getMinutes()) + pad(date.getSeconds());
}

export interface CycleStep {
  /** Digit to light. */
  char: string;
  /** Milliseconds after the cycle starts. */
  at: number;
}

/** Every tube runs through all ten digits this many times before settling. */
export const CYCLE_ROUNDS = 2;
const FIRST_STEP_MS = 30;
const LAST_STEP_MS = 110;
/** Extra steps per tube, so the tubes come to rest one after another, left to right. */
const STAGGER_STEPS = 3;

function stepCount(tube: number): number {
  return CYCLE_ROUNDS * 10 + tube * STAGGER_STEPS;
}

/**
 * The anti cathode-poisoning sweep for one tube: digits in ascending order
 * (offset per tube so neighbours differ), each step a little slower than the
 * last like a slot-machine reel winding down.
 */
export function cycleSteps(tube: number): CycleStep[] {
  const count = stepCount(tube);
  const steps: CycleStep[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    steps.push({ char: String((i + tube * 3) % 10), at });
    const t = count > 1 ? i / (count - 1) : 1;
    at += FIRST_STEP_MS + (LAST_STEP_MS - FIRST_STEP_MS) * t * t;
  }
  return steps;
}

/** When the tube stops cycling and goes back to showing the time. */
export function cycleDuration(tube: number): number {
  const steps = cycleSteps(tube);
  const last = steps[steps.length - 1];
  return last.at + LAST_STEP_MS;
}

/** The digit a cycling tube shows at `elapsed` ms, or null once it has settled. */
export function cycleCharAt(tube: number, elapsed: number): string | null {
  if (elapsed >= cycleDuration(tube)) return null;
  const steps = cycleSteps(tube);
  let char = steps[0].char;
  for (const step of steps) {
    if (step.at > elapsed) break;
    char = step.char;
  }
  return char;
}
