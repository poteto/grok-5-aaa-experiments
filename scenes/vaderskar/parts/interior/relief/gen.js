import { NOISE, FORM } from './form.js';

export const FACE_VEC4 = 20;

const COMMON = /* wgsl */ `
struct Face {
  o: vec4f,    //
  ax: vec4f,   //
  ay: vec4f,   //
  n: vec4f,    //
  ext: vec4f,  //
  uv: vec4f,   //
  uv2: vec4f,  //
  at: vec4f,   //
  lm0: vec4f, lm1: vec4f, lmR: vec4f,
  tan: vec4f,
  q0: vec4f, q1: vec4f,  //
  k: vec4f,    //
  k2: vec4f,   //
  rc: vec4f,   //
  sh: vec4f,   //
  fm: vec4f, fn2: vec4f,  //
};
@group(0) @binding(0) var<storage, read> faces: array<Face>;
@group(0) @binding(1) var<storage, read> edges: array<vec2f>;
@group(0) @binding(2) var<storage, read> base: array<vec4f>;
@group(1) @binding(0) var tC: texture_2d<f32>;
@group(1) @binding(1) var tN: texture_2d<f32>;
@group(1) @binding(2) var tD: texture_2d<f32>;
@group(1) @binding(3) var smp: sampler;
@group(1) @binding(4) var<storage, read> joints: array<vec4f>;

var<private> F: Face;
fn flag(b: u32) -> bool { return (u32(F.ay.w) & b) != 0u; }
fn edgeAt(x: f32) -> vec2f {
  let ns = F.ext.w; let u = clamp((x - F.ext.x) / (F.ext.y - F.ext.x), 0.0, 1.0) * ns; let i = min(floor(u), ns - 1.0); let b = u32(F.at.x) + u32(i);
  return mix(edges[b], edges[b + 1u], u - i);
}
//
fn faceAt(g: vec2f) -> vec2f {
  if (flag(1u)) { return mix(mix(F.q0.xy, F.q0.zw, g.x), mix(F.q1.xy, F.q1.zw, g.x), g.y); }
  let x = mix(F.ext.x, F.ext.y, g.x); let e = edgeAt(x); return vec2f(x, mix(e.x, e.y, g.y));
}
fn uvAt(p: vec2f) -> vec2f { return F.uv.xy + F.uv.zw * p.x + F.uv2.xy * p.y; }
fn planeAt(p: vec2f) -> vec3f { return F.o.xyz + F.ax.xyz * p.x + F.ay.xyz * p.y; }
fn lodOf(size: f32, dim: vec2u) -> f32 { return max(log2(size / F.k.y) - log2(f32(textureDimensions(tC).x) / f32(dim.x)), 0.0); }
fn mapC(p: vec2f, s: f32) -> vec4f { return textureSampleLevel(tC, smp, uvAt(p), max(log2(s / F.k.y), 0.0)); }
fn mapD(p: vec2f, s: f32) -> vec4f { return textureSampleLevel(tD, smp, uvAt(p), lodOf(s, textureDimensions(tD))); }
//
fn mapN(p: vec2f, s: f32) -> vec2f {
  let n = textureSampleLevel(tN, smp, uvAt(p), lodOf(s, textureDimensions(tN))).xy * 2.0 - 1.0;
  return vec2f(n.x, -n.y);
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;

const JOINTS = /* wgsl */ `
fn jointAt(q: vec2f) -> vec4f {
  let hd = joints[0]; let ns = u32(hd.x); let n = u32(hd.y);
  if (n < 2u) { return vec4f(0.0); }
  let span = select(F.k2.w, F.k2.z, F.k2.x > 0.5);
  var k = 0u; while (k + 1u < ns && q.x > joints[1u + k / 4u][k % 4u]) { k++; }
  let o = 1u + (ns + 3u) / 4u + k * n;
  let u = clamp(q.y / span, 0.0, 1.0) * f32(n - 1u); let i = min(u32(u), n - 2u); let f = u - f32(i);
  let a = joints[o + i]; let b = joints[o + i + 1u];
  if (a.y != b.y) { return select(a, b, f > 0.5); }
  return vec4f(mix(a.x, b.x, f), a.y, mix(a.z, b.z, f), a.w);
}
`;

const RELIEF = /* wgsl */ `
fn mapGrain(p: vec2f, r: f32) -> f32 {
  var h = 0.0;
  for (var i = 1; i <= 4; i++) {
    let d = r * f32(i) * 0.5; let w = 1.0 - f32(i - 1) * 0.22;
    h += (mapN(p + vec2f(0.0, d), r * 0.6).y - mapN(p - vec2f(0.0, d), r * 0.6).y) * w;
  }
  return h * r * 0.35;
}
fn walkAt(rp: vec3f) -> f32 {
  let aisle = 1.0 - smoothstep(0.35, 1.0, abs(rp.x + 0.12 * sin(rp.z * 1.3)));
  let fore = (1.0 - smoothstep(-1.6, -1.0, rp.z)) * (1.0 - smoothstep(1.0, 2.6, abs(rp.x)));
  return max(aisle, fore * 0.85);
}

