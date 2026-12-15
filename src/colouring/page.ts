/** The page frame every colouring style shares: heading, artwork, footer. */
import { makeRng } from '../crossword/random';
import type { Rng } from './geom';

export const PAGE_WIDTH = 576; // 80mm thermal paper

export interface ColourOptions {
  /** 1 (big simple spaces, good for little kids) to 5 (lots of fine detail). */
  detail: number;
  /** Line thickness in printer dots. */
  lineWidth: number;
  /** A specific variant of the style (e.g. which animal), or 'random'. */
  variant: string;
  /** Colour by number only: colour the pieces in, to check the hidden picture (lab only). */
  showAnswer?: boolean;
  /** Colour by number only: piece shape ('Glass', 'Pixels', 'Hexagons'), or random when unset. */
  pieces?: string;
}

export const DEFAULT_OPTIONS: ColourOptions = { detail: 3, lineWidth: 3, variant: 'random' };

/** What a style hands back: the words around the picture and how to draw it. */
export interface PageSpec {
  title: string;
  subtitle?: string;
  /** Height of the artwork area (width is always the page width minus margins). */
  artHeight?: number;
  drawArt: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;
  /** Optional extra block under the art (e.g. the colour-by-number key). */
  footer?: { height: number; draw: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number) => void };
  /** Hide the "Artist: ____" line. */
  noArtistLine?: boolean;
}

export interface ColouringStyle {
  id: string;
  name: string;
  /** One-line description shown in the lab. */
  blurb: string;
  variants?: string[];
  /** Piece shapes the lab can choose between (colour by number). */
  pieceKinds?: string[];
  make: (rng: Rng, opts: ColourOptions) => PageSpec;
}

export const setupInk = (ctx: CanvasRenderingContext2D, lineWidth: number) => {
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#FFFFFF';
};

export function renderPage(style: ColouringStyle, seed: number | string, opts: ColourOptions): HTMLCanvasElement {
  const rng = makeRng(`${style.id}:${seed}`);
  const spec = style.make(rng, opts);

  const margin = 18;
  const artW = PAGE_WIDTH - margin * 2;
  const artH = spec.artHeight ?? artW;
  const header = spec.subtitle ? 78 : 60;
  const footerH = spec.footer?.height ?? 0;
  const artistH = spec.noArtistLine ? 16 : 66;
  const height = header + artH + footerH + artistH;

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get 2D canvas context');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_WIDTH, height);

  // Heading
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '900 30px sans-serif';
  ctx.fillText(spec.title, PAGE_WIDTH / 2, 42);
  if (spec.subtitle) {
    ctx.font = '15px sans-serif';
    ctx.fillText(spec.subtitle, PAGE_WIDTH / 2, 66);
  }

  // Artwork
  ctx.save();
  setupInk(ctx, opts.lineWidth);
  spec.drawArt(ctx, margin, header, artW, artH);
  ctx.restore();

  let y = header + artH;
  if (spec.footer) {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    spec.footer.draw(ctx, margin, y, artW);
    ctx.restore();
    y += footerH;
  }

  if (!spec.noArtistLine) {
    const fy = y + 42;
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.textAlign = 'left';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('Artist:', 30, fy);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(100, fy + 4);
    ctx.lineTo(PAGE_WIDTH - 30, fy + 4);
    ctx.stroke();
  }

  return canvas;
}

export const todayText = () =>
  new Date().toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
