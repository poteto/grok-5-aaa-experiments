import { cover as icCover } from '../../join-fast/cover/incover.js'; // cover
import * as L2G from './l2-geo.js';
import * as L2T from './l2-tex.js';
import { tick as l2tick } from '../l2/kit.js';
import * as FB from './foil-bay.js';

import * as A from '../../lib/api.js';
import { SHARED_STRUCTS, GPACK } from '../../lib/gbuf.js';
import { MATS, K } from './mats.js';
import { bake, mips } from './bake.js';
import { drawAtlas, ATLAS_PX } from './labels.js';
import * as HD from './hard-detail.js';
import { prepareHooks, bayStream, FRAME_SET } from './mats-hook.js';
import { bakeHi } from './mats-bake.js';
import * as SOFT from './mats-soft.js';
const { SOFT_FN, SOFT_CASES } = SOFT;
bayStream(SOFT.SOFT_STREAM);
bayStream(HD.HARD_STREAM);
bayStream(FB.FOIL_STREAM);
const COMMON =
  SHARED_STRUCTS +
  GPACK +
  /* wgsl */ `
struct U { toW: mat4x4f, toL: mat4x4f, ids: vec4u, k: vec4f, k2: vec4f, hull: vec4f };
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(1) var<uniform> u: U;
@group(0) @binding(2) var<storage, read> VB: array<vec4f>;
@group(0) @binding(3) var<storage, read> IB: array<u32>;
/*                                                                                             */@group(0) @binding(30) var<storage, read> liP: array<f32>;
fn vpos(i: u32) -> vec3f { if (i >= 0x80000000u) { let v = (i & 0x7fffffffu) * 3u; return vec3f(liP[v], liP[v + 1u], liP[v + 2u]); } return VB[i * 4u].xyz; }
fn liN(p: u32) -> vec3f { let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f((1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z); } return normalize(n); }
fn liV(i: u32) -> array<vec4f, 4> {
  if (i < 0x80000000u) { let o = i * 4u; return array<vec4f, 4>(VB[o], VB[o + 1u], VB[o + 2u], VB[o + 3u]); }
  let o = (i & 0x7fffffffu) * 2u; let a = VB[o]; let b = bitcast<vec4u>(VB[o + 1u]); let n = liN(b.x); let t = liN(b.y); let q = unpack2x16float(b.z);
  return array<vec4f, 4>(vec4f(vpos(i), n.x), vec4f(n.yz, a.xy), vec4f(a.zw, t.xy), vec4f(t.z, q, bitcast<f32>(b.w)));
}/*/lodin*/
`;
const VIS =
  COMMON +
  /* wgsl */ `
struct VO { @builtin(position) p: vec4f, @location(0) @interpolate(flat) t: u32 };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; o.p = OF.vp * (u.toW * vec4f(vpos(IB[i]), 1.0)); o.t = i / 3u + 1u; return o;
}
@fragment fn fs(v: VO) -> @location(0) u32 { return v.t; }
`;
const kinds = Object.entries(K)
  .map(([k, v]) => `const K_${k}: u32 = ${v}u;`)
  .join('\n');
