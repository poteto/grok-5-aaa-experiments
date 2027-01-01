import { shader, uniformBuffer } from '../../engine/gpu.js';
import { DEPTH_STATE, DEPTH_FORMAT, HDR_FORMAT, VEL_FORMAT } from '../../engine/renderer.js';
import { lightWGSL } from './light.js';

export const KC = 5,
  KW = 2,
  KF = 26,
  EF = 24,
  LF = 20,
  NU = 20;

export const SHADE = {
  grit: 0.5,
  rag: 0.9,
  hair: 1.0,
  sink: 0.012,
  soft: 0.012,
  shadow: 0.08,
  embed: 0.0,
  edge: 1.0,
  lobe: 0.95,
  comp: 0.1,
  relief: 0.6,
  occ: 0.6,
  crust: 1.0,
  tuft: 0.9,
  loose: 0.8,
  probe: 1.0,
  fur: 1.0,
  level: 0.95,
  crumbly: 0.5,
  chest: 0.6,
  lift: 1.0,
  pad: 0.8,
  cover: 8.0,
  shutter: 0.004,
  gsize: 1.15,
  csize: 1.0,
  powder: 0.05,
  wsize: 0.65,
  wlife: 0.32,
  flake: 3.0,
  depth: 0.6,
  clear: 0.8,
  clearR: 0.075,
  bodyClear: 0.95,
  light: 1.0,
  sat: 0.6,
  wisp: 2.2,
  open: 0.75,
  fmin: 1.15,
  cool: 0.3,
  crisp: 0.8,
  form: 0.4,
  tone: 1.0,
  least: 0.7,
  vary: 0.6,
  stray: 0.08,
  zcut: 0.35,
  mid: 0.3,
  sort: 1.0,
  glint: 0.12,
};

export const head = (c) => /* wgsl */ `
struct PkU { a: vec4f, ax: vec4f, w: vec4f, hd: vec4f, bd: vec4f, k: array<vec4f, ${NU - 5}> };
@group(2) @binding(0) var<uniform> pu: PkU;
fn plm(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn ph3(s: u32) -> vec3f { let h = hashU(s); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
fn pg3(s: u32) -> vec3f { return (ph3(s) + ph3(s + 7919u) - 1.0) * 2.4; }
fn pcorner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }
fn pfly(p: vec3f, v: vec3f, k: f32, t: f32, tv: vec3f) -> vec3f { return p + tv * t + (v - tv) * ((1.0 - exp(-k * t)) / k); }
${lightWGSL(c)}
// Thrown snow in front of the head thins out, so the face stays readable.
fn pclear(p: vec3f, body: f32) -> f32 {
  let k = pu.k[6];
  let toH = pu.hd.xyz - frame.camPos.xyz; let dh = length(toH); let ah = toH / dh;
  let toP = p - frame.camPos.xyz; let along = dot(toP, ah);
  let off = length(toP - ah * along) * dh / max(along, 0.1);
  let front = 1.0 - smoothstep(dh + 0.02, dh + 0.14, along);
  let hd = (1.0 - smoothstep(k.y * 0.8, k.y * 1.6, off)) * front * k.x;
  // the trunk, from chest to rump
  var bd = 0.0;
  if (body > 0.0 && k.z > 0.0) {
    let dir = toP / max(length(toP), 1e-4);
    let b0 = pu.bd.xyz - frame.camPos.xyz; let b1 = pu.k[13].xyz - frame.camPos.xyz;
    let ax = b1 - b0; let w0 = b0;
    let aa = max(dot(ax, ax), 1e-5); let ad = dot(ax, dir); let den = max(aa - ad * ad, 1e-5);
    let u = saturate((ad * dot(w0, dir) - dot(ax, w0)) / den);
    let toB = b0 + ax * u; let db = length(toB); let ab = toB / db;
    let al2 = dot(toP, ab); let off2 = length(toP - ab * al2) * db / max(al2, 0.1);
    bd = (1.0 - smoothstep(0.08, 0.2, off2)) * (1.0 - smoothstep(db + 0.02, db + 0.16, al2)) * k.z * body;
  }
  return (1.0 - hd) * (1.0 - bd);
}
`;

