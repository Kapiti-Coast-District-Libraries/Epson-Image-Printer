/**
 * Big simple pictures (drawn in a 0–100 box) used by Stained Glass and Colour by Number.
 * Each picture is made of parts; each part lists the crayon colours for colour-by-number.
 * Earlier parts win where parts overlap (so spots sit on top of a mushroom cap).
 */
import { circle, ellipse, Shape, star, type Point, type Poly } from './geom';

export interface PicturePart { polys: Poly[]; colours: string[] }
export interface Picture { name: string; parts: PicturePart[]; background: string[] }

const rotEllipse = (cx: number, cy: number, rx: number, ry: number, a: number): Poly =>
  ellipse(0, 0, rx, ry, 72).map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)] as Point);

const heart = (): Poly => {
  const pts: Poly = [];
  for (let i = 0; i < 120; i++) {
    const t = (i / 120) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([50 + x * 2.9, 46 - y * 2.9]);
  }
  return pts;
};

const fish = (): Poly => new Shape()
  .moveTo(4, 50).cubic(14, 20, 50, 18, 70, 46)
  .lineTo(94, 26).quad(84, 50, 94, 74).lineTo(70, 54)
  .cubic(50, 82, 14, 80, 4, 50).done();

const whale = (): Poly => new Shape()
  .moveTo(4, 60).cubic(4, 26, 54, 22, 72, 48).quad(78, 54, 82, 50)
  .quad(86, 34, 98, 30).quad(92, 46, 98, 62).quad(88, 62, 82, 58)
  .quad(70, 76, 40, 78).cubic(14, 78, 4, 72, 4, 60).done();

/** A crescent: a big circle with a smaller circle bitten out of it, meeting exactly at the tips. */
const moon = (): Poly => {
  const [x1, y1, r1] = [46, 50, 38];
  const [x2, y2, r2] = [62, 42, 31];
  const d = Math.hypot(x2 - x1, y2 - y1);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hh = Math.sqrt(r1 * r1 - a * a);
  const mx = x1 + (a * (x2 - x1)) / d, my = y1 + (a * (y2 - y1)) / d;
  const tips: Point[] = [
    [mx + (hh * (y2 - y1)) / d, my - (hh * (x2 - x1)) / d],
    [mx - (hh * (y2 - y1)) / d, my + (hh * (x2 - x1)) / d],
  ];
  const ang = (p: Point, cx: number, cy: number) => Math.atan2(p[1] - cy, p[0] - cx);
  // Outer edge: the long way round the big circle; inner edge: back along the small circle.
  let o0 = ang(tips[0], x1, y1), o1 = ang(tips[1], x1, y1);
  if (o1 < o0) o1 += Math.PI * 2;
  let i0 = ang(tips[1], x2, y2), i1 = ang(tips[0], x2, y2);
  if (i1 > i0) i1 -= Math.PI * 2;
  const outer = new Shape().arc(x1, y1, r1, o0, o1).done();
  const inner = new Shape().arc(x2, y2, r2, i0, i1).done();
  // Pick the arc directions that give a crescent (the outer arc must pass through the far side).
  const farSide = outer.some(([px]) => px < x1 - r1 * 0.9);
  if (!farSide) {
    const outerB = new Shape().arc(x1, y1, r1, o0, o1 - Math.PI * 2).done();
    const innerB = new Shape().arc(x2, y2, r2, i0, i1 + Math.PI * 2).done();
    return [...outerB, ...innerB];
  }
  return [...outer, ...inner];
};

export const PICTURES: Picture[] = [
  { name: 'Heart', parts: [{ polys: [heart()], colours: ['Red', 'Pink'] }], background: ['Light blue', 'Yellow'] },
  { name: 'Star', parts: [{ polys: [star(50, 52, 48, 21, 5)], colours: ['Yellow', 'Orange'] }], background: ['Dark blue', 'Purple'] },
  { name: 'Fish', parts: [{ polys: [fish()], colours: ['Orange', 'Yellow'] }], background: ['Blue', 'Light blue'] },
  {
    name: 'Butterfly',
    parts: [
      { polys: [ellipse(50, 54, 5, 30, 40), circle(50, 22, 6, 24)], colours: ['Brown'] },
      {
        polys: [rotEllipse(29, 36, 24, 17, -0.6), rotEllipse(71, 36, 24, 17, 0.6), rotEllipse(33, 68, 17, 13, 0.5), rotEllipse(67, 68, 17, 13, -0.5)],
        colours: ['Purple', 'Pink'],
      },
    ],
    background: ['Light blue', 'Green'],
  },
  {
    name: 'Moon',
    parts: [{ polys: [moon(), star(84, 18, 9, 4, 5), star(82, 80, 7, 3, 5), star(20, 12, 6, 2.5, 5)], colours: ['Yellow'] }],
    background: ['Dark blue', 'Purple'],
  },
  {
    name: 'Tree',
    parts: [
      { polys: [[[43, 60], [57, 60], [60, 96], [40, 96]]], colours: ['Brown'] },
      { polys: [circle(50, 36, 30), circle(28, 50, 18), circle(72, 50, 18)], colours: ['Green', 'Dark green'] },
    ],
    background: ['Light blue', 'Yellow'],
  },
  {
    name: 'Mushroom',
    parts: [
      { polys: [circle(36, 30, 7, 32), circle(58, 22, 6, 32), circle(70, 40, 6, 32), circle(46, 44, 5, 32)], colours: ['Leave white'] },
      { polys: [new Shape().moveTo(8, 54).cubic(8, 4, 92, 4, 92, 54).done()], colours: ['Red'] },
      { polys: [new Shape().moveTo(38, 54).lineTo(62, 54).quad(66, 80, 62, 94).lineTo(38, 94).quad(34, 80, 38, 54).done()], colours: ['Orange'] },
    ],
    background: ['Green', 'Light blue'],
  },
  { name: 'Whale', parts: [{ polys: [whale()], colours: ['Dark blue'] }], background: ['Light blue', 'Yellow'] },
  {
    name: 'House',
    parts: [
      { polys: [[[44, 66], [56, 66], [56, 94], [44, 94]]], colours: ['Brown'] },
      { polys: [[[22, 58], [36, 58], [36, 72], [22, 72]], [[64, 58], [78, 58], [78, 72], [64, 72]]], colours: ['Light blue'] },
      { polys: [[[50, 8], [94, 46], [6, 46]]], colours: ['Red'] },
      { polys: [[[14, 46], [86, 46], [86, 94], [14, 94]]], colours: ['Yellow'] },
    ],
    background: ['Green', 'Light blue'],
  },
];

export const pictureByName = (name: string) => PICTURES.find((p) => p.name === name);
