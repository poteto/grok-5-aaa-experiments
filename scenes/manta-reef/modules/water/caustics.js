import { computePipe, screenPipe } from './pipes.js';
import { createFFT } from './fft.js';
import { rng, gauss, eckv } from './eckv.js';
import { createMipChain } from './waves.js';

export const CAUSTIC_DEFAULTS = {
  N: 256,
  L: 11.65,
  res: 768,
  cells: 384,
  blur: 0.02,
  halo: [0.05, 0.25],
  speed: 0.6,
  tail: 0.3,
  group: 0.5,
  spread: 0.5,
  warp: 0.01,
  trough: 0.5,
  patch: 0.45,
  brk: 0.5,
  link: 0.06,
  line: 0.55,
  core: 0.6,
  peak: 4.5,
  layers: [
    { z: 8, lo: 0.17, hi: 1.1, focus: 0.9 },
    { z: 13.5, lo: 0.2, hi: 1.4, focus: 0.85 },
  ],
  shaft: {
    L: 23.3,
    lo: 1.0,
    hi: 6,
    focus: [0.35, 0.7, 0.75, 0.7],
    sharp: 0.8,
    group: 0.7,
    gather: 0.3,
    speed: 0.75,
    tail: 0.3,
    spread: 0.6,
  },
};

const band = (k, lo, hi) => {
  const a = (k * lo) / (2 * Math.PI),
    b = (2 * Math.PI) / (k * hi);
  return Math.exp(-(a ** 4) - b ** 4);
};

const EVOLVE = (N, K) => `
const N: u32 = ${N}u;
//
struct P { speed: f32, time: f32, w0: f32, sspeed: f32, filt: array<vec4f, ${K}> };
@group(0) @binding(0) var<uniform> P_: P;
@group(0) @binding(1) var<storage, read> h0: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outA: array<vec2f>;
fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
fn pack(f: vec2f, g: vec2f) -> vec2f { return f + vec2f(-g.y, g.x); }
fn evolve(H0: vec4f, k: f32, speed: f32) -> vec2f {
  //
  let cyc = max(1.0, round(sqrt(9.81 * 12.0) * pow(k / 12.0, select(0.6, 1.3, k < 12.0)) * speed / P_.w0));
  let ph = 6.28318530718 * fract(cyc * P_.time);
  let c = cos(ph); let s = sin(ph);
  return cmul(H0.xy, vec2f(c, -s)) + cmul(H0.zw, vec2f(c, s));
}
fn weight(k: f32, f: vec4f) -> f32 { let a = k * f.x; let b = f.y / k; return exp(-(a * a) * (a * a) - (b * b) * (b * b)) * f.z; }
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= N || id.y >= N) { return; }
  let idx = id.y * N + id.x;
  let ki = vec2f(select(vec2i(id.xy), vec2i(id.xy) - i32(N), id.xy >= vec2u(N / 2u)));
  let kc = ki * P_.filt[0].w; let k = max(length(kc), 1e-3);
  let h = evolve(h0[idx], k, P_.speed);
  let g = pack(vec2f(-h.y, h.x) * kc.x, vec2f(-h.y, h.x) * kc.y);
  for (var l = 0u; l < ${K - 1}u; l++) { outA[l * N * N + idx] = g * weight(k, P_.filt[l]); }
  let f = P_.filt[${K - 1}];
  let ks = ki * f.w; let k2 = max(length(ks), 1e-3);
  let hw = -evolve(h0[N * N + idx], k2, P_.sspeed) * weight(k2, f);
  outA[${K - 1}u * N * N + idx] = pack(hw * (ks.x * ks.x), hw * (ks.y * ks.y));
  outA[${K}u * N * N + idx] = hw * (ks.x * ks.y);
}
`;

