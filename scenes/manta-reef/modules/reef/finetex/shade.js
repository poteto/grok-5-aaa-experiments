import { FTCFG } from './config.js';
import { FINE } from './layers.js';
import { TABLE, PIGS } from '../cover-pigment.js';
import { SPAN, RIM, MAP_COUNT } from './macro.js';
import { REL_SLOPE, REL_HEIGHT } from './relief.js';
import { NR, NS, S0, S1, RMAX } from './seen.js';
import { FT_CARRY } from './carry.js';

function families() {
  let W = 0,
    cu = 0,
    cv = 0;
  for (const t of TABLE) {
    W += t[1];
    cu += t[1] * t[2][0];
    cv += t[1] * t[2][1];
  }
  cu /= W;
  cv /= W;
  const F = {};
  for (const [n, , b] of TABLE)
    F[n] = [cu + (b[0] - cu) * PIGS.spread + PIGS.du, cv + (b[1] - cv) * PIGS.spread + PIGS.dv];
  const all = Object.values(F);
  return {
    F,
    c: [cu + PIGS.du, cv + PIGS.dv],
    lo: [0, 1].map((k) => Math.min(...all.map((f) => f[k]))),
    hi: [0, 1].map((k) => Math.max(...all.map((f) => f[k]))),
  };
}
const v2 = (a) => `vec2f(${a[0].toFixed(3)}, ${a[1].toFixed(3)})`;

export const ftLayout = () => {
  const F = GPUShaderStage.FRAGMENT,
    VF = F | GPUShaderStage.VERTEX;
  return [
    { binding: 4, visibility: F, texture: { viewDimension: '2d-array' } },
    { binding: 5, visibility: F, texture: { viewDimension: '2d-array' } },
    { binding: 6, visibility: VF, buffer: { type: 'uniform' } },
    { binding: 7, visibility: VF, texture: { viewDimension: '2d-array' } },
    { binding: 8, visibility: VF, buffer: { type: 'read-only-storage' } },
    { binding: 9, visibility: VF, texture: { viewDimension: '3d' } },
  ];
};

export const STATE = 10 + 64 + NR * NS + 6;

