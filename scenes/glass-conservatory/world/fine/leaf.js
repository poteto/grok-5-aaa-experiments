import { veinWgsl, UNIT, SPAN, TEXEL, LEVELS, STRIPS, GUARD } from './leaf-veins.js';
import { sheet, hold } from './leaf-stream.js';

const f = (v) => (+v).toFixed(5);
const S = UNIT,
  TILE = SPAN[1] * UNIT,
  ROWS = SPAN[1];
const wid = (n) => (STRIPS[n][1] - 2 * GUARD) * UNIT;
const CON = 1.2,
  REL = 0.9,
  GAIN = 0.0,
  GLOSS = 1.0,
  TRANS = 1.2,
  FAR = 0.08;
const strip = (n) => `vec2f(${f((STRIPS[n][0] + GUARD) * UNIT)}, ${f(wid(n))})`;

const FARHELP = /* wgsl */ `
var<private> lfD: vec4f;
var<private> lfA: vec4f;
var<private> lfR: vec2f;
var<private> lfK3: vec3f;
var<private> lfHue: f32;
fn lfOn() -> f32 { return ftG(0).x * max(1.0 + ftK(31), 0.0); }
fn lfH(r: f32) -> vec4f { return fract(r * vec4f(61.7, 27.13, 97.3, 41.9) + vec4f(0.17, 0.59, 0.83, 0.41)) - 0.5; }

fn lfLine(d: f32, w: f32, fw: f32) -> f32 {
  let ww = max(w, fw * 0.75);
  return saturate((ww - d) / (fw + w * 0.4) + 0.5) * mix(w / ww, 1.0, mix(0.6, 0.3, saturate(fw / w - 1.5)));
}
fn lfTri(x: f32) -> f32 { return abs(fract(x) - 0.5) * 4.0 - 1.0; }
fn lfSm(x: f32) -> f32 { let c = clamp(x, -1.0, 1.0); return c * (1.5 - 0.5 * c * c); }

fn lfPx(p: vec3f) -> f32 { return length(p - F.camPos.xyz) / (540.0 * abs(F.proj[1][1])); }
// Slow field about a metre and a half across, so that neighbouring plants differ.
fn lfPlant(p: vec3f) -> f32 {
  let a = lfTri(dot(p, vec3f(0.61, 0.37, -0.52)));
  let b = lfTri(dot(p, vec3f(-0.33, 0.47, 0.58)) + a * 0.3);
  return lfSm((a + b) * 1.1);
}
fn lfSoft(t: f32) -> f32 { let x = t / 2.6; return t / sqrt(1.0 + x * x); }

var<private> lfE2: f32;
var<private> lfUp: f32;
var<private> lfS: f32;
var<private> lfKeep: f32;
fn lfNear(p: vec3f) {
  let px = lfPx(p); lfE2 = mix(0.5, 1.0, smoothstep(0.0003, 0.0008, px));
  lfUp = 0.22 * (1.0 - smoothstep(0.0004, 0.0009, px)); lfS = 1.0 - smoothstep(0.003, 0.008, px);
}

fn lfCalm(s: f32) -> f32 { return mix(0.4, 1.0, s); }
fn lfPut(t: f32, h: f32, v: f32, y: f32, b: f32, w: f32, m: f32) {
  lfD = vec4f(t * 1.5 * lfE2, h * 1.8 * lfE2, v * 1.6 * lfE2, 1.0);
  lfA = vec4f(saturate(vec2f(y, b)) * lfE2, max(w, 0.0) * 1.5 * lfE2, saturate(m * 1.8) * lfE2);
}

fn lfTilt(o: vec3f) { lfR = vec2f(dot(o, F.sunDir.xyz), dot(o, vec3f(0.35, 0.9, 0.25)) * 0.75) * 3.74 * lfE2; }
fn lfBend(n: vec3f, wx: vec3f, wy: vec3f, ux: vec2f, uy: vec2f, g: vec2f) {
  let c2 = cross(wy, n); let c1 = cross(n, wx); let sg = select(1.0, -1.0, dot(wx, c2) < 0.0);
  let t1 = (c2 * ux.x + c1 * uy.x) * sg; let t2 = (c2 * ux.y + c1 * uy.y) * sg;
  lfTilt(-(t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * g.x) + t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * g.y)));
}
var<private> lfFern: f32;
fn lfHold(c: vec3f) { lfKeep = max(mix(0.15, 0.7, saturate(1.3 - luma(c) * 40.0)), lfFern); }
fn lfMul(r: f32, vk: f32) -> vec3f {
  var t0 = lfSoft(lfD.x + clamp(r, -1.5, 1.5));
  t0 = select(t0 * (1.0 - lfKeep), t0 * mix(0.9, 0.5, lfFern), t0 > 0.0) - 0.08 * saturate(lfOn()) * lfCalm(lfS) * (1.0 - lfFern);
  let t = t0 + (ftK(26) + lfUp) * saturate(lfOn());
  let h = lfSm((lfD.y + lfD.x * 0.225 * (1.0 - lfHue)) * 0.8) * 1.3;
  let v = lfD.z * select(min(vk, 1.0) * (1.0 - 0.6 * lfKeep), vk, lfD.z > 0.0);
  let hc = select(h * 0.75, h, h > 0.0);
  let vb = 0.15 + 0.21 * saturate(lfFern * 1.6);
  let vc = select(vec3f(1.7, 1.5, 1.25), vec3f(1.7, 1.5, 1.25) + vb * vec3f(0.1, 0.07, -1.0), v > 0.0);
  return exp2(t + hc * vec3f(0.28, -0.06, -0.26)) * max(1.0 + v * vc, vec3f(0.35));
}

fn lfAge(c: vec3f, c0: vec3f) -> vec3f {
  let l = luma(c0);
  return mix(mix(c, l * vec3f(1.95, 1.5, 0.35), lfA.x * 0.8), l * vec3f(1.25, 0.62, 0.28), lfA.y * 0.9);
}

fn lfDim(c: vec3f) -> f32 { return clamp(sqrt(0.04 / max(luma(c), 1e-5)), 0.6, 1.8); }
fn lfSun(c: vec3f, n: vec3f) -> vec3f {
  let back = saturate(0.3 - dot(n, F.sunDir.xyz) * 2.5);
  return lfAge(c * lfMul(lfR.x * (1.0 - 0.6 * back), mix(1.0, 0.6, back) * lfDim(c)), c);
}
fn lfSky(c: vec3f) -> vec3f { lfK3 = lfMul(lfR.y, lfDim(c)); return lfAge(c * lfK3, c); }

fn lfGloss(sp: vec3f, c: vec3f) -> vec3f {
  let l = luma(c);
  let fernK = 1.4 * saturate(lfFern * 1.6);
  let tint = mix(vec3f(0.97, 1.0, 1.04), vec3f(1.04, 1.07, 0.55), 0.55 + 0.5 * fernK);
  let grey = smoothstep(0.2, 0.55, c.b / max(c.g, 1e-6)) * 0.4 * (1.0 + 0.6 * fernK);
  let a = lfA.z * mix(2.0, 1.2, lfFern) * mix(1.0, lfDim(c), 0.8 - 0.3 * fernK) * 1.1 * (1.0 - grey);
  let w = mix(vec3f(l), c, 0.55 + 0.15 * fernK) * tint * (a / sqrt(1.0 + a * a / 16.0));
  let k = 0.6 * (lfK3.g - 1.0);
  let base = sp * (1.0 + min(k, 0.0)) * (1.0 - lfA.w * 0.5);
  let more = mix(base, luma(base) * tint, 0.5) * (max(k, 0.0) + lfA.z * (1.0 + k)) * 0.8 * (1.0 - grey);
  return base + more + w;
}
`;