struct Board { cup: f32, lift: f32, round: f32, depth: f32, check: f32, grain: f32, chip: f32 };

var<private> gP: vec2f;
fn boardForm(q: vec2f, w: f32, L: f32, e: f32, s: u32, B: Board, wear: f32) -> Form {
  let ex = min(q.x, L - q.x); let ey = max(min(q.y, w - q.y), 0.0); let side = select(0, 1, q.y > w * 0.5);
  let v = clamp(q.y / w * 2.0 - 1.0, -1.0, 1.0);
  var h = 0.0; var cav = 0.0;
  let wide = clamp(w / 0.22, 0.3, 1.4);
  let cs = select(1.0, -0.7, r1(11, s) < 0.3);
  let cup = cs * (0.5 + 0.7 * r1(12, s)) * B.cup * wide * (0.7 + 0.6 * n1(q.x * 0.8, 13, s));
  h += cup * (v * v - 0.33);
  h += (r1(14, s) - 0.5) * B.lift + (r1(15, s) - 0.5) * B.lift * 1.5 * v + (n1(q.x * 1.1, 16, s) - 0.5) * B.lift;
  let r = min(B.round * (0.6 + 0.8 * n1(q.x * 2.5, 20 + side, s) + 0.6 * wear), w * 0.3);
  let ar = arris(ey, max(r, e * 1.3));
  h -= ar * B.depth * (0.8 + 0.5 * wear);
  cav += ar * ar * 0.5 + (1.0 - smoothstep(0.0, max(0.006, e), ey)) * 0.3;
  let ch = chips(q.x, ey, 30 + side, 0.5, B.round * 0.9, B.chip, s) * hold(B.round, e);
  h -= ch * B.depth * 0.8; cav += ch * 0.25;
  if (B.check > 0.0) {
    let prone = smoothstep(0.3, 0.7, r1(41, s));
    let ck = boardChecks(q, w, 0.9, 0.004, B.check * prone, e, s + 50u);
    let inner = smoothstep(0.01, 0.03, ey);
    h -= ck.x * 0.008 * inner; cav += ck.x * 0.8 * inner;
    h += (ck.y - ck.x) * 0.001 * inner;
  }
  if (B.grain > 0.0) {
    let zone = smoothstep(0.3, 0.8, even(fbm(q * vec2f(1.0, 3.0), s + 40u)));
    h += clamp(mapGrain(gP, 0.008), -0.0015, 0.0015) * B.grain * (0.5 + zone) * smoothstep(0.005, 0.02, ey);
  }
  return Form(h, cav);
}

fn floorTone(p: vec2f, e: f32) -> f32 { if (flag(8u)) { return fieldAt(p).y; } return lum(mapC(p, e).rgb); }

