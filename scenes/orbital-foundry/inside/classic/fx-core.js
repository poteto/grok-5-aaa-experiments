//
//

const DUR = 10;
//
export const COIL_STATIONS = [0.2, 0.46, 0.71];

const MAX_MELTS = 8,
  MAX_WELDS = 24,
  MAX_VENTS = 16;
const NPROF = 128; //
const NBINS = 64,
  BINMAX = 8,
  MAXPRIM = 48;
const MELT_HDR = 12;
const PRIM_STRIDE = 3;
const BIN_OFF = MELT_HDR + NPROF * 2,
  LIM_OFF = BIN_OFF + NBINS * 2,
  PRIM_OFF = LIM_OFF + NBINS / 4;
const MELT_STRIDE = PRIM_OFF + MAXPRIM * PRIM_STRIDE;
const SPARKS_PER_WELD = 288;
const WELD_EXTRA = 5;

//
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a, fb = [0, 1, 0]) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : fb;
};
const vec = (v, fb = [0, 0, 0]) =>
  v && v.length >= 3 && isFinite(v[0] + v[1] + v[2]) ? [+v[0], +v[1], +v[2]] : fb.slice();
function frameOf(d) {
  const h = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(d, h));
  return [u, cross(d, u)];
}
function hashU(x) {
  x = x >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
const rnd = (a, b = 0, c = 0) =>
  hashU(hashU(hashU(a | 0) ^ Math.imul(b | 0, 0x9e3779b1)) + Math.imul(c | 0, 0x85ebca6b)) / 4294967296;
function vnoise(seed, x) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return rnd(seed, i) * (1 - u) + rnd(seed, i + 1) * u;
}
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));

//
//
//
const BB_MIN = 800,
  BB_MAX = 6800,
  BB_N = 256;
function bbChroma(T) {
  const g = (l, b, c, d) => {
    const s = (l < b ? c : d) * (l - b);
    return Math.exp(-0.5 * s * s);
  };
  let X = 0,
    Y = 0,
    Z = 0;
  for (let l = 400; l <= 700; l += 10) {
    const lm = l * 1e-9,
      B = 1e-30 / lm ** 5 / (Math.exp(1.4388e-2 / (lm * T)) - 1);
    X +=
      B *
      (1.056 * g(l, 599.8, 0.0264, 0.0323) + 0.362 * g(l, 442.0, 0.0624, 0.0374) - 0.065 * g(l, 501.1, 0.049, 0.0382));
    Y += B * (0.821 * g(l, 568.8, 0.0213, 0.0247) + 0.286 * g(l, 530.9, 0.0613, 0.0322));
    Z += B * (1.217 * g(l, 437.0, 0.0845, 0.0278) + 0.681 * g(l, 459.0, 0.0385, 0.0725));
  }
  X /= Y;
  Z /= Y;
  let r = 3.2406 * X - 1.5372 - 0.4986 * Z,
    gg = -0.9689 * X + 1.8758 + 0.0415 * Z,
    b = Math.max(0, 0.0557 * X - 0.204 + 1.057 * Z);
  const L = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
  return [r / L, gg / L, b / L];
}
function bbLum(T) {
  //
  const u = 1 / T - 1 / 1800;
  return Math.min(60, Math.exp(-15000 * u)) * sstep(850, 1150, T);
}
const BB = new Float32Array(BB_N * 4);
for (let i = 0; i < BB_N; i++) {
  const T = BB_MIN + ((BB_MAX - BB_MIN) * i) / (BB_N - 1);
  const c = bbChroma(T * 1.02),
    L = bbLum(T);
  BB.set([c[0] * L, c[1] * L, c[2] * L, L], i * 4);
}
function bbJS(T) {
  const i = clamp(Math.round(((T - BB_MIN) / (BB_MAX - BB_MIN)) * (BB_N - 1)), 0, BB_N - 1) * 4;
  return [BB[i], BB[i + 1], BB[i + 2]];
}

//
//
//
//
const [C0, C1, C2] = COIL_STATIONS;
const coilField = (f) => Math.max(gauss(f - C0, 0.05), gauss(f - C1, 0.05), gauss(f - C2, 0.05));
const coilFieldW = (f, w) => Math.max(gauss(f - C0, w), gauss(f - C1, w), gauss(f - C2, w));

function makeMelt(m, seed, idx) {
  const a = vec(m.a),
    b = vec(m.b, [a[0] + 40, a[1], a[2]]);
  let d = sub(b, a),
    L = len(d);
  if (L < 1e-3) {
    d = [40, 0, 0];
    L = 40;
  }
  const ax = mul(d, 1 / L);
  const [ux, uy] = frameOf(ax);
  const R = m.radius > 0 && isFinite(m.radius) ? Math.min(+m.radius, L * 0.2) : L * 0.045;
  const cap = Math.max(0.08 * L, R * 1.2);
  const NT = 128,
    tau = new Float64Array(NT + 1);
  const vel = (f) => 1.15 - 0.3 * f + 0.22 * coilFieldW(f, 0.06) - 0.18 * gauss(f - (C2 + 0.09), 0.07);
  for (let i = 1; i <= NT; i++) tau[i] = tau[i - 1] + 1 / vel((i - 0.5) / NT);
  const transit = 7,
    tt = tau[NT];
  for (let i = 0; i <= NT; i++) tau[i] *= transit / tt;
  const s = hashU((seed * 7919 + idx * 104729 + 17) | 0);
  return {
    a,
    b: add(a, mul(ax, L)),
    ax,
    ux,
    uy,
    L,
    R,
    cap,
    seed: s,
    ph: (s & 1023) / 163,
    tau,
    transit,
    NT,
    room: Math.max(0.1 * R, cap - 1.25 * R),
    prims: [],
    slugs: [],
  };
}
function tauOfF(M, f) {
  const x = clamp(f, 0, 1) * M.NT,
    i = Math.min(M.NT - 1, Math.floor(x));
  return mix(M.tau[i], M.tau[i + 1], x - i);
}
//
const surge = (M, e) => 0.7 * vnoise(M.seed + 1, e * 0.45 + 100) + 0.3 * vnoise(M.seed + 2, e * 1.3 + 100);
function meltTemp(M, f, t) {
  const e = t - tauOfF(M, f);
  let T = 1830 + 300 * (1 - sstep(0.0, 0.35, f)) - 170 * sstep(0.2, 0.95, f);
  T += 200 * coilFieldW(f - 0.02, 0.05); //
  T += 60 * Math.sin(f * 11 - t * 3.6 + M.ph); //
  T += 150 * (surge(M, e) - 0.5);
  return T;
}

//
function warpAt(M, f, t, o) {
  const { R, ph } = M;
  const free = sstep(0.03, 0.16, f) * (1 - sstep(0.86, 0.97, f));
  const hold = 1 - 0.75 * coilFieldW(f, 0.07);
  const A = Math.min(M.room, R * 0.5) * free * hold;
  o[0] = A * (0.75 * Math.sin(f * 7.0 - t * 2.6 + ph) + 0.25 * Math.sin(f * 12.5 - t * 4.1 + ph * 2));
  o[1] = A * (0.75 * Math.sin(f * 5.6 - t * 2.1 + ph * 3 + 1) + 0.25 * Math.sin(f * 11.0 - t * 3.7 + 2));
  //
  const g0 = gauss(f - C0 - 0.03, 0.09),
    g1 = gauss(f - C1 - 0.04, 0.1),
    g2 = gauss(f - C2 - 0.04, 0.1);
  const breathe = 0.8 + 0.2 * Math.sin(t * 1.9 + f * 6 + ph);
  const amp = Math.min(0.16, Math.max(0.03, (M.cap / R - 1.1) * 0.3)) * free * breathe;
  //
  const th = ph + t * 0.35;
  o[2] = amp * (g0 * Math.cos(th) + g1 * Math.cos(th + 2.4 + f * 3) + 1.2 * g2 * Math.cos(th + 4.4 - f * 2));
  o[3] = amp * (g0 * Math.sin(th) + g1 * Math.sin(th + 2.4 + f * 3) + 1.2 * g2 * Math.sin(th + 4.4 - f * 2));
  return o;
}

