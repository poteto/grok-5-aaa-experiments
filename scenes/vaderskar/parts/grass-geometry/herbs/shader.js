export const GRIDS = [
  [4, 6],
  [2, 4],
  [2, 2],
  [1, 1],
];

const COMMON = /* wgsl */ `
struct HbU {
  k0: vec4f,
  k1: vec4f,
  k2: vec4f,
  k3: vec4f,
  sm0: vec4f, sm1: vec4f, sm2: vec4f,
  k4: vec4f,
  k5: vec4f,
  w0: vec4f,
  w1: vec4f,
};
@group(1) @binding(0) var<uniform> hU: HbU;
@group(1) @binding(1) var<storage, read> hO: array<vec4u>;
@group(1) @binding(2) var<storage, read> hI: array<vec4f>;
@group(1) @binding(3) var<storage, read> hV: array<vec4u>;
@group(1) @binding(4) var<storage, read> hT: array<vec4f>;
@group(1) @binding(5) var hC: texture_2d_array<f32>;
@group(1) @binding(6) var hN: texture_2d_array<f32>;
@group(1) @binding(7) var hS: sampler;

struct HbOrg {
  p: vec3f, L: f32, W: f32, T: vec3f, N: vec3f, arch: f32, fold: f32, twist: f32, bend: f32, wave: f32, aux: f32,
  tile: u32, mode: u32, mat: u32, seed: f32, rank: f32, col: vec3f, tr: f32, ao: f32, flex: f32, flex1: f32, ph: f32, gloss: f32, age: f32, flut: f32, grad: f32, gy: f32
};

fn hbBytes(w: u32) -> vec4u { return vec4u(w & 255u, (w >> 8u) & 255u, (w >> 16u) & 255u, w >> 24u); }
fn hbOrg(i: u32) -> HbOrg {
  let a = hO[i * 4u]; let b = hO[i * 4u + 1u]; let c = hO[i * 4u + 2u]; let d = hO[i * 4u + 3u];
  var o: HbOrg;
  let af = bitcast<vec4f>(a);
  o.p = af.xyz; o.L = af.w; o.W = bitcast<f32>(b.x);
  let t = unpack4x8snorm(b.y); let n = unpack4x8snorm(b.z); let s = unpack4x8snorm(b.w);
  o.T = normalize(t.xyz); o.arch = t.w * 3.0;
  o.N = normalize(n.xyz - o.T * dot(n.xyz, o.T)); o.fold = n.w;
  o.twist = s.x * 3.0; o.bend = s.y; o.wave = s.z; o.aux = s.w;
  let m = hbBytes(c.x); o.tile = m.x; o.mode = m.y & 7u; o.mat = m.y >> 3u; o.seed = f32(m.z) / 255.0;
  o.rank = f32(m.w) / 255.0;
  let col = unpack4x8unorm(c.y); o.col = col.rgb * col.rgb * 4.0; o.tr = col.a * 2.0;
  let l = unpack4x8unorm(c.z); o.ao = l.x; o.flex = l.y; o.ph = l.z; o.gloss = l.w;
  let e = unpack4x8unorm(d.y); o.age = e.x; o.flut = e.y; o.grad = e.z - 0.5; o.flex1 = e.w;
  o.gy = bitcast<f32>(d.w);
  return o;
}
fn hbVis(i: u32, az: f32) -> f32 {
  let v0 = unpack4x8unorm(hO[i * 4u + 2u].w); let v1 = unpack4x8unorm(hO[i * 4u + 3u].x);
  var v = array<f32, 8>(v0.x, v0.y, v0.z, v0.w, v1.x, v1.y, v1.z, v1.w);
  let f = fract(az / 6.2831853 + 1.0) * 8.0; let k = u32(f) & 7u;
  return mix(v[k], v[(k + 1u) & 7u], fract(f));
}
fn hbEnv(tile: u32, t: f32) -> f32 {
  let a = hT[tile * 3u]; let b = hT[tile * 3u + 1u];
  var e = array<f32, 8>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
  let f = clamp(t, 0.0, 1.0) * 7.0; let k = min(u32(f), 6u);
  return mix(e[k], e[k + 1u], f - f32(k));
}
fn hbRot(v: vec3f, cs: vec2f) -> vec3f { return vec3f(v.x * cs.x + v.z * cs.y, v.y, -v.x * cs.y + v.z * cs.x); }

struct HbG { p: vec3f, n: vec3f, s: vec3f, uv: vec2f, q: vec2f, flex: f32, cov: f32, root: vec3f };

fn hbLift(y: f32, D: vec4f) -> f32 {
  return D.w * clamp((y + 0.015) / select(0.015, 0.14, (u32(D.z) & 2u) != 0u), 0.0, 1.0);
}
fn hbGeom(o: HbOrg, A: vec4f, B: vec4f, D: vec4f, gq: f32, gt: f32, grow: f32, eye: vec3f, pix: f32, nv: u32, nu: u32) -> HbG {
  var g: HbG; g.cov = 1.0;
  let sc = vec3f(B.z, A.w, B.z);
  let cs = B.xy;
  var root = A.xyz + hbRot(o.p * sc, cs);
  root.y += o.gy + hbLift(o.p.y, D);
  var stretch = 0.0;
  if (o.mode == 1u || o.mode == 4u) { stretch = hbLift(o.p.y + o.T.y * o.L, D) - hbLift(o.p.y, D); }
  let T = normalize(hbRot(o.T * sc, cs));
  var N = hbRot(o.N / sc, cs); N = normalize(N - T * dot(N, T));
  let ls = length(o.T * sc);
  let ws = (B.z + A.w) * 0.5;
  g.root = root; g.flex = o.flex;
  let S0 = cross(T, N);
  if (o.mode == 0u) {
    let L = o.L * ls * grow; let W = o.W * ws * grow;
    let t = gt;
    var e = 1.0; if (nv >= 2u) { e = hbEnv(o.tile, t); }
    let q = gq * e;
    let a = o.arch * t; let ca = cos(a); let sa = sin(a);
    var f = t; var d = 0.0;
    if (abs(o.arch) > 1e-3) { f = sa / o.arch; d = (1.0 - ca) / o.arch; }
    let c = root + T * (f * L) - N * (d * L) + S0 * (0.5 * o.bend * t * t * L);
    let Tt = T * ca - N * sa; var Nt = N * ca + T * sa; var St = S0;
    let tw = o.twist * t; let ct = cos(tw); let st = sin(tw);
    let S2 = St * ct + Nt * st; Nt = Nt * ct - St * st; St = S2;
    let x = q * W;
    let h = o.fold * W * (0.55 * abs(q) + 0.45 * q * q) * (0.6 + 0.4 * sin(t * 3.14159));
    let wv = o.wave * W * 0.5 * sin(t * 11.0 + o.seed * 40.0 + sign(q) * 1.7) * q * q;
    g.p = c + St * (x * (1.0 - 0.2 * abs(o.fold) * q * q)) + Nt * (h + wv);
    g.n = normalize(Nt - St * (o.fold * 0.9 * q));
    g.s = St; g.uv = vec2f(0.5 + 0.5 * q, t); g.q = vec2f(q, t);
  } else if (o.mode == 1u) {
    let L = o.L * ls; let t = gt;
    let c = root + T * (L * t) + N * (o.arch * L * 4.0 * t * (1.0 - t)) + vec3f(0.0, stretch * t, 0.0);
    let Tt = normalize(T + N * (o.arch * 4.0 * (1.0 - 2.0 * t)));
    let V = normalize(eye - c);
    var S = cross(Tt, V); let sl = length(S); S = select(S0, S / max(sl, 1e-4), sl > 1e-3);
    let r = o.W * ws * mix(1.0, o.aux, t);
    let rr = max(r, pix * 0.6);
    g.cov = clamp(r / rr, 0.0, 1.0);
    g.p = c + S * (gq * rr);
    let F = normalize(cross(S, Tt));
    g.n = normalize(F + S * gq * 1.2); g.s = S;
    g.uv = vec2f(0.5 + 0.4 * gq, fract(t * 0.999)); g.q = vec2f(gq, t);
    g.flex = mix(o.flex, o.flex1, t);
  } else if (o.mode == 2u) {
    let R = o.W * ws * grow; let H = o.L * ws * grow;
    let y = gt * 2.0 - 1.0; let r2 = min(gq * gq + y * y, 1.5);
    g.p = root + S0 * (gq * R) + T * (y * R) + N * (H * (1.0 - r2));
    g.n = normalize(N + (S0 * gq + T * y) * (2.0 * H / max(R, 1e-4)));
    g.s = S0; g.uv = vec2f(0.5 + 0.5 * gq, gt); g.q = vec2f(gq, y);
  } else if (o.mode == 3u) {
    let R0 = o.W * ws * grow; let R = max(R0, pix * 0.9); g.cov = pow((R0 * R0) / (R * R), 0.75);
    let V = normalize(eye - root);
    var S = cross(vec3f(0.0, 1.0, 0.0), V); let sl = length(S);
    S = select(vec3f(1.0, 0.0, 0.0), S / max(sl, 1e-4), sl > 1e-3);
    let U = cross(V, S); let y = gt * 2.0 - 1.0;
    g.p = root + (S * gq + U * y) * R + V * (min(R0, 0.3) * 0.3);
    g.n = V; g.s = S; g.uv = vec2f(0.5 + 0.5 * gq, gt); g.q = vec2f(gq, y);
  } else {
    let L = o.L * ls; let W0 = o.W * ws * grow; let W = max(W0, pix * 0.8); g.cov = W0 / W;
    let c = root + T * (L * gt) + vec3f(0.0, stretch * gt, 0.0);
    let V = normalize(eye - c);
    var S = cross(T, V); let sl = length(S); S = select(S0, S / max(sl, 1e-4), sl > 1e-3);
    g.p = c + S * (gq * W);
    g.n = normalize(cross(S, T)); g.s = S; g.uv = vec2f(0.5 + 0.5 * gq, gt); g.q = vec2f(gq, gt);
    g.flex = mix(o.flex, o.flex1, gt);
  }
  return g;
}
fn hbGrid(l: u32) -> vec2u {
  switch l {
    case 0u: { return vec2u(4u, 6u); }
    case 1u: { return vec2u(2u, 4u); }
    case 2u: { return vec2u(2u, 2u); }
    default: { return vec2u(1u, 1u); }
  }
}
fn hbUV(uv: vec2f) -> vec2f { return 0.03 + 0.94 * uv; }
fn hbGrow(e: vec4u) -> f32 { return f32(e.z >> 16u) / 4096.0; }
`;

