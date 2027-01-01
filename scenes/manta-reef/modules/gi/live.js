export const LIVE = {
  on: true,
  weight: 2.0,
  forward: 0.4,
  belly: 0.55,
  back: 0.08,
  reef: 0.16,
  sand: 0.42,
  crown: 0.7,
  fan: 0.5,
  inside: 0.35,
  tissue: 0.7,
  reach: 3.5,
  far: 14,
  shade: 0.85,
  fill: 0.67,
  veil: 1.0,
  q: [0.6, 0.5, 0.2, 1.0],
  bodies: 1,
  growth: 1,
  second: 1,
  sunShade: 1,
};

const NX = 96,
  NY = 48,
  NZ = 96;
const BX = 48,
  BY = 24,
  BZ = 48;
const FX = 32,
  FY = 16,
  FZ = 32;
const TX = 24,
  TY = 12,
  TZ = 24,
  NT = TX * TY * TZ,
  PER = 24;
const MAXB = 4,
  MAXS = 960,
  MAXR = 128,
  NFL = 8;
const KF = 12.8,
  KS = 3.0,
  KB = 2.0;
const GB = 0.5;

export const LIVE_LAYOUT = () => {
  const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  const T = { sampleType: 'float', viewDimension: '3d' };
  return [
    { binding: 20, visibility: V, buffer: { type: 'uniform' } },
    { binding: 21, visibility: V, texture: T },
    { binding: 22, visibility: V, texture: T },
    { binding: 23, visibility: V, texture: T },
  ];
};
export const LIVE_WGSL = `
struct GLU { inv: vec4f, org: vec4f, m0: vec4f, m1: vec4f };
@group(1) @binding(20) var<uniform> glU: GLU;
@group(1) @binding(21) var glVol: texture_3d<f32>;
@group(1) @binding(22) var glCol: texture_3d<f32>;
@group(1) @binding(23) var glAir: texture_3d<f32>;
//
//
//
fn giLive(p: vec3f, n: vec3f, e: vec3f) -> vec3f {
  let u = p * glU.inv.xyz + glU.org.xyz;
  let v = textureSampleLevel(glVol, wSampClamp, u, 0.0);
  let c = textureSampleLevel(glCol, wSampClamp, u, 0.0);
  let k = v.w + dot(v.xyz, n);
  let d = select(max(k, 0.0), min(k, 0.0), v.w < 0.0) - c.x * saturate(0.4 - 0.6 * n.y);
  return e * max(1.0 + d + vec3f(c.y, -0.2972 * c.y - 0.101 * c.z, c.z), vec3f(0.1));
}
fn giLiveSun(p: vec3f) -> f32 { return 1.0 - textureSampleLevel(glCol, wSampClamp, p * glU.inv.xyz + glU.org.xyz, 0.0).a; }
//
fn giLiveAir(p: vec3f) -> f32 { return textureSampleLevel(glAir, wSampClamp, p * glU.inv.xyz + glU.org.xyz, 0.0).r; }
//
fn giLiveGather(r: f32) -> f32 {
  let A = glU.m0; let B = glU.m1;   //
  let w0 = (1.0 - exp(-A.x * A.y)) * B.z;
  if (r <= A.y) { return (1.0 - exp(-A.x * r)) * B.z; }
  let d = r - A.y; let u = min(d / A.z, 1.0);
  let y = A.w * (A.z * u * u * u * (1.0 - 0.5 * u) + max(d - A.z, 0.0));
  let T = (1.0 - B.x) * exp(-y) + B.x * exp(-y * B.y);
  return w0 + (B.w - w0) * (1.0 - pow(max(T, 1e-5), glU.inv.w));
}
`;

const PLAN = [
  0.724, -0.849, 0.418, 0.73, -0.838, 0.419, 0.751, -0.8, 0.424, 0.772, -0.704, 0.417, 0.704, -0.619, 0.375, 0.6,
  -0.566, 0.318, 0.518, -0.508, 0.271, 0.466, -0.417, 0.229, 0.431, -0.335, 0.197, 0.404, -0.266, 0.169, 0.384, -0.208,
  0.145, 0.362, -0.159, 0.121, 0.33, -0.115, 0.098, 0.3, -0.079, 0.078, 0.275, -0.044, 0.063, 0.232, -0.015, 0.047,
  0.179, 0, 0.033, 0.103, -0.005, 0.02, -0.044, -0.053, 0.002,
];
const plan = (x, k) => {
  const f = Math.min(Math.abs(x) * 10, 17.999),
    i = f | 0,
    t = f - i;
  return PLAN[i * 3 + k] * (1 - t) + PLAN[i * 3 + 3 + k] * t;
};
const CUM = [0];
for (let i = 0; i < 720; i++) {
  const x = -1.8 + (i + 0.5) / 200;
  CUM.push(CUM[i] + (plan(x, 0) - plan(x, 1)) / 200);
}
const AREA = CUM[720];
const xAt = (a) => {
  let lo = 0,
    hi = 720;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (CUM[m] < a) lo = m;
    else hi = m;
  }
  return -1.8 + (lo + (a - CUM[lo]) / Math.max(CUM[hi] - CUM[lo], 1e-9)) / 200;
};

const sets = new Map();
function patches(ns, nc) {
  const key = ns * 16 + nc;
  let P = sets.get(key);
  if (P) return P;
  P = new Float32Array(ns * nc * 4);
  let k = 0;
  for (let i = 0; i < ns; i++) {
    const x = xAt((AREA * (i + 0.5)) / ns),
      le = plan(x, 0),
      te = plan(x, 1),
      th = Math.min(plan(x, 2) / Math.max(le - te, 0.05), 0.4) * 0.7;
    for (let j = 0; j < nc; j++) {
      P.set([x, le + ((te - le) * (j + 0.5)) / nc, AREA / (ns * nc), th], k);
      k += 4;
    }
  }
  sets.set(key, P);
  return P;
}

const WX0 = 0.32,
  WDX = (1.86 - 0.32) / 39,
  WN = 40;
function pose(U, w0, x, z, out, o) {
  let y = 0;
  if (w0 >= 0) {
    const ax = Math.abs(x),
      side = x < 0 ? -1 : 1;
    if (ax > WX0) {
      const f = Math.min((ax - WX0) / WDX, WN - 1),
        i = Math.min(f | 0, WN - 2),
        w = f - i,
        k = w0 + ((side > 0 ? 0 : 2 * WN) + 2 * i) * 4;
      const g = (c) => U[k + c] + (U[k + 8 + c] - U[k + c]) * w;
      const tw = g(4),
        pz = g(6),
        dz = z - pz,
        cb = g(7),
        r = Math.min(dz, 0),
        c = 1 / Math.sqrt(1 + tw * tw),
        s = tw * c,
        yy = cb * r * r,
        h = dz * s + yy * c;
      x = (g(0) - g(3) * h) * side;
      y = g(1) + g(2) * h;
      z = pz + (dz - 0.6 * cb * cb * r * r * r) * c - yy * s + g(5);
    }
    x += U[18] * z * z;
    const c = Math.cos(U[17]),
      s = Math.sin(U[17]),
      y2 = c * y - s * z + U[16];
    z = s * y + c * z;
    y = y2;
  }
  out[o] = U[0] * x + U[4] * y + U[8] * z + U[12];
  out[o + 1] = U[1] * x + U[5] * y + U[9] * z + U[13];
  out[o + 2] = U[2] * x + U[6] * y + U[10] * z + U[14];
}