function softCap(r, lim) {
  const k = lim * 0.8;
  return r < k ? r : k + (lim - k) * Math.tanh((r - k) / (lim - k));
}

//
function meltState(M, t) {
  const { L, R, cap, seed } = M;
  const prims = M.prims;
  prims.length = 0;
  const lim = Math.max(0.9 * R, (cap - Math.min(M.room, R * 0.5) * 0.6) / 1.18);
  const add1 = (x, y, z, k, back, front, r, core, heat) => {
    if (r < R * 0.015 || back < R * 0.015 || front < R * 0.015 || prims.length >= MAXPRIM) return;
    if (x + core + front < -0.5 * R || x - core - back > L + 0.5 * R) return;
    r = softCap(r, lim);
    back = Math.max(back, front * 0.5);
    front = Math.max(front, back * 0.5);
    prims.push([x, y, z, k, back, front, r, core, heat, r / R, 0, 0]);
  };
  const arrive = 0.5 * Math.sin(t * 5.1 + M.ph) * vnoise(seed + 9, t * 0.8);
  //
  const sgA = surge(M, t - M.transit);
  const rp = R * (1.3 + 0.2 * (sgA - 0.5) - 0.06 * arrive);
  const la = Math.min(R * 1.5, L * 0.065) * (1 + 0.16 * arrive + 0.1 * (sgA - 0.5));
  add1(L + 0.15 * R, 0, 0, 0.65 * R, la, la, rp, 0, 40 + 80 * Math.abs(arrive));
  return prims;
}
//
const BURST_SLOT = 0.36; //
function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
const wr = (s, i) => (pcg((pcg(s) + (i >>> 0)) >>> 0) >>> 8) / 16777216;
function burstStrength(ws, slot) {
  const r = wr(ws + 11, slot + 4096);
  return r < 0.15 ? 0 : (0.3 * (r - 0.15)) / 0.85 + 0.2;
}
function weldFlicker(W, t) {
  const s = W.seed;
  let v = 0.55 + 0.5 * vnoise(s, t * 7) + 0.35 * (vnoise(s + 1, t * 17) - 0.5) + 0.25 * (vnoise(s + 2, t * 31) - 0.5);
  //
  const d = vnoise(s + 3, t * 1.3 + 50);
  v *= 0.45 + 0.55 * sstep(0.12, 0.3, d);
  const slot = Math.floor(t / BURST_SLOT);
  for (let i = slot - 1; i <= slot; i++) {
    const st = burstStrength(s, i);
    if (st <= 0) continue;
    const tb = (i + 0.8 * wr(s + 12, i + 4096)) * BURST_SLOT,
      dt = t - tb;
    if (dt > -0.05) v += (0.4 + 0.8 * st) * (dt < 0 ? 1 + dt / 0.05 : Math.exp(-dt / 0.09));
  }
  return Math.max(0.1, v);
}

function inv3(m) {
  //
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g;
  let det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-20) det = 1e-20;
  const k = 1 / det;
  return [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    C * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
  ];
}

const COMMON = /* wgsl */ `
struct G {
  vp: mat4x4f,
  right: vec4f,   //      
  up: vec4f,      //          
  fwd: vec4f,     //                                    
  res: vec4f,     //               
  ir0: vec4f, ir1: vec4f, ir2: vec4f,   //                
  sun: vec4f, sunc: vec4f,
  cnt: vec4u,
};
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var envT: texture_2d<f32>;
@group(0) @binding(3) var envS: sampler;
@group(0) @binding(4) var noiseT: texture_3d<f32>;
@group(0) @binding(5) var repS: sampler;
@group(0) @binding(6) var<storage, read> bbT: array<vec4f>;
@group(0) @binding(7) var<storage, read> D: array<vec4f>;

const PI = 3.14159265;
fn rayAt(px: vec2f) -> vec3f {
  let n = vec3f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 1.0);
  let v = vec3f(dot(g.ir0.xyz, n), dot(g.ir1.xyz, n), dot(g.ir2.xyz, n));
  return normalize(g.right.xyz * v.x + g.up.xyz * v.y + g.fwd.xyz * v.z);
}
fn sceneZ(px: vec2f) -> f32 {
  let c = clamp(vec2i(px), vec2i(0), vec2i(g.res.xy) - 1);
  return textureLoad(depthT, c, 0).r;
}
fn bb(T: f32) -> vec3f {
  let x = clamp((T - ${BB_MIN}.0) / ${(BB_MAX - BB_MIN) / (BB_N - 1)}, 0.0, ${BB_N - 1.001});
  let i = u32(x);
  return mix(bbT[i].rgb, bbT[i + 1u].rgb, x - f32(i));
}
fn env(d: vec3f) -> vec3f {
  let uv = vec2f(atan2(d.x, -d.z + 1e-7) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
  return max(textureSampleLevel(envT, envS, uv, 0.0).rgb, vec3f(0.0));
}
fn nz(p: vec3f) -> vec4f { return textureSampleLevel(noiseT, repS, p, 0.0); }
fn safe(c: vec3f) -> vec3f {
  let bad = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(2000.0));
}
struct QV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32 };
fn quadCorner(vi: u32) -> vec2f {
  var c = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  return c[vi];
}
`;

const NOISE_GEN = /* wgsl */ `
@group(0) @binding(0) var o: texture_storage_3d<rgba16float, write>;
fn h3(p: vec3i, s: u32) -> vec3f {
  var v = vec3u(p) * vec3u(1664525u, 1013904223u, 22695477u) + s * 2654435769u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v & vec3u(0xffffu)) / 65535.0;
}
fn gnoise(p: vec3f, n: i32, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let gr = normalize(h3(((i + o) % n + n) % n, s) * 2.0 - 1.0 + 1e-3);
    let w = mix(1.0 - u, u, vec3f(o));
    r += dot(gr, f - vec3f(o)) * w.x * w.y * w.z;
  }
  return r;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uvw = (vec3f(id) + 0.5) / 64.0;
  let a = gnoise(uvw * 4.0, 4, 1u) * 0.7 + gnoise(uvw * 8.0, 8, 2u) * 0.3;
  let b = gnoise(uvw * 5.0, 5, 3u) * 0.6 + gnoise(uvw * 10.0, 10, 4u) * 0.4;
  let c = gnoise(uvw * 3.0, 3, 5u);
  let d = gnoise(uvw * 8.0, 8, 6u) * 0.6 + gnoise(uvw * 16.0, 16, 7u) * 0.4;
  textureStore(o, id, vec4f(a, b, c, d) * 1.25 + 0.5);
}
`;

