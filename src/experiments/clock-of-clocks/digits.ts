/**
 * Each digit is a 4×6 grid of clocks. A cell's box-drawing character says which
 * neighbours its two hands point at, so digits are drawn as connected outlines.
 */
export const DIGIT_COLS = 4;
export const DIGIT_ROWS = 6;

export type Glyph = "┌" | "┐" | "└" | "┘" | "─" | "│" | " ";

/** Hand angles in degrees, clockwise from 12 o'clock. */
export const GLYPH_ANGLES: Record<Glyph, readonly [number, number]> = {
  "┌": [90, 180],
  "┐": [270, 180],
  "└": [0, 90],
  "┘": [0, 270],
  "─": [90, 270],
  "│": [0, 180],
  // Unused cells rest pointing to 7:30, like a clock at idle.
  " ": [225, 225],
};

// prettier-ignore
export const DIGITS: readonly (readonly string[])[] = [
  ['┌──┐', '│┌┐│', '││││', '││││', '│└┘│', '└──┘'],
  ['┌─┐ ', '└┐│ ', ' ││ ', ' ││ ', ' ││ ', ' └┘ '],
  ['┌──┐', '└─┐│', '┌─┘│', '│┌─┘', '│└─┐', '└──┘'],
  ['┌──┐', '└─┐│', '┌─┘│', '└─┐│', '┌─┘│', '└──┘'],
  ['┌┐┌┐', '││││', '│└┘│', '└─┐│', '  ││', '  └┘'],
  ['┌──┐', '│┌─┘', '│└─┐', '└─┐│', '┌─┘│', '└──┘'],
  ['┌──┐', '│┌─┘', '│└─┐', '│┌┐│', '│└┘│', '└──┘'],
  ['┌──┐', '└─┐│', '  ││', '  ││', '  ││', '  └┘'],
  ['┌──┐', '│┌┐│', '│└┘│', '│┌┐│', '│└┘│', '└──┘'],
  ['┌──┐', '│┌┐│', '│└┘│', '└─┐│', '┌─┘│', '└──┘'],
];

/** `null` means a blank digit (the leading zero of a 12-hour clock). */
export function glyphAt(digit: number | null, row: number, col: number): Glyph {
  if (digit === null) return " ";
  return DIGITS[digit][row][col] as Glyph;
}

export function timeDigits(date: Date, hour12: boolean): (number | null)[] {
  let hours = date.getHours();
  if (hour12) hours = hours % 12 || 12;
  const minutes = date.getMinutes();
  const tens = Math.floor(hours / 10);
  return [
    hour12 && tens === 0 ? null : tens,
    hours % 10,
    Math.floor(minutes / 10),
    minutes % 10,
  ];
}