const GROUP = `
fn beamCluster(uv: vec2f, ph: f32) -> f32 {
  var w = uv * 6.28318530718;
  w += vec2f(0.35 * sin(2.0 * w.y + w.x + ph), 0.35 * sin(3.0 * w.x - w.y - ph + 1.7));
  let a = sin(4.0 * w.x + 3.0 * w.y + 2.0 * ph) * sin(w.x - 5.0 * w.y - ph + 0.6);
  let b = sin(-6.0 * w.x + 5.0 * w.y - 3.0 * ph + 1.0);
  let c = sin(8.0 * w.x + 7.0 * w.y + 4.0 * ph + 2.0);
  return 0.9 * a + 0.35 * b + 0.25 * c;
}
fn waveGroup(uv: vec2f, ph: f32) -> f32 {
  let w = uv * 6.28318530718;
  return 0.55 * sin(w.x + 2.0 * w.y + ph + 0.8 * sin(2.0 * w.x - w.y)) + 0.4 * sin(2.0 * w.x - w.y - 2.0 * ph + 2.1) + 0.25 * sin(3.0 * w.x + 3.0 * w.y + 3.0 * ph + 4.0);
}
//
fn netEnv(uv: vec2f, ph: f32) -> vec2f {
  let w = uv * 6.28318530718;
  let a = w + 0.5 * vec2f(sin(2.0 * w.y + w.x + ph), sin(3.0 * w.x - w.y - ph + 1.7));
  let big = 0.9 * sin(3.0 * a.x + 2.0 * a.y + 2.0 * ph) * sin(a.x - 4.0 * a.y - ph + 0.6) + 0.4 * sin(-5.0 * a.x + 4.0 * a.y - 3.0 * ph + 1.0) + 0.3 * sin(6.0 * a.x + 7.0 * a.y + 4.0 * ph + 2.0);
  let b = w + 0.2 * vec2f(sin(5.0 * w.y + 2.0 * w.x + 3.0 * ph), sin(4.0 * w.x - 3.0 * w.y - 2.0 * ph));
  let gap = 0.55 * sin(13.0 * b.x + 5.0 * b.y + 9.0 * ph) + 0.5 * sin(-7.0 * b.x + 12.0 * b.y - 8.0 * ph + 1.0) + 0.45 * sin(9.0 * b.x - 14.0 * b.y + 11.0 * ph + 2.0) + 0.4 * sin(-16.0 * b.x - 6.0 * b.y - 10.0 * ph + 0.5);
  return vec2f(big, gap);
}
`;

const WARP = (N, M, R) =>
  GROUP +
  `
const N: i32 = ${N};
const M: u32 = ${M}u;
struct B { a: vec4f }; //
@group(0) @binding(0) var<uniform> u: B;
@group(0) @binding(1) var<storage, read> f: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> pos: array<vec2f>;
fn cr(t: f32) -> vec4f {
  let t2 = t * t; let t3 = t2 * t;
  return vec4f(-0.5 * t + t2 - 0.5 * t3, 1.0 - 2.5 * t2 + 1.5 * t3, 0.5 * t + 2.0 * t2 - 1.5 * t3, -0.5 * t2 + 0.5 * t3);
}
fn at(base: i32, i: vec2i) -> vec2f { let w = (i + vec2i(N)) & vec2i(N - 1); return f[base + w.y * N + w.x]; }
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= M || id.y >= M) { return; }
  let uv = vec2f(id.xy) / f32(M);
  let ph = u.a.y * 6.28318530718; let w = uv * 6.28318530718;
  //
  let wp = vec2f(sin(w.y * 2.0 + w.x + ph) + 0.6 * sin(w.x * 3.0 - w.y * 2.0 - ph + 1.3),
                 cos(w.x * 2.0 - w.y + ph + 0.7) + 0.6 * cos(w.y * 3.0 + w.x * 2.0 + 2.0 * ph)) * u.a.w;
  let st = fract(uv + wp) * f32(N);
  let i = vec2i(floor(st)); let t = st - floor(st);
  let wx = cr(t.x); let wy = cr(t.y);
  let base = i32(id.z) * N * N;
  var acc = vec2f(0.0);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) { acc += at(base, i + vec2i(x - 1, y - 1)) * (wx[x] * wy[y]); } }
  //
  let g = max(1.0 + u.a.z * netEnv(uv, ph).x, 0.3);
  pos[(id.z * M + id.y) * M + id.x] = uv * ${R}.0 + acc * (u.a.x * g);
}
`;

