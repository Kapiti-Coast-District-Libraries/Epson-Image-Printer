import { pick, type Point, type Rng } from '../geom';
import { todayText, type ColouringStyle } from '../page';

type Motif = 'pointed' | 'lobe' | 'dots' | 'spikes' | 'drops' | 'hearts';
const MOTIFS: Motif[] = ['pointed', 'lobe', 'dots', 'spikes', 'drops', 'hearts'];

export function drawMandala(ctx: CanvasRenderingContext2D, cx: number, cy: number, maxR: number, rng: Rng, detail = 3) {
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
      case 'pointed':
        shape(() => {
          ctx.moveTo(...P(r0, a));
          ctx.quadraticCurveTo(...P(r0 + d * 0.45, a - w * 1.5), ...P(r1, a));
          ctx.quadraticCurveTo(...P(r0 + d * 0.45, a + w * 1.5), ...P(r0, a));
        });
        break;
      case 'lobe':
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
      case 'spikes':
        shape(() => {
          ctx.moveTo(...P(r0, a - w));
          ctx.lineTo(...P(r1, a));
          ctx.lineTo(...P(r0, a + w));
        });
        break;
      case 'drops':
        shape(() => {
          ctx.moveTo(...P(r1, a));
          ctx.bezierCurveTo(...P(r0 - d * 0.15, a - w * 1.6), ...P(r0 - d * 0.15, a + w * 1.6), ...P(r1, a));
        });
        break;
      case 'hearts':
        shape(() => {
          ctx.moveTo(...P(r0, a));
          ctx.bezierCurveTo(...P(r0 + d * 0.5, a - w * 1.3), ...P(r1 + d * 0.1, a - w * 0.9), ...P(r1 - d * 0.15, a));
          ctx.bezierCurveTo(...P(r1 + d * 0.1, a + w * 0.9), ...P(r0 + d * 0.5, a + w * 1.3), ...P(r0, a));
        });
        break;
    }
  };

  const ringCircle = (r: number) => shape(() => ctx.arc(cx, cy, r, 0, Math.PI * 2));

  const ringCount = 2 + detail + Math.floor(rng() * 2); // 3–8 rings
  const centreR = maxR * (0.1 + rng() * 0.06);
  const weights = Array.from({ length: ringCount }, (_, i) => 0.7 + rng() * 0.6 + i * 0.15);
  const total = weights.reduce((s, v) => s + v, 0);
  const radii = [centreR];
  for (const wgt of weights) radii.push(radii[radii.length - 1] + ((maxR - centreR) * wgt) / total);

  const base = pick(rng, [6, 8, 10, 12]);
  const spin = rng() * Math.PI * 2;

  let lastMotif: Motif | null = null;
  for (let i = ringCount - 1; i >= 0; i--) {
    const r0 = radii[i];
    const r1 = radii[i + 1];
    const d = r1 - r0;
    const fit = (2 * Math.PI * (r0 + d / 2)) / (d * (1.1 + rng() * 0.6));
    const n = base * Math.max(1, Math.round(fit / base));
    const slice = Math.PI / n;
    const choices = i === ringCount - 1 ? MOTIFS.filter((m) => m !== 'dots') : MOTIFS;
    let motif = pick(rng, choices);
    if (motif === lastMotif) motif = pick(rng, choices);
    lastMotif = motif;
    const offset = spin + (i % 2) * slice;

    if (motif !== 'dots' && rng() < 0.5) {
      const back = pick(rng, ['pointed', 'lobe', 'spikes'] as Motif[]);
      for (let k = 0; k < n; k++) drawMotif(back, r0, r1, offset + slice + k * 2 * slice, slice * 0.9);
    }
    const width = motif === 'dots' ? slice : slice * (0.6 + rng() * 0.35);
    const reach = motif === 'dots' ? r1 : r1 - d * (rng() < 0.5 ? 0 : 0.12);
    for (let k = 0; k < n; k++) drawMotif(motif, r0, reach, offset + k * 2 * slice, width);

    if ((motif === 'pointed' || motif === 'lobe' || motif === 'drops') && rng() < 0.25 + detail * 0.1) {
      const inset = d * 0.28;
      for (let k = 0; k < n; k++) drawMotif(motif, r0 + inset * 0.5, reach - inset, offset + k * 2 * slice, width * 0.5);
    }

    ringCircle(r0);
    if (rng() < 0.4 && r0 - 10 > centreR) ringCircle(r0 - 8);
  }

  const petals = pick(rng, [5, 6, 8]);
  const cs = Math.PI / petals;
  for (let k = 0; k < petals; k++) drawMotif('lobe', centreR * 0.25, centreR * 0.95, spin + k * 2 * cs, cs * 0.85);
  shape(() => ctx.arc(cx, cy, centreR * 0.3, 0, Math.PI * 2));
}

export const mandala: ColouringStyle = {
  id: 'mandala',
  name: 'Mandala',
  blurb: 'Rings of petals, hearts and teardrops around a centre flower.',
  make: (rng, opts) => ({
    title: 'COLOUR ME IN!',
    subtitle: todayText(),
    drawArt: (ctx, x, y, w, h) => drawMandala(ctx, x + w / 2, y + h / 2, Math.min(w, h) / 2 - 4, rng, opts.detail),
  }),
};
