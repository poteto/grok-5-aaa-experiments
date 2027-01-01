import { MAXC, TABLE, LANE_I, LOOK_I, SUP_I, MAXS, EXT_I, X_I, ST_I } from './crests.js';

export const fxBind = (g, b) => `@group(${g}) @binding(${b}) var<uniform> fxT: array<vec4f, ${TABLE}>;\n`;
export const LK = (i) => `fxT[${LOOK_I + i}]`;
export const XK = (i = 0) => `fxT[${X_I + i}]`;
export const STK = (i = 0) => `fxT[${ST_I + i}]`;
export const EXT = (i) => `fxT[${EXT_I} + ${i}]`;
export const LANE = `fxT[${LANE_I}]`,
  LANE2 = `fxT[${LANE_I + 1}]`,
  LANE3 = `fxT[${LANE_I + 2}]`;

export const SWELL_WGSL = /* wgsl */ `
struct FxW { mat: f32, h: f32, s: vec2f, lean: vec2f, roll: f32, wake: f32, face: f32, thin: f32, vy: f32, plume: f32, body: f32 };
fn fxHash(x: f32) -> f32 { var q = fract(x * 0.1031); q *= q + 33.33; q *= q + q; return fract(q); }
fn fxN1(x: f32) -> f32 { let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(fxHash(i), fxHash(i + 1.0), u); }
fn fxG(x: f32) -> f32 { return exp(-x * x); }

fn fxSup(p: vec2f) -> vec3f {
  var k = vec3f(1.0);
  for (var i = 0; i < ${MAXS}; i++) {
    let c = fxT[${SUP_I} + i * 3 + 2];
    if (c.y <= 0.0) { break; }
    let a = fxT[${SUP_I} + i * 3]; let b = fxT[${SUP_I} + i * 3 + 1];
    let r = p - a.xy;
    let q = abs(vec2f(dot(r, b.xy), dot(r, vec2f(-b.y, b.x)))) - a.zw;
    let dist = length(max(q, vec2f(0.0)));
    k *= 1.0 - vec3f(b.w, c.x, c.z) * (1.0 - smoothstep(0.0, b.z, dist));
  }
  return k;
}

fn fxKeys(ph: f32, H: f32) -> vec4f {
  let k0 = vec4f(2.6, 3.6, 0.8, 1.8);
  let k1 = vec4f(2.2, 3.4, 0.95, 1.65);
  let k2 = vec4f(1.8, 3.2, 1.08, 1.5);
  let k3 = vec4f(1.9, 3.3, 1.04, 1.55);
  let k4 = vec4f(2.2, 3.5, 0.92, 1.65);
  var k = mix(k0, k1, smoothstep(-6.0, -2.5, ph));
  k = mix(k, k2, smoothstep(-2.5, 0.0, ph));
  k = mix(k, k3, smoothstep(0.0, 2.0, ph));
  k = mix(k, k4, smoothstep(4.0, 10.0, ph));
  return vec4f(k.x * H + 2.0, k.y * H + 3.0, k.z, k.w);
}
fn fxProf(u: f32, k: vec4f) -> f32 {
  let w = mix(k.y, k.x, smoothstep(-4.0, 4.0, u));
  let x = sqrt(u * u + 3.0) / w;
  let crest = exp(-pow(x, k.w));
  let trough = 0.3 * fxG((u - k.x * 2.1) / (k.x * 1.6)) + 0.12 * fxG((u + k.y * 1.8) / (k.y * 1.0));
  return crest - trough;
}
fn fxLane(p: vec2f) -> f32 { let L = ${LANE}; return 1.0 - smoothstep(L.z * 0.6, L.z * 1.4, distance(p, L.xy)); }
fn fxFree(p: vec2f) -> f32 { let G = ${LANE3}; return smoothstep(G.z, G.z * 2.0 + 8.0, distance(p, G.xy)); }
fn fxKeep(p: vec2f, coast: f32) -> f32 {
  let L = ${LANE};
  if (L.w >= 1.0) { return 1.0; }
  return mix(1.0, L.w, fxLane(p) * smoothstep(5.0, 22.0, coast) * mix(0.3, 1.0, fxFree(p)) * fxSup(p).x);
}
fn fxFlank(p: vec2f, coast: f32) -> f32 {
  let k = ${LANE2}.x;
  if (k >= 1.0) { return 1.0; }
  return mix(1.0, k, fxLane(p) * smoothstep(8.0, 30.0, coast) * fxFree(p) * fxSup(p).x);
}
fn fxDir() -> vec2f { let a = ${LANE3}.w; return vec2f(cos(a), sin(a)); }
fn fxCF(v: vec2f) -> vec2f { let d = fxDir(); return vec2f(dot(v, d), dot(v, vec2f(-d.y, d.x))); }
fn fxShore(coast: f32) -> f32 { return smoothstep(2.0, 18.0, coast); }
fn fxBend(ac: f32, Dd: vec4f) -> f32 {
  let sd = Dd.y;
  if (Dd.z > 0.5) { let a = ac + sd; return (10.0 * sin(a * 0.024 + 1.7) + 5.0 * sin(a * 0.057 + 4.4) + 0.0012 * a * a) * smoothstep(0.0, 60.0, abs(a) + 20.0); }
  return (fxN1(ac / 60.0 + sd * 3.0) - 0.5) * 8.0 + (fxN1(ac / 20.0 + sd) - 0.5) * 1.5 + 0.0012 * ac * ac;
}
fn fxOnset(ac: f32, Cc: vec4f, Dd: vec4f, peel: f32) -> f32 { return Cc.x + abs(ac - Cc.z) / peel + (fxN1(ac / 25.0 + Dd.y * 5.0) - 0.5) * 0.8; }
fn fxLife(tau: f32, L: f32) -> f32 { return smoothstep(-L, -L + 3.0, tau) * (1.0 - smoothstep(L - 3.0, L, tau)); }
fn fxLn() -> bool { return ${XK()}.y > 0.5; }
fn fxRunAt(p: vec2f, t: f32) -> vec4f {
  let W = vec2f(0.9406, 0.3402); let X = vec2f(-0.3402, 0.9406);
  var tau = t - 7.3; tau = tau - 24.0 * floor((tau + 12.0) / 24.0);
  let r = p - vec2f(-27.5, -6.6); let ac = dot(r, X) + 60.0;
  let bend = (10.0 * sin(ac * 0.024 + 1.7) + 5.0 * sin(ac * 0.057 + 4.4) + 0.0012 * ac * ac) * smoothstep(0.0, 60.0, abs(ac) + 20.0);
  let u = dot(r, W) + bend - 12.45 * tau;
  let o = 60.0 - ac;
  let w = smoothstep(36.0, 70.0, o) * (1.0 - smoothstep(170.0, 240.0, o)) * (1.0 - smoothstep(70.0, 110.0, abs(u))) * ${XK()}.z;
  return vec4f(u, o, tau + 0.3, w);
}
fn fxRunPh(o: f32, tc: f32) -> f32 { return tc + 0.3 - max(o - 50.0, 0.0) / 40.0 + (fxN1(o / 17.0 + 3.0) - 0.5) * 0.4; }
fn fxRunSec(o: f32, tc: f32) -> f32 {
  let a = o - 18.0 * tc;
  let x = a / 56.0; let f = fract(x + 0.25 * (fxN1(a / 30.0) - 0.5));
  return smoothstep(0.0, 0.2, f) * (1.0 - smoothstep(0.35, 0.95, f)) * (0.75 + 0.25 * fxHash(floor(x) + 7.0));
}
fn fxTongue(o: f32) -> f32 { return smoothstep(0.45, 0.7, fxN1(o / 14.0 + 11.0) * 0.7 + fxN1(o / 5.0 + 2.0) * 0.3); }
fn fxRunGo(ph: f32) -> f32 { return smoothstep(-0.1, 0.5, ph) * (1.0 - smoothstep(1.3, 2.6, ph)); }
fn fxRunMask(o: f32, tc: f32) -> f32 {
  let ph = fxRunPh(o, tc); let sec = fxRunSec(o, tc);
  let head = exp(-(ph - 0.4) * (ph - 0.4) * 3.0);
  let late = smoothstep(0.6, 1.8, ph);
  let base = mix(mix(1.0 + 0.25 * sec, 0.7 + 0.45 * sec, smoothstep(-0.6, 0.2, tc)), 0.05 + 0.75 * fxTongue(o) * (0.6 + 0.4 * sec), late);
  return clamp(base + 0.8 * head, 0.1, 1.4);
}
fn fxRunBody(R: vec4f) -> vec4f {
  if (R.w <= 0.0) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  let ph = fxRunPh(R.y, R.z);
  let col = smoothstep(0.2, 3.2, ph);
  let w = min(R.w, 1.3);
  return vec4f(max(1.0 - 0.45 * col * w, 0.45), fxRunGo(ph) * w, col * w, mix(1.0, fxRunMask(R.y, R.z), saturate(w)));
}
fn fxRunReach(R: vec4f) -> f32 {
  let ph = fxRunPh(R.y, R.z);
  let sec = fxRunSec(R.y, R.z);
  let go = 1.0 - exp(-max(ph, 0.0) / 0.8);
  let spent = smoothstep(1.5, 3.0, ph);
  return min(mix(10.0, 6.0, smoothstep(-0.8, 0.0, R.z)) + 3.0 * sec * (1.0 - spent) + (9.0 * (1.0 - spent) + 14.0 * fxTongue(R.y)) * go * (1.0 - 0.3 * spent), 30.0);
}
fn fxRunLift(R: vec4f, G: vec4f, du: f32) -> vec4f {
  let u = R.x + du; let ph = fxRunPh(R.y, R.z);
  let sec = fxRunSec(R.y, R.z);
  let reach = fxRunReach(R);
  let w = min(R.w, 1.3);
  let c0 = 1.0 + 9.0 * smoothstep(0.0, 1.5, ph);
  let wd = 8.0 + 4.0 * saturate(G.z);
  let q = (u - c0) / wd;
  let lump = 0.75 + 0.5 * fxN1(R.y / 12.0 + R.z * 0.3);
  let h = (1.0 + 0.8 * sec + 2.4 * G.y) * lump * exp(-q * q) * w * (1.0 - 0.5 * saturate(G.z));
  let lean = 0.0;
  var roll = 0.0; var wake = 0.0;
  if (du == 0.0) {
    let late = smoothstep(0.6, 1.8, ph);
    let edge = reach + (fxN1(R.y / 6.0 + R.z * 0.5) - 0.5) * 5.0;
    roll = saturate(fxRunMask(R.y, R.z) * (1.0 + 0.3 * G.y) - 0.05) * (1.0 - smoothstep(edge * 0.55, edge * 1.1, u)) * smoothstep(mix(mix(-22.0, -16.0, smoothstep(-0.8, 0.0, R.z)), -8.0, late), -3.0, u) * saturate(w);
    let since = max(-u, 0.0) / 12.45;
    let was = smoothstep(-0.3, 0.6, ph - since) * fxTongue(R.y);
    wake = was * exp(-since / 3.5) * (1.0 - smoothstep(-6.0, 4.0, u)) * saturate(w) * 0.8;
  }
  return vec4f(h, lean, roll, wake);
}
fn fxFitH(p: vec2f, t: f32, gh: f32) -> f32 {
  let b = ${XK(2)};
  let e = max(b.xy - p, p - b.zw);
  let d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
  if (d < -6.0 || d > 50.0) { return 0.0; }
  let R = fxRunAt(p, t);
  let q = R.x / 11.0;
  let k = smoothstep(-6.0, 8.0, d) * (1.0 - smoothstep(18.0, 50.0, d)) * smoothstep(25.0, 40.0, R.y) * (1.0 - smoothstep(0.8, 2.5, R.z));
  return clamp(9.0 * exp(-q * q) - max(gh, 0.0), 0.0, 2.5) * k * ${XK(1)}.z;
}
fn fxRp() -> f32 { return ${XK()}.x; }
fn fxPeel(ac: f32, tau: f32, sd: f32) -> f32 {
  let dir = select(-1.0, 1.0, fxHash(sd * 1.37 + 0.5) > 0.5);
  let a = ac * dir;
  let x = (a - 7.0 * tau) / 42.0 + fract(sd * 0.731) * 7.0 + 0.45;
  let w = x + 0.5 * (fxN1(x * 0.8 + sd * 0.37) - 0.5);
  let i = floor(w); let f = w - i;
  let pk = 0.55 + 0.2 * fxHash(i * 1.91 + sd);
  let s = smoothstep(0.05, pk, f) * (1.0 - smoothstep(pk, 1.0, f));
  let amp = 0.75 + 0.25 * fxHash(i + sd * 3.1);
  let n = fxN1((a - 4.2 * tau) / 15.0 + sd * 5.0 + tau * 0.2);
  let v = saturate(s * amp * 0.95 + (n - 0.5) * 0.35 + 0.1);
  return select(v, 0.45 + (v - 0.47) * 0.55, fxT[4].z > 0.5);
}
fn fxTail(tau: f32) -> f32 { return 0.75 * smoothstep(3.4, 4.2, tau) * (1.0 - smoothstep(5.6, 7.0, tau)); }
fn fxSince() -> f32 { let x = ${LANE2}.y - fxT[${ST_I}].y; return x - 24.0 * floor((x + 12.0) / 24.0); }
fn fxSpent(tau: f32, sd: f32) -> f32 {
  let S = fxT[${ST_I}];
  if (S.x <= 0.0) { return 0.0; }
  var now = fxT[2].x;
  for (var i = 1; i < ${MAXC}; i++) { if (i >= i32(fxT[0].x)) { break; } if (fxT[4 + i * 4].y == sd) { now = fxT[2 + i * 4].x; } }
  let since = fxSince() + (tau - now);
  return smoothstep(0.0, S.z, since);
}
fn fxSpentFoam(tau: f32, sd: f32) -> f32 { return mix(1.0, fxT[${ST_I + 1}].x, fxSpent(tau, sd)); }
fn fxLag(ac: f32, sd: f32, mid: f32, span: f32) -> f32 {
  if (sd != fxT[4].y) { return 0.0; }
  let g = saturate(0.5 + 0.5 * (ac - mid) / span);
  let n = saturate((fxN1(ac / 14.0 + sd * 2.3) - 0.5) * 2.2 + 0.5);
  return mix(n, g, 0.7) * fxT[${ST_I + 1}].y;
}
fn fxBrk(ph: f32, ac: f32, tau: f32, Cc: vec4f, Dd: vec4f) -> f32 {
  let e = abs(ac - Cc.z * 0.5) / Dd.w + (fxN1(ac / 20.0 + Dd.y * 2.0 + tau * 0.1) - 0.5) * 0.3;
  let n18 = fxN1(ac / 18.0 + Dd.y * 4.0 + tau * 0.15);
  var along = 0.8 + 0.2 * n18;
  if (fxRp() > 0.0) { along = mix(along, mix(0.78, 1.02, fxPeel(ac, tau, Dd.y)) * (0.93 + 0.14 * n18), fxRp()); }
  var dur = Cc.y;
  if (Dd.z > 0.5 && ${XK()}.z > 0.0) {
    let o = 100.0 - ac;
    along = mix(along, min(fxRunMask(o, tau + 0.3) * 1.05, 1.25), saturate(${XK()}.z));
    dur += 0.3 * saturate(${XK()}.z);
  }
  var env9 = smoothstep(-0.3, 1.5, ph) * (1.0 - smoothstep(dur - 2.0, dur + 0.5, ph));
  if (Dd.z > 0.5 && tau > 3.4) { env9 = max(env9, fxTail(tau)); }
  return env9 * Cc.w * (1.0 - smoothstep(0.65, 1.05, e)) * along * fxSpentFoam(tau, Dd.y);
}
fn fxLat(ac: f32, len: f32) -> f32 { let q = ac / len; let q2 = q * q; return exp(-q2 * q2 * 1.0) * (1.0 - 0.15 * saturate(q2)); }
fn fxAmp(ac: f32, B: vec4f, Dd: vec4f, K: vec4f, tau: f32) -> f32 {
  return B.z * (0.85 + 0.3 * fxN1(ac / 40.0 + Dd.y * 9.0)) * K.z * fxLat(ac, B.w) * fxLife(tau, Dd.x);
}
fn fxReach(ph: f32, ac: f32, tau: f32, K: vec4f, sd: f32) -> f32 {
  let n12 = fxN1(ac / 12.0 + sd + tau * 0.4);
  var sec = 0.75 + 0.4 * n12;
  if (fxRp() > 0.0) { sec = mix(sec, mix(0.48, 1.7, fxPeel(ac, tau, sd)) * (0.88 + 0.24 * n12), fxRp()); }
  if (${XK()}.z > 0.0 && fxT[4].z > 0.5) { return mix(K.x * mix(0.2, 0.6, smoothstep(0.0, 3.0, ph)) * sec, fxRunReach(vec4f(0.0, 100.0 - ac, tau + 0.3, 1.0)) * 1.15, saturate(${XK()}.z)); }
  return K.x * mix(0.2, 0.6, smoothstep(0.0, 3.0, ph)) * sec;
}
fn fxLean(ph: f32) -> f32 { return 0.1 + 0.25 * smoothstep(-3.0, 0.0, ph) * (1.0 - 0.4 * smoothstep(2.0, 7.0, ph)); }
fn fxOpen(p: vec2f, coast: f32, dir: vec2f) -> f32 {
  if (coast > 64.0) { return 1.0; }
  let a = dir * 30.0; let h = dir * 15.0; let x = vec2f(-dir.y, dir.x) * 16.0;
  let lo = -10.0; let hi = 40.0;
  var m = 2.0 * clamp(coast, lo, hi);
  m += clamp(shoreAt(p + a).x, lo, hi) + clamp(shoreAt(p - a).x, lo, hi);
  m += clamp(shoreAt(p + h + x).x, lo, hi) + clamp(shoreAt(p + h - x).x, lo, hi);
  m += clamp(shoreAt(p - h + x).x, lo, hi) + clamp(shoreAt(p - h - x).x, lo, hi);
  return smoothstep(-10.0, 22.0, m / 8.0);
}
fn fxHere(p: vec2f, coast: f32, Dd: vec4f) -> f32 {
  if (Dd.z > 0.5) { return smoothstep(8.0, 30.0, coast); }
  let G = ${LANE3};
  return fxOpen(p, coast, fxDir()) * fxSup(p).x * smoothstep(min(G.z, 14.0) - 4.0, min(G.z, 14.0) + 36.0, distance(p, G.xy));
}

fn fxSea(p: vec2f, coast: f32, full: bool) -> FxW {
  var o: FxW;
  let n = min(i32(fxT[0].x), ${MAXC});
  if (n == 0) { return o; }
  let sup = fxSup(p);
  for (var i = 0; i < ${MAXC}; i++) {
    if (i >= n) { break; }
    let A = fxT[1 + i * 4]; let B = fxT[2 + i * 4];
    let dir = A.zw; let acr = vec2f(-dir.y, dir.x);
    let r = p - A.xy;
    let ac = dot(r, acr); let tau = B.x; let c = B.y; let len = B.w;
    if (abs(ac) > len * 1.4) { continue; }
    let u0 = dot(r, dir) - c * tau;
    if (u0 > 110.0 || u0 < -130.0) { continue; }
    let Cc = fxT[3 + i * 4]; let Dd = fxT[4 + i * 4]; let sd = Dd.y;
    let onL = (1.0 - smoothstep(25.0, 60.0, abs(u0))) * select(1.0, 0.0, Dd.z > 0.5);
    let pl = p - dir * u0 * onL;
    let here = fxHere(pl, select(coast, shoreAt(pl).x, onL > 0.0), Dd);
    if (here <= 0.0) { continue; }
    let u = u0 + fxBend(ac, Dd);
    let life = fxLife(tau, Dd.x);
    let E = ${EXT('i')};
    let onset = fxOnset(ac, Cc, Dd, E.z);
    let ph = tau - onset;
    let K = fxKeys(ph, B.z);
    let brkOn = fxBrk(ph, ac, tau, Cc, Dd) * life * here * sup.y;
    let reach = fxReach(ph, ac, tau, K, sd) * E.y;
    let roll = brkOn * (1.0 - smoothstep(reach * 0.6, reach * 1.15, u)) * smoothstep(-K.y * mix(0.3, 0.12 + 0.3 * reach / K.x, fxRp()), -K.y * 0.05, u);
    if (Dd.z < 0.5) {
      let amp = fxAmp(ac, B, Dd, K, tau) * here;
      if (amp > 0.01) {
        let pr = fxProf(u, K);
        o.h += pr * amp;
        if (full) {
          let dh = (fxProf(u + 0.75, K) - fxProf(u - 0.75, K)) / 1.5 * amp;
          let ln = fxLean(ph);
          o.s += dir * dh / max(1.0 + ln * dh, 0.5); o.vy -= c * dh;
          o.lean += dir * max(pr, 0.0) * amp * ln;
        }
        let face = smoothstep(-1.0, 2.5, u) * (1.0 - smoothstep(K.x * 1.0, K.x * 2.2, u)) * saturate(amp / 3.5);
        let thin = fxG((u - K.x * 0.3) / (K.x * 0.4)) * saturate(amp / 5.0);
        o.face = max(o.face, face); o.thin = max(o.thin, thin);
        o.body = max(o.body, saturate(pr * amp / 4.0));
      }
    }
    o.roll = max(o.roll, roll);
    let M5 = fxT[${ST_I + 1}];
    if (full && i == 0 && M5.z > 0.0 && u < 30.0) {
      let s5 = fxSince();
      if (s5 > 0.0) {
        let lag = fxLag(ac, sd, Cc.z * 0.5, Dd.w);
        let on5 = smoothstep(lag + 0.1, lag + fxT[${ST_I}].z, s5) * smoothstep(0.0, 0.25, s5);
        let back = max(-u, 0.0) / c;
        let tp = tau - back;
        let e5 = abs(ac - Cc.z * 0.5) / Dd.w;
        let was5 = smoothstep(-0.3, 1.5, tp - onset) * (1.0 - smoothstep(Cc.y - 2.0, Cc.y + 0.5, tp - onset)) * Cc.w * (1.0 - smoothstep(0.65, 1.25, e5)) * fxLife(tp, Dd.x) * here * sup.y;
        let trail = 0.55 + 0.9 * fxN1(ac / 9.0 + sd * 3.3);
        let front = 1.0 - smoothstep(reach * 0.5, reach * 1.3 + 4.0, u);
        o.mat = was5 * on5 * front * exp(-back / (M5.w * trail)) * M5.z * mix(1.0, 0.5, smoothstep(1.0, 3.5, s5)) * (1.0 - smoothstep(100.0, 125.0, -u));
      }
    }
    if (u < 4.0 && Cc.w > 0.0) {
      let since = max(-u, 0.0) / c;
      let tp = tau - since;
      let was = fxBrk(tp - onset - 0.2, ac, tp, Cc, Dd) * fxLife(tp, Dd.x) * here * sup.y * ${LANE2}.w * (1.0 - smoothstep(0.0, 4.0, u)) * (1.0 - smoothstep(80.0, 110.0, -u));
      let wk = was * exp(-since / 2.6);
      o.wake = max(o.wake, wk);
      o.plume = max(o.plume, was * exp(-since / 5.5));
    }
  }
  return o;
}

fn fxFar(p: vec2f, t: f32, coast: f32) -> vec4f {
  let gain = ${LANE2}.z;
  if (gain <= 0.0) { return vec4f(0.0); }
  let W = vec2f(0.9406, 0.3402); let X = vec2f(-0.3402, 0.9406);
  let c = 13.1; let cellA = 110.0; let cellC = 110.0;
  let q = vec2f(dot(p, W), dot(p, X));
  let row = floor(q.y / cellC);
  let off = fxHash(row * 7.13) * cellA;
  let x = q.x - c * t + off;
  let col = floor(x / cellA);
  let id = row * 31.7 + col * 12.9;
  let h1 = fxHash(id); let h2 = fxHash(id + 3.3); let h3 = fxHash(id + 8.1);
  if (h1 > 0.75) { return vec4f(0.0); }
  let ac = q.y - (row + 0.5 + (h2 - 0.5) * 0.2) * cellC;
  let u = x - (col + 0.68) * cellA + 0.004 * ac * ac;
  let len = 26.0 + 14.0 * h3;
  let lat = fxLat(ac, len) * smoothstep(20.0, 80.0, coast) * (1.0 - fxLane(p)) * fxSup(p).x;
  if (lat < 0.01) { return vec4f(0.0); }
  let per = 8.0;
  let ph = fract((t + h2 * per) / per) * per - 3.0 - abs(ac) / 20.0;
  let env = smoothstep(-3.0, -1.0, ph) * (1.0 - smoothstep(3.0, 5.0, ph));
  let K = fxKeys(ph, 6.0);
  let amp = (4.0 + 3.0 * h3) * K.z * lat * env * gain;
  let edge = smoothstep(0.0, 20.0, u + 0.68 * cellA) * (1.0 - smoothstep(0.2 * cellA, 0.32 * cellA, u));
  let pr = fxProf(u, K);
  let dh = (fxProf(u + 1.5, K) - pr) / 1.5;
  let b = fxT[0].z;
  let on = smoothstep(-0.2, 0.7, ph) * (1.0 - smoothstep(3.0, 4.2, ph)) * b;
  let reach = K.x * mix(0.4, 1.1, smoothstep(0.0, 1.6, ph));
  let roll = on * lat * (1.0 - smoothstep(reach * 0.6, reach * 1.2, u)) * smoothstep(-12.0, -2.0, u);
  let since = max(-u, 0.0) / c;
  let was = smoothstep(0.0, 1.0, ph - since) * (1.0 - smoothstep(3.0, 4.2, ph - since)) * b;
  let wake = was * lat * exp(-since / 3.0) * (1.0 - smoothstep(-2.0, 4.0, u)) * edge;
  return vec4f(pr * amp * edge, dh * amp * edge, roll * min(gain, 1.0), wake * min(gain, 1.0));
}
`;

