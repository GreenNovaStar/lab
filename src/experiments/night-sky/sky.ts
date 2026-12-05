export type Rgb = readonly [number, number, number];
export type Random = () => number;

export const css = ([r, g, b]: Rgb, alpha = 1) =>
  `rgb(${r} ${g} ${b} / ${alpha})`;

/** Star tints from hot to cool, with how common each is. */
export const STAR_COLORS: readonly Rgb[] = [
  [205, 220, 255],
  [244, 246, 255],
  [255, 242, 216],
  [255, 214, 173],
];
const COLOR_WEIGHTS = [0.2, 0.45, 0.25, 0.1];

export interface Star {
  /** Sky coordinates: distance and angle from the celestial pole. */
  r: number;
  a: number;
  alpha: number;
  size: number;
  /** Index into STAR_COLORS. */
  color: number;
  twinkle: number;
  phase: number;
  /** Bright enough to get a glow halo. */
  bright: boolean;
}

/** Radius around the pole that keeps the screen covered at every rotation. */
export function skyRadius(px: number, py: number, w: number, h: number) {
  return Math.max(
    Math.hypot(px, py),
    Math.hypot(w - px, py),
    Math.hypot(px, h - py),
    Math.hypot(w - px, h - py),
  );
}

/** Stars spread evenly over the disc, mostly faint, sorted by colour so drawing can batch fills. */
export function createStars(
  count: number,
  radius: number,
  random: Random,
): Star[] {
  const stars = Array.from({ length: count }, (): Star => {
    // A steep power curve: like the real sky, faint stars vastly outnumber bright ones.
    const b = random() ** 6;
    let pick = random();
    let color = 0;
    while (color < COLOR_WEIGHTS.length - 1 && pick > COLOR_WEIGHTS[color]) {
      pick -= COLOR_WEIGHTS[color];
      color++;
    }
    return {
      // sqrt keeps density uniform by area instead of bunching at the pole.
      r: Math.sqrt(random()) * radius,
      a: random() * Math.PI * 2,
      alpha: 0.18 + 0.82 * b,
      size: 0.6 + b * 1.8,
      color,
      twinkle: 1.5 + random() * 3.5,
      phase: random() * Math.PI * 2,
      bright: b > 0.35,
    };
  });
  return stars.sort((s, t) => s.color - t.color);
}

export interface SkyPoint {
  r: number;
  a: number;
}

export function toSky(
  x: number,
  y: number,
  px: number,
  py: number,
  rotation: number,
): SkyPoint {
  return {
    r: Math.hypot(x - px, y - py),
    a: Math.atan2(y - py, x - px) - rotation,
  };
}

export function fromSky(
  { r, a }: SkyPoint,
  px: number,
  py: number,
  rotation: number,
): [number, number] {
  return [px + Math.cos(a + rotation) * r, py + Math.sin(a + rotation) * r];
}

/** 0 → 1 → 0 over p ∈ [0, 1], ramping over the first and last `edge` fraction. */
export function edgeFade(p: number, edge: number): number {
  return Math.max(0, Math.min(1, p / edge, (1 - p) / edge));
}

export interface Meteor {
  x: number;
  y: number;
  dx: number;
  dy: number;
  speed: number;
  length: number;
  born: number;
  life: number;
}

export function makeMeteor(
  random: Random,
  w: number,
  h: number,
  born: number,
  at?: readonly [number, number],
): Meteor {
  const [x, y] = at ?? [w * (0.1 + random() * 0.8), h * random() * 0.45];
  // Always falling: 20–66° below horizontal, to the left or right.
  const tilt = 0.35 + random() * 0.8;
  const angle = random() < 0.5 ? tilt : Math.PI - tilt;
  return {
    x,
    y,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    speed: 700 + random() * 600,
    length: 90 + random() * 150,
    born,
    life: 0.45 + random() * 0.6,
  };
}

export interface MeteorFrame {
  hx: number;
  hy: number;
  tx: number;
  ty: number;
  alpha: number;
}

export function meteorAt(m: Meteor, t: number): MeteorFrame | null {
  const age = t - m.born;
  if (age < 0 || age > m.life) return null;
  const travelled = m.speed * age;
  const hx = m.x + m.dx * travelled;
  const hy = m.y + m.dy * travelled;
  // The tail grows out of the start point; it never reaches back past it.
  const len = Math.min(m.length, travelled);
  return {
    hx,
    hy,
    tx: hx - m.dx * len,
    ty: hy - m.dy * len,
    alpha: Math.sin((Math.PI * age) / m.life),
  };
}

/** Something that crosses the sky in a straight line at constant speed. */
export interface Drifter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
}

export interface DrifterFrame {
  x: number;
  y: number;
  /** Fraction of the crossing completed, 0–1. */
  p: number;
}

export function driftAt(d: Drifter, t: number): DrifterFrame | null {
  const age = t - d.born;
  if (age < 0 || age > d.life) return null;
  return { x: d.x + d.vx * age, y: d.y + d.vy * age, p: age / d.life };
}

/** A drifter entering from beyond one side and leaving past the other. */
export function makeCrossing(
  random: Random,
  w: number,
  h: number,
  born: number,
  speed: number,
  margin: number,
  yRange: readonly [number, number],
): Drifter {
  const fromLeft = random() < 0.5;
  const y = h * (yRange[0] + random() * (yRange[1] - yRange[0]));
  const slope = (random() - 0.5) * 0.4;
  const vx = Math.cos(slope) * speed * (fromLeft ? 1 : -1);
  return {
    x: fromLeft ? -margin : w + margin,
    y,
    vx,
    vy: Math.sin(slope) * speed,
    born,
    life: (w + 2 * margin) / Math.abs(vx),
  };
}

export interface Comet extends Drifter {
  tail: number;
  /** When it actually became visible; it fades in from here, wherever it is on its path. */
  shown: number;
}

export function makeComet(
  random: Random,
  w: number,
  h: number,
  born: number,
  speedScale = 1,
  /** Start this fraction of the way across, e.g. so the first comet is already in view. */
  startAt = 0,
): Comet {
  const tail = Math.max(80, Math.min(w, h) * (0.18 + random() * 0.12));
  const speed = (14 + random() * 12) * speedScale;
  const crossing = makeCrossing(
    random,
    w,
    h,
    born,
    speed,
    tail * 1.4,
    [0.12, 0.45],
  );
  return {
    ...crossing,
    born: born - crossing.life * startAt,
    tail,
    shown: born,
  };
}

/** Seconds a comet takes to fade in after it appears. */
export const COMET_FADE_IN = 4;

export function cometAlpha(c: Comet, p: number, t: number): number {
  return (
    edgeFade(p, 0.12) * Math.min(1, Math.max(0, (t - c.shown) / COMET_FADE_IN))
  );
}

/** Comet tails point away from the sun. */
export function tailAngle(x: number, y: number, sunX: number, sunY: number) {
  return Math.atan2(y - sunY, x - sunX);
}
