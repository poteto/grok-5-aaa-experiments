import { f, v3 } from '../engine/util.js';
import { NX, NY, NZ, CELL, KEYDT, VMAX, DMAX, TILES, episodes, bakeDust } from './particles/dustsim.js';
import { groundFn } from './particles/events.js';
import { sstep, mix } from './particles/rand.js';

const SZ = [NX * CELL, NY * CELL, NZ * CELL];
export const DUST_DECL = /* wgsl */ `
struct fx_DU { o: vec4f, k: vec4f, l: vec4f, w: vec4f, s: vec4f, b: vec4f, e: vec4f, c: vec4f, v: vec4f /**/, g: vec4f /**/, ft: array<vec4f, 4> /**/, r: vec4f /**/, q: vec4f /**/ };
const fx_DSZ = ${v3(SZ)};
`;

export const DUST_LOOK_TUNE = {
  density: 1.6,
  maxCover: 0.8,
  brightness: 0.95,
  ambient: 0.95,
  bounce: 1.15,
  contrast: 1.0,
  selfShadow: 0.85,
  erosion: 1.05,
  streak: 0.9,
  veil: 1.0,
  breakup: 0.4,
  lanes: 7,
  laneGain: 1.3,
  topLand: 6.5,
  topLaunch: 8.0,
  footClear: 0.92,
  footRadius: 1.7,
  nearSide: 0.4,
  launchGain: 2.0,
  clumps: 0.35,
  launchHold: 1.8,
  landEarly: 1.6,
  landLate: 1.3,
};
Object.assign(DUST_LOOK_TUNE, {
  density: 1.9,
  maxCover: 0.86,
  brightness: 0.95,
  landEarly: 1.6,
  landLate: 0.95,
  footRadius: 3.0,
  nearSide: 0.85,
  topLand: 7.0,
  topLaunch: 10,
  launchGain: 2.8,
  breakup: 0.45,
  clumps: 0.5,
  erosion: 1.15,
});

Object.assign(DUST_LOOK_TUNE, {
  density: 2.1,
  maxCover: 0.9,
  brightness: 0.92,
  ambient: 0.8,
  bounce: 1.0,
  contrast: 1.35,
  selfShadow: 1.15,
  erosion: 1.3,
  streak: 1.4,
  veil: 0.45,
  breakup: 0.55,
  lanes: 9,
  laneGain: 1.35,
  topLand: 6.5,
  topLaunch: 10,
  footClear: 1.0,
  footRadius: 3.4,
  nearSide: 0.95,
  launchGain: 2.3,
  clumps: 0.6,
  launchHold: 0.9,
  landEarly: 1.5,
  landLate: 1.15,
});
Object.assign(DUST_LOOK_TUNE, {
  density: 2.2,
  erosion: 1.15,
  streak: 1.0,
  veil: 0.6,
  contrast: 1.25,
  ambient: 0.85,
  topLand: 5.5,
  clumps: 0.4,
  breakup: 0.45,
  launchGain: 2.6,
});
Object.assign(DUST_LOOK_TUNE, { density: 2.4, landEarly: 1.9, landLate: 1.25, launchGain: 3.0 });
Object.assign(DUST_LOOK_TUNE, { streak: 0.6, nearSide: 0.9 });
Object.assign(DUST_LOOK_TUNE, { streak: 1.5, landEarly: 2.3, breakup: 0.3, clumps: 0.3, erosion: 1.1 });
Object.assign(DUST_LOOK_TUNE, { streak: 0.95, landEarly: 1.9, clumps: 0.35 });
Object.assign(DUST_LOOK_TUNE, { streak: 1.15, landEarly: 2.1 });
Object.assign(DUST_LOOK_TUNE, { topLand: 4.6, streak: 1.3 });
Object.assign(DUST_LOOK_TUNE, { topLand: 3.8, topLaunch: 4.8, clumps: 0.3, launchGain: 2.8 });

Object.assign(DUST_LOOK_TUNE, {
  topLaunch: 5.2,
  launchGain: 1.6,
  launchHold: 0.8,
  landEarly: 1.85,
  landLate: 0.8,
  maxCover: 0.82,
  brightness: 0.8,
  streak: 0.9,
  veil: 0.7,
});
const L_ = DUST_LOOK_TUNE;

const LOOK = {
  sig: L_.density,
  alb: [0.092, 0.09, 0.089],
  lift: L_.brightness,
  amb: L_.ambient,
  key: L_.contrast,
  bo: L_.bounce,
  det: 0.14,
  ero: L_.erosion,
  warp: 1.6,
  cap: L_.maxCover,
  lo: 0.68,
  sun: 0.8,
  sh: L_.selfShadow,
  g: 0.35,
  ms: 0.12,
  keep: 0.85,
  streak: L_.streak,
  push: 7,
  see: 0.8,
  l0: L_.landEarly,
  l1: L_.landLate,
};

