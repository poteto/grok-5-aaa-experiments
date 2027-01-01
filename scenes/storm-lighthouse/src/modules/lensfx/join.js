import { api as __slBake } from './speed-load-bake.js';
import { packedAhead, tableOf, tableWGSL } from './table.js';

import { storageBuffer, uniformBuffer, bindGroup } from '../../engine/gpu.js';
import { HEAD } from '../parcel/surface.js';
import { PARCEL_LIGHT } from '../parcel/light.js';
import { SHORE_LOOKUP } from '../parcel/shore.js';
import * as D from './drive.js';
import { findSeams, seamSource } from './adapters.js';
import { FLOW_N, buildFlow, toHalf } from './flow.js';
import { CRESTS, VIEWS, DOMAINS } from './crests.js';
import { loadEdit } from './tail.js';
import { SWELL_WGSL, fxBind, LK } from './swell.js';
import { JU, jBind, JCOMMON, J_SURF, jSurface } from './joinshade.js';

export const J_LOOK = {
  fxLiquid: 1,
  jFoam: 1,
  jChurn: 1,
  jRoll: 1,
  jCrest: 1,
  jGain: 0.75,
  jFresh: 1.5,
  jLife: 5.5,
  jBoil: 1.1,
  jCarry: 0.6,
  jHeight: 1.15,
  jForm: 1.4,
  jChop: 1.0,
  jPre: 0.7,
  jCut: 0,
  jCrisp: 0,
  jRollGain: 1.0,
  jRollSize: 1.0,
  jSize: 1.2,
  jKeep: 0.0,
  jOwner: 1,
  jDebug: 0,
  jPlume: 0.7,
};
export const J_OFF = {
  fxLiquid: 'fx-liquid',
  jFoam: 'fx-liquid-foam',
  jChurn: 'fx-liquid-churn',
  jRoll: 'fx-liquid-roll',
  jCrest: 'fx-liquid-crest',
};

const { N, SIZE, CELL, T0, RATE, NF, LAYERS, GROUP, NP } = D;
const NN = N * N,
  MAXLIVE = 3072,
  KID = 16;

const TL = (O, all) =>
  tableWGSL(NN, all) +
  /* wgsl */ `
fn tlAt(f: i32, p: vec2f, l: i32) -> vec4f {
  let g = clamp((p - ${O}) / ${CELL}.0 - 0.5, vec2f(0.0), vec2f(${N}.0 - 1.001));
  let i = vec2i(g); let w = g - vec2f(i); let q = i.y * ${N} + i.x;
  return mix(mix(tlCell(f, q, l), tlCell(f, q + 1, l), w.x), mix(tlCell(f, q + ${N}, l), tlCell(f, q + ${N + 1}, l), w.x), w.y);
}
fn tl(p: vec2f, t: f32, l: i32) -> vec4f {
  let x = clamp((t - (${T0}.0)) * ${RATE}.0, 0.0, f32(tlN9()) - 1.001); let f = i32(x);
  return mix(tlAt(f, p, l), tlAt(f + 1, p, l), x - f32(f));
}
fn tlN(p: vec2f, t: f32, l: i32) -> vec4f { return tlAt(clamp(i32((t - (${T0}.0)) * ${RATE}.0 + 0.5), 0, tlN9() - 1), p, l); }
`;

const NOW =
  jBind(0, 0) +
  JCOMMON +
  /* wgsl */ `
@group(0) @binding(2) var outT: texture_storage_2d_array<rgba16float, write>;
` +
  TL('jU[8].xy', true) +
  /* wgsl */ `
fn hAt(i: i32, k: i32, f: i32, w: f32) -> f32 { let q = clamp(k, 0, ${N - 1}) * ${N} + clamp(i, 0, ${N - 1}); return mix(tlCell(f, q, 0).z, tlCell(f + 1, q, 0).z, w); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x); let k = i32(g.y); let q = k * ${N} + i;
  let t = jU[1].y;
  let x = clamp((t - (${T0}.0)) * ${RATE}.0, 0.0, f32(tlN9()) - 1.001); let f = i32(x); let w = x - f32(f);
  let A = mix(tlCell(f, q, 0), tlCell(f + 1, q, 0), w); let B = mix(tlCell(f, q, 1), tlCell(f + 1, q, 1), w);
  let C = mix(tlCell(f, q, 2), tlCell(f + 1, q, 2), w); let E = mix(tlCell(f, q, 3), tlCell(f + 1, q, 3), w);
  let hk = jU[1].x * jU[3].x;
  let s = vec2f(hAt(i + 1, k, f, w) - hAt(i - 1, k, f, w), hAt(i, k + 1, f, w) - hAt(i, k - 1, f, w)) / ${2 * CELL}.0;
  let vy = (tlCell(f + 1, q, 0).z - tlCell(f, q, 0).z) * ${RATE}.0;
  let g0 = (vec2f(g.xy) + 0.5) * ${CELL}.0; let p = jU[8].xy + g0;
  let e = min(min(g0.x, ${SIZE}.0 - g0.x), min(g0.y, ${SIZE}.0 - g0.y));
  let zone = smoothstep(0.0, 30.0, e) * (1.0 - smoothstep(jU[5].z, jU[5].w, length(p - jU[6].xy - jU[5].xy)));
  textureStore(outT, g.xy, 0, vec4f(jW(s) * hk, A.z * hk, A.w));
  textureStore(outT, g.xy, 1, B);
  textureStore(outT, g.xy, 2, vec4f(jW(C.xy), C.z, zone));
  textureStore(outT, g.xy, 3, vec4f(select(jW(A.xy), vec2f(E.w, 1.0), jU[8].w > 0.5), vy * hk, E.z));
}
`;

