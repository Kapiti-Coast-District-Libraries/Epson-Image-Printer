import { circle, line, pick, regular, solid, star, type Point, type Rng } from '../geom';
import { todayText, type ColouringStyle } from '../page';

type Box = { x: number; y: number; s: number };
type Draw = (ctx: CanvasRenderingContext2D, b: Box, rng: Rng, detail: number) => void;

/** Quarter-circle tiles that join into flowing bands. */
export const wavyTiles: Draw = (ctx, { x, y, s: size }, rng, detail) => {
  const cells = 3 + detail;
  const s = size / cells;
  const bands = pick(rng, [[1 / 3, 2 / 3], [0.25, 0.5, 0.75]]);
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const ox = x + c * s, oy = y + r * s;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, s, s);
      ctx.clip();
      const corners: Point[] = rng() < 0.5 ? [[ox, oy], [ox + s, oy + s]] : [[ox + s, oy], [ox, oy + s]];
      for (const [px, py] of corners) for (const b of bands) {
        ctx.beginPath();
        ctx.arc(px, py, s * b, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  if (rng() < 0.5) {
    for (let r = 1; r < cells; r++) for (let c = 1; c < cells; c++) solid(ctx, circle(x + c * s, y + r * s, s * 0.12, 24));
  }
};

/** Eight-pointed stars with cross shapes between them. */
const starsAndCrosses: Draw = (ctx, { x, y, s }, rng, detail) => {
  const n = 2 + detail;
  const g = s / n;
  const R = g / 2;             // star tips just touch their neighbours
  const a = R / Math.SQRT2;    // half-side of each square making the star
  const inner = rng() < 0.5;
  for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
    const cx = x + c * g, cy = y + r * g;
    solid(ctx, star(cx, cy, R, a / Math.cos(Math.PI / 8), 8, 0));
    if (inner) solid(ctx, regular(cx, cy, a * 0.75, 8, Math.PI / 8));
    else if (detail >= 3) solid(ctx, circle(cx, cy, a * 0.45, 32));
  }
  // Diamonds in the gaps
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    solid(ctx, regular(x + (c + 0.5) * g, y + (r + 0.5) * g, g * 0.18, 4, 0));
  }
};

/** Hexagons split into three diamonds – looks like stacked 3D cubes. */
const tumblingBlocks: Draw = (ctx, { x, y, s }, _rng, detail) => {
  const r = s / (3 + detail * 1.2);
  const dx = Math.sqrt(3) * r, dy = 1.5 * r;
  for (let row = -1; row * dy < s + r; row++) {
    for (let col = -1; col * dx < s + dx; col++) {
      const cx = x + col * dx + (row % 2 ? dx / 2 : 0);
      const cy = y + row * dy;
      const hex = regular(cx, cy, r, 6, -Math.PI / 2);
      solid(ctx, hex);
      for (const k of [1, 3, 5]) line(ctx, [[cx, cy], hex[k]]);
    }
  }
};

/** Overlapping circles making six-petal flowers. */
const flowerOfLife: Draw = (ctx, { x, y, s }, rng, detail) => {
  const r = s / (2.5 + detail * 1.1);
  const cx0 = x + s / 2, cy0 = y + s / 2;
  const dy = (r * Math.sqrt(3)) / 2;
  const clipRound = rng() < 0.5;
  if (clipRound) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx0, cy0, s / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
  }
  const rows = Math.ceil(s / dy) + 2;
  for (let i = -rows; i <= rows; i++) for (let j = -rows; j <= rows; j++) {
    const px = cx0 + j * r + (i % 2 ? r / 2 : 0);
    const py = cy0 + i * dy;
    if (Math.abs(px - cx0) > s / 2 + r || Math.abs(py - cy0) > s / 2 + r) continue;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (clipRound) {
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx0, cy0, s / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
  }
};

/** A quilt of triangles, some split into smaller pieces. */
const triangleQuilt: Draw = (ctx, { x, y, s }, rng, detail) => {
  const t = s / (2 + detail);
  const h = (t * Math.sqrt(3)) / 2;
  for (let row = 0; row * h < s; row++) {
    for (let k = -2; k * (t / 2) < s + t; k++) {
      const up = (k + row) % 2 === 0;
      const x0 = x + (k * t) / 2, y0 = y + row * h;
      const tri: Point[] = up
        ? [[x0, y0 + h], [x0 + t / 2, y0], [x0 + t, y0 + h]]
        : [[x0, y0], [x0 + t, y0], [x0 + t / 2, y0 + h]];
      solid(ctx, tri);
      const m = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const cen: Point = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3];
      const roll = rng();
      if (roll < 0.3) solid(ctx, [m(tri[0], tri[1]), m(tri[1], tri[2]), m(tri[2], tri[0])]);
      else if (roll < 0.55) for (const v of tri) line(ctx, [cen, v]);
      else if (roll < 0.75) solid(ctx, tri.map((v) => [cen[0] + (v[0] - cen[0]) * 0.5, cen[1] + (v[1] - cen[1]) * 0.5] as Point));
    }
  }
};

/** Squares inside squares, each one turned a little – a spiral of triangles. */
const twistedSquares: Draw = (ctx, { x, y, s }, _rng, detail) => {
  const n = detail <= 2 ? 2 : detail <= 4 ? 3 : 4;
  const g = s / n;
  const layers = 3 + detail;
  const f = 0.18;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    let sq: Point[] = [[x + c * g, y + r * g], [x + (c + 1) * g, y + r * g], [x + (c + 1) * g, y + (r + 1) * g], [x + c * g, y + (r + 1) * g]];
    if ((r + c) % 2) sq = [sq[0], sq[3], sq[2], sq[1]]; // spin the other way on alternate squares
    for (let k = 0; k < layers; k++) {
      solid(ctx, sq);
      sq = sq.map((p, i) => {
        const q = sq[(i + 1) % 4];
        return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f] as Point;
      });
    }
  }
};

const PATTERNS: Record<string, Draw> = {
  'Wavy tiles': wavyTiles,
  'Stars & crosses': starsAndCrosses,
  'Tumbling blocks': tumblingBlocks,
  'Flower circles': flowerOfLife,
  'Triangle quilt': triangleQuilt,
  'Twisted squares': twistedSquares,
};

export const geometric: ColouringStyle = {
  id: 'geometric',
  name: 'Geometric',
  blurb: 'Tile patterns: stars, cubes, flower circles, triangles and more.',
  variants: Object.keys(PATTERNS),
  make: (rng, opts) => {
    const name = opts.variant !== 'random' && PATTERNS[opts.variant] ? opts.variant : pick(rng, Object.keys(PATTERNS));
    return {
      title: 'COLOUR ME IN!',
      subtitle: todayText(),
      drawArt: (ctx, x, y, w, h) => {
        const s = Math.min(w, h) - 4;
        const b = { x: x + (w - s) / 2, y: y + (h - s) / 2, s };
        ctx.save();
        ctx.beginPath();
        ctx.rect(b.x, b.y, s, s);
        ctx.clip();
        PATTERNS[name](ctx, b, rng, opts.detail);
        ctx.restore();
        ctx.strokeRect(b.x, b.y, s, s);
      },
    };
  },
};