fn floorForm(p: vec2f, e: f32, s: u32) -> Form {
  let ed = edgeAt(p.x); let w = max(ed.y - ed.x, 0.03); let L = F.ext.y - F.ext.x;
  let q = vec2f(p.x - F.ext.x, p.y - ed.x);
  let ex = min(q.x, L - q.x); let ey = max(min(q.y, w - q.y), 0.0); let side = select(0, 1, q.y > w * 0.5);
  let rp = planeAt(p); let walk = walkAt(rp);
  let v = clamp(q.y / w * 2.0 - 1.0, -1.0, 1.0);
  let linked = flag(8u);
  let calm = mix(0.6, 1.0, smoothstep(0.5, 1.2, L));
  let inner = smoothstep(0.012, 0.04, min(ey, ex));
  var h = 0.0; var cav = 0.0;

  let wide = clamp(w / 0.25, 0.5, 1.4);
  let cs = select(1.0, -0.8, r1(11, s) < 0.3);
  h += cs * (0.6 + 0.6 * r1(12, s)) * 0.009 * wide * (0.7 + 0.6 * n1(q.x * 0.8, 13, s)) * (v * v - 0.33);
  h += (r1(14, s) - 0.5) * 0.008 + (r1(15, s) - 0.5) * 0.010 * v + (n1(q.x * 1.1, 16, s) - 0.5) * 0.008;
  h *= calm;

  var worn = 0.0; var fine = 0.0;
  let hol = even(fbm(vec2f(q.x * 1.1, q.y * 2.5), s + 70u));
  let mid = 1.0 - smoothstep(0.25, 1.0, abs(v + (n1(q.x * 1.5, 4, s) - 0.5) * 0.6));
  if (linked) {
    let c = fieldAt(p).x; var m = 0.0;
    for (var i = 0; i < 6; i++) {
      let o = vec2f(f32(i % 3 - 1) * 0.04, (f32(i / 3) - 0.5) * 0.04);
      m += fieldAt(vec2f(p.x + o.x, clamp(p.y + o.y, ed.x + 0.015, ed.y - 0.015))).x;
    }
    m /= 6.0; fine = c - m;
    worn = max(saturate(-m / 0.007), smoothstep(0.45, 0.9, hol) * mid * (0.4 + 0.6 * walk) * 0.8);
  } else { worn = smoothstep(0.3, 0.85, hol) * mid * (0.4 + 0.6 * walk); }
  worn *= calm;
  h -= worn * 0.014; cav += worn * 0.06;

  var tl = 0.0; var tm = 0.0;
  let gs = max(e, 0.004);
  for (var i = -2; i <= 2; i++) { tl += floorTone(p + vec2f(f32(i) * 0.008, 0.0), gs); }
  tl /= 5.0;
  for (var i = -3; i <= 3; i++) {
    tm += floorTone(vec2f(p.x, clamp(p.y + f32(i) * 0.012, ed.x + 0.015, ed.y - 0.015)), 0.012);
  }
  tm /= 7.0;
  let g = tanh((tm - tl) / max(tm, 0.03) * 5.0);
  let gz = (0.5 + 0.8 * smoothstep(0.25, 0.8, even(fbm(q * vec2f(1.0, 3.0), s + 40u)))) * (1.0 - 0.4 * worn) * inner * calm;
  h += g * 0.0022 * gz; cav += saturate(-g - 0.15) * 0.1 * gz;
  h += clamp(fine, -0.002, 0.0012) * 1.2 * inner * calm; cav += saturate(-fine * 450.0 - 0.3) * 0.25 * inner * calm;

  let gape = 0.001 + 0.0025 * smoothstep(0.2, 0.8, n1(q.x * 1.3, 22 + side, s)) + 0.0008 * n1(q.x * 12.0, 24 + side, s);
  let gap = 1.0 - smoothstep(gape * 0.6, gape + max(0.0015, e), ey);
  let r = min(0.007 * (0.6 + 0.8 * n1(q.x * 2.5, 20 + side, s) + 0.5 * walk), w * 0.2);
  let ar = arris(max(ey - gape, 0.0), max(r, e * 1.3));
  h -= (ar * 0.004 + gap * 0.009) * mix(0.6, 1.0, calm);
  cav += ar * ar * 0.15 + gap * 0.6;

  let ge = 0.0008 + 0.0015 * n1(q.y * 8.0, select(26, 27, q.x > L * 0.5), s);
  let gend = 1.0 - smoothstep(ge * 0.5, ge + max(0.002, e), ex);
  let ae = arris(max(ex - ge, 0.0), max(0.006, e * 1.3));
  h -= (ae * 0.002 + gend * 0.004) * calm; cav += (ae * ae * 0.1 + gend * 0.45) * calm;
  let endk = 1.0 - smoothstep(0.0, 0.5, ex);
  h += (r1(select(17, 18, q.x > L * 0.5), s) - 0.4) * 0.005 * endk * endk * calm;
  if (!linked) {
    let sp = endSplit(ex, q.y, w, 0.8, 0.006, e, select(1, 2, q.x > L * 0.5), s);
    let ck = boardChecks(q, w, 0.9, 0.005, 0.6, e, s + 50u).x * inner;
    h -= max(sp, ck) * 0.01; cav += max(sp, ck) * 0.85;
  }
  if (min(ex, ey) > 0.012) {
    let bg = lum(mapC(p, 0.06).rgb); let here = lum(mapC(p, 0.007).rgb); let near = lum(mapC(p, 0.022).rgb);
    let head = smoothstep(0.6, 0.35, here / max(bg, 0.02)) * smoothstep(0.6, 0.8, near / max(bg, 0.02));
    let ring = smoothstep(0.96, 0.82, near / max(bg, 0.02)) * smoothstep(0.6, 0.75, near / max(bg, 0.02));
    let k = hold(0.014, e);
    h += (head * 0.005 - ring * 0.003) * k; cav += ring * (1.0 - head) * 0.25 * k;
  }
  return Form(h, cav);
}

