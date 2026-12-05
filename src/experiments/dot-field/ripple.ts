export interface RippleShape {
  /** How fast the ring expands, px/s. */
  speed: number;
  /** Half-thickness of the ring, px. */
  band: number;
  /** Peak outward acceleration, px/s². */
  strength: number;
  /** Seconds for the push to fall to ~37%; the ring weakens as it spreads. */
  decay: number;
  /** Seconds before the ripple is discarded. */
  life: number;
}

/**
 * Radial acceleration (positive = outward) a ripple of the given age applies to
 * a dot `dist` px from its origin. Only dots near the expanding wavefront feel
 * it: just ahead of the ring they're pushed out, just behind they're pulled
 * back. The net kick is ~zero, so dots settle once the ring passes and the
 * disturbance travels outward as a thin ring rather than a growing disk.
 */
export function rippleForce(
  dist: number,
  age: number,
  shape: RippleShape,
): number {
  if (age < 0 || age > shape.life) return 0;
  const offset = (dist - age * shape.speed) / shape.band;
  if (Math.abs(offset) >= 1) return 0;
  return (
    shape.strength * Math.sin(Math.PI * offset) * Math.exp(-age / shape.decay)
  );
}
