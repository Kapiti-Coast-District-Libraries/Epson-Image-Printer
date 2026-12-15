/**
 * Builds what a colour-by-number page shows: either one picture (with a shuffled
 * background, size, position and flip) or a whole scene of several pictures.
 * Everything comes back in page pixels, ready to be cut into pieces.
 */
import { bboxOf, int, pick, range, star, type Point, type Poly, type Rng } from './geom';
import { pictureByName, PICTURES, type Picture } from './shapes';
import type { Box } from './cells';

export interface PlacedPart { polys: Poly[]; colours: string[] }
export interface Layout { parts: PlacedPart[]; background: string[]; label: string }

export const SCENES = ['Garden scene', 'Sea scene', 'Night scene', 'Space scene'];

const BACKGROUND_POOL = ['Light blue', 'Yellow', 'Green', 'Purple', 'Pink', 'Orange', 'Blue'];

/** Put a picture so its widest side is `size` pixels, centred on (cx, cy) or standing on `bottom`. */
function place(pic: Picture, at: { cx: number; cy?: number; bottom?: number }, size: number, flip: boolean): PlacedPart[] {
  const all = pic.parts.flatMap((p) => p.polys).flat();
  const b = bboxOf(all);
  const s = size / Math.max(b.w, b.h);
  const ox = at.cx - (b.w * s) / 2;
  const oy = at.bottom !== undefined ? at.bottom - b.h * s : (at.cy ?? 0) - (b.h * s) / 2;
  const f = ([px, py]: Point): Point => [ox + (flip ? b.x + b.w - px : px - b.x) * s, oy + (py - b.y) * s];
  return pic.parts.map((p) => ({ polys: p.polys.map((poly) => poly.map(f)), colours: p.colours }));
}

/** A gently wavy band from `top` down to the bottom of the box (hills, sea). */
function band(box: Box, top: number, rng: Rng, wobble: number): Poly {
  const pts: Poly = [];
  const waves = range(rng, 1, 2.5), phase = rng() * 6.28;
  for (let i = 0; i <= 40; i++) {
    const x = box.x + (box.w * i) / 40;
    pts.push([x, top + Math.sin((i / 40) * Math.PI * 2 * waves + phase) * wobble]);
  }
  pts.push([box.x + box.w, box.y + box.h + 5], [box.x, box.y + box.h + 5]);
  return pts;
}

const get = (name: string) => pictureByName(name)!;
const smallStars = (rng: Rng, box: Box, n: number, avoid: (p: Point) => boolean): Poly[] => {
  const out: Poly[] = [];
  for (let tries = 0; tries < 200 && out.length < n; tries++) {
    const p: Point = [box.x + range(rng, 0.08, 0.92) * box.w, box.y + range(rng, 0.06, 0.5) * box.h];
    if (avoid(p)) continue;
    const r = box.w * range(rng, 0.04, 0.06);
    out.push(star(p[0], p[1], r, r * 0.45, 5, -Math.PI / 2 + rng()));
  }
  return out;
};