const SPLAT = (M, R) => `
const M: u32 = ${M}u;
const R: i32 = ${R};
const FIX: f32 = 4096.0;
@group(0) @binding(0) var<storage, read> pos: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> acc: array<atomic<u32>>;
fn wrapI(v: i32) -> i32 { return ((v % R) + R) % R; }
fn add(base: i32, x: i32, y: i32, e: f32) { atomicAdd(&acc[base + y * R + x], u32(e + 0.5)); }
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= M || id.y >= M) { return; }
  let o = id.z * M * M;
  let x1 = (id.x + 1u) % M; let y1 = (id.y + 1u) % M;
  let sx = select(0.0, f32(R), x1 == 0u); let sy = select(0.0, f32(R), y1 == 0u);
  let a = pos[o + id.y * M + id.x] - 0.5;
  let b = pos[o + id.y * M + x1] - 0.5 + vec2f(sx, 0.0);
  let c = pos[o + y1 * M + id.x] - 0.5 + vec2f(0.0, sy);
  let d = pos[o + y1 * M + x1] - 0.5 + vec2f(sx, sy);
  let ex = max(distance(a, b), distance(c, d)); let ey = max(distance(a, c), distance(b, d));
  let n = clamp(vec2i(ceil(vec2f(ex, ey) / 2.0)), vec2i(1), vec2i(5));
  let cell = f32(R) / f32(M);
  let e = FIX * cell * cell / f32(n.x * n.y);
  let base = i32(id.z) * R * R;
  for (var j = 0; j < n.y; j++) {
    let v = (f32(j) + 0.5) / f32(n.y);
    let l = mix(a, c, v); let r = mix(b, d, v);
    for (var i = 0; i < n.x; i++) {
      let p = mix(l, r, (f32(i) + 0.5) / f32(n.x));
      let fl = floor(p); let w = p - fl; let q = vec2i(fl);
      let i0 = wrapI(q.x); let i1 = wrapI(q.x + 1); let j0 = wrapI(q.y); let j1 = wrapI(q.y + 1);
      add(base, i0, j0, e * (1.0 - w.x) * (1.0 - w.y));
      add(base, i1, j0, e * w.x * (1.0 - w.y));
      add(base, i0, j1, e * (1.0 - w.x) * w.y);
      add(base, i1, j1, e * w.x * w.y);
    }
  }
}
`;

const RESOLVE = (R, K, N) => `
const R: u32 = ${R}u;
@group(0) @binding(0) var<uniform> UU: array<vec4f, 2>; //
@group(0) @binding(1) var<storage, read_write> acc: array<u32>;
@group(0) @binding(2) var<storage, read_write> total: array<atomic<u32>, 4>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<storage, read> link: array<vec2f>; //
fn linkAt(i: vec2i) -> vec2f { let w = (i + vec2i(${N})) & vec2i(${N - 1}); return link[w.y * ${N} + w.x]; }
var<workgroup> part: array<vec4f, 64>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  var v = vec4f(0.0);
  if (id.x < R && id.y < R) {
    for (var l = 0u; l < ${K}u; l++) {
      let i = (l * R + id.y) * R + id.x;
      v[l] = f32(acc[i]) / 4096.0;
      acc[i] = 0u;
    }
    //
    let u = UU[0];
    let e0 = max(v - 1.0, vec4f(0.0));
    let e = e0 * (UU[1].x + u.y * min(e0, vec4f(4.0)));
    let st = (vec2f(id.xy) + 0.5) * (${N}.0 / f32(R));
    let i = vec2i(st); let t = fract(st);
    let lk = mix(mix(linkAt(i), linkAt(i + vec2i(1, 0)), t.x), mix(linkAt(i + vec2i(0, 1)), linkAt(i + vec2i(1, 1)), t.x), t.y);
    let pm = lk.x;
    v = (1.0 - min(pm, 1.3) * u.z * (1.0 - min(v, vec4f(1.0))) + pm * e / (1.0 + e / u.x)) * (1.0 + u.w * lk.y);
    textureStore(dst, vec2i(id.xy), v);
  }
  part[li] = v;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { part[li] += part[li + s]; }
    workgroupBarrier();
  }
  if (li < 4u) { atomicAdd(&total[li], u32(part[0][li] * 256.0)); }
}
`;

const BLUR = () => `
struct U { dir: vec4f, sig: vec4f, p: vec4f }; //
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read> total: vec4u;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VO; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  //
  let s2 = vec2f(u.sig.x * u.sig.x, u.sig.y * u.sig.y);
  let mixw = vec2f(1.0 - u.sig.z, u.sig.z) / u.sig.xy;
  var acc = textureSampleLevel(src, samp, i.uv, 0.0).xy * (mixw.x + mixw.y); var ws = mixw.x + mixw.y;
  for (var k = 1; k <= 9; k += 2) {
    let a = dot(mixw, exp(-0.5 * f32(k * k) / s2)); let b = dot(mixw, exp(-0.5 * f32((k + 1) * (k + 1)) / s2));
    let w = a + b;
    let o = u.dir.xy * ((f32(k) * a + f32(k + 1) * b) / max(w, 1e-8));
    acc += w * (textureSampleLevel(src, samp, i.uv + o, 0.0).xy + textureSampleLevel(src, samp, i.uv - o, 0.0).xy);
    ws += 2.0 * w;
  }
  var o = acc / ws;
  if (u.p.x > 0.5) { o *= u.p.z * 256.0 / max(vec2f(total.xy), vec2f(1.0)); }
  return vec4f(o, 0.0, 1.0);
}
`;