fn oval(p: vec2f, c: vec2f, r: vec2f) -> f32 { return 1.0 - smoothstep(0.8, 1.2, length((p - c) / r)); }
fn within(p: vec2f, lo: vec2f, hi: vec2f) -> f32 {
  let d = max(lo - p, p - hi); return 1.0 - smoothstep(-0.03, 0.1, max(d.x, d.y));
}
fn picture(p: vec2f) -> f32 {
  let rp = planeAt(p); var m = 0.0;
  for (var i = 0; i < 5; i++) {
    let o = vec2f(f32(i % 2 * 2 - 1) * f32(i / 2 % 2), f32(i % 2 * 2 - 1) * f32(1 - i / 2 % 2)) * select(0.06, 0.0, i == 4);
    let c = mapC(p + o, 0.04).rgb; let l = max(lum(c), 0.02); let warm = (c.r - c.b) / l;
    m = max(m, max(smoothstep(0.3, 0.5, warm), max(smoothstep(0.05, -0.12, warm), smoothstep(0.3, 0.18, l))));
  }
  if (abs(F.n.x) > 0.7) {
    let z = rp.zy;
    if (rp.x > 0.0) {
      m = max(m, max(within(z, vec2f(-4.6, 0.6), vec2f(-4.17, 2.1)), max(within(z, vec2f(-3.5, 0.7), vec2f(-2.05, 1.9)), within(z, vec2f(-2.15, 0.3), vec2f(-1.05, 1.5)))));
    }
    else {
      m = max(m, max(within(z, vec2f(-4.6, 0.25), vec2f(-3.55, 2.1)), max(oval(z, vec2f(-2.92, 1.25), vec2f(0.36, 0.52)), within(z, vec2f(-1.9, 0.25), vec2f(-1.05, 1.45)))));
    }
  } else if (rp.z < -4.0) {
    m = max(m, max(within(rp.xy, vec2f(-1.9, 1.2), vec2f(-1.1, 3.1)), within(rp.xy, vec2f(1.1, 1.2), vec2f(1.9, 3.1))));
  }
  return m;
}

fn panelForm(p: vec2f, e: f32, s: u32) -> Form {
  let uv = uvAt(p) * F.k2.zw; let q = select(uv, uv.yx, F.k2.x > 0.5);
  let J = jointAt(q);
  var f = Form(0.0, 0.0);
  if (J.w > 0.0) {
    let bs = s + u32(J.y) * 197u;
    let wob = (n1(q.x * 4.0, 6, bs) - 0.5) * 0.004;
    let js = s + (u32(J.y) + select(0u, 1u, J.x < 0.0)) * 197u;
    let gape = 0.25 + 0.75 * smoothstep(0.25, 0.75, n1(q.x * 0.9, 8, js));
    f = boardForm(vec2f(q.x + 1.0, J.z * J.w + wob), J.w, 100.0, e, bs, Board(0.014, 0.010, 0.02, 0.004 + 0.006 * gape, 0.0, 0.0, 0.0), 0.3);
    f.cav *= gape;
    let g = groove(J.x + wob, 0.004 + 0.004 * gape, e) * gape;
    f.h -= g * 0.006; f.cav += g * 0.5;
    let am = clamp((mapC(p, 0.006).a - mapC(p, 0.06).a) * F.k2.y, -0.004, 0.004) * smoothstep(0.015, 0.04, abs(J.x));
    f.h += am * 1.2;
  } else {
    let a0 = mapC(p, max(e, 0.004)).a; let a1 = mapC(p, 0.12).a;
    let am = clamp((a0 - a1) * F.k2.y, -0.006, 0.006);
    f.h = am * 2.0; f.cav = saturate(-am * 250.0) * 0.4;
  }
  let keep = 1.0 - 0.85 * picture(p);
  return Form(f.h * keep, f.cav * keep);
}

fn boardsForm(p: vec2f, e: f32, s: u32) -> Form {
  let ed = edgeAt(p.x); let w = max(ed.y - ed.x, 0.02); let L = F.ext.y - F.ext.x;
  let q = vec2f(p.x - F.ext.x, p.y - ed.x);
  var f = boardForm(q, w, L, e, s, Board(0.012, 0.008, 0.018, 0.010, 0.35, 1.5, 0.3), 0.3);
  f.h *= smoothstep(0.0, 0.1, min(q.x, L - q.x));
  return f;
}