export const STRIKE_WGSL = /* wgsl */ `
fn fxCoveT(t: f32) -> bool { let k = ${XK(1)}.w; return select(t > 9.0, k > 2.5, k > 0.5); }
fn fxRel(a: f32) -> f32 { return a - 24.0 * floor((a + 12.0) / 24.0); }
fn fxStrike(p: vec2f, t: f32, focus: bool) -> vec4f {
  let W = vec2f(0.9406, 0.3402); let X = vec2f(-0.3402, 0.9406);
  var q = vec4f(-28.0, 40.0, 2.3, 0.0); var amp = vec3f(0.9, -5.0, 90.0);
  if (fxCoveT(t)) { q = vec4f(-20.0, -18.0, 14.2, 3.4); amp = vec3f(1.05, -15.0, 125.0); }
  if (focus) {
    let tau = fxRel(t - 7.3); let r = p - vec2f(-27.5, -6.6);
    let al0 = dot(r, W); let ac = dot(r, X) + 60.0;
    let bendA = 10.0 * sin(ac * 0.024 + 1.7) + 5.0 * sin(ac * 0.057 + 3.4 + 1.0) + 0.0012 * ac * ac;
    let u = al0 + bendA * smoothstep(0.0, 60.0, abs(ac) + 20.0) - 12.45 * tau;
    let aq = ac / 200.0; let K = exp(-aq * aq * aq * aq) * (1.0 - smoothstep(60.0, 200.0, al0)) * (1.0 - smoothstep(1.0, 4.0, tau));
    return vec4f(u, ac, tau, K);
  }
  let tau = fxRel(t - q.z); let r = p - q.xy;
  let al = dot(r, W); let ac = dot(r, X) - amp.y;
  let bendA = 11.0 * sin(ac * 0.027 + q.w) + 5.0 * sin(ac * 0.061 + 2.0 * q.w + 1.0) + 0.0016 * ac * ac;
  let u = al + bendA - 13.0 * tau;
  let aq = ac / amp.z; let K = exp(-aq * aq * aq * aq) * (1.0 - smoothstep(40.0, 150.0, al)) * smoothstep(-11.5, -7.0, tau) * (1.0 - smoothstep(1.0, 5.0, tau));
  return vec4f(u, ac, tau, K);
}
fn fxStrikeFoam(S: vec4f, coast: f32, focus: bool) -> vec4f {
  let u = S.x; let ac = S.y; let tau = S.z;
  let K = S.w * smoothstep(2.0, 20.0, coast) * fxT[0].z;
  if (K < 0.01) { return vec4f(0.0); }
  let seg = fxN1(ac / 26.0 + 3.0 + tau * 0.1);
  let onset = select(-3.5, -4.0, focus) + (seg - 0.5) * 2.5;
  let ph = tau - onset;
  let on = smoothstep(0.0, 1.0, ph) * (1.0 - smoothstep(2.0, 4.5, tau)) * mix(0.1, 1.0, smoothstep(0.3, 0.6, seg));
  let reach = mix(4.0, 13.0, smoothstep(0.0, 2.5, ph)) * (0.6 + 0.8 * fxN1(ac / 9.0 + tau * 0.5));
  let roll = on * (1.0 - smoothstep(reach * 0.5, reach * 1.15, u)) * smoothstep(-14.0, -3.0, u);
  let since = max(-u, 0.0) / 12.5;
  let segp = fxN1(ac / 26.0 + 3.0 + (tau - since) * 0.1);
  let was = smoothstep(0.0, 1.2, ph - since) * mix(0.35, 1.0, smoothstep(0.25, 0.6, segp));
  let wake = was * exp(-since / 3.0) * (1.0 - smoothstep(-4.0, 2.0, u));
  let face = smoothstep(0.0, 8.0, u) * (1.0 - smoothstep(25.0, 50.0, u));
  let thin = fxG((u - 10.0) / 12.0);
  return vec4f(roll, wake, face, thin) * K;
}
`;
