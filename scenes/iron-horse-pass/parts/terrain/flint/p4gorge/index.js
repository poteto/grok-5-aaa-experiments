//
//
//
import { LEDGES } from './ledges.js';
export const ledges = LEDGES;
export async function build(env) {
  return { role: 'free', pieces: [], cover: false, ledges: LEDGES };
}
