/** Cell materials. The eraser is a brush that paints EMPTY, not a material of its own. */
export const EMPTY = 0;
export const SAND = 1;
export const WATER = 2;
export const WALL = 3;
/** Hidden extra: flickers upward, burns out into smoke, and is quenched by water. */
export const FIRE = 4;
export const SMOKE = 5;
export type Material = 0 | 1 | 2 | 3 | 4 | 5;

export type Random = () => number;

export interface Grid {
  width: number;
  height: number;
  cells: Uint8Array;
  /** Per-cell colour jitter, carried along as the cell moves so grains keep their look. */
  shade: Uint8Array;
  /** Remaining lifetime in steps, for fire and smoke. */
  life: Uint8Array;
  /** Set when a cell has already moved this step, so it isn't moved twice. */
  moved: Uint8Array;
  frame: number;
}

/** How far water looks sideways for a lower or free spot each step. */
const WATER_SPREAD = 4;
const FIRE_LIFE = [18, 40] as const;
const SMOKE_LIFE = [30, 70] as const;

export function createGrid(width: number, height: number): Grid {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const n = w * h;
  return {
    width: w,
    height: h,
    cells: new Uint8Array(n),
    shade: new Uint8Array(n),
    life: new Uint8Array(n),
    moved: new Uint8Array(n),
    frame: 0,
  };
}

export function clearGrid(grid: Grid): void {
  grid.cells.fill(EMPTY);
  grid.life.fill(0);
}

export function count(grid: Grid, material: Material): number {
  let n = 0;
  for (const c of grid.cells) if (c === material) n++;
  return n;
}

const lifeFor = (random: Random, [lo, hi]: readonly [number, number]) =>
  lo + Math.floor(random() * (hi - lo));

export function setCell(
  grid: Grid,
  x: number,
  y: number,
  material: Material,
  random: Random,
): void {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return;
  const i = y * grid.width + x;
  grid.cells[i] = material;
  grid.shade[i] = Math.floor(random() * 256);
  grid.life[i] =
    material === FIRE
      ? lifeFor(random, FIRE_LIFE)
      : material === SMOKE
        ? lifeFor(random, SMOKE_LIFE)
        : 0;
}

/**
 * Paints a round brush. Sand, water and fire are sprinkled only into empty cells
 * (at `density`) so pouring looks granular; walls and the eraser fill solidly and
 * overwrite whatever is there. Returns how many cells changed.
 */
export function paint(
  grid: Grid,
  cx: number,
  cy: number,
  radius: number,
  material: Material,
  random: Random,
  density = 0.5,
): number {
  const r = Math.max(0, radius);
  const solid = material === WALL || material === EMPTY;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(grid.width - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(grid.height - 1, Math.ceil(cy + r));
  let changed = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r * r + 0.25) continue;
      const i = y * grid.width + x;
      if (solid) {
        if (grid.cells[i] === material) continue;
      } else if (grid.cells[i] !== EMPTY || random() >= density) continue;
      setCell(grid, x, y, material, random);
      changed++;
    }
  }
  return changed;
}

/** Paints along a drag segment so fast strokes leave no gaps. */
export function paintLine(
  grid: Grid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  material: Material,
  random: Random,
  density?: number,
): number {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, radius * 0.5)));
  let changed = 0;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    changed += paint(
      grid,
      x0 + (x1 - x0) * t,
      y0 + (y1 - y0) * t,
      radius,
      material,
      random,
      density,
    );
  }
  return changed;
}

function swap(grid: Grid, a: number, b: number): void {
  const { cells, shade, life, moved } = grid;
  const c = cells[a];
  cells[a] = cells[b];
  cells[b] = c;
  const s = shade[a];
  shade[a] = shade[b];
  shade[b] = s;
  const l = life[a];
  life[a] = life[b];
  life[b] = l;
  // Only the mover is marked: the cell it left must stay open to others this step,
  // or a sideways shuffle along the floor would leave holes that never fill.
  moved[b] = 1;
}

