/*join*/

import { storageBuffer, uniformBuffer, bindGroup, computePipeline } from '../../engine/gpu.js';
import { keep } from '../../engine/loader.js';
import { SHORE_LOOKUP } from '../parcel/shore.js';
import { MAXC, DOMAINS, REPAIR, LEAN } from './crests.js';
import { SWELL_WGSL, STRIKE_WGSL, fxBind, EXT, XK } from './swell.js';
import { FLOW_N, buildFlow, toHalf } from './flow.js';

export const GROUP = 8,
  GROUPS = 16384,
  NP = GROUP * GROUPS;
export const MAP = 1024;
const STRIDE = 80;

export const TRACER_STRUCT = /* wgsl */ `
struct Tr { p: vec2f, v: vec2f, age: f32, hold: f32, mass: f32, seed: f32, cv: vec2f, hgt: f32, ep: f32, F: vec4f, mat: vec4f };
struct SimU { dom: vec4f, clk: vec4f, k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f };
`;

const COMMON =
  TRACER_STRUCT +
  fxBind(0, 0) +
  SWELL_WGSL +
  STRIKE_WGSL +
  /* wgsl */ `
@group(0) @binding(1) var<uniform> U: SimU;
const W = vec2f(0.9406, 0.3402);
const X = vec2f(-0.3402, 0.9406);
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn rnd(a: u32, b: u32) -> f32 { return f32(pcg(a ^ pcg(b)) >> 8u) / 16777216.0; }
fn rnd3(a: u32, b: u32) -> vec3f { let h = pcg(a * 3u + pcg(b)); let h2 = pcg(h); let h3 = pcg(h2); return vec3f(f32(h >> 8u), f32(h2 >> 8u), f32(h3 >> 8u)) / 16777216.0; }
`;

const FLOW = /* wgsl */ `
fn flowAt(p: vec2f, m: f32, o: vec2f) -> vec4f { let q = vec2f(dot(p, W), dot(p, X)); return textureSampleLevel(flowT, rep, q / m + o, 0.0); }
fn toW(v: vec2f) -> vec2f { return W * v.x + X * v.y; }

fn freeFlow(p: vec2f, t: f32, age: f32) -> vec2f {
  let young = 0.5 + 0.5 * exp(-age / 2.5);
  let f1 = flowAt(p, 60.0, vec2f(0.0, t * 0.004));
  let f2 = flowAt(p + vec2f(t * 0.3, 0.0), 23.0, vec2f(0.37, 0.11));
  let f3 = flowAt(p, 150.0, vec2f(0.71, 0.53));
  var v = (f1.xy * 0.9 + f2.xy * 0.5 + f3.xy * 0.7) * (0.25 + 1.3 * young) * U.k0.z;
  let rq = mix(vec3f(0.6, 0.8, 0.6), vec3f(0.5, 0.45, 0.5), fxRp());
  v += (f1.zw * rq.x + f2.zw * 0.3 + f3.zw * rq.y) * (rq.z + 0.6 * young) * U.k0.w;
  let ac = dot(p, X) + 6.0 * f3.z;
  v.y += -0.35 * sin(ac * 6.2832 / 9.0) - 0.25 * sin(ac * 6.2832 / 23.0 + 1.0);
  v.x += 0.9 + 0.3 * cos(ac * 6.2832 / 9.0);
  return toW(v);
}

fn crestPull(p: vec2f, t: f32) -> vec2f {
  let now = fxT[${1 + MAXC * 4 + 1}].y;
  var v = vec2f(0.0);
  let n = i32(fxT[0].x);
  for (var i = 0; i < ${MAXC}; i++) {
    if (i >= n) { break; }
    let A = fxT[1 + i * 4]; let B = fxT[2 + i * 4];
    let tau = B.x + (t - now);
    let r = p - A.xy;
    let u = dot(r, A.zw) - B.y * tau;
    if (abs(u) > 80.0) { continue; }
    let ac = dot(r, vec2f(-A.w, A.z));
    let Dd = fxT[4 + i * 4];
    let k = fxLat(ac, B.w) * fxLife(tau, Dd.x);
    let wf = B.z * 1.7 + 2.0;
    v += A.zw * k * (1.0 * fxG(u / (wf * 1.3)) - 1.0 * fxG((u - wf * 1.6) / (wf * 1.5)));
  }
  return v;
}

`;

