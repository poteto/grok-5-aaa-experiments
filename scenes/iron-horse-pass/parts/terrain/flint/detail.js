//
import { mipTexture, flush } from './gpu.js';
import { fracture, pnoise, pfbm, pup, pblur } from './fracture.js';
const N = 1024,
  M = N - 1,
  NN = N * N;
const at = (x, y) => ((y & M) << 10) | (x & M);
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  ss = (a, b, v) => {
    const t = sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const mean = (A) => {
  let m = 0;
  for (let i = 0; i < A.length; i++) m += A[i];
  return m / A.length;
};
function horizonSweep(H, t, sx, slope, reach) {
  const O = new Float32Array(NN),
    steps = [];
  for (let s = 1; s < reach; s = s < 4 ? s + 1 : Math.ceil(s * 1.4))
    steps.push([sx * s, Math.round(slope * s), 1 / (s * t)]);
  const n = steps.length,
    ox = Int32Array.from(steps, (s) => s[0]),
    oy = Int32Array.from(steps, (s) => s[1]),
    inv = Float32Array.from(steps, (s) => s[2]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const h = H[y * N + x] + t * 0.3;
      let m = 0;
      for (let s = 0; s < n; s++) {
        const v = (H[(((y + oy[s]) & M) << 10) | ((x + ox[s]) & M)] - h) * inv[s];
        if (v > m) m = v;
      }
      O[y * N + x] = m;
    }
  return O;
}
function cavity(H, t, rad, st = 1) {
  const n = N / st,
    O = new Float32Array(n * n),
    D = [];
  for (let a = 0; a < 5; a++) {
    const an = ((a + 0.5) / 5) * 6.2832,
      w = 0.5 + Math.max(0, Math.sin(an));
    for (let s = 0; s < 4; s++) {
      const r = Math.max(1, Math.round((rad / t) * ((s + 1) / 4) ** 1.6));
      D.push([Math.round(Math.cos(an) * r), Math.round(Math.sin(an) * r), 1 / (r * t), w]);
    }
  }
  const ox = Int32Array.from(D, (d) => d[0]),
    oy = Int32Array.from(D, (d) => d[1]),
    inv = Float32Array.from(D, (d) => d[2]);
  let W = 0;
  const wt = Float32Array.from({ length: 5 }, (_, a) => D[a * 4][3]);
  for (let a = 0; a < 5; a++) W += wt[a];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const X = x * st,
        Y = y * st,
        h = H[Y * N + X] + t * 0.3;
      let v = 0;
      for (let a = 0; a < 20; a += 4) {
        let m = 0;
        for (let s = a; s < a + 4; s++) {
          const q = (H[(((Y + oy[s]) & M) << 10) | ((X + ox[s]) & M)] - h) * inv[s];
          if (q > m) m = q;
        }
        v += wt[a >> 2] / (1 + m * m);
      }
      O[y * n + x] = v / W;
    }
  return pup(O, n, st);
}
const MID = 20,
  SLOPE = 1.5,
  HZ = 2.5;