export function dustResources(g) {
  const live = g.tex(NX, NY, 'rgba8unorm', { d3: NZ }),
    mot = g.tex(NX / 2, NY / 2, 'rgba16float', { d3: NZ / 2 }),
    U = g.ubo(256),
    L = g.sbo(256);
  Object.assign(g.named, { fx_dv: live, fx_dm: mot, fx_du: U, fx_dl: L });
  return {
    live,
    mot,
    U,
    L,
    destroy() {
      for (const b of [live, mot, U, L]) b.destroy();
    },
  };
}

export const dustWGSL = (wake = false) => {
  const P = LOOK;
  return (
    DUST_DECL +
    /* wgsl */ `
@in uniform fx_du: fx_DU; @in tex3 fx_dv; @in tex3 fx_dm; @in ro fx_dl: array<vec4f, 16>;
fn fx_dvat(p: vec3f) -> vec4f { return textureSampleLevel(fx_dv, sLin, p / fx_DSZ, 0.0); }
fn fx_hg(mu: f32, g: f32) -> f32 { let dd = 1.0 + g * g - 2.0 * g * mu; return (1.0 - g * g) / (dd * sqrt(dd)); }

fn fx_legMiss(o: vec3f, rd: vec3f, foot: vec3f) -> vec2f {
  let w0 = o - foot; let b = rd.y; let d = dot(rd, w0); let e = w0.y;
  let den = max(1.0 - b * b, 1e-3);
  let hgt = clamp((e - b * d) / den, 0.0, 4.5);
  let q = foot + vec3f(0, hgt, 0) - o; let t = dot(q, rd);
  return vec2f(length(q - rd * t), t);
}
fn fx_dust(ro: vec3f, rd: vec3f, pix: f32, acc: ptr<function, fx_Acc>, span: vec2f, jit: f32) {
  let o = ro - fx_du.o.xyz;
  let sky = fx_dl[0].rgb; let bo = fx_dl[1].rgb; let sun = fx_dl[2].rgb;
  let off = fx_du.w.xyz; let age = fx_du.k.w; let wisp = fx_du.w.w;

  let mu = dot(rd, fx_du.l.xyz);
  let ph = min(mix(1.0, mix(fx_hg(mu, -0.2), fx_hg(mu, 0.62), 0.7), 0.75), 3.2);
  let ph2 = mix(1.0, fx_hg(mu, 0.3), 0.5);
  let st = max(0.65, (span.y - span.x) / 48.0);
  let ctr = fx_du.e.xyz; let burst = fx_du.e.w;

  let toe = fx_du.s.xyz + vec3f(0.0, 1.6, 0.0) - o; let td = max(length(toe), 0.1); let clearF = fx_du.b.z;
  let miss = length(toe - rd * dot(toe, rd)); var sight = clearF * 0.7 * (1.0 - smoothstep(2.5, 11.0, miss));
  var sdepth = td + 2.0 - 2.5 * fx_du.b.w;
  for (var k = 0; k < 4; k++) {
    let F4 = fx_du.ft[k]; if F4.w <= 0.0 { continue; }
    let lm = fx_legMiss(o, rd, F4.xyz); let w = F4.w * (1.0 - smoothstep(2.6, 8.0, lm.x));
    if w > 0.01 { sdepth = select(lm.y + 2.0, max(sdepth, lm.y + 2.0), sight > 0.05); sight = max(sight, w); }
  }
  let rc = fx_du.r.xyz; let rf = fx_du.r.w; let hr = max(fx_du.q.x, 0.5); let turn = fx_du.q.y; let rw = fx_du.q.z;
  let cs = cos(turn); let sn = sin(turn);
  let keyL = normalize(fx_du.l.xyz + vec3f(0, 0.5, 0));
  var held = false;
  var t = span.x + jit * st; var T = 1.0; var L = vec3f(0); var wz = 0.0; var ws = 0.0;
  for (var i = 0; i < 56; i++) {
    if t > span.y || T < 0.12 { break; }
    let tt = t; let p = o + rd * tt;
    let occ = textureSampleLevel(fx_dm, sLin, p / fx_DSZ, 0.0);
    if occ.w < 0.01 { t += st * 2.2; held = false; continue; }
    if !held { held = true; if tt - span.x > st * 2.2 { t = tt - st * 1.3; continue; } }

    let rel = p - ctr; let rr = length(rel.xz) + 1.0;
    let adv_ = vec3f(rel.x / (rr + 4.0), -0.08, rel.z / (rr + 4.0)) * burst;
    ${wake ? 'let wk = a_wake(ro + rd * tt);' : 'let wk = vec4f(0, 0, 0, 1);'}
    var q = (p - occ.xyz - off - adv_ + wk.xyz * 0.35) * ${f(P.det)} * vec3f(0.9, 1.15, 0.9);

    let rv = p - rc; let rq = length(rv.xz) + 1e-3; let re = rv.xz / rq;
    let hc = vec2f((rq - (rf - hr * 0.4)) / 1.5, rv.y - hr * 0.85);
    let inHead = rw * (1.0 - smoothstep(hr * 0.8, hr * 2.4, length(hc)));
    if inHead > 0.0 {
      let rot = vec2f(hc.x * cs - hc.y * sn, hc.x * sn + hc.y * cs) - hc;
      q += vec3f(re.x * rot.x, rot.y, re.y * rot.x) * (${f(P.det * 0.35)} * inHead);
    }
    let lod = clamp(log2(tt * pix * ${f(P.det * 128)}), 0.0, 3.0);
    let n1 = textureSampleLevel(fx_det, sRep, q, lod);
    let warp = (vec3f(n1.z, n1.w * 0.6 + n1.z * 0.4, n1.w - n1.z * 0.5 + 0.25) - 0.5) * vec3f(${f(P.warp)}, ${f(P.warp * 0.7)}, ${f(P.warp)});
    let A = fx_dvat(p + warp); let d0 = A.x * A.x * 1.5; if d0 < 0.05 { t += st * 1.6; continue; }
    let ds = st * (1.05 + 0.6 * age + 0.4 * (1.0 - smoothstep(0.05, 0.3, d0))); t += ds;
    let n2 = textureSampleLevel(fx_det, sRep, q * 3.1 + 0.37, min(lod + 1.4, 3.0));

    let run = (rq - fx_du.q.w) * 0.04;
    let bend = (n1.z - 0.5) * 0.35 + (n1.w - 0.5) * 0.2 - rq * 0.012;
    let sq = vec3f(re * 1.0 + run, rv.y * 0.24 + bend);
    let sk4 = textureSampleLevel(fx_det, sRep, sq, 0.0); let stk = sk4.y - 0.5;
    var stk2 = (sk4.x - 0.5) * 0.8;
    var curl = 0.0;
    if inHead > 0.01 {
      let th = atan2(hc.y, hc.x + 1e-4) + turn * 2.0; let rho = length(hc);
      let cq = vec3f(cos(th) * 0.16 + re.x * 0.5, sin(th) * 0.16 + re.y * 0.5, rho * 0.35 + bend);
      curl = textureSampleLevel(fx_det, sRep, cq, 0.0).y - 0.5;
      stk2 = mix(stk2, curl, inHead * 0.6);
    }
    let c1 = textureSampleLevel(fx_cau, sRep, q * 0.8, lod).x;
    let c2 = textureSampleLevel(fx_cau, sRep, q.zxy * 2.6 + 0.2, min(lod + 1.4, 4.0)).x;
    let flowK = max(1.0 - 0.6 * age, 0.4 * wisp);
    let stkA = stk * (1.0 - 0.6 * inHead) + stk2;
    let er = (c1 - 0.5) * 1.3 + (c2 - 0.5) * 0.8 + (n1.x - 0.5) * 0.4 + (n2.y - 0.5) * (0.8 + age * 0.5) + stkA * ${f(P.streak * 1.8)} * flowK;
    let fl = d0 * 1.45 - 0.08 - 0.25 * age + 0.02 * wisp + er * (${f(P.ero)} + 0.3 * wisp);

    let body = smoothstep(0.0, 0.45 + 0.45 * age, fl);
    let core = -log(1.0 - min(0.93, sat(fl * 0.75 + (c1 - 0.5) * 0.4)));
    let dn = body * (0.25 + 0.55 * core) * (0.45 + 0.8 * d0) * smoothstep(0.03, 0.25, d0);
    let veil = ${f(L_.veil * 1.3)} * (d0 - 0.05) * (0.2 + 0.15 * age + 0.12 * wisp) * (0.4 + 1.2 * sat(0.5 + stkA * 2.0));
    let s = (dn + veil) * ${f(P.sig)} * fx_du.o.w * mix(1.0, wk.w, 0.6) * smoothstep(3.0, 14.0, tt) * (1.0 - 0.98 * sat(sight + (c1 - 0.5) * 3.0 * sight * (1.0 - sight)) * (1.0 - smoothstep(sdepth - 1.5, sdepth + 2.0, tt)));
    if s < 0.01 { continue; }

    let c3 = textureSampleLevel(fx_cau, sRep, (q + keyL * (0.7 * ${f(P.det)})) * 0.8, lod).x;
    let fd = ((c1 - c3) * 4.2 + (c2 - 0.5) * 0.8 + (n2.y - 0.5) * 0.6) * ${f(P.key)};
    let fold = clamp(1.0 + fd * 0.9 + stkA * 0.9 * flowK, 0.35, 1.9);
    let sk = A.y * A.y * 6.0; let ky = A.z * A.z * 6.0;
    let vis = A.w;

    let thin = exp(-s * 0.8);
    let direct = exp(-ky) * ph * fold * (0.85 + 0.5 * thin);
    let multi = (0.36 * exp(-ky * 0.5) * ph2 + 0.16 * exp(-ky * 0.25)) * mix(1.0, fold, 0.6);

    let rimL = thin * exp(-ky * 0.6) * 0.35 * sat(fold - 0.4);
    let c = sky * (0.35 + 0.75 * exp(-sk * 0.8)) * mix(0.55, 1.25, exp(-ky * 0.9)) * mix(1.0, fold, 0.6)
      + sun * (0.1 + 0.9 * vis) * (direct + multi + rimL)
      + bo * (0.35 + 0.65 * exp(-sk));
    let al = 1.0 - exp(-s * ds);
    L += T * al * c; wz += T * al * tt; ws += T * al; T *= 1.0 - al;
  }
  if ws < 1e-4 { return; }

  let op = (1.0 - T) / 0.88; let oq = min(op, 1.0);
  let cov = ${f(P.cap)} * (1.0 - exp(-oq * 1.5 / ${f(P.cap)}));
  let k = cov / (1.0 - T);
  (*acc).L += (*acc).T * L * k; (*acc).w += (*acc).T * wz * k; (*acc).T *= 1.0 - cov;
}
fn fx_dspan(ro: vec3f, rd: vec3f, far: f32) -> vec2f {
  if fx_du.o.w <= 0.0 { return vec2f(1, 0); }
  let o = ro - fx_du.o.xyz; let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let a = -o * inv; let b = (fx_DSZ - o) * inv; let lo = min(a, b); let hi = max(a, b);
  return vec2f(max(max(lo.x, lo.y), max(lo.z, 0.0)), min(min(hi.x, hi.y), min(hi.z, far)));
}`
  );
};