const LUMP = /* wgsl */ `
struct Lp { c: vec4f, x: vec4f, y: vec4f, z: vec4f, v: vec4f };
@group(2) @binding(1) var<storage, read> lp: array<Lp>;
struct LV {
  @builtin(position) pos: vec4f,
  @location(0) o: vec3f,
  @location(1) @interpolate(flat) c: vec4f,
  @location(2) @interpolate(flat) x: vec4f, @location(3) @interpolate(flat) y: vec4f, @location(4) @interpolate(flat) z: vec4f,
  @location(5) @interpolate(flat) d: vec4f,   // view dir, vis
  @location(6) @interpolate(flat) e: vec4f,   // air in-scatter, sun on the snowfield
  @location(7) @interpolate(flat) f: vec4f,   // -, pixel size
  @location(8) @interpolate(flat) g: vec4f,   // vel, sink, radius
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LV {
  var o: LV; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let L = lp[ii];
  let c = L.c.xyz;
  let toC = c - frame.camPos.xyz; let dist = length(toC); let d = toC / dist;
  let R = max(length(L.x.xyz), max(length(L.y.xyz), length(L.z.xyz)));
  let cc = frame.viewProj * vec4f(c, 1.0);
  if (cc.w < 0.1 || R <= 0.0) { return o; }
  let rt = normalize(cross(d, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-5, 0.0, 0.0)); let up = cross(rt, d);
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / cc.w;
  let px = 1.0 / ppm;
  let q = pcorner(vi);
  let ext = R * select(1.5, 1.7, L.c.w > 0.5) + px * 1.5;
  let off = (rt * q.x + up * q.y) * ext;
  o.pos = frame.viewProj * vec4f(c + off, 1.0);
  o.o = off;
  o.c = L.c; o.x = L.x; o.y = L.y; o.z = L.z;
  if (L.c.w < 0.5) { o.y.w *= pclear(c, 1.0); }
  let N = normalize(L.y.xyz);
  let L0 = frame.sunDir.xyz;
  // Sun on a held clump: looked up over its top, clear of the shell that stands in for the coat in the shadow map,
  // on its sunward and its far side. Light spreads through the snow between the two.
  let hy = length(L.y.xyz);
  var vis = 0.0; var vis2 = 0.0;
  if (L.c.w > 0.5) {
    let tl = normalize(L0 - N * dot(L0, N) + vec3f(1e-4, 0.0, 0.0));
    let up_ = c + N * (hy * 0.8 + 0.012 * pu.k[1].x);
    vis = pvis(up_ + tl * (0.6 * R), 4);
    vis2 = pvis(up_ - tl * (0.6 * R) - N * (hy * 0.5), 4);
  } else { vis = pvis(c + L0 * 0.01, 4); vis2 = vis; }
  o.d = vec4f(d, vis);
  o.e = vec4f(pair(vec3f(0.0), c), max(pfield(c), vis * 0.6));
  o.f = vec4f(vis2, select(0.0, popen(c), L.c.w > 0.5 && pu.k[0].z > 0.0), 0.0, px);
  o.g = vec4f(velocityOf(frame.viewProjNJ * vec4f(c, 1.0), frame.prevViewProjNJ * vec4f(c - L.v.xyz, 1.0)), L.v.w, R);
  return o;
}
struct Hit { a: f32, t: f32, n: vec3f, ng: vec3f, q: vec3f, V: f32, halo: f32, path: f32, g: f32 };
fn psmin(a: f32, b: f32, k: f32) -> f32 { let h = saturate(0.5 + 0.5 * (b - a) / k); return mix(b, a, h) - k * h * (1.0 - h); }
var<private> pl0: vec4f; var<private> pl1: vec4f; var<private> pl2: vec4f; var<private> pl3: vec4f; var<private> pl4: vec4f;
var<private> pso: vec3f; var<private> prag: f32; var<private> pdet: f32; var<private> pflat: f32; var<private> pgs: vec3f; var<private> pcut: vec3f;
fn pbase(q: vec3f) -> f32 {
  // a core and uneven lobes packed together
  var d = length(q * vec3f(1.0, 1.1, 1.0)) - 0.66;
  d = psmin(d, length(q - pl0.xyz) - pl0.w, 0.2);
  d = psmin(d, length(q - pl1.xyz) - pl1.w, 0.2);
  d = psmin(d, length(q - pl2.xyz) - pl2.w, 0.16);
  d = psmin(d, length(q - pl3.xyz) - pl3.w, 0.16);
  d = psmin(d, length(q - pl4.xyz) - pl4.w, 0.16);
  // pressed on top where it was packed, and broken off on one side
  d = mix(d, -psmin(-d, -(q.y - 0.6), 0.15), pflat);
  return -psmin(-d, -(dot(q, pcut) - 0.62), 0.12);
}
// ---- pad: a soft layer of powder lying in the coat, as a height over the skin ----
// q.x runs along the fur, q.z across it, q.y out of the skin. The layer is thick in its core and feathers
// outward, where tufts of fur stand through it.
var<private> pcr: f32; var<private> pax: vec3f; var<private> pcv: f32; var<private> ptuft: f32;
fn pnz(p: vec2f) -> vec2f { return (textureSampleLevel(noiseTex, repeatSmp, p, 0.0).rg - 0.5) * 3.2; }
// 2D crumbs: x height 0..1, yz offset from the crumb's centre
fn pcell2(p: vec2f) -> vec3f {
  let b = floor(p - 0.5); var best = 9.0; var o = vec2f(0.0); var amp = 1.0;
  for (var i = 0; i < 4; i++) {
    let c = b + vec2f(f32(i & 1), f32(i >> 1));
    let h = hash12(c); let j = fract(vec2f(h, h * 17.31));
    let d = p - (c + 0.5 + (j - 0.5) * 0.6);
    let e = dot(d, d) / (0.55 + 0.9 * fract(h * 71.7));
    if (e < best) { best = e; o = d; amp = 0.65 + 0.6 * fract(h * 29.3); }
  }
  return vec3f(saturate((1.0 - sqrt(best) * 1.25) * amp), o * amp);
}
// crumb coordinates, warped and turned so that crumbs differ in size and do not line up
fn pcw(m: vec2f, cs: f32) -> vec2f {
  let w = pnz(m / 0.06 + pso.zx) * 0.004 + pnz(m / 0.022 + pso.xz) * 0.0012;
  let r = m + w;
  return vec2f(r.x * 0.8 - r.y * 0.6, r.x * 0.6 + r.y * 0.8) / cs + pso.xy;
}
// x: amount of snow over this point (below 0 none), y: crumb height
fn pcrust(s: vec2f) -> vec2f {
  let m = s * pax.xz;                       // metres
  let o = pso.xy * 0.137;
  // broad, uneven footprint that trails along the fur
  let w1 = pnz(s * vec2f(0.2, 0.24) + o);
  let sw = s + w1 * 0.3;
  let rr = length(vec2f((sw.x + 0.1) * select(1.15, 0.9, sw.x > -0.1), sw.y));
  var t = 1.0 - rr;
  t += w1.x * 0.2 + pnz(m / 0.07 + o.yx).y * 0.25;
  // tufts of fur standing through the thin parts, drawn out along the lie of the coat
  let mw = m + w1 * 0.004;
  let tf = pnz(vec2f(mw.x / 0.055, mw.y / 0.03) + o).x * 0.8 + pnz(vec2f(mw.x / 0.03, mw.y / 0.017) + o.yx).y * 0.6;
  t -= (tf * 0.6 + 0.3) * ptuft * (1.0 - 0.5 * smoothstep(0.15, 0.9, t));
  // crumbs
  let cs = max(0.009, pcv);
  let c = pcell2(pcw(m, cs)).x;
  t += (c - 0.45) * 0.5 * pu.k[1].y * (1.0 - 0.35 * smoothstep(0.2, 0.8, t));
  t = min(t, (1.3 - length(s)) * 2.0);
  return vec2f(t, c);
}
// the layer bends down over the curve of the head
fn pcrb(s: vec2f) -> f32 { let m = s * pax.xz; return -0.6 - min((m.y * m.y + 0.4 * m.x * m.x) / (2.0 * 0.035) * pcr / pax.y, 1.0); }
fn pcrt(c: vec2f) -> f32 { return 1.2 * pow(saturate(c.x * 1.5), 0.7) * (0.8 + 0.35 * c.y) + 0.08; }
fn psdf(q: vec3f) -> f32 {
  let g = q * pgs + pso;
  let n1 = vnoise3(g * 1.7) - 0.5;
  var d = pbase(q) + n1 * 0.5 * prag;
  if (pdet > 0.05 && d < 0.4) {
    // ridged detail: crumbs with creases between them
    let r2 = abs(vnoise3(g * 3.6 + 5.0) - 0.5) * 2.0 - 0.4;
    d += (r2 * 0.2 + (vnoise3(g * 7.0 + 9.0) - 0.5) * 0.14) * prag * pdet;
  }
  return d;
}
fn plobe(sd: u32, j: u32, ball: f32, k: f32) -> vec4f {
  let r = ph3(sd + j * 31u);
  let an = f32(j) * 1.2566 + r.x * 1.6;
  let el = mix((r.y - 0.4) * 0.7, (r.y - 0.5) * 2.2, ball);
  let big = select(0.0, 0.12, j < 3u);
  return vec4f(vec3f(cos(an) * cos(el), sin(el), sin(an) * cos(el)) * (0.42 + 0.25 * r.z) * k, 0.24 + big + 0.2 * fract(r.x * 7.3 + r.z));
}
// rounded granules: x height, yzw offset from the granule's centre
fn pcell(p: vec3f) -> vec4f {
  let b = floor(p - 0.5); var best = 9.0; var o = vec3f(0.0);
  for (var i = 0; i < 8; i++) {
    let c = b + vec3f(f32(i & 1), f32((i >> 1) & 1), f32((i >> 2) & 1));
    let h = hash13(c); let j = fract(vec3f(h, h * 7.13, h * 31.7));
    let d = p - (c + 0.5 + (j - 0.5) * 0.7);
    let e = dot(d, d) / (0.6 + 0.8 * j.x);
    if (e < best) { best = e; o = d; }
  }
  return vec4f(saturate(1.0 - sqrt(best) * 1.3), o);
}
fn phit(i: LV) -> Hit {
  var h: Hit; h.a = 0.0; h.t = 1e3; h.n = -i.d.xyz; h.ng = -i.d.xyz; h.q = vec3f(0.0); h.V = 1.0; h.halo = 0.0; h.path = 0.01; h.g = 0.5;
  let K1 = pu.k[1]; let K2 = pu.k[2]; let K3 = pu.k[3];
  let ax = vec3f(length(i.x.xyz), length(i.y.xyz), length(i.z.xyz));
  let Rm = mat3x3f(i.x.xyz / ax.x, i.y.xyz / ax.y, i.z.xyz / ax.z);
  let Tm = transpose(Rm);
  let o0 = (Tm * i.o) / ax; let d0 = (Tm * i.d.xyz) / ax;
  let dl = length(d0); let dn = d0 / dl;
  let pxl = i.f.w * dl;                       // one pixel in lump units
  let det = smoothstep(2.5, 12.0, 1.0 / pxl);
  let tc = -dot(o0, dn); let mid = o0 + dn * tc; let md = length(mid);
  let held = i.c.w;
  h.halo = 1.0 - smoothstep(0.7, 1.5, md);
  if (md > 1.45) { return h; }
  let sd = u32(i.x.w * 65535.0) * 7u + 11u;
  pso = ph3(sd) * 40.0; prag = K1.w; pdet = det;
  let ball = max(i.z.w, 1.0 - held);
  pflat = (1.0 - ball) * 0.7;
  pgs = ax / max(ax.x, max(ax.y, ax.z)) * 1.3;
  pax = ax; pcv = i.f.w * 2.2; ptuft = pu.k[4].x;
  pcr = select(0.0, pu.k[0].y, held > 0.5 && i.z.w < 0.15);
  let cr = ph3(sd + 5u) - 0.5; pcut = normalize(vec3f(cr.x, 0.25 + 0.5 * cr.y, cr.z) + vec3f(1e-3));
  pl0 = plobe(sd, 1u, ball, K3.y); pl1 = plobe(sd, 2u, ball, K3.y); pl2 = plobe(sd, 3u, ball, K3.y); pl3 = plobe(sd, 4u, ball, K3.y); pl4 = plobe(sd, 5u, ball, K3.y);
  let hc = sqrt(max(1.45 * 1.45 - md * md, 0.0));
  var t = tc - hc; var best = 1e3; var bt = t; var hit = false;
  var aa = max(pxl * 1.2, 0.05) * K3.x;
  var a = 0.0;
  if (pcr > 0.0) {
    // march through the slab that holds the layer
    h.halo = 0.0;
    var t0 = tc - hc; var t1 = tc + hc;
    if (abs(dn.y) > 1e-3) {
      let ya = (0.95 - o0.y) / dn.y; let yb = (-1.6 - o0.y) / dn.y;
      t0 = max(t0, min(ya, yb)); t1 = min(t1, max(ya, yb));
    }
    if (t1 <= t0) { return h; }
    let n_ = select(12, 24, det > 0.1);
    let dt_ = (t1 - t0) / f32(n_);
    var tp = t0; t = t0 + dt_ * 0.5;
    for (var s = 0; s < n_; s++) {
      let p = o0 + dn * t;
      let c = pcrust(p.xz);
      let bb = pcrb(p.xz);
      if (c.x > -0.03 && p.y < bb + pcrt(c) && p.y > bb - 0.35) {
        var lo = tp; var hi = t;
        for (var k = 0; k < 5; k++) { let md_ = 0.5 * (lo + hi); let pm = o0 + dn * md_; let cm = pcrust(pm.xz); if (cm.x > -0.03 && pm.y < pcrb(pm.xz) + pcrt(cm)) { hi = md_; } else { lo = md_; } }
        bt = hi; hit = true; break;
      }
      tp = t; t += dt_;
    }
    if (!hit) { return h; }
    let ph = o0 + dn * bt;
    let c = pcrust(ph.xz);
    a = smoothstep(-0.03, 0.4 + pxl, c.x) * select(pu.k[4].w, pu.k[4].y, i.z.w < 0.075);
    h.halo = saturate(c.x * 4.0 + 0.6);
  } else {
  let steps = select(8, 20, det > 0.1);
  for (var s = 0; s < steps; s++) {
    let d = psdf(o0 + dn * t);
    if (d < best) { best = d; bt = t; }
    if (d < 0.01) { hit = true; break; }
    t += max(d * 0.85, 0.04);
    if (t > tc + hc) { break; }
  }
  a = select(1.0 - smoothstep(0.0, aa, best), 1.0, hit);
  h.halo = max(h.halo * 0.5, 1.0 - smoothstep(0.0, 0.5, best));
  }
  if (a <= 0.0) { return h; }
  let q = o0 + dn * bt;
  if (pcr > 0.0) {
    let e2 = max(0.12, pxl);
    let c = pcrust(q.xz);
    let h0 = pcrb(q.xz) + pcrt(c);
    let sx = q.xz + vec2f(e2, 0.0); let sz = q.xz + vec2f(0.0, e2);
    let hx = pcrb(sx) + pcrt(pcrust(sx)) - h0;
    let hz = pcrb(sz) + pcrt(pcrust(sz)) - h0;
    let nc = normalize(vec3f(-clamp(hx, -0.4, 0.4), e2, -clamp(hz, -0.4, 0.4)));
    let m = q.xz * ax.xz;
    let cs = max(0.009, pcv);
    let cc0 = pcell2(pcw(m, cs));
    let cc = vec3f(cc0.x, cc0.y * 0.8 + cc0.z * 0.6, cc0.z * 0.8 - cc0.y * 0.6);
    let f2 = pnz(m / 0.012 + pso.yz);
    let nb2 = normalize(nc + vec3f(cc.y + f2.x * 0.3, 0.0, cc.z + f2.y * 0.3) * 0.9 * K1.z * max(det, 0.5));
    let ngc = normalize(normalize(vec3f(q.x * 0.9, 1.0, q.z * 0.9)) + nc * 0.6);
    h.a = a * i.y.w; h.t = bt / dl;
    h.V = clamp(mix(0.75, 1.0, saturate(c.x * 2.5)) * mix(0.8, 1.0, smoothstep(0.0, 0.8, c.y)), 0.1, 1.0);
    h.n = normalize(Rm * (nb2 / ax)); h.ng = normalize(Rm * (ngc / ax));
    h.q = vec3f(q.x, clamp((q.y - pcrb(q.xz)) / 1.25 * 1.4 - 0.6, -1.0, 1.0), q.z);
    h.path = (0.003 + 0.012 * saturate(c.x * 1.5)) * mix(0.7, 1.1, c.y);
    h.g = c.y;
    return h;
  }
  let e = vec2f(0.1, -0.1);
  var n = normalize(e.xyy * psdf(q + e.xyy) + e.yyx * psdf(q + e.yyx) + e.yxy * psdf(q + e.yxy) + e.xxx * psdf(q + e.xxx) + vec3f(0.0, 1e-4, 0.0));
  let ao = saturate((psdf(q + n * 0.25) / 0.25 + psdf(q + n * 0.5) / 0.5) * 0.6 - 0.1);
  var V = mix(0.55, 1.0, ao);
  let ng = normalize(mix(n, normalize(q + vec3f(0.0, 1e-3, 0.0)), 0.4));
  // granules of the surface, two to three millimetres across
  let hq = q * ax;
  let cs = max(0.003, i.g.w * 0.3);
  let gd = det * K1.z * smoothstep(0.8, 2.5, cs / i.f.w);
  var g1 = 0.5; var g2 = 0.5;
  if (gd > 0.02) {
    let c1 = pcell(hq / cs + pso);
    g1 = c1.x; g2 = vnoise3(hq / (cs * 0.45) + pso + 3.0);
    var b = c1.yzw; b -= n * dot(b, n);
    n = normalize(n + (b * 1.2 + (vec3f(g2, vnoise3(hq / (cs * 0.45) + 7.0), 1.0 - g2) - 0.5) * 0.6) * gd);
    V *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.6, g1)) * min(gd, 1.2);
  }
  // loose grains break the rim
  let rimv = saturate(dot(ng, -dn));
  a *= mix(1.0, smoothstep(0.05, 0.5, rimv + (g1 - 0.45) * 0.8 + (g2 - 0.5) * 0.6 + 0.1), saturate(gd * 1.5));
  if (held > 0.0) {
    // the lower part is sunk in the coat, and hairs cross its edge along the lie of the fur
    let wob = (vnoise(hq.xz / 0.008 + pso.xy) - 0.5) * 1.5;
    let hs = vnoise(vec2f(hq.z / 0.0016 + hq.y / 0.004 + wob, hq.x / 0.012) + pso.xy) * 0.6 + vnoise(vec2f(hq.z / 0.0045 + wob, hq.x / 0.02 + hq.y / 0.012) + pso.yz) * 0.4;
    let low = 1.0 - smoothstep(-0.75 + K2.w, 0.2 + K2.w - 0.35 * i.z.w, q.y);
    let rimz = smoothstep(0.6, 1.05, length(q.xz)) * (1.0 - 0.6 * i.z.w);
    let zone = max(low, rimz * 0.75);
    let cut = zone * 1.1 + ((hs - 0.5) * 2.2 + (0.45 - g1) * (0.6 + 0.8 * pu.k[1].y)) * (0.35 + zone) * K2.x * mix(0.6, 1.0, det) - 0.25;
    a *= mix(1.0, 1.0 - smoothstep(0.25, 0.75, cut), held);
    // the coat and the body close off the sky around its foot
    V *= 1.0 - (0.4 * low + 0.15 * (1.0 - smoothstep(-0.2, 0.8, q.y))) * held;
  }
  // snow between this point and the sun, through the body's ellipsoid
  let l0 = (Tm * frame.sunDir.xyz) / ax; let ll = length(l0); let ld = l0 / ll;
  let bq = dot(q, ld); let cq = dot(q, q) - 0.7;
  h.path = max(-bq + sqrt(max(bq * bq - cq, 0.0)), 0.0) / ll * mix(0.6, 1.0, g1);
  h.g = g1;
  h.a = a * i.y.w;
  h.t = bt / dl;
  h.V = clamp(V, 0.1, 1.0);
  h.n = normalize(Rm * (n / ax));
  h.ng = normalize(Rm * (ng / ax));
  h.q = q;
  return h;
}
`;
const LUMPF = /* wgsl */ `
@group(2) @binding(2) var depthT: texture_depth_2d;
@group(2) @binding(3) var normT: texture_2d<f32>;
struct TO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: LV) -> TO {
  var o: TO; o.v = vec2f(0.0);
  let K2 = pu.k[2]; let K3 = pu.k[3];
  let px = vec2i(i.pos.xy);
  let zs = linearDepth(textureLoad(depthT, px, 0));
  let fur = abs(textureLoad(normT, px, 0).w - 2.0) < 0.5;
  let h = phit(i);
  let held = i.c.w; let R = i.g.w;
  let zc = viewDepth(i.c.xyz);
  // contact shade on the fur around a held lump
  var sh = 0.0;
  if (held > 0.0 && fur && K2.z > 0.0) {
    let below = 0.6 + 0.4 * saturate(0.5 - i.o.y / R);
    sh = h.halo * K2.z * below * held * i.y.w * (1.0 - smoothstep(R * 1.0, R * 3.0, abs(zs - zc)));
  }
  var a = h.a;
  var col = vec3f(0.0);
  if (a > 0.0) {
    let wp = i.c.xyz + i.o + i.d.xyz * h.t;
    let dz = zs - viewDepth(wp);
    let sink = select(0.0, i.g.z, fur);
    let soft = select(0.002, K2.y, fur && held > 0.0);
    a *= saturate((dz + sink) / soft + select(0.5, 0.0, fur && held > 0.0));
    let v = -i.d.xyz;
    let n = normalize(h.n + v * max(0.05 - dot(h.n, v), 0.0));
    let ng = normalize(h.ng + v * max(0.05 - dot(h.ng, v), 0.0));
    let nb = normalize(mix(v, normalize(i.y.xyz), held));
    let N1 = normalize(i.y.xyz); let L1 = frame.sunDir.xyz;
    let tl1 = normalize(L1 - N1 * dot(L1, N1) + vec3f(1e-4, 0.0, 0.0));
    let along = dot(wp - i.c.xyz, tl1) / max(R, 1e-3);
    let vis = mix(i.f.x, i.d.w, saturate(0.5 + 0.6 * along + 0.25 * h.q.y));
    let loose = mix(1.0, pu.k[0].w, held);
    let V = clamp(1.0 - (1.0 - h.V) * pu.k[0].x, 0.1, 1.0);
    let fk = pu.k[0].z * saturate(held * 2.0);
    if (fk < 1.0) {
      let s = psnow(n, ng, nb, v, R * 0.8, mix(R * 0.64, h.path * mix(1.2, 0.7, loose), held), V, vis, i.e.w, K3.z, K3.w, loose);
      col = psplit(s.d, s.a);
    }
    if (fk > 0.0) {
      col = mix(col, pheld(n, ng, nb, V, vis, i.f.y, K3.w, pu.k[9], pu.k[10]), fk);
    }
    col += i.e.rgb;
  }
  let A = a + sh * (1.0 - a);
  if (A < 0.004) { discard; }
  o.c = vec4f(col * a, A);
  return o;
}
`;
const LUMPZ = /* wgsl */ `
struct ZO { @location(0) v: vec2f, @builtin(frag_depth) d: f32 };
// depth and motion of the core of each lump
@fragment fn fsZ(i: LV) -> ZO {
  let ax = vec3f(length(i.x.xyz), length(i.y.xyz), length(i.z.xyz));
  let Tm = transpose(mat3x3f(i.x.xyz / ax.x, i.y.xyz / ax.y, i.z.xyz / ax.z));
  let o0 = (Tm * i.o) / ax; let d0 = (Tm * i.d.xyz) / ax; let dl = length(d0); let dn = d0 / dl;
  let tc = -dot(o0, dn); let md = length(o0 + dn * tc);
  if (md > 0.6 || i.y.w < 0.5) { discard; }
  let wp = i.c.xyz + i.o + i.d.xyz * ((tc - sqrt(0.49 - md * md)) / dl - i.g.z);
  let c = frame.viewProj * vec4f(wp, 1.0);
  return ZO(i.g.xy, c.z / c.w);
}
`;

