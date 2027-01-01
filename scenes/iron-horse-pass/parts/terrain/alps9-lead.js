//
//
//
import { upload } from './range/gpu.js';
import { leadTiles, TN, TSLOPE, THOR, CANOPY } from './alps9-lead-tiles.js';
import { SEAM } from '../../world/geo/forge-seam.js';

const f = (v) => (+v).toFixed(4);
export const A9 = {
  big: 360,
  mid: 120,
  relief: 1.0,
  shadow: 0.8,
  tone: 0.18,
  gain: 1.0,
  ledge: 0.7,
  stain: 0.25,
  turf: 160,
  turfK: 1.0,
  shrub: 0.5,
  scree: 90,
  can: 1.0,
  canHi: 0.9,
  canK: 0.8,
  canG: 0.85,
  cut: 1.0,
  plan: 1,
  bias: 0.5,
  calm: 0.6,
  chart: 0.5,
  apron: 0.6,
  streak: 1.15,
  streakE: 1.2,
  keep: 1.0,
  obl: 1,
  graft: 0.8,
  west: 1,
  east: 1,
  cav: 0.5,
  blur: 40,
  graze: 0.5,
  band: 0,
  scrub: 0,
  pale: 1,
  tg: 1,
  lite: 0.7,
  mass: 1.0,
  outc: 0.4,
  dbg: 0,
  r0: 480,
  r1: 600,
  bake: 0,
  soft: 0,
};
//
export const LOOKS = {
  fix: { outc: 0.3, apron: 0.3 },
  main: { bake: 1, scrub: 0.5, pale: 1.2, tg: 0.92, outc: 0.5, soft: 0.6 },
  bold: { bake: 2, scrub: 0.6, pale: 1.35, tg: 0.9, outc: 0.6, relief: 1.25, mass: 1.3, soft: 0.8 },
};
Object.assign(A9, LOOKS.fix);
const BAKE =
  A9.bake > 1
    ? {
        gains: { mGnd: 0.6, mScr: 1, mRock: 1, mCan: 0.7, det: 1, con: 1.15, layC: 1, layT: 1 },
        trees: { r0: 800, r1: 1000, share: 1, close: 1, fir: 0.4, clear: 0.8 },
      }
    : { gains: {}, trees: {} };

function seamWGSL() {
  let s = `fn a9West(p: vec2f) -> f32 {\n  var x = ${f(SEAM[0][0])};\n`;
  for (let i = 1; i < SEAM.length; i++) {
    const [a, b] = [SEAM[i - 1], SEAM[i]];
    s += `  x += ${f(b[0] - a[0])} * saturate((p.y - ${f(a[1])}) / ${f(b[1] - a[1])});\n`;
  }
  return s + '  return 1.0 - smoothstep(-20.0, 20.0, p.x - x);\n}\n';
}