const RES = (hooks) =>
  COMMON +
  kinds +
  /* wgsl */ `
@group(0) @binding(4) var<storage, read> MT: array<vec4f>;
@group(0) @binding(5) var vis: texture_2d<u32>;
@group(0) @binding(6) var gsrc: texture_2d<u32>;
@group(0) @binding(7) var tx: texture_2d_array<f32>;
@group(0) @binding(8) var sm: sampler;
@group(0) @binding(9) var at: texture_2d<f32>;
@group(0) @binding(10) var smc: sampler;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }

var<private> gdx: vec2f; var<private> gdy: vec2f; var<private> fp: f32;
fn T(l: i32, p: vec2f, s: f32) -> vec4f { return textureSampleGrad(tx, sm, p * s, l, gdx * s, gdy * s); }
fn T2(l: i32, p: vec2f, s: vec2f) -> vec4f { return textureSampleGrad(tx, sm, p * s, l, gdx * s, gdy * s); }
fn hh(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn h1(x: f32) -> f32 { return f32(hh(bitcast<u32>(i32(floor(x))) ) >> 8u) / 16777216.0; }
fn h2(c: vec2f) -> f32 { let i = vec2i(floor(c)); return f32(hh((bitcast<u32>(i.x) * 1597334677u) ^ hh(bitcast<u32>(i.y) * 3812015801u)) >> 8u) / 16777216.0; }
//                                               
fn ln(d: f32, w: f32) -> f32 { let a = max(fp, 1e-5); let ww = max(w, a * 0.5); return (1.0 - smoothstep(ww - a * 0.5, ww + a * 0.5, abs(d))) * min(1.0, w / ww * 1.3); }
fn fade(s: f32) -> f32 { return 1.0 - smoothstep(s * 0.25, s * 0.8, fp); }
fn g2(t: vec4f) -> vec2f { return (t.xy - 0.5) * 2.0; }

${SOFT_FN}
struct S { alb: vec3f, rough: f32, metal: f32, bump: vec2f, ao: f32, emit: vec3f, sheen: f32, aniso: f32, coat: f32, coatR: f32 };

fn shade(kind: u32, c0: vec3f, r0: f32, m0: f32, wear: f32, ex: f32, uv: vec2f, ext: vec2f, sd: f32, aux: f32, P: vec3f, N: vec3f) -> S {
  var s: S; s.alb = c0; s.rough = r0; s.metal = m0; s.bump = vec2f(0); s.ao = 1.0; s.emit = vec3f(0); s.sheen = 0.0; s.aniso = 0.0; s.coat = 0.0; s.coatR = 0.1;
  if (hd_skip(kind, ex, aux, ext)) { return l2hard(s, kind, c0, r0, m0, wear, ex, uv, ext, sd, aux, P, N); }
  let off = vec2f(sd * 7.31, fract(sd * 13.7) * 5.17);
  let q = uv + off;
  let hasE = ext.x > 0.0;
  let ed = select(vec2f(9.0), min(uv, ext - uv), hasE);
  let e = max(min(ed.x, ed.y), 0.0);
  let minsz = select(1.0, min(ext.x, ext.y), hasE);
  let mac = T(0, q, 0.45);
  let mid = T(0, q + 0.37, 1.9);
  //                                                              
  let site = max(max(1.0 - smoothstep(0.8, 2.6, distance(P, vec3f(3.4, 5.0, 0.4))), 1.0 - smoothstep(1.2, 3.2, distance(P, vec3f(-0.6, 1.4, 2.2)))),
    (1.0 - smoothstep(2.2, 3.4, abs(P.x))) * smoothstep(2.8, 3.8, P.z) * (1.0 - smoothstep(5.4, 6.4, P.y)));
  let wk = u.k2.y;
  let grimeC = vec3f(0.62, 0.58, 0.52);
  switch kind {
    case 12u: { //                                     
      let ring = u.hull.x; let ry = (uv.y - u.hull.y) / ring; let ri = floor(ry); let fy = fract(ry) * ring;
      let seg = u.hull.z; let rx = (uv.x + h1(ri) * seg) / seg; let ci = floor(rx); let fx = fract(rx) * seg;
      let cell = h2(vec2f(ci, ri));
      let dw = min(min(fy, ring - fy), min(fx, seg - fx));
      let br = T2(1, uv + cell * 3.0, vec2f(0.35, 0.9));
      let br2 = T2(1, uv + cell, vec2f(1.1, 2.6));
      let sm1 = T(1, uv * 1.0 + cell, 0.3);
      //                                    
      let w1 = g2(T(2, uv * vec2f(1.0, 1.3) + cell * 0.2, 0.11));
      let w2 = g2(T(2, uv + 0.5, 0.37));
      s.bump = w1 * 0.012 + w2 * 0.003 + vec2f(0.0, (br.x - 0.5) * 0.01);
      let pull = exp(-dw * 9.0);
      let dy = select(ring - fy, -fy, fy < ring * 0.5);
      s.bump.y += clamp(dy * 20.0, -1.0, 1.0) * exp(-abs(dy) * 12.0) * 0.05;
      var alb = c0 * (0.95 + 0.08 * cell) * (0.97 + 0.06 * br.x) * (0.98 + 0.04 * br2.y);
      var r = r0 + (cell - 0.5) * 0.05 + (br.x - 0.5) * 0.06 + (br2.y - 0.5) * 0.04 + (sm1.w - 0.5) * 0.04;
      r += br.z * 0.04;
      //                        
      let wob = (mid.z - 0.5) * 0.02;
      let tint = (1.0 - smoothstep(0.0, 0.09 + wob, dw)) ;
      let tint2 = 1.0 - smoothstep(0.01, 0.03 + wob * 0.5, dw);
      alb = mix(alb, alb * vec3f(0.95, 0.78, 0.55), tint * 0.75);
      alb = mix(alb, alb * vec3f(0.62, 0.6, 0.72), tint2 * 0.6);
      r += tint * 0.12;
      let bead = ln(dw, 0.006);
      let along = select(uv.y, uv.x, min(fy, ring - fy) < min(fx, seg - fx));
      let rip = sin(along * 900.0) * fade(0.007);
      alb = mix(alb, vec3f(0.36, 0.34, 0.33) * (1.0 + 0.2 * rip), bead);
      r = mix(r, 0.5, bead);
      //                                         
      let grime = pull * 0.15 * mid.y;
      alb *= 1.0 - grime * 0.25; r += grime * 0.15;
      s.alb = alb; s.rough = r; s.aniso = 0.6 * (1.0 - bead);
    }
    case 0u: { //              
      let br = T2(1, q, vec2f(0.8, 1.6)); let br2 = T2(1, q + 0.3, vec2f(2.5, 4.0));
      let wr = T(4, q, 1.3);
      var alb = c0 * (0.95 + 0.08 * sd) * (0.95 + 0.1 * br.x) * (0.97 + 0.06 * br2.y);
      var r = r0 + (br.x - 0.5) * 0.08 + (br2.y - 0.5) * 0.06 + (br.w - 0.5) * 0.08 * (0.5 + wear);
      let sc = smoothstep(0.55, 0.8, wr.z) * wear;
      r += sc * 0.12 + wr.y * 0.15 * wear; alb *= 1.0 - sc * 0.12;
      let edge = 1.0 - smoothstep(0.0, 0.006, e);
      r -= edge * 0.1; alb *= 1.0 + edge * 0.1;
      s.bump = vec2f(0.0, (br.x - 0.5) * 0.05) + g2(T(2, q, 0.5)) * 0.006;
      let sm = smoothstep(0.5, 0.75, mac.w * 0.6 + mid.w * 0.4) * (0.25 + 0.5 * site) * wk;
      alb = mix(alb, alb * grimeC * 1.1, sm * 0.6); r += sm * 0.12;
      s.alb = alb; s.rough = r; s.aniso = 0.5;
    }
    case 5u: { //                    
      let br = T2(1, q, vec2f(2.0, 5.0)); let wr = T(4, q, 2.5);
      var alb = c0 * (0.95 + 0.1 * sd) * (0.95 + 0.1 * br.y);
      var r = r0 + (br.y - 0.5) * 0.1 + (br.w - 0.5) * 0.16 + (mid.y - 0.5) * 0.08 + wr.y * 0.12 * wear;
      let edge = (1.0 - smoothstep(0.0, 0.003, e)) * step(0.01, minsz);
      if (m0 > 0.5 && c0.x < 0.3) { let ch = edge * smoothstep(0.4, 0.6, wr.x); alb = mix(alb, vec3f(0.6), ch * 0.7); }
      if (ex > 0.5) { r -= smoothstep(0.4, 0.7, mac.y) * 0.1; }
      let sm = smoothstep(0.48, 0.72, mac.w * 0.5 + mid.w * 0.5) * (0.3 + 0.6 * site + 0.4 * ex) * wk;
      alb = mix(alb, alb * grimeC, saturate(sm) * 0.6); r += sm * 0.15;
      let rub = smoothstep(0.55, 0.8, wr.z) * (site + ex) * wk; r += rub * 0.1; alb *= 1.0 - rub * 0.15;
      s.bump = vec2f(0.0, (br.y - 0.5) * 0.03);
      s.alb = alb; s.rough = r; s.aniso = 0.3;
    }
    case 1u: { //              
      let wr = T(4, q, 1.6); let wr2 = T(4, q + 0.21, 5.0); let fine = T(3, q, 6.0);
      var alb = c0 * (0.96 + 0.07 * sd) * (0.97 + 0.06 * mac.x);
      var r = r0 + (mac.y - 0.5) * 0.14 + (mid.z - 0.5) * 0.08;
      var metal = m0;
      s.bump = (vec2f(fine.w, T(3, q + 0.5, 6.0).w) - 0.5) * 0.06 + g2(T(2, q, 0.8)) * 0.012;
      let hand = select(0.0, 1.0, ex > 1.5);
      let hw = saturate(max(hand, site * 0.7)) * wk;
      let grime = smoothstep(0.5 - 0.08 * hw, 0.8, mac.w * 0.6 + mid.w * 0.4) * (wear * 0.6 + hw * 0.7);
      let sc = smoothstep(0.6 - 0.1 * hw, 0.85, wr.z) * (wear * 0.7 + hw * 0.6);
      alb = mix(alb, alb * grimeC, saturate(grime) * 0.75);
      alb *= 1.0 - sc * 0.2; r += sc * 0.12 + grime * 0.12;
      //                  
      let ew = 0.004 + 0.012 * wear + 0.01 * hw;
      let near = (1.0 - smoothstep(0.0, ew, e)) * step(0.02, minsz);
      var chip = smoothstep(0.62, 0.68, wr2.x * 0.5 + wr.x * 0.5 + near * 0.35 * (0.4 + wear + hw * 0.25) - 0.12 + (aux) * 0.1) * step(0.001, near);
      if (ex > 2.5) {
        //                                                                                       
        let along = T(0, vec2f(uv.x * 0.9 + sd * 5.0, sd * 3.0), 1.0);
        let grip = smoothstep(0.45, 0.65, along.y) * wk;
        alb = mix(alb, alb * vec3f(0.55, 0.5, 0.45), grip * 0.7);
        chip = smoothstep(0.6, 0.66, wr.x * 0.6 + wr2.x * 0.4 + grip * 0.22 - 0.08) * step(0.01, wk);
        r -= grip * 0.08;
      } else if (ex > 1.5) {
        chip = max(chip, smoothstep(0.77, 0.81, wr.x + (mac.y - 0.5) * 0.4) * 0.6 * wk);
      }
      let scr = wr.y * smoothstep(0.45, 0.7, mac.y) * (wear + hw * 0.6);
      let bare = saturate(chip + scr * 0.6);
      alb = mix(alb, vec3f(0.55, 0.56, 0.57), bare); metal = mix(metal, 1.0, bare); r = mix(r, 0.35, bare);
      alb *= 1.0 - (1.0 - smoothstep(0.0, 0.02, e)) * 0.08 * wear;
      if (ex > 0.5 && ex < 1.5 && hasE && minsz > 0.18 && aux < 0.5) {
        //                                
        let ins = min(0.035, minsz * 0.12);
        let seam = ln(e - ins, 0.0012);
        alb *= 1.0 - seam * 0.7; s.ao -= seam * 0.5;
        let dirE = select(vec2f(0.0, sign(uv.y - ext.y * 0.5)), vec2f(sign(uv.x - ext.x * 0.5), 0.0), ed.x < ed.y);
        s.bump += dirE * (smoothstep(ins - 0.004, ins, e) - smoothstep(ins, ins + 0.004, e)) * 0.5 * fade(0.01);
        let fi = ins * 0.5;
        let n = max(vec2f(1.0), round((ext - 2.0 * fi) / 0.16));
        let st = (ext - 2.0 * fi) / n;
        let cc = clamp(round((uv - fi) / st), vec2f(0.0), n) * st + fi;
        let onB = (abs(cc.x - fi) < 1e-3 || abs(cc.x - (ext.x - fi)) < 1e-3 || abs(cc.y - fi) < 1e-3 || abs(cc.y - (ext.y - fi)) < 1e-3);
        if (onB) {
          let d = uv - cc; let dl = length(d); let fr = 0.0055;
          let f = 1.0 - smoothstep(fr - fp * 0.5, fr + fp * 0.5, dl);
          let k = f * min(1.0, fr * 2.0 / max(fp, 1e-5));
          alb = mix(alb, vec3f(0.45, 0.46, 0.48), k); metal = mix(metal, 1.0, k); r = mix(r, 0.35, k);
          s.bump += d / fr * k * 0.6;
          let slot = ln(d.x + d.y, 0.001) * k; alb *= 1.0 - slot * 0.6;
          s.ao -= ln(dl - fr - 0.001, 0.001) * 0.4;
        }
      }
      s.alb = alb; s.rough = r; s.metal = metal;
    }
${SOFT_CASES}
    case 16u: { //        
      let f = T(3, q, 5.0); let wr = T(4, q, 2.0);
      var alb = c0 * (0.9 + 0.2 * mid.y);
      var r = r0 + (mid.y - 0.5) * 0.15 + (mac.x - 0.5) * 0.1;
      let dust = smoothstep(0.5, 0.8, wr.z) * wear;
      alb = mix(alb, vec3f(0.2, 0.19, 0.18), dust * (0.12 + 0.15 * wk)); r += dust * 0.15 + wr.y * 0.1;
      alb = mix(alb, alb * grimeC, smoothstep(0.5, 0.75, mac.w) * 0.5 * wk * step(0.2, c0.x));
      s.bump = (vec2f(f.w, mid.z) - 0.5) * select(0.08, 0.03, kind == 16u);
      if (ex > 0.5 && kind == 4u) { let n = T(0, q, 25.0); s.bump = (n.yz - 0.5) * 1.5; alb *= 0.8 + 0.4 * n.z; }
      s.alb = alb; s.rough = r;
    }
    case 6u: { //      
      let t = textureSampleGrad(at, smc, uv, gdx * 0.7, gdy * 0.7).rgb;
      let wq = P.xy + P.z * 0.7;
      let n = textureSampleLevel(tx, sm, wq * 3.0, 0, 2.0);
      s.alb = t * t * 0.85 * (0.93 + 0.1 * n.y) * mix(vec3f(1.0), vec3f(0.8, 0.77, 0.72), smoothstep(0.45, 0.75, n.w) * 0.8 * wk); s.rough = r0 + (n.z - 0.5) * 0.2;
    }
    case 17u: {
      let t = textureSampleGrad(at, smc, uv, gdx, gdy).rgb;
      s.alb = vec3f(0.01); s.emit = t * t * u.k.z; s.rough = 0.1;
    }
    case 7u: { s.alb = vec3f(0.8); s.emit = c0 * ex * u.k.y; s.rough = 0.3;
      if (hasE) { let d = abs(fract(uv.x / 0.02) - 0.5); s.emit *= 0.8 + 0.3 * (1.0 - d) ; } }
    case 8u: { s.alb = c0; s.rough = r0 + smoothstep(0.5, 0.8, mid.w) * 0.1; }
    case 9u: { //           
      let wr = T(4, q, 1.2); let br = T(1, q, 1.0);
      if (ex > 0.5) { //                                          
        let gp = vec2f(uv.x, uv.y) / 0.1;
        let a1 = fract(gp.y * 1.1547); let a2 = fract(gp.x + gp.y * 0.57735); let a3 = fract(gp.x - gp.y * 0.57735);
        let dd = min(min(min(a1, 1.0 - a1), min(a2, 1.0 - a2)), min(a3, 1.0 - a3)) * 0.0866;
        let bar = ln(dd, 0.012);
        let k = fade(0.06);
        let m = mix(0.6, bar, k);
        var alb = mix(c0 * 0.55, c0 * 1.1, m) * (0.9 + 0.2 * mac.x);
        let dg = smoothstep(0.45, 0.75, mac.w * 0.6 + mid.w * 0.4) * (0.4 + 0.6 * site) * wk;
        s.alb = mix(alb, alb * grimeC, dg * 0.7);
        s.rough = mix(0.8, r0 + (br.w - 0.5) * 0.2, m); s.metal = m0 * m; s.ao = mix(0.75, 1.0, m);
        break;
      }
      var alb = c0 * (0.9 + 0.15 * sd) * (0.9 + 0.2 * mac.x);
      var r = r0 + (br.w - 0.5) * 0.2;
      //             
      let p = uv / 0.03; let f = fract(p) - 0.5; let k = fade(0.02);
      let dimple = 1.0 - smoothstep(0.18, 0.28, length(f));
      let inner = smoothstep(0.04, 0.05, e);
      s.bump = f * dimple * k * inner * 1.5;
      alb *= 1.0 - dimple * 0.25 * k * inner;
      let sc = smoothstep(0.5, 0.8, wr.z) * wear;
      alb = mix(alb, vec3f(0.6), saturate(sc * 0.4 + wr.y * 0.6)); r -= sc * 0.12;
      let seam = ln(e, 0.003); alb *= 1.0 - seam * 0.8; s.ao -= seam * 0.6;
      let dg = smoothstep(0.45, 0.75, mac.w * 0.6 + mid.w * 0.4) * (0.4 + 0.6 * site) * wk;
      alb = mix(alb, alb * grimeC, dg * 0.8); r += dg * 0.15;
      alb *= 1.0 - smoothstep(0.55, 0.8, T(4, q * vec2f(0.5, 1.0), 0.8).z) * 0.25 * wk;
      s.alb = alb; s.rough = r;
    }
    case 19u: { //                    
      let w = select(0.04, ext.y, hasE); let d = vec2f((fract(uv.x / 0.0254) - 0.5) * 0.0254, uv.y - w * 0.5);
      let hole = max(1.0 - smoothstep(0.009, 0.0105, length(d)), 1.0 - smoothstep(0.004, 0.005, abs(d.y)));
      let k = mix(0.4, hole, fade(0.02));
      s.alb = mix(c0 * (0.9 + 0.2 * mid.y), vec3f(0.02), k); s.metal = mix(m0, 0.0, k); s.ao = 1.0 - k * 0.7; s.rough = r0 + (mid.z - 0.5) * 0.2;
    }
    case 20u: { //                 
      var p = uv / 0.02; p.x += 0.5 * (floor(p.y) % 2.0); let f = fract(p) - 0.5;
      let inner = smoothstep(0.02, 0.025, e);
      let hole = (1.0 - smoothstep(0.28, 0.34, length(f))) * inner;
      let k = mix(0.3 * inner, hole, fade(0.015));
      s.alb = mix(c0 * (0.9 + 0.2 * mac.y), vec3f(0.015), k); s.metal = mix(m0, 0.0, k); s.ao = 1.0 - k * 0.8; s.rough = mix(r0 + (mid.y - 0.5) * 0.2, 0.9, k);
    }
    case 13u: { //             
      let inner = step(0.015, e);
      let f = fract(uv.y / 0.014); let k = fade(0.012);
      let gap = smoothstep(0.55, 0.7, f) * inner;
      let g = mix(0.35 * inner, gap, k);
      s.alb = mix(c0, vec3f(0.01), g); s.ao = 1.0 - g * 0.8; s.metal = m0 * (1.0 - g); s.rough = mix(r0, 0.9, g);
      s.bump = vec2f(0.0, (f - 0.3) * 1.5 * k * inner);
    }
    case 14u: {
      let st = step(0.5, fract((uv.x + uv.y) / 0.12)); let wr = T(4, q, 2.0);
      s.alb = mix(c0, vec3f(0.03), st) * mix(vec3f(1.0), grimeC, smoothstep(0.45, 0.75, mid.w * 0.5 + mac.w * 0.5) * 0.8 * wk); let ch = smoothstep(0.6, 0.66, wr.x + 0.04 * wk) * wear;
      s.alb = mix(s.alb, vec3f(0.4), ch); s.metal = ch; s.rough = r0 + (mid.y - 0.5) * 0.2;
    }
    case 15u: {
      let p = uv / 0.006; let i = floor(p); let f = fract(p); let k = fade(0.006);
      let tw = step(1.5, (i.x + i.y) % 4.0);
      s.alb = c0 * mix(1.0, 0.7 + 0.6 * tw, k); s.rough = r0 + (tw - 0.5) * 0.15 * k; s.coat = 0.6; s.coatR = 0.15;
    }
    case 11u: {
      let c1 = T(5, q, 1.5); let c2 = T(5, q + 0.3, 4.0);
      s.bump = g2(c1) * 0.5 + g2(c2) * 0.3; s.alb = c0 * (0.9 + 0.15 * c1.w); s.rough = r0 + (c1.w - 0.5) * 0.2;
      if (hasE) { let tape = 1.0 - smoothstep(0.025, 0.027, e); s.bump *= 1.0 - tape * 0.8; s.rough = mix(s.rough, 0.4, tape); }
    }
    case 23u: { //            
      let p = uv / vec2f(0.08, 0.04); let f = abs(fract(p) - 0.5); let k = fade(0.03);
      let gap = max(smoothstep(0.46, 0.48, f.x), smoothstep(0.44, 0.47, f.y));
      let cv = h2(floor(p));
      s.alb = mix(c0 * (0.8 + 0.5 * cv * k), vec3f(0.5, 0.5, 0.52), gap * k * 0.7);
      s.rough = r0 + cv * 0.06; s.coat = 0.8; s.coatR = 0.08;
      if (hasE && e < 0.015) { s.alb = vec3f(0.5); s.metal = 1.0; s.rough = 0.35; }
    }
    default: {}
  }
  if (kind == 11u) { return foilBay(s, kind, c0, r0, m0, wear, ex, uv, ext, sd, aux, P, N); }
  if (kind == 15u && l2sCapOn()) { return l2sCap(s, c0, uv); }
  return l2Detail(hardDetail(s, kind, c0, r0, m0, wear, ex, uv, ext, sd, aux, P, N), kind, c0, r0, m0, wear, ex, uv, ext, sd, aux, P, N);
}
` +
  hooks +
  /* wgsl */ `

@fragment fn fs(@builtin(position) fc: vec4f) -> RO { if (OF.dbg.x < 0.5) { return lv_fs(fc, vec2i(fc.xy)); } return lv_fs(vec4f(vec2f(lv_map(vec2u(fc.xy))) + 0.5, fc.zw), vec2i(fc.xy)); }
struct RO { @location(0) n: vec4f, @location(1) a: vec4f, @location(2) e: vec4f, @location(3) l: vec4f };
fn ray(px: vec2f) -> vec3f { let ndc = vec2f(px.x * OF.res.z * 2.0 - 1.0, 1.0 - px.y * OF.res.w * 2.0) - OF.jit.xy; return OF.fwd.xyz + OF.right.xyz * ndc.x * OF.right.w + OF.up.xyz * ndc.y * OF.up.w; }
fn bary(o: vec3f, d: vec3f, a: vec3f, e1: vec3f, e2: vec3f) -> vec2f {
  let p = cross(d, e2); let det = dot(e1, p); let inv = 1.0 / select(det, 1e-20, abs(det) < 1e-20);
  let t = o - a; let qv = cross(t, e1); return vec2f(dot(t, p), dot(d, qv)) * inv;
}
${__lvMap}fn lv_fs(fc: vec4f, lv_c: vec2i) -> RO {
  let px = vec2i(fc.xy);
  let id = textureLoad(gsrc, lv_c, 0).w;
  if (id == 0u || (id != u.ids.x && id != u.ids.y && id != u.ids.z && id != u.ids.w)) { discard; }
  let t = textureLoad(vis, px, 0).x;
  if (t == 0u) { discard; }
/*                                                                                                                                                                                                      */  let liA = liV(IB[t * 3u - 3u]); let liB = liV(IB[t * 3u - 2u]); let liC = liV(IB[t * 3u - 1u]);/*/lodin*/
/*                                                                                                                                                                              */  let A0 = liA[0]; let A1 = liA[1]; let A2 = liA[2]; let A3 = liA[3];/*/lodin*/
/*                                                                                                                                                                              */  let B0 = liB[0]; let B1 = liB[1]; let B2 = liB[2]; let B3 = liB[3];/*/lodin*/
/*                                                                                                                                                                              */  let C0 = liC[0]; let C1 = liC[1]; let C2 = liC[2]; let C3 = liC[3];/*/lodin*/
  let o = u.toL[3].xyz; let R = mat3x3f(u.toL[0].xyz, u.toL[1].xyz, u.toL[2].xyz);
  let d = R * ray(fc.xy);
  let e1 = B0.xyz - A0.xyz; let e2 = C0.xyz - A0.xyz;
  let b0 = bary(o, d, A0.xyz, e1, e2);
  let bx = bary(o, R * ray(fc.xy + vec2f(1, 0)), A0.xyz, e1, e2) - b0;
  let by = bary(o, R * ray(fc.xy + vec2f(0, 1)), A0.xyz, e1, e2) - b0;
  var w = vec3f(1.0 - b0.x - b0.y, b0.x, b0.y); w = clamp(w, vec3f(0), vec3f(1)); w /= max(w.x + w.y + w.z, 1e-5);
  let ua = vec2f(A1.z, A1.w); let d1 = vec2f(B1.z, B1.w) - ua; let d2 = vec2f(C1.z, C1.w) - ua;
  let uv = ua + d1 * w.y + d2 * w.z;
  let P = A0.xyz + e1 * w.y + e2 * w.z;
  let dist = length(P - o);
  let pf = dist / OF.misc.x;
  gdx = d1 * bx.x + d2 * bx.y; gdy = d1 * by.x + d2 * by.y;
  let lx = length(gdx); let ly = length(gdy);
  if (!(lx < pf * 40.0) || !(ly < pf * 40.0)) { gdx = vec2f(pf, 0); gdy = vec2f(0, pf); }
  fp = clamp(max(sqrt(length(gdx) * length(gdy)), max(length(gdx), length(gdy)) * 0.25), 1e-5, 1.0);
  let na = vec3f(A0.w, A1.xy); let nb = vec3f(B0.w, B1.xy); let nc = vec3f(C0.w, C1.xy);
  var N = normalize(na * w.x + nb * w.y + nc * w.z + vec3f(0, 1e-7, 0));
  let V = -normalize(d);
  let fnrm = normalize(cross(e1, e2));
  if (dot(fnrm, V) < 0.0 && dot(N, V) < 0.0) { N = -N; }
  var Tg = vec3f(A2.zw, A3.x) * w.x + vec3f(B2.zw, B3.x) * w.y + vec3f(C2.zw, C3.x) * w.z;
  Tg = Tg - N * dot(Tg, N);
  if (dot(Tg, Tg) < 1e-8) { Tg = cross(N, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(N.y) > 0.9)); }
  Tg = normalize(Tg);
  var Bt = cross(N, Tg);
  let det = d1.x * d2.y - d2.x * d1.y;
  if (abs(det) > 1e-14) { let bt = (e2 * d1.x - e1 * d2.x) / det; if (dot(bt, Bt) < 0.0) { Bt = -Bt; } }
  let ao = dot(w, vec3f(A3.y, B3.y, C3.y)); let aux = dot(w, vec3f(A3.z, B3.z, C3.z));
  let tag = bitcast<u32>(A3.w); let mi = tag & 1023u; let sd = f32((tag >> 10u) & 4095u) / 4095.0;
  let m0 = MT[mi * 2u]; let m1 = MT[mi * 2u + 1u];
${FRAME_SET}  let kd = u32(m1.x);
  if (kd == 2u || kd == 3u || kd == 10u) {
    //                                                                                        
    let Lf = normalize(R * OF.sun.xyz) * 0.35 + vec3f(0.25, 1.0, 0.35);
    let l2 = vec2f(dot(Lf, Tg), dot(Lf, Bt));
    sdL = l2 / (length(l2) + 0.15);
  }
  l2V = V; l2L = normalize(R * OF.sun.xyz); l2Slot = tag >> 22u;
  let s = shade(u32(m1.x), m0.rgb, m0.w, m1.y, m1.z * u.k.w, m1.w, uv, A2.xy, sd, aux, P, N);
  var n = normalize(N - (Tg * s.bump.x + Bt * s.bump.y) * u.k.x);
  let nv = dot(n, V); if (nv < 0.03) { n = normalize(n + V * (0.03 - nv)); }
  let W = mat3x3f(u.toW[0].xyz, u.toW[1].xyz, u.toW[2].xyz);
  var r: RO;
  r.n = vec4f(normalize(W * n), clamp(s.rough, 0.05, 1.0));
  r.a = gp_albedo(s.alb * u.k2.x, s.metal);
  r.e = vec4f(s.emit, saturate(ao * s.ao));
  r.l = vec4f(0.0, s.coat, s.coatR, s.sheen);
  return r;
}`;
const shared = new WeakMap();
async function pipes(device) {
  if (!shared.has(device))
    shared.set(
      device,
      (async () => {
        const mod = async (code, label) => {
          const m = device.createShaderModule({ code, label });
          const info = await m.getCompilationInfo();
          const err = info.messages.filter((x) => x.type === 'error');
          if (err.length) throw new Error(label + ': ' + err.map((x) => x.lineNum + ': ' + x.message).join('\n'));
          return m;
        };
        const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
        const base = [
          { binding: 0, visibility: V, buffer: {} },
          { binding: 1, visibility: V, buffer: {} },
          { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } },
          /*lodin*/ { binding: 30, visibility: V, buffer: { type: 'read-only-storage' } },
          /*/lodin*/ { binding: 3, visibility: V, buffer: { type: 'read-only-storage' } },
        ];
        const F = GPUShaderStage.FRAGMENT;
        const l1 = device.createBindGroupLayout({ entries: base });
        const bakes = Promise.all([mod(VIS, 'bay-vis'), bake(device), SOFT.bakes(device, mips, bakeHi)]);
        bakes.catch(() => {});
        const H = await prepareHooks(device, HD, SOFT.softWgsl);
        const l2 = device.createBindGroupLayout({
          entries: [
            ...base,
            { binding: 4, visibility: F, buffer: { type: 'read-only-storage' } },
            { binding: 5, visibility: F, texture: { sampleType: 'uint' } },
            { binding: 6, visibility: F, texture: { sampleType: 'uint' } },
            { binding: 7, visibility: F, texture: { viewDimension: '2d-array' } },
            { binding: 8, visibility: F, sampler: {} },
            { binding: 9, visibility: F, texture: {} },
            { binding: 10, visibility: F, sampler: {} },
            { binding: 11, visibility: F, texture: { viewDimension: '2d-array' } },
            ...H.layout,
          ],
        });
        const resolve = async (on) => {
          const w = await H.wire((h) => HD.trim(RES(h)), on),
            mr = await mod(w.code, 'bay-res');
          const pr = await device.createRenderPipelineAsync({
            layout: device.createPipelineLayout({ bindGroupLayouts: [l2, ...w.layouts] }),
            vertex: { module: mr, entryPoint: 'vs' },
            fragment: {
              module: mr,
              entryPoint: 'fs',
              targets: ['rgba16float', 'rgba8unorm', 'rgba16float', 'rgba8unorm'].map((format) => ({ format })),
            },
          });
          return { pr, groups: w.groups };
        };
        const levels = Math.floor(Math.log2(ATLAS_PX)) + 1;
        const atlas = device.createTexture({
          size: [ATLAS_PX, ATLAS_PX],
          mipLevelCount: levels,
          format: 'rgba8unorm',
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT |
            GPUTextureUsage.STORAGE_BINDING,
        });
        const atlasDone = new Promise((r) => setTimeout(r, 0)).then(() => {
          device.queue.copyExternalImageToTexture({ source: drawAtlas() }, { texture: atlas }, [ATLAS_PX, ATLAS_PX]);
          return mips(device, atlas, ATLAS_PX, 1, levels);
        });
        const [pv, { pr, groups }, [, tex, hi]] = await Promise.all([
          bakes.then(([mv]) =>
            device.createRenderPipelineAsync({
              layout: device.createPipelineLayout({ bindGroupLayouts: [l1] }),
              vertex: { module: mv, entryPoint: 'vs' },
              fragment: { module: mv, entryPoint: 'fs', targets: [{ format: 'r32uint' }] },
              primitive: { cullMode: 'back' },
              depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
            }),
          ),
          H.stream
            ? resolve(true).catch((e) => {
                H.fail('stream off', e);
                return resolve(false);
              })
            : resolve(false),
          bakes,
          atlasDone,
        ]);
        return {
          l1,
          l2,
          pv,
          pr,
          tex,
          hi,
          atlas,
          groups,
          extra: H.bind,
          sm: device.createSampler({
            addressModeU: 'repeat',
            addressModeV: 'repeat',
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'linear',
            maxAnisotropy: 8,
          }),
          smc: device.createSampler({
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'linear',
            maxAnisotropy: 8,
          }),
        };
      })(),
    );
  return shared.get(device);
}
const bufs = new WeakMap();
function upload(device, mesh) {
  /*lodin*/ {
    const g = __liGpu(device, mesh);
    if (g) return g;
  } /*/lodin*/
  let m = bufs.get(device);
  if (!m) bufs.set(device, (m = new Map()));
  if (!m.has(mesh)) {
    const mk = (a) => {
      const b = device.createBuffer({
        size: Math.max(16, a.byteLength),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(b, 0, a.buffer, a.byteOffset, a.byteLength);
      return b;
    };
    m.set(mesh, { vb: mk(mesh.u), ib: mk(mesh.idx), n: mesh.idx.length });
  }
  return m.get(mesh);
}
// Only one shot draws at a time and both targets are cleared first, so the shots share them.
const __bayT = new WeakMap();
function __bayTargets(device, T) {
  let e = __bayT.get(T);
  if (!e) {
    const v = device.createTexture({
      size: [T.width, T.height],
      format: 'r32uint',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const z = device.createTexture({
      size: [T.width, T.height],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    __bayT.set(T, (e = { T, v, z, vv: v.createView(), zv: z.createView(), n: 0 }));
  }
  e.n++;
  return { ...e, e };
}
function __bayDrop(S) {
  if (S && --S.e.n === 0) {
    S.v.destroy();
    S.z.destroy();
    __bayT.delete(S.T);
  }
}
export async function createShade(device, ctx, frame, mesh, ids, o = {}) {
  const P = await pipes(device).catch((e) => {
      (globalThis.__bayFailed ||= []).push(String(e?.message || e));
      console.error('bay shade failed: ' + (e?.message || e));
      throw e;
    }),
    G = L2G.runtime(device, mesh, Array.from(frame.matrix)) || upload(device, mesh);
  const W = Array.from(frame.matrix);
  const tab = MATS.table(o.mats);
  const mt = device.createBuffer({ size: tab.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(mt, 0, tab);
  const ab = new ArrayBuffer(192),
    D = new Float32Array(ab),
    I = new Uint32Array(ab);
  const ub = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ent = [
    { binding: 0, resource: { buffer: ctx.frameBuffer } },
    { binding: 1, resource: { buffer: ub } },
    { binding: 2, resource: { buffer: G.vb } },
    /*lodin*/ { binding: 30, resource: { buffer: __liPos(device, G) } },
    /*/lodin*/ { binding: 3, resource: { buffer: G.ib } },
  ];
  const g1 = device.createBindGroup({ layout: P.l1, entries: ent });
  D.set(
    [
      o.bump ?? 1,
      o.lamp ?? 1,
      o.screen ?? 1.5,
      o.wear ?? 1,
      o.gain ?? 1,
      o.grime ?? 1,
      0,
      0,
      ...(o.hull || [1.83, 0, 4.5, 0]),
    ],
    36,
  );
  let S = null;
  const icC = icCover(ids);
  return {
    geometry(f) {
      const T = f.targets;
      if (!S || S.T !== T) {
        __bayDrop(S);
        S = __bayTargets(device, T);
        S.g2 = /*lever*/ __lvBayGroup(
          device,
          /*/lever*/ {
            layout: P.l2,
            entries: [
              ...ent,
              { binding: 4, resource: { buffer: mt } },
              { binding: 5, resource: S.vv },
              { binding: 6, resource: T.views.source },
              { binding: 7, resource: P.tex.createView({ dimension: '2d-array' }) },
              { binding: 8, resource: P.sm },
              { binding: 9, resource: P.atlas.createView({ dimension: '2d' }) },
              { binding: 10, resource: P.smc },
              { binding: 11, resource: P.hi.createView({ dimension: '2d-array' }) },
              ...P.extra,
            ],
          },
        );
      }
      l2tick(f);
      L2T.fill(D);
      if (G.select) G.select(f);
      const cam = f.camera.position,
        Wc = Float64Array.from(W);
      Wc[12] -= cam[0];
      Wc[13] -= cam[1];
      Wc[14] -= cam[2];
      D.set(Wc, 0);
      D.set(A.m4inv(Wc), 16);
      for (let i = 0; i < 4; i++) {
        const x = ids[i] && ctx.scene?.get?.(ids[i], f);
        I[32 + i] = x && x.index != null ? x.index + 1 : 0;
      }
      device.queue.writeBuffer(ub, 0, ab);
      icC.last = [I[32], I[33], I[34], I[35]];
      if (globalThis.__inCoverRecord) for (let i = 0; i < 4; i++) if (I[32 + i]) icC.seen.add(I[32 + i]);
      let rp = f.encoder.beginRenderPass({
        colorAttachments: [{ view: S.vv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: S.zv, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'discard' },
      });
      rp.setPipeline(P.pv);
      rp.setBindGroup(0, g1);
      /*lodin*/ __liDraw(rp, G) || /*/lodin*/ rp.draw(G.n);
      rp.end();
      rp = /*lever*/ __lvBay(
        f.encoder,
        S.g2,
        /*/lever*/ {
          colorAttachments: ['normal', 'albedo', 'emission', 'lobes'].map((k) => ({
            view: T.views[k],
            loadOp: 'load',
            storeOp: 'store',
          })),
        },
      );
      rp.setPipeline(P.pr);
      rp.setBindGroup(0, /*lever*/ __lvBayBind(/*/lever*/ S.g2 /*lever*/) /*/lever*/);
      P.groups.forEach((g, i) => rp.setBindGroup(i + 1, g));
      rp.draw(3);
      rp.end();
    },
    dispose() {
      __bayDrop(S);
      S = null;
      ub.destroy();
      mt.destroy();
    },
  };
}
/*foil-hook*/
/*lodin*/ import { bayGpu as __liGpu, bayDraw as __liDraw, bayPos as __liPos } from '../../lib/lod_in.js';
/*/lodin*/
/*lever*/ import {
  lvBay as __lvBay,
  lvBayGroup as __lvBayGroup,
  lvBayBind as __lvBayBind,
} from '../../lib/lever_shade.js';
import { LV_MAP as __lvMap } from '../../lib/lever_hook.js';
/*/lever*/
