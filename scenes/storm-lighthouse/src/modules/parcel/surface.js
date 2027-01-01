import { gilSeaSurface } from '../../gil/sea/hook.js';
import { EV_FOAM } from '../../evo/stages.js';
import { CRAG_SURF_FN, CRAG_SURF } from '../crag/world.js';

import { COMMON, GUIDE } from './field.js';
import { SHORE_LOOKUP } from './shore.js';
import { FIELD_TRANSPORT, SURFACE_TRANSPORT } from './transport.js';
import { PARCEL_LIGHT, BODY } from './light.js';
import { RING } from './rings.js';

export const HEAD =
  /* wgsl */ `
// #include common
struct View { rings: array<vec4f, 16>, cam: vec4f, clip: vec4f, t0: vec4f, t1: vec4f, t2: vec4f, t3: vec4f, t4: vec4f, t5: vec4f, k: array<vec4f, 12> };
` +
  COMMON +
  /* wgsl */ `
fn lvlOf(p: vec2f) -> f32 { let r = abs(p - view.clip.xy); let m = max(r.x, r.y); return select(select(select(3.0, 2.0, m < LV[2] * 0.97), 1.0, m < LV[1] * 0.97), 0.0, m < LV[0] * 0.97); }
fn lvUV(p: vec2f, l: i32) -> vec2f { return (p - view.clip.xy) / (2.0 * LV[l]) + 0.5; }
fn cA(p: vec2f) -> vec4f { let l = i32(lvlOf(p)); return textureSampleLevel(A_, clp, lvUV(p, l), l, 0.0); }
fn cB(p: vec2f) -> vec4f { let l = i32(lvlOf(p)); return textureSampleLevel(B_, clp, lvUV(p, l), l, 0.0); }
fn cC(p: vec2f) -> vec4f { let l = i32(lvlOf(p)); return textureSampleLevel(A_, clp, lvUV(p, l), l + 4, 0.0); }
fn edgeW(p: vec2f, l: i32) -> f32 { if (l >= 3) { return 0.0; } let r = abs(p - view.clip.xy); return smoothstep(0.8 * LV[l], 0.97 * LV[l], max(r.x, r.y)); }
fn sA(p: vec2f) -> vec4f { let l = i32(lvlOf(p)); let a = textureSampleLevel(A_, clp, lvUV(p, l), l, 0.0); let w = edgeW(p, l); if (w <= 0.0) { return a; } return mix(a, textureSampleLevel(A_, clp, lvUV(p, l + 1), l + 1, 0.0), w); }
fn sB(p: vec2f, o: i32) -> vec4f { let l = i32(lvlOf(p)); let a = textureSampleLevel(B_, clp, lvUV(p, l), l + o, 0.0); let w = edgeW(p, l); if (w <= 0.0) { return a; } return mix(a, textureSampleLevel(B_, clp, lvUV(p, l + 1), l + 1 + o, 0.0), w); }
fn cD(p: vec2f) -> vec4f { let l = i32(lvlOf(p)); return textureSampleLevel(B_, clp, lvUV(p, l), l + 4, 0.0); }
fn bandD(p: vec2f, i: i32, sp: f32) -> vec3f { let d = textureSampleLevel(dispT, rep, bUV(p, i), i, bLod(sp, i)).xyz; let h = fromB(d.xz, i); return vec3f(h.x, d.y, h.y); }
fn chopGain(p: vec2f, h: f32) -> f32 {
  let n = textureSampleLevel(foamT, rep, p / 1900.0, 3.0).a;
  return (0.65 + 0.7 * n) * (0.85 + 0.12 * clamp(h / HSD, -2.0, 2.0));
}
fn evBreak(p: vec2f, h: f32, fr: f32) -> f32 {
  let wq = vec2f(dot(p, WIND) - view.cam.w * 8.0, dot(p, ACROSS));
  let n = vnoise2(wq / vec2f(40.0, 55.0)) * 0.65 + vnoise2(wq / vec2f(14.0, 20.0) + 7.0) * 0.35;
  let sel = smoothstep(0.55, 0.72, n);
  return saturate(max(fr, smoothstep(0.6, 1.6, h / HSD + (n - 0.5) * 1.5) * sel));
}
fn seaDisp(p: vec2f, sp: f32) -> vec4f {
  let a = sA(p);
  let l = lvlOf(p);
  var d = a.xyz;
  let k1 = 1.0 - smoothstep(6.0, 16.0, sp);
  if (k1 > 0.0) {
    let g = chopGain(p, a.y) * mix(1.15, 1.0, saturate(cC(p).w));
    let fgG = 1.0 - smoothstep(50.0, 130.0, length(p - view.cam.xz));
    d += bandD(p, 1, sp) * vec3f(0.3, 1.25 - 0.3 * fgG, 0.3) * g * k1 * frame.ev12.z;
    let k2 = 1.0 - smoothstep(1.2, 3.0, sp);
    if (k2 > 0.0) { d += bandD(p, 2, sp) * vec3f(0.5 - 0.2 * fgG, 1.0 - 0.3 * fgG, 0.5 - 0.2 * fgG) * g * k2 * frame.ev12.z; }
  }
  if (sp < 8.0) {
    let fr_ = sB(p, 4).x;
    let kh = (1.0 - smoothstep(2.0, 8.0, sp)) * fr_;
    let lump = 0.6 + 0.8 * textureSampleLevel(foamT, rep, p / 37.0, 4.5).b;
    d.y += kh * 0.25 * lump;
    if (frame.ev9.w > 0.0) {
      let br = evBreak(p, a.y, fr_);
      let lump2 = textureSampleLevel(foamT, rep, p / 60.0, 4.5).b;
      let hh = frame.ev9.w * br * (0.4 + 1.2 * lump2) * (1.0 - smoothstep(2.0, 8.0, sp)) * smoothstep(30.0, 90.0, length(p - view.cam.xz));
      d.y += hh; d.x += WIND.x * hh * 0.6; d.z += WIND.y * hh * 0.6;
    }
  }
  { let lowC = (1.0 - smoothstep(17.0, 23.0, view.cam.y)) * (1.0 - smoothstep(15.0, 70.0, length(p - view.cam.xz))); if (lowC > 0.0 && d.y > 2.0) { d.y = mix(d.y, 2.0 + (d.y - 2.0) * 0.5, lowC); } }
  if (l > 2.5) { let r = abs(p - view.clip.xy); d *= 1.0 - smoothstep(LV[3] * 0.7, LV[3] * 0.98, max(r.x, r.y)); }
  return vec4f(d, a.w);
}
`;

