import { CLOSE_T } from './swim.js';
import { DURATION } from '../../scene/layout.js';
import { bodyHeights } from './shape.js';

const f = (v) => (+v).toFixed(4);

export const FIN = {
  len: 0.3,
  embed: 0.16,
  x: 0.318,
  hx: 0.052,
  hy: 0.057,
  clear: 0.27,
  drop: 0.085,
  inw: 0.05,
  uneven: 0.02,
};

export const cephWGSL = (C) => {
  const K0 = Array.from({ length: 13 }, (_, i) => bodyHeights(FIN.x, C.z + 0.05 - 0.025 * i));
  const sm = (key) =>
    Array.from({ length: 9 }, (_, i) => [1, 2, 3, 2, 1].reduce((a, w, j) => a + w * K0[i + j][key], 0) / 9);
  const KT = sm('top'),
    KB = sm('bot');
  const H = bodyHeights(FIN.x, C.z - 0.08),
    cy = 0.5 * (H.top - H.bot) - 0.004;
  const sz = 1;
  const W = Array.from({ length: 9 }, (_, i) => {
    let x = FIN.x - 0.05;
    while (x < 0.6 && bodyHeights(x, C.z - 0.025 * i).top > 0.04) x += 0.005;
    return x - FIN.x;
  });
  return `
fn cWide(b: f32) -> f32 {
  let x = clamp(b / 0.025, 0.0, 7.999); let i = i32(x);
  var K = array<f32, 9>(${W.map(f).join(', ')});
  return mix(K[i], K[i + 1], x - f32(i));
}
const CR: vec3f = vec3f(${f(FIN.x)}, ${f(cy)}, ${f(C.z)});
const CL: f32 = ${f(FIN.len)};
const CE: f32 = ${f(FIN.embed)};

//
fn cCheek(b: f32) -> vec2f {
  let x = clamp(b / 0.025, 0.0, 7.999); let i = i32(x);
  var K = array<vec2f, 9>(${KT.map((t, i) => `vec2f(${f(t)}, ${f(KB[i])})`).join(', ')});
  return mix(K[i], K[i + 1], x - f32(i));
}
fn cMax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
var<private> cSide: f32;
fn cSpine(d: f32, P: vec4f) -> vec3f {
  let k = clamp(d / CL, 0.0, 1.0);
  //
  let b = k * (0.3 + 0.7 * k);
  let u = clamp(P.z, 0.0, 1.0);
  let w = sin(P.w - 3.0 * k) * 0.008 * k;
  let ox = (${f(FIN.inw)} + 0.5 * P.y + 0.02 * u) * b;
  let oy = (${f(FIN.drop)} + select(${f(FIN.uneven)}, 0.0, cSide > 0.0) + 0.5 * P.x + 0.03 * u) * b + w;
  return CR + vec3f(-ox, -oy, d - (ox * ox + oy * oy) / (1.6 * CL));
}
struct CS { p: vec3f, low: f32, occ: f32, k: f32, o: f32, lip: f32 };
//
fn cSec(s: f32, w: f32, P: vec4f) -> CS {
  let d = mix(-CE, CL, s);
  let k = clamp(d / CL, 0.0, 1.0);
  let o = smoothstep(0.0, 1.0, clamp(P.z, 0.0, 1.0)) * smoothstep(0.0, 0.5, k);
  let c0 = cSpine(d, P);
  let T = normalize(cSpine(d + 0.02, P) - cSpine(d - 0.02, P));
  let Sx = normalize(cross(vec3f(0.0, 1.0, 0.0), T));
  let Uy = cross(T, Sx);
  //
  let e = clamp((k - 0.64) / 0.36, 0.0, 1.0);
  let g = (1.0 - 0.12 * k) * pow(max(1.0 - e * e, 0.0), 0.5);
  let hx = ${f(FIN.hx)} * ${f(sz)} * g * (1.0 + 0.10 * o);
  let hy = ${f(FIN.hy)} * ${f(sz)} * g * (1.0 + 0.06 * o);
  let live = smoothstep(0.0, 0.12, d) * (1.0 - smoothstep(0.78, 0.98, k));
  //
  let fa = 3.9 - 0.7 * smoothstep(0.0, 1.0, k);
  //
  let a = w - 0.07 * sin(6.28318 * w);
  let th = fa + 6.28318 * a;
  //
  let fw = mix(0.22, 0.28, o);
  let dep = mix(0.36, 0.44, o) * live;
  let rise = smoothstep(0.0, 0.06, a);
  let groove = rise * (1.0 - smoothstep(0.06, 0.06 + fw * 1.6, a));
  let swell = smoothstep(0.5, 1.0, a);
  let r = 1.0 - dep * groove + 0.08 * live * (swell + 1.0 - rise);
  let nn = vec2f(sin(th), cos(th));
  let u = nn * r;
  //
  let near = 1.0 - smoothstep(0.06, 0.2, d);
  let ch = cCheek(0.0 - d);
  let up = mix(hy, cMax(hy, ch.x - CR.y, 0.04), near);
  let dn = mix(hy, cMax(hy, ch.y + CR.y - 0.006, 0.03), near);
  //
  let room = max(c0.x - ${f(FIN.clear)}, 0.02) + 0.2 * smoothstep(0.06, 0.30, d);
  let xo = cMax(hx, cWide(0.0 - d), 0.07); let xi = -cMax(-hx, -room, 0.015);
  let sink = mix(0.55, 1.0, smoothstep(-0.16, -0.04, d));
  //
  let tuck = 1.0 - 0.2 * smoothstep(0.0, 0.8, u.x) * (1.0 - smoothstep(-0.08, 0.06, d));
  let q = vec2f(u.x * mix(xi, xo, smoothstep(-0.5, 0.5, u.x)), u.y * mix(dn * tuck, up, smoothstep(-0.5, 0.5, u.y))) * sink;
  var out: CS;
  out.p = c0 + Sx * q.x + Uy * q.y;
  //
  let tw = 0.2 + 0.25 * smoothstep(0.1, 1.0, k);
  out.low = -cos(th + tw);
  out.occ = live * smoothstep(0.0, 0.05, a) * (1.0 - smoothstep(0.10, 0.12 + fw * 1.6, a));
  out.lip = live * max(smoothstep(0.65, 1.0, a), 1.0 - smoothstep(0.0, 0.3, a));
  out.k = k; out.o = o;
  return out;
}

fn deformCeph(prm: vec4f) -> Def {
  let s = prm.x; let side = prm.w; cSide = side;
  //
  let w = select(0.5 * prm.y, 1.0 - 0.5 * prm.y, prm.z < -0.5);
  let P = select(mu.cephR, mu.cephL, side > 0.0);
  let A = cSec(s, w, P);
  let s1 = min(s, 0.985);
  let du = cSec(s1 + 0.01, w, P).p - cSec(s1 - 0.01, w, P).p;
  let dv = cSec(s1, fract(w + 0.008), P).p - cSec(s1, fract(w + 0.992), P).p;
  var n = cross(du, dv); n = n / max(length(n), 1e-12);
  n = normalize(n + vec3f(0.0, 0.0, 1.0) * smoothstep(0.97, 1.0, s) * 2.0);
  //
  let rt = 1.0 - smoothstep(-0.05, 0.10, mix(-CE, CL, s));
  n = normalize(mix(n, normalize(vec3f(0.8 * max(n.x, 0.0), n.y, 0.5)), 0.4 * rt));
  let m = vec3f(side, 1.0, 1.0);
  var r = bodyLevel(A.p * m, n * m);
  r.tx = vec3f(A.low, A.occ, A.k);
  r.tz = vec3f(A.o, A.lip, rt);
  return r;
}
`;
};

