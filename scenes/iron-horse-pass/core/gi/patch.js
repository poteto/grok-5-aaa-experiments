//
import { GI } from './state.js';
import world from './world.js';
import look from './look.js';
import media from './media.js';
import near from './near.js';
import canopy from './canopy.js';
import train from './train.js';
import { folds, foldCode } from './fold.js';
import { LIT_FLOATS } from '../lit/ext.js';
export const PARTS = [
  ['world', world],
  ['near', near],
  ['canopy', canopy],
  ['train', train],
  ['media', media],
  ['look', look],
];
export const FOLD = folds(PARTS.flatMap(([, m]) => m.layout || []));
export function giGate(query, options = {}, dev) {
  GI.on = !(query?.get?.('gi') === '0' || options?.baking || globalThis.__swiftRecPipes || globalThis.__briskShaveOff);
  //
  if (!GI.on || !dev || dev.__giHooked) return;
  dev.__giHooked = true;
  const mk = dev.createShaderModule.bind(dev),
    done = new Map();
  dev.createShaderModule = (d) => {
    const c = d && d.code;
    if (typeof c !== 'string') return mk(d);
    let o = done.get(c);
    if (o === undefined) {
      o = giPatch(c, d.label);
      done.set(c, o);
    }
    return mk(o === c ? d : { ...d, code: o });
  };
}
const HEAD = '\nfn giOn() -> bool { return giU[0].x > 0.5; }\nfn giQ() -> f32 { return giU[0].y; }\n';
//
function seat(s) {
  s = s.replace(/@group\(0\)\s*@binding\(72\)\s*var<uniform>\s*giU\s*:[^;]*;/, '');
  let name = 'tLit';
  const st = /struct\s+TLitU\s*\{([^}]*)\}/.exec(s),
    dv = /var<uniform>\s*(\w+)\s*:\s*TLitU\s*;/.exec(s);
  if (st && dv) {
    name = dv[1];
    s = s.replace(
      st[0],
      () =>
        `struct TLitU {${st[1]
          .replace(/\/\/[^\n]*/g, '')
          .trim()
          .replace(/,?$/, ',')} giU: array<vec4f, 64> }`,
    );
  } else {
    name = 'giSeat';
    s += `\nstruct GiSeat { a: array<vec4f, ${LIT_FLOATS / 4}>, giU: array<vec4f, 64> };\n@group(0) @binding(24) var<uniform> giSeat: GiSeat;\n`;
  }
  return s.replace(/(?<![.\w])giU(?=\s*\[)/g, name + '.giU');
}
//
export function swap(s, a, b, tag) {
  const r = typeof a === 'string' ? s.split(a).join(b) : s.replace(a, b);
  if (tag) {
    if (r === s) GI.stats.missed.push(tag);
    else GI.stats.patched[tag] = (GI.stats.patched[tag] || 0) + 1;
  }
  return r;
}
export function giPatch(code, label = '') {
  if (!GI.on || code.length < 2000 || !code.includes('fn noise3(')) return code;
  if (code.includes('var<uniform> giU')) return seat(FOLD ? foldCode(code) : code);
  let s = code;
  for (const [n, m] of PARTS)
    if (m.patch) {
      const r = m.patch(s, String(label || ''), swap);
      if (r !== s) {
        GI.stats.patched[n] = (GI.stats.patched[n] || 0) + 1;
        s = r;
      }
    }
  if (s === code && !/\bgi(U|On|Q)\b/.test(code)) return code;
  return seat((FOLD ? foldCode(restore(s)) : restore(s)) + HEAD);
}
//
let LIB = null;
function restore(s) {
  if (!LIB) return s;
  const have = new Set();
  const re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(s))) have.add(m[1]);
  let add = '';
  const need = (txt) => {
    for (const id of txt.match(/\b\w+(?=\s*\()/g) || [])
      if (!have.has(id) && LIB.has(id)) {
        have.add(id);
        const f = LIB.get(id);
        add += '\n' + f + '\n';
        need(f);
      }
  };
  need(s);
  return add ? s + add : s;
}
export function giLib(common) {
  if (LIB) return;
  LIB = new Map();
  const src = common.replace(/\/\/[^\n]*/g, '');
  const re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    let j = src.indexOf('{', m.index),
      d = 0;
    for (; j < src.length; j++) {
      if (src[j] === '{') d++;
      else if (src[j] === '}' && --d === 0) break;
    }
    LIB.set(m[1], src.slice(m.index, j + 1));
    re.lastIndex = j;
  }
}
