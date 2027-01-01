import { CFG } from './atlas.js';

export const CHART_VEC4 = 7;
export const FACT_VEC4 = 6;
export const EDGES = 48;
export const SLOPE = 1.5;

const HEAD = (c) => /* wgsl */ `
const T0 = ${c.T0}; const AX = ${c.AX.toFixed(1)};
const PAGE = ${c.PAGE}; const BORDER = ${c.BORDER}; const TILE = ${c.PAGE + 2 * c.BORDER}; const LEVELS = ${c.LEVELS};
const TOPW = ${c.COLS};
struct Chart { uv: vec4f, at: vec4f, o: vec4f, ax: vec4f, ay: vec4f, n: vec4f, k: vec4f };
struct Job { x: u32, y: u32, level: u32, slot: u32 };
@group(0) @binding(0) var<storage, read> charts: array<Chart>;
@group(0) @binding(1) var<storage, read> jobs: array<Job>;
@group(0) @binding(2) var<storage, read> index: array<u32>;
@group(0) @binding(3) var<uniform> G: array<vec4f, 8>;
`;

const BASE = /* wgsl */ `
@group(1) @binding(0) var bC: texture_2d<f32>;
@group(1) @binding(1) var bN: texture_2d<f32>;
@group(1) @binding(2) var bD: texture_2d<f32>;
@group(1) @binding(3) var bS: sampler;
var<private> ch: Chart;
var<private> chId: u32;
fn baseUV(p: vec2f) -> vec2f { return ch.uv.xy + clamp(p, vec2f(0.0005), ch.at.zw - 0.0005) / ch.uv.zw; }
fn baseLod(size: f32) -> f32 { return max(log2(size / ch.n.w), 0.0); }
fn baseColor(p: vec2f, size: f32) -> vec3f { return textureSampleLevel(bC, bS, baseUV(p), baseLod(size)).rgb; }
fn broadColor(p: vec2f, size: f32) -> vec3f {
  let lim = min(size, max(min(ch.at.z, ch.at.w) * 0.5, ch.n.w));
  let m = min(vec2f(lim * 0.5), ch.at.zw * 0.5);
  let c = clamp(p, m, ch.at.zw - m);
  let o = lim * 0.35; let l = baseLod(lim * 0.6);
  var a = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let d = vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0;
    a += textureSampleLevel(bC, bS, baseUV(clamp(c + d * o, m * 0.5, ch.at.zw - m * 0.5)), l).rgb;
  }
  return a * 0.25;
}
fn baseData(p: vec2f, size: f32) -> vec2f {
  return textureSampleLevel(bD, bS, baseUV(p), max(baseLod(size) - log2(f32(textureDimensions(bC).x) / f32(textureDimensions(bD).x)), 0.0)).rg;
}
fn baseNormal(p: vec2f, size: f32) -> vec2f {
  let n = textureSampleLevel(bN, bS, baseUV(p), max(baseLod(size) - log2(f32(textureDimensions(bC).x) / f32(textureDimensions(bN).x)), 0.0)).xy * 2.0 - 1.0;
  return vec2f(n.x, -n.y);
}
fn roomPos(p: vec2f) -> vec3f { return ch.o.xyz + ch.ax.xyz * p.x + ch.ay.xyz * p.y; }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

fn warmth(c: vec3f) -> f32 { return (c.r - c.b) / max(luma(c), 0.03); }
fn redness(c: vec3f) -> f32 { return c.r / max(c.g, 0.01); }
`;

export const FACTS = `struct Facts { mean: vec4f, paint: vec4f, wood: vec4f, joint: vec4f, stripe: vec4f, red: vec4f };`;

export const surveyCode = (c = CFG) =>
  HEAD(c) +
  BASE +
  FACTS +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read_write> facts: array<Facts>;
