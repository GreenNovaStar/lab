import { createSurface, pixelRatio } from "../../lib/canvas";
import { startLoop, type Loop } from "../../lib/loop";
import type { Experiment } from "../../types";
import {
  MILKY_SCALE,
  buildHorizon,
  buildMilkyWay,
  buildMoon,
  glowSprite,
} from "./layers";
import {
  STAR_COLORS,
  createStars,
  css,
  driftAt,
  edgeFade,
  fromSky,
  cometAlpha,
  cometTails,
  tailStrands,
  makeComet,
  makeCrossing,
  intensifyShower,
  makeMeteor,
  meteorAt,
  showerMeteor,
  showerRate,
  startShower,
  skyRadius,
  toSky,
  type Comet,
  type Drifter,
  type Meteor,
  type Rgb,
  type Shower,
  type SkyPoint,
  type Star,
} from "./sky";

/** Where things start on screen, as fractions of width/height. They then turn with the sky. */
const PLANETS: {
  x: number;
  y: number;
  rgb: Rgb;
  size: number;
  glow: number;
}[] = [
  { x: 0.36, y: 0.44, rgb: [255, 246, 226], size: 3, glow: 30 },
  { x: 0.57, y: 0.52, rgb: [255, 168, 118], size: 2, glow: 18 },
  { x: 0.82, y: 0.42, rgb: [255, 234, 196], size: 2.4, glow: 22 },
];
const MOON_AT = { x: 0.2, y: 0.3 };

const range = (random: () => number, [lo, hi]: readonly [number, number]) =>
  lo + random() * (hi - lo);