const MID_WGSL = `
//
//
//
//
//
//
//
//
//
//
//
//
//
//
struct FtS { a: vec4f, b: vec4f, k: vec4f, k2: vec4f, k3: vec4f, k4: vec4f, k5: vec4f, k6: vec4f, k7: vec4f, k8: vec4f, l: array<vec4f, 32>, m: array<vec4f, 32>, r: array<vec4f, ${NR * NS}>, q: vec4f, q2: vec4f, q3: vec4f, w0: vec4f, w1: vec4f, w2: vec4f };
@group(2) @binding(6) var<uniform> ftS: FtS;
@group(2) @binding(7) var ftMid: texture_2d_array<f32>;
@group(2) @binding(9) var ftVol: texture_3d<f32>;
struct FtC { o: vec4f, t: vec4f, b: vec4f, a: vec4f, y: vec4f, s0: vec4f, s1: vec4f, tone: vec4f, f: vec4f, g: vec4f };
@group(2) @binding(8) var<storage, read> ftC: array<FtC>;

fn ftSector(c: FtC, i: i32) -> f32 { let q = i & 7; return select(c.s1[q & 3], c.s0[q & 3], q < 4); }
//
//
fn ftPlace(ci: u32, p: vec3f, limb: bool, youth: f32) -> vec4f {
  let c = ftC[min(ci, arrayLength(&ftC) - 1u)];
  if (c.o.w <= 0.0) { return vec4f(0.0, 0.0, 0.0, -1000.0); }
  let d = p - c.o.xyz; let l = max(length(d), 1e-4);
  let x = dot(d, c.t.xyz); let y = dot(d, c.a.xyz); let z = dot(d, c.b.xyz);
  if (c.a.w < 1.5) {
    //
    let own = select(0.0, (saturate((youth - c.y.x) * c.y.y) - 0.5) * c.y.z * ftS.k6.z, limb);
    return vec4f(vec3f(x, y, z) * c.s0.w + c.s0.xyz, l * c.s1.y + c.s1.z + own);
  }
  var q = vec2f(x, z) * (c.o.w / max(l + y, l * 0.3));
  let an = (atan2(q.y, q.x) * 0.15915494 + 1.0) * 8.0 - 0.5; let ai = floor(an);
  q *= mix(ftSector(c, i32(ai)), ftSector(c, i32(ai) + 1), an - ai);
  let r = length(q);
  //
  let e = mix(r, max(r, 1.0 - (1.0 - youth) * 0.9), select(c.y.z, 0.0, limb) * smoothstep(0.3, 0.8, youth));
  return vec4f(q * (min(e, 1.1) / max(r, 1e-4)) * ${(0.5 * RIM).toFixed(4)} + 0.5, 0.0, 1.0);
}
fn ftGain(m: vec4f, pix: f32, r: f32) -> f32 {
  if (m.w < -500.0) { return 0.0; }
  return ftS.b.w * ftS.a.x * ftS.q3.x * mix(1.0, ftS.w2.x, smoothstep(14.0, 30.0, r)) * mix(ftS.k4.x, 1.0, smoothstep(0.001, 0.0035, pix)) * (1.0 - smoothstep(ftS.q.y * 0.6, ftS.q.y, r));
}
fn ftRead(t: vec4f) -> vec4f { return vec4f((t.xy - 0.5) * vec2f(${(2 * SPAN).toFixed(1)}, 2.5), t.zw); }
fn ftMidAt(m: vec4f, ci: u32, pix: f32) -> vec4f {
  let kind = ftC[ci].a.w; let f = ftC[ci].f; let g = ftC[ci].g;
  //
  let lp = log2(max(pix, 1e-5)) + ftS.k6.x + 1.5 * smoothstep(0.012, 0.03, pix);
  let lod = lp + ftC[ci].y.w; let lay = i32(ftC[ci].t.w);
  if (kind < 1.5) {
    let s1 = ftC[ci].s1;
    let pr = ftRead(textureSampleLevel(ftMid, linearRepeat, vec2f(m.w, (m.x * 0.7 + m.z * 0.4) * 2.0), lay, clamp(lp + log2(s1.y) + 8.0, 0.0, 6.0)));
    let cl = ftRead(textureSampleLevel(ftVol, linearRepeat, m.xyz, clamp(lod, 0.0, 4.0)));
    let kc = s1.x * ftS.k7.w; let kp = ftS.k7.z; let dead = saturate(cl.w) * g.z;
    let v = (pr.x * kp * (1.0 - 0.6 * dead) + cl.x * kc) * g.x - 1.4 * dead;
    return vec4f(v + f.z, pr.y * kp + cl.y * kc + f.w, max(pr.z * 0.7, cl.z * 0.5) * (1.0 - dead) * g.y, dead);
  }
  let o = ftRead(textureSampleLevel(ftMid, linearClamp, m.xy, lay, clamp(lod, 0.0, 6.0)));
  return vec4f(vec2f(o.x * g.x, o.y) * select(ftS.k8.y, ftS.k8.z, kind > 2.5) + f.zw * vec2f(select(ftS.k8.y, ftS.k8.z, kind > 2.5)), o.z * g.y, o.w);
}
//
fn ftShow(st: f32, r: f32, v: f32) -> f32 {
  let fr = sqrt(saturate(r / ${RMAX.toFixed(1)})) * ${(NR - 1).toFixed(1)};
  let fs = saturate((st - (${S0.toFixed(1)})) / ${(S1 - S0).toFixed(1)}) * ${(NS - 1).toFixed(1)};
  let j = min(i32(fr), ${NR - 2}); let i = min(i32(fs), ${NS - 2});
  let o = j * ${NS} + i; let a = fs - f32(i);
  let T = mix(mix(ftS.r[o], ftS.r[o + 1], a), mix(ftS.r[o + ${NS}], ftS.r[o + ${NS + 1}], a), fr - f32(j));
  let s = select(T.yx, T.zw, v > 0.0); let u = min(abs(v), 2.5);
  return select(mix(s.x, s.y, u - 1.0), s.x * u, u < 1.0);
}
${FT_CARRY}
var<private> ftA: f32 = 1.0;
//
//
fn ftPre(m: vec4f, tone: vec4f, k: f32, live: f32, form: f32) -> vec3f {
  let tk = k * ftS.k6.w;
  let v = m.x * ftS.k3.x * mix(ftS.k5.w, 1.0, live) * k + tone.x * tk + form * k + ftS.k5.x * k;
  let h = clamp(m.y * ftS.k3.y * live * k + tone.y * tk, -1.2, 1.2);
  let pale = saturate(m.z * ftS.k3.z * k) * live; let dead = saturate(m.w * ftS.k3.w * k);
  //
  return vec3f(v, vec2f(0.9, 0.4) * select(h * 0.3, h * 0.45, h > 0.0) + vec2f(0.62, -0.78) * (tone.z * tk * 0.4 - 0.2 * pale) + vec2f(0.1, 0.25) * dead);
}
fn ftPost(col: vec3f, e: vec4f, r: f32) -> vec3f {
  let k = e.w;
  let l0 = max(luminance(col), 1e-5);
  let st = log2(l0 / coverMid());
  let v = e.x + clamp(st - ftS.w1.z, -2.0, 1.5) * ftS.w1.y * k;
  //
  let far = smoothstep(14.0, 26.0, r) * step(0.001, ftS.k8.w);
  if (far > 0.0) {
    let u = 1.6 * tanh((v - ftS.k5.x * k + ftS.k5.y * k) * 0.6);
    ftA = ftCarry(u * ftS.k8.w * far * (1.0 - smoothstep(22.0, 50.0, r)));
  }
  //
  let ds = ftShow(st, r, v) * (1.0 - far) * select(1.0, mix(1.0, ftS.k4.y, smoothstep(-1.5, 0.5, st)), v < 0.0);
  //
  //
  let key = clamp((st + ds) * 0.4, -1.0, 1.0) - clamp(st * 0.4, -1.0, 1.0);
  let du = e.yz - vec2f(0.18, -0.11) * key * 1.2 + vec2f(0.62, -0.78) * (ftS.k8.x * clamp(-ds, 0.0, 1.5) + ftS.w2.y * clamp(ds, 0.0, 1.5) * smoothstep(-2.5, 0.0, st));
  let o = col * vec3f(exp2(du.x), 1.0, exp2(du.y));
  return o * (l0 / max(luminance(o), 1e-6) * exp2(ds));
}
fn ftMidOn(col: vec3f, m: vec4f, tone: vec4f, k: f32, live: f32, form: f32, r: f32) -> vec3f { return ftPost(col, vec4f(ftPre(m, tone, k, live, form), k), r); }
//
fn ftForm(ci: u32, gap: f32, more: f32, pix: f32) -> f32 {
  let c = ftC[ci].f;
  return (clamp((gap - c.x) * c.y, -2.0, 2.0) * select(ftS.k7.y, ftS.k7.x, ftC[ci].a.w < 1.5) + more) * mix(1.0, 0.4, smoothstep(0.008, 0.02, pix));
}
//
fn ftBody(ci: u32, g0: vec3f, n0: vec3f, a0: vec4f, c: vec4f, s: vec4f, br: bool, pix: f32) -> f32 {
  let kind = ftC[min(ci, arrayLength(&ftC) - 1u)].a.w;
  let g = normalize(g0 + vec3f(0.0, 1e-4, 0.0));
  let side = dot(g, normalize(vec3f(0.0, 0.6, 0.0) + frame.sunDir.xyz * 1.2));
  let mean = k_mean(); let w = c.w;
  let vis = clamp(c.x / max(mean.x, 0.05), 0.0, 2.0); let sun = clamp(c.y / max(mean.y, 0.05), 0.0, 2.0);
  let open = mix(clamp((a0.x - 0.6) * 2.5, -1.0, 1.0), clamp((0.6 * vis + 0.4 * sun - 1.0) * 1.8, -1.2, 1.0), w);
  let fall = clamp((s.z - 0.5) * 2.4, -1.0, 0.8);
  let under = smoothstep(0.2, -0.5, normalize(n0 + vec3f(0.0, 1e-4, 0.0)).y) * select(0.0, 1.0, kind > 2.5 && !br);
  let k = select(ftS.w1.x, 1.0, br);
  return ((clamp((side - 0.4) * 1.8, -1.4, 0.8) * ftS.w0.x + fall * ftS.w0.y + open * ftS.w0.z) * k - under * ftS.w0.w + ftS.w1.w) * mix(ftS.w2.z, 1.0, smoothstep(0.001, 0.003, pix));
}
//
fn ftVertex(ci: u32, at: vec3f, p: vec3f, a0: vec4f, c: vec4f, s: vec4f, br: bool, youth: f32, more: f32) -> vec4f {
  let m = ftPlace(ci, at, br, youth);
  let r = length(frame.camPos.xyz - p); let pix = 2.0 * r * frame.resolution.w / abs(frame.proj[1][1]);
  let k = ftGain(m, pix, r);
  if (k <= 0.0) { return vec4f(0.0); }
  let a = clamp(a0, vec4f(0.0), vec4f(1.0)); let mean = k_mean(); let w = c.w * select(k_solid(), 1.0, br);
  let vis = clamp(c.x / max(mean.x, 0.05), 0.0, 2.2);
  let proud = clamp((mean.z - c.z) * 5.0, -1.0, select(0.5, 1.0, br)) * w;
  let gap = mix(saturate(a.x * 1.1), saturate(0.55 * a.x + 0.4 * vis + 0.2 * proud), w);
  let live = (1.0 - smoothstep(0.4, 0.6, a.z)) * (1.0 - select(saturate(s.x), 0.0, br) * 0.8);
  return vec4f(ftPre(ftMidAt(m, ci, pix), ftC[ci].tone, k, live, ftForm(ci, gap, 0.0, pix) + more), k);
}
`;