function lobe(k) {
  const I0 = (Math.PI / (2 * k)) * (1 - Math.exp(-2 * k)),
    N = 8000,
    D = [];
  for (let i = 0; i < N; i++) {
    const c = 1 - (2 * (i + 0.5)) / N,
      s = Math.sqrt(1 - c * c),
      t = i * 2.39996323;
    D.push([s * Math.cos(t), c, (Math.exp(k * (c - 1)) * 4 * Math.PI) / N / I0]);
  }
  const E = (c) => {
    const s = Math.sqrt(Math.max(1 - c * c, 0));
    let e = 0;
    for (const d of D) {
      const q = d[0] * s + d[1] * c;
      if (q > 0) e += q * d[2];
    }
    return e;
  };
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
  for (let j = 0; j <= 40; j++) {
    const c = -1 + j / 20,
      e = E(c),
      b = [1, c, c * c, c * c * c];
    for (let u = 0; u < 4; u++) {
      for (let v = 0; v < 4; v++) A[u][v] += b[u] * b[v];
      A[u][4] += b[u] * e;
    }
  }
  for (let u = 0; u < 4; u++)
    for (let v = u + 1; v < 4; v++) {
      const f = A[v][u] / A[u][u];
      for (let w = u; w < 5; w++) A[v][w] -= f * A[u][w];
    }
  const x = [0, 0, 0, 0];
  for (let u = 3; u >= 0; u--) {
    let s = A[u][4];
    for (let v = u + 1; v < 4; v++) s -= A[u][v] * x[v];
    x[u] = s / A[u][u];
  }
  return { I0, c: x, at: (c) => Math.max(x[0] + c * (x[1] + c * (x[2] + c * x[3])), 0) };
}
const LF = lobe(KF),
  LS = lobe(KS),
  LB = lobe(KB);
const f5 = (v) => v.toFixed(5),
  v4 = (a) => `vec4f(${a.map(f5).join(', ')})`,
  v3 = (a) => `vec3f(${a.map(f5).join(', ')})`;

const INV = (() => {
  const [[a, b, c], [d, e, f], [g, h, i]] = [
    [1, LS.at(1), LB.at(-1)],
    [1, LS.at(-1), LB.at(1)],
    [1, LS.at(0), LB.at(0)],
  ];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    det = a * A + b * B + c * C;
  return [
    [A, c * h - b * i, b * f - c * e],
    [B, a * i - c * g, c * d - a * f],
    [C, b * g - a * h, a * e - b * d],
  ].map((r) => r.map((v) => v / det));
})();

const HEAD = (G) => `
struct GLC {
  org: vec4f,    //
  size: vec4f,   //
  cnt: vec4f,    //
  k: vec4f,      //
  k2: vec4f,     //
  k3: vec4f,     //
  body: array<vec4f, ${MAXB * 3}>, //
};
@group(${G}) @binding(0) var<uniform> gc: GLC;
const GF = vec3f(${FX}.0, ${FY}.0, ${FZ}.0);
const GO = vec3f(${NX}.0, ${NY}.0, ${NZ}.0);
const GD = vec3f(${BX}.0, ${BY}.0, ${BZ}.0);
const FI0 = ${f5(LF.I0)}; const FC = ${v4(LF.c)};
const SI0 = ${f5(LS.I0)}; const SC = ${v4(LS.c)};
const BI0 = ${f5(LB.I0)}; const BC = ${v4(LB.c)};
fn gLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn gCub(c: vec4f, x: vec3f) -> vec3f { return max(c.x + x * (c.y + x * (c.z + x * c.w)), vec3f(0.0)); }
`;
const SRCS = `
//
struct GS { p: vec4f, n: vec4f, a: vec4f, b: vec4f };
@group(2) @binding(1) var<uniform> gSrc: array<GS, ${MAXS}>;
`;
const SUN = `
//
fn gSun(p: vec3f) -> vec3f { return clamp(gSunFree(p), vec3f(0.0), vec3f(200.0)); }
`;

const FIT =
  HEAD(2) +
  SUN +
  `
@group(2) @binding(1) var gFloor: texture_2d<f32>;
@group(2) @binding(2) var gOut: texture_storage_3d<rgba16float, write>;
fn gE(g: GI, n: vec3f) -> f32 { return clamp(gLum(giEval(g, n)), 0.0, 1000.0); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uvw = (vec3f(id) + 0.5) / GF;
  var p = gc.org.xyz + uvw * gc.size.xyz;
  p.y = max(p.y, textureSampleLevel(gFloor, linearClamp, uvw.xz, 0.0).r + 0.4);
  let g = giAt(p);
  let ep = vec3f(gE(g, vec3f(1.0, 0.0, 0.0)), gE(g, vec3f(0.0, 1.0, 0.0)), gE(g, vec3f(0.0, 0.0, 1.0)));
  let en = vec3f(gE(g, vec3f(-1.0, 0.0, 0.0)), gE(g, vec3f(0.0, -1.0, 0.0)), gE(g, vec3f(0.0, 0.0, -1.0)));
  let mean = dot(ep + en, vec3f(1.0 / 6.0));
  var ax = ep - en; ax.y = max(ax.y, 0.0) + 0.3 * mean + 1e-4;
  ax = normalize(ax);
  let t1 = normalize(cross(ax, vec3f(0.31, 0.0, 1.0))); let t2 = cross(ax, t1);
  let E = vec3f(gE(g, ax), gE(g, -ax), 0.25 * (gE(g, t1) + gE(g, -t1) + gE(g, t2) + gE(g, -t2)));
  let sun = gLum(gSun(p));
  let open = mix(0.35, 1.0, saturate(gSunShare(g)));
  let fe = vec3f(${f5(LF.at(1))}, ${f5(LF.at(-1))}, ${f5(LF.at(0))});
  let F = min(gc.k.w * sun * open, 0.85 * max(E.x - E.z, 0.0)) / fe.x;
  let R = max(E - F * fe, vec3f(0.0));
  let base = max(dot(${v3(INV[0])}, R), 0.0);
  let s1 = ${f5(LS.at(1))}; let sm = ${f5(LS.at(-1))}; let b1 = ${f5(LB.at(1))}; let bm = ${f5(LB.at(-1))};
  let rest = max(R.xy - base, vec2f(0.0)); let det = s1 * b1 - sm * bm;
  let S = max((rest.x * b1 - rest.y * bm) / det, 0.0); let B = max((rest.y * s1 - rest.x * sm) / det, 0.0);
  let o = vec3i(id);
  textureStore(gOut, o, vec4f(ax, F));
  textureStore(gOut, o + vec3i(0, ${FY}, 0), vec4f(base, S, B, mean));
}`;

const SRC =
  HEAD(2) +
  SRCS +
  SUN +
  `
@group(2) @binding(2) var gOut: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= gc.cnt.y) { return; }
  let s = gSrc[id.x]; let L = frame.sunDir.xyz; let n = s.n.xyz; let p = s.p.xyz;
  if (s.b.w > 1.5) { return; }
  var t: vec3f; var b: vec3f; var x = 0.0;
  if (f32(id.x) < gc.cnt.z) {
    if (s.b.w > 0.5) {
      //
      let q = p + vec3f(0.0, 0.35, 0.0); let g = giAt(q);
      let vis = min(sunShadowTap(q + L * 0.3), gSunShare(g));
      let sun = gSun(q) * vis;
      let lost = sun * (1.0 + gc.k.w * s.n.w) * max(dot(n, L), 0.0);
      t = s.a.rgb * lost * gc.k3.x / PI; b = t;
    } else {
      let g = giAt(p);
      let sun = gSun(p) * min(sunShadowTap(p + L * 0.6), gSunShare(g));
      let nl = dot(n, L);
      t = s.a.rgb * (giEval(g, n) + sun * max(nl, 0.0)) / PI;
      b = s.b.rgb * (giEval(g, -n) + sun * max(-nl, 0.0)) / PI;
    }
  } else {
    let r = s.b.x; let g = giAt(p + vec3f(0.0, 0.4 * r, 0.0));
    let q = p + L * (r * 1.6 + 0.5);
    x = gSunShare(g) * 0.25 * (sunShadowTap(q) + sunShadowTap(q + vec3f(0.5, 0.0, 0.3) * r) + sunShadowTap(q + vec3f(-0.5, 0.0, 0.3) * r) + sunShadowTap(q + vec3f(0.0, 0.0, -0.6) * r));
    let sun = gSun(p) * x;
    let eu = giEval(g, vec3f(0.0, 1.0, 0.0)); let ed = giEval(g, vec3f(0.0, -1.0, 0.0));
    t = s.a.rgb * (0.8 * eu + 0.2 * ed + sun * 0.5) / PI;
    b = s.a.rgb * (0.45 * eu + 0.55 * ed + sun * 0.25) / PI;
  }
  textureStore(gOut, vec2i(i32(id.x), 0), vec4f(clamp(t, vec3f(0.0), vec3f(100.0)), x));
  textureStore(gOut, vec2i(i32(id.x), 1), vec4f(clamp(b, vec3f(0.0), vec3f(100.0)), x));
}`;