let built = null;
export function buildDetail() {
  if (built) return built;
  const out = new Uint8Array(NN * 8);
  const C = fracture({
    n: N,
    size: MID,
    seed: 11,
    dens: 0.55,
    densVar: 0.9,
    amp: 0.045,
    tilt: 0.04,
    max: 2.2,
    min: 0.14,
    hair: 1.5,
    wav: 1.8,
  });
  const { t, hgt, age, tone, crack, R } = C,
    rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() - 1.5) * 1.4;
  const sm = pblur(hgt, N, 0.1 / t),
    flow = new Float32Array(NN),
    srcs = [];
  for (let n = 0; n < 7; n++) srcs.push([R() * MID, rr(0.4, 2.5), rr(0.4, 1)]);
  for (let n = 0; n < 160; n++) {
    const s0 = srcs[(R() * srcs.length) | 0];
    let x = R() < 0.75 ? s0[0] + gs() * s0[1] : R() * MID;
    const e = 12;
    let j0 = (R() * N) | 0;
    const i0 = (x / t) | 0;
    for (let tr = 0; tr < 20; tr++) {
      const j = (R() * N) | 0;
      if (sm[at(i0, j - e)] - sm[at(i0, j + e)] > 0.08) {
        j0 = j - e;
        break;
      }
    }
    const len = ((rr(2, 14) * s0[2]) / t) | 0,
      wid = rr(0.04, 0.3),
      str = rr(0.3, 1) * s0[2],
      ph = R() * 9;
    for (let q = 0; q < len; q++) {
      const j = j0 - q,
        u = q / len,
        i = Math.floor(x / t),
        g = (sm[at(i - 10, j)] - sm[at(i + 10, j)]) / (20 * t);
      x += Math.max(-0.6, Math.min(0.6, g)) * t * 0.6 + Math.sin(u * 20 + ph) * t * 0.1;
      const hw = Math.max(t, wid * (0.7 + 0.6 * u)),
        fade = ss(0, 0.05, u) * ss(1, 0.3, u) * str * sat(0.7 + 0.4 * Math.sin(q * t * 5 + ph * 3));
      for (let ii = Math.floor((x - hw) / t); ii <= Math.floor((x + hw) / t); ii++) {
        const d = Math.abs(ii * t - x) / hw;
        if (d >= 1) continue;
        const k = at(ii, j);
        flow[k] = Math.min(1, flow[k] + fade * (1 - d * d) * 0.6);
      }
    }
  }
  const broad = pup(pfbm(R, 128, 3, 3, 2), 128, 8),
    mid = pup(pfbm(R, 512, 22, 4, 16), 512, 2),
    vert = pup(pfbm(R, 512, 44, 3, 5), 512, 2);
  for (let i = 0; i < 53182; i++) R(); //
  const g1 = pnoise(R, N, 180),
    g2 = pnoise(R, N, 440);
  const cav = cavity(hgt, t, 0.35, 2),
    sky = cavity(hgt, t, 2.5, 8);
  const hzL = horizonSweep(hgt, t, -1, 0.2, 80),
    hzR = horizonSweep(hgt, t, 1, 0.2, 80);
  const T = new Float32Array(NN),
    AO = new Float32Array(NN);
  const WN = Float32Array.from({ length: 65536 }, () => R() - 0.5);
  for (let k = 0; k < NN; k++) {
    const A = age[k],
      wn = WN[k & 65535] + WN[(k >> 3) & 65535],
      fine = g1[k] * 0.5 + g2[k] * 0.6 + wn * 0.5;
    const coat = ss(0.3, 0.85, A) * sat(0.55 + 0.6 * broad[k] + 0.6 * mid[k] + 0.6 * vert[k] + 0.45 * fine);
    const e = hgt[k] - sm[k];
    T[k] =
      (1 + tone[k] + 0.07 * broad[k] + 0.08 * mid[k] + 0.24 * fine) *
      mix(1, 0.9, ss(0.05, 0.4, A)) *
      mix(1, 0.5, coat) *
      (1 + 0.15 * ss(0.005, 0.05, e) - 0.15 * ss(0.005, 0.05, -e)) *
      (1 - 0.5 * crack[k]);
    AO[k] = cav[k] * (0.4 + 0.6 * sky[k]) * (1 - 0.3 * crack[k]);
  }
  const tm = mean(T),
    am = mean(AO);
  const hzE = (v) => Math.sqrt(sat(v / HZ));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x,
        c = hgt[k],
        l = hgt[at(x - 1, y)],
        r = hgt[at(x + 1, y)],
        d = hgt[at(x, y - 1)],
        u = hgt[at(x, y + 1)];
      let gx = (r - l) / 2,
        gy = (u - d) / 2;
      if (Math.abs(r - l) > t * 3) gx = Math.abs(c - l) < Math.abs(r - c) ? c - l : r - c;
      if (Math.abs(u - d) > t * 3) gy = Math.abs(c - d) < Math.abs(u - c) ? c - d : u - c;
      let o = k * 4;
      out[o] = q8(0.5 + (gx / t / SLOPE) * 0.5);
      out[o + 1] = q8(0.5 + (gy / t / SLOPE) * 0.5);
      out[o + 2] = q8((T[k] / tm) * 0.5);
      out[o + 3] = q8((AO[k] / am) * 0.75);
      o += NN * 4;
      out[o] = q8(hzE(hzL[k]));
      out[o + 1] = q8(hzE(hzR[k]));
      out[o + 2] = q8(age[k]);
      out[o + 3] = q8(flow[k]);
    }
  return (built = { n: N, layers: 2, data: out });
}
let pending = null;
export function prepareDetail() {
  if (built || pending) return pending || Promise.resolve();
  if (typeof Worker === 'undefined') return Promise.resolve();
  pending = new Promise((res) => {
    try {
      const w = new Worker(new URL('./detailworker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        built ||= e.data;
        w.terminate();
        res();
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        w.terminate();
        res();
      };
    } catch (e) {
      res();
    }
  });
  return pending;
}
const perDev = new WeakMap();
export function detailTexture(d) {
  let t = perDev.get(d);
  if (t) return t;
  const B = buildDetail(),
    tex = mipTexture(d, B.n, B.n, B.data, 'flint-detail', 'lin', B.layers);
  flush(d);
  t = {
    tex,
    view: tex.createView({ dimension: '2d-array' }),
    smp: d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 8,
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    }),
  };
  perDev.set(d, t);
  return t;
}
export const detailWGSL = (tb, sb, group = 1) => /*wgsl*/ `
@group(${group}) @binding(${tb}) var fdTex: texture_2d_array<f32>;
@group(${group}) @binding(${sb}) var fdS: sampler;
struct FdOut { alb: vec3f, g: vec2f, cav: f32, rough: f32, spread: f32, vis: f32 };
fn fdT(uv: vec2f, l: i32, a: vec2f, b: vec2f) -> vec4f { return textureSampleGrad(fdTex, fdS, uv, l, a, b); }
fn fdPlane(uv: vec2f, a: vec2f, b: vec2f, fw: f32, sc: f32, alb: vec3f, aux: vec4f, ext: vec3f, up: f32, K: f32, Ls: vec3f, rel: f32) -> FdOut {
  let s1 = 0.05 / sc; let s2 = 0.16 / sc; let px = fw / sc;
  let A = fdT(uv * s1, 0, a * s1, b * s1); let B = fdT(uv * s1, 1, a * s1, b * s1);
  let old = 1.0 - aux.x; let steep = 1.0 - up;
  let rk = K * rel * (0.7 + 0.6 * saturate(ext.x * 0.8 + (ext.y - 0.3) * 0.8));
  let young = saturate((0.75 - B.z) * 2.2);
  let gk = K * 0.95 * (1.0 - 0.4 * young) * (1.0 - smoothstep(0.06, 0.16, px));
  var G = vec4f(0.0);
  if (gk > 0.01) { let C = fdT(uv.yx * s2 + 0.31, 0, a.yx * s2, b.yx * s2); G = vec4f((C.yx - 0.5) * 1.5, (C.z * 2.0 - 1.0) * 0.5, (C.w / 0.75 - 1.0) * 0.6) * gk; }
  var col = alb * max(1.0 + (A.z * 2.0 - 1.0) * K * mix(0.75, 1.1, old), 0.2) * max(1.0 + G.z * 1.3, 0.3);
  let fl = saturate(B.w * steep * (1.0 - young * 0.7) * (0.35 + 1.6 * aux.y)) * mix(0.4, 1.0, old);
  col *= (1.0 - 0.5 * fl * K) * (1.0 + 0.25 * aux.y * K * steep) * (1.0 + 0.06 * K);
  var vis = 1.0;
  let hl = length(Ls.xy);
  if (Ls.z > 0.0 && hl > 1e-3) {
    let e = select(B.y, B.x, Ls.x < 0.0); let rise = Ls.z / hl; let w = 0.06 + 0.25 * rise + px * 3.0;
    vis = mix(1.0, smoothstep(-w, w, rise - e * e * 2.5 * rk), smoothstep(0.3, 0.75, abs(Ls.x) / hl) * 0.9);
  }
  return FdOut(max(col, vec3f(0.0)), (A.xy - 0.5) * 3.0 * rk + G.xy * 1.2, clamp(1.0 + (A.w / 0.75 - 1.0) * min(rk, 1.2), 0.3, 1.2) * (1.0 + G.w * 0.5), -0.06 * young, (0.08 * min(rk, 1.0) + 0.05 * K) * smoothstep(0.02, 0.15, px), vis);
}
`;