fn formAt(p: vec2f, e: f32) -> Form {
  let s = u32(F.o.w); var f: Form; gP = p;
  switch (u32(F.ax.w)) {
    case 0u: { f = floorForm(p, e, s); }
    case 3u: { f = panelForm(p, e, s); }
    default: { f = boardsForm(p, e, s); }
  }
  f.h *= F.k.z * G.a.x; f.cav = saturate(f.cav * G.a.x);
  return f;
}
`;

const FIELD = /* wgsl */ `
struct GU { a: vec4f, sun: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(6) var<uniform> G: GU;
@group(0) @binding(7) var<storage, read> field: array<u32>;

fn fieldOne(c: vec2i) -> vec2f {
  let k = clamp(c, vec2i(0), vec2i(G.c.zw) - 1); return unpack2x16float(field[u32(k.y) * u32(G.c.z) + u32(k.x)]);
}
fn fieldAt(p: vec2f) -> vec2f {
  let t = F.fm.xy + F.fm.zw * p.x + F.fn2.xy * p.y; let i = vec2i(floor(t)); let f = fract(t);
  return mix(mix(fieldOne(i), fieldOne(i + vec2i(1, 0)), f.x), mix(fieldOne(i + vec2i(0, 1)), fieldOne(i + vec2i(1, 1)), f.x), f.y);
}
`;

export const PAD = 4;
export const bakeCode = () =>
  NOISE +
  FORM +
  COMMON +
  JOINTS +
  FIELD +
  RELIEF +
  /* wgsl */ `
const PAD = ${PAD};
@group(0) @binding(3) var<storage, read> list: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> hgt: array<u32>;
@group(0) @binding(5) var outS: texture_storage_2d<rgba8unorm, write>;

fn rectG(t: vec2i) -> vec2f {
  return clamp((vec2f(t) - f32(PAD)) / (F.rc.zw - f32(2 * PAD) - 1.0), vec2f(0.0), vec2f(1.0));
}
fn cell(t: vec2i) -> u32 {
  let c = clamp(t, vec2i(0), vec2i(F.rc.zw) - 1) + vec2i(F.rc.xy); return u32(c.y) * u32(G.c.x) + u32(c.x);
}

@compute @workgroup_size(8, 8) fn heights(@builtin(global_invocation_id) g: vec3u) {
  let L = list[g.z]; F = faces[L.x];
  let t = vec2i(g.xy) + vec2i(0, i32(L.y));
  if (any(t >= vec2i(F.rc.zw))) { return; }
  let q = rectG(t);
  let e = min(distance(faceAt(vec2f(q.x, 0.0)), faceAt(vec2f(q.x, 1.0))) / (F.rc.w - f32(2 * PAD)), distance(faceAt(vec2f(0.0, q.y)), faceAt(vec2f(1.0, q.y))) / (F.rc.z - f32(2 * PAD)));
  let f = formAt(faceAt(q), e);
  hgt[cell(t)] = pack2x16float(vec2f(f.h, f.cav));
}
fn H(t: vec2i) -> vec2f { return unpack2x16float(hgt[cell(t)]); }

@compute @workgroup_size(8, 8) fn derive(@builtin(global_invocation_id) g: vec3u) {
  let L = list[g.z]; F = faces[L.x];
  let t = vec2i(g.xy) + vec2i(0, i32(L.y));
  if (any(t >= vec2i(F.rc.zw))) { return; }
  let lo = vec2i(PAD); let hi = vec2i(F.rc.zw) - PAD - 1;
  let c = clamp(t, lo, hi);
  let a = H(c);
  let l = max(c - vec2i(1, 0), lo); let r = min(c + vec2i(1, 0), hi); let d = max(c - vec2i(0, 1), lo);
  let u = min(c + vec2i(0, 1), hi);
  let pl = planeAt(faceAt(rectG(l))); let pr = planeAt(faceAt(rectG(r))); let pd = planeAt(faceAt(rectG(d)));
  let pu = planeAt(faceAt(rectG(u)));
  let ex = pr - pl; let ey = pu - pd; let lx = max(length(ex), 1e-5); let ly = max(length(ey), 1e-5);
  let ax = ex / lx; let ay = ey / ly;
  let sx = (H(r).x - H(l).x) / lx; let sy = (H(u).x - H(d).x) / ly;
  let n = F.n.xyz;
  let T = normalize(F.tan.xyz - n * dot(n, F.tan.xyz)); let Bt = cross(n, T) * F.tan.w;
  let cx = lx / f32(max(r.x - l.x, 1)); let cy = ly / f32(max(u.y - d.y, 1));
  let bx = max(i32(0.04 / cx), 1); let by = max(i32(0.03 / cy), 1);
  let inset = select(vec2i(0), min(vec2i(vec2f(0.012) / vec2f(cx, cy)), (hi - lo) / 4), F.ax.w < 0.5);
  let lo2 = lo + inset; let hi2 = hi - inset; let c2 = clamp(c, lo2, hi2);
  let L2 = max(c2 - vec2i(bx, 0), lo2); let R2 = min(c2 + vec2i(bx, 0), hi2); let D2 = max(c2 - vec2i(0, by), lo2);
  let U2 = min(c2 + vec2i(0, by), hi2);
  let wx = (H(R2).x - H(L2).x) / (f32(max(R2.x - L2.x, 1)) * cx);
  let wy = (H(U2).x - H(D2).x) / (f32(max(U2.y - D2.y, 1)) * cy);
  let broad = clamp(vec2f(wx, wy), vec2f(-0.15), vec2f(0.15)) * F.sh.w;
  var tilt = -(ax * (sx + broad.x) + ay * (sy + broad.y)) * F.sh.x;
  let tl = length(tilt); if (tl > 1.0) { tilt /= tl; }

  var occ = 0.0;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.785398; let dir = vec2f(cos(an), sin(an)); var m = 0.0;
    for (var i = 1; i <= 3; i++) {
      let dist = 0.006 * f32(i * i) * 0.6 + 0.002;
      let o = clamp(c + vec2i(round(dir * dist / vec2f(cx, cy))), lo, hi);
      m = max(m, (H(o).x - a.x) / dist);
    }
    occ += saturate(m * 1.5);
  }
  let cav = saturate(max(a.y, occ / 8.0 * 0.8) * F.sh.y);

