import { fnText } from './wgsl.js';

const need = (v, what) => {
  if (!v) throw new Error('buildings shader changed: ' + what);
  return v;
};
const rep = (s, a, b, what) => {
  need(typeof a === 'string' ? s.includes(a) : a.test(s), what);
  return s.replace(a, b);
};

const XFORM = (g) => /* wgsl */ `
struct BtX { a: vec4f, b: vec4f, c: vec4f, pa: vec4f, pb: vec4f, pc: vec4f };
@group(${g}) @binding(0) var<storage, read> btX: array<BtX>;
fn btMove(k: u32, p: vec3f) -> vec3f {
  let q = vec4f(p, 1.0); return vec3f(dot(btX[k].a, q), dot(btX[k].b, q), dot(btX[k].c, q));
}
fn btPrev(k: u32, p: vec3f) -> vec3f {
  let q = vec4f(p, 1.0); return vec3f(dot(btX[k].pa, q), dot(btX[k].pb, q), dot(btX[k].pc, q));
}
`;

export const SHADOW =
  XFORM(1) +
  `@vertex fn vsShadow(@location(0) p: vec3f, @location(7) k: u32) -> @builtin(position) vec4f { return toClip(btMove(k, p)); }\n`;

const FRAME = /* wgsl */ `
var<private> btR: mat3x3f; var<private> btT: vec3f; var<private> btW: vec3f; var<private> btP: vec3f;
fn btOut(p: vec3f) -> vec3f { return btR * p + btT; }
fn btIn(p: vec3f) -> vec3f { return (p - btT) * btR; }
fn btDir(d: vec3f) -> vec3f { return btR * d; }
fn btBack(d: vec3f) -> vec3f { return d * btR; }
fn bt_aerialPerspective(c: vec3f, p: vec3f) -> vec3f { return aerialPerspective(c, btW); }
fn bt_makeOutputLit(c: vec3f, a: f32, p: vec3f, q: vec3f, r: f32, d: f32) -> SurfaceOut { return makeOutputLit(c, a, btW, btP, r, d); }
fn bt_makeOutputEx(c: vec3f, a: f32, p: vec3f, q: vec3f, r: f32) -> SurfaceOut { return makeOutputEx(c, a, btW, btP, r); }
fn bt_alphaClip(a: f32, p: vec3f) { alphaClip(a, btW); }
`;

function adapt(s, name, sig, call) {
  const f = need(fnText(s, name), name);
  return (
    s.slice(0, f.start) +
    f.text.replace(new RegExp(`fn\\s+${name}\\s*\\(`), `fn bt_${name}(`) +
    `\nfn ${name}${sig} { return ${call}; }` +
    s.slice(f.end)
  );
}