function scene(name: string, box: Box, rng: Rng): Layout {
  const W = box.w, H = box.h;
  const X = (f: number) => box.x + f * W;
  const Y = (f: number) => box.y + f * H;
  const flip = () => rng() < 0.5;
  const objects: PlacedPart[] = [];
  const near: [number, number, number][] = []; // circles to keep stars away from

  if (name === 'Garden scene' || name === 'Night scene') {
    const night = name === 'Night scene';
    const groundTop = Y(range(rng, 0.66, 0.74));
    const groundItems = night ? ['House', 'Tree'] : ['Tree', 'House', 'Flower', 'Mushroom', 'Cat', 'Umbrella'];
    const count = night ? int(rng, 1, 2) : int(rng, 1, 3);
    const chosen = pickSome(rng, groundItems, count);
    const slots = count === 1 ? [range(rng, 0.35, 0.65)] : count === 2 ? [0.28, 0.72] : [0.18, 0.5, 0.82];
    chosen.forEach((item, i) => {
      const size = W * (count === 3 ? range(rng, 0.26, 0.3) : range(rng, 0.34, 0.42)) * (item === 'Flower' || item === 'Mushroom' ? 0.8 : 1);
      objects.push(...place(get(item), { cx: X(slots[i]), bottom: groundTop + H * 0.06 }, size, flip()));
    });
    const skyItem = night ? 'Moon' : pick(rng, ['Sun', 'Butterfly', 'Hot air balloon', 'Sun']);
    const skyX = pick(rng, [0.2, 0.8]);
    const skySize = W * (skyItem === 'Moon' ? 0.3 : range(rng, 0.22, 0.28));
    objects.unshift(...place(get(skyItem), { cx: X(skyX), cy: Y(0.18) }, skySize, flip()));
    near.push([X(skyX), Y(0.18), skySize * 0.7]);
    const parts: PlacedPart[] = [...objects, { polys: [band(box, groundTop, rng, H * 0.03)], colours: night ? ['Dark green'] : ['Green', 'Dark green'] }];
    if (night) {
      parts.unshift({ polys: smallStars(rng, box, int(rng, 3, 5), (p) => p[1] > groundTop - 30 || near.some(([a, b, r]) => Math.hypot(p[0] - a, p[1] - b) < r)), colours: ['Yellow'] });
    }
    return { parts, background: night ? ['Dark blue', 'Purple'] : ['Light blue'], label: name };
  }

  if (name === 'Sea scene') {
    const seaTop = Y(range(rng, 0.3, 0.38));
    const parts: PlacedPart[] = [];
    // The sailboat without its own strip of water (the scene has a whole sea)
    if (rng() < 0.7) parts.push(...place(get('Sailboat'), { cx: X(range(rng, 0.3, 0.7)), bottom: seaTop + H * 0.05 }, W * 0.38, flip()).slice(0, 3));
    if (rng() < 0.6) parts.push(...place(get('Sun'), { cx: X(pick(rng, [0.12, 0.88])), cy: Y(0.12) }, W * 0.18, false));
    const swimmers = pickSome(rng, ['Fish', 'Whale', 'Turtle'], int(rng, 2, 3));
    const lanes = swimmers.length === 1 ? [0.68] : swimmers.length === 2 ? [0.55, 0.8] : [0.5, 0.68, 0.86];
    swimmers.forEach((s, i) => {
      const size = W * (s === 'Whale' ? range(rng, 0.42, 0.5) : range(rng, 0.26, 0.34)) * (swimmers.length === 3 ? 0.8 : 1);
      // Alternate left and right so the sea creatures don't pile on top of each other
      const side = (i + (rng() < 0.5 ? 0 : 1)) % 2;
      parts.push(...place(get(s), { cx: X(side ? range(rng, 0.62, 0.72) : range(rng, 0.28, 0.38)), cy: Y(lanes[i]) }, size, flip()));
    });
    parts.push({ polys: [band(box, seaTop, rng, H * 0.025)], colours: ['Blue'] });
    return { parts, background: ['Light blue'], label: name };
  }

  // Space scene
  const parts: PlacedPart[] = [];
  const rocketX = range(rng, 0.38, 0.62);
  parts.push(...place(get('Rocket'), { cx: X(rocketX), cy: Y(0.55) }, H * range(rng, 0.62, 0.75), false));
  near.push([X(rocketX), Y(0.55), W * 0.2]);
  const moonX = rocketX < 0.5 ? 0.82 : 0.18;
  parts.push(...place(get('Moon'), { cx: X(moonX), cy: Y(0.2) }, W * 0.26, flip()));
  near.push([X(moonX), Y(0.2), W * 0.18]);
  parts.unshift({
    polys: smallStars(rng, { ...box, h: box.h * 1.8 }, int(rng, 4, 7), (p) => near.some(([a, b, r]) => Math.hypot(p[0] - a, p[1] - b) < r) || p[1] > box.y + box.h - 30),
    colours: ['Yellow'],
  });
  return { parts, background: ['Dark blue', 'Purple'], label: name };
}

function pickSome<T>(rng: Rng, items: T[], n: number): T[] {
  const pool = [...new Set(items)];
  const out: T[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

/** One picture, shuffled: random background colours, size, position and flip. */
function single(pic: Picture, box: Box, rng: Rng): Layout {
  const size = Math.min(box.w, box.h) * range(rng, 0.66, 0.84);
  const slack = Math.min(box.w, box.h) - size;
  const cx = box.x + box.w / 2 + range(rng, -0.35, 0.35) * slack;
  const cy = box.y + box.h / 2 + range(rng, -0.35, 0.35) * slack;
  const parts = place(pic, { cx, cy }, size, rng() < 0.5);
  const used = new Set(pic.parts.flatMap((p) => p.colours));
  const pool = BACKGROUND_POOL.filter((c) => !used.has(c));
  // Half the time keep the picture's own background (chosen to look right), otherwise shuffle.
  const background = rng() < 0.5 ? pic.background : pickSome(rng, pool, rng() < 0.5 ? 1 : 2);
  return { parts, background, label: pic.name };
}

export function buildLayout(variant: string, box: Box, rng: Rng): Layout {
  if (SCENES.includes(variant)) return scene(variant, box, rng);
  const pic = pictureByName(variant);
  if (pic) return single(pic, box, rng);
  return rng() < 0.45 ? scene(pick(rng, SCENES), box, rng) : single(pick(rng, PICTURES), box, rng);
}