const FORM_WGSL = `
fn ftRelAt(uv: vec2f, lay: i32, l: f32) -> vec3f { return (textureSampleLevel(ftMid, linearClamp, uv, lay + ${MAP_COUNT}, l).xyz - 0.5) * vec3f(${(2 * REL_SLOPE).toFixed(3)}, ${(2 * REL_SLOPE).toFixed(3)}, ${(2 * REL_HEIGHT).toFixed(4)}); }
fn ftAcross(m: vec4f, ci: u32, pix: f32, w: f32) -> f32 {
  let kind = ftC[ci].a.w; let g = ftC[ci].g.x;
  let lp = log2(max(pix, 1e-5)) + ftS.k6.x + 1.5 * smoothstep(0.012, 0.03, pix);
  let lod = lp + ftC[ci].y.w;
  let K = normalize(vec3f(0.0, 0.6, 0.0) + frame.sunDir.xyz);
  let k3 = vec3f(dot(K, ftC[ci].t.xyz), dot(K, ftC[ci].a.xyz), dot(K, ftC[ci].b.xyz));
  let n = ftS.q2.w;
  var o = 0.0;
  if (kind < 1.5) {
    let l = clamp(lod, 0.0, 4.0);
    let c0 = ftRead(textureSampleLevel(ftVol, linearRepeat, m.xyz, l)).x;
    var acc = 0.0; var sum = 0.0;
    for (var j = 0; j < 3; j++) {
      let wj = saturate(n - f32(j)); if (wj <= 0.0) { break; }
      let t = f32(j + 1); let g1 = (1.2 - 0.25 * t) * wj;
      acc += (ftRead(textureSampleLevel(ftVol, linearRepeat, m.xyz + k3 * (t * 0.015), l + t * 0.4)).x - c0) * g1;
      sum += g1;
    }
    let cb = ftRead(textureSampleLevel(ftVol, linearRepeat, m.xyz, min(l + 2.0, 5.0))).x;
    o = (-acc * 1.8 / max(sum, 0.9) + (c0 - cb) * 1.4) * (0.4 + ftC[ci].s1.x);
  } else {
    let lay = i32(ftC[ci].t.w); let l = clamp(lod, 0.0, 6.0);
    let r0 = ftRelAt(m.xy, lay, l);
    var occ = 0.0;
    for (var j = 0; j < 3; j++) {
      let wj = saturate(n - f32(j)); if (wj <= 0.0) { break; }
      let t = f32(j + 1) * 0.02;
      //
      let h = ftRelAt(m.xy + k3.xz * t, lay, l + f32(j + 1) * 0.3).z;
      occ = max(occ, (h - r0.z - t * ${(1 / (0.5 * RIM)).toFixed(3)} * max(k3.y, 0.1) * 0.5) * wj);
    }
    let c0 = ftRead(textureSampleLevel(ftMid, linearClamp, m.xy, lay, l)).x;
    let cb = ftRead(textureSampleLevel(ftMid, linearClamp, m.xy, lay, min(l + 2.5, 7.0))).x;
    o = (-dot(r0.xy, k3.xz) * 3.0 - min(occ * 25.0, 1.0) * 0.8 + 0.15 + (c0 - cb) * 1.0) * g;
  }
  return clamp(o, -2.0, 2.0) * w * ftS.q2.z;
}
`;

