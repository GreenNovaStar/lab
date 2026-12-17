export type Random = () => number;

/** One damped pendulum: A·sin(f·t + p)·e^(−d·t). */
export interface Pendulum {
  amp: number;
  freq: number;
  phase: number;
  decay: number;
}

/** Pendulums summed on each axis. Amplitudes per axis start out summing to 1. */
export interface Harmonograph {
  x: Pendulum[];
  y: Pendulum[];
}

/** Below this envelope the pen barely moves, so the drawing counts as finished. */
export const FINISHED_ENVELOPE = 0.06;

export function axisAt(pendulums: readonly Pendulum[], t: number): number {
  let sum = 0;
  for (const p of pendulums)
    sum += p.amp * Math.sin(p.freq * t + p.phase) * Math.exp(-p.decay * t);
  return sum;
}

/** Pen position in [-1, 1] on both axes. */
export function penAt(h: Harmonograph, t: number): { x: number; y: number } {
  return { x: axisAt(h.x, t), y: axisAt(h.y, t) };
}

/** Drawing time over which a push eases from the old motion into the new one. */
export const BLEND = 0.6;

/**
 * A stretch of the drawing made by one machine state from `from` onwards. A push
 * changes where the pen would be, so the stretch eases in from the previous one
 * instead of jumping, which would leave a gap in the line.
 */
export interface Stretch {
  from: number;
  machine: Harmonograph;
  prev?: Stretch;
}

export function stretchPen(s: Stretch, t: number): { x: number; y: number } {
  const p = penAt(s.machine, t);
  const k = (t - s.from) / BLEND;
  if (!s.prev || k >= 1) return p;
  const q = stretchPen(s.prev, t);
  const w = k <= 0 ? 0 : k * k * (3 - 2 * k);
  return { x: q.x + (p.x - q.x) * w, y: q.y + (p.y - q.y) * w };
}

/** Largest swing an axis can reach at time t (an upper bound on |axisAt|). */
export function axisEnvelope(pendulums: readonly Pendulum[], t: number) {
  let sum = 0;
  for (const p of pendulums) sum += Math.abs(p.amp) * Math.exp(-p.decay * t);
  return sum;
}

export function envelope(h: Harmonograph, t: number): number {
  return Math.max(axisEnvelope(h.x, t), axisEnvelope(h.y, t));
}

export function isFinished(
  h: Harmonograph,
  t: number,
  threshold = FINISHED_ENVELOPE,
): boolean {
  return envelope(h, t) < threshold;
}

/** First time (to within `tolerance`) at which the drawing counts as finished. */
export function finishTime(
  h: Harmonograph,
  threshold = FINISHED_ENVELOPE,
  tolerance = 0.01,
): number {
  if (isFinished(h, 0, threshold)) return 0;
  // The envelope only shrinks, so bracket the crossing by doubling, then bisect.
  let lo = 0;
  let hi = 1;
  while (!isFinished(h, hi, threshold)) {
    lo = hi;
    hi *= 2;
    // Zero decay never finishes; give up rather than loop forever.
    if (hi > 1e6) return Infinity;
  }
  while (hi - lo > tolerance) {
    const mid = (lo + hi) / 2;
    if (isFinished(h, mid, threshold)) hi = mid;
    else lo = mid;
  }
  return hi;
}

function randomAxis(random: Random, count: number): Pendulum[] {
  const weights = Array.from({ length: count }, (_, i) =>
    // The first pendulum dominates so the figure has a clear main shape.
    i === 0 ? 1 + random() : 0.2 + random() * 0.8,
  );
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => ({
    amp: w / total,
    // Near-integer ratios give Lissajous figures; the slight detune makes them precess.
    freq: 1 + Math.floor(random() * 4) + (random() - 0.5) * 0.04,
    phase: random() * Math.PI * 2,
    decay: 0.012 + random() * 0.02,
  }));
}

/** A fresh machine with 2–3 pendulums per axis. */
export function randomHarmonograph(random: Random): Harmonograph {
  return {
    x: randomAxis(random, 2 + Math.floor(random() * 2)),
    y: randomAxis(random, 2 + Math.floor(random() * 2)),
  };
}

function pushAxis(
  pendulums: readonly Pendulum[],
  t: number,
  push: number,
  maxEnvelope: number,
): Pendulum[] {
  const strength = Math.abs(push);
  const share = 1 / pendulums.length;
  const next = pendulums.map((p, i) => ({
    ...p,
    // Added in today's units: e^(d·t) undoes the decay so the push is felt at full size now.
    amp: p.amp + strength * 0.6 * share * Math.exp(p.decay * t),
    // Alternate the direction so a push twists the figure instead of just sliding it.
    phase: p.phase + push * 0.35 * (i % 2 ? -1 : 1),
  }));
  const env = axisEnvelope(next, t);
  if (env <= maxEnvelope) return next;
  const scale = maxEnvelope / env;
  return next.map((p) => ({ ...p, amp: p.amp * scale }));
}

/**
 * Gives the swinging machine a push at time t. `dx`/`dy` are drag distances as a
 * fraction of the drawing radius. Energy is capped so the pen stays on the paper.
 */
export function nudge(
  h: Harmonograph,
  t: number,
  dx: number,
  dy: number,
  maxEnvelope = 1,
): Harmonograph {
  return {
    x: pushAxis(h.x, t, dx, maxEnvelope),
    y: pushAxis(h.y, t, dy, maxEnvelope),
  };
}
