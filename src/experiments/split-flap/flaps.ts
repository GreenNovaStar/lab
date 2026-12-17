/**
 * One split-flap cell. Like a real Solari drum it can only flip forward, one
 * character at a time, so going from "5" to "3" means passing through 6..9, 0..2.
 */
export interface Flap {
  readonly drum: readonly string[];
  /** Character currently showing (the one on top before a flip completes). */
  index: number;
  target: number;
  /** Extra full turns to make before stopping on the target. */
  spins: number;
  /** 0..1 through the flip in progress; 0 when resting. */
  progress: number;
  /** Seconds to wait before starting to move. */
  delay: number;
  /** Seconds per flip. */
  flipTime: number;
}

export function createFlap(drum: readonly string[], flipTime: number): Flap {
  return {
    drum,
    index: 0,
    target: 0,
    spins: 0,
    progress: 0,
    delay: 0,
    flipTime,
  };
}

/** Unknown characters land on the drum's first entry (the blank, by convention). */
export function drumIndex(drum: readonly string[], ch: string): number {
  return Math.max(0, drum.indexOf(ch));
}

export function isMoving(flap: Flap): boolean {
  return flap.progress > 0 || flap.index !== flap.target || flap.spins > 0;
}

/** Retarget without cancelling any spin still in progress. */
export function setTarget(flap: Flap, ch: string): void {
  flap.target = drumIndex(flap.drum, ch);
}

/** Spin for roughly `seconds` (after `delay`) before settling on the target. */
export function spin(flap: Flap, seconds: number, delay = 0): void {
  const turn = flap.drum.length * flap.flipTime;
  // Never delay a flip already under way: it would freeze the leaf half-folded.
  if (flap.progress > 0) delay = 0;
  flap.spins = Math.round(seconds / turn);
  flap.delay = Math.max(flap.delay, delay);
}

/** Jump straight to the target with no animation. */
export function snap(flap: Flap): void {
  flap.index = flap.target;
  flap.spins = 0;
  flap.progress = 0;
  flap.delay = 0;
}

/** Advance by `dt` seconds. Returns how many flips completed (for the clatter). */
export function advance(flap: Flap, dt: number): number {
  if (flap.delay > 0) {
    flap.delay -= dt;
    if (flap.delay > 0) return 0;
    dt = -flap.delay;
    flap.delay = 0;
  }
  if (!isMoving(flap)) return 0;

  let flips = 0;
  flap.progress += dt / flap.flipTime;
  while (flap.progress >= 1) {
    flap.progress -= 1;
    flap.index = (flap.index + 1) % flap.drum.length;
    flips++;
    if (flap.index === flap.target) {
      if (flap.spins > 0) flap.spins--;
      else {
        flap.progress = 0;
        break;
      }
    }
  }
  return flips;
}

/** The character that will show once the flip in progress completes. */
export function nextChar(flap: Flap): string {
  return flap.drum[(flap.index + 1) % flap.drum.length];
}

export function currentChar(flap: Flap): string {
  return flap.drum[flap.index];
}
