import { gilSeaLiquid } from '../../../gil/sea/hook.js';

import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT, BODY } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON, COREF, STATEF, CLUMP, FLOWF, RUNF } from './shaders.js';

const CRESTF = (seam) =>
  seam.includes('fn seamCrestAt')
    ? `
fn lqCrest(xz: vec2f) -> vec4f { return seamCrest(xz); }
fn lqCrestAt(xz: vec2f) -> vec4f { return seamCrestAt(xz); }
`
    : `
fn lqCrest(xz: vec2f) -> vec4f { return vec4f(0.0); }
fn lqCrestAt(xz: vec2f) -> vec4f { return vec4f(0.0); }
`;

export const DRAW = (seam, s8, low = false) =>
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
${COREF}
${STATEF}
${CLUMP}
${FLOWF}
${RUNF}
${CRESTF(seam)}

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
  let w = smoothstep(0.2, 0.8, 1.0 - abs(2.0 * ph0 - 1.0));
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
fn webF(f: Flow, P: Proj, m: f32, o: vec3f) -> vec4f {
  if (f.w > 0.9) { return web3(f.a + o, P, m); }
  if (f.w < 0.1) { return web3(f.b + o, P, m); }
  return mix(web3(f.b + o, P, m), web3(f.a + o, P, m), f.w) * f.k;
}
//
fn web1(q: vec3f, P: Proj, m: f32) -> vec4f {
  if (P.w.y >= P.w.x && P.w.y >= P.w.z) { return web2(windF(q.xz), windF(P.gx.xz), windF(P.gy.xz), vec2f(m * 1.3, m)); }
  if (P.w.x >= P.w.z) { return web2(q.zy + 7.3, P.gx.zy, P.gy.zy, vec2f(m)); }
  return web2(q.xy + 3.1, P.gx.xy, P.gy.xy, vec2f(m));
}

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
  var d = 0.0; var st = h * 0.9; var prev = max(D(p), iso + 0.01);
  for (var i = 0; i < 6; i++) {
    let nd = d + st; let v = D(p + dir * nd);
    if (v < iso) { return d + st * saturate((prev - iso) / max(prev - iso, 1e-3)); }
    prev = v; d = nd; st *= 1.6;
  }
  return d + A(p + dir * (d + 2.0)).x * 20.0 + 4.0;
}

struct O { @location(0) c: vec4f, ${low ? '@location(1) v: vec4f' : '@location(1) v: vec2f, @builtin(frag_depth) d: f32'} };

