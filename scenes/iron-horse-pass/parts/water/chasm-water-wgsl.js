//
import { SIMWGSL, MISTWGSL, MIST } from './chasm-water-sim.js';
import { LY, LZ, LROWS, LSIDE } from './chasm-water-light.js';
import { CALM } from '../../world/geo/chasm-calm.js';
import { liftWGSL } from '../terrain/scarp4/mix-drop-fall.js';
export const COMMON =
  /*wgsl*/ `
struct CFall { foot: vec4f, dir: vec4f, box: vec4f, box2: vec4f, lit: vec4f, sky: vec4f };
// foot: xyz landing centre, w drop. dir: xz flow, half span, big. box: probe lattice (x0, x1, y0, y1).
// box2: lattice z0, z1, mist gain, seed. lit, sky: unused.
// k0 light, sun, bounce, disp. k1 glass, veil, spray, 0. k2 mist, rise, drift, mist light. k3 falls, low w, low h, contrast
struct CU { k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, f: array<CFall, 4> };
@group(1) @binding(0) var<uniform> cu: CU;
@group(1) @binding(1) var cTex: texture_2d_array<f32>;
@group(1) @binding(2) var cVol: texture_3d<f32>;
@group(1) @binding(3) var cLit: texture_2d_array<f32>;
@group(1) @binding(4) var cAni: sampler;
@group(1) @binding(5) var cLow: texture_2d<f32>;
@group(1) @binding(6) var cSim: texture_2d_array<f32>;
@group(1) @binding(7) var cMist: texture_3d<f32>;
@group(1) @binding(8) var<storage, read> cTrk: array<vec4f>;
@group(2) @binding(0) var tScene: texture_2d<f32>;
@group(2) @binding(1) var tDepth: texture_depth_2d;

fn cWorld(uv: vec2f, d: f32) -> vec3f { let q = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0); return q.xyz / q.w; }
fn cDepth(uv: vec2f) -> f32 { let dims = vec2f(textureDimensions(tDepth)); return textureLoad(tDepth, clamp(vec2i(uv * dims), vec2i(0), vec2i(dims) - 1), 0); }
fn cDist(uv: vec2f) -> f32 { let d = cDepth(uv); if (d <= 0.0) { return 1e6; } return distance(cWorld(uv, d), frame.camPos.xyz); }
fn cDt() -> f32 { return clamp(frameTime() - framePrevTime(), 0.0, 0.1); }
fn cNear(p: vec3f) -> i32 {
  var best = 1e12; var k0 = 0;
  for (var k = 0; k < 4; k++) {
    if (f32(k) >= cu.k3.x) { break; }
    let d = p.xz - cu.f[k].foot.xz; let q = dot(d, d);
    if (q < best) { best = q; k0 = k; }
  }
  return k0;
}
fn cLoc(F: CFall, p: vec3f) -> vec3f { let d = p - F.foot.xyz; let f = F.dir.xy; return vec3f(dot(d.xz, vec2f(f.y, -f.x)), d.y, dot(d.xz, f)); }
fn cNeutral(c: vec3f, k: f32) -> vec3f { return mix(c, vec3f(lum(c)), k); }

// ---- light probes. cLit is filled each frame by the river's water-light pipeline: ambient and sun visibility, fog.
// The traced sky and bounce of the same probes follow the spray tracks in cTrk.
const LY = ${LY}.0; const LZ = ${LZ}.0; const LROWS = ${LROWS}.0; const LSIDE = ${LSIDE}.0; const LBASE = ${MIST.tracks * MIST.tk};
fn cLRows() -> f32 { return cu.k3.x * LROWS + LSIDE / 8.0; }
fn cLat(k: i32, p: vec3f) -> vec3f {
  let F = cu.f[k]; let l = cLoc(F, p);
  return saturate(vec3f((l.x - F.box.x) / (F.box.y - F.box.x), (l.y - F.box.z) / (F.box.w - F.box.z), (l.z - F.box2.x) / (F.box2.y - F.box2.x))) * vec3f(7.0, LY - 1.0, LZ - 1.0);
}
fn cProbe(k: i32, g: vec3f, layer: i32) -> vec4f {
  let z0 = min(floor(g.z), LZ - 2.0); let r = f32(k) * LROWS + z0 * LY + g.y;
  let uv = vec2f((g.x + 0.5) / 8.0, (r + 0.5) / cLRows());
  return mix(textureSampleLevel(cLit, sLin, uv, layer, 0.0), textureSampleLevel(cLit, sLin, uv + vec2f(0.0, LY / cLRows()), layer, 0.0), g.z - z0);
}
fn cSideProbe(u: f32, layer: i32) -> vec4f {
  let f = clamp(u, 0.0, 1.0) * (LSIDE - 1.0); let i = min(i32(f), i32(LSIDE) - 2) + i32(cu.k3.x * LROWS) * 8;
  return mix(textureLoad(cLit, vec2i(i % 8, i / 8), layer, 0), textureLoad(cLit, vec2i((i + 1) % 8, (i + 1) / 8), layer, 0), f - floor(min(f, LSIDE - 1.001)));
}
fn cSkyAt(k: i32, g: vec3f, c: i32) -> vec4f {
  let b = min(vec3i(g), vec3i(6, ${LY - 2}, ${LZ - 2})); let w = g - vec3f(b);
  let o = k * ${LROWS * 8} + (b.z * ${LY} + b.y) * 8 + b.x;
  var acc = vec4f(0.0);
  for (var q = 0; q < 8; q++) {
    let d = vec3i(q & 1, (q >> 1u) & 1, q >> 2u); let m = mix(1.0 - w, w, vec3f(d));
    acc += cTrk[LBASE + 2 * (o + d.x + d.y * 8 + d.z * ${LY * 8}) + c] * (m.x * m.y * m.z);
  }
  return acc;
}
fn cSideSky(u: f32, c: i32) -> vec4f { let i = i32(cu.k3.x * LROWS) * 8 + i32(clamp(u, 0.0, 1.0) * (LSIDE - 1.0) + 0.5); return cTrk[LBASE + 2 * i + c]; }

struct CLight { sky: vec3f, dir: vec3f, bnc: vec3f, bdir: vec3f, sun: f32, fog: vec4f };
// Light gathered by aerated water: the sky seen through the opening of the gorge, the dimmer light of the shaded
// walls around it, and sunlight thrown back by walls that the sun really reaches.
// GAIN stands for the many scatterings inside a deep body of aerated water, which gathers light from the whole
// sphere about it. The restrained variant keeps it near the stock gain of froth.
const GAIN = ${CALM ? '1.4' : '2.0'};
const GREY = ${CALM ? '0.5' : '0.75'};
fn cMake(amb: vec4f, fog: vec4f, s: vec4f, b: vec4f) -> CLight {
  var o: CLight;
  o.dir = normalize(s.xyz + vec3f(0.0, 1e-3, 0.0)); o.bdir = normalize(b.xyz + vec3f(0.0, 1e-3, 0.0));
  // mean radiance of the patch of sky the probe sees
  let zen = 0.5 * (skyRad(normalize(o.dir + vec3f(0.45, 0.0, 0.3))) + skyRad(normalize(o.dir - vec3f(0.45, 0.0, 0.3))));
  let skyC = cNeutral(mix(amb.rgb, min(zen, vec3f(2.0)), 0.5), GREY);
  o.sky = skyC * (0.5 + 1.0 * s.w) * GAIN * cu.k0.x;
  // granite albedo about 0.2
  o.bnc = cNeutral(frame.sunE.rgb, 0.4) * vec3f(0.2, 0.19, 0.18) * min(b.w, 0.3) * GAIN * 0.6 * cu.k0.z * cu.k0.x;
  o.sun = amb.a * cu.k0.y; o.fog = fog;
  return o;
}
fn cLightAt(p: vec3f) -> CLight { let k = cNear(p); let g = cLat(k, p); return cMake(cProbe(k, g, 0), cProbe(k, g, 1), cSkyAt(k, g, 0), cSkyAt(k, g, 1)); }
fn cLightSide(u: f32) -> CLight { return cMake(cSideProbe(u, 0), cSideProbe(u, 1), cSideSky(u, 0), cSideSky(u, 1)); }
// mean light on a body that scatters from all sides
fn cAmb(l: CLight) -> vec3f { return l.sky + l.bnc * 0.75; }

// soft shoulder so bright white keeps its modelling
fn cKnee(c: vec3f) -> vec3f {
  let l = max(lum(c), 1e-4); let k = 0.85;
  let y = select(l, k + (l - k) / (1.0 + (l - k) * 1.0), l > k);
  return c * (y / l);
}
// the curtain's own shoulder: keeps the crests just under clipping so their relief survives
fn fKnee(c: vec3f) -> vec3f {
  let l = max(lum(c), 1e-4); let k = 0.6;
  let y = select(l, k + (l - k) / (1.0 + (l - k) * 1.5), l > k);
  return c * (y / l);
}
fn cHG(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5); }
` +
  SIMWGSL +
  MISTWGSL;