function ftWGSL(NL) {
  const P = families();
  return `
@group(2) @binding(4) var ftHi: texture_2d_array<f32>;
@group(2) @binding(5) var ftLo: texture_2d_array<f32>;
var<private> ftLv: f32 = 9.0;
var<private> ftW: f32 = 0.0;
var<private> ftZ: f32 = 0.0;
var<private> ftN: f32 = 1.0;
var<private> ftG: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> ftKey: vec2f = vec2f(0.0);   //
var<private> ftOcc: f32 = 0.0;            //

fn ftLevel(dx0: vec2f, dy0: vec2f) -> f32 {
  if (ftS.b.z >= 0.0) { return ftS.b.z; }
  let la = length(dx0); let lb = length(dy0);
  let fp = max(min(la, lb), max(la, lb) * 0.25) * ftS.a.w;
  return log2(max(fp * 2048.0, 1e-4)) + ftS.a.y;
}
fn ftWeight(sk: i32, lv: f32) -> f32 {
  if (ftS.a.x < 0.5 || ftS.l[sk].w < 0.5) { return 0.0; }
  return (1.0 - smoothstep(ftS.b.x, ftS.b.y, lv)) * ftN;
}
//
fn ftFine(uv: vec2f, sk: i32, dx0: vec2f, dy0: vec2f, lv: f32) -> vec4f {
  let st = ftS.l[sk];
  let k = ftS.a.w * exp2(ftS.a.y);
  var dx = dx0 * k; var dy = dy0 * k;
  if (ftS.b.z >= 0.0) { let f = exp2(lv) / 2048.0; dx = vec2f(f, 0.0); dy = vec2f(0.0, f); }
  let at = max(lv, st.z);
  ftLv = at;
  if (at < 3.0) {
    //
    let g = exp2(max(at - lv, 0.0));
    var c: vec4f;
    if (st.x >= 0.0) { c = textureSampleGrad(ftHi, linearRepeat, uv, i32(st.x), dx * g, dy * g); }
    else { c = textureSampleGrad(ftLo, linearRepeat, uv, i32(st.y), dx * g, dy * g); }
    if (at > 2.0) { c = mix(c, textureSampleGrad(texA, linearRepeat, uv, sk + ${NL}, dx, dy), at - 2.0); }
    return c;
  }
  return textureSampleGrad(texA, linearRepeat, uv, sk + ${NL}, dx, dy);
}
//
fn ftOpen(uv: vec2f, sk: i32, at: f32) -> f32 {
  let st = ftS.l[sk];
  if (at < 3.0 && st.z < 3.0) {
    if (st.x >= 0.0) { return textureSampleLevel(ftHi, linearRepeat, uv, i32(st.x), at).z; }
    return textureSampleLevel(ftLo, linearRepeat, uv, i32(st.y), max(at - 1.0, 0.0)).z;
  }
  return textureSampleLevel(texA, linearRepeat, uv, sk + ${NL}, max(at - 3.0, 0.0)).z;
}
//
fn ftSelf(uv: vec2f, sk: i32, l: f32) -> vec4f {
  if (ftW <= 0.0) { return textureSampleLevel(texA, linearRepeat, uv, sk, l); }
  let c = textureSampleLevel(texA, linearRepeat, uv, sk + ${NL}, l);
  if (ftW >= 1.0) { return c; }
  return mix(textureSampleLevel(texA, linearRepeat, uv, sk, l), c, ftW);
}
//
//
fn ftContact(uv: vec2f, sk: i32, h: f32, key: vec2f) -> f32 {
  let n = ftS.q.x; let k = ftS.q.z * (1.0 - smoothstep(1.5, 3.0, ftLv));
  if (n <= 0.0 || k <= 0.0) { return 0.0; }
  let at = max(ftLv, 0.0) + 1.0;
  var occ = 0.0; var sum = 0.0;
  for (var j = 0; j < 6; j++) {
    let wj = saturate(n - f32(j));
    if (wj <= 0.0) { break; }
    let t = (f32(j) + 0.75) / 4.0;
    let d = ftOpen(uv + key * t, sk, at + t) - h;
    occ = max(occ, (d - 0.12 * t) * (1.0 - 0.4 * t) * wj);
    sum += d * wj;
  }
  return clamp(occ * 1.6 + sum / max(n, 1.0) * 0.8 - 0.08, -0.6, 0.8) * k;
}
//
fn ftOut(c: vec4f, uv: vec2f, sk: i32, dx0: vec2f, dy0: vec2f, w: f32) -> vec4f {
  let z = c.w - 0.5; let M = ftS.m[sk];
  var o = vec4f(c.xyz, clamp(M.x + z * M.y, 0.0, 1.0));
  ftW = w; ftZ = z * w;
  if (w < 1.0) { o = mix(textureSampleGrad(texA, linearRepeat, uv, sk, dx0, dy0), o, w); }
  return o;
}
fn ftTap(uv: vec2f, sk: i32, dx0: vec2f, dy0: vec2f) -> vec4f {
  ftW = 0.0; ftZ = 0.0; ftOcc = 0.0;
  let lv = ftLevel(dx0, dy0); let w = ftWeight(sk, lv);
  if (w <= 0.0) { return textureSampleGrad(texA, linearRepeat, uv, sk, dx0, dy0); }
  let c = ftFine(uv, sk, dx0, dy0, lv);
  ftOcc = ftContact(uv, sk, c.z, ftKey) * w;
  ftOcc *= w;
  return ftOut(c, uv, sk, dx0, dy0, w);
}
//
fn ftPitch(sk: i32) -> f32 { var P = array<f32, ${NL}>(${FINE.map((f) => (f.name === 'acro' || f.name === 'table' || f.name === 'porites' || f.name === 'crust' || f.name === 'dead' || f.name === 'verr' ? 0.7 / f.n : (0.6 * f.per) / 256).toFixed(4)).join(', ')}); return P[sk]; }
fn ftKeyOf(N: vec3f, L: vec3f, F: mat3x3f) -> vec3f {
  let K = normalize(vec3f(0.0, 0.8, 0.0) + L * 0.7);
  let d = dot(N, K);
  return ((K - N * d) / max(d, 0.5)) * F;
}

//
fn ftTurn(uv: vec2f, sk: i32, dx: vec2f, dy: vec2f, lv: f32, s: f32) -> vec4f {
  let an = s * (6.2831853 / 12.0);
  let g = vec2f(sin(an), cos(an)); let r = vec2f(g.y, -g.x);
  let q = vec2f(dot(uv, r), dot(uv, g)) + fract(vec2f(0.371, 0.613) * (s - 12.0 * floor(s / 12.0)));
  let c = ftFine(q, sk, vec2f(dot(dx, r), dot(dx, g)), vec2f(dot(dy, r), dot(dy, g)), lv);
  let sl = c.xy - 0.5;
  ftOcc = ftContact(q, sk, c.z, vec2f(dot(ftKey, r), dot(ftKey, g)));
  return vec4f(r * sl.x + g * sl.y + 0.5, c.zw);
}
fn ftTapK(uv: vec2f, sk: i32, dx0: vec2f, dy0: vec2f, k: i32) -> vec4f {
  if (!(${FINE.map((f, i) => (f.name === 'acro' && i >= 18 ? `sk == ${i}` : ''))
    .filter(Boolean)
    .join(' || ')})) { return ftTap(uv, sk, dx0, dy0); }
  ftW = 0.0; ftZ = 0.0; ftOcc = 0.0;
  let lv = ftLevel(dx0, dy0); let w = ftWeight(sk, lv);
  if (w <= 0.0) { return textureSampleGrad(texA, linearRepeat, uv, sk, dx0, dy0); }
  var g = pick(ftG, k);
  //
  g += vec2f(0.0, 0.12);
  let s = atan2(g.x, g.y) * (12.0 / 6.2831853) + 12.0;
  let s0 = floor(s); let f = s - s0;
  let bw = 0.15 * (1.0 - smoothstep(1.5, 3.0, lv));
  let t = select(step(0.5, f), smoothstep(0.5 - bw, 0.5 + bw + 1e-4, f), bw > 0.01);
  var c: vec4f;
  if (t < 1.0) { c = ftTurn(uv, sk, dx0, dy0, lv, s0); }
  if (t > 0.0) {
    let o1 = ftOcc;
    let c2 = ftTurn(uv, sk, dx0, dy0, lv, s0 + 1.0);
    if (t < 1.0) { ftOcc = mix(o1, ftOcc, t); }
    if (t >= 1.0) { c = c2; } else { let kb = clamp(t + (c2.z - c.z) * 1.5 * (1.0 - abs(t * 2.0 - 1.0)), 0.0, 1.0); c = mix(c, c2, kb); }
  }
  return ftOut(c, uv, sk, dx0, dy0, w);
}

//
fn ftSeam(kb: f32, wb: f32, dh: f32, br: bool) -> f32 {
  if (ftW <= 0.0) { return kb; }
  let e = 1.0 - abs(wb * 2.0 - 1.0);
  let s = smoothstep(0.32, 0.68, wb + dh * select(0.9, 0.5, br) * e);
  return mix(kb, s, ftW);
}

//
//
fn ftShift(alb: vec3f, ci: u32, z: f32) -> vec3f {
  let hsh = fract(f32(ci) * 0.7548777 + 0.31);
  let l0 = max(luminance(alb), 1e-4);
  let g = max(alb.g, 1e-4);
  let uv0 = vec2f(log2(max(alb.r, 1e-4) / g), log2(max(alb.b, 1e-4) / g));
  //
  var d = normalize(${v2(P.F.russet)} - ${v2(P.F.olive)});
  if (hsh > 0.7) { d = normalize(${v2(P.F.ochre)} - ${v2(P.F.khaki)}); }
  let lo = min(uv0, ${v2(P.lo)}); let hi = max(uv0, ${v2(P.hi)});
  let uv1 = clamp(uv0 + d * z, lo, hi);
  let c = vec3f(exp2(uv1.x), 1.0, exp2(uv1.y));
  return c * (l0 / luminance(c));
}

//
fn ftPigment(alb: vec3f, sk: i32, ci: u32, live: f32) -> vec3f {
  let M = ftS.m[sk];
  let z = clamp(ftZ * 2.8, -1.0, 1.0) * M.z * live;
  return ftShift(alb, ci, z * ftS.k.x) * (1.0 - ftS.k2.z * z);
}

//
fn ftLight(col: vec3f, alb: vec3f, sk: i32, N: vec3f, V: vec3f, L: vec3f, light: vec3f, amb: vec3f, occ: f32, h: f32, live: f32, br: bool, wet: f32) -> vec3f {
  var o = col;
  if (ftW <= 0.0) { return o; }
  let M = ftS.m[sk];
  let hc = h - 0.5;
  //
  let oc = ftOcc;
  o *= max(vec3f(1.0) - oc * (vec3f(1.0) - 0.35 * clamp(alb / max(luminance(alb), 0.04) - 1.0, vec3f(-1.0), vec3f(1.0))), vec3f(0.4));
  if (br) {
    let k = ftS.k.z * ftW * live;
    //
    let hot = smoothstep(0.8, 2.2, luminance(col) / coverMid());
    let up = hc * k * (1.0 - 0.7 * hot); let dn = hc * k * (0.9 + 0.6 * hot);
    o *= clamp(1.0 + select(dn, up, hc > 0.0), 0.5, 1.5) * (1.0 + 0.03 * k + 0.1 * k * hot);
  } else {
    o *= clamp(1.0 + hc * ftS.k2.y * ftW * live, 0.5, 1.4);
  }
  let s = M.w * ftS.k.y * ftW * live * (0.6 + 0.5 * wet);
  if (s > 0.0) {
    //
    let far = clamp(ftLv / 4.0, 0.0, 1.0);
    let ex = mix(16.0, 6.0, far);
    let raised = smoothstep(-0.15, 0.2, hc);
    let nv = max(dot(N, V), 0.0);
    let fr = pow(1.0 - nv, 3.0);
    let H = normalize(L + V);
    let sp = pow(max(dot(N, H), 0.0), ex) * (ex + 2.0) / 8.0;
    //
    let K = normalize(vec3f(0.0, 1.0, 0.0) + L * 0.5 + V * 0.5);
    let H2 = normalize(K + V);
    let sp2 = pow(max(dot(N, H2), 0.0), ex * 0.7) * (ex * 0.7 + 2.0) / 8.0;
    let tint = mix(vec3f(1.0), alb / max(luminance(alb), 0.04), 0.85);
    let e = (light * (sp * 0.06) + amb * ((sp2 * 0.07 + fr * 0.1) * occ)) * tint * (0.2 + 1.2 * raised);
    o = o * (1.0 - ftS.k6.y * s) + e * s;
  }
  return o;
}

fn ftTint(col: vec3f) -> vec3f {
  if (ftS.a.z < 0.5) { return col; }
  if (ftS.a.z > 1.5) { return (ftG * 0.5 + 0.5) * (length(col) + 0.05); }
  var pal = array<vec3f, 6>(vec3f(1.0, 0.1, 0.1), vec3f(1.0, 0.6, 0.1), vec3f(0.9, 0.9, 0.1), vec3f(0.2, 0.9, 0.2), vec3f(0.2, 0.5, 1.0), vec3f(0.5));
  let i = clamp(ftLv, 0.0, 5.0); let j = i32(floor(i));
  let t = mix(pal[j], pal[min(j + 1, 5)], fract(i));
  return mix(col, t * (length(col) + 0.05), 0.6);
}
`;
}

