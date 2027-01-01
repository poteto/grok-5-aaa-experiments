//
import { DECL, READ } from './train-trace.js';

//
const NUM = String.raw`(?:\(?-?[0-9.]+(?:e-?\d+)?\)?|\w+U\[\d+\]\.[xyzw])`;
export const pat = (src, g = '') => {
  let o = '';
  const t = src.replace(/\s+/g, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '#') {
      o += NUM + '\\s*';
      continue;
    }
    o += /[.*+?^${}()|[\]\\]/.test(ch) ? '\\' + ch : ch;
    const nx = t[i + 1];
    if (!(/\w/.test(ch) && nx && /[\w.]/.test(nx)) && !(ch === '.' && /\w/.test(nx || ''))) o += '\\s*';
  }
  return new RegExp(o, g);
};

const BODY = /*wgsl*/ `
fn gtK(x: f32) -> f32 { return select(x, 1.0, gtOn); }
fn gtK3(x: vec3f) -> vec3f { return select(x, vec3f(1.0), gtOn); }
// how the traced surroundings differ from the cached ones here
fn gtSpec() -> f32 {
  if (!gtOn || gtC.x < 12.0) { return 1.0; }
  return clamp(gtE.w, 0.35, 2.5);
}
fn gtInner(E: vec3f, avg: vec3f, tsv: f32, t: Tr) -> vec3f {
  // light passed around inside the vehicle, from its baked transfer
  return ((E * 0.5 + avg * 0.5) * t.bounce + frame.sunE.rgb * (t.sb * tsv * giU[1].x * 0.5)) * vec3f(1.06, 0.99, 0.9);
}
fn gtBody(n: vec3f, avg: vec3f, tsv: f32, t: Tr) -> vec3f {
  gtE = gtIrr4(n);
  var E = gtE.rgb;
  if (gtC.x < 12.0) { E += gtHue() * gtE.w; }
  return E * t.vis + gtInner(E, avg, tsv, t);
}
`;

const LOCO = /*wgsl*/ `
var<private> gtA: vec3f; var<private> gtX2: vec3f; var<private> gtH: vec3f; var<private> gtO: vec4f;
// The baked volumes count a 3.1 m strip of track bed as a blocker. Light returned by that bed is not blocked by it,
// so the bed's share of each hemisphere is given back to the visibility.
fn gtCap(C: array<vec4f, 2>, p: vec3f, n: vec3f) {
  let v = vec3f(select(C[0].y, C[0].x, n.x > 0.0), select(C[0].w, C[0].z, n.y > 0.0), select(C[1].y, C[1].x, n.z > 0.0));
  let h = max(p.y + 0.14, 0.1);
  let e = vec2f(-1.55, 1.55) - p.z;
  let u = e * inverseSqrt(e * e + h * h);
  let span = 0.5 * (u.y - u.x);
  let q = max(select(vec2f(-u.y, -u.x), u, n.z > 0.0), vec2f(0.0));
  let bed = vec3f(0.5 * span, select(span, 0.0, n.y > 0.0), q.y * q.y - q.x * q.x);
  gtO = vec4f(saturate(v / max(1.0 - bed, vec3f(0.3))), dot(n * n, v) + 1.0);
}
// alb, f0, m: the surface. far: the blend over which these materials widen their lobes.
fn gtLoco(n: vec3f, v: vec3f, avg: vec3f, tsv: f32, t: Tr, alb: vec3f, f0: vec3f, m: f32, far: f32) -> vec3f {
  let l = vec3f(dot(n, gtX), dot(n, gtY), dot(n, gtZ)); let w = l * l;
  var fx = vec4f(0.0); var fy = vec4f(0.0); var fz = vec4f(0.0);
  let lean = giU[31].z > 0.5;
  if (!lean || w.x > 0.002) { fx = gtFace4(select(1.0, 0.0, l.x > 0.0)); }
  if (!lean || w.y > 0.002) { fy = gtFace4(select(3.0, 2.0, l.y > 0.0)); }
  if (!lean || w.z > 0.002) { fz = gtFace4(select(5.0, 4.0, l.z > 0.0)); }
  let E = fx.rgb * w.x + fy.rgb * w.y + fz.rgb * w.z;
  let o = select(vec3f(t.vis), gtO.xyz, gtO.w > 0.5 && t.vis < gtO.w - 0.99);
  let b3 = vec3f(fx.w, fy.w, fz.w) * o;
  let bn = dot(b3, w);
  // along the reflection, where it leaves through the same faces
  let R = reflect(-v, n); let r = vec3f(dot(R, gtX), dot(R, gtY), dot(R, gtZ));
  let br = mix(dot(b3 * step(vec3f(0.0), r * l), r * r), bn, 0.35);
  var hue = vec3f(0.0); if (!lean || bn + br > 0.0) { hue = gtHue(); }
  let g = 1.0 - saturate(dot(n, v)); let g3 = g * g * g;
  // Sooty, dusty iron reflects 4-8%. These materials were set near 1-3% to suit stronger authored light, so returned
  // sunlight meets them within that range.
  let y = dot(alb, vec3f(0.2126, 0.7152, 0.0722));
  let ex = max(0.035 + 0.4 * min(y, 0.05) - y, 0.0) * (1.0 - 0.5 * m);
  // Broad reflection of the same light off worn iron and bare metal; the shaped surroundings hold the ground near black.
  let F = mix(vec3f(0.04 + 0.3 * g3), f0 * 0.7, m);
  // grazing reflection of the traced surroundings at a distance
  gtX2 = hue * (ex * bn + F * br) + E * (g3 * saturate(t.vis * 1.3) * far * 0.7 * (1.0 - 0.6 * m));
  gtH = E + hue * (bn * 0.4);
  gtA = E * t.vis + gtInner(E, avg, tsv, t) + hue * bn;
  return gtA;
}
`;