//
export const fallCode = (soft) =>
  COMMON +
  /*wgsl*/ `
struct FIn { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec4f, @location(5) f: vec4f };
struct FOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec4f, @location(2) q: vec4f, @location(3) v: vec4f,
  @location(4) e: vec4f, @location(5) ind: vec4f, @location(6) fog: vec4f, @location(7) g: vec4f, @location(8) sd: vec3f, @location(9) bn: vec3f, @location(10) bd: vec3f };
// tile of layer 0: 40 m across, 3 s along
const TW = 40.0; const TS = 3.0;
// layers: 0 body, 0.75 side cascade, 1 veil, 2 fringe, 3 thin stream
// short falls read the simulated sheet further into its breakup
fn fTau(tau: f32, H: f32) -> f32 { return min(tau + 0.7 * (1.0 - smoothstep(8.0, 28.0, H)), SIMT1 - 0.15); }
@vertex fn vs(i: FIn) -> FOut {
  let t = frameTime(); let u = i.a.w; let H = i.e.z; let layer = i.e.y;
  let creek = layer > 0.6 && layer < 0.9;
  let rate = select(select(1.0, 0.88, layer > 0.9), 0.8, layer > 1.5);
  var d = 0.0;
  if (!creek && layer < 1.5) {
    // heavy surges stand out from the face
    let s = cSheet(i.c.x, fTau(i.c.y / rate, H), t + i.e.x);
    d = clamp(s.w - 0.5, -0.3, 0.3) * 2.5 * smoothstep(0.0, 0.35, u) * clamp(H / 30.0, 0.4, 1.3) * cu.k0.w;
  }
  let sd0 = vec3f(i.f.x, 0.0, i.f.y); let dn0 = i.b.xyz - sd0 * dot(i.b.xyz, sd0) * 0.8;
  let p = i.a.xyz + dn0 * d * (0.4 + 0.8 * i.d.w) * (1.0 - 0.6 * abs(i.c.z));
  var o: FOut; o.pos = frame.viewProj * vec4f(p, 1.0); o.w = p; o.n = i.b; o.q = vec4f(i.c.x, i.c.y / rate, u, i.c.z); o.v = i.d;
  o.e = vec4f(i.e.x, layer, H, i.c.w);
  var l: CLight;
  if (creek) { l = cLightSide(i.e.w); } else { l = cLightAt(p + i.b.xyz * 3.0 + vec3f(0.0, 1.0, 0.0));${liftWGSL} }
  o.ind = vec4f(l.sky, l.sun); o.fog = l.fog; o.sd = l.dir; o.bn = l.bnc; o.bd = l.bdir;
  o.g = vec4f(i.f.xyz, i.f.w);
  if (!creek) { o.v.w = i.d.w; o.g.z = select(i.e.w, i.f.z, layer > 1.5); }
  return o;
}
fn fG(uv: vec2f, l: i32, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(cTex, cAni, uv, l, gx, gy); }

@fragment fn fs(i: FOut) -> ${soft ? '@location(0) vec4f' : 'GOut'} {
  let t = frameTime(); let x = i.q.x; let tt = i.q.y - t; let u = i.q.z; let uu = saturate(u); let m = i.q.w;
  let g = i.n.w; let crown = i.v.w; let ph = i.e.x; let layer = i.e.y; let H = i.e.z; let edge = i.e.w;
  let creek = layer > 0.6 && layer < 0.9;
  let tsc = select(vec2f(1.0), vec2f(0.5, 0.9), creek);
  let uv0 = vec2f(x / TW, tt / TS) / tsc + vec2f(ph * 0.37, 0.0); let gx = dpdx(uv0); let gy = dpdy(uv0);
  let toC = frame.camPos.xyz - i.w; let dist = length(toC); let V = toC / dist;
  let sh = i.ind.w; let ind = i.ind.rgb; let L = frame.sunDir.xyz;
  let am = abs(m);
  // metres covered by one pixel; fine detail and hard edges give way with distance
  let px = max(length(fwidth(i.w)), 1e-3); let farK = smoothstep(0.12, 0.6, px);
  let A = fG(uv0, 0, gx, gy);
  let sunC = cNeutral(frame.sunE.rgb, 0.5);
  let amb = ind + i.bn * 0.75;
  var cov = 1.0; var col = vec3f(0.0);
  ${
    soft
      ? `if (layer > 1.5) {
    let heavy = i.g.w; let tall = smoothstep(6.0, 25.0, H);
    let brk = smoothstep(mix(2.0, 5.0, heavy), mix(10.0, 20.0, heavy), uu * H * mix(2.4, 1.0, tall));
    let fs1 = vec2f(1.4, 0.75);
    let fb = fG(uv0 * fs1 + vec2f(0.13, 0.4), 1, gx * fs1, gy * fs1);
    let ln3 = fG(vec2f(x / 16.0 + 0.6, t * 0.02 + uu * 0.3), 1, gx * 2.5, vec2f(0.0)).y;
    let sunF = sunC * sh * 0.27;
    if (layer > 2.5) {
      let body3 = 1.0 - am * am;
      let v3 = body3 * 1.0 + (fb.x - 0.5) * (0.9 + 0.8 * brk) + (fb.w - 0.5) * 0.6 + (A.x - 0.5) * 0.9;
      cov = smoothstep(0.35 - 0.2 * farK, 1.0 + 0.2 * farK, v3) * smoothstep(1.0, 0.6, am) * g * 0.5 * (1.0 - 0.35 * smoothstep(0.6, 1.0, uu)) * cu.k1.y;
      col = vec3f(0.98, 0.99, 1.0) * (amb * (1.1 + 0.45 * fb.w) + sunF);
    } else {
      let fall = 1.0 - smoothstep(0.1, 1.0, m);
      let thr = smoothstep(0.55, 1.05, ln3 * 0.55 + fb.w * 0.4 + fb.x * 0.3 + (fall - 0.65) * 0.8);
      let haze = fall * fall * (0.2 + 0.3 * brk) * (0.5 + 1.0 * fb.z);
      cov = saturate(max(thr * 0.45 * sqrt(fall), haze * 0.7)) * smoothstep(0.0, 0.25, uu) * smoothstep(1.0, 0.8, m) * smoothstep(0.0, 0.12, m) * cu.k1.y;
      col = vec3f(0.98, 0.99, 1.0) * (amb * (1.28 + 0.3 * (fb.w - 0.5)) + sunF);
    }
    let sd = cDist(i.pos.xy * frame.res.zw) - dist;
    cov *= smoothstep(-0.2, 2.0, sd + select(2.0, 0.0, u > 0.02));
    if (cov < 0.01) { discard; }
    col = wFogOn(cKnee(finite3(col)), i.fog, i.w);
    return vec4f(finite3(col) * cov, cov);
  }`
      : ''
  }
  if (creek) {
    let B = fG(uv0 * vec2f(1.3, 1.1) + 0.4, 1, gx * 1.3, gy * 1.1);
    let ln = fG(vec2f(x / 9.0, t * 0.02), 1, gx * 1.3, vec2f(0.0)).y;
    let dev = (A.x - 0.5) * 2.0; let fine = (B.x - 0.5) * 2.0;
    // stones fixed in the bed notch the banks
    let bedN = fG(vec2f(x / 14.0, i.q.y / 5.0), 2, gx * 1.4, gy * 0.4).x - 0.5;
    let calm = 1.0 - 0.7 * farK;
    cov = smoothstep(0.0, 1.0 + 1.5 * px, edge + (0.6 * dev + 0.4 * fine) * calm + 3.0 * bedN - 0.5) * smoothstep(1.0, 0.85, am) * smoothstep(0.0, 1.0, u + 0.4 * dev * calm);
    // splits around stones hold still
    cov *= smoothstep(0.0, 0.2 + 0.15 * farK, abs(m - i.g.z) + 0.04 * dev * calm + 0.15 * bedN + 0.6 * (1.0 - i.g.w) - 0.22);
    let run = smoothstep(0.15, 0.7, g);
    let white = smoothstep(0.2, 0.85, g * 1.15 + (0.45 * dev + 0.25 * fine + 0.4 * bedN) * (0.25 + 0.75 * run) + 0.6 * (ln - 0.5) * (0.5 + 0.5 * run));
    let lvl = clamp(0.95 + 0.6 * (A.w - 0.5) + 0.3 * dev + 0.15 * fine, 0.5, 1.4) * mix(0.8, 1.05, crown);
    let sun = sunC * sh;
    let froth = vec3f(0.96, 0.97, 1.0) * (amb * 1.1 * lvl * mix(vec3f(0.7, 0.85, 1.1), vec3f(1.0), smoothstep(0.5, 1.15, lvl)) + sun * 0.3 * clamp(0.8 + 0.5 * dev, 0.3, 1.2));
    let fr = 0.04 + 0.96 * pow(1.0 - max(dot(i.n.xyz, V), 0.05), 5.0);
    let glass = vec3f(0.13, 0.22, 0.2) * (amb * 1.1 + sun * 0.2) * (0.9 + 0.2 * dev) + ind * (fr * 0.4 + 0.05) * (0.7 + 0.6 * ln);
    col = mix(glass, froth, white);
  } else {
  let glassK = i.g.z; let outer = step(1.5, i.g.w); let heavy = i.g.w - 2.0 * outer; let occ = g;
  let hm = uu * H;                                   // metres fallen
  let tall = smoothstep(6.0, 25.0, H);
  let tau = fTau(i.q.y, H); let clk = t + ph;
  let sim = cSheet(x, select(tau, max(tau, 0.12), H < 12.0), select(clk, clk - min(tau - 0.12, 0.0), H < 12.0));
  let thick = sim.x; let vis = sim.y; let slope = (sim.z - 0.5) * 2.0;
  let s1 = vec2f(0.85, 1.1); let Bm = fG(uv0 / s1 + vec2f(0.37, 0.11), 1, gx / s1, gy / s1);
  // lines fixed on the lip, wavering slowly
  let ln = fG(vec2f(x / 26.0 + ph * 0.1, t * 0.012 + uu * 0.2), 1, gx * 1.2, vec2f(0.0)).y;
  let ln2 = fG(vec2f(x / 14.0 + 0.3, t * 0.02 + uu * 0.3), 1, gx * 2.5, vec2f(0.0)).y;
  let swell = clamp((thick - 0.55) * 4.0, -1.5, 1.5);
  let fine = (Bm.x - 0.5) * 2.0; let fib = (Bm.w - 0.5) * 2.0;
  let brk = smoothstep(mix(3.0, 6.0, heavy), mix(12.0, 22.0, heavy), hm * mix(2.4, 1.0, tall));
  let strand = (ln - 0.5) * 1.5 + (ln2 - 0.5) * 0.6;

  // large comets
  const fs0 = vec2f(TW / 26.0, TS / 2.6); let Fm = fG(uv0 * fs0 + vec2f(0.21, 0.53), 3, gx * fs0, gy * fs0);
  // edge of the rope: set by the simulated thickness, widened to at least a pixel and a half
  let rimW = max(0.4 + 0.9 * brk, 1.5 * px);
  let calm = 1.0 - 0.4 * farK;
  let dev = clamp(swell * 0.4 + (A.x - 0.5) * 1.0 + (Fm.x - 0.5) * 0.7, -1.2, 1.2);
  cov = smoothstep(0.0, rimW, edge + (dev * 1.3 + fine * 0.6 * calm + (ln2 - 0.5) * 0.8) * (0.3 + brk) + 0.2);
  // outer flanks thin out into torn strands
  let flank = outer * smoothstep(0.0, 0.25, uu);
  let torn = (ln2 - 0.5) * 1.5 + (ln - 0.5) * 1.0 + dev * 0.7 + fib * 0.7 * calm + fine * 0.5 * calm;
  let fw = clamp(edge / max(1.0 - am, 0.05) * 0.5, 0.8, 3.2);
  cov = mix(cov, smoothstep(0.0, max(fw * (0.7 + 0.6 * brk), rimW), edge + torn * fw * (0.35 + 0.45 * brk) + 0.1), flank);
  cov *= smoothstep(1.0, mix(0.94, 0.85, flank), am);
  // thin water between surges opens low on the lighter ropes
  let thin = 1.0 - smoothstep(0.7, 0.9, heavy);
  cov *= mix(1.0, smoothstep(-0.8, -0.3 + 0.2 * farK, dev * 0.9 + fine * 0.5 * calm + strand * 0.6 + 1.5 - 0.8 * thin * brk), brk * thin);
  // a fixed wander across the lip staggers where the water turns white
  let stag = sin(x * 0.5 + ph) * 0.5 + sin(x * 1.3 + ph * 1.7) * 0.3 + (ln - 0.5) * 1.2;
  let um = select(u, u * H, u > 0.0);
  cov *= select(smoothstep(-7.0, -2.5, u + 2.0 * (ln - 0.5) + 1.5 * stag), smoothstep(-8.0, -3.0, u + 3.0 * stag) * smoothstep(-10.0, -9.0, u), H < 12.0);

  let T = normalize(i.v.xyz + vec3f(0.0, -1e-3, 0.0));
  var n0 = normalize(i.n.xyz); if (dot(n0, V) < 0.0) { n0 = -n0; }
  let side = normalize(vec3f(i.g.x, 0.0, i.g.y) + vec3f(1e-4, 0.0, 0.0));
  cov *= mix(1.0, smoothstep(0.05, 0.38, abs(dot(n0, V)) + 0.15 * dev), smoothstep(0.65, 0.96, am) * smoothstep(0.0, 0.2, uu));
  let bump = smoothstep(0.6, 4.5, hm * mix(2.2, 1.0, tall));
  let nR = normalize(n0 + side * m * 0.9 * smoothstep(0.0, 0.15, uu));
  let sl = (A.yz - 0.5) * 5.0 * bump * calm;
  let n = normalize(nR + side * (slope * 0.3 * bump - (Fm.z - 0.5) * 1.2 * bump - sl.x * 0.2) - T * sl.y * 0.2);

  // aeration: a glassy tongue over the lip, longest on the heaviest ropes
  let core = glassK * smoothstep(0.3, 0.9, crown);
  let glassLen = (0.3 + 4.5 * core) * clamp(H / 30.0, 0.5, 1.2) * cu.k1.x;
  let lag = stag * mix(3.0, 2.5, tall);
  let aer = smoothstep(0.0, 1.0, (um - lag + (strand * 0.7 + dev * 1.6 + fib * 0.4 * calm) * (0.3 + glassLen * 0.38)) / (glassLen + mix(1.2, 1.6, tall)));
  let pre = saturate(0.08 + 0.3 * (1.0 - tall) + 0.7 * (1.0 - core) + 0.3 * strand + 0.2 * fib + 0.2 * dev) * smoothstep(-7.0, -1.0, um - 2.0 * lag);
  let white = max(aer, pre);

  // light on the body
  let K = cu.k3.w;
  // sky arrives from above and from the open side of the gorge; bounce from the sunlit walls
  let wrapS = saturate(0.45 + 1.0 * dot(n, i.sd));
  let wrapB = saturate(0.4 + 0.8 * dot(n, i.bd));
  // sky reaching the surface, traced over the simulated thickness and over the large comets
  let early = 0.6 + fib * 0.18 + strand * 0.18 + dev * 0.15;
  let late = 0.6 + (vis - 0.6) * 0.5 + (Fm.y - 0.5) * 0.6 + (A.w - 0.5) * 0.55 + 0.12 * fine * calm + 0.14 * fib * calm + 0.12 * strand;
  let ao0 = saturate(0.62 + (mix(early, late, bump) - 0.6) * 1.1 * K);
  let ao = mix(ao0, smoothstep(0.2, 0.9, ao0), 0.6);
  // the shade of neighbouring ropes and the falloff toward each rope's flanks
  let body = mix(0.6, 1.25, smoothstep(0.3, 0.95, crown)) * mix(1.0, occ, 1.0 * K) * mix(0.85, 1.08, smoothstep(0.75, 1.0, heavy));
  let mass = mix(0.9, 1.08, smoothstep(0.35, 0.75, thick));
  let shadeC = mix(vec3f(0.45, 0.52, 0.66), vec3f(1.75, 1.73, 1.73), ao);
  let alb = mix(vec3f(0.72, 0.8, 0.76), vec3f(0.98, 0.99, 1.0), smoothstep(0.3, 0.95, white + dev * 0.2));
  let E = (ind * (0.4 + 1.05 * wrapS) + i.bn * (0.2 + 0.9 * wrapB)) * shadeC * body * mass * (1.0 - 0.45 * sh);
  let dif = saturate((dot(n, L) + 0.6) / 1.6);
  let sunL = sunC * sh * (0.5 + 0.5 * dif) * (0.1 + 1.2 * ao) * 0.36 * mix(0.7, 1.0, occ);
  let froth = alb * (E + sunL);

  // glassy water: deep green-grey body under a sheen of the sky it faces
  let R = reflect(-V, n);
  let nv = max(dot(n, V), 0.05); let fr = 0.03 + 0.97 * pow(1.0 - nv, 5.0);
  let env = ind * 1.3 * (0.25 + 0.6 * saturate(dot(R, i.sd) * 0.5 + 0.5)) + i.bn * 0.5;
  let deep = mix(vec3f(0.14, 0.2, 0.175), vec3f(0.29, 0.38, 0.335), saturate(0.35 + 0.4 * strand + 0.25 * fib + 0.3 * swell + hm * 0.08));
  let glass = deep * (amb * 1.2 + sunC * sh * 0.25) * (1.0 - fr) + env * (fr * 0.8 + 0.12) * (0.7 + 0.6 * ln2);
  col = mix(glass, froth, white);
  ${
    soft
      ? `
  if (layer > 0.9) {
    // outer skin of torn comets, riding on the heavy surges
    let c3 = fG(uv0 * vec2f(1.2, 1.0) + vec2f(0.5, 0.2), 1, gx * 1.2, gy).x;
    let veil = smoothstep(0.74, 0.9, Fm.x * 0.5 + c3 * 0.35 + A.x * 0.2 + 0.08 * swell) * smoothstep(0.1, 0.6, brk);
    cov = veil * smoothstep(1.0, 0.5, am) * 0.4 * cu.k1.y;
    col = vec3f(0.98, 0.99, 1.0) * ((ind * (0.55 + 0.85 * wrapS) + i.bn * 0.8) * (1.0 + 0.8 * Fm.y) * occ + sunC * sh * 0.22);
  }`
      : ''
  }
  }
  ${
    soft
      ? `
  if (layer < 0.9) {
    if (cov >= 0.85) { discard; }
    cov = cov / 0.85;
  }
  let sd = cDist(i.pos.xy * frame.res.zw) - dist;
  cov *= smoothstep(-0.2, select(1.2, 0.4, creek), sd + select(2.0, 0.0, u > 0.02 || creek));
  if (cov < 0.01) { discard; }
  col = wFogOn(select(fKnee(finite3(col)), cKnee(finite3(col)), creek), i.fog, i.w);
  return vec4f(finite3(col) * cov, cov);`
      : `
  if (cov < 0.85) { discard; }
  return makeOut(wFogOn(select(fKnee(finite3(col)), cKnee(finite3(col)), creek), i.fog, i.w), i.w, i.w - i.v.xyz * cDt() * 0.6);`
  }
}
`;