const WIDE = (SP, G, OCC, LIMB) => /* wgsl */ `
let lwk = lfOn() * live * (1.0 - worn2) * mix(0.5, 1.0, green) * select(1.0, 0.0, mk > 0.5);
if (lwk > 0.0) {
  let lh = lfH(rnd); let lj = lfH(rnd * 1.37 + 0.21);
  let px = lfPx(si.wp); lfNear(si.wp);
  let det = ux.x * uy.y - uy.x * ux.y;
  let idt = select(0.0, 1.0 / det, abs(det) > 1e-14);
  let du = (wx * uy.y - wy * ux.y) * idt; let dv = (wy * ux.x - wx * uy.x) * idt;
  let len = min(length(dv), 3.0) / px; let wid = min(length(du), 3.0) / px;
  let big1 = smoothstep(12.0, 38.0, len * 1.8) * smoothstep(3.5, 9.0, wid * 1.8) * plain;
  let o3 = du * (0.5 - si.uv.x) + dv * (0.4 - si.uv.y);
  let mid3 = wp + o3 * min(1.0, 0.4 / max(length(o3), 1e-4)) * plain;
  let pl = lfSm(lfPlant(mid3) * 0.9 + P.x * 1.2 + P.z * 0.6);
  lfS = smoothstep(30.0, 80.0, len * 1.8) * smoothstep(8.0, 22.0, wid * 1.8) * plain;
  let kk = lwk;
  let face = select(1.0, -1.0, under);
  var limb = vec3f(0.0);${LIMB}
  let echo = ((spread * 0.85 + spray * 0.55 + grad * 0.7 * plain) * 0.8 + fresh * 0.3 - dA * 0.7 + form * 0.6) * 1.3
  + clamp(log2(luma(alb) / 0.06), -1.0, 1.0) * 0.6 + clamp((si.col.a - 0.86) * 5.0${OCC}, -1.0, 1.0) * 0.1;
  var t = pl * 0.4 + echo - 0.8${G} + select(0.0, 0.7, figL);
  var hue = pl * 0.6;
  var v = 0.0; var y = 0.0; var br = 0.0; var wax = 0.0; var matte = 0.0; var g = vec2f(0.0);
  ${SP}
  let kc = kk * lfCalm(lfS);
  lfPut(t * kc, hue * kc * green, v * kc, y * saturate(kc) * green, br * saturate(kc) * green, wax * kc * select(1.0, 0.6, under), matte * kc);
  lfBend(si.n, wx, wy, ux, uy, g * kc * face);
}
`;
const HELP = /* wgsl */ `
var<private> lfE: f32;
var<private> lfC: vec3f;
var<private> lfG: vec2f;
var<private> lfVR: vec2f;

fn lfReach() -> f32 { let Q = ftQ(); return Q.z * (1.0 + Q.y); }

fn lfRead(st: vec2f, a: f32, ph: f32, dx: vec2f, dy: vec2f) {
  let sc = vec2f(st.y, ${f(S)});
  let fp = ftFoot(dx * sc, dy * sc);
  let far = ${f(FAR * S)} * max(1.0 + ftK(30), 0.1) * lfReach();
  lfE = 0.0;
  if (fp >= far || ftG(0).x <= 0.0) { return; }
  let p = vec2f(st.x + saturate(a) * st.y, min(fract(ph / ${ROWS}.0), 0.9999) * ${f(TILE)});
  let D = ftSample(FT_leafVeins, p, min(fp, ${f(TEXEL * 2 ** (LEVELS - 1) * 0.99)}));
  lfE = D.k * (1.0 - smoothstep(far * 0.6, far, fp));
  let ik = 1.0 / max(D.k, 0.05); let gk = max(1.0 + ftK(27), 0.0);
  lfC = (D.color - 1.0) * ik * max(vec3f(${f(CON)} * (1.0 + ftK(24)), ${f(TRANS)} * (1.0 + ftK(28)), ${f(GLOSS)} * gk), vec3f(0.0)) + vec3f(vec2f(${f(GAIN)} + ftK(26)), 0.0);
  lfG = D.slope * ik * ${f(REL)} * max(1.0 + ftK(25), 0.0);
  lfVR = vec2f(saturate(D.extra * ik), D.rough * ik * gk);
}
fn lfF(k: f32) -> vec3f { return max(1.0 + lfC * k, vec3f(0.2)); }
`;