const SIM =
  COMMON +
  SHORE_LOOKUP +
  /* wgsl */ `
@group(0) @binding(2) var<storage, read_write> P: array<Tr>;
@group(0) @binding(3) var flowT: texture_2d<f32>;
@group(0) @binding(4) var rep: sampler;
@group(0) @binding(5) var shoreT: texture_2d<f32>;
@group(0) @binding(6) var clp: sampler;

struct Src { p: vec2f, v: vec2f, s: f32, H: f32, reach: f32 };

fn srcAt(i: i32, t: f32, r: vec2f) -> Src {
  var o: Src;
  let now = fxT[${1 + MAXC * 4 + 1}].y;
  if (i < ${MAXC}) {
    let A = fxT[1 + i * 4]; let B = fxT[2 + i * 4]; let Cc = fxT[3 + i * 4]; let Dd = fxT[4 + i * 4];
    let tau = B.x + (t - now); let sd = Dd.y;
    let lf = fxLife(tau, Dd.x);
    if (lf <= 0.0) { return o; }
    let ac = Cc.z * 0.5 + (r.x * 2.0 - 1.0) * Dd.w;
    let E = ${EXT('i')};
    let ph = tau - fxOnset(ac, Cc, Dd, E.z);
    let dir = A.zw;
    let K = fxKeys(ph, B.z);
    let reach = fxReach(ph, ac, tau, K, sd) * 0.8 * E.y;
    let u = mix(-2.0, reach, r.y * (0.5 + 0.5 * r.y));
    o.p = A.xy + vec2f(-dir.y, dir.x) * ac + dir * (B.y * tau - fxBend(ac, Dd) + u);
    var gap: f32;
    if (fxRp() > 0.5) { gap = smoothstep(0.35, 0.65, fxN1(ac / 6.0 + sd * 3.0 + tau * 0.4 + 0.6 * sin(tau * 1.7 + ac * 0.1)) * 0.55 + fxN1(ac / 22.0 + tau * 0.3 + sd) * 0.45 + (fxPeel(ac, tau, sd) - 0.45) * 0.15); }
    else { gap = smoothstep(0.35, 0.65, fxN1(ac / 6.0 + sd * 3.0 + tau * 0.25) * 0.55 + fxN1(ac / 22.0 + tau * 0.3 + sd) * 0.45); }
    o.s = fxBrk(ph, ac, tau, Cc, Dd) * fxHere(o.p, shoreAt(o.p).x, Dd) * lf * fxSup(o.p).y * mix(1.0, 0.05 + 0.95 * gap, U.k2.y);
    if (Dd.z > 0.5 && ${XK()}.z > 0.0) { o.s *= smoothstep(30.0, 55.0, 100.0 - ac); }
    o.v = dir * B.y; o.H = B.z; o.reach = reach;
    return o;
  }
  let foc = U.dom.w > 0.5;
  let late = fxCoveT(now);
  let q0 = select(select(vec2f(-28.0, 40.0), vec2f(-20.0, -18.0), late), vec2f(-27.5, -6.6), foc);
  let off = select(select(-5.0, -15.0, late), -60.0, foc);
  let mid = dot(U.dom.xy - q0, X) - off;
  let ac = mid + (r.x * 2.0 - 1.0) * U.dom.z;
  let b0 = q0 + X * (ac + off);
  let tq = select(t, max(t, 9.01), late && ${XK(1)}.w < 0.5);
  var S0 = fxStrike(b0, tq, foc);
  S0.z -= tq - t; S0.x += 13.0 * (tq - t);
  let reach = 8.0 * (0.5 + 1.0 * fxN1(ac / 8.0 + t * 0.7));
  let u = mix(-3.0, reach, r.y * (0.5 + 0.5 * r.y));
  o.p = b0 + W * (u - S0.x);
  let cs = shoreAt(o.p).x;
  let F = fxStrikeFoam(vec4f(2.0, S0.y, S0.z, S0.w), cs, foc) * fxFlank(o.p, cs);
  o.s = F.x * U.k1.z * fxSup(o.p).y; o.v = W * select(13.0, 12.45, foc); o.H = 9.0; o.reach = reach;
  return o;
}

fn tau0(t: f32) -> f32 { return fxRel(t - 7.0); }
fn activity(i: i32, t: f32) -> f32 {
  let now = fxT[${1 + MAXC * 4 + 1}].y;
  if (i < ${MAXC}) {
    let B = fxT[2 + i * 4]; let Cc = fxT[3 + i * 4]; let Dd = fxT[4 + i * 4];
    let tau = B.x + (t - now); let ph = tau - Cc.x;
    let ex = select(0.0, 0.5, Dd.z > 0.5 && ${XK()}.z > 0.0);
    var act9 = smoothstep(-0.5, 1.5, ph) * (1.0 - smoothstep(Cc.y + 1.0 + ex, Cc.y + 4.0 + ex, ph));
    if (Dd.z > 0.5 && tau > 3.4) { act9 = max(act9, fxTail(tau)); }
    return act9 * Cc.w * fxLife(tau, Dd.x) * Dd.w / 45.0 * ${EXT('i')}.w * fxSpentFoam(tau, Dd.y);
  }
  let foc = U.dom.w > 0.5;
  if (fxT[0].x > 0.0 && fxT[4].z > 0.5) { return 0.0; }
  let tau = fxRel(t - select(select(2.3, 14.2, fxCoveT(now)), 7.3, foc));
  return smoothstep(-4.5, -2.5, tau) * (1.0 - smoothstep(2.0, 4.5, tau)) * fxT[0].z * U.k1.z * U.dom.z / 60.0;
}

${FLOW}@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x; if (id >= ${NP}u) { return; }
  let grp = id / ${GROUP}u;
  var q = P[id];
  if (U.clk.w > 0.5) { q = Tr(vec2f(0.0), vec2f(0.0), 0.0, 0.0, 0.0, 0.0, vec2f(0.0), 0.0, -1e9, vec4f(1, 0, 0, 1), vec4f(0.0)); }
  let gr = rnd3(grp, 11u);
  let dt = U.clk.y;
  let steps = min(i32(U.clk.z), 128);
  let n = i32(fxT[0].x);
  for (var s = 0; s < steps; s++) {
    let t = U.clk.x + f32(s) * dt;
    if (q.mass > 0.0 && q.age > 5.5) { q.mass = 0.0; }
    let tick = floor((t + gr.y) * 6.0);
    if (grp % 4u == 0u) {
      if (q.mass <= 0.0 && tick != q.ep && U.k2.x > 0.0) {
        q.ep = tick;
        let e = u32(i32(tick) + 100000);
        let r0 = rnd3(grp, e * 131u);
        if (r0.z < 0.25) {
          let c0 = U.dom.xy + (r0.xy * 2.0 - 1.0) * U.dom.z;
          let fld = flowAt(c0, 400.0, vec2f(0.2, 0.6));
          let shK = ${XK()}.w;
          var fldK = fld.z + 0.5 * fld.x;
          if (shK > 0.0) { fldK += (0.5 - smoothstep(20.0, 90.0, shoreAt(c0).x)) * shK - 0.25 * shK; }
          if (fldK > 0.3 && shoreAt(c0).x > 10.0 && fxSup(c0).y > 0.5) {
            let r = rnd3(id, e * 977u);
            let fd = fxDir();
            q.p = c0 + fd * (r.x - 0.5) * 16.0 + vec2f(-fd.y, fd.x) * (r.y - 0.5) * 3.0;
            if (fxRp() > 0.5) {
              let ta = (fract(r0.z * 97.0) - 0.5) * 0.9; let td = vec2f(fd.x * cos(ta) - fd.y * sin(ta), fd.x * sin(ta) + fd.y * cos(ta));
              q.p = c0 + td * (r.x - 0.5) * 13.0 + vec2f(-td.y, td.x) * ((r.y - 0.5) * 3.6 + 1.2 * sin(r.x * 5.0 + ta * 9.0));
            }
            q.cv = fd * 10.0; q.hold = 0.0; q.v = W; q.age = 0.0;
            q.mass = (0.25 + 0.35 * r.z) * U.k2.x; q.seed = fract(r.z * 31.0); q.hgt = 0.0;
            q.F = vec4f(1.2, 0.0, 0.0, 1.2);
            q.mat = vec4f(0.0, 0.0, 1.0, 0.0);
          }
        }
      }
    } else if (q.mass <= 0.0 && tick != q.ep) {
      q.ep = tick;
      let e = u32(i32(tick) + 100000);
      let r0 = rnd3(grp, e * 131u);
      var tot = activity(${MAXC}, t);
      for (var i = 0; i < ${MAXC}; i++) { if (i >= n) { break; } tot += activity(i, t); }
      if (r0.z > tot * U.k1.w) { continue; }
      var pickw = rnd(grp, e * 17u + 3u) * tot;
      var src = ${MAXC};
      for (var i = 0; i < ${MAXC}; i++) { if (i >= n) { break; } pickw -= activity(i, t); if (pickw < 0.0) { src = i; break; } }
      var c = srcAt(src, t, r0.xy);
      if (c.s < 0.3) { c = srcAt(src, t, rnd3(grp, e * 57u).xy); }
      let inside = all(abs(c.p - U.dom.xy) < vec2f(U.dom.z));
      if (inside && c.s > 0.05 + 0.75 * rnd(grp, e * 91u)) {
        let r = rnd3(id, e * 977u); let r2 = rnd3(id, e * 613u + 5u);
        let cr = rnd3(grp, e * 31u + 7u);
        let sp = length(c.v); let dir = c.v / sp; let acr = vec2f(-dir.y, dir.x);
        let rad = (1.0 + 1.5 * cr.x) * U.k1.x;
        let ang = r.x * 6.2832; let rr = sqrt(r.y) * rad;
        q.p = c.p + dir * cos(ang) * rr * 0.8 + acr * sin(ang) * rr * 1.8;
        q.cv = c.v;
        q.hold = (0.1 + 0.6 * cr.y) * (0.3 + 1.4 * r.z) * U.k0.y;
        q.v = c.v * (0.9 + 0.15 * r2.x);
        if (${XK()}.z > 0.0 && tau0(t) > -0.3) {
          q.hold *= 1.0 + 0.3 * ${XK()}.z * cr.x;
        }
        q.age = 0.0;
        q.mass = (0.7 + 0.6 * cr.z) * (0.8 + 0.4 * r2.y) * U.k0.x * (0.5 + 0.7 * saturate(c.s));
        q.seed = r2.z;
        q.hgt = c.H;
        let sz = 0.8 + 0.4 * fract(r2.z * 7.7);
        q.F = vec4f(sz, 0.0, 0.0, sz);
        q.mat = vec4f(0.0, 0.0, 0.0, 0.0);
      }
    }
    if (q.mass <= 0.0) { continue; }
    let free = q.age - q.hold;
    var vt: vec2f; var rate: f32;
    var F = mat2x2f(q.F.xy, q.F.zw);
    if (free < 0.0) {
      let f = flowAt(q.p, 12.0, vec2f(t * 0.05, 0.0));
      vt = q.cv * (0.88 + 0.15 * q.seed) + toW(f.zw) * 1.2;
      rate = 8.0;
      F = F * (1.0 + 0.3 * dt);
    } else {
      let fa = free + q.mat.z * 1.5;
      let f0 = freeFlow(q.p, t, fa);
      let pull = crestPull(q.p, t);
      vt = f0 + pull;
      rate = 2.0 + 1.2 * q.seed;
      let e = 1.5;
      var dvx = vec2f(0.0); var dvz = vec2f(0.0); var gdt = dt;
      if (U.k3.x < 1.5) {
        dvx = (freeFlow(q.p + vec2f(e, 0.0), t, free + q.mat.z * 1.5) - f0) / e;
        dvz = (freeFlow(q.p + vec2f(0.0, e), t, free + q.mat.z * 1.5) - f0) / e;
      } else if ((u32(q.age * 30.0) + grp) % 3u == 0u) {
        gdt = dt * 3.0;
        dvx = (freeFlow(q.p + vec2f(e, 0.0), t, fa) - f0) / e;
        dvz = (freeFlow(q.p + vec2f(0.0, e), t, fa) - f0) / e;
      }
      let dir = normalize(q.cv + 1e-4);
      let sh0 = max(dot(q.v - vt, dir), 0.0);
      let shear = mix(0.12 + sh0 * 0.12, (0.08 + sh0 * 0.1) * (0.6 + 0.8 * q.seed), fxRp());
      let G = mat2x2f(dvx + dir * dir.x * shear, dvz + dir * dir.y * shear);
      if (U.k3.x < 1.5 || gdt > dt) { F = F + (G * F) * gdt; }
      var a0 = F[0]; var a1 = F[1];
      let l0 = length(a0); let l1 = length(a1);
      a0 *= clamp(l0, 0.5, 2.6) / max(l0, 1e-3); a1 *= clamp(l1, 0.5, 2.6) / max(l1, 1e-3);
      F = mat2x2f(a0, a1);
    }
    q.F = vec4f(F[0], F[1]);
    q.v = mix(q.v, vt, 1.0 - exp(-rate * dt));
    q.p += q.v * dt;
    q.age += dt;
  }
  P[id] = q;
}
`;