export const SURFACE = gilSeaSurface(
  /* wgsl */ `
// #include sceneinputs
@group(2) @binding(0) var<uniform> view: View;
@group(2) @binding(1) var rep: sampler;
@group(2) @binding(2) var clp: sampler;
@group(2) @binding(3) var A_: texture_2d_array<f32>;
@group(2) @binding(4) var B_: texture_2d_array<f32>;
@group(2) @binding(5) var dispT: texture_2d_array<f32>;
@group(2) @binding(6) var slopeT: texture_2d_array<f32>;
@group(2) @binding(7) var shoreT: texture_2d<f32>;
@group(2) @binding(8) var foamT: texture_2d<f32>;
@group(2) @binding(9) var webT: texture_2d<f32>;
` +
    HEAD +
    GUIDE +
    SHORE_LOOKUP +
    PARCEL_LIGHT +
    BODY +
    FIELD_TRANSPORT +
    SURFACE_TRANSPORT +
    EV_FOAM +
    CRAG_SURF_FN +
    /* wgsl */ `
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) w: vec3f,
  @location(1) rest: vec2f,
  @location(2) cur: vec4f,
  @location(3) prev: vec4f,
  @location(4) info: vec4f,
  @location(5) lit: vec4f,
  @location(6) gd: vec4f,
};
@vertex fn vs(@location(0) g: vec2f, @builtin(instance_index) ii: u32) -> VO {
  let R = view.rings[ii];
  var p = R.xy + g * R.z;
  let rel = abs(p - view.cam.xz);
  let k = saturate((max(rel.x, rel.y) / (R.z * ${RING.cells / 2}.0) - 0.72) / 0.2);
  p -= fract(g * 0.5) * 2.0 * R.z * k;
  let sp = R.z * (1.0 + k) * 1.5;
  let d = seaDisp(p, sp);
  let b0 = cB(p); let h0 = b0.w;
  var w = vec3f(p.x + d.x, d.y, p.y + d.z);
  let e = max(8.0, sp);
  let around = 0.25 * (cA(p + vec2f(e, 0)).y + cA(p - vec2f(e, 0)).y + cA(p + vec2f(0, e)).y + cA(p - vec2f(0, e)).y);
  var occ = 0.0;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * 1.5708 + 0.6; let o = vec2f(cos(a), sin(a));
    occ += max(max(cA(p + o * 14.0).y - d.y, 0.0) / 14.0, max(cA(p + o * 34.0).y - d.y, 0.0) / 34.0);
  }
  let L = frame.keyDir.xyz;
  var clr = 3.0; var cp = vec3f(0.0, 40.0, 0.0);
  let prec = 1.0 - smoothstep(6.0, 30.0, sp);
  let hs = cA(p).y;
  if (sp < 64.0) {
    if (!tOff(1u)) { clr = clamp(hs - waveCeil(p, hs, L, sp), -3.0, 3.0); }
    if (!tOff(4u) && h0 > -1.5) { cp = crestPath(p, hs, b0.xy, L, sp); }
  }
  let dc = w.xz - view.cam.xz;
  w.y -= dot(dc, dc) / 1.2742e7;
  var o: VO;
  o.w = w; o.rest = p; o.pos = frame.viewProj * vec4f(w, 1.0);
  o.cur = frame.viewProjNJ * vec4f(w, 1.0);
  o.prev = frame.prevViewProjNJ * vec4f(w - cC(p).xyz * view.clip.z, 1.0);
  o.info = vec4f(h0, d.y - around, 1.0 - saturate(occ * 0.9), clr);
  o.lit = vec4f(cp, prec);
  o.gd = vec4f(0.0);
  if (cC(p).w > 0.01) { var G: Guide; var kk = 1.0; if (view.rings[15].x > 0.0) { G = focusAt(p, view.cam.w, shoreAt(p).x, view.rings[15], false); kk = 1.5; } else { G = guideAt(p, view.cam.w, shoreAt(p).x); } o.gd = vec4f(G.env * smoothstep(2.0, 18.0, shoreAt(p).x), G.face * (1.0 - 0.8 * saturate(G.rush)), G.lip, max(G.k * kk, G.rush * 1.5)); }
  return o;
}

fn eddy(p: vec2f, t: f32) -> vec2f {
  let a = t / 24.0 * TAU;
  var o = vec2f(0.0);
  o += 0.25 * vec2f(sin(p.y * 0.33 + 2.0 * a + sin(p.x * 0.17)), cos(p.x * 0.31 - a + sin(p.y * 0.21)));
  o += 1.0 * vec2f(sin(dot(p, vec2f(0.05, 0.11)) + a), cos(dot(p, vec2f(0.12, -0.04)) - a));
  return o;
}

fn windF(v: vec2f) -> vec2f { return vec2f(dot(v, WIND), dot(v, ACROSS)); }
fn turnF(v: vec2f) -> vec2f { return vec2f(0.8 * v.x - 0.6 * v.y, 0.6 * v.x + 0.8 * v.y); }
fn driftWeb(q: vec2f, gx: vec2f, gy: vec2f, m: vec2f, o: f32, t: f32, run: vec2f) -> vec4f {
  let a = fract(t / 6.0 + o + q.y / 700.0); let b = fract(a + 0.5); let w = abs(1.0 - 2.0 * a);
  let uv = q / m + o; let st = run / m;
  let s0 = textureSampleGrad(webT, rep, uv - st * a, gx / m, gy / m) - 0.5;
  let s1 = textureSampleGrad(webT, rep, uv - st * b + vec2f(0.37, 0.71), gx / m, gy / m) - 0.5;
  return mix(s0, s1, w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn stillWeb(q: vec2f, gx: vec2f, gy: vec2f, m: vec2f, o: f32) -> vec4f { return textureSampleGrad(webT, rep, q / m + o, gx / m, gy / m) - 0.5; }
fn sumK(k: vec3f) -> vec3f { return k * 0.3; }
fn q0b(p: vec2f, t: f32) -> vec2f { return p + eddy(p, t); }
fn fres(mu: f32, sig: f32) -> f32 { return 0.02 + 0.98 * pow(1.0 - saturate(mu), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * pow(sig, 1.5)); }

@fragment fn fs(i: VO) -> SceneOut {
  let t = view.cam.w;
  let p = i.rest;
  let tc = frame.camPos.xyz - i.w; let dist = length(tc); let V = tc / dist;
  let dx = dpdx(p); let dy = dpdy(p);
  let fraw = max(length(dx), length(dy));
  let keep4 = mix(0.3, 0.14, smoothstep(60.0, 160.0, dist)) * fraw;
  let fx_ = dx * max(1.0, keep4 / max(length(dx), 1e-5)); let fy_ = dy * max(1.0, keep4 / max(length(dy), 1e-5));
  let fmax = fraw; let fmin = max(min(length(dx), length(dy)), 1e-4);
  let foot = sqrt(fmax * fmin);
  let B = sB(p, 0); let Dd = sB(p, 4);
  let hN = i.info.x / HSD;

  let far = 1.0 - smoothstep(LV[3] * 0.5, LV[3] * 0.95, max(abs(p.x - view.clip.x), abs(p.y - view.clip.y)));
  let big = B.xy * far * 1.15;
  let sideV = mix(0.2, 1.0, 1.0 - smoothstep(0.35, 0.8, V.y)); let clrG = saturate(i.gd.x) * sideV; let faceG = saturate(i.gd.y) * sideV; let lipG = saturate(i.gd.z) * sideV;
  let g = frame.ev4.x * mix(1.0, chopGain(p, B.w), 0.6) * 0.9 * mix(1.15, 1.4, faceG);
  let dwarp = (textureSampleLevel(webT, rep, p / 120.0, 3.0).ga) * 7.0 - 3.5;
  let Dm = mix(Dd, sB(p + dwarp, 4), 0.7);
  let cx = fx_ * view.k[0].x; let cy = fy_ * view.k[0].x;
  var mid = vec2f(0.0); var fine = vec2f(0.0); var lost = 0.012;
  let farR = smoothstep(250.0, 900.0, dist) * 0.6;
  let bendC = (textureSampleLevel(foamT, rep, p / 260.0, 5.0).ba - 0.5) * vec2f(1.0, -1.0) * view.k[9].w;
  let pc = p + bendC;
  for (var b = 1; b < 4; b++) {
    let pb = select(pc, p, b == 1);
    let s = textureSampleGrad(slopeT, rep, bUV(pb, b), b, toB(cx, b) / BL[b], toB(cy, b) / BL[b]);
    let amp = g * select(select(view.k[0].z, view.k[0].w, b == 3), view.k[0].y * (1.0 + 0.5 * farR), b == 1);
    let w = fromB(s.xy, b) * amp;
    if (b == 1) { mid += w; } else { fine += w; }
    lost += max(s.z - dot(s.xy, s.xy), 0.0) * min(amp * amp, 1.6);
  }
  let nk = 1.0 - smoothstep(0.8, 3.0, foot);
  if (nk > 0.0) {
    let Lb = 78.0 * view.k[10].x; let mr = mat2x2f(0.6, 0.8, -0.8, 0.6);
    let r = textureSampleGrad(slopeT, rep, mr * pc / Lb + 0.3, 2, mr * cx / Lb, mr * cy / Lb);
    mid += (r.xy * mr) * view.k[1].x * nk;
    let Lm = 24.0 * view.k[10].x; let m2 = mat2x2f(-0.28, 0.96, -0.96, -0.28);
    let r2 = textureSampleGrad(slopeT, rep, m2 * pc / Lm + 0.7, 2, m2 * cx / Lm, m2 * cy / Lm);
    fine += (r2.xy * m2) * view.k[1].x * 0.8 * (1.0 - smoothstep(0.4, 1.5, foot));
    let Ls = 15.0; let m3 = mat2x2f(0.8, -0.6, 0.6, 0.8);
    let r3 = textureSampleGrad(slopeT, rep, m3 * pc / Ls + 0.15, 3, m3 * cx / Ls, m3 * cy / Ls);
    fine += (r3.xy * m3) * view.k[0].w * 0.7 * (1.0 - smoothstep(0.2, 0.8, foot));
  }
  lost += 0.01 * view.k[1].x * (1.0 - nk) + 0.006 * smoothstep(0.4, 1.5, foot);
  let fgK = 1.0 - smoothstep(50.0, 140.0, dist);
  mid *= 1.0 - 0.35 * fgK; fine *= 1.0 + 0.1 * fgK;
  let chopS = fine + mid;
  let slope = big * view.k[1].y + mid + fine;
  let sig = sqrt(lost * 0.5);
  var N = normalize(vec3f(-slope.x, 1, -slope.y));
  let Bm = big + mid * 0.6;
  let Nm = normalize(vec3f(-Bm.x, 1, -Bm.y));
  let ndv = dot(N, V);
  if (ndv < 0.04) { N = normalize(N + V * (0.04 - ndv)); }
  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5);
  let Vh = normalize(V.xz + 1e-5);
  let soft = B.xy * far * 0.75 + mid * 0.5;
  let mss = lost + 0.006 * smoothstep(0.1, 1.5, foot);
  let mU = max(mss * 0.6, 0.004); let mC = max(mss * 0.4, 0.003);
  let shadow = seaKeySoft(i.w + vec3f(0, 0.5, 0));
  var waveVis = smoothstep(-1.2 - 0.4 * (1.0 - i.lit.w), 1.0 + 0.4 * (1.0 - i.lit.w), i.info.w + 0.1);
  if (tOff(1u)) { waveVis = 1.0; }
  let sunC = frame.keyColor.rgb * shadow * view.t3.w;
  let K = sunC * waveVis;
  let shore = shoreAt(p);
  let sd = max(shore.x, 0.0);
  let amb0 = ambientDiffuse(vec3f(0, 1, 0));
  let back9 = smoothstep(0.2, 0.95, dot(-Vh, Lh));
  let amb = mix(vec3f(luminance(amb0)), amb0, view.k[2].z) * (1.0 + 0.22 * back9);
  let muS = dot(Nm, L);
  let occW = clamp(0.6 + 0.45 * i.info.z, 0.6, 1.05);
  let ao = mix(mix(0.5 - 0.15 * farR, 1.25 + 0.35 * farR, smoothstep(-1.3, 1.7, hN)) * occW, 0.95, 1.0 - view.k[2].x);
  let tilt = clamp(1.0 + 2.6 * view.k[2].y * (1.0 + farR) * dot(-B.xy * far, Lh) + 2.0 * farR * dot(B.xy * far, -Vh), 0.65 - 0.25 * farR, 1.35 + 0.3 * farR);
  let cdir = normalize(Lh + 0.5 * Vh);
  let chopL = clamp(1.0 + view.k[1].z * frame.ev4.y * (1.0 - 0.35 * fgK) * dot(-chopS, cdir), max(0.3, 1.0 - 0.4 * frame.ev4.y), 1.0 + 0.55 * frame.ev4.y);

  // ---- foam amount
  let wdx = dpdx(i.w); let wdy = dpdy(i.w);
  let unfold = clamp(B.w, -8.0, 8.0) * B.xy * 1.2;
  let q = windF(q0b(p + (i.w.xz - p) * 0.75 + unfold, t)) - vec2f(i.info.x * 0.3, 0.0); let flow = vec2f(12.0, 0.0);
  let qx = windF(mix(fx_, wdx.xz * max(1.0, keep4 / max(length(wdx.xz), 1e-5)), 0.75)); let qy = windF(mix(fy_, wdy.xz * max(1.0, keep4 / max(length(wdy.xz), 1e-5)), 0.75));
  let ph = t / 24.0 * TAU; let orb = vec2f(cos(ph), sin(ph));
  let farK = smoothstep(0.7, 4.0, foot);
  let macroW = stillWeb(q + orb * 4.0, qx, qy, vec2f(420.0, 300.0), 0.13);
  let patchW = driftWeb(q, qx, qy, vec2f(170.0, 105.0), 0.57, t, flow);
  let spread = macroW.g * 0.7 + patchW.g * 0.8;
  let nearS = 1.0 - smoothstep(4.0, view.k[9].x, sd);
  let cw = driftWeb(windF(p), qx, qy, vec2f(60.0, 130.0) * view.k[9].y, 0.33, t, flow * 3.0);
  let groupW = stillWeb(windF(p) + orb * 3.0, qx * 2.0, qy * 2.0, vec2f(520.0, 380.0), 0.81);
  let groupK = groupW.a * 1.2 + groupW.g * 0.6;
  let pick = smoothstep(-0.02, 0.22, cw.a * 0.75 + cw.g * 0.7 + groupK * 1.5 + min(i.gd.w, 0.6) * 0.8 + 0.25 * (1.0 - smoothstep(20.0, 60.0, sd)) + (Dm.x - view.k[3].x) * 0.5 + view.k[10].y + (0.5 * groupK - 0.04) * smoothstep(120.0, 500.0, dist));
  let cap = saturate(Dm.x * 1.8) * mix(pick, saturate(view.k[10].z + spread), nearS) * view.k[3].y * mix(1.0, 0.75, smoothstep(0.4, 0.8, V.y) * (1.0 - nearS));
  let cw2 = driftWeb(windF(p), qx * 2.0, qy * 2.0, vec2f(150.0, 100.0) * view.k[9].y, 0.71, t, flow * 1.5);
  let pickR = smoothstep(-0.12, 0.25, cw2.a + groupK * (0.8 + 0.8 * farR) + patchW.g * 0.5 + cw.a * 0.8 + (Dm.y - view.k[3].x) * 0.4);
  var rest = saturate(Dm.y * view.k[3].z) * mix(pickR, 1.2, nearS);
  let zone = smoothstep(0.02, 0.3, macroW.a + patchW.a * 0.5);
  rest = max(rest, zone * saturate(0.5 + patchW.g * 2.0) * view.k[3].w);
  let clearing = smoothstep(-0.12, 0.12, macroW.a * 1.2 + patchW.a * 0.8 + groupK * 0.5);
  rest *= clearing * (1.0 - 0.6 * faceG);
  var coast = 0.0; var lip = 0.0;
  if (shore.x < 90.0) {
    let wide = mix(1.0, 1.8, smoothstep(200.0, 800.0, dist));
    let past = cB(p + shore.yz * 20.0).w / HSD;
    let push = smoothstep(-0.8, 1.4, max(hN, past * 0.9));
    let expo = 0.55 + 0.7 * shore.w;
    let reach = view.k[4].x * expo * wide * (0.75 + 0.5 * push) * clamp(0.85 + spread * 1.8, 0.35, 1.6) * (1.0 - 0.6 * faceG);
    coast = (1.0 - smoothstep(0.1, 1.0, sd / max(reach, 1.0))) * (1.0 - smoothstep(60.0, 90.0, sd));
    var touch = 1.0 - smoothstep(0.5, 5.0 * wide * (0.8 + 0.5 * push), sd);
    if (shore.x < 25.0) {
      let z = textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0);
      let gap = select(1e4, max(linearDepth(z) - linearDepth(i.pos.z), 0.0), z > 0.0);
      touch = max(touch, (1.0 - smoothstep(0.3, 2.5 + 3.0 * push, gap)) * (1.0 - smoothstep(150.0, 500.0, dist)));
    }
    lip = touch * view.k[4].y;
    coast *= view.k[4].y;
  }
${CRAG_SURF}  let coastF = coast * clamp(0.8 + spread * 0.7, 0.5, 1.05);
  let rowsQ = vec2f(q.x + patchW.a * 6.0, q.y + patchW.g * 5.0 + macroW.g * 8.0);
  let rowW = driftWeb(rowsQ, qx * 2.0, qy * 2.0, vec2f(130.0, 48.0), 0.44, t, flow);
  let leeD = dot(p - vec2f(-10.0, 5.0), WIND);
  let apron = (1.0 - smoothstep(-10.0, 50.0, leeD)) * (1.0 - smoothstep(20.0, 80.0, sd));
  let fieldK = smoothstep(0.0, 0.25, groupK + patchW.a * 0.6 + cw2.g * 0.3 + 0.3 * (1.0 - smoothstep(15.0, 90.0, sd)) + 0.4 * apron);
  let strandF = smoothstep(-0.1, 0.3, rowW.a * 0.7 + rowW.g * 0.9 + rowW.r * 0.5);
  let film = (1.0 - 0.6 * farR) * mix(0.6, 1.0, smoothstep(80.0, 200.0, dist)) * fieldK * (0.15 + 0.75 * strandF) * view.k[11].y * (1.0 - 0.75 * saturate(lipG * 1.6) * faceG) * (0.8 + 0.4 * saturate(Dm.y + coast + 0.4 * apron));
  rest = max(rest, film);
  let cycF = saturate(Dm.w * 0.95 + spread * 0.8 * Dm.w) * mix(0.6, 1.0, smoothstep(50.0, 120.0, dist));
  rest = max(rest, cycF);
  var Fm = clamp(max(max(cap * (1.0 - 0.9 * faceG * (1.0 - saturate(i.gd.w))), rest), max(coastF * mix(clearing * 0.4 + 0.6, 1.0, 1.0 - smoothstep(6.0, 20.0, sd)), lip)) * view.k[4].z + select(0.0, frame.ev2.z * 0.8 * (0.4 + 0.6 * clearing), frame.ev2.x < 0.5), 0.0, 1.3);
  let blanket = (groupK + macroW.g * 0.5 + patchW.g * 0.6 + 0.18 * apron);
  var thick = saturate(max(0.4 * smoothstep(0.15, 0.45, blanket) * Fm * (1.0 - 0.6 * farR), max(cap * (1.0 - 0.9 * faceG * (1.0 - saturate(i.gd.w))) * view.k[4].z, max(lip * 0.85, max((coastF - 0.3) * 1.05, (cycF - 0.35) * 1.1)))));

  var evBr = 0.0; var evKeep = 1.0;
  if (frame.ev9.z > 0.0 || frame.ev9.w > 0.0) {
    evBr = evBreak(p + dwarp * 0.5, B.w, saturate(Dm.x - 0.3) * 1.2 * mix(1.0, smoothstep(-0.2, 0.3, patchW.g + macroW.a * 0.5 + i.info.y), 0.8));
    let trail = evBreak(p + WIND * 12.0, cB(p + WIND * 12.0).w, 0.0) * 0.7 + evBreak(p + WIND * 26.0, cB(p + WIND * 26.0).w, 0.0) * 0.4;
    let irr = driftWeb(q + dwarp, qx, qy, vec2f(120.0, 80.0), 0.61, t, vec2f(8.0, 0.0));
    let rag = irr.g * 1.4 + irr.a * 1.0 + patchW.g * 0.8;
    let nearR = 1.0 - smoothstep(3.0, 22.0, sd + rag * 25.0);
    let crestK = smoothstep(0.3, 1.3, hN * 0.4 + i.info.y * 1.5 + rag);
    let cycK = saturate(cycF * 1.6 - 0.3) * smoothstep(0.1, 0.45, rag + 0.5 * nearR + 0.3 * crestK + 0.4 * (1.0 - smoothstep(10.0, 32.0, length(p - vec2f(-25.0, -12.0)))) - 0.1);
    evKeep = saturate(max(max(evBr, trail * 0.8), max(nearR, max(cycK, saturate(lip)))) + 0.35 * crestK * smoothstep(-0.1, 0.3, rag));
    let gk = frame.ev9.z;
    let open = (1.0 - evKeep) * gk;
    Fm = Fm * (1.0 - 0.9 * open) + gk * (evBr * 0.7 + trail * 0.35);
    evBr *= mix(0.45, 1.0, smoothstep(40.0, 110.0, dist));
    thick = saturate(thick * (1.0 - 0.95 * open) + gk * evBr * 0.6);
    if (frame.ev9.w > 0.0) { let hk = saturate(frame.ev9.w * 1.2) * evBr; Fm = max(Fm, hk * 0.85); thick = max(thick, hk * 0.7); }
  }
  evKeep = max(evKeep, saturate(cragS.x * 1.3));
  thick = max(thick, cragS.y * 0.8);
  if (frame.ev12.y > 0.0) {
    let cw9 = 1.0 - smoothstep(1.0, 8.0 + 8.0 * saturate(0.5 + spread * 2.0), sd + patchW.g * 8.0);
    thick = max(thick, cw9 * frame.ev12.y); Fm = max(Fm, cw9 * frame.ev12.y * 1.2);
  }

  // ---- foam structure
  var alpha = 0.0; var rel = 1.0; var fh = 0.0; var fmot = 0.0; var fcore = 0.0;
  let pl0 = Dd.z;
  let anisoK = smoothstep(2.0, 10.0, fmax / fmin) * smoothstep(0.03, 0.3, fmax);
  if (Fm + pl0 + coast > 0.005) {
    let fq = q + patchW.ag * 3.0 + mid * 0.5;
    let m1 = vec2f(62.0 * 1.3, 62.0) * view.k[4].w;
    let m2 = vec2f(24.0, 18.0) * view.k[4].w;
    let tq = fq; let tx = qx; let ty = qy;
    let run = vec2f(9.0, 0.0);
    let S1 = driftWeb(fq, qx, qy, m1, 0.21, t, run);
    let k2 = 1.0 - smoothstep(0.3, 1.6, foot); let k3 = 1.0 - smoothstep(0.1, 0.5, foot);
    var S2 = vec4f(0.0); var S3 = vec4f(0.0);
    let stK = smoothstep(0.2, 0.5, abs(dot(B.xy, WIND))) * 0.5 * (1.0 - fgK);
    if (k2 > 0.0) {
      S2 = driftWeb(tq, tx, ty, m2, 0.63, t, turnF(run)) * k2;
      if (stK > 0.01) {
        let vq = vec2f(dot(i.w.xz, ACROSS) + dot(i.w.xz, WIND) * 0.6, i.w.y * 1.3 + dot(i.w.xz, WIND) * 0.8);
        let Sv = stillWeb(vq, vec2f(dot(wdx.xz, ACROSS), wdx.y * 1.3), vec2f(dot(wdy.xz, ACROSS), wdy.y * 1.3), m2, 0.11) * k2;
        S2 = mix(S2, Sv, stK) * inverseSqrt(stK * stK + (1.0 - stK) * (1.0 - stK));
      }
    }
    if (k3 > 0.0) { S3 = stillWeb(fq - vec2f(t * 1.5, 0.0), qx * 1.2, qy * 1.2, vec2f(9.0, 6.0), 0.4) * k3; }
    fmot = S1.g * 0.55 + S2.g * 0.6 + S3.g * 0.45;
    let lsel = mix(S1.r, S2.r, 0.65 * k2 + 0.2 * k2 * fgK);
    let lace = 0.5 + (lsel * 1.1 + S1.r * 0.25 + S3.r * 0.8) * view.k[5].x;
    fh = S1.b * 0.8 + S2.b * 0.9 + S3.b * 0.6;
    let lev = Fm + fmot * view.k[5].y * smoothstep(0.0, 0.3, Fm);
    let sf = view.k[5].z * mix(1.1, 1.0, smoothstep(40.0, 200.0, dist)) + 0.18 * farK + 0.06 * anisoK;
    let th = 0.95 - lev * 0.85;
    let webA = smoothstep(th - sf * 1.5, th + sf * 2.2, lace) * mix(0.25, 0.7, smoothstep(0.05, 0.9, lev));
    let veil = smoothstep(0.15, 1.0, lev + (lace - 0.5) * 0.5) * view.k[5].w;
    let tear = fh * 1.1 + fmot * 0.6 + (lace - 0.5) * 0.5;
    let coreD = thick * (0.9 - 0.18 * fgK) + tear * view.k[9].z * (1.3 - 0.3 * fgK) * smoothstep(0.0, 0.25, thick);
    let open9 = 0.4 * (1.0 - smoothstep(0.1, 0.6, coastF + lip + apron * 0.5 + cycF));
    let core = smoothstep(mix(0.15, 0.2, open9), mix(1.0, 0.95, open9), coreD + (lace - 0.5) * mix(0.5, 0.8, open9)) * (mix(0.62, 0.52, open9) + mix(0.3, 0.42, open9) * saturate(lace));
    let fillA = smoothstep(0.7 + 0.1 * open9, 1.5 + 0.1 * open9, lev + (lace - 0.5) * (1.1 + 0.2 * open9)) * mix(0.65, 0.5, open9);
    let holes = smoothstep(0.18, 0.5, lace + fmot * 0.6 + 0.12 * saturate(lip + cycF * 0.5));
    let coreB = core * mix(mix(0.35, 0.55, fgK) + mix(0.6, 0.4, fgK) * holes, 0.9, farK);
    fcore = coreB;
    alpha = saturate(max(max(webA, coreB), max(veil, fillA * (0.5 + 0.5 * holes)))) * smoothstep(0.0, 0.1, max(Fm, thick));
    alpha = mix(alpha, saturate(Fm * 0.6 + thick * 0.5), farK * 0.75);
    alpha *= 1.0 - 0.7 * farR * farK * (1.0 - thick);
    if (core > 0.02 && foot < 1.2 && !tOff(8u)) {
      let ld = windF(Lh);
      let o1 = driftWeb(fq + ld * 1.2, qx * 1.5, qy * 1.5, m1, 0.21, t, run);
      var o2 = vec4f(0.0);
      if (k2 > 0.0) { o2 = driftWeb(tq + turnF(ld) * 0.4, tx * 1.5, ty * 1.5, m2, 0.63, t, turnF(run)) * k2; }
      rel = clamp(1.0 + ((S1.b - o1.b) * 2.0 + (S2.b - o2.b) * 2.0 * (1.0 - stK)) * view.k[6].x * core * (1.0 - 0.4 * anisoK), 0.6, 1.4);
    }
  }
  alpha *= 0.92;
  var evChop = 0.0;
  if (frame.ev2.x > 0.5) {
    let eq = q + patchW.ag * 4.0 + mid * 0.6;
    let sc = frame.ev3.x;
    let eA = driftWeb(eq, qx, qy, vec2f(90.0, 70.0) * sc, 0.37, t, vec2f(9.0, 0.0));
    let kb = 1.0 - smoothstep(0.5, 2.5, foot / sc);
    var eB = vec4f(0.0);
    if (kb > 0.0) { eB = driftWeb(turnF(eq), turnF(qx), turnF(qy), vec2f(31.0, 27.0) * sc, 0.11, t, turnF(vec2f(9.0, 0.0))) * kb; }
    var eS = vec4f(0.0);
    if (frame.ev2.x > 1.5) { eS = driftWeb(eq + vec2f(0.0, macroW.g * 10.0), qx, qy, vec2f(260.0, 46.0) * sc, 0.71, t, vec2f(14.0, 0.0)); }
    let fldE = groupK * 0.6 + macroW.g * 0.5 + patchW.a * 0.6 + 0.1 * apron + 0.2 * (1.0 - smoothstep(10.0, 100.0, sd)) - 0.3 * faceG;
    let ef = evFoam(Fm, thick, fldE * (1.0 - 0.6 * frame.ev9.z) + frame.ev9.z * (evKeep - 0.6) * 0.9, hN * 0.8 + i.info.y * 0.8, eA, eB, eS, smoothstep(1.5, 6.0, foot / sc));
    let inner = 0.62 + 0.38 * saturate(0.55 + ef.y * 1.6 + thick * 0.6 + alpha * 0.5);
    alpha = mix(alpha, max(ef.x * inner, max(saturate(lip), alpha * 0.8)), frame.ev2.y);
    fh = mix(fh, ef.y * 1.3, frame.ev2.y); fcore = mix(fcore, ef.x * saturate(0.4 + thick + Fm * 0.5), frame.ev2.y);
    evChop = frame.ev2.y;
  }
  if (frame.ev9.z > 0.0) { alpha *= 1.0 - 0.85 * frame.ev9.z * (1.0 - smoothstep(0.05, 0.6, evKeep)); }
  if (frame.ev10.x > 0.0) {
    let sq = q + vec2f(0.0, patchW.g * 8.0 + macroW.a * 14.0);
    let sA9 = driftWeb(sq, qx, qy, vec2f(220.0, 38.0), 0.29, t, vec2f(10.0, 0.0));
    let sB9 = driftWeb(sq, qx, qy, vec2f(70.0, 22.0), 0.83, t, vec2f(10.0, 0.0));
    let zoneS = smoothstep(-0.1, 0.25, macroW.a + groupK * 0.5 + 0.2 * (1.0 - smoothstep(30.0, 160.0, sd)));
    let ln = sA9.g * 1.2 + sA9.r * 0.8 + sB9.r * 1.1 + sB9.g * 0.5;
    let sa = smoothstep(0.28, 0.42 + 0.2 * farK, ln) * zoneS * frame.ev10.x * (1.0 - 0.7 * farK) * (1.0 - 0.6 * faceG);
    if (sa > alpha) { fh = mix(fh, sB9.b, sa); fcore = max(fcore, sa * 0.4); }
    alpha = max(alpha, sa * 0.75);
  }

  // ---- water body
  { let ff = farFoam(i.w.xz, hN, dist, t); alpha = max(alpha, ff.x); fcore = max(fcore, ff.y); thick = max(thick, ff.y); coast = max(coast, ff.x * 0.6); }
  let Kw = mix(K, frame.keyColor.rgb * view.t3.w * 0.5, 0.4);
  let Kc = mix(vec3f(luminance(Kw)), Kw, 0.5) * INV_PI * (0.12 + 0.6 * max(muS + 0.1, 0.0));
  let Kin = Kc / (1.0 + luminance(Kc) / max(luminance(amb) * view.k[10].w, 1e-4));
  let Ein = (amb * ao + Kin) * tilt;
  let slate = mix(vec3f(0.050, 0.060, 0.070), vec3f(0.030, 0.064, 0.068), view.k[7].x);
  let rf = refract(-V, Nm, 0.75);
  let pl = sB(p + rf.xz / max(-rf.y, 0.35) * 2.0, 4).z;
  let air = saturate((pl * mix(view.k[6].z * (0.3 + 0.7 * saturate(rest * 2.0 + cap)), 0.8, nearS) + coast * 0.8 + 0.35 * (1.0 - smoothstep(10.0, 70.0, sd)) + 0.3 * Fm) * clamp(0.6 + patchW.g + fmot * 0.8, 0.3, 1.5));
  let Rb = aeratedR(0.8 + 7.0 * air * air, 1.2 + 2.0 * air);
  let bub = mix(vec3f(luminance(Rb)), Rb, 0.5) * 0.22 * smoothstep(0.02, 0.7, air) * view.k[6].w * (1.0 - 0.6 * clrG);
  let steepF = saturate(length(big + mid * 0.7) * 2.4);
  let thin = saturate(0.2 + i.info.y * 0.6 + hN * 0.3);
  let cs = dot(-V, L);
  var trans = vec3f(0.0);
  if (!tOff(4u)) {
    let ridge = max(i.lit.z, 0.8 * saturate(0.1 + i.info.y * 0.7 + hN * 0.3));
    let below9 = max(-i.info.w, 0.0);
    let sl9 = clamp(length(big), 0.2, 0.7);
    let D9 = clamp((0.4 + 1.2 * below9 / sl9 * 0.6 + 0.08 * i.lit.y) * view.t2.y * clamp(1.0 + 0.6 * dot(mid, Lh), 0.8, 1.25), 0.2, 12.0);
    let bg9 = 0.8 + 1.5 * air;
    let bp9 = 0.076 * W_B + 0.317 * bg9;
    let k9 = sqrt(3.0 * W_A * (W_A + bp9));
    let x9 = min(k9 * D9, vec3f(12.0));
    let rf9 = 0.79 * 0.8 * (1.0 - exp(-(1.5 * W_B + 0.85 * bg9) * D9)) / (cosh(x9) + 0.39 * (bp9 / k9) * sinh(x9));
    let w9 = 1.0 - exp(-0.317 * bg9 * D9);
    let lobe = mix(0.1 + 2.0 * min(phaseHG(cs, 0.7), 1.5), 0.5 + 1.2 * min(phaseHG(cs, 0.4), 0.6), w9);
    let facing9 = 1.0 - smoothstep(0.15, 0.5, muS);
    let gate = smoothstep(0.15, 1.1, ridge) * mix(0.35, 1.0, saturate(length(big) * 2.6)) * facing9 * exp(-below9 / 2.2);
    trans = mix(vec3f(luminance(rf9)) * vec3f(0.92, 1.04, 1.0), rf9, saturate(0.28 * frame.ev4.w)) * INV_PI * 1.3 * lobe * gate * sunC * view.t2.x * view.k[7].z * (0.5 + 0.5 * sideV);
    trans /= 1.0 + luminance(trans) / 0.3;
    let skyThru = smoothstep(0.2, 0.9, ridge) * (0.25 + 0.9 * steepF);
    trans += vec3f(0.08, 0.115, 0.115) * amb * thin * skyThru * (0.4 + 0.6 * sideV) * clamp(0.8 + patchW.g, 0.3, 1.3) * view.t0.z * view.k[7].z;
  }
  trans *= 1.0 - 0.3 * clrG;
  let veilG = clamp(0.85 + patchW.g * 0.5 + 0.2 * spread, 0.6, 1.15);
  let lipL = (amb * 2.0 + sunC * (0.1 + 0.8 * min(phaseHG(cs, 0.55), 1.0)) * view.t2.x) * lipG * 0.7 * veilG * view.k[7].z;
  trans += vec3f(0.22, 0.28, 0.26) * lipL * 0.35 * smoothstep(20.0, 80.0, dist);
  let faceDark = mix(1.0, 0.75, faceG);
  var wb = (slate * view.k[7].y * faceDark + bub) * Ein * chopL + trans * mix(1.0, chopL, 0.4);
  if (frame.ev8.x > 0.5) { wb = max(mix(vec3f(luminance(wb)), wb * evSeaTint() * vec3f(0.9, 1.04, 1.05), frame.ev4.w), vec3f(0.0)); }

  let mu = max(dot(N, V), 0.0);
  let rgh = clamp(view.k[1].w + sig * 0.8, 0.0, 0.7);
  let F0s = (0.02 + (1.0 - rgh * 0.9 - 0.02) * pow(1.0 - max(mu, 0.03), 5.0)) * view.k[7].w;
  let F = clamp(mix(F0s, fres(max(mu, 0.03), clamp(sig + 0.06, 0.08, 0.4)), 0.4), 0.0, 0.85);
  let R = reflect(-V, N);
  let rough = clamp(0.12 + sig * 1.8 + view.k[8].x + 0.06 * faceG + 0.15 * fgK, 0.2, 0.8);
  let Rh = R.xz / max(length(R.xz), 1e-3);
  let below = smoothstep(0.02, -0.5, R.y);
  var Rr = normalize(vec3f(R.x, max(abs(R.y) * 0.5, max(R.y, 0.0)) + 0.02 + rgh * 0.2, R.z));
  let ve = degrees(asin(clamp(V.y, 0.0, 1.0)));
  if (frame.ev9.x > 0.0) {
    let mk = saturate((lost * 2.0 + rgh * 0.15 - 0.05) / 0.05);
    let e0 = mix(18.0, 22.5, mk);
    let em = e0 + max(ve - 15.0, 0.0) * mix(0.67, 0.42, mk) ;
    let Rm = reflect(-V, Nm);
    let lift = sin(radians(em)) - max(Rm.y, 0.0);
    Rr = normalize(vec3f(Rr.x, max(Rr.y + lift * frame.ev9.x, 0.02), Rr.z));
  }
  var refl = skyAt(Rr, rough);
  refl /= 1.0 + luminance(refl) / (view.k[8].y * (1.0 - 0.45 * fgK));
  refl = max(mix(vec3f(luminance(refl)), refl * mix(vec3f(1.0), evSeaTint(), 0.5), view.k[2].w * mix(1.0, frame.ev4.w, 0.5)), vec3f(0.0)) * mix(vec3f(1.0), vec3f(0.95, 1.02, 0.99), view.k[7].x);
  var rock = 0.0;
  if (shore.x < 70.0) { rock = 0.7 * saturate(dot(Rh, -shore.yz) + 0.2) * (1.0 - smoothstep(0.0, 60.0, shore.x)) * (1.0 - smoothstep(0.2, 0.9, R.y)); refl *= 1.0 - 0.6 * rock; }
  refl = mix(refl, wb + refl * 0.55, below * 0.5);
  let Rt = 0.02 + 0.215 * exp(-ve / 17.0);
  let Fm2 = mix(F, clamp(F * Rt / max(0.02 + (1.0 - rgh * 0.9 - 0.02) * pow(1.0 - max(dot(Nm, V), 0.03), 5.0), 0.02), 0.0, 0.85) * view.k[7].w, frame.ev9.y);
  let Fg = clamp(Fm2, 0.0, 0.85) * mix(1.0, 0.6 + 0.5 * saturate(i.info.x / 8.0), faceG) * (1.0 - 0.4 * lipG);
  refl *= mix(1.0, 0.72 + 0.28 * waveVis, 0.6 * saturate(dot(Rh, Lh)));
  var water = refl * Fg * mix(1.0, ao, 0.8) * mix(1.0, chopL, 0.65 - 0.3 * fgK) * (1.0 - 0.2 * fgK) + wb * (1.0 + 0.3 * fgK) * (1.0 - clamp(Fm2, 0.0, 0.85));
  {
    let sv = (0.012 + 0.5 * mss) * view.t2.w;
    let sp9 = seaSpec(soft + (mid + 0.6 * fine) * 0.7, V, L, sv * 1.3, sv) * view.t2.z * (1.0 - rock);
    water += K * 0.6 * sp9 / (1.0 + sp9 / 8.0) * (0.6 - 0.45 * fgK);
  }
  let glintS = mid + 0.6 * fine;
  let gp = mix(p, i.w.xz, 0.5);
  if (view.k[8].z > 0.15 && !tOff(2u) && waveVis * shadow > 0.001 && fgK < 0.99) {
    let env = glintEnv(soft, V, L, 1.15, 0.0) * (1.0 - rock);
    if (env > 0.01) { water += K * glints(env, soft, glintS, V, L, mU, mC, 1.15, 0.0, gp, length(dx), length(dy), t) * view.k[8].z * (1.0 - fgK); }
  } else if (tOff(2u)) {
    let spc = specularGGX(N, V, L, clamp(rough, 0.3, 0.7), vec3f(0.02)) * K * 0.5;
    water += spc / (1.0 + 3.0 * luminance(spc));
  }
  if (frame.flashPos.w > 0.0 && !tOff(16u)) {
    let f = flashLight(i.w); let flc = frame.flashColor.rgb * min(f.w, 4.0) * 0.25;
    let Lg = normalize(vec3f(f.x + 1e-5, 0.0, f.z)) * length(frame.flashDir.xz) + vec3f(0.0, frame.flashDir.y, 0.0);
    let env = glintEnv(soft, V, Lg, 2.0, 0.06);
    if (env > 0.01) { water += flc * glints(env, soft, glintS, V, Lg, mU, mC, 2.0, 0.06, gp + 11.3, length(dx), length(dy), t) * 3.0; }
    water += specularGGX(N, V, f.xyz, max(rough, 0.25), vec3f(0.02)) * flc * 0.6;
    water += flc * vec3f(0.028, 0.038, 0.046) * (0.2 + thin * 0.9 + pl * 0.8) * INV_PI;
  }

  // ---- foam light
  var col = water;
  if (alpha > 0.0) {
    let fs_ = big * 0.8 + mid * 0.6 + fine * mix(0.4, 0.25, thick) * (1.0 - 0.4 * anisoK);
    let Nf = normalize(vec3f(-fs_.x, 1, -fs_.y));
    let dense = saturate(fcore * 0.8 + alpha * 0.25);
    var fc = aeroLight(i.w, Nf, V, 0.5 + 0.5 * dense, (1.0 + 0.18 * back9) * mix(0.85, 1.05, saturate((ao - 0.6) * 1.6)) * (1.0 + fh * (0.9 - 0.4 * fgK) * dense), mix(0.3, 1.0, shadow * mix(0.25, 1.0, waveVis)) * view.k[11].x * view.t3.w);
    if (evBr > 0.0) { fc *= 1.0 + 0.12 * evBr * saturate(frame.ev9.z + frame.ev9.w); }
    fc *= mix(1.0, rel, (0.4 + 0.6 * waveVis) * (1.0 - 0.5 * fgK)) * mix(0.75, 1.0, dense) * mix(1.0, tilt, 0.5) * view.t1.x;
    if (frame.ev8.x > 0.5) { let ff = dot(-fs_, normalize(Lh + vec2f(0.3, 0.2))) + 0.35 * clamp(hN, -1.5, 1.5) + 0.6 * fh; fc *= clamp(exp2((frame.ev3.w - 0.6) * ff), 0.35, 2.0); }
    fc += trans * 0.25 * (1.0 - thick) * (1.0 - F);
    fc *= mix(vec3f(0.86, 0.93, 0.95), vec3f(1.0), smoothstep(0.1, 0.8, dense));
    fc *= mix(1.0, chopL * mix(0.7, 1.1, saturate(ao - 0.3)), evChop * 0.8);
    col = mix(water, foamKnee(fc * frame.ev3.z, dist), alpha);
  }
  var o: SceneOut; o.color = vec4f(col, 1.0); o.velocity = velocityFromClip(i.cur, i.prev); return o;
}
`,
);
