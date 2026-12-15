import { DEFAULT_OPTIONS, renderPage, type ColourOptions, type ColouringStyle } from './page';
import { mandala } from './styles/mandala';
import { geometric } from './styles/geometric';
import { monster } from './styles/monster';
import { colourByNumber, stainedGlass } from './styles/glass';
import { patternAnimals } from './styles/animals';

export const STYLES: ColouringStyle[] = [mandala, monster, stainedGlass, patternAnimals, geometric, colourByNumber];
export const styleById = (id: string) => STYLES.find((s) => s.id === id);

/**
 * What key 9 prints. Each press picks one entry at random (higher weight = more often).
 * To add a style to key 9, add a line here.
 */
export interface Key9Entry { style: string; variant?: string; weight: number; options?: Partial<ColourOptions> }
// Every style, equally likely. Each one then picks its own kind, pieces, etc. at random.
export const KEY9_MIX: Key9Entry[] = STYLES.map((s) => ({ style: s.id, weight: 1 }));

/** Detail levels key 9 picks between (1 and 5 are left out as too plain / too fiddly). */
const KEY9_DETAIL = [2, 3, 4];

export function renderKey9(seed: number = Date.now()): HTMLCanvasElement {
  const total = KEY9_MIX.reduce((s, e) => s + e.weight, 0);
  let roll = Math.random() * total;
  const entry = KEY9_MIX.find((e) => (roll -= e.weight) < 0) ?? KEY9_MIX[0];
  const style = styleById(entry.style) ?? mandala;
  let detail = KEY9_DETAIL[Math.floor(Math.random() * KEY9_DETAIL.length)];
  if (style.id === 'colour-by-number') detail = Math.min(detail, 3); // more pieces than that is too fiddly
  return renderPage(style, seed, { ...DEFAULT_OPTIONS, detail, ...entry.options, variant: entry.variant ?? 'random' });
}

export { renderPage, DEFAULT_OPTIONS };
export type { ColourOptions, ColouringStyle };
