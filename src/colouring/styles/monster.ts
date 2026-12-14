/**
 * Monster maker: builds a creature from random parts (body, eyes, mouth, horns,
 * arms, legs, spots) and gives it a silly name.
 */
import { circle, edgeDist, ellipse, inPoly, int, line, pick, range, Shape, solid, tube, type Point, type Poly, type Rng } from '../geom';
import type { ColouringStyle } from '../page';

const FIRST = ['Blor', 'Zib', 'Gloo', 'Fliz', 'Wum', 'Snor', 'Pib', 'Gub', 'Nub', 'Quib', 'Mox', 'Dib', 'Yoo', 'Plon', 'Skree', 'Bim'];
const LAST = ['po', 'ble', 'zle', 'ster', 'nik', 'wump', 'bo', 'dle', 'ko', 'mop', 'ty', 'gle'];
const KIND = ['Wobbly', 'Sneaky', 'Fluffy', 'Grumpy', 'Giggly', 'Brave', 'Sleepy', 'Sparkly', 'Bouncy', 'Shy', 'Hungry', 'Ticklish', 'Noisy', 'Polite'];

export const monsterName = (rng: Rng) => `${pick(rng, FIRST)}${pick(rng, LAST)} the ${pick(rng, KIND)}`;

const BODIES = ['blob', 'pear', 'tall', 'boxy', 'wide'] as const;

