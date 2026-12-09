export type ScissorsPaths = {
  R: string;
  r: string;
  h: string;
  g: string;
  l: string;
  d: string;
};

type PixelCell = keyof ScissorsPaths | '.';
type BandHit = { offset: number; halfWidth: number };

const GRID_WIDTH = 40;
const GRID_HEIGHT = 44;
const CENTER_X = 20;
const PIVOT_Y = 19;
const RING_CENTER_Y = 9;
const TIP_Y = 42;
const RING_OUTER_RADIUS = 8.6;
const RING_INNER_RADIUS = 3.5;
const RING_HOLE_RADIUS_SQUARED = 12.25;
const PIVOT_RADIUS = 2.7;

function measureBand(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  startHalfWidth: number,
  endHalfWidth: number,
): BandHit | null {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = ((x - ax) * dx + (y - ay) * dy) / lengthSquared;
  if (t < 0 || t > 1) return null;
  const offset = ((x - ax) * dy - (y - ay) * dx) / Math.sqrt(lengthSquared);
  const halfWidth = startHalfWidth + (endHalfWidth - startHalfWidth) * t;
  if (Math.abs(offset) > halfWidth) return null;
  return { offset, halfWidth };
}

function paintGrid(snip: boolean): PixelCell[][] {
  const spread = snip ? 0.08 : 1;
  const ringOffset = 9.3 + 1.7 * spread;
  const tipOffset = 1.2 + 12 * spread;
  const grid: PixelCell[][] = Array.from({ length: GRID_HEIGHT }, () =>
    Array<PixelCell>(GRID_WIDTH).fill('.'),
  );

  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const pixelX = x + 0.5;
      const pixelY = y + 0.5;

      for (const side of [-1, 1]) {
        const ringX = CENTER_X + side * ringOffset;
        const arm = measureBand(pixelX, pixelY, ringX, RING_CENTER_Y, CENTER_X, PIVOT_Y, 2, 2);
        if (arm) {
          const dx = pixelX - ringX;
          const dy = pixelY - RING_CENTER_Y;
          if (dx * dx + dy * dy >= RING_HOLE_RADIUS_SQUARED) {
            grid[y][x] = arm.offset * side > arm.halfWidth - 1 ? 'R' : 'r';
          }
        }
      }

      for (const side of [-1, 1]) {
        const blade = measureBand(pixelX, pixelY, CENTER_X, PIVOT_Y, CENTER_X + side * tipOffset, TIP_Y, 3.2, 0.7);
        if (blade) {
          const side01 = blade.offset * side;
          if (side01 > blade.halfWidth - 1.1) grid[y][x] = 'l';
          else if (side01 < -blade.halfWidth + 1.1) grid[y][x] = 'd';
          else grid[y][x] = 'g';
        }
      }

      for (const side of [-1, 1]) {
        const rx = pixelX - (CENTER_X + side * ringOffset);
        const ry = pixelY - RING_CENTER_Y;
        const distance = Math.sqrt(rx * rx + ry * ry);
        if (distance <= RING_OUTER_RADIUS && distance >= RING_INNER_RADIUS) {
          let cell: PixelCell = 'r';
          if (distance > 7.3) cell = 'R';
          else if (distance < 5.2 && rx + ry < 0) cell = 'h';
          grid[y][x] = cell;
        }
      }

      const pivotDistance = Math.hypot(pixelX - CENTER_X, pixelY - PIVOT_Y);
      if (pivotDistance <= PIVOT_RADIUS) {
        grid[y][x] = pivotDistance < 1.2 ? 'l' : 'd';
      }
    }
  }

  return grid;
}

function encodeGrid(grid: PixelCell[][]): ScissorsPaths {
  const paths: ScissorsPaths = { R: '', r: '', h: '', g: '', l: '', d: '' };

  for (let y = 0; y < GRID_HEIGHT; y++) {
    let x = 0;
    while (x < GRID_WIDTH) {
      const cell = grid[y][x];
      if (cell === '.') {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < GRID_WIDTH && grid[y][x + run] === cell) run++;
      paths[cell] += `M${x} ${y}h${run}v1.04h-${run}z`;
      x += run;
    }
  }

  return paths;
}

const pathCache = new Map<boolean, ScissorsPaths>();

export function getScissorsPaths(snip: boolean): ScissorsPaths {
  const cached = pathCache.get(snip);
  if (cached) return cached;
  const paths = encodeGrid(paintGrid(snip));
  pathCache.set(snip, paths);
  return paths;
}