export async function createDust(E, R, bursts, lib, phys, noise) {
  const P = LOOK;
  const g = E.g,
    Q = E.device.queue,
    dur = E.duration || 30,
    seed = (E.seed ?? 1) | 0;
  const comp = (n, c) => E.compute(n, c);
  const direct = (E.lightConfig?.sun?.[1] ?? 0) > 0.18 && /fn\s+lightSunVisibility\s*\(/.test(lib);
  const eps = episodes(bursts, dur);
  const has = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(lib);
  const surf = has('lightSurfaceVis');
  const AM = E.materials?.albedoMap,
    amap = AM?.tex && AM.size && AM.tex.layers > (AM.layer ?? 0) ? AM : null;
  const ground = groundFn(E);
  const pipes = eps.length
    ? Promise.all([
        comp(
          'dust-mix',
          DUST_DECL +
            /* wgsl */ `
@in uniform fx_du: fx_DU; @in smp sLin; @in tex3 cache; @in ro km: array<u32>;
@out tex3 oa: rgba16float; @out tex3 om: rgba16float;
const D = vec3i(${NX}, ${NY}, ${NZ}); const DF = vec3f(D); const E = D / 2;
fn tri(k: u32, x: vec3f) -> f32 { let tile = vec3f(f32((k / ${TILES}u) * ${NX}u), 0, f32((k % ${TILES}u) * ${NZ}u));
  let v = textureSampleLevel(cache, sLin, (tile + clamp(x, vec3f(0.5), DF - 0.5)) / vec3f(textureDimensions(cache)), 0.0).x;
  return v * v * 1.5;
  }
fn mo4(k: u32, c: vec3i, j: u32) -> vec4f {
  let q = clamp(c, vec3i(0), E - 1); let i = u32((q.z * E.y + q.y) * E.x + q.x);
  return unpack4x8unorm(km[(k * ${(NX * NY * NZ) / 8}u + i) * 2u + j]);
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let c = vec3i(gid); let k0 = u32(fx_du.k.x); let k1 = k0 + 1u; let a = fx_du.k.y; let h = c / 2;
  let first = all((c & vec3i(1)) == vec3i(0));
  let m0 = mo4(k0, h, 0u); let m1 = mo4(k1, h, 0u);
  if m0.w + m1.w <= 0.0 { textureStore(oa, c, vec4f(0)); if first { textureStore(om, h, vec4f(0)); } return; }
  let x = vec3f(c) + 0.5; let vc = (mix(m0.xyz, m1.xyz, a) * 2.0 - 1.0) * ${f((VMAX * KEYDT) / CELL)};
  var d = mix(tri(k0, x - vc * a), tri(k1, x + vc * (1.0 - a)), a);
  let mv = mix(mo4(k0, h, 1u), mo4(k1, h, 1u), a);
  if d > 0.005 {
    let p = x * ${f(CELL)}; let rel = p.xz - fx_du.e.xz; let r = length(rel) + 1e-3;

    let ang = atan2(rel.y, rel.x + 1e-4) + fx_du.v.w; let run = r - fx_du.e.w * 1.5;
    let wob = sin(ang * 3.0 + run * 0.21) * 1.3 + sin(ang * 5.0 - run * 0.33 + 1.7) * 0.7;
    let lane = 0.5 + 0.36 * sin(ang * ${f(Math.round(L_.lanes))} + wob) + 0.2 * sin(ang * ${f(Math.round(L_.lanes) * 2 - 3)} - wob * 1.4 + 2.0);
    let seg = 0.5 + 0.5 * sin(run * 0.55 + ang * 4.0 + wob * 2.0);
    let open = smoothstep(0.3, 0.72, lane + (seg - 0.5) * 0.35);
    d *= mix(1.0, mix(1.0 - ${f(L_.breakup)}, ${f(L_.laneGain)}, open), smoothstep(3.0, 8.0, r));

    let g0 = mv.w * fx_DSZ.y; let gy = g0 + max(fx_du.c.y - fx_du.o.y - g0 - 3.0 - 0.15 * r, 0.0) * 0.9;
    let toEye = fx_du.v.xz - fx_du.g.xz; let el = max(length(toEye), 1e-3); let ed = toEye / el;
    let gq = p.xz - fx_du.g.xz; let front = dot(gq, ed); let side = dot(gq, vec2f(-ed.y, ed.x));

    let cw = rel - rel / r * fx_du.e.w * 0.8;
    let clump = sin(cw.x * 0.62 + cw.y * 0.41 + fx_du.v.w + 0.8 * sin(cw.y * 0.3 - cw.x * 0.2)) * 0.65 + sin(cw.y * 1.3 - cw.x * 1.1 - fx_du.v.w * 2.0) * 0.35;
    let top = max(fx_du.k.z * (0.85 + 0.3 * open) * (0.9 + 0.2 * seg) * (1.0 + ${f(L_.clumps)} * clump), 1.5);
    d *= 1.0 - smoothstep(top * 0.45, top * 1.25, p.y - gy);
    d *= 1.0 + ${f(L_.clumps * 0.6)} * clump;

    let skirt = mix(0.8, 1.0, smoothstep(0.0, 0.8, p.y - fx_du.g.y));
    let wobble = (lane - 0.5) * 4.0 + clump * 2.0;
    d *= 1.0 - fx_du.g.w * skirt * smoothstep(-3.0, 1.0, front) * (1.0 - smoothstep(4.0, 14.0, abs(side) + wobble));

    let below = fx_du.g.y - p.y + clump * 0.8 + (lane - 0.5);
    d *= 1.0 - 0.9 * smoothstep(-2.0, 5.0, front) * smoothstep(0.0, 2.0, below) * (1.0 - smoothstep(14.0, 24.0, abs(side)));
    d *= 1.0 - smoothstep(1.0, 4.0, below);
    if fx_du.b.w > 0.0 { d *= 1.0 - 0.45 * smoothstep(-1.0, 5.0, front + wobble * 0.5); }

    if fx_du.b.w < 0.0 {
      let ahead = dot(gq, fx_du.b.xy) + wobble * 0.6; let brink = fx_du.g.y - g0 + clump;
      d *= 1.0 - 0.85 * smoothstep(4.0, 11.0, ahead);
      d *= 1.0 - smoothstep(2.0, 6.0, brink) * mix(0.6, 1.0, smoothstep(-6.0, 2.0, ahead));
    }

    var keep = 1.0;
    for (var i = 0; i < 4; i++) {
      let F4 = fx_du.ft[i]; if F4.w <= 0.0 { continue; }
      let q = p - F4.xyz; let fe = fx_du.v.xz - F4.xz; let fd = fe / max(length(fe), 1e-3);
      let al = dot(q.xz, fd); let ac = abs(dot(q.xz, vec2f(-fd.y, fd.x)));
      let rad = ${f(L_.footRadius)} * (1.0 + 0.04 * max(al, 0.0));
      let cor = (1.0 - smoothstep(rad * 0.6, rad * 2.0, ac + (lane - 0.5) * 2.0 + clump)) * smoothstep(-1.8, -0.4, al);
      keep = min(keep, 1.0 - F4.w * cor * skirt);
    }

    if fx_du.q.z > 0.0 {
      let rv = p - fx_du.r.xyz; let hr = max(fx_du.q.x, 0.5); let rq = length(rv.xz);
      let hc = vec2f((rq - (fx_du.r.w - hr * 0.4)) / 1.6, (rv.y - hr * 0.85)) / hr; let rho = length(hc);
      let th = atan2(hc.y, hc.x + 1e-4);
      let spiral = 0.5 + 0.5 * sin(th + rho * 4.5 + fx_du.q.y * 2.5 + clump);
      let w = fx_du.q.z * (1.0 - smoothstep(0.9, 1.8, rho));
      d *= mix(1.0, 0.6 + 0.7 * spiral, w * 0.6);
    }
    d = min(d * keep, 1.5);
  }

  if fx_du.s.w > 0.0 { let q = x * ${f(CELL)} - fx_du.s.xyz; let fw = fx_du.b.xy;
    let z = vec2f(dot(q.xz, fw) / 6.5, dot(q.xz, vec2f(-fw.y, fw.x)) / 4.5);
    d *= 1.0 - fx_du.s.w * (1.0 - smoothstep(0.7, 2.2, dot(z, z))) * smoothstep(0.3, 1.8, q.y); }
  textureStore(oa, c, vec4f(d, 0, 0, 0));
  if first {

    let pm = x * ${f(CELL)}; var keepO = 1.0;
    if d < 0.02 && (pm.y - fx_du.g.y > fx_du.k.z * 1.25 * 1.6 + 2.5) { keepO = 0.0; }
    textureStore(om, h, vec4f((mv.xyz * 2.0 - 1.0) * ${f(DMAX)}, keepO)); }
}`,
        ),
        comp(
          'dust-light',
          (direct ? lib : '') +
            DUST_DECL +
            /* wgsl */ `
@in uniform fx_du: fx_DU; @in smp sLin; @in tex3 A; @out tex3 O: rgba8unorm;
fn tr(p: vec3f, d: vec3f) -> f32 { var s = 0.0; var t = 0.3; var st = 0.6;
  for (var i = 0; i < 6; i++) {
    let q = (p + d * (t + 0.5 * st)) / fx_DSZ;
    if all(q > vec3f(0)) && all(q < vec3f(1)) { s += textureSampleLevel(A, sLin, q, 0.0).x * st; } t += st; st *= 1.45;
  }
  return s;
  }
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let c = vec3i(gid); let p = (vec3f(c) + 0.5) * ${f(CELL)}; let d = textureLoad(A, c, 0).x;
  if textureSampleLevel(A, sLin, (p + vec3f(0.3)) / fx_DSZ, 0.0).x + d + textureSampleLevel(A, sLin, (p - vec3f(0.3)) / fx_DSZ, 0.0).x < 0.012 { textureStore(O, c, vec4f(0)); return; }
  let k = ${f(P.sig * P.sh)} * fx_du.o.w; ${direct ? 'let vis = lightSunVisibility(p + fx_du.o.xyz);' : 'let vis = 1.0;'}
  let up_ = (textureSampleLevel(A, sLin, (p + vec3f(0, 1.2, 0)) / fx_DSZ, 0.0).x + textureSampleLevel(A, sLin, (p + vec3f(0, 3.0, 0)) / fx_DSZ, 0.0).x) * 1.6;
  let e = sqrt(clamp(vec2f(up_, tr(p, fx_du.l.xyz)) * k / 6.0, vec2f(0), vec2f(1)));
  textureStore(O, c, vec4f(sqrt(d / 1.5), e, vis));
}`,
        ),
        comp(
          'dust-probe',
          lib +
            DUST_DECL +
            /* wgsl */ `
@in uniform fx_du: fx_DU; @in rw o: array<vec4f>;${amap ? ` @in ${amap.tex.layers > 1 ? 'texA' : 'tex'} gmap;` : ''}
var<workgroup> ws: array<vec4f, 18>;
@compute @workgroup_size(6) fn main(@builtin(local_invocation_index) id: u32) {
  let c = fx_du.c.xyz; let rd = normalize(c - F.eye.xyz); let an = f32(id) * 1.0472 + 0.4;
  let e = vec3f(cos(an), 0, sin(an));

  var gA = ${v3(P.alb)};
  ${
    amap
      ? `var acc = vec3f(0); for (var i = 0; i < 4; i++) { let b = f32(i) * 1.5708 + 0.4; let xz = c.xz + vec2f(cos(b), sin(b)) * 5.0;
    let u = textureSampleLevel(gmap, sLin, (xz - vec2f(${f(amap.center?.[0] || 0)}, ${f(amap.center?.[1] || 0)})) / ${f(amap.size)} + 0.5, ${amap.tex.layers > 1 ? (amap.layer | 0) + ', ' : ''}${(amap.lod ?? 3).toFixed(1)}).rgb; acc += u * u / 4.0; }
  gA = mix(min(acc, vec3f(0.13)), gA, 0.65);`
      : ''
  }
  let alb = mix(gA * mix(vec3f(1), vec3f(1.42, 1.36, 1.32), 0.7) * ${f(P.lift)}, vec3f(0.85, 0.87, 0.9), fx_du.c.w);
  ${
    surf
      ? `//
  let n = normalize(mix(vec3f(0, 1, 0), SUN, 0.2));
  let p = c + e * (6.0 + f32(id) * 2.5) + vec3f(0, 0.6 + f32(id & 1u) * 2.0, 0);
  var sp = surfacePoint(p, vec3f(0, 1, 0), 0.0, SURFACE_GROUND); sp.fp = 0.2;
  var m = defaultMaterial(n); m.albedo = alb; m.rough = 0.95; m.spec = 0.0;
  let r1 = lightSurfaceVis(sp, m); m.sunOcc = 0.0; let b1 = lightSurfaceVis(sp, m).rgb; m.indirect = 0.0;
  let a1 = lightSurfaceVis(sp, m).rgb;
  ws[id * 3u] = vec4f(a1, 0); ws[id * 3u + 1u] = vec4f(max(b1 - a1, vec3f(0)), 0); ws[id * 3u + 2u] = vec4f(max(r1.rgb - b1, vec3f(0)) / max(r1.a, 0.3), 0);`
      : `var m = defaultMedium(); m.extinction = 0.3; m.g = 0.3; m.albedo = alb * 1.6;
  let L = lightProbe(c + e * 8.0 + vec3f(0, 3, 0)); var Z = L; Z.sunVis = 0.0; Z.sky = vec3f(0); Z.bounce = vec3f(0);
  let z0 = lightMedia(Z, rd, m);
  var K = Z; K.sky = L.sky; var B = Z; B.bounce = L.bounce; var S = Z; S.sunVis = 1.0;
  ws[id * 3u] = vec4f(max(lightMedia(K, rd, m) - z0, vec3f(0)), 0); ws[id * 3u + 1u] = vec4f(max(lightMedia(B, rd, m) - z0, vec3f(0)), 0); ws[id * 3u + 2u] = vec4f(max(lightMedia(S, rd, m) - z0, vec3f(0)), 0);`
  }
  workgroupBarrier();
  if id == 0u { var sky = vec3f(0); var bo = vec3f(0); var sun = vec3f(0);

    for (var i = 0u; i < 6u; i++) {
      sky += ws[i * 3u].rgb / 6.0; bo += ws[i * 3u + 1u].rgb / 6.0; sun = max(sun, ws[i * 3u + 2u].rgb);
    }
    o[0] = vec4f(sky * ${f(P.amb)}, 0); o[1] = vec4f(bo * ${f(P.bo)}, 0); o[2] = vec4f(min(sun * fx_du.l.w, SUNC), 0); }
}`,
        ),
      ])
    : [];
  pipes.catch?.(() => {});
  const t0 = performance.now();
  const { cache, km } = await bakeDust(E, eps, { ground, noise, phys, comp, seed });
  const bakeMs = performance.now() - t0;
  const [pm, pl, pp] = await pipes;
  let bm, bl, bp, tmp;
  if (eps.length) {
    tmp = g.tex(NX, NY, 'rgba16float', { d3: NZ });
    bm = pm.bind({ cache, km, oa: tmp, om: R.mot });
    bl = pl.bind({ A: tmp, O: R.live });
    bp = pp.bind({ o: R.L, gmap: amap?.tex });
  }
  const sun = E.lightConfig?.sun || [-0.8, 0.07, 0.6];
  for (const e of eps) {
    const kl = Math.hypot(sun[0], sun[2]) || 1,
      key = direct ? [sun[0], sun[1] + 0.18, sun[2]] : [(sun[0] / kl) * 0.8, 0.6, (sun[2] / kl) * 0.8],
      n = Math.hypot(...key);
    e.key = key.map((v) => v / n);
    e.peak = e.main?.t ?? e.list[0].t;
    e.src = (e.main?.p || e.c).map((v, i) => v - e.o[i]);
    e.at = e.stance ? e.stance.c.map((v, i) => v - e.o[i]) : [0, 0, 0];
    const feet = [];
    for (const b of e.list.filter((b) => b.kind === 'contact' && b.what !== 'drag').sort((a, b) => b.s - a.s))
      if (feet.length < 4 && !feet.some((q) => Math.hypot(q.p[0] - b.p[0], q.p[2] - b.p[2]) < 1.5)) feet.push(b);
    e.feet = feet.map((b) => ({ p: b.p.map((v, i) => v - e.o[i]), t: b.t, off: b.what === 'pushoff' }));
    e.mid = e.feet.length ? [0, 1, 2].map((i) => e.feet.reduce((s, q) => s + q.p[i], 0) / e.feet.length) : e.src;
    const timed = e.off !== undefined ? feet.filter((b) => b.what === 'pushoff') : feet;
    e.midT = timed.length ? Math.min(...timed.map((b) => b.t)) : e.peak;
    if (e.off !== undefined) {
      const q = E.film?.path?.(e.midT)?.forward,
        l = q && Math.hypot(q[0], q[2]);
      e.fw = e.list.find((b) => b.fwd)?.fwd || (l ? [q[0] / l, q[2] / l] : [1, 0]);
    }
  }
  const u = new Float32Array(64);
  let on = false;
  return {
    bakeMs,
    eps,
    update(fr) {
      const e = eps.find((e) => fr.t > e.t0 && fr.t < e.t0 + e.span);
      on = false;
      if (e) {
        const a = fr.t - e.t0,
          x = a / KEYDT,
          k = Math.min(e.keys - 2, Math.floor(x));
        const snap =
          e.hit !== undefined && fr.t >= e.hit && fr.t < e.hit + KEYDT - 1e-3
            ? Math.min(1, 0.1 + 1.6 * (x - k))
            : x - k;
        const fade =
          sstep(e.span, e.span - (e.off !== undefined ? 0.5 : 1.2), a) *
          (e.stance
            ? P.l0 + (P.l1 - P.l0) * sstep(0.3, 1.5 + 0.3 * (e.gap ?? 0), fr.t - e.stance.t)
            : e.off !== undefined
              ? L_.launchGain *
                (1 - 0.2 * sstep(0.7, 1.5, fr.t - e.off) - 0.85 * sstep(e.clear * 0.55, e.clear, fr.t - e.off))
              : 1);
        const ag = fr.t - e.peak,
          burst = e.main && ag > 0 ? P.push * (1 - Math.exp(-ag / 1.1)) + 1.2 * ag : 0,
          st = e.stance;
        u.set([
          ...e.o,
          fade,
          e.k0 + k,
          snap,
          e.off !== undefined ? L_.topLaunch : L_.topLand,
          sstep(0.3, 2.2, ag),
          ...e.key,
          direct ? P.sun : 1,
          e.wind[0] * a,
          a * 0.35,
          e.wind[2] * a,
          e.off !== undefined || st ? (st ? 0.8 : 1) * sstep(0.5, 1.4, ag) : 0,
          ...e.at,
          st ? 0.95 * sstep(0.0, 0.3, fr.t - st.t) : 0,
          ...(st?.fw || e.fw || [1, 0]),
          st ? 0.9 * sstep(-0.4, 0, fr.t - st.t) * (1 - 0.4 * sstep(2.5, 4.5, fr.t - st.t)) : 0,
          e.fw ? -1 : (e.gap ?? 0),
          ...e.src,
          burst,
          ...e.c,
          e.snow,
        ]);
        const eye = fr.cam?.eye,
          ok = eye && Number.isFinite(eye[0] + eye[1] + eye[2]);
        const hold = (t, off) =>
          sstep(-0.4, 0.05, fr.t - t) * (off ? 1 - sstep(L_.launchHold * 0.5, L_.launchHold, fr.t - t) : 1);
        const launch = e.off !== undefined;
        u.set(
          ok
            ? [eye[0] - e.o[0], eye[1] - e.o[1], eye[2] - e.o[2], (e.t0 * 1.37) % 6.28]
            : [e.src[0] + 50, e.src[1], e.src[2], (e.t0 * 1.37) % 6.28],
          32,
        );
        u.set(
          [...e.mid, ok && e.feet.length ? L_.nearSide * (launch ? 0.8 * hold(e.midT, true) : hold(e.midT, false)) : 0],
          36,
        );
        for (let i = 0; i < 4; i++) {
          const q = e.feet[i];
          u.set(q && ok ? [...q.p, L_.footClear * hold(q.t, q.off)] : [0, 0, 0, 0], 40 + i * 4);
        }
        const cs = st && ok && E.creature?.contacts ? E.creature.contacts(fr.t) : null;
        if (cs && cs.length >= 4) {
          const w = hold(st.t, false),
            rel = (p) => [p[0] - e.o[0], p[1] - e.o[1], p[2] - e.o[2]];
          const a = rel(cs[0].position),
            b = rel(cs[1].position),
            m = [0, 1, 2].map((k) => (a[k] + b[k]) / 2 + (k === 1 ? 0 : st.fw[k >> 1] * 2.5));
          m[1] = e.at[1];
          u.set([m[0], m[1], m[2]], 16);
          u.set([m[0], e.mid[1], m[2]], 36);
          for (let i = 0; i < 4; i++) {
            const p = rel(cs[i].position);
            p[1] = Math.min(p[1], e.at[1] + 0.5);
            u.set([...p, L_.footClear * w * (i < 2 || cs[i].planted ? 1 : 0.6)], 40 + i * 4);
          }
        } else if (launch && ok && E.creature?.contacts && fr.t < e.midT + 1.2) {
          const lc = E.creature.contacts(fr.t),
            w = hold(e.midT, true) * (1 - sstep(0.5, 1.2, fr.t - e.midT));
          if (lc && lc.length >= 4)
            for (let i = 0; i < 2; i++) {
              const p = lc[i].position;
              u.set(
                [p[0] - e.o[0], Math.min(p[1] - e.o[1], e.mid[1] + 1.5), p[2] - e.o[2], L_.footClear * w],
                40 + i * 4,
              );
            }
        }
        if (ok) {
          const dm = Math.hypot(u[36] - u[32], u[38] - u[34]);
          for (let i = 0; i < 4; i++) {
            const o = 40 + i * 4;
            if (u[o + 3] > 0) u[o + 3] *= 1 - 0.25 * sstep(0.5, 3, Math.hypot(u[o] - u[32], u[o + 2] - u[34]) - dm);
          }
        }
        let rg = null;
        for (const r of e.rings || []) if (fr.t > r.t) rg = r;
        if (rg) {
          const ra = fr.t - rg.t,
            ex = Math.exp(-ra / rg.tau),
            rf = rg.R + rg.reach * (1 - ex) + rg.coast * ra,
            hr = rg.hr * (0.6 + 0.65 * (1 - Math.exp(-ra / (rg.tau * 1.4))));
          const turned = 2.2 * (1 - Math.exp(-ra * rg.roll * 0.7)) + 0.2 * ra;
          u.set(
            [...rg.p, rf, hr, -turned, (launch ? 0.35 : 0.85) * sstep(0, 0.25, ra) * (1 - sstep(1.8, 3.2, ra)), rf],
            56,
          );
        } else u.set([...e.src, 6, 2, 0, 0, burst], 56);
        on = true;
      } else u.fill(0);
      Q.writeBuffer(R.U, 0, u);
    },
    run(cp) {
      if (!on) return;
      cp.setPipeline(pp.pipe);
      cp.setBindGroup(0, bp);
      cp.dispatchWorkgroups(1);
      cp.setPipeline(pm.pipe);
      cp.setBindGroup(0, bm);
      cp.dispatchWorkgroups(NX / 4, NY / 4, NZ / 4);
      cp.setPipeline(pl.pipe);
      cp.setBindGroup(0, bl);
      cp.dispatchWorkgroups(NX / 4, NY / 4, NZ / 4);
    },
    destroy() {
      cache.destroy();
      km.destroy();
      tmp?.destroy();
    },
  };
}