export function a9WGSL(K = A9, b = 80) {
  const [v0, v1] = CANOPY.views.map(([s, e]) => Math.sin(s + e));
  return /*wgsl*/ `
@group(1) @binding(${b}) var a9T: texture_2d_array<f32>;
${seamWGSL()}
var<private> a9K: f32; var<private> a9L: f32; var<private> a9Nb: vec3f; var<private> a9Gz: f32;
struct A9F { T: vec3f, V: vec3f, uv: vec2f, a: vec2f, b: vec2f };
var<private> a9F: A9F;
var<private> a9A: vec4f; var<private> a9C: vec4f; var<private> a9M: vec4f; var<private> a9Have: f32;
fn a9Zone(p: vec3f) -> f32 {
  let r = length(p.xz); if (r < ${f(K.r0)}) { return 0.0; }
  let w = a9West(p.xz);
  return smoothstep(${f(K.r0)}, ${f(K.r1)}, mix(r, distance(p.xz, vec2f(-74.0, 30.0)), w)) * mix(${f(K.east)}, ${f(K.west)}, w);
}
fn a9Hash(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn a9N3(p: vec3f) -> f32 {
  let i = floor(p); let a = fract(p); let u = a * a * (3.0 - 2.0 * a);
  return mix(mix(mix(a9Hash(i), a9Hash(i + vec3f(1, 0, 0)), u.x), mix(a9Hash(i + vec3f(0, 1, 0)), a9Hash(i + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(a9Hash(i + vec3f(0, 0, 1)), a9Hash(i + vec3f(1, 0, 1)), u.x), mix(a9Hash(i + vec3f(0, 1, 1)), a9Hash(i + vec3f(1, 1, 1)), u.x), u.y), u.z) - 0.5;
}
fn a9Frame(p: vec3f, n: vec3f, nb: vec3f, dx: vec3f, dy: vec3f) -> A9F {
  // follow the broad form, and the face itself where the two part
  var s = normalize(mix(nb, n, 0.3 + 0.7 * smoothstep(0.95, 0.8, dot(n, nb))));
  // lean the plane part way toward the crossing, so faces seen at a slant keep legible detail
  let toE = normalize(vec3f(-p.x, 60.0 - p.y, -p.z));
  let gz = 1.0 - smoothstep(0.15, 0.6, dot(s, toE));
  s = normalize(s + toE * (${f(K.bias)} + ${f(K.graze)} * gz) * smoothstep(-0.1, 0.2, dot(s, toE)) * (1.0 - smoothstep(0.8, 0.97, s.y)));
  let j = a9N3(p / 31.0);
  let el = asin(clamp(s.y, -1.0, 1.0));
  var F: A9F; var id = 0.0;
  let E = 0.3141593; let ei = clamp(round(el / E + 0.5 * j), 0.0, 5.0);
  if (ei > 4.5) { F.T = vec3f(1.0, 0.0, 0.0); F.V = vec3f(0.0, 0.0, 1.0); id = 99.0; }
  else {
    let A = 0.5235988; let ai = round(atan2(s.z, s.x) / A + 0.6 * j);
    let an = ai * A; let e = ei * E; let dn = vec3f(cos(an), 0.0, sin(an));
    F.T = vec3f(dn.z, 0.0, -dn.x); F.V = vec3f(0.0, cos(e), 0.0) - dn * sin(e); id = ai * 7.0 + ei * 3.0;
  }
  F.uv = vec2f(dot(p, F.T), dot(p, F.V)) + vec2f(id * 37.3, id * 91.7);
  F.a = vec2f(dot(dx, F.T), dot(dx, F.V)); F.b = vec2f(dot(dy, F.T), dot(dy, F.V));
  return F;
}
fn a9Tap(l: i32, s: f32, o: vec2f) -> vec4f { return textureSampleGrad(a9T, lSharp, a9F.uv / s + o, l, a9F.a / s * 0.8, a9F.b / s * 0.8); }
fn a9Dec(t: vec4f) -> vec4f { return (t - 0.5) * vec4f(${f(2 * TSLOPE)}, ${f(2 * TSLOPE)}, 6.0, 6.0); }
fn a9G(t: vec4f) -> vec3f { return a9F.T * t.x + a9F.V * t.y; }
// Called once per pixel before cover is decided.
fn a9Begin(p: vec3f, n: vec3f, nb: vec3f, dx: vec3f, dy: vec3f) {
  a9K = a9Zone(p); a9Have = 0.0; a9L = 0.0; a9Nb = nb;
  if (a9K <= 0.0) { return; }
  a9F = a9Frame(p, n, nb, dx, dy);
  a9Gz = ${f(K.graze)} * (1.0 - smoothstep(0.15, 0.5, dot(nb, normalize(vec3f(-p.x, 60.0 - p.y, -p.z)))));
  a9A = a9Dec(a9Tap(0, ${f(K.big)}, vec2f(0.13, 0.37)));
  a9C = a9Tap(3, ${f(K.big)}, vec2f(0.13, 0.37));
  a9M = vec4f(a9N3(p / 260.0), a9N3(p / 90.0 + 17.0), a9N3(p / 700.0 + 5.0), 0.0) * 3.0;
}
fn a9Sh(n: vec3f, s: f32, o: vec2f, k: f32) -> f32 {
  let L = frame.sunDir.xyz; let nl = dot(n, L);
  if (nl < -0.1) { return 0.0; }
  let q = (i32(round(atan2(dot(L, a9F.V), dot(L, a9F.T)) / 0.7853982)) + 8) % 8; let ch = q % 4;
  let sel = vec4f(f32(ch == 0), f32(ch == 1), f32(ch == 2), f32(ch == 3));
  let hz = dot(a9Tap(select(1, 2, q > 3), s, o), sel) * ${f(THOR)};
  let rs = max(nl, 0.0) / sqrt(max(1.0 - nl * nl, 0.05));
  let rise = 0.15 + 1.3 * rs / (1.0 + 0.8 * rs);
  return smoothstep(-0.08, 0.18, hz * k - rise);
}
fn a9Rock(I: DgRockIn) -> DgRockOut {
  let o1 = vec2f(0.13, 0.37); let o2 = vec2f(0.61, 0.17);
  let brk = mix(0.55, 1.35, smoothstep(0.25, 0.75, a9C.y));
  let k = ${f(K.relief)};
  let B = a9Dec(a9Tap(0, ${f(K.mid)}, o2));
  let o3 = vec2f(0.41, 0.83); let s3 = ${f(K.big * 2.6)}; let km = ${f(K.mass)} * smoothstep(700.0, 1300.0, length(I.p.xz));
  let W = a9Dec(a9Tap(0, s3, o3)) * km;
  let g = (a9G(W) * 0.8 + a9G(a9A) * 1.1 + a9G(B) * 0.5 * brk) * k;
  let sh = 1.0 - (1.0 - a9Sh(I.n, ${f(K.big)}, o1, k)) * (1.0 - 0.8 * a9Sh(I.n, ${f(K.mid)}, o2, k * brk)) * (1.0 - 0.6 * a9Sh(I.n, s3, o3, k) * km);
  let rel = a9A.z * 0.8 + B.z * 0.6 * brk + W.z * 0.6;
  let steep = 1.0 - smoothstep(0.6, 0.85, I.n.y);
  var val = ${f(K.gain)} * (1.0 + ${f(K.tone)} * (a9A.w + 0.7 * B.w + 0.8 * W.w) + 0.12 * rel + 0.12 * a9M.x + 0.12 * a9M.z);
  val *= (1.0 - ${f(K.stain)} * a9C.z * steep) * (1.0 - 0.3 * saturate(I.cav)) * (1.0 + 0.15 * saturate(-I.cav)) * (1.0 - 0.35 * a9C.w);
  var c = I.base * max(val, 0.4) * mix(vec3f(0.97, 1.0, 1.04), vec3f(1.07, 1.0, 0.91), saturate(0.5 + 0.4 * a9M.z + 0.3 * a9M.y));
  // growth on ledges
  let led = ${f(K.ledge)} * smoothstep(0.35, 0.7, a9C.x + 0.25 * a9M.y + 0.8 * (I.n.y - 0.55)) * (1.0 - smoothstep(500.0, 800.0, I.p.y));
  c = mix(c, vec3f(0.075, 0.08, 0.045), led);
  var o: DgRockOut;
  // the height field's flutes on steep faces give way to the broader form
  let n0 = normalize(mix(I.n, I.nb, ${f(K.calm)} * steep));
  o.albedo = c; o.n = normalize(n0 - (g - n0 * dot(g, n0)));
  o.rough = 0.9;
  o.ao = clamp(1.0 - 0.35 * saturate(-rel) - 0.25 * a9C.w + 0.1 * saturate(rel), 0.45, 1.15);
  o.vis = (1.0 - ${f(K.shadow)} * sh) * (1.0 + 0.1 * km);
  a9L = ${f(K.lite)} * steep * I.w * a9K;
  if (${f(K.band)} > 0.0) { let kb = ${f(K.band)} * (1.0 - steep); o.n = normalize(o.n - vec3f(0.0, 0.5 * kb, 0.0)); o.albedo *= 1.0 + 0.25 * kb; }
  ${K.dbg ? 'let q = floor(a9F.uv / 12.0); o.albedo = I.base * (0.4 + 1.2 * fract((q.x + q.y) * 0.5) * 2.0); o.n = I.n; o.vis = 1.0;' : ''}
  return o;
}
struct A9S { c: vec3f, g: vec3f, ao: f32, vis: f32 };
fn a9Scree(cav: f32, ava: f32) -> A9S {
  let A = a9Dec(a9Tap(6, ${f(K.scree)}, vec2f(0.2, 0.7))); let B = a9Dec(a9Tap(6, ${f(K.scree * 3.3)}, vec2f(0.5, 0.1)));
  let rel = A.z * 0.7 + B.z * 0.6;
  let c = vec3f(0.155, 0.150, 0.143) * ${f(K.pale)} * max(1.0 + 0.12 * (A.w + B.w) + 0.12 * rel + 0.1 * a9M.y + 0.1 * ava, 0.5);
  return A9S(c, a9G(A) * 0.5 + a9G(B) * 0.4, clamp(1.0 + 0.2 * rel, 0.6, 1.15), clamp(1.0 + 0.15 * rel, 0.7, 1.2));
}
// Turf: clumps, colonies of dwarf shrub and loose stones, all at true proportions.
fn a9Turf(c0: vec3f, cav: f32, slope: f32, fl: f32, y: f32, fp: f32) -> A9S {
  let s = ${f(K.turf)}; let o = vec2f(0.3, 0.6);
  let A = a9Dec(a9Tap(4, s, o)); let B = a9Dec(a9Tap(4, s * 3.7, vec2f(0.7, 0.2))); let Q = a9Tap(5, s, o);
  let k = ${f(K.turfK)} * (1.0 - 0.6 * a9Gz) * (1.0 - ${f(K.soft)} * saturate(0.5 + 1.5 * cav + 0.4 * a9M.x + 1.2 * (0.8 - slope)));
  let rel = (A.z * 0.8 + B.z * 0.7) * k; let tn = (A.w * 0.7 + B.w * 0.8) * k;
  var c = c0 * ${f(K.tg)} * max(1.0 + 0.16 * rel + 0.1 * tn + 0.08 * a9M.y, 0.5);
  c *= mix(vec3f(1.06, 1.0, 0.92), vec3f(0.92, 1.03, 0.95), saturate(0.5 + 0.4 * tn));
  let res = saturate((4.0 / fp - 1.0) / 2.0) * (1.0 - 0.7 * a9Gz);
  let share = saturate(${f(K.shrub)} + 0.4 * cav + 0.25 * a9M.y + 0.3 * smoothstep(0.3, 0.8, slope) - 0.2) * (1.0 - smoothstep(600.0, 900.0, y));
  let shr = mix(share * 0.3, saturate((Q.x - 1.0 + share) * 8.0), res);
  let sc = mix(vec3f(0.048, 0.058, 0.03), vec3f(0.11, 0.075, 0.042), saturate(0.4 + 0.5 * a9M.x)) * (0.75 + 0.6 * Q.z * res + 0.3 * (1.0 - res));
  c = mix(c, sc, shr * 0.85);
  let sto = mix(0.04, saturate((Q.y - 0.75 + 0.5 * smoothstep(0.5, 1.0, slope)) * 8.0), res) * (1.0 - fl);
  c = mix(c, vec3f(0.15, 0.145, 0.138), sto * 0.8);
  ${K.dbg ? 'let q = floor(a9F.uv / 12.0); c = vec3f(0.05 + 0.15 * fract((q.x + q.y) * 0.5) * 2.0);' : ''}
  return A9S(c, (a9G(A) * 0.35 + a9G(B) * 0.3) * k, clamp(0.95 + 0.12 * rel, 0.65, 1.2), clamp(1.0 + 0.2 * rel - 0.15 * shr, 0.5, 1.35));
}
// Canopy: a stand of conifers drawn as seen from the valley floor. It is wrapped on upright cylinders around
// the crossing, one per octave of distance, so crowns stand upright and keep their proportions from every
// camera near the line. The wrap is fixed in the world.
struct A9C { c: vec3f, g: vec3f, ao: f32, vis: f32, k: f32 };
fn a9Ring(p: vec3f, dx: vec3f, dy: vec3f, band: f32, l: i32, dk: f32) -> array<vec4f, 2> {
  let R0 = 500.0 * exp2(band); let cnt = round(6.2831853 * R0 / ${f(CANOPY.S * K.can)}); let S = 6.2831853 * R0 / cnt;
  let r = length(p.xz); let t = vec2f(-p.z, p.x) / r; let sc = R0 / r;
  // v climbs with height and, a little, with depth, so gentle slopes keep some texture
  let rad = p.xz / r;
  let uv = vec2f(atan2(p.z, p.x) / 6.2831853 * cnt, (p.y + dk * (r - R0)) / S) + band * 0.31;
  let a = vec2f(dot(dx.xz, t) * sc, dx.y + dk * dot(dx.xz, rad)) / S; let b = vec2f(dot(dy.xz, t) * sc, dy.y + dk * dot(dy.xz, rad)) / S;
  return array<vec4f, 2>(textureSampleGrad(a9T, lSharp, uv, l, a, b), textureSampleGrad(a9T, lSharp, uv, 9, a, b));
}
fn a9Canopy(p: vec3f, n: vec3f, V: vec3f, dx: vec3f, dy: vec3f, dens: f32, larch: f32, fp: f32, lc: vec3f) -> A9C {
  let r = length(p.xz);
  let band = floor(log2(max(r, 500.0) / 500.0) * 2.0 + 0.5 * a9M.y) * 0.5;
  // gentle ground takes the stand seen from higher up
  let hi = a9Nb.y + 0.05 * a9M.y > ${f(K.canHi)};
  let Q = a9Ring(p, dx, dy, band, select(7, 8, hi), select(0.35, 0.75, hi)); let C = Q[0];
  let cov = 1.0 - exp(-dens * 3.4 / max(dot(V, n), 0.3));
  let res = 1.0 - smoothstep(2.5, 9.0, fp);
  let crown = mix(1.0, smoothstep(0.2, 0.6, select(Q[1].x, Q[1].y, hi) + (dens - 0.45) * 0.8), res * 0.45);
  let rad = p.xz / r; let T = vec3f(-rad.y, 0.0, rad.x); let dn = vec3f(-rad.x, 0.0, -rad.y);
  let cn = normalize(T * (C.x * 2.0 - 1.0) + vec3f(0.0, C.y * 2.0 - 1.0, 0.0) + dn * 0.6);
  let o = C.z - 0.72;
  let share = smoothstep(0.25, 0.75, larch + (C.w - 0.5) * 0.5 * res + 0.15 * a9M.x) * 0.7;
  let lit = dot(cn, frame.sunDir.xyz) - dot(normalize(dn * 0.6 + vec3f(0.0, 0.26, 0.0)), frame.sunDir.xyz);
  let kk = ${f(K.canK)} * res;
  var c = mix(vec3f(0.028, 0.042, 0.02), lc, share) * ${f(K.canG)} * 0.9 * max(1.0 + 0.12 * a9M.x + (Q[1].w - 0.5) * 0.6, 0.5);
  c *= max(1.0 + 1.6 * o * kk, 0.3);
  let g = (T * (C.x * 2.0 - 1.0)) * -0.5 * kk;
  return A9C(c, g, 0.78 * max(1.0 + 0.8 * o * kk, 0.4), 0.85 * clamp(1.0 + (1.2 * lit + 1.2 * o) * kk, 0.3, 1.8), saturate(cov * crown * 1.3));
}
`;
}

