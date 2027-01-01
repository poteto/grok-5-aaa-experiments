//
//
//
//
export const FOG_COMMON_WGSL = /*wgsl*/ `
// ---------- participating medium
fn fgAirVis(o: vec3f, d: vec3f, t: f32, n: i32, jit: f32) -> f32 {
  let tf = min(t, 8000.0); var v = 0.0; var ws = 0.0; var prev = 1.0; var a = 0.0;
  for (var i = 0; i < 6; i++) {
    if (i >= n) { break; }
    let u = f32(i + 1) / f32(n); let b = tf * u * (0.4 + 0.6 * u);
    let tr = exp(-mdAirOD(o, d, b)); let wt = prev - tr; let s = mix(a, b, jit); let p = o + d * s;
    var sv: f32; if (max(abs(p.x), abs(p.z)) < 600.0) { sv = sunVisVolume(p); } else { sv = terrainSunVis(p); }
    v += sv * wt; ws += wt; prev = tr; a = b;
  }
  return select(1.0, v / max(ws, 1e-9), ws > 1e-7);
}
fn fgVeilVis(o: vec3f, d: vec3f, r: vec2f, n: i32, jit: f32) -> f32 {
  var v = 0.0; let len = r.y - r.x;
  for (var i = 0; i < 12; i++) {
    if (i >= n) { break; }
    let s = r.x + len * (f32(i) + jit) / f32(n); let p = o + d * s; let w = mdWisp(p, s);
    if (w > 0.002) { let sv = sunVisVolume(p); if (sv > 0.0) { v += w * sv * sunAtt(p); } } // attenuation by mist
  }
  return v / f32(n) * len;
}
// Camera rays that end inside the mist-free disc around the camera skip the mist table. Same result; no table built.
fn fgMisty(o: vec3f, d: vec3f, t: f32) -> bool { return !(t * length(d.xz) < tLit.sb.w - distance(o.xz, frame.camPos.xz)); }
// Stretch of a camera ray that can hold mist, from the per-sector reach around the camera (mistreach.js).
fn fgReach(o: vec3f, d: vec3f) -> vec2f {
  let c = tLit.mc[0]; let hl = length(d.xz);
  if (c.w < 0.5 || hl < 0.02 || distance(o.xz, c.xy) > c.z) { return vec2f(0.0, 1e9); }
  let s = min(u32(max(atan2(d.z, d.x) + 3.14159265, 0.0) * 5.092958), 31u);
  return vec2f(tLit.mc[1u + (s >> 2u)][s & 3u], tLit.mc[9u + (s >> 2u)][s & 3u]) / hl;
}
// odTable over the segments that touch [w.x, w.y]. Entries before k0 are left unset; c[MIST_SEG] holds the total.
fn fgFirst(r: vec2f, w: vec2f) -> i32 {
  let u = saturate((w.x - r.x) / max(r.y - r.x, 1e-3));
  return clamp(i32(floor((sqrt(0.09 + 2.8 * u) - 0.3) / 1.4 * f32(MIST_SEG - 2))) - 1, 0, MIST_SEG - 2);
}
fn fgTable(o: vec3f, d: vec3f, t: f32, r: vec2f, k0: i32, w: vec2f) -> ODT {
  var T: ODT; var a = mistKnot(r, k0, MIST_SEG - 2); var acc = 0.0; var k = k0 + 1;
  T.t[k] = a; T.c[k] = 0.0;
  for (var i = 0; i < MIST_SEG; i++) {
    if (k >= MIST_SEG - 1 || a >= w.y) { break; }
    let b = mistKnot(r, k, MIST_SEG - 2);
    if (acc < 6.0 && b > w.x) { acc += mistSegOD(o, d, a, b); }
    k++; T.t[k] = b; T.c[k] = acc; a = b;
  }
  if (acc > 1e-3) { for (var i = 0; i < MIST_SEG; i++) { if (k >= MIST_SEG - 1) { break; } let b = mistKnot(r, k, MIST_SEG - 2); k++; T.t[k] = b; T.c[k] = acc; } }
  T.t[MIST_SEG] = t; T.c[MIST_SEG] = acc;
  return T;
}
fn fogInt(o: vec3f, d: vec3f, t: f32, steps: i32, jit: f32) -> vec4f {
  if (x_air_on()) { return x_air_fog(o, d, t, steps, jit); }
  if (frame.tm.z < 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let cs = dot(d, frame.sunDir.xyz); let fine = steps > 6;
  var v = 1.0;
  if (t > 150.0 && (!mdFar(t) || d.y < 0.45)) { v = fgAirVis(o, d, t, select(select(2, 4, fine), 6, steps > 16), jit); }
  var w = 0.0; let vr = mdVeilR(o, d, t);
  if (vr.y - vr.x > 2.0) { w = fgVeilVis(o, d, vr, select(select(2, clamp(i32((vr.y - vr.x) / 60.0), 5, 10), fine), 12, steps > 16), jit); }
  let A = mdAir(o, d, t, frame.sunE.rgb, cs, v, w);
  var L = A.L * A.vt + A.V; var T = A.T.g * A.vt; var sw = 0.0;
  if (!fgMisty(o, d, t)) { return vec4f(L, T); }
  let mw = fgReach(o, d); let mr = mistRange(o, d, t);
  if (mw.x >= min(t, mw.y) || mr.y <= mr.x || mw.x >= mr.y || mw.y <= mr.x) { return vec4f(L, T); }
  let k0 = fgFirst(mr, mw);
  var tab = fgTable(o, d, t, mr, k0, mw); let od = tab.c[MIST_SEG];
  if (od > 1e-3) {
    let tm = exp(-od); let Am = 1.0 - tm; let ph = phaseF(cs); var M = vec3f(0.0);
    let ns = min(select(steps, min(steps, max(3, i32(Am * 40.0) + 2)), steps <= 16), 24); var k = k0 + 2;
    var amb = vec3f(0.0); var ambS = -1e9;
    for (var i = 0; i < 24; i++) {
      if (i >= ns) { break; }
      let tau = -log(max(1.0 - (f32(i) + jit) / f32(ns) * Am, 1e-6));
      for (var q = 0; q < 32; q++) { if (k >= MIST_SEG || tab.c[k] >= tau) { break; } k++; }
      let s = mdInside(o, d, tab.t[k - 1], tab.t[k], saturate((tau - tab.c[k - 1]) / max(tab.c[k] - tab.c[k - 1], 1e-8)));
      let p = o + d * s;
      var sv = sunVisVolume(p); if (sv > 0.001) { sv *= sunAtt(p); }
      if (s - ambS > 120.0 + s * 0.3) { amb = ambientAvg(p); ambS = s; }
      M += mdMedL(frame.sunE.rgb, sv, ph, amb); sw += s;
    }
    L = mdMix(A, o, d, t, M / f32(ns) * Am, tm, sw / f32(ns)); T *= tm;
  }
  return vec4f(L, T);
}
fn fgTr(F: vec4f, o: vec3f, d: vec3f, t: f32) -> vec3f {
  if (x_air_on()) { return x_air_tr(F, o, d, t); }
  if (frame.tm.z < 0.5 || mdFar(t) || F.a >= 0.9999) { return vec3f(F.a); }
  return F.a * mdTrK(mdAirOD(o, d, t));
}
// full-resolution application of a (possibly upsampled) fogInt result
fn fogApply(c: vec3f, F: vec4f, o: vec3f, d: vec3f, t: f32) -> vec3f { return x_ca_apply(c * fgTr(F, o, d, t) + F.rgb, F, o, d, t); }
// The air the engine draws over an opaque surface, for callers that need to know it.
// L in-scattered light, T transmittance, S source colour, od optical depth (green). Drawn = c * T + L.
struct VAir { S: vec3f, T: vec3f, L: vec3f, od: f32 };
fn vAir(o: vec3f, d: vec3f, t: f32) -> VAir {
  let F = fogInt(o, d, t, 2, 0.5); let T = fgTr(F, o, d, t);
  return VAir(F.rgb / max(1.0 - T, vec3f(0.02)), T, F.rgb, -log(max(T.g, 1e-4)));
}
fn applyFog(c: vec3f, p: vec3f) -> vec3f { let dv = p - frame.camPos.xyz; let t = length(dv); let d = dv / max(t, 1e-4); return fogApply(c, fogInt(frame.camPos.xyz, d, t, 4, 0.5), frame.camPos.xyz, d, t); }
`;
