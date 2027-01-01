import { scarpAir } from '../../../parts/terrain/scarp4/mix-frame-light.js';
import { carryBody, moved } from '../../eng/open/open-far-air.js';
//
//
//
//
const v4 = (a) => `vec4f(${a.map((v) => (+v).toFixed(4)).join(',')})`;
const arr = (n, L) => `const ${n} = array<vec4f, ${L.length}>(${L.map(v4).join(',')});`;

//
const BANKS = [
  { c: [-760, 80, -560], r: [320, 44, 120], yaw: 0.7, d: 0.004, s: 0.7, lean: 0.3, tr: 1 },
  { c: [-330, -8, -1000], r: [300, 44, 120], yaw: 0.0, d: 0.012, s: 2.8, lean: -0.4, tr: 1 },
  { c: [-520, 60, -2050], r: [380, 70, 160], yaw: 0.2, d: 0.012, s: 1.9, lean: -0.4, tr: 1 },
  { c: [200, 240, -2600], r: [420, 90, 200], yaw: -0.3, d: 0.01, s: 3.3, lean: 0.4, tr: 1 },
  { c: [-650, 400, -3900], r: [750, 170, 350], yaw: 0.1, d: 0.011, s: 4.4, lean: 0, tr: 1 },
].map((b, i) => {
  if (!moved()) return b;
  //
  const M = carryBody(b, -1),
    h = 1.35;
  return {
    ...M,
    c: [M.c[0], M.c[1] - b.r[1] * 0.2, M.c[2]],
    r: [M.r[0], b.r[1] * h, Math.max(M.r[2] * 1.3, M.r[0] * 0.45)],
    d: (b.d * (i === 1 ? 0.65 : 0.85)) / Math.sqrt(M.grow),
  };
});