@fragment fn lqFs(@builtin(position) fc: vec4f) -> O {
  let RS = ${low ? 'K_scale()' : '1.0'};
  let uv = fc.xy * frame.resolution.zw * RS;
  let ro = frame.camPos.xyz; let rd = viewRayJittered(uv);
  let h = u.glo.w; let cs = h * f32(u.cdim.w);
  let blo = u.glo.xyz; let bhi = blo + gsize();
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let ta = (blo - ro) * inv; let tb = (bhi - ro) * inv;
  let t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 0.5);
  let sd = textureLoad(sceneDepthCopy, min(vec2i(fc.xy * RS), vec2i(frame.resolution.xy) - 1), 0);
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
    tp = t; t += h * mix(1.4, 0.5, saturate(d / iso * 1.5));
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
  //
  var handK = 0.0;
  let handAll = max(K_onRock(), 1.0 - saturate(K_runoff()));
  if (handAll > 0.0) {
    let hc = colAt(p.xz);
    //
    let pool = smoothstep(2.5, 4.5, hc.x - max(hc.y, K_sea() - 2.0)) * (1.0 - smoothstep(K_sea() + 4.0, K_sea() + 8.0, hc.y));
    let hs_ = stateAt(p.xz);
    let settled = select(smoothstep(0.3, 0.85, hs_.x), smoothstep(0.15, 0.8, hs_.z) * smoothstep(0.4, 0.6, hs_.x), K_settles() > 0.5);
    //
    var brkH = 0.0;
    if (settled > 0.01 && settled < 0.99) { let nz = (volNoise(p / 30.0).a - 0.5) * 3.0; brkH = smoothstep(0.35, 0.65, settled * 1.5 - 0.25 + nz * 0.4 - (hs_.y - 0.5) * 0.4); } else { brkH = step(0.5, settled); }
    handK = brkH * saturate(K_spent()) * handAll * smoothstep(K_sea() + 1.0, K_sea() + 3.5, p.y) * (1.0 - pool * K_onRock());
    if (handK > 0.98 && K_debug() < 0.5) { discard; }
  }
  let V = -rd;
  let g0 = grad(p, h * 0.9);
  let g = unit(g0) + unit(grad(p, h * 2.0)) * K_nsmooth();
  var N0 = -unit(g);
  if (length(g) < 1e-3) { N0 = V; }
  let gc = cgrad(p, cs * 0.8);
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
    var d = 0.0; var st = h * 0.75; var inside = true;
    for (var i = 0; i < 10; i++) {
      let s = F(p + rr * (d + st * 0.5));
      let occ = saturate(s.x / full);
      thick += occ * st;
      let w = (occ + 0.05) * exp(-d / 1.2);
      airIn += s.y * w; aw += w;
      d += st; st *= 1.35;
      if (i > 3 && occ < 0.05) { inside = false; break; }
    }
    if (inside) {
      for (var i = 0; i < 6; i++) { let q = p + rr * (d + st * 0.5); thick += select(saturate(A(q).x * 1.5), 1.0, q.y < blo.y) * st; d += st; st *= 1.5; }
    }
  }
  thick = max(thick, h * 0.5);
  var air = airIn / max(aw, 1e-4);
  air = saturate(pow(saturate(air), K_aerPow()) * K_aer());

  //
  let pxm = 2.0 * t * frame.camRight.w * frame.resolution.w * mix(1.0, RS, 0.6);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  let nd = max(abs(dot(rd, N0)), 0.25) * sign(dot(rd, N0) - 1e-6);
  var P: Proj;
  P.gx = (rx - rd * dot(rx, N0) / nd) * pxm; P.gy = (ry - rd * dot(ry, N0) / nd) * pxm;
  let foot = sqrt(max(length(P.gx), length(P.gy)) * pxm);
  var pw = pow(abs(Nc), vec3f(6.0)); pw.y *= 1.5; pw /= pw.x + pw.y + pw.z; pw = max(pw - 0.15, vec3f(0.0)); P.w = pw / (pw.x + pw.y + pw.z);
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
  if (k3 > 0.0) { S3 = web1(select(f2.b, f2.a, f2.w > 0.5) + 17.0, P, dsc * 0.22) * k3; }

  let up = smoothstep(0.3, 0.8, Nc.y);
  let agit = mix(0.8, 1.25, saturate(spd / 10.0));
  //
  let cst0 = stateAt(p.xz);
  let cst_ = vec4f(cst0.xy, cst0.z * select(1.0, 1.0 - smoothstep(0.3, 0.45, cst0.x), K_settles() > 0.5), cst0.w);
  let spent = saturate(cst_.x * K_spent());
  let kept = mix(1.0, cst_.y, saturate(K_spent()));
  var lipK = saturate(cst_.z * K_lip());
  var faceK = saturate(cst_.w * K_face());
  //
  var crestU = -1.0;
  if (seamOn) {
    let ca = lqCrestAt(p.xz);
    if (ca.w > 0.01) {
      let ck = lqCrest(p.xz); let cw = saturate(ca.w * 1.5);
      crestU = saturate((p.y - ca.z) / max(ca.y - ca.z, 2.0));
      faceK = mix(faceK, saturate(max(ck.x, ck.y) * K_face()), cw);
      lipK = mix(lipK, saturate(max(ck.z * 1.2, lipK * 0.6) * smoothstep(0.78, 0.95, crestU) * K_lip()), cw);
    }
  }
  //
  let bd_ = bedAt(p.xz);
  let surge = saturate(bd_.w * K_surge()) * (1.0 - spent);
  lipK *= 1.0 - surge; faceK *= 1.0 - surge;
  let wdir = vec3f(K_dirx(), 0.0, K_dirz());
  let hgt = (p.y - K_sea()) / K_hw();
  var ch = vec4f(0.0);
  if (f1.w > 0.9 || (spent > 0.6 && f1.w > 0.5)) { ch = chop3(f1.a, P, foot, up); } else if (f1.w < 0.1 || spent > 0.6) { ch = chop3(f1.b, P, foot, up); } else { ch = mix(chop3(f1.b, P, foot, up), chop3(f1.a, P, foot, up), f1.w); }
  var bump = ch.xyz * f1.k * K_chop() * agit;
  bump -= N0 * dot(bump, N0);
  //
  let lean = (wdir * 0.55 + vec3f(N0.x, 0.0, N0.z) * 0.6) * faceK * K_lean();
  N0 = unit(N0 + lean);
  var N = unit(N0 + bump * (1.0 + 0.6 * faceK + 0.3 * spent));
  let ndv = dot(N, V);
  if (ndv < 0.04) { N = unit(N + V * (0.04 - ndv)); }
  let Nm = unit(N0 + bump * 0.4);
  let sig = sqrt(ch.w * 0.5 + 0.004);

  // ---- foam amount: solved aeration, plus the worked water that lies around the rock
  let spread = S0.g * 0.8 + S0.a * 0.7;
  let sf_ = ${seam.includes('fn seamGroundShore') ? 'vec4f(seamGroundShore(p.xz), 0.0, 0.0, 0.0)' : 'stackFieldAt(p.xz)'};
  let rockD = select(max(sf_.r, 0.0), bd_.x, K_solvedBed() > 0.5);
  let KS = K_wave();
  //
  var bed = 0.0;
  { let q = (p.xz - u.core.xy) / u.core.z - 0.5; let n = vec2i(u.csz.xy); let c = vec2i(floor(q)); let f = fract(q);
    for (var j = 0; j < 4; j++) { let o = vec2i(j & 1, j >> 1); let k2_ = clamp(c + o, vec2i(0), n - 1);
      bed += max(coreM[(k2_.x + n.x * k2_.y) * 2 + 1].y, -60.0) * select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1); } }
  let dep = max(p.y - bed, 0.0);
  let onLand = (1.0 - smoothstep(0.0, 5.0, rockD)) * smoothstep(0.5, 3.0, p.y) * (1.0 - smoothstep(5.0 * KS, 10.0 * KS, dep));
  let moving = smoothstep(3.0, 10.0, spd);
  //
  let apron = (1.0 - smoothstep(3.0, 18.0 * max(KS, 0.7), rockD)) * K_apron() * (0.3 + 0.7 * smoothstep(-0.25, 0.35, spread)) * mix(0.4, 1.0, up) * mix(0.6, 1.0, moving) * (1.0 - onLand);
  //
  let clr = smoothstep(-0.05, 0.3, -(S0.a * 1.1 + S1.a * 0.8 + S1.g * 0.4) + (1.0 - up) * 0.35) * K_clear();
  var Fm = max(air * K_foam() * (1.0 - 0.6 * clr), apron * (1.0 - clr));
  if (seamOn) { Fm = mix(max(Fm, seamHostFoam(p.xz) * K_hostFoam()), Fm, k); }
  else { Fm = max(Fm, oceanFoamAt(p.xz) * K_hostFoam() * (1.0 - smoothstep(0.0, 16.0, min(min(p.x - u.dlo.x, u.dhi.x - p.x), min(p.z - u.dlo.z, u.dhi.z - p.z))))); }
  //
  let gapN = S0.a * 0.9 + S1.a * 1.0 + S1.g * 0.7 + S2.g * 0.3;
  let gap = smoothstep(0.02, 0.28, -gapN) * saturate(K_gaps()) * (1.0 - 0.5 * smoothstep(0.75, 1.0, air));
  Fm *= 1.0 - 0.75 * gap;
  //
  var wall = crossLen(p - N0 * h * 0.8, -unit(mix(N0, Nc, 0.5)), h, iso * 0.8) + h * 0.8;
  //
  let drive = 1.0 - spent;
  let film = saturate(max((1.0 - smoothstep(1.0, 3.5, tScene - t)) * (1.0 - smoothstep(2.0, 6.0, spd)) * smoothstep(1.5, 5.0, p.y) * (1.0 - smoothstep(0.0, 4.0, rockD)),
                          onLand * (1.0 - smoothstep(1.5, 4.5, dep)) * (1.0 - 0.6 * smoothstep(6.0, 14.0, spd))) * K_open()) * mix(0.25, 1.0, spent);
  let pour = onLand * smoothstep(1.5, 5.0, spd) * (1.0 - smoothstep(4.0 * KS, 9.0 * KS, dep)) * K_open();
  //
  let brk = saturate(max(spent, film * 0.8)) * saturate(K_open()) * (1.0 - K_onRock());
  //
  let tailK = K_onRock() * smoothstep(0.1, 0.6, spent) * (1.0 - smoothstep(2.0, 8.0, rockD));
  //
  let rootK = max(max(surge, tailK), saturate((1.0 - smoothstep(2.0, 14.0, rockD)) * smoothstep(0.15, 0.4, hgt) * smoothstep(4.0, 10.0, spd) * drive * K_root()) * (1.0 - 0.6 * faceK * (1.0 - onLand)));
  var cl = vec4f(0.0);
  if (lipK + rootK > 0.02) { let sq = vec3f(1.0, 1.2, 1.0); cl = clumpAt(p * sq, fv * sq, mix(1.6, 2.2, rootK)); }
  //
  var rf = vec4f(0.0);
  if (brk > 0.02) { rf = runFlow(p, bd_.yz, K_runSize()); }
  let inner = smoothstep(0.3, 0.95, kept);
  //
  let runW = saturate((0.7 * (1.0 - smoothstep(0.5, 1.0, spent)) + 0.6 * (1.0 - up) * moving + 0.3 * moving * smoothstep(0.3, 0.8, air) + 0.5 * K_onRock()) * K_runWhite());
  let fr = runFroth(rf, runW, inner);
  Fm = mix(Fm, 0.8 * fr.x, brk);
  //
  let climb = max(smoothstep(0.2, 0.7, hgt + cl.z * 0.1 + S0.a * 0.3), tailK * 0.8);
  let rootP = (1.0 - climb) * smoothstep(0.5, -0.7, cl.x + cl.z * 0.5) * K_rootDark();
  let sW = clamp(mix(0.58, 0.9, climb) * K_surgeWhite() + 0.15 * (air - 0.3), 0.1, 0.95);
  let sfr = froth(cl.x + S1.g * 0.9 + S2.r * 0.6, sW, 0.4);
  //
  let lipF = smoothstep(0.35, 0.75, lipK * (0.85 + 0.55 * cl.x + 0.4 * S1.g));
  let faceC = faceK * (1.0 - lipF);
  Fm = mix(Fm, Fm * 0.35, faceC);
  Fm = max(Fm, lipF * 1.3);
  let frag = (1.0 - smoothstep(0.8, 3.0, wall)) * (1.0 - up * 0.7) * smoothstep(0.15, 0.5, air) * K_frag() * (1.0 - film) * (1.0 - 0.5 * pour) * (1.0 - brk) * (1.0 - 0.8 * faceC) * (1.0 - 0.7 * rootK);
  Fm = max(Fm, frag * 1.2);
  let fthick0 = saturate((air - 0.35) * 1.6) * K_foam() * (1.0 - 0.7 * clr) * (1.0 - 0.3 * film) * (1.0 - 0.7 * gap) * (1.0 - 0.8 * rootK * rootP) * (1.0 - 0.7 * faceC);
  let fthick = max(max(mix(mix(fthick0, sfr.x * (0.6 + 0.5 * sfr.y), rootK), fr.x * (0.5 + 0.5 * fr.y), brk), frag), lipF * (0.9 + 0.2 * saturate(cl.w + 0.5)));

  //
  let calm = up * (1.0 - onLand) * smoothstep(2.0, 12.0, rockD);
  let fmot = S1.g * 0.55 + S2.g * 0.6 * (1.0 - 0.5 * calm) + S3.g * 0.45 * (1.0 - 0.7 * calm) + S0.g * (0.4 + 0.3 * calm);
  let lace = 0.5 + (mix(S1.r, S2.r, 0.7 * k2 * (1.0 - 0.6 * calm)) * 1.1 + S1.r * 0.25 + S3.r * 0.8 * (1.0 - 0.7 * calm)) * 1.3 * K_churn();
  let fh = S1.b * 0.8 + S2.b * 0.9 + S3.b * 0.6;
  let lev = Fm + fmot * smoothstep(0.0, 0.3, Fm) * K_churn();
  let th = 0.95 - lev * 0.85;
  let webA = smoothstep(th - 0.15, th + 0.25, lace) * mix(0.2, 0.75, smoothstep(0.05, 0.9, lev)) * (1.0 - 0.45 * calm);
  let veil = smoothstep(0.25, 1.0, lev + (lace - 0.5) * 0.5) * 0.06 * (1.0 - film) * (1.0 - brk);
  let tear = fh * 1.1 + fmot * 0.6 + (lace - 0.5) * 0.5;
  let coreD = fthick * 0.9 + tear * 1.0 * K_churn() * smoothstep(0.0, 0.25, fthick);
  let core = smoothstep(0.15, 1.0, coreD + (lace - 0.5) * 0.5) * (0.62 + 0.3 * saturate(lace));
  let fillA = smoothstep(0.7, 1.5, lev + (lace - 0.5) * 1.1) * 0.65;
  let holes = smoothstep(0.18, 0.5, lace + fmot * 0.6 + 0.1);
  let coreB = core * (0.55 + 0.4 * holes) * mix(1.0, 0.6 + 0.4 * holes, saturate(brk * 0.8));
  let fA0 = max(saturate(max(max(webA, coreB), max(veil, fillA * (0.5 + 0.5 * holes) * (1.0 - 0.7 * film)))) * smoothstep(0.0, 0.1, max(Fm, fthick)) * 0.92, max(max(frag * (0.75 + 0.2 * saturate(lace)), 0.0), lipF * 0.9 * (0.7 + 0.25 * saturate(lace + fh))));
  let fA = mix(mix(fA0, max(sfr.x * (0.78 + 0.2 * sfr.y) * (0.8 + 0.2 * holes), frag * 0.8), rootK), fr.x * (0.8 + 0.2 * saturate(lace + 0.3)) * 0.95, brk);

  //
  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5); let Vh = normalize(V.xz + 1e-5);
  let la = A(p + N0 * cs * 0.6);
  let ao = mix(1.0, la.z, K_ao());
  let lc = textureSampleLevel(cC, sampClamp, guv(p + N0 * 0.5), 0.0);
  let sh = lc.z * K_key();
  //
  let FD = formDir();
  let reachF = exp(-textureSampleLevel(cC, sampClamp, guv(p + Nc * cs), 0.0).w * 0.6 / KS);
  let litF = smoothstep(0.1, 0.85, saturate(dot(Nc, FD) * 0.9 + 0.25) * mix(0.4, 1.1, reachF));
  let heap = saturate(max(max(1.0 - up, onLand * 0.6), rootK)) * K_mass();
  let formF = mix(1.0, mix(0.62, 1.12, litF), heap * (1.0 - mix(0.3, 0.6, lipF) * max(lipF, brk))) * mix(1.0, mix(0.85, 1.3, litF), saturate(rootK * K_surgeForm())) * (1.0 + clamp(cl.w * 0.28 + cl.y * 0.14 + (sfr.y - 0.5) * 0.2 * rootK, -0.4, 0.22) * max(rootK, lipK) * (1.0 - brk)) * (1.0 + clamp(rf.y * 0.1 + rf.z * 0.08 + (fr.y - 0.5) * 0.2, -0.25, 0.15) * brk) * (1.0 + 0.25 * lipF + K_runLift() * brk + 0.3 * rootK * climb);
  let sunC = frame.keyColor.rgb * sh;
  //
  var lout = 0.0;
  { var d = h * 1.5; var st = h * 1.3; for (var i = 0; i < 4; i++) { lout += saturate((D(p + N0 * h + L * d) - iso * 0.7) / full) * st; d += st; st *= 1.6; } lout += max(A(p + N0 * cs + L * (d + cs)).y - 0.3, 0.0); }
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
  let slate = mix(mix(vec3f(0.050, 0.060, 0.070), vec3f(0.026, 0.060, 0.062), K_deep()), vec3f(0.028, 0.046, 0.052), saturate(pour * 0.5 + heap * 0.4)) * K_body() * mix(1.0, 1.0 / max(K_runDark(), 0.2), brk) * mix(vec3f(1.0), vec3f(0.92, 1.05, 1.03), rootK) * (1.0 - 0.35 * gap) * (1.0 - 0.45 * K_crest() * faceK * (1.0 - smoothstep(0.35, 0.75, select(hgt * 1.4, crestU, crestU >= 0.0))));

  //
  let plume = saturate((air * 1.0 * (1.0 - 0.4 * clr) * (1.0 - 0.5 * pour) * (1.0 - 0.6 * gap) * (1.0 - 0.5 * brk) * (1.0 - 0.6 * rootK * rootP) * (1.0 - 0.5 * faceC) + apron * 0.3 * (1.0 - clr) * (1.0 - gap) * (1.0 - 0.6 * faceC) + lipF * 0.3 + rootK * (0.15 + 0.3 * climb) + brk * 0.25 * fr.x + K_clearAir()) * clamp(0.7 + spread + fmot * 0.8, 0.3, 1.5));
  let bg = 0.8 + K_bubbles() * plume * plume;
  let Rb = tinted(aeratedR(bg, clamp(thick, 0.3, 1.2 + 3.0 * plume)));
  let bub = Rb * K_bubGain() * smoothstep(0.05, 0.8, plume);

  //
  let cs_ = dot(rd, L);
  var trans = vec3f(0.0);
  let pin = p - N0 * h * 0.8;
  let nl = dot(Nc, L);
  var lp = 30.0; var enter = 0.0;
  if (nl < 0.3 && brk < 0.9) {
    //
    let Lt = unit(L + vec3f(0.0, 0.1, 0.0));
    let q0 = p - Nc * max(h * 1.2, 0.5);
    var d = 0.0; var st = max(h, 0.4) * 1.3; lp = 0.4;
    for (var i = 0; i < 4; i++) { lp += smoothstep(iso * 0.6, iso * 1.4, D(q0 + Lt * (d + st * 0.5))) * st; d += st; st *= 1.6; }
    for (var i = 0; i < 5; i++) { lp += saturate(A(q0 + Lt * (d + st * 0.5)).x * 1.3) * st; d += st; st *= 1.5; }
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
    trans = mix(vec3f(luminance(rf9)) * vec3f(0.94, 1.03, 1.0), rf9, K_tint() * 0.45) * INV_PI * 1.6 * lobe * gate * sunC * K_thru();
    //
    trans *= mix(0.3, 0.5 + 1.0 * smoothstep(-0.15, 0.25, S0.g + S1.a * 0.6), faceK) * (1.0 - 0.6 * brk);
    trans /= 1.0 + luminance(trans) / 0.32;
    let Tv = tinted(slabT(bg9, min(thick, wall * 1.5 + 0.5)));
    trans += mix(vec3f(luminance(Tv)), Tv, 0.5) * vec3f(0.16, 0.2, 0.2) * amb * thin * K_skyThru() * (0.5 + 0.5 * ao) * mix(0.4, 1.0, faceK) * (1.0 - 0.7 * brk);
  }

  var wb = (slate + bub) * Ein * chopL * mix(1.0, formF, 0.6) + trans * mix(1.0, chopL, 0.4);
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
  let Fr = clamp(mix(F0s, fres(max(mu, 0.03), clamp(sig + 0.06, 0.08, 0.4)), 0.4) * K_refl() * (1.0 - 0.3 * onLand) * (1.0 - 0.3 * brk) * (1.0 - 0.4 * faceK) * (1.0 + 0.3 * rootK * rootP), 0.0, 0.85);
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
  water += spec * (1.0 - 0.5 * brk);
  //
  let hm = saturate(dot(unit(mix(Nc, Nm, 0.4)), unit(FD + V)));
  let sheen = (pow(hm, 14.0) * 0.5 + pow(hm, 60.0) * 1.6) * mix(0.3, 1.0, reachF) * K_mass();
  water += amb * sheen * heap * mix(1.0 - onLand * 0.7, 0.8, rootK) * (1.0 - brk) * (0.3 + 0.5 * rootK * rootP);
  if (frame.flashPos.w > 0.0) {
    let f = flashLight(p); let flc = frame.flashColor.rgb * min(f.w, 4.0) * 0.25;
    water += specularGGX(N, V, f.xyz, max(rough, 0.25), vec3f(0.02)) * flc * 0.6;
    water += flc * vec3f(0.028, 0.038, 0.046) * (0.2 + thin * 0.9 + plume * 0.8) * INV_PI;
  }

  //
  var col = water;
  if (fA > 0.0) {
    let dense = saturate(max(coreB, max(rootK * sfr.x, brk * fr.x) * 0.9) * 0.8 + fA * 0.25);
    //
    let ld = unit(vec3f(L.x, 0.8, L.z));
    let qa = select(f1.b, f1.a, f1.w > 0.5);
    let o1 = web1(qa + ld * dsc * 0.03, P, dsc * 1.6).b;
    let rel = clamp(1.0 + ((S1.b - o1) * 2.6 + S2.b * 0.5) * 1.5 * K_relief(), 0.6, 1.4);

    let Nf = unit(mix(Nc, N0, 0.5) + bump * 0.5 + vec3f(0.0, K_lift() + frag + 0.6 * max(max(lipF, brk), rootK * 0.8), 0.0));
    let occ = (1.0 + 0.18 * back9) * mix(0.6, 1.05, saturate((ao - 0.4) * 1.6)) * (1.0 + fh * 0.7 * dense);
    var fcol = aeroLight(p, Nf, V, 0.5 + 0.5 * dense, occ, mix(0.3, 1.0, sh * mix(0.25, 1.0, vis)) * 0.6);
    fcol *= mix(1.0, rel, 0.4 + 0.6 * vis) * mix(0.8, 1.0, dense) * K_white() * formF;
    if (frame.ev8.x > 0.5) { let ff = dot(Nf, unit(vec3f(Lh.x + 0.3, 0.5, Lh.y + 0.2))) - 0.4 + 0.3 * clamp(hN, -1.5, 1.5) + 0.6 * fh; fcol *= clamp(exp2((frame.ev3.w - 0.6) * ff * K_form()), 0.35, 2.0); }
    fcol += trans * 0.25 * (1.0 - fthick) * (1.0 - Fr);
    //
    fcol += sunC * (min(phaseHG(cs_, 0.6), 1.0) * 0.3 + 0.05) * (1.0 - smoothstep(0.5, 4.0, min(wall, lp))) * K_fthru();
    fcol *= mix(vec3f(0.92, 0.96, 0.97), vec3f(1.0), smoothstep(0.1, 0.8, dense));
    fcol = softTop(foamKnee(fcol * frame.ev3.z, t), K_knee() * frame.ev3.z);
    //
    let Nw = unit(N0 + bump * 0.6);
    let Fw = min(fres(max(dot(Nw, V), 0.03), 0.12) * K_wet() * (1.0 - 0.6 * frag) * (1.0 - 0.6 * onLand) * (1.0 - 0.6 * max(brk, lipF)), 0.8);
    let Rw = reflect(rd, Nw);
    var rw = skyAt(normalize(vec3f(Rw.x, max(Rw.y, 0.05), Rw.z)), 0.25); rw /= 1.0 + luminance(rw) / 1.5;
    let sw = specularGGX(Nw, V, L, 0.3, vec3f(0.02));
    fcol = fcol * (1.0 - Fw * 0.5) + rw * Fw * ao * (1.0 - 0.6 * brk) + K * sw / (1.0 + luminance(sw) / 3.0) * K_wet() * K_spec() * (1.0 - 0.7 * brk);
    col = mix(water, fcol, fA);
  }
  if (brk > 0.0) {
    //
    let Nr = unit(Nm + vec3f(rf.y, 0.0, rf.x * 0.6) * 0.18);
    let mr = max(dot(Nr, V), 0.05);
    let ruv = clamp(uv + vec2f(rf.y, rf.x) * 0.004 * min(thick, 2.0), vec2f(0.001), vec2f(0.999));
    let Tr = mix(vec3f(0.25), exp(-(W_A * 1.6 + W_B * 0.5) * min(thick, 4.0) * K_runDark()), saturate(K_runClear()));
    let under = textureSampleLevel(sceneColorCopy, sampClamp, ruv, 0.0).rgb * Tr * 0.8 + slate * Ein * (1.0 - Tr);
    let Fr2 = clamp((0.04 + 0.96 * pow(1.0 - mr, 4.0)) * K_runGloss() + 0.06 * K_runGloss(), 0.0, 0.9);
    let clearW = under * (1.0 - Fr2) + refl * Fr2;
    col = mix(col, mix(clearW, col, fA), brk);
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
  if (brk > 0.0) {
    //
    let edgeN = kept + (rf.x * 0.18 + (rf.w - 0.4) * 0.2);
    let inLane = smoothstep(0.25, 0.8, edgeN);
    alpha *= mix(1.0, inLane, brk);
  }
  alpha *= 1.0 - handK;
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
  if (dm == 11) { col = vec3f(onLand, film, pour) * 0.5; }
  if (dm == 12) { col = vec3f(spent, kept * spent, lipK) * 0.5 + vec3f(0.0, faceK * 0.3, 0.0); alpha = 1.0; }
  if (dm == 13) { col = vec3f(rootK, rootP, sfr.x) * 0.5; alpha = 1.0; }
  if (dm == 14) { col = vec3f(rf.x * 0.25 + 0.25); alpha = 1.0; }
  if (dm == 15) { col = vec3f(rockD / 20.0, dep / 6.0, 0.0) * 0.5; alpha = 1.0; }
  if (alpha <= 0.003) { discard; }
  var o: O;
  o.c = vec4f(col * alpha, alpha);
  let dt = min(frame.camFwd.w, 0.05) * K_motion();
  let mv = velocityFromClip(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - vel * dt, 1.0));
  ${
    low
      ? 'o.v = vec4f(mv, t * cosv, min(tScene * cosv, 30000.0));'
      : `o.v = mv;
  //
  o.d = select(frame.params.z / max(t * cosv, frame.params.z), sd, alpha < 0.3);
  o.d = max(o.d, sd);`
  }
  return o;
}`,
  );

export const UP =
  COMMON +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var lowC: texture_2d<f32>;
@group(2) @binding(2) var lowV: texture_2d<f32>;
@vertex fn lqVs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  return vec4f(mix(u.rect.xy, u.rect.zw, q), 0.5, 1.0);
}
struct O { @location(0) c: vec4f, @location(1) v: vec2f, @builtin(frag_depth) d: f32 };
@fragment fn lqFs(@builtin(position) fc: vec4f) -> O {
  let RS = K_scale();
  let n = vec2i(textureDimensions(lowC)) - 1;
  let q = fc.xy / RS - 0.5; let c0 = vec2i(floor(q)); let f = fract(q);
  let sd = textureLoad(sceneDepthCopy, vec2i(fc.xy), 0);
  let zs = select(30000.0, min(linearDepth(sd), 30000.0), sd > 0.0);
  var col = vec4f(0.0); var ws = 0.0; var best = -1.0; var bv = vec4f(0.0); var any_ = false;
  var cs: array<vec4f, 4>; var vs: array<vec4f, 4>;
  for (var j = 0; j < 4; j++) {
    let k = clamp(c0 + vec2i(j & 1, j >> 1), vec2i(0), n);
    cs[j] = textureLoad(lowC, k, 0); vs[j] = textureLoad(lowV, k, 0);
    if (cs[j].a > 0.0) { any_ = true; }
  }
  if (!any_) { discard; }
  var fb = vec4f(0.0); var fd = 1e9;
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1);
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    var zq = vs[j].w;
    if (vs[j].z <= 0.0) {
      let d2 = textureLoad(sceneDepthCopy, min(vec2i((vec2f(clamp(c0 + o, vec2i(0), n)) + 0.5) * RS), vec2i(frame.resolution.xy) - 1), 0);
      zq = select(30000.0, min(linearDepth(d2), 30000.0), d2 > 0.0);
    }
    let dz = abs(zq - zs) / max(min(zq, zs), 1.0);
    //
    var agree = 1.0 - smoothstep(0.03, 0.12, dz);
    if (vs[j].z > 0.0 && vs[j].z < zs - 0.5 && vs[j].z < zq - 1.0) { agree = 1.0; }
    let ww = w * agree;
    col += cs[j] * ww; ws += ww;
    if (dz < fd) { fd = dz; fb = cs[j]; }
    if (vs[j].z > 0.0 && ww + 1e-4 > best) { best = ww + 1e-4; bv = vs[j]; }
  }
  col = select(fb, col / max(ws, 1e-4), ws > 0.05);
  //
  let gap = zs - bv.z + K_sink();
  col *= smoothstep(-0.3, 0.0, gap);
  if (col.a <= 0.003) { discard; }
  var o: O;
  o.c = col; o.v = bv.xy;
  o.d = max(select(frame.params.z / max(bv.z, frame.params.z), sd, col.a < 0.3), sd);
  return o;
}`;
