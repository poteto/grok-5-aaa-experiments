import { gilSeaLiquid } from '../../../gil/sea/hook.js';

import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT, BODY } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON, COREF } from './shaders.js';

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
` +
      COREF +
      `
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
fn colBed(xz: vec2f) -> f32 { let n = vec2i(u.csz.xy); let ci = clamp(vec2i(floor((xz - u.core.xy) / u.core.z)), vec2i(0), n - 1); return coreM[(ci.x + n.x * ci.y) * 2 + 1].y; }
fn unit(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
fn bared(ro: vec3f, rd: vec3f, ts: f32) -> bool {
  if (runK() < 0.5 && u.csz.z == 1u && ts < 1e6) {
    let pg = ro + rd * ts; let cg = colAt(pg.xz);
    if (pg.y > K_seaY() + 0.5 && cg.y > K_seaY() && abs(pg.y - cg.y) < 6.0 && all(pg.xz > u.core.xy) && all(pg.xz < u.core.xy + vec2f(u.csz.xy) * u.core.z)) { return true; }
  }
  ${
    seam.includes('fn seamBuiltAt')
      ? `let kb = K_bare() * K_ebb();
  if (u.csz.z != 1u || kb < 0.05 || ts > 1e6 || K_deckY() < -900.0) { return false; }
  let ps = ro + rd * ts;
  if (ps.y > K_deckY() + 3.0 || ps.y < K_seaY() - 6.0 || seamBuiltAt(ps.xz) > 10.0) { return false; }
  var t = max(ts - 24.0, 0.0);
  for (var i = 0; i < 14; i++) {
    let q = ro + rd * (t + (ts - t) * f32(i) / 14.0);
    let hs = seamHeight(q.xz);
    if (q.y < hs + 1.0 && seamBuiltAt(q.xz) < 22.0) {
      let cl = colAt(q.xz);
      if (cl.y > K_deckY() - 1.0) { continue; }
      let mine = select(K_seaY() - 4.0, cl.x, cl.x > -900.0);
      return hs - mine > mix(4.0, 0.6, saturate(kb));
    }
  }`
      : ''
  }
  return false;
}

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

struct Flow { a: vec3f, b: vec3f, w: f32, k: f32 };
fn flowAt(p: vec3f, v: vec3f, per: f32, jit: f32) -> Flow {
  let t = u.dlo.w / per + jit;
  let ph0 = fract(t); let ph1 = fract(t + 0.5);
  let w = smoothstep(0.3, 0.7, 1.0 - abs(2.0 * ph0 - 1.0));
  let oa = fract(floor(t) * vec3f(0.371, 0.713, 0.529)) * 37.0;
  let ob = fract(floor(t + 0.5) * vec3f(0.613, 0.291, 0.877)) * 37.0 + 11.0;
  return Flow(p - v * (ph0 - 0.5) * per + oa, p - v * (ph1 - 0.5) * per + ob, w, inverseSqrt(w * w + (1.0 - w) * (1.0 - w)));
}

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
  if (f.w > 0.85) { return web3(f.a + o, P, m); }
  if (f.w < 0.15) { return web3(f.b + o, P, m); }
  return mix(web3(f.b + o, P, m), web3(f.a + o, P, m), f.w) * f.k;
}
fn web1(q: vec3f, P: Proj, m: f32) -> vec4f {
  if (P.w.y >= P.w.x && P.w.y >= P.w.z) { return web2(windF(q.xz), windF(P.gx.xz), windF(P.gy.xz), vec2f(m * 1.3, m)); }
  if (P.w.x >= P.w.z) { return web2(q.zy + 7.3, P.gx.zy, P.gy.zy, vec2f(m)); }
  return web2(q.xy + 3.1, P.gx.xy, P.gy.xy, vec2f(m));
}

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
fn chop3(q: vec3f, P: Proj, foot: f32, longK: f32) -> vec4f {
  var s = vec3f(0.0); var lost = 0.0; var n = 0.0;
  if (P.w.y > 0.06) { let c = chop2(q.xz, P.gx.xz, P.gy.xz, foot, longK); s -= vec3f(c.x, 0.0, c.y) * P.w.y; lost += c.z * P.w.y; n += P.w.y * P.w.y; }
  if (P.w.x > 0.06) { let c = chop2(q.zy + 13.0, P.gx.zy, P.gy.zy, foot, 0.0); s -= vec3f(0.0, c.y, c.x) * P.w.x; lost += c.z * P.w.x; n += P.w.x * P.w.x; }
  if (P.w.z > 0.06) { let c = chop2(q.xy + 29.0, P.gx.xy, P.gy.xy, foot, 0.0); s -= vec3f(c.x, c.y, 0.0) * P.w.z; lost += c.z * P.w.z; n += P.w.z * P.w.z; }
  return vec4f(s * inverseSqrt(max(n, 1e-4)), lost);
}

fn crossLen(p: vec3f, dir: vec3f, h: f32, iso: f32) -> f32 {
  var d = 0.0; var st = h * 1.0; var prev = max(D(p), iso + 0.01);
  for (var i = 0; i < 6; i++) {
    let nd = d + st; let v = D(p + dir * nd);
    if (v < iso) { return d + st * saturate((prev - iso) / max(prev - iso, 1e-3)); }
    prev = v; d = nd; st *= 1.65;
  }
  return d + A(p + dir * (d + 2.0)).x * 20.0 + 4.0;
}