const READ = (W, T) => /* wgsl */ `
lfE = 0.0;
${W ? `let lfWho = ${W}; let lfTag = ${T};` : 'let lfWho = 0;'}
if (fw < ${f(FAR * 0.8)} * max(1.0 + ftK(30), 0.1) * lfReach() && mk < 0.5${W ? ' && lfWho < 3' : ''}) {
  let pk = folPick(mode, cls, rnd, lr0, sx);
  let ac = min(a, 1.2);
  let gx = vec2f(ux.x * 2.0 * sx, ux.y); let gy = vec2f(uy.x * 2.0 * sx, uy.y);
  var st = ${strip('strap')}; var ph = q.y * 8.0 + pk.z * 8.0; var m = vec2f(1.0, 8.0); var sh = 0.0;
  if (mode == 1) {
    var n = select(9.0, 18.0, fern); var cv = vec3f(2.2, 0.8, pk.z * 16.0);
    ${W ? 'if (lfWho == 2) { n = select(8.0, 6.0, lfTag == 3902); cv = vec3f(2.2, 0.6, lr0 * 5.0); }' : ''}
    sh = (cv.x + 2.0 * cv.y * ac) / n; m.y = n;
    st = select(${strip('net')}, ${strip('fern')}, fern);
    ph = q.y * n - ac * cv.x - ac * ac * cv.y + cv.z;
  } else if (mode == 2) { st = ${strip('fern')}; m.y = 30.0; sh = 0.2; ph = q.y * 30.0 - a * 4.0 - a * a * 2.0 + pk.z * 8.0; }
  lfRead(st, a, ph, vec2f(gx.x, gx.y - sh * gx.x) * m, vec2f(gy.x, gy.y - sh * gy.x) * m);
  if (lfE > 0.0) {
    lfE *= smoothstep(0.0, 0.08, q.y) * (1.0 - 0.5 * smoothstep(0.85, 1.0, q.y));
    let v = lfVR.x;
    let nv = select(select(0.07 + 0.8 * v, 0.06 + 0.9 * v, fern), 0.12 + 0.8 * v, mode == 0);
    folV = mix(folV, vec4f(0.5 + (folV.xy - 0.5) * 0.3, nv, mix(0.5, folV.w, 0.6)), select(lfE, 0.0, mode == 2));
    let det = ux.x * uy.y - uy.x * ux.y;
    if (mode == 1 && !fern && abs(det) > 1e-14) {
      let du = (wx * uy.y - wy * ux.y) / det * 0.5 * sx; let dv = (wy * ux.x - wx * uy.x) / det;
      let X = du + dv * sh;
      lfE *= mix(1.0, 0.35, smoothstep(10.0, 24.0, dot(X, X) / max(length(cross(X, dv / m.y)), 1e-12))) * select(1.0, 0.6, lfWho == 2);
    }
    lfG = vec2f(sx * (lfG.x - lfG.y * sh * m.y * ${f(S)} / st.y), lfG.y) * lfE * select(1.0, 0.6, mode != 1 || fern);
  }
}
`;