function sub(s, a, b) {
  if (!s.includes(a)) throw new Error('finetex: anchor missing: ' + a);
  return s.replace(a, () => b);
}
function before(s, a, b) {
  return sub(s, a, b + '\n  ' + a);
}
function after(s, a, b) {
  return sub(s, a, a + '\n  ' + b);
}

const LEAN = new Map();

function carry(from, to, other) {
  let a = 0;
  const n = Math.min(from.length, to.length);
  while (a < n && from.charCodeAt(a) === to.charCodeAt(a)) a++;
  let b = 0;
  while (b < n - a && from.charCodeAt(from.length - 1 - b) === to.charCodeAt(to.length - 1 - b)) b++;
  const was = from.slice(a, from.length - b),
    now = to.slice(a, to.length - b);
  const lead = from.slice(Math.max(0, a - 120), a),
    i = other.indexOf(lead + was);
  if (i < 0 || other.indexOf(lead + was, i + 1) >= 0) return null;
  return other.slice(0, i + lead.length) + now + other.slice(i + lead.length + was.length);
}
export const ftLeanOf = (src) => {
  for (const [k, v] of LEAN) if (src.includes(k)) return src.replace(k, () => v);
  for (const [k, v] of LEAN)
    if (src.startsWith(k.slice(0, 400)) && src.endsWith(k.slice(-200))) {
      const o = carry(k, src, v);
      if (o) return o;
    }
  return src;
};

