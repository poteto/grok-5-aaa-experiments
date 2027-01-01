import { streamReg } from './texkit_stream.js';

const GRAD = 'if (!(lx < pf * 40.0) || !(ly < pf * 40.0)) { gdx = vec2f(pf, 0); gdy = vec2f(0, pf); }';
const CALLS = /\b(tx_stream|tx_streamLayer|tx_sample|tx_layer|tx_normal|tx_relief)\s*\(/g;
const ARGI = { tx_stream: 2, tx_sample: 2, tx_normal: 2, tx_streamLayer: 3, tx_layer: 3, tx_relief: 3 };
const FLOOR = `
var<private> tx_bf: vec2f;
fn tx_bfx(d: vec2f) -> vec2f { return select(d, vec2f(tx_bf.x, 0.0), dot(d, d) < tx_bf.x * tx_bf.x * 0.0625); }
fn tx_bfy(d: vec2f) -> vec2f { return select(d, vec2f(0.0, tx_bf.y), dot(d, d) < tx_bf.y * tx_bf.y * 0.0625); }
`;
const SET = `
  { let ga = min(length(e1 * bx.x + e2 * bx.y), pf * 40.0); let gb = min(length(e1 * by.x + e2 * by.y), pf * 40.0);
    tx_bf = vec2f(select(0.0, ga, length(gdx) < ga * 0.25), select(0.0, gb, length(gdy) < gb * 0.25)); }`;
function split(t, i) {
  const A = [];
  let d = 0,
    s = i + 1;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (c === '(') d++;
    else if (c === ')') {
      if (--d === 0) {
        A.push(t.slice(s, j));
        return { A, end: j + 1 };
      }
    } else if (c === ',' && d === 1) {
      A.push(t.slice(s, j));
      s = j + 1;
    }
  }
  return null;
}
export function floorFootprint(code, paged) {
  if (typeof code !== 'string' || !code.includes(GRAD) || code.includes('var<private> tx_bf')) return code;
  let hit = false;
  const rw = (t) => {
    let out = '',
      last = 0,
      m;
    const re = new RegExp(CALLS.source, 'g');
    while ((m = re.exec(t))) {
      const c = split(t, m.index + m[0].length - 1);
      if (!c) break;
      const k = ARGI[m[1]],
        sym = c.A[0].trim();
      if (c.A.length > k + 1 && paged(sym)) {
        c.A[k] = ` tx_bfx(${c.A[k].trim()})`;
        c.A[k + 1] = ` tx_bfy(${c.A[k + 1].trim()})`;
        hit = true;
        out += t.slice(last, m.index) + `${m[1]}(${c.A.join(',')})`;
        last = re.lastIndex = c.end;
      }
    }
    return out + t.slice(last);
  };
  const out = rw(code);
  return hit ? out.replace(GRAD, () => GRAD + SET) + FLOOR : out;
}
streamReg.passFix = (code, B) => {
  if (!B?.core || B.cfg?.footFloor === false) return code;
  const res = B.stats().resident,
    kept = new Set(Array.isArray(res) ? res : Object.keys(res || {}));
  const on = new Set();
  for (const S of B.list || [])
    if (!kept.has(S.name)) {
      on.add(S.sym);
      on.add(S.sym + '_aux');
    }
  return on.size ? floorFootprint(code, (sym) => !/^TX_/.test(sym) || on.has(sym)) : code;
};
