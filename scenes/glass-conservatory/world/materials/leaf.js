import { L, FONT_PTS } from '../layout.js';
import { fx, HIT, SPRAY, LIB } from './lib.js';

export const LEAF =
  LIB +
  /* wgsl */ `
fn beads(p: vec2f, dens: f32) -> vec4f {
  let i = floor(p); let h = hash22(i); let c = i + 0.25 + h * 0.5; let id = hash12(i + 7.3);
  let r = (0.08 + 0.17 * hash12(i + 3.3)) * step(id, dens);
  let d = (p - c) / max(r, 1e-3); let l = length(d);
  return vec4f(d, select(0.0, 1.0 - smoothstep(0.8, 1.0, l), r > 0.0), l);
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let mode = i32(floor(si.extra.x + 0.005)); let dmg = clamp(fract(si.extra.x + 0.005) - 0.005, 0.0, 1.0);
  let age = si.extra.y; let rnd = fract(si.extra.z + si.iparams.y * 0.618); let tr = si.extra.w;
  let q = vec2f(si.uv.x * 2.0 - 1.0, clamp(si.uv.y, 0.0, 1.0)); let a = abs(q.x);
  let sx = select(-1.0, 1.0, q.x >= 0.0);
  let hero = M.q[3].w > 1.5 && si.iparams.z > 0.3 && mode == 1;
  let dux = dpdx(si.uv); let duy = dpdy(si.uv);
  let fw = max(fwidth(q.x), fwidth(q.y));
  let o = vec2f(rnd * 7.1, rnd * 3.3);
  let asp = select(vec2f(0.5, 1.0), vec2f(0.3, 1.0), mode == 0 || mode == 2);
  let A = D(select(q * asp * 0.4, si.uv * 0.35, mode == 5) + o); let B = D(q * asp * 1.6 + o);
  if (mode == 5) {
    let st = DL(si.uv * vec2f(1.2, 0.2) + o).r; let fine = DL(si.uv * 6.0).g;
    let seam = smoothstep(0.3, 0.315, abs(fract(si.uv.x / 0.64) - 0.5) * 0.64);
    let k = (0.7 + 0.5 * A.r) * (0.85 + 0.3 * st) * (0.92 + 0.16 * fine) * (1.0 - 0.25 * seam);
    s.albedo = si.col.rgb * k; s.transmission = si.col.rgb * vec3f(1.1, 1.0, 0.8) * tr * k; s.roughness = 0.9;
    s.specular = 0.2; s.transFwd = 0.15; s.sheen = 0.3;
    return s;
  }
  let petal = mode == 4; let under = !si.front;
  let mw = mix(0.04, 0.008, q.y) * select(1.0, 0.8, hero);
  let mid = (1.0 - smoothstep(mw * 0.5, mw * 1.3 + fw, a)) * select(1.0, 0.0, petal || mode == 3) / (1.0 + fw * 8.0);
  var lat = 0.0; var thick = 0.5; var gq = vec2f(0.0);
  if (mode == 1) {
    let ph = q.y * 9.0 - a * 2.2 - a * a * 0.8 + fract(si.extra.z) * 5.0;
    let V = textureSampleGrad(matTex1, anisoSamp, vec2f(clamp(a, 0.004, 0.996), ph * 0.25),
      vec2f(dux.x * 2.0 * sx, (dux.y * 9.0 - (2.2 + 1.6 * a) * dux.x * 2.0 * sx) * 0.25), vec2f(duy.x * 2.0 * sx, (duy.y * 9.0 - (2.2 + 1.6 * a) * duy.x * 2.0 * sx) * 0.25));
    let g = (V.xy - 0.5) * 2.0;
    gq = vec2f(sx * (g.x - g.y * (2.2 + 1.6 * a) / 9.0 * 1.3), g.y * 1.2) * select(0.42, 0.55, hero);
    lat = V.z; thick = V.w;
  } else if (mode == 0) {
    let f = a * 9.0 + (A.r - 0.5) * 0.8; let w = fwidth(f); let fade = saturate(1.2 - w * 2.5);
    let d = abs(fract(f) - 0.5);
    lat = (1.0 - smoothstep(0.05, 0.2, d)) * 0.45 * fade;
    gq.x = sx * (fract(f) - 0.5) * 0.3 * fade; thick = 0.5 + (fract(f) - 0.5) * 0.4 * fade;
  } else if (mode == 2) {
    let f = q.y * 90.0 - a * 5.0 - a * a * 3.0; let w = fwidth(f); let fade = saturate(1.2 - w * 2.5);
    let f2 = f / 9.0; let fade2 = saturate(1.2 - w * 0.3);
    lat = (1.0 - smoothstep(0.1, 0.3, abs(fract(f) - 0.5))) * 0.5 * fade + (1.0 - smoothstep(0.03, 0.1, abs(fract(f2) - 0.5))) * 0.4 * fade2;
    gq = vec2f(sx * -0.3, 1.0) * (sin(f2 * TAU) * 0.18 * fade2 + sin(f * TAU) * 0.12 * fade);
    thick = 0.3 + 0.4 * DL(vec2f(a * 0.2, f / 400.0) + o).g;
  } else if (mode == 4) {
    let f = a * 10.0 - q.y; lat = (1.0 - abs(fract(f) - 0.5) * 2.0) * 0.25 / (1.0 + fw * 40.0);
  }
  gq.x += sx * sin(saturate(a / (mw * 2.0)) * PI) * select(0.3, 0.0, petal || mode == 3) / (1.0 + fw * 20.0);
  let vein = saturate(max(mid, lat));
  let major = saturate(max(mid, smoothstep(0.45, 0.9, lat)));

  var alb = si.col.rgb;
  let cab = (fract(rnd * 13.7) - 0.5) * 0.7;
  if (!petal) {
    alb *= 1.0 + cab * vec3f(0.9, 0.85, 0.35);
    alb *= vec3f(0.9, 0.9, 1.15) * (0.76 + 0.48 * A.r) * (0.86 + 0.28 * B.g) * (1.2 - 0.4 * thick);
    alb = mix(alb, alb * vec3f(1.25, 1.1, 0.7), smoothstep(0.5, 1.0, a * 0.6 + q.y * 0.5 + (A.g - 0.5) * 0.5) * (0.1 + 0.6 * age * age));
    alb *= mix(vec3f(1.0), vec3f(1.25, 1.1, 0.8), age * age * (0.4 + A.r));
  } else { alb *= 0.9 + 0.2 * A.r; }
  let edgeD = max(q.y * q.y * q.y, a * a * a * 0.9);
  let nz = edgeD * (0.4 + dmg * 1.3) + (A.r - 0.5) * 0.8 + (B.r - 0.5) * 0.4 - (1.0 - dmg) * 0.6;
  let full = dmg > 0.95; let on = step(0.02, dmg);
  let dead = select(smoothstep(0.62, 0.68, nz), 1.0, full) * on;
  let halo = smoothstep(0.42, 0.64, nz) * on * (1.0 - dead);
  let afloat = full && si.wp.y < ${fx(L.water + 0.04)};
  let litter = (M.q[3].w > 1.1 && M.q[3].w < 1.5) || afloat;
  alb = mix(alb, select(vec3f(0.15, 0.125, 0.028), vec3f(0.08, 0.065, 0.02), litter), halo * 0.6);
  let spots = smoothstep(0.84, 0.93, B.b + (B.g - 0.5) * 0.2) * smoothstep(0.45, 0.6, A.g) * saturate(0.25 + age + dmg) * step(0.55, fract(rnd * 7.7) + select(0.0, 1.0, hero)) * select(0.0, 1.0, !petal && !full);

  var T = alb * vec3f(1.8, 1.62, 0.62);
  if (petal) { T = alb * 1.1; }
  else {
    let m = (0.8 + 0.4 * fract(rnd * 3.9)) * (0.75 + 0.5 * thick) * (0.85 + 0.3 * (1.0 - A.r)) + major * 0.7 + (vein - major) * 0.25 + spots * 1.5;
    T = min(pow(max(T, vec3f(0.002)), vec3f(m)), T * 1.6 + 0.01);
    T.r = min(T.r, T.g * 1.05);
    T *= tr * (1.12 - 0.25 * (1.0 - a) ) ;
  }
  if (petal) { T *= tr; }
  if (under && !petal) { alb = mix(alb, alb * 1.2 + vec3f(0.008, 0.011, 0.008), 0.8); }
  if (!petal) {
    alb = mix(alb, mix(alb * 1.3, vec3f(0.10, 0.12, 0.05), 0.3), saturate(major * 0.9 + vein * 0.5) * 0.85);
  }
  let brown = select(select(vec3f(0.11, 0.066, 0.034), vec3f(0.06, 0.04, 0.024), litter), si.col.rgb, (full || litter) && si.col.r > si.col.g) * (0.55 + 0.9 * B.r);
  alb = mix(alb, brown * 0.8, spots * 0.7);
  alb = mix(alb, mix(brown, vec3f(luma(brown)) * vec3f(1.25, 1.0, 0.75), 0.5) * 0.8 * (0.8 + 0.5 * thick), dead);
  T = mix(T, vec3f(0.05, 0.03, 0.014) * tr * (0.6 + 0.8 * B.r), dead);
  if (M.q[3].w > 1.5 && mode == 0) {
    let sn = DL(vec2f(si.uv.x * 9.0, si.uv.y * 1.2)); let sn2 = DL(vec2f(si.uv.x * 4.0, si.uv.y * 6.0) + 0.3);
    alb = vec3f(0.042, 0.062, 0.02) * (0.6 + 0.8 * sn.r) * mix(0.55, 1.0, smoothstep(0.2, 0.36, si.uv.y));
    alb = mix(alb, vec3f(0.05, 0.03, 0.02), smoothstep(0.55, 0.7, sn2.r) * 0.6);
    T = alb * vec3f(0.4, 0.45, 0.15); gq = vec2f((sn.g - 0.5) * 0.5, 0.0);
  }
  s.transmission = max(T, vec3f(1e-4));
  s.transFwd = mix(0.15, 0.3, tr);
  var rough = mix(0.33, 0.48, smoothstep(0.3, 0.9, tr)) + (B.r - 0.5) * 0.2 + (A.r - 0.5) * 0.1 + age * 0.08 + (fract(rnd * 5.1) - 0.5) * 0.1 + major * 0.12;
  if (under) { rough = 0.66; gq = -gq; }
  if (petal) { rough = 0.55; s.sheen = 0.5; }
  let near = 1.0 / (1.0 + fw * 25.0);
  gq += (B.rg - 0.5) * 0.18 * near;
  if (mode == 3) { rough = max(rough, 0.5); gq *= 0.3; }
  if (!petal && mode != 3) {
    let br = select(0.6, 1.0, mode == 1);
    gq += vec2f(sin(q.y * 5.0 + rnd * 40.0 + q.x * 2.0), sin(q.x * 4.0 + rnd * 17.0 + q.y * 3.0)) * 0.1 * br;
    gq.y += sin(q.y * (9.0 + 8.0 * rnd) + rnd * 30.0 + sx * 2.0 + A.r * 4.0) * smoothstep(0.45, 1.0, a) * 0.16 * br / (1.0 + fw * 30.0);
    gq.y += (fract(rnd * 9.1) - 0.5) * (q.y - 0.4) * 0.3 * br;
  }
  rough = mix(max(rough, 0.5), rough, near);
  rough = mix(rough, 0.85, dead);
  var wet = si.iparams.z; var coat = 0.0; var coatR = 0.06;
  if (wet > 0.0 && !under) {
    rough = mix(rough, select(0.36, 0.24, hero), wet * 0.8);
    let fill = clamp(si.iparams.w, 0.0, 1.0);
    let bp = vec2f(q.x * 0.2, q.y * 0.58) ;
    let ctr = vec2f(q.x * 1.1, (q.y - 0.62) * select(1.7, 1.1, q.y > 0.62));
    let pd = length(ctr) + (B.r - 0.5) * 0.12 + major * 0.03 - 0.06 * exp(-q.x * q.x * 60.0);
    let R0 = 0.12 + fill * 0.42;
    let pool = smoothstep(R0, R0 - 0.025, pd) * smoothstep(0.08, 0.3, fill) * select(0.0, 1.0, hero);
    let men = smoothstep(R0 - 0.1, R0, pd) * pool;
    let rip = (D(bp * 9.0 + vec2f(0.0, -si.time * 0.5)).rg - 0.5) * 0.12;
    if (pool > 0.0) { gq = mix(gq, normalize(ctr + 1e-4) * -men * 0.45 + rip, pool); }
    let b1 = beads(bp * 70.0, 0.35 * wet * select(0.3, 1.0, hero));
    let b2 = beads(bp * 150.0 + 3.0, 0.4 * wet * select(0.3, 1.0, hero));
    let bk = max(b1.z, b2.z) * near * (1.0 - pool) * select(1.0, 0.0, !hero && fw > 0.02);
    let bn = select(b2.xy, b1.xy, b1.z > 0.0);
    gq = mix(gq, -bn * 0.8, bk);
    alb = mix(alb, alb * 0.78, max(pool, bk * 0.5));
    coat = max(pool, bk); coatR = 0.04;
    rough = mix(rough, 0.05, coat);
    if (hero) { coat = max(coat, 0.35 * smoothstep(0.9, 0.3, a)); coatR = mix(0.14, 0.04, max(pool, bk)); }
  }
  s.albedo = alb; s.roughness = rough; s.clearcoat = coat; s.clearcoatRough = coatR;
  s.specular = 0.46;
  if (litter) { s.roughness = 0.7; s.clearcoat = 0.0; s.specular = 0.12; gq *= 0.8;
    let rot = smoothstep(0.35, 0.65, A.g * 0.6 + B.r * 0.4 + fract(rnd * 4.3) * 0.2);
    s.albedo = mix(s.albedo, vec3f(luma(s.albedo)) * vec3f(1.1, 1.05, 0.6), 0.5) * mix(0.3, 0.6, smoothstep(1.0, 0.4, a + (B.g - 0.5) * 0.6)) * mix(0.85, 1.05, rot) * mix(0.75, 1.1, fract(rnd * 8.8));
  }
  if (mode == 3 && !litter && M.q[3].w < 0.5 && si.wp.y < ${fx(L.water + 0.06)}) {
    let pp = vec2f(si.uv.y * 2.0 - 1.0, si.uv.x * 2.0 - 1.0); let pr = length(pp); let pa = atan2(pp.y, pp.x);
    let Pn = D(pp * 0.5 + o); let Pf = D(pp * 2.0 + o);
    let vv = abs(fract(pa * 2.2 + rnd * 3.0 + (Pn.r - 0.5) * 0.6) - 0.5);
    let veinP = (1.0 - smoothstep(0.02, 0.1, vv)) * smoothstep(0.1, 0.3, pr) * (1.0 - smoothstep(0.5, 0.9, pr));
    var pc = si.col.rgb * vec3f(0.62, 0.78, 0.62) * (0.75 + 0.5 * Pn.g) * (0.92 + 0.16 * Pf.r);
    pc = mix(pc, pc * vec3f(1.25, 1.2, 1.0), veinP * 0.6);
    pc *= mix(1.0, 0.6, smoothstep(0.8, 1.0, pr + (Pn.r - 0.5) * 0.15));
    s.albedo = pc; s.roughness = 0.42 + (Pn.r - 0.5) * 0.15; s.specular = -1.0;
    s.transmission = vec3f(0.004, 0.006, 0.001);
    gq = (Pn.rg - 0.5) * 0.35 + (Pf.gr - 0.5) * 0.03;
  }
  s.ao = si.col.a * 0.93 * 0.0 + 0.7905 * (1.0 - major * 0.15 * (1.0 - select(0.0, 1.0, under)));
  s.n = relief(si.n, si.wp, si.uv, gq);
  return s;
}`;
