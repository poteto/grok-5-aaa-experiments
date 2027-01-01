const SHARED = /* wgsl */ `
fn n1(p: vec2f, size: f32, s: u32) -> f32 { return nz(p, vec2f(size), s); }
fn cover(d: f32, tx: f32) -> f32 { return sat(0.5 - d / tx); }

//
struct Fx { tone: f32, warm: f32, h: f32, r: f32, m: f32, g: f32, c: f32 };
fn fx0() -> Fx { return Fx(1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0); }
fn dome(x: f32) -> f32 { return sqrt(sat(1.0 - x * x)); }
fn warp2(p: vec2f, size: f32, s: u32) -> vec2f { return vec2f(n1(p, size, s), n1(p + 31.7, size, s + 1u)); }
//
fn along(x: f32, lane: i32, n: i32, s: u32) -> f32 {
  let q = x / PER * f32(n); let i = i32(floor(q)); let f = q - floor(q); let w = f * f * (3.0 - 2.0 * f);
  return mix(hf(vec2i(((i % n) + n) % n, lane), s), hf(vec2i((((i + 1) % n) + n) % n, lane), s), w);
}

//
struct Wv { h: f32, over: f32, across: f32, len: f32, id: vec4f, lane: i32, crown: f32, gap: f32 };
fn overAt(i: vec2i, n: i32, tw: i32) -> f32 {
  let w = wr(i, vec2i(n)); return select(0.0, 1.0, ((w.x + w.y) % tw) < tw / 2);
}
fn crimp(t: f32, lane: i32, n: i32, tw: i32, vert: bool) -> f32 {
  let a = t - 0.5; let i = i32(floor(a)); let f = a - floor(a); let w = f * f * (3.0 - 2.0 * f);
  if (vert) { return mix(overAt(vec2i(lane, i), n, tw), overAt(vec2i(lane, i + 1), n, tw), w); }
  return 1.0 - mix(overAt(vec2i(i, lane), n, tw), overAt(vec2i(i + 1, lane), n, tw), w);
}
fn woven(p: vec2f, n: i32, tw: i32, fill: f32, slub: f32, boxy: f32, s: u32) -> Wv {
  let z = PER / f32(n); let q = p / z; let i = vec2i(floor(q));
  var r: Wv; r.h = -1.0; r.gap = 1.0;
  for (var k = 0; k < 6; k++) {
    let vert = k < 3; let o = k % 3 - 1;
    let lane = select(i.y, i.x, vert) + o; let lw = ((lane % n) + n) % n;
    let t = select(q.x, q.y, vert); let sd = s + select(0u, 50u, vert);
    let id = hv(vec2i(lw, 3), sd);
    let sl = along(t * z, lw, max(n / 10, 3), sd + 1u) - 0.5;
    let sl2 = along(t * z, lw, max(n / 3, 4), sd + 2u) - 0.5;
    let cr = crimp(t, lane, n, tw, vert);
    let wid = fill * (1.0 + (id.x - 0.5) * slub * 0.6 + (sl * 1.3 + sl2 * 0.5) * slub) * (0.94 + 0.1 * cr);
    let ctr = f32(lane) + 0.5 + (id.y - 0.5) * 0.5 * slub * 0.4 + sl * slub * 0.3;
    let a = (select(q.y, q.x, vert) - ctr) * 2.0 / min(wid, 1.5);
    if (abs(a) >= 1.0) { continue; }
    let prof = mix(dome(a), sat((1.0 - abs(a)) * 7.0) * (0.8 + 0.2 * (1.0 - a * a)), boxy);
    let h = cr * mix(0.6, 0.42, boxy) + prof * (mix(0.4, 0.3, boxy) + sl * slub * 0.5) - (1.0 - prof) * 0.25 + boxy * 0.2;
    r.gap = 0.0;
    if (h > r.h) {
      r.h = h; r.over = select(0.0, 1.0, vert); r.across = a; r.len = t * z; r.id = id;
      r.lane = lw + select(0, 4096, vert); r.crown = cr;
    }
  }
  if (r.gap > 0.5) { r.h = -0.2; }
  return r;
}

//
fn scr(p: vec2f, n: i32, ang: f32, spread: f32, len: f32, w: f32, prob: f32, count: i32, bow: f32, tx: f32, s: u32) -> vec3f {
  let z = PER / f32(n); let i = vec2i(floor(p / z)); var r = vec3f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let id = wr(c, vec2i(n)); let h = hv(id, s);
      if (h.w > prob) { continue; }
      let o = p - (vec2f(c) + 0.2 + h.xy * 0.6) * z;
      let l = rot(-(ang + (h.z - 0.5) * 2.0 * spread)) * o;
      let hl = min(len, z * 1.6) * 0.5;
      if (abs(l.x) > hl * 1.25 || abs(l.y) > z * 0.6) { continue; }
      let bw = (fract(h.y * 5.1 + h.x * 3.3) - 0.5) * 2.0 * bow;
      for (var k = 0; k < count; k++) {
        let g = hv(id, s + 31u + u32(k));
        let ll = hl * (0.4 + 0.6 * g.z); let t = (l.x - (g.y - 0.5) * hl * 0.4) / ll;
        if (abs(t) >= 1.0) { continue; }
        let env = sqrt(1.0 - t * t);
        let d = l.y - (g.x - 0.5) * z * 0.45 * select(1.0, 0.0, count == 1) - bw * hl * (t * t - 0.4);
        let ww = w * (0.5 + g.w) * (0.3 + 0.7 * env);
        let v = line(d, ww, tx) * (0.55 + 0.45 * fract(g.w * 7.7));
        if (v > r.x) { r.x = v; r.z = fract(g.x * 9.1 + g.z * 4.3); }
        r.y = max(r.y, line(abs(d) - ww * 1.1, ww, tx) * env);
      }
    } }
  return r;
}

//
fn grains(p: vec2f, n: i32, r0: f32, r1: f32, prob: f32, ang: f32, tx: f32, s: u32) -> vec4f {
  let z = PER / f32(n); let q = p / z; let i = vec2i(floor(q)); let f = q - floor(q);
  var r = vec4f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = vec2i(x, y); let id = wr(i + c, vec2i(n)); let h = hv(id, s);
      if (h.w > prob) { continue; }
      let g = hv(id, s + 3u);
      let o = rot(g.x * TAU) * ((f - (vec2f(c) + 0.15 + h.xy * 0.7)) * z);
      let rad = mix(r0, r1, h.z * h.z);
      let e = o / vec2f(rad * (1.0 + 0.5 * g.y * ang), rad);
      var k = 1.0;
      if (ang > 0.0) {
        let an = atan2(e.y, e.x); let sides = 4.0 + floor(g.z * 4.0);
        let an2 = an + 0.5 * sin(an * 2.0 + g.w * 6.0) + 0.25 * sin(an * 3.0 + h.x * 9.0);
        k = mix(1.0, cos(PI / sides) / cos((fract(an2 / TAU * sides) - 0.5) * TAU / sides) * 1.15 * (1.0 + 0.12 * sin(an * 3.0 + g.y * 7.0)), ang);
      }
      let d = (length(e) / k - 1.0) * rad;
      let cv = cover(d, tx);
      if (cv > r.x) { r = vec4f(cv, dome(1.0 - sat(-d / rad)), g.w, h.w / max(prob, 1e-3)); }
    } }
  return r;
}
`;
const TWIST = /* wgsl */ `//
fn twist(across: f32, len: f32, turns: i32, ph: f32, plies: f32) -> f32 {
  let a = asin(clamp(across, -0.98, 0.98)) / PI;
  let t = len / PER * f32(turns) + a * plies * 0.5 + ph;
  return abs(fract(t) - 0.5) * 2.0;
}
`;
export const CLOSE = {
  yarn:
    SHARED +
    TWIST +
    /* wgsl */ `//
fn gCloth(p: vec2f, tx: f32) -> Fx {
  var o = fx0();
  let n = 48;
  let q = p + warp2(p, 16.0, 11u) * 0.12;
  let w = woven(q, n, 2, 1.0, 0.4, 0.0, 20u);
  let k = fade(1.25, tx);
  let kf = fade(0.35, tx);
  let tw = twist(w.across, w.len, 60, w.id.z, 2.0);
  let ply = mix(0.5, sqrt(tw), kf);
  let fib = mix(0.5, along(w.len * 1.0 + w.across * 0.4, w.lane * 8 + i32(floor((w.across + 1.0) * 3.0 + w.len * 2.0)) % 64, 40, 31u), kf);
  let h = w.h + (ply - 0.5) * 0.10 + (fib - 0.5) * 0.05;
  let dye = (w.id.w - 0.5) * 0.34 + (along(w.len, w.lane, 5, 33u) - 0.5) * 0.3;
  let slub = ss(0.72, 0.95, along(w.len, w.lane, 6, 34u));
  var tone = 0.40 + 0.75 * sat(h) + dye * 0.8 + (ply - 0.6) * 0.16 + (fib - 0.5) * 0.14 + (w.over - 0.5) * 0.10 + slub * 0.10;
  var H = h * 0.55 + slub * 0.12;
  //
  let nep = grains(p, 14, 0.25, 0.6, 0.35, 0.6, tx, 40u);
  H = max(H, nep.x * (0.4 + nep.y * 0.35)); tone = mix(tone, 1.18 + nep.z * 0.15, nep.x * 0.8);
  //
  let f1 = scr(p, 10, 0.4, 3.1, 5.0, 0.09, 0.8, 2, 0.35, tx, 41u);
  let f2 = scr(p + 7.0, 16, 1.9, 3.1, 3.0, 0.08, 0.7, 1, 0.4, tx, 42u);
  let fz = max(f1.x, f2.x);
  tone = mix(tone, 1.25, fz * 0.7); H += fz * 0.08;
  o.tone = mix(1.0, tone, k); o.h = H * 1.3 * k; o.r = (0.5 - sat(h)) * 0.1 * k;
  o.m = w.over; o.g = sat(h);
  o.warm = (0.5 - sat(h)) * 0.12 * k;
  return o;
}
`,
  sack:
    SHARED +
    /* wgsl */ `//
fn gSack(p: vec2f, tx: f32) -> Fx {
  var o = fx0();
  let n = 32; let z = PER / f32(n);
  let k = fade(z, tx); let kf = fade(0.6, tx);
  let q = p + warp2(p, 27.0, 71u) * 0.15;
  let w = woven(q, n, 2, 0.93, 0.14, 1.0, 72u);
  //
  let a = w.across; let nl = 4.0 + floor(w.id.x * 3.0);
  let sq2 = (a * 0.5 + 0.5) * nl + along(w.len, w.lane, 8, 73u) * 0.8;
  let si = i32(floor(sq2)); let sf = fract(sq2) - 0.5;
  let sr = hv(vec2i(si, w.lane), 74u);
  let stri = (sr.x - 0.5) * kf;
  let groove = line((0.5 - abs(sf)) * z / nl, 0.12, tx) * kf;
  let fine = sin(a * 40.0 + w.id.y * 9.0) * fade(0.2, tx);
  //
  let splitOn = step(0.6, w.id.z) * ss(0.35, 0.5, along(w.len, w.lane, 5, 75u));
  let sp = line((a - (w.id.w - 0.5)) * z * 0.5, 0.28, tx) * splitOn;
  let foldOn = step(w.id.z, 0.18);
  let fa = a * sign(w.id.w - 0.5);
  let fold = ss(0.15, 0.3, fa) * foldOn;
  let foldE = line((fa - 0.15) * z * 0.5, 0.2, tx) * foldOn;
  let edge = ss(0.7, 1.0, abs(a));
  let sheen = (w.id.x - 0.5);
  let run = along(w.len, w.lane, 5, 78u) - 0.5;
  let cr = ss(0.15, 0.85, w.crown);
  var H = cr * 0.7 + (1.0 - a * a) * 0.2 + stri * 0.10 - groove * 0.06 - sp * 0.3 + fold * 0.2 - edge * 0.25;
  var T = 0.66 + 0.42 * cr + (w.id.y - 0.5) * 0.22 + run * 0.16 + (w.over - 0.5) * 0.16 + stri * 0.22 - groove * 0.12 + fine * 0.03 - sp * 0.5 - edge * 0.3 + fold * 0.1 - foldE * 0.3;
  if (w.gap > 0.5) { T = 0.42; H = -0.35; }
  //
  let fb1 = scr(p, 8, 0.1, 0.5, 10.0, 0.22, 0.5, 2, 0.25, tx, 76u);
  let fb2 = scr(p + 13.0, 8, 1.6, 0.5, 9.0, 0.2, 0.4, 1, 0.3, tx, 77u);
  let fz = max(fb1.x, fb2.x);
  T = mix(T, 1.25, fz * 0.8); H += fz * 0.2;
  o.tone = mix(1.0, T, k); o.h = H * k;
  o.r = ((w.over - 0.5) * 0.18 + sheen * 0.16 + stri * 0.14 + (1.0 - cr) * 0.1 + fz * 0.2) * k;
  o.m = w.over; o.g = cr;
  o.warm = (1.0 - cr) * 0.2 * k;
  return o;
}
`,
  jute:
    SHARED +
    TWIST +
    /* wgsl */ `//
fn gJute(p: vec2f, tx: f32) -> Fx {
  var o = fx0();
  let n = 30; let z = PER / f32(n);
  let k = fade(z, tx); let kf = fade(0.5, tx);
  let q = p + warp2(p, 15.0, 93u) * 0.4;
  let w = woven(q, n, 2, 0.8, 0.35, 0.0, 94u);
  let tw = twist(w.across, w.len, 30, w.id.z, 3.0);
  let ply = mix(0.55, sqrt(tw), kf);
  let fib = mix(0.5, along(w.len + w.across * 1.5, w.lane * 16 + i32(floor((w.across + 1.0) * 5.0 + w.len * 0.7)) % 256, 30, 95u), kf);
  var H = w.h * 1.3 + (ply - 0.5) * 0.25 + (fib - 0.5) * 0.12;
  var T = 0.5 + 0.75 * sat(w.h) + (w.id.w - 0.5) * 0.3 + (ply - 0.6) * 0.25 + (fib - 0.5) * 0.3;
  if (w.gap > 0.5) { T = 0.4; H = -0.4; }
  let hair = max(scr(p, 10, 0.4, 3.1, 8.0, 0.14, 0.9, 3, 0.4, tx, 96u).x, scr(p + 5.0, 14, 1.9, 3.1, 5.0, 0.12, 0.8, 2, 0.4, tx, 97u).x);
  T = mix(T, 1.25, hair * 0.7); H = max(H, hair * 0.6);
  o.tone = mix(1.0, T, k); o.h = H * k; o.m = w.over; o.g = sat(w.h);
  o.warm = (0.6 - sat(w.h)) * 0.3 * k;
  return o;
}
`,
  fibre: /* wgsl */ `
struct Fx { tone: f32, h: f32, g: f32 };
fn fx0() -> Fx { return Fx(1.0, 0.0, 0.0); }
//
fn dashes(p: vec2f, size: vec2f, wid: f32, lenK: f32, prob: f32, tx: f32, s: u32) -> vec4f {
  let n = cells(size); let z = cellSz(size);
  let y = p.y / z.y; let li = i32(floor(y)); let lw = wr(vec2i(0, li), n).y;
  let x = p.x / z.x + hf(vec2i(lw, 5), s) * 16.0; let si = i32(floor(x));
  let r = hv(wr(vec2i(si, li), n), s);
  if (r.x > prob) { return vec4f(0); }
  let L = z.x * lenK * (0.25 + 0.75 * r.y * r.y + 0.1);
  let Lc = min(L, z.x);
  let cx = (fract(x) * z.x - (Lc * 0.5 + (z.x - Lc) * r.z)) / (Lc * 0.5);
  if (abs(cx) >= 1.0) { return vec4f(0); }
  let w = wid * (0.55 + 0.9 * r.w) * sqrt(max(1.0 - cx * cx * cx * cx, 0.0)) ;
  let cy = (fract(y) - 0.5 - (fract(r.w * 7.7) - 0.5) * 0.5) * z.y;
  let cv = line(cy, w, tx);
  let a = clamp(cy / max(w * 0.5, 1e-4), -1.0, 1.0);
  return vec4f(cv, cv * sqrt(1.0 - a * a), fract(r.z * 13.1 + r.y * 3.3), cx);
}
//
fn vessels(p: vec2f, size: vec2f, wid: f32, prob: f32, tx: f32, s: u32) -> vec3f {
  let n = cells(size); let z = cellSz(size);
  let y = p.y / z.y; let li = i32(floor(y)); let lw = wr(vec2i(0, li), n).y;
  let x = p.x / z.x + hf(vec2i(lw, 5), s) * 16.0; let si = i32(floor(x));
  let r = hv(wr(vec2i(si, li), n), s);
  if (r.x > prob) { return vec3f(0); }
  let L = z.x * (0.15 + 0.85 * r.y * r.y);
  let Lc = min(L, z.x * 0.98);
  let cx = (fract(x) * z.x - (Lc * 0.5 + (z.x - Lc) * r.z)) / (Lc * 0.5);
  if (abs(cx) >= 1.0) { return vec3f(0); }
  let end = (1.0 - abs(cx)) * Lc * 0.5;
  let w0 = wid * (0.6 + 0.8 * r.w);
  let wob = 0.8 + 0.3 * sin(p.x * 2.3 + r.z * 40.0) * sin(p.x * 0.9 + r.w * 20.0);
  let w = w0 * wob * sqrt(sat(end / (w0 * 2.5)));
  let cy = (fract(y) - 0.5 - (fract(r.w * 7.7) - 0.5) * 0.4) * z.y;
  let cv = line(cy, w, tx);
  let a = clamp(cy / max(w * 0.5, 1e-4), -1.0, 1.0);
  return vec3f(cv, cv * sqrt(1.0 - a * a), fract(r.z * 13.1 + r.y * 3.3));
}
//
fn split(p: vec2f, size: vec2f, wid: f32, prob: f32, tx: f32, s: u32) -> vec2f {
  let n = cells(size); let z = cellSz(size);
  let y = p.y / z.y; let li = i32(floor(y)); let lw = wr(vec2i(0, li), n).y;
  let x = p.x / z.x + hf(vec2i(lw, 5), s) * 16.0; let si = i32(floor(x));
  let r = hv(wr(vec2i(si, li), n), s);
  if (r.x > prob) { return vec2f(0); }
  let L = z.x * (0.3 + 0.65 * r.y);
  let cx = (fract(x) * z.x - (L * 0.5 + (z.x - L) * r.z)) / (L * 0.5);
  if (abs(cx) >= 1.0) { return vec2f(0); }
  let env = pow(1.0 - abs(cx + 0.3 * (1.0 - cx * cx)), 0.8);
  let w = wid * (0.5 + r.w) * max(env, 0.0);
  let cy = (fract(y) - 0.5) * z.y + (fract(r.z * 9.1) - 0.5) * z.y * 0.3;
  return vec2f(line(cy, w, tx), line(cy - w - 0.3, 0.6, tx) * max(env, 0.0));
}

//
fn gFibre(p: vec2f, tx: f32) -> Fx {
  var o = fx0();
  let q = p + vec2f(0.0, nz(p, vec2f(25.0, 4.0), 201u) * 0.6 + nz(p, vec2f(6.0, 1.5), 204u) * 0.12);
  let band = nz(q, vec2f(62.5, 6.25), 209u);
  let sub = nz(q, vec2f(40.0, 1.1), 203u) * 0.6 + nz(q, vec2f(20.0, 2.6), 206u) * 0.6;
  let strand = ss(0.2, 0.4, sub);
  var dens = band * 0.35 + sub * 0.35 + strand * 0.3;
  var h = sub * 0.08 + strand * 0.08 + band * 0.1;
  let a = dashes(q, vec2f(16.0, 0.5), 0.4, 1.0, 0.95, tx, 211u);
  let b = dashes(q + vec2f(3.1, 0.2), vec2f(9.0, 0.35), 0.28, 1.0, 0.85, tx, 212u);
  let c3 = dashes(q + vec2f(1.3, 0.5), vec2f(30.0, 1.0), 0.7, 1.0, 0.7, tx, 213u);
  let v = (a.z - 0.5) * a.x + (b.z - 0.5) * b.x * 0.8 + (c3.z - 0.5) * c3.x * 0.9;
  dens += v * 0.7; h += (a.y - 0.3) * 0.05 + (b.y - 0.25) * 0.03 + (c3.y - 0.2) * 0.06;
  let vd = ss(-0.3, 0.5, nz(q, vec2f(25.0, 5.0), 220u)) * 0.8;
  let v1 = vessels(q, vec2f(14.0, 0.8), 0.6, vd, tx, 221u);
  let v2 = vessels(q + vec2f(2.3, 0.31), vec2f(6.5, 0.6), 0.4, max(vd * 0.9, 0.15), tx, 222u);
  let ves = max(v1.x * (0.65 + 0.35 * v1.z), v2.x * 0.85);
  let ck = split(q + 3.0, vec2f(25.0, 6.25), 0.5, 0.08, tx, 243u).x;
  dens += ves * 1.3 + ck * 1.5; h -= v1.y * 0.25 + v2.y * 0.15 + ck * 0.3;
  o.tone = exp(-0.8 * dens); o.h = h; o.g = sat(max(ves, ck));
  return o;
}
`,
};
