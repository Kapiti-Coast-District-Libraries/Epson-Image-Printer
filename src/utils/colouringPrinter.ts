/**
 * Colouring-in page generator for the thermal printer.
 * Draws a fresh, random black-and-white line drawing every press:
 * usually a mandala, sometimes a flowing tile pattern.
 * Everything is drawn on the kiosk itself, so it never needs the internet.
 */
import { makeRng } from '../crossword/random';

const WIDTH = 576; // 80mm thermal paper
const LINE = 3;    // line thickness that prints cleanly

type Rng = () => number;
type Point = [number, number];

const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];

// ---------------------------------------------------------------------------
// Mandala
// ---------------------------------------------------------------------------

/** One ring of repeated shapes, drawn between an inner and an outer radius. */
type Motif = 'pointed' | 'lobe' | 'dots' | 'spikes' | 'drops' | 'hearts';
const MOTIFS: Motif[] = ['pointed', 'lobe', 'dots', 'spikes', 'drops', 'hearts'];

function drawMandala(ctx: CanvasRenderingContext2D, cx: number, cy: number, maxR: number, rng: Rng) {
  const P = (r: number, a: number): Point => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const shape = (draw: () => void) => {
    ctx.beginPath();
    draw();
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  const drawMotif = (motif: Motif, r0: number, r1: number, a: number, w: number) => {
    const d = r1 - r0;
    switch (motif) {
      case 'pointed': // petal with a sharp tip
        shape(() => {
          ctx.moveTo(...P(r0, a));
          ctx.quadraticCurveTo(...P(r0 + d * 0.45, a - w * 1.5), ...P(r1, a));
          ctx.quadraticCurveTo(...P(r0 + d * 0.45, a + w * 1.5), ...P(r0, a));
        });
        break;
      case 'lobe': // round-ended petal
        shape(() => {
          ctx.moveTo(...P(r0, a - w));
          ctx.bezierCurveTo(...P(r0 + d * 1.3, a - w), ...P(r0 + d * 1.3, a + w), ...P(r0, a + w));
        });
        break;
      case 'dots': {
        const mid = r0 + d / 2;
        const rad = Math.min(d * 0.4, mid * Math.sin(w) * 0.9);
        shape(() => ctx.arc(...P(mid, a), rad, 0, Math.PI * 2));
        break;
      }
      case 'spikes': // triangle points
        shape(() => {
          ctx.moveTo(...P(r0, a - w));
          ctx.lineTo(...P(r1, a));
          ctx.lineTo(...P(r0, a + w));
        });
        break;
      case 'drops': // teardrop pointing outwards
        shape(() => {
          ctx.moveTo(...P(r1, a));
          ctx.bezierCurveTo(...P(r0 - d * 0.15, a - w * 1.6), ...P(r0 - d * 0.15, a + w * 1.6), ...P(r1, a));
        });
        break;
      case 'hearts': // heart with its point towards the centre
        shape(() => {
          ctx.moveTo(...P(r0, a));
          ctx.bezierCurveTo(...P(r0 + d * 0.5, a - w * 1.3), ...P(r1 + d * 0.1, a - w * 0.9), ...P(r1 - d * 0.15, a));
          ctx.bezierCurveTo(...P(r1 + d * 0.1, a + w * 0.9), ...P(r0 + d * 0.5, a + w * 1.3), ...P(r0, a));
        });
        break;
    }
  };

  const ringCircle = (r: number) => shape(() => ctx.arc(cx, cy, r, 0, Math.PI * 2));

  // Split the radius into rings of varying widths (outer rings a bit wider).
  const ringCount = 4 + Math.floor(rng() * 3); // 4–6 rings
  const centreR = maxR * (0.1 + rng() * 0.06);
  const weights = Array.from({ length: ringCount }, (_, i) => 0.7 + rng() * 0.6 + i * 0.15);
  const total = weights.reduce((s, v) => s + v, 0);
  const radii = [centreR];
  for (const wgt of weights) radii.push(radii[radii.length - 1] + ((maxR - centreR) * wgt) / total);

  const base = pick(rng, [6, 8, 10, 12]);
  const spin = rng() * Math.PI * 2;

  // Draw from the outside in, so each inner ring sits neatly on top of the one outside it.
  let lastMotif: Motif | null = null;
  for (let i = ringCount - 1; i >= 0; i--) {
    const r0 = radii[i];
    const r1 = radii[i + 1];
    // Enough repeats that each shape is roughly as wide as it is tall (no giant blobs).
    const d = r1 - r0;
    const fit = (2 * Math.PI * (r0 + d / 2)) / (d * (1.1 + rng() * 0.6));
    const n = base * Math.max(1, Math.round(fit / base));
    const slice = Math.PI / n; // half the angle each shape gets
    // Floating dots look odd on the very outside, so the outer ring never uses them.
    const choices = i === ringCount - 1 ? MOTIFS.filter((m) => m !== 'dots') : MOTIFS;
    let motif = pick(rng, choices);
    if (motif === lastMotif) motif = pick(rng, choices);
    lastMotif = motif;
    const offset = spin + (i % 2) * slice;

    // Sometimes add a second, bigger layer peeking out behind the main shapes.
    if (motif !== 'dots' && rng() < 0.5) {
      const back = pick(rng, ['pointed', 'lobe', 'spikes'] as Motif[]);
      for (let k = 0; k < n; k++) drawMotif(back, r0, r1, offset + slice + k * 2 * slice, slice * 0.9);
    }
    const width = motif === 'dots' ? slice : slice * (0.6 + rng() * 0.35);
    const reach = motif === 'dots' ? r1 : r1 - (r1 - r0) * (rng() < 0.5 ? 0 : 0.12);
    for (let k = 0; k < n; k++) drawMotif(motif, r0, reach, offset + k * 2 * slice, width);

    // Extra detail: a smaller copy inside each petal.
    if ((motif === 'pointed' || motif === 'lobe' || motif === 'drops') && rng() < 0.55) {
      const inset = (r1 - r0) * 0.28;
      for (let k = 0; k < n; k++) drawMotif(motif, r0 + inset * 0.5, reach - inset, offset + k * 2 * slice, width * 0.5);
    }

    ringCircle(r0);
    if (rng() < 0.4 && r0 - 10 > centreR) ringCircle(r0 - 8); // double band
  }

  // Centre flower.
  const petals = pick(rng, [5, 6, 8]);
  const cs = Math.PI / petals;
  for (let k = 0; k < petals; k++) drawMotif('lobe', centreR * 0.25, centreR * 0.95, spin + k * 2 * cs, cs * 0.85);
  shape(() => ctx.arc(cx, cy, centreR * 0.3, 0, Math.PI * 2));
}

// ---------------------------------------------------------------------------
// Flowing tile pattern (Truchet tiles with nested arcs)
// ---------------------------------------------------------------------------

function drawTiles(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rng: Rng) {
  const cells = pick(rng, [5, 6, 7]);
  const s = size / cells;
  const bands = pick(rng, [[1 / 3, 2 / 3], [0.25, 0.5, 0.75]]);
  const withDots = rng() < 0.5;

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const ox = x + c * s;
      const oy = y + r * s;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, s, s);
      ctx.clip();
      // Two opposite corners get quarter-circle arcs; which pair is random.
      const corners: Point[] = rng() < 0.5
        ? [[ox, oy], [ox + s, oy + s]]
        : [[ox + s, oy], [ox, oy + s]];
      for (const [px, py] of corners) {
        for (const b of bands) {
          ctx.beginPath();
          ctx.arc(px, py, s * b, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Little circles where four tiles meet give extra spaces to colour.
  if (withDots) {
    for (let r = 1; r < cells; r++) {
      for (let c = 1; c < cells; c++) {
        ctx.beginPath();
        ctx.arc(x + c * s, y + r * s, s * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  ctx.strokeRect(x, y, size, size);
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function generateColouringCanvas(seed: number | string = Date.now()): HTMLCanvasElement {
  const rng = makeRng(seed);
  const artSize = WIDTH - 36;
  const header = 78;
  const footer = 70;
  const height = header + artSize + footer;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get 2D canvas context');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, height);

  // Header
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.font = '900 30px sans-serif';
  ctx.fillText('COLOUR ME IN!', WIDTH / 2, 42);
  ctx.font = '14px sans-serif';
  ctx.fillText(
    new Date().toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    WIDTH / 2,
    64,
  );

  // Artwork: white fills hide the lines behind each shape.
  ctx.lineWidth = LINE;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#FFFFFF';
  const top = header;
  const left = (WIDTH - artSize) / 2;

  if (rng() < 0.75) {
    drawMandala(ctx, WIDTH / 2, top + artSize / 2, artSize / 2 - 4, rng);
  } else {
    drawTiles(ctx, left + 2, top + 2, artSize - 4, rng);
  }

  // Footer: a line for the artist's name
  const fy = top + artSize + 44;
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'left';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('Artist:', 30, fy);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(100, fy + 4);
  ctx.lineTo(WIDTH - 30, fy + 4);
  ctx.stroke();

  return canvas;
}

export async function generateColouringImage(): Promise<string> {
  return generateColouringCanvas().toDataURL('image/png');
}