const BUMP = `if (lfE > 0.0) { gq += lfG; }`;

const TINT = /* wgsl */ `
if (lfE > 0.0) {
  let k = lfE * live * (1.0 - 0.7 * worn2) * mix(0.5, 1.0, green);
  let c = lfF(k);
  alb *= c.x; T *= c.y; folSpec.x *= c.z; even *= mix(1.0, c.z, 0.6); sky *= c.z;
  s2 = max(s2 * (1.0 + lfVR.y * 6.0 * k), 0.01);
}
`;

const PINNA = /* wgsl */ `
fn lfPinna(p: vec2f, fw: f32, seed: f32, V: vec4f) -> vec4f {
  let a = abs(p.x); let sx = select(-1.0, 1.0, p.x >= 0.0);
  let m = vec2f(2.0, 5.0) / 0.9 * ${f(0.8)};
  lfRead(${strip('fern')}, a, p.y * 5.0 - a * 1.1 - a * a * 0.5 + fract(seed * 0.731) * 8.0 + sx * 0.37, folF.dx * m, folF.dy * m);
  lfE *= saturate(1.0 + ftK(29));
  if (lfE <= 0.0) { return V; }
  let rw = mix(0.13, 0.04, p.y);
  let rib = (1.0 - smoothstep(rw * 0.5, rw + fw, a)) * (1.0 - smoothstep(0.75, 1.0, p.y)) * saturate(rw * 2.5 / (fw + rw));
  let g = lfG * 2.0;
  let o = vec4f(max(rib, lfVR.x * 0.8 * (1.0 - smoothstep(0.8, 1.0, p.y))), saturate(0.5 + lfC.z * 1.5), -(sx * (g.x - g.y * 0.3)) + sx * a * 0.5, -g.y);
  return mix(V, o, lfE);
}
`;
const PINNA_TINT = `if (lfE > 0.0) { let lc = lfF(lfE * 1.5); let lvv = (lfVR.x - 0.12) * lfE; alb *= lc.x * (1.0 + vec3f(0.35, 0.3, 0.2) * lvv); T *= lc.y * (1.0 + 0.5 * lvv); folSpec.x *= lc.z; }
{ let lk = lfOn() * live * lfE2 * lfCalm(lfS); if (lk > 0.0 && lfD.w > 0.0) {
  let pa = abs(p.x); let py = saturate(p.y); let see = saturate(1.6 - fw * 3.0);
  let rib = (lfLine(pa, 0.16 - 0.1 * py, fw) - 0.12) * see;
  lfD.x += ((py - 0.5) * 0.9 + (0.3 - pa * pa) * 0.6 * see) * lk * 1.5;
  lfD.z += rib * 0.7 * lk * 1.6;
  lfA.z *= 0.5 + (1.0 - pa);
  lfTilt(-(folF.T * p.x * 0.3 + folF.B * (py - 0.5) * 0.3) * lk * see * select(-1.0, 1.0, si.front));
} }`;

const PALM = `{ let lk = lfOn() * (1.0 - dead) * live;
if (lk > 0.0) {
  lfNear(si.wp);
  let lh = lfH(ls * 3.1 + fs); let fh = lfH(fs * 1.7 + 0.3);
  let fr = lfSm(fh.x * 1.7 - age * 1.5);
  let pl = lfPlant(si.wp + shadowRest);
  lfS = (1.0 - smoothstep(0.08, 0.3, fu)) * (1.0 - grouped);
  let see = near * (1.0 - grouped) * lfS; let ck = lk * lfCalm(max(lfS, 0.3 * (1.0 - smoothstep(0.004, 0.01, lfPx(si.wp)))));
  let r = (lfLine(ax, (0.14 - 0.08 * q.y) * 1.35, fu) - 0.1) * see;
  let aged = smoothstep(0.38, 0.4, fh.w + age * 0.3);
  let e = q.y + lh.y * 0.12 + fh.z * 0.2;
  let t = fr * 0.7 + pl * 0.3 + lh.x * 0.4 * lfS + along * 1.4 + (0.3 - ax * ax) * 0.7 * see - 0.2 - 0.45;
  let waxy = smoothstep(0.05, 0.15, fh.y + lh.w * 0.4 + 0.018) * (1.0 - aged);
  lfPut(t * ck, (fr * 0.6 + pl * 0.4 + along * 0.6) * ck, r * 0.8 * lk, smoothstep(0.55, 0.85, e) * aged * saturate(ck), smoothstep(0.88, 0.95, e) * aged * saturate(ck),
    waxy * seg * (1.0 - ax * ax) * ck * select(1.0, 0.6, under), (1.0 - waxy) * 0.5 * ck);
  lfTilt(-(F.T * -hs * 0.4 + F.B * along * 0.4) * see * lk * select(1.0, -1.0, under));
} }`;

