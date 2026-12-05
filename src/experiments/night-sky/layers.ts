import { css, type Random, type Rgb } from "./sky";

function offscreen(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not supported");
  return { canvas, ctx };
}

function gaussian(random: Random) {
  return (
    Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random())
  );
}

/** A soft round halo, drawn scaled for glows around bright points. */
export function glowSprite(rgb: Rgb, size = 64): HTMLCanvasElement {
  const { canvas, ctx } = offscreen(size, size);
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, css(rgb, 0.9));
  g.addColorStop(0.18, css(rgb, 0.3));
  g.addColorStop(1, css(rgb, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Scale the Milky Way is rendered at; it's soft, so half resolution is invisible and saves memory. */
export const MILKY_SCALE = 0.5;

/**
 * The Milky Way in sky coordinates: a 2R×2R image centred on the pole, rotated
 * with the stars each frame. Soft glow clouds, a dark dust lane, and a dense
 * scatter of faint stars along a band.
 */
export function buildMilkyWay(radius: number, random: Random) {
  const size = 2 * radius * MILKY_SCALE;
  const clouds = offscreen(size, size);
  let ctx = clouds.ctx;
  ctx.scale(MILKY_SCALE, MILKY_SCALE);
  ctx.translate(radius, radius);
  // Keep detail proportional to sky size so small previews aren't overcrowded.
  const detail = Math.min(1, radius / 1800);

  const phi = random() * Math.PI;
  const ux = Math.cos(phi);
  const uy = Math.sin(phi);
  const nx = -uy;
  const ny = ux;
  const offset = radius * (0.15 + random() * 0.25);
  const wobble = random() * 10;
  const along = () => (random() * 2 - 1) * radius;
  const widthAt = (t: number) =>
    radius * 0.09 * (1 + 0.5 * Math.sin((t / radius) * 5 + wobble));
  const point = (t: number, across: number): [number, number] => [
    nx * offset + ux * t + nx * across,
    ny * offset + uy * t + ny * across,
  ];

  const tints: Rgb[] = [
    [150, 170, 255],
    [190, 160, 255],
    [255, 220, 200],
    [200, 220, 255],
  ];
  for (let i = 0; i < 120 + 580 * detail; i++) {
    const t = along();
    const [x, y] = point(t, gaussian(random) * widthAt(t));
    const r = radius * (0.02 + random() * 0.05);
    const tint = tints[Math.floor(random() * tints.length)];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, css(tint, 0.025 + random() * 0.035));
    g.addColorStop(1, css(tint, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 50 + 210 * detail; i++) {
    const t = along();
    const w = widthAt(t);
    const [x, y] = point(t, w * 0.15 + gaussian(random) * w * 0.25);
    const r = radius * (0.012 + random() * 0.02);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgb(0 0 0 / ${0.05 + random() * 0.06})`);
    g.addColorStop(1, "rgb(0 0 0 / 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  // Chrome dithers gradients; at half resolution, scaled up 2×, the dither shows
  // as a faint grid. One blur pass when building smooths it out for free per frame.
  // The specks go on afterwards so they stay crisp.
  const { canvas, ctx: final } = offscreen(size, size);
  final.filter = "blur(1.5px)";
  final.drawImage(clouds.canvas, 0, 0);
  final.filter = "none";
  ctx = final;
  ctx.scale(MILKY_SCALE, MILKY_SCALE);
  ctx.translate(radius, radius);

  ctx.fillStyle = "rgb(230 235 255)";
  for (let i = 0; i < 3000 * detail; i++) {
    const t = along();
    const [x, y] = point(t, gaussian(random) * widthAt(t) * 0.8);
    ctx.globalAlpha = 0.12 + random() * 0.35;
    const s = 1.2 / MILKY_SCALE;
    ctx.fillRect(x, y, s, s);
  }
  return canvas;
}

/** Rolling hills topped with pines, black against the sky. `baseY` is roughly where the sky ends. */
export function buildHorizon(
  w: number,
  h: number,
  dpr: number,
  random: Random,
) {
  const { canvas, ctx } = offscreen(w * dpr, h * dpr);
  ctx.scale(dpr, dpr);
  const baseY = h * 0.87;
  const amp = h * 0.025;
  const k = [random() * 10, random() * 10, random() * 10];
  const ridge = (x: number) =>
    baseY -
    amp *
      (Math.sin(x * 0.004 + k[0]) * 0.6 +
        Math.sin(x * 0.011 + k[1]) * 0.3 +
        Math.sin(x * 0.027 + k[2]) * 0.1);

  ctx.fillStyle = "#020308";
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w + 4; x += 4) ctx.lineTo(x, ridge(x));
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  for (let x = 0; x < w; x += 4 + random() * 14) {
    if (random() > 0.55) continue;
    const height = h * (0.015 + random() ** 2 * 0.05);
    const width = height * 0.42;
    const foot = ridge(x) + 2;
    ctx.fillRect(
      x - width * 0.06,
      foot - height * 0.2,
      width * 0.12,
      height * 0.2,
    );
    for (let tier = 0; tier < 3; tier++) {
      const bottom = foot - height * (0.12 + tier * 0.27);
      const half = (width * (1 - tier * 0.25)) / 2;
      ctx.beginPath();
      ctx.moveTo(x - half, bottom);
      ctx.lineTo(x, bottom - height * 0.46);
      ctx.lineTo(x + half, bottom);
      ctx.closePath();
      ctx.fill();
    }
  }
  return { canvas, baseY };
}

/** A crescent moon with a faint earthshine on its dark side and a soft halo. */
export function buildMoon(diameter: number, dpr: number) {
  const size = diameter * 5;
  const { canvas, ctx } = offscreen(size * dpr, size * dpr);
  ctx.scale(dpr, dpr);
  const c = size / 2;
  const r = diameter / 2;

  const halo = ctx.createRadialGradient(c, c, r * 0.8, c, c, c);
  halo.addColorStop(0, "rgb(215 222 255 / 0.16)");
  halo.addColorStop(1, "rgb(215 222 255 / 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = "rgb(140 150 180 / 0.12)";
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  const lit = offscreen(diameter * dpr, diameter * dpr);
  lit.ctx.scale(dpr, dpr);
  lit.ctx.fillStyle = "#f3efe2";
  lit.ctx.beginPath();
  lit.ctx.arc(r, r, r, 0, Math.PI * 2);
  lit.ctx.fill();
  lit.ctx.globalCompositeOperation = "destination-out";
  lit.ctx.beginPath();
  lit.ctx.arc(
    r + diameter * 0.36,
    r - diameter * 0.08,
    r * 0.98,
    0,
    Math.PI * 2,
  );
  lit.ctx.fill();
  ctx.drawImage(lit.canvas, c - r, c - r, diameter, diameter);

  return { canvas, size };
}
