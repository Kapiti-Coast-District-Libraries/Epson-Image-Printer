/**
 * Pattern-filled animals: an animal outline whose body is split into bands,
 * each band filled with a different doodle pattern (stripes, scales, dots…).
 */
import {
  bboxOf, circle, ellipse, fitter, line, pathOf, pick, range, Shape, solid, tube,
  type Point, type Poly, type Rng,
} from '../geom';
import { todayText, type ColouringStyle } from '../page';

interface Animal {
  name: string;
  body: Poly[];          // the patterned area
  under?: Poly[];        // drawn behind the body (tails, legs, heads)
  over?: Poly[];         // drawn on top (eyes, wings, fins)
  lines?: Poly[];        // open lines on top (mouths, antennae)
  dots?: [number, number, number][]; // solid black dots: x, y, r (pupils)
  rings?: boolean;       // bands go round in rings instead of across
}

const rotEllipse = (cx: number, cy: number, rx: number, ry: number, a: number): Poly =>
  ellipse(0, 0, rx, ry, 72).map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)] as Point);
const mirror = (p: Poly): Poly => p.map(([x, y]) => [100 - x, y] as Point);

const ANIMALS: Animal[] = [
  {
    name: 'Fish',
    body: [new Shape().moveTo(6, 50).cubic(14, 22, 52, 20, 72, 50).cubic(52, 80, 14, 78, 6, 50).done()],
    under: [
      new Shape().moveTo(64, 50).lineTo(95, 24).quad(84, 50, 95, 76).done(),
      new Shape().moveTo(26, 30).quad(40, 8, 60, 32).done(),
      new Shape().moveTo(34, 70).quad(44, 88, 54, 70).done(),
    ],
    over: [circle(19, 44, 5.5)],
    lines: [new Shape().arc(18, 50, 16, -0.9, 0.9).done(), [[6, 52], [11, 54]]],
    dots: [[19.6, 44, 2.6]],
  },
  {
    name: 'Turtle',
    body: [new Shape().moveTo(16, 62).cubic(18, 20, 82, 20, 84, 62).done()],
    under: [
      ellipse(91, 54, 10, 8),
      ellipse(30, 68, 8, 10), ellipse(70, 68, 8, 10),
      [[18, 58], [6, 64], [18, 64]],
    ],
    over: [new Shape().moveTo(12, 60).lineTo(88, 60).quad(90, 66, 86, 67).lineTo(14, 67).quad(10, 66, 12, 60).done()],
    lines: [new Shape().moveTo(91, 58).quad(95, 60, 99, 57).done()],
    dots: [[94, 51, 1.8]],
  },
  {
    name: 'Owl',
    body: [new Shape().moveTo(26, 22).lineTo(30, 4).lineTo(42, 15).quad(50, 12, 58, 15).lineTo(70, 4).lineTo(74, 22)
      .cubic(90, 46, 86, 94, 50, 94).cubic(14, 94, 10, 46, 26, 22).done()],
    over: [
      new Shape().moveTo(20, 44).quad(6, 72, 28, 88).quad(28, 62, 20, 44).done(),
      mirror(new Shape().moveTo(20, 44).quad(6, 72, 28, 88).quad(28, 62, 20, 44).done()),
      circle(37, 32, 11), circle(63, 32, 11),
      [[45, 40], [55, 40], [50, 50]],
      ellipse(41, 95, 6, 3), ellipse(59, 95, 6, 3),
    ],
    dots: [[38, 33, 4.5], [62, 33, 4.5]],
  },
  {
    name: 'Snail',
    body: [circle(60, 46, 28)],
    rings: true,
    under: [new Shape().moveTo(4, 82).cubic(4, 66, 18, 62, 28, 70).lineTo(88, 72).quad(98, 74, 96, 84).lineTo(4, 84).done()],
    over: [circle(8, 50, 3.5), circle(19, 47, 3.5)],
    lines: [[[12, 68], [8, 53]], [[18, 67], [19, 50]], new Shape().moveTo(8, 76).quad(12, 79, 16, 76).done()],
    dots: [[8, 50, 1.5], [19, 47, 1.5]],
  },
  {
    name: 'Butterfly',
    body: [rotEllipse(29, 36, 24, 17, -0.6), rotEllipse(71, 36, 24, 17, 0.6), rotEllipse(33, 68, 17, 13, 0.5), rotEllipse(67, 68, 17, 13, -0.5)],
    rings: true,
    over: [ellipse(50, 54, 5, 30, 40), circle(50, 22, 6), circle(36, 6, 2.5), circle(64, 6, 2.5)],
    lines: [new Shape().moveTo(48, 17).quad(42, 6, 36, 6).done(), new Shape().moveTo(52, 17).quad(58, 6, 64, 6).done()],
  },
  {
    name: 'Whale',
    body: [new Shape().moveTo(4, 60).cubic(4, 26, 54, 22, 74, 48).quad(80, 56, 86, 52).lineTo(86, 58).quad(70, 76, 40, 78).cubic(14, 78, 4, 72, 4, 60).done()],
    under: [new Shape().moveTo(80, 56).quad(86, 36, 98, 32).quad(92, 48, 98, 64).quad(88, 64, 80, 58).done()],
    over: [new Shape().moveTo(30, 66).quad(36, 84, 48, 82).quad(42, 70, 36, 64).done()],
    lines: [
      new Shape().moveTo(4, 63).quad(20, 68, 36, 63).done(),
      new Shape().moveTo(24, 26).quad(20, 14, 12, 12).done(),
      new Shape().moveTo(24, 26).quad(28, 14, 36, 12).done(),
      [[24, 26], [24, 10]],
    ],
    dots: [[20, 55, 2]],
  },
  {
    name: 'Kiwi',
    body: [ellipse(54, 52, 32, 26)],
    under: [
      new Shape().moveTo(16, 36).quad(6, 56, 4, 76).lineTo(7, 76).quad(11, 56, 21, 40).done(),
      circle(24, 36, 11),
      tube([[46, 72], [44, 92]], 5), tube([[62, 72], [64, 92]], 5),
      tube([[44, 92], [36, 96]], 3), tube([[44, 92], [50, 97]], 3),
      tube([[64, 92], [58, 97]], 3), tube([[64, 92], [72, 96]], 3),
    ],
    dots: [[21, 33, 2]],
  },
  {
    name: 'Cat',
    body: [ellipse(50, 70, 26, 24)],
    under: [tube([[70, 86], [90, 80], [92, 60], [84, 50]], 8, 6)],
    over: [
      [[33, 26], [34, 4], [48, 17]], mirror([[33, 26], [34, 4], [48, 17]]),
      circle(50, 34, 20),
      [[47.5, 38], [52.5, 38], [50, 41.5]],
      ellipse(40, 93, 8, 4.5), ellipse(60, 93, 8, 4.5),
    ],
    lines: [
      new Shape().moveTo(50, 41.5).quad(47, 46, 43, 44).done(), new Shape().moveTo(50, 41.5).quad(53, 46, 57, 44).done(),
      [[44, 40], [28, 37]], [[44, 42], [28, 44]], [[56, 40], [72, 37]], [[56, 42], [72, 44]],
    ],
    dots: [[43, 31, 2.6], [57, 31, 2.6]],
  },
  {
    name: 'Elephant',
    body: [ellipse(54, 50, 32, 23)],
    under: [
      tube([[12, 44], [7, 62], [11, 78], [18, 80]], 10, 6),
      tube([[36, 62], [36, 88]], 13), tube([[48, 64], [48, 88]], 12),
      tube([[66, 62], [66, 88]], 13), tube([[78, 60], [78, 86]], 12),
      tube([[85, 46], [92, 60]], 3),
    ],
    over: [circle(22, 38, 15), rotEllipse(31, 42, 10, 15, 0.15)],
    dots: [[16, 34, 1.8]],
  },
  {
    name: 'Penguin',
    body: [ellipse(50, 60, 17, 28)],
    under: [
      rotEllipse(23, 58, 7, 21, 0.25), mirror(rotEllipse(23, 58, 7, 21, 0.25)),
      ellipse(40, 93, 9, 4), ellipse(60, 93, 9, 4),
      ellipse(50, 52, 27, 41),
    ],
    over: [[[46, 29], [54, 29], [50, 37]]],
    dots: [[43, 23, 2.2], [57, 23, 2.2]],
  },
  {
    name: 'Octopus',
    body: [ellipse(50, 34, 28, 26)],
    under: Array.from({ length: 6 }, (_, i) => {
      const x0 = 30 + i * 8, f = i - 2.5;
      return tube([[x0, 50], [x0 + f * 3, 64], [x0 + f * 6, 76], [x0 + f * 8 + (f < 0 ? -6 : 6), 82]], 12, 7);
    }),
    over: [circle(40, 38, 6), circle(60, 38, 6)],
    lines: [new Shape().moveTo(44, 48).quad(50, 53, 56, 48).done()],
    dots: [[40.5, 38.5, 2.6], [60.5, 38.5, 2.6]],
  },
  {
    name: 'Hedgehog',
    body: [(() => {
      const pts: Poly = [];
      const n = 26;
      for (let k = 0; k <= n; k++) {
        const a = Math.PI + (Math.PI * k) / n;
        const out = k % 2 ? 1 : 1.2;
        pts.push([56 + 38 * out * Math.cos(a), 74 + 34 * out * Math.sin(a)]);
      }
      return pts;
    })()],
    under: [ellipse(34, 76, 6, 4), ellipse(72, 76, 6, 4)],
    over: [new Shape().moveTo(30, 74).quad(26, 50, 14, 58).quad(2, 64, 4, 70).quad(10, 76, 30, 74).done()],
    dots: [[4, 66, 2.4], [16, 60, 1.8]],
  },
];