const PAD = `{ let lk = lfOn();
if (lk > 0.0) {
  lfNear(si.wp);
  let lh = lfH(rnd); let lj = lfH(rnd * 1.91 + 0.4);
  let n2 = floor(nv * 0.6);
  let q2 = (ang / TAU + 0.5) * n2 + rnd * 3.0 + side * r * r * 0.25 + nz * 0.12;
  let pitch = TAU * max(r, 0.08) / n2;
  let f2 = fract(q2) - 0.5;
  let fork = 0.22 * smoothstep(0.5, 0.95, r);
  let d2 = abs(abs(f2) - fork) * pitch;
  let vw2 = mix(0.024, 0.011, r) * 1.2;
  let sk = saturate(2.2 - fs / pitch * 6.0) * smoothstep(0.05, 0.3, r) * smoothstep(0.04, 0.2, edge);
  let v = (lfLine(d2, vw2, fs) * (1.0 - 0.4 * r) - 0.12) * sk * 0.5;
  let rwid = max(0.12, fs * 2.5);
  let turn = smoothstep(rwid * 1.6, rwid * 0.4, edge);
  let lip = 1.0 - smoothstep(0.0, max(0.035, fs), edge);
  let dish = smoothstep(rwid * 2.8, rwid * 1.5, edge) * (1.0 - turn);
  let run = dot(p, lh.zw * 2.0);
  let fr = lfSm(lh.x * 2.0 + tone * 0.5);
  let aged = smoothstep(0.4, 0.42, lj.x + 0.06);
  let e = r + run * 0.5 + (A.g - 0.5) * 0.6 - v * 0.2;
  let t = fr * 0.7 + run * 0.4 + (turn * 0.7 - dish * 0.4 - lip * 1.1 - 0.02) + 0.12;
  let waxy = smoothstep(-0.05, 0.05, lh.w + 0.018) * (1.0 - aged);
  let spotw = saturate(1.0 - length((p - lj.zw * 0.7) * vec2f(1.6, 2.4)));
  lfPut(t * lk, (fr * 0.7 + run * 0.4) * lk, v * lk, smoothstep(0.85, 1.2, e) * aged * 0.8 * saturate(lk), smoothstep(1.25, 1.35, e) * aged * saturate(lk),
    waxy * spotw * spotw * 1.0 * (1.0 - saturate(v) * 0.8) * (1.0 - occ) * lk, (1.0 - waxy) * 0.6 * lk);
  let tang = vec2f(rad.y, -rad.x);
  lfBend(si.n, wx, wy, ux, uy, (rad * turn * 0.8 + tang * cos(f2 * TAU + 1.57) * 0.2 * sk) * lk);
} }`;

const BLOOM = `{ let lk = lfOn() * green;
if (lk > 0.0) {
  lfNear(si.wp);
  let lh = lfH(rnd); let lj = lfH(rnd * 1.37 + 0.21); let la = saturate(abs(qx)); let ly = saturate(q.y);
  let lf = (abs(ux.x) + abs(uy.x)) * 17.0; let lv = (abs(ux.y) + abs(uy.y)) * 8.5;
  let bk = smoothstep(14.0, 40.0, 1.8 / max(lv, 1e-4));
  lfS = smoothstep(30.0, 80.0, 1.8 / max(lv, 1e-4)); let ck = lk * lfCalm(lfS);
  let pl = lfPlant(si.wp + shadowRest);
  let ph = ly * 7.0 - la * 1.8 - la * la * 0.6 + rnd * 5.0; let pf = lv * 7.0 + lf * 2.0;
  let sk = saturate(2.0 - pf * 5.0) * bk * saturate(la * 6.0 - 0.3) * saturate(5.0 - la * 5.0);
  let cell = fract(ph);
  let rib = lfLine(la, (0.08 - 0.06 * ly) * 1.35, lf) * bk;
  let sec = lfLine(min(cell, 1.0 - cell), (0.12 - 0.06 * la) * 1.35, pf) * sk;
  let aged = smoothstep(0.36, 0.38, lj.x + 0.06);
  let waxy = smoothstep(0.0, 0.08, lh.w + 0.018) * (1.0 - aged);
  let e = max(la * 0.9, ly * 1.08) + lj.z * 0.25;
  let t = pl * 0.4 + (lh.x * 1.3 + (ly - 0.5) * 0.7 + (0.3 - la * la) * 0.9) * mix(0.35, 1.0, bk) + (0.5 - th) * 0.5 - 0.4;
  let wy0 = (ly - 0.45) * 2.6; let wx0 = (la - 0.4) * 3.2; let pw = saturate(1.0 - wy0 * wy0 - wx0 * wx0);
  lfPut(t * ck, (pl * 0.6 + (ly - 0.5) * 0.6 * bk) * ck, (max(rib * 1.2, sec * 0.8) - 0.07 * bk - 0.1 * sk) * ck, smoothstep(0.6, 0.95, e) * aged * bk * saturate(ck), smoothstep(0.95, 1.03, e) * aged * bk * saturate(ck),
    waxy * pw * pw * 1.6 * (1.0 - 0.8 * max(rib, sec)) * bk * ck * select(1.0, 0.6, under), (1.0 - waxy) * 0.7 * bk * ck);
  lfBend(si.n, wx, wy, ux, uy, (vec2f(qx * 0.6, (ly - 0.5) * 0.5) + vec2f(-sign(qx) * 0.3, 1.0) * cos(cell * 3.14159) * 0.35 * sk) * bk * ck * select(1.0, -1.0, under));
} }`;