//
export const sprayCode =
  COMMON +
  /*wgsl*/ `
struct PIn { @builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f };
struct POut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) c: vec4f, @location(2) col: vec4f, @location(3) e: vec4f, @location(4) sh: vec4f };
@vertex fn vs(i: PIn) -> POut {
  var cs = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let c = cs[i.vi]; let T = frameTime(); let kind = i32(i.b.w + 0.5); let life = i.c.y; let seed = i.a.w;
  let x = T / life + i.c.w + 10.0; let cyc = floor(x) % 257.0; let u = fract(x);
  let h = hash33(vec3f(seed * 91.7, cyc, 1.3)); let hb = hash33(vec3f(i.c.w * 77.0, cyc, 5.9));
  var p = i.a.xyz; var vel = i.b.xyz; var rad = i.c.x; var al = i.c.z; var len = 1.0; var age = u;
  let side = vec3f(i.d.z, 0.0, -i.d.x);
  if (kind == 0) {
    // comet falling with the curtain; drag as in the flight table
    let t = u * life; let vt = 28.0; let k = 9.81 / vt;
    let fall = vt / k * log(cosh(min(k * t, 10.0)));
    vel = vec3f(i.b.x, -vt * tanh(k * t), i.b.z);
    p += vec3f(i.b.x * t, -fall, i.b.z * t) + i.d.xyz * (0.5 + 1.8 * u * u * h.x) + side * (h.y - 0.5) * 2.5;
    rad *= 0.5 + 0.6 * u; len = min(1.4 + 0.1 * length(vel), max(fall, 0.1) / (1.7 * max(rad, 0.1)));
    al *= smoothstep(0.3, 0.55, u) * (1.0 - smoothstep(0.88, 1.0, u)) * step(0.5, h.z) * 0.4;
  } else if (kind == 4) {
    // a burst replayed from the simulation
    let burst = 0.6 + 0.6 * hb.x * hb.x + 0.2;
    let ti = i32(i.d.x) + 6 * i32(hb.y * 16.0);
    age = saturate((u - i.d.y) / (1.0 - i.d.y));
    let fw = vec3f(i.b.x, 0.0, i.b.z); let sd = vec3f(fw.z, 0.0, -fw.x);
    let a0 = cTrack(ti, age); let a1 = cTrack(ti, age + 0.05); let a2 = cTrack(ti, age - 0.05);
    let d = (sd * a0.x + vec3f(0.0, i.b.y * a0.y, 0.0) + fw * a0.z) * burst;
    let dv = (a1 - a2) / (0.1 * life);
    vel = (sd * dv.x + vec3f(0.0, i.b.y * dv.y, 0.0) + fw * dv.z) * burst;
    p += d; rad *= 0.6 + 1.5 * sqrt(age); len = 1.1 + 0.06 * min(length(vel), 15.0);
    al *= smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.3, 0.9, age)) * 0.5 * min(burst + 0.2, 1.0);
  } else if (kind == 5) {
    let t = u * life; let e = (1.0 - exp(-1.3 * t)) / 1.3;
    let v0 = i.b.xyz * (0.7 + 0.6 * h.x);
    p += v0 * e + vec3f(0.0, -1.5 * t, 0.0) + i.d.xyz * (h.y * 1.5);
    vel = v0 * exp(-1.3 * t) + vec3f(0.0, -1.5, 0.0);
    rad *= 0.6 + 1.0 * sqrt(u); len = 1.8 - 0.5 * u;
    al *= smoothstep(0.0, 0.25, u) * (1.0 - smoothstep(0.4, 1.0, u)) * 0.7;
  } else if (kind == 1 || kind == 3) {
    let t = max(u * life - i.d.x, 0.0); let kd = 1.1; let gr = 7.0;
    let burst = 0.45 + 0.9 * hb.x * hb.x + 0.2;
    let v0 = i.b.xyz * burst; let e = (1.0 - exp(-kd * t)) / kd;
    let d = vec3f(v0.x * e, (v0.y + gr / kd) * e - gr * t / kd, v0.z * e);
    p += d; let ex = exp(-kd * t); vel = vec3f(v0.x * ex, (v0.y + gr / kd) * ex - gr / kd, v0.z * ex);
    age = t / life; rad *= 0.6 + 1.5 * sqrt(age); len = 1.1 + 0.06 * length(vel);
    al *= smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.3, 0.9, age)) * smoothstep(-1.0, 0.5, d.y) * 0.6 * min(burst + 0.2, 1.0);
  } else {
    let t = u * life; let e = 1.0 - exp(-1.8 * t);
    p += vec3f(i.b.x * t * 0.6, i.b.y * e * 0.9, i.b.z * t * 0.6) + vec3f(h.x - 0.5, 0.0, h.y - 0.5) * 2.0;
    rad *= 0.6 + 0.6 * sqrt(u);
    al *= smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.5, 1.0, u)) * 0.75;
    vel = vec3f(0.0, 1.0, 0.0);
  }
  al *= cu.k1.z;
  let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let vp = vel - V * dot(vel, V); let vl = length(vp);
  var ax = select(normalize(cross(V, vec3f(1.0, 0.0, 0.01))), vp / max(vl, 1e-4), vl > 0.05);
  if (kind == 2) { ax = normalize(vec3f(0.0, 1.0, 0.0) - V * V.y + vec3f(1e-3, 0.0, 0.0)); }
  let bx = cross(V, ax);
  let r = select(0.0, rad, al > 0.004);
  let along = select(c.x * len, (c.x - 0.6) * len, kind == 0);
  var o: POut;
  o.w = p + (ax * along + bx * c.y) * r;
  o.pos = frame.viewProj * vec4f(o.w, 1.0);
  o.c = vec4f(c, age, f32(kind));
  o.e = vec4f(h.xy * 7.0 + seed, i.d.w, rad);
  o.col = vec4f(0.0); o.sh = vec4f(0.0);
  if (r > 0.0) {
    let lp = p + vec3f(0.0, 1.5, 0.0);
    var l: CLight;
    if (kind == 3) { l = cLightSide(i.d.z); } else { l = cLightAt(lp); }
    let ind = cAmb(l); let s = l.sun; let fog = l.fog;
    let cs2 = dot(-V, frame.sunDir.xyz);
    let phs = 0.36 + 0.1 * min(cHG(cs2, 0.6), 4.0);
    let base = ind * 1.5;
    o.col = vec4f(wFogOn(cKnee(base + cNeutral(frame.sunE.rgb, 0.45) * (s * phs * 0.6)), fog, p), al);
    o.sh = vec4f(wFogOn(cKnee(base * vec3f(0.62, 0.7, 0.85) + frame.sunE.rgb * s * phs * 0.2), fog, p), 0.0);
  }
  return o;
}
@fragment fn fs(i: POut) -> @location(0) vec4f {
  let c = i.c.xy; let age = i.c.z; var kind = i32(i.c.w + 0.5); if (kind >= 3) { kind = 1; }
  var a = 0.0; var lit = 0.5;
  if (kind == 0) {
    let q = (c.x + 1.0) * 0.5;                       // 0 tail .. 1 head
    let w = mix(1.0, 0.4, q * q);
    let across = c.y / w;
    let tx = textureSampleLevel(cTex, sRep, vec2f(c.y * 0.1 + i.e.x, c.x * 0.2 + i.e.y), 1, 1.0);
    let head = smoothstep(1.0, 0.85, q + 0.3 * across * across);
    let prof = exp(-across * across * 1.8) * head * pow(q, 1.2);
    a = smoothstep(0.1, 0.7, prof * (0.45 + 1.2 * tx.x) * 1.3) * smoothstep(1.0, 0.7, abs(c.y));
    lit = saturate(0.55 + 0.6 * q + 0.4 * (tx.x - 0.5));
  } else if (i.c.w > 4.5) {
    let r2 = dot(c, c); let fl = saturate(1.0 - r2);
    let tx = textureSampleLevel(cTex, sRep, c.yx * vec2f(0.25, 0.12) + i.e.xy, 1, 1.5);
    let tw = textureSampleLevel(cTex, sRep, c * 0.25 + i.e.yx, 2, 1.0).w;
    a = smoothstep(0.0, 0.8, fl * 1.1 + (tx.w - 0.5) * 0.7 + (tw - 0.5) * 0.7 - 0.2 - 0.4 * age) * fl;
    lit = saturate(0.75 + 0.3 * (tx.w - 0.5));
  } else {
    let r2 = dot(c, c); let fl = saturate(1.0 - r2);
    let sc = select(vec2f(0.3, 0.3), vec2f(0.22, 0.3), kind == 1);
    let tx = textureSampleLevel(cTex, sRep, c * sc + i.e.xy + vec2f(age * 0.06, 0.0), 2, 1.0);
    let er = select(0.45, 0.7, kind == 1) * age;
    a = smoothstep(0.0, select(0.45, 0.6, kind == 1), fl * 1.2 + (tx.x - 0.5) * 1.1 + (tx.w - 0.5) * 0.3 - 0.25 - er) * smoothstep(0.0, 0.35, fl);
    lit = saturate(0.65 + 0.45 * c.x + (tx.y - 0.5) * 2.5 + (tx.x - 0.5) * 0.8);
  }
  let uv = i.pos.xy * frame.res.zw;
  let sd = cDist(uv) - distance(i.w, frame.camPos.xyz);
  a *= saturate(sd / max(i.e.w * 0.8, 0.5) + select(0.0, 0.3, kind == 0)) * i.col.a;
  if (kind != 0) { a *= smoothstep(-0.5, 1.0, i.w.y - i.e.z); }
  if (a < 0.003) { discard; }
  return vec4f(mix(i.sh.rgb, i.col.rgb, lit) * a, a);
}
`;