// ---------------------------------------------------------------------------
// Doodle patterns. Each fills the given bounding box; the caller clips it.
// ---------------------------------------------------------------------------

type B = { x: number; y: number; w: number; h: number };
type Pattern = (ctx: CanvasRenderingContext2D, b: B, sp: number, rng: Rng) => void;

const rows = (b: B, step: number, f: (y: number, i: number) => void) => {
  for (let y = b.y - step, i = 0; y < b.y + b.h + step; y += step, i++) f(y, i);
};
const cols = (b: B, step: number, f: (x: number, i: number) => void) => {
  for (let x = b.x - step, i = 0; x < b.x + b.w + step; x += step, i++) f(x, i);
};

const PATTERNS: Record<string, Pattern> = {
  stripes: (ctx, b, sp, rng) => {
    const a = pick(rng, [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2]);
    const c = Math.cos(a), s = Math.sin(a);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = Math.hypot(b.w, b.h);
    for (let t = -R; t < R; t += sp) line(ctx, [[cx + c * t - s * R, cy + s * t + c * R], [cx + c * t + s * R, cy + s * t - c * R]]);
  },
  dots: (ctx, b, sp) => rows(b, sp, (y, i) => cols(b, sp, (x) => solid(ctx, circle(x + (i % 2) * sp / 2, y, sp * 0.24, 20)))),
  polka: (ctx, b, sp) => {
    ctx.save();
    ctx.fillStyle = '#000';
    rows(b, sp, (y, i) => cols(b, sp, (x) => { ctx.beginPath(); ctx.arc(x + (i % 2) * sp / 2, y, 2.6, 0, Math.PI * 2); ctx.fill(); }));
    ctx.restore();
  },
  scales: (ctx, b, sp) => rows(b, sp * 0.55, (y, i) => cols(b, sp, (x) => {
    ctx.beginPath();
    ctx.arc(x + (i % 2) * sp / 2, y, sp / 2, 0, Math.PI);
    ctx.stroke();
  })),
  zigzag: (ctx, b, sp) => rows(b, sp * 0.8, (y) => {
    const pts: Point[] = [];
    cols(b, sp / 2, (x, i) => pts.push([x, y + (i % 2 ? sp * 0.3 : -sp * 0.3)]));
    line(ctx, pts);
  }),
  waves: (ctx, b, sp) => rows(b, sp * 0.8, (y) => {
    const pts: Point[] = [];
    for (let x = b.x - sp; x < b.x + b.w + sp; x += 3) pts.push([x, y + Math.sin((x / sp) * Math.PI) * sp * 0.25]);
    line(ctx, pts);
  }),
  checks: (ctx, b, sp) => {
    rows(b, sp, (y) => line(ctx, [[b.x - sp, y], [b.x + b.w + sp, y]]));
    cols(b, sp, (x) => line(ctx, [[x, b.y - sp], [x, b.y + b.h + sp]]));
  },
  circles: (ctx, b, sp) => rows(b, sp * 1.3, (y, i) => cols(b, sp * 1.3, (x) => {
    const cx = x + (i % 2) * sp * 0.65;
    solid(ctx, circle(cx, y, sp * 0.5, 28));
    solid(ctx, circle(cx, y, sp * 0.22, 20));
  })),
  flowers: (ctx, b, sp) => rows(b, sp * 1.5, (y, i) => cols(b, sp * 1.5, (x) => {
    const cx = x + (i % 2) * sp * 0.75;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      solid(ctx, circle(cx + Math.cos(a) * sp * 0.32, y + Math.sin(a) * sp * 0.32, sp * 0.22, 18));
    }
    solid(ctx, circle(cx, y, sp * 0.16, 16));
  })),
  triangles: (ctx, b, sp) => rows(b, sp, (y, r) => {
    line(ctx, [[b.x - sp, y], [b.x + b.w + sp, y]]);
    const pts: Point[] = [];
    cols(b, sp / 2, (x, i) => pts.push([x + (r % 2) * sp / 2, (i % 2) ? y + sp : y]));
    line(ctx, pts);
  }),
  blank: () => {},
};