export const MASS_FN = /* wgsl */ `
fn trMass(q: Tr, life: f32) -> vec2f {
  if (q.mat.z > 0.5) { return vec2f(q.mass * smoothstep(0.0, 2.0, q.age) * (1.0 - smoothstep(3.5, 5.5, q.age)), 0.0); }
  let free = max(q.age - q.hold, 0.0);
  let born = smoothstep(0.0, 0.35, q.age);
  let fresh = exp(-free / 0.45);
  let slow = exp(-free / (life * (0.6 + 0.8 * q.seed)));
  let end = 1.0 - smoothstep(3.8, 5.5, q.age);
  return vec2f(q.mass * born * end * slow, q.mass * born * end * fresh);
}
`;

const SPLAT =
  TRACER_STRUCT +
  MASS_FN +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> U: SimU;
@group(0) @binding(1) var<storage, read> P: array<Tr>;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) m: vec4f };
fn qv(v: u32) -> u32 { return (0xD64u >> ((v % 6u) * 2u)) & 3u; }
@vertex fn vs(@builtin(vertex_index) vx: u32) -> O {
  let vi = qv(vx); let ii = vx / 6u;
  var o: O;
  let q = P[ii];
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  if (q.mass <= 0.0) { return o; }
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let m = trMass(q, U.k1.y);
  let R = 1.6 * U.k3.y;
  let F = mat2x2f(q.F.xy, q.F.zw);
  let det = max(abs(F[0].x * F[1].y - F[0].y * F[1].x), 0.3);
  //
  let cd0 = normalize(q.cv + 1e-4);
  let cd = select(cd0, normalize(cd0 + vec2f(-cd0.y, cd0.x) * (fract(q.seed * 13.1) - 0.5) * 0.6), U.k2.w > 0.5);
  var off = F * cn * R;
  let el = 0.2 + mix(1.0, 0.7, U.k2.w) * saturate((q.age - q.hold) / 2.0);
  off += cd * dot(off, cd) * el;
  let w = q.p + off;
  let c = (w - U.dom.xy) / U.dom.z;
  o.pos = vec4f(c.x, -c.y, 0.0, 1.0);
  o.uv = cn;
  //
  let k = inverseSqrt(det * (1.0 + el));
  let kk = k * U.k3.x / (U.k3.y * U.k3.y);
  o.m = vec4f(m.x * kk, m.y * kk, q.v * 0.1);
  return o;
}
@fragment fn fs(i: O) -> @location(0) vec4f {
  let r2 = min(dot(i.uv, i.uv), 1.0);
  let k = (1.0 - r2) * (1.0 - r2);
  //
  return vec4f(i.m.x, i.m.y, i.m.zw * i.m.x) * k;
}
//
@vertex fn va(@builtin(vertex_index) vx: u32) -> O {
  let vi = qv(vx); let ii = vx / 6u;
  var o: O;
  let q = P[ii * 4u];
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  if (q.mass <= 0.0) { return o; }
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let m = trMass(q, U.k1.y);
  let c = (q.p + cn * 9.0 - U.dom.xy) / U.dom.z;
  o.pos = vec4f(c.x, -c.y, 0.0, 1.0);
  o.uv = cn;
  o.m = vec4f((max(q.age - q.hold, 0.0) + q.mat.z * 1.5) * 0.25, 1.0, 0.0, (0.05 + m.x * 0.5) * U.k3.x);
  return o;
}
@fragment fn fa(i: O) -> @location(0) vec4f {
  let k = max(1.0 - dot(i.uv, i.uv), 0.0);
  return vec4f(i.m.xy, 0.0, 0.0) * (i.m.w * k * k);
}
`;

export const CARRY = 128;
const CARRY_SIM =
  COMMON +
  SHORE_LOOKUP +
  /* wgsl */ `