const COMMON =
  HEAD(2) +
  SRCS +
  `
@group(2) @binding(2) var gLit: texture_2d<f32>;
@group(2) @binding(3) var gFit: texture_3d<f32>;
@group(2) @binding(4) var gFloor: texture_2d<f32>;
@group(2) @binding(5) var gOut: texture_storage_3d<rgba16float, write>;
@group(2) @binding(6) var gOut2: texture_storage_3d<rgba16float, write>;

fn gFloorAt(p: vec3f) -> f32 { return textureSampleLevel(gFloor, linearClamp, (p.xz - gc.org.xz) / gc.size.xz, 0.0).r; }
fn gFitAt(u: vec3f, k: f32) -> vec4f { return textureSampleLevel(gFit, linearClamp, vec3f(u.x, (clamp(u.y * GF.y, 0.5, GF.y - 0.5) + k * GF.y) / (2.0 * GF.y), u.z), 0.0); }
fn gLift(p: vec3f) -> vec3f { return vec3f(p.x, max(p.y, gFloorAt(p) + 0.15), p.z); }
fn gOpen(x: vec3f) -> f32 { return saturate(0.5 + (x.y - gFloorAt(x)) / 0.8); }
fn gVis(p: vec3f, c: vec3f, n: i32) -> f32 {
  var v = 1.0;
  for (var i = 1; i <= n; i++) { v = min(v, gOpen(mix(p, c, (f32(i) - 0.25) / (f32(n) + 0.5)))); }
  return v;
}
struct GM { base: f32, f: f32, s: f32, b: f32, ax: vec3f, ep: vec3f, en: vec3f, bp: vec3f, bn: vec3f, mean: f32, ok: f32 };
fn gModel(u: vec3f) -> GM {
  let a = gFitAt(u, 0.0); let c = gFitAt(u, 1.0);
  let f = max(a.w, 0.0); let base = max(c.x, 0.0); let s = max(c.y, 0.0); let b = max(c.z, 0.0);
  var m: GM;
  m.ax = normalize(a.xyz + vec3f(0.0, 1e-4, 0.0));
  m.base = base / PI; m.f = f / FI0; m.s = s / SI0; m.b = b / BI0; m.mean = max(c.w, 0.1);
  let lo = vec3f(max(0.3 * c.w, 0.15));
  m.ok = smoothstep(0.03, 0.2, c.w);
  m.bp = b * gCub(BC, -m.ax); m.bn = b * gCub(BC, m.ax);
  m.ep = max(base + f * gCub(FC, m.ax) + s * gCub(SC, m.ax) + m.bp, lo);
  m.en = max(base + f * gCub(FC, -m.ax) + s * gCub(SC, -m.ax) + m.bn, lo);
  return m;
}
//
fn gRad(m: GM, w: vec3f) -> vec2f {
  let c = dot(w, m.ax);
  return vec2f(m.f * exp(${KF.toFixed(1)} * (c - 1.0)), m.base + m.s * exp(${KS.toFixed(1)} * (c - 1.0)) + m.b * exp(${KB.toFixed(1)} * (-c - 1.0)));
}
const GB = ${GB.toFixed(2)};
//
fn gRamp(rp0: vec3f, rn0: vec3f) -> vec4f {
  let rp = clamp(rp0, vec3f(-1.0), vec3f(2.0)); let rn = clamp(rn0, vec3f(-1.0), vec3f(2.0));
  let g = (rp - rn) * 0.5; let gl = length(g);
  if (!(gl > 1e-6)) { return vec4f(0.0); }
  let sg = select(1.0, -1.0, rp.x + rp.y + rp.z + rn.x + rn.y + rn.z < 0.0);
  let a = g * (sg / gl);
  let hp = saturate((a + GB) / (1.0 + GB)); let hn = saturate((GB - a) / (1.0 + GB));
  let wt = vec3f(1.0, 3.0, 1.0);
  let F = (dot(wt * hp, rp) + dot(hn, rn)) / max(dot(wt * hp, hp) + dot(hn, hn), 1e-4);
  return vec4f(a, GB) * (clamp(F, -1.0, 2.0) / (1.0 + GB));
}
`;

const BODY =
  COMMON +
  SUN +
  `
@group(2) @binding(7) var gAir: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uvw = (vec3f(id) + 0.5) / GD;
  let p0 = gc.org.xyz + uvw * gc.size.xyz;
  let p = gLift(p0);
  let m = gModel(uvw);
  let L = frame.sunDir.xyz;
  var dp = vec3f(0.0); var dn = vec3f(0.0); var sp = vec3f(0.0); var sn = vec3f(0.0);
  var air = 0.0; var airRet = 0.0; var beam = 0.0;
  for (var b = 0; b < i32(gc.cnt.x); b++) {
    let C = gc.body[b * 3]; let I = gc.body[b * 3 + 1]; let U = gc.body[b * 3 + 2].xyz;
    let v0 = C.xyz - p; let d0 = length(v0);
    if (d0 > gc.k.y) { continue; }
    let edge = 1.0 - smoothstep(gc.k.y * 0.6, gc.k.y, d0);
    let h = dot(v0, U); let lat = length(v0 - U * h);
    let own = smoothstep(0.0, 1.0, max((abs(h) - 0.6 * I.z) / I.z, (lat - C.w) / I.z));
    let fade = own * edge;
    if (fade > 0.0) {
      //
      let vis = fade * gVis(p, C.xyz, i32(gc.k2.y));
      let T = exp(-gc.size.w * d0);
      let i0 = i32(I.x);
      let soft = 0.12 * d0;
      let inCol = length(v0 - L * dot(v0, L)) < C.w + 2.5 * soft + 0.5;
      for (var i = i0; i < i0 + i32(I.y); i++) {
        let P = gSrc[i].p; let N = gSrc[i].n;
        let v = P.xyz - p; let d2 = dot(v, v); let w = v * inverseSqrt(max(d2, 1e-6));
        let c = dot(w, N.xyz);
        let a = P.w * sqrt(c * c + N.w * N.w * (1.0 - c * c));
        let om = a / (d2 + a / PI) * vis;
        let r = gRad(m, w);
        let e = (r.x + r.y * T) * om;
        let lb = textureLoad(gLit, vec2i(i, select(0, 1, c > 0.0)), 0).rgb * (om * T);
        let x = gLum(lb) - e;
        dp += x * max(w, vec3f(0.0)); dn += x * max(-w, vec3f(0.0));
        airRet += gLum(lb); air += e;
        //
        let al = dot(v, L);
        if (inCol && al > 0.0) {
          let pr = v - L * al; let pa = P.w * max(abs(dot(N.xyz, L)), 0.15);
          let s2 = pa / PI + soft * soft;
          beam += pa / (PI * s2) * exp(-dot(pr, pr) / s2) * fade;
        }
      }
    }
    if (gc.k2.x > 0.0) {
      let f0 = i32(I.w);
      for (var j = 0; j < i32(gc.k3.y); j++) {
        let i = f0 + j; let P = gSrc[i].p; let N = gSrc[i].n.xyz;
        let v = P.xyz - p; let d2 = dot(v, v); let w = v * inverseSqrt(max(d2, 1e-6));
        let c = max(-dot(w, N), 0.0);
        let e = gLum(textureLoad(gLit, vec2i(i, 0), 0).rgb) * (P.w * c / (d2 + P.w / PI + 0.5)) * edge * gc.k2.x * exp(-gc.size.w * sqrt(d2));
        sp += e * max(w, vec3f(0.0)); sn += e * max(-w, vec3f(0.0));
        air += e;
      }
    }
  }
  //
  textureStore(gOut, vec3i(id), gRamp(dp / m.ep, dn / m.en) * m.ok);
  textureStore(gOut2, vec3i(id), vec4f(min(min(sn.y, 0.7 * m.bn.y) / m.en.y, 1.0) * m.ok, 0.0, 0.0, 0.0));
  //
  let sun = gLum(gSun(p)) * 0.25;
  let tot = sun + m.mean;
  let ch = (airRet - air) * 0.25 - min(beam, 1.0) * sun;
  textureStore(gAir, vec3i(id), vec4f(clamp(ch / tot, -1.0, 1.0) * m.ok, 0.0, 0.0, 0.0));
}`;