const SIMU = /* wgsl */ `
struct SU { clk: vec4f, dom: vec4f, k0: vec4f, k1: vec4f, org: vec4f };
struct JT { p: vec2f, v: vec2f, F: vec4f, d: vec2f, age: f32, live: f32 };
struct JB { a: vec4f, b: vec4f, c: vec4f };
fn jh(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn jr3(a: u32, b: u32) -> vec3f { let h = jh(a * 3u + jh(b)); let h2 = jh(h); let h3 = jh(h2); return vec3f(f32(h >> 8u), f32(h2 >> 8u), f32(h3 >> 8u)) / 16777216.0; }
`;

const SIM =
  SIMU +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> U: SU;
@group(0) @binding(2) var<storage, read> BI: array<JB>;
@group(0) @binding(3) var<storage, read_write> P: array<JT>;
@group(0) @binding(4) var flowT: texture_2d<f32>;
@group(0) @binding(5) var rep: sampler;
` +
  TL('U.org.xy', false) +
  /* wgsl */ `
fn turb(p: vec2f, t: f32, e: f32) -> vec2f {
  let f1 = textureSampleLevel(flowT, rep, p / 48.0 + vec2f(0.0, t * 0.01), 0.0);
  let f2 = textureSampleLevel(flowT, rep, p / 19.0 + vec2f(0.37 + t * 0.02, 0.11), 0.0);
  let f3 = textureSampleLevel(flowT, rep, p / 120.0 + vec2f(0.71, 0.53), 0.0);
  return ((f1.xy * 1.1 + f2.xy * 0.6 + f3.xy * 0.8) * (0.5 + 1.6 * e) + (f1.zw * 0.4 + f2.zw * 0.3 + f3.zw * 0.2) * (0.2 + 0.7 * e)) * U.k0.w;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x; if (id >= arrayLength(&P)) { return; }
  let B = BI[id / ${GROUP}u];
  let dt = U.clk.y; let steps = min(i32(U.clk.z), 128);
  let tEnd = U.clk.x + dt * f32(steps);
  var q = P[id];
  if (U.clk.w > 0.5) { q = JT(vec2f(0.0), vec2f(0.0), vec4f(1, 0, 0, 1), vec2f(0.0), 0.0, 0.0); }
  if (B.b.x > tEnd || B.b.z <= 0.0) { P[id] = q; return; }
  let r = jr3(id, 17u); let r2 = jr3(id, 29u);
  let kind = B.c.x;
  let front = kind > 0.5 && kind < 3.5;
  let sp = length(B.a.zw); let dir = select(vec2f(1, 0), B.a.zw / max(sp, 1e-3), sp > 0.05); let acr = vec2f(-dir.y, dir.x);
  let hold = B.b.y * (0.3 + 1.4 * r.z);
  if (q.live < 0.5) {
    let ang = r.x * 6.2832; let rr = sqrt(r.y) * B.b.w;
    let el = select(1.3, 1.8, front);
    q.p = B.a.xy + dir * cos(ang) * rr * select(1.0, 0.7, front) * select(1.0, 3.0, kind > 8.5) + acr * sin(ang) * rr * el;
    q.v = B.a.zw * (0.85 + 0.2 * r2.x);
    q.d = dir; q.age = 0.0; q.live = 1.0;
    let sz = 0.8 + 0.5 * r2.y; q.F = vec4f(sz, 0, 0, sz);
  }
  var F = mat2x2f(q.F.xy, q.F.zw);
  for (var s = 0; s < 128; s++) {
    if (s >= steps) { break; }
    let t = U.clk.x + f32(s) * dt;
    if (t < B.b.x) { continue; }
    let free = q.age - hold;
    var vt: vec2f; var rate: f32;
    if (free < 0.0) {
      let f = textureSampleLevel(flowT, rep, q.p / 12.0 + vec2f(t * 0.05, 0.0), 0.0);
      vt = B.a.zw * (0.85 + 0.2 * r2.x) + f.zw * 0.7; rate = 8.0;
      F = F * (1.0 + 0.35 * dt);
    } else {
      let A = tlN(q.p, t, 0);
      let e = saturate(A.w) * (0.5 + 0.5 * exp(-free / 2.5)) + 0.15;
      let t0 = turb(q.p, t, e);
      vt = A.xy + t0;
      rate = 2.2 + 1.5 * r2.z;
      if (U.k1.z > 0.5) { q.v = mix(q.v, vt, 1.0 - exp(-rate * dt)); q.p += q.v * dt; q.age += dt; continue; }
      let h = 2.0;
      let dvx = (tlN(q.p + vec2f(h, 0.0), t, 0).xy + turb(q.p + vec2f(h, 0.0), t, e) - vt) / h;
      let dvz = (tlN(q.p + vec2f(0.0, h), t, 0).xy + turb(q.p + vec2f(0.0, h), t, e) - vt) / h;
      let Gm = mat2x2f(clamp(dvx, vec2f(-1.5), vec2f(1.5)), clamp(dvz, vec2f(-1.5), vec2f(1.5)));
      F = F + (Gm * F) * dt;
      F = F * (1.0 + 0.06 * dt);
      var a0 = F[0]; var a1 = F[1];
      let l0 = length(a0); let l1 = length(a1);
      a0 *= clamp(l0, 0.6, 2.0) / max(l0, 1e-3); a1 *= clamp(l1, 0.6, 2.0) / max(l1, 1e-3);
      F = mat2x2f(a0, a1);
      let vs = length(q.v);
      if (vs > 0.5) { q.d = normalize(mix(q.d, q.v / vs, 1.0 - exp(-1.2 * dt)) + 1e-5); }
    }
    q.v = mix(q.v, vt, 1.0 - exp(-rate * dt));
    q.p += q.v * dt;
    q.age += dt;
  }
  q.F = vec4f(F[0], F[1]);
  P[id] = q;
}
`;

const SPLAT =
  SIMU +
  jBind(0, 3) +
  JCOMMON +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> U: SU;
@group(0) @binding(1) var<storage, read> BI: array<JB>;
@group(0) @binding(2) var<storage, read> P: array<JT>;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) m: vec4f };
fn qv(v: u32) -> u32 { return (0xD64u >> ((v % 6u) * 2u)) & 3u; }

fn jMass(q: JT, B: JB, id: u32) -> vec2f {
  let r = jr3(id, 41u);
  let m0 = B.b.z * (0.8 + 0.4 * r.x);
  if (B.c.x > 8.5) { return vec2f(m0 * U.k0.x, 0.0); }
  let free = max(q.age - B.b.y, 0.0);
  let born = smoothstep(0.0, 0.3, q.age);
  let life = U.k0.z * B.c.z * (0.6 + 0.8 * r.y);
  //
  let slow = 0.55 * exp(-free / (life * 0.35)) + 0.45 * exp(-free / (life * 1.6));
  return vec2f(m0 * born * slow * U.k0.x, m0 * born * exp(-free / 0.6) * U.k0.y);
}
@vertex fn vs(@builtin(vertex_index) vx: u32) -> O {
  let vi = qv(vx); let ii = vx / 6u;
  var o: O; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let q = P[ii]; if (q.live < 0.5) { return o; }
  let B = BI[ii / ${GROUP}u];
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let m = jMass(q, B, ii);
  let F = mat2x2f(q.F.xy, q.F.zw);
  let det = max(abs(F[0].x * F[1].y - F[0].y * F[1].x), 0.3);
  var off = F * cn * 2.0 * U.k1.x;
  let el = 0.2 + 0.9 * saturate((q.age - B.b.y) / 2.5);
  off += q.d * dot(off, q.d) * el;
  let w = jP(q.p + off);
  let c = (w - U.dom.xy) / U.dom.z;
  o.pos = vec4f(c.x, -c.y, 0.0, 1.0); o.uv = cn;
  let k = inverseSqrt(det * (1.0 + el)) * U.k1.y;
  o.m = vec4f(m.x * k, m.y * k, jW(q.v) * 0.1);
  return o;
}
@fragment fn fs(i: O) -> @location(0) vec4f {
  let r2 = min(dot(i.uv, i.uv), 1.0);
  let k = (1.0 - r2) * (1.0 - r2);
  return vec4f(i.m.x, i.m.y, i.m.zw * i.m.x) * k;
}
@vertex fn va(@builtin(vertex_index) vx: u32) -> O {
  let vi = qv(vx); let ii = vx / 6u;
  var o: O; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let id = ii * 4u; let q = P[id]; if (q.live < 0.5) { return o; }
  let B = BI[id / ${GROUP}u];
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let m = jMass(q, B, id);
  let c = (jP(q.p) + cn * 9.0 - U.dom.xy) / U.dom.z;
  o.pos = vec4f(c.x, -c.y, 0.0, 1.0); o.uv = cn;
  o.m = vec4f((max(q.age - B.b.y, 0.0) + select(0.0, 2.0, B.c.x > 8.5)) * 0.25, 1.0, 0.0, 0.05 + m.x * 0.5);
  return o;
}
@fragment fn fa(i: O) -> @location(0) vec4f { let k = max(1.0 - dot(i.uv, i.uv), 0.0); return vec4f(i.m.xy, 0.0, 0.0) * (i.m.w * k * k); }
`;