  var sh = 0.0; let sn = dot(G.sun.xyz, n);
  if (sn > 0.05) {
    let d2 = vec2f(dot(G.sun.xyz, ax), dot(G.sun.xyz, ay)); let l2 = max(length(d2), 1e-3); let rise = sn / l2;
    let dir = d2 / l2;
    for (var i = 1; i <= 10; i++) {
      let dist = 0.0015 * f32(i) * (1.0 + f32(i) * 0.25);
      let o = clamp(c + vec2i(round(dir * dist / vec2f(cx, cy))), lo, hi);
      sh = max(sh, saturate((H(o).x - a.x - rise * dist) / 0.0012));
    }
  }
  let tt = clamp(vec2f(dot(tilt, T), dot(tilt, Bt)), vec2f(-1.0), vec2f(1.0));
  let enc = sign(tt) * sqrt(abs(tt));
  textureStore(outS, t + vec2i(F.rc.xy), vec4f(enc * 0.5 + 0.5, cav, sh * F.sh.z));
}
@group(0) @binding(8) var<storage, read_write> kept: array<u32>;
@compute @workgroup_size(64) fn keep(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(G.c.x) / 2u; let i = g.x + g.y * 65536u; if (i * 2u >= W * u32(G.c.y) / 2u) { return; }
  var o = vec2f(0.0);
  for (var k = 0u; k < 2u; k++) {
    let c = i * 2u + k; let x = (c % W) * 2u; let y = (c / W) * 2u; let a = y * W * 2u + x;
    o[k] = 0.25 * (unpack2x16float(hgt[a]).x + unpack2x16float(hgt[a + 1u]).x + unpack2x16float(hgt[a + W * 2u]).x + unpack2x16float(hgt[a + W * 2u + 1u]).x);
  }
  kept[i] = pack2x16float(o);
}`;

export const genCode = () =>
  COMMON.replace(/@group\(1\)[^\n]*\n/g, '').replace(/fn lodOf[\s\S]*$/, '') +
  /* wgsl */ `
struct Job { face: u32, nx: u32, ny: u32, out: u32, g: vec4f, m: vec4f };
struct GU { a: vec4f, sun: vec4f, b: vec4f, c: vec4f };
const PAD = ${PAD}.0;
@group(0) @binding(3) var<storage, read> jobs: array<Job>;
@group(0) @binding(4) var<storage, read> hgt: array<u32>;
@group(0) @binding(5) var<storage, read_write> verts: array<f32>;
@group(0) @binding(6) var<uniform> G: GU;
@group(0) @binding(8) var<storage, read_write> ids: array<u32>;