export const ftCarryOut = (s) =>
  s.includes('var<private> ftA')
    ? s.replace(
        'return vec4f(applyMedium(col / PI, p), 1.0);',
        'return vec4f(applyMedium(col / PI, p), select(ftA, ftCarry(0.0), ftA <= 1.0 && ftS.a.x > 0.5));',
      )
    : s;
export function ftHook(src, NL, fine = true, raw = false) {
  if (!FTCFG.on) return src;
  try {
    return hook(src, NL, fine, raw);
  } catch (e) {
    console.error('finetex left out:', e);
    return src;
  }
}
function hook(src, NL, fine, raw) {
  const out = (x) => (raw ? x : ftCarryOut(x));
  let s = src;
  s = after(s, '@location(10) @interpolate(perspective, centroid) c: vec4f,', '@location(14) fm: vec4f,');
  s = after(s, 'o.s.w = occ;', 'o.fm = ftPlace(ci, rel + C.c.xyz, cb > 0.0, v.y.w);');
  s = before(s, '@fragment fn fs(i: VO)', MID_WGSL);
  s = sub(
    s,
    'gr -= G * dot(gr, G);',
    'gr -= G * dot(gr, G); let ftk = ftGain(i.fm, pix, dist); gr *= select(1.0 + 0.5 * ftS.k5.z * ftk, 1.0, isBr);',
  );
  s = before(
    s,
    'if (k_dbg() > 0.5)',
    `var ftr = 0.0;
  if (ftk > 0.0) {
    let ftf = ftForm(ci, gapK, 0.0, pix) + ftr + ftBody(ci, i.g, i.n, i.a, i.c, i.s, isBr, pix);
    col = ftMidOn(col, ftMidAt(i.fm, ci, pix), ftC[ci].tone, ftk, lv, ftf, dist);
  }`,
  );
  if (!fine) return out(s);
  s = before(s, '@fragment fn fs(i: VO)', FORM_WGSL);
  s = sub(
    s,
    'let ftf = ftForm(ci, gapK, 0.0, pix) + ftr + ftBody(ci, i.g, i.n, i.a, i.c, i.s, isBr, pix);',
    'var ftf = ftForm(ci, gapK, 0.0, pix) + ftr + ftBody(ci, i.g, i.n, i.a, i.c, i.s, isBr, pix); let ftw = smoothstep(0.0015, 0.004, pix) * (1.0 - smoothstep(ftS.q2.x, ftS.q2.y, dist)); if (ftS.q2.z > 0.0 && ftw > 0.0) { ftf += ftAcross(i.fm, ci, pix, ftw); }',
  );
  const lean = out(s);
  s = after(s, '@location(14) fm: vec4f,', '@location(15) fd: vec3f,');
  s = after(s, 'o.s.w = occ;', 'o.fd = normalize(radial + vec3f(0.0, 0.7, 0.0)) * F;');
  s = before(s, '@fragment fn fs(i: VO)', ftWGSL(NL));
  s = after(
    s,
    'let pix = 2.0 * dist * frame.resolution.w / abs(frame.proj[1][1]);',
    'ftN = (1.0 - smoothstep(ftS.k4.z, ftS.k4.w, pix)) * ftS.q.w;',
  );
  const tap = 'let ta = textureSampleGrad(texA, linearRepeat, uv, sk, dx, dy);';
  s = after(
    s,
    'let F = mat3x3f(i.f0, up4.xyz, cross(up4.xyz, i.f0));',
    'var ftK3 = vec3f(0.0); if (ftN > 0.0 && ftS.q.x > 0.0) { ftK3 = ftKeyOf(N0, L, F); }',
  );
  s = sub(s, tap, 'ftKey = vec2f(dot(ftK3, T0), dot(ftK3, T1)) * (inv * ftPitch(sk)); let ta = ftTap(uv, sk, dx, dy);');
  s = sub(
    s,
    tap,
    'ftG = normalize(i.fd + vec3f(0.0, 1e-4, 0.0)); ftKey = pick(ftK3, k0) * ftPitch(sk); let ta = ftTapK(uv, sk, dx, dy, k0); let ftz0 = ftZ; let ftw0 = ftW; let fto0 = ftOcc;',
  );
  s = sub(
    s,
    'let t2 = textureSampleGrad(texA, linearRepeat, pick(i.r, k1) + 0.37, sk, pick(dpx, k1), pick(dpy, k1));',
    'ftKey = pick(ftK3, k1) * ftPitch(sk); let t2 = ftTapK(pick(i.r, k1) + 0.37, sk, pick(dpx, k1), pick(dpy, k1), k1);',
  );
  s = sub(
    s,
    'let kb = clamp(wb + select((t2.z - ta.z) * 0.3, 0.0, isBr) * (1.0 - abs(wb * 2.0 - 1.0)), 0.0, 1.0);',
    'let kb = ftSeam(clamp(wb + select((t2.z - ta.z) * 0.3, 0.0, isBr) * (1.0 - abs(wb * 2.0 - 1.0)), 0.0, 1.0), wb, t2.z - ta.z, isBr); ftZ = mix(ftz0, ftZ, kb); ftOcc = mix(fto0, ftOcc, kb); ftW = max(ftw0, ftW);',
  );
  s = sub(
    s,
    'var w = qn * qn; w = w * w; if (!isBr) { w = w * w; }',
    'var w = qn * qn; w = w * w; if (!isBr) { w = mix(w * w, w, ftWeight(sk, ftLevel(vec2f(pix * i.sc.x * 1.4, 0.0), vec2f(0.0, pix * i.sc.x * 1.4)))); }',
  );
  s = s.replace(
    /textureSampleLevel\(texA, linearRepeat, (uv \+ [^;]*?), sk, lod \+ 0\.7\)/g,
    'ftSelf($1, sk, lod + 0.7)',
  );
  s = sub(s, 'gr -= G * dot(gr, G);', 'gr -= G * dot(gr, G); gr *= mix(1.0, ftS.k.w, ftW);');
  s = sub(
    s,
    'let nl = max((ndl + wr) / (1.0 + wr), 0.0) * smoothstep(-0.35, 0.15, gdl) * rough;',
    'let nl = max((ndl + wr) / (1.0 + wr), 0.0) * smoothstep(-0.35, 0.15, gdl) * mix(rough, 0.97, ftW * ftS.k2.x);',
  );
  s = before(s, 'let ck = k_cav()', 'if (ftW > 0.0) { alb = ftPigment(alb, sk, ci, lv * (1.0 - 0.6 * tip)); }');
  s = before(s, 'if (k_dbg() > 0.5)', 'col = ftLight(col, alb, sk, Nb, V, L, light, amb0, occ, h, lv, isBr, hab.x);');
  s = before(s, 'return vec4f(applyMedium(col / PI, p), 1.0);', 'col = ftTint(col);');
  s = out(s);
  LEAN.set(s, lean);
  return s;
}

