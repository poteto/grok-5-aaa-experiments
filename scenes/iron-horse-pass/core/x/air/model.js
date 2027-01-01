//
//
//
//
//
import { NU, NK, NB, DECL } from './params.js';
import { DEPTH_WGSL } from './depth.js';
import { SHELF_MIST } from './shelfmist.js';
import { ASCENT_AIR } from './ascentair.js';
import { CHASM_AIR } from './chasm-air.js';
import * as V from '../../../world/geo/vast.js';
import { trackPos } from '../../../layout.js';
//
const DK = (() => {
  const C = V.CROSSING || { s0: -60, s1: 160 },
    a = trackPos(C.s0),
    b = trackPos(Math.min(C.s1, 130));
  return {
    x0: a[0].toFixed(1),
    x1: b[0].toFixed(1),
    y: a[1].toFixed(1),
    z: a[2].toFixed(1),
    dy: ((b[1] - a[1]) / (b[0] - a[0])).toFixed(4),
    dz: ((b[2] - a[2]) / (b[0] - a[0])).toFixed(4),
  };
})();
const M = NK,
  LO = NK + 1,
  HI = NK + 2,
  B0 = NK + 3;

export const MODEL = /*wgsl*/ `
@group(0) @binding(38) var<uniform> x_air_U: array<vec4f, ${NU}>;
// r ground height, g height above which the sun is seen, b floor of the haze layer, a patchiness
@group(0) @binding(39) var x_air_map: texture_2d<f32>;
// r mist density, g top of the mist, b unused, a spurs crossed
@group(0) @binding(40) var x_air_mist: texture_2d<f32>;
${DECL}
fn x_air_on() -> bool { return x_air_U[0].x > 0.5; }
fn x_air_at(xz: vec2f) -> vec4f { let m = x_air_U[${M}]; return textureSampleLevel(x_air_map, sLin, (xz - m.xy) * m.zw, 0.0); }
fn x_air_vis(p: vec3f) -> f32 { let m = x_air_at(p.xz); return smoothstep(-25.0, 25.0, p.y - m.g); }

fn x_air_m(xz: vec2f) -> vec4f { let m = x_air_U[${M}]; return textureSampleLevel(x_air_mist, sLin, (xz - m.xy) * m.zw, 0.0); }

// where haze begins along the ray: past the near zone and outside the clear disc around the crossing
fn x_air_start(o: vec3f, d: vec3f) -> f32 {
  let R = xa_clear(); let q = o.xz - vec2f(40.0, 0.0);
  let a = max(dot(d.xz, d.xz), 1e-6); let b = dot(q, d.xz); let c = dot(q, q) - R * R; let D = b * b - a * c;
  var s = xa_near();
  if (D > 0.0 && c < 0.0) { s = max(s, (-b + sqrt(D)) / a); }
  return s;
}
// optical depth of the haze between o and o + d t
fn x_air_od(o: vec3f, d: vec3f, t: f32) -> f32 {
  let s0 = x_air_start(o, d); let t1 = min(t, 14000.0);
  if (t1 <= s0) { return 0.0; }
  let L = t1 - s0; let r = xa_ramp();
  // continuous ease-in: slope grows smoothly from zero
  let e = L * L / (L + r);
  // beyond the knee each further kilometre adds less, so near spurs separate and the massif keeps its form
  let kn = xa_knee(); let ek = select(e, kn + (e - kn) * xa_far(), e > kn);
  let p1 = o + d * t1; let m1 = x_air_at(p1.xz); let mm = x_air_at((o + d * (s0 + L * 0.6)).xz);
  // thinner with height above the valley floor
  let h = max(p1.y - m1.b, 0.0);
  let hk = xa_hFloor() + (1.0 - xa_hFloor()) * exp(-h / xa_H());
  let pk = 1.0 + xa_patchy() * ((mm.a + m1.a) - 1.0) * 2.0;
  // each spur crossed adds a step
  let ly = x_air_m(p1.xz).a * xa_step() * 0.08 * smoothstep(300.0, 900.0, t);
  // the floor of the trough in the middle distance stays crisper
  let fl = 1.0 - 0.5 * xa_crisp() * (1.0 - smoothstep(20.0, 260.0, h)) * (1.0 - smoothstep(2500.0, 5000.0, t));
  // a long lens compresses depth, so it takes less haze
  let vm = frame.viewProj; let lens = mix(1.0, 0.7, smoothstep(3.0, 5.0, length(vec3f(vm[0].y, vm[1].y, vm[2].y))));
  let od = (ek * xa_dens() * hk * pk * fl + ly * mix(1.0, hk, 0.5) * mix(1.0, fl, 0.6)) * xa_haze() * lens;
  let cap = xa_cap();
  return cap * (1.0 - exp(-od / cap));
}
// share of the authored valley air: full looking up the trough, the stock clear air elsewhere
fn x_air_w(o: vec3f, d: vec3f, t: f32) -> f32 {
  let p = o + d * min(t, 9000.0);
  let hz = normalize(d.xz + vec2f(0.0, -1e-4));
  return smoothstep(0.35, 0.75, -hz.y) * smoothstep(-200.0, -900.0, p.z) * xa_valley();
}
fn x_air_ratio() -> vec3f { return mix(vec3f(1.0), vec3f(0.72, 1.0, 1.42), xa_chroma()); }
fn x_air_T(od: f32) -> vec3f { return exp(-x_air_ratio() * od); }
// source radiance of the haze
fn x_air_src(d: vec3f, od: f32, v: f32) -> vec3f {
  let dd = normalize(vec3f(d.x, max(d.y, 0.07), d.z));
  let N = mdAirN(dd).rgb; let S = mdAirS(dd).rgb;
  let cs = dot(d, frame.sunDir.xyz);
  let q = od * xa_deep();
  let a = smoothstep(0.0, 0.45, q); let b = smoothstep(0.35, 1.0, q);
  var c = mix(mix(vec3f(xa_nr(), xa_ng(), xa_nb()), vec3f(xa_mr(), xa_mg(), xa_mb()), a), vec3f(xa_fr(), xa_fg(), xa_fb()), b);
  // keep the authored level, borrow hue and direction from the sky model
  let P = mix(N, S, b);
  c = mix(c, P * (lum(c) / max(lum(P), 1e-3)), xa_phys());
  c = max(mix(vec3f(lum(c)), c, xa_sat()), vec3f(0.0));
  // forward glow of the aerosol toward the sun
  let g = hg(cs, 0.7) * 12.566;
  c += frame.sunE.rgb * 0.012 * xa_glow() * min(g, 8.0) * v;
  c *= 1.0 - xa_shade() * (1.0 - v);
  return c * xa_gain();
}
fn x_air_lit(o: vec3f, d: vec3f, t: f32, n: i32, jit: f32) -> f32 {
  let s0 = x_air_start(o, d); let t1 = min(t, s0 + 5000.0); if (t1 <= s0) { return 1.0; }
  var v = 0.0;
  for (var i = 0; i < 4; i++) { if (i >= n) { break; } let u = (f32(i) + jit) / f32(n); v += x_air_vis(o + d * mix(s0, t1, u * u * 0.5 + u * 0.5)); }
  return v / f32(n);
}
// mist in the hollows: x optical depth, y lit share
fn x_air_pool(o: vec3f, d: vec3f, t: f32, n: i32, jit: f32) -> vec2f {
  let amt = xa_mist() * xa_mDens(); if (amt <= 0.0 || t < 600.0) { return vec2f(0.0, 1.0); }
  let t0 = max(t - 2400.0, 600.0); let t1 = min(t, 7000.0); if (t1 <= t0) { return vec2f(0.0, 1.0); }
  let L = t1 - t0; var od = 0.0; var lv = 0.0;
  let H = xa_mH();
  for (var i = 0; i < 8; i++) {
    if (i >= n) { break; }
    // samples crowd toward the surface
    let u0 = f32(i) / f32(n); let u1 = f32(i + 1) / f32(n);
    let a = t1 - L * (1.0 - u0) * (1.0 - u0); let b = t1 - L * (1.0 - u1) * (1.0 - u1);
    let p = o + d * mix(a, b, jit);
    let m = x_air_m(p.xz);
    if (m.r < 0.01) { continue; }
    let y = p.y - m.g;
    let k = m.r * exp(-max(y, 0.0) / (H * 0.5)) * (0.6 + 0.4 * saturate(-y / H)) * (b - a);
    od += k; lv += k * x_air_vis(p);
  }
  return vec2f(od * amt, select(1.0, lv / max(od, 1e-5), od > 1e-5));
}

// ---- valley cloud. Body: [centre, density], [radii, yaw], [seed, softness, lean, trailing]
// Per-body constants of the march.
struct XAirB { c: vec3f, dens: f32, ir: vec3f, rot: vec2f, seed: f32, soft: f32, lean: f32, dr: vec3f, isc: vec3f, trail: f32 };
fn x_air_q(K: XAirB, p: vec3f) -> vec3f {
  let r = p - K.c;
  var q = vec3f(r.x * K.rot.x - r.z * K.rot.y, r.y, r.x * K.rot.y + r.z * K.rot.x) * K.ir;
  // the bank climbs with the slope it leans on
  q.y -= K.lean * q.x;
  return q;
}
fn x_air_body(K: XAirB, p: vec3f, detail: bool) -> vec2f {
  var q = x_air_q(K, p);
  var fade = 1.0;
  if (K.trail > 0.0) {
    // a trailing bank: one heavy head, a lesser swell behind it, a long thin tail and a flat, soft base
    let u = q.x;
    let top = 0.3 + 0.85 * exp(-(u + 0.35) * (u + 0.35) * 7.0) + 0.35 * exp(-(u - 0.25) * (u - 0.25) * 14.0);
    fade = mix(1.3, 0.55, smoothstep(-0.1, 0.9, u)) * smoothstep(-0.8, -0.2, q.y) * (1.0 - smoothstep(0.75, 1.2, abs(u)));
    q.y = select(q.y * 1.2, (q.y + 0.3) / top - 0.3, q.y > -0.3);
    q.z *= 1.0 + 0.4 * saturate(u);
  }
  // a rounded mass with a flatter base
  let e = 1.0 - length(vec3f(q.x, select(q.y, q.y * 1.6, q.y < 0.0), q.z));
  if (e < -0.3) { return vec2f(0.0, q.y); }
  let w = (p - K.dr) * K.isc + K.seed;
  let n = noise3(w); let er = xa_cErode();
  // broad gaps break the bank into separate masses; rising air crowns them with billows
  var v = e * 1.1 - 0.15 * xa_cGaps() * (1.0 - 0.6 * K.trail) + ((n.r - 0.5) * 2.6 + (n.a - 0.5) * 1.3 * xa_cBillow() * (1.0 - 0.5 * K.trail) * smoothstep(-0.6, 0.4, q.y)) * er;
  v = min(v, (e + 0.3) * 2.0);
  if (detail && v > -0.15) {
    let f = noise3(w * vec3f(2.7, 3.3, 2.3) + 0.37 + vec3f(0.0, frame.camPos.w * 0.002, 0.0));
    v -= ((0.6 - f.a) * 0.5 + (0.5 - f.r) * 0.9) * er * xa_cDetail();
  }
  let k = saturate(v / K.soft);
  return vec2f(k * k * (3.0 - 2.0 * k) * K.dens * fade, q.y);
}
struct XAirC { L: vec3f, T: f32, s: f32 };
fn x_air_cloud(o: vec3f, d: vec3f, t: f32, fine: bool, jit: f32) -> XAirC {
  var R = XAirC(vec3f(0.0), 1.0, t);
  let amt = xa_cloud(); if (amt <= 0.0) { return R; }
  let inv = 1.0 / select(d, vec3f(1e-6), abs(d) < vec3f(1e-6));
  let ba = (x_air_U[${LO}].xyz - o) * inv; let bb = (x_air_U[${HI}].xyz - o) * inv;
  let bn = min(ba, bb); let bx = max(ba, bb);
  if (max(max(bn.x, bn.y), max(bn.z, 0.0)) >= min(min(bx.x, bx.y), min(bx.z, t))) { return R; }
  let cs = dot(d, frame.sunDir.xyz);
  let sunC = mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, xa_cWarm()) * (xa_cSun() * 0.65);
  let ph = clamp(mix(hg(cs, -0.25), hg(cs, 0.6), 0.6) * 12.566, 0.7, 3.0);
  let ph2 = 0.4 * mix(1.0, ph, 0.4);
  let nb = i32(x_air_U[${LO}].w);
  let amb = vec3f(0.20, 0.25, 0.34) * xa_cAmb();
  let ld2 = normalize(frame.sunDir.xyz + vec3f(0.0, 0.35, 0.0));
  let dr = vec3f(1.0, 0.1, 0.5) * (frame.camPos.w - 30.0) * xa_cDrift();
  let isc = 1.0 / (vec3f(900.0, 700.0, 900.0) * xa_cScale());
  let sh = amt * xa_cShadow();
  var sw = 0.0; var ws = 0.0; var anchor = vec3f(0.0);
  // bodies are stored front to back for the closing view
  for (var i = 0; i < ${NB}; i++) {
    if (i >= nb || R.T < 0.08) { break; }
    let A = x_air_U[${B0} + i * 3]; let B = x_air_U[${B0} + i * 3 + 1]; let C = x_air_U[${B0} + i * 3 + 2];
    let c = cos(B.w); let s = sin(B.w); let ext = B.xyz * vec3f(1.35, 1.35 + abs(C.z), 1.35);
    let ro = o - A.xyz;
    let lo = vec3f(ro.x * c - ro.z * s, ro.y, ro.x * s + ro.z * c) / ext;
    let ld = vec3f(d.x * c - d.z * s, d.y, d.x * s + d.z * c) / ext;
    let a = dot(ld, ld); let b = dot(lo, ld); let D = b * b - a * (dot(lo, lo) - 1.0);
    if (D <= 0.0) { continue; }
    let sq = sqrt(D); let t0 = max((-b - sq) / a, 0.0); let t1 = min((-b + sq) / a, t);
    if (t1 <= t0) { continue; }
    let far = length(ro);
    let nearK = smoothstep(300.0, 900.0, far); if (nearK <= 0.0) { continue; }
    let K = XAirB(A.xyz, A.w, 1.0 / B.xyz, vec2f(c, s), C.x, 0.3 * xa_cSoft() * C.y, C.z, dr, isc, C.w);
    // far banks are small on screen and take fewer steps
    let n = select(4, i32(xa_cSteps() * mix(1.0, 0.7, smoothstep(2000.0, 4000.0, far))), fine); let full = 2.0 * sq / a; let dt = full / f32(n);
    let gain = amt * nearK;
    if (ws <= 0.0) { anchor = o + d * max(dot(-ro, d) - 0.4 * B.z, 0.0); }
    for (var k = 0; k < 16; k++) {
      if (k >= n || R.T < 0.06) { break; }
      let st = t0 + (f32(k) + jit) * dt; if (st > t1 + dt * 0.5) { break; } let seg = clamp(t1 - (t0 + f32(k) * dt), 0.0, dt); let p = o + d * min(st, t1);
      let q = x_air_body(K, p, fine);
      if (q.x <= 1e-5) { continue; }
      let sig = q.x * gain;
      var od = 0.0; var up = 0.0;
      if (fine) {
        // light reaching the sample through the crown
        up = x_air_body(K, p + ld2 * 22.0, false).x;
        od = up * 40.0 + x_air_body(K, p + ld2 * 65.0, false).x * 70.0;
      } else { od = q.x * 60.0 * saturate(0.6 - q.y); up = q.x * 0.5; }
      od *= sh;
      let ms = exp(-od) * ph + exp(-od * 0.35) * ph2 + 0.15 * exp(-od * 0.1);
      let h = saturate(q.y * 0.8 + 0.5);
      let lv = max(x_air_vis(p), xa_cFill());
      let L = sunC * (ms * lv * (0.55 + 0.6 * h) * (1.0 - 0.25 * C.w)) + amb * (0.45 + 0.7 * h) * exp(-up * 25.0);
      let tr = exp(-sig * seg); let w = R.T * (1.0 - tr);
      R.L += L * w; sw += st * w; ws += w; R.T *= tr;
    }
  }
  if (ws > 1e-5) {
    R.s = sw / ws;
    if (fine) {
      // Skin of the cloud, fixed in the air it drifts with. Rising thermals raise domes lit on their sunward side
      // and shaded in the creases between; where the cloud thins the wind tears it into ragged shreds.
      let w = (anchor - dr) * isc * 1.4; let L = ld2 * 0.05; let det = xa_cDetail();
      // through a long lens the finer billows take over
      let vm = frame.viewProj; let zk = smoothstep(3.0, 5.0, length(vec3f(vm[0].y, vm[1].y, vm[2].y)));
      let cov = 1.0 - R.T;
      let s1 = select(2.3, 4.0, zk > 0.5); let s2 = s1 * 2.2;
      let a1 = noise3(w * s1 + 0.13); let b1 = noise3(w * s1 + 0.13 + L);
      let a2 = noise3(w * s2 + 0.61); let b2 = noise3(w * s2 + 0.61 + L * 1.3);
      // billows gather where the air rises hardest; elsewhere the top lies calmer
      let act = 0.35 + 1.1 * smoothstep(0.38, 0.62, noise3(w * 0.9 + 0.27).r);
      let lit = saturate(lum(R.L) / max(cov, 1e-3) * 1.2);
      let rel = ((a1.a - b1.a) * 2.6 + (a1.r - b1.r) * 3.0 + (a2.a - b2.a) * 1.6 + (a2.r - b2.r) * 1.5 + (a1.a - 0.55) * 0.5) * act;
      R.L *= clamp(1.0 + rel * det * (0.6 + 0.6 * lit), 0.55, 1.5);
      let g = noise3(w * vec3f(1.4, 5.0, 4.0) * (s1 / 2.3) + 0.4);
      let tear = ((g.r - 0.5) * 2.6 + (g.g - 0.5) * 1.4 + (a1.r - 0.5) * 1.4 + (a2.a - 0.55) * 0.8 * act) * det;
      let c2 = saturate(cov + tear * cov * (1.0 - cov) * 2.0);
      let c3 = mix(c2, c2 * c2 * (3.0 - 2.0 * c2), 0.35 * saturate(det));
      R.L *= c3 / max(cov, 1e-4); R.T = 1.0 - c3;
    }
    let k = xa_cMax(); R.L *= k; R.T = 1.0 - (1.0 - R.T) * k;
  }
  return R;
}

// A band of river haze behind the train, seen from downstream, setting the dark engine off from the forest.
// Only sight lines that pass the deck at the height of the train gather it, so the gorge floor below stays clear.
// It comes in between z = 103 and z = 113, where no shot of the film travels (the nearest end at 100 and begin at 116),
// so each shot has it from its first frame or not at all. Move this stretch if a recut crosses it.
fn x_air_back(o: vec3f, d: vec3f, t: f32) -> f32 {
  let amt = xa_drift() * smoothstep(103.0, 113.0, o.z);
  if (amt <= 0.0 || d.z > -0.3) { return 0.0; }
  // where the ray crosses the line of the deck
  let s = (${DK.z} + ${DK.dz} * (o.x - ${DK.x0}) - o.z) / (d.z - ${DK.dz} * d.x);
  let q = o + d * s; let y = q.y - (${DK.y} + ${DK.dy} * (q.x - ${DK.x0}));
  let H = 20.0 * xa_dH();
  let band = smoothstep(-8.0, 3.0, y) * (1.0 - smoothstep(H * 0.3, H * 1.5, y)) * smoothstep(${DK.x0} - 30.0, ${DK.x0} + 20.0, q.x) * (1.0 - smoothstep(${DK.x1} - 20.0, ${DK.x1} + 40.0, q.x));
  if (band <= 0.0) { return 0.0; }
  // gathered over the air 150-700 m beyond the deck
  let len = clamp(t - s - 150.0, 0.0, 550.0);
  let n = noise3(vec3f(q.x / 500.0 + frame.camPos.w * 0.004, q.y / 120.0, 0.4)).r;
  return 0.11 * amt * band * (1.0 - exp(-len / 250.0)) * (0.6 + 0.8 * n);
}

${DEPTH_WGSL}
${SHELF_MIST}
${ASCENT_AIR}
${CHASM_AIR}
fn x_air_fog(o: vec3f, d: vec3f, t: f32, steps: i32, jit: f32) -> vec4f { return x_ca_fog(x_air_fog0(o, d, t, steps, jit), o, d, t, steps, jit); }
fn x_air_fog0(o: vec3f, d: vec3f, t: f32, steps: i32, jit: f32) -> vec4f {
  if (frame.tm.z < 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let fine = steps > 6;
  let sky = mdFar(t);
  var od = 0.0; var src = vec3f(0.0); var T = vec3f(1.0); var v = 1.0;
  var L = vec3f(0.0);
  if (!sky) {
    let w = x_air_w(o, d, t);
    if (w > 0.0) {
      od = x_air_od(o, d, t);
      if (od > 1e-4) { v = x_air_lit(o, d, t, select(2, 4, fine), jit); src = x_air_src(d, od, v); T = x_air_T(od); }
      L = src * (1.0 - T);
    }
    if (w < 1.0) {
      var sv = 1.0; if (t > 150.0) { sv = fgAirVis(o, d, t, select(2, 4, fine), jit); }
      let A = mdAir(o, d, t, frame.sunE.rgb, dot(d, frame.sunDir.xyz), sv, 0.0);
      L = mix(A.L, L, w); T = mix(A.T, T, w); v = mix(sv, v, w);
    }
    var P = vec2f(0.0, 1.0);
    if (w > 0.0) { P = x_air_pool(o, d, t, select(2, 8, fine), jit); P.x *= w; }
    if (P.x > 1e-4) {
      let tm = exp(-P.x);
      let mc = vec3f(xa_mr2(), xa_mg2(), xa_mb2()) * xa_mGain() * (1.0 - xa_mShade() * (1.0 - P.y));
      // mist sits near the surface, behind most of the haze
      L = L + T * mc * (1.0 - tm); T *= tm;
    }
    let DP = x_dep(L, T, o, d, t, w, v); L = DP.L; T = DP.T;
    let sm = x_shelf_mist(o, d, t); if (sm > 0.003) { let ph = clamp(mix(hg(dot(d, frame.sunDir.xyz), -0.2), hg(dot(d, frame.sunDir.xyz), 0.55), 0.5) * 12.566, 0.7, 2.4); L = L * (1.0 - sm) + (vec3f(0.30, 0.38, 0.54) + mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, 0.65) * 0.04 * ph) * sm; T *= 1.0 - sm; }
    let AS = x_asc(L, T, o, d, t); L = AS.L; T = AS.T;
    let CA = x_ca_pre(L, T, o, d, t, steps, jit); L = CA.L; T = CA.T;
    let g = x_air_back(o, d, t);
    if (g > 1e-4) {
      let tg = exp(-g);
      let gc = vec3f(0.30, 0.36, 0.46) * xa_dGain();
      L = L * tg + gc * (1.0 - tg); T *= tg;
    }
  }
  if (steps < 3 && !fine) { return vec4f(L, T.g); }
  let C = x_air_cloud(o, d, t, fine, jit);
  if (C.T > 0.9995) { return vec4f(L, T.g); }
  let odf = x_air_od(o, d, C.s); let Tf = x_air_T(odf); let Tc = x_air_T(odf * xa_cHaze());
  var sf = src; if (sky || od <= 1e-4) { sf = x_air_src(d, odf, 1.0); }
  let Lc = sf * (1.0 - Tc) * (1.0 - C.T) + C.L * Tc;
  if (sky) { return vec4f(Lc, C.T); }
  return vec4f(L * C.T + Lc, T.g * C.T);
}
fn x_air_tr(F: vec4f, o: vec3f, d: vec3f, t: f32) -> vec3f {
  if (frame.tm.z < 0.5 || mdFar(t) || F.a >= 0.9999) { return vec3f(F.a); }
  let w = x_air_w(o, d, t); var k = vec3f(1.0);
  if (w > 0.0) { k = exp(-(x_air_ratio() - 1.0) * x_air_od(o, d, t)); }
  if (w < 1.0) { k = mix(mdTrK(mdAirOD(o, d, t)), k, w); }
  return min(F.a * k, vec3f(1.0));
}
`;
