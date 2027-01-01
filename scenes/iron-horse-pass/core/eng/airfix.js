import * as V from '../../world/geo/vast.js';
import { KNOBS } from '../x/air/params.js';
const ON = 'fn x_air_on() -> bool { return x_air_U[0].x > 0.5; }';
const fixed = new WeakSet();
function only(code, name) {
  const m = new RegExp(
    `\\bfn\\s+${name}\\s*\\([^)]*\\)\\s*->\\s*\\w+\\s*\\{\\s*if\\s*\\(\\s*x_air_on\\(\\)\\s*\\)\\s*\\{\\s*(return\\s+x_air_\\w+\\([^;{}]*\\);)\\s*\\}`,
  ).exec(code);
  if (!m) return code;
  const a = code.indexOf('{', m.index);
  let d = 0,
    j = a;
  for (; j < code.length; j++) {
    const c = code[j];
    if (c === '/' && code[j + 1] === '/') {
      j = code.indexOf('\n', j);
      if (j < 0) return code;
      continue;
    }
    if (c === '{') d++;
    else if (c === '}' && !--d) break;
  }
  return j < code.length ? code.slice(0, a) + `{ ${m[1]} }` + code.slice(j + 1) : code;
}
const trim = (code) =>
  typeof code === 'string' && code.includes(ON)
    ? only(only(code, 'fogInt'), 'fgTr').replace(ON, 'fn x_air_on() -> bool { return true; }')
    : code;
export const airTrim = (dev, code) => (fixed.has(dev) ? trim(code) : code);
export function fixAir(eng) {
  fixed.delete(eng.device);
  if (!eng.xAir || eng.baking || V.VAST?.on === false || eng.query?.has('airlive')) return;
  const k = KNOBS[0];
  if (!k || k[0] !== 'on') return;
  if (!(eng.params.read('air.on', k[1]) > 0.5)) return;
  fixed.add(eng.device);
  eng.airFixed = true;
}
