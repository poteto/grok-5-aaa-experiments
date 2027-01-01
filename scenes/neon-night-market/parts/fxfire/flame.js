import { FRAME, VS, rpipe, cpipe, group, sbuf, tex3, dispatch, ADD, rng, c5, v3 } from './core.js';
import { eddies, RING, NOISE } from './noise.js';

export const FLAME = {
  rise: 2.3,
  ring: 0.25,
  eddy: 0.25,
  pull: 1.0,
  lean: 0.7,
  gvel: 0.2,
  life: 0.4,
  gain: 30,
  thick: 0.16,
  fill: 1.5,
  scale: 1.0,
  fine: 1.0,
  abs: 8.0,
  wid: 1.1,
  hgt: 1.05,
  lead: 0.2,
  puff: 1.0,
  low: 0.12,
  streak: 1.0,
  shut: 0.008,
  burn: 1.0,
  tsc: 0.9,
  merge: 0.25,
  curl: 1.0,
  lobe: 0.4,
  core: 1.0,
  front: 1.2,
  veins: 0.7,
  pocket: 0.5,
  envK: 1.0,
  spread: 0.0,
  thr: 0.1,
  wide: 0.0,
  fold: 0.8,
  foldF: 1.0,
  tail: 0.12,
  con: 0.7,
  rim: 0.4,
  peak: 0.3,
  bend: 0.015,
  mid: 0.6,
  s2: 0.8,
  st2: 0.7,
  bodyG: 2.5,
  up: 0.2,
  norm: 0.6,
  lick: 1.3,
  lickF: 0.72,
  hires: 0.8,
  sup: 0.05,
  spreadK: 0.8,
  calmL: 0.5,
  under: 1.0,
  thin: 0.4,
  wideL: 0.3,
  supL: 0.8,
  smoothL: 0.6,
  lsm: 0.25,
  shiftK: 0.6,
  smax_: 3.0,
  tipK: 0.1,
  tailH: 0.9,
  radial: 0.1,
  lowK: 0.35,
  heartY: 0.3,
  heartK: 0.3,
  asym: 0.6,
  vary: 0.6,
  sheetW: 0.6,
  die0: 0.1,
  die1: 0.7,
  bendL: 0.0,
  tear: 0.0,
  thrL: 0.04,
  fringe: 0.0,
  thickL: 0.0,
  cutW: 0.05,
  tailW: 0.25,
  keepV: 0.0,
  tipH: 0.45,
  sheetE: 0.12,
  rag: 0.0,
  brk: 0.0,
  brkD: 0.0,
  veil: 0.0,
  lowCov: 1.0,
  feather: 0.0,
  featherF: 1.0,
  ragE: 0.0,
  ragL: 0.0,
  rimT: 0.0,
  lick2: 1.0,
  lick3: 1.0,
  rim2: 1.0,
  lwarp: 1.0,
  taper: 0.0,
  taper0: 0.35,
  cutN: 0.03,
  ragI: 0.0,
  lowN: 0.0,
  lmean: 0.4,
  a3y: 2.4,
  l2y: 1.8,
  l3y: 2.6,
  lbreak: 0.0,
  lbreakF: 1.0,
  ldep: 0.3,
  bendH: 0.0,
  farS: 0.0,
  frontN: 0.0,
  frontH: 0.0,
  skinAt: 0.25,
  topS: 0.0,
  topS0: 0.45,
  relax: 0.0,
  relaxR: 0.0,
  turb: 0.0,
  turbF: 1.0,
  turbY: 0.7,
  swy: 0.0,
  lickL: 0.0,
  lickL1: 0.2,
  farW: 0.0,
  farU: 0.0,
  midL: 0.0,
  vol: 0.0,
  vF: 3.2,
  vY: 0.45,
  vRel: 0.6,
  vRise: 2.0,
  vErode: 0.03,
  vWarp: 0.004,
  vThr: 0.13,
  vSoft: 0.15,
  vFill: 1.0,
  vBodyG: 2.5,
  vSkin: 2.4,
  vIso: 0.38,
  vIsoW: 0.1,
  vFold: 0.6,
  vWisp: 0.3,
  vGap: 0.5,
  vGapF: 1.3,
  vGapY: 0.4,
  vGapW: 0.15,
  vGapC: 0.5,
  vRich: 0.8,
  vHeat: 0.6,
  vHeatF: 1.5,
  vBridge: 0.0,
  vBridgeK: 0.8,
  vWide: 0.0,
  vGain: 1.0,
  vCore: 0.6,
  vCalm: 0.3,
  vLate: 0.0,
  vLate0: 1.82,
  vLate1: 1.95,
  vHue: 0.37,
  vHueK: 0.0,
  vFine: 1.0,
  vUp: 0.0,
  vAbs: 8.0,
  ft: 0.0,
  ftF: 1.0,
  ftY: 0.6,
  ftD: 0.06,
  ftE: 0.0,
  ftR: 0.5,
  ftW: 0.5,
  ftH: 0.0,
  vBrN: 1.0,
  vBr0: 0.1,
  vBr1: 0.6,
  vRich2: 0.0,
  vHeatO: 0.17,
  vHeatR: 0.8,
  vWorld: 0.0,
  vRoot: 0.0,
  vRootH: 0.35,
  vRootL: 0.0,
  vTopL: 0.0,
  vSkip: 0.03,
  bowl: 0.0,
  bowlR: 0.8,
  bowlK: 0.5,
  bowlW: 0.06,
  near: 0.0,
  nearH: 0.3,
  near0: -0.05,
  near1: 0.15,
  pan: 0.0,
  panH: 0.12,
  panC: 1.0,
  panR: 1.0,
  bowlH: 9.0,
  oHeat: 0.0,
  oGap: 0.0,
  oGapW: 0.2,
  oRich: 0.0,
  root: 0.0,
  rootR: 0.5,
  rootH: 0.45,
  rootE: 0.6,
  rootB: 0.0,
  inK: 0.0,
  inR: 1.0,
  inY: 0.3,
  inW: 0.35,
  inN: 0.03,
  inD: 0.0,
};