//
//
const MELT_WGSL =
  COMMON +
  /* wgsl */ `
const STRIDE = ${MELT_STRIDE}u; const PROF = ${MELT_HDR}u; const BINS = ${BIN_OFF}u; const LIMS = ${LIM_OFF}u; const PRIMS = ${PRIM_OFF}u;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  let r = D[ii * STRIDE + 4u];
  var o: QV; o.pos = vec4f(mix(r.xy, r.zw, quadCorner(vi)), 0.5, 1.0); o.id = ii; return o;
}
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
var<private> gBase: u32; var<private> gB5: vec4f; var<private> gL: f32; var<private> gR: f32; var<private> gWS: f32;

fn prof(x: f32, k: u32) -> vec4f {
  let fx = clamp(x / gL, 0.0, 1.0) * ${NPROF - 1}.0;
  let i = min(u32(fx), ${NPROF - 2}u); let o = gBase + PROF + i * 2u + k;
  return mix(D[o], D[o + 2u], fx - f32(i));
}
fn warp(p: vec3f) -> vec3f {
  let w = prof(p.x, 0u);
  let q = p.yz - w.xy;
  return vec3f(p.x, q.x * (1.0 + w.z) + q.y * w.w, q.y * (1.0 - w.z) + q.x * w.w);
}
fn primD(A: vec4f, B: vec4f, p: vec3f) -> f32 {
  let q = p - A.xyz;
  if (B.w < 0.0) {
    //                                                               
    let hh = -B.w;
    let ax2 = abs(q.x);
    let xc = min(ax2, hh);
    let sx = B.x * xc;
    let w = sqrt(B.z * B.z + sx * sx + 1e-6 * gR * gR);
    let inv = inverseSqrt(1.0 + (B.x * sx / w) * (B.x * sx / w));
    let d = (length(q.yz) - w) * inv;
    let fade = ax2 - hh * 0.85;
    return -smin(-d, -fade, max(0.8 * w, 0.05 * gR));
  }
  //                                                              
  let am = 0.5 * (B.x + B.y);
  let asym = (B.y - B.x) / (B.x + B.y);
  let u = clamp(q.x / am, -1.5, 1.5) / 1.5;
  let ax = am * (1.0 + asym * 1.17 * u * (1.5 - 0.5 * u * u));
  let r = vec3f(ax, B.z, B.z);
  let qn = q / r;
  let k0 = length(qn); let k1 = length(qn / r);
  return select(-min(ax, B.z), k0 * (k0 - 1.0) / k1, k1 > 1e-5 / gR);
}
fn binIdx(x: f32) -> u32 { return u32(clamp((x - gB5.x) * gB5.w, 0.0, ${NBINS - 1}.0)); }
fn binAt(x: f32) -> u32 { return gBase + BINS + binIdx(x) * 2u; }
fn coreD(p: vec3f) -> f32 {
  let c = prof(p.x, 1u);
  //                                                                         
  let H = D[gBase + 6u]; let m = (c.x - D[gBase + 3u].w) * H.y; let f = clamp(p.x / gL, 0.0, 1.0);
  let q = vec3f(m * 0.05, p.y / gR * 0.07 + H.z, p.z / gR * 0.07);
  let amp = gR * mix(0.03, 0.1, smoothstep(0.0, 0.5, f));
  return (length(p.yz) - c.z - (nz(q).z * 2.0 - 1.0) * amp * 1.6) * c.w;
}
fn sdf(pw: vec3f) -> f32 {
  let p = warp(pw);
  let bi = binIdx(p.x); let b = gBase + BINS + bi * 2u;
  let b0 = D[b]; let b1 = D[b + 1u];
  var d = coreD(p);
  for (var j = 0u; j < ${BINMAX}u; j++) {
    let idx = select(b0, b1, j > 3u)[j & 3u];
    if (idx < 0.0) { break; }
    let o = gBase + PRIMS + u32(idx) * 3u;
    let A = D[o];
    d = smin(d, primD(A, D[o + 1u], p), A.w);
  }
  d = min(d * gWS, D[gBase + LIMS + (bi >> 2u)][bi & 3u]);
  return max(d, max(-pw.x - 0.5 * gR, pw.x - gL - 0.5 * gR));
}
fn normalAt(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0) * e;
  return normalize(k.xyy * sdf(p + k.xyy) + k.yyx * sdf(p + k.yyx) + k.yxy * sdf(p + k.yxy) + k.xxx * sdf(p + k.xxx) + vec3f(0.0, 1e-12, 0.0));
}

@fragment fn fs(in: QV) -> @location(0) vec4f { let c = fs_(in); return vec4f(c.rgb / 6.0, c.a); }
fn fs_(in: QV) -> vec4f {
  let none = vec4f(0.0);
  gBase = in.id * STRIDE;
  let H0 = D[gBase]; let H1 = D[gBase + 1u]; let H2 = D[gBase + 2u]; let H3 = D[gBase + 3u]; let H6 = D[gBase + 6u];
  gB5 = D[gBase + 5u]; gL = H0.w; gR = H1.w; gWS = H6.w;
  let rdW = rayAt(in.pos.xy);
  let basis = mat3x3f(H1.xyz, H2.xyz, H3.xyz); let bt = transpose(basis);
  let ro = bt * (-H0.xyz); let rd = bt * rdW;
  let Rb = H2.w; let xa = -0.6 * gR; let xb = gL + 0.6 * gR;
  var t0 = 0.0; var t1 = 1e9;
  if (abs(rd.x) > 1e-6) {
    let ta = (xa - ro.x) / rd.x; let tb = (xb - ro.x) / rd.x;
    t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb));
  } else if (ro.x < xa || ro.x > xb) { return none; }
  let A2 = dot(rd.yz, rd.yz); let B2 = dot(ro.yz, rd.yz); let C2 = dot(ro.yz, ro.yz) - Rb * Rb;
  if (A2 > 1e-8) {
    let disc = B2 * B2 - A2 * C2; if (disc <= 0.0) { return none; }
    let sq = sqrt(disc); t0 = max(t0, (-B2 - sq) / A2); t1 = min(t1, (-B2 + sq) / A2);
  } else if (C2 > 0.0) { return none; }
  let tScene = sceneZ(in.pos.xy) / max(dot(rdW, g.fwd.xyz), 1e-4);
  let tEnd = min(t1, tScene);
  if (t0 >= tEnd) { return none; }

  var t = t0; var hit = false; var best = 1e9; var bestT = t0;
  let pa = g.fwd.w;
  for (var i = 0; i < 64; i++) {
    let d = sdf(ro + rd * t);
    let fp = max(t * pa, gR * 1e-4);
    if (d < fp * 0.1) { hit = true; t += d; break; }
    if (d / fp < best) { best = d / fp; bestT = t; }
    t += max(d * 0.9, fp * 0.35);
    if (t > tEnd) { break; }
  }
  var cov = 1.0;
  if (!hit) {
    if (best > 1.0) { return none; }
    cov = (1.0 - best) * 0.6; t = bestT;
  } else if (t > tScene) { return none; }
  let p = ro + rd * t;
  let fp = max(t * pa, 1e-5);
  let n = normalAt(p, max(fp * 0.5, gR * 0.01));
  let pw = warp(p);

  var heat = 0.0; var rad = 0.8 * 0.05; var wsum = 0.05;
  let bn = binAt(p.x); let b0 = D[bn]; let b1 = D[bn + 1u];
  for (var j = 0u; j < ${BINMAX}u; j++) {
    let idx = select(b0, b1, j > 3u)[j & 3u];
    if (idx < 0.0) { break; }
    let o = gBase + PRIMS + u32(idx) * 3u;
    let w = exp(-max(primD(D[o], D[o + 1u], pw), 0.0) / gR * 6.0);
    let E = D[o + 2u]; heat += E.x * w; rad += min(E.y, 1.3) * w; wsum += w;
  }
  heat /= wsum; rad /= wsum;

  let pr = prof(p.x, 1u);
  let f = clamp(p.x / gL, 0.0, 1.0);
  let time = H3.w;
  let lod = clamp(fp / gR, 0.0, 2.0);
  let mid = 1.0 - smoothstep(0.15, 0.6, lod);

  //                                       
  let m = (pr.x - time) * H6.y;
  let sw = m * 0.12 + time * 0.25 + H6.z;
  let lt = pw.yz / gR;
  let q = vec3f(m, cos(sw) * lt.x - sin(sw) * lt.y + H6.z, sin(sw) * lt.x + cos(sw) * lt.y);

  let n0 = nz(q * vec3f(0.045, 0.10, 0.10)) - 0.5;
  let q1 = q + n0.yxz * vec3f(1.8, 1.2, 1.2);
  let n1 = nz(q1 * vec3f(0.05, 0.2, 0.2) + 0.31) - 0.5;
  let n2 = nz(q1 * vec3f(0.06, 0.36, 0.36) + 0.67) - 0.5;

  //                                                       
  let wph = n0.z * 9.0;
  let k1 = vec3f(2.2, 1.3, 0.4); let k2 = vec3f(3.3, -1.1, 1.9);
  let pert = ((k1 * cos(dot(k1, q) + wph - time * 1.5) + 0.6 * k2 * cos(dot(k2, q) + wph * 1.4 + time * 2.2)) * 0.04 + n2.xyz * 0.3) * mid;
  let ns = normalize(n - (pert - n * dot(pert, n)));

  let cav = clamp(sdf(p + n * gR * 0.4) / (gR * 0.3), 0.0, 1.0);

  let ndv = clamp(dot(ns, -rd), 0.02, 1.0);
  let ndg = clamp(dot(n, -rd), 0.0, 1.0);

  var T = pr.y + heat + (1.0 - cav) * 150.0;
  let fl1 = clamp(n1.x * 3.4, -1.0, 1.0); let fl0 = clamp(n0.x * 3.0, -1.0, 1.0);
  let n3 = nz(q1 * vec3f(0.13, 0.6, 0.6) + 0.13) - 0.5;
  T += fl0 * 120.0 + fl1 * 130.0 * mix(0.5, 1.0, mid) + n3.w * 220.0 * mid;
  T += mix(-300.0, 220.0, smoothstep(0.2, 0.95, ndg)) * mix(0.6, 1.0, mid);

  //                                                                                         
  let n4 = nz(q1 * vec3f(0.06, 0.14, 0.14) + 0.53) - 0.5;
  let grow = mix(0.24, 0.06, smoothstep(0.05, 0.9, f));
  let skin = n4.y * 0.9 + n2.w * 0.5 + n3.x * 0.35 * mid + n0.y * 0.4;
  let ew = mix(0.1, 0.015, mid);
  let ox = smoothstep(grow - ew, grow + ew, skin);
  T += 90.0 * (smoothstep(grow - 0.12, grow, skin) - ox);

  let F = mix(0.65, 0.9, pow(1.0 - ndv, 5.0));
  let refl = reflect(rd, ns);
  var rc = env(basis * refl);
  rc = rc / (1.0 + max(rc.r, max(rc.g, rc.b)) / 12.0) * 1.8;   //                       
  //                                            
  var st = gR * 0.35; var occ = 0.0; let sp = p + n * gR * 0.15;
  for (var i = 0; i < 3; i++) {
    let d = sdf(sp + refl * st);
    occ = max(occ, (1.0 - smoothstep(0.0, gR * 0.1 + st * 0.12, d)) * (1.0 - st / (gR * 6.0)));
    if (occ > 0.9) { break; }
    st += clamp(d, gR * 0.15, gR * 0.7);
  }
  occ *= smoothstep(0.03, 0.25, dot(refl, n)) ;
  rc = mix(rc, bb(pr.y) * 0.5, clamp(occ, 0.0, 1.0));

  //                                                         
  var col = bb(T) + rc * F * mix(1.25, 0.8, smoothstep(1700.0, 2300.0, T)) * smoothstep(0.0, 0.25, ndg + 0.08 * mid);
  let oxc = bb(T - 700.0 + n3.y * 400.0) + rc * 0.35;
  col = mix(col, oxc, ox * 0.85);
  return vec4f(safe(col) * cov, cov);
}
`;
const FX_WGSL = (wbase, vbase) =>
  COMMON +
  /* wgsl */ `
const WB = ${wbase}u; const VB = ${vbase}u;
const PER = ${SPARKS_PER_WELD + WELD_EXTRA}u;
const SLOT = ${BURST_SLOT};
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn wr(s: u32, i: i32) -> f32 { return f32(pcg(pcg(s) + bitcast<u32>(i)) >> 8u) / 16777216.0; }

struct SV {
  @builtin(position) pos: vec4f,
  @location(0) loc: vec2f,                       //                        
  @location(1) @interpolate(flat) col: vec4f,
  @location(2) @interpolate(flat) prm: vec4f,    //                          
  @location(3) z: f32,
};
fn toPx(c: vec4f) -> vec2f { let n = c.xy / c.w; return vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5) * g.res.xy; }
fn fromPx(p: vec2f) -> vec4f { return vec4f(p.x * g.res.z * 2.0 - 1.0, 1.0 - p.y * g.res.w * 2.0, 0.5, 1.0); }

//                                                                                                           
fn streak(vi: u32, p0: vec3f, p1: vec3f, r: f32, L: vec3f, bias: f32, minSig: f32) -> SV {
  var o: SV; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let c0 = g.vp * vec4f(p0, 1.0); let c1 = g.vp * vec4f(p1, 1.0);
  if (c0.w < 0.2 || c1.w < 0.2) { return o; }
  let a = toPx(c0); let b = toPx(c1);
  let zm = max(0.5 * (dot(p0, g.fwd.xyz) + dot(p1, g.fwd.xyz)), 0.1);
  let rp = r / (zm * g.fwd.w);
  let sig = max(sqrt(rp * rp + minSig * minSig), minSig);
  let dv = b - a; let sl0 = length(dv);
  let dir = select(vec2f(1, 0), dv / max(sl0, 1e-5), sl0 > 1e-4);
  let sl = min(sl0, 800.0);
  let a2 = b - dir * sl;
  //                                                                      
  let peak = L * (rp * rp) / (sig * sig);
  let ext = sig * 3.2;
  let k = quadCorner(vi);
  let along = mix(-ext, sl + ext, k.x); let across = mix(-ext, ext, k.y);
  let px = a2 + dir * along + vec2f(-dir.y, dir.x) * across;
  o.pos = fromPx(px); o.loc = vec2f(along, across); if (max(peak.x, max(peak.y, peak.z)) < 0.002) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); }
  o.col = vec4f(peak, 0.0); o.prm = vec4f(sl, sig, 0.0, bias);
  o.z = mix(dot(p0, g.fwd.xyz), dot(p1, g.fwd.xyz), clamp(along / max(sl, 1e-3), 0.0, 1.0));
  return o;
}
//                                                                          
fn eject(s: u32, i: i32, n: vec3f, d: vec3f, sd: vec3f, centre: vec3f, spread: f32) -> vec3f {
  let r = vec3f(wr(s, i * 8 + 1), wr(s, i * 8 + 2), wr(s, i * 8 + 3)) * 2.0 - 1.0;
  let ph = wr(s, i * 8 + 4) * 2.0 * PI; let el = mix(0.12, 1.35, wr(s, i * 8 + 5));
  let hemi = (d * cos(ph) + sd * sin(ph)) * cos(el) - d * 0.3 + n * sin(el);
  var v = normalize(mix(centre, normalize(hemi), spread) + r * 0.25);
  let h = dot(v, n); if (h < 0.06) { v = normalize(v + n * (0.12 - 2.0 * h)); }
  return v;
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  let w = ii / PER; let j = ii % PER; let o = WB + w * 5u;
  let A = D[o]; let Bd = D[o + 1u]; let N = D[o + 2u]; let S = D[o + 3u]; let J = D[o + 4u];
  let sc = A.w; let t = g.right.w; let seed = u32(S.w); let fl = N.w;
  let head = A.xyz + Bd.xyz * Bd.w * clamp(t, 0.0, ${DUR}.0);
  let shutter = 1.0 / 16.0;
  //                                                                        
  let ppm = sc / (max(dot(head, g.fwd.xyz), 0.5) * g.fwd.w);
  let trim = clamp(6.0 / ppm, 0.02, 1.6);
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  if (j < 224u) {
    //                                                                                
    let slot = i32(floor(t / SLOT)) - i32(j / 56u);
    let rs = wr(seed + 11u, slot + 4096);
    if (rs < 0.15) { return none; }
    let st = (rs - 0.15) / 0.85;
    if (wr(seed + 42u, slot + 4096) < 0.15) { return none; }
    let m = j % 56u;
    let wv = wr(seed + 40u, 7); let wv2 = wr(seed + 41u, 3); //                                  
    if (f32(m) > (10.0 + 34.0 * st) * (0.6 + 0.7 * wv)) { return none; }
    let id = (slot + 4096) * 64 + i32(m);
    let tb = (f32(slot) + 0.8 * wr(seed + 12u, slot + 4096)) * SLOT + wr(seed, id) * (0.12 + 0.2 * st);
    let age = t - tb;
    let u1 = wr(seed + 1u, id); let u2 = wr(seed + 2u, id); let u3 = wr(seed + 3u, id);
    let tau = (0.1 + 0.3 * u3 * u3) * (0.8 + 0.5 * wv2);
    let life = min(1.0, tau * 3.0);
    if (age < 0.0 || age > life) { return none; }
    let cph = wr(seed + 13u, slot + 4096) * 2.0 * PI; let cel = mix(0.3, 1.1, wr(seed + 14u, slot + 4096));
    let centre = normalize((Bd.xyz * cos(cph) + S.xyz * sin(cph)) * cos(cel) - Bd.xyz * 0.35 + N.xyz * sin(cel));
    let dir = eject(seed + 5u, id, N.xyz, Bd.xyz, S.xyz, centre, select(0.1 + 0.25 * u2 + 0.15 * (1.0 - wv), 1.0, u2 > 0.75 + 0.15 * wv));
    let spd = (8.0 + 30.0 * u1 * u1 + 8.0 * st) * sc;
    let org = A.xyz + Bd.xyz * Bd.w * clamp(tb, 0.0, ${DUR}.0) + N.xyz * 0.15 * sc;
    let T = 1250.0 + (1300.0 + 900.0 * u2) * exp(-age / tau);
    let sh2 = shutter * (1.3 + 1.8 * u1);
    let L = bb(T) * (28.0 + 30.0 * wr(seed + 6u, id)) * trim * pow(sh2 / shutter, 0.6) * (1.0 - smoothstep(life * 0.5, life, age));
    let p1 = org + dir * spd * age; let p0 = org + dir * spd * max(age - sh2, 0.0);
    var o = streak(vi, p0, p1, (0.016 + 0.016 * u3) * sc, L * min(1.0, 0.5 + sh2 * 8.0), 0.3 * sc, 0.5); o.prm.z = 1.0; return o;
  } else if (j < ${SPARKS_PER_WELD}u) {
    //            
    let m = i32(j - 224u);
    let per = 3.0 + 3.0 * wr(seed + 21u, m);
    let x = t / per + wr(seed + 22u, m);
    let cyc = i32(floor(x)); let id = m * 64 + cyc + 8;
    let age = fract(x) * per;
    let u1 = wr(seed + 23u, id); let u2 = wr(seed + 24u, id); let u3 = wr(seed + 25u, id);
    let life = per * (0.55 + 0.45 * u3);
    if (age > life || u2 < 0.75) { return none; }
    let dir = eject(seed + 26u, id, N.xyz, Bd.xyz, S.xyz, N.xyz, 1.0);
    let spd = (0.8 + 4.5 * u1 * u1) * sc;
    let tb = t - age;
    let org = A.xyz + Bd.xyz * Bd.w * clamp(tb, 0.0, ${DUR}.0) + N.xyz * 0.2 * sc;
    let T = 1350.0 + 1050.0 * exp(-age / (life * 0.5));
    let L = bb(T) * 26.0 * trim * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(life * 0.6, life, age));
    let p1 = org + dir * spd * age;
    return streak(vi, p1 - dir * spd * shutter, p1, (0.012 + 0.025 * u2) * sc, L, 0.3 * sc, 0.65);
  }
  let k = j - ${SPARKS_PER_WELD}u;
  let arcC = vec3f(0.70, 0.80, 1.0);
  let jit = (Bd.xyz * J.x + S.xyz * J.y) * sc;
  let foot = head + N.xyz * 0.1 * sc + jit * 0.18;
  let tip = head + (N.xyz * 0.75 + Bd.xyz * 0.25) * sc;
  let bias = 0.7 * sc;
  let atrim = clamp(pow(6.0 / ppm, 0.9), 0.1, 2.5);
  switch k {
    case 0u: { return streak(vi, foot, mix(foot, tip, 0.45 + 0.5 * J.z), 0.11 * sc, arcC * 240.0 * fl * atrim, bias, 1.3); }
    case 1u: { //                        
      let q = foot + (S.xyz * J.y - Bd.xyz * J.x) * 0.5 * sc;
      return streak(vi, q, tip, 0.05 * sc, arcC * 60.0 * fl * J.w * atrim, bias, 0.65); }
    case 2u: { let c = mix(foot, tip, 0.3); return streak(vi, c, c, 0.28 * sc * (0.8 + 0.2 * fl), vec3f(0.5, 0.62, 1.0) * 8.0 * fl * min(atrim, 1.0), bias * 1.5, 0.9); }
    case 3u: { return streak(vi, foot + N.xyz * 0.15 * sc, foot + (N.xyz * (0.6 + 0.7 * J.z) - Bd.xyz * 0.3) * sc, 0.16 * sc, vec3f(0.5, 0.58, 1.0) * 1.2 * fl * min(atrim, 1.0), bias, 0.8); }
    case 4u: { return streak(vi, head + N.xyz * 0.06 * sc - Bd.xyz * 0.45 * sc, head + N.xyz * 0.06 * sc + Bd.xyz * 0.12 * sc, 0.2 * sc, bb(2350.0) * (0.7 + 0.3 * fl), bias, 0.75); }
    default: { return none; }
  }
}
//                  
fn erfa(x: f32) -> f32 { let a = abs(x); let y = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108))); let y2 = y * y; return sign(x) * (1.0 - 1.0 / (y2 * y2)); }
@fragment fn fs(in: SV) -> @location(0) vec4f { let c = fs_(in); return vec4f(c.rgb / 6.0, c.a); }
fn fs_(in: SV) -> vec4f {
  let sz = sceneZ(in.pos.xy);
  let bias = in.prm.w + 2.0 * in.z * g.fwd.w;
  let vis = clamp((sz - in.z) / bias + 0.5, 0.0, 1.0);
  if (vis <= 0.0) { return vec4f(0.0); }
  let s = in.prm.y; let sl = in.prm.x;
  let ac = exp(-0.5 * in.loc.y * in.loc.y / (s * s));
  var al: f32;
  if (sl < 0.05) { al = exp(-0.5 * in.loc.x * in.loc.x / (s * s)); }
  else {
    let k = 0.70710678 / s;
    al = 2.5066283 * s / sl * 0.5 * (erfa(in.loc.x * k) - erfa((in.loc.x - sl) * k));
  }
  var tp = 1.0; if (in.prm.z > 0.5 && sl > 2.0) { tp = 0.1 + 2.0 * pow(clamp(in.loc.x / sl, 0.0, 1.0), 2.0); }
  return vec4f(safe(in.col.rgb * al * ac * vis * tp), 0.0);
}

//             
struct BV { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) @interpolate(flat) info: vec4f };
const BSEG = 8u;
@vertex fn bvs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BV {
  let o = WB + ii * 5u;
  let A = D[o]; let Bd = D[o + 1u]; let N = D[o + 2u]; let S = D[o + 3u];
  let sc = A.w; let t = clamp(g.right.w, 0.0, ${DUR}.0);
  let done = t * Bd.w;
  let k = quadCorner(vi % 6u);
  let u = (f32(vi / 6u) + k.x) / f32(BSEG);
  let fpc = max(dot(A.xyz, g.fwd.xyz), 0.1) * g.fwd.w;
  let pad = max(0.9 * sc, fpc * 3.0);
  let rel = mix(-pad, done + pad, u);
  let c = A.xyz + Bd.xyz * (done - rel) + N.xyz * 0.05 * sc;
  let z = max(dot(c, g.fwd.xyz), 0.1);
  let fp = z * g.fwd.w;
  let hwd = max(1.3 * sc, fp * 2.6);
  let view = normalize(c);
  let facing = -dot(view, N.xyz);
  //                                                                          
  let cv = cross(Bd.xyz, view);
  let sideV = select(S.xyz, normalize(cv) * select(-1.0, 1.0, dot(cv, S.xyz) >= 0.0), dot(cv, cv) > 1e-6);
  let side = normalize(mix(sideV, S.xyz, smoothstep(0.1, 0.4, abs(facing))));
  let y = (k.y * 2.0 - 1.0) * hwd;
  var out: BV;
  out.pos = g.vp * vec4f(c + side * y, 1.0);
  out.pos.z = 0.5 * out.pos.w;
  out.uv = vec4f(rel / sc, y / sc, z, rel / sc / max(Bd.w / sc, 1e-4));
  out.info = vec4f(fp / sc, facing, fract(S.w * 0.0137), done / sc);
  return out;
}
@fragment fn bfs(in: BV) -> @location(0) vec4f { let c = bfs_(in); return vec4f(c.rgb / 6.0, c.a); }
fn bfs_(in: BV) -> vec4f {
  let rel = in.uv.x; let z = in.uv.z; let age = clamp(in.uv.w, 0.0, 20.0); let fp = in.info.x; let facing = in.info.y;
  let scl = z * g.fwd.w / max(fp, 1e-6);
  let tol = max(z * g.fwd.w * 6.0, 0.8 * scl) / max(abs(facing), 0.35);
  let vis = clamp((sceneZ(in.pos.xy) - z) / tol + 0.5, 0.0, 1.0) * smoothstep(-0.15, 0.0, facing);
  if (vis <= 0.0) { return vec4f(0.0); }
  let s = in.info.w - rel;
  let over = max(max(-rel, rel - in.info.w), 0.0);
  let ay = length(vec2f(over * 1.6, in.uv.y));
  let detail = 1.0 - smoothstep(0.04, 0.15, fp);
  let tex = nz(vec3f(s * 0.21, in.uv.y * 0.3, in.info.z)) - 0.5;
  let ripple = sin(s * 16.0 + in.uv.y * in.uv.y * 25.0 + tex.x * 6.0) * detail;
  let w0 = 0.36; let wd = sqrt(w0 * w0 + 0.8 * fp * fp);
  let core = exp(-ay * ay / (wd * wd)) * (w0 / wd);
  let w1 = 0.75; let wz = sqrt(w1 * w1 + 1.2 * fp * fp);
  let zone = exp(-ay * ay / (wz * wz) * 1.8) * (w1 / wz);
  let cool = 1.0 / (1.0 + age / 4.0);
  let rr = clamp(ay / wd, 0.0, 1.5);
  let T = 1300.0 + 1250.0 * cool * cool * (1.0 - 0.3 * rr) + tex.y * 260.0 + ripple * 22.0;
  let trim = clamp(0.6 + fp * 3.0, 1.0, 2.0);
  let col = (bb(T) * core * 1.4 + bb(1150.0 + 750.0 * cool) * zone * 0.6) * trim;
  let k = vis * (1.0 - smoothstep(0.7, 1.0, abs(in.uv.y) / max(1.3, fp * 2.6))) * (1.0 - smoothstep(0.5, 0.9, over / max(0.9, fp * 2.5)));
  return vec4f(safe(col * k), clamp(max(core * 0.9, zone * 0.55) * k, 0.0, 0.8));
}
`;

