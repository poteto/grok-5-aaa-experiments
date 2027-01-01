import { rng, seaState, LOOP, G } from './spectrum.js';
import { cpipe, mipChain, runMips } from './fft.js';

const N = 256,
  TAU = Math.PI * 2,
  W0 = TAU / LOOP,
  NS = 6;
const gauss = (r) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9))) * Math.cos(TAU * r());
const omega = (k) => Math.sqrt(G * k + 7.4e-5 * k * k * k);
const wrap = (a) => a - TAU * Math.round(a / TAU);

export const DEFAULT_SEA2 = {
  U: 5.5,
  fetch: 1000,
  lenScale: 0.85,
  tileM: 11,
  turn0: 1.073,
  hA: [0, 1.3, -0.4, 0.9, 0, 0.2],
  hS: [0.4, 0.48, 0.48, 0.56, 0.8, 0.9],
  hM: [0.00637, 0.0023, 0.00504, 0.00368, 0.00769, 0.006],
  hL: [1.0, 0.8, 0.5, 0.45, 0.25, 0.12],
  hT: [-0.2, -0.2, -0.1, -0.1, -0.3, -0.6],
  hC: [1.09, 1.09, 1.0, 1.0, 0.82, 0.73],
  hG: 2.0,
  iso: 0.1,
  cutL: 1.0,
  cutM: 0.42,
  cutS: 0.15,
  cutF: 0.04,
  tileF: 2.6,
  repM: 3,
  repS: 6,
  envL: 0.3,
  envM: 0.266,
  envS: 0.3,
  sepL: 0.6,
  sepM: 0.7,
  envSc: 2,
  envScM: 3,
  rideM: 0.351,
  rideS: 0.064,
  adv: 0.6,
  crestL: 0.12,
  crestM: 0.1,
  crestS: 0.06,
  lean: 0.073,
  envF: 0.3,
  cuspL: 0,
  cuspM: 0.187,
  cuspS: 0.3,
  cusp: 0.1,
  creaseL: 0.256,
  creaseM: -0.089,
  creaseS: 0.581,
  creaseO: 0.479,
  selK: 0.2,
  selSc: 3,
  hW: [1.4, 1.4, 1.65, 1.65, 1.75, 1.6],
  tame: 0.55,
  tameT: 1.2,
  tameX: 1.1,
  tameG: 1.28,
};

