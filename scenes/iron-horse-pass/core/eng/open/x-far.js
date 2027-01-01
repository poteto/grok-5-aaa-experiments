//
//
//
//
import { dress } from './open-far-dress.js';

export const WGSL = '';

const LIB = `
var<private> ofO: vec3f; var<private> ofS: vec3f = vec3f(1.0);
// ofS: stretch along each axis, so that scaled derivatives of p keep their scale
fn ofBegin(o: vec3f, p: vec3f) {
  let a = dpdx(o); let b = dpdy(o); let dx = dpdx(p); let dy = dpdy(p);
  ofO = o; ofS = clamp(1.0 + (a * dx + b * dy) / max(dx * dx + dy * dy, vec3f(1e-10)), vec3f(0.5), vec3f(3.0));
}
fn ofClip(p: vec3f) -> vec4f { ofO = owMove(p); return frame.viewProj * vec4f(p + ofO, 1.0); }
`;
const RLIB = 'var<private> ofRO: vec3f;\n';
const OUV =
  /let ouv = p\.xz \+ p\.y \* vec2f\(0\.3, -0\.25\);(\s*)let odx = dx\.xz \+ dx\.y \* vec2f\(0\.3, -0\.25\); let ody = dy\.xz \+ dy\.y \* vec2f\(0\.3, -0\.25\);/g;
const ouv = (r) =>
  `let ofp = p + of${r}O; let ofx = dx * ofS; let ofy = dy * ofS; let ouv = ofp.xz + ofp.y * vec2f(0.3, -0.25);$1let odx = ofx.xz + ofx.y * vec2f(0.3, -0.25); let ody = ofy.xz + ofy.y * vec2f(0.3, -0.25);`;
const swap = (s, a, b) => s.split(a).join(b);