export const CHASM_AIR = scarpAir(/*wgsl*/ `
${arr(
  'X_CA_BA',
  BANKS.map((b) => [...b.c, b.d]),
)}
${arr(
  'X_CA_BB',
  BANKS.map((b) => [...b.r, b.yaw]),
)}
${arr(
  'X_CA_BC',
  BANKS.map((b) => [b.s, b.lean, b.tr, 0]),
)}
fn x_ca_w() -> f32 {
  if (frame.tm.z < 0.5 || frame.tm.w > 0.5) { return 0.0; }
  return xa_caOn() * smoothstep(15.9, 16.0, frame.camPos.w);
}
fn x_ca_d() -> f32 { return max(xa_caDrama(), 0.0); }
var<private> x_ca_pl: bool;

// how squarely the ray passes behind the trail of the plume
fn x_ca_trail(o: vec3f, d: vec3f, t: f32) -> f32 {
  let c = frame.trainPos.xyz + vec3f(0.0, 15.0, 10.0);
  let ir = 1.0 / vec3f(130.0, 32.0, 50.0);
  let lo = (o - c) * ir; let ld = d * ir;
  let tc = -dot(lo, ld) / dot(ld, ld);
  if (tc <= 0.0) { return 0.0; }
  let r = length(lo + ld * tc);
  return (1.0 - smoothstep(0.2, 2.2, r)) * smoothstep(40.0, 120.0, t - tc) * (1.0 - smoothstep(450.0, 850.0, t - tc)) * (1.0 - smoothstep(60.0, 160.0, (o + d * t).y));
}
// light calm on the ground behind the plume
fn x_ca_apply(c0: vec3f, F: vec4f, o: vec3f, d: vec3f, t: f32) -> vec3f {
  let k = xa_caCalm() * x_ca_d();
  if (k <= 0.0 || t < 150.0 || t > 1600.0 || x_ca_pl) { return c0; }
  let w = x_ca_w(); if (w <= 0.0) { return c0; }
  let p = o + d * t;
  let kc = saturate(k * x_ca_trail(o, d, t)) * w * smoothstep(20.0, 70.0, frame.trainPos.z - p.z - 0.18 * (p.x - frame.trainPos.x));
  if (kc <= 0.0) { return c0; }
  let air = min(F.rgb, max(c0, vec3f(0.0)));
  let c = max(c0 - air, vec3f(0.0));
  return c * mix(1.0, mix(0.75, 0.5, smoothstep(0.03, 0.35, lum(c))), kc) + air;
}

// colour of the added haze: the hue of the sky's air at the level of the air already on the ray
fn x_ca_src(L: vec3f, T: f32, d: vec3f) -> vec3f {
  let sky = mdAirS(normalize(vec3f(d.x, max(d.y, 0.1), d.z))).rgb;
  let own = clamp(L / max(1.0 - T, 0.05), vec3f(0.1), vec3f(1.3));
  let c = mix(sky * 0.8, own, smoothstep(0.05, 0.3, 1.0 - T));
  return mix(c, x_dep_hue(d) * lum(c), 0.5) * xa_caHazeG();
}
// optical depth of the added haze: density falls exponentially with height above the valley floor
fn x_ca_od(o: vec3f, d: vec3f, t: f32) -> f32 {
  let t1 = min(t, 14000.0);
  let s0 = 250.0; let path = max(t1 - s0, 0.0);
  let e = path * path / (path + 800.0);
  let avg = x_dep_avg(o.y + d.y * s0 + 80.0, o.y + d.y * t1 + 80.0, xa_caHazeH());
  let od = e * 0.00003 * (0.25 + 0.75 * avg) * xa_caHaze() * x_ca_d();
  return 0.4 * (1.0 - exp(-od / 0.4));
}

// Soft bodies of mist, marched through the engine's cloud body and lit by the same sun and sky.
fn x_ca_bank(o: vec3f, d: vec3f, t: f32, jit: f32, fine: bool) -> XAirC {
  var R = XAirC(vec3f(0.0), 1.0, t);
  let amt = xa_caMist() * x_ca_d();
  if (amt <= 0.0) { return R; }
  let cs = dot(d, frame.sunDir.xyz);
  let sunC = mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, xa_cWarm()) * (xa_cSun() * 0.65) * xa_caMistG();
  let ph = clamp(mix(hg(cs, -0.25), hg(cs, 0.6), 0.6) * 12.566, 0.7, 3.0);
  let ph2 = 0.4 * mix(1.0, ph, 0.4);
  let amb = vec3f(0.20, 0.25, 0.34) * xa_cAmb() * xa_caMistG();
  let ld2 = normalize(frame.sunDir.xyz + vec3f(0.0, 0.35, 0.0));
  let dr = vec3f(1.0, 0.1, 0.5) * (frame.camPos.w - 30.0) * 3.0;
  var sw = 0.0; var ws = 0.0;
  for (var i = 0; i < ${BANKS.length}; i++) {
    let A = X_CA_BA[i]; let B = X_CA_BB[i]; let C = X_CA_BC[i];
    let rad = B.xyz * vec3f(1.0, xa_caMistH(), 1.0);
    let cr = cos(B.w); let sr = sin(B.w); let ext = rad * vec3f(1.35, 1.35 + abs(C.y), 1.35);
    let ro = o - A.xyz;
    let lo = vec3f(ro.x * cr - ro.z * sr, ro.y, ro.x * sr + ro.z * cr) / ext;
    let ld = vec3f(d.x * cr - d.z * sr, d.y, d.x * sr + d.z * cr) / ext;
    let a = dot(ld, ld); let b = dot(lo, ld); let Dq = b * b - a * (dot(lo, lo) - 1.0);
    if (Dq <= 0.0) { continue; }
    let sq = sqrt(Dq); let t0 = max((-b - sq) / a, 0.0); let t1 = min((-b + sq) / a, t);
    if (t1 <= t0) { continue; }
    let nearK = smoothstep(300.0, 800.0, length(ro)); if (nearK <= 0.0) { continue; }
    let sc = rad.x / 160.0;
    let isc = 1.0 / (vec3f(900.0, 700.0, 900.0) * xa_cScale() * clamp(sc * 0.6, 0.8, 2.0));
    let K = XAirB(A.xyz, A.w, 1.0 / rad, vec2f(cr, sr), C.x, 0.3 * xa_cSoft() * xa_caMistSoft(), C.y, dr, isc, C.z);
    let n = select(4, 12, fine); let dt = 2.0 * sq / a / f32(n);
    let gain = 1.8 * amt * nearK * sqrt(120.0 / rad.z) * 1.2;
    for (var k = 0; k < 12; k++) {
      if (k >= n || R.T < 0.08) { break; }
      let st = t0 + (f32(k) + jit) * dt; if (st > t1 + dt * 0.5) { break; }
      let seg = clamp(t1 - (t0 + f32(k) * dt), 0.0, dt); let p = o + d * min(st, t1);
      var q = x_air_body(K, p, fine);
      // a diffuse fringe around the body
      let lq = x_air_q(K, p); let fr = saturate(1.0 - length(lq * vec3f(0.9, 1.1, 0.9)));
      q.x += A.w * 0.16 * fr * fr;
      if (q.x <= 1e-5) { continue; }
      var od = q.x * 60.0 * saturate(0.6 - q.y); var up = q.x * 0.5;
      if (fine) { up = x_air_body(K, p + ld2 * 22.0, false).x; od = up * 40.0 + x_air_body(K, p + ld2 * 65.0, false).x * 70.0; }
      od *= 1.8 * xa_cShadow() * 0.7;
      let ms = exp(-od) * ph + exp(-od * 0.35) * ph2 + 0.15 * exp(-od * 0.1);
      let h = saturate(q.y * 0.8 + 0.5);
      let lv = max(x_air_vis(p), 0.5);
      let L = sunC * (ms * lv * (0.55 + 0.6 * h) * 0.8) + amb * (0.55 + 0.7 * h) * exp(-up * 20.0);
      let trn = exp(-q.x * gain * seg); let wk = R.T * (1.0 - trn);
      R.L += L * wk; sw += st * wk; ws += wk; R.T *= trn;
    }
  }
  if (ws > 1e-5) { R.s = sw / ws; R.L *= 0.85; R.T = 1.0 - (1.0 - R.T) * 0.85; }
  return R;
}

struct XCa { L: vec3f, T: vec3f };
fn x_ca_pre(L0: vec3f, T0: vec3f, o: vec3f, d: vec3f, t: f32, steps: i32, jit: f32) -> XCa {
  var R = XCa(L0, T0);
  if (t < 300.0) { return R; }
  let w = x_ca_w(); if (w <= 0.0) { return R; }
  let src = x_ca_src(L0, T0.g, d);
  let th = exp(-x_ca_od(o, d, t) * w * vec3f(0.85, 1.0, 1.2));
  R.L = R.L * th + src * (1.0 - th); R.T *= th;
  if (t > 500.0 && steps >= 3) {
    let B = x_ca_bank(o, d, t, jit, steps > 6);
    if (B.T < 0.999) {
      // the share of the air in front of the body veils it
      let Tf = pow(max(R.T, vec3f(0.02)), vec3f(saturate(B.s / t)));
      let Lf = R.L * (1.0 - Tf) / max(1.0 - R.T, vec3f(1e-3));
      let a = (1.0 - B.T) * w;
      R.L = Lf + (R.L - Lf) * (1.0 - a) + Tf * B.L * w; R.T *= 1.0 - a;
    }
  }
  return R;
}
fn x_ca_fog(F: vec4f, o: vec3f, d: vec3f, t: f32, steps: i32, jit: f32) -> vec4f {
  x_ca_pl = steps < 3;
  return F;
}
`);
