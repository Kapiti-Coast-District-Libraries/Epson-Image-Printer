/**
 * Splits a box into cells (glass pieces, pixel squares or hexagons) and works out
 * which part of the picture each cell belongs to.
 * Used by Stained Glass and Colour by Number.
 */
import { alongOutline, area, bboxOf, fitter, inAny, inPoly, regular, spreadPoints, voronoi, type Point, type Poly, type Rng } from './geom';
import type { Picture } from './shapes';

export interface Cell { poly: Poly; part: number /* index into parts, or parts.length = background */ }
export interface CellLayout { cells: Cell[]; parts: Poly[][] }
export interface Box { x: number; y: number; w: number; h: number }

/** Which part a point is in (earlier parts win), or parts.length for the background. */
export const classifier = (parts: Poly[][]) => (p: Point) => {
  for (let i = 0; i < parts.length; i++) if (inAny(p, parts[i])) return i;
  return parts.length;
};

/** Irregular glass pieces. With followOutline, piece edges run along the picture's outlines. */
export function glassCells(
  parts: Poly[][], rng: Rng, { x, y, w, h }: Box,
  opts: { cellIn: number; cellOut: number; followOutline?: boolean },
): CellLayout {
  const classify = classifier(parts);
  const inBox = ([px, py]: Point) => px > x + 1 && px < x + w - 1 && py > y + 1 && py < y + h - 1;

  // Pairs of seeds either side of every outline, so cell edges run along the outline.
  const gap = opts.cellIn * 0.9;
  const off = opts.cellIn * 0.28;
  const edgeSites: Point[] = [];
  if (opts.followOutline !== false) for (const polys of parts) for (const poly of polys) {
    for (const { p, n } of alongOutline(poly, gap)) {
      for (const sgn of [1, -1]) {
        const s: Point = [p[0] + n[0] * off * sgn, p[1] + n[1] * off * sgn];
        if (!inBox(s)) continue;
        if (edgeSites.some((e) => (e[0] - s[0]) ** 2 + (e[1] - s[1]) ** 2 < (off * 1.2) ** 2)) continue;
        edgeSites.push(s);
      }
    }
  }

  const farFromEdges = (p: Point) => edgeSites.every((e) => (e[0] - p[0]) ** 2 + (e[1] - p[1]) ** 2 > (off * 2.2) ** 2);
  const insideArea = Math.min(w * h, parts.flat().reduce((s, poly) => s + area(poly), 0));
  const outsideArea = Math.max(0, w * h - insideArea);
  // The outline seeds already make cells, so count them towards each side's total.
  const edgeIn = edgeSites.filter((p) => classify(p) < parts.length).length;
  const edgeOut = edgeSites.length - edgeIn;
  const inside = spreadPoints(rng, Math.max(0, Math.round(insideArea / opts.cellIn ** 2) - Math.round(edgeIn * 0.6)), x, y, w, h,
    (p) => classify(p) < parts.length && farFromEdges(p), edgeSites);
  const outside = spreadPoints(rng, Math.max(0, Math.round(outsideArea / opts.cellOut ** 2) - Math.round(edgeOut * 0.6)), x, y, w, h,
    (p) => classify(p) === parts.length && farFromEdges(p), [...edgeSites, ...inside]);

  const sites = [...edgeSites, ...inside, ...outside];
  const cells = voronoi(sites, x, y, w, h)
    .map((poly, i) => ({ poly, part: classify(sites[i]) }))
    .filter((c) => c.poly.length >= 3);
  return { cells, parts };
}

/** Square "pixel art" pieces or honeycomb hexagons, each taking the part it is mostly in. */
export function gridCells(parts: Poly[][], { x, y, w, h }: Box, size: number, shape: 'square' | 'hex'): CellLayout {
  const classify = classifier(parts);
  const polys: Poly[] = [];
  if (shape === 'square') {
    const n = Math.max(4, Math.round(w / size));
    const s = w / n;
    const rows = Math.round(h / s);
    for (let r = 0; r < rows; r++) for (let c = 0; c < n; c++) {
      polys.push([[x + c * s, y + r * s], [x + (c + 1) * s, y + r * s], [x + (c + 1) * s, y + (r + 1) * s], [x + c * s, y + (r + 1) * s]]);
    }
  } else {
    const r = size / 2;
    const dx = Math.sqrt(3) * r, dy = 1.5 * r;
    for (let row = 0; row * dy < h + r; row++) for (let col = -1; col * dx < w + dx; col++) {
      polys.push(clipToBox(regular(x + col * dx + (row % 2 ? dx / 2 : 0), y + row * dy, r, 6, -Math.PI / 2), x, y, w, h));
    }
  }
  const cells: Cell[] = [];
  for (const poly of polys) {
    if (poly.length < 3 || area(poly) < size * size * 0.12) continue;
    // Majority vote from a few sample points
    const b = bboxOf(poly);
    const votes = new Map<number, number>();
    for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) {
      const p: Point = [b.x + (b.w * i) / 4, b.y + (b.h * j) / 4];
      if (!inPoly(p, poly)) continue;
      const k = classify(p);
      votes.set(k, (votes.get(k) ?? 0) + 1);
    }
    let part = parts.length, best = -1;
    // Ties go to the picture rather than the background, so thin parts don't vanish.
    for (const [k, v] of votes) if (v > best || (v === best && k < part)) { best = v; part = k; }
    cells.push({ poly, part });
  }
  return { cells, parts };
}

function clipToBox(poly: Poly, x: number, y: number, w: number, h: number): Poly {
  const clip = (pts: Poly, inside: (p: Point) => boolean, cut: (a: Point, b: Point) => Point) => {
    const out: Poly = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (inside(a)) out.push(a);
      if (inside(a) !== inside(b)) out.push(cut(a, b));
    }
    return out;
  };
  const atX = (X: number) => (a: Point, b: Point): Point => [X, a[1] + ((b[1] - a[1]) * (X - a[0])) / (b[0] - a[0])];
  const atY = (Y: number) => (a: Point, b: Point): Point => [a[0] + ((b[0] - a[0]) * (Y - a[1])) / (b[1] - a[1]), Y];
  let p = clip(poly, (q) => q[0] >= x, atX(x));
  p = clip(p, (q) => q[0] <= x + w, atX(x + w));
  p = clip(p, (q) => q[1] >= y, atY(y));
  p = clip(p, (q) => q[1] <= y + h, atY(y + h));
  return p;
}

/** Fit one picture into a box and cut it into glass pieces (used by Stained Glass). */
export function cellsFor(
  pic: Picture, rng: Rng, x: number, y: number, w: number, h: number,
  opts: { fill: number; cellIn: number; cellOut: number; followOutline?: boolean },
): CellLayout {
  const fit = fitter(pic.parts.flatMap((p) => p.polys), x, y, w, h, (Math.min(w, h) * (1 - opts.fill)) / 2);
  const parts = pic.parts.map((p) => p.polys.map(fit.map));
  return glassCells(parts, rng, { x, y, w, h }, opts);
}