export async function makeFlame(d, g, K, nz, lin, o = {}) {
  const grid = o.grid || [36, 44, 36],
    steps = o.steps || 72,
    bsteps = o.bsteps || 10;
  const cx = g.mean[4][0],
    cz = g.mean[4][1],
    box = [1.0, 1.15, 1.0],
    lo = [cx - 0.5, -0.03, cz - 0.5];
  const R = rng(o.seed || 4),
    NJ = 12,
    J = new Float32Array(NJ * 8),
    bx = g.mean[1][0] * 0.6,
    bz = g.mean[1][1] * 0.6;
  for (let i = 0; i < NJ; i++) {
    const a = i * 2.39996 + R() * 0.5,
      rr = 0.15 * Math.sqrt((i + 0.3) / NJ),
      big = i % 4 === 0 ? 1 : 0.45 + 0.45 * R();
    const x = Math.cos(a) * rr * 0.85,
      z = Math.sin(a) * rr * 1.1;
    J.set(
      [
        bx + x,
        bz + z,
        0.045 + 0.045 * big,
        0.75 + 0.3 * big,
        R() * 40,
        Math.max(0, 0.06 - x * 0.6) + R() * 0.05,
        6 + R() * 6,
        (0.55 + 0.6 * big) * (0.8 + 0.4 * R()),
      ],
      i * 8,
    );
  }
  const jb = sbuf(d, J);
  const SH = g.M.shape || { R: 0.21, D: 0.115, K: 2.6 };
  const BOX = `
const WR = ${c5(SH.R)}; const WD = ${c5(SH.D)}; const WK = ${c5(SH.K)};
fn toW(p: vec3f) -> vec3f {
  let d = p - vec3f(F.m0.w, F.m1.w, F.m2.w);
  return vec3f(dot(d, vec3f(F.m0.x, F.m1.x, F.m2.x)), dot(d, vec3f(F.m0.y, F.m1.y, F.m2.y)), dot(d, vec3f(F.m0.z, F.m1.z, F.m2.z)));
}
const LO = ${v3(lo)}; const BX = ${v3(box)}; const BED = vec2f(${c5(bx)}, ${c5(bz)});
`;
  const SIM = K.sub(
    FRAME +
      g.frame +
      g.fields +
      RING +
      eddies('eddy', { n: 14, l0: 0.42, l1: 0.13, ys: 0.65 }) +
      BOX +
      `
@group(0) @binding(6) var M0: texture_storage_3d<rgba16float, write>;
@group(0) @binding(7) var M1: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var M2: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var<storage, read> JB: array<vec4f>;
@group(0) @binding(10) var M3: texture_storage_3d<rgba16float, write>;
@group(0) @binding(12) var WT: texture_3d<f32>; @group(0) @binding(13) var rs: sampler;
fn wsp(q: vec3f) -> vec4f { return textureSampleLevel(WT, rs, q, 0.0) - 0.5; }
fn smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
fn pockets(sp: vec2f, te: f32, u: f32, fu: f32) -> f32 { var Z = -2.0;
  for (var j = 0; j < ${NJ}; j++) { let A = JB[j * 2]; let B = JB[j * 2 + 1];
    let pf = vn(te * B.z, B.x); let on = smoothstep(T0 - 0.02, T0 + 0.06, te + $lead - B.y);
    let s = A.w * on * (0.55 + 0.45 * fu) * mix(1.0, 0.6 + 0.8 * pf, $puff);
    let wob = vec2f(sin(te * 9.0 + B.x), cos(te * 8.0 + B.x * 1.7)) * 0.025;
    let dd = length(sp - A.xy - wob) / (A.z * $wid * (0.7 + 0.3 * fu));
    let reach = B.w * (0.5 + 0.5 * fu) * mix(1.0, 0.55 + 0.9 * pf, $puff);
    let z = s - dd * (0.5 + 0.5 * dd) - $burn * 1.1 * pow(u / max(reach, 0.1), 1.5) - (1.0 - on);
    Z = smax(Z, z, $merge);
  }
  return Z;
}

//
fn rings(p: vec3f, t: f32, ax: vec2f) -> vec3f { var v = vec3f(0); let per = 0.15; let k0 = floor((t - T0 + 0.1) / per);
  for (var i = 0; i < 4; i++) { let k = k0 - f32(i); if (k < 0.0) { break; }
    let age = t - (T0 - 0.1) - k * per - 0.06 * hs(k * 1.3); if (age < 0.0) { continue; }
    let off = vec2f(hs(k + 3.0) - 0.5, hs(k + 9.0) - 0.5) * 0.16;
    let A = normalize(vec3f(0.3 + off.x * 3.0, 1.0, off.y * 3.0));
    let s = $ring * 1.6 * smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.3, 0.5, age));
    v += ring(p, vec3f(ax.x + off.x, 0.12 + age * 1.9, ax.y + off.y), A, 0.09 + 0.05 * hs(k + 5.0) + 0.08 * age, 0.06 + 0.04 * age, s);
  }
  return v;
}
fn vel(p: vec3f, t: f32) -> vec3f {
  let h = max(p.y, 0.0); let G = guide(t, h + 0.04); let G2 = guide(t, h + 0.2);
  let rel = p.xz - G.yz; let r = length(rel);
  let rise = $rise * (0.7 + 0.45 * smoothstep(0.0, 0.4, h)) * mix(1.1, 0.8, smoothstep(0.0, 0.25, r));
  var vh = clamp((G2.yz - G.yz) / 0.16, vec2f(-0.6), vec2f(0.6)) * rise * $lean - rel * $pull * smoothstep(0.1, 0.6, h) + rel * $spread * (1.0 - smoothstep(0.0, 0.3, h));
  //
  let gv = d2l(gVel(w2(p), t)); vh += clamp(gv.xz, vec2f(-1.5), vec2f(1.5)) * $gvel;
  let amp = 0.15 + 0.85 * smoothstep(0.02, 0.4, h);
  return vec3f(vh.x, rise, vh.y) + rings(p, t, G.yz) + eddy(p - vec3f(0.25, 1.0, 0) * t * $rise * 0.8, t) * $eddy * amp;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = ${v3(grid)}; if (any(vec3f(id) >= n)) { return; }
  let p0 = LO + (vec3f(id) + 0.5) / n * BX; let t = F.eye.w;
  var p = p0; var age = 0.0; let dt = 0.6 / ${c5(bsteps)};
  for (var i = 0; i < ${bsteps}; i++) { if (p.y <= 0.0) { break; }
    let v = vel(p, t - age); let vm = vel(p - v * dt * 0.5, t - age - dt * 0.5);
    var s = dt; if (p.y - vm.y * dt < 0.0) { s = max(p.y, 0.0) / max(vm.y, 0.05); }
    p -= vm * s; age += s;
  }
  let G0 = guide(t - age + $lead, 0.1);
  let env = gFlame(w2(p0), t).xy;
  let unused = gVap(w2(p0), t).x * 0.0;
  var lagv = unused; var envc = env; var broad = vec4f(0);
  if ($vol <= 0.0 && $oHeat + $oGap + $root > 0.0) {
    let hp = (w2(p0) * vec3f(1.0, 0.65, 1.0) - vec3f(0.25, 1.0, -0.2) * t * 2.2);
    let mmx = p.xz - (G0.yz * 0.6 - BED) * $shiftK;
    let vc = mix(vec3f(mmx.x, (t - age) * $rise, mmx.y), p0 - vec3f(0.25, 1.0, 0.0) * t * $vRise, $vRel);
    broad = vec4f(wsp(hp * $vHeatF + $vHeatO).w * 2.5, 0.0, wsp(vc * vec3f(1.0, $vGapY, 1.0) * $vGapF + 11.3).w, 0.0);
    if ($root > 0.0) {
      let wpq = w2(p0); let wcq = vec3f(F.m0.w, F.m1.w, F.m2.w); let wq = toW(wpq); let hq = wq.y - WD;
      let Gq = guide(t, max(p0.y, 0.1));
      let toCq = normalize(vec2f(F.eye.x - wcq.x, F.eye.z - wcq.z));
      let r0q = wcq.xz + toCq * $rootB;
      let axq = mix(r0q, w2(vec3f(Gq.y, 0.0, Gq.z)).xz, smoothstep(0.02, 0.35, hq));
      let dq = length(wpq.xz - axq) / (WR * $rootR * (1.0 + max(hq, 0.0)));
      let kq = $root * smoothstep(-0.1, 0.02, hq) * smoothstep(0.3, 0.7, power(t));
      broad.y = kq * exp(-dq * dq) * (1.0 - smoothstep($rootH * 0.5, $rootH, hq));
      broad.w = kq * exp(-dq * dq * 0.6) * (1.0 - smoothstep($rootH * 0.5, $rootH + 0.1, hq));
    }
  }
  var envr = envc * envc; envr.y = max(envr.y, select(0.0, 0.02, broad.w > 0.12));
  if ($vol > 0.0) {
    if ((0.0) > 0.0) {
      let gl_ = gFlame(w2(p0) - vec3f(0, (0.1), 0), t - (0.07)).xy; let lag = gl_ * gl_ * (0.0); lagv = lag.x;
      envc = max(env, sqrt(lag));
    }
    //
    let hp = (mix(p0, w2(p0), $vWorld) - vec3f(0.25, 1.0, mix(-0.1, -0.2, $vWorld)) * t * 2.2) * vec3f(1.0, 0.65, 1.0);
    let rise_ = vec3f(0.25, 1.0, 0.0) * t * $vRise;
    let mmx = p.xz - (G0.yz * 0.6 - BED) * $shiftK; let fm_ = vec3f(mmx.x, (t - age) * $rise, mmx.y);
    let vc = mix(fm_, p0 - rise_, $vRel);
    var tn = 0.0;
    if ((0.0) > 0.0) {
      tn = wsp(mix(fm_, p0 - rise_, $vRel * 0.6) * vec3f(1.0, (0.4), 1.0) * (1.6) + 7.7).w * 2.5;
    }
    if ((0.0) > 0.0) {
      let mq = vc * vec3f(1.0, (0.5), 1.0) * (2.2) + 4.4; let mn = wsp(mq);
      let mn2 = wsp(mq * 2.0 + mn.xyz * 0.4 + 2.2).w; tn = mn.w * 2.5 + mn2 * 1.2;
    }
    broad = vec4f(wsp(hp * $vHeatF + $vHeatO).w * 2.5, wsp(hp * 0.9 + vec3f(0.61, 0.3, 0.83)).w * 2.5, wsp(vc * vec3f(1.0, $vGapY, 1.0) * $vGapF + 11.3).w, tn);
  }
  textureStore(M3, id, broad);
  let mm = vec4f(p.x - (G0.y * 0.6 - BED.x) * $shiftK, p.z - (G0.z * 0.6 - BED.y) * $shiftK, age, power(t - age + $lead));
  textureStore(M0, id, mm);
  textureStore(M1, id, vec4f(vel(p0, t), lagv));
  var Zp = 0.0;
  if ($pocket > 0.0 && env.y > 0.05) {
    let fu = sat(max(mm.w, F.cen.w) * 1.6);
    Zp = clamp(pockets(mm.xy, t - age, age / ($life * $hgt), fu), -1.0, 1.0) * $pocket;
  }
  textureStore(M2, id, vec4f(envr, G0.w, Zp));
}
`,
  );
  const m = [0, 1, 2, 3].map(() => tex3(d, grid, 'rgba16float'));
  const DRAW = K.sub(
    FRAME +
      VS +
      g.frame +
      g.fields.replace(/binding\((\d+)\)/g, (m, i) => `binding(${+i + 10})`) +
      BOX +
      NOISE(6) +
      `
@group(0) @binding(2) var M0: texture_3d<f32>;
@group(0) @binding(3) var M1: texture_3d<f32>;
@group(0) @binding(4) var M2: texture_3d<f32>;
@group(0) @binding(5) var sm: sampler;
@group(0) @binding(8) var dep: texture_depth_2d;
@group(0) @binding(9) var WT: texture_3d<f32>; @group(0) @binding(10) var M3: texture_3d<f32>;
fn wsp(q: vec3f) -> vec4f { return textureSampleLevel(WT, rs, q, 0.0) - 0.5; }
struct O { @location(0) a: vec4f, @location(1) v: vec4f };
fn matc(m: vec4f) -> vec3f { return vec3f(m.x, (F.eye.w - m.z) * $tsc, m.y); }
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  var o: O; o.a = vec4f(0); o.v = vec4f(0);
  let fp = min(fc.xy * F.g.x, F.res.xy - 1.0); let rd = normalize(rayAt(fp)); let ro = F.eye.xyz;
  let tmax = linZ(textureLoad(dep, vec2i(fp), 0)) / dot(rd, F.f.xyz);
  let lo_ = l2(ro); let ld = d2l(rd); let inv = 1.0 / select(ld, vec3f(1e-6), abs(ld) < vec3f(1e-6));
  let ta = (LO - lo_) * inv; let tb = (LO + BX - lo_) * inv; let t_ = min(ta, tb); let u_ = max(tb, ta);
  let t0 = max(max(t_.x, t_.y), max(t_.z, 0.0)); let t1 = min(min(u_.x, u_.y), min(u_.z, tmax));
  if (t1 <= t0) { return o; }
  let st = 1.0 / ${c5(steps)} * F.x[2].y; var t = t0 + ign(fc.xy) * st;
  var E = 0.0; var Hu = 0.0; var In = 0.0; var Hh = 0.0; var T = 1.0; var Pm = 0.0; var Pk = 0.0; var Lw = 0.0;
  let now = F.eye.w; let dk = F.x[2].x; let lt = smoothstep(0.05, 0.6, dk); let die = smoothstep($die0, $die1, dk);
  let wc = vec3f(F.m0.w, F.m1.w, F.m2.w); let vl_ = smoothstep($vLate0, $vLate1, now);
  for (var i = 0; i < ${steps * 2}; i++) { if (t > t1 || T < 0.04) { break; }
    let p = lo_ + ld * t; let tc = t; t += st; let q = (p - LO) / BX;
    let en0 = textureSampleLevel(M2, sm, q, 0.0);
    if (en0.y < 0.012) { t += st; continue; }
    //
    if ($vol > 0.0 && en0.y < $vBridge * 0.5 * $vBr0 + $vSkip && en0.x < $vSkip) { continue; }
    var ob = vec4f(0); if ($oHeat + $oGap + $root > 0.0) { ob = textureSampleLevel(M3, sm, q, 0.0); }
    if (en0.y < 0.021 && $root > 0.0 && ob.y < 0.06) { continue; }
    let m = textureSampleLevel(M0, sm, q, 0.0);
    let age = m.z; let u = age / ($life * $hgt);
    let mc = matc(m) * 1.6 * $scale;
    let grow = 0.35 + 1.0 * sat(u);
    let n1 = nzs(mc);
    var n2 = n1.zwxy * 0.8; if ($vol < 0.99) { n2 = nzs(mc * 2.2 + n1.xyz * 0.08 * $curl * grow + 3.1); }
    //
    let wp = w2(p);
    var pw_ = w2(p + vec3f(n1.x, n1.w * 0.5, n1.y) * ($bend + $bendH * smoothstep(0.15, 0.6, p.y)) * (grow + die * $bendL));
    //
    var w1 = vec4f(0); var w2v = vec4f(0); var bd = vec4f(0); var hn = 0.0; var calm = 0.0; var vx = 0.0;
    var vfold = 0.0;
    if ($vol > 0.0) {
      let vc = mix(vec3f(m.x, (now - age) * $rise, m.y), p - vec3f(0.25, 1.0, 0.0) * now * $vRise, $vRel);
      bd = textureSampleLevel(M3, sm, q, 0.0); hn = bd.x;
      calm = sat($vCalm * (0.5 + 0.8 * bd.y) + 0.6 * dk);
      let sc = vec3f(1.0, $vY, 1.0) * $vF;
      w1 = wsp(vc * sc); w2v = wsp(vc * sc * 2.3 + 3.1);
      pw_ += d2w(w1.xyz + w2v.xyz * 0.5 * (1.0 - 0.85 * calm)) * $vWarp * 2.5;
    }
    let g0 = gFlame(pw_, now).xy; var en = g0 * g0; let gf = gFine(pw_, now).xy;
    en.x = mix(en.x, gf.x, $hires * (1.0 - $smoothL * lt));
    if ($vol > 0.0) {
      let det = 1.0 - 0.85 * calm;
      vfold = gf.y; vx = en.x;
      //
      if ((0.0) > 0.0) {
        let lx = textureSampleLevel(M1, sm, q, 0.0).w; en.y = max(en.y, en0.y * 0.95); vx = max(vx, lx * 0.9);
        en.x = max(en.x, lx);
      }
      let er = (w1.w * mix(1.0, 0.6, calm) + (w2v.w * 0.6 + w2v.z * 0.3) * det * $vFine) * 2.5;
      vx = mix(vx, en.y * 1.15, sat($vWide + (0.0) * vl_));
      vx += er * $vErode * smoothstep(0.0, 0.25, vx + en.y * 0.5);
      //
      if ((0.0) > 0.0) { vx += (bd.w * 0.12 + en0.w * 0.08) * (0.0) * grow * smoothstep(0.05, 0.5, en.y); }
    }
    let Zp = en0.w;
    let upk = 1.0 + ($up + $farU * F.x[2].z) * smoothstep(0.2, 0.7, p.y);
    let x0 = mix(en.x, en.y * 1.15, sat($wide + $farW * F.x[2].z + $wideL * lt)) * $envK * upk;
    //
    let tg = (0.8 - abs(n1.z)) * 0.6 + (0.8 - abs(n2.x)) * 0.4;
    var x = x0 + (tg * 0.35 * $lobe + n2.y * 0.06 * $fine + Zp * 0.12) * grow * smoothstep(0.05, 0.5, en.y);
    //
    let tear = (n1.y * 0.6 + n2.w * 0.5 + n2.z * 0.3);
    x += tear * $tear * die * smoothstep(0.0, 0.3, x0 + en.y) * (0.6 + 0.8 * smoothstep(0.1, 0.6, p.y));
    //
    var rt2 = 0.0;
    if (ob.w > 0.08) { rt2 = textureSampleLevel(M3, sm, q + vec3f(n1.x, n1.w * 2.0, n1.y) * 0.035 / BX, 0.0).y;
      x = max(x, rt2 * (0.55 + tg * 0.5 + n2.y * 0.1)); en.y = max(en.y, rt2 * 0.6);
    }
    let th = $thr + $thrL * dk;
    var dens = smoothstep(th - $fringe, th + $thick * (1.0 + $thickL * die), x);
    var vbr = 0.0; var vsp = 0.0;
    if ($vol > 0.0) { let vth = $vThr + $thrL * dk; var vd = smoothstep(vth, vth + $vSoft, vx);
      //
      vbr = smoothstep($vBr0, $vBr1, en.y + w1.w * 0.25) * $vBridge * (0.5 + 0.5 * vl_ + (1.0 - vl_) * $vUp);
      if ((0.0) > 0.0 || (0.0) > 0.0) {
        let Gs = guide(now, p.y); let rs_ = length(p.xz - Gs.yz + w1.xy * 0.1 * (0.5)) / max(Gs.w * (1.2), 0.05);
        vsp = exp(-rs_ * rs_) * smoothstep((0.1) - 0.1, (0.1) + 0.1, p.y) * (1.0 - smoothstep((0.6) * 0.5, (0.6), p.y + hn * 0.08)) * sat(F.cen.w * 1.3);
        vbr = max(vbr, vsp * (0.0) * smoothstep(0.03, 0.3, en.y));
      }
      if ((0.0) > 0.0) {
        //
        let wq = toW(wp); let Gs2 = guide(now, p.y); let hs2 = wq.y - WD;
        let toC2 = normalize(vec2f(ro.x - wc.x, ro.z - wc.z));
        let root = wc.xz + toC2 * (-0.04);
        let ax2 = mix(root, w2(vec3f(Gs2.y, 0.0, Gs2.z)).xz, smoothstep(0.0, 0.3, hs2));
        let rs2 = length(wp.xz - ax2 + w1.xy * 0.12) / (WR * (0.6));
        let col = exp(-rs2 * rs2) * smoothstep(-0.08, 0.04, hs2) * (1.0 - smoothstep((0.5) * 0.5, (0.5), hs2 + hn * 0.1 + w1.w * 0.3)) * sat(power(now) * 1.4);
        vbr = max(vbr, col * (0.0) * mix(1.0, smoothstep(0.02, 0.25, en.y), (0.5)));
      }
      vd = max(vd, sat(vbr));
      dens = mix(dens, vd, $vol);
    }
    let sp_ = $sup + $supL * dk; dens *= smoothstep(sp_ * 0.5, sp_ * 1.5 + 1e-4, en.y);
    //
    let wl = toW(wp); let rr0 = length(wl.xz);
    //
    let lim = WR * 0.95 + max(wl.y - WD, 0.0) * $spreadK;
    dens *= mix(1.0, smoothstep(WD - 0.07, WD + 0.03, wl.y + n1.w * 0.02), $under * smoothstep(WR * 0.9, WR * 1.1, rr0));
    dens *= 1.0 - smoothstep(lim - $cutW, lim + $cutW * 1.3, rr0 + n1.x * $cutN + n2.w * $cutN * 0.4 * step(0.031, $cutN));
    dens *= 1.0 - smoothstep(0.0, $tailW, p.y - mix(1.1, 0.25, min(dk * $tailH, 1.0)) + n1.w * 0.08 + tear * 0.06 * $tear * 3.0);
    //
    if ($bowl > 0.0) { let hb_ = wl.y - WD; let bl_ = WR * $bowlR + max(hb_, 0.0) * $bowlK + n1.x * 0.025 + w1.w * 0.05;
      dens *= mix(1.0, 1.0 - smoothstep(bl_ - $bowlW, bl_ + $bowlW, rr0), $bowl * (1.0 - smoothstep($bowlH * 0.5, $bowlH, hb_ + n1.w * 0.04)));
    }
    var nr_ = 1.0;
    if ($near > 0.0) {
      let toC = normalize(vec2f(ro.x - wc.x, ro.z - wc.z)); let sd_ = dot(wp.xz - wc.xz, toC) + n1.y * 0.03;
      nr_ = 1.0 - $near * smoothstep($near0, $near1, sd_) * (1.0 - smoothstep($nearH * 0.4, $nearH, wl.y - WD));
      dens *= nr_;
    }
    if (dens < 0.002) { continue; }
    var e = 0.0;
    if ($vol < 0.99 || (0.0) > 0.0) {
      let body = pow(sat((x - th) / (1.0 - th)), $bodyG);
      let sh = (x - th - $skinAt) / $tail;
      let skin = exp(-sh * sh) * mix(1.0, smoothstep(-0.8, 1.0, n1.z * 0.8 + n2.x * 0.6) * 1.6, $frontN) * (1.0 - $frontH * smoothstep(0.25, 0.6, p.y));
      let crease = pow(sat(1.0 - abs(n2.z + n1.x * 0.5) * 1.2), 3.0);
      e = dens * ($fill * body + $front * skin + $veins * crease * (0.3 + body) * (1.0 - 0.7 * lt * (1.0 - $keepV)));
      e += dens * rt2 * $rootE * (0.5 + body);
      e *= exp(clamp(n1.w * 0.5 * $streak, -1.5, 1.5) * (1.0 - 0.6 * lt * (1.0 - $keepV))) * exp($core * (clamp(en.y * 1.5, 0.0, 1.2) - 0.5) * 0.6) * exp(-$norm * (min(en.y, 1.0) - 0.35)) * upk;
      if ($oHeat + $oGap > 0.0) {
        //
        e *= exp(clamp($oHeat * ob.x + $oRich * n2.w, -1.5, 1.5));
        e *= mix(1.0, smoothstep(-$oGapW, $oGapW, ob.z + n1.w * 0.08), $oGap * (1.0 - 0.7 * smoothstep(0.3, 0.8, en.y)));
      }
    }
    if ($vol > 0.0) {
      let det = 1.0 - 0.85 * calm;
      let vb = pow(sat((vx - $vThr) / (1.0 - $vThr)), $vBodyG);
      let iw = $vIsoW * (1.0 + 1.2 * calm); let s1 = (vx - $vIso) / iw; let s2_ = (vx - 0.7) / $vIsoW;
      let sk = exp(-s1 * s1) * (1.0 - 0.45 * calm);
      let rg = 1.0 - abs(fract((vfold + w2v.w * 0.08 * det) * 1.5) * 2.0 - 1.0);
      let sheet = pow(rg, 3.5) * det;
      let wr = sat(1.0 - abs(w2v.w * 1.6 + w2v.z * 0.64) * 2.5);
      var ve = dens * ($vFill * vb + $vSkin * sk + 0.25 * exp(-s2_ * s2_) * det + $vFold * sheet * (0.3 + vb) + $vWisp * det * wr * wr * wr * (0.2 + vb));
      let mass_ = smoothstep(0.2, 0.8, en.y);
      if ($vGap > 0.0) { let gn = bd.z + w1.w * 0.4 - (0.0);
        ve *= mix(1.0, smoothstep(-$vGapW, $vGapW, gn + (vb - 0.4) * 0.25), $vGap * (1.0 - 0.8 * calm) * (1.0 - dk) * (1.0 - $vGapC * mass_) * (1.0 - $vLate * vl_) * mix(1.0, smoothstep(0.1, 0.6, p.y), (0.0)));
      }
      ve *= exp($vHeat * hn) * exp($vRich * (hn * $vHeatR + w1.w * 2.5 + w2v.w * 1.2 * $vFine + (sheet - 0.3) - 0.2));
      ve *= exp($vRich2 * (w2v.w * 2.5 + w2v.x * 1.5));
      ve += dens * vbr * $vBridgeK * exp(clamp((w1.w * 2.0 + w2v.w * 1.0 + hn * 0.5) * $vBrN, -1.5, 1.5));
      ve *= exp((0.0) * vsp);
      //
      let rt_ = 1.0 - smoothstep($vRootH, $vRootH + 0.25, p.y + hn * 0.05);
      ve *= exp(($vRoot + $vRootL * vl_) * rt_ * smoothstep(0.05, 0.4, en.y) - $vTopL * vl_ * smoothstep(0.35, 0.7, p.y));
      //
      ve *= exp((0.0) * (smoothstep((0.1), (0.7), en.y) - 0.5));
      ve *= exp(clamp((0.0) * bd.w, -2.0, 2.0));
      ve *= exp($vCore * (clamp(en.y * 1.5, 0.0, 1.2) - 0.6)) * exp(-$norm * (min(en.y, 1.0) - 0.35)) * upk * $vGain;
      //
      if ((0.0) > 0.0) { ve = mix(ve, e * (1.0) * pow(clamp((ve + 0.05) / (e + 0.05), 0.1, 6.0), (1.0)), (0.0)); }
      e = mix(e, ve, $vol);
    }
    {
      let Gp = guide(now, p.y); let rr = length(p.xz - Gp.yz) / max(Gp.w * 1.5, 0.07);
      e *= exp(-($radial + $taper * smoothstep($taper0, $taper0 + 0.4, p.y)) * min(rr * rr, 3.0));
      let hy = (p.y - $heartY) / 0.25; e *= exp($heartK * exp(-hy * hy - rr * rr));
    }
    e *= 1.0 - $tipK * smoothstep($tipH, $tipH + 0.35, p.y + n1.w * 0.06);
    var inn = 0.0;
    if ($inK > 0.0) {
      let Gi = guide(now, p.y); let ai = Gi.yz;
      let ri = length(p.xz - ai + (n1.xy + n2.zw * 0.4) * $inN) / (max(Gi.w * 1.5, 0.08) * $inR);
      let yi = (p.y - $inY) / $inW;
      inn = exp(-ri * ri - yi * yi * select(0.5, 1.0, yi > 0.0));
      inn = mix(inn, inn * 0.5 + 0.5 * smoothstep(0.2, 0.8, en.y), $inD);
    }
    let lowf = mix(smoothstep(0.0, $low + 0.08, wl.y - WK * min(rr0 * rr0, WR * WR) + (n1.z + n2.w * 0.5) * $lowN), 1.0, smoothstep(WR * 0.9, WR * 1.25, rr0));
    e *= $gain * mix($lowK, 1.0, lowf) * smoothstep(tmax, tmax - (0.04), tc);
    if ((0.0) > 0.0) {
      e *= mix(1.0, smoothstep(0.0, (0.15), tmax - tc), (0.0) * (1.0 - smoothstep(0.1, 0.4, wl.y - WD)));
    }
    let eq = abs(q * 2.0 - 1.0); e *= 1.0 - smoothstep(0.85, 1.0, max(max(eq.x, eq.z), q.y * 2.0 - 1.0));
    let w = e * st * T; E += w; Pk = max(Pk, e * T); Hh += w * sat(en.y * 1.6); Pm += tc * w; Lw += w * lowf;
    Hu += w * sat($vHue + hn * 0.3); In += w * inn;
    T *= exp(-dens * st * mix($abs, $vAbs, $vol));
  }
  if (E <= 1e-4) { return o; }
  //
  let tm = Pm / max(E, 1e-5); let heat = Hh / max(E, 1e-5); let lowm = Lw / max(E, 1e-5);
  let E0_ = E; E = mix(E, Pk * 0.08, $peak);
  let pm0 = lo_ + ld * tm; let G = guide(now, pm0.y);
  let nrm = normalize(vec3f(F.f.x, 0, F.f.z)); let nl = d2l(nrm);
  let ax = vec3f(G.y, pm0.y, G.z);
  let tp = dot(ax - lo_, nl) / max(dot(ld, nl), 0.2);
  let ts = mix(tm, tp, mix($mid, 1.0, $midL * smoothstep(0.0, $lickL1, dk)));
  let ps = lo_ + ld * ts; let qs = clamp((ps - LO) / BX, vec3f(0), vec3f(1));
  var ms = textureSampleLevel(M0, sm, qs, 0.0);
  //
  if ($relax > 0.0) { let Gr = guide(now - ms.z + $lead, 0.1); let ideal = ps.xz - (Gr.yz * 0.6 - BED) * $shiftK;
    ms = vec4f(mix(ms.xy, ideal, $relax), mix(ms.z, max(ps.y, 0.0) / $rise, $relaxR), ms.w);
  }
  let us = sat(ms.z / ($life * $hgt)); let gs = 0.4 + 0.9 * us;
  let far = F.x[2].z; let fsc = 1.0 - $farS * far;
  let c = vec3f(ms.x, (now - ms.z) * $st2, ms.y) * 1.8 * $s2 * fsc;
  let a1 = nzs(c + 11.0);
  let a2 = nzs(c * 1.7 + a1.xyz * 0.12 * $fold * gs + 4.0);
  let a3 = nzs(c * vec3f(3.6, $a3y, 3.6) + (a1.zxy * 0.1 + a2.xyz * 0.07) * $fold * gs + 9.0);
  let cr1 = sat(1.0 - abs(a2.x + a3.y * 0.25) * 1.1); let cr2 = sat(1.0 - abs(a3.x + a2.y * 0.4) * 1.3);
  //
  let side = normalize(vec3f(-nl.z, 0, nl.x));
  let across = dot(vec3f(ms.x, 0, ms.y), side) + dot(vec3f(ms.x, 0, ms.y), nl) * $ldep;
  let lq = vec3f(across * 4.0 * $lickF * fsc + (a1.x * 0.25 + a2.y * 0.12) * $fold * $lwarp * gs, (now - ms.z) * 1.3 * $foldF * fsc + a1.y * 0.1 * ($lwarp - 1.0) * gs + a2.x * $swy * gs, 0.37);
  let l1 = nzs(lq); let l2_ = nzs(lq * vec3f(2.3, $l2y, 1.0) + vec3f(l1.y * 0.08, 0, 0) + 2.0);
  let l3 = nzs(lq * vec3f(5.0, $l3y, 1.0) + vec3f(l2_.z * 0.06, 0, 0) + 5.0);
  //
  let sm_ = 1.0 - $lsm; let q1 = l1.x + l2_.x * 0.35 * sm_ * $lick2; let q2 = l2_.y + l3.x * 0.3 * sm_ * $lick3;
  let sp1 = 1.0 - sqrt(q1 * q1 + 0.08 * $lsm); let sp2 = 1.0 - sqrt(q2 * q2 + 0.08 * $lsm);
  //
  let f1 = select(exp(q1 / ($sheetW * 1.6)), exp(-q1 * q1 / ($sheetE * $sheetW)), q1 > 0.0);
  let f2 = select(exp(q2 / ($sheetW * 1.6)), exp(-q2 * q2 / ($sheetE * $sheetW)), q2 > 0.0);
  let sheet = (f1 - $lmean) * 1.7 + (f2 - $lmean) * 0.7 * $lick2 + l3.y * 0.08 * $fine * $lick3;
  var lick = mix((sp1 - 0.3) * 1.1 + (sp2 - 0.3) * 0.5 * (1.0 - 0.5 * $lsm) * $lick2 + l3.y * 0.12 * $fine * sm_ * $lick3, sheet, $asym);
  //
  if ($lbreak > 0.0) {
    let bk_ = nzs(vec3f(across * 1.6 * $lbreakF, (now - ms.z) * 4.0 * $lbreakF, 0.83) + vec3f(a1.y * 0.1, 0, 0));
    lick = lick * mix(1.0, 0.25 + 1.25 * smoothstep(-0.9, 0.9, bk_.x), $lbreak);
  }
  //
  lick *= 1.0 - $lickL * smoothstep(0.0, $lickL1, dk);
  let vary = mix(1.0, 0.35 + 1.1 * smoothstep(-0.8, 0.8, nzs(c * 0.45 + 21.0).y), $vary);
  //
  let a4 = nzs(c * vec3f(7.0, 4.0, 7.0) + a2.zxy * 0.15 + 17.0);
  let rag = a4.x * 0.6 + a4.y * 0.4;
  //
  var fth = 0.0;
  if ($feather > 0.0 || $ragE > 0.0) {
    let fq = vec3f(across * 22.0 * $featherF + a2.x * 0.3, (now - ms.z) * 7.0 * $featherF, 0.21); let g1 = nzs(fq);
    let g2 = nzs(fq * vec3f(2.1, 1.7, 1.0) + 3.7); fth = g1.x * 0.6 + g2.y * 0.4 + rag * 0.3;
    if ($ragI > 0.0) { fth = mix(fth, a3.w * 0.7 + a4.z * 0.5, $ragI); }
  }
  let rimw = 1.0 - smoothstep(0.2, 0.75, heat);
  E *= exp2(clamp(fth * $ragE * (0.3 + 0.7 * rimw) * (1.0 + $ragL * die), -3.0, 2.0));
  var S = (a1.w * 0.5 + a2.w * 0.5) * $con + (cr1 * cr1 - 0.3) * 1.3 * $rim + (cr2 * cr2 * cr2 - 0.15) * 0.8 * $rim * $rim2 + lick * $lick + rag * $rag + fth * $feather;
  //
  if ($turb > 0.0) { let tq = vec3f(ms.x, (now - ms.z) * $rise * $turbY, ms.y) * 2.6 * $turbF * fsc;
    let b1 = nzs(tq + 31.0); let b2 = nzs(tq * 2.1 + b1.xyz * 0.1 + 7.0); let b3 = nzs(tq * 4.3 + b2.zxy * 0.08 + 13.0);
    S += ((0.8 - abs(b1.x)) * 0.9 + (0.8 - abs(b2.y)) * 0.6 + b3.z * 0.25) * $turb;
  }
  //
  var ftw = 0.0;
  if ($ft > 0.0 || $ftE > 0.0) {
    let sc = vec3f(1.0, $ftY, 1.0) * 5.0 * $ftF * fsc; var acc_ = 0.0;
    for (var k = 0; k < 3; k++) { let pk_ = lo_ + ld * (ts + (f32(k) - 1.0) * $ftD);
      let mk_ = textureSampleLevel(M0, sm, clamp((pk_ - LO) / BX, vec3f(0), vec3f(1)), 0.0);
      let cq = mix(vec3f(mk_.x, (now - mk_.z) * $rise, mk_.y), pk_ - vec3f(0.25, 1.0, 0.0) * now * $vRise, $vRel) + f32(k) * 0.37;
      let f1_ = wsp(cq * sc); let f2_ = wsp(cq * sc * 2.2 + f1_.xyz * 0.3 * $ftW + 1.7);
      let f3_ = wsp(cq * sc * 4.6 + f2_.xyz * 0.2 * $ftW + 5.1);
      let soft_ = f1_.w * 2.5 * 0.7 + f2_.w * 2.5 * 0.5 + f3_.w * 2.5 * 0.3;
      let r1 = sat(1.0 - abs(f1_.w * 2.0 + f2_.w) * 1.2); let r2 = sat(1.0 - abs(f2_.w * 2.0 + f3_.w) * 1.2);
      let rid = (r1 * r1 - 0.42) * 1.8 + (r2 * r2 - 0.42) * 1.2 + f3_.w;
      acc_ += mix(soft_, rid, $ftR);
    }
    ftw = acc_ * 0.6;
    S += ftw * $ft * mix(1.0, 0.5 + us, $ftH);
    E *= exp2(clamp(ftw * $ftE * (0.4 + 0.6 * rimw), -2.5, 2.0));
  }
  S = $smax_ * tanh(S * vary / $smax_);
  let topk = 1.0 - $topS * smoothstep($topS0, $topS0 + 0.3, ps.y); S *= topk; lick *= topk;
  S *= mix(1.0 - $calmL, 1.0, smoothstep(0.05, 0.35, ps.y));
  //
  let br = a2.z * 0.55 + a3.z * 0.45 + rag * 0.35 + lick * 0.4;
  let hole = smoothstep(-1.3, 0.9, br + (heat - 0.45) * 2.0 - (die - 0.5) * $brkD);
  E *= mix(1.0, hole, $brk * die);
  //
  var tau = 0.0; let vs0 = max(tm - 0.5, 0.0);
  for (var k = 0; k < 5; k++) {
    let vv = gVap(ro + rd * mix(vs0, tm, (f32(k) + 0.5) / 5.0), now).xy;
    tau += (vv.x * vv.x * 5.5 + vv.y * vv.y * 1.0) * (tm - vs0) / 5.0;
  }
  let veil = mix(1.0, exp(-tau), $veil * (0.4 + 0.6 * dk));
  var keep = 1.0; var keepC = 1.0;
  //
  if ($pan > 0.0) { let hw_ = toW(ro + rd * tmax); let hr_ = length(hw_.xz);
    let inp = (1.0 - smoothstep(WR * $panR * 0.9, WR * $panR * 1.15, hr_)) * (1.0 - smoothstep($panH * 0.5, $panH, hw_.y - WD + a1.x * 0.03)) * step(-0.05, hw_.y);
    keep *= 1.0 - $pan * inp; keepC = 1.0 - $panC * inp;
  }
  let V = textureSampleLevel(M1, sm, clamp((pm0 - LO) / BX, vec3f(0), vec3f(1)), 0.0).xyz;
  let wp = ro + rd * tm; let a = F.vp * vec4f(wp, 1); let b = F.vp * vec4f(wp + d2w(V) * $shut, 1);
  let mv = (b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5) * F.res.xy / F.g.x;
  let Ek = E * keep;
  o.a = vec4f(Ek, sat(heat) * Ek, (S + 4.0) * Ek, (clamp(mix(mix(lick, Hu / max(E0_, 1e-5) * 2.0 - 1.0, $vHueK), In / max(E0_, 1e-5) * 2.0 - 1.0, $inK), -3.0, 3.0) + 4.0) * Ek);
  o.v = vec4f(mv * E, E, E * veil * mix($lowCov, 1.0, lowm) * (1.0 - $rimT * rimw) * keepC); return o;
}
`,
  );
  const [simP, drawP] = await Promise.all([
    cpipe(d, SIM, 'flowmap'),
    rpipe(d, DRAW, 'flame', [
      { format: 'rgba16float', blend: ADD },
      { format: 'rgba16float', blend: ADD },
    ]),
  ]);
  return {
    box: [lo, box],
    active: (t) => t > g.f0 && t < g.f1,
    prep(e, u) {
      dispatch(
        e,
        simP,
        group(d, simP, [u, ...g.res(lin), m[0].v, m[1].v, m[2].v, jb, m[3].v, null, nz.w.v, nz.s]),
        grid,
      );
    },
    draw(ps, u, F) {
      ps.setPipeline(drawP);
      ps.setBindGroup(
        0,
        group(d, drawP, [
          u,
          g.buf,
          m[0].v,
          m[1].v,
          m[2].v,
          lin,
          nz.v,
          nz.s,
          F.depth,
          nz.w.v,
          m[3].v,
          null,
          g.T.fl.v,
          g.T.sm.v,
          null,
          lin,
          null,
          null,
          null,
          null,
          null,
          g.T.hi.v,
        ]),
      );
      ps.draw(3);
    },
    destroy() {
      m.forEach((x) => x.t.destroy());
      jb.destroy();
    },
  };
}