const experiment: Experiment = {
  meta: {
    title: "Night sky",
    description:
      "A slowly turning night sky with twinkling stars, planets, a crescent moon, shooting stars, satellites and the odd comet. Click to start a meteor shower.",
    tags: ["canvas", "generative", "ambient"],
    created: "2026-12-04",
  },

  mount(el, opts) {
    const random = Math.random;
    const { preview } = opts;
    // Negative = counter-clockwise on screen, like the northern sky around the pole star.
    // Previews spin faster so the motion reads in a small, briefly seen card.
    const spin = preview ? -0.02 : -0.006;
    const meteorGap = preview ? ([1.2, 3] as const) : ([4, 10] as const);
    const cometGap = preview ? ([4, 8] as const) : ([50, 100] as const);
    const satelliteGap = [20, 45] as const;

    let pole = { x: 0, y: 0 };
    let radius = 0;
    let stars: Star[] = [];
    let milky: HTMLCanvasElement | undefined;
    let horizon: { canvas: HTMLCanvasElement; baseY: number } | undefined;
    let moon: { canvas: HTMLCanvasElement; size: number } | undefined;
    let sky: CanvasGradient | undefined;
    let planetsAt: SkyPoint[] = [];
    let moonAt: SkyPoint = { r: 0, a: 0 };
    let now = 0;
    let loop: Loop | undefined;

    const starGlows = STAR_COLORS.map((rgb) => glowSprite(rgb));
    const planetGlows = PLANETS.map((p) => glowSprite(p.rgb));
    const cometGlow = glowSprite([200, 230, 255]);

    const surface = createSurface(el, (w, h, ctx) => {
      pole = { x: w * 0.66, y: h * 0.16 };
      radius = skyRadius(pole.x, pole.y, w, h);
      const perStar = preview ? 500 : 850;
      stars = createStars(
        Math.min(2600, Math.round((w * h) / perStar)),
        radius,
        random,
      );
      milky = buildMilkyWay(radius, random);
      const dpr = pixelRatio();
      horizon = buildHorizon(w, h, dpr, random);
      moon = buildMoon(Math.max(14, Math.min(w, h) * 0.035), dpr);

      sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#02030a");
      sky.addColorStop(0.55, "#060a1a");
      sky.addColorStop(0.82, "#0e1830");
      sky.addColorStop(0.9, "#1a2440");

      // Anchor planets and moon to their starting screen spots at the current rotation.
      const rotation = spin * now;
      planetsAt = PLANETS.map((p) =>
        toSky(p.x * w, p.y * h, pole.x, pole.y, rotation),
      );
      moonAt = toSky(MOON_AT.x * w, MOON_AT.y * h, pole.x, pole.y, rotation);
      loop?.redraw();
    });
    const { ctx } = surface;

    let meteors: Meteor[] = [];
    let comet: Comet | null = null;
    let satellite: Drifter | null = null;
    let nextMeteor = preview ? 0.8 : range(random, [2, 5]);
    let nextComet = preview ? 1.5 : 3;
    let firstComet = true;
    let nextSatellite = range(random, [8, 20]);
    let shower: Shower | null = null;
    // Fractional meteors owed by the shower; spawned once they add up to whole ones.
    let showerDebt = 0;

    const spawnEvents = (t: number, dt: number, w: number, h: number) => {
      if (shower) {
        showerDebt += showerRate(shower, t) * dt;
        while (showerDebt >= 1) {
          meteors.push(showerMeteor(random, shower, w, h, t));
          showerDebt -= 1;
        }
        if (t > shower.end) {
          shower = null;
          showerDebt = 0;
        }
      }
      // Hold back stray meteors during a shower so every streak shares its direction.
      if (shower) nextMeteor = Math.max(nextMeteor, t + 1);
      if (t >= nextMeteor) {
        meteors.push(makeMeteor(random, w, h, t));
        nextMeteor = t + range(random, meteorGap);
      }
      if (!comet && t >= nextComet) {
        // The first one starts a quarter of the way across so it's seen soon after opening.
        comet = makeComet(
          random,
          w,
          h,
          t,
          preview ? 4 : 1,
          firstComet ? 0.25 : 0,
        );
        firstComet = false;
      }
      if (!satellite && t >= nextSatellite) {
        satellite = makeCrossing(
          random,
          w,
          h,
          t,
          range(random, [35, 60]),
          10,
          [0.08, 0.6],
        );
      }
    };

    const drawTail = (
      x: number,
      y: number,
      fromAngle: number,
      toAngle: number,
      length: number,
      spread: number,
      rgb: Rgb,
      alpha: number,
      count: number,
      width: number,
    ) => {
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      for (const s of tailStrands(
        x,
        y,
        fromAngle,
        toAngle,
        length,
        spread,
        count,
        alpha,
      )) {
        const g = ctx.createLinearGradient(x, y, s.ex, s.ey);
        g.addColorStop(0, css(rgb, s.alpha));
        g.addColorStop(1, css(rgb, 0));
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(s.cx, s.cy, s.ex, s.ey);
        ctx.stroke();
      }
    };

    loop = startLoop((t, dt) => {
      now = t;
      const { width: w, height: h } = surface;
      if (!w || !h || !milky || !horizon || !moon || !sky) return;
      const rotation = spin * t;
      const horizonY = horizon.baseY;

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(pole.x, pole.y);
      ctx.rotate(rotation);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(
        milky,
        -radius,
        -radius,
        milky.width / MILKY_SCALE,
        milky.height / MILKY_SCALE,
      );
      ctx.restore();

      // Stars: more twinkle and more dimming toward the horizon, where there's more air.
      const band = h * 0.18;
      let color = -1;
      for (const s of stars) {
        const a = s.a + rotation;
        const x = pole.x + Math.cos(a) * s.r;
        const y = pole.y + Math.sin(a) * s.r;
        if (x < -6 || x > w + 6 || y < -6 || y > horizonY) continue;
        const high = Math.min(Math.max((horizonY - y) / band, 0), 1);
        const amp = 0.12 + (1 - high) * 0.45;
        const twinkle =
          1 - amp * (0.5 + 0.5 * Math.sin(t * s.twinkle + s.phase));
        ctx.globalAlpha = s.alpha * twinkle * (0.35 + 0.65 * high);
        if (s.color !== color) {
          color = s.color;
          ctx.fillStyle = css(STAR_COLORS[color]);
        }
        if (s.bright) {
          const g = 4 + s.size * 5;
          ctx.drawImage(starGlows[color], x - g / 2, y - g / 2, g, g);
        }
        ctx.fillRect(x - s.size / 2, y - s.size / 2, s.size, s.size);
      }

      // Planets shine steadily: no twinkle.
      PLANETS.forEach((p, i) => {
        const [x, y] = fromSky(planetsAt[i], pole.x, pole.y, rotation);
        if (y > horizonY + p.glow) return;
        ctx.globalAlpha = 0.85;
        ctx.drawImage(
          planetGlows[i],
          x - p.glow / 2,
          y - p.glow / 2,
          p.glow,
          p.glow,
        );
        ctx.globalAlpha = 1;
        ctx.fillStyle = css(p.rgb);
        ctx.beginPath();
        ctx.arc(x, y, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      });

      {
        const [x, y] = fromSky(moonAt, pole.x, pole.y, rotation);
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.translate(x, y);
        ctx.rotate(rotation);
        ctx.drawImage(
          moon.canvas,
          -moon.size / 2,
          -moon.size / 2,
          moon.size,
          moon.size,
        );
        ctx.restore();
      }

      spawnEvents(t, dt, w, h);
      ctx.globalCompositeOperation = "lighter";

      if (satellite) {
        const s = driftAt(satellite, t);
        if (!s) {
          satellite = null;
          nextSatellite = t + range(random, satelliteGap);
        } else {
          ctx.globalAlpha = 0.75 * edgeFade(s.p, 0.08);
          ctx.fillStyle = "rgb(235 240 255)";
          ctx.fillRect(s.x - 0.7, s.y - 0.7, 1.4, 1.4);
        }
      }

      if (comet) {
        const c = driftAt(comet, t);
        if (!c) {
          comet = null;
          nextComet = t + range(random, cometGap);
        } else {
          ctx.globalAlpha = cometAlpha(comet, c.p, t);
          // The sun sits well below the horizon; the dust tail bends away from it.
          const tails = cometTails(
            comet.vx,
            comet.vy,
            c.x,
            c.y,
            w * 0.5,
            h * 1.6,
          );
          // Dust tail: wide, warm, curving from straight-behind toward away-from-sun.
          drawTail(
            c.x,
            c.y,
            tails.ion,
            tails.dust,
            comet.tail,
            comet.tail * 0.26,
            [255, 238, 205],
            0.75,
            26,
            3.5,
          );
          // Ion tail: narrow, blue, straight behind.
          drawTail(
            c.x,
            c.y,
            tails.ion,
            tails.ion,
            comet.tail * 1.3,
            comet.tail * 0.04,
            [165, 205, 255],
            0.6,
            7,
            1.6,
          );
          ctx.drawImage(cometGlow, c.x - 24, c.y - 24, 48, 48);
          ctx.fillStyle = "rgb(245 250 255)";
          ctx.beginPath();
          ctx.arc(c.x, c.y, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.lineCap = "round";
      ctx.lineWidth = 1.6;
      meteors = meteors.filter((m) => {
        const f = meteorAt(m, t);
        if (!f) return t < m.born;
        const g = ctx.createLinearGradient(f.tx, f.ty, f.hx, f.hy);
        g.addColorStop(0, "rgb(200 220 255 / 0)");
        g.addColorStop(1, `rgb(255 255 255 / ${f.alpha})`);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(f.tx, f.ty);
        ctx.lineTo(f.hx, f.hy);
        ctx.stroke();
        ctx.globalAlpha = f.alpha * 0.8;
        ctx.drawImage(starGlows[1], f.hx - 6, f.hy - 6, 12, 12);
        return true;
      });

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.drawImage(horizon.canvas, 0, 0, w, h);
    }, opts);

    const onDown = () => {
      shower = shower
        ? intensifyShower(shower, now)
        : startShower(random, surface.width, surface.height, now);
    };
    if (!preview && !opts.reducedMotion)
      el.addEventListener("pointerdown", onDown);

    return () => {
      loop?.stop();
      el.removeEventListener("pointerdown", onDown);
      surface.destroy();
    };
  },
};

export default experiment;
