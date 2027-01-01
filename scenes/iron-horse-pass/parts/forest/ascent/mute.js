//
//
//
export const MUTE = 1.0;

import { SEAM } from '../../../world/geo/forge-seam.js';

const asked = typeof location !== 'undefined' ? /[?&]ascf_mute=([0-9.]+)/.exec(location.search || '') : null;
const off = typeof location !== 'undefined' && /[?&]ascf=0(&|$)/.test(location.search || '');
export const MUTE_K = off ? 0 : Math.max(0, Math.min(1.5, asked ? +asked[1] : MUTE));
const ON = MUTE_K > 0,
  K1 = Math.min(1, MUTE_K);

//
//
//
export const TONE = {
  near: { g: 0.62, b: 0.14, keep: 0.3, gain: 1.16, spread: 0.11, amt: 1.0 },
  //
  arch: { g: 0.66, b: 0.14, keep: 0.3, gain: 1.2, spread: 0.1, amt: 1.0 },
  grove: { g: 0.72, b: 0.22, keep: 0.3, gain: 1.05, spread: 0.05, amt: 1.0 },
  far: { g: 0.92, b: 0.12, keep: 0.25, gain: 1.0, spread: 0.05, amt: 1.0 },
  //
  ground: { g: 0.86, b: 0.5 },
};
//
export const PALE = 0.06;
//
//
export const AIR = { d0: 250, d1: 1200, fade: 0.3, con: 0.3, dim: 0.05, tint: [0.98, 1.0, 1.04], fir: 0.12 };

const f = (v) => (+v).toFixed(4);
const v3 = (c) => `vec3f(${c.map(f).join(', ')})`;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

//
const MUTE_AT = `fn ascMuteAt(p: vec2f) -> f32 {
  if (p.x > -60.0) { return 0.0; }
  var x = ${f(SEAM[0][0])};
${SEAM.slice(1)
  .map((b, i) => {
    const a = SEAM[i];
    return `  x += ${f(b[0] - a[0])} * saturate((p.y - ${f(a[1])}) / ${f(b[1] - a[1])});`;
  })
  .join('\n')}
  return 1.0 - smoothstep(-8.0, 0.0, p.x - x);
}`;

//
//
const airT = AIR.tint.map((v) => v / lum(AIR.tint));
export const MUTE_FN = `fn ascAir(d: f32) -> f32 { let x = saturate((d - ${f(AIR.d0)}) / ${f(AIR.d1 - AIR.d0)}); return x * (1.6 - 0.6 * x) * ${f(K1)}; }
fn ascFade(c: vec3f, k: f32) -> vec3f { let y = dot(c, vec3f(0.2126, 0.7152, 0.0722)); return mix(c, y * ${v3(airT)}, k); }
fn ascMute(c: vec3f, tgt: vec2f, keep: f32, s: f32, sp: f32, e: f32, gain: f32, amt: f32, a: f32) -> vec3f {
  let w = vec3f(0.2126, 0.7152, 0.0722); let y = dot(c, w); if (y < 1e-6) { return c; }
  let q = clamp(c.gb / max(c.r, 1e-5), vec2f(0.0), vec2f(1.4));
  let l = clamp(s, -1.0, 1.0) * sp * (1.0 - 0.6 * a);
  let m = max(mix(tgt, clamp(q, tgt * vec2f(0.6, 0.3), tgt * vec2f(1.3, 2.0)), keep) + vec2f(0.0800 * a - l, e - 0.6 * l), vec2f(0.05, 0.0)); let o = vec3f(1.0, m);
  let r = mix(c, o * (y / dot(o, w)) * gain, min(${f(MUTE_K)} * amt, 1.2));
  return max(ascFade(r, ${f(AIR.fade)} * a) * (1.0 - ${f(AIR.dim)} * a), vec3f(0.0));
}`;
//
export const muteCall = (n, c, s = '0.0', e = '0.0', a = '0.0') => {
  const T = TONE[n];
  return `ascMute(${c}, vec2f(${f(T.g)}, ${f(T.b)}), ${f(T.keep)}, ${s}, ${f(T.spread)}, ${e}, ${f(T.gain)}, ${f(T.amt)}, ${a})`;
};
export const pale = (e) => `(${e}) * ${f(PALE)}`;

//
//
const TURN = 'return vec4f(mix(hi, lo, ph) + 0.06, mix(1.0, val, k), b, k);';
const LG = 'fn ltGrade(c: vec3f, t: vec4f, sh: f32, hl: f32, hi: f32) -> vec3f {';
//
function grove(code) {
  if (!code.includes(TURN) || !code.includes(LG)) return code;
  const CALL = 'col = ltGrade(col, i.tv, ';
  const far = code.includes(CALL) && code.includes('i.l0.xyz');
  return (
    MUTE_AT +
    '\n' +
    MUTE_FN +
    '\n' +
    code
      .replace(
        TURN,
        `if (ascMuteAt(p) > 0.05 + 0.9 * ltH(p, 21.0)) { return vec4f(-(mix(hi, lo, ph) + 0.06), mix(1.0, val, k), b, k); } ${TURN}`,
      )
      .replace(
        LG,
        `${LG.replace('ltGrade', 'ltGrade1').replace('hi: f32)', 'hi: f32, a: f32)')}
  if (t.x < 0.0) { let u = clamp((0.61 + t.x) / 0.08, -1.0, 1.0); let v = clamp((t.z - 0.25) / 0.12, -0.5, 1.0);
    return ${muteCall('grove', 'ltGrade0(c, vec4f(-t.x, t.yzw), sh, hl, hi)', 'u - 0.3 * sh', pale('0.4 * v'), 'a')}; }
  return ltGrade0(c, t, sh, hl, hi);
}
${
  far
    ? ''
    : `${LG} return ltGrade1(c, t, sh, hl, hi, 0.0); }
`
}${LG.replace('ltGrade', 'ltGrade0')}`,
      )
      .replace(/col = ltGrade\(col, i\.tv, ([^\n]*?)\); \}/, (all, args) =>
        far ? `col = ltGrade1(col, i.tv, ${args}, ascAir(distance(frame.camPos.xyz, i.l0.xyz))); }` : all,
      )
  );
}

