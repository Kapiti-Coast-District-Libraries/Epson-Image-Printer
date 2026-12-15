import { cellsFor, glassCells, gridCells } from '../cells';
import { labelSpot, pathOf, pick, tracePoly, type Poly } from '../geom';
import { PAGE_WIDTH, todayText, type ColouringStyle } from '../page';
import { buildLayout, SCENES } from '../scenes';
import { PICTURES, pictureByName } from '../shapes';

const names = PICTURES.map((p) => p.name);

/** Screen colours for the lab's "show the answer" view. */
const CRAYONS: Record<string, string> = {
  Red: '#e53935', Pink: '#f48fb1', Orange: '#fb8c00', Yellow: '#fdd835', Green: '#43a047', 'Dark green': '#1b5e20',
  'Light blue': '#81d4fa', Blue: '#1e88e5', 'Dark blue': '#1a237e', Purple: '#8e24aa', Brown: '#795548', 'Leave white': '#ffffff',
};

export const stainedGlass: ColouringStyle = {
  id: 'stained-glass',
  name: 'Stained glass',
  blurb: 'A big shape broken into glass pieces, with thick "lead" lines.',
  variants: names,
  make: (rng, opts) => {
    const pic = pictureByName(opts.variant) ?? pick(rng, PICTURES);
    return {
      title: 'STAINED GLASS',
      subtitle: todayText(),
      drawArt: (ctx, x, y, w, h) => {
        const cellIn = 64 - opts.detail * 8;
        const bx = x + 3, by = y + 3, bw = w - 6, bh = h - 6;
        const layout = cellsFor(pic, rng, bx, by, bw, bh, { fill: 0.86, cellIn, cellOut: cellIn * 1.5, followOutline: false });
        const { parts } = layout;
        const outside = (p: Poly) => {
          // Clip to everything outside polygon p.
          const path = new Path2D();
          path.rect(bx - 10, by - 10, bw + 20, bh + 20);
          tracePoly(path, p);
          ctx.clip(path, 'evenodd');
        };
        // Glass pieces, each part's pieces trimmed exactly to that part's outline
        for (let g = 0; g <= parts.length; g++) {
          ctx.save();
          if (g < parts.length) ctx.clip(pathOf(...parts[g]));
          for (let e = 0; e < Math.min(g, parts.length); e++) for (const p of parts[e]) outside(p);
          if (g === parts.length) for (const ps of parts) for (const p of ps) outside(p);
          for (const c of layout.cells) {
            if (c.part !== g) continue;
            ctx.beginPath();
            tracePoly(ctx, c.poly);
            ctx.stroke();
          }
          ctx.restore();
        }
        // Thick "lead" outlines: the true outline of each part, skipping bits hidden under other shapes
        ctx.lineWidth = opts.lineWidth * 2.2;
        parts.forEach((ps, i) => ps.forEach((p, j) => {
          ctx.save();
          ps.forEach((q, k) => k !== j && outside(q));
          for (let e = 0; e < i; e++) for (const q of parts[e]) outside(q);
          ctx.beginPath();
          tracePoly(ctx, p);
          ctx.stroke();
          ctx.restore();
        }));
        ctx.strokeRect(bx, by, bw, bh);
      },
    };
  },
};

export const PIECE_KINDS = ['Glass', 'Pixels', 'Hexagons'];
const THIN_PICTURES = ['Rocket', 'Umbrella', 'Flower', 'Sailboat', 'Butterfly', 'Moon', 'Mushroom'];

export const colourByNumber: ColouringStyle = {
  id: 'colour-by-number',
  name: 'Colour by number',
  blurb: 'A hidden picture appears when each numbered piece is coloured in.',
  variants: [...SCENES, ...names],
  pieceKinds: PIECE_KINDS,
  make: (rng, opts) => {
    // The art area is always the page width minus margins, square.
    const size = PAGE_WIDTH - 36 - 4;
    const box = { x: 0, y: 0, w: size, h: size };
    const layout = buildLayout(opts.variant, box, rng);
    const isScene = SCENES.includes(layout.label);
    // Pixels and hexagons blur small or thin shapes, so "random" only uses them for big chunky pictures.
    const chunky = !isScene && !THIN_PICTURES.includes(layout.label);
    const roll = rng();
    const pieces = PIECE_KINDS.includes(opts.pieces ?? '') ? opts.pieces!
      : !chunky || roll < 0.5 ? 'Glass' : roll < 0.75 ? 'Pixels' : 'Hexagons';
    const cellIn = (62 - opts.detail * 7) * (isScene ? 0.92 : 1);
    const polys = layout.parts.map((p) => p.polys);
    const cells = pieces === 'Glass'
      ? glassCells(polys, rng, box, { cellIn, cellOut: cellIn * (isScene ? 1.45 : 1.3) }).cells
      : gridCells(polys, box, pieces === 'Pixels' ? cellIn * 0.85 : cellIn * 1.05, pieces === 'Pixels' ? 'square' : 'hex').cells;

    const groups = [...layout.parts.map((p) => p.colours), layout.background];
    const colourOf = cells.map((c) => pick(rng, groups[c.part]));
    // Number the colours in the order they first matter: picture first, background last.
    const key = [...new Set(groups.flat())].filter((c) => colourOf.includes(c));
    const nums = colourOf.map((c) => key.indexOf(c) + 1);
    const perRow = 3;
    const rows = Math.ceil(key.length / perRow);
    return {
      title: 'COLOUR BY NUMBER',
      subtitle: isScene ? 'What can you find in this picture?' : "What's hiding in the picture?",
      drawArt: (ctx, x, y) => {
        ctx.save();
        ctx.translate(x + 2, y + 2);
        ctx.lineWidth = Math.max(2, opts.lineWidth - 1);
        cells.forEach((c, i) => {
          ctx.beginPath();
          tracePoly(ctx, c.poly);
          if (opts.showAnswer) {
            ctx.fillStyle = CRAYONS[key[nums[i] - 1]] ?? '#fff';
            ctx.fill();
          }
          ctx.stroke();
        });
        ctx.lineWidth = opts.lineWidth;
        ctx.strokeRect(0, 0, size, size);
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        cells.forEach((c, i) => {
          const { p, room } = labelSpot(c.poly);
          const font = room >= 10 ? 15 : room >= 7 ? 12 : 9;
          ctx.font = `bold ${font}px sans-serif`;
          ctx.fillText(String(nums[i]), p[0], p[1] + 1);
        });
        ctx.restore();
      },
      footer: {
        height: rows * 32 + 18,
        draw: (ctx, x, y, w) => {
          const colW = w / perRow;
          key.forEach((name, i) => {
            const cx = x + (i % perRow) * colW + 22;
            const cy = y + 28 + Math.floor(i / perRow) * 32;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, 12, 0, Math.PI * 2);
            ctx.stroke();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 15px sans-serif';
            ctx.fillText(String(i + 1), cx, cy + 1);
            ctx.textAlign = 'left';
            ctx.font = '16px sans-serif';
            ctx.fillText(name, cx + 20, cy + 1);
          });
          ctx.textBaseline = 'alphabetic';
        },
      },
    };
  },
};
