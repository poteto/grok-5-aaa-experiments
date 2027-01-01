import * as libX from './hero/locoLink.js';
import * as huX from './haul/core/hooks.js';
import { COMMON } from './common.js';
import { LOOK } from './look.js';
import { libBody } from './libshader.js';
import { WIND_WGSL } from './hero/freightWind.js';
import { FLAP_TONE } from './model/flap.js';
import { LOCO as L, ANCHORS as A } from './model/locoSpec.js';

const n2 = (v) => (+v).toFixed(3),
  v3 = (c) => `vec3f(${c.map(n2).join(', ')})`;
const DEFAULT_PAL = {
  canvas: [0.3, 0.25, 0.17],
  canvasFlap: [0.2, 0.19, 0.12],
  rope: [0.26, 0.21, 0.14],
  sacking: [0.27, 0.21, 0.13],
  log: [0.13, 0.1, 0.08],
  timberNew: [0.36, 0.26, 0.16],
};

//
const HEAD = (atlas, canvas) =>
  COMMON +
  (canvas || STILL) +
  WIND_WGSL +
  /* wgsl */ `
struct Bn { m0: vec4f, m1: vec4f, m2: vec4f, p0: vec4f, p1: vec4f, p2: vec4f, spin: vec4f, hub: vec4f };
// 18 vec4 per vehicle. a: seed soot dirt age. b: glow lamp interior kind. ext: debug, first extra bone, eaves, time.
// 5..8 extras pivots (w of the first: previous time), 9..11 load footprints on the deck, 12..17 canvas drive now and before.
const RL_VS = 18u;
struct Vh { a: vec4f, b: vec4f, org: vec4f, dim: vec4f, ext: vec4f };
fn rlCanvasDir(m: vec4u, n: vec3f, a2: vec2f) -> vec3f { return select(n, vec3f(a2.x, 0.0, a2.y), m.y == 6u || m.y == 5u); }
@group(1) @binding(7) var<storage, read> clp: array<vec4f>;
@group(1) @binding(0) var<storage, read> bn: array<Bn>;
@group(1) @binding(1) var<storage, read> vraw: array<vec4f>;
fn rlV(k: u32) -> Vh { let o = k * RL_VS; return Vh(vraw[o], vraw[o + 1u], vraw[o + 2u], vraw[o + 3u], vraw[o + 4u]); }
fn rlPv(k: u32, e: u32) -> vec3f { return select(vraw[k * RL_VS + 5u + min(e, 3u)].xyz, vec3f(0.0), e > 3u); }
fn rlCv(k: u32, w: u32) -> CloDrive { let o = k * RL_VS + 12u + w * 3u; return cloDriveOf(vraw[o], vraw[o + 1u], vraw[o + 2u]); }
@group(1) @binding(2) var vol: texture_3d<f32>;
@group(1) @binding(3) var smc: sampler;
@group(1) @binding(4) var tx: texture_2d_array<f32>;
@group(1) @binding(5) var sm: sampler;
@group(1) @binding(6) var dtx: texture_2d<f32>;
const ATL = vec3f(${atlas.map((v) => v.toFixed(1)).join(',')});
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(4) mat: vec4u, @location(5) bone: vec2u, @location(6) a2: vec2f, @builtin(instance_index) ii: u32, @builtin(vertex_index) vi: u32 };
struct VO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) pp: vec3f, @location(2) n: vec3f, @location(3) lp: vec4f, @location(4) uv: vec4f,
  @location(5) col: vec4f, @location(6) @interpolate(flat) mat: vec4u, @location(7) vp: vec3f, @location(8) ln: vec3f, @location(9) @interpolate(flat) bi: vec3u };
fn rlXf(B: Bn, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(B.m0, q), dot(B.m1, q), dot(B.m2, q)); }
fn rlXd(B: Bn, p: vec3f) -> vec3f { return vec3f(dot(B.m0.xyz, p), dot(B.m1.xyz, p), dot(B.m2.xyz, p)); }
fn rlXi(B: Bn, p: vec3f) -> vec3f { return B.m0.xyz * p.x + B.m1.xyz * p.y + B.m2.xyz * p.z; }
fn rlXp(B: Bn, p: vec3f) -> vec3f { return rlXi(B, p - vec3f(B.m0.w, B.m1.w, B.m2.w)); }
fn rlXq(B: Bn, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(B.p0, q), dot(B.p1, q), dot(B.p2, q)); }
// ii: bits 0-7 first bone, 8-11 vehicle, bit 12 simulated cloth. Cloth points are simulated in the car's frame
// and mounted here with the transform of rig.pose(car) now and at prevT.
${libX.LINK_WGSL || ''}
${huX.vsHelp()}
@vertex fn vs(v: VI) -> VO {
  let b0 = v.ii & 255u; let bi = b0 + v.bone.x; let B = bn[bi]; let R0 = bn[b0]; var o: VO;
  o.wp = rlXf(B, v.p); o.pp = rlXq(B, v.p); o.n = rlXd(B, v.n.xyz);
  var lp = v.p; var a2 = v.a2; let veh = (v.ii >> 8u) & 15u;
  let ext = vraw[veh * RL_VS + 4u]; let eb = u32(ext.y);
  if (v.mat.x == 20u && v.mat.y >= 7u && v.mat.z > 0u && vraw[veh * RL_VS + 14u].w > 0.0) { let f = frWind(v.p, v.n.xyz, v.col, v.mat, veh, 0u, ext.w, true); o.wp = rlXf(B, v.p + f.d); o.pp = rlXq(B, v.p + frWind(v.p, v.n.xyz, v.col, v.mat, veh, 1u, vraw[veh * RL_VS + 5u].w, false).d); o.n = rlXd(B, f.n); }
  else if (v.mat.x == 20u && v.mat.z > 0u && vraw[veh * RL_VS + 14u].w > 0.0) { // slack spans of tied tarps breathe in the slipstream
    let w = f32(v.mat.z) / 255.0 * select(1.0, 3.5, v.mat.y == 5u); let sd = f32(v.mat.w) / 255.0; let d = rlCanvasDir(v.mat, v.n.xyz, v.a2);
    let c = cloCanvas(v.p, d, w, sd, rlCv(veh, 0u), ext.w);
    o.wp = rlXf(B, v.p + c.d); o.pp = rlXq(B, v.p + cloCanvasCheap(v.p, d, w, sd, rlCv(veh, 1u), vraw[veh * RL_VS + 5u].w));
    if (v.mat.y == 0u) { o.n = rlXd(B, c.n); }
  }
  if ((v.ii & 4096u) != 0u) {
    let cv = clp[v.vi * 3u]; o.wp = rlXf(B, cv.xyz); o.pp = rlXq(B, clp[v.vi * 3u + 1u].xyz); o.n = rlXd(B, clp[v.vi * 3u + 2u].xyz);
  } else if (v.bone.x >= eb) {
    // loose parts are textured in the car's frame
    lp = v.p + rlPv(veh, v.bone.x - eb);
    if (v.bone.y > 0u) { o.wp = mix(rlXf(R0, lp), o.wp, v.a2.x); o.pp = mix(rlXq(R0, lp), o.pp, v.a2.x); a2 = vec2f(0.0); }
  }
  o.cp = rlClip(o.wp); o.lp = vec4f(lp, v.n.w); o.uv = vec4f(v.uv, a2); o.col = v.col; o.mat = v.mat;
  o.vp = rlXp(R0, o.wp); o.ln = v.n.xyz; o.bi = vec3u(bi, veh, b0);
  ${libX.LINK_CALL || ''}
  ${huX.vsCall()}
  return o;
}
@vertex fn vsShadow(@location(0) p: vec3f, @location(1) n: vec4f, @location(3) col: vec4f, @location(4) m: vec4u, @location(5) bone: vec2u, @location(6) a2: vec2f, @builtin(instance_index) ii: u32, @builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let b0 = ii & 255u; var q = p; if ((ii & 4096u) != 0u) { q = clp[vi * 3u].xyz; }
  else if (m.x == 20u && m.y >= 7u) { let k = (ii >> 8u) & 15u; if (m.z > 0u && vraw[k * RL_VS + 14u].w > 0.0) { q += frWind(p, n.xyz, col, m, k, 0u, vraw[k * RL_VS + 4u].w, false).d; } }
  else if (m.x == 20u && m.z > 0u) { let k = (ii >> 8u) & 15u; if (vraw[k * RL_VS + 14u].w > 0.0) { q += cloCanvasCheap(p, rlCanvasDir(m, n.xyz, a2), f32(m.z) / 255.0 * select(1.0, 3.5, m.y == 5u), f32(m.w) / 255.0, rlCv(k, 0u), vraw[k * RL_VS + 4u].w); } }
  ${huX.vsShadow()}
  var w = rlXf(bn[b0 + bone.x], q);
  if (bone.y > 0u) { w = mix(rlXf(bn[b0], p + rlPv((ii >> 8u) & 15u, bone.y - 1u)), w, a2.x); }
  return rlShadowClip(w);
}

struct Tr { vis: f32, bent: vec3f, bounce: f32, sb: f32 };
fn rlCube(H: Vh, p: vec3f) -> array<vec4f, 2> {
  let c = clamp((p - H.org.xyz) / H.org.w, vec3f(0.5), H.dim.xyz - 0.5) ;
  let a = vec3f(c.x, c.y + H.dim.w, c.z);
  return array<vec4f, 2>(textureSampleLevel(vol, smc, a / ATL, 0.0), textureSampleLevel(vol, smc, (a + vec3f(ATL.x * 0.5, 0.0, 0.0)) / ATL, 0.0));
}
fn rlCubeDir(C: array<vec4f, 2>, d: vec3f) -> f32 {
  let w = d * d; return w.x * select(C[0].y, C[0].x, d.x > 0.0) + w.y * select(C[0].w, C[0].z, d.y > 0.0) + w.z * select(C[1].y, C[1].x, d.z > 0.0);
}
fn rlTransfer(H: Vh, p: vec3f, n: vec3f) -> Tr {
  var t: Tr;
  if (H.dim.x < 1.0) { t.vis = 1.0; t.bent = n; return t; }
  let C = rlCube(H, p + n * H.org.w * 0.6);
  t.vis = rlCubeDir(C, n);
  // bent normal: lean toward the more open tangential axes
  let g = vec3f(C[0].x - C[0].y, C[0].z - C[0].w, C[1].x - C[1].y);
  t.bent = normalize(n + (g - n * dot(g, n)) * 0.9);
  t.bounce = C[1].z * 0.25; t.sb = C[1].w * 0.1;
  return t;
}
fn rlLightIn(F: Field, wn: vec3f, avg: vec3f, tsv: f32, t: Tr) -> vec3f {
  let warm = vec3f(1.06, 0.99, 0.9); // bounce off oily iron and varnished wood
  return fieldE(F, wn) * t.vis + (avg * t.bounce + rlSunE() * (t.sb * tsv)) * warm;
}
`;
const INTERIOR = /* wgsl */ `// Coach interior seen through the glass: a box with seat backs and far windows, in vehicle space.
fn rlInterior(lp: vec3f, ln: vec3f, d: vec3f, H: Vh, uv: vec2f, sz: vec2f, kind: u32, seed: f32, outside: vec3f, sunIn: f32) -> vec3f {
  let lamp = vec3f(1.0, 0.6, 0.28) * H.b.z * 1.1;
  let day = outside * 0.10 + rlSunE() * sunIn * 0.012;
  // car-space ray
  let wall = lp.z; let sgn = sign(-ln.z); let depth = max(abs(wall) * 2.0, 1.0);
  let fl = lp.y - uv.y - 0.84; let ce = select(2.35, 1.9, kind == 2u);
  let ro = vec3f(lp.x, lp.y - fl, 0.0); let rd = vec3f(d.x, d.y, max(d.z * sgn, 0.08));
  var t = depth / rd.z; let ty = select((ce - ro.y) / max(rd.y, 1e-3), -ro.y / min(rd.y, -1e-3), rd.y < 0.0);
  t = min(t, ty); var hp = ro + rd * t; var alb = vec3f(0.16, 0.085, 0.04); var thru = 0.0;
  let bay = 1.9; let bx = fract(hp.x / bay);
  if (t < ty) {
    if (hp.y > 1.8) { alb = vec3f(0.4, 0.34, 0.25); }
    let w = fract(hp.x / 1.05); if (w > 0.22 && w < 0.78 && hp.y > 0.86 && hp.y < 1.74) { thru = 1.0; if (hp.y > 1.74 - 0.6 * step(0.6, rlHash(vec2f(floor(hp.x / 1.05), H.a.x)))) { thru = 0.35; } }
    if (kind != 0u) { thru *= 0.25; }
    if (abs(bx - 0.5) < 0.07 && hp.y < 1.2 && kind == 0u) { alb = vec3f(0.12, 0.03, 0.025); thru = 0.0; }
  } else if (rd.y < 0.0) { alb = vec3f(0.06, 0.045, 0.03); } else { alb = vec3f(0.42, 0.36, 0.27); }
  if (kind == 0u || kind == 2u) {
    // seat backs every bay on both sides of the aisle
    let off = 0.95; let k0 = floor((ro.x - off) / bay + select(0.0, 1.0, rd.x > 0.0));
    for (var k = 0; k < 3; k++) {
      let x = (k0 + select(-1.0, 1.0, rd.x > 0.0) * f32(k)) * bay + off; let ts = (x - ro.x) / (rd.x + 1e-5);
      if (ts > t) { break; } let q = ro + rd * ts;
      if (ts > 0.0 && q.y < 1.22 && (q.z < 1.0 || q.z > depth - 1.0)) { t = ts; hp = q; thru = 0.0; alb = select(vec3f(0.15, 0.035, 0.028), vec3f(0.4, 0.37, 0.3), q.y > 1.08 && fract(q.z / 0.5) > 0.2 && fract(q.z / 0.5) < 0.8) * (0.6 + 0.5 * q.y); break; }
    }
  }
  let lx = (fract(hp.x / 2.4) - 0.5) * 2.4; let dl = length(vec3f(lx, hp.y - 2.1, hp.z - depth * 0.5));
  var c = alb * (lamp / (0.35 + dl * dl * 0.9) + day * (1.2 - 0.6 * hp.z / depth));
  c = mix(c, outside * 0.55 + rlSunE() * sunIn * 0.03, thru);
  // blind
  let bd = select(0.0, sz.y * (0.12 + 0.55 * fract(seed * 9.1)), fract(seed * 5.31) > 0.5 && kind == 0u);
  if (uv.y > sz.y - bd) { c = vec3f(0.36, 0.27, 0.16) * (lamp * 0.5 + day * 2.0 + rlSunE() * sunIn * 0.08); }
  return c;
}

`;
const STILL = `struct CloDrive { g: f32 }; struct CloOut { d: vec3f, n: vec3f }; fn cloDriveOf(a: vec4f, b: vec4f, c: vec4f) -> CloDrive { return CloDrive(0.0); } fn cloCanvas(p: vec3f, n: vec3f, w: f32, s: f32, D: CloDrive, t: f32) -> CloOut { return CloOut(vec3f(0.0), n); } fn cloCanvasCheap(p: vec3f, n: vec3f, w: f32, s: f32, D: CloDrive, t: f32) -> vec3f { return vec3f(0.0); }`;
//
const BODY = (pal, lib, ref) => {
  const P = (k) => v3(pal?.[k] || DEFAULT_PAL[k]);
  return /* wgsl */ `
const RL_CANVAS = ${v3(LOOK.canvas)}; const RL_FLAP = ${v3(FLAP_TONE)}; const RL_ROPE = ${P('rope')} * 0.8;
const RL_SACK = ${P('sacking')}; const RL_BARK = ${P('log')} * 0.9; const RL_END = ${P('timberNew')};
const RL_REF = ${ref ? 'true' : 'false'};
${lib || `fn rlLibCloth(id: u32, p: vec3f, n: vec3f, q: vec3f, qn: vec3f, ax: vec3f, ay: vec3f, px: f32, seed: f32, col: vec3f) -> vec3f { return col; }`}
fn rlSrgb(c: vec3f) -> vec3f { return pow(c, vec3f(2.2)); }
var<private> gq: vec2f; var<private> gx: vec2f; var<private> gy: vec2f;
fn rlS(sc: vec2f, o: vec2f, l: i32) -> vec4f { return textureSampleGrad(tx, sm, (gq + o) * sc, l, gx * sc, gy * sc); }
fn rlRust(k: f32) -> vec3f { return mix(vec3f(0.075, 0.036, 0.02), vec3f(0.2, 0.085, 0.035), k); }
// a run of deposit hanging below source s, spreading downward
fn rlDrip(p: vec2f, s: vec2f, w: f32, l: f32, st: f32) -> f32 {
  let d = s.y - p.y; if (d < -0.05 || d > l) { return 0.0; }
  let x = abs(p.x - s.x) / (w * (0.6 + d * 1.2));
  return (1.0 - smoothstep(0.2, 1.0, x + (st - 0.5) * 0.9)) * smoothstep(l, 0.0, d) * smoothstep(-0.05, 0.03, d);
}
struct Sf { alb: vec3f, f0: vec3f, r: f32, n: vec3f, em: vec3f, aniso: f32, coat: f32, cr: f32, sheen: f32, ao: f32, trans: vec3f, fuzz: f32 };
fn rlMetal(s: ptr<function, Sf>, c: vec3f, r: f32) { (*s).alb = vec3f(0.0); (*s).f0 = c; (*s).r = r; }
fn rlCover(s: ptr<function, Sf>, c: vec3f, r: f32, k: f32) { let m = rlSat(k); (*s).alb = mix((*s).alb, c, m); (*s).f0 = mix((*s).f0, vec3f(0.03), m); (*s).r = mix((*s).r, r, m); (*s).coat *= 1.0 - m; (*s).aniso *= 1.0 - m; (*s).sheen *= 1.0 - m; }
// lift a 2D slope in the projection plane back into object space
fn rlLift(an: vec3f, g: vec2f) -> vec3f { if (an.x > an.y && an.x > an.z) { return vec3f(0.0, g.y, g.x); } if (an.y > an.z) { return vec3f(g.x, 0.0, g.y); } return vec3f(g, 0.0); }

${INTERIOR}@fragment fn fs(i: VO) -> GOut {
  let lp = i.lp.xyz; let ddx = dpdx(lp); let ddy = dpdy(lp); var ng = normalize(i.n); let dn = fwidth(ng);
  let isFlap = i.mat.x == 20u && i.mat.y == 3u;
  if (isFlap && dot(ng, rlCam() - i.wp) < 0.0) { ng = -ng; }
  let uvx = dpdx(i.uv.xy); let uvy = dpdy(i.uv.xy); let wdx = dpdx(i.wp); let wdy = dpdy(i.wp);
  let ln = normalize(i.ln); let an = abs(ln);
  let B = bn[i.bi.x]; let H = rlV(i.bi.y); let Rv = bn[i.bi.z];
  if (an.x > an.y && an.x > an.z) { gq = lp.zy; gx = ddx.zy; gy = ddy.zy; } else if (an.y > an.z) { gq = lp.xz; gx = ddx.xz; gy = ddy.xz; } else { gq = lp.xy; gx = ddx.xy; gy = ddy.xy; }
  let fw = max(length(ddx), length(ddy)); let det = 1.0 - smoothstep(0.006, 0.04, fw);
  let mid = i.mat.x; let sub = i.mat.y; let wear = i.lp.w; let vp = i.vp; 
  let isL = H.b.w < 0.5; let isT = H.b.w > 0.5 && H.b.w < 1.5;
  let V = normalize(rlCam() - i.wp);
  let vn = rlXi(Rv, ng);
  var t = rlTransfer(H, vp, vn);
  if (isFlap) { t.vis = max(t.vis, 0.55); }
  let seed = f32(i.mat.w) * 0.618 + H.a.x * 17.0; let so = vec2f(H.a.x * 31.7, H.a.x * 13.1); let so2 = vec2f(fract(seed) * 7.0, fract(seed * 3.1) * 5.0);
  let A = rlS(vec2f(0.23), so, 1);         // ~4 m
  let Bq = rlS(vec2f(0.9), so + 3.0, 1);   // ~1 m
  let st = rlS(vec2f(0.45, 0.22), so, 1).b;
  let soot = H.a.y; let dirt = H.a.z; let age = H.a.w;
  let up = rlSat(vn.y); let side = 1.0 - abs(vn.y); let cav = rlSat((0.7 - t.vis) * 1.8);
  let low = 1.0 - smoothstep(1.0, 2.5, vp.y + (A.r - 0.5) * 0.7 + (st - 0.5) * 0.6);
  var s: Sf; s.alb = vec3f(0.05); s.f0 = vec3f(0.04); s.r = 0.6; s.n = ng; s.em = vec3f(0.0); s.aniso = 0.0; s.coat = 0.0; s.cr = 0.2; s.sheen = 0.0; s.ao = 1.0; s.trans = vec3f(0.0); s.fuzz = 0.0;
  let tint = i.col.rgb; let ltint = rlSrgb(tint);
  let grime = select(vec3f(0.075, 0.062, 0.05), vec3f(0.04, 0.036, 0.033), isL); let sootc = select(vec3f(0.022, 0.021, 0.0205), vec3f(0.012, 0.012, 0.0125), isL);
  let chip = rlSat((wear * 1.3 + (Bq.g - 0.5) * 1.6 - 0.7) * 3.0) * rlSat(wear * 2.0);
  var bump = vec3f(0.0); var wave = vec2f(0.0); var tang = vec3f(1, 0, 0);
  // slow oil-canning of sheets and siding, large enough to read from the far bank
  let W = rlS(vec2f(0.16, 0.3), so + 7.0, 1); let farK = 1.0 - 0.6 * smoothstep(0.04, 0.15, fw);
  let drip = rlS(vec2f(0.7, 0.16), so + 2.0, 1).b; let wipe = rlS(vec2f(0.12, 0.9), so + 4.0, 1);
  switch mid {
    case 0u: { // glossy japanned jacket
      s.alb = select(vec3f(0.018, 0.018, 0.019), vec3f(0.009, 0.0095, 0.011), isL); if (sub == 1u) { s.alb = rlSrgb(vec3f(0.1, 0.17, 0.12)); }
      // oily varnish wiped along the barrel and streaked downward; deposits dull it
      let flat_ = select(0.0, 1.0, sub == 2u || isT || (an.z > 0.995 && vp.x < ${n2(-L.barrelBack)}));
      let scr = rlS(vec2f(0.25, 1.2), so2, 0).g;
      let dull = rlSat((mix(wipe.r * 0.6 + wipe.g * 0.4, A.r * 0.5 + Bq.r * 0.5, flat_) - 0.5) * 2.2 + (drip - 0.5) * 1.3 + 0.4);
      s.r = 0.5; s.f0 = vec3f(0.02); s.coat = 1.0; s.sheen = 1.0;
      // flat cab and tender sheets carry a duller, satin enamel; grime from below breaks it into vertical runs
      let flatD = rlSat(0.5 + (A.r - 0.5) * 1.6 + (st - 0.5) * 1.1 + (wipe.g - 0.5) * 0.5);
      s.cr = mix(mix(0.12, 0.22, dull), mix(0.2, 0.32, flatD), flat_) + (scr - 0.5) * 0.05 * det;
      // every course of the barrel sits a little differently; flat sheets bow between their rivet lines
      let course = floor((vp.x + 0.3) / 1.1); let ch2 = rlHash2(vec2f(course, 3.0)) - 0.5;
      wave = (W.rg - 0.5) * mix(0.03, 0.04, flat_) + ch2 * 0.006 * (1.0 - flat_);
      if (flat_ > 0.5) { let pc = gq / vec2f(0.62, 0.7); let ph = rlHash(floor(pc) + so); wave += sin(fract(pc) * 6.2832) * vec2f(0.012, 0.008) * (0.3 + ph) * side; }
      bump = vec3f(0.0, scr - 0.5, 0.0) * 0.015;
      let lowJ = 1.0 - smoothstep(1.2, 2.7, vp.y + (st - 0.5) + (drip - 0.5) * 0.5);
      let dust = rlSat((A.a - 0.45) * 0.8 + lowJ * 0.55 + (drip - 0.62) * 0.8) * dirt;
      let dust2 = dust + flat_ * side * rlSat((st - 0.5) * 1.5) * rlSat((W.a - 0.35) * 2.5) * dirt * 0.5;
      // a kept engine carries only a thin neutral film; the tender takes more
      rlCover(&s, vec3f(0.04, 0.039, 0.039), 0.6, rlSat(dust2) * select(0.4, 0.16, isL));
      var sm_ = up * (0.5 + 0.8 * (A.g - 0.2));
      var lime = 0.0; var rs = 0.0;
      if (isL) {
        let sx = rlS(vec2f(0.06, 0.5), so, 1); // streaked rearward
        sm_ = smoothstep(0.6, 1.0, vn.y) * rlSat(0.6 + (sx.g - 0.4) * 2.0 - (${n2(-L.stack)} - vp.x) * 0.08) * step(${n2(-L.cabFront)}, vp.x) * 0.7;
        let p = vec2f(vp.x, vp.y); let o = select(0.0, 0.4, vp.z < 0.0);
        lime = max(rlDrip(p, vec2f(${n2(-L.clack)}, 2.9), 0.12, 0.9, st), rlDrip(p, vec2f(${n2(A.safety[0])} + o * 0.3, ${n2(A.safety[1] - 0.5)}), 0.3, 1.7, st));
        lime = max(lime, rlDrip(p, vec2f(${n2(-(L.sbBack + 0.7))} - o, 3.88), 0.07, 1.2, st) * 0.7); lime = max(lime, rlDrip(p, vec2f(${n2(-(L.barrelBack + 0.75))} + o, 3.2), 0.08, 0.8, st) * 0.8);
        lime = max(lime, rlDrip(p, vec2f(${n2(-(L.barrelBack + 1.35))} - o, 2.4), 0.1, 0.7, st));
        rs = max(rlDrip(p, vec2f(${n2(-(L.sbBack + 0.15))}, 3.6), 0.06, 1.0, st), rlDrip(p, vec2f(${n2(-(L.cabFront + 0.65))} + o, 2.9), 0.09, 1.2, st));
      } else {
        sm_ *= soot * 0.8;
        lime = max(rlDrip(vp.xy, vec2f(-6.6, 3.0), 0.5, 1.6, st) * 0.8, rlDrip(vp.xy, vec2f(-5.4, 3.0), 0.15, 1.0, st) * 0.5);
        rs = rlSat((st - 0.62) * 4.0) * rlSat((A.r - 0.5) * 4.0) * smoothstep(1.3, 2.6, vp.y) * 0.6;
        rs = max(rs, (1.0 - smoothstep(1.32, 1.5, vp.y + (Bq.g - 0.5) * 0.3)) * 0.5 * step(1.3, vp.y));
        rlCover(&s, sootc, 0.8, (1.0 - smoothstep(0.0, 0.5, 3.2 - vp.y + (A.r - 0.5))) * 0.6 * step(vp.x, -0.3) * step(-5.0, vp.x));
      }
      lime *= (1.0 - smoothstep(0.85, 1.0, vn.y)) * rlSat(0.35 + st * 0.9);
      rlCover(&s, rlRust(Bq.g * 0.5), 0.8, rs * 0.6 * age);
      rlCover(&s, vec3f(0.16, 0.158, 0.155), 0.75, lime * 0.5);
      rlCover(&s, sootc, 0.7, sm_ * soot);
      let ch = chip * 0.35; s.f0 = mix(s.f0, vec3f(0.25), ch); s.alb *= 1.0 - ch; s.coat *= 1.0 - ch;
    }
    case 1u: { // graphited smokebox
      rlMetal(&s, vec3f(0.055, 0.057, 0.064) * (0.8 + 0.4 * A.r), 0.36 + 0.25 * (wipe.r - 0.5) + 0.12 * (drip - 0.5) + 0.04 * Bq.g); s.alb = vec3f(0.01); wave = (W.rg - 0.5) * 0.03;
      let q = vec2f(vp.z, vp.y - ${n2(L.boilerY)});
      if (sub == 1u || sub == 3u) { let ring = exp(-abs(length(q) - 0.8) * 10.0); rlCover(&s, rlRust(A.g), 0.85, ring * rlSat(Bq.r * 2.0 - 0.6 - q.y) * 0.7); rlCover(&s, vec3f(0.12, 0.115, 0.11), 0.9, smoothstep(-0.3, -0.8, q.y) * st * 0.6);
        rlCover(&s, sootc, 0.9, rlSat(q.y * 1.2) * 0.7); }
      else { let seam = exp(-min(abs(vp.x + ${n2(L.sbBack)}), abs(vp.x + ${n2(L.sbFront + 0.08)})) * 6.0); rlCover(&s, rlRust(Bq.g), 0.85, rlSat(seam * 0.6 + smoothstep(2.5, 2.0, vp.y)) * rlSat(Bq.r * 2.0 - 0.6) * 0.3);
        rlCover(&s, vec3f(0.12, 0.12, 0.122), 0.8, rlDrip(vp.xy, vec2f(${n2(-L.stack)}, 3.98), 0.3, 1.3, st) * 0.5 * side);
        rlCover(&s, sootc, 0.8, select(up * 0.6, 0.4 + 0.6 * smoothstep(3.9, 4.6, vp.y), sub == 2u)); }
      if (sub == 4u) { s.f0 = mix(s.f0, vec3f(0.4, 0.38, 0.36), chip); }
      s.sheen = 0.8;
    }
    case 2u, 8u: { // painted steel
      var c = max(ltint, select(vec3f(0.032, 0.031, 0.03), vec3f(0.016, 0.016, 0.017), isL));
      if (sub == 2u || sub == 4u) { c = mix(c, vec3f(rlLum(c)) * 1.3, 0.25 * age); }
      s.alb = c * (0.8 + 0.4 * A.r); s.r = 0.38 + 0.3 * (A.g - 0.5) + 0.15 * (drip - 0.5) * side + 0.1 * (Bq.g - 0.5); s.sheen = 0.6; wave = (W.rg - 0.5) * 0.03;
      if (sub == 1u || sub == 3u) { // oily running gear
        let oil = rlSat((A.g + Bq.r - 0.9) * 3.0 + cav * 0.6 + select(0.0, 0.3, vp.y < 1.0));
        s.alb *= 1.0 - 0.35 * oil; s.r = mix(s.r, 0.2, oil); s.f0 = vec3f(mix(0.04, 0.05, oil));
        var dust = rlSat(up * 0.8 + (Bq.a - 0.5)) * dirt * (1.0 - oil * 0.7);
        if (sub == 3u) { dust = max(dust, smoothstep(0.25, 0.6, length(lp.xy)) * rlSat(Bq.r * 1.6 - 0.4) * 0.7); }
        if (!isL && !isT) { dust = max(dust, 0.45 + (A.r - 0.5)); }
        rlCover(&s, select(vec3f(0.1, 0.078, 0.06), vec3f(0.05, 0.045, 0.041), isL), 0.85, dust * select(0.6, 0.4, isL));
      } else {
        rlCover(&s, rlRust(A.g), 0.85, rlSat((st - 0.65) * 4.0) * rlSat((A.a - 0.5) * 4.0) * side * age * 0.7);
        rlCover(&s, grime, 0.8, low * dirt * 0.5 + cav * 0.3 + up * 0.25);
        if (sub == 4u) { rlCover(&s, sootc, 0.8, rlSat(st * 1.5 - 0.4) * 0.6); }
      }
      rlCover(&s, rlRust(Bq.r * 0.8) * 1.1, 0.7, chip * 0.7 * (0.4 + age));
    }
    case 3u: { // brushed steel
      let br = rlS(vec2f(0.15, 6.0), so2, 0).g; 
      rlMetal(&s, vec3f(0.5, 0.49, 0.48) * min(tint * 1.1, vec3f(1.1)) * (0.8 + 0.4 * br), 0.26 + 0.12 * br); s.aniso = 1.0;
      let g = rlS(vec2f(1.3), so2, 1);
      let moving = i.bi.x != i.bi.z;
      var oil = rlSat((g.r - 0.4) * 1.8); if (sub == 1u || sub >= 3u) { oil = rlSat(oil * 0.6 + 0.5); } if (sub == 2u) { oil *= 0.3; s.r = 0.22; }
      s.f0 *= mix(vec3f(0.85), vec3f(0.45, 0.42, 0.4), oil); s.r = mix(s.r, 0.36, oil);
      if (sub == 3u || sub == 5u) { rlCover(&s, vec3f(0.035, 0.03, 0.027), 0.42, select(0.4, 0.6, sub == 5u)); }
      if (sub == 1u && !moving) { s.f0 *= 0.6; s.r = 0.36; s.aniso = 0.0; }
      rlCover(&s, vec3f(0.03, 0.026, 0.022), 0.4, rlSat(cav * 0.6 + (g.a - 0.6) * 1.5) * 0.7);
      bump = vec3f(0.0, br - 0.5, br - 0.5) * 0.06; wave = (W.rg - 0.5) * 0.04;
    }
    case 4u: { // tyre
      tang = normalize(vec3f(-lp.y, lp.x, 0.0) + 1e-4);
      if (sub == 1u) { rlMetal(&s, vec3f(0.12, 0.11, 0.105) * tint, 0.5); rlCover(&s, vec3f(0.07, 0.055, 0.047) * (0.8 + 0.4 * Bq.r), 0.7, 0.8); }
      else { rlMetal(&s, vec3f(0.4, 0.395, 0.39) * select(1.0, 0.7, sub == 2u), select(0.24, 0.35, sub == 2u)); s.aniso = 1.0; }
    }
    case 5u: { let tn = rlSat(A.g * 1.5 - 0.4 + cav + select(0.05, 0.45, sub == 1u)); rlMetal(&s, mix(vec3f(0.85, 0.68, 0.36), vec3f(0.36, 0.26, 0.12), tn) * max(tint, vec3f(0.5)), mix(0.22, 0.5, tn)); }
    case 16u: { let tn = rlSat(A.g * 1.6 - 0.5 + cav); rlMetal(&s, mix(vec3f(0.85, 0.5, 0.36), vec3f(0.3, 0.19, 0.13), tn) * tint, mix(0.28, 0.55, tn)); }
    case 6u: { // coal
      let c = rlS(vec2f(1.6), so2, 3); s.alb = vec3f(0.028, 0.028, 0.03) * (0.6 + 0.8 * c.g) * (0.4 + 0.6 * c.b); s.r = 0.25 + 0.45 * fract(c.g * 3.7); s.f0 = vec3f(0.06);
      bump = (vec3f(c.gba) - 0.5) * 0.7;
    }
    case 7u, 13u: { // wooden siding: uv.x along the grain
      let isBare = mid == 13u; let uv = i.uv.xy * vec2f(0.35, 0.9) + so2; let f = max(fw, 1e-4);
      let w = textureSampleGrad(tx, sm, uv, 0, vec2f(f * 0.35, 0.0), vec2f(0.0, f * 0.9));
      var c: vec3f; var groove = 0.0; wave = (W.rg - 0.5) * vec2f(0.05, 0.025) * side;
      var tilt = 0.0;
      if (isBare) { c = mix(vec3f(0.1, 0.075, 0.055), vec3f(0.2, 0.18, 0.155), w.a) * tint * (0.7 + 0.6 * w.r); s.r = 0.85; }
      else {
        c = ltint; 
        c = max(c, vec3f(0.02));
        // each vehicle of a type weathers its own way
        c = mix(vec3f(rlLum(c)), c, 0.72) * mix(vec3f(1.0), vec3f(1.1, 1.0, 0.92), step(0.6, H.a.x));
        if (sub < 2u) { let bw = select(0.083, 0.14, sub == 1u); let bi_ = floor(i.uv.y / bw); let bf = fract(i.uv.y / bw);
          let bh = rlHash(vec2f(bi_, H.a.x)); c *= (0.88 + 0.24 * bh) * mix(vec3f(1.0), vec3f(1.25, 1.05, 1.1), step(0.93, fract(bh * 7.7)));
          let ge = min(bf, 1.0 - bf) * bw; let res = 1.0 - smoothstep(0.25, 0.9, fw / bw); groove = (1.0 - smoothstep(0.002, 0.004 + fw, ge)) * mix(0.25, 1.0, res);
          // each board is slightly cupped, skewed and bevelled at its edges
          let bev = 1.0 - smoothstep(0.0, 0.012 + fw * 0.5, ge);
          tilt = ((bh - 0.5) * 0.05 + (bf - 0.5) * 0.07 + sign(bf - 0.5) * bev * 0.25) * res * select(1.0, 0.7, sub == 1u);
          s.ao = 1.0 - 0.5 * groove; }
        else if (an.z > 0.8) { let bw = 0.09; let bi_ = floor(lp.x / bw); let bf = fract(lp.x / bw); let bh = rlHash(vec2f(bi_, H.a.x)); let res = 1.0 - smoothstep(0.25, 0.9, fw / bw);
          tilt = ((bh - 0.5) * 0.07 + (bf - 0.5) * 0.08) * res * step(vp.y, 3.0) * step(1.4, vp.y); c *= 1.0 + (bh - 0.5) * 0.12 * res * step(vp.y, 3.0); }
        if (sub == 1u) { wave.y += tilt; } else { wave.x += tilt * select(-1.0, 1.0, ln.z > 0.0 || ln.x < 0.0); }
        // fading and chalking: sun-side and upper panels
        let fade = rlSat(age * (0.75 + (A.r - 0.5) * 0.7 + (w.a - 0.5) * 0.6 + (st - 0.5) * 0.5) * (0.7 + 0.5 * smoothstep(1.5, 3.5, vp.y)) * select(0.85, 1.15, vp.z > 0.0));
        c = mix(c, mix(vec3f(rlLum(c)), c, 0.7) * 1.35 + vec3f(0.01, 0.009, 0.008), fade * 0.7);
        c *= 0.88 + 0.24 * w.r;
        // varnish survives in patches and dulls along the grain and in drip lines
        let vr = rlSat(fade * 1.3 - 0.3 + (W.a - 0.5) * 1.4 + (drip - 0.5) * 1.0 + (w.a - 0.5) * 0.6);
        s.r = mix(0.26, 0.6, vr) + (w.g - 0.5) * 0.1; s.sheen = 0.8 - vr * 0.6;
        // peeling to grey wood
        let ps = vec2f(0.3, 2.2); let fl = textureSampleGrad(tx, sm, i.uv.xy * ps + so, 1, vec2f(f * ps.x, 0.0), vec2f(0.0, f * ps.y));
        let pk = fl.g * 0.55 + fl.r * 0.45 + (W.a - 0.5) * 0.3 + low * 0.08;
        let peel = smoothstep(0.0, 0.06 + min(fw, 0.05) * 2.0, pk - (0.76 - age * 0.12)) * (1.0 - 0.5 * smoothstep(0.01, 0.06, fw));
        s.r = mix(s.r, 0.85, peel); s.sheen *= 1.0 - peel; c = mix(c, vec3f(0.11, 0.095, 0.08) * (0.7 + 0.6 * w.g), peel * 0.45);
        c *= 1.0 - 0.6 * groove;
      }
      s.alb = c;
      // rain runs from eaves and sills, road dirt from below
      let st3 = rlS(vec2f(0.2, 0.13), so + 5.0, 1).b; let run = rlSat((st * 0.5 + st3 * 0.5 - 0.42) * 3.0) * rlSat(0.4 + (A.r - 0.4) * 1.5) * side * smoothstep(1.0, 2.2, vp.y);
      let top_ = smoothstep(2.6, 3.7, vp.y + (A.r - 0.5) * 0.8);
      rlCover(&s, sootc * 1.2, 0.8, (run * 0.55 + top_ * 0.6) * soot);
      rlCover(&s, vec3f(0.035, 0.03, 0.026), 0.7, run * dirt * 0.5);
      rlCover(&s, grime * (0.8 + 0.4 * st), 0.85, rlSat(low * (0.55 + st * 0.6) * dirt + cav * 0.35 * dirt) * 0.75);
      bump = vec3f(w.g - 0.5, w.a - 0.5, w.g - 0.5) * 0.08 * det;
    }
    case 9u: { // glass
      s.r = 0.05; s.alb = vec3f(0.0); s.f0 = vec3f(0.08);
      let sz = max(i.uv.zw, vec2f(0.05)); let ws = fract(f32(i.mat.w) * 0.1371 + H.a.x * 3.3);
      let edge = min(min(i.uv.x, sz.x - i.uv.x), min(i.uv.y, sz.y - i.uv.y));
      let film = rlSat((1.0 - smoothstep(0.0, 0.08, edge)) * 0.6 + (Bq.a - 0.55) * 1.2 + (st - 0.6)) * dirt;
      let d = -rlXi(B, V); let out_ = envSpec(i.wp, -V, 0.25);
      let tsv0 = terrainSunVis(i.wp); let sunIn = rlSat(0.5 + abs(dot(ng, rlSunDir()))) * tsv0;
      var c = vec3f(0.01) * out_;
      if (sub != 1u && sub != 5u && an.z > 0.7) { c = rlInterior(lp, ln, d, H, i.uv.xy, sz, sub, ws, out_, sunIn); }
      else if (sub == 1u) { c += vec3f(0.06, 0.025, 0.008) * H.b.x; } else if (sub != 5u) { c = vec3f(0.08, 0.05, 0.025) * H.b.z; }
      if (sub == 2u) { c = c * vec3f(1.0, 0.75, 0.4) + vec3f(0.12, 0.07, 0.02) * H.b.z; }
      s.em = c * (1.0 - film * 0.6);
      bump = (vec3f(fract(ws * 3.3), fract(ws * 7.1), 0.0) - 0.5) * 0.03 + (A.rga - 0.5) * 0.025 + vec3f(st - 0.5) * 0.01;
      rlCover(&s, vec3f(0.06, 0.055, 0.05), 0.5, film * 0.6);
    }
    case 10u: { // roof
      let w = rlS(vec2f(0.08, 0.6), so, 1);
      s.alb = select(vec3f(0.07, 0.066, 0.062), vec3f(0.06, 0.058, 0.056), sub == 1u) * min(tint, vec3f(1.0)) * (0.7 + 0.6 * A.r); s.r = 0.55 + 0.4 * (w.r - 0.5) + 0.2 * (Bq.g - 0.5); wave = (W.rg - 0.5) * 0.04;
      if (sub == 0u) { s.alb *= 1.0 - 0.35 * (1.0 - smoothstep(0.01, 0.02 + fw, abs(fract(lp.x / 0.9) - 0.5) * 0.9)); }
      if (sub == 1u) { rlCover(&s, rlRust(A.g), 0.85, rlSat((A.a - 0.5) * 3.0 + (Bq.g - 0.5)) * age); }
      if (sub == 2u) { let g = textureSampleLevel(tx, sm, i.uv.xy * vec2f(0.3, 0.8), 0, clamp(log2(fw * 300.0), 0.0, 9.0)); s.alb = vec3f(0.13, 0.115, 0.1) * (0.6 + 0.8 * g.r); }
      rlCover(&s, sootc, 0.92, soot * rlSat(0.45 + (w.g - 0.5) * 1.6 + (1.0 - smoothstep(0.2, 1.4, abs(vp.z))) * 0.5));
    }
    case 11u: { s.alb = vec3f(0.025) * tint; s.r = 0.6; }
    case 12u: {
      s.alb = vec3f(0.04); s.r = 0.08; let c = length(i.uv.xy);
      var e = vec3f(1.0, 0.78, 0.5) * select(9.0 * (0.12 + 0.88 * exp(-c * c * 6.0)), 3.0, isT) * H.b.y;
      if (sub == 1u) { e = vec3f(6.0, 0.4, 0.15); } if (sub == 2u) { e = vec3f(6.0, 3.2, 0.6); } if (sub == 3u) { e = vec3f(0.6, 0.45, 0.3); }
      s.em = e * (1.0 - 0.6 * rlSat(c));
    }
    case 15u: {
      s.alb = vec3f(0.035, 0.032, 0.03) * tint; if (sub == 2u) { s.alb = vec3f(0.09, 0.05, 0.025) * tint * (0.7 + 0.6 * Bq.r); }
      s.em = s.alb * vec3f(1.0, 0.6, 0.3) * H.b.z * 1.5;
      if (isL) { let d = length(vp - ${v3(A.firehole)}); s.em = s.alb * vec3f(1.0, 0.45, 0.14) * 1.6 / (0.4 + d * d) * H.b.x; }
      if (sub == 1u) { s.em = vec3f(14.0, 5.0, 1.0) * H.b.x * (0.85 + 0.15 * sin(rlTime() * 11.0 + lp.z * 20.0)); }
    }
    case 17u, 21u: { // cast and weathered iron
      let g = rlS(vec2f(2.1), so2, 2);
      if (mid == 21u) { rlMetal(&s, vec3f(0.4) * tint * (0.8 + 0.3 * Bq.r), 0.45); }
      else { rlMetal(&s, vec3f(0.11, 0.105, 0.1) * max(tint, vec3f(0.5)) * (0.7 + 0.6 * g.r), 0.46 + 0.25 * (A.r - 0.5) + 0.1 * (g.a - 0.5)); s.alb = vec3f(0.03, 0.029, 0.028) * tint; }
      var rk = rlSat((g.r + A.a - 1.15) * 3.0) * select(0.6, 0.35, isL); if (mid == 17u && sub == 1u) { rk = rlSat(rk + 0.35 + (Bq.g - 0.5)); }
      rlCover(&s, rlRust(g.b * 0.8), 0.85, rk * (0.5 + age * 0.7));
      if (mid == 17u && sub != 1u) { let oil = rlSat((A.g - 0.4) * 2.0 + cav * 0.5 + select(0.0, 0.5, sub == 2u)); s.r = mix(s.r, 0.25, oil); s.alb *= 1.0 - 0.4 * oil; }
      if (!isL && !isT) { rlCover(&s, vec3f(0.09, 0.07, 0.055), 0.85, rlSat(0.3 + (Bq.r - 0.5) + up * 0.4) * dirt); }
      s.f0 = mix(s.f0, vec3f(0.35, 0.34, 0.33), chip * 0.6); bump = (g.rgb - 0.5) * 0.12 * det;
    }
    case 18u: { s.alb = sootc; s.r = 0.95; s.f0 = vec3f(0.02); }
    case 14u: { // bark: furrows run along the trunk (uv.x)
      let f = max(fw, 1e-4); let bu = vec2f(0.35, 2.2); let bw = vec2f(0.5, 1.6);
      let w = textureSampleGrad(tx, sm, i.uv.xy * bu + so2, 3, uvx * bu, uvy * bu);
      let w2 = textureSampleGrad(tx, sm, i.uv.xy * bu + so2 + vec2f(0.0, 0.01), 3, uvx * bu, uvy * bu);
      let g = textureSampleGrad(tx, sm, i.uv.xy * bw + so2, 2, uvx * bw, uvy * bw);
      let bl = rlS(vec2f(0.5, 2.0), so2, 1);
      var c = RL_BARK * tint * (0.62 + 0.7 * w.g) * (0.45 + 0.9 * w.r);
      c = mix(c, c * vec3f(1.35, 0.95, 0.75), rlSat((bl.a - 0.5) * 3.0) * 0.7); // fresh scuffed bark
      c *= 0.8 + 0.4 * g.r;
      s.alb = c; s.r = 0.9; s.f0 = vec3f(0.03); s.ao = 0.55 + 0.45 * rlSat(w.r * 1.6);
      bump = rlLift(an, vec2f(g.g - 0.5, (w2.r - w.r) * 3.0)) * 0.9;
      rlCover(&s, sootc * 1.5, 0.9, up * soot * 0.3);
    }
    case 19u: { // sawn log end
      let q = i.uv.xy * 2.0; let f = max(fw, 1e-4);
      let nz = textureSampleGrad(tx, sm, q * 1.3 + so2, 0, uvx * 2.6, uvy * 2.6);
      let rr = length(q) * 170.0 + (nz.a - 0.5) * 6.0;
      let rings = (0.5 + 0.5 * sin(rr)) * (1.0 - smoothstep(0.002, 0.012, f));
      let saw = 0.5 + 0.5 * sin((q.y + 0.06 * q.x * q.x) * 420.0 + nz.r * 2.0) * (1.0 - smoothstep(0.002, 0.008, f));
      s.alb = RL_END * tint * (0.82 + 0.25 * rings) * (0.8 + 0.35 * nz.a) * (0.94 + 0.1 * saw); s.r = 0.85; s.f0 = vec3f(0.03);
      rlCover(&s, vec3f(0.13, 0.12, 0.105) * (0.8 + 0.4 * nz.r), 0.9, 0.25 + 0.4 * age * (0.5 + A.r));
    }
    case 20u: {
      let f = max(fw, 1e-4);
      let cs = vec2f(0.6); let cn = textureSampleGrad(tx, sm, i.uv.xy * cs + so2, 1, uvx * cs, uvy * cs);
      s.r = 0.92; s.f0 = vec3f(0.025); s.fuzz = 1.0;
      // weave
      let pitch = select(260.0, 620.0, sub == 4u); let wk = 1.0 - smoothstep(0.002, 0.006, f);
      let wv = sin(i.uv.xy * pitch * select(2.4, 1.0, sub == 4u));
      if (sub == 1u) { s.alb = vec3f(0.05, 0.025, 0.015) * tint; s.r = 0.5; s.f0 = vec3f(0.04); s.fuzz = 0.0; }
      else if (sub == 2u) { s.alb = vec3f(0.12, 0.04, 0.03) * tint; }
      else if (sub == 4u) { s.alb = RL_SACK * tint * (0.8 + 0.35 * cn.r) * (1.0 + 0.15 * wv.x * wv.y * wk); rlCover(&s, grime, 0.9, rlSat((cn.a - 0.55) * 3.0) * 0.4 * dirt); }
      else if (sub == 5u) { s.alb = RL_ROPE * tint * (0.75 + 0.4 * Bq.g) * (0.85 + 0.15 * sin((lp.x + lp.y + lp.z) * 260.0) * wk); }
      else {
        let base = select(RL_CANVAS * tint, RL_FLAP, isFlap);
        let fs2 = vec2f(2.6, 0.9); let fn1 = textureSampleGrad(tx, sm, i.uv.xy * fs2 + so, 1, uvx * fs2, uvy * fs2);
        var c = rlLibCloth(select(0u, 1u, isFlap), i.wp, ng, lp, ln, rlXd(B, vec3f(1, 0, 0)), rlXd(B, vec3f(0, 1, 0)), f, fract(seed), base);
        c *= (0.82 + 0.34 * cn.r) * (0.95 + 0.1 * fn1.g) * (1.0 + 0.08 * (wv.x + wv.y) * wk);
        // seams between bolts of cloth
        let sw = select(0.9, 0.8, isFlap); let sd = abs(fract(i.uv.x / sw + 0.5) - 0.5) * sw;
        let seam = (1.0 - smoothstep(0.006, 0.012 + f, sd)) * (1.0 - 0.6 * smoothstep(0.01, 0.05, f));
        c *= (1.0 - 0.3 * seam) * (0.93 + 0.12 * rlHash(vec2f(floor(i.uv.x / sw), seed)));
        if (isFlap) { // hemmed border, mended patch and eyelets
          let sz = i.uv.zw; let e = min(min(i.uv.x, sz.x - i.uv.x), min(i.uv.y, sz.y - i.uv.y));
          let hemw = 1.0 - smoothstep(0.045, 0.05 + f, e); c *= 1.0 - 0.18 * hemw;
          c *= 1.0 - 0.3 * (1.0 - smoothstep(0.002, 0.004 + f, abs(e - 0.035))) * step(0.4, fract((i.uv.x + i.uv.y) * 60.0) + 1.0 - wk) ;
          let eq = vec2f(fract(i.uv.x / 0.3) - 0.5, 0.0).x * 0.3; let ey = length(vec2f(eq, min(i.uv.y, sz.y - i.uv.y) - 0.024));
          c = mix(c, vec3f(0.02), (1.0 - smoothstep(0.008, 0.011 + f, ey)) * (1.0 - smoothstep(0.01, 0.04, f)) * 0.8);
          let pq = abs(i.uv.xy - vec2f(1.45, 0.95)) - vec2f(0.22, 0.17); let pd = max(pq.x, pq.y);
          c = mix(c, c * vec3f(1.3, 1.35, 1.4), 1.0 - smoothstep(-f * 0.5, f * 0.5, pd)); c *= 1.0 - 0.35 * (1.0 - smoothstep(0.003, 0.006 + f, abs(pd)));
          s.trans = c * vec3f(0.55, 0.45, 0.3); s.ao = 1.0;
        }
        s.alb = c;
        rlCover(&s, vec3f(0.09, 0.075, 0.058), 0.92, rlSat(rlSat((cn.a - 0.55) * 2.5) * 0.45 + low * 0.35) * dirt);
        rlCover(&s, sootc * 1.6, 0.92, up * soot * (0.2 + 0.35 * cn.r) * 0.7);
        // creases
        let ks = vec2f(0.9, 0.35); let k0 = textureSampleGrad(tx, sm, i.uv.xy * ks + so2, 1, uvx * ks, uvy * ks); let k1 = textureSampleGrad(tx, sm, i.uv.xy * ks + so2 + vec2f(0.02, 0.0), 1, uvx * ks, uvy * ks); let k2 = textureSampleGrad(tx, sm, i.uv.xy * ks + so2 + vec2f(0.0, 0.02), 1, uvx * ks, uvy * ks);
        let g2 = vec2f(k1.r - k0.r, k2.r - k0.r) * select(1.6, 2.4, isFlap) + wv * 0.04 * wk;
        // tangent along uv.x
        let d1 = cross(wdy, ng); let d2 = cross(ng, wdx); let T_ = d1 * uvx.x + d2 * uvy.x; let B_ = d1 * uvx.y + d2 * uvy.y; let im = inverseSqrt(max(max(dot(T_, T_), dot(B_, B_)), 1e-30));
        bump = rlXi(B, (T_ * g2.x + B_ * g2.y) * im);
      }
    }
    case 22u: { s.alb = vec3f(0.02); let fl_ = 0.85 + 0.15 * sin(rlTime() * 9.0 + lp.x * 3.0); s.em = select(vec3f(10.0, 3.4, 0.6), vec3f(3.2, 0.9, 0.15), sub == 1u) * H.b.x * (0.6 + 0.5 * Bq.r) * fl_; }
    default: { s.alb = vec3f(0.1) * tint; s.r = 0.8; }
  }
  let n = rlBump(ng, rlXd(B, bump * mix(0.35, 1.0, det) + rlLift(an, wave) * farK));
  let sheen = s.sheen * select(1.0, s.coat * s.coat, s.coat > 0.01);
  var r = rlSpecAA(max(s.r, 0.04), dot(dn, dn) * 0.5); var f0 = s.f0;
  if (s.coat > 0.01) { let cw = smoothstep(0.0, 0.8, s.coat); r = mix(r, rlSpecAA(s.cr, dot(dn, dn) * 0.5), cw); f0 = mix(f0, vec3f(select(0.045, 0.036, isL)), cw); }
  let L = rlSunDir(); let vn2 = max(dot(n, V), 0.02);
  let Fld = field(i.wp); let avg = fieldM(Fld); let sp_ = i.wp + vec3f(0.0, 2.5 - vp.y, 0.0); var tsv = terrainSunVis(sp_); if (tsv > 0.0) { tsv *= sunAtt(sp_); }
  let wb = rlXd(Rv, t.bent);
  let amb = rlLightIn(Fld, wb, avg, tsv, t);
  // sampling a little off the surface keeps raking light free of acne from the coarser caster
  var sv = 0.0; if (dot(ng, L) > -0.02 && tsv > 0.0) { sv = sunVis(i.wp + ng * ((0.025 + 0.06 * (1.0 - rlSat(dot(ng, L) * 2.0))) * (1.0 + 2.0 * smoothstep(0.01, 0.06, fw))), ng) * smoothstep(-0.02, 0.06, dot(ng, L)); }
  let nl = max(dot(n, L), 0.0); let E = rlSunE() * sv;
  let Fr = mix(envBRDF(f0, r, vn2), rlEnvBRDF(f0, r, vn2), smoothstep(0.06, 0.2, f0.g));
  var c = s.alb * (1.0 - Fr) * (amb * s.ao + E * nl * (0.4 + 0.6 * s.ao));
  if (s.fuzz > 0.0) { // cloth: soft wrap, grazing sheen, light through the sheet
    c += s.alb * E * max(dot(n, L) * 0.6 + 0.1, 0.0) * 0.25 * (1.0 - nl);
    let fz = pow(1.0 - vn2, 4.0); c += (s.alb * 0.8 + 0.02) * fz * (amb * 0.6 + E * rlSat(dot(n, L) + 0.3) * 0.25);
    if (isFlap && dot(ng, L) < 0.05 && tsv > 0.0) { let bt = sunVis(i.wp - ng * 0.08 + L * 0.12, -ng); c += s.trans * rlSunE() * bt * (0.3 + 0.7 * rlSat(-dot(ng, L))) * (0.8 + 1.5 * pow(rlSat(dot(-V, L)), 4.0)); }
    if (isFlap) { c += s.trans * fieldE(Fld, -ng) * 0.3; }
  }
  var refl = reflect(-V, n); var rr = r;
  if (s.aniso > 0.5) {
    var T_ = rlXd(B, tang); T_ = normalize(T_ - n * dot(T_, n) + vec3f(1e-4)); let at = max(0.03, r * r * 0.5); let ab = r * r * 2.2;
    if (sv > 0.0) { c += rlAniso(n, T_, V, L, at, ab, f0) * E; }
    let bt = cross(n, T_); let aN = cross(cross(bt, V), bt); refl = reflect(-V, normalize(mix(n, aN, 0.5))); rr = sqrt(ab) ;
  } else if (sv > 0.0) {
    // varnished finishes: trim the long GGX tail, which otherwise greys whole panels at raking incidence
    // grime films and micro-relief mask part of the grazing lobe on worn surfaces
    let mask = mix(1.0, 0.5, smoothstep(0.45, 0.1, min(nl, vn2)) * smoothstep(0.25, 0.6, r) * step(max(f0.r, f0.g), 0.1));
    var sp = rlSpec(n, V, L, max(r, 0.14), f0);
    if (sheen > 0.01) { let nh = rlSat(dot(n, normalize(V + L))); let a2 = max(r, 0.14) * max(r, 0.14); let q = (1.0 - nh * nh) / max(nh * nh * a2 * a2, 1e-5); let tail = select(0.35, 0.08, isL); sp *= mix(1.0, tail + (1.0 - tail) * exp(-q * select(0.15, 0.3, isL)), rlSat(sheen)); }
    sp *= mask;
    if (isL && (mid == 0u || mid == 1u)) { sp *= mix(0.8, 0.45, smoothstep(0.008, 0.04, fw)); }
    c += sp / (1.0 + sp / 12.0) * E * s.ao; }
  if (dot(refl, ng) < 0.0) { refl = reflect(refl, ng); }
  // reflection occlusion from the baked cube, relaxed for tight lobes
  var so_ = t.vis;
  if (H.dim.x > 1.0) { let C = rlCube(H, vp + vn * H.org.w * 0.8); let dv = rlCubeDir(C, rlXi(Rv, refl)); so_ = mix(dv, t.vis, r); so_ = mix(rlSat(so_ * 1.6 - 0.1), rlSat(so_ * 1.2), r); }
  var env = mix(avg * (0.08 + t.bounce), envSpec(i.wp, refl, rr), so_) * s.ao;
  // blued japanning: keep warm bounce off the lit bank from turning the jacket sandy at a distance
  if (isL && (mid == 0u || mid == 1u)) { let k = smoothstep(0.008, 0.04, fw); env = mix(env, vec3f(rlLum(env)) * vec3f(0.8, 0.9, 1.12), 0.35 + 0.4 * k) * (1.0 - 0.3 * k); }
  let through = 1.0 - rlLum(Fr);
  c += env * Fr + s.em * through;
  if (H.ext.x > 0.5) { if (H.ext.x < 1.5) { c = vec3f(t.vis); } else if (H.ext.x < 2.5) { c = amb; } else { c = s.alb; } }
  return makeOut(c, i.wp, i.pp);
}
`;
};
const DECAL = /* wgsl */ `
@fragment fn fs(i: VO) -> GOut {
  let d = textureSample(dtx, smc, i.uv.xy); let lp = i.lp.xyz;
  /*haul-decal*/
  let q = vec2f(lp.x + lp.z, lp.y); let w = textureSample(tx, sm, q * 0.5, 1); let e = textureSample(tx, sm, q * 1.7, 2);
  let H = rlV(i.bi.y);
  // lettering of the engine and tender is chipped and faded in places
  let own = select(0.0, 1.0, i.bi.y <= 1u);
  let chip = own * rlSat((e.r + e.b - 1.2) * 3.0 + (w.r - 0.5) * 1.0);
  if (d.r * (1.0 - rlSat((e.r + e.b - 1.15) * 3.0) * H.a.w) * (1.0 - 0.8 * chip) < 0.35) { discard; }
  let n = normalize(i.n); let V = normalize(rlCam() - i.wp); let Rv = bn[i.bi.z];
  let t = rlTransfer(H, i.vp, rlXi(Rv, n));
  var c = pow(i.col.rgb, vec3f(2.2)) * 0.75;
  c = mix(c, c * 0.25, d.g); c *= (0.7 + 0.4 * w.r) * (1.0 - 0.5 * H.a.y * rlSat(w.g));
  c = mix(c, vec3f(0.07, 0.06, 0.05), H.a.z * 0.3);
  c = mix(c, vec3f(0.16, 0.145, 0.12), own * (0.15 + 0.45 * rlSat((w.g - 0.35) * 2.0)));
  let amb = rlLightIn(field(i.wp), rlXd(Rv, t.bent), ambientAvg(i.wp), terrainSunVis(i.wp), t);
  let sv = sunVis(i.wp, n);
  let gold = i.mat.y == 1u;
  let f0 = select(vec3f(0.03), c * 1.2, gold);
  var o = select(c, c * 0.3, gold) * (amb + rlSunE() * sv * max(dot(n, rlSunDir()), 0.0));
  o += rlSpec(n, V, rlSunDir(), 0.5, f0) * rlSunE() * sv + envSpec(i.wp, reflect(-V, n), 0.45) * rlEnvBRDF(f0, 0.45, max(dot(n, V), 0.02)) * t.vis;
  return makeOut(o, i.wp, i.pp);
}
`;
import { slimTrain } from './slim.js';
export const trainShader = (atlas, kind, o = {}) => {
  const c = trainShader0(atlas, kind, o);
  return kind === 'shadow' || o.ref ? c : slimTrain(c);
};
const trainShader0 = (atlas, kind, o = {}) =>
  kind === 'shadow'
    ? HEAD(atlas, o.canvas) + '@fragment fn fs(i: VO) -> GOut { return makeOut(i.col.rgb, i.wp, i.pp); }'
    : (kind === 'decal' ? '' : o.lib || '') +
      HEAD(atlas, o.canvas) +
      huX.body(kind) +
      (kind === 'decal'
        ? huX.decal(DECAL)
        : o.lib
          ? libBody(v3(FLAP_TONE), INTERIOR, kind, o.env, o.dbg, o.lib, o.gear, o.group)
          : BODY(o.pal, '', o.ref));