const CP = 'fn cfPack(S: vec4f, larch: bool) -> f32 {',
  CG = 'fn cfGrade(c: vec3f, p: f32) -> vec3f {';
const CALM = 'shade *= 1.0 - 0.6 * ck;';
//
function far(code) {
  if (
    !code.includes(CP) ||
    !code.includes(CG) ||
    !code.includes('cfPack(S, larch)') ||
    !code.includes('let A = cfT[ii * 5u];')
  )
    return code;
  const air = 'ascAir(distance(frame.camPos.xyz, A.xyz))';
  return (
    MUTE_AT +
    '\n' +
    MUTE_FN +
    '\n' +
    `fn ascFarMark(S: vec4f, larch: bool, p: vec2f, a: f32) -> f32 { if (!larch || S.z > 0.25) { return 0.0; }
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); let h = fract((q.x + q.y) * q.z);
  return select(0.0, 1024.0 + 256.0 * floor(fract(h * 7.31) * 4.0) + 2048.0 * round(saturate(a) * 63.0), ascMuteAt(p) > 0.05 + 0.9 * h); }\n` +
    code
      .replace(
        CG,
        `${CG}
  if (p > 1000.0) { let q = u32(p + 0.5); let u = clamp((f32((q >> 1u) & 31u) / 15.5 - 1.0) * 1.6, -1.0, 1.0); let v = f32((q >> 8u) & 3u) / 3.0 - 0.4;
    return ${muteCall('far', 'cfGrade0(c, f32(q & 255u))', 'u', pale('v'), 'f32(q >> 11u) / 63.0')}; }
  return cfGrade0(c, p);
}
${CG.replace('cfGrade', 'cfGrade0')}`,
      )
      .replaceAll('cfPack(S, larch)', `cfPack(S, larch) + ascFarMark(S, larch, A.xz, ${air})`)
      .replace(
        CALM,
        `${CALM}
  { let ak = ${air} * ascMuteAt(A.xz) * ${f(AIR.con)}; let am0 = mix(lo, hi, 0.45); hi = mix(hi, am0, ak); lo = mix(lo, am0, ak); shade *= 1.0 - 0.5 * ak;
    if (!larch) { let fk = ${air} * ascMuteAt(A.xz) * ${f(AIR.fir)}; hi = ascFade(hi, fk); lo = ascFade(lo, fk); am = ascFade(am, fk); } }`,
      )
  );
}

//
function ground(c, xz) {
  const T = TONE.ground,
    o = [1, T.g, T.b],
    s = lum(c) / lum(o);
  return `mix(${v3(c)}, ${v3(c.map((v, i) => v + (o[i] * s - v) * K1))}, ascMuteAt(${xz}))`;
}
// Larch litter and painted canopy in the land shader: dress/ground.js, range/gpu.js (in its mirrored frame),
//
const RANGE = 'p.xz * vec2f(-1.25, 1.25)';
const LAND = [
  ['0.085, 0.066, 0.038', 'p.xz'],
  ['0.11, 0.088, 0.045', 'p.xz'],
  ['0.12, 0.088, 0.032', RANGE],
  ['0.135, 0.098, 0.034', RANGE],
  ['0.150, 0.110, 0.050', 'p.xz'],
];
const swap = (code, list) => {
  for (const [c, xz] of list) code = code.replace(`vec3f(${c})`, ground(c.split(',').map(Number), xz));
  return code;
};
function land(code) {
  let o = swap(code, LAND);
  const sig = 'fn cfAlbedo(c: vec3f, m: vec4f, n1: f32, n2: f32, n3: f32) -> vec3f {',
    call = 'cfAlbedo(alb, cm, cn1.z * 2.5, cn2.z * 2.5, cn2.w * 2.5 + cn1.w)';
  if (o.includes(sig) && o.includes(call))
    o = swap(
      o.replace(sig, sig.replace('n3: f32)', 'n3: f32, axz: vec2f)')).replace(call, call.slice(0, -1) + ', p.xz)'),
      [['0.115, 0.086, 0.045', 'axz']],
    );
  return o === code ? code : o + '\n' + MUTE_AT + '\n';
}
//
function floor(code) {
  const o = swap(code, [['1.3, 1.08, 0.8', 'p.xz']]);
  return o === code ? code : o + '\n' + MUTE_AT + '\n';
}

const BY = { 'trees-grove': grove, 'stands-far': far, 'corefloor-ground': floor, land };
//
export function ascMuteCtx(ctx) {
  if (!ON || !ctx?.addDrawable) return ctx;
  const add = (desc) => {
    const fn = desc && typeof desc.code === 'string' && Object.hasOwn(BY, desc.label) ? BY[desc.label] : null;
    return ctx.addDrawable(fn ? { ...desc, code: fn(desc.code) } : desc);
  };
  return new Proxy(ctx, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) });
}