@compute @workgroup_size(16) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x + u32(G[6].x);
  if (g.x >= u32(G[6].y)) { return; }
  ch = charts[id]; chId = id;
  let L = ch.at.z; let W = ch.at.w;
  var F: Facts;
  let NX = 24; let NY = 12;
  let sz = max(max(L / f32(NX), W / f32(NY)) * 0.5, ch.n.w);
  var mean = vec3f(0.0); var ao = 0.0; var l2 = 0.0; var bare = 0.0; var wmin = 9.0;
  var ws: array<f32, 288>;
  for (var j = 0; j < NY; j++) { for (var i = 0; i < NX; i++) {
    let p = vec2f((f32(i) + 0.5) / f32(NX) * L, (f32(j) + 0.5) / f32(NY) * W);
    let c = baseColor(p, sz); let l = luma(c); let w = warmth(c);
    ws[j * NX + i] = w; mean += c; l2 += l * l; ao += baseData(p, sz).y; bare += step(0.25, w);
  } }
  let N = f32(NX * NY); mean /= N;
  var lo = 9.0; var hi = -9.0; for (var i = 0; i < NX * NY; i++) { lo = min(lo, ws[i]); hi = max(hi, ws[i]); }
  var cut = lo;
  for (var k = 0; k < 10; k++) {
    let m = (lo + hi) * 0.5; var n = 0.0; for (var i = 0; i < NX * NY; i++) { n += step(ws[i], m); }
    if (n < N * 0.3) { lo = m; } else { hi = m; }
    cut = hi;
  }
  var pc = vec3f(0.0); var pn = 0.0; var wc = vec3f(0.0); var wn = 0.0;
  for (var j = 0; j < NY; j++) { for (var i = 0; i < NX; i++) {
    let p = vec2f((f32(i) + 0.5) / f32(NX) * L, (f32(j) + 0.5) / f32(NY) * W);
    let c = baseColor(p, sz); let w = ws[j * NX + i];
    if (w <= cut + 0.04) { pc += c; pn += 1.0; }
    let k = smoothstep(0.2, 0.4, w) * step(redness(c), 1.6);
    wc += c * k; wn += k;
  } }
  F.mean = vec4f(mean, bare / N);
  F.paint = vec4f(pc / max(pn, 1.0), pn / N);
  F.wood = vec4f(select(vec3f(0.0), wc / max(wn, 1e-3), wn > 2.0), ao / N);
  let ml = luma(mean);
  F.joint = vec4f(0.0, 0.0, 0.0, sqrt(max(l2 / N - ml * ml, 0.0)) / max(ml, 0.02));
  F.stripe = vec4f(0.0); F.red = vec4f(0.0);
  if (ch.ax.w > 0.5 && ch.ax.w < 1.5 && W > 0.12 && L > 0.8 && F.mean.w < 0.8) {
    let rows = min(i32(W / 0.003), 200); let dy = W / f32(rows);
    var best = array<f32, 3>(0.0, 0.0, 0.0); var at = array<f32, 3>(0.0, 0.0, 0.0);
    var prev = 0.0; var prev2 = 0.0;
    var sy0 = 9.0; var sy1 = -9.0; var rc = vec3f(0.0); var rn = 0.0;
    for (var j = 2; j < rows - 2; j++) {
      let y = (f32(j) + 0.5) * dy;
      var v = 0.0; var red = 0.0; var rsum = vec3f(0.0);
      for (var i = 0; i < 12; i++) {
        let p = vec2f((f32(i) + 0.5) / 12.0 * L, y);
        v += smoothstep(0.12, 0.35, F.wood.w - baseData(p, 0.004).y);
        let c = baseColor(p, 0.008); let r = smoothstep(1.6, 1.8, redness(c)); red += r; rsum += c * r;
      }
      v /= 12.0;
      if (prev > 0.4 && prev >= v && prev > prev2) {
        let yy = y - dy; var k = 0; if (best[1] < best[k]) { k = 1; } if (best[2] < best[k]) { k = 2; }
        var near = -1; for (var q = 0; q < 3; q++) { if (best[q] > 0.0 && abs(at[q] - yy) < 0.05) { near = q; } }
        if (near >= 0) { k = near; }
        if (prev > best[k] && yy > 0.04 && yy < W - 0.04) { best[k] = prev; at[k] = yy; }
      }
      prev2 = prev; prev = v;
      if (red > 4.0) { sy0 = min(sy0, y); sy1 = max(sy1, y); rc += rsum; rn += red; }
    }
    F.joint = vec4f(at[0], at[1], at[2], F.joint.w);
    if (sy1 > sy0 + 0.01) {
      let ym = (sy0 + sy1) * 0.5; var x0 = 99.0; var x1 = -1.0;
      for (var i = 0; i < 128; i++) {
        let x = (f32(i) + 0.5) / 128.0 * L;
        if (redness(baseColor(vec2f(x, ym), 0.02)) > 1.6) { x0 = min(x0, x); x1 = max(x1, x); }
      }
      if (x1 > x0) { F.stripe = vec4f(sy0, sy1, x0, x1); F.red = vec4f(rc / rn, 1.0); }
    }
  }
  facts[id] = F;
}`;

export const genCode = (detail, c = CFG) =>
  HEAD(c) +
  BASE +
  FACTS +
  /* wgsl */ `