export function ftDense(src, morph, fine = true) {
  if (!FTCFG.on || !src.includes('var<private> ftA')) return src;
  try {
    return dense(src, morph, fine);
  } catch (e) {
    console.error('finetex left out:', e);
    return src;
  }
}
const MORE = (cav, sun, near, br) =>
  `clamp((log2(clamp(${cav} * mix(1.0, ${sun}, 0.4), 0.4, 1.8)) - 0.15 * ${near}) * 2.5, -2.0, 2.0) * ftS.k5.z * select(1.0, 0.0, ${br})`;
const PLACE = 'o.fm = ftPlace(ci, rel + C.c.xyz, cb > 0.0, v.y.w);';
const VERTEX = `ftVertex(ci, rel + C.c.xyz, o.p, o.a, o.c, o.s, cb > 0.0, v.y.w, ${MORE('o.lx.x', 'o.lx.y', 'o.le.x', 'cb > 0.0')} * mix(1.0, 0.4, smoothstep(0.008, 0.02, lpix)) + ftBody(ci, o.g, o.n, o.a, o.c, o.s, cb > 0.0, lpix))`;
const GAIN = 'let ftk = ftGain(i.fm, pix, dist); gr *= select(1.0 + 0.5 * ftS.k5.z * ftk, 1.0, isBr);';
const ACROSS =
  'let ftw = smoothstep(0.0015, 0.004, pix); if (ftS.q2.z > 0.0 && ftw > 0.0) { ftf += ftAcross(i.fm, ci, pix, ftw); }';
