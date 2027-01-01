import { splitDecls } from '../../engine/shader-merge.js';
import { wrapperOf } from '../../engine/up/load/family.js';
import { retune } from '../../world/j8/botanist/fig/skin.js';

const ENTRY = /fn\s+materialSurface\s*\(/;
const flat = (s) => (s || '').replace(/\s+/g, ' ').trim();
const FROND_SURF = flat(`var<private> j8Sun: f32;
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = j8Base(si);
  s.albedo *= gVary.x; s.transmission *= gVary.x;
  s.aux.y = clamp(s.aux.y - 0.7 * gVary.z - 0.4 * gVary.y, -0.8, 0.5);
  j8Sun = 1.0 - gVary.y;
  return s;
}`);
const FROND_SHADE = flat(`fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  var c = shade(si, s);
  if (j8Sun < 0.999) { c = gInd + max(c - gInd, vec3f(0.0)) * j8Sun; }
  return c;
}`);

const isFrond = (m) => m.name === 'j8-fig-frond' && flat(m.shadeWgsl) === FROND_SHADE;
const wraps = (base, m) => {
  const W = wrapperOf(base, m.wgsl);
  return !!W && W.name === 'j8Base' && flat(W.tail) === FROND_SURF;
};
const mayJoin = (m) => !!m?.wgsl && m.wgsl.includes('motFern');
export const joinsFig = (base, m) => mayJoin(base) && !base.shadeWgsl && isFrond(m) && wraps(base.wgsl, m);

function switched(src, on) {
  let s = src,
    ok = true;
  const sub = (re, to) => {
    if (!re.test(s)) ok = false;
    s = s.replace(re, to);
  };
  sub(/let b8fig = tag == 7u && mode == 1;/, `let b8fig = tag == 7u && mode == 1 && ${on};`);
  sub(/select\(2\.8, ([0-9.]+), tag == 7u\)/, `select(2.8, select(5.0, $1, ${on}), tag == 7u)`);
  sub(/0\.5, folPar\), ([0-9.]+), figL\)/, `0.5, folPar), select(1.25, $1, ${on}), figL)`);
  return ok ? s : null;
}

export function figFamilies(K) {
  const out = [],
    used = new Set();
  const C = K.filter((k) => mayJoin(k.m));
  const plain = C.filter((k) => !k.m.shadeWgsl && ENTRY.test(k.m.wgsl) && !/\bfxLeaf\b|mergedSel/.test(k.m.wgsl));
  plain.sort((x, y) => x.m.wgsl.includes('b8fig') - y.m.wgsl.includes('b8fig'));
  for (const a of plain) {
    if (used.has(a)) continue;
    const b = plain.find((k) => k !== a && !used.has(k) && k.m.wgsl.includes('b8fig') && retune(a.m.wgsl) === k.m.wgsl);
    const f = C.find((k) => !used.has(k) && isFrond(k.m) && (wraps(a.m.wgsl, k.m) || (b && wraps(b.m.wgsl, k.m))));
    if (!b && !f) continue;
    const parts = [[a, 0]];
    if (b) parts.push([b, parts.length]);
    if (f) parts.push([f, parts.length]);
    const is = (k) => `M.mergedSel.x == ${parts.find((p) => p[0] === k)[1]}.0`;
    let body = a.m.wgsl;
    if (b) {
      body = switched(b.m.wgsl, f && wraps(b.m.wgsl, f.m) ? `(${is(b)} || ${is(f)})` : is(b));
      if (!body) continue;
    }
    let src = body,
      shade = null;
    if (f) {
      src =
        body.replace(ENTRY, 'fn fxLeaf(') +
        `
var<private> j8Sun: f32;
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = fxLeaf(si);
  if (${is(f)}) {
    s.albedo *= gVary.x; s.transmission *= gVary.x;
    s.aux.y = clamp(s.aux.y - 0.7 * gVary.z - 0.4 * gVary.y, -0.8, 0.5);
    j8Sun = 1.0 - gVary.y;
  }
  return s;
}
`;
      shade = `fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  var c = shade(si, s);
  if (${is(f)}) { if (j8Sun < 0.999) { c = gInd + max(c - gInd, vec3f(0.0)) * j8Sun; } }
  return c;
}
`;
    }
    if (!splitDecls(src)) continue;
    for (const [k] of parts) used.add(k);
    out.push({ parts, src, shade });
  }
  return out;
}