/**
 * Advances the automaton one step and returns how many cells moved or changed.
 * Rows are processed bottom-up, alternating scan direction per row and per frame
 * so piles don't lean one way.
 */
export function step(grid: Grid, random: Random): number {
  const { width: w, height: h, cells, life, moved } = grid;
  moved.fill(0);
  grid.frame++;
  let changes = 0;

  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? WALL : cells[y * w + x];
  const tryMove = (i: number, x: number, y: number, into: number[]) => {
    const t = at(x, y);
    if (!into.includes(t)) return false;
    const j = y * w + x;
    if (moved[j]) return false;
    swap(grid, i, j);
    changes++;
    return true;
  };
  const EMPTY_ONLY = [EMPTY];
  const SAND_INTO = [EMPTY, WATER];
  const GAS_INTO = [EMPTY];

  for (let y = h - 1; y >= 0; y--) {
    const ltr = ((y + grid.frame) & 1) === 0;
    for (let k = 0; k < w; k++) {
      const x = ltr ? k : w - 1 - k;
      const i = y * w + x;
      if (moved[i]) continue;
      const m = cells[i];
      if (m === EMPTY || m === WALL) continue;
      const side = random() < 0.5 ? -1 : 1;

      if (m === SAND) {
        // Sinking through water is a little slower than falling through air.
        if (at(x, y + 1) === EMPTY && tryMove(i, x, y + 1, EMPTY_ONLY))
          continue;
        if (at(x, y + 1) === WATER && random() < 0.6) {
          if (tryMove(i, x, y + 1, SAND_INTO)) continue;
        }
        if (tryMove(i, x + side, y + 1, SAND_INTO)) continue;
        tryMove(i, x - side, y + 1, SAND_INTO);
      } else if (m === WATER) {
        if (tryMove(i, x, y + 1, EMPTY_ONLY)) continue;
        if (tryMove(i, x + side, y + 1, EMPTY_ONLY)) continue;
        if (tryMove(i, x - side, y + 1, EMPTY_ONLY)) continue;
        // Flow sideways: prefer a spot with a drop below it, else the furthest free one.
        let moveTo = -1;
        for (const dir of [side, -side]) {
          let best = -1;
          for (let d = 1; d <= WATER_SPREAD; d++) {
            const nx = x + dir * d;
            if (at(nx, y) !== EMPTY || moved[y * w + nx]) break;
            best = nx;
            if (at(nx, y + 1) === EMPTY) break;
          }
          if (best >= 0) {
            moveTo = best;
            break;
          }
        }
        if (moveTo >= 0) tryMove(i, moveTo, y, EMPTY_ONLY);
      } else if (m === FIRE || m === SMOKE) {
        if (
          m === FIRE &&
          (at(x, y - 1) === WATER ||
            at(x, y + 1) === WATER ||
            at(x - 1, y) === WATER ||
            at(x + 1, y) === WATER)
        ) {
          life[i] = 0;
        }
        if (life[i] <= 1) {
          if (m === FIRE) setCell(grid, x, y, SMOKE, random);
          else cells[i] = EMPTY;
          moved[i] = 1;
          changes++;
          continue;
        }
        life[i]--;
        changes++;
        // Gases wander: they don't always rise every step.
        if (random() < (m === FIRE ? 0.35 : 0.25)) continue;
        if (tryMove(i, x + (random() < 0.5 ? 0 : side), y - 1, GAS_INTO))
          continue;
        if (tryMove(i, x, y - 1, GAS_INTO)) continue;
        tryMove(i, x + side, y, GAS_INTO);
      }
    }
  }
  return changes;
}

/** Steps until nothing moves (or `maxSteps`), for still frames. Returns steps taken. */
export function settle(grid: Grid, random: Random, maxSteps = 600): number {
  // Some moves are chance-based (sand sinking through water), so one quiet step
  // isn't proof of rest.
  let quiet = 0;
  for (let s = 1; s <= maxSteps; s++) {
    quiet = step(grid, random) === 0 ? quiet + 1 : 0;
    if (quiet >= 8) return s;
  }
  return maxSteps;
}

