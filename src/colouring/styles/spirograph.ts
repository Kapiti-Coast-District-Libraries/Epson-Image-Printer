import { circle, int, line, pick, range, solid, type Point, type Rng } from '../geom';
import { todayText, type ColouringStyle } from '../page';

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Pick a petal count and a number of laps that close up neatly (never a plain single loop). */
function gears(rng: Rng, detail: number) {
  const maxLaps = 2 + Math.floor(detail / 2); // 2–4 laps
  for (let tries = 0; tries < 50; tries++) {
    const petals = int(rng, 4 + detail, 6 + detail);
    const laps = int(rng, 2, maxLaps);
    if (laps < petals && gcd(petals, laps) === 1) return { petals, laps };
  }
  return { petals: 7, laps: 2 };
}

/** The curve a pen traces in a spirograph gear. inside = gear rolls inside the ring. */
function curve(cx: number, cy: number, radius: number, petals: number, laps: number, penRatio: number, inside: boolean, spin: number): Point[] {
  const R = petals, r = laps;
  const k = inside ? R - r : R + r;
  // How far the pen hole sits from the gear's centre: further out = bigger, loopier swirls.
  const d = inside ? (R - r) * penRatio : r * (1 + penRatio * 2);
  const reach = k + d;
  const s = radius / reach;
  const steps = 360 * laps * 3;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2 * laps;
    const x = inside ? k * Math.cos(t) + d * Math.cos((k / r) * t) : k * Math.cos(t) - d * Math.cos((k / r) * t);
    const y = inside ? k * Math.sin(t) - d * Math.sin((k / r) * t) : k * Math.sin(t) - d * Math.sin((k / r) * t);
    const c = Math.cos(spin), sn = Math.sin(spin);
    pts.push([cx + s * (x * c - y * sn), cy + s * (x * sn + y * c)]);
  }
  return pts;
}

const VARIANTS = ['Loops', 'Flower ring', 'Double'];

export const spirograph: ColouringStyle = {
  id: 'spirograph',
  name: 'Spirograph',
  blurb: 'Looping curves like the classic toy – lots of little shapes to colour.',
  variants: VARIANTS,
  make: (rng, opts) => {
    const v = VARIANTS.includes(opts.variant) ? opts.variant : pick(rng, VARIANTS);
    return {
      title: 'COLOUR ME IN!',
      subtitle: todayText(),
      drawArt: (ctx, x, y, w, h) => {
        const cx = x + w / 2, cy = y + h / 2;
        const R = Math.min(w, h) / 2 - 6;
        const spin = rng() * Math.PI * 2;
        if (v === 'Loops') {
          const g = gears(rng, opts.detail);
          line(ctx, curve(cx, cy, R, g.petals, g.laps, range(rng, 0.5, 0.82), true, spin));
        } else if (v === 'Flower ring') {
          const g = gears(rng, opts.detail);
          line(ctx, curve(cx, cy, R, g.petals, g.laps, range(rng, 0.3, 0.9), false, spin));
          solid(ctx, circle(cx, cy, R * 0.22));
        } else {
          const outer = gears(rng, Math.max(1, opts.detail - 1));
          line(ctx, curve(cx, cy, R, outer.petals, outer.laps, range(rng, 0.2, 0.5), false, spin));
          solid(ctx, circle(cx, cy, R * 0.5, 96));
          const inner = gears(rng, Math.max(1, opts.detail - 1));
          line(ctx, curve(cx, cy, R * 0.46, inner.petals, inner.laps, range(rng, 0.55, 0.9), true, spin));
          solid(ctx, circle(cx, cy, R * 0.06));
        }
      },
    };
  },
};