const GROW =
  COMMON +
  `
@group(2) @binding(7) var gTile: texture_3d<u32>;
@group(2) @binding(8) var<uniform> gRod: array<vec4f, ${MAXR * 2}>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uvw = (vec3f(id) + 0.5) / GO;
  let tc = vec3i(uvw * vec3f(${TX}.0, ${TY}.0, ${TZ}.0));
  var first = textureLoad(gTile, tc, 0);
  if (first.x == 0u || gc.cnt.w < 0.5) { textureStore(gOut, vec3i(id), vec4f(0.0)); textureStore(gOut2, vec3i(id), vec4f(0.0)); return; }
  let p0 = gc.org.xyz + uvw * gc.size.xyz; let fl = gFloorAt(p0);
  //
  if (p0.y < fl - 2.5) { textureStore(gOut, vec3i(id), vec4f(0.0)); textureStore(gOut2, vec3i(id), vec4f(0.0)); return; }
  let p = vec3f(p0.x, max(p0.y, fl + 0.15), p0.z);
  let m = gModel(uvw);
  let R = gc.k.z; let L = frame.sunDir.xyz;
  var dp = vec3f(0.0); var dn = vec3f(0.0); var cp = vec3f(0.0); var cn = vec3f(0.0);
  var ret = vec3f(0.0); var call = 0.0; var tau = 0.0;
  for (var k = 0; k < ${PER}; k++) {
    if (k > 0 && (k & 3) == 0) { first = textureLoad(gTile, tc + vec3i(0, (k >> 2) * ${TY}, 0), 0); }
    let e = first[k & 3];
    if (e == 0u) { break; }
    let A = gRod[(e - 1u) * 2u]; let B = gRod[(e - 1u) * 2u + 1u];
    let v0 = A.xyz - p; let d0 = length(v0);
    let r = A.w;
    let al0 = dot(v0, L);
    let near = d0 < R + r;
    let lit = B.z > 0.0 && al0 > -r && al0 < 5.5 && length(v0 - L * al0) < r * 1.6 + 0.2 + 0.1 * max(al0, 0.0);
    if (!near && !lit) { continue; }
    let i0 = i32(B.x);
    let lt = textureLoad(gLit, vec2i(i0, 0), 0); let lb = textureLoad(gLit, vec2i(i0, 1), 0).rgb;
    //
    let outer = smoothstep(0.6 * r, 1.3 * r, d0);
    var keep = (1.0 - smoothstep(R * 0.5, R, max(d0 - r, 0.0))) * mix(gc.k.x, 1.0, outer);
    if (near && d0 > 1.5 * r) { keep *= mix(1.0, gOpen(mix(p, A.xyz, 0.4)), smoothstep(1.5 * r, 2.5 * r, d0)); }
    for (var i = i0 + 1; i < i0 + i32(B.y); i++) {
      let P = gSrc[i].p; let N = gSrc[i].n; let op = gSrc[i].a.w; let rl = gSrc[i].b.x;
      let v = P.xyz - p; let d2 = dot(v, v); let d = sqrt(max(d2, 1e-6)); let w = v / d;
      if (near) {
        let a = P.w * mix(1.0, 0.35 + 0.65 * abs(dot(w, N.xyz)), N.w);
        let om = a / (d2 + rl * rl) * op * keep;
        let q = gRad(m, w); let lr = mix(lb, lt.rgb, 0.5 - 0.5 * w.y) * om; let ll = gLum(lr); let x = ll - (q.x + q.y) * om;
        let u = max(w, vec3f(0.0)); let l = max(-w, vec3f(0.0));
        dp += x * u; dn += x * l; cp += om * u; cn += om * l;
        ret += lr - ll; call += om;
      }
      if (lit) {
        let al = dot(v, L);
        let pr = v - L * al;
        let pa = P.w * mix(1.0, 0.35 + 0.65 * abs(dot(L, N.xyz)), N.w);
        let s2 = rl * rl + 0.01 * max(al, 0.0) * max(al, 0.0) + 0.01;
        tau += op * pa / (PI * s2) * exp(-dot(pr, pr) / s2) * smoothstep(0.0, rl, al) * (1.0 - smoothstep(3.0, 5.0, al)) * B.z * mix(gc.k.x, 1.0, smoothstep(0.5 * r, 1.2 * r, al0));
      }
    }
  }
  cp = max(cp / PI, vec3f(1e-4)); cn = max(cn / PI, vec3f(1e-4));
  call = max(call / (2.0 * PI), 1e-4);
  textureStore(gOut, vec3i(id), gRamp(dp * (1.0 - exp(-cp)) / cp / m.ep, dn * (1.0 - exp(-cn)) / cn / m.en) * m.ok);
  let back = ret * ((1.0 - exp(-call)) / call) * 0.3 / max(m.mean, 0.5);
  let bk = clamp(back, vec3f(-0.2), vec3f(0.3)) * m.ok;
  textureStore(gOut2, vec3i(id), vec4f(0.0, bk.r, bk.b, (1.0 - exp(-tau)) * gc.k2.z));
}`;

const RESOLVE =
  HEAD(0) +
  `
@group(0) @binding(1) var gB: texture_3d<f32>;
@group(0) @binding(2) var gB2: texture_3d<f32>;
@group(0) @binding(3) var gG: texture_3d<f32>;
@group(0) @binding(4) var gG2: texture_3d<f32>;
@group(0) @binding(5) var gA: texture_3d<f32>;
@group(0) @binding(6) var gS: sampler;
@group(0) @binding(7) var gOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var gOut2: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var gOut3: texture_storage_3d<rgba16float, write>;
fn gSafe(v: vec4f) -> vec4f {
  let bad = (bitcast<vec4u>(v) & vec4u(0x7f800000u)) == vec4u(0x7f800000u);
  return select(clamp(v, vec4f(-8.0), vec4f(8.0)), vec4f(0.0), any(bad));
}
fn gRim(uvw: vec3f) -> f32 { let edge = min(uvw, 1.0 - uvw) * gc.size.xyz; return saturate((min(edge.x, min(edge.y, edge.z)) - 0.4) / 1.5); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uvw = (vec3f(id) + 0.5) / GO;
  let rim = gRim(uvw); let k = gc.org.w * rim;
  let b = gSafe(textureSampleLevel(gB, gS, uvw, 0.0)); let g = gSafe(textureLoad(gG, vec3i(id), 0));
  let v = (b + g) * k;
  //
  let l = length(v.xyz); let sg = select(1.0, -1.0, v.w < 0.0); let F0 = max(sg * v.w + l, 0.0);
  let lim = select(1.0, 0.85, sg < 0.0);
  let F = lim * tanh(min(F0 / lim, 8.0));
  textureStore(gOut, vec3i(id), gSafe(vec4f(v.xyz / max(l, 1e-6), sg * ${GB.toFixed(2)}) * (F / ${(1 + GB).toFixed(2)})));
  let c2 = gSafe(textureLoad(gG2, vec3i(id), 0));
  let c = (gSafe(textureSampleLevel(gB2, gS, uvw, 0.0)).rgb + c2.rgb) * k;
  textureStore(gOut2, vec3i(id), gSafe(vec4f(0.6 * tanh(min(c.x / 0.6, 8.0)), clamp(c.yz, vec2f(-0.3), vec2f(0.5)), c2.a * rim * step(1e-4, gc.org.w))));
}
@compute @workgroup_size(4, 4, 4) fn air(@builtin(global_invocation_id) id: vec3u) {
  let uvw = (vec3f(id) + 0.5) / GD;
  let a = gSafe(textureLoad(gA, vec3i(id), 0)).r * gc.org.w * gc.k2.w * gRim(uvw);
  textureStore(gOut3, vec3i(id), vec4f(clamp(a, -0.95, 1.0), 0.0, 0.0, 0.0));
}`;