//
function wrap(s, name, r = '') {
  return s.replace(new RegExp(`fn ${name}(?:_jn\\d+)?\\(([^)]*)\\) -> \\w+ \\{`, 'g'), (m, h) => {
    let pre = '';
    for (const [n, o] of [
      ['p', `+ of${r}O`],
      ['dx', '* ofS'],
      ['dy', '* ofS'],
    ]) {
      const a = new RegExp(`(^|, )${n}: vec3f`);
      if (!a.test(h)) return m;
      h = h.replace(a, `$1of_${n}: vec3f`);
      pre += ` let ${n} = of_${n} ${o};`;
    }
    return m.replace(/\([^)]*\)/, `(${h})`) + pre;
  });
}
//
function carry(s, S, more) {
  const fs = `@fragment fn fs(i: ${S}) -> GOut {`;
  if (S === 'JnV') {
    const st = /(struct JnV \{[^}]*?),?\s*\}/,
      m = st.exec(s),
      end = /\n\} return o; \}/;
    if (!m || !s.includes(fs) || !end.test(s) || m[1].includes('@location(12)') || !s.includes('r.w = i.s0.xyz;'))
      return null;
    return s
      .replace(st, '$1, @location(12) ofo: vec3f }')
      .replace(/(return HVO_jn\d+\()owClip\(p\)/g, '$1ofClip(p)')
      .replace(end, '\n} o.ofo = ofO; return o; }')
      .replace(fs, `${fs} ofBegin(i.ofo, i.s0.xyz);${more}`);
  }
  if (!s.includes(fs) || !/@location\(0\) w: vec3f/.test(s)) return null;
  if (s.includes(fs + ' otSet(i.oto);')) return s.replace(fs + ' otSet(i.oto);', `$& ofBegin(i.oto, i.w);${more}`);
  const st = new RegExp(`(struct ${S} \\{[^}]*?),?\\s*\\}`),
    vs = new RegExp(`return ${S}\\(owClip\\(p\\), p((?:,[^;]*)?)\\);`);
  const m = st.exec(s);
  if (!m || !vs.test(s) || m[1].includes('@location(12)') || s.split(`return ${S}(`).length !== 2) return null;
  return s
    .replace(st, '$1, @location(12) ofo: vec3f }')
    .replace(vs, `return ${S}(ofClip(p), p$1, ofO);`)
    .replace(fs, `${fs} ofBegin(i.ofo, i.w);${more}`);
}
const hasRange = (s) => s.includes('fn rgPos(') && s.includes('fn rgCrag(f: rgFrame, p: vec3f, dx: vec3f, dy: vec3f,');
function range(s) {
  //
  s = swap(
    s,
    'rgCrag(F, rp + rgPos(otO), rgPos(dx + otX) * 0.7, rgPos(dy + otY) * 0.7,',
    'rgCrag(F, rp, rdx * 0.7, rdy * 0.7,',
  );
  if (!/rg(Crag|Tri)\([^;]*otO/.test(s)) s = wrap(wrap(s, 'rgCrag', 'R'), 'rgTri', 'R');
  for (const n of ['fn rangeBaked(', 'fn rangeSurface(']) {
    const i = s.indexOf(n),
      j = i < 0 ? -1 : s.indexOf('\n}', i);
    if (j > 0) s = s.slice(0, i) + s.slice(i, j).replace(OUV, ouv('R')) + s.slice(j);
  }
  return s + RLIB;
}
function start(s, S) {
  const R = hasRange(s);
  s = carry(s, S, R ? ' ofRO = rgPos(ofO);' : '');
  return s && (R ? range(s) : s) + LIB;
}
function alps(s) {
  s = start(s, s.includes('struct HVO {') ? 'HVO' : 'JnV');
  if (!s) return null;
  s = wrap(s, 'hnFrame').replace(OUV, ouv(''));
  return s.replace(
    /W1 = textureSampleGrad\(hnCrag, rgRep, [^;]*;/g,
    (m) =>
      '{ let ofp = p + ofO; let ofx = dx * ofS; let ofy = dy * ofS; ' +
      m
        .replace(/\bp\b/g, 'ofp')
        .replace(/\bdx\b/g, 'ofx')
        .replace(/\bdy\b/g, 'ofy') +
      ' }',
  );
}
function land(s) {
  s = start(s, 'LVO');
  if (!s) return null;
  s = swap(
    s,
    'F.uv = vec2f(dot(p, F.T), dot(p, F.V)) + vec2f(id * 37.3, id * 91.7);\n  F.a = vec2f(dot(dx, F.T), dot(dx, F.V)); F.b = vec2f(dot(dy, F.T), dot(dy, F.V));',
    'let ofp = p + ofO; let ofx = dx * ofS; let ofy = dy * ofS;\n  F.uv = vec2f(dot(ofp, F.T), dot(ofp, F.V)) + vec2f(id * 37.3, id * 91.7);\n  F.a = vec2f(dot(ofx, F.T), dot(ofx, F.V)); F.b = vec2f(dot(ofy, F.T), dot(ofy, F.V));',
  );
  s = swap(
    s,
    'a9M = vec4f(a9N3(p / 260.0), a9N3(p / 90.0 + 17.0),',
    'a9M = vec4f(a9N3((p + ofO) / 260.0), a9N3((p + ofO) / 90.0 + 17.0),',
  );
  if (!/a9Canopy\([^;]*otO/.test(s)) s = wrap(s, 'a9Canopy');
  s = s.replace(
    /let o = p\.xz \+ p\.y \* vec2f\(0\.3, -0\.25\);(\s*let K1 = [^;]*;\s*let K2 = [^;]*;)/,
    (_, b) =>
      'let ofp = p + ofO; let ofx = dx * ofS; let ofy = dy * ofS; let o = ofp.xz + ofp.y * vec2f(0.3, -0.25);' +
      b.replace(/\bdx\b/g, 'ofx').replace(/\bdy\b/g, 'ofy'),
  );
  return dress(s);
}
export const patch = (tail, label, comp) => {
  if (comp) return tail;
  if (/struct HVO(_jn\d)? \{/.test(tail) && tail.includes('fn hnFrame')) return alps(tail) || tail;
  if (tail.includes('struct LVO {') && tail.includes('fn dgSurface(')) return land(tail) || tail;
  return tail;
};