function tier(s, rich) {
  const a = s.indexOf('var ftr = 0.0;'),
    b = s.indexOf('if (k_dbg() > 0.5)');
  if (a < 0 || b < a) throw new Error('finetex: anchor missing: ftr');
  const body = (t) => s.slice(0, a) + t + '\n  ' + s.slice(b);
  if (!rich) {
    s = body('if (i.fm.w > 0.0) { col = ftPost(col, i.fm, dist); }');
    s = sub(s, PLACE, `o.fm = ${VERTEX};`);
    return sub(s, GAIN, 'gr *= select(1.0 + 0.5 * ftS.k5.z * i.fm.w, 1.0, isBr);');
  }
  s = body(`if (ftk > 0.0 || i.fv.w > 0.0) {
    var fte = i.fv;
    if (fth < 1.0) {
      var ftf = ftForm(ci, gapK, ${MORE('lcav', 'lsun', 'lnear', 'isBr')}, pix) + ftBody(ci, i.g, i.n, i.a, i.c, i.s, isBr, pix);
      ${ACROSS}
      fte = mix(vec4f(ftPre(ftMidAt(i.fm, ci, pix), ftC[ci].tone, ftk, lv, ftf), ftk), i.fv, fth);
    }
    col = ftPost(col, fte, dist);
  }`);
  s = before(s, '@fragment fn fs(i: VO)', FORM_WGSL);
  s = after(s, '@location(14) fm: vec4f,', '@location(15) fv: vec4f,');
  s = after(s, PLACE, `o.fv = vec4f(0.0); if (length(frame.camPos.xyz - o.p) > ftS.q2.x * 0.8) { o.fv = ${VERTEX}; }`);
  return sub(
    s,
    GAIN,
    'let ftk = ftGain(i.fm, pix, dist); let fth = smoothstep(ftS.q2.x, ftS.q2.y, dist); gr *= select(1.0 + 0.5 * ftS.k5.z * mix(ftk, i.fv.w, fth), 1.0, isBr);',
  );
}
function dense(src, morph, fine) {
  let s = ftCarryOut(src);
  if (morph && fine !== true) return tier(s, fine === 'rich');
  s = before(
    s,
    'if (ftk > 0.0)',
    `ftr = ${MORE('lcav', 'lsun', 'lnear', 'isBr')} * mix(1.0, 0.4, smoothstep(0.008, 0.02, pix));`,
  );
  if (!fine) return s;
  if (morph)
    s = after(
      s,
      'o.fd = normalize(radial + vec3f(0.0, 0.7, 0.0)) * F;',
      'if (dot(v.lm.xyz, v.lm.xyz) > 0.2) { o.fd = v.lm.xyz * F; }',
    );
  s = sub(s, 'let lmap = i.lx.z;', '');
  s = after(
    s,
    'ftN = (1.0 - smoothstep(ftS.k4.z, ftS.k4.w, pix)) * ftS.q.w;',
    'let lmap = mix(i.lx.z, max(i.lx.z, select(0.9, 1.0, isBr)), ftWeight(skinOf(raw, lay, isBr, k_on() > 0.5), ftLevel(vec2f(pix * i.sc.x * 1.4, 0.0), vec2f(0.0, pix * i.sc.x * 1.4))) * ftS.k2.w);',
  );
  return s;
}