//
const VENT_WGSL = (vbase) =>
  COMMON +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  let r = D[${vbase}u + ii * 4u + 2u];
  var o: QV; o.pos = vec4f(mix(r.xy, r.zw, quadCorner(vi)), 0.5, 1.0); o.id = ii; return o;
}
fn erf1(x: f32) -> f32 { let a = abs(x); let y = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108))); let y2 = y * y; return sign(x) * (1.0 - 1.0 / (y2 * y2)); }
fn plume(C: vec4f, u: f32, side: f32) -> f32 {
  let n1 = nz(vec3f(u * 0.8 - g.right.w * 0.8, side * 0.15 + C.z, C.z * 3.0)).x - 0.5;
  let v = clamp(u, 0.0, 1.0);
  return (1.0 - v) * mix(1.0, 2.2, v) * (1.0 - v * v) * smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(C.w * 0.6, C.w + 0.05, v)) * max(1.0 + 1.8 * n1, 0.3);
}
@fragment fn fs(in: QV) -> @location(0) vec4f { let c = fs_(in); return vec4f(c.rgb / 6.0, c.a); }
fn fs_(in: QV) -> vec4f {
  let o = ${vbase}u + in.id * 4u;
  let A = D[o]; let B = D[o + 1u]; let C = D[o + 3u];
  let rd = rayAt(in.pos.xy);
  let tS = min(sceneZ(in.pos.xy) / max(dot(rd, g.fwd.xyz), 1e-4), 1e7);
  let ax = B.xyz; let L = B.w;
  let b = dot(rd, ax); let s2 = max(1.0 - b * b, 0.0);
  let d0 = dot(rd, A.xyz); let e0 = dot(ax, -A.xyz);
  let axial = 1.0 - smoothstep(0.03, 0.25, s2);
  var acc = 0.0;
  if (axial < 1.0) {
    //                                                               
    let sc = clamp((b * d0 + e0) / max(s2, 1e-4), 0.04 * L, L);
    let r = C.x + C.y * sc;
    let c = A.xyz + ax * sc; let tc = dot(c, rd);
    let off = rd * tc - c;
    let sig = r / sqrt(max(s2, 0.04));
    let clipf = 0.5 * (erf1((tS - tc) / sig) - erf1(-tc / sig));
    let side = dot(off, cross(ax, rd)) / r;
    acc += (1.0 - axial) * plume(C, sc / L, side) * exp(-dot(off, off) / (r * r)) * (C.x * C.x) / (r * r) * sig * 1.7725 / C.x * clipf;
  }
  if (axial > 0.0) {
    // end-on: sum Gaussian puffs strung along the axis
    var sum = 0.0;
    for (var i = 0; i < 12; i++) {
      let u0 = f32(i) / 12.0; let u1 = f32(i + 1) / 12.0;
      let sa = L * u0 * (0.4 + 0.6 * u0); let sb = L * u1 * (0.4 + 0.6 * u1);
      let sc = 0.5 * (sa + sb); let r = C.x + C.y * sc;
      let c = A.xyz + ax * sc; let tc = dot(c, rd);
      let off = rd * tc - c;
      let clipf = 0.5 * (erf1((tS - tc) / r) - erf1(-tc / r));
      sum += plume(C, sc / L, 0.0) * exp(-dot(off, off) / (r * r)) * (C.x / (r * r)) * (sb - sa) * clipf;
    }
    acc += axial * sum;
  }
  let a = 1.0 - exp(-acc * A.w);
  let tint = vec3f(0.72, 0.80, 0.95) * 0.45 + min(env(ax), vec3f(2.0)) * 0.8;
  return vec4f(safe(tint * a), a * 0.35);
}
`;

//
function screenRect(vp, p0, p1, r) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    behind = 0;
  const ax = norm(sub(p1, p0), [1, 0, 0]);
  const [u, v] = frameOf(ax);
  for (let e = 0; e < 2; e++)
    for (let i = 0; i < 4; i++) {
      const c = e ? p1 : p0,
        s = (e ? 1 : -1) * r,
        a = (i & 1 ? 1 : -1) * r,
        b = (i & 2 ? 1 : -1) * r;
      const x = c[0] + ax[0] * s + u[0] * a + v[0] * b,
        y = c[1] + ax[1] * s + u[1] * a + v[1] * b,
        z = c[2] + ax[2] * s + u[2] * a + v[2] * b;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (w < 0.05) {
        behind++;
        continue;
      }
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w,
        ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      x0 = Math.min(x0, nx);
      x1 = Math.max(x1, nx);
      y0 = Math.min(y0, ny);
      y1 = Math.max(y1, ny);
    }
  if (behind === 8) return null;
  if (behind) return [-1, -1, 1, 1];
  if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return null;
  return [Math.max(-1, x0 - 0.004), Math.max(-1, y0 - 0.004), Math.min(1, x1 + 0.004), Math.min(1, y1 + 0.004)];
}

export async function createFx(device, opts = {}) {
  const seed = (opts.seed ?? 1) | 0;
  const melts = (opts.melts || []).slice(0, MAX_MELTS).map((m, i) => {
    const M = makeMelt(m, seed, i);
    return M;
  });
  const welds = (opts.welds || []).slice(0, MAX_WELDS).map((w, i) => {
    const a = vec(w.a),
      b = vec(w.b, a),
      scale = w.scale > 0 ? +w.scale : 1;
    let n = norm(vec(w.normal, [0, 1, 0]));
    const d = sub(b, a),
      L = len(d);
    const dir = L > 1e-6 ? mul(d, 1 / L) : frameOf(n)[0];
    let side = cross(n, dir);
    if (len(side) < 1e-4) {
      side = frameOf(n)[0];
    }
    side = norm(side);
    return { a, b, n, dir, side, L, speed: L / DUR, scale, seed: hashU(seed * 31337 + i * 7919 + 5) & 0x7ffff };
  });
  const vents = (opts.vents || [])
    .slice(0, MAX_VENTS)
    .map((v, i) => ({
      pos: vec(v.pos),
      dir: norm(vec(v.dir, [0, 1, 0])),
      scale: v.scale > 0 ? +v.scale : 1,
      seed: hashU(seed * 911 + i * 7717),
    }));
  const wbase = melts.length * MELT_STRIDE,
    vbase = wbase + welds.length * 5,
    total = vbase + vents.length * 4;
  const data = new Float32Array(Math.max(4, total * 4));
  const gdata = new Float32Array(56),
    gU = new Uint32Array(gdata.buffer);
  const U = GPUBufferUsage,
    TU = GPUTextureUsage;
  const ubuf = device.createBuffer({ size: 224, usage: U.UNIFORM | U.COPY_DST });
  const dbuf = device.createBuffer({ size: data.byteLength, usage: U.STORAGE | U.COPY_DST });
  const bbuf = device.createBuffer({ size: BB.byteLength, usage: U.STORAGE | U.COPY_DST });
  device.queue.writeBuffer(bbuf, 0, BB);
  const noise = device.createTexture({
    size: [64, 64, 64],
    dimension: '3d',
    format: 'rgba16float',
    usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
  });
  const fallbackEnv = device.createTexture({
    size: [1, 1],
    format: 'rgba16float',
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });
  const noiseView = noise.createView();
  {
    const np = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: NOISE_GEN }), entryPoint: 'main' },
    });
    const enc = device.createCommandEncoder(),
      cp = enc.beginComputePass();
    cp.setPipeline(np);
    cp.setBindGroup(
      0,
      device.createBindGroup({ layout: np.getBindGroupLayout(0), entries: [{ binding: 0, resource: noiseView }] }),
    );
    cp.dispatchWorkgroups(16, 16, 16);
    cp.end();
    device.queue.submit([enc.finish()]);
  }
  const envS = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  const repS = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
  });
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: vis, buffer: { type: 'uniform' } },
      { binding: 1, visibility: vis, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: vis, texture: { sampleType: 'float' } },
      { binding: 3, visibility: vis, sampler: {} },
      { binding: 4, visibility: vis, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 5, visibility: vis, sampler: {} },
      { binding: 6, visibility: vis, buffer: { type: 'read-only-storage' } },
      { binding: 7, visibility: vis, buffer: { type: 'read-only-storage' } },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const blend = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  };
  const mod = (code) => device.createShaderModule({ code });
  const pipe = (m, v = 'vs', f = 'fs') =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module: m, entryPoint: v },
      fragment: { module: m, entryPoint: f, targets: [{ format: 'rgba16float', blend }] },
      primitive: { topology: 'triangle-list' },
    });
  const fxMod = welds.length ? mod(FX_WGSL(wbase, vbase)) : null;
  const [pMelt, pSpark, pBead, pVent] = await Promise.all([
    melts.length ? pipe(mod(MELT_WGSL)) : null,
    fxMod ? pipe(fxMod) : null,
    fxMod ? pipe(fxMod, 'bvs', 'bfs') : null,
    vents.length ? pipe(mod(VENT_WGSL(vbase))) : null,
  ]);
  let cache = { hdr: null, depth: null, env: null, bg: null, view: null };
  let disposed = false;
  const wo = [0, 0, 0, 0],
    cand = [];
  function packMelt(M, slot, cam, rect, t) {
    const { L, R, cap } = M,
      o = slot * MELT_STRIDE * 4;
    const P = meltState(M, t);
    P.sort((p, q) => p[0] - q[0]);
    const margin = R * 1.0;
    const x0 = -0.6 * R,
      bw = (L + 1.2 * R) / NBINS;
    let maxS = 0,
      maxOff = 0;
    const cs = new Float64Array(NPROF),
      lamR = Math.max(7 * R, L / 24);
    for (let i = 0; i < NPROF; i++) {
      const f = i / (NPROF - 1),
        e = t - tauOfF(M, f);
      const sg = surge(M, e);
      //
      const ph = ((e / M.transit) * L) / lamR;
      const wave = (vnoise(M.seed + 5, ph * 1.3 + 200) - 0.5) * 1.6 + (vnoise(M.seed + 6, ph * 2.7 + 400) - 0.5) * 0.8;
      const amp = mix(0.06, 0.34, sstep(0.05, 0.85, f));
      cs[i] = softCap(
        R * (0.82 + 0.22 * (sg - 0.5) + amp * wave) * (1 - 0.14 * coilField(f)) +
          R * 0.2 * (1 - sstep(0, 0.07, f)) +
          R * 0.25 * sstep(0.9, 1, f),
        1.25 * R,
      );
    }
    for (let i = 0; i < NPROF; i++) {
      const f = i / (NPROF - 1);
      warpAt(M, f, t, wo);
      maxS = Math.max(maxS, Math.hypot(wo[2], wo[3]));
      maxOff = Math.max(maxOff, Math.hypot(wo[0], wo[1]));
      const q = o + (MELT_HDR + i * 2) * 4;
      data[q] = wo[0];
      data[q + 1] = wo[1];
      data[q + 2] = wo[2];
      data[q + 3] = wo[3];
      data[q + 4] = tauOfF(M, f);
      data[q + 5] = meltTemp(M, f, t);
      data[q + 6] = cs[i];
      data[q + 7] = 0.6;
    }
    let rmax = 1.5 * R;
    for (const p of P) rmax = Math.max(rmax, Math.hypot(p[1], p[2]) + p[6]);
    const ws = 1 / (1 + maxS + 0.1);
    const Rb = (rmax + 0.25 * R) / (1 - maxS) + maxOff,
      infl = margin / ws + 0.5 * R;
    data.set(
      [
        ...sub(M.a, cam),
        L,
        ...M.ax,
        R,
        ...M.ux,
        Rb,
        ...M.uy,
        t,
        ...rect,
        x0,
        0,
        margin,
        1 / bw,
        0,
        L / M.transit / R,
        M.ph,
        ws,
      ],
      o,
    );
    const pb = o + PRIM_OFF * 4;
    for (let i = 0; i < P.length; i++) data.set(P[i], pb + i * PRIM_STRIDE * 4);
    for (let b = 0; b < NBINS; b++) {
      const c = x0 + (b + 0.5) * bw;
      cand.length = 0;
      for (let i = 0; i < P.length; i++) {
        const p = P[i],
          dx = c - p[0],
          gapd = p[7] < 0 ? Math.abs(dx) + p[7] : Math.abs(dx) - (dx > 0 ? p[5] : p[4]);
        if (gapd < infl) cand.push({ gapd, i });
      }
      let lm = margin;
      if (cand.length > BINMAX) {
        //
        cand.sort((u, v) => u.gapd - v.gapd);
        lm = clamp((cand[BINMAX].gapd - bw * 0.5) * ws * 0.7, 0.3 * R, margin);
        cand.length = BINMAX;
        cand.sort((u, v) => u.i - v.i);
      }
      data[o + LIM_OFF * 4 + b] = lm;
      const q = o + (BIN_OFF + b * 2) * 4;
      for (let j = 0; j < BINMAX; j++) data[q + j] = j < cand.length ? cand[j].i : -1;
    }
  }
  function encode(encoder, f) {
    if (disposed || total === 0 || !f.hdr || !f.depth) return;
    const W = f.width || f.hdr.width,
      H = f.height || f.hdr.height,
      t = +f.t || 0;
    const cam = vec(f.camPos),
      right = vec(f.right, [1, 0, 0]),
      up = vec(f.up, [0, 1, 0]),
      fwd = vec(f.fwd, [0, 0, -1]),
      vp = f.viewProj;
    const row = (r) => [
      vp[r] * right[0] + vp[r + 4] * right[1] + vp[r + 8] * right[2],
      vp[r] * up[0] + vp[r + 4] * up[1] + vp[r + 8] * up[2],
      vp[r] * fwd[0] + vp[r + 4] * fwd[1] + vp[r + 8] * fwd[2],
    ];
    const r0 = row(0),
      r1 = row(1),
      r3 = row(3);
    const im = inv3([...r0, ...r1, ...r3]);
    const pa = (2 * (f.tanHalfY || Math.abs(r3[2] / r1[1]) || 0.36)) / H;
    gdata.set(vp, 0);
    gdata.set(
      [
        ...right,
        t,
        ...up,
        (f.frame || 0) % 1024,
        ...fwd,
        pa,
        W,
        H,
        1 / W,
        1 / H,
        im[0],
        im[1],
        im[2],
        0,
        im[3],
        im[4],
        im[5],
        0,
        im[6],
        im[7],
        im[8],
        0,
        ...vec(f.sunDir, [0, 1, 0]),
        0,
        ...vec(f.sunColor),
        0,
      ],
      16,
    );
    gU[52] = melts.length;
    //
    const visM = [];
    for (const M of melts) {
      const rect = screenRect(vp, sub(M.a, cam), sub(M.b, cam), 1.3 * M.cap + 1.2 * M.R);
      if (rect) visM.push([len(sub(mul(add(M.a, M.b), 0.5), cam)), M, rect]);
    }
    visM.sort((p, q) => q[0] - p[0]);
    visM.forEach((v, i) => packMelt(v[1], i, cam, v[2], t));
    welds.forEach((Wd, i) => {
      const s = Wd.seed,
        fl = weldFlicker(Wd, t);
      data.set(
        [
          ...sub(Wd.a, cam),
          Wd.scale,
          ...Wd.dir,
          Wd.speed,
          ...Wd.n,
          fl,
          ...Wd.side,
          s,
          vnoise(s + 40, t * 14) * 2 - 1,
          vnoise(s + 41, t * 13) * 2 - 1,
          vnoise(s + 42, t * 11),
          sstep(0.55, 0.75, vnoise(s + 43, t * 9)),
        ],
        (wbase + i * 5) * 4,
      );
    });
    let nv = 0;
    for (const V of vents) {
      //
      const per = 3.2,
        x = t + rnd(V.seed, 1) * per,
        slot = Math.floor(x / per),
        age = x - slot * per;
      if (rnd(V.seed, slot, 2) < 0.2) continue;
      const on = 1.0 + 1.3 * rnd(V.seed, slot, 3);
      const gate = sstep(0, 0.08, age) * (1 - sstep(on, on + 0.8, age)) * (0.6 + 0.4 * rnd(V.seed, slot, 4));
      if (gate < 0.01) continue;
      const front = 0.15 + 1.45 * (1 - Math.exp(-age * 4));
      const L = 18 * V.scale,
        r0 = 0.5 * V.scale,
        spread = 0.24,
        p0 = sub(V.pos, cam);
      const rect = screenRect(vp, p0, add(p0, mul(V.dir, L * 0.85)), (r0 + spread * L) * 1.7);
      if (!rect) continue;
      data.set(
        [...p0, 0.7 * gate, ...V.dir, L, ...rect, r0, spread, (V.seed & 255) / 255 + slot * 0.37, front],
        (vbase + nv++ * 4) * 4,
      );
    }
    device.queue.writeBuffer(ubuf, 0, gdata);
    device.queue.writeBuffer(dbuf, 0, data);
    const env = f.envTex || fallbackEnv;
    if (cache.hdr !== f.hdr || cache.depth !== f.depth || cache.env !== env) {
      cache = {
        hdr: f.hdr,
        depth: f.depth,
        env,
        view: f.hdr.createView({ dimension: '2d', mipLevelCount: 1, arrayLayerCount: 1 }),
        bg: device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: ubuf } },
            {
              binding: 1,
              resource: f.depth.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, arrayLayerCount: 1 }),
            },
            { binding: 2, resource: env.createView() },
            { binding: 3, resource: envS },
            { binding: 4, resource: noiseView },
            { binding: 5, resource: repS },
            { binding: 6, resource: { buffer: bbuf } },
            { binding: 7, resource: { buffer: dbuf } },
          ],
        }),
      };
    }
    const pass = encoder.beginRenderPass({
      label: 'fx',
      colorAttachments: [{ view: cache.view, loadOp: 'load', storeOp: 'store' }],
    });
    pass.setBindGroup(0, cache.bg);
    if (visM.length) {
      pass.setPipeline(pMelt);
      pass.draw(6, visM.length);
    }
    if (welds.length) {
      pass.setPipeline(pBead);
      pass.draw(6 * 8, welds.length);
      pass.setPipeline(pSpark);
      pass.draw(6, welds.length * (SPARKS_PER_WELD + WELD_EXTRA));
    }
    if (nv) {
      pass.setPipeline(pVent);
      pass.draw(6, nv);
    }
    pass.end();
  }
  function lights(t) {
    t = +t || 0;
    const out = [];
    const per = melts.length ? clamp(Math.floor((32 - welds.length) / melts.length), 1, 3) : 0;
    const nm = Math.min(melts.length, Math.max(8, 32 - welds.length));
    for (let i = 0; i < nm && out.length < 32; i++) {
      const M = melts[i],
        n = Math.min(per, 32 - out.length);
      for (let k = 0; k < n; k++) {
        const fa = k / n,
          fb = (k + 1) / n;
        let acc = [0, 0, 0];
        for (let s = 0; s < 6; s++) {
          const f = fa + ((fb - fa) * (s + 0.5)) / 6;
          const c = bbJS(meltTemp(M, f, t) + 60);
          const fill = 0.8 - 0.3 * f;
          const A = ((2 * M.R * (fb - fa) * M.L) / 6) * fill;
          acc = add(acc, mul(c, A));
        }
        const I = 0.2126 * acc[0] + 0.7152 * acc[1] + 0.0722 * acc[2];
        out.push({
          pos: add(M.a, mul(M.ax, (fa + 0.03) * M.L)),
          end: add(M.a, mul(M.ax, (fb - 0.03) * M.L)),
          color: acc,
          radius: M.R,
          range: Math.sqrt(I / 0.01),
        });
      }
    }
    const tt = clamp(t, 0, DUR);
    for (const Wd of welds) {
      if (out.length >= 32) break;
      const fl = weldFlicker(Wd, t),
        I = 160 * Wd.scale * Wd.scale * fl;
      const head = add(Wd.a, mul(Wd.dir, Wd.speed * tt));
      out.push({
        pos: add(head, mul(Wd.n, 2.5 * Wd.scale)),
        color: [0.68 * I, 0.78 * I, 1.0 * I],
        radius: 1.2 * Wd.scale,
        range: Math.sqrt((120 * Wd.scale * Wd.scale) / 0.005),
      });
    }
    return out;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const r of [ubuf, dbuf, bbuf, noise, fallbackEnv]) r.destroy();
    cache = {};
  }
  return { encode, lights, dispose };
}