const LIT =
  'if (lfD.w > 0.0) { let l0 = col + am.ind; lfHold(l0); am.ind = lfSky(am.ind); col = lfSun(col, si.n); am.sp = lfGloss(am.sp, l0); am.alb = vec4f(min(am.alb.rgb * sqrt(lfK3), vec3f(1.0)), am.alb.a);';
const LIT2 =
  'var lfs = am.sp; if (lfD.w > 0.0) { let l0 = c + am.ind; lfHold(l0); let li2 = lfSky(am.ind); lfs = lfGloss(am.sp, l0); c = lfSun(c, si.n) + li2 + lfs; gInd = (li2 + lfs * 0.5) * T_.a.w; } else { c += am.ind + am.sp; }';

const SPRAY_AT =
  'lfSpray = vec2f((cRand(si_ * 13u + 71u) - 0.5) * 1.4 + (b0.along - 0.6) * 1.2 + (b.tone - 0.5) * 0.8 + g2 * 0.6, clamp((max(A.z, A.w) - 0.5) * 2.0, -1.0, 1.0));';

const BLADE = `
  let aged = smoothstep(0.38, 0.4, lj.x + clamp(ex.y - 0.4, -0.3, 0.3) * 0.4 - pl * 0.04 + 0.06);
let waxy = smoothstep(0.0, 0.08, lh.w + 0.018) * (1.0 - aged);
let bk = big1;
let sk0 = mix(0.35, 1.0, bk);
t += lh.x * 1.3 * sk0 + along * (0.7 + lh.y * 0.8) * sk0 * plain;
hue += (lh.y * 0.5 + along * 0.6) * bk;

let edge = smoothstep(0.65, 1.0, ac);
let hs = clamp(q.x / max(0.12, fu), -1.0, 1.0);
t += ((0.3 - ac * ac) * 0.8 - (edge - 0.15) * 0.6 + (saturate(q.y * 3.0) - 0.85) + hs * lh.z * 0.9) * sk0 * plain;
if (bk > 0.0) {
  let rw = (0.07 - 0.05 * q.y) * 1.35;
  let rk = bk * saturate(4.0 - q.y * 3.6);
  let rib = lfLine(ac, rw, fu) * rk;
  let groove = saturate(1.0 - abs(ac - rw * 2.0) / (rw * 1.4 + fu)) * rk;
  var sec = 0.0; var bay = 0.0; var sl = 0.0; var ph = vph; var pf = fv * 9.0 + fu * 2.2;
  var dir = vec2f(-sx * 0.3, 1.0);
  if (mode == 0) { ph = q.x * 3.0 + lr0 * 3.0; pf = fu * 3.0; dir = vec2f(1.0, 0.0); }
  if (mode == 2) { ph = q.y * 10.0 - a * 1.6 - a * a * 0.8 + lr0 * 5.0; }
  let sk = saturate(2.0 - pf * 5.0) * bk * saturate(ac * 6.0 - 0.3) * saturate(5.0 - ac * 5.0) * select(1.0, 0.6, mode == 0);
  if (sk > 0.0) {
    let odd = saturate(2.0 - pf * 10.0);
    let t2 = fract(ph * 0.5); let d2 = min(t2, 1.0 - t2) * 2.0;
    let sw = (0.11 - 0.06 * ac) * 1.35;
    sec = max(lfLine(d2, sw * (1.4 - 0.4 * odd), pf), lfLine(1.0 - d2, sw, pf) * odd) * sk * (1.0 - 0.4 * ac);
    let cell = fract(ph);
    bay = (0.5 - abs(cell - 0.5) * 2.0) * sk * odd;
    sl = cos(cell * 3.14159) * sk * odd;
  }
  v = max(rib * 1.2, sec * 0.8) - (0.07 * rk + 0.1 * sk);
  t -= (groove - 0.08 * rk) * 0.4;
  t += bay * 0.35;
  g = (vec2f((hs * 0.3 + q.x * 0.4) * (0.7 + lh.z), along * 0.6 * (0.6 + lh.y)) + dir * sl * 0.35) * bk;
  let wy0 = (q.y - (0.45 + lh.y * 0.3)) * 2.3; let wx0 = (ac - 0.42) * 2.8;
  let patchw = saturate(1.0 - wy0 * wy0 - wx0 * wx0) * mix(0.45, 1.0, step(0.0, q.x * lj.y));
  wax = waxy * patchw * (0.4 + 0.6 * patchw) * 1.5 * (1.0 - 0.85 * saturate(max(rib, sec))) * (1.0 + bay) * bk;
  matte = (1.0 - waxy) * 0.75 * bk;
  t -= waxy * 0.1 * bk;
  if (aged > 0.0) {
    let side = smoothstep(-0.6, 0.6, q.x * sign(lj.y));
    let e = max(ac * mix(0.8, 1.0, side), q.y * 1.08 + ac * 0.15) + nz * 0.06 + bay * 0.12 + lj.z * 0.3 + 0.06 - saturate(v) * 0.15;
    y = smoothstep(0.6, 0.95, e) * aged * bk;
    br = smoothstep(0.95, 1.03 + fu, e) * aged * bk * step(-0.25, lj.w);
  }
}
`;
const FRONDS = `
  let fh = lfH(fract(select(floor(ex.y * 200.0 + 0.5) * 0.0137, limb.x * 0.6180339, limb.z > 0.0)) + pr * 3.1);
let fr = lfSm((clamp((0.25 - ex.y) * 8.0, -1.0, 1.0) * 0.5 + fh.x * 1.8) * 1.3);
let fk = 1.0 * plain;
lfS = smoothstep(25.0, 70.0, len * 1.8) * smoothstep(3.0, 9.0, wid * 1.8) * plain;
let faged = smoothstep(0.42, 0.44, fh.w + clamp(ex.y - 0.25, -0.2, 0.2) * 0.5);

let out1 = (limb.y - 0.62) * 1.6 * limb.z * 1.5;
t += (fr * 0.9 + (along * 1.6 + out1 * 1.4) + ((0.3 - ac * ac) * 1.3 + (saturate(q.y * 3.0) - 0.85)) + lh.x * 0.5 * lfS) * fk + 0.05;
hue = (hue + fr * 0.3 + along * 0.3 + out1 * 0.3) * 0.6 * fk; lfHue = 0.8; lfFern = 0.65;
let rk = saturate(1.8 - fu * 4.0) * fk;
let rib = lfLine(ac, (0.12 - 0.08 * q.y) * 1.35, fu) * rk;
v = (rib - 0.1 * rk) * 0.9;
g = vec2f(clamp(q.x * 3.0, -1.0, 1.0) * 0.4, along * 0.6) * fk;
let waxy = smoothstep(0.05, 0.15, fh.y + 0.018) * (1.0 - faged);
wax = waxy * saturate(1.0 - abs(q.y - 0.5) * 2.4) * (1.0 - ac * ac) * fk * 0.6;
matte = (1.0 - waxy) * 0.5 * fk;
let e = select(q.y, q.y * 0.55 + limb.y * 0.6, limb.z > 0.0) + fh.z * 0.2 + lh.z * 0.1;
y = smoothstep(0.72, 0.98, e) * faged * fk * 0.6;
br = smoothstep(0.97, 1.05, e) * faged * fk * 0.8;
`;
const SPRAYS = `
  let fr = lfSm(lfSpray.x + pl * 0.4);
  lfS = max(lfS, 0.4 * (1.0 - smoothstep(0.002, 0.006, px)));
  t += (fr * 0.8 + lfSpray.y * 0.3);
  hue += fr * 0.7;
`;

