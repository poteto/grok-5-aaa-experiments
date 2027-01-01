import { insert, lib } from './common.js';

const DEC = /* wgsl */ `
  let mc = floor((-gVary.xz - 7.0) / 4.0); let mf = saturate(-gVary.xz - 8.0 - mc * 4.0);
  let kind = i32(mc.x); let t = mf.x; let x = mf.y; let sd = hash22(vec2f(mc.y * 1.91, 4.4));
  let edge = saturate(gVary.y); let rec = saturate(max(gVary.w, -gVary.y) + (0.9 - si.col.a) * 2.0);`;

export function metal(m, T, K) {
  const CL = T.naveWoodClay,
    FL = T.naveWoodFlake;
  return insert(
    m,
    /* wgsl */ `
let nf = srfWorld(wp, si.n);
let kM = srfNaveWoodS(4);
if (nf.fp > 0.0 && kM > 0.0 && gVary.x < -4.0) {
  let k1 = saturate(kM); let more = srfNaveWoodD(6) + (kM - k1);
  ${DEC}
  let q = vec2f(x * 0.5, t * 0.6) + sd; let lod = log2(max(nf.fp * 3.0 * 1024.0, 1.0));
  let fl = srfLod(q, ${FL + 1}, lod); let cm = srfLod(q * 1.3, ${CL + 1}, lod); let ch = srfLod(q * 1.3, ${CL}, lod);
  let w = 0.03 + nf.fp * 15.0;
  var c = alb; var met = s.metalness; var r0 = rough;
  if (kind == 0) {
    let scour = saturate(1.0 - smoothstep(0.1, 0.55, t + (fl.g - 0.5) * 0.3) + edge * 0.4);
    let rust = srfNaveWoodCov(cm.g, saturate(smoothstep(0.3, 1.0, t) * 0.6 + rec * 0.5 + more * 0.1), w);
    c = mix(vec3f(0.16, 0.155, 0.15), vec3f(0.52, 0.52, 0.51), scour) * (0.85 + 0.3 * fl.g);
    c = mix(c, vec3f(0.13, 0.065, 0.035) * (0.7 + 0.6 * cm.b), rust);
    met = 1.0 - rust; r0 = mix(mix(0.5, 0.28, scour) + (fl.g - 0.5) * 0.15, 0.85, rust);
    let cake = srfNaveWoodCov(cm.r, saturate(srfNaveWoodBell((t - 0.5) / 0.28) * (0.75 - abs(x - 0.5) * 0.6) + more * 0.1), w);
    c = mix(c, vec3f(0.085, 0.065, 0.048) * (0.7 + 0.6 * cm.b), cake);
    met *= 1.0 - cake; r0 = mix(r0, 0.92, cake);
    n = norm_safe(mix(n, srfNaveWoodTilt(si.n, si.n, (nf.T * (ch.x - 0.5) + nf.B * (ch.y - 0.5)) * 3.0 * cake), k1));
  } else if (kind == 1) {
    let zq = nf.uv * 2.5; let z = srfAt(zq, ${FL + 1}, nf.dx * 2.5, nf.dy * 2.5);
    let z2 = srfAt(zq, ${CL + 1}, nf.dx * 2.5, nf.dy * 2.5);
    let dull = srfNaveWoodCov(z2.r, saturate(0.55 - t * 0.5 + rec * 0.4), 0.1);
    let rust = srfNaveWoodCov(z2.g, saturate(0.35 - t * 1.2 + rec * 0.3), w);
    c = vec3f(0.42, 0.43, 0.43) * (0.8 + 0.4 * z.r) * (1.0 + edge * 0.3);
    c = mix(c, vec3f(0.30, 0.30, 0.29), dull * 0.7); c = mix(c, vec3f(0.14, 0.07, 0.04), rust);
    met = 1.0 - 0.5 * dull - 0.5 * rust; r0 = mix(0.38, 0.7, max(dull, rust)) - 0.12 * smoothstep(0.9, 1.0, t);
  } else {
    let rust = srfNaveWoodCov(cm.g, 0.55 + rec * 0.3, 0.15);
    c = mix(vec3f(0.2, 0.19, 0.18), vec3f(0.11, 0.058, 0.034), rust); met = 1.0 - rust * 0.9;
    r0 = mix(0.45, 0.85, rust);
  }
  alb = mix(alb, c, k1); s.metalness = mix(s.metalness, saturate(met), k1); rough = mix(rough, r0, k1);
}`,
    lib(K),
  );
}

export function brass(m, T, K) {
  const CL = T.naveWoodClay,
    FL = T.naveWoodFlake;
  return insert(
    m,
    /* wgsl */ `
let nf = srfWorld(wp, si.n);
let base = select(si.col.rgb, vec3f(0.55, 0.4, 0.18), min(si.col.r, min(si.col.g, si.col.b)) > 0.99);
let kM = srfNaveWoodS(4);
if (nf.fp > 0.0 && kM > 0.0 && gVary.x < -4.0) {
  let k1 = saturate(kM);
  ${DEC}
  let zq = nf.uv * 5.0 + sd; let cm = srfAt(zq, ${CL + 1}, nf.dx * 5.0, nf.dy * 5.0);
  let fl = srfAt(zq, ${FL + 1}, nf.dx * 5.0, nf.dy * 5.0);
  let held = saturate(wear * 0.8 + edge * 0.6 + smoothstep(0.3, 0.9, si.n.y) * 0.2);
  let tarn = srfNaveWoodCov(cm.g, saturate(0.75 - held * 0.7 + rec * 0.6), 0.12);
  let crust = srfNaveWoodCov(cm.r, saturate(rec * 0.8 + (1.0 - t) * 0.15 - 0.1), 0.08) * tarn;
  var c = mix(base * vec3f(1.35, 1.3, 1.2), base * vec3f(0.5, 0.4, 0.32) * (0.8 + 0.4 * cm.b), tarn);
  c = mix(c, vec3f(0.12, 0.17, 0.13), crust * 0.7);
  alb = mix(alb, c, k1); s.metalness = mix(s.metalness, 1.0 - 0.25 * tarn - 0.6 * crust, k1);
  rough = mix(rough, mix(0.22, 0.5, tarn) + (fl.g - 0.5) * 0.12 + crust * 0.3, k1);
}`,
    lib(K),
  );
}