export const SHADOW_WGSL =
  COMMON +
  /* wgsl */ `
struct HbSO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) tile: u32 };
@vertex fn vsS(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> HbSO {
  let e = hV[ii]; let gr = hbGrid(1u); let per = (gr.x + 1u) * (gr.y + 1u);
  let oi = e.y + vi / per; let k = vi % per;
  let o = hbOrg(oi); let id = e.x * 4u;
  let g = hbGeom(o, hI[id], hI[id + 1u], hI[id + 3u], f32(k % (gr.x + 1u)) / f32(gr.x) * 2.0 - 1.0, f32(k / (gr.x + 1u)) / f32(gr.y), 1.0, hI[id].xyz + hU.k5.xyz * 100.0, 0.0, gr.y, gr.x);
  let p4 = vec4f(g.p, 1.0);
  return HbSO(vec4f(dot(hU.sm0, p4), dot(hU.sm1, p4), dot(hU.sm2, p4), 1.0), hbUV(g.uv), o.tile);
}
@fragment fn fsS(i: HbSO) { if (textureSampleLevel(hC, hS, i.uv, i.tile, 1.0).a < 0.5) { discard; } }
`;

const LIGHT = (has) => /* wgsl */ `
fn hbSunVis(p: vec3f) -> f32 { return ${has.vis1 ? 'gSunVis1(p)' : 'gSunVis(p)'}; }
`;