const VINE = `{ let lk = lfOn() * green * near * lfE2 * lfCalm(lfS); if (lk > 0.0 && lfD.w > 0.0) {
  let v = saturate(A.z * 2.2);
  lfD.z += (v - 0.12) * lk * 1.6;
  lfD.x += (body * 0.5 - (rim - 0.3) * 0.6) * lk * 1.5;
  lfA.z *= (1.0 - v) * (0.6 + 0.8 * saturate(body + 0.5));
  lfA.x *= 1.0 - 0.5 * v;
} }`;

export default {
  name: 'leaf',
  marker: 's = materialSurface(si);',
  gens: [{ name: 'leafVeins', wgsl: veinWgsl, slope: 1.5, cav: 0, base: [0.06, 0.1, 0.03] }],
  charts: [sheet('leafVeins', 'leafVeins', TEXEL, LEVELS, SPAN[0] * UNIT, SPAN[1] * UNIT, { budget: 180 })],
  patch(code, H) {
    let c = code,
      help = '';
    const G = 'gInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);';
    if (code.includes('bkAmb') && code.includes('s.transFwd = 0.22;') && code.includes('let qx = q.x * 2.0 - 1.0;')) {
      c = H.before(H.after(c, 's.transFwd = 0.22;', BLOOM), G, LIT + ' }');
      help = FARHELP;
    }
    const A0 = /folV = folSample\(folPick\(mode, cls, rnd, lr0, sx\), a, q\.y, sx, ux, uy\);\s*\}/;
    if (!A0.test(code)) return help ? c + help : code;
    const n0 = H.miss.length;
    const pinna = code.includes('fn folAtxFernKVeins(');
    const who = /var<private>\s+folAtWho/.test(code);
    const pre = code.includes('hrP_folAtWho') ? 'hrP_' : '';
    const spray = code.includes('c += am.ind + am.sp;') && code.includes('let ageK = cRand(si_ * 7u + 3u);');
    c = H.after(c, A0, who ? READ(pre + 'folAtWho', pre + 'folTag') : READ());
    if (who) {
      c = H.sub(
        c,
        'let fd = saturate(1.2 - fv * n * 3.0) * smoothstep(0.05, 0.3, a);',
        'let fd = saturate(1.2 - fv * n * 3.0) * smoothstep(0.05, 0.3, a) * (1.0 - 0.25 * lfE);',
        true,
      );
      c = H.sub(
        c,
        'let fd = saturate(1.2 - fu * 22.5);',
        'let fd = saturate(1.2 - fu * 22.5) * (1.0 - 0.6 * lfE);',
        true,
      );
      c = H.after(c, 'let vk = saturate(vein * 1.3) * K.w * green;', VINE, true);
    }
    c = H.before(c, 'gq = select(gq, -gq, under);', BUMP);
    let kind = spray ? SPRAYS + BLADE : `if (fern) {${FRONDS}} else {${BLADE}}`;
    if (who)
      kind = `if (lfWho == 3) {${FRONDS} v = 0.0; g = vec2f(0.0); } else if (fern) {${FRONDS}} else {${BLADE} if (lfWho == 4) { v = 0.0; } }`;
    const occ = /var<private> folOccK/.test(code) ? ` + clamp(${pre}folOccK * 0.8, -1.0, 1.0)` : '';
    const limb =
      !spray && /var<private>\s+gVary/.test(code)
        ? ' if (gVary.w > 3.9 && gVary.w < 4.3) { limb = vec3f(floor(gVary.y + 0.5), saturate((gVary.w - 4.0) * 5.0), 1.0); }'
        : '';
    c = H.after(c, 'alb *= 1.0 + KC.y;', TINT + WIDE(kind, spray ? ' - 0.1' : '', occ, limb));
    help = FARHELP + HELP;
    if (spray) {
      c = H.after(c, 'let ageK = cRand(si_ * 7u + 3u);', SPRAY_AT);
      help += 'var<private> lfSpray: vec2f;\n';
    }
    if (pinna) {
      c = c.replace(
        /let V = folAtxFernKVeins\(p, asp, fw, ([^;]*)\);/g,
        'let V = lfPinna(p, fw, $1, folAtxFernKVeins(p, asp, fw, $1));',
      );
      c = c.replace(/(let near = saturate\(1\.5 - fw \* 1\.2\) \* k;)/g, `$1\nlfE *= saturate(k);\n${PINNA_TINT}`);
      help += PINNA;
    }
    c = H.after(
      c,
      'folBbotPalm_palmG = vec4f(gain - log(1.0 + occ) + form, K1.x * mix(0.7, 1.2, wx), gain, 0.0);',
      PALM,
      true,
    );
    if (code.includes('let nv = 17.0 + floor(H.x * 5.0);')) c = H.after(c, 'folN = n;', PAD, true);
    if (code.includes('c += am.ind + am.sp;')) c = H.sub(c, 'c += am.ind + am.sp;', LIT2);
    else
      c = c.replaceAll(
        G,
        LIT +
          (code.includes('botHam = am;') ? ' botHcol = col; botHam = am;' : '') +
          (code.includes('spdAm = am;') ? ' spdCol = col; spdAm = am;' : '') +
          ' }\n' +
          G,
      );
    c = H.after(c, /\bfn materialSurface\s*\([^)]*\)\s*->\s*Surface\s*\{/, 'lfE = 0.0;');
    if (H.miss.length > n0) return code;
    return c + help;
  },
  async setup({ S, pointsOf }) {
    hold(
      S,
      'leafVeins',
      pointsOf((o) => o.material?.name === 'leaf' || /^mot-figleaf/.test(o.material?.name || ''), 1.0),
      0.8,
    );
  },
};
