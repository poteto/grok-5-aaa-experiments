//
import { FLOOR_SLOPE } from './floortiles.js';

export const LOOK = {
  tussock: [0.165, 0.142, 0.09],
  green: [0.1, 0.108, 0.055],
  olive: [0.07, 0.08, 0.04],
  red: [0.135, 0.07, 0.044],
  soil: [0.12, 0.102, 0.08],
  worn: [0.15, 0.132, 0.112],
  stone: [0.21, 0.2, 0.185],
  duff: [0.08, 0.062, 0.045],
  gold: [0.15, 0.11, 0.05],
  tile: 7.0,
  relief: 1.0,
  depth: 0.12,
};
const v3 = (c) => `vec3f(${c.map((v) => v.toFixed(3)).join(', ')})`;

export const floorWGSL = (half, calm = 0) => /*wgsl*/ `
const FL0 = 11;
struct LFloor { c: vec3f, g: vec3f, lit: f32, occ: f32, veg: f32 };
fn flTap(uv: vec2f, l: i32, a: vec2f, b: vec2f) -> vec4f { return textureSampleGrad(rgDet, lSharp, uv, FL0 + l, a, b); }
fn flW(m: vec4f, m2: vec4f, jit: f32) -> vec4f {
  // layer levels: tussock, shrub, soil, litter
  return vec4f(m.x + 0.25, m.y + 0.12 + jit, m.w + 0.05 - jit, m2.x * 1.25 - 0.1);
}
fn flHeight(uv: vec2f, w: vec4f, lod: f32) -> f32 {
  var h = -9.0;
  for (var l = 0; l < 4; l++) { if (w[l] > max(max(w.x, w.y), max(w.z, w.w)) - 0.6) { h = max(h, w[l] + 0.6 * textureSampleLevel(rgDet, lSharp, uv, FL0 + l, lod).z); } }
  return h;
}
fn lFloor(p: vec3f, N0: vec3f, V: vec3f, dx: vec3f, dy: vec3f, sw0: f32, jit0: f32, jit20: f32, thin: f32, worked: f32) -> LFloor {
  let pix = sqrt(max(length(dx) * length(dy), 1e-8));
  // the sward mask carries fine rills; read its broad value
  var sw = sw0;
  if (max(abs(p.x), abs(p.z)) < ${half - 2}.0) { sw = textureSampleLevel(lMaps, rgClamp, p.xz * ${(0.5 / half).toFixed(8)} + 0.5, 3, 4.0).w; }
  let avg = mix(vec3f(0.12, 0.115, 0.075), vec3f(0.085, 0.095, 0.055), sw);
  if (pix > 1.5) { var q: LFloor; q.c = avg; q.g = vec3f(0.0); q.lit = 0.9; q.occ = 1.0; q.veg = 1.0; return q; }
  // projection chosen from the broad slope so that one bank keeps one plane
  var Nb = N0;
  if (max(abs(p.x), abs(p.z)) < ${half - 2}.0) { let nn = textureSampleLevel(lMaps, rgClamp, p.xz * ${(0.5 / half).toFixed(8)} + 0.5, 0, 4.0).xy * 2.0 - 1.00392; Nb = normalize(vec3f(nn.x, sqrt(max(1.0 - dot(nn, nn), 0.01)), nn.y)); }
  var U = vec3f(1.0, 0.0, 0.0); var W = vec3f(0.0, 0.0, 1.0);
  let slp = sqrt(max(1.0 - Nb.y * Nb.y, 0.0)) / max(Nb.y, 0.2);
  if (slp > 0.55) {
    let an = round(atan2(Nb.z, Nb.x) / 0.7853982) * 0.7853982; let dn = vec3f(cos(an), 0.0, sin(an));
    U = vec3f(dn.z, 0.0, -dn.x); W = normalize(dn - vec3f(0.0, 0.9, 0.0));
  }
  let sc = 1.0 / ${LOOK.tile.toFixed(2)};
  let pp = vec2f(dot(p, U), dot(p, W)); let pa = vec2f(dot(dx, U), dot(dx, W)); let pb = vec2f(dot(dy, U), dot(dy, W));
  let la = length(pa); let lb = length(pb); let lim = max(la, lb) / 2.0;
  let fa = pa * max(1.0, lim / max(la, 1e-6)); let fb = pb * max(1.0, lim / max(lb, 1e-6));
  var jit = jit0; var jit2 = jit20;
  if (slp > 0.55) { let J = (textureSampleGrad(rgDet, rgRep, pp / 23.0, 3, fa / 23.0, fb / 23.0) - 0.5) * 2.5; jit = J.z; jit2 = J.w; }
  let muv = p.xz * ${(0.5 / half).toFixed(8)} + 0.5 + vec2f(jit, jit2) * 0.0012;
  var m = textureSampleLevel(lMaps, rgClamp, muv, 9, 0.0); var m2 = textureSampleLevel(lMaps, rgClamp, muv, 10, 0.0);
  let e = max(abs(p.x), abs(p.z));
  if (e > ${half - 40}.0) {
    let k = smoothstep(${half - 40}.0, ${half - 5}.0, e);
    m = mix(m, vec4f(0.6 + 0.4 * jit2, 0.55 + 1.2 * (sw - 0.5) + 0.5 * jit, 0.5 + 0.8 * jit2, 0.3 + 0.4 * jit + 0.2 * worked), k);
    m2 = mix(m2, vec4f(0.0), k);
  }
  m.w += 0.35 * thin;
  var uv = pp * sc; let a = fa * sc * 0.8; let b = fb * sc * 0.8;
  let w = flW(m, m2, 0.06 * jit);
  let near = (1.0 - smoothstep(0.02, 0.06, pix))${calm ? ' * smoothstep(0.25, 0.6, dot(V, N0))' : ''};
  if (near > 0.0) {
    let lod = max(log2(pix * sc * 512.0), 0.0);
    let vt = V - N0 * dot(V, N0);
    let off = vt.xz / max(dot(V, N0), 0.4) * ${LOOK.depth.toFixed(3)} * near * sc;
    var hit = 0.0; var d0 = 0.0;
    for (var s = 0; s < 5; s++) {
      let t = f32(s) / 4.0; let hh = saturate((flHeight(uv + off * (1.0 - t), w, lod) - 0.7) / 0.9);
      let dd = (1.0 - t) - hh;
      if (dd <= 0.0) { hit = t - 0.25 * saturate(-dd / max(d0 - dd, 1e-3)) * step(0.5, f32(s)); break; }
      d0 = dd; hit = t;
    }
    uv += off * (1.0 - hit);
  }
  var T: array<vec4f, 4>; var top = -9.0; var hs = vec4f(-9.0);
  let wmax = max(max(w.x, w.y), max(w.z, w.w));
  // calm: middle distance seen from above. distant: the wide views, where clumps must stay readable
  let calm = smoothstep(0.02, 0.07, pix);
  let distant = smoothstep(0.09, 0.2, pix);
  let cs2 = 1.0 / 16.0; let cs3 = 1.0 / 34.0;
  let MEAN = vec4f(0.42, 0.39, 0.36, 0.53);
  // one shared coarse sample carries relief at the larger scale
  var Big = vec4f(0.5, 0.5, 0.33, 0.86);
  if (calm > 0.0) {
    Big = flTap(pp * cs2, 5, fa * cs2, fb * cs2);
    if (distant > 0.0) { Big = mix(Big, flTap(pp * cs3 + 0.31, 5, fa * cs3 * 0.8, fb * cs3 * 0.8), 0.75 * distant); }
  }
  let kb = mix(0.55, 1.25, distant) * calm;
  let hb = (Big.z - 0.33) * kb;
  let amp = mix(0.7, 0.45, calm);
  for (var l = 0; l < 4; l++) { if (w[l] > wmax - 0.7) {
    if (distant < 1.0) { T[l] = flTap(uv, l, a, b); } else { T[l] = vec4f(0.5, 0.5, MEAN[l], select(0.47, 0.31, l == 2)); }
    if (distant > 0.0) { T[l] = mix(T[l], vec4f(0.5, 0.5, MEAN[l], select(0.47, 0.31, l == 2)), distant); }
    hs[l] = w[l] + amp * (T[l].z - MEAN[l]) + 0.25 + select(0.0, 0.35 * hb, l < 2); top = max(top, hs[l]); } }
  let bw = mix(0.16, 0.35, calm);
  var k = max(hs - (top - bw), vec4f(0.0)); k /= max(dot(k, vec4f(1.0)), 1e-4);
  var sh = vec4f(0.85); if (distant < 1.0) { sh = flTap(uv, 4, a, b); }
  var o: LFloor; o.c = vec3f(0.0); o.g = vec3f(0.0);
  let h = dot(k, vec4f(T[0].z, T[1].z, T[2].z, T[3].z) - MEAN);
  let g2 = (k.x * (T[0].xy - 0.5) + k.y * (T[1].xy - 0.5) + k.z * (T[2].xy - 0.5) + k.w * (T[3].xy - 0.5)) * ${(2 * FLOOR_SLOPE * 0.4 * LOOK.relief).toFixed(3)};
  let gb = (Big.xy - 0.5) * ${(2 * FLOOR_SLOPE * 0.4).toFixed(3)} * kb;
  let graze = smoothstep(0.5, 0.2, dot(V, N0));
  let con = mix(1.0, 0.6, calm);
  // cover hides fine rills in the bank beneath it
  o.g = (U * (g2.x * con + gb.x) + W * (g2.y * con + gb.y)) * (1.0 - 0.5 * graze) + (N0 - Nb) * 0.85 * smoothstep(0.25, 0.6, slp) * (k.x + k.y + 0.7 * k.z);
  let rel = max(1.0 + 0.9 * con * h + 0.8 * hb, 0.5);
  // tussock
  let lush = smoothstep(0.3, 0.85, sw + 0.15 * jit2 + 0.35 * con * (0.47 - T[0].w) + 0.4 * hb + 0.25 * (m.x - 0.5));
  o.c += k.x * mix(${v3(LOOK.tussock)}, ${v3(LOOK.green)}, lush);
  // shrub
  let red = smoothstep(0.35, 0.7, m.z + 0.5 * con * (T[1].w - 0.48)) * mix(0.9, 0.6, calm);
  o.c += k.y * mix(${v3(LOOK.olive)}, ${v3(LOOK.red)}, red);
  // soil and stones
  let st = smoothstep(0.47, 0.56, T[2].w);
  let stF = mix(st, saturate((T[2].w - 0.24) * 2.0), calm);
  let earth = mix(${v3(LOOK.soil)}, ${v3(LOOK.worn)}, m2.y) * (0.9 + 0.5 * min(T[2].w, 0.45));
  o.c += k.z * mix(earth, ${v3(LOOK.stone)} * (0.75 + 0.4 * fract(T[2].w * 2.5)) * mix(1.0, 0.8, m2.y), stF);
  // litter
  o.c += k.w * mix(${v3(LOOK.duff)}, ${v3(LOOK.gold)}, m2.w * (0.4 + 0.6 * T[3].w)) * (0.75 + 0.55 * T[3].w);
  o.c *= rel * (1.0 + 0.1 * jit2); o.c = mix(o.c, avg, max(max(smoothstep(0.5, 1.5, pix) * 0.6, 0.2 * graze), 0.2 * calm));
  o.lit = clamp(mix(dot(k, sh) * 1.1, 0.95, calm) * (1.0 - 0.6 * kb * (1.0 - Big.w)) * (1.0 + 0.1 * kb), 0.35, 1.2) * (1.0 - mix(0.35, 0.5, distant) * m2.z);
  o.occ = clamp(0.9 + 0.5 * h * con + 0.6 * hb, 0.6, 1.1) * (1.0 - 0.45 * m2.z);
  o.veg = k.x + k.y;
  return o;
}
`;