export function patchTrain(code, swap) {
  if (!code.includes('rlLightIn') || !/=\s*rlTransfer\(/.test(code)) return code;
  if ((code.match(/rlLightIn\s*\(/g) || []).length < 2) return code;
  let s = code;
  const R = (a, b, tag, opt) => {
    if (opt && !a.test(s)) return false;
    a.lastIndex = 0;
    const r = swap(s, a, b, 'train.' + tag);
    const hit = r !== s;
    s = r;
    return hit;
  };
  //
  if (
    !R(
      /((?:var|let)\s+t\s*=\s*rlTransfer\(\s*H\s*,\s*i\.vp\s*,\s*(?:rlXi\(\s*Rv\s*,\s*)?(\w+)\s*\)?\s*\)\s*;)/g,
      '$1 gtAt(i.bi.y, i.vp, vec3f(Rv.m0.x, Rv.m1.x, Rv.m2.x), vec3f(Rv.m0.y, Rv.m1.y, Rv.m2.y), vec3f(Rv.m0.z, Rv.m1.z, Rv.m2.z), rlXd(Rv, $2));',
      'at',
    )
  )
    return code;
  R(/(fn\s+rlLightIn\s*\([^)]*\)\s*->\s*vec3f\s*\{)/, '$1 if (gtOn) { return gtBody(wn, avg, tsv, t); }', 'in');
  const head = (name, ins, tag) =>
    R(new RegExp(`(fn\\s+${name}\\s*\\([^)]*\\)[^{]*\\{)`), `$1 if (giU[24].x > 0.5) { ${ins} }`, tag, true);
  //
  head('ascField', 'return field(p);', 'asc');
  head('ascGain', 'return g;', 'ascg');
  head('huFill', 'return vec3f(1.0);', 'hufill');
  head('rlRim', 'return vec3f(0.0);', 'rim');
  R(
    pat('amb = amb * huFill(ng) * # * (1.0 + # * huFar) * max(key, 0.4)'),
    (m) =>
      m.replace(/amb\s*=\s*amb\s*\*/, 'amb = amb * gtK3(1.0 *').replace(/max\(key,\s*0\.4\)\s*$/, 'max(key, 0.4))'),
    'carfill',
    true,
  );
  R(
    /(\*\s*\(?[0-9.]+\)?\s*\*\s*max\(1\.0\s*\+\s*\(?[0-9.]+\)?\s*\*\s*\(dot\(n,\s*kd\)\s*-\s*0\.25\),\s*0\.4\))\s*\*\s*ao\s*\*\s*huFill\(n\)\s*(\*\s*\(1\.0\s*\+[^;]*\))/,
    '* gtK(1.0 $1 $2) * ao * huFill(n)',
    'decfill',
    true,
  );
  R(/(t\.vis\s*=\s*max\(\s*t\.vis\s*,\s*)(\(?[0-9.]+\)?)(\s*\))/g, '$1select($2, 0.0, gtOn)$3', 'vismin', true);
  R(/amb\s*\*=\s*1\.2\s*;/, 'amb *= gtK(1.2);', 'fr1', true);
  R(/amb\s*\*=\s*(vec3f\(1\.08,\s*1\.0,\s*0\.9\)\s*\*\s*[^;]+);/, 'amb *= gtK3($1);', 'fr2', true);
  //
  if (/fn\s+hlMain\(/.test(s)) {
    R(/(let\s+C\s*=\s*rlCube\(H,\s*p\s*\+\s*n\s*\*\s*H\.org\.w\s*\*\s*0\.6\)\s*;)/, '$1 gtCap(C, p, n);', 'cap', true);
    const hq = /fn\s+hqShade\(/.test(s) && /var<private>\s+hqK\b/.test(s) && /var<private>\s+hqFar\s*:/.test(s);
    const gmA = 'mix(gm.alb * (1.0 - step(0.5, gm.met)), gm.calb, gm.cov)',
      gmM = 'step(0.5, gm.met) * (1.0 - gm.cov)';
    const mat = hq
      ? `select(${gmA}, hq.alb * (1.0 - 0.4 * saturate(hq.met)) + hq.body, hqK != 0u), select(gm.f0, hq.f0, hqK != 0u), select(${gmM}, saturate(hq.met), hqK != 0u), hqFar`
      : `${gmA}, gm.f0, ${gmM}, 0.0`;
    R(
      /Li\.amb\s*=\s*\(rlLightIn\(([^;]*?)\)\s*\+\s*E\.bounce[^;]*;/,
      (m) =>
        `if (gtOn) { Li.amb = gtLoco(normalize(mix(gm.n, rlXd(Rv, t.bent), 0.3)), Li.v, avg, E.sun, t, ${mat}); } else { ${m} }`,
      'loco',
    );
    R(
      /t\.vis\s*\*=\s*1\.0\s*-\s*0\.5\s*\*\s*below;\s*t\.bounce\s*\*=\s*1\.0\s*-\s*0\.6\s*\*\s*below;/,
      'if (!gtOn) { t.vis *= 1.0 - 0.5 * below; t.bounce *= 1.0 - 0.6 * below; }',
      'below',
      true,
    );
    R(/(let\s+A\s*=\s*Li\.amb\s*\*\s*gm\.ao\s*\*\s*)gm\.fill/, '$1gtK(gm.fill)', 'gmfill', true);
    if (/fn\s+hqShade\(/.test(s)) {
      head('hqAdd', 'return vec3f(0.0);', 'hqadd');
      head('hqForm', 'return vec3f(0.0);', 'hqform');
      head('hqRim', 'return vec3f(0.0);', 'hqrim');
      head('hqOpenKept', 'return;', 'hqkept');
      head('hqRimKept', 'return c + gtX2 * gm.ao;', 'hqrimk');
      R(/c\s*\+=\s*hqRim\(n,\s*nv\)[^;]*;/, (m) => `if (gtOn) { c += gtX2 * ao; } else { ${m} }`, 'hqrim2', true);
      R(/(hqLift\s*=[^;]*;)/, '$1 if (gtOn) { hqLift = 0.0; }', 'hqlift');
      R(
        /(let\s+A\s*=\s*)\(amb\s*\+[^;]*?\)\s*\*\s*ao\s*\*\s*hq\.fill\s*;/,
        (m) => m.replace(/let\s+A\s*=\s*/, 'let A = select(').replace(/;\s*$/, ', gtA * ao, gtOn);'),
        'hqamb',
      );
      //
      R(/(let\s+henv\s*=\s*)([^;]*);/, '$1select($2, gtH * mix(0.4, 1.0, occ), gtOn);', 'hqenv', true);
    }
    R(
      /(return c;\s*\}\s*fn hlVar)/,
      'if (gtOn && giU[24].w > 2.5) { if (giU[24].w > 4.5) { return gtX2 * 3.0; } return gtIrr(ng) * 0.5 * select(1.0, t.vis, giU[24].w > 3.5); } $1',
      'dbg',
      true,
    );
  } else {
    R(/(shadeSurfOcc\(s,\s*i\.wp,\s*sv,\s*amb,\s*occ\s*\*\s*E\.gain)/, '$1 * gtSpec()', 'cspec', true);
    R(
      /(return makeOut\(c,\s*i\.wp,\s*i\.pp\);)/,
      'if (gtOn && giU[24].w > 2.5) { return makeOut(gtIrr(ng) * 0.5 * select(1.0, t.vis, giU[24].w > 3.5), i.wp, i.pp); } $1',
      'dbg',
      true,
    );
  }
  return s + DECL + READ + BODY + (/fn\s+hlMain\(/.test(s) ? LOCO : '');
}