/**
 * Copies `from` into a new grid of the given size, anchored to the bottom so the
 * floor stays put. Cells that fall outside are dropped.
 */
export function resizeGrid(from: Grid, width: number, height: number): Grid {
  const to = createGrid(width, height);
  const dy = to.height - from.height;
  const dx = Math.floor((to.width - from.width) / 2);
  for (let y = 0; y < from.height; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= to.height) continue;
    for (let x = 0; x < from.width; x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= to.width) continue;
      const a = y * from.width + x;
      const b = ty * to.width + tx;
      to.cells[b] = from.cells[a];
      to.shade[b] = from.shade[a];
      to.life[b] = from.life[a];
    }
  }
  to.frame = from.frame;
  return to;
}

/** A small resting scene: rolling dunes, a walled basin holding a pool, and a ledge. */
export function buildScene(grid: Grid, random: Random): void {
  const { width: w, height: h } = grid;
  clearGrid(grid);
  const basinL = Math.floor(w * 0.56);
  const basinR = Math.floor(w * 0.86);
  const basinTop = Math.floor(h * 0.62);
  const floor = h - 1;
  for (let x = 0; x < w; x++) {
    const u = x / w;
    const dune =
      h * (0.2 + 0.08 * Math.sin(u * 9 + 0.6) + 0.05 * Math.sin(u * 23));
    const inBasin = x > basinL && x < basinR;
    const top = Math.round(floor - (inBasin ? h * 0.06 : dune));
    for (let y = Math.max(0, top); y <= floor; y++)
      setCell(grid, x, y, SAND, random);
    if (inBasin) {
      for (let y = basinTop; y < Math.max(0, top); y++)
        setCell(grid, x, y, WATER, random);
    }
  }
  for (const wx of [basinL, basinR]) {
    for (let y = Math.floor(h * 0.58); y <= floor; y++)
      setCell(grid, wx, y, WALL, random);
  }
  // A tilted ledge up and to the left, for later pours to slide off.
  const lx0 = Math.floor(w * 0.12);
  const lx1 = Math.floor(w * 0.36);
  for (let x = lx0; x <= lx1; x++) {
    const y = Math.floor(h * 0.38 + (x - lx0) * 0.25);
    setCell(grid, x, y, WALL, random);
  }
}

type Rgb = readonly [number, number, number];
const BASE: Record<Material, Rgb> = {
  [EMPTY]: [14, 15, 19],
  [SAND]: [222, 184, 120],
  [WATER]: [54, 128, 214],
  [WALL]: [120, 122, 132],
  [FIRE]: [255, 120, 30],
  [SMOKE]: [90, 90, 96],
};
/** How strongly each material's colour varies cell to cell. */
const JITTER: Record<Material, number> = {
  [EMPTY]: 0,
  [SAND]: 0.22,
  [WATER]: 0.08,
  [WALL]: 0.14,
  [FIRE]: 0,
  [SMOKE]: 0.15,
};

/**
 * Colour lookup: `palette[material * 256 + shade]` is a pixel packed for a
 * little-endian Uint32 view over ImageData (0xAABBGGRR). Fire is indexed by
 * remaining life instead of shade, so it cools from yellow to red as it burns out.
 */
export function buildPalette(): Uint32Array {
  const out = new Uint32Array(6 * 256);
  const pack = (r: number, g: number, b: number) => {
    const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    return ((255 << 24) | (c(b) << 16) | (c(g) << 8) | c(r)) >>> 0;
  };
  for (let m = 0 as Material; m <= SMOKE; m = (m + 1) as Material) {
    const [r, g, b] = BASE[m];
    for (let s = 0; s < 256; s++) {
      const u = s / 255;
      if (m === FIRE) {
        out[m * 256 + s] = pack(255, 60 + 190 * u, 20 + 120 * u * u);
        continue;
      }
      const k = 1 + (u - 0.5) * 2 * JITTER[m];
      out[m * 256 + s] = pack(r * k, g * k, b * k);
    }
  }
  return out;
}