const AIR = /* wgsl */ `
struct Em { p: vec4f, v: vec4f, a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(2) @binding(1) var<storage, read> em: array<Em>;
const KC = ${KC}u; const KW = ${KW}u; const KF = ${KF}u;
struct QV { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c0: vec4f, @location(2) @interpolate(flat) c1: vec4f, @location(3) @interpolate(flat) k: vec4f, @location(4) @interpolate(flat) vel: vec2f, @location(5) wp: vec3f };
// How near a grain lies to the trunk, legs and tail as the camera sees them: x near them, y over their core.
// Grains that cross in front of the body fade there (see fs), so they never read as snow stuck on the coat.
fn pover(p: vec3f) -> vec2f {
  let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  let a = pu.bd.xyz; let b = pu.k[13].xyz;
  let ab = vec2f(dot(b - a, R_), dot(b - a, U_));
  let ap = vec2f(dot(p - a, R_), dot(p - a, U_));
  let u = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-4), -0.2, 1.7);
  let q = ap - ab * u;
  let sc = pu.k[13].w;
  let d = length(vec2f(q.x, select(q.y * 0.5, q.y, q.y > 0.0))) / sc;
  let tail = smoothstep(0.9, 1.3, u);
  return pu.k[6].z * vec2f(1.0 - smoothstep(0.18, 0.28, d), 1.0 - smoothstep(mix(0.1, 0.06, tail), mix(0.15, 0.11, tail), d));
}
fn pturn(v: vec3f, a: f32) -> vec3f { let k = pu.ax.xyz; let c = cos(a); return v * c + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - c); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  var o: QV; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let n = u32(pu.a.z); let first = u32(pu.a.y);
  var kind = 0u; var id = 0u; var j = 0u;
  let nw = n * KW; let nf = n * KF;
  if (ii < nw) { kind = 2u; id = ii / KW; j = ii % KW; }
  else if (ii < nw + nf) { kind = 3u; id = (ii - nw) / KF; j = (ii - nw) % KF; }
  else { kind = 1u; id = (ii - nw - nf) / KC; j = (ii - nw - nf) % KC; }
  id += first;
  let e = em[id];
  let s = id * 977u + j * 13u + kind * 104729u + 17u;
  let h = ph3(s); let h2 = ph3(s + 4441u); let h4 = ph3(s + 9173u);
  let age = pu.a.x - e.p.w;
  let wind = pu.w.xyz;
  let q = pcorner(vi);
  let sp = length(e.v.xyz);
  let K5 = pu.k[5]; let K7 = pu.k[7]; let K8 = pu.k[8]; let K11 = pu.k[11]; let K12 = pu.k[12];
  let gain = pu.a.w; let veil = pu.ax.w;
  let lift = vec3f(1.0, pu.k[4].z, 1.0);
  let bd = pu.bd.xyz;
  if (kind == 2u) {
    if (h.x > e.b.z || veil <= 0.0) { return o; }
    let life = K7.z * (0.7 + 0.6 * h.y);
    let t = age - h.z * e.a.w;
    if (t <= 0.0 || t > life) { return o; }
    let lf = t / life;
    let k = 5.0 + 1.5 * h2.x;
    let fr = (f32(j) + h2.y) / f32(KW);
    let v0 = pturn(e.v.xyz, e.a.z * (h.z - 0.5)) * lift * (1.15 - 0.7 * fr) + pg3(s + 3u) * (e.v.w * 0.6 + 0.04 * sp);
    let tv = wind * (0.2 + 0.3 * h2.z) + vec3f(0.0, -0.2 - 0.2 * h4.x, 0.0);
    var p = pfly(e.p.xyz + pg3(s + 9u) * 0.015, v0, k, t, tv);
    let r = (0.03 + 0.09 * (1.0 - exp(-t * 5.0)) + 0.02 * t) * K7.y * e.c.z * (0.75 + 0.5 * h4.y);
    p.y = max(p.y, e.c.x + r * 0.3);
    let cc = frame.viewProj * vec4f(p, 1.0);
    if (cc.w < 0.3) { return o; }
    let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    let sv = vec2f(dot(v0, R_), dot(v0, U_)); let sl = length(sv);
    let ax = select(vec2f(1.0, 0.0), sv / max(sl, 1e-4), sl > 0.02);
    let A = R_ * ax.x + U_ * ax.y; let B = U_ * ax.x - R_ * ax.y;
    let st = 1.3 + 0.7 * (1.0 - lf);
    let wq = p + A * q.x * r * st + B * q.y * r;
    o.pos = frame.viewProj * vec4f(wq, 1.0);
    o.wp = wq;
    o.uv = q;
    let lv = normalize(vec2f(dot(frame.sunDir.xyz, A), dot(frame.sunDir.xyz, B)) + vec2f(1e-3, 0.0));
    let vis = mix(pvis(p + vec3f(0.0, 0.05, 0.0), 2), 1.0, K11.x * popen(p));
    let G = pground(vec3f(p.x, e.c.x, p.z), normalize(frame.camPos.xyz - p));
    let rel = p - (bd + vec3f(0.0, 0.1, 0.0));
    let thru = mix(1.0, 0.6 + 0.4 * saturate(0.55 + dot(rel, frame.sunDir.xyz) * 2.0 + rel.y * 2.0 - fr * 0.3), K8.w);
    let lit = pwhite(pair(pcloud(p, G, vis, thru, K7.w, 1.0), p), K5.x, K11.z * 0.3) * K12.x;
    let dim = pwhite(pair(pcloud(p, G, vis, thru * (1.0 - 0.6 * pu.k[6].w), K7.w, 1.0), p), K5.x * 0.6, K11.z + pu.k[6].w) * K12.x * (1.0 - 0.3 * pu.k[6].w);
    let a = smoothstep(0.0, 0.06, t) * pow(1.0 - lf, 1.6) * min(e.b.z, 1.3) * K7.x * veil * min(gain, 1.5) * (0.6 + 0.8 * h4.z) * smoothstep(0.4, 1.2, cc.w);
    o.c0 = vec4f(lit, a); o.c1 = vec4f(dim, r);
    o.k = vec4f(lv, h.y, lf);
    return o;
  }
  // grains leaving the coat in three sizes, 1 to 5 mm across: mostly fine, some medium, a few coarse. They leave
  // a few at a time in small knots that open as they fly. Coarser grains keep their speed and drop; fine ones slow sooner.
  let K14 = pu.k[14];
  let kn = id * 331u + (j % 5u) * 71u + kind * 7919u;
  let kh = ph3(kn);
  let h5 = ph3(s + 5501u);
  let h6 = ph3(s + 3301u);
  let u1 = saturate(mix(h2.x, kh.x, 0.4));
  let t = age - u1 * e.a.w;
  let w = pturn(e.v.xyz, e.a.z * (u1 - 0.5));
  var ks = (1.05 - e.c.y * (0.5 * kh.y + 0.5 * h2.y)) * select(1.0, 1.2 + 0.2 * h5.y, h5.x < K12.w);
  var life = e.a.x * (0.65 + 0.6 * h2.z);
  var r = (0.0016 + 0.001 * h.z * h.z) * K8.y;
  var k = e.a.y * (0.75 + 0.2 * h.y);
  var tv = wind * 0.15 + vec3f(0.0, -1.4 - 0.6 * h4.y, 0.0);
  var amt = e.b.y * gain;
  if (kind == 3u) {
    amt = e.b.w * min(gain, 1.5);
    let med = h6.x < K14.y;
    r = select(0.0005 + 0.0005 * h.z, 0.001 + 0.0007 * h.z, med) * K8.x;
    k = e.a.y * (1.15 - 0.25 * h.z + 0.25 * h.y) * mix(1.0, select(1.1, 0.85, med), K14.z);
    ks *= mix(1.0, select(0.95, 1.1, med), K14.z);
    tv = wind * (0.15 + 0.25 * h4.x) + vec3f(0.0, select(-0.7 - 0.4 * h.z, -1.1 - 0.4 * h.z, med), 0.0);
  }
  if (h.x > amt || t <= 0.0 || t > life) { return o; }
  let v0 = w * ks + pg3(kn + 17u) * (e.v.w * 0.6 + 0.05 * sp) + pg3(s + 77u) * (e.v.w * (0.5 + kh.z) + 0.08 * sp);
  let ph = h4 * 40.0;
  let p = pfly(e.p.xyz + pg3(s + 191u) * e.c.w, v0, k, t, tv) + vec3f(sin(t * 6.0 + ph.x), 0.0, cos(t * 5.0 + ph.z)) * 0.015 * t;
  if (p.y < e.c.x) { return o; }
  let v = tv + (v0 - tv) * exp(-k * t);
  let c = frame.viewProj * vec4f(p, 1.0);
  if (c.w < 0.2) { return o; }
  let vis = mix(pvis(p + vec3f(0.0, 0.05, 0.0), 1), 1.0, K11.x);
  let G = pground(vec3f(p.x, e.c.x, p.z), normalize(frame.camPos.xyz - p));
  // a few grains flash as they tumble
  let tw = select(0.0, pow(0.5 + 0.5 * sin(t * (18.0 + 20.0 * h6.z) + h6.y * 90.0), 6.0), h6.y < K14.w) * vis;
  let col = pwhite(pair(pcloud(p, G, vis, 1.0, K7.w * K8.z, 1.0), p), K5.x * 0.8, K11.z) * (1.0 - K12.z * h4.z * h4.z + 0.8 * tw);
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let rt = r * ppm;
  let rmin = K11.y * frame.resolution.y / 720.0;
  let rp = clamp(rt * 1.4, rmin, 3.0 * frame.resolution.y / 720.0);
  let cov = clamp((rt * rt) / (rp * rp) * K5.z, K12.y, 1.0) * (0.6 + 0.4 * h5.z);
  let cb = frame.viewProj * vec4f(p - v * min(K5.w, t), 1.0);
  let mvv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5;
  let ml0 = length(mvv);
  let ax = select(vec2f(1.0, 0.0), mvv / max(ml0, 1e-5), ml0 > 1e-3);
  let ml = min(ml0, frame.resolution.y * 0.007);
  let half_ = rp + ml * 0.5;
  let off = ax * (q.x * half_ - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp;
  o.pos = c + vec4f(off * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
  o.uv = vec2f(q.x * half_ / rp, q.y);
  let ov = pover(p);
  let fade = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(life * 0.55, life, t)) * smoothstep(0.0, 0.04, p.y - e.c.x) * pclear(p, 0.0) * (1.0 - ov.y);
  o.c0 = vec4f(col, min(cov + 0.5 * tw, 1.0) * pow(rp / half_, 0.5) * fade);
  o.c1 = vec4f(col, -1.0 - ov.x);
  o.k = vec4f(half_ / rp - 1.0, h4.x * 50.0, 0.0, 0.0);
  o.vel = velocityOf(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - v * min(frame.misc.y, t) * 0.5, 1.0));
  return o;
}
fn pcover(i: QV) -> f32 {
  let d = vec2f(sign(i.uv.x) * max(abs(i.uv.x) - i.k.x, 0.0), i.uv.y);
  let x = saturate(1.0 - dot(d, d));
  return mix(x * x, 1.0 - smoothstep(0.35, 1.0, length(d)), pu.k[11].w) * i.c0.a;
}
`;
const AIRF = /* wgsl */ `
@group(2) @binding(2) var depthT: texture_depth_2d;
struct TO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: QV) -> TO {
  var o: TO; o.v = vec2f(0.0);
  if (i.c1.w < 0.0) {
    var a = pcover(i);
    let ov = -1.0 - i.c1.w;
    if (ov > 0.0) {
      // the body lies just behind this grain
      let gap = linearDepth(textureLoad(depthT, vec2i(i.pos.xy), 0)) - 1.0 / i.pos.w;
      a *= 1.0 - ov * (1.0 - smoothstep(0.6, 0.9, gap));
    }
    o.c = vec4f(i.c0.rgb * a, a); return o;
  }
  let body = saturate(1.0 - dot(i.uv, i.uv));
  let so = vec2f(i.k.z * 7.31, i.k.z * 3.17);
  let n1 = textureSampleLevel(noiseTex, repeatSmp, i.uv * vec2f(0.18, 0.34) + so + vec2f(i.k.w * 0.08, 0.0), 0.0).r;
  let n2 = textureSampleLevel(noiseTex, repeatSmp, i.uv * vec2f(0.45, 0.75) + so.yx - vec2f(0.0, i.k.w * 0.08), 0.0).g;
  let nz = n1 * 0.6 + n2 * 0.4;
  let dn = max(body * (0.8 + 3.2 * pu.k[5].y * (nz - 0.5)) - 0.2 * i.k.w, 0.0) * body * 1.6;
  let sd = linearDepth(textureLoad(depthT, vec2i(i.pos.xy), 0)) - 1.0 / i.pos.w;
  let a = 1.0 - exp(-dn * i.c0.w * saturate((sd + i.c1.w * 0.2) / (i.c1.w * 1.2)) * pclear(i.wp, 1.0));
  let sh = saturate(0.6 + 0.55 * dot(i.uv, i.k.xy) + (nz - 0.5) * 2.0);
  o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, sh) * a, a);
  return o;
}
`;