export function buildSea(o, windAng, seed = 1) {
  const S = { ...DEFAULT_SEA2, ...o };
  const len = seaState(S.U, S.fetch).len * S.lenScale,
    tp = Math.sqrt((len * TAU) / G);
  const L0 = len * S.tileM,
    sc = len / 2.2;
  const sizes = [L0, L0, L0 / S.repM, L0 / S.repM, L0 / S.repS, S.tileF];
  const turns = [0, 0, 0, 0, 0, -0.71];
  const lo = [S.cutL * sc, S.cutL * sc, S.cutM * sc, S.cutM * sc, S.cutS, S.cutF];
  const hi = [1e9, 1e9, S.cutL * sc * 1.15, S.cutL * sc * 1.15, S.cutM * sc * 1.15, S.cutS * 1.3];
  const data = new Float32Array(N * N * 8 * NS),
    sys = [];
  for (let b = 0; b < NS; b++) {
    const L = sizes[b],
      dk = TAU / L,
      r = rng(seed * 7919 + b * 131 + 29);
    const re = new Float32Array(N * N),
      im = new Float32Array(N * N),
      cyc = new Float32Array(N * N);
    const k0 = TAU / (len * S.hL[b]),
      a0 = windAng + S.turn0 + S.hA[b] - turns[b];
    const kmin = TAU / hi[b],
      kmax = Math.min(TAU / lo[b], dk * 100);
    let m0 = 0,
      m1 = 0,
      m2 = 0;
    const R = Math.min(N / 2 - 1, Math.ceil(kmax / dk));
    for (let mj = -R; mj <= R; mj++)
      for (let mi = -R; mi <= R; mi++) {
        const k = Math.hypot(mi, mj) * dk;
        if (k === 0 || k < kmin || k >= kmax) continue;
        const q = k / k0,
          f = Math.sqrt(q),
          sg = f <= 1 ? 0.08 : 0.1;
        let B =
          Math.exp(-1.25 / (q * q)) *
          Math.pow(S.hG, Math.exp(-((f - 1) ** 2) / (2 * sg * sg))) *
          Math.pow(Math.max(q, 1), S.hT[b]);
        B *= Math.min(1, (kmax - k) / (0.15 * kmax) + 0.2);
        const d = wrap(Math.atan2(mj, mi) - a0),
          sp = S.hS[b] * (1 + 0.25 * Math.max(0, Math.log(q)));
        const iso = b >= 2 ? S.iso : 0;
        B *= ((1 - iso) * Math.exp((-0.5 * d * d) / (sp * sp))) / (sp * 2.5) + iso / TAU;
        const vr = (B / (k * k * k * k)) * dk * dk;
        if (!(vr > 0)) continue;
        let amp = Math.sqrt(vr / 4);
        const i = ((mj + N) % N) * N + ((mi + N) % N);
        re[i] = gauss(r) * amp;
        im[i] = gauss(r) * amp;
        cyc[i] = Math.max(1, Math.round((omega(k) * S.hW[b]) / W0));
        const en = 2 * (re[i] ** 2 + im[i] ** 2);
        m0 += en;
        m1 += en * k;
        m2 += en * k * k;
      }
    const fct = m2 > 0 ? Math.sqrt(S.hM[b] / m2) : 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i,
          p = ((N - j) % N) * N + ((N - i) % N),
          o8 = (b * N * N + q) * 8;
        const mi = i < N / 2 ? i : i - N,
          mj = j < N / 2 ? j : j - N;
        data[o8] = re[q] * fct;
        data[o8 + 1] = im[q] * fct;
        data[o8 + 2] = re[p] * fct;
        data[o8 + 3] = -im[p] * fct;
        data[o8 + 4] = mi * dk;
        data[o8 + 5] = mj * dk;
        data[o8 + 6] = cyc[q] || cyc[p];
      }
    const wa = a0 + turns[b];
    sys.push({
      size: L,
      turn: turns[b],
      ang: wa,
      chop: S.hC[b],
      var: m0 * fct * fct,
      m1: m1 * fct * fct,
      mss: m2 * fct * fct,
    });
  }
  const v = sys.slice(0, 5).reduce((a, s) => a + s.var, 0);
  return {
    S,
    data,
    sys,
    hs: 4 * Math.sqrt(v),
    tp,
    len,
    hsd: Math.sqrt(v),
    windAng: windAng + S.turn0,
    bands: [
      { size: L0, turn: 0 },
      { size: sizes[2], turn: 0 },
      { size: S.tileF, turn: -0.71 },
    ],
  };
}

const COMMON = /* wgsl */ `
const N = ${N}u; const Q = ${N / 4}u;
var<workgroup> sh: array<vec4f, ${N * 2}>;
fn rot(a: vec2f, w: vec2f) -> vec2f { return vec2f(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x); }
fn rot2(a: vec4f, w: vec2f) -> vec4f { return vec4f(rot(a.xy, w), rot(a.zw, w)); }
fn i2(a: vec4f) -> vec4f { return vec4f(-a.y, a.x, -a.w, a.z); }
fn butterflies(j: u32) -> u32 {
  var src = 0u;
  for (var span = 1u; span < N; span = span << 2u) {
    let k = j & (span - 1u);
    let ang = 3.14159265359 / f32(span * 2u) * f32(k);
    let w1 = vec2f(cos(ang), sin(ang)); let w2 = rot(w1, w1); let w3 = rot(w2, w1);
    let a = sh[src + j]; let b = rot2(sh[src + j + Q], w1); let c = rot2(sh[src + j + 2u * Q], w2);
    let d = rot2(sh[src + j + 3u * Q], w3);
    let ac = a + c; let amc = a - c; let bd = b + d; let bmd = i2(b - d);
    let o = (j - k) * 4u + k; let dst = N - src;
    sh[dst + o] = ac + bd; sh[dst + o + span] = amc + bmd; sh[dst + o + 2u * span] = ac - bd;
    sh[dst + o + 3u * span] = amc - bmd;
    src = dst; workgroupBarrier();
  }
  return src;
}`;
const CFG = /* wgsl */ `
struct Cfg {
  clock: vec4f, band: array<vec4f, ${NS}>, shape: array<vec4f, ${NS}>, dir: array<vec4f, ${NS}>, c: array<vec4f, 12>
};
`;

