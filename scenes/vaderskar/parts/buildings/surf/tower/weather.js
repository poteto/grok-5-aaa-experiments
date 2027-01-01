import { D, F } from './maps.js';

export const WEATHER = true;
export const TUNE2 = {
  cMicro: 0.45,
  cGain: 0.62,
  cTop: 1.1,
  aoBase: 1.0,
  sky: 0.9,
  skyTilt: 0.08,
  skyGrad: 0.3,
  gSec: 0.45,
  gRough: 0.08,
  rail: 0.92,
  railAo: 0.8,
  lad: 1.0,
  barRust: 0.25,
  damp: 0.7,
  cSat: 0.9,
  cSpec: 0.4,
  rGain: 0.78,
  rSat: 0.97,
  foot: 1.0,
  footR: 0.3,
};

export const FOOT = [
  0.57, 0.75, 0.55, 0.74, 0.48, 0.72, 0.34, 0.75, 0.32, 0.75, 0.33, 0.75, 0.32, 0.75, 0.3, 0.75, 0.28, 0.75, 0.27, 0.75,
  0.25, 0.75, 0.24, 0.75, 0.22, 0.75, 0.22, 0.75, 0.22, 0.75, 0.21, 0.75, 0.28, 0.74, 0.28, 0.75, 0.28, 0.75, 0.28,
  0.75, 0.28, 0.75, 0.29, 0.75, 0.34, 0.75, 0.6, 0.67, 0.63, 0.72, 0.63, 0.74, 0.63, 0.75, 0.63, 0.75, 0.62, 0.75, 0.6,
  0.75, 0.59, 0.75, 0.59, 0.75, 0.6, 0.75, 0.6, 0.75, 0.6, 0.75, 0.6, 0.75, 0.6, 0.75, 0.61, 0.75, 0.61, 0.75, 0.61,
  0.75, 0.62, 0.75, 0.61, 0.75, 0.6, 0.75, 0.6, 0.75, 0.59, 0.75, 0.59, 0.75, 0.59, 0.75, 0.59, 0.75, 0.6, 0.75, 0.6,
  0.75, 0.6, 0.75, 0.61, 0.75, 0.61, 0.75, 0.61, 0.75, 0.62, 0.75, 0.62, 0.75, 0.63, 0.75, 0.63, 0.75, 0.64, 0.75, 0.61,
  0.75, 0.59, 0.75, 0.58, 0.75, 0.58, 0.75, 0.58, 0.75,
];
const KEYS = [
  ['sky', 'skyTilt', 'skyGrad', 'damp'],
  ['rail', 'railAo', 'lad', 'barRust'],
  ['foot', 'footR', 'gSec', 'cSat'],
  ['rGain', 'rSat', 'gRough', 'cSpec'],
];
const enc = (v) => {
  v = Math.min(1, Math.max(0, v / 4));
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
};

export const TUNE_W = 128;
export function tuneTexels(K) {
  const o = new Uint8Array(TUNE_W * 4);
  KEYS.forEach((g, i) =>
    g.forEach((k, c) => {
      o[i * 4 + c] = c === 3 ? Math.round(Math.min(1, (K[k] ?? 1) / 4) * 255) : enc(K[k] ?? 1);
    }),
  );
  const ft = FOOT;
  for (let i = 0; i < 64; i++) {
    const o4 = (16 + i) * 4;
    o[o4] = enc(ft.length ? ft[i * 2] : 3);
    o[o4 + 1] = enc(ft.length ? ft[i * 2 + 1] : 1);
    o[o4 + 3] = 255;
  }
  return o;
}
const f = (v) => (+v).toFixed(5);