export function trim(src, { panels, mats }) {
  let s = src;
  const drop = (n) => {
    s = s.replace(
      new RegExp(`\\n\\s*if \\(!bOff\\(\\d+u\\) && ${n}Takes\\(mat\\)\\) \\{ return ${n}Surf\\(c, mat\\); \\}`),
      '',
    );
  };
  if (
    !mats.some((m) => m >= 128 && m < 144) &&
    /fn heroTakes\(mat: u32\) -> bool \{ return mat >= 128u && mat < 144u; \}/.test(s)
  )
    drop('hero');
  if (!panels) {
    if (/fn towerTakes\(mat: u32\) -> bool \{ return gPid != 0u && towerP\(0u\)\.x > 0\.5; \}/.test(s)) drop('tower');
    s = s.replace(/\n\s*if \(!bOff\(\d+u\) && chapelTakesGlass\(\)\) \{ col = chapelGlazing\(\); \} else/, (m) =>
      /fn chapelTakesGlass\(\) -> bool \{ return gKind == 7u &&/.test(s) ? '' : m,
    );
  }
  const hp = s.includes('// specialised') ? null : fnText(s, 'heroPost');
  if (hp) {
    s =
      s.slice(0, hp.start) +
      `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x <= 3.5 || mat >= 128u) { return s0; }
  var s = s0;
  bSetProj();
  let n = heroN(gPU * 2.0, gPx2 * 2.0, gPy2 * 2.0);
  let k = vec2f(6.0, 0.6); let st = heroN(gPU * k, gPx2 * k, gPy2 * k);
  var col = bSat(s.alb, O.z) * O.y;
  col *= 0.8 + 0.3 * n.x + 0.15 * (st.y - 0.5);
  col = mix(col, col * vec3f(0.75, 0.7, 0.6), bss(0.5, 0.9, st.z) * O.w);
  s.alb = col; s.rough = max(s.rough, 0.6);
  return s;
}` +
      s.slice(hp.end);
  }
  s = s.replace(/\n\s*if \(marineO0\.x > 1\.2 && marineO0\.x < 1\.3[^\n]*\) \{ s = marineHb\([^\n]*\); \}/g, '');
  return s;
}

export function patch(src, group = 2) {
  let s = src;
  const bv = /struct BV \{([^}]*)\}/.exec(s);
  need(bv, 'BV');
  need(!/@location\((7|8|9)\)/.test(bv[1]) && !/\bBV\(/.test(s), 'BV layout');
  const fields = bv[1].trim().replace(/,\s*$/, '');
  s = s.replace(
    bv[0],
    `struct BV {${fields}, @location(7) btW: vec3f, @location(8) btP: vec3f, @location(9) @interpolate(flat) btK: u32 };\n` +
      XFORM(group) +
      FRAME,
  );
  const bi = /struct BIn \{([^}]*)\}/.exec(s);
  need(bi && !/@location\(7\)/.test(bi[1]), 'BIn');
  const vs = /@vertex\s+fn\s+vs\s*\(\s*(\w+)\s*:\s*BIn\s*\)\s*->\s*BV\s*\{/.exec(s);
  need(vs, 'vs');
  const vf = fnText(s, 'vs'),
    arg = vs[1];
  let vbody = vf.text.slice(vf.open - vf.start);
  vbody = rep(vbody, new RegExp(`hClip\\(\\s*${arg}\\.p\\s*\\)`), `hClip(btMove(btK, ${arg}.p))`, 'vs clip');
  vbody = rep(
    vbody,
    /return\s+(\w+)\s*;/,
    `$1.btW = btMove(btK, ${arg}.p); $1.btP = btPrev(btK, ${arg}.p); $1.btK = btK; return $1;`,
    'vs return',
  );
  s = s.slice(0, vf.start) + `fn vs(${arg}: BIn, @location(7) btK: u32) -> BV ` + vbody + s.slice(vf.end);
  s = adapt(s, 'hCam', '() -> vec3f', 'btIn(bt_hCam())');
  s = adapt(s, 'hSunDir', '() -> vec3f', 'btBack(bt_hSunDir())');
  s = adapt(s, 'hSunVis', '(p: vec3f, n: vec3f) -> f32', 'bt_hSunVis(btOut(p), btDir(n))');
  s = adapt(s, 'hAmb', '(p: vec3f, n: vec3f) -> vec3f', 'bt_hAmb(btOut(p), btDir(n))');
  s = adapt(s, 'hEnv', '(p: vec3f, d: vec3f, r: f32) -> vec3f', 'bt_hEnv(btOut(p), btDir(d), r)');
  const bo = need(fnText(s, 'bOut'), 'bOut');
  s =
    s.slice(0, bo.start) +
    bo.text.replace(/fn\s+bOut\s*\(/, 'fn bt_bOut(') +
    `
fn bOut(s0: Surface) -> SurfaceOut {
  var s = s0; s.pos = btW; s.prevPos = btP; s.normal = btDir(s.normal); s.geoNormal = btDir(s.geoNormal);
  return bt_bOut(s);
}` +
    s.slice(bo.end);
  const fs =
    /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*BV\s*,\s*@builtin\(front_facing\)\s*(\w+)\s*:\s*bool\s*\)\s*->\s*SurfaceOut\s*\{/.exec(
      s,
    );
  need(fs, 'fs');
  const ff = fnText(s, 'fs'),
    i = fs[1],
    front = fs[2];
  let fbody = ff.text.slice(ff.open - ff.start);
  need(!/(?<![\w.])(shade|lightSurface|shadeColor|makeOutput)\s*\(/.test(fbody), 'unexpected output in fs');
  fbody = fbody.replace(/(?<![\w.])(aerialPerspective|makeOutputLit|makeOutputEx|alphaClip)\s*\(/g, 'bt_$1(');
  fbody = fbody.replace(/\bframe\.sunDir\b/g, 'hSunDir()');
  s =
    s.slice(0, fs.index) +
    `fn btFs(${i}: BV, ${front}: bool) -> SurfaceOut ` +
    fbody +
    `
@fragment fn fs(${i}: BV, @builtin(front_facing) ${front}: bool) -> SurfaceOut {
  let X = btX[${i}.btK];
  btR = transpose(mat3x3f(X.a.xyz, X.b.xyz, X.c.xyz)); btT = vec3f(X.a.w, X.b.w, X.c.w);
  btW = ${i}.btW; btP = ${i}.btP;
  return btFs(${i}, ${front});
}` +
    s.slice(ff.end);
  return s;
}