function crowns(shot) {
  const rods = [];
  let cur = null;
  (shot.nodes || []).forEach((n, i) => {
    if (!n?.root || !n.ax) return;
    const same =
      cur &&
      (n.grp !== undefined
        ? cur.grp === n.grp
        : cur.clump === n.clump && Math.hypot(n.root[0] - cur.root[0], n.root[2] - cur.root[2]) < 0.01);
    if (!same)
      rods.push(
        (cur = {
          grp: n.grp,
          clump: n.clump,
          stand: n.stand,
          root: n.root,
          ax: n.ax,
          len: n.len || 1,
          fan: n.kind === 'fan' || !!n.face,
          face: n.face || [0, 1, 0],
          limbs: [],
        }),
      );
    cur.limbs.push({ i, lc: n.lc || n.ax.map((v) => v * cur.len * 0.65) });
  });
  const sites = shot.sites || [];
  let col = [0.25, 0.12, 0.06],
    clump,
    site = null;
  for (const r of rods) {
    if (r.clump !== clump) {
      clump = r.clump;
      site =
        sites.find(
          (s) => s.root && Math.hypot(s.root[0] - r.root[0], s.root[1] - r.root[1], s.root[2] - r.root[2]) < 0.05,
        ) || null;
      if (site?.colors?.length) {
        const c = site.colors[Math.min(1, site.colors.length - 1)],
          l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        col = [0, 1, 2].map((e) => l + (c[e] - l));
      }
    }
    r.col = col;
    r.site = site;
    r.known = !!site || !sites.length;
    const L = r.len,
      n = r.limbs.length,
      mean = [0, 1, 2].map((e) => r.limbs.reduce((a, l) => a + l.lc[e], 0) / n);
    if (r.fan)
      r.limbs.forEach((l, j) => {
        l.a = j ? 0.55 * (0.6 * L) ** 2 * 0.7 : 0.55 * L * L;
      });
    else {
      const spread =
        r.limbs.reduce((a, l) => a + Math.hypot(l.lc[0] - mean[0], l.lc[1] - mean[1], l.lc[2] - mean[2]), 0) / n;
      const R = Math.min(Math.max(spread + 0.18 * L, 0.3 * L), 0.5 * L);
      r.limbs.forEach((l) => {
        l.a = (1.3 * Math.PI * R * R) / n;
      });
    }
    r.area = r.limbs.reduce((a, l) => a + l.a, 0);
    r.rad = Math.sqrt(r.area / Math.PI);
    r.c = [0, 1, 2].map((e) => r.root[e] + mean[e]);
    for (const l of r.limbs) {
      l.w = Math.min(Math.max((l.lc[0] * r.ax[0] + l.lc[1] * r.ax[1] + l.lc[2] * r.ax[2]) / L, 0), 1);
      l.r = Math.max(Math.sqrt(l.a / Math.PI), 0.15);
    }
  }
  return rods.filter((r) => r.known).slice(0, MAXR);
}

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
const half = (v) => {
  f32[0] = v;
  const i = u32[0],
    e = ((i >> 23) & 255) - 112;
  return e <= 0 ? 0 : ((i >> 16) & 0x8000) | (Math.min(e, 30) << 10) | ((i >> 13) & 1023);
};