@group(0) @binding(4) var gA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var gB: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var<storage, read> facts: array<Facts>;
@group(0) @binding(7) var<storage, read> edges: array<vec2f>;
var<private> fact: Facts;
fn edgeAt(x: f32) -> vec2f {
  if (ch.ax.w > 0.5 || ch.ay.w < 0.5) { return vec2f(0.0, ch.at.w); }
  let u = clamp(x / ch.at.z, 0.0, 1.0) * ${EDGES - 1}.0; let i = min(u32(u), ${EDGES - 2}u); let b = chId * ${EDGES}u + i;
  return mix(edges[b], edges[b + 1u], u - f32(i));
}

struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32, slope: vec2f };
fn detailInit() -> Detail { return Detail(vec3f(0.4), 0.0, 0.0, 1.0, 0.0, 0.0, vec2f(0.0)); }
fn keptSlope(p: vec2f, t: f32) -> vec2f {
  let n = baseNormal(p, max(t, ch.n.w)); let b = baseNormal(p, max(t, 0.03)) * 0.15;
  return (n - b) / sqrt(max(1.0 - dot(n, n), 0.1));
}
fn keptAO(p: vec2f, t: f32) -> f32 {
  return clamp(baseData(p, max(t, ch.n.w)).y / max(baseData(p, max(t, 0.03)).y, 0.2), 0.3, 1.3);
}

${detail}

fn findChart(q: vec2f, top: u32) -> i32 {
  let a = index[top]; let b = index[top + 1u];
  var best = -1; var bd = 1e9;
  for (var i = a; i < b; i++) {
    let id = index[i]; let r = charts[id].k;
    let d = max(max(r.xy - q, q - r.zw), vec2f(0.0)); let e = d.x + d.y;
    if (e < bd) { bd = e; best = i32(id); if (e <= 0.0) { break; } }
  }
  return best;
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(TILE) || g.y >= u32(TILE)) { return; }
  let J = jobs[g.z + u32(G[0].z)];
  let s = f32(1u << J.level);
  let q = (vec2f(f32(J.x * u32(PAGE)), f32(J.y * u32(PAGE))) + vec2f(g.xy) - f32(BORDER) + 0.5) * s;
  let sh = u32(LEVELS - 1) - J.level;
  let top = (J.y >> sh) * u32(TOPW) + (J.x >> sh);
  let id = findChart(q, top);
  let per = u32(G[0].y);
  let o = vec2i(vec2u(g.z % per, g.z / per) * u32(TILE) + g.xy);
  var d = detailInit(); var tag = 0.0;
  if (id >= 0) {
    ch = charts[id]; chId = u32(id); fact = facts[id]; tag = f32(id % 1024);
    let p = (q - ch.at.xy) * vec2f(T0 * AX, T0);
    d = detail(p, T0 * s, u32(ch.ax.w));
  }
  textureStore(gA, o, vec4f(d.color * d.cavity, d.rough + sqrt(max(d.variance, 0.0)) * 0.5));
  textureStore(gB, o, vec4f(d.height * 1000.0, d.slope, tag));
}`;

export const RGH = 0.5;
export const deriveCode = (c = CFG, bc = true) =>
  HEAD(c) +
  /* wgsl */ `
