const norm = (deg: number) => ((deg % 360) + 360) % 360;

/** Clockwise travel needed to go from `current` to point at `target`. */
export function clockwiseDelta(current: number, target: number): number {
  return norm(target - current);
}

/**
 * Next cumulative angle for a hand. Angles only ever increase, so CSS
 * transitions always sweep clockwise like a real clock instead of snapping back.
 */
export function clockwiseTo(
  current: number,
  target: number,
  extraTurns = 0,
): number {
  return current + clockwiseDelta(current, target) + 360 * extraTurns;
}

/** Which hand should take which target so the two hands travel the least. */
export function assignHands(
  a: number,
  b: number,
  [t1, t2]: readonly [number, number],
): [number, number] {
  const straight = clockwiseDelta(a, t1) + clockwiseDelta(b, t2);
  const swapped = clockwiseDelta(a, t2) + clockwiseDelta(b, t1);
  return swapped < straight ? [t2, t1] : [t1, t2];
}

export type Pattern = (
  row: number,
  col: number,
  rows: number,
  cols: number,
) => readonly [number, number];

/** Interludes played between times. Each maps a clock's position to its two hand angles. */
export const PATTERNS: Pattern[] = [
  () => [90, 270],
  () => [45, 225],
  () => [0, 180],
  (row, col, rows, cols) => {
    const deg = norm(
      (Math.atan2(col - (cols - 1) / 2, -(row - (rows - 1) / 2)) * 180) /
        Math.PI,
    );
    return [deg, norm(deg + 180)];
  },
  (row, col) => {
    const deg = norm(col * 22.5 + row * 30);
    return [deg, norm(deg + 180)];
  },
];