export function createLive(ctx, host = {}) {
  const { engine, shared } = ctx,
    d = ctx.device || engine.device;
  const o = { ...LIVE, ...(host.S?.live || {}) };
  if (host.S) host.S.live = o;
  const trash = [],
    keep = (x) => (trash.push(x), x);
  const TU = GPUTextureUsage,
    U3 = TU.STORAGE_BINDING | TU.TEXTURE_BINDING;
  const tex = (size, label, usage = U3, format = 'rgba16float', dimension = '3d') =>
    keep(d.createTexture({ label, size, dimension, format, usage }));
  const O3 = [NX, NY, NZ],
    B3 = [BX, BY, BZ];
  const T = {
    vol: tex(O3, 'gi.live', U3 | TU.COPY_SRC),
    col: tex(O3, 'gi.liveCol', U3 | TU.COPY_SRC),
    air: tex(B3, 'gi.liveAir', U3 | TU.COPY_SRC),
    b: tex(B3, 'gi.liveB'),
    b2: tex(B3, 'gi.liveB2'),
    a: tex(B3, 'gi.liveA'),
    g: tex(O3, 'gi.liveG'),
    g2: tex(O3, 'gi.liveG2'),
    fit: tex([FX, FY * 2, FZ], 'gi.liveFit'),
    lit: tex([MAXS, 2], 'gi.liveLit', U3, 'rgba16float', '2d'),
    floor: tex([NX, NZ], 'gi.liveFloor', TU.TEXTURE_BINDING | TU.COPY_DST, 'r16float', '2d'),
    tile: tex([TX, (TY * PER) / 4, TZ], 'gi.liveTiles', TU.TEXTURE_BINDING | TU.COPY_DST, 'rgba16uint'),
  };
  const V = Object.fromEntries(Object.entries(T).map(([k, t]) => [k, t.createView()]));
  const ub = (n, label) =>
    keep(d.createBuffer({ label, size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  const H0 = 24,
    NC = H0 + MAXB * 12,
    C = new Float32Array(NC),
    S = new Float32Array(MAXS * 16),
    RD = new Float32Array(MAXR * 8);
  const recvU = ub(64, 'gi.liveU'),
    cu = ub(NC * 4, 'gi.liveC'),
    su = ub(S.byteLength, 'gi.liveSrc'),
    ru = ub(RD.byteLength, 'gi.liveRods');
  d.queue.writeBuffer(recvU, 0, new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 0.09, 6, 3, 0.2, 0.7, 0.14, 0.7, 1]));
  let q = 0,
    driven = false,
    fixed = null;
  try {
    const s = new URLSearchParams(globalThis.location?.search || '').get('q');
    if (s !== null && s !== '' && Number.isFinite(+s)) fixed = Math.min(1, Math.max(0, +s));
  } catch {}
  if (Number.isFinite(ctx.options?.q)) fixed = Math.min(1, Math.max(0, ctx.options.q));
  const consumer = {
    name: 'gi',
    kind: 'gi',
    cost: [
      [0, 0],
      [0.5, 0.19],
      [1, 0.29],
    ],
    weight: 1,
    min: 0,
    max: 1,
    apply(v) {
      driven = true;
      q = Math.min(1, Math.max(0, +v || 0));
    },
  };
  let P = null,
    box = null,
    boxes = null,
    mod = null,
    nS = 0,
    nB = 0,
    nR = 0,
    g0 = 0,
    dead = false,
    fitKey = '',
    nfl = 4,
    med = null;
  const L = Array.from(engine.sunDirWater());
  const wgsl = () => (host.wgsl ? host.wgsl() : engine.sharedWGSL());
  const K = {
    u: { buffer: {} },
    t2: { texture: {} },
    t3: { texture: { viewDimension: '3d' } },
    i3: { texture: { sampleType: 'uint', viewDimension: '3d' } },
    s: { sampler: {} },
    w2: { storageTexture: { format: 'rgba16float' } },
    w3: { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
  };
  function mk(code, label, kinds, res, pre, entries = ['main']) {
    const bgl = d.createBindGroupLayout({
      entries: kinds.map((k, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...K[k] })),
    });
    const layout = d.createPipelineLayout({ bindGroupLayouts: [...pre, bgl] });
    const module = d.createShaderModule({ label, code });
    module.getCompilationInfo?.().then((i) => {
      for (const m of i.messages)
        if (m.type === 'error') console.error(`WGSL error in ${label}: ${m.lineNum} ${m.message}`);
    });
    const ps = entries.map((entryPoint) => d.createComputePipeline({ label, layout, compute: { module, entryPoint } }));
    return {
      p: ps[0],
      p2: ps[1],
      g: d.createBindGroup({
        layout: bgl,
        entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      }),
    };
  }
  function pipes() {
    d.pushErrorScope('validation');
    const base = wgsl();
    const free =
      /fn wSunBase\(/.test(base) && /wSunBase\(worldPos\) \* \(LU\.gb\.y/.test(base)
        ? 'wSunBase(p) * LU.gb.y'
        : 'sunIrradiance(p)';
    const sh =
      base +
      `\nfn gSunFree(p: vec3f) -> vec3f { return ${free}; }\nfn gSunShare(g: GI) -> f32 { return ${/fn\s+giSunShare\s*\(/.test(base) ? 'giSunShare(g)' : '1.0'}; }\n`;
    const pre = [engine.frameBGL, engine.lightBGL],
      com = ['u', 'u', 't2', 't3', 't2', 'w3', 'w3'],
      res = [cu, su, V.lit, V.fit, V.floor];
    P = {
      fit: mk(sh + FIT, 'gi.liveFit', ['u', 't2', 'w3'], [cu, V.floor, V.fit], pre),
      src: mk(sh + SRC, 'gi.liveSrc', ['u', 'u', 'w2'], [cu, su, V.lit], pre),
      body: mk(sh + BODY, 'gi.liveBodies', [...com, 'w3'], [...res, V.b, V.b2, V.a], pre),
      grow: mk(sh + GROW, 'gi.liveGrowth', [...com, 'i3', 'u'], [...res, V.g, V.g2, V.tile, ru], pre),
      res: mk(
        RESOLVE,
        'gi.liveResolve',
        ['u', 't3', 't3', 't3', 't3', 't3', 's', 'w3', 'w3', 'w3'],
        [cu, V.b, V.b2, V.g, V.g2, V.a, engine.samplers.linearClamp, V.vol, V.col, V.air],
        [],
        ['main', 'air'],
      ),
    };
    d.popErrorScope().then((e) => {
      if (e) {
        console.error('gi.live off:', e.message);
        dead = true;
        P = null;
      }
    });
  }
  const surf = (x, z) => {
    try {
      return shared?.reef?.surfaceAt?.(x, z) || null;
    } catch {
      return null;
    }
  };
  const topAt = (x, z) => {
    try {
      const y = shared?.cut?.canyon?.topAt?.(x, z);
      if (Number.isFinite(y)) return y;
    } catch {}
    const s = surf(x, z);
    if (s && Number.isFinite(s.y)) return s.y;
    return ctx.layout?.macroHeight?.(x, z) ?? -14;
  };
  function makeBox(t0, t1, shot) {
    const cut = shared?.cut,
      pts = [];
    for (let i = 0; i < 16; i++) {
      const t = t0 + ((i + 0.5) / 16) * (t1 - t0);
      let cam = null;
      try {
        cam = cut?.camera?.(t) || shared?.cameraAt?.(t);
      } catch {}
      if (!cam?.position) continue;
      const c = cam.position,
        f = [cam.target[0] - c[0], cam.target[2] - c[2]],
        fl = Math.hypot(...f) || 1;
      pts.push([c[0], c[1], c[2]], [c[0] + (f[0] / fl) * 12, c[1], c[2] + (f[1] / fl) * 12]);
      for (const s of [-1, 1])
        pts.push([c[0] + (f[0] * 9 - s * f[1] * 6) / fl, c[1], c[2] + (f[1] * 9 + s * f[0] * 6) / fl]);
      try {
        for (const b of cut?.bodies?.(t) || [])
          if (b?.pos && Math.hypot(b.pos[0] - c[0], b.pos[2] - c[2]) < 13) pts.push(b.pos);
      } catch {}
    }
    const rods = shot?.nodes?.length ? crowns(shot) : [];
    for (const r of rods) if ((r.site?.d ?? 0) < 18) pts.push(r.c);
    if (!pts.length) pts.push(engine.camera.position);
    const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))),
      hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
    const size = [Math.min(Math.max(hi[0] - lo[0] + 6, 14), 26), 0, Math.min(Math.max(hi[2] - lo[2] + 6, 14), 26)];
    const org = [(lo[0] + hi[0]) / 2 - size[0] / 2, 0, (lo[2] + hi[2]) / 2 - size[2] / 2];
    const H = new Float32Array(NX * NZ),
      A = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const x = org[0] + ((i + 0.5) / NX) * size[0],
          z = org[2] + ((j + 0.5) / NZ) * size[2],
          k = j * NX + i;
        H[k] = topAt(x, z);
        if (i & 3 || j & 3) A[k] = A[(j & ~3) * NX + (i & ~3)];
        else {
          const s = surf(x, z);
          A[k] = s ? (Math.abs(s.y - H[k]) > 0.5 ? 0 : (s.sand ?? (s.kind === 'sand' ? 1 : 0))) : 0.3;
        }
      }
    const sorted = Array.from(H).sort((a, b) => a - b);
    org[1] = Math.max(sorted[Math.floor(sorted.length * 0.03)] - 1.0, lo[1] - 8);
    size[1] = Math.min(Math.max(hi[1] + 2.5 - org[1], 9), 14);
    const B = { org, size, H, A, h16: Uint16Array.from(H, half), rods, shot };
    B.tiles = tiles(B);
    return B;
  }
  const cellOf = (x, z) =>
    Math.min(NZ - 1, Math.max(0, Math.floor(((z - box.org[2]) / box.size[2]) * NZ))) * NX +
    Math.min(NX - 1, Math.max(0, Math.floor(((x - box.org[0]) / box.size[0]) * NX)));
  function tiles(B) {
    const out = new Uint16Array(NT * PER),
      cell = [B.size[0] / TX, B.size[1] / TY, B.size[2] / TZ];
    const ext = B.rods.map((r) => {
      const m = o.reach + r.rad * 0.8 + 0.35 * r.len,
        lo = r.c.map((v) => v - m),
        hi = r.c.map((v) => v + m);
      for (let e = 0; e < 3; e++) {
        const s = r.c[e] - L[e] * 5;
        lo[e] = Math.min(lo[e], s - r.rad * 1.5);
        hi[e] = Math.max(hi[e], s + r.rad * 1.5);
      }
      return [lo, hi];
    });
    for (let z = 0; z < TZ; z++)
      for (let y = 0; y < TY; y++)
        for (let x = 0; x < TX; x++) {
          const c = [x, y, z].map((v, e) => B.org[e] + (v + 0.5) * cell[e]),
            near = [];
          B.rods.forEach((r, i) => {
            const [lo, hi] = ext[i];
            for (let e = 0; e < 3; e++) if (c[e] + cell[e] / 2 < lo[e] || c[e] - cell[e] / 2 > hi[e]) return;
            near.push([Math.hypot(r.c[0] - c[0], r.c[1] - c[1], r.c[2] - c[2]), i]);
          });
          near.sort((a, b) => a[0] - b[0]);
          for (let k = 0; k < Math.min(PER, near.length); k++)
            out[((z * TY * (PER / 4) + (k >> 2) * TY + y) * TX + x) * 4 + (k & 3)] = near[k][1] + 1;
        }
    return out;
  }
  function setup() {
    const cut = shared?.cut,
      D = cut?.duration || engine.duration || 36,
      sg = shared?.surge?.shots || [];
    const shots = cut?.shots?.length ? cut.shots.map((s) => [s.start, s.end]) : [[0, D]];
    boxes = shots.map(([a, b]) => makeBox(a, b, sg.find((s) => s.sh && Math.abs(s.sh.t0 - a) < 0.5) || null));
    const w = host.water || shared?.water?.optics || {};
    C[7] = w.Kd?.[2] ?? 0.07;
    const c = w.cEff?.[2] ?? 0.09,
      V0 = host.S?.vista;
    if (V0 && V0.on > 0) {
      const bl = Math.min(1, Math.max(0, ((V0.strength ?? 0.05) - 0.05) / 0.06)),
        g = (k, d0) => {
          const v = V0.by?.[k];
          return v ? v[0] + (v[1] - v[0]) * bl : (V0[k] ?? d0);
        };
      med = [
        g('back', 2),
        c,
        V0.onset ?? 6,
        Math.max(g('ease', 3), 0.1),
        g('k', 0.2),
        g('fwd', 0.7),
        g('fwdK', 0.14),
        g('nearS', 0.7),
        g('vInf', 1),
      ];
    } else med = [1, c, 200, 1, 0.1, 0, 1, 1, 1];
  }
  function use(B) {
    box = B;
    d.queue.writeTexture({ texture: T.floor }, B.h16, { bytesPerRow: NX * 2 }, [NX, NZ]);
    d.queue.writeTexture({ texture: T.tile }, B.tiles, { bytesPerRow: TX * 8, rowsPerImage: (TY * PER) / 4 }, [
      TX,
      (TY * PER) / 4,
      TZ,
    ]);
    const inv = B.size.map((s) => 1 / s);
    d.queue.writeBuffer(
      recvU,
      0,
      new Float32Array([...inv, med[0], ...B.org.map((v, i) => -v * inv[i]), 0, ...med.slice(1)]),
    );
    C.set(B.org, 0);
    C.set(B.size, 4);
    fitKey = '';
  }
  const put = (x, y, z, a, nx, ny, nz, w, r0, g0_, b0, op, r1, g1, b1, w1) => {
    const k = nS++ * 16;
    S[k] = x;
    S[k + 1] = y;
    S[k + 2] = z;
    S[k + 3] = a;
    S[k + 4] = nx;
    S[k + 5] = ny;
    S[k + 6] = nz;
    S[k + 7] = w;
    S[k + 8] = r0;
    S[k + 9] = g0_;
    S[k + 10] = b0;
    S[k + 11] = op;
    S[k + 12] = r1;
    S[k + 13] = g1;
    S[k + 14] = b1;
    S[k + 15] = w1;
  };
  const flat = new Float32Array(16),
    T9 = new Float32Array(9);
  function bodies(t) {
    if (!mod) mod = engine.modules.find((m) => m.name === 'manta') || null;
    if (!mod) return;
    const list = mod.lightBodies?.() || (mod.lightBody ? [mod.lightBody] : []);
    let cutB = null;
    if (!list.length || !list[0]?.pose) {
      try {
        cutB = shared?.cut?.bodies?.(t) || null;
      } catch {}
    }
    const count = Math.min(MAXB, list.length || cutB?.length || 0);
    const set = patches(6 + 2 * Math.round(9 * q), q < 0.5 ? 2 : 3),
      be = o.belly,
      bk = o.back;
    nfl = 4 + Math.round(4 * q);
    for (let b = 0; b < count; b++) {
      let U = list[b]?.pose,
        w0 = list[b]?.wing0 ?? -1;
      if (!U) {
        const B = cutB?.[b],
          p = list[b]?.p || B?.pos;
        if (!p) continue;
        const f = B?.fwd || [0, 0, 1],
          u = list[b]?.up || B?.up || [0, 1, 0],
          s = list[b]?.r ? list[b].r / 1.98 : (B?.span || 3.6) / 3.6;
        const l = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]],
          ll = Math.hypot(...l) || 1;
        for (let e = 0; e < 3; e++) {
          flat[e] = (l[e] / ll) * s;
          flat[4 + e] = u[e] * s;
          flat[8 + e] = f[e] * s;
          flat[12 + e] = p[e];
        }
        U = flat;
        w0 = -1;
      }
      let out = 0;
      for (let e = 0; e < 3; e++) {
        const x = U[12 + e] - box.org[e];
        out = Math.max(out, -x, x - box.size[e]);
      }
      if (out > o.far * 0.7) continue;
      const s = Math.hypot(U[0], U[1], U[2]) || 1,
        i0 = nS;
      for (let i = 0; i < set.length; i += 4) {
        const x = set[i],
          z = set[i + 1];
        pose(U, w0, x, z, T9, 0);
        pose(U, w0, x + 0.05, z, T9, 3);
        pose(U, w0, x, z + 0.05, T9, 6);
        const ux = T9[3] - T9[0],
          uy = T9[4] - T9[1],
          uz = T9[5] - T9[2],
          vx = T9[6] - T9[0],
          vy = T9[7] - T9[1],
          vz = T9[8] - T9[2];
        const nx = vy * uz - vz * uy,
          ny = vz * ux - vx * uz,
          nz = vx * uy - vy * ux,
          nl = Math.hypot(nx, ny, nz) || 1;
        put(
          T9[0],
          T9[1],
          T9[2],
          set[i + 2] * s * s,
          nx / nl,
          ny / nl,
          nz / nl,
          set[i + 3],
          bk,
          bk,
          bk * 1.1,
          1,
          be * 1.05,
          be,
          be * 0.94,
          0,
        );
      }
      const n = nS - i0,
        f0 = nS;
      const facing = Math.max(Math.abs((U[4] * L[0] + U[5] * L[1] + U[6] * L[2]) / s), 0.15),
        fs = patches(nfl, 1);
      for (let j = 0; j < nfl; j++) {
        pose(U, w0, fs[j * 4], fs[j * 4 + 1], T9, 0);
        let h = 0.5,
          k = 0;
        for (; h < 16; h += 0.4) {
          k = cellOf(T9[0] - L[0] * h, T9[2] - L[2] * h);
          if (T9[1] - L[1] * h < box.H[k]) break;
        }
        const x = T9[0] - L[0] * h,
          z = T9[2] - L[2] * h,
          y = Math.min(box.H[k], T9[1] - 0.3);
        const inside =
          x > box.org[0] && z > box.org[2] && x < box.org[0] + box.size[0] && z < box.org[2] + box.size[2] && h < 16;
        const sd = box.A[k],
          al = o.reef + (o.sand - o.reef) * sd;
        const pa = AREA * s * s * facing,
          cover = pa / (pa + Math.PI * (0.28 * h) ** 2);
        put(
          x,
          y,
          z,
          inside ? pa / nfl / Math.max(L[1], 0.4) : 0,
          0,
          1,
          0,
          cover,
          al * 1.1,
          al,
          al * 0.85,
          1,
          0,
          0,
          0,
          1,
        );
      }
      const c = H0 + nB * 12;
      C[c] = U[12];
      C[c + 1] = U[13];
      C[c + 2] = U[14];
      C[c + 3] = 1.8 * s;
      C[c + 4] = i0;
      C[c + 5] = n;
      C[c + 6] = s;
      C[c + 7] = f0;
      C[c + 8] = U[4] / s;
      C[c + 9] = U[5] / s;
      C[c + 10] = U[6] / s;
      nB++;
    }
  }
  function growth(t) {
    const sg = shared?.surge,
      shot = box.shot;
    if (!o.growth || !shot || !sg?.K?.on || !(sg.K.growth > 0) || !shot.bend?.length) return;
    const W = shot.W || 64,
      NN = shot.nodes.length,
      NF = Math.floor(shot.bend.length / (W * NN)),
      D = shot.bend,
      seg = W / 8,
      stride = NN * W;
    const hz = shot.sh?.len ? (NF - 2) / shot.sh.len : 20;
    const f = Math.min(Math.max((t - (shot.sh?.t0 || 0)) * hz, 0), NF - 1.001),
      fi = f | 0,
      fa = f - fi,
      sway = (sg.K.flow ?? 1) * (sg.K.sway ?? 1);
    const si = sg.shots.indexOf(shot);
    box.rods.forEach((r, ri) => {
      const k = ri * 8,
        i0 = nS;
      if (nS + r.limbs.length + 1 > MAXS) {
        RD.fill(0, k, k + 8);
        return;
      }
      nS++;
      const cr = r.col[0] * o.tissue,
        cg = r.col[1] * o.tissue,
        cb = r.col[2] * o.tissue;
      let mx = 0,
        my = 0,
        mz = 0;
      for (const lb of r.limbs) {
        const lc = lb.lc,
          jj = Math.min(Math.max(Math.round(lb.w * seg) - 1, 0), seg - 1);
        const e0 = fi * stride + lb.i * W + jj * 8,
          e1 = e0 + stride,
          g = (c) => (D[e0 + c] + (D[e1 + c] - D[e0 + c]) * fa) * sway;
        const h = r.len * lb.w,
          rx = lc[0] - r.ax[0] * h,
          ry = lc[1] - r.ax[1] * h,
          rz = lc[2] - r.ax[2] * h;
        const qx = g(4),
          qy = g(5),
          qz = g(6),
          an = Math.sqrt(qx * qx + qy * qy + qz * qz);
        let tx = rx,
          ty = ry,
          tz = rz,
          n0 = r.face[0],
          n1 = r.face[1],
          n2 = r.face[2];
        if (an > 1e-4) {
          const kx = qx / an,
            ky = qy / an,
            kz = qz / an,
            cs = Math.cos(an),
            sn = Math.sin(an);
          let dt = (kx * rx + ky * ry + kz * rz) * (1 - cs);
          tx = rx * cs + (ky * rz - kz * ry) * sn + kx * dt;
          ty = ry * cs + (kz * rx - kx * rz) * sn + ky * dt;
          tz = rz * cs + (kx * ry - ky * rx) * sn + kz * dt;
          dt = (kx * n0 + ky * n1 + kz * n2) * (1 - cs);
          const a0 = n0 * cs + (ky * n2 - kz * n1) * sn + kx * dt,
            a1 = n1 * cs + (kz * n0 - kx * n2) * sn + ky * dt;
          n2 = n2 * cs + (kx * n1 - ky * n0) * sn + kz * dt;
          n0 = a0;
          n1 = a1;
        }
        const x = r.root[0] + r.ax[0] * h + tx + g(0),
          y = r.root[1] + r.ax[1] * h + ty + g(1),
          z = r.root[2] + r.ax[2] * h + tz + g(2);
        mx += x * lb.a;
        my += y * lb.a;
        mz += z * lb.a;
        put(x, y, z, lb.a, n0, n1, n2, r.fan ? 1 : 0, cr, cg, cb, r.fan ? o.fan : o.crown, lb.r, 0, 0, 2);
      }
      mx /= r.area;
      my /= r.area;
      mz /= r.area;
      const end = nS;
      nS = i0;
      put(mx, my, mz, r.area, 0, 1, 0, 0, cr, cg, cb, 1, r.rad, 0, 0, 0);
      nS = end;
      const cast = r.site && sg.casts ? sg.casts(si, r.site.i, t) : true;
      RD[k] = mx;
      RD[k + 1] = my;
      RD[k + 2] = mz;
      RD[k + 3] = r.rad;
      RD[k + 4] = i0;
      RD[k + 5] = nS - i0;
      RD[k + 6] = o.sunShade ? (cast ? o.fill : 1) : 0;
    });
    nR = box.rods.length;
  }
  const shotOf = (state, t) => {
    try {
      const s = shared?.cut?.shotAt?.(t);
      if (Number.isInteger(s?.index)) return s.index;
      if (Number.isInteger(s)) return s;
    } catch {}
    return state?.shot ?? 0;
  };
  let refit = true;
  const api = {
    entries: [
      { binding: 20, resource: { buffer: recvU } },
      { binding: 21, resource: V.vol },
      { binding: 22, resource: V.col },
      { binding: 23, resource: V.air },
    ],
    consumer,
    settings: o,
    texture: T.vol,
    color: T.col,
    air: T.air,
    stats: {},
    get q() {
      return q;
    },
    get box() {
      return box;
    },
    update(state) {
      if (dead) return;
      const t = state?.time ?? engine.time,
        si = shotOf(state, t);
      if (!driven) q = fixed ?? o.q?.[si] ?? 0.5;
      if (!boxes) {
        try {
          pipes();
          setup();
        } catch (e) {
          console.error('gi.live', e);
          dead = true;
          P = null;
          return;
        }
      }
      const B = boxes[Math.min(Math.max(si, 0), boxes.length - 1)];
      if (B !== box) use(B);
      nS = nB = nR = 0;
      if (o.on && o.bodies) bodies(t);
      g0 = nS;
      if (o.on) growth(t);
      const G = host.S?.gi || {};
      const key = [o.forward, G.gain, G.sun, G.ws, G.wk, G.wb, G.gamma, G.gammaB, G.dirK].join();
      if (key !== fitKey) {
        fitKey = key;
        refit = true;
      }
      C[3] = o.on ? Math.min(o.weight, 2) : 0;
      C.set(
        [
          nB,
          nS,
          g0,
          nR,
          o.inside,
          o.far,
          o.reach,
          o.forward,
          o.second,
          6,
          o.shade,
          o.veil,
          (G.wb ?? 1) * (G.gain ?? 1),
          nfl,
          0,
          0,
        ],
        8,
      );
      d.queue.writeBuffer(cu, 0, C);
      if (nS) d.queue.writeBuffer(su, 0, S, 0, nS * 16);
      if (nR) d.queue.writeBuffer(ru, 0, RD, 0, nR * 8);
      const st = api.stats;
      st.q = q;
      st.bodies = nB;
      st.patches = g0;
      st.crowns = nR;
      st.cones = nS - g0;
      st.cell = box.size.map((s, i) => +(s / O3[i]).toFixed(2));
    },
    run(enc) {
      if (!P || !box) return;
      const c = enc.beginComputePass({ label: 'gi.live' });
      c.setBindGroup(0, engine.frameBG);
      c.setBindGroup(1, engine.lightBG);
      if (refit) {
        refit = false;
        c.setPipeline(P.fit.p);
        c.setBindGroup(2, P.fit.g);
        c.dispatchWorkgroups(FX / 4, FY / 4, FZ / 4);
      }
      if (nS) {
        c.setPipeline(P.src.p);
        c.setBindGroup(2, P.src.g);
        c.dispatchWorkgroups(Math.ceil(nS / 64));
      }
      c.setPipeline(P.body.p);
      c.setBindGroup(2, P.body.g);
      c.dispatchWorkgroups(BX / 4, BY / 4, BZ / 4);
      c.setPipeline(P.grow.p);
      c.setBindGroup(2, P.grow.g);
      c.dispatchWorkgroups(NX / 4, NY / 4, NZ / 4);
      c.end();
      const r = enc.beginComputePass({ label: 'gi.liveResolve' });
      r.setBindGroup(0, P.res.g);
      r.setPipeline(P.res.p);
      r.dispatchWorkgroups(NX / 4, NY / 4, NZ / 4);
      r.setPipeline(P.res.p2);
      r.dispatchWorkgroups(BX / 4, BY / 4, BZ / 4);
      r.end();
    },
    dispose() {
      dead = true;
      P = null;
      for (const x of trash) x.destroy();
      trash.length = 0;
    },
  };
  return api;
}
