import { commonWGSL } from './common.js';
import { columnsWGSL } from './columns.js';
import { SX_OPTS } from './opts.js';

export const shadeWGSL = (site) =>
  `fn sxCell(i: u32) -> u32 { return sxTab[SX_TAB + SX_HDR + (i >> 2u)][i & 3u]; }
` +
  commonWGSL(site) +
  /* wgsl */ `
struct SxS { c: vec3f, r: f32, dn: vec3f, cav: f32, x: f32, w: f32, l: f32 };
var<private> sxA: SxS; var<private> sxT: SxS; var<private> sxGot: f32; var<private> sxEdge: f32;
//
//
var<private> sxOn: f32; var<private> sxDn: vec3f; var<private> sxAlb: vec3f = vec3f(1.0); var<private> sxCav: f32 = 1.0;
var<private> sxUse: f32; var<private> sxRel: vec3f; var<private> sxOcc: f32 = 1.0;
//
var<private> sxOld: f32 = 1.0; var<private> sxOldT: f32 = 1.0; var<private> sxKeep: f32 = 1.0;
fn sxQ() -> vec4f { let q = bitcast<vec4f>(sxTab[7]); return select(q, vec4f(0.0, 1.0, 0.0, 1.0), q.w == 0.0); }
fn sxLive() -> bool { let hd = sxTab[0]; return hd.z != 0u && (hd.x & 256u) == 0u; }
const SX_DEBUG = ${!!SX_OPTS.debug};

${columnsWGSL()}
fn sxFind(chart: u32, slab: i32, l: u32, p: vec2f) -> vec4f {
  let q = p / (sxTexel(l) * SX_PAGE); let cf = floor(q);
  let id = sxId(chart, l, vec2i(cf), slab); let k = sxKey(id);
  var h = k & (SX_TAB - 1u);
  for (var n = 0; n < 16; n++) {
    let e = sxTab[h + SX_HDR];
    if (e.x == 0u) { break; }
    if (e.z == id.x && e.w == id.y) { return vec4f((sxSlot(e.y & 0xffffu) + (q - cf) * SX_PAGE) * SX_INV, f32(e.y >> 16u) / 255.0, 1.0); }
    h = (h + 1u) & (SX_TAB - 1u);
  }
  return vec4f(0.0);
}
struct SxRaw { a: vec4f, b: vec4f };
fn sxTap(uv: vec2f) -> SxRaw {
  let b = textureSampleLevel(sxAtlas, sampClamp, uv, 1, 0.0);
  let e = b.xy * 2.0 - 1.0;
  return SxRaw(textureSampleLevel(sxAtlas, sampClamp, uv, 0, 0.0), vec4f(e * abs(e) * 2.0, b.zw));
}
fn sxNone() -> SxRaw { return SxRaw(vec4f(0.4, 0.4, 0.4, 0.5), vec4f(0.0, 0.0, 1.0, 0.5)); }
fn sxMix(a: SxRaw, b: SxRaw, t: f32) -> SxRaw { return SxRaw(mix(a.a, b.a, t), mix(a.b, b.b, t)); }

//
fn sxLook(chart: u32, slab: i32, p: vec2f, lf: f32) -> SxRaw {
  let top = u32(SX_TOP);
  let l0 = min(u32(lf), top); let l1 = min(l0 + 1u, top);
  let t = sxBlend(lf, sxQ().x);
  let A = sxFind(chart, slab, l0, p);
  let wa = A.z * (1.0 - t);
  var R = sxNone();
  sxGot = f32(l0) + t;
  if (wa < 0.999) {
    var B = vec4f(0.0);
    if (t > 0.0) { B = sxFind(chart, slab, l1, p); }
    if (B.z < 0.999) {
      let l2 = sxUp(l0);
      var C = sxFind(chart, slab, l2, p);
      if (C.w == 0.0) { C = sxFind(chart, slab, min(l2 + 2u, top), p); }
      if (C.w > 0.0) { R = sxMix(R, sxTap(C.xy), C.z); }
      if (A.w == 0.0) { sxGot = f32(l2); }
    }
    if (B.w > 0.0) { R = sxMix(R, sxTap(B.xy), B.z); if (A.w == 0.0) { sxGot = f32(l1); } }
  }
  if (wa > 0.999) { R = sxTap(A.xy); } else if (wa > 0.001) { R = sxMix(R, sxTap(A.xy), wa); }
  return R;
}
fn sxBlank() -> SxS { return SxS(vec3f(1.0), 0.0, vec3f(0.0), 1.0, 0.5, 0.0, 0.0); }
var<private> sxFit: f32; var<private> sxLean: f32;

fn sxSample(fam: u32, P: vec3f, N: vec3f, V: vec3f, fpx: f32) -> SxS {
  var o = sxBlank();
  let hd = sxTab[0];
  if (hd.z == 0u || (hd.x & 256u) != 0u) { return o; }
  let Q = sxQ();
  let seen = sxSeen(fam, P) * sxReach(fam, fpx, Q);
  if (seen <= 0.0) { return o; }
  let M = sxMap(fam, P, N, V, fpx);
  let lf = sxLevel(fpx, M.nv, bitcast<f32>(hd.y) + M.lb);
  var w = (1.0 - smoothstep(SX_TOP, SX_TOP + 1.0, lf)) * seen;
  if (w <= 0.0) { return o; }
  let R = sxLook(M.chart, M.slab, M.p, lf); let g = sxGot;
  var a = R.a; var b = R.b.zw; var dn = -(M.u * R.b.x + M.v * R.b.y);
  if (fam == 0u) {
    sxFit = M.fit;
    //
    sxLean = select(0.0, smoothstep(0.3, 0.65, abs(N.y)), M.chart != 0u);
  }
  let w2 = M.w2 * saturate(1.0 + Q.x * 2.0);
  if (w2 > 0.0) {
    let R2 = sxLook(M.chart2, M.slab2, M.p2, lf);
    a = mix(a, R2.a, w2); b = mix(b, R2.b.zw, w2); dn = mix(dn, -(M.u2 * R2.b.x + M.v2 * R2.b.y), w2);
  }
  dn -= N * dot(dn, N);
  o.c = mix(vec3f(1.0), a.rgb * 2.5, w); o.r = (a.a - 0.5) * w; o.dn = dn * w; o.cav = mix(1.0, b.x, w); o.x = b.y; o.w = w; o.l = g;
  return o;
}
var<private> sxColS: f32;
//
fn sxThin(w: vec3f) -> vec3f {
  let k = saturate(-sxQ().z); if (k <= 0.0) { return w; }
  let v = max(w - max(w.x, max(w.y, w.z)) * k * 0.7, vec3f(0.0)); return v / (v.x + v.y + v.z);
}
fn sxThin4(w: vec4f) -> vec4f {
  let k = saturate(-sxQ().z); if (k <= 0.0) { return w; }
  let v = max(w - max(max(w.x, w.y), max(w.z, w.w)) * k * 0.7, vec4f(0.0)); return v / (v.x + v.y + v.z + v.w);
}
//
var<private> sxPeat: f32; var<private> sxP: vec3f; var<private> sxFarK: f32; var<private> sxNear: f32;
var<private> sxGain: vec3f = vec3f(1.0); var<private> sxSpec: f32 = 1.0; var<private> sxCoat: vec3f;
var<private> sxForm: vec3f;
fn sxFitK() -> f32 { return smoothstep(0.35, 0.7, sxFit) * (1.0 - 0.6 * sxLean); }
fn sx_prep(I: MatIn) {
  sxKeep = 1.0; sxPeat = 0.0; sxFit = 1.0; sxLean = 0.0; sxFarK = 0.0;
  sxA = sxBlank(); sxT = sxBlank(); sxEdge = 0.0; sxNear = 0.0; sxColS = 0.0;
  sxRel = vec3f(0.0); sxOcc = 1.0; sxUse = 0.0; sxOld = 1.0; sxOldT = 1.0;
  sxGain = vec3f(1.0); sxSpec = 1.0; sxCoat = vec3f(0.0); sxForm = vec3f(0.0);
  let fam = sxFam(u32(I.m));
  if (fam > 3u) { return; }
  if (fam == 0u) {
    if (gRock.on < 0.5) { return; }
    let Q = sxQ(); let near = 1.0 - smoothstep(0.035 * Q.y, 0.085 * Q.y, I.fp);
    if (gRock.turf > 0.01) {
      sxT = sxSample(1u, I.P, gN, I.V, I.fp);
      //
      sxEdge = (sxT.x - 0.5) * 0.32 * sxT.w * (1.0 - smoothstep(0.2, 0.4, I.fp)) * su.sxTurf;
      sxOldT = 1.0 - 0.8 * mix(0.6, 1.0, near) * sxT.w;
    }
    if (gRock.turf < 0.7) {
      sxA = sxSample(0u, sxP, gN, I.V, I.fp);
      sxNear = near * sxA.w * sxRockFar(I.fp, Q);
      //
      let cr = mix(1.0, 0.1, saturate(-Q.z * 1.4 - 0.4));
      if (sxLive()) { sxFarK = sxSeen(0u, I.P) * (1.0 - smoothstep(0.5 * cr, cr, I.fp)); }
      //
      sxOld = 1.0 - 0.7 * sxNear * sxFitK();
      //
      //
      let low = saturate(-Q.z * 2.0) * sxSeen(0u, I.P);
      let gone = max(1.0 - sxOld, 0.7 * low * select(0.0, 1.0 - smoothstep(0.035, 0.085, I.fp), sxLive()));
      sxKeep = 1.0 - smoothstep(0.1, 0.65, gone);
    } else if (sxT.w > 0.0) { sxKeep = 1.0 - smoothstep(0.1, 0.9, max(near, saturate(-Q.z * 2.0) * (1.0 - smoothstep(0.035, 0.085, I.fp))) * sxT.w); }
  } else if (!(fam == 3u && distance(I.P, LAMP) < 4.1)) {
    sxA = sxSample(fam, I.P, gN, I.V, I.fp);
  }
}
//
fn sxCon(c: vec3f, k: f32) -> vec3f { return exp2(log2(max(c, vec3f(0.05))) * k); }
//
fn sxRoom() -> f32 { return mix(0.5, 1.0, smoothstep(0.15, 0.6, gRock.sky)) * (1.0 - 0.5 * smoothstep(0.3, 0.8, gRock.cav)); }

fn sx_mat(M0: Mat, I: MatIn) -> Mat {
  var M = M0;
  let m = I.m;
  if (m < 1) {
    if (gRock.on < 0.5) { return M; }
    let turf = saturate(gRock.cover);
    let kf = su.sxRock * (1.0 - turf) * sxFarK;
    let kr = su.sxRock * (1.0 - turf) * sxA.w * sxRockFar(I.fp, sxQ());
    let kt = su.sxTurf * turf * sxT.w;
    if (kr + kt + kf <= 0.0) { return M; }
    let fk = sxFitK() * (1.0 - 0.3 * clodF);
    let nr = sxNear * (1.0 - turf);
    M.n = normalize(mix(M.n, gN, 0.7 * nr * fk)); M.nc = normalize(mix(M.nc, gN, 0.6 * nr * fk));
    let wr = saturate(kr) * fk; let wt = saturate(kt);
    let rc = 0.7 * sxRoom();
    let cr = mix(1.0, sxA.cav, wr * rc);
    let ct = mix(1.0, sxT.cav, wt * 0.8);
    let dr = sxA.dn * kr * fk;
    let dt = sxT.dn * kt;
    //
    let wat = clamp((0.6 - sxA.x) * 1.2, -0.1, 0.4) * wr;
    gRock.film = saturate(gRock.film + wat * 0.4);
    gRock.filmR = clamp(gRock.filmR + sxA.r * wr * 0.5, 0.08, 0.5);
    sxPeat = saturate(sxT.r * 2.0) * wt;
    //
    let far = smoothstep(0.03, 0.1, I.fp);
    var g = sxCon(mix(vec3f(1.0), sxA.c, wr), 1.3);
    g *= sxCon(mix(vec3f(1.0), sxT.c, wt), mix(1.0, 1.2, far)) * (1.0 + (-0.1) * (1.0 - far) * wt);
    //
    if (sxPeat > 0.0) {
      let l = max(luminance(M.alb * g), 1e-4);
      let peat = l * vec3f(1.25, 0.95, 0.72) / max(M.alb, vec3f(1e-4));
      g = mix(g, clamp(peat, vec3f(0.3), vec3f(3.0)), sxPeat * 0.6);
    }
    sxGain = g; sxRel = dr * 1.5 + dt * 1.3; sxOcc = cr * ct;
    sxSpec = mix(1.0, sxA.cav, wr * 0.5) * (1.0 + 0.02 * wr);
    sxCoat = dr;
    sxForm = dr * 1.5 + dt * 0.5;
    sxUse = 1.0; sxColS = kf;
    if (SX_DEBUG) { sxA.dn = sxRel; sxA.c = g; sxA.cav = sxOcc; sxA.w = max(max(kr, kt), kf); if (turf > 0.5) { sxA.l = sxT.l; sxA.x = sxT.x; } }
  } else if (sxA.w > 0.0) {
  let iron = m >= 4;
  let k = select(su.sxStone, su.sxIron, iron) * (1.0 - 0.9 * M.mirror);
  let kk = saturate(k);
  let dn = sxA.dn * k;
  let c = mix(vec3f(1.0), sxA.c, kk);
  M.ao *= mix(1.0, sxA.cav, kk);
  M.rough = clamp(M.rough + sxA.r * kk, 0.05, 1.0);
  if (iron) {
    M.n = normalize(M.n + dn); M.nc = normalize(M.nc + dn * 0.8);
    M.alb *= c;
    M.metal *= 1.0 - 0.7 * sxA.x * kk;
  } else {
    M.n = normalize(M.n + dn * 1.3); M.nc = normalize(M.nc + dn * 1.3);
    //
    let dep = (sxA.x - 0.5) * 2.0 * kk;
    let wat = 1.0 - dep * select(0.6, 0.85, dep > 0.0);
    M.glaze = saturate(M.glaze * wat);
    let far = smoothstep(0.02, 0.1, I.fp);
    //
    sxGain = sxCon(c * (1.0 - 0.45 * max(-dep, 0.0)), mix(1.1, 1.6, far)) * (1.0 + 0.12 * far * kk);
    //
    let sxNearK = 1.0 - smoothstep(0.035, 0.07, I.fp); let sxLit = smoothstep(-0.100, 0.350, dot(I.N, glKeyDir()));
    let sxLg = log2(max(sxGain, vec3f(0.05))); let sxUp = mix(0.250, 1.000, sxLit); let sxDnK = mix(0.500, 0.850, sxLit);
    sxGain = exp2(mix(sxLg, sxLg * select(vec3f(sxDnK), vec3f(sxUp), sxLg > vec3f(0.0)) + mix(-0.050, 0.040, sxLit) * kk, sxNearK));
    sxSpec = exp2(log2(max(luminance(sxGain), 0.05)) * 0.35);
    sxForm = dn * 1.0;
    sxUse = 2.0;
  }
  }
  return M;
}

//
fn sxJoin(M0: Mat, N: vec3f, fpx: f32) -> Mat {
  var M = M0;
  if (sxUse < 0.5 || sxUse > 1.5) { return M; }
  M.ao *= sxOcc; M.n = normalize(M.n + sxRel);
  if (sxColS <= 0.0) { return M; }
  let C = sxColumns(gP, fpx); let cove = C.shot;
  let k0 = sxColWeight(C, N) * saturate(sxColS);
  if (k0 <= 0.0) { return M; }
  //
  let fr = fpx * frame.resolution.y / 756.0;
  let wide = smoothstep(0.035, 0.1, fr);
  let close = mix(0.2, 1.0, smoothstep(0.04, 0.11, fr));
  let kc = k0 * (1.0 - 0.15 * clodF) * close * (1.0 - smoothstep(0.45, 0.75, N.y - 0.2 * wide * (1.0 - cove))) * mix(1.0, 0.7, cove);
  let soft = mix(0.7, 1.0, wide);
  let cd = (C.n - C.n0 * dot(C.n, C.n0)) * kc;
  let amp = mix(1.4, 1.0, cove);
  let cc = 0.5 * sxRoom();
  M.ao *= mix(1.0, C.ao, kc * cc);
  M.n = normalize(M0.n + sxRel + cd * amp);
  sxCoat += cd * amp * mix(0.8, 0.5, cove);
  sxForm += cd * mix(1.5, 0.7, cove) * soft;
  sxGain *= (1.0 + mix(0.15, 0.05, cove) * kc) * (1.0 + C.tone * 0.08 * kc);
  sxSpec *= mix(1.0, C.ao, kc * 0.4) * (1.0 + 0.06 * kc);
  return M;
}
//
//
//
fn sxShape(N: vec3f, L: vec3f) -> vec2f {
  if (sxUse < 0.5) { return vec2f(1.0); }
  var t = L - N * dot(L, N);
  t = t / max(length(t), 0.35);
  let s0 = dot(sxForm, t + vec3f(0.0, 0.3, 0.0));
  let s = 1.5 * s0 / sqrt(2.25 + s0 * s0);
  return exp2(vec2f(s, s * 0.7));
}
fn sxDebug(c: vec3f) -> vec3f {
  if (!SX_DEBUG) { return c; }
  let d = sxTab[0].x & 255u;
  if (d == 0u || sxA.w <= 0.0) { return c; }
  if (d == 1u) { return c * 0.5 + (0.5 + 0.5 * cos(6.2831 * (sxA.l / 9.0 + vec3f(0.0, 0.33, 0.67)))) * 0.05; }
  if (d == 2u) { return sxA.c * sxA.cav * 0.05; }
  if (d == 4u) { return vec3f(sxA.x) * 0.08; }
  return (normalize(gN + sxA.dn * 2.0) * 0.5 + 0.5) * 0.08;
}
`;