const AIRZ = `@fragment fn fsZ(i: QV) -> @location(0) vec2f { if (i.c1.w >= 0.0 || pcover(i) * (2.0 + i.c1.w) < pu.k[14].x) { discard; } return i.vel; }`;

export const sources = (c) => {
  const H = c + head(c);
  return { lump: H + LUMP + LUMPF, lumpZ: H + LUMP + LUMPZ, air: H + AIR + AIRF, airZ: H + AIR + AIRZ };
};

export function packShade(U, K) {
  U.set(
    [
      K.occ,
      K.crust,
      K.fur,
      K.loose,
      K.probe,
      K.crumbly,
      K.grit,
      K.rag,
      K.hair,
      K.soft,
      K.shadow,
      K.embed,
      K.edge,
      K.lobe,
      K.comp,
      K.relief,
      K.tuft,
      K.chest,
      K.lift,
      K.pad,
      K.sat,
      K.wisp,
      K.cover,
      K.shutter,
      K.clear,
      K.clearR,
      K.bodyClear,
      K.form,
      K.powder,
      K.wsize,
      K.wlife,
      K.light,
      K.gsize,
      K.csize,
      K.flake,
      K.depth,
    ],
    20,
  );
  U.set([K.open, K.fmin, K.cool, K.crisp, K.tone, K.least, K.vary, K.stray], 20 + 44);
  U.set([K.zcut, K.mid, K.sort, K.glint], 20 + 56);
}

