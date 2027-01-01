import { STAGE } from '../../../../gen/arch-wing-plan.js';
import { insert, lib, f } from './common.js';

export function timber(m, T, K) {
  const G = T.naveWoodGrain,
    BM = T.naveWoodBench,
    CL = T.naveWoodClay,
    FL = T.naveWoodFlake;
  const tagged = m?.wgsl?.includes('var<private> srfWoodK');
  const help =
    lib(K) +
    /* wgsl */ `
var<private> srfNaveWoodAux: vec3f;
fn srfNaveWoodBenchAt(p: vec2f, l: i32, lod: f32) -> vec4f {
  let q = vec2f((p.x - ${f(STAGE.x0 - 0.1)}) / 1.0, (p.y - ${f(STAGE.z0 - 0.1)}) / 2.9);
  let h = clamp(floor(q.y), 0.0, 1.0);
  let t = vec2f((h + clamp(q.x, 0.01, 0.99)) * 0.5, clamp(q.y - h, 0.004, 0.996));
  return srfLod(t, l, min(lod, 5.0));
}
`;
  const body = /* wgsl */ `
srfNaveWoodAux = vec3f(0.0);
let nf = bsFrame(si);
let kT = srfNaveWoodS(1);
if (nf.fp > 0.0 && kT > 0.0) {
  let k1 = saturate(kT); let more = srfNaveWoodD(6) + (kT - k1);
  let rel = max(srfNaveWoodS(5), 0.0);
  let fp = nf.fp; let far = smoothstep(0.006, 0.02, fp);
  let B4 = ${tagged ? 'srfWoodB' : 'vec4f(0.0, 0.0, 1.0, 1.0)'}; let kind = ${tagged ? 'srfWoodK' : '0'};
  let sd = hash33(vec3f(rnd * 97.1, B4.z * 31.0, B4.w * 7.0));
  var gq: vec2f; var gdx = nf.dx * srfNaveWoodGS; var gdy = nf.dy * srfNaveWoodGS;
  var de = 1.0; var dn = 1.0; var along = nf.uv.y; var across = nf.uv.x; var wid = 0.2;
  let strip = floor(sd.x * 3.99);
  if (kind == 1 || kind == 3) {
    let sc = min(1.0, 0.22 / max(B4.z, 0.01));
    let a0 = (0.24 - B4.z * sc) * sd.y;
    let flip = select(1.0, -1.0, sd.z > 0.5);
    let a = select(B4.x, B4.z - B4.x, flip < 0.0) * sc + a0;
    gq = srfNaveWoodStrip(a, B4.y * flip + sd.z * 3.0, strip);
    gdx *= sc; gdy *= sc;
    de = min(B4.x, B4.z - B4.x); dn = min(B4.y, B4.w - B4.y); along = B4.y; across = B4.x; wid = B4.z;
    if (kind == 3) { de = 0.0; }
  } else if (kind == 2) {
    let d = B4.xy - vec2f(sd.x * B4.z, -0.05 - sd.y * 0.1);
    gq = srfNaveWoodStrip(0.02 + fract(length(d) / 0.2) * 0.2, atan2(d.x, d.y) * 0.3 + sd.z, 3.0);
    dn = 0.0;
  } else {
    gq = (nf.uv + sd.xy * 2.0) * srfNaveWoodGS;
  }
  let nv = dot(si.v, si.n);
  let pk = (1.0 - smoothstep(0.002, 0.006, fp)) * saturate(rel);
  if (pk > 0.0 && nv > 0.1) {
    let lod = log2(max(fp * 1.04 * 1024.0, 1.0));
    let full = -vec2f(dot(si.v, nf.T), dot(si.v, nf.B)) / max(nv, 0.3) * 0.004 * pk * srfNaveWoodGS;
    var z = 0.0; var h = 1.0 - srfLod(gq - full * 0.5, ${G}, lod).z;
    for (var i = 0; i < 8; i++) {
      if (z >= h) { break; }
      z += 0.125; h = 1.0 - srfLod(gq + full * (z - 0.5), ${G}, lod).z;
    }
    gq += full * (z - 0.5);
  }
  let gh = srfNaveWoodG(gq, ${G}, gdx, gdy); let gm = srfNaveWoodG(gq, ${G + 1}, gdx, gdy);
  let tone = gm.r - 0.5; let warm = gm.g; let dmg = gm.b;
  let groove = saturate((0.55 - gh.z) * 3.0);

  let up = smoothstep(0.5, 0.9, si.n.y);
  let inStage = step(${f(STAGE.x0 - 0.12)}, wp.x) * step(wp.x, ${f(STAGE.x1 + 0.1)}) * step(${f(STAGE.z0 - 0.1)}, wp.z) * step(wp.z, ${f(STAGE.z1 + 0.1)});
  let bw = srfNaveWoodBarrow(wp);
  let nz = srfNaveWoodN(vec2f(across * 6.0 + along * 0.3, along * 0.5) + sd.xy * 4.0 + wp.xz * 0.2);
  let zone = srfNaveWoodN(wp.xz * 0.45 + vec2f(wp.y * 0.3, 0.0));

  let bh = hash33(vec3f(floor(rnd * 400.0 + 0.5), 3.3, 5.5));
  let stretch = srfNaveWoodN(vec2f(bh.x * 7.0 + across * 4.0, along * 0.12 + bh.y * 5.0));
  let fresh = step(0.86, bh.z) * select(0.0, 1.0, kind == 1 || kind == 3);
  let expo = saturate(0.6 + 0.25 * si.n.y + (bh.x - 0.5) * 1.4 + stretch.x * 0.8 + zone.x * 0.5 - fresh * 0.8);
  let L0 = luma(si.col.rgb);
  let old = alb; let Lo = luma(old);
  let Lb = mix(L0 * 1.25, Lo, 0.4) * (0.7 + 0.9 * bh.y) * (1.0 + stretch.y * 0.7);
  let silver = vec3f(1.03, 1.0, 0.96); let tan = vec3f(1.38, 0.95, 0.62);
  let own = si.col.rgb / max(L0, 1e-3);
  let oldh = old / max(Lo, 1e-3);
  let silv = smoothstep(0.2, 0.8, expo + (0.5 - warm) * 0.6);
  let hue = mix(mix(mix(own, oldh, 0.5), tan, 0.45 + 0.4 * fresh), silver, silv * 0.92);
  var c = Lb * mix(0.9, 1.4, silv) * (1.0 + 0.25 * fresh) * hue * max(1.0 + tone * 1.5 * (1.0 + more * 0.4), 0.3);
  c *= 1.0 - 0.35 * dmg;

  var chk = 0.0;
  if (kind == 1 && B4.w > 0.3) {
    let side = step(B4.w * 0.5, along);
    for (var i = 0; i < 3; i++) {
      let ch = hash33(vec3f(f32(i) + side * 7.0, rnd * 53.0, B4.w * 3.0));
      if (ch.x < 0.55) {
        let len = (0.08 + 0.4 * ch.y * ch.y) * min(1.0, B4.w);
        let s01 = dn / len;
        if (s01 < 1.0) {
          let cx = (0.15 + 0.7 * ch.z) * wid + nz.y * 0.012;
          let cw = (0.0015 + 0.003 * ch.y) * (1.0 - s01); let cf = max(cw, fp * 0.6);
          chk = max(chk, (1.0 - smoothstep(cf * 0.4, cf * 1.2, abs(across - cx))) * saturate(cw / cf * 1.6));
        }
      }
    }
  }
  var nail = 0.0; var halo = 0.0;
  if (kind == 1 && wid > 0.05 && B4.w > 0.4) {
    let onSlat = inStage > 0.5 && wp.y > 0.84 && wp.y < 0.86 && B4.w > 2.0;
    let pitch = ${f((STAGE.z1 - STAGE.z0 - 0.4) / (Math.max(3, Math.round((STAGE.z1 - STAGE.z0) / 1.35) + 1) - 1))}; let coord = wp.z - ${f(STAGE.z0 + 0.2)};
    let ci = select(step(B4.w * 0.5, along), round(coord / pitch), onSlat);
    let dz = select(dn - 0.035, coord - ci * pitch, onSlat);
    for (var i = 0; i < 2; i++) {
      let nh = hash33(vec3f(ci, f32(i), rnd * 31.0));
      let nx = wid * (0.28 + 0.44 * f32(i)) + (nh.x - 0.5) * 0.01;
      let q2 = vec2f(across - nx, dz + (nh.y - 0.5) * 0.012);
      let rr = length(q2); let nr = max(0.0045, fp * 0.7);
      nail = max(nail, (1.0 - smoothstep(nr * 0.7, nr * 1.2, rr)) * saturate(0.006 / nr));
      halo = max(halo, exp(-length(q2 * vec2f(1.6, 0.6)) / (0.012 + 0.02 * nh.z)) * (0.4 + 0.6 * nh.z));
      if (nh.z > 0.55) {
        let sl = abs(q2.y) / (0.05 + 0.2 * nh.x); let cw = 0.0016 * saturate(1.0 - sl); let cf = max(cw, fp * 0.6);
        chk = max(chk, (1.0 - smoothstep(cf * 0.4, cf * 1.2, abs(q2.x))) * saturate(cw / cf * 1.6));
      }
    }
  }
  c *= 1.0 - 0.75 * chk;
  c = mix(c, c * vec3f(0.62, 0.45, 0.33), halo * 0.8);
  c = mix(c, vec3f(0.03, 0.025, 0.022), nail);

  let ew = 0.012 + fp;
  var rub = (1.0 - smoothstep(0.0, ew * 1.5, de + nz.z * 0.02)) * smoothstep(-0.15, 0.15, nz.w) * 0.8;
  rub = max(rub, saturate(wear - 0.5) * 0.8 * up);
  let role = select(0u, (u32(round(gVary.w)) >> 6u) & 3u, gVary.x < -3.0);
  if (role == 1u || role == 2u) {
    let bz = wp.z + 0.1; let sit = max(srfNaveWoodBell((bz - 0.2) / 0.22), 0.6 * srfNaveWoodBell((bz + 0.25) / 0.2));
    let reach = select(smoothstep(0.6, 0.8, wp.y) * 0.8, 0.5 + 0.5 * smoothstep(3.9, 3.5, wp.x), role == 1u);
    rub = max(rub, smoothstep(0.25, 0.8, sit * reach + nz.z * 0.5 - tone * 0.8) * smoothstep(0.3, 0.8, gVary.y) * 0.8);
  }
  var damp = 0.0; var soil = 0.0;
  let footH = 0.25 + 0.2 * sd.x + zone.y * 0.4;
  damp = (1.0 - smoothstep(footH * 0.4, footH * 1.2, wp.y + tone * 0.15 + nz.x * 0.1)) * (1.0 - up * 0.5);
  damp = max(damp, (1.0 - smoothstep(0.02, 0.14, dn + tone * 0.1)) * 0.6);
  if (kind == 2) { damp = max(damp, 0.6); }
  if (inStage > 0.5 && wp.y > 0.7) {
    let bm = srfNaveWoodBenchAt(wp.xz, ${BM + 1}, log2(max(fp * 400.0, 1.0)));
    let topk = smoothstep(0.83, 0.845, wp.y);
    let onTop = up * topk;
    let dq = vec2f((wp.z + wp.x) * 2.0, wp.y * 0.3);
    let drip = srfLod(dq, ${FL + 1}, log2(max(fp * 2048.0, 1.0))).g - 0.5;
    let src = srfNaveWoodBenchAt(wp.xz + vec2f(0.12, 0.0), ${BM + 1}, 4.5).r;
    let run = (1.0 - up) * (1.0 - smoothstep(0.0, 0.16, 0.85 - wp.y + drip * 0.12)) * step(wp.y, 0.86);
    damp = max(damp, max(smoothstep(0.3, 0.85, bm.r + tone * 0.5) * onTop, smoothstep(0.1, 0.7, src + drip * 0.5) * run * 0.8));
    soil = saturate((bm.g * 1.3 + groove * 0.35 - 0.1) * 1.5) * onTop * step(0.03, bm.g);
    let frontE = (1.0 - smoothstep(0.0, 0.05, wp.x - ${f(STAGE.x0)})) * smoothstep(0.8, 0.85, wp.y);
    rub = max(rub, max(bm.b * onTop, frontE * (0.5 + 0.5 * bm.b)) * saturate(0.8 + tone * 1.5));
  }
  if (srfNaveWoodInBarrow(bw)) {
    rub = max(rub, 0.6 * up); soil = max(soil, (1.0 - smoothstep(0.4, 0.5, bw.y)) * 0.6 * up);
  }
  rub = saturate(rub) * (1.0 - damp);
  c = mix(c, Lb * mix(tan, silver, 0.2) * 1.3 * (1.0 + tone * 0.7), rub * 0.7);
  damp = saturate(damp * (1.0 + more * 0.4));
  c *= mix(vec3f(1.0), vec3f(0.45, 0.43, 0.41), damp);
  let sm = srfAt(wp.xz * 3.0, ${CL + 1}, nf.dx * 3.0, nf.dy * 3.0);
  soil = saturate(soil * (1.0 + more * 0.5));
  c = mix(c, vec3f(0.055, 0.042, 0.032) * (1.0 + (sm.b - 0.5) * 2.0), soil * 0.9);
  alb = mix(old, max(c, vec3f(0.0)), k1);

  let rk = rel * (1.0 - 0.7 * rub) * (1.0 - 0.5 * soil) * select(1.0, 0.5, kind == 2);
  let sg = (gh.xy - 0.5) * 2.0 * 1.3 * rk;
  n = norm_safe(mix(n, srfNaveWoodTilt(si.n, si.n, nf.T * sg.x + nf.B * sg.y), k1));
  rough = mix(rough, clamp(0.82 + groove * 0.1 - rub * 0.35 + soil * 0.1, 0.4, 1.0), k1);
  let cav = clamp((gh.w - 0.52) * 1.6, -0.5, 0.3) * rk;
  ao = mix(ao, saturate(0.95 + cav - 0.4 * chk), k1);
  wet = mix(wet, max(wet * 0.6, damp * 0.35), k1);
  var sh = 0.0;
  let Ls = F.sunDir.xyz; let nl = dot(si.n, Ls);
  if (nl > 0.03 && rk > 0.0 && far < 1.0) {
    let l2 = vec2f(dot(Ls, nf.T), dot(Ls, nf.B)) * srfNaveWoodGS; let lod = log2(max(fp * 1066.0, 1.0));
    for (var i = 1; i <= 4; i++) {
      let rise = f32(i) * 0.15; let hs = srfLod(gq + l2 * rise * 0.005 / max(nl, 0.2), ${G}, lod).z;
      sh = max(sh, saturate((hs - gh.z - rise) * 5.0));
    }
  }
  srfNaveWoodAux = vec3f(max(sh * 0.8, chk * 0.6) * (1.0 - far), cav * 0.6, cav * 0.8 - soil * 0.5) * k1;
}`;
  const post = `if (any(srfNaveWoodAux != vec3f(0.0))) { srfAdd(&s, srfNaveWoodAux.x, srfNaveWoodAux.y, srfNaveWoodAux.z);
    if (s.model.w < 0.5) { s.model = vec4f(s.model.xy, -0.5 * saturate(srfNaveWoodK()), 6.0); } }`;
  return insert(m, body, help, post);
}