//
//
function chartWGSL(K) {
  return /*wgsl*/ `
fn a9Col(uv: vec2f, M: vec4f, R: vec4f, o: vec2f, l: f32) -> vec3f {
  let t = clamp(uv + o * M.zw, M.xy, M.xy + R.zw * M.zw);
  return textureSampleLevel(fcT, fcS, t, 0, l).xyz * vec3f(2.5, 1.5, 2.5);
}
fn a9Clean(uv: vec2f, A: vec3f, tl: f32) -> vec3f {
  let M = fcU[fcId + 3]; let R = fcU[fcId + 4]; let l = max(fcT0.z, 0.8);
  let c = a9Col(uv, M, R, vec2f(0.0), l);
  var col = c; var side = c;
  for (var i = 1; i <= 4; i++) { let d = f32(i * i) * 3.5 + 2.0; let ll = l + 0.35 * f32(i);
    col += a9Col(uv, M, R, vec2f(0.0, d), ll) + a9Col(uv, M, R, vec2f(0.0, -d), ll);
    side += a9Col(uv, M, R, vec2f(d, 0.3 * d), ll) + a9Col(uv, M, R, vec2f(-d, -0.3 * d), ll); }
  col /= 9.0; side /= 9.0;
  let dv = col - 0.5 * (col + side);
  let k = vec3f(${f(K.streakE)}, 0.8, 1.6) * ${f(K.streak)} * (1.0 - 0.5 * tl);
  var o = A - dv * k;
  let wide = a9Col(uv, M, R, vec2f(0.0), 5.0);
  o.z = wide.z + (o.z - wide.z) * (1.0 - 0.4 * saturate(${f(K.streak)}));
  return max(o, vec3f(0.05));
}
fn a9Graft(I: DgRockIn, F: DgRockOut) -> DgRockOut {
  var o = F; let k = ${f(K.graft)} * (1.0 - saturate(fcCv.y));
  let o2 = vec2f(0.61, 0.17); let B = a9Dec(a9Tap(0, ${f(K.mid * 1.4)}, o2)); let C = a9Tap(3, ${f(K.mid * 1.4)}, o2);
  let g = (a9G(B) * 0.7 + a9G(a9A) * 0.5) * k;
  let sh = a9Sh(I.n, ${f(K.mid * 1.4)}, o2, 0.8);
  o.n = normalize(F.n - (g - F.n * dot(g, F.n)));
  o.vis = F.vis * (1.0 - 0.6 * sh * k) * (1.0 + 0.15 * k);
  o.albedo = F.albedo * max(1.0 + k * (0.12 * B.w + 0.1 * B.z - 0.3 * C.w), 0.5);
  o.ao = F.ao * (1.0 - 0.2 * k * saturate(-B.z));
  return o;
}
`;
}

