import { DEFAULT_OPTIONS, renderPage, type ColourOptions, type ColouringStyle } from './page';
import { mandala } from './styles/mandala';
import { geometric } from './styles/geometric';
import { monster } from './styles/monster';
import { colourByNumber, stainedGlass } from './styles/glass';
import { patternAnimals } from './styles/animals';
import { spirograph } from './styles/spirograph';

export const STYLES: ColouringStyle[] = [mandala, monster, stainedGlass, patternAnimals, spirograph, geometric, colourByNumber];
export const styleById = (id: string) => STYLES.find((s) => s.id === id);

/**
 * What key 9 prints. Each press picks one entry at random (higher weight = more often).
 * To add a style to key 9, add a line here.
 */
export interface Key9Entry { style: string; variant?: string; weight: number; options?: Partial<ColourOptions> }
export const KEY9_MIX: Key9Entry[] = [
  { style: 'mandala', weight: 3 },
  { style: 'geometric', variant: 'Wavy tiles', weight: 1 },
];

export function renderKey9(seed: number = Date.now()): HTMLCanvasElement {
  const total = KEY9_MIX.reduce((s, e) => s + e.weight, 0);
  let roll = Math.random() * total;
  const entry = KEY9_MIX.find((e) => (roll -= e.weight) < 0) ?? KEY9_MIX[0];
  const style = styleById(entry.style) ?? mandala;
  return renderPage(style, seed, { ...DEFAULT_OPTIONS, ...entry.options, variant: entry.variant ?? 'random' });
}

export { renderPage, DEFAULT_OPTIONS };
export type { ColourOptions, ColouringStyle };