@group(1) @binding(0) var shoreT: texture_2d<f32>;

@group(0) @binding(2) var ageT: texture_2d<f32>;
@group(0) @binding(3) var flowT: texture_2d<f32>;
@group(0) @binding(4) var rep: sampler;
@group(0) @binding(5) var outT: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var clp: sampler;
` +
  FLOW +
  /* wgsl */ `
fn carryV(p: vec2f, t: f32, age: f32) -> vec2f {
  let f1 = flowAt(p, 60.0, vec2f(0.0, t * 0.004));
  let f3 = flowAt(p, 150.0, vec2f(0.71, 0.53));
  let young = 0.5 + 0.5 * exp(-age / 2.5);
  var v = (f1.xy * 0.8 + f3.xy * 0.8) * (0.25 + 1.3 * young) * U.k0.z;
  v += (f1.zw * 0.35 + f3.zw * 0.6) * (0.6 + 0.6 * young) * U.k0.w;
  let ac = dot(p, X) + 6.0 * f3.z;
  v.y += -0.25 * sin(ac * 6.2832 / 23.0 + 1.0);
  return toW(v) + crestPull(p, t) * 0.6;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${CARRY}.0;
  let p = U.dom.xy + (uv * 2.0 - 1.0) * U.dom.z;
  let t = U.clk.x + U.clk.y * U.clk.z;
  let a = textureSampleLevel(ageT, clp, uv, 0.0).xy + vec2f(0.5, 1.0) * 0.3;
  let age = clamp(a.x / a.y * 4.0, 0.0, 5.0);
  let span = (0.6 + age) * U.k2.z;
  var q = p; let n = select(8, 4, U.k3.x > 1.5); let h = span / f32(n);
  for (var i = 0; i < 8; i++) { if (i >= n) { break; } let b = (f32(i) + 0.5) * h; q -= carryV(q, t - b, max(age - b, 0.0)) * h; }
  var d = p - q;
  d = d / (1.0 + length(d) / 8.0);
  textureStore(outT, g.xy, vec4f(d, age, 1.0));
}
`;

export class Tracers {
  constructor(sea) {
    const dev = (this.dev = sea.dev),
      own = sea.own;
    this.sea = sea;
    const U = GPUTextureUsage;
    this.P = own(storageBuffer(dev, NP * STRIDE));
    this.ub = own(uniformBuffer(dev, 96));
    this.u = new Float32Array(24);
    this.map = own(
      dev.createTexture({
        label: 'fxTracers',
        size: [MAP, MAP],
        format: 'rgba16float',
        mipLevelCount: 11,
        usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT | U.COPY_SRC,
      }),
    );
    this.view = this.map.createView();
    this.map2 = own(
      dev.createTexture({
        label: 'fxTracerAge',
        size: [CARRY, CARRY],
        format: 'rgba16float',
        usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT,
      }),
    );
    this.carry = own(
      dev.createTexture({
        label: 'fxCarry',
        size: [CARRY, CARRY],
        format: 'rgba16float',
        usage: U.TEXTURE_BINDING | U.STORAGE_BINDING | U.COPY_SRC,
      }),
    );
    this.view2 = this.carry.createView();
    this.last = null;
  }
  bind(fxbuf, shoreView) {
    const sea = this.sea,
      dev = this.dev,
      own = sea.own,
      U = GPUTextureUsage;
    const flow = own(
      dev.createTexture({ size: [FLOW_N, FLOW_N], format: 'rgba16float', usage: U.TEXTURE_BINDING | U.COPY_DST }),
    );
    dev.queue.writeTexture({ texture: flow }, toHalf(buildFlow()), { bytesPerRow: FLOW_N * 8 }, [FLOW_N, FLOW_N]);
    const rep = dev.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    const l1 = sea.lay('uuw2s2s', GPUShaderStage.COMPUTE);
    const l2 = sea.lay('ur', GPUShaderStage.VERTEX);
    keep(
      dev,
      this,
      'simP',
      computePipeline(dev, null, { label: 'fxSim', code: SIM, bindGroupLayouts: [l1], later: true }),
    );
    const mod = dev.createShaderModule({ label: 'fxSplat', code: SPLAT });
    const add = { srcFactor: 'one', dstFactor: 'one' };
    const desc = {
      label: 'fxSplat',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [l2] }),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: {
        module: mod,
        entryPoint: 'fs',
        targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }],
      },
      primitive: { topology: 'triangle-list' },
    };
    keep(
      dev,
      this,
      'splatP',
      dev.createRenderPipelineAsync(desc).catch(() => dev.createRenderPipeline(desc)),
    );
    const desc2 = {
      ...desc,
      label: 'fxAge',
      vertex: { module: mod, entryPoint: 'va' },
      fragment: { ...desc.fragment, entryPoint: 'fa' },
    };
    keep(
      dev,
      this,
      'ageP',
      dev.createRenderPipelineAsync(desc2).catch(() => dev.createRenderPipeline(desc2)),
    );
    this.b1 = bindGroup(dev, l1, [fxbuf, this.ub, this.P, flow.createView(), rep, shoreView, sea.ctx.samplers.clamp]);
    this.b2 = bindGroup(dev, l2, [this.ub, this.P]);
    const C = GPUShaderStage.COMPUTE;
    const l3 = dev.createBindGroupLayout({
      entries: [
        { buffer: {} },
        { buffer: {} },
        { texture: {} },
        { texture: {} },
        { sampler: {} },
        { storageTexture: { format: 'rgba16float' } },
        { sampler: {} },
      ].map((e, binding) => ({ binding, visibility: C, ...e })),
    });
    keep(
      dev,
      this,
      'carryP',
      computePipeline(dev, null, { label: 'fxCarry', code: CARRY_SIM, bindGroupLayouts: [l3], later: true }),
    );
    this.b3 = bindGroup(dev, l3, [
      fxbuf,
      this.ub,
      this.map2.createView(),
      flow.createView(),
      rep,
      this.view2,
      sea.ctx.samplers.clamp,
    ]);
    this.target = this.map.createView({ baseMipLevel: 0, mipLevelCount: 1 });
    this.target2 = this.map2.createView();
    this.mip = sea.ctx.engine.mipGen.prepare('rgba16float');
  }
  step(enc, t, set, focus, K) {
    const D = (this.dom = this.domOver || DOMAINS[set]);
    if (!this.simP || !this.splatP || !this.ageP || !this.carryP) return;
    let dt = this.last === null ? -1 : t - this.last;
    const key = [
      set,
      D[0],
      D[2],
      K.fxSwell,
      K.fxBreak,
      K.trEmit,
      K.trHold,
      K.trBoil,
      K.trSwirl,
      K.trClump,
      K.trStrike,
      K.trRate,
      K.trLife,
      K.trAmbient,
      K.trGap,
      K.fxRepair,
      K.fxLean,
      K.fxTravel,
      K.fxSheets,
      K.fxSettle,
      this.supKey,
    ].join();
    const reset = dt < 0 || dt > 0.25 || key !== this.key;
    if (!reset && dt === 0) return;
    this.stepped = true;
    this.key = key;
    this.last = t;
    let t0 = t - dt,
      steps = 1;
    if (reset) {
      steps = 56;
      dt = 0.1;
      t0 = t - 5.6;
    } else if (dt > 0.04) {
      steps = Math.ceil(dt / 0.034);
      dt /= steps;
    }
    this.u.set([
      D[0],
      D[1],
      D[2],
      focus ? 1 : 0,
      t0,
      dt,
      steps,
      reset ? 1 : 0,
      K.trEmit,
      K.trHold,
      K.trBoil,
      K.trSwirl,
      K.trClump,
      K.trLife,
      K.trStrike,
      K.trRate,
      K.trAmbient,
      K.trGap,
      K.trCarry,
      (REPAIR[set] ?? 0) * (K.fxRepair ?? 1),
    ]);
    // lean: a third of the tracers, each a little wider and carrying the mass of three
    const div = (LEAN[set] ?? 0) * (K.fxLean ?? 1) > 0.5 ? 3 : 1,
      np = Math.floor(NP / div / 64) * 64;
    this.u.set([NP / np, div > 1 ? 1.3 : 1, 0, 0], 20);
    this.dev.queue.writeBuffer(this.ub, 0, this.u);
    const pass = enc.beginComputePass({ label: 'fxTracers' });
    pass.setPipeline(this.simP);
    pass.setBindGroup(0, this.b1);
    pass.dispatchWorkgroups(np / 64);
    // the join's tracers share these passes, so the maps are opened and mipped once
    const gs = this.guest && this.guest.sim(pass, this);
    pass.end();
    const rp = enc.beginRenderPass({
      label: 'fxSplat',
      colorAttachments: [{ view: this.target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    rp.setPipeline(this.splatP);
    rp.setBindGroup(0, this.b2);
    rp.draw(6 * np);
    if (gs) this.guest.splat(rp, false);
    rp.end();
    this.sea.ctx.engine.mipGen.generate(enc, this.map, 1);
    const ra = enc.beginRenderPass({
      label: 'fxAge',
      colorAttachments: [{ view: this.target2, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    ra.setPipeline(this.ageP);
    ra.setBindGroup(0, this.b2);
    ra.draw((6 * np) / 4);
    if (gs) this.guest.splat(ra, true);
    ra.end();
    const cp = enc.beginComputePass({ label: 'fxCarry' });
    cp.setPipeline(this.carryP);
    cp.setBindGroup(0, this.b3);
    cp.dispatchWorkgroups(CARRY / 8, CARRY / 8);
    cp.end();
  }
}