export const prep = (has) => /* wgsl */ `
${COMMON}
${LIGHT(has)}
@group(1) @binding(10) var<storage, read> hJ: array<vec4u>;
@group(1) @binding(11) var<storage, read_write> hP: array<vec4u>;
@group(1) @binding(12) var<storage, read> hW: array<u32>;

fn hbTile(b: u32, n: u32, uv: vec2f) -> vec4f {
  let q = fract(uv) * f32(n); let i = min(vec2u(q), vec2u(n - 1u)); let w = q - vec2f(i); let j = (i + 1u) % vec2u(n);
  return mix(mix(unpack4x8unorm(hW[b + i.y * n + i.x]), unpack4x8unorm(hW[b + i.y * n + j.x]), w.x),
    mix(unpack4x8unorm(hW[b + j.y * n + i.x]), unpack4x8unorm(hW[b + j.y * n + j.x]), w.x), w.y);
}
fn hbSway(xz: vec2f, seed: f32, stiff: f32, f: f32, t: f32) -> vec3f {
  let d = hU.w0.xy; let s = vec2f(-d.y, d.x);
  let tt = t - 0.3 * fract(seed * 3.3);
  let m = hbTile(0u, 128u, vec2f((dot(xz, d) - hU.w0.z * tt) / hU.w1.x, dot(xz, s) / hU.w1.y));
  let soft = m.x * 0.8 - 0.1; let hard = (m.w * 0.5 - 0.1) * 1.9;
  let a = mix(soft, hard, stiff); let c = (m.y - 0.5) * 0.8;
  let ang = seed * 6.2831853 + 0.37;
  let wk = (hbTile(16384u, 64u, vec2f(fract(seed * 7.13), fract(seed * 3.71 + 0.2)) + vec2f(cos(ang), sin(ang)) * (f * t / 8.0)).xy - 0.5) * 7.0;
  let nod = wk * (hU.w1.z * (0.35 + 1.5 * m.z * m.z + 2.0 * max(soft, 0.0)));
  let k = 0.75 + 0.5 * fract(seed * 17.31);
  let v = (vec2f(a, c) * k + nod * vec2f(1.0, 0.8)) * hU.w0.w * hU.k0.w;
  return vec3f(d * v.x + s * v.y, m.z);
}

@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let J = hJ[wg.x + wg.y * 1024u];
  if (li >= J.z) { return; }
  let e = hV[J.x]; let k = J.y + li; let oi = e.y + k;
  let o = hbOrg(oi); let id = e.x * 4u;
  let A = hI[id]; let B = hI[id + 1u]; let C = hI[id + 2u]; let D = hI[id + 3u];
  let isBed = (u32(D.z) & 1u) != 0u;
  let sc = vec3f(B.z, A.w, B.z);
  var p = A.xyz + hbRot(o.p * sc, B.xy); p.y += o.gy + hbLift(o.p.y, D);
  let T = normalize(hbRot(o.T * sc, B.xy));
  var n = normalize(hbRot(o.N, B.xy));
  if (o.mode == 0u || o.mode == 1u || o.mode == 4u) { p += T * (o.L * 0.5 * length(o.T * sc)); }
  if (o.mode == 1u || o.mode >= 3u) { n = vec3f(0.0, 1.0, 0.0); }
  var dh = 0.0;
  if (D.y > 0.0) { dh = clamp(gHeight(p.xz) - A.y, -0.5, 0.5) * D.y; p.y += dh; }
  let cam = gCam(); let dist0 = distance(cam, p);
  let L = gSunDir();
  let ll = vec2f(L.x * B.x - L.z * B.y, L.x * B.y + L.z * B.x);
  let selfv = hbVis(oi, atan2(ll.y, ll.x));
  let ext = hbSunVis(p + L * select(0.3, 0.7, isBed) + vec3f(0.0, select(0.1, 0.05, isBed), 0.0));
  let amb = gCanopy(p + vec3f(0.0, 0.1, 0.0), normalize(mix(n, vec3f(0.0, 1.0, 0.0), 0.5)));
  var s0 = vec3f(0.0, 0.0, 0.5); var s1 = s0; var f0 = 0.0; var f1 = 0.0;
  let near = 1.0 - smoothstep(30.0, 50.0, dist0);
  if (near > 0.0 && hU.k0.w > 0.0 && max(o.flex, o.flex1) + o.flut > 0.0) {
    let ph = fract(o.ph + C.w);
    let wr = select(A.xz, p.xz, isBed);
    let stiff = select(0.3, 0.8, isBed);
    let f = 1.0 + 0.8 * fract(ph * 7.77);
    let t0 = gTime(); let t1 = gPrevTime();
    s0 = hbSway(wr, ph, stiff, f, t0) * vec3f(near, near, 1.0);
    s1 = hbSway(wr, ph, stiff, f, t1) * vec3f(near, near, 1.0);
    let fl = o.flut * (1.0 - smoothstep(8.0, 16.0, dist0)) * hU.k0.w * (0.2 + 1.3 * s0.z * s0.z) * 0.004;
    let fr = 16.0 + 12.0 * o.seed; let fp = o.seed * 90.0;
    f0 = (sin(t0 * fr + fp) + 0.5 * sin(t0 * fr * 1.37 + fp * 1.7)) * fl;
    f1 = (sin(t1 * fr + fp) + 0.5 * sin(t1 * fr * 1.37 + fp * 1.7)) * fl;
  }
  let b = (e.w + k) * 2u;
  hP[b] = vec4u(pack2x16float(s0.xy), pack2x16float(s1.xy), pack2x16float(amb.rg), pack2x16float(vec2f(amb.b, ext)));
  hP[b + 1u] = vec4u(pack2x16float(vec2f(selfv, dh)), pack2x16float(vec2f(f0, f1)), 0u, 0u);
}
`;