const ROLL =
  fxBind(2, 8) +
  jBind(2, 11) +
  JCOMMON +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> view: View;
@group(2) @binding(1) var rep: sampler;
@group(2) @binding(2) var clp: sampler;
@group(2) @binding(3) var A_: texture_2d_array<f32>;
@group(2) @binding(4) var B_: texture_2d_array<f32>;
@group(2) @binding(5) var dispT: texture_2d_array<f32>;
@group(2) @binding(6) var shoreT: texture_2d<f32>;
@group(2) @binding(7) var foamT: texture_2d<f32>;
@group(2) @binding(9) var<storage, read_write> outC: array<CL>;
@group(2) @binding(10) var<storage, read_write> args: array<atomic<u32>, 4>;
@group(2) @binding(12) var<storage, read> EV: array<vec4f>;
@group(2) @binding(13) var jT: texture_2d_array<f32>;
struct CL { p: vec4f, t: vec4f, n: vec4f, v: vec4f, c0: vec4f, c1: vec4f, x: vec4f, anc: vec4f };
` +
  HEAD +
  SHORE_LOOKUP +
  PARCEL_LIGHT +
  SWELL_WGSL +
  J_SURF +
  /* wgsl */ `
fn rr3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 177u)) >> vec3u(8u)) / 16777216.0; }
fn rollLight(p: vec3f, n: vec3f, V: vec3f, phi: f32, thin: f32, sh: f32) -> vec3f {
  let L = frame.keyDir.xyz;
  let sky = ambientDiffuse(vec3f(0, 1, 0));
  let skyN = ambientDiffuse(normalize(n + vec3f(0, 0.6, 0)));
  let up = saturate(n.y * 0.5 + 0.5);
  var c = mix(sky, skyN, 0.5) * (0.45 + 0.9 * up) * mix(0.25, 1.25, phi) * 1.4;
  let K = frame.keyColor.rgb * sh * INV_PI;
  let cs = dot(-V, L);
  let wrapd = saturate((dot(n, L) + 0.5) / 1.5);
  c += K * (0.10 + 0.35 * wrapd) * mix(0.35, 1.0, phi);
  c += K * max(phaseHG(cs, 0.6) - 0.08, 0.0) * 0.5 * thin;
  c *= vec3f(0.80, 0.82, 0.84);
  if (frame.ev8.x > 0.5) { c = mix(vec3f(luminance(c)) * vec3f(0.97, 1.0, 1.04), c, 0.35); }
  if (frame.flashPos.w > 0.0) { let f = flashLight(p); c += frame.flashColor.rgb * (0.18 * min(f.w, 4.0)) * INV_PI * saturate(dot(n, f.xyz) * 0.8 + 0.15) * phi; }
  return c;
}
fn surf(q: vec2f) -> vec3f {
  let a = cA(q);
  let d = a.xyz + bandD(q, 1, 1.5) * vec3f(0.3, 1.0, 0.3) * chopGain(q, a.y) * frame.ev12.z;
  return vec3f(q.x + d.x, d.y + jS(q, 0).z, q.y + d.z);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k6 = ${LK(6)}; let k7 = ${LK(7)};
  let n = u32(jU[7].y); if (g.x >= n) { return; }
  let id = u32(jU[7].x) + g.x;
  let e0 = EV[id * 3u]; let e1 = EV[id * 3u + 1u]; let e2 = EV[id * 3u + 2u];
  let t = jU[1].y; let age = t - e1.x; let L = e1.y;
  if (age < 0.0 || age > L) { return; }
  let s = age / L;
  let boil = e2.y > 0.5;
  let r1 = rr3(id, 1u); let r2 = rr3(id, 2u); let l0 = rr3(u32(e2.w * 4096.0), 3u);
  let cv = jW(e0.zw); let spd = length(cv);
  let dir = select(jU[0].zw, cv / max(spd, 1e-3), spd > 0.1); let acr = vec2f(-dir.y, dir.x);
  let base = jP(e0.xy + e0.zw * age);
  let reach = e1.w; let Tm = e1.z * jU[4].y * (0.7 + 0.6 * l0.x);
  let gainK = jU[4].x * jU[1].x * e2.x;
  let D3 = vec3f(dir.x, 0.0, dir.y); let X3 = vec3f(acr.x, 0.0, acr.y); let UP = vec3f(0, 1, 0);
  let qq = saturate(s / 0.8); let ee = 1.0 - (1.0 - qq) * (1.0 - qq);
  let far = 0.4 + 0.7 * r2.x;
  let run = min(1.2 * L, reach * 0.6);
  let u = select(mix(-0.15, far, 0.3 + 0.7 * (1.0 - (1.0 - l0.z * 0.5 - r1.y * 0.5) * (1.0 - l0.z * 0.5 - r1.y * 0.5))) * reach, (r2.x - 0.3) * reach * 0.6, boil) + run * (s - 0.5);
  let gq = surf(base + dir * u);
  let toC = view.cam.xyz - gq; let dist = length(toC); let V = toC / dist;
  if (dist > 600.0) { return; }
  let cc0 = frame.viewProjNJ * vec4f(gq, 1.0);
  if (cc0.w < 1.0 || abs(cc0.x) > cc0.w + 25.0 || abs(cc0.y) > cc0.w + 25.0) { return; }
  let Bn = cB(base + dir * u).xy + jS(base + dir * u, 0).xy;
  let nS = normalize(vec3f(-Bn.x, 1.0, -Bn.y));
  let grow = smoothstep(0.0, 0.18, s) * (1.0 - smoothstep(0.65, 1.0, s));
  let lay = 0.15 + 0.85 * sqrt(r2.y);
  let T = Tm * (0.6 + 0.4 * sin(3.14159 * s)) + 0.15;
  let hop = sin(3.14159 * saturate(s / select(0.35, 0.6, boil))) * (0.2 + r2.z * r2.z) * Tm * select(0.2, 0.6, boil);
  let R = (0.6 + 0.6 * pow(r1.x, 1.5)) * (0.6 + 0.3 * Tm) * grow;
  let tau0 = 1.4 * gainK * grow;
  if (tau0 < 0.02 || R < 0.03) { return; }
  let shd = mix(0.35, 1.0, seaKey(gq + vec3f(0, 2, 0))) * view.k[11].x * view.t3.w;
  let gain = view.t1.x * k6.z * frame.ev3.z;
  let ctr = gq + normalize(nS + UP) * (T * (0.15 + 0.8 * lay)) + UP * hop + X3 * (r1.y - 0.5) * 2.0 * s;
  let tng = normalize(D3 + UP * dot(Bn, dir));
  let du = run / L;
  let vel = D3 * (spd + du) + UP * (dot(Bn, dir) * du);
  let nB = normalize(nS + D3 * select(0.9 * smoothstep(0.2, 1.0, s) - 0.4 * (1.0 - smoothstep(0.0, 0.3, s)), 0.3, boil));
  let lo = r2 - 0.5;
  let nL = normalize(tng * lo.x * 2.0 + nS * (lo.y * 2.0 + 0.3) + X3 * (r1.y - 0.5) * 2.0);
  let n0 = nB * 0.9 + nL * 0.55;
  let ab0 = T * (1.0 - lay) + max(-lo.y, 0.0) + (l0.y - 0.5) * 0.33;
  let aT = max(ab0 - R * 0.75, 0.0); let aB = max(ab0 + R * 1.2, 0.0) + 0.3;
  let fT = 1.0 / (1.0 + 0.75 * 2.6 * aT * k7.x); let fB = 1.0 / (1.0 + 0.75 * 2.6 * aB * k7.x);
  let tint = vec3f(0.86, 0.92, 0.96);
  var o: CL;
  o.anc = vec4f(gq, f32((id * 7u) % 65536u) + select(0.0, 65536.0, fxRp() > 0.5 && fxT[4].z < 0.5) + select(0.0, 131072.0, fxLn()));
  o.p = vec4f(ctr, R); o.t = vec4f(tng, tau0); o.n = vec4f(nS, s); o.v = vec4f(vel, r1.z * 6.28 - age * (0.5 + 0.6 * r1.x));
  o.c0 = vec4f(foamKnee(rollLight(ctr, normalize(n0 + nS * 0.6), V, fT, saturate(1.0 - aT) * 0.7, shd) * mix(tint, vec3f(1.0), fT) * gain, dist), gq.y);
  o.c1 = vec4f(foamKnee(rollLight(ctr, normalize(n0 - nS * 0.6 + tng * 0.3), V, fB, saturate(1.0 - aB) * 0.5, shd) * mix(tint, vec3f(1.0), fB) * gain, dist), r1.z * 6.28);
  o.x = vec4f(X3, 0.0);
  let j = atomicAdd(&args[1], ${KID}u) / ${KID}u;
  if (j < arrayLength(&outC)) { outC[j] = o; }
}
`;

export function fitCrests(src) {
  const list = CRESTS.filter((c) => c.view === (src.shot || 'cove') && !c.ride);
  if ((src.shot || 'cove') !== 'cove') return list;
  const fit = {
    shift: 15,
    delay: 1.5,
    span: 0.9,
    lead: -0.8,
    leadShift: 12,
    leadH: 0.9,
    ...(src.fit || {}),
    ...(globalThis.LENS_FIT || {}),
  };
  list.forEach((c, i) => {
    c.orig ||= { at: [...c.at], t: c.t, span: c.span, len: c.len, s0: c.s0, H: c.H };
    Object.assign(c, c.orig, { at: [...c.orig.at] });
    const a = (c.dir * Math.PI) / 180,
      d = [Math.cos(a), Math.sin(a)];
    if (i === 0) {
      c.t -= fit.lead;
      c.H *= fit.leadH;
      c.at = [c.at[0] - d[1] * fit.leadShift, c.at[1] + d[0] * fit.leadShift];
      return;
    }
    c.at = [c.at[0] - d[1] * fit.shift, c.at[1] + d[0] * fit.shift];
    c.t += fit.delay;
    c.span *= fit.span;
  });
  for (const c of list) c.fitted = { at: [...c.at], t: c.t, span: c.span, len: c.len, s0: c.s0, H: c.H };
  return list;
}

const placeCrests = (list, on) => {
  for (const c of list) if (c.fitted) Object.assign(c, on ? c.fitted : c.orig);
};

export class Join {
  constructor(sea) {
    const dev = (this.dev = sea.dev),
      own = sea.own,
      U = GPUTextureUsage;
    this.sea = sea;
    this.buf = own(uniformBuffer(dev, JU * 16));
    this.u = new Float32Array(JU * 4);
    this.tex = own(
      dev.createTexture({
        label: 'fxJoin',
        size: [N, N, 4],
        format: 'rgba16float',
        usage: U.TEXTURE_BINDING | U.STORAGE_BINDING,
      }),
    );
    this.view = this.tex.createView({ dimension: '2d-array' });
    this.draw = [this.buf, this.view];
    this.on = 0;
    this.strikes = [];
  }
  async __slAhead(ctx, __pick, __take) {
    const S = ctx.services;
    await loadEdit();
    const st = S.station;
    let H = st?.collision?.height || st?.ground?.at || S.world?.height || S.stack?.groundHeight || (() => -20);
    const seaG = S.stack?.groundHeight,
      oldG = st?.ground?.at;
    if (typeof seaG === 'function' && typeof oldG === 'function') {
      let moved = 0;
      for (let z = -100; z <= 60; z += 5)
        for (let x = -110; x <= 120; x += 5) if (Math.abs(seaG(x, z) - oldG.call(st.ground, x, z)) > 2) moved++;
      if (moved > 20) H = (x, z) => seaG(x, z);
    }
    this.ground = H;
    for (const [name, api, guest] of findSeams(S)) {
      if (!__pick(api)) continue;
      try {
        const src = seamSource(api, name, guest);
        if (!src) continue;
        const K = {
          src,
          saved: {},
          owned: false,
          bedAt: (x, z) => {
            const w = src.FR.toW(x, z);
            return H(w[0], w[1]);
          },
        };
        for (const k in src.ownerSet) if (src.owner && k in src.owner) K.saved[k] = src.owner[k];
        __take(globalThis.LENS_DRIVE || {}, K);
      } catch (__e) {
        __take(null, null, __e);
      }
    }
  }
  async load(ctx) {
    const S = ctx.services;
    await loadEdit();
    const st = S.station;
    let H = st?.collision?.height || st?.ground?.at || S.world?.height || S.stack?.groundHeight || (() => -20);
    const seaG = S.stack?.groundHeight,
      oldG = st?.ground?.at;
    if (typeof seaG === 'function' && typeof oldG === 'function') {
      let moved = 0;
      for (let z = -100; z <= 60; z += 5)
        for (let x = -110; x <= 120; x += 5) if (Math.abs(seaG(x, z) - oldG.call(st.ground, x, z)) > 2) moved++;
      if (moved > 20) H = (x, z) => seaG(x, z);
    }
    this.ground = H;
    for (const [name, api, guest] of findSeams(S)) {
      try {
        const src = seamSource(api, name, guest);
        if (!src) continue;
        const K = {
          src,
          saved: {},
          owned: false,
          bedAt: (x, z) => {
            const w = src.FR.toW(x, z);
            return H(w[0], w[1]);
          },
        };
        for (const k in src.ownerSet) if (src.owner && k in src.owner) K.saved[k] = src.owner[k];
        if (!__slBake.defer(this, globalThis.LENS_DRIVE || {}, K)) this.bake(globalThis.LENS_DRIVE || {}, K);
        this.strikes.push(K);
      } catch (e) {
        console.warn('lens-fx: liquid not readable', name, e);
      }
    }
    await __slBake.finish(this);
    if (!this.strikes.length) return false;
    this.strikes.sort((p, q) => String(p.src.shot).localeCompare(String(q.src.shot)));
    this.use(this.strikes[0]);
    await this.build();
    return true;
  }
  use(K) {
    this.cur = K;
    this.src = K.src;
    this.D = K.D;
    this.dom = K.dom;
    this.bedAt = K.bedAt;
    this.saved = K.saved;
    if (this.tlb) this.upload();
  }
  bake(opt, K = this.cur) {
    const src = K.src,
      FR = src.FR,
      shot = src.shot || 'cove';
    const list = (K.list = fitCrests(src));
    const sim0 = src.sim0 ?? 13.4;
    src.breakers = list.map((c) => {
      const a = (c.dir * Math.PI) / 180,
        d = [Math.cos(a), Math.sin(a)],
        p = FR.toL(...c.at);
      return {
        x: p[0],
        z: p[1],
        dx: d[0] * FR.f[0] + d[1] * FR.f[1],
        dz: d[0] * FR.a[0] + d[1] * FR.a[1],
        c: c.c,
        t: c.t - sim0,
        H: c.H,
        span: c.span,
      };
    });
    const cam = VIEWS[shot];
    src.view = FR.toL((cam.p0[0] + cam.p1[0]) / 2, (cam.p0[2] + cam.p1[2]) / 2);
    const t = performance.now();
    if (src.layerOnly) {
      K.D = {
        births: new Float32Array(D.GROUPS * 12),
        clumps: new Float32Array(12),
        nClumps: 0,
        O: {},
        info: { team: src.team, origin: [-150, -90], hit: [0, 0], tHit: 0, top: 0, layerOnly: true },
      };
      K.half = { byteLength: NF * NN * LAYERS * 8 };
    } else K.D = __slBake.build(src, K.bedAt, opt) || D.buildDrive(src, K.bedAt, opt);
    K.D.info.ms = Math.round(performance.now() - t);
    K.D.info.shot = shot;
    if (!src.layerOnly) K.half = __slBake.half() || toHalf(K.D.out);
    K.np = NP;
    if (src.thin > 1) {
      K.np = Math.floor(NP / src.thin / 64) * 64;
      const B = K.D.births,
        g = NP / K.np;
      for (let i = 0; i < K.np / GROUP; i++) {
        B[i * 12 + 6] *= g * 0.62;
        B[i * 12 + 7] *= 1.2;
      }
    }
    if (src.outerRoll < 1) {
      const C = K.D.clumps,
        out = [];
      for (let i = 0; i < K.D.nClumps; i++) {
        const o = i * 12,
          far = -C[o + 1],
          crest = C[o + 9] < 0.5 && Math.abs(C[o + 3]) < 0.01;
        if (crest && far > 45 && ((i >> 3) % 4) / 4 >= src.outerRoll) continue;
        for (let j = 0; j < 12; j++) out.push(C[o + j]);
      }
      K.D.clumps = Float32Array.from(out.length ? out : new Float32Array(12));
      K.D.nClumps = out.length / 12;
      K.D.info.clumps = K.D.nClumps;
    }
    K.D.out = null;
    K.np0 = K.np;
    if (K.D.tailB) {
      const g0 = K.np / GROUP,
        nt = Math.floor(((K.D.tailB.length / 12) * (K.np / NP)) / 8) * 8,
        g = NP / K.np;
      if (nt > 0) {
        const B = new Float32Array(Math.max(K.D.births.length, (g0 + nt) * 12));
        B.set(K.D.births);
        B.set(K.D.tailB.subarray(0, nt * 12), g0 * 12);
        if (K.np < NP)
          for (let i = g0; i < g0 + nt; i++) {
            B[i * 12 + 6] *= g * 0.62;
            B[i * 12 + 7] *= 1.2;
          }
        K.D.births = B;
        K.np += nt * GROUP;
      }
      K.D.tailB = null;
    }
    placeCrests(list, K === this.cur && this.on > 0);
    const vl = Math.hypot(...src.view) || 1,
      c = FR.toW((src.view[0] / vl) * 55 - 8, (src.view[1] / vl) * 55);
    K.dom = src.dom === null ? DOMAINS[shot] : src.dom || [Math.round(c[0]), Math.round(c[1]), 125];
    if (K === this.cur) this.use(K);
  }
  touch(K) {
    packedAhead.delete(K.half);
  }
  upload() {
    const q = this.dev.queue,
      K = this.cur;
    this.last = null;
    if (K.src.layerOnly && this.strikes.some((S) => !S.src.layerOnly)) return;
    if (!this.res) {
      q.writeBuffer(this.tlb, 0, K.half);
      q.writeBuffer(this.bi, 0, K.D.births);
      q.writeBuffer(this.ev, 0, K.D.clumps);
      return;
    }
    const G = this.resident(K);
    if (G.half !== K.half) this.fill(K, G);
    Object.assign(this, { tlb: G.tlb, bi: G.bi, ev: G.ev, b0: G.b0, b1: G.b1, b2: G.b2, b3: G.b3 });
  }
  fill(K, G) {
    const q = this.dev.queue;
    q.writeBuffer(G.tlb, 0, G.next || tableOf(K.half, NN));
    G.next = null;
    q.writeBuffer(G.bi, 0, K.D.births);
    q.writeBuffer(G.ev, 0, K.D.clumps);
    G.half = K.half = { byteLength: K.half.byteLength };
  }
  resident(K) {
    if (K.gpu && K.gpu.half === K.half) return K.gpu;
    const next = tableOf(K.half, NN);
    if (K.gpu && K.gpu.tlb.size >= next.byteLength && K.gpu.bi.size >= K.D.births.byteLength) {
      K.gpu.next = next;
      return K.gpu;
    }
    const dev = this.dev,
      own = this.sea.own,
      f = this.sea.fx,
      R = this.res;
    const G = (K.gpu = {
      next,
      tlb: own(storageBuffer(dev, next.byteLength)),
      bi: own(storageBuffer(dev, K.D.births.byteLength)),
      ev: own(storageBuffer(dev, D.MAXR * 48)),
    });
    this.fill(K, G);
    G.b0 = bindGroup(dev, R.l0, [this.buf, G.tlb, this.view]);
    G.b1 = bindGroup(dev, R.l1, [this.sub, G.tlb, G.bi, this.P, R.flow, R.rep]);
    G.b2 = bindGroup(dev, R.l2, [this.sub, G.bi, this.P, this.buf]);
    G.b3 = bindGroup(dev, R.l3, [...this.sea.emitRes.slice(0, 8), f.buf, f.rl.C, f.rl.args, this.buf, G.ev, this.view]);
    return G;
  }
  warm() {
    const dev = this.dev,
      tr = this.sea.fx.tr,
      eng = this.sea.ctx.engine;
    const K = this.strikes.find((S) => S.gpu);
    if (!K || !tr?.target) return;
    const G = K.gpu,
      enc = dev.createCommandEncoder({ label: 'fxJoinWarm' });
    dev.queue.writeBuffer(this.sub, 0, new Float32Array(20));
    const cp = enc.beginComputePass();
    cp.setPipeline(this.nowP);
    cp.setBindGroup(0, G.b0);
    cp.dispatchWorkgroups(1, 1);
    cp.setPipeline(this.simP);
    cp.setBindGroup(0, G.b1);
    cp.dispatchWorkgroups(1);
    if (eng.globalBG && eng.emptyBG) {
      cp.setPipeline(this.rollP);
      cp.setBindGroup(0, eng.globalBG);
      cp.setBindGroup(1, eng.emptyBG);
      cp.setBindGroup(2, G.b3);
      cp.dispatchWorkgroups(1);
    }
    cp.end();
    for (const [v, p] of [
      [tr.target, this.splatP],
      [tr.target2, this.ageP],
    ]) {
      const rp = enc.beginRenderPass({
        colorAttachments: [{ view: v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      rp.setPipeline(p);
      rp.setBindGroup(0, G.b2);
      rp.draw(6);
      rp.end();
    }
    dev.queue.submit([enc.finish()]);
  }
  async build() {
    const dev = this.dev,
      sea = this.sea,
      own = sea.own,
      f = sea.fx,
      C = GPUShaderStage.COMPUTE,
      U = GPUTextureUsage;
    this.P = own(storageBuffer(dev, Math.max(NP, ...this.strikes.map((S) => S.np)) * 48));
    this.sub = own(uniformBuffer(dev, 80));
    this.su = new Float32Array(20);
    this.last = null;
    const flow = own(
      dev.createTexture({ size: [FLOW_N, FLOW_N], format: 'rgba16float', usage: U.TEXTURE_BINDING | U.COPY_DST }),
    );
    dev.queue.writeTexture({ texture: flow }, toHalf(buildFlow(21)), { bytesPerRow: FLOW_N * 8 }, [FLOW_N, FLOW_N]);
    const rep = dev.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    const mk = (label, code, lay, extra = []) =>
      dev.createComputePipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [...extra, lay] }),
        compute: {
          module: extra.length ? sea.ctx.shader(code, label) : dev.createShaderModule({ label, code }),
          entryPoint: 'main',
        },
      });
    const l0 = sea.lay('urA', C),
      l1 = sea.lay('urrw2s', C),
      l2 = sea.lay('urru', GPUShaderStage.VERTEX),
      l3 = sea.lay('ussaaa22uwwura', C);
    const mod = dev.createShaderModule({ label: 'fxJoinSplat', code: SPLAT });
    const add = { srcFactor: 'one', dstFactor: 'one' };
    const desc = {
      label: 'fxJoinSplat',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [l2] }),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: {
        module: mod,
        entryPoint: 'fs',
        targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }],
      },
      primitive: { topology: 'triangle-list' },
    };
    [this.nowP, this.simP, this.rollP, this.splatP, this.ageP] = await Promise.all([
      mk('fxJoinNow', NOW, l0),
      mk('fxJoinSim', SIM, l1),
      mk('fxJoinRoll', ROLL, l3, [sea.ctx.globalLayout, sea.ctx.emptyLayout]),
      dev.createRenderPipelineAsync(desc),
      dev.createRenderPipelineAsync({
        ...desc,
        vertex: { module: mod, entryPoint: 'va' },
        fragment: { ...desc.fragment, entryPoint: 'fa' },
      }),
    ]);
    this.res = { l0, l1, l2, l3, flow: flow.createView(), rep };
    for (const S of this.strikes) if (!S.src.layerOnly) this.resident(S);
    this.upload();
    try {
      this.warm();
    } catch (e) {
      console.warn('lens-fx: join warm-up skipped', e);
    }
    this.ready = true;
    for (const S of this.strikes) S.src.dropFrames?.();
  }
  frame(fr, t, K, live) {
    if (!this.ready) return null;
    const eng = this.sea.ctx.engine;
    const J = { ...J_LOOK };
    for (const k in J) if (this.sea.look[k] !== undefined) J[k] = this.sea.look[k];
    for (const [k, n] of Object.entries(J_OFF)) if (eng.off?.has(n) || eng.off?.has('fx')) J[k] = 0;
    let pick = this.cur,
      ck = null,
      w = 0;
    if (live && J.fxLiquid > 0)
      for (const S of this.strikes) {
        if (S.src.off(eng, fr)) continue;
        const c = S.src.clock(fr, t),
          v = (c.w || 0) * Math.min(1, J.fxLiquid);
        if (v > w) {
          w = v;
          pick = S;
          ck = c;
        }
      }
    if (live) {
      if (pick !== this.cur || w > 0 !== this.on > 0)
        for (const S of this.strikes) placeCrests(S.list, S === pick && w > 0);
      if (pick !== this.cur) this.use(pick);
      for (const S of this.strikes) {
        const own = S === pick && w > 0 && J.jOwner > 0;
        if (own !== S.owned) {
          S.owned = own;
          for (const k in S.saved) S.src.owner[k] = own ? S.src.ownerSet[k] : S.saved[k];
        }
      }
      this.on = w;
      this.t = ck ? ck.t : 0;
    }
    const src = this.src,
      tt = ck ? ck.t : 0;
    for (const [k, v] of Object.entries(src.look || {})) if (J[k] === J_LOOK[k]) J[k] = v;
    if (live) this.J = J;
    const I = this.D.info,
      FR = src.FR;
    let first = 0,
      count = 0;
    if (w > 0 && J.jRoll > 0 && K.fxVolume > 0) {
      const RC = this.D.clumps,
        n = this.D.nClumps;
      const find = (x) => {
        let lo = 0,
          hi = n;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (RC[m * 12 + 4] < x) lo = m + 1;
          else hi = m;
        }
        return lo;
      };
      first = find(tt - 2.1);
      count = Math.min(MAXLIVE, find(tt) - first);
    }
    if (live) this.count = count;
    const Z = src.zone || [-25, 15, 70, 130];
    this.u.set([
      FR.at[0],
      FR.at[1],
      FR.f[0],
      FR.f[1],
      w,
      tt,
      J.jFoam,
      J.jCrest,
      J.jCarry,
      J.jForm,
      J.jChop,
      0,
      J.jHeight * J.jChurn,
      J.jKeep,
      J.jPlume,
      J.jDebug,
      J.jRollGain * J.jRoll,
      J.jRollSize,
      J.jGain,
      J.jPre,
      Z[0],
      Z[1],
      Z[2],
      Z[3],
      I.hit[0],
      I.hit[1],
      I.tHit,
      I.top,
      first,
      count,
      J.jCrisp,
      0,
      I.origin[0],
      I.origin[1],
      0,
      0,
    ]);
    const G = this.D.O || {},
      on = w > 0 && (G.gather > 0 || G.calm > 0),
      gk = on ? D.sm(G.lateAt, G.lateAt + G.lateIn, tt) : 0;
    if (on) {
      const c = D.sm(G.lateAt - 0.4, G.lateAt + G.lateIn - 0.4, tt) * Math.min(1, G.calm);
      this.u[34] = gk * Math.min(1, G.gather);
      this.u[8] *= 1 - c;
      this.u[10] *= 1 - c;
      this.u[9] *= 1 - 0.5 * c;
    }
    if (G.gather > 0) this.u[35] = 1;
    if (live) this.rest = !!src.rest && on && gk >= 1 && G.calm >= 1 && G.gather >= 1;
    if (src.layerOnly) this.u[4] = 0;
    this.dev.queue.writeBuffer(this.buf, 0, this.u);
    if (!(w > 0)) return null;
    if (gk > 0 && src.settle) for (const k in src.settle) K[k] *= 1 + (src.settle[k] - 1) * gk;
    if (src.ownClear || src.layerOnly) {
      const none = [];
      none.replaces = () => false;
      return none;
    }
    const b = [src.box[0], src.box[1], Math.min(src.box[2], I.hit[0] + 30), Math.min(src.box[3], I.hit[1] + 30)],
      c = FR.toW((b[0] + b[2]) / 2, (b[1] + b[3]) / 2),
      ang = Math.atan2(FR.f[1], FR.f[0]);
    const g = FR.toW(I.hit[0] - 10, I.hit[1]);
    const out = [
      {
        x: c[0],
        z: c[1],
        hx: (b[2] - b[0]) / 2,
        hz: (b[3] - b[1]) / 2,
        angle: ang,
        feather: 32,
        w,
        crest: 1,
        foam: J.jCut,
      },
      { x: g[0], z: g[1], hx: 30, hz: 30, angle: ang, feather: 30, w, crest: 1, foam: J.jCut },
    ];
    out.replaces = (p) => p.shot === src.shot && 'fxJoin' in src.ownerSet;
    return out;
  }
  step(enc, tr) {
    if (!(this.on > 0) || !this.ready || this.src.layerOnly) return;
    const cp = enc.beginComputePass({ label: 'fxJoin' });
    const foam = this.sim(cp, tr);
    cp.end();
    if (!foam) return;
    const rp = enc.beginRenderPass({
      label: 'fxJoinSplat',
      colorAttachments: [{ view: tr.target, loadOp: 'load', storeOp: 'store' }],
    });
    this.splat(rp, false);
    rp.end();
    this.sea.ctx.engine.mipGen.generate(enc, tr.map, 1);
    const ra = enc.beginRenderPass({
      label: 'fxJoinAge',
      colorAttachments: [{ view: tr.target2, loadOp: 'load', storeOp: 'store' }],
    });
    this.splat(ra, true);
    ra.end();
  }
  splat(rp, age) {
    rp.setPipeline(age ? this.ageP : this.splatP);
    rp.setBindGroup(0, this.b2);
    rp.draw(6 * (age ? this.cur.np / 4 : this.cur.np));
  }
  sim(cp, tr) {
    if (!(this.on > 0) || !this.ready || this.src.layerOnly) return false;
    const J = this.J,
      t = this.t;
    this.nowT = t;
    cp.setPipeline(this.nowP);
    cp.setBindGroup(0, this.b0);
    cp.dispatchWorkgroups(N / 8, N / 8);
    const foam = J.jFoam > 0 && tr.target;
    if (foam) {
      let dt = this.last === null ? -1 : t - this.last;
      const key = [J.jBoil].join();
      const reset = dt < 0 || dt > 0.25 || key !== this.key;
      this.key = key;
      this.last = t;
      let t0 = t - dt,
        steps = 1;
      if (reset) {
        t0 = T0;
        steps = Math.max(1, Math.min(120, Math.ceil((t - T0) / 0.08)));
        dt = Math.max((t - T0) / steps, 1e-4);
      } else if (dt > 0.04) {
        steps = Math.ceil(dt / 0.034);
        dt /= steps;
      }
      const Dm = tr.dom;
      this.su.set([
        t0,
        dt,
        steps,
        reset ? 1 : 0,
        Dm[0],
        Dm[1],
        Dm[2],
        0,
        J.jGain,
        J.jFresh,
        J.jLife,
        J.jBoil,
        J.jSize,
        this.on * Math.min(1, J.jFoam),
        this.rest && !reset ? 1 : 0,
        0,
        this.D.info.origin[0],
        this.D.info.origin[1],
        0,
        0,
      ]);
      this.dev.queue.writeBuffer(this.sub, 0, this.su);
      if (dt > 0) {
        cp.setPipeline(this.simP);
        cp.setBindGroup(0, this.b1);
        cp.dispatchWorkgroups(this.cur.np / 64);
      }
    }
    return !!foam;
  }
  roll(cp) {
    if (this.on > 0 && this.count > 0) {
      cp.setPipeline(this.rollP);
      cp.setBindGroup(2, this.b3);
      cp.dispatchWorkgroups(Math.ceil(this.count / 64));
    }
  }
}
export { jSurface, MAXLIVE };