function drawMonster(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rng: Rng, detail: number, lw: number) {
  const cx = x + w / 2;
  const bodyKind = pick(rng, BODIES);
  let rx = w * range(rng, 0.25, 0.31), ry = h * range(rng, 0.25, 0.3);
  if (bodyKind === 'tall') { rx *= 0.8; ry *= 1.2; }
  if (bodyKind === 'wide') { rx *= 1.25; ry *= 0.85; }
  const cy = y + h * 0.5;

  // Body outline: an ellipse pushed around by a few gentle wobbles.
  const wob = Array.from({ length: 3 }, (_, i) => ({ k: i + 2, a: range(rng, 0, bodyKind === 'blob' ? 0.08 : 0.03), p: rng() * 6.28 }));
  const radius = (t: number) => {
    let r = 1;
    for (const { k, a, p } of wob) r += a * Math.sin(k * t + p);
    if (bodyKind === 'pear') r *= 1 + 0.18 * Math.sin(t); // fatter at the bottom
    return r;
  };
  const at = (t: number, scale = 1): Point => {
    const r = radius(t) * scale;
    if (bodyKind === 'boxy') {
      const c = Math.cos(t), s = Math.sin(t);
      const e = 0.5; // superellipse: rounded box
      return [cx + rx * r * Math.sign(c) * Math.abs(c) ** e, cy + ry * r * Math.sign(s) * Math.abs(s) ** e];
    }
    return [cx + rx * r * Math.cos(t), cy + ry * r * Math.sin(t)];
  };
  const body: Poly = Array.from({ length: 160 }, (_, i) => at((i / 160) * Math.PI * 2));
  const bottomY = Math.max(...body.map((p) => p[1]));
  const topY = Math.min(...body.map((p) => p[1]));

  const behind: Poly[] = [];
  const front: Poly[] = [];
  const lines: Poly[] = [];
  const dots: [number, number, number][] = [];

  // --- Legs ---------------------------------------------------------------
  const legStyle = pick(rng, ['legs', 'legs', 'tentacles', 'stumpy']);
  const groundY = Math.min(y + h - 14, bottomY + h * range(rng, 0.1, 0.16));
  if (legStyle === 'tentacles') {
    const n = int(rng, 4, 6);
    for (let i = 0; i < n; i++) {
      const t = Math.PI * (0.66 - (0.32 * i) / (n - 1)); // left to right along the bottom
      const start = at(t, 0.85);
      // Spread the tentacles out like a fan, each ending in a curl
      const f = i / (n - 1) - 0.5;
      const spread = f * rx * 1.6;
      const curl = f < 0 ? -1 : 1;
      const spine: Point[] = [
        start,
        [start[0] + spread * 0.5, (start[1] + groundY) / 2],
        [start[0] + spread, groundY - 8],
        [start[0] + spread + curl * 22, groundY - 16],
      ];
      behind.push(tube(spine, rx * 0.24, 12));
    }
  } else {
    const n = pick(rng, [2, 2, 3, 4]);
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0.5 : i / (n - 1);
      const t = Math.PI * (0.72 - 0.44 * f);
      const top = at(t, 0.8);
      const foot: Point = [top[0] + (f - 0.5) * rx * 0.3, legStyle === 'stumpy' ? bottomY + h * 0.05 : groundY - 10];
      const thick = legStyle === 'stumpy' ? rx * 0.4 : rx * range(rng, 0.22, 0.3);
      behind.push(tube([top, [(top[0] + foot[0]) / 2 + range(rng, -6, 6), (top[1] + foot[1]) / 2], foot], thick));
      const footR = thick * 0.75;
      const side = foot[0] < cx ? -1 : 1;
      front.push(ellipse(foot[0] + side * footR * 0.4, foot[1] + thick * 0.15, footR * 1.4, footR * 0.75, 40));
    }
  }

  // --- Arms ---------------------------------------------------------------
  const armPairs = rng() < 0.18 ? 2 : 1;
  const armThick = rx * range(rng, 0.17, 0.23);
  for (let pair = 0; pair < armPairs; pair++) {
    const wave = pick(rng, ['up', 'down', 'out']);
    for (const side of [-1, 1]) {
      const t = side < 0 ? Math.PI + 0.15 - pair * 0.45 : -0.15 + pair * 0.45;
      const shoulder = at(t, 0.88);
      const reach = rx * range(rng, 0.7, 1.0);
      const lift = wave === 'up' ? -ry * 0.7 : wave === 'down' ? ry * 0.6 : range(rng, -0.2, 0.2) * ry;
      const elbow: Point = [shoulder[0] + side * reach * 0.6, shoulder[1] + lift * 0.2 + range(rng, -10, 10)];
      // Keep hands on the paper
      const handX = Math.max(x + 26, Math.min(x + w - 26, shoulder[0] + side * reach));
      const hand: Point = [handX, Math.max(y + 26, shoulder[1] + lift)];
      behind.push(tube([shoulder, elbow, hand], armThick, armThick * 0.85));
      const hr = armThick * 0.75;
      if (rng() < 0.5) {
        for (const a of [-0.7, 0, 0.7]) {
          const dirA = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]) + a;
          front.push(circle(hand[0] + Math.cos(dirA) * hr * 1.2, hand[1] + Math.sin(dirA) * hr * 1.2, hr * 0.5, 20));
        }
      }
      front.push(circle(hand[0], hand[1], hr * 1.05, 28));
    }
  }

  // --- On top of the head ---------------------------------------------------
  const eyeStalks = rng() < 0.2;
  const topper = eyeStalks ? 'none' : pick(rng, ['horns', 'ears', 'antennae', 'spikes', 'tuft', 'horns']);
  if (topper === 'horns') {
    for (const side of [-1, 1]) {
      const base = at(-Math.PI / 2 + side * 0.55, 0.9);
      const tipUp = range(rng, 0.25, 0.4) * h * 0.5;
      behind.push(tube([base, [base[0] + side * 14, base[1] - tipUp * 0.6], [base[0] + side * (rng() < 0.5 ? 4 : 26), base[1] - tipUp]], rx * 0.22, 3));
    }
  } else if (topper === 'ears') {
    const round = rng() < 0.5;
    for (const side of [-1, 1]) {
      const b = at(-Math.PI / 2 + side * 0.7, 0.92);
      if (round) behind.push(circle(b[0] + side * 4, b[1] - rx * 0.12, rx * 0.25, 36));
      else behind.push([[b[0] - rx * 0.22, b[1] + 8], [b[0] + side * rx * 0.12, b[1] - rx * 0.5], [b[0] + rx * 0.22, b[1] + 8]]);
    }
  } else if (topper === 'antennae') {
    for (const side of [-1, 1]) {
      const b = at(-Math.PI / 2 + side * 0.35, 0.95);
      const tip: Point = [b[0] + side * range(rng, 14, 40), topY - range(rng, 40, 70)];
      lines.push(new Shape().moveTo(b[0], b[1]).quad(b[0] + side * 4, (b[1] + tip[1]) / 2, tip[0], tip[1]).done());
      front.push(rng() < 0.5 ? circle(tip[0], tip[1], 8, 28) : starAt(tip, 12));
    }
  } else if (topper === 'spikes') {
    const n = int(rng, 4, 7);
    for (let i = 0; i < n; i++) {
      const t = -Math.PI / 2 + (i / (n - 1) - 0.5) * 1.8;
      const a = at(t - 0.13, 0.95), b = at(t + 0.13, 0.95), tip = at(t, 1.28);
      behind.push([a, tip, b]);
    }
  } else if (topper === 'tuft') {
    for (let i = -2; i <= 2; i++) {
      const b = at(-Math.PI / 2 + i * 0.12, 0.96);
      behind.push(ellipse(b[0] + i * 4, b[1] - 12, 6, 16, 30).map(([px, py]) => rotate([px, py], b, i * 0.35)));
    }
  }

  // --- Draw what sits behind, then the body ----------------------------------
  for (const p of behind) solid(ctx, p);
  solid(ctx, body);

  // Keep track of spaces on the body that are already used.
  const used: [number, number, number][] = [];
  const free = (px: number, py: number, r: number) => used.every(([ux, uy, ur]) => Math.hypot(ux - px, uy - py) > ur + r + 6);

  // --- Eyes -------------------------------------------------------------------
  const eyeCount = eyeStalks ? int(rng, 2, 3) : pick(rng, [1, 2, 2, 2, 3, 4, 5]);
  const eyeY = cy - ry * range(rng, 0.25, 0.45);
  const eyeR = eyeCount === 1 ? rx * range(rng, 0.3, 0.42) : rx * range(rng, 0.16, 0.24) * (eyeCount > 3 ? 0.85 : 1);
  const eyes: [number, number, number][] = [];
  if (eyeStalks) {
    for (let i = 0; i < eyeCount; i++) {
      const f = eyeCount === 1 ? 0.5 : i / (eyeCount - 1);
      const b = at(-Math.PI / 2 + (f - 0.5) * 1.1, 0.92);
      const e: Point = [b[0] + (f - 0.5) * 60, topY - range(rng, 40, 75)];
      behind.length = 0;
      solid(ctx, tube([b, [(b[0] + e[0]) / 2, (b[1] + e[1]) / 2], e], 8, 7));
      eyes.push([e[0], e[1], eyeR]);
    }
    solid(ctx, body); // tidy the stalk bases
  } else if (eyeCount <= 3) {
    for (let i = 0; i < eyeCount; i++) {
      const f = eyeCount === 1 ? 0.5 : i / (eyeCount - 1);
      const ex = cx + (f - 0.5) * rx * (eyeCount === 2 ? 0.9 : 1.2);
      const ey = eyeY + (eyeCount === 3 && i === 1 ? -eyeR * 0.9 : 0);
      eyes.push([ex, ey, eyeR]);
    }
  } else {
    for (let tries = 0; tries < 300 && eyes.length < eyeCount; tries++) {
      const ex = cx + range(rng, -0.6, 0.6) * rx, ey = eyeY + range(rng, -0.35, 0.3) * ry;
      const r = eyeR * range(rng, 0.75, 1.15);
      if (inPoly([ex, ey], body) && edgeDist([ex, ey], body) > r + 6 && eyes.every(([a, b, c]) => Math.hypot(a - ex, b - ey) > c + r + 5)) eyes.push([ex, ey, r]);
    }
  }
  const look = rng() * Math.PI * 2;
  for (const [ex, ey, r] of eyes) {
    solid(ctx, circle(ex, ey, r, 48));
    dots.push([ex + Math.cos(look) * r * 0.35, ey + Math.sin(look) * r * 0.35, r * 0.42]);
    if (rng() < 0.2) lines.push([[ex - r, ey - r * 0.1], [ex + r, ey - r * 0.1]]); // sleepy eyelid
    used.push([ex, ey, r]);
  }

  // --- Mouth -------------------------------------------------------------------
  const mouthKind = pick(rng, ['grin', 'grin', 'smile', 'fangs', 'zigzag', 'oh']);
  const my = cy + ry * range(rng, 0.2, 0.38);
  const mw = rx * range(rng, 0.45, 0.8);
  if (mouthKind === 'grin') {
    const depth = ry * range(rng, 0.25, 0.4);
    const mouth = new Shape().moveTo(cx - mw, my).lineTo(cx + mw, my).arc(cx, my, mw, 0, Math.PI, depth).done();
    solid(ctx, mouth);
    const teeth = int(rng, 2, 5);
    for (let i = 0; i < teeth; i++) {
      const tx = cx - mw + ((i + 0.5) * 2 * mw) / teeth;
      const tw = Math.min(mw / teeth, 14);
      solid(ctx, rng() < 0.5 ? [[tx - tw * 0.8, my], [tx + tw * 0.8, my], [tx, my + depth * 0.45]] : [[tx - tw * 0.8, my], [tx + tw * 0.8, my], [tx + tw * 0.8, my + depth * 0.35], [tx - tw * 0.8, my + depth * 0.35]]);
    }
    used.push([cx, my + depth / 2, mw]);
  } else if (mouthKind === 'smile' || mouthKind === 'fangs') {
    lines.push(new Shape().moveTo(cx - mw, my).quad(cx, my + ry * 0.35, cx + mw, my).done());
    if (mouthKind === 'fangs') {
      for (const side of [-1, 1]) {
        const fx = cx + side * mw * 0.45, fy = my + ry * 0.15;
        front.push([[fx - 7, fy - 2], [fx + 7, fy - 2], [fx, fy + 16]]);
      }
    }
    used.push([cx, my + 10, mw]);
  } else if (mouthKind === 'zigzag') {
    const pts: Point[] = [];
    const n = int(rng, 5, 9);
    for (let i = 0; i <= n; i++) pts.push([cx - mw + (2 * mw * i) / n, my + (i % 2 ? 10 : 0)]);
    lines.push(pts);
    used.push([cx, my, mw]);
  } else {
    solid(ctx, ellipse(cx, my + 6, mw * 0.4, ry * 0.18, 40));
    used.push([cx, my, mw * 0.5]);
  }

  // --- Spots / belly -------------------------------------------------------------
  if (rng() < 0.35) {
    const belly = ellipse(cx, cy + ry * 0.55, rx * 0.5, ry * 0.32, 60);
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < body.length; i++) i ? ctx.lineTo(...body[i]) : ctx.moveTo(...body[i]);
    ctx.clip();
    if (free(cx, cy + ry * 0.55, rx * 0.2)) solid(ctx, belly);
    ctx.restore();
  }
  const spots = int(rng, 0, 2 + detail * 2);
  for (let i = 0, tries = 0; i < spots && tries < 400; tries++) {
    const r = range(rng, 6, 10 + (6 - detail) * 2.5);
    const px = cx + range(rng, -1, 1) * rx, py = cy + range(rng, -1, 1) * ry;
    if (!inPoly([px, py], body) || edgeDist([px, py], body) < r + 5 || !free(px, py, r)) continue;
    solid(ctx, circle(px, py, r, 32));
    used.push([px, py, r]);
    i++;
  }

  // --- On top -----------------------------------------------------------------
  for (const p of front) solid(ctx, p);
  for (const l of lines) line(ctx, l);
  ctx.save();
  ctx.fillStyle = '#000';
  for (const [dx, dy, r] of dots) { ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();

  // Ground line with a few grass tufts
  ctx.lineWidth = Math.max(2, lw - 1);
  line(ctx, [[x + 10, groundY + 4], [x + w - 10, groundY + 4]]);
}

const rotate = ([px, py]: Point, [ox, oy]: Point, a: number): Point =>
  [ox + (px - ox) * Math.cos(a) - (py - oy) * Math.sin(a), oy + (px - ox) * Math.sin(a) + (py - oy) * Math.cos(a)];

const starAt = ([x, y]: Point, r: number): Poly =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    return [x + rr * Math.cos(a), y + rr * Math.sin(a)] as Point;
  });

export const monster: ColouringStyle = {
  id: 'monster',
  name: 'Monster maker',
  blurb: 'A random creature built from parts, with its own silly name.',
  make: (rng, opts) => {
    const name = monsterName(rng);
    return {
      title: 'MONSTER MAKER',
      subtitle: `Meet ${name}!`,
      drawArt: (ctx, x, y, w, h) => drawMonster(ctx, x, y, w, h, rng, opts.detail, opts.lineWidth),
    };
  },
};