export const shader = (has) => /* wgsl */ `
${COMMON}
@group(1) @binding(8) var hD: texture_depth_2d;
@group(1) @binding(9) var hDS: sampler_comparison;
@group(1) @binding(10) var<storage, read> hP: array<vec4u>;

fn hbOut(c: vec3f, a: f32, p: vec3f, q: vec3f, px: vec2f, share: f32) -> GOut { ${has.lit ? 'return gOutAL(c, a, p, q, share);' : has.outA ? 'return gOutA(c, a, p, q);' : 'if (a < gDither(px)) { discard; } return gOut(c, p, q);'} }
fn hbBend(s: vec2f, lever: f32) -> vec3f { let m = s * lever; return vec3f(m.x, -0.5 * dot(s, s) * lever, m.y); }

struct HbVO {
  @builtin(position) pos: vec4f,
  @location(0) uvq: vec4f,
  @location(1) p: vec3f,
  @location(2) prev: vec3f,
  @location(3) n: vec3f,
  @location(4) s: vec3f,
  @location(5) amb: vec4f,
  @location(6) @interpolate(flat) col: vec4f,
  @location(7) @interpolate(flat) m: vec4f,
  @location(8) @interpolate(flat) id: vec4u,
  @location(9) l: vec4f,
  @location(10) rest: vec3f,
  @location(11) @interpolate(flat) wall: f32,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> HbVO {
  var out: HbVO;
  let e = hV[ii]; let lod = e.z & 3u; let gr = hbGrid(lod); let per = (gr.x + 1u) * (gr.y + 1u);
  let ok = vi / per; let oi = e.y + ok; let k = vi % per;
  let o = hbOrg(oi); let id = e.x * 4u;
  let A = hI[id]; let B = hI[id + 1u]; let C = hI[id + 2u]; let D = hI[id + 3u];
  let P0 = hP[(e.w + ok) * 2u]; let P1 = hP[(e.w + ok) * 2u + 1u];
  let s0 = unpack2x16float(P0.x); let s1 = unpack2x16float(P0.y);
  let ab = unpack2x16float(P0.w); let amb = vec3f(unpack2x16float(P0.z), ab.x); let ext = ab.y;
  let sd = unpack2x16float(P1.x); let fl = unpack2x16float(P1.y);
  let gq = f32(k % (gr.x + 1u)) / f32(gr.x) * 2.0 - 1.0; let gt = f32(k / (gr.x + 1u)) / f32(gr.y);
  let cam = gCam();
  let isFlower = o.mat == 1u || o.mat == 2u;
  let dist0 = distance(cam, A.xyz);
  var g = hbGeom(o, A, B, D, gq, gt, select(hbGrow(e), 1.0, o.mode == 1u), cam, dist0 * hU.k3.w, gr.y, gr.x);
  let base = A.y + o.gy + sd.y;
  g.p.y += sd.y;
  let hgt = g.p.y - base;
  if (hgt > D.x) { g.p.y = base + D.x; }
  let lever = g.flex * 0.8 * mix(1.0, A.w, 0.7);
  let fw = select(gt, 0.5, o.mode == 2u || o.mode == 3u);
  let w = g.p + hbBend(s0, lever) + g.n * (fl.x * fw);
  out.prev = g.p + hbBend(s1, lever) + g.n * (fl.y * fw);
  out.p = w; out.rest = g.p;
  out.wall = select(0.0, o.aux, (u32(D.z) & 1u) != 0u && o.mode == 0u);
  out.pos = gViewProj() * vec4f(w, 1.0);

  var selfv = clamp(sd.x + o.grad * (gt - 0.5) * 1.6, 0.0, 1.0);
  selfv = pow(max(selfv, 0.002), hU.k0.z);
  let inS = select(1.0, smoothstep(0.15, 1.15, hgt / max(B.w, 0.01)), B.w > 0.005);
  let sw = mix(1.0, inS, hU.k2.w);
  let ao = pow(max(o.ao, 0.01), hU.k0.z) * mix(0.45, 1.0, sw);
  out.amb = vec4f(amb, selfv * mix(0.35, 1.0, sw));
  out.n = normalize(g.n + vec3f(s0.x, 0.0, s0.y) * (min(g.flex * 2.0, 1.0) * 0.8) + g.s * (fl.x * 25.0)); out.s = g.s;
  out.uvq = vec4f(hbUV(g.uv), g.q);
  var tint = o.col * hU.k0.x;
  if (o.mat == 0u || o.mat == 5u) { tint *= C.rgb; } else if (isFlower) { tint *= mix(vec3f(1.0), C.rgb, 0.3); }
  out.col = vec4f(tint, o.tr);
  out.m = vec4f(o.gloss, o.age, o.fold, o.seed);
  out.id = vec4u(o.tile, o.mode | (o.mat << 3u), u32(D.z), (e.z >> 2u) & 1023u);
  var cov = g.cov;
  if (isFlower && hU.k2.x < 0.999) { cov *= step(fract(o.ph * 3.7 + C.w), hU.k2.x); }
  out.l = vec4f(ao, cov, ext, f32(lod));
  if (cov <= 0.001) { out.pos = vec4f(2.0, 2.0, 2.0, 1.0); }
  return out;
}

fn hbGGX(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: f32) -> f32 {
  let nl = dot(n, l); if (nl <= 0.0) { return 0.0; }
  let nv = max(dot(n, v), 1e-3); let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  let a = max(rough * rough, 0.02); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (3.14159 * d * d);
  let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let x = 1.0 - vh; let x2 = x * x; let F = f0 + (1.0 - f0) * x2 * x2 * x;
  return min(D * V * nl * 3.14159, 30.0) * F;
}
fn hbEnvB(f0: f32, rough: f32, nv: f32) -> f32 {
  let r = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y * (1.0 - rough * 0.5);
}
fn hbBedShadow(p: vec3f, n: vec3f) -> f32 {
  let p4 = vec4f(p + gSunDir() * 0.006, 1.0);
  let c = vec3f(dot(hU.sm0, p4), dot(hU.sm1, p4), dot(hU.sm2, p4));
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  let tx = hU.k4.x * 1.2;
  var s = textureSampleCompareLevel(hD, hDS, uv + vec2f(tx, tx * 0.4), c.z);
  s += textureSampleCompareLevel(hD, hDS, uv + vec2f(-tx, -tx * 0.4), c.z);
  s += textureSampleCompareLevel(hD, hDS, uv + vec2f(-tx * 0.4, tx), c.z);
  s += textureSampleCompareLevel(hD, hDS, uv + vec2f(tx * 0.4, -tx), c.z);
  return s * 0.25;
}

@fragment fn fs(i: HbVO) -> GOut {
  let uv = i.uvq.xy; let q = i.uvq.zw;
  let tile = i.id.x; let mode = i.id.y & 7u; let mat = i.id.y >> 3u;
  let tc = textureSample(hC, hS, uv, tile);
  let tn = textureSample(hN, hS, uv, tile);
  var alpha = tc.a * i.l.y;
  let fw = fwidth(uv.y) * 256.0;
  let crisp = clamp((tc.a - 0.5) / max(fwidth(tc.a), 0.02) + 0.5, 0.0, 1.0) * i.l.y;
  alpha = mix(crisp, alpha, smoothstep(1.0, 4.0, fw));
  if (alpha < 0.01) { discard; }
  if (i.id.w != 0u) {
    let fc = i.id.w; let z = fract(gDither(i.pos.xy) + 0.618); let f = f32(fc & 255u) / 255.0;
    if (select((z < f), (z >= f), (fc < 256u))) { discard; }
  }
  let info = hT[tile * 3u + 2u];
  let L = gSunDir(); let E = gSunE();
  let toC = gCam() - i.p; let V = normalize(toC);
  var n = normalize(i.n); let S = normalize(i.s - n * dot(i.s, n)); let Bt = cross(n, S);
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  var alb = tc.rgb * i.col.rgb;
  var bump = (tn.xy * 2.0 - 1.0) * 1.5 * hU.k1.y;
  var rough = tn.z; let cav = tn.w;
  let gloss = i.m.x; let seed = i.m.w;
  var front = dot(n, V) >= 0.0;
  let leaf = mat == 0u;
  var selfv = i.amb.w;
  let bed = (i.id.z & 1u) != 0u && hU.k2.z > 0.5;
  var ao = i.l.x;
  var diff = vec3f(0.0); var spec = vec3f(0.0); var amb = vec3f(0.0);
  let sky = i.amb.rgb * hU.k2.y;
  let ext = i.l.z;

  if (mode == 0u || mode == 2u) {
    if (mode == 0u) {
      let crease = i.m.z * 0.55 * clamp(q.x * 6.0, -1.0, 1.0);
      let rip = sin(q.y * (9.0 + 8.0 * seed) + seed * 40.0 + sign(q.x) * 1.7) * smoothstep(0.3, 1.0, abs(q.x)) * 0.25;
      bump += vec2f(-crease, rip * (1.0 - smoothstep(4.0, 12.0, fw)));
    }
    var nn = normalize(n + S * bump.x + Bt * bump.y);
    var tr = vec3f(0.0);
    if (leaf) {
      let order = clamp(0.2 + 0.5 * q.y + 0.45 * q.x * q.x + (1.0 - cav) * -1.2 + (seed - 0.5) * 0.3 * q.x + (tn.z - 0.5) * 0.8, 0.0, 1.2);
      let ag = i.m.y * hU.k1.z;
      let sen = smoothstep(1.0 - ag, 1.25 - ag, order) * step(0.01, ag);
      let lum = dot(alb, lw);
      alb = mix(alb, vec3f(1.25, 1.0, 0.2) * lum * 1.5, sen * 0.8);
      let deadm = smoothstep(1.35 - ag, 1.5 - ag, order) * step(0.3, ag);
      alb = mix(alb, vec3f(0.13, 0.085, 0.045), deadm * 0.85);
      tr = alb * vec3f(1.05, 1.0, 0.18) * i.col.a * (0.75 + 0.35 * cav) * (1.0 - 0.8 * deadm);
      rough = clamp(rough + (0.5 - gloss) * 0.4 + sen * 0.2, 0.3, 0.95);
      if (!front) {
        let u = info.x;
        alb = mix(alb * u, vec3f(dot(alb, lw)) * u * vec3f(0.95, 1.05, 0.95), clamp(0.25 + (u - 1.3) * 0.4, 0.2, 0.7));
        rough = max(rough, 0.7);
      }
    } else if (mat == 1u || mat == 2u) {
      tr = alb * 0.55 * i.col.a;
      if (mode == 2u && !front && mat == 2u) { alb = mix(alb, vec3f(0.12, 0.14, 0.06), 0.3); }
    } else if (mat == 4u) { tr = alb * vec3f(0.6, 0.5, 0.35) * i.col.a; }
    else { tr = alb * 0.35 * i.col.a; }
    if (!front) { nn = -nn; if (leaf) { nn = normalize(-n + S * bump.x + Bt * bump.y); } }
    tr *= hU.k0.y;
    let nl = dot(nn, L); let ng = dot(select(-n, n, front), L);
    var vis = selfv;
    var visT = selfv;
    if (bed) {
      let sh = hbBedShadow(i.rest, n);
      let soft = mix(1.0, sh, clamp(hU.k0.z, 0.0, 1.0));
      vis = mix(soft, max(soft, selfv * 0.8), i.wall * 0.5) * mix(0.25, 1.0, selfv);
      visT = max(hbBedShadow(i.rest + L * 0.02, n), selfv * 0.35);
      visT = mix(1.0, visT, clamp(hU.k0.z, 0.0, 1.0));
    }
    let wrap = select(0.0, 0.35, mat == 2u || mat == 1u);
    let dl = clamp((nl + wrap) / (1.0 + wrap), 0.0, 1.0) * smoothstep(-0.25, 0.1, ng + wrap);
    diff = alb * dl * vis;
    let fwd = pow(max(dot(V, -L), 0.0), 3.0);
    diff += tr * clamp(-nl + 0.1, 0.0, 1.0) * (0.8 + 0.8 * fwd) * visT;
    let f0 = select(0.03, 0.04, leaf);
    var sp = hbGGX(nn, V, L, rough, f0) * hU.k1.x * select(0.5, 0.4 + 1.1 * gloss, leaf) * cav;
    sp = sp / (1.0 + sp * 0.6);
    spec = vec3f(sp) * vis * smoothstep(0.0, 0.2, ng);
    let occ = ao * cav * (0.8 + 0.2 * smoothstep(0.0, 0.5, q.y + select(0.0, 1.0, mode == 2u)));
    let up = 0.75 + 0.35 * nn.y;
    amb = (alb + tr * 0.4) * sky * vk_cvAmb(occ, alb + tr) * up;
    let nv = max(dot(nn, V), 0.05);
    let R = reflect(-V, nn);
    let envk = hbEnvB(f0, rough, nv) * smoothstep(-0.2, 0.4, R.y) * hU.k1.x * select(0.4, 1.0, front);
    amb += sky * envk * occ * occ * 0.6;
    if (hU.k1.w > 2.5) { amb = nn * 0.25 + 0.25; }
  } else {
    var nn = n;
    if (mode == 3u) {
      let r2 = min(dot(q, q), 1.0); let U = cross(n, S); nn = normalize(S * q.x + U * q.y + n * (sqrt(1.0 - r2) + 0.15));
      nn = normalize(nn + (S * bump.x + U * bump.y) * 0.5);
    }
    else if (mode == 4u) {
      nn = normalize(n * 0.8 + S * q.x * 1.1 + vec3f(0.0, 0.35, 0.0) + (S * bump.x + Bt * bump.y) * 0.6);
    }
    var vis = selfv;
    if (bed) { vis = mix(1.0, hbBedShadow(i.rest + L * 0.01, n), clamp(hU.k0.z, 0.0, 1.0)) * mix(0.6, 1.0, selfv); }
    let nl = dot(nn, L);
    let wrap = select(0.4, 0.3, mode == 1u);
    let dl = clamp((nl + wrap) / (1.0 + wrap), 0.0, 1.0);
    let trk = select(select(0.3, 0.22, mat == 2u || mat == 1u), 0.12, mode == 1u || mat == 4u) * i.col.a * hU.k0.y;
    diff = alb * (dl * 0.9 + trk * (0.6 + 0.8 * pow(max(dot(V, -L), 0.0), 3.0))) * vis * mix(0.5, 1.0, cav);
    spec = vec3f(hbGGX(nn, V, L, max(rough, 0.4), 0.035) * 0.5 * hU.k1.x) * vis;
    amb = alb * sky * vk_cvAmb(ao * cav, alb * 1.3) * (0.8 + 0.3 * nn.y);
  }
  let direct = (diff + spec) * E * ext;
  var c = direct + amb;
  let share = dot(direct, lw) / max(dot(c, lw), 1e-5) / select(1.0, 1.0 + 0.18 * i.wall, bed);
  if (bed) { c *= 1.0 + 0.18 * i.wall; }
  if (hU.k1.w > 0.5) {
    if (hU.k1.w < 1.5) {
      c = vec3f(select(selfv, hbBedShadow(i.rest, n), bed)) * 0.5;
    } else if (hU.k1.w < 2.5) { c = vec3f(ao) * 0.5; } else if (hU.k1.w < 3.5) { c = amb; } else if (hU.k1.w < 4.5) { c = alb * 2.0; } else { c = vec3f(ext) * 0.5; }
  }
  return hbOut(c, alpha, i.p, i.prev, i.pos.xy, share);
}

struct HbShO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) tile: u32 };
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> HbShO {
  let e = hV[ii]; let gr = hbGrid(e.z & 3u); let per = (gr.x + 1u) * (gr.y + 1u);
  let o = hbOrg(e.y + vi / per); let k = vi % per; let id = e.x * 4u;
  let A = hI[id];
  let g = hbGeom(o, A, hI[id + 1u], hI[id + 3u], f32(k % (gr.x + 1u)) / f32(gr.x) * 2.0 - 1.0, f32(k / (gr.x + 1u)) / f32(gr.y), hbGrow(e), A.xyz + gSunDir() * 100.0, 0.004, gr.y, gr.x);
  return HbShO(gShadowClip(g.p), hbUV(g.uv), o.tile);
}
@fragment fn fsShadow(i: HbShO) { if (textureSampleLevel(hC, hS, i.uv, i.tile, 2.0).a < 0.45) { discard; } }
`;