//
//
//
export const mistCode =
  COMMON +
  /*wgsl*/ `
struct MIn { @builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f };
// a: centre. b: radii xyz, density. c: velocity, age. d: kind (0 billow, 2 simulated plume), seed or radius, fall, plume
struct MOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) @interpolate(flat) a: vec4f, @location(2) @interpolate(flat) b: vec4f,
  @location(3) @interpolate(flat) c: vec4f, @location(4) @interpolate(flat) d: vec4f, @location(5) @interpolate(flat) ind: vec4f, @location(6) @interpolate(flat) fog: vec4f,
  @location(7) @interpolate(flat) top: vec4f, @location(8) @interpolate(flat) dir: vec4f };
fn mExt(R: vec3f, a: vec3f) -> f32 { return length(R * a); }
@vertex fn vs(i: MIn) -> MOut {
  var cs = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let c = cs[i.vi]; let F = cu.f[u32(i.d.z)];
  var o: MOut; var p0 = i.a.xyz; var p1 = i.a.xyz;
  if (i.d.x > 1.5) {
    let rad = abs(i.d.y); let len = length(i.b.xyz); let ax = i.b.xyz / len;
    let M = i.a.xyz + i.b.xyz * 0.5 + i.c.xyz * 0.5;
    let tc = frame.camPos.xyz - M; let dm = max(length(tc), 1e-3); let Vm = tc / dm;
    let qx = normalize(cross(vec3f(0.0, 1.0, 0.0), Vm) + vec3f(1e-4, 0.0, 0.0)); let qy = cross(Vm, qx);
    let pad = rad * 1.15 + length(i.c.xyz) * 0.5;
    let ext = vec3f(abs(dot(ax, qx)), abs(dot(ax, qy)), abs(dot(ax, Vm))) * len * 0.5 + pad;
    let kk = dm / max(dm - ext.z, dm * 0.3);
    o.w = M + (qx * c.x * ext.x + qy * c.y * ext.y) * kk;
    o.pos = frame.viewProj * vec4f(o.w, 1.0);
    if (dm < ext.z * 1.6) { o.pos = vec4f(c, 0.5, 1.0); o.w = cWorld(vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5), 0.5); }
    p0 = i.a.xyz + i.b.xyz * 0.15 + vec3f(0.0, 3.0, 0.0); p1 = i.a.xyz + i.b.xyz * 0.7;
  } else {
    let R = i.b.xyz; let rm = max(R.x, max(R.y, R.z));
    let toC = frame.camPos.xyz - i.a.xyz; let dist = max(length(toC), 1e-3); let V = toC / dist;
    let bx = normalize(cross(vec3f(0.0, 1.0, 0.0), V) + vec3f(1e-4, 0.0, 0.0)); let by = cross(V, bx);
    let ez = mExt(R, V); let k = dist / sqrt(max(dist * dist - ez * ez, ez * ez * 0.1)) * 1.08;
    o.w = i.a.xyz + (bx * c.x * mExt(R, bx) + by * c.y * mExt(R, by)) * k;
    o.pos = frame.viewProj * vec4f(o.w, 1.0);
    if (dist < rm * 1.3) { o.pos = vec4f(c, 0.5, 1.0); o.w = cWorld(vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5), 0.5); }
    p0 = i.a.xyz + vec3f(0.0, 1.0, 0.0); p1 = i.a.xyz + vec3f(0.0, R.y * 0.6 + 1.0, 0.0);
  }
  o.a = i.a; o.b = i.b; o.c = i.c; o.d = i.d;
  let l0 = cLightAt(p0); let l1 = cLightAt(p1);
  o.ind = vec4f(cAmb(l0) * cu.k2.w, F.foot.y);
  o.top = vec4f(cAmb(l1) * cu.k2.w, l1.sun);
  o.dir = vec4f(normalize(l0.dir + l1.dir), l0.sun);
  o.fog = l1.fog;
  return o;
}
struct Spine { a: vec3f, ax: vec3f, len: f32, pull: vec3f, ex: vec3f, ez: vec3f, rad: f32 };
fn mSpineQ(S: Spine, p: vec3f) -> vec3f {
  let r = p - S.a; let u = dot(r, S.ax) / S.len; let uc = saturate(u);
  let o = r - S.ax * (u * S.len) - S.pull * (4.0 * uc * (1.0 - uc));
  // broad at the root, opening as it climbs
  let w = S.rad * (0.8 + 0.5 * uc);
  return vec3f(dot(o, S.ex) / w * 0.5 + 0.5, u, dot(o, S.ez) / w * 0.5 + 0.5);
}
fn mPlume(i: MOut, ro: vec3f, rd: vec3f) -> vec4f {
  var S: Spine; S.a = i.a.xyz; S.len = length(i.b.xyz); S.ax = i.b.xyz / S.len; S.pull = i.c.xyz; S.rad = abs(i.d.y);
  S.ex = normalize(cross(S.ax, vec3f(0.3, 0.1, 1.0))) * sign(i.d.y); S.ez = cross(S.ex, S.ax);
  let M = S.a + i.b.xyz * 0.5 + S.pull * 0.5;
  let pad = S.rad * 0.95 + length(S.pull) * 0.5;
  let E = vec3f(pad, S.len * 0.5, pad);
  let rel = ro - M;
  let lo = vec3f(dot(rel, S.ex), dot(rel, S.ax), dot(rel, S.ez)) / E; let ld = vec3f(dot(rd, S.ex), dot(rd, S.ax), dot(rd, S.ez)) / E;
  let inv = 1.0 / (ld + vec3f(1e-7));
  let ta = (-1.0 - lo) * inv; let tb = (1.0 - lo) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  let tz = cDist(i.pos.xy / cu.k3.yz);
  let t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)); let t1 = min(min(tf.x, tf.y), min(tf.z, tz));
  if (t1 <= t0) { discard; }
  let L = frame.sunDir.xyz; let cth = dot(rd, L);
  let clk = frameTime() + i.c.w;
  let toQ = vec3f(0.5 / S.rad, 1.0 / S.len, 0.5 / S.rad);
  let Lq = vec3f(dot(L, S.ex), dot(L, S.ax), dot(L, S.ez)) * toQ;
  let Kq = vec3f(dot(i.dir.xyz, S.ex), dot(i.dir.xyz, S.ax), dot(i.dir.xyz, S.ez)) * toQ;
  // fewer steps far away
  let NS = i32(mix(14.0, 9.0, smoothstep(120.0, 350.0, t0)) * select(1.0, 0.7, i.b.w < 0.8)); let dt = (t1 - t0) / f32(NS);
  let jit = ign(i.pos.xy);
  let ext = dt * i.b.w * cu.k2.x * 0.16;
  let k = i32(i.d.z); let F = cu.f[k];
  var Tr = 1.0; var acc = vec3f(0.0);
  let ph0 = min(mix(cHG(cth, 0.5), cHG(cth, -0.25), 0.35), 2.5);
  let sunC = cNeutral(frame.sunE.rgb, 0.5) * (0.8 + 0.2 * ph0) * cu.k0.y;
  let seed = i.d.w * 0.31;
  // sun visibility is read at every second step
  var sv = 0.0; var fresh = true;
  for (var s = 0; s < NS; s++) {
    let tk = t0 + (f32(s) + jit) * dt; let p = ro + rd * tk;
    let q = mSpineQ(S, p);
    if (any(q <= vec3f(0.0)) || any(q >= vec3f(1.0))) { continue; }
    let r = p - S.a; let along = dot(r, S.ax) - clk * S.len / 8.0;
    let nq = vec3f(dot(r, S.ex), along * 0.8, dot(r, S.ez)) / 32.0 + seed;
    let n = textureSampleLevel(cVol, sRep, nq, 0.0).xy;
    let qw = q + vec3f(n.x - 0.5, 0.0, n.y - 0.5) * (0.08 + 0.16 * q.y);
    let d0 = cPlume(qw, clk);
    if (d0 < 0.006) { continue; }
    let n2 = textureSampleLevel(cVol, sRep, nq * vec3f(2.3, 2.0, 2.3) + 0.37, 0.0).xy;
    let age = q.y;
    let rr = length(q.xz - 0.5) * 2.0;
    let e = sqrt(d0) - 0.28 - 0.34 * age - 0.2 * rr * rr + (n.x - 0.5) * (0.55 + 0.45 * age) + (n.y - 0.5) * (0.4 + 0.4 * age) + (n2.y - 0.5) * 0.4 + (n2.x - 0.5) * 0.25;
    var dn = smoothstep(-0.15, 0.5 + 0.6 * age, e) * (0.2 + 0.8 * saturate(e * 1.5));
    dn *= (1.0 - 0.75 * smoothstep(0.2, 1.0, age)) * (1.0 - smoothstep(0.8, 1.0, age)) * smoothstep(0.0, 0.06, age) * smoothstep(-1.0, 2.5, p.y - i.ind.w) * saturate((tz - tk) / 5.0 + 0.15);
    // the down-draught of the falling water keeps the middle of the face clear
    let l = cLoc(F, p);
    dn *= mix(1.0, 0.1 + 0.9 * smoothstep(F.dir.z * 0.55, F.dir.z * 1.1, abs(l.x) + 6.0 * (n.x - 0.5)), smoothstep(3.0, 11.0, l.y) * F.dir.w * (1.0 - smoothstep(26.0, 46.0, l.z)));
    if (dn < 0.003) { continue; }
    let a = 1.0 - exp(-dn * ext);
    // sky hidden by the body of the plume above
    let k1 = cPlume1(q + Kq * 7.0, clk);
    let open = 1.0 / (1.0 + k1 * 12.0 * 0.25 * i.b.w);
    let nl = textureSampleLevel(cVol, sRep, nq + Kq * vec3f(2.0 * S.rad, S.len * 0.8, 2.0 * S.rad) * (4.0 / 32.0), 0.0).x;
    let sky = saturate(0.15 + 0.75 * open + 2.2 * (n.x - nl) + 0.3 * (n.x - 0.5) + 0.3 * (n2.x - 0.5));
    var c = mix(i.ind.rgb, i.top.rgb, saturate(age * 1.4)) * mix(vec3f(1.05, 1.14, 1.33), vec3f(2.45, 2.45, 2.45), sky);
    if (fresh || (s & 1) == 0) { sv = cProbe(k, cLat(k, p), 0).a; fresh = false; }
    if (sv > 0.01) {
      let s1 = cPlume1(q + Lq * 6.0, clk);
      let tau = s1 * 11.0 * 0.35 * i.b.w;
      c = c * (1.0 - 0.4 * sv) + sunC * sv * (0.06 + 0.28 * saturate((0.35 * exp(-tau * 1.2) + 0.65 / (1.0 + tau * 0.5)) + 0.8 * (n.x - nl)));
    }
    acc += Tr * a * c; Tr *= 1.0 - a;
    if (Tr < 0.06) { break; }
  }
  let al0 = 1.0 - Tr;
  if (al0 < 0.004) { discard; }
  let al = al0 * (1.0 - 0.25 * al0);
  let col = wFogOn(cKnee(acc / al0), i.fog, M) * al;
  return vec4f(finite3(col), al);
}
@fragment fn fs(i: MOut) -> @location(0) vec4f {
  let ro = frame.camPos.xyz; let rd = normalize(i.w - ro);
  let R = i.b.xyz; let C = i.a.xyz;
  if (i.d.x > 1.5) { return mPlume(i, ro, rd); }
  let o = (ro - C) / R; let d = rd / R;
  let A = dot(d, d); let B = dot(o, d); let disc = B * B - A * (dot(o, o) - 1.0);
  if (disc <= 0.0) { discard; }
  let sq = sqrt(disc); let t0 = max((-B - sq) / A, 0.0);
  let L = frame.sunDir.xyz; let cth = dot(rd, L);
  let t = frameTime();
  let tz = cDist(i.pos.xy / cu.k3.yz); let t1 = min((-B + sq) / A, tz);
  if (t1 <= t0) { discard; }
  let age = i.c.w; let softZ = 1.0 / max(R.y * 0.7, 2.0);
  let sc = vec3f(1.0, 0.8, 1.0) / 34.0;
  let off = vec3f(i.d.w * 0.37, i.d.w * 0.61, i.d.w * 0.23) + i.d.y * 0.006;
  let carry = i.c.xyz * t * 0.7;
  let jit = ign(i.pos.xy) * 0.6 + 0.2;
  let dt = (t1 - t0) / 5.0;
  let ero = 0.8 + 0.8 * age;
  let ext = dt * i.b.w * cu.k2.x;
  var Tr = 1.0; var wq = vec3f(0.0); var wn = 0.0; var ws = 0.0; var wl = 0.0;
  let key = i.dir.xyz;
  let sv = 0.5 * (i.dir.w + i.top.w);
  let Ld = normalize(mix(key, L + vec3f(0.0, 0.3, 0.0), sv));
  let Lq = normalize(Ld / R);
  let firm = mix(0.65, 1.3, age);
  for (var k = 0; k < 5; k++) {
    let tk = t0 + (f32(k) + jit) * dt; let p = ro + rd * tk;
    let q = (p - C) / R; let r2 = dot(q, q);
    let n = textureSampleLevel(cVol, sRep, (p - carry) * sc + off, 0.0).xy;
    let e = (1.0 - r2) * 1.4 - (1.0 - n.x) * ero - (0.5 - n.y) * 0.8;
    let dn = smoothstep(0.0, firm, e) * smoothstep(-1.0, 2.0, p.y - i.ind.w + 0.5) * saturate((tz - tk) * softZ + 0.15);
    let a = 1.0 - exp(-dn * (0.35 + 0.65 * dn) * ext);
    let w = Tr * a;
    let bq = dot(q, Lq); let through = -bq + sqrt(max(bq * bq - r2 + 0.8, 0.0));
    wl += w * exp(-through * 1.6);
    Tr *= 1.0 - a; ws += w; wq += q * w; wn += n.x * w;
  }
  if (ws < 0.004) { discard; }
  let q = wq / ws; let n = wn / ws; let thr = wl / ws;
  let al = (1.0 - Tr) * (1.0 - 0.3 * (1.0 - Tr));
  let pm = C + q * R;
  let nl = textureSampleLevel(cVol, sRep, (pm + Ld * 3.5 - carry) * sc + off, 0.0).x;
  let fold = clamp((n - nl) * 2.4, -0.4, 0.4);
  let top = saturate(0.5 + 0.7 * dot(q, key) + fold);
  var c = i.top.rgb * mix(vec3f(1.0, 1.1, 1.3), vec3f(2.1), top);
  let ph0 = min(mix(cHG(cth, 0.6), cHG(cth, -0.25), 0.3), 3.0);
  c += cNeutral(frame.sunE.rgb, 0.4) * sv * (0.07 + 0.3 * saturate(thr * 1.5 - 0.05 + fold * 1.2)) * (0.7 + 0.3 * ph0);
  let col = wFogOn(cKnee(c), i.fog, C) * al;
  return vec4f(finite3(col), al);
}
`;

export const compCode =
  COMMON +
  /*wgsl*/ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.res.zw; let px = 1.0 / cu.k3.yz;
  // depth-aware upsample with a little blur to settle the jitter
  let d0 = cDepth(uv); let z0 = 1.0 / max(d0, 1e-6);
  let g = uv * cu.k3.yz - 0.5; let b = floor(g); let f = g - b;
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1u)); let q = clamp(b + o, vec2f(0.0), cu.k3.yz - 1.0);
    let bw = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.05;
    let z = 1.0 / max(cDepth((q + 0.5) * px), 1e-6);
    let w = bw / (0.03 + abs(z - z0) / z0);
    acc += textureLoad(cLow, vec2i(q), 0) * w; ws += w;
  }
  return acc / ws;
}
`;