const ROWS =
  COMMON +
  CFG +
  /* wgsl */ `
struct Mode { h: vec4f, k: vec4f };
@group(0) @binding(0) var<storage, read> modes: array<Mode>;
@group(0) @binding(1) var<storage, read_write> mid: array<vec4f>;
@group(0) @binding(2) var<uniform> cfg: Cfg;
@group(0) @binding(3) var<storage, read> rows: array<u32>;
fn iMul(a: vec2f) -> vec2f { return vec2f(-a.y, a.x); }
fn pack(a: vec2f, b: vec2f) -> vec2f { return a + iMul(b); }
fn evolve(idx: u32, band: u32, part: u32) -> vec4f {
  let m = modes[band * N * N + idx]; let k = m.k.xy; let kl = length(k);
  if (m.k.z == 0.0 || kl == 0.0) { return vec4f(0.0); }
  let turns = fract(m.k.z * cfg.clock.x);
  let e = vec2f(cos(turns * 6.28318530718), -sin(turns * 6.28318530718));
  let h = rot(m.h.xy, e) + rot(m.h.zw, vec2f(e.x, -e.y));
  let dir = k / kl; let B = cfg.band[band]; let ih = iMul(h);
  let dx = ih * (B.x * dir.x) + h * B.y; let dz = ih * (B.x * dir.y) + h * B.z;
  if (part == 0u) { return vec4f(pack(dx, dz), pack(h, iMul(dx) * k.y)); }
  return vec4f(pack(ih * k.x, ih * k.y), pack(iMul(dx) * k.x, iMul(dz) * k.y));
}
@compute @workgroup_size(${N / 4}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let e = rows[g.x >> 1u]; let row = e & 255u; let band = e >> 8u; let part = g.x & 1u;
  for (var q = 0u; q < N; q += Q) { sh[l.x + q] = evolve(row * N + l.x + q, band, part); }
  workgroupBarrier();
  let r = butterflies(l.x); let base = (band * 2u + part) * N * N;
  for (var q = 0u; q < N; q += Q) { mid[base + (l.x + q) * N + row] = sh[r + l.x + q]; }
}`;
const COLS =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<storage, read> mid: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> waves: array<vec4f>;
@compute @workgroup_size(${N / 4}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let base = g.y * N * N; let col = g.x;
  for (var q = 0u; q < N; q += Q) { sh[l.x + q] = mid[base + col * N + l.x + q]; }
  workgroupBarrier();
  let r = butterflies(l.x);
  for (var q = 0u; q < N; q += Q) { waves[base + (l.x + q) * N + col] = sh[r + l.x + q]; }
}`;

const PACK =
  CFG +
  /* wgsl */ `