@group(0) @binding(4) var gA: texture_2d<f32>;
@group(0) @binding(5) var gB: texture_2d<f32>;
${bc ? '@group(0) @binding(6) var<storage, read_write> blocks: array<vec4u>;' : '@group(0) @binding(6) var outA: texture_storage_2d<rgba8unorm, write>;\n@group(0) @binding(7) var outB: texture_storage_2d<rg8unorm, write>;'}
const SLOPE = ${SLOPE};
const NB = TILE / 4; const STRIDE = ${Math.ceil((((c.PAGE + 2 * c.BORDER) / 4) * 16) / 256) * 16};
fn H(o: vec2i, t: vec2i, c: vec4f) -> f32 {
  let v = textureLoad(gB, o + clamp(t, vec2i(0), vec2i(TILE - 1)), 0); return select(c.x, v.x, v.w == c.w);
}
fn srgb(c: vec3f) -> vec3f {
  let x = saturate(c); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}
var<private> P: array<vec4f, 16>;
var<private> Q: array<vec2f, 16>;
fn texel(i: i32, o: vec2i, t: vec2i, mm: f32) {
  let a = textureLoad(gA, o + t, 0); let b = textureLoad(gB, o + t, 0);
  let gx = (H(o, t + vec2i(1, 0), b) - H(o, t - vec2i(1, 0), b)) / (2.0 * mm * AX);
  let gy = (H(o, t + vec2i(0, 1), b) - H(o, t - vec2i(0, 1), b)) / (2.0 * mm);
  let n = clamp((b.yz - vec2f(gx, gy)) / SLOPE, vec2f(-1.0), vec2f(1.0));
  Q[i] = clamp(sign(n) * sqrt(abs(n)) * 127.0 + 128.0, vec2f(0.0), vec2f(255.0));
  let r = clamp(a.a / ${RGH.toFixed(2)}, -1.0, 1.0) * 127.0 + 128.0;
  P[i] = vec4f(srgb(a.rgb) * 255.0, r);
}
fn bc4(c: u32) -> vec2u {
  var lo = 255.0; var hi = 0.0;
  for (var i = 0u; i < 16u; i++) { lo = min(lo, Q[i][c]); hi = max(hi, Q[i][c]); }
  lo = round(lo); hi = round(hi);
  if (hi == lo) { return vec2u(u32(hi) | (u32(lo) << 8u), 0u); }
  var w0 = u32(hi) | (u32(lo) << 8u); var w1 = 0u;
  let k = 7.0 / (hi - lo);
  for (var i = 0u; i < 16u; i++) {
    let t = u32(clamp(round((hi - Q[i][c]) * k), 0.0, 7.0));
    var idx = t + 1u; if (t == 0u) { idx = 0u; } if (t == 7u) { idx = 1u; }
    let at = 16u + 3u * i;
    if (at < 32u) { w0 |= idx << at; if (at > 29u) { w1 |= idx >> (32u - at); } } else { w1 |= idx << (at - 32u); }
  }
  return vec2u(w0, w1);
}
var<private> O: vec4u;
fn put(at: u32, n: u32, v: u32) {
  let i = at >> 5u; let s = at & 31u; O[i] |= v << s; if (s + n > 32u) { O[i + 1u] |= v >> (32u - s); }
}
fn bc7() -> vec4u {
  var mean = vec3f(0.0); var alo = 255.0; var ahi = 0.0;
  for (var i = 0; i < 16; i++) { mean += P[i].rgb; alo = min(alo, P[i].a); ahi = max(ahi, P[i].a); }
  mean /= 16.0;
  var ax = vec3f(0.0); var far = -1.0;
  for (var i = 0; i < 16; i++) { let d = P[i].rgb - mean; let l = dot(d, d); if (l > far) { far = l; ax = d; } }
  ax = ax / max(length(ax), 1e-4);
  var acc = vec3f(0.0);
  for (var i = 0; i < 16; i++) { let d = P[i].rgb - mean; acc += d * dot(d, ax); }
  if (dot(acc, acc) > 1e-6) { ax = normalize(acc); }
  var t0 = 1e9; var t1 = -1e9;
  for (var i = 0; i < 16; i++) { let t = dot(P[i].rgb - mean, ax); t0 = min(t0, t); t1 = max(t1, t); }
  var qa = vec3u(clamp(round((mean + ax * t0) * 0.5), vec3f(0.0), vec3f(127.0)));
  var qb = vec3u(clamp(round((mean + ax * t1) * 0.5), vec3f(0.0), vec3f(127.0)));
  let ea = vec3f(qa * 2u + (qa >> vec3u(6u))); let eb = vec3f(qb * 2u + (qb >> vec3u(6u)));
  let d = eb - ea; let k = 3.0 / max(dot(d, d), 1e-3);
  var ci: array<u32, 16>; var ai: array<u32, 16>;
  var a0 = u32(round(alo)); var a1 = u32(round(ahi));
  let ka = 3.0 / max(f32(a1) - f32(a0), 1.0);
  for (var i = 0; i < 16; i++) {
    ci[i] = u32(clamp(round(dot(P[i].rgb - ea, d) * k), 0.0, 3.0));
    ai[i] = u32(clamp(round((P[i].a - f32(a0)) * ka), 0.0, 3.0));
  }
  var fc = 0u; var fa = 0u;
  if (ci[0] > 1u) { let t = qa; qa = qb; qb = t; fc = 3u; }
  if (ai[0] > 1u) { let t = a0; a0 = a1; a1 = t; fa = 3u; }
  O = vec4u(32u, 0u, 0u, 0u);
  for (var c = 0u; c < 3u; c++) { put(8u + c * 14u, 7u, qa[c]); put(15u + c * 14u, 7u, qb[c]); }
  put(50u, 8u, a0); put(58u, 8u, a1);
  put(66u, 1u, ci[0] ^ fc); put(97u, 1u, ai[0] ^ fa);
  for (var i = 1u; i < 16u; i++) { put(65u + 2u * i, 2u, ci[i] ^ fc); put(96u + 2u * i, 2u, ai[i] ^ fa); }
  return O;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(NB) || g.y >= u32(NB)) { return; }
  let J = jobs[g.z + u32(G[0].z)];
  let per = u32(G[0].y); let o = vec2i(vec2u(g.z % per, g.z / per) * u32(TILE));
  let mm = T0 * 1000.0 * f32(1u << J.level);
  for (var i = 0; i < 16; i++) { texel(i, o, vec2i(g.xy) * 4 + vec2i(i & 3, i >> 2), mm); }
${
  bc
    ? `  let at = i32(g.z) * 2 * STRIDE * NB + i32(g.y) * STRIDE + i32(g.x);
  blocks[at] = bc7();
  blocks[at + STRIDE * NB] = vec4u(bc4(0u), bc4(1u));`
    : `  let row = u32(G[0].x); let dst = vec2i(vec2u(J.slot % row, J.slot / row) * u32(TILE) + g.xy * 4u);
  for (var i = 0; i < 16; i++) { let q = dst + vec2i(i & 3, i >> 2); textureStore(outA, q, P[i] / 255.0); textureStore(outB, q, vec4f(Q[i] / 255.0, 0.0, 1.0)); }`
}
}`;