// ---------------------------------------------------------------------------

function drawAnimal(ctx: CanvasRenderingContext2D, a: Animal, x: number, y: number, w: number, h: number, rng: Rng, detail: number, lw: number) {
  const everything = [...a.body, ...(a.under ?? []), ...(a.over ?? [])];
  const { map, s } = fitter(everything, x, y, w, h, 10);
  const body = a.body.map(map);
  const under = (a.under ?? []).map(map);
  const over = (a.over ?? []).map(map);
  const bodyPath = pathOf(...body);
  const bb = bboxOf(body.flat());

  for (const p of under) solid(ctx, p);
  for (const p of body) solid(ctx, p);

  // Split the body into bands
  const bandCount = 2 + detail + (rng() < 0.5 ? 1 : 0);
  const sp = 42 - detail * 5.5; // pattern spacing: bigger = chunkier
  const names = Object.keys(PATTERNS).filter((n) => n !== 'blank');
  const order: string[] = [];
  let pool = [...names];
  for (let i = 0; i < bandCount; i++) {
    if (!pool.length) pool = [...names];
    const n = pick(rng, pool);
    pool = pool.filter((p) => p !== n);
    order.push(n);
  }
  order[Math.floor(rng() * order.length)] = 'blank'; // one plain band to colour freely

  const regions: Path2D[] = [];
  const dividers: Poly[] = [];
  const cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2;
  if (a.rings) {
    const maxR = Math.hypot(bb.w, bb.h) / 2;
    const radii = Array.from({ length: bandCount + 1 }, (_, i) => (maxR * i) / bandCount);
    for (let i = 0; i < bandCount; i++) {
      const p = new Path2D();
      p.arc(cx, cy, radii[i + 1], 0, Math.PI * 2);
      if (i > 0) { p.moveTo(cx + radii[i], cy); p.arc(cx, cy, radii[i], 0, Math.PI * 2, true); }
      regions.push(p);
      if (i > 0) dividers.push(circle(cx, cy, radii[i], 96));
    }
  } else {
    // Wavy dividing lines across the body, at a random angle
    const ang = pick(rng, [0, Math.PI / 2, Math.PI / 5, -Math.PI / 5]);
    const c = Math.cos(ang), sn = Math.sin(ang);
    const R = Math.hypot(bb.w, bb.h) / 2 + 10;
    const amp = range(rng, 4, 10), freq = range(rng, 1, 2.5);
    const wave = (u: number): Poly => {
      const pts: Poly = [];
      for (let v = -R; v <= R; v += 4) {
        const uu = u + Math.sin((v / R) * Math.PI * freq) * amp;
        pts.push([cx + c * v - sn * uu, cy + sn * v + c * uu]);
      }
      return pts;
    };
    const cuts = Array.from({ length: bandCount + 1 }, (_, i) => -R + (2 * R * i) / bandCount);
    for (let i = 0; i < bandCount; i++) {
      const lo = i === 0 ? wave(-R * 2) : wave(cuts[i]);
      const hi = i === bandCount - 1 ? wave(R * 2) : wave(cuts[i + 1]);
      regions.push(pathOf([...lo, ...hi.reverse()]));
      if (i > 0) dividers.push(wave(cuts[i]));
    }
  }

  ctx.save();
  ctx.lineWidth = Math.max(2, lw - 1);
  const box = { x: bb.x, y: bb.y, w: bb.w, h: bb.h };
  regions.forEach((region, i) => {
    ctx.save();
    ctx.clip(bodyPath);
    ctx.clip(region, 'evenodd');
    PATTERNS[order[i]](ctx, box, sp, rng);
    ctx.restore();
  });
  ctx.restore();

  ctx.save();
  ctx.clip(bodyPath);
  ctx.lineWidth = lw;
  for (const d of dividers) line(ctx, d);
  ctx.restore();
  ctx.beginPath();
  for (const p of body) { ctx.moveTo(p[0][0], p[0][1]); for (const q of p) ctx.lineTo(q[0], q[1]); ctx.closePath(); }
  ctx.stroke();

  for (const p of over) solid(ctx, p);
  for (const l of a.lines ?? []) line(ctx, map(l));
  ctx.save();
  ctx.fillStyle = '#000';
  for (const [dx, dy, r] of a.dots ?? []) {
    const [px, py] = map([[dx, dy]])[0];
    ctx.beginPath();
    ctx.arc(px, py, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export const patternAnimals: ColouringStyle = {
  id: 'pattern-animals',
  name: 'Pattern animals',
  blurb: 'An animal whose body is filled with bands of doodle patterns.',
  variants: ANIMALS.map((a) => a.name),
  make: (rng, opts) => {
    const animal = ANIMALS.find((a) => a.name === opts.variant) ?? pick(rng, ANIMALS);
    return {
      title: `PATTERN ${animal.name.toUpperCase()}`,
      subtitle: todayText(),
      drawArt: (ctx, x, y, w, h) => drawAnimal(ctx, animal, x, y, w, h, rng, opts.detail, opts.lineWidth),
    };
  },
};