const N = ${N}i;
@group(0) @binding(0) var<storage, read> waves: array<vec4f>;
@group(0) @binding(1) var oWave: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var<uniform> cfg: Cfg;
@group(0) @binding(3) var oFine: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var nzT: texture_2d<f32>;
@group(0) @binding(5) var smp: sampler;
fn at(base: i32, c: vec2i) -> vec4f { let w = c & vec2i(N - 1); return waves[base + w.y * N + w.x]; }
fn bil(base: i32, q: vec2f) -> vec4f {
  let fl = floor(q); let f = q - fl; let c = vec2i(fl) + vec2i(N * 4);
  return mix(mix(at(base, c), at(base, c + vec2i(1, 0)), f.x), mix(at(base, c + vec2i(0, 1)), at(base, c + vec2i(1, 1)), f.x), f.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let base = i32(g.z) * 2 * N * N; let S = cfg.shape[g.z];
  let x = vec2f(g.xy);
  var q = x;
  for (var i = 0; i < 3; i++) { q = x - bil(base, q).xy * S.z; }
  let A = bil(base, q); let B = bil(base + N * N, q);
  let jxx = 1.0 + B.z; let jzz = 1.0 + B.w; let jxz = A.w;
  let J = jxx * jzz - jxz * jxz;
  var s = vec2f(jzz * B.x - jxz * B.y, jxx * B.y - jxz * B.x) / max(J, 0.3);
  let lim = length(B.xy) * 3.5 + 0.03; let sl = length(s); if (sl > lim) { s *= lim / sl; }
  var h = A.z + cfg.band[g.z].w;
  let a = S.y;
  if (a > 0.0) {
    let z = h * S.x; let th = tanh(z / 2.8); let zc = 2.8 * th;
    let nrm = 1.06 / sqrt(1.0 + 1.6 * a * a);
    h = (zc + a * (zc * zc - 0.95)) * nrm / S.x;
    s *= max(1.0 + 2.0 * a * zc, 0.3) * (1.0 - th * th) * nrm;
  }
  if (g.z < 5u) {
    textureStore(oWave, g.xy, g.z, vec4f(h, s, 0.0));
    if (g.z < 2u) { textureStore(oWave, g.xy, g.z + 5u, vec4f(at(base, vec2i(g.xy)).xy, 0.0, 0.0)); }
  } else {
    let uv = (x + 0.5) / f32(N);
    let n = (textureSampleLevel(nzT, smp, uv + cfg.c[4].zw, 2.0).r - 0.5) * 6.0;
    let k = cfg.c[4].y; let e = exp(k * clamp(n, -2.0, 2.0) - k * k);
    let T = cfg.dir[5].zw;
    s = vec2f(T.x * s.x - T.y * s.y, T.y * s.x + T.x * s.y) * e;
    textureStore(oFine, g.xy, vec4f(h * e, s, dot(s, s)));
  }
}`;
const COMP =
  CFG +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<uniform> cfg: Cfg;
@group(0) @binding(4) var nzT: texture_2d<f32>;
fn W(uv: vec2f, l: i32) -> vec3f { return textureSampleLevel(src, smp, uv, l, 0.0).xyz; }
fn Z(uv: vec2f, l: f32) -> vec4f { return (textureSampleLevel(nzT, smp, uv, l) - 0.5) * 6.0; }
fn env(n: f32, k: f32) -> f32 { let z = clamp(n, -2.2, 2.2); return exp(k * z - k * k); }
fn pair(a: f32, b: f32, sep: f32, k: f32) -> vec2f {
  let c = (a + b) * 0.7071; let d = (a - b) * 0.7071;
  let m = mix(c, d, sep); let n = mix(c, -d, sep); let nr = inverseSqrt((1.0 - sep) * (1.0 - sep) + sep * sep);
  return vec2f(env(m * nr, k), env(n * nr, k));
}
fn cuspf(v: vec3f, k: f32, isd: f32) -> vec3f {
  if (k == 0.0) { return v; }
  let z = clamp(v.x * isd, -2.5, 2.5); let e = exp(k * z); let nr = exp(-k * k);
  return vec3f((e - exp(0.5 * k * k)) / k * nr / isd, v.yz * e * nr);
}
fn two(uv: vec2f, l: i32, w: f32, o: vec2f) -> vec3f {
  if (w <= 0.0) { return W(uv, l); }
  if (w >= 1.0) { return W(uv + o, l); }
  return mix(W(uv, l), W(uv + o, l), w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn crease(v: vec3f, k: f32, isd: f32, o: f32) -> vec3f {
  if (k == 0.0) { return v; }
  let z = clamp(v.x * isd - o, -2.5, 2.5);
  return vec3f(v.x, v.yz * exp(k * z - 0.5 * k * k));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(dst).x);
  let uv = (vec2f(g.xy) + 0.5) / n;
  let C0 = cfg.c[0];
  let C1 = cfg.c[1];
  let C2 = cfg.c[2];
  let C3 = cfg.c[3];
  let C5 = cfg.c[5];
  let dr = C3.xy;
  let q0 = Z((uv - dr) * C1.y, 2.0); let q1 = Z((uv - dr) * C1.y + vec2f(0.61, 0.17), 2.0);
  let eL = pair(q0.r, q1.r, C0.w, C0.x);
  let C6 = cfg.c[6]; let C7 = cfg.c[7]; let C8 = cfg.c[8]; let C9 = cfg.c[9]; let C10 = cfg.c[10];
  let sel = clamp(Z((uv - dr) * C10.x + vec2f(0.29, 0.53), 2.5).r, -2.0, 2.0) * C9.w;
  let gA = exp(sel - C9.w * C9.w);
  var A = cuspf(W(uv, 0) * eL.x + W(uv, 1) * eL.y, C6.x, C3.z) * gA;
  var hot = 0.0;
  if (C9.x > 0.0) {
    let oq = cfg.dir[0].xy * C10.y;
    let h1 = (W(uv + oq, 0).x * eL.x + W(uv + oq, 1).x * eL.y) * gA;
    let h2 = (W(uv - oq, 0).x * eL.x + W(uv - oq, 1).x * eL.y) * gA;
    hot = smoothstep(C9.y, C9.y + 1.2, sqrt(A.x * A.x + 0.5 * (h1 * h1 + h2 * h2)) * C3.z);
    A *= (1.0 - C9.x * hot) * C10.z;
  }
  A = crease(A, C8.x, C3.z, C8.w);
  let dA = W(uv, 5).xy * eL.x + W(uv, 6).xy * eL.y;
  let za = A.x * C3.z;
  let wd = cfg.dir[0].xy;
  let face = za - 8.0 * dot(A.yz, wd);
  let um = (uv - dA * C1.w);
  let dm = C5.xy;
  let m0 = Z((uv - dm) * C1.z + 0.41, 2.5); let m1 = Z((uv - dm) * C1.z + vec2f(0.13, 0.77), 2.5);
  let eM = pair(m0.r, m1.r, C1.x, C0.y);
  let wsel = smoothstep(-0.4, 0.4, q0.g);
  let wsel2 = smoothstep(-0.4, 0.4, q1.g);
  var B = cuspf(two(um * C2.x, 2, wsel, vec2f(0.43, 0.71)) * eM.x + two(um * C2.x + 0.29, 3, wsel2, vec2f(0.57, 0.23)) * eM.y, C6.y, C5.z);
  B = crease(B, C8.y, C5.z, C8.w) * exp(-0.7 * sel);
  let rm = clamp(1.0 + C2.z * face, 0.4, 1.9);
  let zb = B.x * C5.z;
  let s0 = Z((uv - dm) * C1.z * 2.0 + 0.83, 3.0);
  let ws3 = smoothstep(-0.4, 0.4, m0.g);
  let Cs = crease(cuspf(two(um * C2.y, 4, ws3, vec2f(0.37, 0.61)), C6.z, C7.x), C8.z, C7.x, C8.w) * env(s0.r, C0.z) * clamp(1.0 + C2.w * (0.6 * face + 0.6 * zb - 8.0 * dot(B.yz, wd)), 0.35, 2.0);
  var X = vec3f(0.0);
  if (hot > 0.0) { X = W(um * C2.x + vec2f(0.71, 0.13), 3) * C9.z * hot; }
  var v = cuspf(A + B * rm + Cs + X, C6.w, C7.y);
  textureStore(dst, g.xy, vec4f(v, dot(v.yz, v.yz)));
}`;

export function createSea(device, spec, noiseView, CN = 1024) {
  const buf = (size, usage = 128 | 8 | 4) => device.createBuffer({ size, usage });
  const modes = buf(spec.data.byteLength),
    rowsB = buf(N * NS * 4);
  let nRows = 0;
  const load = (s) => {
    device.queue.writeBuffer(modes, 0, s.data);
    const rows = new Uint32Array(N * NS);
    nRows = 0;
    for (let b = 0; b < NS; b++)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++)
          if (s.data[(b * N * N + j * N + i) * 8 + 6] !== 0) {
            rows[nRows++] = (b << 8) | j;
            break;
          }
    device.queue.writeBuffer(rowsB, 0, rows);
    s.data = null;
  };
  load(spec);
  const NV = 1 + NS * 3 + 12;
  const bytes = N * N * 16 * NS * 2,
    mid = buf(bytes),
    wav = buf(bytes),
    cfgB = buf(NV * 16, 64 | 8);
  const raw = device.createTexture({ size: [N, N, 7], format: 'rgba16float', usage: 4 | 8 });
  const cm = Math.log2(CN) + 1;
  const comp = device.createTexture({ size: [CN, CN], format: 'rgba16float', mipLevelCount: cm, usage: 4 | 8 | 1 });
  const fine = device.createTexture({ size: [N, N], format: 'rgba16float', mipLevelCount: 9, usage: 4 | 8 | 1 });
  const view = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const smp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const R = cpipe(device, ROWS, 'w.rows'),
    C = cpipe(device, COLS, 'w.cols'),
    P = cpipe(device, PACK, 'w.pack'),
    M = cpipe(device, COMP, 'w.comp'),
    chain = mipChain(device);
  const rv = raw.createView({ dimension: '2d-array' });
  const gR = R.group([modes, mid, cfgB, rowsB]),
    gC = C.group([mid, wav]);
  const gP = P.group([wav, rv, cfgB, view(fine, 0), noiseView, smp]);
  const gM = M.group([rv, smp, view(comp, 0), cfgB, noiseView]);
  const d1 = chain(comp, cm, CN),
    d2 = chain(fine, 9, N),
    downs = [];
  for (let i = 0; i < Math.max(d1.length, d2.length); i++) {
    if (d1[i]) downs.push(d1[i]);
    if (d2[i]) downs.push(d2[i]);
  }
  const cfg = new Float32Array(NV * 4);
  let last = '';
  return {
    comp,
    fine,
    CN,
    FN: N,
    compView: comp.createView(),
    fineView: fine.createView(),
    setSpec(s) {
      spec = s;
      load(s);
      const e = device.createCommandEncoder();
      e.clearBuffer(mid);
      device.queue.submit([e.finish()]);
      last = '';
    },
    update(enc, t, o = {}) {
      const { chopK = 1, leanK = 1, crestK = 1 } = o;
      const key = [t, chopK, leanK, crestK].join();
      if (key === last) return;
      last = key;
      const S = spec.S,
        tl = ((t % LOOP) + LOOP) % LOOP;
      cfg[0] = tl / LOOP;
      const crest = [S.crestL, S.crestL, S.crestM, S.crestM, S.crestS, S.crestS];
      spec.sys.forEach((b, i) => {
        const a = b.ang - b.turn,
          ch = b.chop * chopK,
          ln = S.lean * leanK;
        cfg.set([ch, Math.cos(a) * ln, Math.sin(a) * ln, ch * b.m1], 4 + i * 4);
        cfg.set([1 / Math.sqrt(Math.max(b.var, 1e-12)), crest[i] * crestK, N / b.size, 0], 4 + (NS + i) * 4);
        cfg.set([Math.cos(b.ang), Math.sin(b.ang), Math.cos(b.turn), Math.sin(b.turn)], 4 + (2 * NS + i) * 4);
      });
      const L0 = spec.sys[0].size,
        wx = Math.cos(spec.windAng),
        wz = Math.sin(spec.windAng),
        cg = ((spec.len / spec.tp) * 0.5) / L0;
      const drift = (k) => [
        ((Math.round(wx * cg * k * LOOP) * tl) / LOOP) % 1,
        ((Math.round(wz * cg * k * LOOP) * tl) / LOOP) % 1,
      ];
      const vL = spec.sys[0].var + spec.sys[1].var,
        vM = spec.sys[2].var + spec.sys[3].var;
      const o0 = 4 + 3 * NS * 4;
      cfg.set(
        [
          S.envL,
          S.envM,
          S.envS,
          S.sepL,
          S.sepM,
          Math.round(S.envSc),
          Math.round(S.envScM),
          S.adv / L0,
          S.repM,
          S.repS,
          S.rideM,
          S.rideS,
          ...drift(1),
          1 / Math.sqrt(Math.max(vL, 1e-10)),
          0,
          0,
          S.envF,
          ...drift(4),
          ...drift(0.7),
          1 / Math.sqrt(Math.max(vM, 1e-10)),
          0,
          S.cuspL,
          S.cuspM,
          S.cuspS,
          S.cusp,
          1 / Math.sqrt(Math.max(spec.sys[4].var, 1e-12)),
          1 / spec.hsd,
          1 / Math.sqrt(Math.max(spec.sys[0].mss + spec.sys[1].mss, 1e-8)),
          1 / Math.sqrt(Math.max(spec.sys[2].mss + spec.sys[3].mss, 1e-8)),
          S.creaseL,
          S.creaseM,
          S.creaseS,
          S.creaseO,
          S.tame,
          S.tameT,
          S.tameX,
          S.selK,
          Math.round(S.selSc),
          (spec.len * 0.25) / L0,
          S.tameG,
          0,
        ],
        o0,
      );
      device.queue.writeBuffer(cfgB, 0, cfg);
      const p = enc.beginComputePass({ label: 'water.fft' });
      p.setPipeline(R.pipe);
      p.setBindGroup(0, gR);
      if (nRows) p.dispatchWorkgroups(nRows * 2);
      p.setPipeline(C.pipe);
      p.setBindGroup(0, gC);
      p.dispatchWorkgroups(N, NS * 2);
      p.setPipeline(P.pipe);
      p.setBindGroup(0, gP);
      p.dispatchWorkgroups(N / 8, N / 8, NS);
      p.setPipeline(M.pipe);
      p.setBindGroup(0, gM);
      p.dispatchWorkgroups(CN / 8, CN / 8);
      runMips(p, downs);
      p.end();
    },
    dispose() {
      for (const o of [modes, rowsB, mid, wav, cfgB, raw, comp, fine]) o.destroy();
    },
  };
}