//
export function a9Patch(code, K = A9, b = 80) {
  const i0 = Math.max(0, code.indexOf('fn dgSurface(')),
    head = code.slice(0, i0);
  let s = code.slice(i0);
  const miss = [];
  const rep = (a, r) => {
    if (typeof a === 'string' ? !s.includes(a) : !a.test(s)) {
      miss.push(String(a).slice(0, 50));
      return;
    }
    s = s.replace(a, typeof r === 'function' ? r : () => r);
  };
  if (!s.includes('fn dgSurface(') || !s.includes('let S = rockShade(I);')) {
    console.warn('alps9: land shader changed');
    return code;
  }
  rep('let Nb = dgBroad(p.xz, N0);', 'let Nb = dgBroad(p.xz, N0);\n  a9Begin(p, N0, Nb, dx, dy);');
  //
  rep(
    'let C = dgCover(p.xz + vec2f(n2.z, n2.w) * 2.5, fw);',
    `var C = dgCover(p.xz + vec2f(n2.z, n2.w) * 2.5, fw);
  if (a9K > 0.0 && ${f(K.blur)} > 0.0) { let Cb = dgCover(p.xz, ${f(K.blur)}); let kb = a9K * smoothstep(100.0, 220.0, p.y);
    C.a = mix(C.a, vec4f(Cb.a.xy, C.a.z, mix(C.a.w, Cb.a.w, 0.5)), kb); C.c = mix(C.c, Cb.c, kb); C.b = mix(C.b, Cb.b, kb); }`,
  );
  rep(
    'let cav = C.c.z * 2.0 - 1.0;',
    `let cav = (C.c.z * 2.0 - 1.0) * (1.0 - ${f(K.cav)} * a9K * (1.0 - smoothstep(0.55, 0.9, N0.y)));`,
  );
  rep(
    'if (bare0 > 0.03 || (slope > 0.5 && hill < 0.9)) {',
    'if ((bare0 > 0.03 || (slope > 0.5 && hill < 0.9)) && a9K < 1.0) {',
  );
  //
  rep(
    '// ---- cover, cut crisply by the relief',
    `if (a9K > 0.0) { G = mix(G, a9G(a9A) * 0.6, a9K); rel = mix(rel, a9A.z * 0.8 * ${f(K.cut)}, a9K); tv = mix(tv, a9A.w * 0.3, a9K); csh = mix(csh, 0.0, a9K); }\n  // ---- cover, cut crisply by the relief`,
  );
  //
  rep(
    '// ---- surface detail at true size',
    `var a9Ap = 0.0; var a9Rk = 0.0;
  if (a9K > 0.0) {
    let bs9 = sqrt(max(1.0 - Nb.y * Nb.y, 0.0)) / max(Nb.y, 0.2);
    let sl9 = smoothstep(0.45, 1.1, mix(slope, bs9, 0.6)) * (1.0 - hill);
    let open9 = 1.0 - 0.7 * smoothstep(0.2, 0.6, C.a.w);
    let e9 = max(bare0, ${f(K.outc)} * sl9 * open9);
    let W9 = a9Dec(a9Tap(0, ${f(K.big * 2.6)}, vec2f(0.41, 0.83)));
    let v9 = e9 + (0.16 * a9A.z + 0.2 * W9.z + 0.15 * W9.w + 0.15 * a9M.y - 0.25 * a9C.x - 0.2 * cav + 0.4 * (bs9 - 0.8) * alp) * saturate(4.0 * e9 * (1.0 - e9) + 0.25) * ${f(K.cut)};
    let w9 = 0.06 + 0.3 * filt;
    bare = mix(bare, smoothstep(0.5 - w9, 0.5 + w9, v9), a9K);
    if (${f(K.band)} > 0.0 && alp > 0.0) {
      // broken rock bands stepping up the open slopes, each shedding a fan of scree
      let h9 = dot(p, normalize(vec3f(0.12, 1.0, -0.08))) + 22.0 * a9M.x + 7.0 * a9M.y + 3.0 * W9.z;
      let ph9 = h9 / 120.0; let id9 = floor(ph9); let f9 = fract(ph9);
      let on9 = smoothstep(-0.3, 0.3, a9N3(vec3f(p.x / 160.0, id9 * 7.3, p.z / 160.0)) * 3.0 + 0.6 * W9.w + 1.2 * (bs9 - 0.7));
      let th9 = 0.25 + 0.25 * fract(id9 * 0.618) + 0.08 * a9A.z;
      let top9 = 0.8 + 0.05 * a9A.z;
      let rk9 = smoothstep(top9 - th9 - 0.03, top9 - th9 + 0.03, f9) * (1.0 - smoothstep(top9 - 0.03, top9 + 0.03, f9)) * on9;
      let fan9 = smoothstep(top9 - th9 - 0.45 + 0.15 * a9M.y, top9 - th9 - 0.1, f9) * (1.0 - smoothstep(top9 - th9, top9 - th9 + 0.05, f9)) * on9;
      let kb9 = ${f(K.band)} * alp * a9K;
      bare = mix(bare, max(rk9, bare * 0.6 * smoothstep(0.9, 1.5, bs9)), kb9);
      a9Rk = kb9; a9Ap = max(a9Ap, 0.85 * fan9 * kb9);
    }
    a9Ap = max(a9Ap, ${f(K.apron)} * a9K * smoothstep(0.15, 0.45, v9) * (1.0 - smoothstep(0.45, 0.6, v9)) * (1.0 - smoothstep(0.7, 1.0, slope)) * smoothstep(0.3, 0.5, slope) * smoothstep(-0.2, 0.6, a9M.y + cav));
  }
  // ---- surface detail at true size`,
  );
  rep(
    'let rs = mix(select(rs0, 1.0, bare0 < 0.05), smoothstep(0.35, 0.65, rs0 + 0.4 * rel), 4.0 * rs0 * (1.0 - rs0));',
    'let rs = mix(mix(select(rs0, 1.0, bare0 < 0.05), smoothstep(0.35, 0.65, rs0 + 0.4 * rel), 4.0 * rs0 * (1.0 - rs0)), 1.0, a9Rk);',
  );
  rep(
    'let rock = bare * rs; let scree = bare - rock;',
    'let rock = bare * rs; bare = bare + a9Ap * (1.0 - bare) * (1.0 - grav); let scree = bare - rock;',
  );
  rep(
    'let S = rockShade(I);',
    'var S: DgRockOut; if (a9K > 0.0) { S = a9Rock(I); if (a9K < 1.0) { let S0 = rockShade(I); S = DgRockOut(mix(S0.albedo, S.albedo, a9K), normalize(mix(S0.n, S.n, a9K)), mix(S0.rough, S.rough, a9K), mix(S0.ao, S.ao, a9K), mix(S0.vis, S.vis, a9K)); } } else { S = rockShade(I); }',
  );
  rep(
    'alb += c * scree; g += G * 0.3 * scree; ao += (1.0 + 0.5 * bl) * scree; vis += (1.0 - 0.4 * csh) * clamp(1.0 + bl, 0.7, 1.2) * scree;',
    `if (a9K > 0.0) { let Q = a9Scree(cav, ava); alb += mix(c, Q.c, a9K) * scree; g += mix(G * 0.3, Q.g, a9K) * scree; ao += mix(1.0 + 0.5 * bl, Q.ao, a9K) * scree; vis += mix(clamp(1.0 + bl, 0.7, 1.2), Q.vis, a9K) * scree; } else {
    alb += c * scree; g += G * 0.3 * scree; ao += (1.0 + 0.5 * bl) * scree; vis += (1.0 - 0.4 * csh) * clamp(1.0 + bl, 0.7, 1.2) * scree; }`,
  );
  if (K.scrub)
    rep(
      'let dens = C.a.w;',
      `let dens = max(C.a.w, ${f(K.scrub)} * a9K * alp * smoothstep(-0.2, 0.4, 0.5 * a9M.x + 0.4 * a9M.y + 0.8 * cav + 0.25 * a9A.z) * (1.0 - smoothstep(400.0, 600.0, p.y + 60.0 * a9M.y)) * (1.0 - smoothstep(1.0, 1.6, slope)));`,
    );
  //
  rep('let k = sr * (1.0 - 0.3 * calm);', 'let k = sr * (1.0 - 0.3 * calm) * (1.0 - a9K);');
  rep('let mr = SA.w - 0.5;', 'let mr = (SA.w - 0.5) * (1.0 - 0.7 * a9K);');
  rep(/let rill = (select\([^;]*\)) \* sr;/, (_, a) => `let rill = ${a} * sr * (1.0 - a9K);`);
  rep('let kr = dgRes(ks / 40.0, fp);', 'let kr = dgRes(ks / 40.0, fp) * (1.0 - a9K);');
  rep(
    '// painted canopy where placed trees thin out',
    `if (a9K > 0.0) { let Q = a9Turf(c, cav, slope, fl, p.y, fp); c = mix(c, Q.c, a9K); gg = mix(gg, Q.g, a9K); a = mix(a, a * Q.ao, a9K); v = mix(v, v * Q.vis, a9K); }\n    // painted canopy where placed trees thin out`,
  );
  const m = /let cc = mix\(vec3f\(0\.028, 0\.042, 0\.02\), (.*?), share\)/.exec(
    s.slice(s.indexOf('// painted canopy')),
  );
  const lc = m ? m[1] : 'vec3f(0.11, 0.088, 0.045)';
  rep(
    'if (under > 0.01 && dens > 0.02) {',
    `if (under > 0.01 && dens > 0.02 && a9K > 0.0) {
      let Q = a9Canopy(p, N0, V, dx, dy, dens, larch, fp, ${lc}); let k = Q.k * under;
      c = mix(c, Q.c, k); gg = mix(gg, Q.g, k); a = mix(a, Q.ao, k); v = mix(v, Q.vis, k); w = mix(w, 0.25, k);
    } else if (under > 0.01 && dens > 0.02) {`,
  );
  //
  if (K.plan && s.includes('if (B.z > fcT0.w) {'))
    rep('if (B.z > fcT0.w) {', 'if (N.y > 0.95) { return; }\n  if (B.z > fcT0.w) {');
  const fc =
    !/\bc9[A-Z]/.test(s) &&
    s.includes('let F = farShade(I);') &&
    s.includes('var e = A.x * 2.5; var ao = A.y * 1.5; var al = A.z * 2.5;') &&
    s.includes('fcFind(p, fw); if (fcT0.w <= 0.0) { return bare; }');
  const fix = fc && (K.streak || K.graft);
  if (fix)
    rep(
      'var e = A.x * 2.5; var ao = A.y * 1.5; var al = A.z * 2.5;',
      'let A9c = a9Clean(fcT0.xy, A.xyz * vec3f(2.5, 1.5, 2.5), saturate(fcCv.y)); var e = A9c.x; var ao = A9c.y; var al = A9c.z;',
    );
  //
  if (fc && K.obl)
    rep(
      'fcFind(p, fw); if (fcT0.w <= 0.0) { return bare; }',
      `fcFind(p, fw); if (fcT0.w <= 0.0) { return bare; }
  { let cn = fcU[fcId + 2].xyz; let sn = normalize(mix(n, dgBroad(p.xz, n), 0.4)); fcT0.w *= mix(1.0, smoothstep(0.4, 0.62, dot(cn, sn) + 0.08 * a9A.z), ${f(K.obl)}); }
  fcT0.w *= ${f(K.keep)}; if (fcT0.w <= 0.0) { return bare; }`,
    );
  if (fc && (K.chart || fix))
    rep(
      'let F = farShade(I);',
      `var F = farShade(I); F.n = normalize(mix(F.n, Nb, ${f(K.chart)} * (1.0 - smoothstep(0.5, 0.8, N0.y))));${fix && K.graft ? ' F = a9Graft(I, F);' : ''}`,
    );
  let pre = head;
  const own = 'let own = smoothstep(-pen, pen, M.clr + 0.6 * pen);';
  const lite = `if (a9L > 0.0) { a9N0 = normalize(mix(a9N0, a9Nb, a9L)); ao = mix(ao, ao / max(mix(1.0, M.g.w, 0.8), 0.3) * mix(1.0, M.g.w, 0.4), a9L); model *= 1.0 - 0.5 * a9L; }`;
  if (K.lite && pre.includes('var c9N0 = N0;'))
    pre = pre.replace('var c9N0 = N0;', () => `var a9N0 = N0; ${lite} var c9N0 = a9N0;`);
  else if (K.lite && pre.includes(own) && pre.includes('var col = alb *')) {
    const i = pre.indexOf(own),
      j = pre.indexOf('return makeOut(', i);
    if (j > i)
      pre =
        pre.slice(0, i) +
        `var own = smoothstep(-pen, pen, M.clr + 0.6 * pen); var a9N0 = N0; ${lite}\n  var col = vec3f(0.0);\n  { let N0 = a9N0;` +
        pre.slice(i + own.length, j).replace('var col = alb *', 'col = alb *') +
        '}\n  ' +
        pre.slice(j);
  }
  if (miss.length) console.warn('alps9: anchors missing: ' + miss.join(' | '));
  return pre + s + a9WGSL(K, b) + (fix ? chartWGSL(K) : '');
}

let tiles = null;
export function a9Bindings(ctx, b = 80) {
  tiles ||= leadTiles();
  const view = upload(ctx.device, 'alps9-lead', TN, tiles.layers, 10);
  return [
    {
      binding: b,
      layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      resource: view,
    },
  ];
}
const prm = (ctx, pre, o) => {
  const K = { ...o };
  for (const k in K) K[k] = +(ctx.param?.(pre + k, K[k]) ?? K[k]);
  return K;
};
export const a9Load = () => null;
export async function a9Setup(ctx, job) {
  if (!+(ctx.param?.('a9', 1) ?? 1) || ctx.baking || !ctx.device) return null;
  const K = prm(ctx, 'a9_', A9),
    B = job ? await job : null;
  return { bindings: a9Bindings(ctx), patch: (code) => a9Patch(code, K) };
}