const SHAFT = (N, K) =>
  GROUP +
  `
const N: u32 = ${N}u;
struct G { focus: vec4f, p: vec4f, q: vec4f }; //
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var<storage, read> f: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> outC: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> total: array<atomic<u32>, 4>;
@group(0) @binding(4) var<storage, read_write> link: array<vec2f>;
var<workgroup> part: array<vec4f, 64>;
fn resp(u: vec4f) -> vec4f {
  let v = clamp(u * g.p.x, vec4f(-4.0), vec4f(5.0));
  //
  return exp(select(0.6 * tanh(v), 2.2 * tanh(v / 1.8), v > vec4f(0.0)));
}
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  let idx = id.y * N + id.x;
  let uv = vec2f(id.xy) / f32(N);
  let H = vec3f(f[${K}u * N * N + idx], f[${K + 1}u * N * N + idx].x);
  let m = 0.5 * (H.x + H.y);
  let d = sqrt(0.25 * (H.x - H.y) * (H.x - H.y) + H.z * H.z);
  let ph = g.p.z * 6.28318530718;
  let grp = waveGroup(uv, ph);
  let fo = g.focus * max(1.0 + g.p.y * grp, 0.1);
  //
  let cl = beamCluster(uv, ph);
  let c = min(resp(-fo * (m - d)) * resp(-fo * (m + d)) * exp(g.p.w * (grp + cl)), vec4f(200.0));
  outC[idx] = c;
  let env = netEnv(uv, ph);
  link[idx] = vec2f(clamp(1.0 + g.q.x * env.x + g.q.y * env.y, 0.15, 1.6), clamp(env.x, -1.2, 1.2));
  part[li] = c;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { part[li] += part[li + s]; }
    workgroupBarrier();
  }
  if (li < 4u) { atomicAdd(&total[li], u32(part[0][li] * 256.0)); }
}
`;

const STORE = (N) => `
@group(0) @binding(0) var<storage, read> inC: array<vec4f>;
@group(0) @binding(1) var<storage, read> total: vec4u;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  textureStore(dst, vec2i(id.xy), inC[id.y * ${N}u + id.x] * (${N * N * 256}.0 / max(vec4f(total), vec4f(1.0))));
}
`;