export function createDraw(r, maxL, maxE, pads = true) {
  const dev = r.device,
    S = sources(r.commonWGSL);
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const base = [
    { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
    { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
  ];
  const dep = { binding: 2, visibility: VF, texture: { sampleType: 'depth' } };
  const lZ = dev.createBindGroupLayout({ entries: base }),
    lA = dev.createBindGroupLayout({ entries: [...base, dep] });
  const lL = dev.createBindGroupLayout({
    entries: [...base, dep, { binding: 3, visibility: VF, texture: { sampleType: 'unfilterable-float' } }],
  });
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const pipe = (code, lay, label, cmp) => {
    const m = shader(dev, code, label);
    return dev.createRenderPipeline({
      label,
      layout: r.pipelineLayout([lay]),
      vertex: { module: m, entryPoint: 'vs' },
      fragment: {
        module: m,
        entryPoint: 'fs',
        targets: [
          { format: HDR_FORMAT, blend: { color: blend, alpha: blend } },
          { format: VEL_FORMAT, writeMask: 0 },
        ],
      },
      primitive: { topology: 'triangle-strip' },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: cmp },
    });
  };
  const pipeZ = (code, label, cmp) => {
    const m = shader(dev, code, label);
    return dev.createRenderPipeline({
      label,
      layout: r.pipelineLayout([lZ]),
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fsZ', targets: [{ format: VEL_FORMAT }] },
      primitive: { topology: 'triangle-strip' },
      depthStencil: { ...DEPTH_STATE, depthCompare: cmp },
    });
  };
  const pL = pads ? pipe(S.lump, lL, 'pwcake.lump', 'always') : null,
    pLZ = pads ? pipeZ(S.lumpZ, 'pwcake.lumpz', 'greater') : null;
  const pA = pipe(S.air, lA, 'pwcake.air', 'greater'),
    pAZ = pipeZ(S.airZ, 'pwcake.airz', 'greater');
  const ubo = uniformBuffer(dev, NU * 16, 'pwcake.u');
  const mk = (n) =>
    dev.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: 'pwcake.b' });
  const bL = mk(maxL * LF),
    bE = mk(maxE * EF);
  const U = new Float32Array(NU * 4),
    LB = new Float32Array(maxL * LF);
  const bg = (layout, ...x) =>
    dev.createBindGroup({
      layout,
      entries: [ubo, ...x].map((e, i) => ({ binding: i, resource: e instanceof GPUBuffer ? { buffer: e } : e })),
    });
  const zL = bg(lZ, bL),
    zA = bg(lZ, bE);
  let dv = null,
    gL = null,
    gA = null;
  const D = {
    U,
    LB,
    pads,
    nL: 0,
    nH: 0,
    nE: 0,
    first: 0,
    setEmits(E) {
      const n = Math.min(E.length, maxE),
        A = new Float32Array(Math.max(1, n) * EF);
      for (let i = 0; i < n; i++) {
        const e = E[i];
        A.set(
          [
            ...e.p,
            e.t,
            ...e.v,
            e.spread,
            e.life,
            e.drag,
            e.turn,
            e.span,
            e.grains,
            e.crumbs,
            e.wisps,
            e.fines,
            e.floor,
            e.tail,
            e.size,
            e.deep,
            0,
            0,
            0,
            0,
          ],
          i * EF,
        );
      }
      dev.queue.writeBuffer(bE, 0, A);
    },
    upload() {
      dev.queue.writeBuffer(ubo, 0, U);
      if (D.nL) dev.queue.writeBuffer(bL, 0, LB, 0, D.nL * LF);
    },
    bind() {
      if (dv !== r.views.depth) {
        dv = r.views.depth;
        gL = bg(lL, bL, dv, r.views.normal);
        gA = bg(lA, bE, dv);
      }
    },
    lumps(pass, a, n) {
      if (n <= 0 || !pL) return;
      D.bind();
      pass.setPipeline(pL);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gL);
      pass.draw(4, n, 0, a);
    },
    lumpsZ(pass, a, n) {
      if (n <= 0 || !pLZ) return;
      pass.setPipeline(pLZ);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, zL);
      pass.draw(4, n, 0, a);
    },
    air(pass) {
      if (!D.nE) return;
      D.bind();
      pass.setPipeline(pA);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gA);
      pass.draw(4, D.nE * (KW + KF + KC));
    },
    airZ(pass) {
      if (!D.nE) return;
      pass.setPipeline(pAZ);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, zA);
      pass.draw(4, D.nE * (KF + KC), 0, D.nE * KW);
    },
    dispose() {
      ubo.destroy();
      bL.destroy();
      bE.destroy();
    },
  };
  return D;
}