fn H(c: vec2i) -> f32 {
  let k = clamp(c, vec2i(0), vec2i(F.rc.zw) / 2 - 1) + vec2i(F.rc.xy) / 2; let i = u32(k.y) * u32(G.c.x) / 2u + u32(k.x);
  return unpack2x16float(hgt[i / 2u])[i & 1u];
}
fn texelAt(g: vec2f) -> vec2f { return g * (F.rc.zw - 2.0 * PAD - 1.0) + PAD; }
fn Hb(t0: vec2f) -> f32 {
  let t = t0 * 0.5 - 0.25; let i = vec2i(floor(t)); let f = fract(t);
  return mix(mix(H(i), H(i + vec2i(1, 0)), f.x), mix(H(i + vec2i(0, 1)), H(i + vec2i(1, 1)), f.x), f.y);
}
fn touchCell(o: u32, n: vec2i, c: vec2i) -> f32 {
  let k = clamp(c, vec2i(0), n - 1); let i = u32(k.y * n.x + k.x); return edges[o + 4u + i / 2u][i % 2u];
}
fn touchAt(o: u32, rp: vec3f) -> f32 {
  let hd = edges[o + 1u]; let q = select(select(rp.xy, rp.xz, hd.y < 1.5), rp.yz, hd.y < 0.5);
  let n = vec2i(edges[o + 2u]); let t = (q - edges[o]) / hd.x - 0.5; let i = vec2i(floor(t)); let f = fract(t);
  return mix(mix(touchCell(o, n, i), touchCell(o, n, i + vec2i(1, 0)), f.x), mix(touchCell(o, n, i + vec2i(0, 1)), touchCell(o, n, i + vec2i(1, 1)), f.x), f.y);
}
fn freeAt(rp: vec3f, du: vec3f, dv: vec3f) -> f32 {
  if (F.at.z < 0.5) { return 1.0; }
  let o = u32(F.at.z) - 1u; let span = length(du) + length(dv);
  var d = touchAt(o, rp);
  if (d > span + 0.2) { return 1.0; }
  if (span > 0.03) {
    for (var i = -2; i <= 2; i++) {
      for (var j = -2; j <= 2; j++) {
        d = min(d, touchAt(o, rp + du * (f32(i) * 0.5) + dv * (f32(j) * 0.5)));
      }
    }
    d -= span * 0.25;
  } else { d -= span; }
  return smoothstep(0.015, 0.13, d);
}
fn heightAt(g: vec2f, foot: vec2f) -> f32 {
  let t = texelAt(g);
  if (max(foot.x, foot.y) < 3.0) { return Hb(t); }
  let o = foot * 0.3;
  return (Hb(t) * 2.0 + Hb(t + o) + Hb(t - o) + Hb(t + vec2f(o.x, -o.y)) + Hb(t + vec2f(-o.x, o.y))) / 6.0;
}
fn gather(t: f32, band: f32, share: f32) -> f32 {
  let m = min(t, 1.0 - t);
  let d = select(band + (m - share) / (0.5 - share) * (0.5 - band), m / share * band, m < share);
  return select(d, 1.0 - d, t > 0.5);
}
fn gridAt(J: Job, i: i32, j: i32) -> vec2f {
  var u = vec2f(f32(i) / f32(J.nx), f32(j) / f32(J.ny));
  if (F.ax.w < 0.5) {
    u.y = gather(u.y, min(0.02 / F.ext.z, 0.15), 0.25);
    let sd = u32(J.m.z) & 3u; let len = (J.g.z - J.g.x) * (F.ext.y - F.ext.x); let band = min(0.04 / len, 0.2);
    if (sd == 1u) { u.x = gather(u.x * 0.5, band * 0.5, 0.15) * 2.0; }
    else if (sd == 2u) { u.x = 1.0 - gather((1.0 - u.x) * 0.5, band * 0.5, 0.15) * 2.0; }
    else if (sd == 3u) { u.x = gather(u.x, band, 0.25); }
  } else {
    u.y = mix(u.y, 0.5 - 0.5 * cos(3.14159265 * u.y), J.m.x);
  }
  return mix(J.g.xy, J.g.zw, u);
}

struct B { p: vec3f, n: vec3f, c: vec4f, uv: vec2f };
fn baseOne(i: u32) -> B {
  let a = base[i * 3u]; let b = bitcast<vec4u>(base[i * 3u + 1u]); let e = base[i * 3u + 2u];
  let n = unpack2x16snorm(b.x); let nz = unpack2x16snorm(b.y);
  return B(a.xyz, vec3f(n, nz.x), vec4f(unpack2x16float(b.z), unpack2x16float(b.w)), e.xy);
}
fn baseAt(g: vec2f, p: vec2f) -> B {
  if (flag(2u)) { var b = baseOne(u32(F.at.y)); b.p = planeAt(p); return b; }
  let gx = F.uv2.z; let gy = F.uv2.w;
  var s = g.y;
  for (var i = 0; i < 4; i++) {
    let c = 0.5 - 0.5 * cos(3.14159265 * s); let r = s + (c - s) * 0.6;
    let dr = 0.4 + 0.6 * 1.5707963 * sin(3.14159265 * s); s = clamp(s - (r - g.y) / dr, 0.0, 1.0);
  }
  let u = vec2f(g.x * (gx - 1.0), s * (gy - 1.0));
  let i = min(floor(u), vec2f(gx - 2.0, gy - 2.0)); let f = u - i;
  let o = u32(F.at.y) + u32(i.x) * u32(gy) + u32(i.y); let st = u32(gy);
  let A = baseOne(o); let Bq = baseOne(o + 1u); let C = baseOne(o + st); let D = baseOne(o + st + 1u);
  return B(mix(mix(A.p, Bq.p, f.y), mix(C.p, D.p, f.y), f.x), normalize(mix(mix(A.n, Bq.n, f.y), mix(C.n, D.n, f.y), f.x)),
    mix(mix(A.c, Bq.c, f.y), mix(C.c, D.c, f.y), f.x), mix(mix(A.uv, Bq.uv, f.y), mix(C.uv, D.uv, f.y), f.x));
}

