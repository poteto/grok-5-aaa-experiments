export const UNIT = 0.012;
export const SPAN = [8, 16];
export const TEXEL = UNIT / 120;
export const LEVELS = 5;

export const STRIPS = { net: [0, 6, 16], fern: [6, 1.25, 16], strap: [7.25, 0.75, 16] };
export const GUARD = 0.1;

const MEAN = [
  [-0.004, 0.01, -0.004],
  [-0.008, -0.006, -0.008],
  [0, 0, 0],
];

const f = (v) => (+v).toFixed(5);

export const veinWgsl = /* wgsl */ `
const LU = ${f(UNIT)};
const LN = 16;
const LTAU = 6.2831853;
const SKEW = 0.7;

fn lw(i: i32, n: i32) -> i32 { return ((i % n) + n) % n; }
fn lr(a: i32, b: i32, s: u32) -> vec4f { return st_hash(vec2i(a, b), s); }
fn l1(a: i32, b: i32, s: u32) -> f32 { return st_h1(vec2i(a, b), s); }
fn sq(x: f32) -> f32 { return x * x; }

fn ln1(x: f32, n: i32, k: i32, s: u32) -> f32 {
  let i = floor(x); let t = x - i; let u = t * t * (3.0 - 2.0 * t);
  return mix(l1(lw(i32(i), n), k, s), l1(lw(i32(i) + 1, n), k, s), u) * 2.0 - 1.0;
}
fn ln2(p: vec2f, n: i32, s: u32) -> f32 {
  let i = floor(p); let t = p - i; let c = vec2i(i); let u = t * t * (3.0 - 2.0 * t);
  let y0 = lw(c.y, n); let y1 = lw(c.y + 1, n);
  let a = dot(st_grad(vec2i(c.x, y0), s), t); let b = dot(st_grad(vec2i(c.x + 1, y0), s), t - vec2f(1, 0));
  let d = dot(st_grad(vec2i(c.x, y1), s), t - vec2f(0, 1));
  let e = dot(st_grad(vec2i(c.x + 1, y1), s), t - vec2f(1, 1));
  return 1.4 * mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}

fn lv(d: f32, w: f32, tx: f32, hold: f32) -> f32 {
  let ww = max(w, tx * 0.5);
  return saturate((ww - abs(d)) / max(tx, w * 0.7) + 0.5) * mix(w / ww, 1.0, hold);
}
fn seen(size: f32, tx: f32) -> f32 { return smoothstep(2.5, 6.0, size / tx); }
fn dome(d: f32, r: f32) -> f32 { let t = saturate(d / r); return 1.0 - (1.0 - t) * (1.0 - t); }

struct Net { e: f32, o: vec2f, id: vec4f };
fn lnet(p: vec2f, n: i32, jit: f32, s: u32) -> Net {
  let c = vec2i(floor(p)); let t = p - floor(p);
  var best = 9.0; var bo = vec2f(0.0); var bc = vec2i(0); var bg = vec2i(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = vec2i(i, j); let k = vec2i(c.x + i, lw(c.y + j, n)); let h = st_hash(k, s);
      let o = vec2f(g) + 0.5 + (h.xy - 0.5) * jit - t; let d = dot(o, o);
      if (d < best) { best = d; bo = o; bc = k; bg = g; } } }
  var e = 9.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = bg + vec2i(i, j); if (i == 0 && j == 0) { continue; }
      let h = st_hash(vec2i(c.x + g.x, lw(c.y + g.y, n)), s); let o = vec2f(g) + 0.5 + (h.xy - 0.5) * jit - t;
      e = min(e, dot(0.5 * (bo + o), normalize(o - bo)));
    }
  }
  return Net(e, -bo, st_hash(bc, s + 77u));
}

struct Out { h: f32, alb: f32, tr: f32, gl: f32, ro: f32, v: f32 };

fn bend(k: i32, x: f32, A: f32, s: u32) -> f32 {
  let kk = lw(k, LN); let r = lr(kk, 3, s); let a = x / A;
  let own = (r.x - 0.5) * 0.2 * smoothstep(0.0, 0.6, a) + (r.y - 0.5) * 0.2 * a * a;
  return own + 0.03 * sin(x * 2.3 + r.z * LTAU) * smoothstep(0.0, 0.3, a) - 0.3 * a * a * a * a;
}

fn rung(i: i32, k: i32, t: f32, pitch: f32, s: u32) -> f32 {
  let r = lr(i, k, s + 11u);
  let c = t - 0.5;
  let kink = ln1(t * 3.0 + r.w * 30.0, 64, i * 16 + k, s + 12u) * 0.22;
  return (f32(i) + (r.x - 0.5) * 0.5 + (r.y - 0.5) * 0.7 * c - (0.4 + 0.8 * r.z) * c * c + kink) * pitch;
}

fn broad(x: f32, y: f32, A: f32, tx: f32, s: u32) -> Out {
  var o = Out(0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let a = x / A;
  var k = i32(floor(y));
  var y0 = f32(k) + bend(k, x, A, s); var y1 = f32(k + 1) + bend(k + 1, x, A, s);
  if (y < y0) { k -= 1; y1 = y0; y0 = f32(k) + bend(k, x, A, s); }
  else if (y >= y1) { k += 1; y0 = y1; y1 = f32(k + 1) + bend(k + 1, x, A, s); }
  let gap = y1 - y0; let t = saturate((y - y0) / gap);
  let kk = lw(k, LN);
  let G = lr(kk, 7, s);
  let d0 = y - y0; let d1 = y1 - y; let d = min(d0, d1);
  let V = lr(select(kk, lw(k + 1, LN), d1 < d0), 9, s);

  let w2 = mix(0.06, 0.02, pow(a, 0.8)) * (0.85 + 0.3 * V.x);
  let end = 0.88 + 0.2 * V.y;
  let reach = 1.0 - smoothstep(end - 0.25, end, a);
  let sec = lv(d, w2, tx, 0.4) * reach * (0.85 + 0.15 * V.z);
  let root = smoothstep(0.02, 0.2, a);

  let il = 0.2 + 0.3 * G.x;
  let di = (t - 0.5 - 0.04 * sin(x * 3.0 + G.z * 6.0)) * gap;
  let iw = (1.0 - smoothstep(il * 0.4, il, a)) * step(0.45, G.y);
  let inter = lv(di, 0.022 * (0.4 + 0.6 * iw), tx, 0.2) * iw;

  let xr = x + (t - 0.5) * gap * SKEW;
  let pitch = 0.55 + 0.15 * G.w;
  let xs = xr + G.z * 3.0;
  var i = i32(floor(xs / pitch));
  var r0 = rung(i, kk, t, pitch, s); var r1 = rung(i + 1, kk, t, pitch, s);
  if (xs < r0) { i -= 1; r1 = r0; r0 = rung(i, kk, t, pitch, s); }
  else if (xs >= r1) { i += 1; r0 = r1; r1 = rung(i + 1, kk, t, pitch, s); }
  let e0 = max(xs - r0, 0.0); let e1 = max(r1 - xs, 0.0); let e = min(e0, e1);
  let R = lr(select(i, i + 1, e1 < e0), kk, s + 21u);
  let B = lr(i, kk, s + 22u);
  let on3 = smoothstep(0.05, 0.2, a) * (1.0 - 0.5 * smoothstep(0.8, 1.0, a));
  let k3 = seen(pitch, tx) * on3;
  let thin = mix(1.0, 0.35 + 0.65 * smoothstep(0.0, 0.35, abs(t - 0.3 - 0.4 * R.z)), step(0.5, R.w));
  let rs = (0.55 + 0.45 * R.y) * thin;
  let w3 = (0.014 + 0.008 * R.x) * (1.0 + 0.7 * exp(-d * 10.0));
  let ter = lv(e, w3, tx, 0.5) * rs * k3;
  let crease = exp(-sq(e / max(0.08, tx))) * rs * k3;

  let off = vec2f(f32(kk) * 17.3, f32(kk) * 5.1);
  var n4 = 0.0; var q4 = 0.0; var c4 = 0.0;
  let z4 = 0.3; let k4 = seen(z4, tx) * on3;
  if (k4 > 0.0) {
    let N4 = lnet(vec2f(xr, t * gap * 1.15) / z4 + off, 4096, 0.9, s + 25u);
    n4 = lv(N4.e * z4, 0.011, tx, 0.35) * k4;
    q4 = (dome(N4.e, 0.45) - 0.58) * k4; c4 = (N4.id.x - 0.5) * k4;
  }
  var n5 = 0.0; var q5 = 0.0; var c5 = 0.0;
  let z5 = 0.12; let k5 = seen(z5, tx);
  if (k5 > 0.0) {
    let N5 = lnet(vec2f(xr, t * gap) / z5 + off, 4096, 0.85, s + 31u);
    let dir = vec2f(cos(N5.id.y * LTAU), sin(N5.id.y * LTAU));
    let fr = st_seg(N5.o, dir * 0.7, -dir * 0.1).x;
    n5 = max(lv(N5.e * z5, 0.0065, tx, 0.2), lv(fr * z5, 0.005, tx, 0.0) * step(0.6, N5.id.z) * 0.8) * k5;
    q5 = (dome(N5.e, 0.42) - 0.6) * k5; c5 = (N5.id.x - 0.5) * k5;
  }

  let cush = dome(d, gap * 0.5);
  let cushK = root * (0.4 + 0.6 * reach);
  let cu = (cush - 0.667) * cushK;
  let puff = (dome(e, pitch * 0.5) * (0.8 + 0.4 * B.w) - 0.667) * k3;
  let groove = exp(-sq(d / (w2 * 1.8 + tx))) * reach;
  o.h = 0.09 * cush * (0.85 + 0.3 * G.x) * cushK - 0.012 * groove * root + 0.022 * puff * (0.25 + 0.75 * cush) + 0.014 * q4 * cush + 0.004 * q5 * cush
  - 0.015 * exp(-sq(di / 0.06)) * iw * root;

  let t3 = ter - 0.045 * k3; let c3 = crease - 0.13 * k3; let t4 = n4 - 0.13 * k4; let t5 = n5 - 0.2 * k5;
  o.alb = -0.12 * t3 - 0.12 * c3 - 0.08 * t4 - 0.06 * t5 + 0.07 * puff + 0.05 * q4 + 0.04 * c4 + 0.05 * c5 + 0.06 * (G.y - 0.5) * cushK;
  o.tr = 0.32 * t3 + 0.26 * t4 + 0.26 * t5 + 0.12 * cu + 0.06 * c4 + 0.08 * c5;
  let wax = (G.w - 0.5) * 0.5 * cushK + (B.z - 0.5) * 0.25 * k3;
  o.gl = 0.5 * cu + 0.45 * puff + 0.25 * q4 - 0.4 * t3 + wax;
  o.ro = -0.06 * cu - 0.06 * puff + 0.07 * t3 - 0.08 * wax;
  o.v = max(sec, inter * 0.65);
  return o;
}

fn fernv(x: f32, y: f32, A: f32, tx: f32, s: u32) -> Out {
  var o = Out(0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let a = x / A;
  let ph = y - 0.2 * a * a;
  let k = floor(ph + 0.5); let d = ph - k; let kk = lw(i32(k), LN); let V = lr(kk, 1, s);
  let at = 0.25 + 0.25 * V.x;
  let fk = smoothstep(at, 1.05, a) * (0.2 + 0.06 * V.y);
  let df = abs(abs(d) - fk);
  let w = mix(0.065, 0.035, a);
  let root = smoothstep(0.03, 0.2, a);
  let v = lv(df, w, tx, 0.4) * (1.0 - smoothstep(0.88, 1.05, a)) * root;
  let ridge = dome(df, 0.45);
  let kc = seen(0.15, tx);
  var cell = 0.0;
  if (kc > 0.0) { let C = lnet(vec2f(x * 4.0, ph * 8.0), LN * 8, 0.8, s + 3u); cell = (dome(C.e, 0.42) - 0.6) * kc; }
  let rc = (ridge - 0.62) * root;
  o.h = 0.1 * ridge * root + 0.008 * cell;
  o.alb = 0.16 * rc + 0.10 * cell + 0.06 * (V.z - 0.5);
  o.tr = 0.26 * rc + 0.14 * cell;
  o.gl = 0.6 * rc + 0.3 * (V.w - 0.5);
  o.ro = -0.08 * rc;
  o.v = v;
  return o;
}

fn strap(x: f32, y: f32, A: f32, tx: f32, s: u32) -> Out {
  var o = Out(0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let n = 4.0; let sp = A / n;
  let ph = x / sp + 0.06 * ln2(vec2f(x * 3.0, y * 0.25), LN / 4, s);
  let k = floor(ph + 0.5); let d = (ph - k) * sp; let V = lr(i32(k), 2, s);
  let v = lv(d, 0.012 + 0.008 * V.x, tx, 0.4) * (0.6 + 0.4 * V.y);
  let kf = seen(sp / 3.0, tx);
  let fine = lv((fract(ph * 3.0) - 0.5) * sp / 3.0, 0.005, tx, 0.2) * kf;
  let ridge = dome(abs(d), sp * 0.5);
  let rc = ridge - 0.667;
  let col = i32(floor(ph));
  let seg = ln1(y, LN, col, s + 4u);
  let tq = y * 2.0 + l1(col, 0, s) * 9.0;
  let T = lr(lw(i32(floor(tq)), LN * 2), col, s + 6u);
  let tie = lv((fract(tq) - 0.3 - 0.4 * T.x) / 2.0, 0.008, tx, 0.1) * step(0.6, T.y) * kf;
  o.h = 0.02 * ridge + 0.002 * cos(ph * 3.0 * LTAU) * kf + 0.006 * seg;
  o.alb = 0.06 * rc - 0.06 * (fine - 0.2 * kf) + 0.05 * seg;
  o.tr = 0.10 * rc + 0.12 * (fine - 0.2 * kf) + 0.1 * tie + 0.06 * seg;
  o.gl = 0.5 * rc + 0.35 * seg;
  o.ro = -0.06 * rc - 0.05 * seg;
  o.v = v;
  return o;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var D = detailInit();
  let q = p / LU; let y = q.y - ${SPAN[1]}.0 * floor(q.y / ${SPAN[1]}.0); let tx = texel / LU;
  var o: Out; var m = vec3f(0.0);
  ${Object.values(STRIPS)
    .map(([x0, w], i) => {
      const A = f(w - 2 * GUARD),
        call = ['broad', 'fernv', 'strap'][i];
      return `${i ? 'else ' : ''}${i < 2 ? `if (q.x < ${f(x0 + w)}) ` : ''}{ o = ${call}(clamp(q.x - ${f(x0 + GUARD)}, 0.0, ${A}), y, ${A}, tx, ${3 + i}u); m = vec3f(${MEAN[i].map(f).join(', ')}); }`;
    })
    .join('\n  ')}
  D.height = o.h * LU;
  D.color = clamp(1.0 + vec3f(o.alb, o.tr, o.gl) - m, vec3f(0.3), vec3f(1.95));
  D.rough = clamp(o.ro, -0.3, 0.3);
  D.metal = saturate(o.v);
  return D;
}
`;