const TAU = Math.PI * 2;
const dif = (a, b) => ((((a - b) % DURATION) + 1.5 * DURATION) % DURATION) - DURATION / 2;
const pulse = (t, c, w) => {
  const d = dif(t, c) / w;
  return Math.exp(-d * d);
};
const hold = (t, a, b, r) => {
  const x = dif(t, 0.5 * (a + b)),
    h = 0.5 * (b - a);
  const u = Math.min(1, Math.max(0, (h + r - Math.abs(x)) / r));
  return u * u * (3 - 2 * u);
};
export function cephPose(t, side) {
  const a = (t / DURATION) * TAU,
    L = side > 0,
    k = L ? 0 : 0.5,
    C = CLOSE_T;
  const A = 1.2;
  const dip = pulse(t, C - 4.5 + k, 0.9) + pulse(t, C + 8 + k, 1.1);
  const drop = A * (0.022 * Math.sin(11 * a + k) + 0.03 * dip);
  const inw = A * (0.022 * Math.sin(8 * a + 1 + k) - 0.015 * dip);
  let ev = 0;
  const E = [
    [0.4, C - 6.0, C + 0.5],
    [0.4 * 0.8, C + 13, C + 17],
  ];
  for (const [g, s0, s1] of E) ev = Math.max(ev, g * hold(t, s0 + 0.3 * k, s1 + 0.3 * k, 1.4));
  const loose = 0.18 * pulse(t, C - 0.5 + k, 1.0) + 0.05 * (1 + Math.sin(6 * a + k));
  return [drop, inw, Math.min(1, 0.1 + ev + loose * 0.9), TAU * ((L ? 17 : 19) * (t / DURATION))];
}