export const weatherCode = () => /* wgsl */ `
fn towerQ1(i: i32) -> vec4f { return textureLoad(towerA, vec2i(3072 + i, 1920), 0, 0) * 4.0; }
fn towerFoot(a: f32) -> vec2f {
  let u = fract(a / (2.0 * BPI) + 0.5) * 64.0; let i = i32(floor(u)) & 63;
  return mix(towerQ1(16 + i).xy, towerQ1(16 + ((i + 1) & 63)).xy, fract(u));
}

fn towerSky(s0: BS, o: vec2f, u: f32, t: f32, hw: f32, r: vec3f, film: vec3f, sl: vec2f) -> BS {
  var s = s0; let q = towerQ1(0); let q2 = towerQ1(2); let q3 = towerQ1(3);
  let N0 = normalize(vec3f(gN.x, 0.0, gN.z));
  let T = xFromPanel(towerT);
  let un = u / max(hw, 0.1);
  let el = q.y + (r.z - 0.5) * 0.2 + (t - 0.5) * q.z + (un * un - 0.3) * 0.08 + un * (r.x - 0.5) * 0.1;
  let yaw = (r.y - 0.5) * 0.15 + un * 0.06;
  let R0 = reflect(-gV, N0);
  let R = normalize(vec3f(R0.x, 0.0, R0.z) + T * yaw + vec3f(0.0, el + sl.y * 0.3, 0.0));
  let nv = max(dot(N0, gV), 0.05);
  let f1 = 0.04 + 0.96 * pow(1.0 - nv, 5.0); let fr = 2.0 * f1 / (1.0 + f1);
  let open = (1.0 - 0.5 * bss(0.6, 1.0, t)) * (0.6 + 0.4 * bss(0.0, 0.06, hw - abs(u))) * (0.75 + 0.25 * bss(0.0, 0.15, t));
  // coloured sector panes keep more of their own colour
  let sec = towerSector(o.x);
  let w = open * (1.0 - 0.5 * film.g) * select(1.0, q2.z, sec > 0);
  let k = min(fr * q.x, 0.9) * w;
  s.emit = s.emit * (1.0 - k);
  s.n = normalize(gV + R); s.spec = 2.0 * q.x; s.ao = w; s.rough = q3.z + 0.1 * film.r;
  return s;
}

fn towerBar(c: vec3f, cls: i32, a: f32, rad: f32, galRot: f32) -> BS {
  let q = towerQ1(1);
  var s = bS(c, 0.42);
  let h = towerPos.y - ${f(D.deck)};
  let nz = bL(8, vec2f(a * 1.7 + rad, towerPos.y * 1.3), 1.0);
  let nz2 = bL(8, vec2f(a * 6.0, towerPos.y * 0.8), 1.0);
  var rust = 0.0; var dirt = 0.0;
  if (cls == 12) {
    s.alb = c * q.x;
    let cq = (a - galRot) / (BPI / 4.0) - 0.5; let ci = floor(cq + 0.5);
    let dc = abs(cq - ci) * rad * 0.785;
    let rk = bH2(vec2f(ci, 3.0), 0.4);
    if (h > -0.4) {
      rust = exp(-max(h, 0.0) * 6.0) * (0.3 + 0.7 * rk) * (0.5 + nz2.g);
      let rh = ${f(D.railH)};
      let dj = min(min(abs(h - rh), abs(h - rh * 0.56)), abs(h - rh * 0.14));
      rust = max(rust, exp(-(dc * dc + dj * dj) * 250.0) * bss(0.45, 0.8, bH2(vec2f(ci, floor(h * 3.0)), 0.7)) * 0.8);
      dirt = 0.12 * bss(0.4, 0.7, nz.r) + 0.15 * (1.0 - bss(0.0, 0.3, h));
    } else {
      rust = bss(0.6, 0.8, nz.g) * 0.5; dirt = 0.1 * nz.r;
    }
    s.ao = mix(q.y, 1.0, bss(-0.8, 0.5, gN.y));
  } else {
    s.alb = c * q.z * (0.85 + 0.3 * nz.r);
    let y = towerPos.y;
    let db = min(min(abs(y - ${f(F.ladBr[0])}), abs(y - ${f(F.ladBr[1])})), abs(y - ${f(F.ladBr[2])}));
    rust = (1.0 - bss(0.02, 0.12, db)) * (0.3 + 0.6 * nz2.g) + bss(0.62, 0.8, nz.g) * 0.4;
    s.rough = 0.5;
    s.ao = mix(0.75, 1.0, bss(-0.8, 0.5, gN.y));
  }
  rust = clamp(rust * q.w, 0.0, 1.0);
  s.alb *= 1.0 - dirt;
  s.alb = mix(s.alb, vec3f(0.3, 0.2, 0.13), rust * 0.6);
  s.rough = mix(s.rough, 0.85, rust);
  return s;
}

fn towerRoof(c: vec3f) -> vec3f { let q = towerQ1(3); return max(mix(vec3f(bLum(c)), c, q.y), vec3f(0.0)) * q.x; }

fn towerFinish(s0: BS, cls: i32, rel: vec4f, a: f32) -> BS {
  var s = s0;
  if (cls == 1) {
    let q2 = towerQ1(2); let q3 = towerQ1(3);
    let w = clamp((1.0 - bss(0.4, 0.8, rel.z)) * towerQ1(0).w, 0.0, 1.0);
    s.alb = mix(vec3f(bLum(s.alb)), s.alb, q2.w);
    s.spec = mix(q3.w, 0.9, w);
    s.rough = mix(max(rel.z, 0.8), 0.4, w);
    let ft = towerFoot(a); let h = max(ft.x - (${f(D.baseTop)} - towerPos.y), 0.0);
    let occ = (1.0 - ft.y) * exp(-h / max(q2.y, 0.02)) + 0.35 * exp(-h / 0.035);
    gAOv = 1.0;
    s.ao *= clamp(1.0 - occ * q2.x, 0.25, 1.0);
    if (gFine > 0.5 && xMain() && dot(gN, hSunDir()) > 0.0) { s.sh *= hSunVis(gW, gN); }
  } else if (cls == 7) { s.alb = towerRoof(s.alb); }
  return s;
}
`;