export class Caustics {
  constructor(engine, waves, opts = {}) {
    const d = engine.device;
    this.device = d;
    this.waves = waves;
    const o = (this.opts = {
      ...CAUSTIC_DEFAULTS,
      ...opts,
      shaft: { ...CAUSTIC_DEFAULTS.shaft, ...(opts.shaft || {}) },
    });
    const { N, L, res, cells } = o,
      K = o.layers.length,
      SR = N;
    this.tileL = L;
    const dir = waves.sea.windDir;
    const E = eckv({ U10: waves.sea.U10, F: waves.sea.fetch });
    const sgn = (i) => (i < N / 2 ? i : i - N);
    const packed = new Float32Array(N * N * 8);
    const spectrum = (slot, len, tail, spread, draw) => {
      const dk = (2 * Math.PI) / len,
        h0 = new Float32Array(N * N * 2),
        pw = new Float32Array(N * N);
      const radial = new Float64Array((N * N) / 2 + 1).fill(-1),
        cd = Math.cos(2 * dir),
        sd = Math.sin(2 * dir);
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const [a, b] = draw(i, j);
          const x = sgn(i),
            z = sgn(j),
            r2 = x * x + z * z;
          if (!r2 || r2 > (N * 0.45) ** 2) continue;
          if (radial[r2] < 0) {
            const k = dk * Math.sqrt(r2);
            radial[r2] =
              ((Math.max(E.B(k), 0.0025 * Math.exp(-((2.2 / k) ** 4))) * (k / 6) ** -tail) / k ** 4) * 0.5 * dk * dk;
          }
          const P = radial[r2] * (1 + (spread * ((x * x - z * z) * cd + 2 * x * z * sd)) / r2);
          const amp = Math.sqrt(P) / 2,
            q = j * N + i;
          h0[q * 2] = a * amp;
          h0[q * 2 + 1] = b * amp;
          pw[q] = P;
        }
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const a = j * N + i,
            b = ((N - j) % N) * N + ((N - i) % N),
            o4 = (slot * N * N + a) * 4;
          packed[o4] = h0[a * 2];
          packed[o4 + 1] = h0[a * 2 + 1];
          packed[o4 + 2] = h0[b * 2];
          packed[o4 + 3] = -h0[b * 2 + 1];
        }
      return pw;
    };
    const r = rng(engine.seed * 13 + 5),
      draws = new Float32Array(N * N * 2);
    this.spw = spectrum(1, o.shaft.L, o.shaft.tail, o.shaft.spread, (i, j) => {
      const g = gauss(r),
        q = (j * N + i) * 2;
      draws[q] = g[0];
      draws[q + 1] = g[1];
      return g;
    });
    const r2 = rng(engine.seed * 13 + 6),
      ratio = Math.round(o.shaft.L / L);
    this.pw = spectrum(0, L, o.tail, o.spread, (i, j) => {
      const a = sgn(i) * ratio,
        b = sgn(j) * ratio;
      if (Math.abs(a) >= N / 2 || Math.abs(b) >= N / 2) return gauss(r2);
      const q = (((b + N) % N) * N + ((a + N) % N)) * 2;
      return [draws[q], draws[q + 1]];
    });
    const ST = GPUBufferUsage.STORAGE,
      U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const init = (data, usage) => {
      const bf = d.createBuffer({ size: data.byteLength, usage, mappedAtCreation: true });
      new data.constructor(bf.getMappedRange()).set(data);
      bf.unmap();
      return bf;
    };
    const hb = init(packed, ST);
    const F = K + 2;
    const A = d.createBuffer({ size: N * N * 8 * F, usage: ST }),
      scratch = d.createBuffer({ size: N * N * 8 * F, usage: ST });
    this.fft = createFFT(d, N, F, A, scratch);
    this.pu = d.createBuffer({ size: 16 + 16 * (K + 1), usage: U });
    this.wu = d.createBuffer({ size: 16, usage: U });
    const comp = (code, label, r) => {
      const { pipe, group } = computePipe(d, code, label);
      return { pipe, bg: group(r) };
    };
    this.ev = comp(EVOLVE(N, K + 1), 'water.causticEvolve', [this.pu, hb, A]);
    const fmt = 'rgba16float';
    const usage =
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.COPY_SRC;
    this.raw = d.createTexture({ size: [res, res], format: fmt, usage, label: 'caus.raw' });
    this.tmp = d.createTexture({ size: [res, res], format: fmt, usage, label: 'caus.tmp' });
    this.tex = d.createTexture({
      size: [res, res],
      format: 'rgba16float',
      mipLevelCount: Math.floor(Math.log2(res)) + 1,
      usage,
      label: 'caus.net',
    });
    this.view = this.tex.createView();
    this.mips = createMipChain(d, this.tex, fmt);
    this.sampRepeat = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 8,
    });
    this.sampClamp = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      maxAnisotropy: 8,
    });
    const lin = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    const accB = d.createBuffer({ size: res * res * 4 * K, usage: ST });
    const posB = d.createBuffer({ size: cells * cells * 8 * K, usage: ST });
    const totB = d.createBuffer({ size: 16, usage: ST | GPUBufferUsage.COPY_DST });
    this.totB = totB;
    this.ru = d.createBuffer({ size: 32, usage: U });
    this.gu = d.createBuffer({ size: 48, usage: U });
    const LK = d.createBuffer({ size: SR * SR * 8, usage: ST });
    const C = d.createBuffer({ size: SR * SR * 16, usage: ST }),
      M = d.createBuffer({ size: 16, usage: ST | GPUBufferUsage.COPY_DST });
    this.stotB = M;
    const stex = d.createTexture({
      size: [SR, SR],
      format: fmt,
      mipLevelCount: Math.log2(SR) + 1,
      usage,
      label: 'water.shaftField',
    });
    this.shafts = { tex: stex, view: stex.createView(), L: o.shaft.L, res: SR, mips: createMipChain(d, stex) };
    this.passes = [
      [this.ev, N / 8, 1],
      [comp(SHAFT(N, K), 'water.shaftGain', [this.gu, A, C, M, LK]), SR / 8, 1],
      [comp(STORE(SR), 'water.shaftStore', [C, M, stex.createView({ mipLevelCount: 1 })]), SR / 8, 1],
      [comp(WARP(N, cells, res), 'water.causticWarp', [this.wu, A, posB]), cells / 8, K],
      [comp(SPLAT(cells, res), 'water.causticSplat', [posB, accB]), cells / 8, K],
      [
        comp(RESOLVE(res, K, N), 'water.causticResolve', [this.ru, accB, totB, this.raw.createView(), LK]),
        Math.ceil(res / 8),
        1,
      ],
    ];
    const bl = screenPipe(d, BLUR(), 'water.causticBlur', fmt, 'vs');
    this.blurPipe = bl.pipe;
    const tv = this.tmp.createView();
    this.blurs = [
      [this.raw.createView(), tv, [1 / res, 0], 0],
      [tv, this.tex.createView({ mipLevelCount: 1 }), [0, 1 / res], 1],
    ].map(([s, t, dd, fin]) => {
      const ub = d.createBuffer({ size: 48, usage: U });
      return { ub, dst: t, dd, fin, bg: bl.group([ub, s, lin, totB]) };
    });
    this.configure();
  }
  configure(o = {}) {
    if (o.shaft) o = { ...o, shaft: { ...this.opts.shaft, ...o.shaft } };
    Object.assign(this.opts, o);
    const { N, L, res, layers, shaft } = this.opts,
      K = layers.length;
    this.u = new Float32Array(8 + 4 * K);
    this.u.set([this.opts.speed, 0, (2 * Math.PI) / this.waves.duration, shaft.speed]);
    const tx = res / L,
      sig = [this.opts.blur * tx, this.opts.halo[0] * tx, this.opts.halo[1], 0];
    const filt = ({ lo, hi }, gain, l, pw = this.pw, dk = (2 * Math.PI) / L) => {
      let v = 0;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const p = pw[j * N + i];
          if (!p) continue;
          const x = i < N / 2 ? i : i - N,
            y = j < N / 2 ? j : j - N;
          const k = dk * Math.sqrt(x * x + y * y);
          if (k * lo > 12 || k * hi < 3.2) continue;
          const w = band(k, lo, hi),
            k2 = k * k;
          v += p * k2 * k2 * w * w;
        }
      this.u.set([lo / (2 * Math.PI), (2 * Math.PI) / hi, gain / Math.sqrt(v), dk], 4 + 4 * l);
    };
    layers.forEach((ly, l) => filt(ly, ly.focus, l));
    filt(shaft, 1, K, this.spw, (2 * Math.PI) / shaft.L);
    this.g = new Float32Array([
      ...shaft.focus,
      shaft.sharp,
      shaft.group,
      0,
      shaft.gather,
      this.opts.patch,
      this.opts.brk,
      0,
      0,
    ]);
    for (const b of this.blurs)
      this.device.queue.writeBuffer(b.ub, 0, new Float32Array([...b.dd, 0, 0, ...sig, b.fin, 0, res * res, 0]));
    this.device.queue.writeBuffer(
      this.ru,
      0,
      new Float32Array([this.opts.peak, this.opts.core, this.opts.trough, this.opts.link, this.opts.line, 0, 0, 0]),
    );
  }
  run(encoder, time) {
    const o = this.opts,
      q = this.device.queue;
    this.u[1] = this.g[6] = time / this.waves.duration;
    q.writeBuffer(this.pu, 0, this.u);
    q.writeBuffer(this.gu, 0, this.g);
    q.writeBuffer(this.wu, 0, new Float32Array([o.res / o.L, this.u[1], o.group, o.warp]));
    encoder.clearBuffer(this.totB);
    encoder.clearBuffer(this.stotB);
    let cp = encoder.beginComputePass({ label: 'water.caustics' });
    for (const [s, n, k] of this.passes) {
      cp.setPipeline(s.pipe);
      cp.setBindGroup(0, s.bg);
      if (n) cp.dispatchWorkgroups(n, n, k);
      else cp.dispatchWorkgroups(1);
      if (s === this.ev) this.fft.run(cp);
    }
    this.shafts.mips.run(cp);
    cp.end();
    for (const b of this.blurs) {
      const p = encoder.beginRenderPass({
        colorAttachments: [{ view: b.dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      p.setPipeline(this.blurPipe);
      p.setBindGroup(0, b.bg);
      p.draw(3);
      p.end();
    }
    cp = encoder.beginComputePass();
    this.mips.run(cp);
    cp.end();
  }
}