@compute @workgroup_size(64) fn build(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let J = jobs[wg.y]; let W = J.nx + 3u; let Hh = J.ny + 3u; let k = wg.x * 64u + li;
  if (k >= W * Hh) { return; }
  F = faces[J.face];
  let ri = i32(k % W) - 1; let rj = i32(k / W) - 1;
  let i = clamp(ri, 0, i32(J.nx)); let j = clamp(rj, 0, i32(J.ny));
  let g = gridAt(J, i, j); let p = faceAt(g);
  let b = baseAt(g, p);
  let foot = (J.g.zw - J.g.xy) / vec2f(f32(J.nx), f32(J.ny)) * (F.rc.zw - 2.0 * PAD);
  var h = heightAt(g, foot) * G.a.x;
  var lift = 0.0;
  if (F.lm1.w > 0.0) {
    h = heightAt(g, min(foot, vec2f(2.0))) * G.a.x;
    h = select(0.03 * tanh(h / 0.03), 0.012 * tanh(h / 0.012), h > 0.0) + 0.004 * G.a.x;
    lift = F.lm1.w * G.a.x;
  }
  let cu = max(distance(p, faceAt(gridAt(J, max(i - 1, 0), j))), distance(p, faceAt(gridAt(J, min(i + 1, i32(J.nx)), j))));
  let cv = max(distance(p, faceAt(gridAt(J, i, max(j - 1, 0)))), distance(p, faceAt(gridAt(J, i, min(j + 1, i32(J.ny))))));
  h *= freeAt(b.p, F.ax.xyz * cu, F.ay.xyz * cv);
  let sides = u32(J.m.z);
  var pos = b.p + F.n.xyz * h;
  if (ri != i || rj != j) {
    let border = (ri < 0 && (sides & 1u) != 0u) || (ri > i32(J.nx) && (sides & 2u) != 0u) || (rj < 0 && (sides & 4u) != 0u) || (rj > i32(J.ny) && (sides & 8u) != 0u);
    if (border) { pos = b.p + F.n.xyz * select(0.0, min(h, 0.0) - 0.02, flag(16u)); }
    else { pos -= F.n.xyz * (0.002 + J.m.y * 0.25); }
  }
  let uv = uvAt(p);
  let lm = clamp(vec2f(dot(F.lm0.xyz, vec3f(1.0, p)), dot(F.lm1.xyz, vec3f(1.0, p))), F.lmR.xy, F.lmR.zw);
  let at = (F.rc.xy + texelAt(g) + 0.5) / G.c.xy;
  let n = b.n;
  let nn = n * (1.0 + at.y);
  let T = normalize(F.tan.xyz - n * dot(n, F.tan.xyz)) * (1.0 + clamp(dot(pos - b.p, n) - lift, -0.045, 0.04) * 20.0);
  let col = b.c.rgb * (G.b.y + F.lm0.w * G.a.x);
  let o = (J.out + k) * 18u;
  verts[o] = pos.x; verts[o + 1u] = pos.y; verts[o + 2u] = pos.z;
  verts[o + 3u] = nn.x; verts[o + 4u] = nn.y; verts[o + 5u] = nn.z;
  verts[o + 6u] = uv.x; verts[o + 7u] = uv.y;
  verts[o + 8u] = col.r; verts[o + 9u] = col.g; verts[o + 10u] = col.b; verts[o + 11u] = b.c.a;
  verts[o + 12u] = T.x; verts[o + 13u] = T.y; verts[o + 14u] = T.z;
  verts[o + 15u] = (2.0 + at.x) * F.tan.w;
  verts[o + 16u] = lm.x; verts[o + 17u] = lm.y;
  if (G.b.z > 0.5) { ids[J.out + k] = u32(F.n.w); }
}
`;

export const profileCode = /* wgsl */ `
@group(0) @binding(0) var tC: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var<uniform> U: vec4f;
@group(0) @binding(4) var<storage, read_write> outp: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(U.y)) { return; }
  let c = (f32(g.x) + 0.5) / U.y; let a = (f32(g.y) + 0.5) / U.z;
  let uv = select(vec2f(a, c), vec2f(c, a), U.x > 0.5);
  outp[g.y * u32(U.y) + g.x] = textureSampleLevel(tC, smp, uv, U.w).a;
}`;

export const indexCode = /* wgsl */ `
@group(0) @binding(0) var<storage, read> list: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> idx: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let L = list[wg.y]; let W = (L.y & 255u) + 2u; let H = ((L.y >> 8u) & 255u) + 2u; let k = wg.x * 64u + li;
  if (k >= W * H) { return; }
  let i = k % W; let j = k / W; let a = L.x + j * (W + 1u) + i; let b = a + 1u; let c = a + W + 1u; let d = c + 1u;
  var q = array<u32, 6>(a, b, d, a, d, c);
  if (((i + j) & 1u) == 0u) { q = array<u32, 6>(a, b, c, b, d, c); }
  if ((L.y >> 16u) != 0u) { let t0 = q[1]; q[1] = q[2]; q[2] = t0; let t1 = q[4]; q[4] = q[5]; q[5] = t1; }
  let o = L.z + k * 6u;
  for (var m = 0u; m < 6u; m++) { idx[o + m] = q[m]; }
}`;
