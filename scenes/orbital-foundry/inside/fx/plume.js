//
//
//
import { channel, eased } from './adapt.js';

const MAX_DRAW = 96,
  MAX_LIGHTS = 6,
  STRIDE = 9; //
const SPRAY = 80,
  SPILL_RANK = 80; //

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const fin = (x, d) =>
  x !== null && x !== undefined && x !== '' && typeof x !== 'boolean' && Number.isFinite(+x) ? +x : d;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const ok3 = (v) => !!v && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]);
const vec = (v, d) => (ok3(v) ? [+v[0], +v[1], +v[2]] : d.slice());
const norm = (a, d = [0, 0, 1]) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : d.slice();
};
const coaxial = (c) => 0.4 + 0.6 * sstep(0.3, 0.9, c);
const spillTint = (c) => c.map((x) => x ** 1.6 * 1.15);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function hashU(x) {
  x = x >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
function hashS(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return hashU(h);
}

//
export const STYLES = {
  jet: {
    id: 0,
    core: [0.8, 0.9, 1.3],
    outer: [0.36, 0.46, 1.3],
    rcs: [0.82, 0.9, 1.05],
    reach: 26,
    kOut: 0.55,
    kRcs: 0.42,
    lenOut: 0.7,
    light: 1.0,
    spray: false,
  },
  shell: {
    id: 1,
    core: [0.85, 1.02, 1.2],
    outer: [0.42, 0.7, 1.2],
    rcs: [0.88, 0.94, 1.0],
    reach: 28,
    kOut: 0.4,
    kRcs: 0.45,
    lenOut: 1,
    light: 0.9,
    spray: false,
  },
  lance: {
    id: 3,
    core: [0.88, 1.0, 1.15],
    outer: [0.42, 0.7, 1.2],
    rcs: [0.88, 0.94, 1.0],
    reach: 28,
    kOut: 0.4,
    kRcs: 0.45,
    lenOut: 1,
    light: 4,
    spill: 1,
    spray: false,
  },
  surge: {
    id: 4,
    core: [0.88, 1.0, 1.15],
    outer: [0.4, 0.68, 1.25],
    rcs: [0.88, 0.94, 1.0],
    reach: 30,
    kOut: 0.4,
    kRcs: 0.45,
    lenOut: 1,
    light: 8,
    spill: 1,
    spray: false,
  },
  //
  torch: {
    id: 5,
    core: [1.15, 1.0, 0.9],
    outer: [1.4, 0.72, 0.42],
    rcs: [1.15, 0.95, 0.82],
    reach: 14,
    kOut: 0.4,
    kRcs: 0.5,
    lenOut: 1,
    light: 5,
    spill: 1,
    rank: 3,
    spray: false,
  },
  flare: {
    id: 6,
    core: [1.15, 1.0, 0.9],
    outer: [1.4, 0.74, 0.45],
    rcs: [1.15, 0.97, 0.85],
    reach: 14,
    kOut: 0.5,
    kRcs: 0.55,
    lenOut: 1,
    light: 5,
    spill: 1,
    rank: 3,
    spray: false,
  },
  //
  lean: {
    id: 7,
    core: [1.1, 1.02, 0.96],
    outer: [1.22, 0.92, 0.76],
    rcs: [1.08, 1.0, 0.95],
    reach: 12,
    kOut: 0.6,
    kRcs: 0.6,
    lenOut: 1,
    light: 6,
    spill: 1,
    rank: 3,
    spray: false,
    lean: true,
  },
  //
  //
  exhaust8: {
    id: 8,
    core: [1.08, 1.02, 0.98],
    outer: [1.4, 0.95, 0.62],
    rcs: [1.08, 1.0, 0.95],
    reach: 12,
    kOut: 0.6,
    kRcs: 0.6,
    lenOut: 1,
    light: 6,
    spill: 1,
    rank: 3,
    spray: false,
    lean: true,
  },
  exhaust: {
    id: 8,
    day: [0.25, 0.6],
    core: [1.08, 1.02, 0.98],
    outer: [1.4, 0.95, 0.62],
    rcs: [1.08, 1.0, 0.95],
    reach: 12,
    kOut: 0.6,
    kRcs: 0.6,
    lenOut: 1,
    light: 6,
    spill: 1,
    rank: 3,
    spray: false,
    lean: true,
  },
  glint: {
    id: 5,
    core: [1.05, 1.05, 1.15],
    outer: [0.95, 0.85, 1.25],
    rcs: [1.0, 0.98, 1.1],
    reach: 14,
    kOut: 0.4,
    kRcs: 0.5,
    lenOut: 1,
    light: 5,
    spill: 1,
    rank: 3,
    spray: false,
  },
  burn: {
    id: 2,
    core: [1.45, 0.98, 0.6],
    outer: [1.3, 0.5, 0.18],
    rcs: [1.02, 0.95, 0.88],
    reach: 28,
    kOut: 0.4,
    kRcs: 0.3,
    lenOut: 0.6,
    light: 1.3,
    spray: true,
  },
};

const WGSL = /* wgsl */ `
struct G { vp: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, ir0: vec4f, ir1: vec4f, ir2: vec4f, sun: vec4f, sunC: vec4f, misc: vec4f }
//                                                                                                                                                                                  
struct P { o: vec4f, ax: vec4f, t1: vec4f, t2: vec4f, rect: vec4f, c0: vec4f, c1: vec4f, st: vec4f, lw: vec4f }
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> pl: array<P>;
override STYLE: i32 = 0;

fn corner(i: u32) -> vec2f { var c = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(1, 1), vec2f(0, 0), vec2f(1, 1), vec2f(0, 1)); return c[i]; }
fn rayAt(px: vec2f) -> vec3f {
  let n = vec3f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 1.0);
  return g.right.xyz * dot(g.ir0.xyz, n) + g.up.xyz * dot(g.ir1.xyz, n) + g.fwd.xyz * dot(g.ir2.xyz, n);
}
fn sceneZ(px: vec2f) -> f32 { return textureLoad(depthT, clamp(vec2i(px), vec2i(0), vec2i(g.res.xy) - 1), 0).r; }
fn safe(c: vec3f) -> vec3f {
  let bad = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(min(300.0 * g.misc.x, 16000.0)));
}
struct V { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32 }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  //                                                                                          
  let low = ii >= 128u; let id = ii & 127u;
  let r = pl[id].rect; var o: V; var q = mix(r.xy, r.zw, corner(vi));
  if (low) { let full = ceil(g.res.xy / g.misc.z) * g.misc.z; let px = (vec2f(q.x, -q.y) * 0.5 + 0.5) * g.res.xy; q = (px / full * 2.0 - 1.0) * vec2f(1, -1); }
  o.pos = vec4f(q, 0.5, 1.0); o.id = ii; return o;
}

//                                                                                   
//                                                                                                
//                                                                                                  
//                                                                                 
struct Lobe { k: f32, z0: f32, L: f32, dec: f32, dec2: f32, hol: f32, inner: f32, streak: f32 }
fn lobe(o: vec3f, d: vec3f, tmax: f32, lb: Lobe, seed: f32, n: i32) -> vec4f {
  let M = lb.z0 + lb.L;
  let st = 1.3;
  let qs = 1.0 / (lb.k * st);
  let qo = vec3f(o.xy * qs, o.z + lb.z0); let qdd = vec3f(d.xy * qs, d.z);
  let sp = length(qdd); let qd = qdd / sp;
  let uc = -dot(qo, qd); let pc = qo + qd * uc; let b2 = dot(pc, pc);
  let ch = M * M - b2;
  if (ch <= 0.0) { return vec4f(0.0); }
  let hc = sqrt(ch);
  var u0 = max(-hc, -uc); var u1 = min(hc, tmax * sp - uc);
  if (abs(qd.z) > 1e-5) {
    let upl = (lb.z0 - pc.z) / qd.z;
    if (qd.z > 0.0) { u0 = max(u0, upl); } else { u1 = min(u1, upl); }
  } else if (pc.z < lb.z0) { return vec4f(0.0); }
  // trim to where v < 1.9 (g < 3%): f(u) = |xy|^2 - (2/st)^2 z^2 <= 0
  let w2 = 3.6 / (st * st);
  let A = 1.0 - (1.0 + w2) * qd.z * qd.z;
  let Bq = dot(pc.xy, qd.xy) - w2 * pc.z * qd.z;
  let C = b2 - (1.0 + w2) * pc.z * pc.z;
  let disc = Bq * Bq - A * C;
  if (A > 1e-4) {
    if (disc <= 0.0) { return vec4f(0.0); }
    let s = sqrt(disc); u0 = max(u0, (-Bq - s) / A); u1 = min(u1, (-Bq + s) / A);
  } else if (A < -1e-4 && disc > 0.0) {
    let s = sqrt(disc); let r0 = (-Bq - s) / A; let r1 = (-Bq + s) / A;
    if (qd.z > 0.0) { u0 = max(u0, r0); } else { u1 = min(u1, r1); }
  } else if (abs(A) <= 1e-4 && abs(Bq) > 1e-6) {
    let r = -C / (2.0 * Bq); if (Bq > 0.0) { u1 = min(u1, r); } else { u0 = max(u0, r); }
  }
  if (u1 <= u0) { return vec4f(0.0); }
  let B2 = b2 + 0.3 * lb.z0 * lb.z0; let B = sqrt(B2);
  let A0 = atan(u0 / B); let dA = (atan(u1 / B) - A0) / f32(n);
  // constant rotation of the equiangular direction
  let cs = cos(dA); let sn = sin(dA);
  let a5 = A0 + 0.5 * dA;
  var e = vec2f(cos(a5), sin(a5));
  var acc = vec4f(0.0);
  let iM2 = 1.0 / (M * M);
  for (var j = 0; j < 16; j++) {
    if (j >= n) { break; }
    let u = B * e.y / max(e.x, 1e-4);
    e = vec2f(e.x * cs - e.y * sn, e.x * sn + e.y * cs);
    let qv = pc + qd * u;
    let r2 = b2 + u * u; let ir = inverseSqrt(r2);
    let v = qv.xy * (st / max(qv.z, 0.5 * lb.z0));
    let v2 = dot(v, v);
    var g = exp(-v2);
    if (lb.hol > 0.0) { let x = (sqrt(v2) - 1.0) * 2.8; g = mix(g, 1.3 * exp(-x * x) + 0.08 * g, lb.hol); }
    if (lb.streak > 0.0) {
      let an = atan2(v.y, v.x + 1e-5) + seed;
      g *= max(1.0 + lb.streak * (sin(an * 5.0) * sin(an * 8.0 + 1.3) + 0.5 * sin(an * 13.0 + 2.0)) * min(v2 * 3.0, 1.0), 0.0);
    }
    let en = max(1.0 - r2 * iM2, 0.0);
    //                                                                      
    let base = en * en * (B2 + u * u) * ir * ir * clamp((qv.z - lb.z0) * lb.k * 2.5, 0.0, 1.0);
    let lg = log2(lb.z0 * ir);
    let wa = base * g * exp2(lg * lb.dec);
    let wb = base * exp2(-1.4427 * v2 * lb.inner + lg * lb.dec2);
    let uu = clamp((r2 * ir - lb.z0) / lb.L, 0.0, 1.0);
    acc += vec4f(wa, wb, wa * uu, wb * uu);
  }
  let sc = dA * lb.z0 / (B * sp * lb.k);
  return vec4f(acc.x * sc, acc.y * sc * sqrt(lb.inner), acc.z / max(acc.x, 1e-9), acc.w / max(acc.y, 1e-9));
}
//                                                                          
fn knee(x: f32, m: f32) -> f32 { return select(x, m + (x - m) / (1.0 + (x - m) / (1.5 * m)), x > m); }

fn ferf(x: f32) -> f32 { let a = min(abs(x), 4.0); let y = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108))); let y2 = y * y; return sign(x) * (1.0 - 1.0 / (y2 * y2)); }
//                                                                                                 
fn hotCore(o: vec3f, d: vec3f, tmax: f32, w: f32, l: f32) -> f32 {
  //                                                                                                  
  let dd = max(dot(d.xy, d.xy), 1e-6);
  let ta = -dot(o.xy, d.xy) / dd;
  let za = o.z + d.z * ta;
  let zc = 0.6 * l;
  let taper = clamp(1.0 - 0.75 * (za - zc) / l, 0.28, 1.0);
  let ww = w * mix(1.0, taper, smoothstep(0.1, 0.6, dd));
  let sc = vec3f(1.0 / ww, 1.0 / ww, 1.0 / l);
  let qo = (o - vec3f(0.0, 0.0, zc)) * sc; let qd = d * sc;
  let a2 = dot(qd, qd); let ia = inverseSqrt(a2);
  let tc = -dot(qo, qd) / a2; let m = qo + qd * tc; let m2 = dot(m, m);
  if (m2 > 9.0) { return 0.0; }
  //                                                                                         
  let tb = tmax + min(0.45 * w + 0.6, 1.4);
  let f = max(0.5 * (ferf((tb - tc) / ia) - ferf(-tc / ia)), 0.0);
  //                                                                                
  let len_ = ia / ww;
  return exp(-m2) * f * sqrt(ww / w) * (1.0 + (len_ - 1.0) / (1.0 + max(len_ - 1.0, 0.0)));
}

//                                                                                   
fn flame(o: vec3f, d: vec3f, tmax: f32, w: f32, l: f32) -> f32 {
  let dd = max(dot(d.xy, d.xy), 1e-6);
  let za = o.z + d.z * (-dot(o.xy, d.xy) / dd);
  let ww = w * mix(0.6, clamp(1.0 - 0.6 * za / l, 0.3, 1.0), smoothstep(0.1, 0.6, dd));
  let sc = vec3f(1.0 / ww, 1.0 / ww, 1.0 / (0.75 * l));
  let qo = (o - vec3f(0.0, 0.0, 0.45 * l)) * sc; let qd = d * sc;
  let a2 = dot(qd, qd); let ia = inverseSqrt(a2);
  let tc = -dot(qo, qd) / a2; let m = qo + qd * tc; let m2 = dot(m, m);
  if (m2 > 9.0) { return 0.0; }
  let tb = tmax + min(0.45 * w + 0.6, 1.4);
  let f = max(0.5 * (ferf((tb - tc) / ia) - ferf(-tc / ia)), 0.0);
  let len_ = ia / ww;
  return exp(-m2) * f * (1.0 + (len_ - 1.0) / (1.0 + max(len_ - 1.0, 0.0)));
}

//                                                                                                 
fn opening(o: vec3f, d: vec3f, tmax: f32, w: f32, k: f32, l: f32, seed: f32) -> vec2f {
  //                  
  let Lz = 4.5 * l; let Rm = w + k * Lz; let R3 = Rm * 1.8;
  let dd = max(dot(d.xy, d.xy), 1e-6);
  let ta = -dot(o.xy, d.xy) / dd; let pc = o.xy + d.xy * ta; let c2 = R3 * R3 - dot(pc, pc);
  if (c2 <= 0.0) { return vec2f(0.0); }
  let hc = sqrt(c2 / dd);
  var t0 = max(ta - hc, 0.0); var t1 = min(ta + hc, tmax + 0.7 * w);
  let dz = select(d.z, 1e-5, abs(d.z) < 1e-5);
  let za = (-1.2 * w - o.z) / dz; let zb = (Lz - o.z) / dz;
  t0 = max(t0, min(za, zb)); t1 = min(t1, max(za, zb));
  if (t1 <= t0) { return vec2f(0.0); }
  //                                                          
  let zmax = max(max(o.z + d.z * t0, o.z + d.z * t1), 0.0);
  let r2 = (w + k * zmax) * 1.8; let c3 = r2 * r2 - dot(pc, pc);
  if (c3 <= 0.0) { return vec2f(0.0); }
  let h3 = sqrt(c3 / dd); t0 = max(t0, ta - h3); t1 = min(t1, ta + h3);
  if (t1 <= t0) { return vec2f(0.0); }
  let dt = (t1 - t0) / 12.0;
  var acc = vec2f(0.0);
  for (var j = 0; j < 12; j++) {
    let q = o + d * (t0 + (f32(j) + 0.5) * dt);
    let z = max(q.z, 0.0); let ww = w + k * z;
    let v2 = dot(q.xy, q.xy) / (ww * ww);
    var root = smoothstep(-0.8 * w, 0.9 * w, q.z); if (STYLE == 8) { root = smoothstep(-0.4 * w, 0.6 * w, q.z); }
    let thin = pow(w / ww, select(0.9, 0.75, STYLE == 7)) * root * (1.0 - smoothstep(3.0 * l, Lz, z));
    let an = atan2(q.y, q.x + 1e-4) + seed;
    let st = 1.0 + 0.45 * sin(an * 5.0) * sin(an * 3.0 + z * 0.15) * min(v2, 1.0);
    let trav = z / l;
    if (STYLE == 8) { acc += thin * (w / ww) * vec2f(exp(-1.0 * v2 - 1.0 * trav) * (0.7 + 0.3 * st), exp(-2.2 * v2 - 4.5 * trav)); continue; }
    acc += thin * (w / ww) * vec2f(exp(-1.3 * v2 - 1.1 * trav) * st, exp(select(-3.0, -2.4, STYLE == 7) * v2 - select(1.8, 2.6, STYLE == 7) * trav));
  }
  let e = acc * dt / (w * 1.77);
  return e / (vec2f(1.0) + max(e - 0.8, vec2f(0.0)) * 0.5);
}

//                                                                                                           
//                                                                                            
fn depthAt(px: vec2f) -> vec3f { let q = clamp(floor(px), vec2f(0), g.res.xy - 1.0) + 0.5; return rayAt(q) * min(sceneZ(q), 1e7); }
fn spillOn(S: P, fp: vec2f, stp: f32, o: vec3f, d: vec3f, tmax: f32, r: f32) -> f32 {
  let x = o + d * tmax;
  let z = x - vec3f(0.0, 0.0, 2.0);
  let q = dot(z, z) / (r * r);
  if (q > 16.0) { return 0.0; }
  let c0 = depthAt(fp);
  let xa = depthAt(fp + vec2f(stp, 0)) - c0; let xb = c0 - depthAt(fp - vec2f(stp, 0));
  let ya = depthAt(fp + vec2f(0, stp)) - c0; let yb = c0 - depthAt(fp - vec2f(0, stp));
  let ax = select(xb, xa, dot(xa, xa) < dot(xb, xb)); let ay = select(yb, ya, dot(ya, ya) < dot(yb, yb));
  var nw = normalize(cross(ay, ax) + vec3f(1e-12)); if (dot(nw, c0) > 0.0) { nw = -nw; }
  let n = vec3f(dot(nw, S.t1.xyz), dot(nw, S.t2.xyz), dot(nw, S.ax.xyz));
  let w = clamp(dot(n, -z / max(length(z), 1e-3)) * 0.45 + 0.55, 0.0, 1.0);
  return w * w * (1.0 - smoothstep(6.0, 16.0, q)) / (1.0 + q);
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let LOW = v.id >= 128u; let S = pl[v.id & 127u];
  let fp = select(v.pos.xy, floor(v.pos.xy) * g.misc.z + floor(g.misc.z * 0.5) + 0.5, LOW);
  let wgt = select(1.0 - S.lw.x, S.lw.x, LOW);
  if (wgt <= 0.0) { discard; }
  let rw = rayAt(fp); let rl = length(rw); let dw = rw / rl;
  let R = S.o.w;
  let tmax = min(sceneZ(fp) * rl, 1e7) / R;
  let rel = -S.o.xyz / R;
  let o = vec3f(dot(rel, S.t1.xyz), dot(rel, S.t2.xyz), dot(rel, S.ax.xyz));
  let d = vec3f(dot(dw, S.t1.xyz), dot(dw, S.t2.xyz), dot(dw, S.ax.xyz));
  let L = S.ax.w; let px = S.t1.w; let seed = S.t2.w;
  let amp = S.c0.w * S.c1.w;
  let heat = S.st.y; let n = i32(S.st.w); let unit = g.misc.x;
  // 0 close up .. 1 when the nozzle is about a pixel. Distant plumes get more body so they read.
  let lod = smoothstep(0.06, 0.8, px);
  let grow = 1.0 + 0.9 * lod;
  //                                                                   
  let wc = max(0.42, px * 0.75); let ec = pow(0.42 / wc, 0.55);
  let wo = max(0.8, px * 1.0); let eo = pow(0.8 / wo, 0.5);
  //                                                                            
  let camFade = mix(0.12, 1.0, smoothstep(1.0, 22.0, length(o - vec3f(0, 0, clamp(o.z, 0.0, L)))));
  var col = vec3f(0.0); var alpha = 0.0;
  let wide = smoothstep(0.02, 0.12, px); //                                                                                        
  //                                                                   
  let nearK = mix(0.15, 1.0, smoothstep(1.0, 16.0, length(o - vec3f(0, 0, 2.5))));
  if (STYLE == 8 && S.st.x < 1.5) {
    let a = amp * camFade;
    if (a > 1e-3) {
      let day = S.lw.z; let gb = 1.0 - S.lw.w; let gc = mix(1.0, gb, 0.5);
      let hw = max(mix(1.0, 0.75, day), px * mix(1.2, 1.0, day)); let hl = max(4.5, px * 7.0);
      let e = opening(o, d, tmax, hw, mix(0.36, 0.28, day), hl, seed);
      let k = pow(1.0 / max(1.0, px * 1.2), 0.5);
      col = (mix(S.c1.rgb, S.c0.rgb, saturate(e.x * 1.6 - 0.2)) * e.x * (3.4 + 2.0 * wide) * gb + S.c0.rgb * e.y * (14.0 + 26.0 * wide) * nearK * gc) * k * a * (0.5 + 0.5 * S.lw.y) * unit;
    }
  }
  if (STYLE == 7 || STYLE == 8) {
    let rcs = S.st.x > 0.5; let vent = S.st.x > 1.5;
    let a = select(amp, 0.0, STYLE == 8 && !vent) * camFade * (1.0 + 0.012 * sin(g.cam.w * 19.0 + seed * 3.0) * sin(g.cam.w * 7.3 + seed));
    if (a > 1e-3) {
      let hw = max(1.0, px * 1.1); let hl = max(select(select(2.4, 2.2, rcs), 3.6, vent), px * 3.0);
      let e = opening(o + vec3f(0.0, 0.0, 0.3 * hw), d, tmax, hw, 0.36, hl, seed);
      let k = pow(1.0 / hw, 0.6) * select(1.0, 0.8, rcs);
      if (vent) {
        let ph = min(0.75 / pow(1.25 - dot(dw, g.sun.xyz), 1.5), 5.0);
        col = mix(g.sunC.rgb, vec3f(dot(g.sunC.rgb, vec3f(0.2126, 0.7152, 0.0722))), 0.5) * (0.05 + 0.08 * ph) * e.x * k * heat * a;
      } else {
        col = (mix(S.c1.rgb, S.c0.rgb, saturate(e.x * 1.5)) * e.x * select(1.8 + 1.5 * wide, 1.2 + 1.0 * wide, rcs)
          + mix(S.c0.rgb, vec3f(1.0), 0.5) * (e.y * e.y) * (24.0 + 45.0 * wide) * nearK) * k * a * (0.5 + 0.5 * S.lw.y) * unit;
      }
    }
    if (!rcs && heat > 1e-3) {
      let q = o - vec3f(0.0, 0.0, 0.2); let tc = clamp(-dot(q, d), 0.0, tmax + 0.6); let m = q + d * tc; let hw = max(0.8, px);
      col += vec3f(1.0, 0.4, 0.14) * exp(-dot(m, m) / (hw * hw)) * smoothstep(-1.0, 0.5, m.z / hw) * heat * 0.7 * unit;
    }
    return vec4f(safe(col), 0.0) * wgt;
  }
  if (STYLE == 6 && S.st.x < 1.5) {
    let rcs = S.st.x > 0.5;
    let a = amp * camFade * (1.0 + 0.012 * sin(g.cam.w * 19.0 + seed * 3.0) * sin(g.cam.w * 7.3 + seed));
    if (a > 1e-3) {
      let share = 0.5 + 0.5 * S.lw.y;
      let hw = max(0.62, px * 1.2); let hl = max(select(2.6, 2.0, rcs), px * 4.0);
      let e = opening(o - vec3f(0.0, 0.0, 0.0), d, tmax, hw, 0.14, hl, seed);
      let k = select(1.0, 0.6, rcs) * sqrt(max(0.75 / hw, 0.0));
      col = mix(S.c1.rgb, S.c0.rgb, saturate(e.x)) * e.x * (1.7 + 1.5 * wide) * k
        + mix(S.c0.rgb, vec3f(1.0), 0.5) * (e.y * e.y) * (22.0 + 45.0 * wide) * k * nearK;
      col *= a * share * unit;
    }
    if (!rcs && heat > 1e-3) { col += vec3f(1.0, 0.36, 0.1) * hotCore(o, d, tmax, max(0.8, px), max(0.8, px)) * heat * 1.3 * unit; }
    return vec4f(safe(col), 0.0) * wgt;
  }
  if (STYLE == 5 && S.st.x < 1.5) {
    //                                                                  
    let rcs = S.st.x > 0.5;
    let a = amp * camFade * (1.0 + 0.012 * sin(g.cam.w * 19.0 + seed * 3.0) * sin(g.cam.w * 7.3 + seed));
    if (a > 1e-3) {
      let kc = select(0.2, 0.3, rcs) * grow;
      let core = lobe(o, d, tmax, Lobe(kc, wc * 1.5 / kc, select(L, L * 0.6, rcs), 2.2 - 0.8 * lod, 4.0 - lod, 0.0, 3.0, 0.0), seed, n);
      let share = 0.5 + 0.5 * S.lw.y;
      let hw = max(0.5, px * 1.4); let hl = max(select(2.0, 1.7, rcs), px * 3.4);
      let h = flame(o, d, tmax, hw * 1.15, hl * 1.3);
      let halo = flame(o, d, tmax, hw * 1.8, hl * 1.6);
      let k = select(1.0, 0.6, rcs);
      col = mix(S.c0.rgb, S.c1.rgb, smoothstep(0.0, 0.35, core.z)) * knee(core.x * ec, 2.0) * (1.5 + 1.5 * lod) * k
        + S.c0.rgb * knee(core.y * ec, 2.5) * 8.0 * k
        + (mix(S.c0.rgb, vec3f(1.0), 0.6) * (h * h) * (h * (40.0 + 50.0 * wide)) * k + S.c1.rgb * halo * halo * (2.5 + 2.0 * wide)) * nearK;
      col *= a * share * unit;
    }
    if (!rcs && heat > 1e-3) { col += vec3f(1.0, 0.36, 0.1) * hotCore(o, d, tmax, max(0.8, px), max(0.8, px)) * heat * 1.5 * unit; }
    return vec4f(safe(col), 0.0) * wgt;
  }
  if (S.st.x > 0.5) {
    //                                                                                   
    let w0 = max(0.5, px * 0.9); let ep = pow(0.5 / w0, 0.5);
    var k = 0.42; var hol = 0.0; var st = 0.7; var kj = 0.17;
    if (STYLE == 1 || STYLE > 2) { k = 0.45; hol = 0.8; st = 0.8; kj = 0.14; }
    if (STYLE == 2) { k = 0.30; st = 1.0; kj = 0.13; }
    let vent = S.st.x > 1.5;
    if (vent) { k *= 1.3; kj *= 1.5; st *= 0.5; hol *= 0.6; }
    kj *= grow;
    let body = lobe(o, d, tmax, Lobe(k, w0 / k, L, 0.3 - 0.4 * lod, 1.0, hol, 3.0, st), seed, select(n, n + 4, hol > 0.0));
    let jt = lobe(o, d, tmax, Lobe(kj, w0 / kj, L * 0.8, 0.4 - 0.5 * lod, 2.2, 0.0, 2.0, st * 0.5), seed + 1.0, max(n - 3, 5));
    let mu = dot(dw, g.sun.xyz);
    let ph = 0.75 / pow(1.25 - mu, 1.5);
    let sl = dot(g.sunC.rgb, vec3f(0.2126, 0.7152, 0.0722));
    let lit = S.c0.rgb * 0.5 * unit + mix(vec3f(sl), g.sunC.rgb, 0.5) * (0.05 + 0.06 * min(ph, 5.0)) * heat;
    var I = knee(body.x * 0.75 + (jt.x * 0.9 + jt.y * 2.2) * select(1.0, 0.5, vent), 2.2) * ep * amp * camFade;
    if (STYLE > 2 && !vent) { I *= select(1.25, 1.6, STYLE == 4); }
    col = lit * I;
    alpha = (1.0 - exp(-I * 0.3)) * 0.3;
    if (STYLE > 2 && !vent) { col += S.c0.rgb * hotCore(o, d, tmax, max(0.45, px * 0.8), max(2.0, px * 2.5)) * select(5.0, 8.0, STYLE == 4) * amp * camFade * nearK * unit; }
  } else {
    let a = amp * camFade * (1.0 + 0.012 * sin(g.cam.w * 19.0 + seed * 3.0) * sin(g.cam.w * 7.3 + seed));
    if (a > 1e-3) {
      if (STYLE == 0) {
        //                                                                              
        let kc = 0.15 * grow;
        let core = lobe(o, d, tmax, Lobe(kc, wc * 1.25 / kc, L, 0.7 - 0.8 * lod, 4.0 - 1.5 * lod, 0.0, 3.0, 0.5 * (1.0 - lod)), seed, n);
        let ko = 0.55;
        let fan = lobe(o, d, tmax, Lobe(ko, wo / ko, L * 0.7, 0.6 - 0.5 * lod, 0.0, 0.25, 1.0, 1.1 * (1.0 - lod)), seed, max(n - 1, 6));
        let c = knee(core.y * ec, 3.0) * 8.0 * a;
        let nd = knee(core.x * ec, 2.0) * (0.6 + 1.1 * lod) * a;
        let f = knee(fan.x * eo, 1.6) * (0.5 + 0.2 * lod) * a;
        col = S.c0.rgb * c + mix(S.c0.rgb, S.c1.rgb, 0.55) * nd + S.c1.rgb * f;
      } else if (STYLE == 1) {
        //                                                                                 
        let kc = 0.12 * grow;
        let core = lobe(o, d, tmax, Lobe(kc, wc * 1.4 / kc, L * 0.7, 0.9 - 0.8 * lod, 3.0 - lod, 0.0, 2.4, 0.0), seed, max(n - 3, 5));
        let ko = 0.40;
        let fan = lobe(o, d, tmax, Lobe(ko, wo * 1.1 / ko, L, 0.3 - 0.5 * lod, 0.0, 1.0 - 0.5 * lod, 1.0, 1.0 * (1.0 - lod)), seed, n + 2);
        let c = knee(core.y * ec, 2.5) * 7.0 * a;
        let nd = knee(core.x * ec, 2.0) * (0.5 + 0.9 * lod) * a;
        let f = knee(fan.x * eo, 1.8) * (0.55 + 0.4 * lod) * a;
        col = S.c0.rgb * c + mix(S.c0.rgb, S.c1.rgb, 0.5) * nd + mix(S.c0.rgb, S.c1.rgb, smoothstep(0.0, 0.25, fan.z)) * f;
      } else if (STYLE == 3) {
        let kc = 0.12 * grow; let ko = 0.40;
        let core = lobe(o, d, tmax, Lobe(kc, wc * 1.4 / kc, L * 0.7, 0.9 - 0.8 * lod, 3.0 - lod, 0.0, 2.4, 0.0), seed, max(n - 3, 5));
        let fan = lobe(o, d, tmax, Lobe(ko, wo * 1.1 / ko, L, 0.3 - 0.5 * lod, 0.0, 1.0 - 0.5 * lod, 1.0, 1.0 * (1.0 - lod)), seed, n + 2);
        //                                                      
        let c = knee(core.y * ec, 2.5) * 7.0 * a;
        let nd = knee(core.x * ec, 2.0) * (0.5 + 0.9 * lod) * a;
        let f = knee(fan.x * eo, 1.8) * (0.55 + 0.4 * lod + 0.1 * wide) * a;
        let hw = max(0.48, px * 1.35); let hl = max(2.0, px * 3.4);
        let h = hotCore(o, d, tmax, hw, hl);
        let halo = hotCore(o, d, tmax, hw * 1.9, hl * 1.6);
        col = S.c0.rgb * c + mix(S.c0.rgb, S.c1.rgb, 0.5) * nd + mix(S.c0.rgb, S.c1.rgb, smoothstep(0.0, 0.25, fan.z)) * f * (0.5 + 0.5 * S.lw.y)
          + (mix(S.c0.rgb, vec3f(1.0), 0.6) * (h * h) * (30.0 + 50.0 * wide) + mix(S.c1.rgb, S.c0.rgb, 0.2) * halo * (1.0 + 2.0 * wide)) * a * nearK
          + S.c1.rgb * S.c1.rgb * spillOn(S, fp, max(2.0, g.misc.z), o, d, tmax, 3.5) * 0.45 * (0.5 + 0.5 * wide) * a * S.lw.y;
      } else if (STYLE == 4) {
        let kc = 0.17 * (1.0 + 0.6 * lod); let ko = 0.40;
        let core = lobe(o, d, tmax, Lobe(kc, wc * 1.6 / kc, L * 0.8, 0.5 - 0.6 * lod, 1.8 - 0.8 * lod, 0.0, 2.2, 0.0), seed, max(n - 2, 5));
        let fan = lobe(o, d, tmax, Lobe(ko, wo * 1.1 / ko, L, 0.1 - 0.4 * lod, 1.2, 0.75 - 0.4 * lod, 2.5, 0.8 * (1.0 - lod)), seed, n + 2);
        //                                                                          
        let share = S.lw.y;
        let c = knee(core.y * ec, 2.5) * (7.0 + 3.0 * wide) * a * share;
        let nd = knee((core.x + 0.6 * fan.y) * ec, 2.5) * (0.9 + 1.0 * wide + 0.8 * lod) * a * share;
        let f = knee(fan.x * eo, 1.8) * (0.7 + 0.4 * wide + 0.4 * lod) * a * share;
        let hw = max(0.52, px * 1.4); let hl = max(2.7, px * 4.2);
        let h = hotCore(o, d, tmax, hw, hl);
        let halo = hotCore(o, d, tmax, hw * 2.2, hl * 1.6);
        col = S.c0.rgb * c + mix(S.c0.rgb, S.c1.rgb, 0.6) * nd + mix(S.c0.rgb, S.c1.rgb, smoothstep(0.0, 0.2, fan.z)) * f
          + (mix(S.c0.rgb, vec3f(1.0), 0.6) * (h * h) * (26.0 + 40.0 * wide) * (0.6 + 0.4 * share) + mix(S.c1.rgb, S.c0.rgb, 0.15) * halo * (1.4 + 3.0 * wide) * share) * a * nearK
          + S.c1.rgb * S.c1.rgb * spillOn(S, fp, max(2.0, g.misc.z), o, d, tmax, 5.0) * 1.0 * (0.6 + 0.4 * wide) * a * share;
        alpha = (1.0 - exp(-(f + nd) * 0.1)) * 0.4;
      } else {
        //                                                                     
        let kc = 0.11 * grow;
        let core = lobe(o, d, tmax, Lobe(kc, wc * 1.5 / kc, L, 0.3 - 0.5 * lod, 2.2 - 1.0 * lod, 0.0, 2.2, 0.35 * (1.0 - lod)), seed, n);
        let ko = 0.40;
        let fan = lobe(o, d, tmax, Lobe(ko, wo / ko, L * 0.6, 1.0 - 0.6 * lod, 0.0, 0.0, 1.0, 0.4 * (1.0 - lod)), seed, max(n - 5, 4));
        let c = knee(core.y * ec, 2.5) * 5.0 * a;
        let nd = knee(core.x * ec, 2.2) * (0.8 + 0.8 * lod) * a;
        let f = knee(fan.x * eo, 1.6) * 0.4 * a;
        let warm = mix(S.c0.rgb * vec3f(0.85, 1.2, 1.8), S.c0.rgb, smoothstep(0.0, 0.3, core.w));
        let cool = mix(S.c0.rgb, S.c1.rgb * vec3f(1.0, 0.65, 0.5), smoothstep(0.05, 0.6, core.z));
        col = warm * c + cool * nd + S.c1.rgb * vec3f(0.9, 0.6, 0.5) * f;
        alpha = (1.0 - exp(-(c + nd) * 0.07)) * 0.35;
      }
      col *= unit;
    }
    if (heat > 1e-3) {
      let r = lobe(o, d, tmax, Lobe(1.0, 0.8, 2.4, 0.5, 0.0, 0.0, 1.0, 0.0), seed, 8);
      col += vec3f(1.0, 0.36, 0.1) * knee(r.x, 2.0) * heat * 1.6 * unit;
    }
  }
  return vec4f(safe(col), clamp(alpha, 0.0, 0.9)) * wgt;
}

//                                                                                   
fn h1(x: u32) -> f32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h; return f32(h >> 8u) / 16777216.0; }
struct SV { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) q: vec4f }
@vertex fn svs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  var o: SV; o.pos = vec4f(9, 9, 0.5, 1);
  let id = ii / ${SPRAY}u; let j = ii % ${SPRAY}u; let S = pl[id];
  let th = S.c0.w; if (th < 1e-3 || S.st.z < 0.5) { return o; }
  let vis = 1.0 - smoothstep(0.2, 0.8, S.t1.w); if (vis <= 0.0) { return o; }
  let rcs = S.st.x > 0.5; let mote = STYLE == 2 && !rcs;
  if (mote && j >= 24u) { return o; }
  let sd = u32(S.t2.w * 1000.0) * 131u + j * 7u;
  let R = S.o.w; let L = S.ax.w;
  let per = 0.45 + 0.5 * h1(sd); let ph = g.cam.w / per + h1(sd + 1u);
  let cyc = floor(ph); let age = ph - cyc;
  let s2 = sd * 31u + (u32(i32(cyc)) & 0xffffu) * 977u;
  let an = h1(s2 + 2u) * 6.2832;
  let sl = select(0.12 + 0.5 * sqrt(h1(s2 + 3u)), 0.04 + 0.22 * h1(s2 + 3u), mote);
  let rad = S.t1.xyz * cos(an) + S.t2.xyz * sin(an);
  let dir = S.ax.xyz + rad * sl;
  let base = S.o.xyz + rad * (0.9 * sqrt(h1(s2 + 4u))) * R;
  let ln = L * (0.6 + 0.8 * h1(s2 + 5u)) * R;
  let p1 = base + dir * (ln * age);
  let p0 = base + dir * (ln * max(age - select(0.06, 0.05, mote), 0.0));
  let c1 = g.vp * vec4f(p1, 1); let c0 = g.vp * vec4f(p0, 1);
  if (c1.w < g.misc.y || c0.w < g.misc.y) { return o; }
  let sc = max(g.res.y / 1080.0, 0.75);
  let hs = g.res.xy * 0.5; let a1 = c1.xy / c1.w * hs; var a0 = c0.xy / c0.w * hs;
  var l = length(a1 - a0); let lmax = 48.0 * sc;
  if (l > lmax) { a0 = a1 + (a0 - a1) * (lmax / l); l = lmax; }
  let ax = select(vec2f(1, 0), (a1 - a0) / max(l, 1e-3), l > 1e-3); let ay = vec2f(-ax.y, ax.x);
  let sig = 0.6 * sc; let cn = corner(vi) * 2.0 - 1.0; let ext = sig * 2.5;
  o.pos = vec4f((mix(a0, a1, cn.x * 0.5 + 0.5) + ax * cn.x * ext + ay * cn.y * ext) / hs, 0.5, 1);
  let env = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.3, 1.0, age));
  let mu = dot(normalize(p1), g.sun.xyz);
  let phs = 0.75 / pow(1.25 - mu, 1.5);
  var c: vec3f;
  if (mote) { c = mix(S.c0.rgb, S.c1.rgb, age) * 3.0 * (1.0 - age) * g.misc.x; }
  else { c = S.c1.rgb * 0.16 * g.misc.x + g.sunC.rgb * (0.025 + 0.03 * min(phs, 5.0)) * select(1.0, S.st.y, rcs); c *= 8.0 / (8.0 + l / sc * 0.4); }
  o.c = vec4f(safe(c * env * min(th, 1.5) * vis * (0.3 + h1(s2 + 6u))), mix(c0.w, c1.w, cn.x * 0.5 + 0.5));
  o.q = vec4f(cn.x * (l * 0.5 + ext), cn.y * 2.5, l * 0.5, sig);
  return o;
}
@fragment fn sfs(v: SV) -> @location(0) vec4f {
  if (sceneZ(v.pos.xy) < v.c.w) { discard; }
  let dx = max(abs(v.q.x) - v.q.z, 0.0) / v.q.w;
  return vec4f(v.c.rgb * exp(-v.q.y * v.q.y - dx * dx), 0.0);
}
`;

//
const UP = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: vec4f; //            
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var lowT: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.5, 1.0); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let D = i32(u.x); let hi = vec2i(u.yz) - 1; let lo = vec2i(textureDimensions(lowT)) - 1;
  let h = D / 2;
  let z = min(textureLoad(depthT, vec2i(pos.xy), 0).r, 1e7);
  let q = (floor(pos.xy) - f32(h)) / u.x; let b = vec2i(floor(q)); let f = fract(q);
  var acc = vec4f(0.0); var ws = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u); let c = clamp(b + o, vec2i(0), lo);
    let zt = min(textureLoad(depthT, min(c * D + h, hi), 0).r, 1e7);
    let bw = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) + 1e-3;
    let rel = abs(zt - z) / max(min(zt, z), 1e-3);
    let w = bw / (1.0 + 400.0 * rel * rel) + 1e-6 * bw;
    acc += textureLoad(lowT, c, 0) * w; ws += w;
  }
  return acc / ws;
}
`;

//
function buildDrive(src, poseAt, checkPose, D, width, t0, hold) {
  const raw0 = channel(src, 1);
  const raw = (t) => clamp(+raw0(t) || 0, 0, 1.5);
  const half = width / 2;
  const live = (t) => {
    let a = 0,
      s = 0;
    for (let j = -4; j <= 4; j++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * j) / 5);
      a += w * raw(t + (j * half) / 4);
      s += w;
    }
    return a / s;
  };
  if (!(D > 0)) return { f: live, energy: 1 };
  const hz = D > 60 ? 30 : 60,
    n = Math.ceil(D * hz) + 1,
    end = t0 + (n - 1) / hz;
  const vals = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    vals[i] = raw(t0 + i / hz);
    energy += vals[i];
  }
  if (!energy) return { f: () => 0, energy: 0 };
  let f = eased({ t0, dt: 1 / hz, values: vals }, (n - 1) / hz - 1e-6, width, hz, t0);
  if (checkPose) {
    const span = Math.ceil(width * hz) + 2,
      tailN = Math.ceil(hold * hz) + span;
    const dist = new Float32Array(n),
      valid = new Uint8Array(n).fill(1);
    let since = 1e9;
    const near = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      since = vals[i] > 0 ? 0 : since + 1;
      if (since <= tailN) near[i] = 1;
    }
    since = 1e9;
    for (let i = n - 1; i >= 0; i--) {
      since = vals[i] > 0 ? 0 : since + 1;
      if (since <= span) near[i] = 1;
    }
    let holes = false;
    for (let i = 0; i < n; i++)
      if (near[i] && !poseAt(t0 + i / hz)) {
        valid[i] = 0;
        holes = true;
      }
    if (holes) {
      for (let i = 0, l = -1e9; i < n; i++) {
        if (!valid[i]) l = i;
        dist[i] = i - l;
      }
      for (let i = n - 1, l = 1e9; i >= 0; i--) {
        if (!valid[i]) l = i;
        dist[i] = Math.min(dist[i], l - i);
      }
      const base = f,
        out = new Float32Array(n),
        th = new Float32Array(n),
        ramp = Math.max(3, width * hz);
      //
      for (let i = 0; i < n; i++) {
        const m = sstep(1, ramp, dist[i]);
        th[i] = m;
        out[i] = base(t0 + i / hz) * m;
      }
      return {
        f: wrap(channel({ t0, dt: 1 / hz, values: out }), live, t0, end),
        gate: wrap(channel({ t0, dt: 1 / hz, values: th }), () => 1, t0, end),
        energy: energy / hz,
      };
    }
  }
  return { f: wrap(f, live, t0, end), energy: energy / hz };
}
//
const wrap = (f, live, a, b) => (t) => f(clamp(t, a, b));

export async function createPlume(device, opts = {}) {
  const list = (Array.isArray(opts.plumes) ? opts.plumes : []).filter(Boolean);
  if (!list.length) return null;
  const sname = opts.style && typeof opts.style === 'object' ? opts.style.plume : opts.style;
  const S = {
    ...(Object.prototype.hasOwnProperty.call(STYLES, sname) ? STYLES[sname] : STYLES.exhaust),
    ...(opts.tune || {}),
  };
  const rank = (S.rank && opts.steady ? S.rank : 1) * SPILL_RANK;
  const unit = fin(opts.unit, 1) > 0 ? fin(opts.unit, 1) : 1;
  const seed = hashU((fin(opts.seed, 1) * 7919) | 0);
  const D = clamp(fin(opts.duration, 10), 0, 600),
    tb = fin(opts.t0, 0);
  const lightGain = Math.max(0, fin(opts.lightGain, 1)),
    gain = Math.max(0, fin(opts.gain, 1));
  const dayK = S.day ? clamp(fin(opts.daylight, 0), 0, 1) : 0,
    dayBody = S.day ? clamp(fin(opts.dayGain ?? S.day[0], 0.4), 0, 1) : 1;
  const dimL = 1 + ((S.day?.[1] ?? 1) - 1) * dayK;
  const coolG = opts.afterglow ?? opts.ignite ?? true;
  const P = list.map((p, i) => {
    const vent = p.kind === 'vent',
      rcs = p.kind === 'rcs' || vent;
    const R = clamp(fin(p.radius ?? p.size ?? (p.scale > 0 ? 0.5 * p.scale : undefined), rcs ? 0.3 : 1), 0.005, 200);
    const moving = typeof p.pose === 'function';
    const read = (q) => {
      if (!q) return null;
      const a = q.pos ?? q.position,
        d = q.dir ?? q.direction;
      return ok3(a) && ok3(d) && (d[0] !== 0 || d[1] !== 0 || d[2] !== 0) ? { pos: a, dir: d } : null;
    };
    const fixed = moving ? null : read(p.pose || p);
    const poseAt = moving ? (t) => read(p.pose(t)) : () => fixed;
    const src = p.thrust ?? p.intensity ?? 1,
      constant = typeof src === 'number';
    const width = clamp(fin(p.ease ?? opts.ease, vent ? 0.3 : rcs ? (S.spill ? 0.22 : 0.16) : 0.32), 0.06, 1);
    const cv = p.afterglow ?? p.ignite ?? coolG;
    const cool = rcs || constant || cv === false ? 0 : typeof cv === 'number' ? clamp(cv, 0, 3) : 1;
    const drv = buildDrive(src, poseAt, moving, D, width, tb, cool ? 1.2 : 0);
    let Lr = S.reach * (rcs ? 1.1 : 1);
    //
    if (fin(p.length, 0) > 0) Lr = clamp(Math.sqrt((Lr * 1.7 * p.length) / R), 10, 50);
    let c0 = rcs ? S.rcs : S.core,
      c1 = rcs && S.id !== 8 ? S.rcs : S.outer;
    if (ok3(p.color) && lum(p.color) > 1e-4) {
      c1 = mul(vec(p.color, c1), 1 / lum(p.color)).map((x) => clamp(x, 0, 3));
      c0 = mix3(c1, [1, 1, 1], 0.55);
    }
    return {
      id: String(p.id ?? 'plume' + i),
      rcs,
      R,
      Lr,
      c0,
      c1,
      poseAt,
      f: drv.f,
      gate: drv.gate || (() => 1),
      energy: fixed === null && !moving ? 0 : drv.energy,
      cool,
      sun: clamp(fin(p.sun, 1), 0, 1),
      vent,
      k: vent ? 1.3 : 1,
      gain: gain * Math.max(0, fin(p.gain, 1)) * (vent ? 0.6 : 1),
      seed: (hashU(seed ^ hashS(p.id ?? i) ^ i) & 1023) / 97 + 0.1,
    };
  });
  //
  const heatAt = (p, t, th) => {
    if (!p.cool || th > 0.6) return 0;
    let h = 0;
    for (let j = 1; j <= 9; j++) {
      const u = 1 - j / 10;
      h += Math.min(1, p.f(t - j * 0.12)) * u * u;
    }
    h = (h / 2.85) * p.cool * (1 - sstep(0.15, 0.6, th)) * p.gate(t);
    return h > 2e-3 ? h - 2e-3 : 0;
  };
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: vis, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: vis, buffer: { type: 'read-only-storage' } },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const module = device.createShaderModule({ code: WGSL, label: 'fx-plume' });
  const blend = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  };
  const constants = { STYLE: S.id };
  const lowBlend = { color: blend.color, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
  //
  const mk = (v, f, low = false) =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module, entryPoint: v, constants },
      fragment: {
        module,
        entryPoint: f,
        constants,
        targets: [{ format: 'rgba16float', blend: low ? lowBlend : blend }],
      },
    });
  const upMod = device.createShaderModule({ code: UP, label: 'fx-plume-up' });
  //
  const [pipe, lpipe, spipe, upipe] = await Promise.all([
    mk('vs', 'fs'),
    S.lean ? null : mk('vs', 'fs', true),
    S.spray ? mk('svs', 'sfs') : null,
    S.lean
      ? null
      : device.createRenderPipelineAsync({
          layout: 'auto',
          vertex: { module: upMod, entryPoint: 'vs' },
          fragment: { module: upMod, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend }] },
        }),
  ]);
  const upb = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let low = null;
  const cap = Math.min(MAX_DRAW, P.length);
  const gd = new Float32Array(60),
    pd = new Float32Array(cap * STRIDE * 4);
  const ub = device.createBuffer({ size: 240, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const sb = device.createBuffer({ size: pd.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  let cache = {},
    disposed = false;
  function rectOf(vp, o, d, t1, t2, L, r0, r1, mx, my) {
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      behind = 0;
    for (let i = 0; i < 8; i++) {
      const e = i & 4,
        r = e ? r1 : r0,
        s = e ? L : 0,
        a = i & 1 ? r : -r,
        b = i & 2 ? r : -r;
      const x = o[0] + d[0] * s + t1[0] * a + t2[0] * b,
        y = o[1] + d[1] * s + t1[1] * a + t2[1] * b,
        z = o[2] + d[2] * s + t1[2] * a + t2[2] * b;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (w < 1e-3) {
        behind++;
        continue;
      }
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w,
        ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      if (nx < x0) x0 = nx;
      if (nx > x1) x1 = nx;
      if (ny < y0) y0 = ny;
      if (ny > y1) y1 = ny;
    }
    if (behind === 8) return null;
    if (behind) return [-1, -1, 1, 1];
    if (x1 < -1 - mx || x0 > 1 + mx || y1 < -1 - my || y0 > 1 + my) return null;
    return [Math.max(-1, x0 - mx), Math.max(-1, y0 - my), Math.min(1, x1 + mx), Math.min(1, y1 + my)];
  }
  const view2d = (x) => (x.createView ? x.createView({ dimension: '2d', mipLevelCount: 1, arrayLayerCount: 1 }) : x);
  let act = [];
  function encode(encoder, f) {
    if (disposed || !f.hdr || !f.depth || !f.viewProj) return;
    const t = fin(f.t, 0),
      W = f.width || f.hdr.width,
      H = f.height || f.hdr.height,
      vp = f.viewProj;
    const cam = vec(f.camPos, [0, 0, 0]);
    act = [];
    for (const p of P) {
      let th = p.f(t);
      if (!(th > 1e-3)) th = 0;
      const heat = heatAt(p, t, th);
      if (!th && !heat) continue;
      const q = p.poseAt(t);
      if (!q) continue;
      const o = sub(q.pos, cam),
        dist = len(o);
      act.push({ p, q, o, th, heat, dist });
    }
    if (!act.length) return;
    if (act.length > cap) {
      act.sort((a, b) => b.p.R / (b.dist + 1e-3) - a.p.R / (a.dist + 1e-3));
      act.length = cap;
    }
    const right = vec(f.right, [1, 0, 0]),
      up = vec(f.up, [0, 1, 0]),
      fwd = vec(f.fwd, [0, 0, -1]);
    const row = (r) => {
      const v = [vp[r], vp[r + 4], vp[r + 8]];
      return [dot(v, right), dot(v, up), dot(v, fwd)];
    };
    const r0 = row(0),
      r1 = row(1),
      r3 = row(3);
    const ia = cross(r1, r3),
      ib = cross(r3, r0),
      ic = cross(r0, r1),
      det = dot(r0, ia) || 1;
    const tanY = Math.abs(r3[2] / r1[1]) || f.tanHalfY || 0.4,
      pxA = (2 * tanY) / 1080; //
    let n = 0,
      anyLow = false,
      anyHigh = false,
      ux0 = 1,
      uy0 = 1,
      ux1 = -1,
      uy1 = -1;
    const Q = S.lean ? 1 : H >= 1800 ? 4 : H >= 1300 ? 3 : H >= 500 ? 2 : 1;
    for (const { p, q, o, th, heat, dist } of act) {
      const d = norm(q.dir),
        t1 = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        t2 = cross(d, t1);
      const px = Math.min(8, (dist * pxA) / p.R),
        far = sstep(0.12, 1.0, px);
      const lvl = Math.min(1.3, th);
      const slow =
        th > 0 ? Math.min(1.3, 0.2 * (th + p.f(t - 0.25) + p.f(t - 0.12) + p.f(t + 0.12) + p.f(t + 0.25))) : lvl; //
      const L = p.Lr * (p.rcs ? 0.7 + 0.3 * lvl : 0.75 + 0.25 * slow) * (1 + 0.3 * far);
      let ext = 2.5,
        rA = 6,
        rB = 6,
        back = 0;
      if (th > 0) {
        const k = p.rcs ? S.kRcs * p.k : S.kOut,
          w0 = Math.max(p.rcs ? 0.5 : 0.88, px);
        const kc = 0.33,
          wc = Math.max(0.62, px * 1.2);
        //
        const slope = 1.85,
          minA = Math.max(slope * Math.max(w0, wc * 1.2), heat ? 6 : 0);
        ext = Math.max(L, 2.5);
        const lf = p.rcs ? L : L * S.lenOut;
        rB = Math.max(slope * (w0 + k * lf), slope * (wc * 1.2 + kc * ext), 6);
        rA = Math.max(minA, rB - slope * Math.max(k, kc) * ext);
        if (S.spill && !p.vent) {
          //
          const hl = p.rcs
            ? Math.max(2, 2.5 * px) * (S.id >= 5 ? 3 : 1)
            : 1.6 * (S.id === 4 ? Math.max(2.7, 4.2 * px) : Math.max(2.0, 3.4 * px));
          const rr =
            3 *
            (S.id >= 5
              ? 2.0 * Math.max(0.5, 1.4 * px)
              : p.rcs
                ? Math.max(0.45, 0.8 * px)
                : S.id === 4
                  ? 2.2 * Math.max(0.52, 1.4 * px)
                  : 1.9 * Math.max(0.48, 1.35 * px));
          const sl = (rB - rA) / ext,
            sr = p.rcs ? 0 : 4 * (S.id === 4 ? 5 : 3.5),
            e2 = Math.max(ext, 3.2 * hl + 0.2);
          back = Math.max((S.id >= 5 ? 2.4 : 1.5) * hl, sr - 2);
          rB = Math.max(rB + sl * (e2 - ext), rr, sr);
          ext = e2;
          if (S.id === 6) {
            const hl6 = Math.max(2.6, 4 * px),
              w6 = Math.max(0.75, 1.2 * px),
              e6 = Math.max(ext, 4.5 * hl6);
            rB = Math.max(rB + sl * (e6 - ext), 1.8 * (w6 + 0.63 * hl6));
            ext = e6;
            back = Math.max(back, 1.6 * w6);
            rA = Math.max(rA, rB * 0.3 + 1.8 * w6);
          }
          //
          rA = Math.max(rr, sr, rA - sl * back, 0.5);
        }
      }
      if (S.lean && (th > 0 || heat)) {
        const hl7 = Math.max(p.vent ? 3.6 : 2.4, 3 * px),
          w7 = Math.max(1.0, 1.1 * px),
          k7 = 0.36;
        ext = 4.5 * hl7;
        back = 1.6 * w7;
        rB = 1.8 * (w7 + k7 * ext);
        rA = 1.8 * w7;
      }
      if (S.id === 8 && th > 0 && !p.vent) {
        const hl8 = Math.max(4.5, 7 * px),
          w8 = Math.max(1, 1.2 * px);
        ext = 4.5 * hl8;
        back = 1.2 * w8;
        rB = 1.8 * (w8 + 0.36 * ext);
        rA = 1.8 * w8;
      }
      const rect = rectOf(
        vp,
        back ? sub(o, mul(d, back * p.R)) : o,
        d,
        t1,
        t2,
        (ext + back) * p.R,
        (rA + 0.5) * p.R,
        rB * p.R,
        4 / W,
        4 / H,
      );
      if (!rect) continue;
      //
      const lw = Q > 1 ? 1 - sstep(0.14, 0.24, px) : 0;
      const smp = px > 0.6 || act.length > 16 ? 6 : 8;
      if (lw > 0) {
        anyLow = true;
        ux0 = Math.min(ux0, rect[0]);
        uy0 = Math.min(uy0, rect[1]);
        ux1 = Math.max(ux1, rect[2]);
        uy1 = Math.max(uy1, rect[3]);
      }
      if (lw < 1) anyHigh = true;
      pd[n * 36 + 32] = lw;
      pd[n * 36 + 33] = p.share ?? 1;
      {
        const dk = dayK * p.sun;
        pd[n * 36 + 34] = dk;
        pd[n * 36 + 35] = (1 - dayBody) * dk;
      }
      const b = n * 36;
      pd[b] = o[0];
      pd[b + 1] = o[1];
      pd[b + 2] = o[2];
      pd[b + 3] = p.R;
      pd[b + 4] = d[0];
      pd[b + 5] = d[1];
      pd[b + 6] = d[2];
      pd[b + 7] = L;
      pd[b + 8] = t1[0];
      pd[b + 9] = t1[1];
      pd[b + 10] = t1[2];
      pd[b + 11] = px;
      pd[b + 12] = t2[0];
      pd[b + 13] = t2[1];
      pd[b + 14] = t2[2];
      pd[b + 15] = p.seed;
      pd[b + 16] = rect[0];
      pd[b + 17] = rect[1];
      pd[b + 18] = rect[2];
      pd[b + 19] = rect[3];
      pd[b + 20] = p.c0[0];
      pd[b + 21] = p.c0[1];
      pd[b + 22] = p.c0[2];
      pd[b + 23] = th;
      pd[b + 24] = p.c1[0];
      pd[b + 25] = p.c1[1];
      pd[b + 26] = p.c1[2];
      pd[b + 27] = p.gain * (1 + 0.8 * far);
      pd[b + 28] = p.vent ? 2 : p.rcs ? 1 : 0;
      pd[b + 29] = p.rcs ? p.sun : heat * p.gain;
      pd[b + 30] = S.spray && n < 8 ? 1 : 0;
      pd[b + 31] = smp;
      n++;
    }
    if (!n) return;
    const sunD = norm(vec(f.sunDir, [0, 1, 0]), [0, 1, 0]),
      sunC = vec(f.sunColor, [0, 0, 0]).map((x) => clamp(x, 0, 1e4));
    gd.set(vp, 0);
    const m = (i) => [ia[i] / det, ib[i] / det, ic[i] / det, 0];
    gd.set(
      [
        0,
        0,
        0,
        ((t % 4096) + 4096) % 4096,
        ...right,
        0,
        ...up,
        0,
        ...fwd,
        0,
        W,
        H,
        1 / W,
        1 / H,
        ...m(0),
        ...m(1),
        ...m(2),
        ...sunD,
        1,
        ...sunC,
        0,
        unit,
        Math.max(1e-3, vp[14] || 0.1),
        Q,
        0,
      ],
      16,
    );
    device.queue.writeBuffer(ub, 0, gd);
    device.queue.writeBuffer(sb, 0, pd, 0, n * 36);
    if (cache.hdr !== f.hdr || cache.depth !== f.depth)
      cache = {
        hdr: f.hdr,
        depth: f.depth,
        view: view2d(f.hdr),
        bg: device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: ub } },
            { binding: 1, resource: view2d(f.depth) },
            { binding: 2, resource: { buffer: sb } },
          ],
        }),
      };
    if (anyLow) {
      const lw = Math.ceil(W / Q),
        lh = Math.ceil(H / Q);
      if (!low || low.w !== lw || low.h !== lh || low.fw !== W || low.fh !== H) {
        low?.tex.destroy();
        const tex = device.createTexture({
          size: [lw, lh],
          format: 'rgba16float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        low = { w: lw, h: lh, fw: W, fh: H, tex, view: tex.createView() };
        device.queue.writeBuffer(upb, 0, new Float32Array([Q, W, H, 0]));
      }
      if (cache.low !== low) {
        cache.low = low;
        cache.up = device.createBindGroup({
          layout: upipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: upb } },
            { binding: 1, resource: view2d(f.depth) },
            { binding: 2, resource: low.view },
          ],
        });
      }
      const lp = encoder.beginRenderPass({
        label: 'fx-plume-low',
        colorAttachments: [{ view: low.view, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
      });
      lp.setBindGroup(0, cache.bg);
      lp.setPipeline(lpipe);
      lp.draw(6, n, 0, 128);
      lp.end();
    }
    const rp = encoder.beginRenderPass({
      label: 'fx-plume',
      colorAttachments: [{ view: cache.view, loadOp: 'load', storeOp: 'store' }],
    });
    if (anyLow) {
      const x0 = clamp(Math.floor((ux0 * 0.5 + 0.5) * W) - 2 * Q, 0, W - 1),
        x1 = clamp(Math.ceil((ux1 * 0.5 + 0.5) * W) + 2 * Q, 1, W);
      const y0 = clamp(Math.floor((0.5 - uy1 * 0.5) * H) - 2 * Q, 0, H - 1),
        y1 = clamp(Math.ceil((0.5 - uy0 * 0.5) * H) + 2 * Q, 1, H);
      rp.setScissorRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
      rp.setPipeline(upipe);
      rp.setBindGroup(0, cache.up);
      rp.draw(3);
      rp.setScissorRect(0, 0, W, H);
    }
    rp.setBindGroup(0, cache.bg);
    if (anyHigh) {
      rp.setPipeline(pipe);
      rp.draw(6, n);
    }
    if (spipe) {
      rp.setPipeline(spipe);
      rp.draw(6, Math.min(n, 8) * SPRAY);
    }
    rp.end();
  }
  //
  //
  if (S.spill) {
    const mains = P.filter((p) => !p.rcs && p.energy > 0).slice(0, 128),
      N = 90;
    const tr = mains.map((p) => {
      const v = new Float32Array(N);
      let best = 0,
        bt = tb;
      for (let i = 0; i < N; i++) {
        const t = tb + (D * (i + 0.5)) / N;
        v[i] = Math.min(1, p.f(t));
        if (v[i] > best) {
          best = v[i];
          bt = t;
        }
      }
      return { p, v, bt };
    });
    for (const A of tr) {
      const qa = A.p.poseAt(A.bt);
      if (!qa) continue;
      const self = A.v.reduce((x, y) => x + y, 0);
      if (!self) continue;
      let crowd = 1;
      for (const B of tr) {
        if (B === A) continue;
        const qb = B.p.poseAt(A.bt);
        if (!qb) continue;
        const R = Math.max(A.p.R, B.p.R),
          near = 1 - sstep(14, 30, len(sub(qa.pos, qb.pos)) / R);
        if (!near) continue;
        let co = 0;
        for (let i = 0; i < N; i++) co += Math.min(A.v[i], B.v[i]);
        crowd += (0.5 * near * coaxial(dot(norm(qa.dir), norm(qb.dir))) * co) / self;
      }
      A.p.share = clamp(1 / Math.sqrt(crowd), 0.5, 1);
    }
  }
  const groups = [];
  {
    const cand = [];
    for (const p of P) {
      let q = null,
        best = 0;
      for (let i = 0; i <= 120 && best < 0.999; i++) {
        const t = tb + (D * i) / 120,
          v = p.f(t);
        if (v > best) {
          const r = p.poseAt(t);
          if (r) {
            best = v;
            q = r;
          }
        }
      }
      if (q)
        cand.push({
          p,
          at: vec(q.pos, [0, 0, 0]),
          w: Math.max(p.energy, 1e-3 * best) * p.R * p.R * (p.rcs ? 0.25 : 1),
        });
    }
    cand.sort((a, b) => b.w - a.w);
    for (const c of cand) {
      const g = groups.find((g) => len(sub(g.at, c.at)) < 12 * Math.max(g.R, c.p.R));
      if (g) g.m.push(c.p);
      else groups.push({ at: c.at, R: c.p.R, m: [c.p] });
    }
    for (const g of groups.splice(MAX_LIGHTS)) {
      let bg = null,
        bd = 40 * g.R;
      for (const G of groups) {
        const dd = len(sub(G.at, g.at));
        if (dd < Math.max(bd, 40 * G.R) && (!bg || dd < bd)) {
          bg = G;
          bd = dd;
        }
      }
      if (bg) bg.m.push(...g.m);
    }
  }
  const tint = S.rank ? (c) => c : spillTint;
  const lsm = (p, t) => 0.5 * p.f(t) + 0.25 * (p.f(t - 0.06) + p.f(t + 0.06)) * 1;
  function lights(t) {
    t = fin(t, 0);
    const out = [];
    if (lightGain <= 0) return out;
    for (const g of groups) {
      let I = 0,
        c = [0, 0, 0],
        pos = [0, 0, 0],
        R = 0,
        Imax = 0;
      for (const p of g.m) {
        const full =
          Math.PI *
          5 *
          p.R *
          p.R *
          S.light *
          lightGain *
          (p.vent ? 0.08 / (S.spill ? S.light : 1) : p.rcs ? 0.25 * (S.spill ? 2.7 / S.light : 1) : 1);
        Imax += full;
        const l = Math.min(1.3, lsm(p, t)) * p.gate(t) ** 2;
        if (!(l > 1e-4)) continue;
        const q = p.poseAt(t);
        if (!q) continue;
        const w = full * l;
        I += w;
        c = add(c, mul(S.spill && !p.rcs ? tint(p.c1) : mix3(p.c0, p.c1, 0.5), w));
        pos = add(pos, mul(add(q.pos, mul(norm(q.dir), (S.rank ? 3 : S.spill ? 5 : 2) * p.R)), w));
        R += p.R * w;
      }
      if (!(I > 0)) continue;
      if (S.spill) {
        //
        //
        if (!g.sp) {
          const top = g.m.find((p) => !p.rcs) || g.m[0],
            range = (S.rank ? 20 : 28) * g.R,
            y = Imax * (top.rcs ? lum(top.c0) : lum(tint(top.c1))) * unit * 6;
          g.sp = { range, k: Math.min(1, rank / Math.sqrt(range) / Math.max(y, 1e-9)) };
        }
        out.push({
          id: 'plume:' + g.m[0].id,
          kind: 'plume',
          pos: mul(pos, 1 / I),
          color: mul(c, unit * g.sp.k * dimL),
          radius: (4 * R) / I,
          range: g.sp.range,
          priority: I * unit * g.sp.k * dimL,
        });
        continue;
      }
      out.push({
        id: 'plume:' + g.m[0].id,
        kind: 'plume',
        pos: mul(pos, 1 / I),
        color: mul(c, unit),
        radius: (1.5 * R) / I,
        range: Math.max(25 * g.R, Math.sqrt(Imax / 0.05)),
        priority: I * unit,
      });
    }
    return out;
  }
  return {
    encode,
    lights,
    dispose() {
      if (disposed) return;
      disposed = true;
      ub.destroy();
      sb.destroy();
      upb.destroy();
      low?.tex.destroy();
      cache = {};
    },
  };
}
