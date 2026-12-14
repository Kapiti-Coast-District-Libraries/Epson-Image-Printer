/**
 * Key 9: colouring-in page. The styles and the key 9 mix live in src/colouring/.
 * Try them out at #/colouring-lab before adding them to KEY9_MIX.
 */
import { renderKey9 } from '../colouring';

export async function generateColouringImage(): Promise<string> {
  return renderKey9().toDataURL('image/png');
}