${low ? 'struct O { @location(0) c: vec4f, @location(1) v: vec4f };' : 'struct O { @location(0) c: vec4f, @location(1) v: vec2f, @builtin(frag_depth) d: f32 };'}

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
    tp = t; t += h * mix(1.8, 0.6, saturate(d / iso * 1.5));
  }
  var cover = 1.0;
  let lo = iso * (1.0 - 0.35 * K_soft());
  if (!hit && (K_soft() <= 0.0 || peak < lo)) {
    if (!bared(ro, rd, tScene)) { discard; }
    var ob: O; ob.c = vec4f(0.0);
    ${low ? 'ob.v = vec4f(0.0, 0.0, -1.0, 0.0);' : 'ob.v = vec2f(0.0); ob.d = sd * 1.0005;'}
    return ob;
  }
  if (!hit) {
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
  let fw0 = saturate(F(p + rd * h).w) * saturate(K_flood());
  let g = unit(g0) + unit(grad(p, h * 2.0)) * K_nsmooth() * (1.0 - 0.3 * fw0);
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

  let rr = refract(rd, N0, 0.75);
  let full = max(iso * 1.8, 1e-3);
  var thick = 0.0; var airIn = 0.0; var aw = 0.0;
  {
    var d = 0.0; var st = h * 0.9; var inside = true;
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
      for (var i = 0; i < 4; i++) { let q = p + rr * (d + st * 0.5); thick += select(saturate(A(q).x * 1.5), 1.0, q.y < blo.y) * st; d += st; st *= 1.8; }
    }
  }
  thick = max(thick, h * 0.5);
  var air = airIn / max(aw, 1e-4);
  air = saturate(pow(saturate(air), K_aerPow()) * K_aer());

  let pxm = 2.0 * t * frame.camRight.w * frame.resolution.w * mix(1.0, RS, 0.6);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  let nd = max(abs(dot(rd, N0)), 0.25) * sign(dot(rd, N0) - 1e-6);
  var P: Proj;
  P.gx = (rx - rd * dot(rx, N0) / nd) * pxm; P.gy = (ry - rd * dot(ry, N0) / nd) * pxm;
  let foot = sqrt(max(length(P.gx), length(P.gy)) * pxm);
  var pw = pow(abs(Nc), vec3f(6.0)); pw.y *= 1.5; pw /= pw.x + pw.y + pw.z; pw = max(pw - 0.25, vec3f(0.0)); P.w = pw / (pw.x + pw.y + pw.z);
  let crispK = saturate(K_clearRun()) * saturate(K_crisp()) * (1.0 - clearK());
  let fullC = clearK() > 0.98 && fw0 > 0.98;
  P.gx *= 1.0 - 0.4 * crispK; P.gy *= 1.0 - 0.4 * crispK;
  let fv = vel * min(1.0, mix(10.0, 7.0, crispK) / max(spd, 1e-3)) * K_carry();
  let jit = volNoise(p / 90.0).r * 2.0;
  let per_ = K_period() * (1.0 - 0.35 * crispK);
  let f1 = flowAt(p, fv, per_, jit);
  let f2 = flowAt(p + 3.1, fv, per_ * 0.7, jit + 0.3);
  let dsc = K_detailScale();
  let S0 = web2(windF(p.xz) + vec2f(p.y * 0.7, 0.0) - vec2f(u.dlo.w * 4.0, 0.0), windF(P.gx.xz), windF(P.gy.xz), vec2f(dsc * 5.0, dsc * 4.0));
  var S1: vec4f;
  if (fullC) { S1 = web1(select(f1.b, f1.a, f1.w > 0.5), P, dsc * 1.6); } else { S1 = webF(f1, P, dsc * 1.6, vec3f(0.0)); }
  let k2 = 1.0 - smoothstep(0.3, 1.6, foot);
  var S2 = vec4f(0.0); var S3 = vec4f(0.0);
  if (k2 > 0.0) { if (fullC) { S2 = web1(select(f2.b, f2.a, f2.w > 0.5), P, dsc * 0.6) * k2; } else { S2 = webF(f2, P, dsc * 0.6, vec3f(0.0)) * k2; } }
  let k3 = 1.0 - smoothstep(0.1 + 0.1 * crispK, 0.5 + 0.3 * crispK, foot);
  if (k3 > 0.0 && !fullC) { if (crispK > 0.0) { S3 = web1(select(f2.b, f2.a, f2.w > 0.5) + 17.0, P, dsc * mix(0.22, 0.3, crispK)) * k3 * (1.0 + 0.5 * crispK); } else { S3 = webF(f2, P, dsc * 0.22, vec3f(17.0)) * k3; } }

  let up = smoothstep(0.3, 0.8, Nc.y);
  let agit = mix(0.8, 1.25, saturate(spd / 10.0));
  let fw = F(p - N0 * h * 0.7).w;
  let flood = saturate(fw) * saturate(K_flood());
  var fresh = saturate(fw - 1.0) * saturate(K_lip());
  let faceK = K_face() * (1.0 - flood) * smoothstep(0.5, 5.0 * K_wave(), p.y - K_seaY()) * (1.0 - smoothstep(-3.0, 3.0, colBed(p.xz) - K_seaY())) * (1.0 - smoothstep(14.0, 20.0, p.y - K_seaY()));
  var ch = vec4f(0.0);
  if (fullC) { ch = vec4f(0.0, 0.0, 0.0, 0.02); } else if (f1.w > 0.8) { ch = chop3(f1.a, P, foot, up); } else if (f1.w < 0.2) { ch = chop3(f1.b, P, foot, up); } else { ch = mix(chop3(f1.b, P, foot, up), chop3(f1.a, P, foot, up), f1.w); }
  var bump = ch.xyz * f1.k * K_chop() * agit * mix(1.0, K_faceChop(), saturate(faceK)) * (1.0 + 0.5 * flood * up) * (1.0 - 0.4 * fresh * flood * K_glass());
  var pt = vec3f(0.0); var ptL = 0.0; var fw4 = vec4f(0.0);
  var ft = vec2f(0.0);
  if (K_deckY() > -900.0 && flood < 0.99) { ft = footAt(p.xz) * (1.0 - flood) * (1.0 - smoothstep(1.0, 4.0, p.y - K_deckY())); }
  if (flood > 0.01 || ft.x > 0.01) {
    if (fullC) {
      pt = vec3f(S1.g * 1.5, S1.b * 1.5, 0.0); ptL = S1.b; fw4 = S1;
    } else if (flood > 0.3) {
      let q = patQ(p, 0.0); pt = pat(q);
      let f3 = flowAt(p, fv, 1.2, jit);
      let ch3 = (mix(volNoise(alongW(f3.b) * vec3f(0.6, 1.0, 1.0) / 11.0), volNoise(alongW(f3.a) * vec3f(0.6, 1.0, 1.0) / 11.0), f3.w) - vec4f(0.72, WM, WM, 0.5)) * f3.k;
      pt.x = pt.x * 0.75 + (ch3.g * 1.6 + ch3.a * 1.6);
      pt.y += ch3.b * 1.5;
      let ga = alongW(P.gx); let gb = alongW(P.gy);
      let steepF = 1.0 - smoothstep(0.5, 0.8, Nc.y);
      let qq = vec2f(q.x - q.y * 0.8 * steepF, q.z + q.x * 0.5 * steepF);
      fw4 = web2(qq, ga.xz, gb.xz, vec2f(30.0, 14.0)) + 0.7 * web2(qq + 5.0, ga.xz, gb.xz, vec2f(13.0, 7.0));
      fw4 *= 1.0 - 0.5 * steepF;
      ptL = clamp((pt.x * 0.6 - ((volNoise((q + alongW(formDir()) * 0.7) * vec3f(0.4, 1.0, 1.0) / 21.0).g - WM) * 2.4)) * 1.2, -1.0, 1.0);
    } else {
      let q = alongW(p) / K_patS() - vec3f(u.dlo.w * 1.0, u.dlo.w * 0.8 * ft.y, 0.0);
      pt = patS3(q, vec3f(0.8, 1.0, 1.0), 1.1);
      ptL = clamp(pt.y * 0.5, -1.0, 1.0);
    }
  }
  if (faceK > 0.02) {
    let q = alongW(select(f1.b, f1.a, f1.w > 0.5));
    let n1 = volNoise(q * vec3f(0.8, 0.9, 1.1) / 22.0) - 0.5;
    let n2 = volNoise(q * vec3f(1.3, 1.0, 0.8) / 14.0 + 0.3) - 0.5;
    let wd = vec3f(K_dirX(), 0.0, K_dirZ()); let wa = vec3f(-K_dirZ(), 0.0, K_dirX());
    bump += (wa * (n1.g + n1.b) * 1.6 + wd * n2.a * 1.2 + vec3f(0.0, n2.g, 0.0) * 1.0) * 0.35 * faceK * (K_faceChop() - 0.6);
  }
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
  let KS = K_wave();
  var bed = 0.0;
  { let q = (p.xz - u.core.xy) / u.core.z - 0.5; let n = vec2i(u.csz.xy); let c = vec2i(floor(q)); let f = fract(q);
    for (var j = 0; j < 4; j++) { let o = vec2i(j & 1, j >> 1); let k2_ = clamp(c + o, vec2i(0), n - 1);
      bed += max(coreM[(k2_.x + n.x * k2_.y) * 2 + 1].y, -60.0) * select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1); } }
  let dep = max(p.y - bed, 0.0);
  let onLand = (1.0 - smoothstep(0.0, 5.0, rockD)) * smoothstep(0.5, 3.0, p.y - K_seaY()) * (1.0 - smoothstep(5.0 * KS, 10.0 * KS, dep)) * (1.0 - flood);
  let moving = smoothstep(3.0, 10.0, spd);
  let apron = (1.0 - smoothstep(3.0, 18.0 * max(KS, 0.7), rockD)) * K_apron() * (0.3 + 0.7 * smoothstep(-0.25, 0.35, spread)) * mix(0.4, 1.0, up) * mix(0.6, 1.0, moving) * (1.0 - onLand);
  let clr = smoothstep(-0.05, 0.3, -(S0.a * 1.1 + S1.a * 0.8 + S1.g * 0.4) + (1.0 - up) * 0.35) * K_clear();
  var Fm = max(air * K_foam() * (1.0 - 0.6 * clr), apron * (1.0 - clr) * (1.0 - flood));
  let faceF = faceK * (0.55 + 0.5 * smoothstep(2.0, 9.0 * KS, p.y - K_seaY())) * (0.55 + 0.9 * saturate(0.5 + spread + S1.a)) * (1.0 - 0.45 * clr);
  Fm = max(Fm, faceF * mix(0.75, 1.0, smoothstep(0.3, 0.7, air)));
  let rampK = K_rampK() * (1.0 - flood) * smoothstep(1.5, 5.0, p.y - K_seaY()) * (1.0 - 0.6 * up);
  var rampN = 0.0;
  if (rampK > 0.01) {
    let q = alongW(p) - vec3f(u.dlo.w * 5.0, 0.0, 0.0);
    let r1 = volNoise(q / 34.0); let r2 = volNoise(q / 14.0 + 0.5);
    rampN = clamp((r1.a - 0.5) * 3.0 + (r1.g - WM) * 2.0 + (r2.g - WM) * 1.5, -1.2, 1.2);
    Fm *= mix(1.0, clamp(0.85 + 0.6 * rampN, 0.3, 1.3), rampK);
  }
  if (seamOn) { Fm = mix(max(Fm, seamHostFoam(p.xz) * K_hostFoam()), Fm, k); }
  else { Fm = max(Fm, oceanFoamAt(p.xz) * K_hostFoam() * (1.0 - smoothstep(0.0, 16.0, min(min(p.x - u.dlo.x, u.dhi.x - p.x), min(p.z - u.dlo.z, u.dhi.z - p.z))))); }
  var wall = dep + h;
  if (!fullC) { wall = crossLen(p - N0 * h * 0.8, -unit(mix(N0, Nc, 0.5)), h, iso * 0.8) + h * 0.8; }
  let film = saturate(max((1.0 - smoothstep(1.0, 3.5, tScene - t)) * (1.0 - smoothstep(2.0, 6.0, spd)) * smoothstep(1.5, 5.0, p.y - K_seaY()) * (1.0 - smoothstep(0.0, 4.0, rockD)) * (1.0 - flood),
                          onLand * (1.0 - smoothstep(1.5, 4.5, dep)) * (1.0 - 0.6 * smoothstep(6.0, 14.0, spd))) * K_open());
  let pour = onLand * smoothstep(1.5, 5.0, spd) * (1.0 - smoothstep(4.0 * KS, 9.0 * KS, dep)) * K_open();
  let brk = saturate(max(film, pour) + onLand * 0.5 * (1.0 - smoothstep(3.0 * KS, 7.0 * KS, dep))) * saturate(K_open());
  var strandN = 0.0;
  if ((brk > 0.01 || flood > 0.01) && !fullC) {
    let sc3 = mix(mix(vec3f(0.45, 0.3, 1.0), vec3f(0.7, 0.6, 0.9), K_rampK()), vec3f(0.75, 0.9, 1.0) * 0.8, flood) / 8.0;
    let ma = alongW(f1.a) * sc3; let mb = alongW(f1.b) * sc3 + 0.37;
    let na = volNoise(ma); let nb = volNoise(mb);
    let nn = (mix(nb, na, f1.w) - vec4f(0.72, 0.5, 0.5, 0.5)) * f1.k;
    strandN = clamp(nn.a * 3.0 + nn.g * 2.0 + nn.b * 1.5, -1.5, 1.5);
  }
  Fm = mix(Fm, max(Fm, 0.55 + 0.5 * moving) * (0.8 + 0.6 * strandN), brk);
  let frag = (1.0 - smoothstep(0.8, 3.0, wall)) * (1.0 - up * 0.7) * smoothstep(0.15, 0.5, air) * K_frag() * (1.0 - film) * (1.0 - 0.5 * pour) * (1.0 - flood);
  Fm = max(Fm, frag * 1.2);
  let cK = clearK();
  let onG = (1.0 - smoothstep(1.0, 5.0, rockD)) * smoothstep(0.3, 2.0, bed - K_seaY()) * (1.0 - smoothstep(3.0, 7.0, dep)) * smoothstep(0.3, 1.5, p.y - K_seaY());
  let clrR = cK * saturate(max(flood, onG * (1.0 - flood)));
  fresh = saturate(fresh + pt.x * 0.35 * fresh * (1.0 - fresh) * 4.0);
  let churnF = max(mix(0.6, 0.46, fresh * K_glass()) + 0.15 * smoothstep(1.8, 4.0, dep) + (air - 0.55) * 0.8, 0.68 * (1.0 - smoothstep(0.4, 0.8, mix(N0.y, Nc.y, 0.5))) * (1.0 - 0.4 * fresh));
  Fm = mix(Fm, (0.3 + 0.9 * churnF) * clamp(0.85 + 0.5 * strandN, 0.3, 1.5), flood);
  var fthick = mix(max(max(saturate((air - 0.35) * 1.6) * K_foam() * (1.0 - 0.7 * clr) * (1.0 - 0.3 * film), saturate(faceF - 0.45) * 1.2), max(frag, brk * saturate(0.5 + 0.8 * strandN + 0.3 * moving))) * mix(1.0, clamp(0.8 + 0.7 * rampN, 0.2, 1.3), rampK),
                   saturate(churnF * 1.0 + 0.5 * strandN * churnF), flood);

  let calm = up * (1.0 - onLand) * (1.0 - flood) * smoothstep(2.0, 12.0, rockD) * (1.0 - 0.8 * saturate(faceK));
  let fmot = S1.g * 0.55 + S2.g * 0.6 * (1.0 - 0.5 * calm) + S3.g * 0.45 * (1.0 - 0.7 * calm) + S0.g * (0.4 + 0.3 * calm);
  let lace = 0.5 + (mix(S1.r, S2.r, 0.7 * k2 * (1.0 - 0.6 * calm)) * 1.1 + S1.r * 0.25 + S3.r * 0.8 * (1.0 - 0.7 * calm)) * 1.3 * K_churn();
  let fh = S1.b * 0.8 + S2.b * 0.9 + S3.b * 0.6;
  let lev = Fm + fmot * smoothstep(0.0, 0.3, Fm) * K_churn();
  let th = 0.95 - lev * 0.85;
  let webA = smoothstep(th - 0.15 + 0.1 * crispK, th + 0.25 - 0.12 * crispK, lace) * mix(0.2, 0.75, smoothstep(0.05, 0.9, lev)) * (1.0 - 0.45 * calm);
  let veil = smoothstep(0.25, 1.0, lev + (lace - 0.5) * 0.5) * 0.1 * (1.0 - film) * (1.0 - 0.7 * crispK);
  let tear = fh * 1.1 + fmot * 0.6 + (lace - 0.5) * 0.5;
  let coreD = fthick * 0.9 + tear * 1.0 * K_churn() * smoothstep(0.0, 0.25, fthick);
  let core = smoothstep(0.15 + 0.25 * crispK, 1.0 - 0.35 * crispK, coreD + (lace - 0.5) * (0.5 + 0.7 * crispK)) * (0.62 + 0.3 * saturate(lace));
  let fillA = smoothstep(0.7 + 0.25 * crispK, 1.5 - 0.15 * crispK, lev + (lace - 0.5) * (1.1 + 0.5 * crispK)) * 0.65;
  let holes = smoothstep(0.18 + 0.1 * crispK, 0.5 - 0.05 * crispK, lace + fmot * 0.6 + 0.1 + S3.r * 0.6 * crispK);
  let coreB = core * (0.55 + 0.4 * holes) * mix(1.0, holes, saturate(brk * 0.7 + 0.6 * crispK));
  let fA0 = max(saturate(max(max(webA, coreB), max(veil, fillA * (0.5 + 0.5 * holes) * (1.0 - 0.7 * film)))) * smoothstep(0.0, 0.1, max(Fm, fthick)) * 0.92, frag * (0.75 + 0.2 * saturate(lace)));
  let clump = pt.x; let clumpL = ptL;
  let fr_ = (churnF - 0.5) * 2.4 + K_cover() + (clump * mix(0.45, 0.7, up) + fw4.g * 1.6 + fw4.r * 1.1) * K_gaps() + pt.y * (0.15 + 0.2 * crispK) + (lace - 0.5) * (0.6 + 0.8 * crispK);
  let edgeW = mix(0.7, 0.5, saturate(K_froth())) * (1.0 - 0.5 * crispK);
  let fF = max(smoothstep(-edgeW, edgeW, fr_) * (0.55 + 0.37 * saturate(fr_ * 0.8 + fw4.b * 1.5 + pt.y * 0.3)), smoothstep(0.05, 0.35, fw4.r + clump * 0.1) * 0.4) * (1.0 - 0.35 * crispK * (1.0 - holes));
  let footK = smoothstep(0.05, 0.5, ft.x) * saturate(K_lace());
  var nearW = 0.0;
  ${seam.includes('fn seamBuiltAt') ? 'if (seamOn && K_ebb() > 0.0) { nearW = (1.0 - smoothstep(4.0, 20.0, seamBuiltAt(p.xz))) * K_ebb() * (1.0 - flood) * saturate(K_lace()); }' : ''}
  let lv = ft.x * 0.8 * K_lace() + pt.z * 0.3 + clump * 0.35;
  let laceN = lace + pt.y * 0.35 + S1.r * 0.6 + S2.r * 0.4;
  let laceA = smoothstep(0.95 - lv * 0.65, 1.2 - lv * 0.65, laceN) * (0.5 + 0.4 * saturate(lv));
  let boilA = smoothstep(0.95, 1.35, lv + (lace - 0.5) * 0.8) * 0.9;
  var fA1 = mix(fA0, max(max(max(laceA, boilA), saturate(ft.y * 1.1 + clump * 0.35 + (lace - 0.5) * 0.5) * 0.92 * K_boil()), fA0 * 0.5), footK);
  fA1 = max(fA1, nearW * smoothstep(0.55, 0.9, lace + fmot * 0.8 + S0.a * 0.4) * 0.6);
  let openK = cK * (1.0 - flood) * (1.0 - onG) * (1.0 - 0.6 * footK) * smoothstep(2.0, 10.0, rockD);
  fA1 *= 1.0 - 0.45 * openK * (1.0 - 0.6 * smoothstep(0.6, 0.9, lace));
  var fA = mix(saturate(fA1), fF, flood);
  var thr = 0.0; var rip = vec2f(0.0); var gapR = 1.0;
  let more = clamp(runK() - 1.0, 0.0, 2.0);
  if (clrR > 0.01) {
    let vh = vel.xz; let sl = length(vh);
    let fd = select(vec2f(K_dirX(), K_dirZ()), vh / max(sl, 1e-3), sl > 0.3);
    let fa_ = flowAt(p, vec3f(fd.x, 0.0, fd.y) * clamp(sl, 1.5, 8.0) * K_carry(), 1.0, jit);
    let qa = alongW(fa_.a); let qb = alongW(fa_.b);
    let ga = alongW(P.gx); let gb = alongW(P.gy);
    let st2 = 1.0 - smoothstep(0.5, 0.85, Nc.y);
    let ua_ = vec2f(qa.x - qa.y * 1.2, qa.z + qa.x * 0.6 * st2); let ub_ = vec2f(qb.x - qb.y * 1.2, qb.z + qb.x * 0.6 * st2);
    let far_ = smoothstep(0.08, 0.25, foot);
    let m1 = vec2f(34.0, 9.0) * (1.0 + 0.6 * far_); let m2 = vec2f(16.0, 6.0) * (1.0 + 0.6 * far_);
    let one_ = fa_.w > 0.97 || fa_.w < 0.03; let fa1 = fa_.w > 0.5;
    var w1: vec4f; var w2: vec4f; var n3: vec4f; var n4: vec4f;
    let s3_ = vec3f(0.35, 0.8, 1.0) / 9.0; let s4_ = vec3f(0.18, 0.6, 1.0) / 7.0;
    if (one_) {
      let u_ = select(ub_, ua_, fa1); let q_ = select(qb, qa, fa1);
      w1 = web2(u_, ga.xz, gb.xz, m1); w2 = web2(u_ + 3.0, ga.xz, gb.xz, m2);
      n3 = volNoise(q_ * s3_); n4 = volNoise(q_ * s4_ + 0.4);
    } else {
      w1 = mix(web2(ub_, ga.xz, gb.xz, m1), web2(ua_, ga.xz, gb.xz, m1), fa_.w) * fa_.k;
      w2 = mix(web2(ub_ + 3.0, ga.xz, gb.xz, m2), web2(ua_ + 3.0, ga.xz, gb.xz, m2), fa_.w) * fa_.k;
      n3 = mix(volNoise(qb * s3_), volNoise(qa * s3_), fa_.w);
      n4 = mix(volNoise(qb * s4_ + 0.4), volNoise(qa * s4_ + 0.4), fa_.w);
    }
    n3 = (n3 - vec4f(0.72, WM, WM, 0.5)) * fa_.k; n4 = (n4 - vec4f(0.72, WM, WM, 0.5)) * fa_.k;
    rip = vec2f(w1.b * 1.5 + n3.g, w2.b * 1.5 + n3.b);
    let fr = spd / sqrt(9.81 * max(dep, 0.3));
    let steep = 1.0 - smoothstep(0.55, 0.9, mix(N0.y, Nc.y, 0.5));
    let churnR = saturate((0.6 * steep * smoothstep(1.5, 6.0, spd) + 0.4 * smoothstep(1.4, 3.2, fr) * smoothstep(4.0, 10.0, spd) + 0.35 * smoothstep(1.8, 4.0, dep) * smoothstep(5.0, 11.0, spd) + (air - 0.65) * 0.4) * 1.3 * K_runF() * (1.0 + 0.5 * more));
    let broad = n3.a * 2.5 + w1.g * 1.5;
    let line = 1.0 - smoothstep(0.0, 0.05 + 0.05 * far_ + 0.05 * churnR, abs(n4.a + n4.g * 0.4 - 0.04));
    let tl = w1.r * 1.4 + w2.r * 1.0 + broad * 0.3 + (churnR - 0.2) * 0.6 + (K_runF() - 0.7) * 0.3 + 0.15 * more;
    thr = max(smoothstep(0.42, 0.6, tl) * 0.75, line * smoothstep(0.1, 0.7, broad + (K_runF() - 0.7) * 0.6 + churnR * 0.8) * 0.7);
    let cw = smoothstep(0.65, 0.95, churnR * 1.2 + (broad * 0.5 + w2.g * 0.7 + n3.g) * smoothstep(0.1, 0.5, churnR)) * 0.9;
    gapR = smoothstep(-0.9, 0.2, broad + (dep - 0.6) * 1.2 + 0.6 * more);
    let rimF = (1.0 - smoothstep(0.0, 0.35, abs(gapR - 0.6))) * smoothstep(0.1, 0.35, w2.g + w1.r) * 0.5;
    fA = mix(fA, max(max(thr, cw), rimF), clrR);
  }

  if (clrR > 0.01) {
    let wd_ = vec3f(K_dirX(), 0.0, K_dirZ()); let wa_ = vec3f(-K_dirZ(), 0.0, K_dirX());
    var rb = (wd_ * rip.x + wa_ * rip.y) * 0.35;
    rb -= N0 * dot(rb, N0);
    N = unit(mix(N, unit(N0 + bump * 0.6 + rb), clrR));
    let nd2 = dot(N, V); if (nd2 < 0.04) { N = unit(N + V * (0.04 - nd2)); }
  }
  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5); let Vh = normalize(V.xz + 1e-5);
  let la = A(p + N0 * cs * 0.6);
  let ao = mix(1.0, la.z, K_ao());
  let lc = textureSampleLevel(cC, sampClamp, guv(p + N0 * 0.5), 0.0);
  let sh = lc.z * K_key();
  let FD = formDir();
  let reachF = exp(-textureSampleLevel(cC, sampClamp, guv(p + Nc * cs), 0.0).w * 0.6 / KS);
  let litF = smoothstep(0.1, 0.85, saturate(dot(Nc, FD) * 0.9 + 0.25) * mix(0.4, 1.1, reachF));
  let heap = saturate(max(max(1.0 - up, onLand * 0.6), flood * 0.8)) * K_mass();
  let formF = mix(1.0, mix(0.68, 1.12, litF), heap);
  let sunC = frame.keyColor.rgb * sh;
  var lout = 0.0;
  if (!fullC) { var d = h * 1.5; var st = h * 1.4; for (var i = 0; i < 3; i++) { lout += saturate((D(p + N0 * h + L * d) - iso * 0.7) / full) * st; d += st; st *= 2.0; } lout += max(A(p + N0 * cs + L * (d + cs)).y - 0.3, 0.0); }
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

  let Kw = mix(K, frame.keyColor.rgb * 0.5, 0.4);
  let Kc = mix(vec3f(luminance(Kw)), Kw, 0.5) * INV_PI * (0.12 + 0.6 * max(muS + 0.1, 0.0));
  let Kin = Kc / (1.0 + luminance(Kc) / max(luminance(amb) * 0.4, 1e-4));
  let Ein = amb * mao + Kin;
  let slate = mix(mix(mix(vec3f(0.050, 0.060, 0.070), vec3f(0.026, 0.060, 0.062), K_deep()), vec3f(0.018, 0.058, 0.050), saturate(pour + heap * 0.5)), vec3f(0.03, 0.065, 0.062), flood * K_lip()) * K_body();

  let plume = saturate((mix(max(air * 1.0 * (1.0 - 0.4 * clr) * (1.0 - 0.5 * pour) + apron * 0.35 * (1.0 - clr), saturate(ft.x * 1.1) * K_lace() + 0.12 * nearW), 0.3 + 0.6 * churnF, flood) + K_clearAir()) * clamp(0.7 + spread + fmot * 0.8, 0.3, 1.5));
  let bg = 0.8 + K_bubbles() * plume * plume;
  let Rb = tinted(aeratedR(bg, clamp(thick, 0.3, 1.2 + 3.0 * plume)));
  let bub = Rb * K_bubGain() * smoothstep(0.05, 0.8, plume) * (1.0 + 0.6 * flood + 0.8 * footK * K_haze());

  let cs_ = dot(rd, L);
  var trans = vec3f(0.0);
  let pin = p - N0 * h * 0.8;
  let nl = dot(Nc, L);
  var lp = 30.0; var enter = 0.0;
  if (nl < 0.3 && !fullC) {
    let Lt = unit(L + vec3f(0.0, 0.1, 0.0));
    let q0 = p - Nc * max(h * 1.2, 0.5);
    var d = 0.0; var st = max(h, 0.4) * 1.3; lp = 0.4;
    for (var i = 0; i < 4; i++) { lp += smoothstep(iso * 0.6, iso * 1.4, D(q0 + Lt * (d + st * 0.5))) * st; d += st; st *= 1.6; }
    for (var i = 0; i < 4; i++) { lp += saturate(A(q0 + Lt * (d + st * 0.5)).x * 1.3) * st; d += st; st *= 1.7; }
    enter = 1.0 - smoothstep(4.0, 12.0, lp);
  }
  let thin = (1.0 - smoothstep(0.5, 5.0, min(wall, lp))) * (1.0 - 0.7 * up);
  if (!fullC) {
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
    trans += vec3f(0.04, 0.11, 0.10) * amb * flood * fresh * K_lip() * (0.6 + 0.4 * ao);
  }

  var wb = (slate + bub) * Ein * chopL * mix(1.0, formF, 0.6) + trans * mix(1.0, chopL, 0.4);
  if (frame.ev8.x > 0.5) { wb = max(mix(vec3f(luminance(wb)), wb * vec3f(0.9, 1.04, 1.05), frame.ev4.w), vec3f(0.0)); }
  let ext = (W_A * K_absorb() + W_B * 0.8 + bg * 0.6) * K_murk();
  let Tdir = max(exp(-ext * thick) * (1.0 - smoothstep(2.0, 5.0, thick)), vec3f(0.18, 0.32, 0.28) * flood * fresh * exp(-min(thick, dep) * 0.35));
  let buv = clamp(toUV(p + mix(rd, rr, K_refract()) * min(thick, 4.0)), vec2f(0.001), vec2f(0.999));
  let bgc = textureSampleLevel(sceneColorCopy, sampClamp, buv, 0.0).rgb;
  wb = wb * (1.0 - Tdir * 0.7) + bgc * Tdir * vec3f(0.85, 0.95, 0.95);

  let mu = max(dot(N, V), 0.0);
  let rgh = clamp(K_rough() + sig * 0.8, 0.0, 0.7);
  let F0s = (0.02 + (1.0 - rgh * 0.9 - 0.02) * pow(1.0 - max(mu, 0.03), 5.0)) * 0.95;
  let Fr = clamp(mix(F0s, fres(max(mu, 0.03), clamp(sig + 0.06, 0.08, 0.4)), 0.4) * K_refl() * (1.0 - 0.4 * onLand) * (1.0 + 0.6 * flood * K_glass()), 0.0, 0.85);
  let R = reflect(rd, N);
  let rough = clamp(0.12 + sig * 1.8 + 0.1 + K_roughAir() * plume, 0.2, 0.8);
  let below = smoothstep(0.02, -0.5, R.y);
  let Rr = normalize(vec3f(R.x, max(abs(R.y) * 0.5, max(R.y, 0.0)) + 0.05 + rgh * 0.2, R.z));
  var refl = vec3f(0.3);
  if (!fullC) { refl = skyAt(Rr, rough); }
  refl /= 1.0 + luminance(refl) / 1.1;
  refl = max(mix(vec3f(luminance(refl)), refl, 0.5), vec3f(0.0));
  refl = mix(refl, wb + refl * 0.55, below * 0.5);
  var rocc = 0.0; if (!fullC) { rocc = saturate(A(p + R * cs * 2.0).x * 2.0 + A(p + R * cs * 5.0).x); }
  refl *= (1.0 - 0.6 * rocc);
  var water = refl * Fr * mix(1.0, ao, 0.8) * mix(1.0, chopL, 0.6) + wb * (1.0 - Fr);
  let spc = specularGGX(unit(N0 + bump * 0.8), V, L, clamp(0.25 + sig, 0.25, 0.6), vec3f(0.02));
  let spec = K * 0.5 * spc / (1.0 + luminance(spc) / 6.0) * K_spec();
  water += spec;
  let hm = saturate(dot(unit(mix(Nc, Nm, 0.4)), unit(FD + V)));
  let sheen = (pow(hm, 14.0) * 0.5 + pow(hm, 60.0) * 1.6) * mix(0.3, 1.0, reachF) * K_mass();
  water += amb * sheen * heap * (1.0 - onLand) * (0.4 + 0.4 * flood);
  if (flood > 0.01) {
    let wk = unit(rx * 0.6 * sign(dot(L, rx) + 0.01) + vec3f(0.0, 0.9, 0.0) + V * 0.2);
    let hg = saturate(dot(unit(mix(N0, N, 0.5)), unit(wk + V)));
    water += amb * (pow(hg, 12.0) * 0.25 + pow(hg, 60.0) * 1.2) * flood * K_glass() * (0.5 + 0.5 * fresh);
  }
  if (clrR > 0.01) {
    let path_ = clamp(min(dep, max(tScene - t, 0.0)) * 1.3 + 0.15, 0.15, 4.0);
    let Tc = exp(-(W_A * 1.5 + vec3f(0.45, 0.35, 0.38)) * path_);
    let off = vec2f(dot(N - N0, rx), -dot(N - N0, ry)) * 0.03 + vec2f(dot(N, rx), -dot(N, ry)) * 0.004;
    let under = textureSampleLevel(sceneColorCopy, sampClamp, clamp(uv + off, vec2f(0.001), vec2f(0.999)), 0.0).rgb;
    let body_ = under * Tc * 0.5 + (slate * 0.55 + bub * 0.05) * Ein * (1.0 - Tc);
    let mu2 = max(dot(N, V), 0.03);
    let patchR = smoothstep(0.1, 0.6, rip.x * 1.0 + rip.y * 0.8);
    let F2 = clamp((0.02 + 0.98 * pow(1.0 - mu2, 5.0)) * 1.2 * K_runG() * mix(0.1, 1.5, patchR) + 0.01, 0.0, 0.8);
    let R2 = reflect(rd, N);
    var r2 = skyAt(normalize(vec3f(R2.x, max(R2.y, 0.04), R2.z)), 0.1);
    r2 /= 1.0 + luminance(r2) / 2.6;
    r2 = mix(vec3f(luminance(r2)), r2, 0.6);
    r2 *= clamp(0.8 + 3.0 * (R2.y - reflect(rd, N0).y) + rip.x * 0.5, 0.3, 1.8);
    let wk2 = unit(rx * 0.5 * sign(dot(L, rx) + 0.01) + vec3f(0.0, 1.0, 0.0) - vec3f(V.x, 0.0, V.z) * 0.6);
    let h2 = saturate(dot(N, unit(wk2 + V)));
    let gl = (pow(h2, 30.0) * 0.1 + pow(h2, 90.0) * 2.2) * 1.1 * K_runG();
    let cw2 = body_ * (1.0 - F2) + r2 * F2 * mix(0.7, 1.0, ao) + amb * gl + spec;
    water = mix(water, cw2, clrR);
  }
  if (frame.flashPos.w > 0.0) {
    let f = flashLight(p); let flc = frame.flashColor.rgb * min(f.w, 4.0) * 0.25;
    water += specularGGX(N, V, f.xyz, max(rough, 0.25), vec3f(0.02)) * flc * 0.6;
    water += flc * vec3f(0.028, 0.038, 0.046) * (0.2 + thin * 0.9 + plume * 0.8) * INV_PI;
  }

  var col = water;
  if (fA > 0.0) {
    let dense = mix(saturate(coreB * 0.8 + fA * 0.25), saturate(0.4 + fr_ + ft.y), max(flood, footK));
    let ld = unit(vec3f(L.x, 0.8, L.z));
    let qa = select(f1.b, f1.a, f1.w > 0.5);
    let o1 = web1(qa + ld * dsc * 0.03, P, dsc * 1.6).b;
    let rel = clamp(1.0 + ((S1.b - o1) * 2.6 + S2.b * 0.5) * 1.5 * K_relief() + clumpL * 0.35 * max(flood, footK) + fw4.b * 0.6, 0.6 - 0.1 * flood, 1.4);

    let Nf = unit(mix(Nc, N0, 0.5) + bump * 0.5 + vec3f(0.0, K_lift() + frag + 0.6 * flood, 0.0));
    let occ = (1.0 + 0.18 * back9) * mix(0.6 + 0.2 * flood, 1.05, saturate((ao - 0.4) * 1.6)) * (1.0 + fh * 0.7 * dense);
    var fcol = aeroLight(p, Nf, V, 0.5 + 0.5 * dense, occ, mix(0.3, 1.0, max(sh * mix(0.25, 1.0, vis), 0.6 * flood)) * 0.6);
    fcol *= mix(1.0, rel, max(0.4 + 0.6 * vis, flood)) * mix(0.8, 1.0, dense) * K_white() * formF * mix(1.0, K_floodW(), flood);
    if (frame.ev8.x > 0.5) { let ff = dot(Nf, unit(vec3f(Lh.x + 0.3, 0.5, Lh.y + 0.2))) - 0.4 + 0.3 * clamp(hN, -1.5, 1.5) + 0.6 * fh; fcol *= clamp(exp2((frame.ev3.w - 0.6) * ff * K_form()), 0.35 + 0.35 * flood, 2.0); }
    fcol += trans * 0.25 * (1.0 - fthick) * (1.0 - Fr);
    fcol += sunC * (min(phaseHG(cs_, 0.6), 1.0) * 0.3 + 0.05) * (1.0 - smoothstep(0.5, 4.0, min(wall, lp))) * K_fthru();
    fcol *= mix(vec3f(0.92, 0.96, 0.97), vec3f(1.0), smoothstep(0.1, 0.8, dense));
    fcol = foamKnee(fcol * frame.ev3.z, t);
    let Nw = unit(N0 + bump * 0.6);
    let Fw = min(fres(max(dot(Nw, V), 0.03), 0.12) * K_wet() * (1.0 - 0.6 * frag) * (1.0 - 0.6 * onLand), 0.8);
    let Rw = reflect(rd, Nw);
    var rw = skyAt(normalize(vec3f(Rw.x, max(Rw.y, 0.05), Rw.z)), 0.25); rw /= 1.0 + luminance(rw) / 1.5;
    let sw = specularGGX(Nw, V, L, 0.3, vec3f(0.02));
    fcol = fcol * (1.0 - Fw * 0.5) + rw * Fw * ao + K * sw / (1.0 + luminance(sw) / 3.0) * K_wet() * K_spec();
    col = mix(water, fcol, fA);
  }

  var alpha = cover * K_opacity();
  if (frag > 0.0) { alpha *= mix(1.0, smoothstep(0.2, 1.6, thick * (0.6 + 0.8 * saturate(lace)) / max(h * 2.0, 0.5)) * 0.9 + 0.1, frag * K_ragged()); }
  if (!seamOn) {
    let ed = min(min(p.x - u.dlo.x, u.dhi.x - p.x), min(p.z - u.dlo.z, u.dhi.z - p.z));
    alpha *= smoothstep(0.0, max(K_edge(), 1e-3), ed + S0.a * K_edge());
  }
  alpha *= u.tm.w;
  alpha *= smoothstep(0.0, max(K_fade(), 1e-3), tScene - t + K_sink());
  alpha *= mix(1.0, max(smoothstep(-0.5, 0.3, strandN + fmot + 0.5 * (1.0 - film) + 0.4 * smoothstep(1.0, 4.0, dep)), 0.15), brk);
  if (flood > 0.01) {
    alpha *= mix(1.0, smoothstep(0.1, 1.0, thick / max(h * 2.0, 0.8) + clump * 0.4 + fw4.g), flood * 0.6);
    let thinF = (1.0 - smoothstep(0.3, 1.3, dep)) * flood;
    alpha *= mix(1.0, 0.35 + 0.65 * max(fF, smoothstep(-0.6, 0.6, clump)), thinF);
  }
  if (clrR > 0.01) {
    let aR = cover * K_opacity() * smoothstep(0.0, 0.5, tScene - t) * max(gapR, fA * 0.8) * mix(0.6, 1.0, smoothstep(0.1, 0.8, thick / max(h * 2.0, 0.8)));
    alpha = mix(alpha, aR, clrR);
  }
  let rk = runK();
  if (rk != 1.0) {
    let on_ = saturate(max(runOn(bed, p.y, flood), max(flood * 1.5, onG * 1.5)));
    if (rk < 1.0) { alpha *= mix(1.0, rk, on_); }
    else { alpha = mix(alpha, max(alpha, min(alpha * rk, cover * K_opacity())), on_); }
  }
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
  if (dm == 12) { col = vec3f(flood, fresh, saturate(ft.x)) * 0.5; }
  var keepB = false;
  if (alpha < 0.3) { keepB = bared(ro, rd, tScene); }
  if (alpha <= 0.003 && !keepB) { discard; }
  var o: O;
  o.c = vec4f(col * alpha, alpha);
  let dt = min(frame.camFwd.w, 0.05) * K_motion();
  let mv = velocityFromClip(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - vel * dt, 1.0));
  ${
    low
      ? 'o.v = vec4f(mv, select(t * cosv, -max(t * cosv, 0.01), keepB), min(tScene * cosv, 30000.0));'
      : `o.v = mv;
  //
  o.d = select(frame.params.z / max(t * cosv, frame.params.z), select(sd, sd * 1.0005, keepB), alpha < 0.3);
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
  var col = vec4f(0.0); var ws = 0.0; var best = -1.0; var bv = vec4f(0.0); var any_ = false; var nb = 0;
  var cs: array<vec4f, 4>; var vs: array<vec4f, 4>;
  for (var j = 0; j < 4; j++) {
    let k = clamp(c0 + vec2i(j & 1, j >> 1), vec2i(0), n);
    cs[j] = textureLoad(lowC, k, 0); vs[j] = textureLoad(lowV, k, 0);
    if (vs[j].z < 0.0) { nb += 1; vs[j].z = select(-vs[j].z, 0.0, vs[j].w <= 0.0); }
    if (cs[j].a > 0.0) { any_ = true; }
  }
  let keepB = nb >= 2;
  if (!any_) { if (!keepB) { discard; } var ob: O; ob.c = vec4f(0.0); ob.v = vec2f(0.0); ob.d = sd * 1.0005; return ob; }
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
  if (col.a <= 0.003 && !keepB) { discard; }
  var o: O;
  o.c = col; o.v = bv.xy;
  o.d = max(select(frame.params.z / max(bv.z, frame.params.z), select(sd, sd * 1.0005, keepB), col.a < 0.3), sd);
  return o;
}`;
