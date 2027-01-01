import { gilSeaLiquid } from '../../../gil/sea/hook.js';

import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT, BODY } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON } from './shaders.js';

export const DRAW = (seam, s8) =>
  gilSeaLiquid(
    '// #include oceansample\n// #include stacksample\n' +
      COMMON +
      seam +
      SEA +
      PARCEL_LIGHT.replace(/fn tOff[^\n]*\n/, 'fn tOff(bit: u32) -> bool { return false; }\n') +
      BODY +
      SURFACE_TRANSPORT +
      /* wgsl */ `
@group(2) @binding(20) var<uniform> u: U;
@group(2) @binding(21) var fine: texture_3d<f32>;
@group(2) @binding(22) var cA: texture_3d<f32>;
@group(2) @binding(23) var cB: texture_3d<f32>;
@group(2) @binding(24) var<storage, read> coreM: array<vec4f>;
@group(2) @binding(26) var cC: texture_3d<f32>;
@group(2) @binding(6) var slopeT: texture_2d_array<f32>;
@group(2) @binding(8) var webT: texture_2d<f32>;
fn slopeS(uv: vec2f, b: i32, gx: vec2f, gy: vec2f) -> vec4f { let v = textureSampleGrad(slopeT, sampRepeat, uv, b, gx, gy); ${s8 ? 'return vec4f((v.xy - 0.5) * 1.6, v.z * 0.5, 1.0);' : 'return v;'} }

@vertex fn lqVs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  return vec4f(mix(u.rect.xy, u.rect.zw, q), 0.5, 1.0);
}
fn F(p: vec3f) -> vec4f { return textureSampleLevel(fine, sampClamp, guv(p), 0.0); }
fn D(p: vec3f) -> f32 { return textureSampleLevel(fine, sampClamp, guv(p), 0.0).x; }
fn A(p: vec3f) -> vec4f { return textureSampleLevel(cA, sampClamp, guv(p), 0.0); }
fn B(p: vec3f) -> vec4f { return textureSampleLevel(cB, sampClamp, guv(p), 0.0); }
fn grad(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0) * e * 0.6;
  return k.xyy * D(p + k.xyy) + k.yyx * D(p + k.yyx) + k.yxy * D(p + k.yxy) + k.xxx * D(p + k.xxx);
}
fn grad2(p: vec3f, e: f32) -> vec3f {
  return vec3f(D(p + vec3f(e, 0, 0)) - D(p - vec3f(e, 0, 0)), D(p + vec3f(0, e, 0)) - D(p - vec3f(0, e, 0)), D(p + vec3f(0, 0, e)) - D(p - vec3f(0, 0, e)));
}
fn cgrad(p: vec3f, e: f32) -> vec3f {
  return vec3f(A(p + vec3f(e, 0, 0)).x - A(p - vec3f(e, 0, 0)).x, A(p + vec3f(0, e, 0)).x - A(p - vec3f(0, e, 0)).x, A(p + vec3f(0, 0, e)).x - A(p - vec3f(0, 0, e)).x);
}
fn unit(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }

//
fn slabT(bg: f32, d: f32) -> vec3f {
  let a = W_A * K_absorb();
  let bp = 0.076 * W_B + 0.317 * bg;
  let k = sqrt(3.0 * a * (a + bp));
  let x = min(k * d, vec3f(12.0));
  return 1.0 / (cosh(x) + 0.39 * (bp / k) * sinh(x));
}
fn fres(mu: f32, sig: f32) -> f32 { return 0.02 + 0.98 * pow(1.0 - saturate(mu), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * pow(sig, 1.5)); }
fn tinted(c: vec3f) -> vec3f { return mix(vec3f(luminance(c)), c, K_tint()); }
fn toUV(p: vec3f) -> vec2f { let c = frame.viewProj * vec4f(p, 1.0); return c.xy / max(c.w, 1e-3) * vec2f(0.5, -0.5) + 0.5; }
fn windF(v: vec2f) -> vec2f { return vec2f(dot(v, WIND), dot(v, ACROSS)); }

//
struct Flow { a: vec3f, b: vec3f, w: f32, k: f32 };
fn flowAt(p: vec3f, v: vec3f, per: f32, jit: f32) -> Flow {
  let t = u.dlo.w / per + jit;
  let ph0 = fract(t); let ph1 = fract(t + 0.5);
  let w = 1.0 - abs(2.0 * ph0 - 1.0);
  let oa = fract(floor(t) * vec3f(0.371, 0.713, 0.529)) * 37.0;
  let ob = fract(floor(t + 0.5) * vec3f(0.613, 0.291, 0.877)) * 37.0 + 11.0;
  return Flow(p - v * (ph0 - 0.5) * per + oa, p - v * (ph1 - 0.5) * per + ob, w, inverseSqrt(w * w + (1.0 - w) * (1.0 - w)));
}

//
struct Proj { w: vec3f, gx: vec3f, gy: vec3f };
fn web2(q: vec2f, gx: vec2f, gy: vec2f, m: vec2f) -> vec4f { return textureSampleGrad(webT, sampRepeat, q / m, gx / m, gy / m) - 0.5; }
fn web3(q: vec3f, P: Proj, m: f32) -> vec4f {
  var s = vec4f(0.0); var n = 0.0;
  if (P.w.y > 0.06) { s += web2(windF(q.xz), windF(P.gx.xz), windF(P.gy.xz), vec2f(m * 1.3, m)) * P.w.y; n += P.w.y * P.w.y; }
  if (P.w.x > 0.06) { s += web2(q.zy + 7.3, P.gx.zy, P.gy.zy, vec2f(m)) * P.w.x; n += P.w.x * P.w.x; }
  if (P.w.z > 0.06) { s += web2(q.xy + 3.1, P.gx.xy, P.gy.xy, vec2f(m)) * P.w.z; n += P.w.z * P.w.z; }
  return s * inverseSqrt(max(n, 1e-4));
}
fn webF(f: Flow, P: Proj, m: f32, o: vec3f) -> vec4f { return mix(web3(f.b + o, P, m), web3(f.a + o, P, m), f.w) * f.k; }

//
fn chop2(q: vec2f, gx: vec2f, gy: vec2f, foot: f32, longK: f32) -> vec3f {
  var s = vec2f(0.0); var lost = 0.012;
  let g = frame.ev4.x * 0.9;
  if (longK > 0.05) {
    let c = slopeS(bUV(q, 1), 1, toB(gx, 1) / BL[1], toB(gy, 1) / BL[1]);
    s += fromB(c.xy, 1) * g * 0.7 * longK;
  }
  let c2 = slopeS(bUV(q, 2), 2, toB(gx, 2) / BL[2], toB(gy, 2) / BL[2]);
  s += fromB(c2.xy, 2) * g * 1.4; lost += max(c2.z - dot(c2.xy, c2.xy), 0.0) * 1.6;
  let c3 = slopeS(bUV(q, 3), 3, toB(gx, 3) / BL[3], toB(gy, 3) / BL[3]);
  s += fromB(c3.xy, 3) * g * 1.6; lost += max(c3.z - dot(c3.xy, c3.xy), 0.0) * 1.6;
  let nk = 1.0 - smoothstep(0.6, 2.0, foot);
  if (nk > 0.0) {
    let m2 = mat2x2f(-0.28, 0.96, -0.96, -0.28);
    s += (slopeS(m2 * q / 40.0 + 0.7, 2, m2 * gx / 40.0, m2 * gy / 40.0).xy * m2) * 1.1 * nk;
  }
  return vec3f(s, lost);
}
//
fn chop3(q: vec3f, P: Proj, foot: f32, longK: f32) -> vec4f {
  var s = vec3f(0.0); var lost = 0.0; var n = 0.0;
  if (P.w.y > 0.06) { let c = chop2(q.xz, P.gx.xz, P.gy.xz, foot, longK); s -= vec3f(c.x, 0.0, c.y) * P.w.y; lost += c.z * P.w.y; n += P.w.y * P.w.y; }
  if (P.w.x > 0.06) { let c = chop2(q.zy + 13.0, P.gx.zy, P.gy.zy, foot, 0.0); s -= vec3f(0.0, c.y, c.x) * P.w.x; lost += c.z * P.w.x; n += P.w.x * P.w.x; }
  if (P.w.z > 0.06) { let c = chop2(q.xy + 29.0, P.gx.xy, P.gy.xy, foot, 0.0); s -= vec3f(c.x, c.y, 0.0) * P.w.z; lost += c.z * P.w.z; n += P.w.z * P.w.z; }
  return vec4f(s * inverseSqrt(max(n, 1e-4)), lost);
}

//
fn crossLen(p: vec3f, dir: vec3f, h: f32, iso: f32) -> f32 {
  var d = 0.0; var st = h * 1.0; var prev = max(D(p), iso + 0.01);
  for (var i = 0; i < 5; i++) {
    let nd = d + st; let v = D(p + dir * nd);
    if (v < iso) { return d + st * saturate((prev - iso) / max(prev - iso, 1e-3)); }
    prev = v; d = nd; st *= 1.6;
  }
  return d + A(p + dir * (d + 2.0)).x * 20.0 + 4.0;
}

struct O { @location(0) c: vec4f, @location(1) v: vec2f, @builtin(frag_depth) d: f32 };

@fragment fn lqFs(@builtin(position) fc: vec4f) -> O {
  let uv = fc.xy * frame.resolution.zw;
  let ro = frame.camPos.xyz; let rd = viewRayJittered(uv);
  let h = u.glo.w; let cs = h * f32(u.cdim.w);
  let blo = u.glo.xyz; let bhi = blo + gsize();
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let ta = (blo - ro) * inv; let tb = (bhi - ro) * inv;
  let t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 0.5);
  let sd = textureLoad(sceneDepthCopy, vec2i(fc.xy), 0);
  let cosv = dot(rd, frame.camFwd.xyz);
  let tScene = select(1e9, linearDepth(sd) / cosv, sd > 0.0);
  let tBox = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
  let t1 = min(tBox, tScene + K_sink());
  if (t1 <= t0) { discard; }
  let iso = K_iso();
  let seamOn = u.csz.z == 1u;
  var t = t0 + ign(fc.xy, frame.params.x) * h * 0.5; var hit = false; var tp = t0; var peak = 0.0; var tpk = t0;
  for (var i = 0; i < 400; i++) {
    if (t > t1) { break; }
    let p = ro + rd * t;
    let occ = textureLoad(cA, clamp(vec3i((p - blo) / cs), vec3i(0), vec3i(u.cdim.xyz) - 1), 0).w;
    if (occ < iso * 0.6) { tp = t; t += cs * 0.9; continue; }
    let d = D(p);
    if (d > peak) { peak = d; tpk = t; }
    if (d >= iso) {
      if (seamOn && !seamKeep(p.xz)) { tp = t; t += h * 2.0; peak = 0.0; continue; }
      hit = true; break;
    }
    tp = t; t += h * mix(1.8, 0.7, saturate(d / iso * 1.5));
  }
  var cover = 1.0;
  if (!hit) {
    let lo = iso * (1.0 - 0.35 * K_soft());
    if (K_soft() <= 0.0 || peak < lo) { discard; }
    cover = smoothstep(lo, iso, peak);
    t = tpk;
  } else {
    var a = tp; var b = t;
    for (var i = 0; i < 4; i++) { let m = 0.5 * (a + b); if (D(ro + rd * m) >= iso) { b = m; } else { a = m; } }
    t = b;
  }
  let p = ro + rd * t;
  let V = -rd;
  let g0 = grad2(p, h * 0.8);
  let g = unit(g0) + unit(grad(p, h * 2.0)) * K_nsmooth();
  var N0 = -unit(g);
  if (length(g) < 1e-3) { N0 = V; }
  let gk_ = vec2f(1.0, -1.0) * cs * 0.5; let gc = (gk_.xyy * A(p + gk_.xyy).x + gk_.yyx * A(p + gk_.yyx).x + gk_.yxy * A(p + gk_.yxy).x + gk_.xxx * A(p + gk_.xxx).x) * 0.8;
  var Nc = unit(mix(N0, -unit(gc), saturate(length(gc) * 4.0)));
  let vel = B(p).xyz; let spd = length(vel);
  var k = 1.0; var nearSea = 1.0;
  if (seamOn) {
    k = seamCover(p.xz);
    nearSea = 1.0 - smoothstep(1.0, 4.0, p.y - seamHeight(p.xz));
    N0 = unit(mix(N0, seamNormal(p.xz), (1.0 - k) * nearSea));
  }

  //
  let rr = refract(rd, N0, 0.75);
  let full = max(iso * 1.8, 1e-3);
  var thick = 0.0; var airIn = 0.0; var aw = 0.0;
  {
    var d = 0.0; var st = h * 1.0; var inside = true;
    for (var i = 0; i < 7; i++) {
      let s = F(p + rr * (d + st * 0.5));
      let occ = saturate(s.x / full);
      thick += occ * st;
      let w = (occ + 0.05) * exp(-d / 1.2);
      airIn += s.y * w; aw += w;
      d += st; st *= 1.5;
      if (i > 2 && occ < 0.05) { inside = false; break; }
    }
    if (inside) {
      st *= 1.6; for (var i = 0; i < 4; i++) { let q = p + rr * (d + st * 0.5); thick += select(saturate(A(q).x * 1.5), 1.0, q.y < blo.y) * st; d += st; st *= 1.8; }
    }
  }
  thick = max(thick, h * 0.5);
  var air = airIn / max(aw, 1e-4);
  air = saturate(pow(saturate(air), K_aerPow()) * K_aer());

  //
  let pxm = 2.0 * t * frame.camRight.w * frame.resolution.w;
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  let nd = max(abs(dot(rd, N0)), 0.25) * sign(dot(rd, N0) - 1e-6);
  var P: Proj;
  P.gx = (rx - rd * dot(rx, N0) / nd) * pxm; P.gy = (ry - rd * dot(ry, N0) / nd) * pxm;
  let foot = sqrt(max(length(P.gx), length(P.gy)) * pxm);
  var pw = pow(abs(Nc), vec3f(6.0)); pw.y *= 1.5; pw /= pw.x + pw.y + pw.z; pw = max(pw - 0.08, vec3f(0.0)); P.w = pw / (pw.x + pw.y + pw.z);
  let fv = vel * min(1.0, 10.0 / max(spd, 1e-3)) * K_carry();
  let jit = volNoise(p / 90.0).r * 2.0;
  let f1 = flowAt(p, fv, K_period(), jit);
  let f2 = flowAt(p + 3.1, fv, K_period() * 0.7, jit + 0.3);
  let dsc = K_detailScale();
  let S0 = web2(windF(p.xz) + vec2f(p.y * 0.7, 0.0) - vec2f(u.dlo.w * 4.0, 0.0), windF(P.gx.xz), windF(P.gy.xz), vec2f(dsc * 5.0, dsc * 4.0));
  let S1 = webF(f1, P, dsc * 1.6, vec3f(0.0));
  let k2 = 1.0 - smoothstep(0.3, 1.6, foot);
  var S2 = vec4f(0.0); var S3 = vec4f(0.0);
  if (k2 > 0.0) { S2 = webF(f2, P, dsc * 0.6, vec3f(0.0)) * k2; }
  let k3 = 1.0 - smoothstep(0.1, 0.5, foot);
  if (k3 > 0.0) { S3 = webF(f2, P, dsc * 0.22, vec3f(17.0)) * k3; }

  let up = smoothstep(0.3, 0.8, Nc.y);
  let agit = mix(0.8, 1.25, saturate(spd / 10.0));
  let ch = mix(chop3(f1.b, P, foot, up), chop3(f1.a, P, foot, up), f1.w);
  var bump = ch.xyz * f1.k * K_chop() * agit;
  bump -= N0 * dot(bump, N0);
  var N = unit(N0 + bump);
  let ndv = dot(N, V);
  if (ndv < 0.04) { N = unit(N + V * (0.04 - ndv)); }
  let Nm = unit(N0 + bump * 0.4);
  let sig = sqrt(ch.w * 0.5 + 0.004);

  // ---- foam amount: solved aeration, plus the worked water that lies around the rock
  let spread = S0.g * 0.8 + S0.a * 0.7;
  let sf_ = stackFieldAt(p.xz);
  let rockD = max(sf_.r, 0.0);
  let apron = (1.0 - smoothstep(8.0, 60.0, rockD)) * K_apron() * (0.55 + 0.45 * smoothstep(-0.3, 0.3, spread)) * mix(0.5, 1.0, up);
  //
  let clr = smoothstep(-0.05, 0.3, -(S0.a * 1.1 + S1.a * 0.8 + S1.g * 0.4) + (1.0 - up) * 0.35) * K_clear();
  var Fm = max(air * K_foam() * (1.0 - 0.6 * clr), apron * (1.0 - clr));
  if (seamOn) { Fm = mix(max(Fm, seamHostFoam(p.xz) * K_hostFoam()), Fm, k); }
  else { Fm = max(Fm, oceanFoamAt(p.xz) * K_hostFoam() * (1.0 - smoothstep(0.0, 16.0, min(min(p.x - u.dlo.x, u.dhi.x - p.x), min(p.z - u.dlo.z, u.dhi.z - p.z))))); }
  //
  var wall = crossLen(p - N0 * h * 0.8, -unit(mix(N0, Nc, 0.5)), h, iso * 0.8) + h * 0.8;
  //
  let film = (1.0 - smoothstep(1.0, 3.5, tScene - t)) * (1.0 - smoothstep(1.5, 5.0, spd)) * smoothstep(2.0, 6.0, p.y) * (1.0 - smoothstep(0.0, 4.0, rockD)) * K_open();
  Fm *= 1.0 - 0.5 * film;
  //
  let onRock = (1.0 - smoothstep(2.0, 6.0, tScene - t)) * smoothstep(3.0, 7.0, p.y) * (1.0 - smoothstep(0.0, 5.0, rockD));
  let clrR = saturate(K_x1()) * onRock * smoothstep(K_x2(), K_x2() + 1.2, u.dlo.w);
  let churnR = saturate(smoothstep(7.0, 16.0, spd) * 0.6 + smoothstep(1.5, 4.0, wall) * 0.5) ;
  Fm *= mix(1.0, mix(0.3, 0.75, churnR) * K_x3(), clrR);
  let frag = (1.0 - smoothstep(0.8, 3.0, wall)) * (1.0 - up * 0.7) * smoothstep(0.1, 0.5, air) * K_frag() * (1.0 - film) * (1.0 - 0.8 * clrR);
  Fm = max(Fm, frag * 1.2);
  let fthick = max(saturate((air - 0.35) * 1.6) * K_foam() * (1.0 - 0.7 * clr) * (1.0 - 0.8 * film) * mix(1.0, 0.15 + 0.5 * churnR, clrR), frag);

  let fmot = S1.g * 0.55 + S2.g * 0.6 + S3.g * 0.45 + S0.g * 0.4;
  let lace = 0.5 + (mix(S1.r, S2.r, 0.7 * k2) * 1.1 + S1.r * 0.25 + S3.r * 0.8) * 1.3 * K_churn();
  let fh = S1.b * 0.8 + S2.b * 0.9 + S3.b * 0.6;
  let lev = Fm + fmot * smoothstep(0.0, 0.3, Fm) * K_churn();
  let th = 0.95 - lev * 0.85;
  let webA = smoothstep(th - 0.22, th + 0.33, lace) * mix(0.25, 0.7, smoothstep(0.05, 0.9, lev));
  let veil = smoothstep(0.15, 1.0, lev + (lace - 0.5) * 0.5) * 0.22;
  let tear = fh * 1.1 + fmot * 0.6 + (lace - 0.5) * 0.5;
  let coreD = fthick * 0.9 + tear * 1.0 * K_churn() * smoothstep(0.0, 0.25, fthick);
  let core = smoothstep(0.15, 1.0, coreD + (lace - 0.5) * 0.5) * (0.62 + 0.3 * saturate(lace));
  let fillA = smoothstep(0.7, 1.5, lev + (lace - 0.5) * 1.1) * 0.65;
  let holes = smoothstep(0.18, 0.5, lace + fmot * 0.6 + 0.1);
  let coreB = core * (0.55 + 0.4 * holes);
  let fA = max(saturate(max(max(webA, coreB), max(veil, fillA * (0.5 + 0.5 * holes)))) * smoothstep(0.0, 0.1, max(Fm, fthick)) * 0.92, frag * (0.75 + 0.2 * saturate(lace)));

  //
  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5); let Vh = normalize(V.xz + 1e-5);
  let la = A(p + N0 * cs * 0.6);
  let ao = mix(1.0, la.z, K_ao());
  let sh = seaKeySoft(p + N0 * 0.5 + vec3f(0.0, 0.5, 0.0)) * K_key();
  let sunC = frame.keyColor.rgb * sh;
  //
  var lout = 0.0;
  { var d = h * 1.5; var st = h; for (var i = 0; i < 5; i++) { lout += saturate((D(p + N0 * h + L * d) - iso * 0.7) / full) * st; d += st; st *= 1.5; } lout += max(A(p + N0 * cs + L * (d + cs)).y - 0.3, 0.0); }
  let vis = mix(1.0, exp(-lout * 0.6), K_shadow());
  let K = sunC * vis;
  let amb0 = ambientDiffuse(vec3f(0.0, 1.0, 0.0));
  let back9 = smoothstep(0.2, 0.95, dot(-Vh, Lh));
  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5) * (1.0 + 0.22 * back9) * K_amb();
  let muS = dot(Nm, L);
  let cdir = normalize(vec3f(Lh.x + 0.5 * Vh.x, 0.6, Lh.y + 0.5 * Vh.y));
  let chopL = clamp(1.0 + 2.0 * K_relief() * dot(bump, cdir), 0.55, 1.6);
  let hN = p.y / HSD;
  let mao = mix(0.7, 1.15, smoothstep(-1.3, 1.7, hN)) * ao;

  //
  let Kw = mix(K, frame.keyColor.rgb * 0.5, 0.4);
  let Kc = mix(vec3f(luminance(Kw)), Kw, 0.5) * INV_PI * (0.12 + 0.6 * max(muS + 0.1, 0.0));
  let Kin = Kc / (1.0 + luminance(Kc) / max(luminance(amb) * 0.4, 1e-4));
  let Ein = amb * mao + Kin;
  let slate = mix(vec3f(0.050, 0.060, 0.070), vec3f(0.030, 0.064, 0.068), K_deep()) * K_body();

  //
  let plume = saturate((air * 1.1 * (1.0 - 0.4 * clr) + apron * 0.6 * (1.0 - clr) + K_clearAir()) * clamp(0.7 + spread + fmot * 0.8, 0.3, 1.5)) * mix(1.0, 0.25 + 0.4 * churnR, clrR);
  let bg = 0.8 + K_bubbles() * plume * plume;
  let Rb = tinted(aeratedR(bg, clamp(thick, 0.3, 1.2 + 3.0 * plume)));
  let bub = Rb * K_bubGain() * smoothstep(0.05, 0.8, plume);

  //
  let cs_ = dot(rd, L);
  var trans = vec3f(0.0);
  let pin = p - N0 * h * 0.8;
  let nl = dot(Nc, L);
  var lp = 30.0; var enter = 0.0;
  if (nl < 0.3) {
    //
    let Lt = unit(L + vec3f(0.0, 0.1, 0.0));
    let q0 = p - Nc * max(h * 1.2, 0.5);
    var d = 0.0; var st = max(h, 0.4) * 1.4; lp = 0.4;
    for (var i = 0; i < 4; i++) { lp += smoothstep(iso * 0.6, iso * 1.4, D(q0 + Lt * (d + st * 0.5))) * st; d += st; st *= 1.57; }
    for (var i = 0; i < 4; i++) { lp += saturate(A(q0 + Lt * (d + st * 0.5)).x * 1.3) * st; d += st; st *= 1.66; }
    enter = 1.0 - smoothstep(4.0, 12.0, lp);
  }
  let thin = (1.0 - smoothstep(0.5, 5.0, min(wall, lp))) * (1.0 - 0.7 * up);
  {
    let bg9 = 0.8 + 2.0 * plume;
    let D9 = lp * K_thruD();
    let rf9 = 0.63 * (1.0 - exp(-(1.5 * W_B + 0.85 * bg9) * D9)) * slabT(bg9, D9);
    let w9 = 1.0 - exp(-0.317 * bg9 * D9);
    let lobe = mix(0.1 + 2.0 * min(phaseHG(cs_, 0.7), 1.5), 0.5 + 1.2 * min(phaseHG(cs_, 0.4), 0.6), w9);
    let gate = (1.0 - smoothstep(-0.2, 0.25, nl)) * enter * (1.0 - 0.6 * up);
    trans = mix(vec3f(luminance(rf9)) * vec3f(0.92, 1.04, 1.0), rf9, K_tint() * 0.6) * INV_PI * 1.6 * lobe * gate * sunC * K_thru();
    trans /= 1.0 + luminance(trans) / 0.45;
    let Tv = tinted(slabT(bg9, min(thick, wall * 1.5 + 0.5)));
    trans += Tv * vec3f(0.16, 0.2, 0.2) * amb * thin * K_skyThru() * (0.5 + 0.5 * ao);
  }

  var wb = (slate + bub) * Ein * chopL + trans * mix(1.0, chopL, 0.4);
  if (frame.ev8.x > 0.5) { wb = max(mix(vec3f(luminance(wb)), wb * vec3f(0.9, 1.04, 1.05), frame.ev4.w), vec3f(0.0)); }
  //
  let ext = (W_A * K_absorb() + W_B * 0.8 + bg * 0.6) * K_murk();
  let Tdir = exp(-ext * thick) * (1.0 - smoothstep(2.0, 5.0, thick));
  let buv = clamp(toUV(p + mix(rd, rr, K_refract()) * min(thick, 4.0)), vec2f(0.001), vec2f(0.999));
  let bgc = textureSampleLevel(sceneColorCopy, sampClamp, buv, 0.0).rgb;
  wb = wb * (1.0 - Tdir * 0.7) + bgc * Tdir * vec3f(0.85, 0.95, 0.95);

  //
  let mu = max(dot(N, V), 0.0);
  let rgh = clamp(K_rough() + sig * 0.8, 0.0, 0.7);
  let F0s = (0.02 + (1.0 - rgh * 0.9 - 0.02) * pow(1.0 - max(mu, 0.03), 5.0)) * 0.95;
  let Fr = clamp(mix(F0s, fres(max(mu, 0.03), clamp(sig + 0.06, 0.08, 0.4)), 0.4) * K_refl(), 0.0, 0.85);
  let R = reflect(rd, N);
  let rough = clamp(0.12 + sig * 1.8 + 0.1 + K_roughAir() * plume, 0.2, 0.8);
  let below = smoothstep(0.02, -0.5, R.y);
  let Rr = normalize(vec3f(R.x, max(abs(R.y) * 0.5, max(R.y, 0.0)) + 0.05 + rgh * 0.2, R.z));
  var refl = skyAt(Rr, rough);
  refl /= 1.0 + luminance(refl) / 1.1;
  refl = max(mix(vec3f(luminance(refl)), refl, 0.5), vec3f(0.0));
  refl = mix(refl, wb + refl * 0.55, below * 0.5);
  let rocc = saturate(A(p + R * cs * 2.0).x * 2.0 + A(p + R * cs * 5.0).x);
  refl *= (1.0 - 0.6 * rocc);
  var water = refl * Fr * mix(1.0, ao, 0.8) * mix(1.0, chopL, 0.6) + wb * (1.0 - Fr);
  //
  let spc = specularGGX(unit(N0 + bump * 0.8), V, L, clamp(0.25 + sig, 0.25, 0.6), vec3f(0.02));
  let spec = K * 0.5 * spc / (1.0 + luminance(spc) / 6.0) * K_spec();
  water += spec;
  if (clrR > 0.0) {
    let Tc = exp(-vec3f(0.4, 0.28, 0.3) * min(wall, 4.0));
    let Fc = clamp((0.08 + 0.9 * pow(1.0 - max(mu, 0.03), 3.0)) * K_x4(), 0.0, 0.85);
    let wc = bgc * Tc * 0.8 * (1.0 - Fc) + refl * Fc * chopL * mix(1.0, ao, 0.5) + spec + bub * Ein * 0.5;
    water = mix(water, wc, clrR);
  }
  if (frame.flashPos.w > 0.0) {
    let f = flashLight(p); let flc = frame.flashColor.rgb * min(f.w, 4.0) * 0.25;
    water += specularGGX(N, V, f.xyz, max(rough, 0.25), vec3f(0.02)) * flc * 0.6;
    water += flc * vec3f(0.028, 0.038, 0.046) * (0.2 + thin * 0.9 + plume * 0.8) * INV_PI;
  }

  //
  var col = water;
  if (fA > 0.0) {
    let dense = saturate(coreB * 0.8 + fA * 0.25);
    //
    let ld = unit(vec3f(L.x, 0.8, L.z));
    let o1 = webF(f1, P, dsc * 1.6, ld * dsc * 0.03);
    let rel = clamp(1.0 + ((S1.b - o1.b) * 2.6 + S2.b * 0.5) * 1.5 * K_relief(), 0.6, 1.4);
    let Nf = unit(mix(Nc, N0, 0.5) + bump * 0.5 + vec3f(0.0, K_lift() + frag, 0.0));
    let occ = (1.0 + 0.18 * back9) * mix(0.6, 1.05, saturate((ao - 0.4) * 1.6)) * (1.0 + fh * 0.7 * dense);
    var fcol = aeroLight(p, Nf, V, 0.5 + 0.5 * dense, occ, mix(0.3, 1.0, sh * mix(0.25, 1.0, vis)) * 0.6);
    fcol *= mix(1.0, rel, 0.4 + 0.6 * vis) * mix(0.75, 1.0, dense) * K_white();
    if (frame.ev8.x > 0.5) { let ff = dot(Nf, unit(vec3f(Lh.x + 0.3, 0.5, Lh.y + 0.2))) - 0.4 + 0.3 * clamp(hN, -1.5, 1.5) + 0.6 * fh; fcol *= clamp(exp2((frame.ev3.w - 0.6) * ff * K_form()), 0.35, 2.0); }
    fcol += trans * 0.25 * (1.0 - fthick) * (1.0 - Fr);
    //
    fcol += sunC * (min(phaseHG(cs_, 0.6), 1.0) * 0.3 + 0.05) * (1.0 - smoothstep(0.5, 4.0, min(wall, lp))) * K_fthru();
    fcol *= mix(vec3f(0.86, 0.93, 0.95), vec3f(1.0), smoothstep(0.1, 0.8, dense));
    fcol = foamKnee(fcol * frame.ev3.z, t);
    //
    let Nw = unit(N0 + bump * 0.6);
    let Fw = fres(max(dot(Nw, V), 0.03), 0.12) * K_wet() * (1.0 - 0.6 * frag);
    let Rw = reflect(rd, Nw);
    var rw = skyAt(normalize(vec3f(Rw.x, max(Rw.y, 0.05), Rw.z)), 0.25); rw /= 1.0 + luminance(rw) / 1.5;
    let sw = specularGGX(Nw, V, L, 0.3, vec3f(0.02));
    fcol = fcol * (1.0 - Fw * 0.5) + rw * Fw * ao + K * sw / (1.0 + luminance(sw) / 3.0) * K_wet() * K_spec();
    col = mix(water, fcol, fA);
  }

  //
  var alpha = cover * K_opacity();
  //
  if (frag > 0.0) { alpha *= mix(1.0, smoothstep(0.2, 1.6, thick * (0.6 + 0.8 * saturate(lace)) / max(h * 2.0, 0.5)) * 0.9 + 0.1, frag * K_ragged()); }
  if (!seamOn) {
    let ed = min(min(p.x - u.dlo.x, u.dhi.x - p.x), min(p.z - u.dlo.z, u.dhi.z - p.z));
    alpha *= smoothstep(0.0, max(K_edge(), 1e-3), ed + S0.a * K_edge());
  }
  alpha *= u.tm.w;
  alpha *= smoothstep(0.0, max(K_fade(), 1e-3), tScene - t + K_sink());
  alpha *= 1.0 - film * 0.6 * (1.0 - saturate(fA * 1.3));
  alpha *= mix(1.0, max(0.55 + 0.45 * smoothstep(0.3, 1.5, wall), fA), clrR);
  let dm = i32(K_debug() + 0.5);
  if (dm == 1) { col = N * 0.5 + 0.5; }
  if (dm == 2) { col = vec3f(air * 0.5); }
  if (dm == 3) { col = vec3f(thick / 8.0, wall / 8.0, lp / 8.0); }
  if (dm == 4) { col = vec3f(ao * 0.5); }
  if (dm == 5) { col = vec3f(saturate(dot(N0, normalize(vec3f(-0.6, 0.6, 0.5)))) * 0.35 + 0.03); }
  if (dm == 6) { col = refl * Fr + spec; }
  if (dm == 7) { col = trans * 3.0; }
  if (dm == 8) { col = vec3f(spd / 20.0); }
  if (dm == 9) { col = vec3f(sh, vis, 0.0); }
  if (dm == 10) { col = vec3f(fA * 0.5); }
  if (alpha <= 0.003) { discard; }
  var o: O;
  o.c = vec4f(col * alpha, alpha);
  let dt = min(frame.camFwd.w, 0.05) * K_motion();
  o.v = velocityFromClip(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - vel * dt, 1.0));
  //
  o.d = select(frame.params.z / max(t * cosv, frame.params.z), sd, alpha < 0.3);
  o.d = max(o.d, sd);
  return o;
}`,
  );
