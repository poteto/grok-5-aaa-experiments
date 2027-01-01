import { common, STROKE } from './bark-lib.js';

export const FIG = 1.2;
export const figWgsl =
  common(FIG, FIG) +
  STROKE +
  /* wgsl */ `
struct Acc { col: vec3f, h: f32, r: f32 };
var<private> fgZone: f32;   //
var<private> fgWave: f32;

fn fgZoneAt(p: vec2f) -> f32 { return smoothstep(-0.35, 0.45, bkNoise(p, vec2f(0.3, 0.24), 21u) + 0.4 * bkNoise(p, vec2f(0.15, 0.1), 22u)); }
fn fgLentAt(p: vec2f) -> f32 { return smoothstep(-0.5, 0.5, bkNoise(p, vec2f(0.24, 0.2), 23u) + 0.4 * bkNoise(p, vec2f(0.12, 0.06), 24u)); }

//
fn fgSeams(A: ptr<function, Acc>, p: vec2f, tx: f32) -> f32 {
  let n = bkN(vec2f(0.24, 0.4)); let z = bkP / vec2f(n);
  let cx = i32(floor(p.x / z.x));
  var edge = 0.0;
  for (var i = -1; i <= 1; i++) {
    let col = cx + i; let kc = bkWrap(vec2i(col, 0), n).x;
    let off = st_h1(vec2i(kc, 3), 31u) * 5.0;
    let cy = i32(floor(p.y / z.y + off));
    for (var j = -1; j <= 1; j++) {
      let kk = bkWrap(vec2i(col, cy + j), n); let h = st_hash(kk, 32u);
      if (h.w > 0.55) { continue; }
      let c = vec2f((f32(col) + 0.3 + 0.4 * h.x) * z.x, (f32(cy + j) - off + 0.5) * z.y);
      let a = z.y * (0.25 + 0.3 * h.z);
      let t = (p.y - c.y) / a;
      if (abs(t) >= 1.0) { continue; }
      let h2 = st_hash(kk, 33u);
      //
      let wander = bkNoise(vec2f(c.x * 3.1, p.y), vec2f(0.1, 0.12), 34u) * 0.03 + bkNoise(vec2f(c.x * 1.7, p.y), vec2f(0.1, 0.04), 35u) * 0.008;
      let ax = c.x + (h2.x - 0.5) * 0.1 * t + wander;
      let gapN = bkNoise(vec2f(c.x * 2.3 + 0.5, p.y), vec2f(0.1, 0.08), 36u);
      let env = (1.0 - t * t) * smoothstep(-0.7, 0.5, gapN);
      let d = p.x - ax;
      let w = (0.006 + 0.008 * h2.w) * env * (0.8 + 0.5 * gapN);
      let g = bkStroke(d, w, tx, 0.4) * env;
      let sw = max(0.05, tx * 2.0);
      let sh = exp(-bkSq(d / sw)) * env;
      (*A).col -= vec3f(0.16, 0.18, 0.2) * g + 0.12 * sh;
      (*A).h -= 0.012 * sh + 0.002 * g;
      (*A).r += 0.08 * g;
      edge = max(edge, sh);
    }
  }
  return edge;
}

//
fn fgFolds(A: ptr<function, Acc>, p: vec2f, tx: f32, cell: vec2f, gap: f32, wid: f32, dep: f32, dark: f32, dens: f32, s: u32) {
  let k = st_fade(gap * 1.2, tx);
  if (k <= 0.0) { return; }
  let n = bkN(cell); let z = bkP / vec2f(n); let c = vec2i(floor(p / z));
  var cr = 0.0; var lip = 0.0; var hh = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let kk = bkWrap(c + vec2i(i, j), n); let h = st_hash(kk, s);
    if (h.w > dens) { continue; }
    let ctr = (vec2f(c + vec2i(i, j)) + 0.25 + 0.5 * h.xy) * z;
    let d = p - ctr;
    let a = z.x * (0.35 + 0.4 * h.z);
    if (abs(d.x) > a || abs(d.y) > z.y * 0.75) { continue; }
    if (h.w > dens * (0.25 + 1.0 * fgZoneAt(ctr))) { continue; }
    let h2 = st_hash(kk, s + 1u);
    let cnt = 2.0 + floor(h2.x * 3.0);
    let sp = min(gap * (0.8 + 0.4 * h2.y), z.y * 1.1 / cnt);
    let x = d.x / a;
    let bow = (h2.z - 0.5) * sp * 2.4 * (1.0 - x * x) + (h2.w - 0.5) * 0.16 * d.x;
    let y = (d.y - bow) / sp + cnt * 0.5;
    let row = floor(y);
    if (row < 0.0 || row >= cnt) { continue; }
    let rh = st_hash(vec2i(kk.x * 8 + i32(row), kk.y), s + 2u);
    let mid = 1.0 - abs((row + 0.5) / cnt * 2.0 - 1.0);
    let len = (0.35 + 0.5 * rh.x) * (0.6 + 0.4 * mid);
    let xr = (x - (rh.y - 0.5) * (1.0 - len) * 1.6) / len;
    if (abs(xr) >= 1.0) { continue; }
    let env = sqrt(1.0 - xr * xr);
    let f = (y - row - 0.5 + (rh.z - 0.5) * 0.3 + (rh.w - 0.5) * 0.3 * xr) * sp;
    let w = wid * (0.7 + 0.6 * rh.w) * env;
    let lim = 1.0 - smoothstep(0.36, 0.5, abs(y - row - 0.5));
    let g = bkStroke(f, w, tx, 0.5) * env * lim;
    let l = exp(-bkSq((f - sp * 0.2) / (sp * 0.16))) * env * lim;
    cr = max(cr, g * (0.45 + 0.55 * rh.z));
    lip = max(lip, l);
    hh += dep * (l * 0.7 - g);
  } }
  (*A).col -= vec3f(dark, dark * 1.04, dark * 1.1) * cr * k;
  (*A).col += vec3f(dark * 0.3) * lip * k;
  (*A).h += hh * k; (*A).r += (0.1 * cr - 0.08 * lip) * k;
}

//
fn fgLent(A: ptr<function, Acc>, p: vec2f, tx: f32, cell: vec2f, wid: f32, dens: f32, gain: f32, s: u32) {
  let k = st_fade(cell.y * 0.6, tx);
  if (k <= 0.0) { return; }
  let n = bkN(cell); let z = bkP / vec2f(n); let cy = i32(floor(p.y / z.y));
  let row = bkWrap(vec2i(0, cy), n).y; let rh = st_hash(vec2i(row, 7), s);
  let sh = rh.x * 3.0; let cx = i32(floor(p.x / z.x + sh));
  let lim = 1.0 - smoothstep(0.32, 0.5, abs(fract(p.y / z.y) - 0.5));
  var core = 0.0; var under = 0.0; var tone = 1.0;
  for (var i = -1; i <= 1; i++) {
    let kk = bkWrap(vec2i(cx + i, cy), n); let h = st_hash(kk, s + 1u);
    if (h.w > dens * 1.3) { continue; }
    let ctr = vec2f((f32(cx + i) - sh + 0.5 + (h.x - 0.5) * 0.5) * z.x, (f32(cy) + 0.5 + (rh.z - 0.5) * 0.2 + (h.y - 0.5) * 0.15) * z.y);
    let a = z.x * (0.18 + 0.4 * h.z * h.z);
    let d = p - ctr; let x = d.x / a;
    if (abs(x) >= 1.0) { continue; }
    if (h.w > dens * (0.15 + 1.15 * fgLentAt(ctr)) * (0.4 + 1.0 * rh.y)) { continue; }
    let h2 = st_hash(kk, s + 2u);
    let nb = floor(a / (wid * 2.2));
    let bead = mix(1.0, 0.6 + 0.4 * abs(cos((x * 0.5 + 0.5) * nb * 3.14159)), st_fade(wid * 3.0, tx) * step(1.5, nb));
    let b = wid * (0.75 + 0.5 * h2.x) * pow(1.0 - x * x, 0.5) * bead;
    let dy = d.y - d.x * (h2.y - 0.5) * 0.08;
    let c = bkStroke(dy, b, tx, 0.25);
    if (c > core) { core = c; tone = 0.7 + 0.6 * h2.w; }
    under = max(under, bkStroke(dy + b * 1.6, b * 0.7, tx, 0.2));
  }
  core *= lim; under *= lim * (1.0 - core);
  (*A).col += (vec3f(1.0, 0.95, 0.86) * tone * core - vec3f(0.4) * under) * gain * k;
  (*A).h += (core - 0.4 * under) * wid * 0.7 * k;
  (*A).r += 0.1 * core * k;
}

//
fn fgStretch(A: ptr<function, Acc>, p: vec2f, tx: f32, cell: vec2f, wid: f32, dens: f32, s: u32) {
  let k = st_fade(wid * 4.0, tx);
  if (k <= 0.0) { return; }
  let n = bkN(cell); let z = bkP / vec2f(n); let c = vec2i(floor(p / z));
  var m = 0.0; var rim = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let kk = bkWrap(c + vec2i(i, j), n); let h = st_hash(kk, s);
    if (h.w > dens) { continue; }
    let ctr = (vec2f(c + vec2i(i, j)) + 0.25 + 0.5 * h.xy) * z;
    var d = p - ctr; let a = z.y * (0.15 + 0.25 * h.z); let y = d.y / a;
    if (abs(y) >= 1.0 || abs(d.x) > z.x * 0.6) { continue; }
    if (h.w > dens * smoothstep(-0.1, 0.6, bkNoise(ctr, vec2f(0.2, 0.4), 25u))) { continue; }
    let h2 = st_hash(kk, s + 1u);
    //
    let kink = bkRow((y + h2.y * 4.0) * z.y * 6.0, z.y * 2.0, kk.x + kk.y * 64, s + 2u) - 0.5;
    let brk = smoothstep(0.3, 0.6, bkRow((y + h2.w * 4.0) * z.y * 6.0, z.y * 2.5, kk.x + kk.y * 64, s + 3u));
    d.x -= (h2.x - 0.5) * 0.5 * d.y + kink * wid * 4.0;
    let b = wid * (0.8 + 1.0 * h2.z) * (1.0 - y * y) * brk;
    if (b <= 1e-6) { continue; }
    m = max(m, bkStroke(d.x, b, tx, 0.2) * (0.5 + 0.5 * h2.w));
    rim = max(rim, bkStroke(abs(d.x) - b * 1.5, b * 0.5, tx, 0.1) * brk);
  } }
  (*A).col += (vec3f(-0.16, -0.21, -0.26) * m + 0.08 * rim * (1.0 - m)) * k;
  (*A).h += (-0.8 * m + 0.3 * rim) * wid * k;
}

//
struct Scar { push: f32, col: f32, h: f32, k: f32 };
fn fgScar(p: vec2f, tx: f32, cell: f32, r0: f32, r1: f32, dens: f32, s: u32) -> Scar {
  var o = Scar(0.0, 0.0, 0.0, 0.0);
  let n = bkN(vec2f(cell)); let z = bkP / vec2f(n); let c = vec2i(floor(p / z));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let kk = bkWrap(c + vec2i(i, j), n); let h = st_hash(kk, s);
    if (h.w > dens) { continue; }
    let ctr = (vec2f(c + vec2i(i, j)) + 0.3 + 0.4 * h.xy) * z;
    let R = mix(r0, r1, h.z); let d = p - ctr;
    if (abs(d.x) > R * 5.0 || abs(d.y) > R * 3.0) { continue; }
    let h2 = st_hash(kk, s + 1u);
    let e = st_rot((h2.x - 0.5) * 0.4) * d / vec2f(R * (1.5 + 0.8 * h2.y), R);
    let r = length(vec2f(e.x, e.y * (1.0 + 0.25 * abs(e.x)))) * (1.0 + 0.1 * sin(atan2(e.y, e.x + 1e-6) * 3.0 + h2.z * 6.0));
    let fall = 1.0 - smoothstep(0.6, 2.4, r);
    o.push += d.y / (abs(d.y) + R * 0.6) * fall * fall * R * 0.8;
    let aa = max(tx / R, 0.06);
    let inside = saturate((0.75 - r) / aa + 0.5);
    let ring = exp(-bkSq((r - 1.0) / max(0.22, aa)));
    let slit = bkStroke(e.y * R, R * 0.12 * saturate(1.0 - abs(e.x) * 1.6), tx, 0.3) * inside;
    o.col += -0.12 * inside - 0.15 * slit + 0.05 * ring;
    o.h += R * (0.18 * ring - 0.08 * inside - 0.08 * slit);
    o.k = max(o.k, inside);
  } }
  return o;
}

//
fn fgLichen(p: vec2f, tx: f32) -> vec3f {
  let n = bkN(vec2f(0.12)); let z = bkP / vec2f(n); let c = vec2i(floor(p / z));
  let lobe = bkFbm(p, vec2f(0.03), 3, tx, 201u);
  var best = vec3f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let kk = bkWrap(c + vec2i(i, j), n); let h = st_hash(kk, 210u);
    if (h.w > 0.5) { continue; }
    let ctr = (vec2f(c + vec2i(i, j)) + 0.25 + 0.5 * h.xy) * z;
    let d = p - ctr; let R = mix(0.02, 0.05, h.z * h.z);
    let dist = length(d);
    if (dist > min(R * 1.7, z.x * 0.75)) { continue; }
    if (h.w > 0.5 * smoothstep(0.0, 0.6, bkNoise(ctr, vec2f(0.4, 0.3), 203u))) { continue; }
    let h2 = st_hash(kk, 211u);
    let ang = atan2(d.y, d.x + 1e-6);
    let nl = 5.0 + floor(h2.x * 5.0);
    let sc = abs(sin(ang * nl + h2.y * 6.0 + lobe * 2.0));
    let rr = dist / R * (1.0 + 0.15 * sin(ang * 2.0 + h2.w * 6.0) + 0.1 * sin(ang * 3.0 + h.x * 6.0)) + lobe * 0.35 - 0.12 * sc * st_fade(R / 4.0, tx);
    let cv = st_cover((rr - 1.0) * R, max(tx, 0.0015));
    if (cv > best.x) {
      let rays = sin(ang * nl * 4.0 + lobe * 6.0) * smoothstep(0.4, 0.9, rr) * st_fade(R / 8.0, tx);
      best = vec3f(cv, mix(0.75, 1.1, smoothstep(0.2, 0.95, rr)) * (0.85 + 0.3 * h2.w) + 0.06 * rays + 0.1 * lobe, h2.z);
    }
  } }
  return best;
}

//
//
fn fgFlute(p: vec2f) -> vec3f {
  let w = p.x + bkNoise(p, vec2f(0.4, 0.6), 401u) * 0.1 + bkNoise(p, vec2f(0.2, 0.3), 402u) * 0.04;
  let live = smoothstep(-0.2, 0.7, bkNoise(p, vec2f(0.24, 0.4), 404u));
  //
  let u = w / bkP.x * 5.0 + 0.5 * sin(w / bkP.x * 12.566 + 1.0) + 0.3 * sin(w / bkP.x * 18.85 + 2.0);
  let f = fract(u); let e = 0.5 - abs(f - 0.5);
  let swell = sin(e * 3.14159);
  let groove = (1.0 - smoothstep(0.0, 0.14, e)) * live;
  let tone = bkNoise(vec2f(w, p.y), vec2f(0.24, 0.6), 403u);
  return vec3f((swell * 2.0 - 1.2) * (0.3 + 0.7 * live), groove, tone);
}

//
fn fgWeather(p: vec2f, tx: f32) -> vec2f {
  let rag = bkFbm(p, vec2f(0.06), 3, tx, 411u);
  let a = bkNoise(p, vec2f(0.24, 0.2), 412u) + 0.5 * bkNoise(p, vec2f(0.1, 0.1), 413u) + rag * 0.35;
  let aa = max(0.06, tx * 12.0);
  let crust = smoothstep(0.45 - aa, 0.45 + aa, a) * (0.75 + 0.25 * rag);
  let d = bkNoise(p, vec2f(0.15, 0.4), 414u) + 0.4 * bkNoise(p, vec2f(0.08, 0.2), 415u) + rag * 0.2;
  return vec2f(crust, smoothstep(0.3, 0.8, d));
}

fn detail(p0: vec2f, tx: f32, part: u32) -> Detail {
  var D = detailInit();
  let p = fract(p0 / bkP) * bkP;
  var A = Acc(vec3f(0.0), 0.0, 0.0);
  fgZone = fgZoneAt(p);
  fgWave = bkNoise(p, vec2f(0.2, 0.15), 11u) * 0.012 + bkNoise(p, vec2f(0.06, 0.06), 12u) * 0.002;

  //
  let grain = bkFbm(p + vec2f(fgWave * 2.0, 0.0), vec2f(0.05, 0.16), 3, tx, 15u);
  let fineG = bkFbm(p, vec2f(0.006, 0.02), 2, tx, 17u);
  A.col += vec3f(0.07) * grain + 0.06 * fineG; A.h += 0.0003 * fineG;
  A.h += 0.0015 * grain;

  let seam = fgSeams(&A, p, tx);
  //
  let far = mix(0.45, 1.0, smoothstep(0.0006, 0.003, tx));
  let Fl = fgFlute(p);
  A.col += (vec3f(1.0, 0.98, 0.95) * (0.22 * Fl.x + 0.2 * Fl.z) - vec3f(0.9, 1.0, 1.1) * 0.28 * Fl.y) * far;
  A.h += (0.02 * Fl.x - 0.004 * Fl.y) * far;
  var S2 = fgScar(p, tx, 0.15, 0.004, 0.008, 0.3, 45u);
  let S1 = fgScar(p, tx, 0.6, 0.03, 0.05, 0.6, 47u);
  S2 = Scar(S2.push + S1.push, S2.col + S1.col * 0.9 * far, S2.h + S1.h * 0.6 * smoothstep(0.0008, 0.003, tx), max(S2.k, S1.k));
  let q = vec2f(p.x, p.y + fgWave - S2.push);

  let farF = smoothstep(0.001, 0.003, tx);
  if (farF > 0.0) { fgFolds(&A, q, tx, vec2f(0.4, 0.3), 0.07, 0.014, 0.008 * farF, 0.4 * farF, 0.6, 56u); }
  fgFolds(&A, q, tx, vec2f(0.3, 0.2), 0.045, 0.009, 0.006, 0.5, 1.0, 51u);
  fgFolds(&A, q, tx, vec2f(0.12, 0.08), 0.014, 0.0024, 0.0025, 0.34, 0.8, 61u);
  fgFolds(&A, q, tx, vec2f(0.05, 0.03), 0.005, 0.0009, 0.0008, 0.3, 0.8, 66u);
  fgStretch(&A, p, tx, vec2f(0.06, 0.1), 0.005, 0.4, 71u);
  fgStretch(&A, p, tx, vec2f(0.02, 0.04), 0.0014, 0.5, 75u);
  fgLent(&A, q, tx, vec2f(0.1, 0.04), 0.006, 0.6, 0.45, 81u);
  fgLent(&A, q, tx, vec2f(0.024, 0.01), 0.0016, 1.0, 0.6, 91u);
  fgLent(&A, q, tx, vec2f(0.01, 0.0045), 0.0008, 1.1, 0.65, 96u);

  let sk = S2.k;
  A.col = A.col * (1.0 - 0.6 * sk) + vec3f(1.0, 1.02, 1.05) * S2.col;
  A.h = A.h * (1.0 - 0.5 * sk) + S2.h;
  //
  A.r += 0.12 * (fgZone - 0.5);

  //
  let c1 = bkCells(p + vec2f(fgWave, fgWave * 0.5), vec2f(0.05, 0.03), 1.0, 301u, false);
  var rank = c1.r.x;
  let k2 = st_fade(0.008, tx);
  if (k2 > 0.0) { let c2 = bkCells(p + fgWave * 0.3, vec2f(0.012, 0.008), 1.0, 311u, false); rank = mix(rank, saturate(c1.r.x * 0.6 + (c2.r.x - 0.5) * 0.6 + 0.2), k2); }

  let L = fgLichen(p, tx);
  if (L.x > 0.0) {
    var gr = 0.0; let ak = st_fade(0.004, tx);
    if (ak > 0.0) { let C = bkCells(p, vec2f(0.004), 0.9, 230u, false); gr = (saturate(1.0 - C.d / 0.003) - 0.4 + (C.r.x - 0.5) * 0.6) * ak; }
    let tint = mix(vec3f(0.36, 0.38, 0.36), vec3f(0.26, 0.33, 0.25), step(0.6, L.z));
    let cv = L.x * (1.0 - 0.7 * seam);
    A.col = mix(A.col, A.col * 0.3 + tint * (L.y + gr * 0.6), cv);
    A.h = mix(A.h, A.h * 0.4 + 0.0012 + gr * 0.0006, cv);
    A.r = mix(A.r, 0.2, cv);
  }

  let Wt = fgWeather(p, tx);
  A.col = mix(A.col, A.col * 0.6 + vec3f(0.95, 1.02, 0.92) * 0.38, Wt.x * (1.0 - 0.6 * Fl.y) * far);
  A.col -= vec3f(0.95, 1.0, 1.05) * 0.3 * Wt.y * far;
  A.r += 0.1 * Wt.x - 0.1 * Wt.y;
  D.color = clamp(1.0 + (max(vec3f(1.0) + A.col - 0.02, vec3f(0.15)) - 1.0) * 0.6, vec3f(0.4), vec3f(2.0));
  D.height = A.h; D.rough = A.r;
  D.variance = (1.0 - st_fade(0.004, tx)) * 0.02;
  D.metal = rank;
  return D;
}
`;
