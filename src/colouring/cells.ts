/**
 * Splits a box into irregular "glass" cells whose edges follow a picture's outlines.
 * Used by Stained Glass and Colour by Number.
 */
import { alongOutline, area, fitter, inAny, spreadPoints, voronoi, type Point, type Poly, type Rng } from './geom';
import type { Picture } from './shapes';

export interface Cell { poly: Poly; part: number /* index into parts, or parts.length = background */; site: number }
export interface CellLayout { cells: Cell[]; parts: Poly[][]; sites: Point[]; siteParts: number[] }

export function cellsFor(
  pic: Picture, rng: Rng,
  x: number, y: number, w: number, h: number,
  opts: { fill: number; cellIn: number; cellOut: number; followOutline?: boolean },
): CellLayout {
  // Place the picture in the box
  const all = pic.parts.flatMap((p) => p.polys);
  const fit = fitter(all, x, y, w, h, (Math.min(w, h) * (1 - opts.fill)) / 2);
  const parts = pic.parts.map((p) => p.polys.map(fit.map));
  const classify = (p: Point) => {
    for (let i = 0; i < parts.length; i++) if (inAny(p, parts[i])) return i;
    return parts.length;
  };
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
  const insideArea = all.map(fit.map).reduce((s, poly) => s + area(poly), 0);
  const outsideArea = Math.max(0, w * h - insideArea);
  // The outline seeds already make cells, so count them towards each side's total.
  const edgeIn = edgeSites.filter((p) => classify(p) < parts.length).length;
  const edgeOut = edgeSites.length - edgeIn;
  const inside = spreadPoints(rng, Math.max(0, Math.round(insideArea / opts.cellIn ** 2) - Math.round(edgeIn * 0.6)), x, y, w, h,
    (p) => classify(p) < parts.length && farFromEdges(p), edgeSites);
  const outside = spreadPoints(rng, Math.max(0, Math.round(outsideArea / opts.cellOut ** 2) - Math.round(edgeOut * 0.6)), x, y, w, h,
    (p) => classify(p) === parts.length && farFromEdges(p), [...edgeSites, ...inside]);

  const sites = [...edgeSites, ...inside, ...outside];
  const polys = voronoi(sites, x, y, w, h);
  const siteParts = sites.map(classify);
  const cells = polys.map((poly, i) => ({ poly, part: siteParts[i], site: i })).filter((c) => c.poly.length >= 3);
  return { cells, parts, sites, siteParts };
}

/** Each cell edge, marked `border` when the cell on the other side belongs to a different part. */
export function cellEdges(layout: CellLayout): { a: Point; b: Point; border: boolean }[] {
  const { sites, siteParts } = layout;
  const out: { a: Point; b: Point; border: boolean }[] = [];
  for (const cell of layout.cells) {
    const me = sites[cell.site];
    for (let i = 0; i < cell.poly.length; i++) {
      const a = cell.poly[i], b = cell.poly[(i + 1) % cell.poly.length];
      const m: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const own = Math.hypot(me[0] - m[0], me[1] - m[1]);
      // The neighbour across an edge is the other seed just as close to the edge's middle.
      let nb = -1, nbD = Infinity;
      for (let j = 0; j < sites.length; j++) {
        if (j === cell.site) continue;
        const d = Math.hypot(sites[j][0] - m[0], sites[j][1] - m[1]);
        if (d < nbD) { nbD = d; nb = j; }
      }
      const shared = nb >= 0 && Math.abs(nbD - own) < 0.5;
      out.push({ a, b, border: shared && siteParts[nb] !== cell.part });
    }
  }
  return out;
}
