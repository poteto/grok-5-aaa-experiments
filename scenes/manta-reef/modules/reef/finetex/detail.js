import { LIVE_WGSL } from './live.js';

export const DETAIL_WGSL = `
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };
//
//

struct Lay { tile: f32, per: f32, n: f32, keep: f32, amp: f32, kind: u32, rib: i32, layer: i32, cal: vec4f, cal2: vec4f, cal3: vec4f };
@group(0) @binding(1) var<storage, read> lays: array<Lay>;
@group(0) @binding(2) var layT: texture_2d_array<f32>;   //
@group(0) @binding(3) var<storage, read> geo: array<u32>;
@group(0) @binding(4) var baseT: texture_2d_array<f32>;
@group(0) @binding(5) var smp: sampler;

var<private> LY: Lay;
var<private> TX: f32;   //

const TAU_ = 6.2831853;

fn hu(v: u32) -> u32 { var x = v * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn hc(c: vec2i, n: vec2i, s: u32) -> u32 { let w = ((c % n) + n) % n; return hu(u32(w.x) * 1973u + hu(u32(w.y) * 9277u + s * 26699u + u32(LY.layer) * 101u)); }
fn r1(h: u32) -> f32 { return f32(h >> 8u) * (1.0 / 16777216.0); }
fn r2(h: u32) -> vec2f { return vec2f(f32(h & 0xffffu), f32(h >> 16u)) * (1.0 / 65536.0); }
fn r3(h: u32) -> vec3f { let k = hu(h ^ 0x9e3779b9u); return vec3f(f32(h & 0x3ffu), f32((h >> 10u) & 0x3ffu), f32(k & 0xffffu)) / vec3f(1024.0, 1024.0, 65536.0); }

fn vn(uv: vec2f, n: vec2i, s: u32) -> f32 {
  let p = uv * vec2f(n); let i = vec2i(floor(p)); let f = fract(p); let t = f * f * (3.0 - 2.0 * f);
  return mix(mix(r1(hc(i, n, s)), r1(hc(i + vec2i(1, 0), n, s)), t.x), mix(r1(hc(i + vec2i(0, 1), n, s)), r1(hc(i + vec2i(1, 1), n, s)), t.x), t.y);
}
fn fbm(uv: vec2f, n: i32, s: u32) -> f32 { return vn(uv, vec2i(n), s) * 0.55 + vn(uv, vec2i(n * 2), s + 1u) * 0.3 + vn(uv, vec2i(n * 4), s + 2u) * 0.15; }

//
fn vis(w: f32) -> f32 { return smoothstep(1.2, 3.0, w / TX); }
fn ss(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }
//
fn edge(d: f32, e: f32) -> f32 { let w = max(e, TX * 0.75); return 1.0 - smoothstep(-w, w, d); }

fn lay(uv: vec2f) -> vec4f { return textureSampleLevel(layT, smp, uv, LY.layer, 0.0); }

//
fn layC(uv: vec2f) -> vec4f {
  let p = uv * 256.0 - 0.5; let i = floor(p); let f = p - i;
  let f2 = f * f; let f3 = f2 * f;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0; let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0; let w3 = f3 / 6.0;
  let g0 = w0 + w1; let g1 = w2 + w3;
  let a = (i - 0.5 + w1 / g0) / 256.0; let b = (i + 1.5 + w3 / g1) / 256.0;
  return g0.y * (g0.x * lay(a) + g1.x * lay(vec2f(b.x, a.y))) + g1.y * (g0.x * lay(vec2f(a.x, b.y)) + g1.x * lay(b));
}
fn baseC(uv: vec2f) -> vec4f {
  let p = uv * 256.0 - 0.5; let i = floor(p); let f = p - i;
  let f2 = f * f; let f3 = f2 * f;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0; let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0; let w3 = f3 / 6.0;
  let g0 = w0 + w1; let g1 = w2 + w3;
  let a = (i - 0.5 + w1 / g0) / 256.0; let b = (i + 1.5 + w3 / g1) / 256.0;
  return g0.y * (g0.x * textureSampleLevel(baseT, smp, a, LY.layer, 0.0) + g1.x * textureSampleLevel(baseT, smp, vec2f(b.x, a.y), LY.layer, 0.0))
       + g1.y * (g0.x * textureSampleLevel(baseT, smp, vec2f(a.x, b.y), LY.layer, 0.0) + g1.x * textureSampleLevel(baseT, smp, b, LY.layer, 0.0));
}

//
fn gf(i: u32) -> vec4f { let o = geo[2] + i; return vec4f(bitcast<f32>(geo[o]), bitcast<f32>(geo[o + 1u]), bitcast<f32>(geo[o + 2u]), bitcast<f32>(geo[o + 3u])); }
fn gbin(q: vec2f) -> vec2u {
  let c = vec2u(clamp(floor((q + 0.5) / 4.0), vec2f(0.0), vec2f(63.0)));
  let o = geo[0] + (u32(LY.rib) + c.y * 64u + c.x) * 2u;
  return vec2u(geo[1] + geo[o], geo[o + 1u]);
}
fn wd(d: vec2f) -> vec2f { return d - 256.0 * round(d / 256.0); }

//
fn wallSD(uv: vec2f, h: f32) -> f32 {
  let e = 1.0 / 256.0;
  let g = vec2f(lay(uv + vec2f(e, 0.0)).g - lay(uv - vec2f(e, 0.0)).g, lay(uv + vec2f(0.0, e)).g - lay(uv - vec2f(0.0, e)).g) * 0.5;
  let gl = max(length(g), 1.6 / LY.per);
  return clamp((h - 0.5) / gl, -LY.per * 0.5, LY.per * 0.5);
}

struct Cell { d: vec2f, f1: f32, f2: f32, h: u32, c: vec2f };
fn cells(uv: vec2f, n: vec2i, jit: f32, s: u32, stag: f32) -> Cell {
  let p = uv * vec2f(n); let i = vec2i(floor(p));
  var o: Cell; o.f1 = 9.0; o.f2 = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let h = hc(c, n, s);
    let q = vec2f(c) + 0.5 + (r2(h) - 0.5) * jit + vec2f(stag * f32(c.y & 1), 0.0);
    let d = p - q; let l = length(d);
    if (l < o.f1) { o.f2 = o.f1; o.f1 = l; o.d = d; o.h = h; o.c = q / vec2f(n); } else if (l < o.f2) { o.f2 = l; }
  } }
  return o;
}

struct S { h: f32, o: f32, m: f32, keep: f32, v: f32 };   //

//
//
fn beads(uv: vec2f, n: i32, s: u32) -> f32 {
  let c = cells(uv, vec2i(n), 0.9, s, 0.0);
  let r = 0.3 + 0.25 * r1(hu(c.h));
  return sqrt(max(1.0 - (c.f1 * c.f1) / (r * r), 0.0));
}

struct Sep { h: f32, c: f32, id: f32, t: f32, mouth: f32, lip: f32, mid: f32 };
//
fn septaAt(uv: vec2f, flesh: f32) -> Sep {
  var o: Sep; o.id = 0.5;
  let q = uv * 256.0 - 0.5; let B = gbin(q); let aa = TX * 256.0 * 0.8;
  for (var i = 0u; i < B.y; i++) {
    let k = geo[B.x + i] * 8u; let A = gf(k); let E = gf(k + 4u);
    let d = wd(q - A.xy);
    if (E.w < 0.5) {
      let L2 = dot(A.zw, A.zw); let t0 = dot(d, A.zw) / L2; let t = clamp(t0, 0.0, 1.0);
      let r = length(d - A.zw * t);
      //
      let tp = E.x;
      let down = clamp((t - tp) / max(1.0 - tp, 0.05), 0.0, 1.0);
      let prof = select(mix(1.0, 0.55, down), mix(0.85, 1.0, ss(0.0, max(tp, 0.05), t)), t < tp);
      let w = E.y * prof * (0.95 + flesh * 0.3);
      if (r < w) {
        let x = r / w;
        let x2 = x * x;
        //
        let soft = (1.0 - x2) * (1.0 - x2 * 0.5);
        let hard = 1.0 - x * x * x * 0.6 - 0.4 * x2;
        let shape = mix(hard, soft, flesh);
        let along = t * sqrt(L2);
        let tooth = 0.5 + 0.5 * sin(along * 5.0 / max(E.y * 2.0, 0.6) + E.z * 40.0);
        let tk = vis(E.y * 2.5 / 256.0) * (1.0 - flesh);
        let fall = 1.0 - 0.65 * down * down;
        let hh = shape * fall * (0.85 + 0.3 * E.z) * (1.0 - 0.15 * tk * tooth);
        //
        let g = max(0.2 - abs(hh - o.h), 0.0);
        let nh = max(hh, o.h) + g * g * 0.5 * min(1.0, min(hh, o.h) * 8.0);
        if (hh > o.h) { o.id = E.z; o.t = t; }
        o.h = nh;
        o.c = max(o.c, (1.0 - ss(0.4, 1.0, x)) * fall);
      }
    } else if (E.w < 1.5) {
      let a = vec2f(dot(d, A.zw), dot(d, vec2f(-A.zw.y, A.zw.x))) / E.x;
      let r = length(a * vec2f(0.8, 1.3));
      let a2 = length(a * vec2f(1.1, 2.2));
      let m = 1.0 - ss(0.1, 0.55 + aa / E.x, a2);
      //
      let l = 1.0 - ss(0.2, 1.2, r);
      if (m + l > o.mouth + o.lip) { o.mid = E.z; }
      o.mouth = max(o.mouth, m); o.lip = max(o.lip, l);
    }
  }
  return o;
}

//
fn foldsAt(uv: vec2f, flesh: f32) -> Sep {
  var o: Sep; o.id = 0.5;
  let q = uv * 256.0 - 0.5; let B = gbin(q); let aa = TX * 256.0 * 0.8;
  var acc = 0.0; var top = 0.0;
  for (var i = 0u; i < B.y; i++) {
    let k = geo[B.x + i] * 8u; let A = gf(k); let E = gf(k + 4u);
    let d = wd(q - A.xy);
    if (E.w < 0.5) {
      let L = length(A.zw); let ax = A.zw / L; let sd = vec2f(-ax.y, ax.x);
      let t0 = dot(d, ax) / L;
      let wmax = E.y * 1.25;
      let side = dot(d, sd);
      if (abs(side) > wmax * 1.2 || t0 * L < -wmax || (t0 - 1.0) * L > wmax) { continue; }
      let t = clamp(t0, 0.0, 1.0); let tp = E.x;
      let down = clamp((t - tp) / max(1.0 - tp, 0.05), 0.0, 1.0);
      let upk = clamp(t / max(tp, 0.05), 0.0, 1.0);
      //
      let bow = (fract(E.z * 7.31) - 0.5) * 0.5 * E.y * sin(t * 3.14159);
      let w = E.y * mix(1.0, 0.78, down) * (0.92 + 0.16 * flesh);
      let over = (t0 - t) * L;
      let r = length(vec2f(side - bow, over * 0.9)) / w;
      if (r < 1.0) {
        let x2 = 1.0 - r * r;
        //
        let shape = x2 * (0.55 + 0.45 * x2) * ss(0.0, 0.35, x2 + 0.05);
        let along = mix(0.8, 1.0, ss(0.0, 1.0, upk)) * (1.0 - 0.65 * down * down);
        let hh = shape * along * (0.7 + 0.5 * E.z);
        //
        acc += hh * hh * hh * hh;
        if (hh > top) { top = hh; o.id = E.z; o.t = t; }
        o.c = max(o.c, x2 * along);
      }
    } else {
      let a = vec2f(dot(d, A.zw), dot(d, vec2f(-A.zw.y, A.zw.x))) / E.x;
      let r = length(a * vec2f(0.8, 1.3));
      let a2 = length(a * vec2f(1.1, 2.0));
      let m = 1.0 - ss(0.05, 0.7 + aa / E.x, a2);
      let l = 1.0 - ss(0.1, 1.3, r);
      if (m + l > o.mouth + o.lip) { o.mid = E.z; }
      o.mouth = max(o.mouth, m); o.lip = max(o.lip, l);
    }
  }
  o.h = sqrt(sqrt(acc));
  return o;
}

//
fn meanderSoft(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let per = LY.per / 256.0; let pitch = per / LY.n;
  let sd = (C.g - 0.5) * 0.8;
  let aa = TX / per;
  let flesh = ss(0.3, 0.7, fbm(uv, 6, 12u));
  let sp = foldsAt(uv, flesh);
  let e = sd + (sp.h - 0.3) * 0.012;
  let sh = 0.075 + aa * 0.7;
  let top = ss(-sh - 0.02, sh, e);
  let cx = clamp(1.0 - (e + 0.06) / 0.24, 0.0, 1.0);
  let crown = 1.0 - cx * cx;
  let flo = ss(-0.32, -0.02, e);
  var H = (top * 0.3 + crown * 0.45 + flo * flo * 0.25) * per * 0.26;
  let onWall = ss(-0.3, -0.1, e);
  //
  let ride = mix(0.55, 1.0, ss(-0.18, 0.0, e)) * (1.0 - 0.15 * ss(0.1, 0.22, e));
  let fold = sp.h * onWall * ride;
  H += fold * pitch * (0.48 - 0.12 * flesh);
  let mk = 1.0 - ss(-0.2, -0.08, e);
  H += (sp.lip * 0.3 - sp.mouth * 0.22) * pitch * mk;
  o.h = H;
  o.o = (top - 0.4) * 0.5 + (flo - 0.6) * 0.35 + (crown - 0.3) * 0.25 + (fold - 0.35 * onWall) * 0.35 + (sp.lip * 0.12 - sp.mouth * 0.28) * mk;
  let inner = 1.0 - ss(-0.12, 0.06, e);
  o.m = mix(-0.35, 0.3, inner) - (sp.c - 0.4) * 0.12 * onWall + sp.lip * 0.3 * mk + (flesh - 0.5) * 0.08;
  return o;
}

//
fn meander(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let per = LY.per / 256.0; let pitch = per / LY.n;
  let sd = (C.g - 0.5) * 0.8;          //
  let aa = TX / per;
  let flesh = 0.3 + 0.5 * ss(0.35, 0.65, fbm(uv, 6, 12u));
  let sp = septaAt(uv, flesh);
  //
  let e = sd + (sp.h - 0.3) * 0.01;
  //
  let sh = 0.07 + aa * 0.6;
  let top = ss(-sh - 0.02, sh, e);
  let cx = clamp(1.0 - (e + 0.06) / 0.24, 0.0, 1.0);
  let crown = 1.0 - cx * cx;
  let flo = ss(-0.32, -0.02, e);
  var H = (top * 0.3 + crown * 0.45 + flo * flo * 0.25) * per * 0.26;
  let onWall = ss(-0.3, -0.1, e);
  let fold = sp.h * onWall * mix(0.5, 1.0, ss(-0.15, 0.02, e));
  H += fold * pitch * (0.34 - 0.12 * flesh);
  //
  let mk = 1.0 - ss(-0.2, -0.08, e);
  H += (sp.lip * 0.3 - sp.mouth * 0.25) * pitch * mk;
  o.h = H;
  o.o = (top - 0.4) * 0.5 + (flo - 0.6) * 0.35 + (crown - 0.3) * 0.25 + (fold - 0.3 * onWall) * 0.35 + (sp.lip * 0.12 - sp.mouth * 0.3) * mk;
  //
  let inner = 1.0 - ss(-0.12, 0.06, e);
  o.m = mix(-0.35, 0.3, inner) - (sp.c - 0.4) * 0.15 * onWall + sp.lip * 0.3 * mk + (flesh - 0.55) * 0.15;
  return o;
}

//
fn cups(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let per = LY.per / 256.0; let u = 1.0 / 256.0;
  let q = uv * 256.0 - 0.5; let B = gbin(q); let aa = TX * 256.0;
  var d1 = 1e9; var d2 = 1e9; var v1 = vec2f(0.0); var R = 8.0; var id = 0.0; var v2 = vec2f(0.0);
  for (var i = 0u; i < B.y; i++) {
    let k = geo[B.x + i] * 8u; let A = gf(k);
    let d = wd(q - A.xy); let l = select(length(d) / A.z, length(d), LY.cal2.w < 0.5);
    if (l < d1) { d2 = d1; v2 = v1; d1 = l; v1 = d; R = A.z; id = gf(k + 4u).z; } else if (l < d2) { d2 = l; v2 = d; }
  }
  let style = LY.cal2.w;   //
  //
  if (style < 0.5) { R = LY.per * 0.5; d1 /= R; d2 /= R; }
  let hsh = hu(u32(id * 65535.0) + 17u); let rr = r3(hsh);
  //
  let border = clamp(d1 / max(0.5 * (d1 + d2), 1e-3), 0.0, 1.2);   //
  //
  var wall = 1e3;
  if (style < 0.5) {
    var acc = 0.0;
    for (var i = 0u; i < B.y; i++) {
      let k = geo[B.x + i] * 8u; let A = gf(k);
      let d = wd(q - A.xy); let o2 = v1 - d; let L2 = length(o2);
      if (L2 < 1e-3) { continue; }
      let dd = max(-dot(0.5 * (v1 + d), o2 / L2), 0.0);
      acc += exp(-dd / (R * 0.16));
    }
    wall = -log(max(acc, 1e-20)) * 0.16 + 0.03;
  }
  var rho: f32;      //
  if (style > 1.5) { rho = d1 / 0.62; }
  else if (style > 0.5) { rho = d1 / 0.75; }
  else { rho = mix(min(d1, 1.0), clamp(1.0 - wall * 1.05, 0.0, 1.0), ss(0.2, 0.7, 1.0 - wall)); }
  let seam = 1.0 - ss(0.86, 0.99, border);
  let an = atan2(v1.y, v1.x) + rr.x * TAU_;
  let n1 = select(9.0 + floor(rr.z * 5.0), 8.0 + floor(rr.z * 3.0), style > 0.5 && style < 1.5);
  let rad = max(length(v1), 0.5);
  //
  var sep = 0.0; var cov = 0.0; var sid = 0.5;
  let thick = 0.8 + 0.5 * rr.y;
  let orders = 2;
  for (var k = 0; k < orders; k++) {
    let n = n1 * f32(1 << u32(max(k - 1, 0)));
    let x = an / TAU_ * n + select(0.5, 0.0, k == 0) ;
    let cell = floor(x + 0.5); let f = x - cell;
    let hk = r3(hu(hsh + ((u32(i32(cell) + 960)) % u32(n)) * 7u + u32(k) * 131u));
    let arc = abs(f + (hk.x - 0.5) * 0.2) * TAU_ / n * rad;       //
    let spacing = TAU_ / n * rad;
    let w = min(R * (0.12 - 0.025 * f32(k)) * thick * (0.85 + 0.3 * hk.y) * mix(0.7, 1.1, ss(0.3, 0.9, rho)), spacing * 0.42);
    let start = select(0.55, 0.32, k == 0) + (hk.z - 0.5) * 0.12;
    let grow = ss(start, start + 0.18, rho);
    let outer = select(1.0 - ss(0.8, 0.97, max(rho, border)), (1.0 - ss(1.05, 1.4, rho)) * seam, style > 0.5);
    let xx = clamp(arc / max(w, 1e-3), 0.0, 1.0);
    let c = (1.0 - ss(w - aa * 0.7, w + aa * 0.7, arc)) * grow * outer;
    let tooth = 1.0 - 0.1 * (0.5 + 0.5 * sin(rad * 3.2 / max(R * 0.14, 0.7) + hk.x * 6.0)) * vis(R * 0.25 * u);
    let hh = (1.0 - xx * xx) * grow * outer * tooth * (1.0 - 0.22 * f32(k)) * (0.8 + 0.4 * hk.z);
    if (hh > sep) { sep = hh; sid = hk.y; }
    cov = max(cov, c);
  }
  let Ru = R * u;
  //
  var prof: f32; var inner: f32;
  let ew = 0.1 + aa / R;
  if (style > 1.5) {
    let rq = (rho - 1.0) / 0.28; let rim = exp(-rq * rq);
    prof = mix(0.5, ss(0.1, 1.0, rho) * 0.75 + rim * 0.35 - ss(1.1, 1.6, rho) * 0.25, seam);
    inner = 1.0 - ss(0.55, 0.95, rho);
  } else if (style > 0.5) {
    let boss = sqrt(max(1.0 - rho * rho / 1.7, 0.0));
    prof = (boss * (0.6 + 0.6 * rr.x) - (1.0 - ss(0.2, 0.7, rho)) * 0.6) * seam;
    inner = 1.0 - ss(0.4, 0.8, rho);
  } else {
    //
    let wx = clamp(wall / (0.38 + 0.1 * vn(uv, vec2i(12), 8u) + ew * 0.5), 0.0, 1.0);
    prof = ss(0.3, 1.0, rho) * 0.45 + (1.0 - wx * wx) * (1.0 - wx * wx) * 0.55;
    inner = 1.0 - ss(0.4, 0.8, rho);
  }
  //
  let ca = rr.z * TAU_; let cd = vec2f(cos(ca), sin(ca));
  let mq = vec2f(dot(v1, cd), dot(v1, vec2f(-cd.y, cd.x))) / R;
  let mr = length(mq * vec2f(0.8, 1.5));
  let disc = 1.0 - ss(0.3, 0.46, rho);
  let mouth = 1.0 - ss(0.04, 0.12 + aa / R, mr);
  let lip = 1.0 - ss(0.05, 0.26, mr);
  let pali = (1.0 - ss(0.0, 0.08, abs(rho - 0.36))) * (0.5 + 0.5 * cos(an * n1));
  var H = prof * 1.15 + sep * 0.2 * (0.5 + 0.5 * ss(0.2, 0.8, rho)) + disc * 0.08 + lip * 0.06 + pali * 0.06 - mouth * 0.1;
  //
  var bl = 0.0;
  if (style > 0.5) { let outk = max(ss(1.2, 1.6, rho), 1.0 - seam); if (outk > 0.0) { bl = (beads(uv, 90, 9u) - 0.3) * outk * vis(2.5 * u) * 0.6; } H += bl * 0.06; }
  o.h = H * Ru;
  let depthK = select(1.25, 0.6, style > 0.5 && style < 1.5);
  o.o = (prof - 0.5) * depthK + (sep - 0.2) * 0.6 + disc * 0.2 + lip * 0.15 + pali * 0.1 - mouth * 0.4 + bl * 0.1;
  o.m = mix(-0.35, 0.2, inner) - (cov - 0.4) * 0.2 * (1.0 - disc) + disc * 0.5 + (rr.y - 0.5) * 0.2 * inner;
  return o;
}

//
fn lobes(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let per = LY.per / 256.0; let pitch = per / LY.n;
  let sd = wallSD(uv, C.g) / LY.per;
  let sp = septaAt(uv, 1.0);
  let body = ss(-0.15, 0.15, sd);
  let dome = sqrt(clamp(sd / 0.3 + 0.2, 0.0, 1.0));
  var H = (body * 0.6 + dome * 0.4) * per * 0.16 + sp.h * pitch * 0.4 * (0.3 + 0.7 * body);
  let bn = i32(round(1.0 / (pitch * 0.5)));
  let bk = vis(pitch * 0.4);
  var b = 0.0;
  if (bk > 0.0) { b = (beads(uv, bn, 9u) - 0.3) * bk * body; }
  H += b * pitch * 0.2;
  let lip = ss(0.1, 0.5, C.a) - ss(0.6, 0.95, C.a);
  let mo = ss(0.6, 0.95, C.a);
  H += lip * pitch * 0.4 - mo * pitch * 0.5;
  o.h = H;
  o.o = (body - 0.5) * 0.45 + (sp.h - 0.3) * 0.3 * body + b * 0.15 + lip * 0.12 - mo * 0.3;
  o.m = mix(0.3, -0.2, body) + (0.4 - sp.c) * 0.2 + lip * 0.4 + mo * 0.3;
  return o;
}

//
fn porites(uv: vec2f, C: vec4f) -> S {
  var o: S; o.keep = LY.keep;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  //
  let m = 1.0 / LY.tile;
  //
  let hn = max(3, i32(round(LY.tile / 0.028)));
  let wq = uv + (vec2f(vn(uv, vec2i(hn), 21u), vn(uv, vec2i(hn), 22u)) - 0.5) * (0.5 / f32(hn));
  let hc1 = cells(wq, vec2i(hn), 0.9, 20u, 0.0);
  let hr = r3(hc1.h);
  let kr = 0.55 + 0.4 * hr.z;
  let knob = (1.0 - ss(0.0, kr, hc1.f1)) * ss(0.0, 0.5, hc1.f2 - hc1.f1 + 0.15) * (0.4 + 0.8 * hr.x);
  let crease = (1.0 - ss(0.0, 0.6, hc1.f2 - hc1.f1)) * 0.5;
  let kz = 0.4 + 0.8 * ss(0.3, 0.7, fbm(uv, max(2, hn / 6), 23u));
  var H = (knob - crease * 0.5 - 0.15) * (0.006 * m) * kz;
  var O = (knob - crease * 0.6 - 0.15) * 0.5 * kz;
  var M = (hr.y - 0.5) * 0.3 * kz * ss(0.0, 0.4, hc1.f2 - hc1.f1) + crease * 0.25 - knob * 0.2 + (fbm(uv, max(2, hn / 5), 24u) - 0.5) * 0.6;

  //
  let k = vis(cs * 0.7);
  if (k > 0.0) {
    let c = cells(uv, vec2i(n), 0.7, 30u, 0.5);
    let e = c.f2 - c.f1;
    let wall = 1.0 - ss(0.05, 0.3, e);
    let cr = r3(c.h);
    let an = atan2(c.d.y, c.d.x) + cr.x * TAU_;
    let k2 = vis(cs * 0.25);
    //
    let sep = mix(0.5, ss(0.2, 0.8, 0.5 + 0.5 * cos(an * 12.0)), k2) * ss(0.15, 0.3, c.f1);
    let pali = mix(0.4, ss(0.3, 0.9, 0.5 + 0.5 * cos(an * 6.0)), k2) * (1.0 - ss(0.04, 0.12, abs(c.f1 - 0.2)));
    let ext = step(cr.y, 0.15 + 0.7 * ss(0.35, 0.65, vn(uv, vec2i(max(2, n / 12)), 31u)));   //
    let hh = wall * 0.8 + sep * 0.25 + pali * 0.5 + ext * (1.0 - ss(0.1, 0.35, c.f1)) * 0.35;
    H += (hh - 0.4) * cs * 0.35 * k;
    O += (hh - 0.4) * 0.4 * k;
    M += ((0.4 - wall) * 0.45 + (cr.z - 0.5) * 0.25 - ext * 0.1) * k;
  }
  o.v = 1.0 - k;

  //
  let ln = max(3, i32(round(LY.tile / 0.03)));
  let grp = ss(0.55, 0.7, fbm(uv, max(2, ln / 7), 40u));
  if (grp > 0.0) {
    let c = cells(uv, vec2i(ln), 0.8, 41u, 0.0); let cr = r3(c.h);
    let on = step(cr.x, grp * 0.6);
    let r = 0.12 + 0.16 * cr.y;
    let spot = (1.0 - ss(r * 0.6, r, c.f1)) * on;
    let core = (1.0 - ss(r * 0.15, r * 0.4, c.f1)) * on;
    H += (spot * 0.0012 - core * 0.0015) * m;
    O += spot * 0.28 - core * 0.3;
    M += spot * 0.6;
  }
  //
  let bn = max(2, i32(round(LY.tile / 0.09)));
  let bc = cells(uv, vec2i(bn), 0.7, 50u, 0.0); let br = r3(bc.h);
  if (br.x < 0.45) {
    let an = br.y * TAU_; let cs2 = vec2f(cos(an), sin(an));
    let q = vec2f(dot(bc.d, cs2), dot(bc.d, vec2f(-cs2.y, cs2.x))) / f32(bn) * LY.tile;   //
    let sz = 0.004 + 0.004 * br.z;
    //
    let d = min(length(q - vec2f(sz * 0.6, 0.0)), length(q + vec2f(sz * 0.6, 0.0))) - sz * 0.75;
    let e = TX * LY.tile;
    let hole = 1.0 - ss(-e, e + 0.0008, d);
    let rim = (1.0 - ss(0.0, sz * 0.9, d)) * (1.0 - hole);
    H += (rim * 0.002 - hole * 0.006) * m;
    O += rim * 0.2 - hole * 0.6;
    M += hole * 0.2 - rim * 0.4;
  }
  //
  let sn = max(2, i32(round(LY.tile / 0.16)));
  let sc = cells(uv, vec2i(sn), 0.6, 55u, 0.0); let sr = r3(sc.h);
  if (sr.x < 0.5) {
    let an = sr.y * TAU_; let cd = vec2f(cos(an), sin(an));
    let q0 = vec2f(dot(sc.d, cd), dot(sc.d, vec2f(-cd.y, cd.x))) / f32(sn) * LY.tile;
    var scar = 0.0;
    for (var j = 0; j < 3; j++) {
      let jr = r3(hu(sc.h + u32(j) * 31u));
      let q = q0 - (jr.xy - 0.5) * vec2f(0.05, 0.06);
      let e = length(vec2f((abs(q.x) - 0.0065) / 0.005, q.y / 0.0045));
      let scr = 0.75 + 0.25 * sin(q.y * 2500.0);
      scar = max(scar, (1.0 - ss(0.6, 1.0 + TX * LY.tile * 150.0, e)) * scr * step(0.25, jr.z + 0.3 * f32(j == 0)));
    }
    H -= scar * 0.0015 * m; O += scar * 0.3; M -= scar * 0.6;
  }
  o.h = H; o.o = O; o.m = M;
  return o;
}

//
//
fn acro(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let n = i32(LY.n) & ~3; let cs = 1.0 / f32(n);
  let nn = vec2i(n, n);
  let k = vis(cs * 0.6);
  let stout = LY.cal2.w;
  let wq = uv + (vec2f(vn(uv, vec2i(n / 4, n / 4), 3u), vn(uv, vec2i(n / 4, n / 4), 4u)) - 0.5) * cs * 0.9;
  let p = wq * vec2f(nn); let i = vec2i(floor(p));
  let aa = TX / cs;
  var best = 0.0; var H = 0.0; var lipv = 0.0; var hole = 0.0; var tone = 0.5; var body1 = 0.0; var occ = 0.0; var face = 0.0;
  for (var y = -1; y <= 2; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let h = hc(c, nn, 60u); let r = r3(h); let r4 = r3(hu(h + 99u));
    let q = vec2f(c) + 0.5 + (r2(h) - 0.5) * vec2f(0.4, 0.4) + vec2f(0.5 * f32(c.y & 1) + 0.25 * f32((c.y >> 1u) & 1), 0.0);
    var d = p - q;
    if (abs(d.x) > 1.4 || d.y > 1.2 || d.y < -1.9) { continue; }
    let zone = vn(q / vec2f(nn), vec2i(n / 4), 62u);
    let tilt = (r.x - 0.5) * 0.4; let ct = cos(tilt); let st = sin(tilt);
    d = vec2f(ct * d.x - st * d.y, st * d.x + ct * d.y);
    //
    let sz = min((0.34 + 0.2 * r.y * r.y + 0.12 * step(0.82, r4.y)) * (0.8 + 0.4 * zone), 0.66);
    let len = min(sz * (2.0 + 0.8 * r4.z - 0.5 * stout), 1.6);
    //
    let fo = 0.62 + 0.12 * stout;
    let end = vec2f(d.x, d.y / fo) / sz;
    let el = length(end);
    //
    let t = (d.y + len) / len;
    let tc = clamp(t, 0.0, 1.0);
    let wdt = sz * mix(0.75, 1.0, tc);
    let side = select(abs(d.x) / wdt, el, d.y > 0.0);
    let e = 0.14 + aa / sz;
    let inb = (1.0 - ss(1.0 - e, 1.0 + e * 0.5, side)) * ss(0.0, 0.45, t);
    //
    occ = max(occ, (1.0 - ss(0.6, 1.4, length(vec2f(d.x / sz, (d.y - sz * 0.5) / (sz * 0.9))))) * (0.6 + 0.4 * r.z));
    if (inb <= 0.0) { continue; }
    let s1 = min(side, 1.0);
    let tube = sqrt(max(1.0 - s1 * s1, 0.0));
    //
    let mc = (end - vec2f(0.0, 0.22)) / 0.55;
    let ml = length(mc);
    let cup = 1.0 - ss(0.55, 1.15 + aa / sz, ml);
    let cap = 1.0 - ss(0.7, 1.1, el);
    let low = ss(0.8, -0.6, end.y);
    let lip = cap * (1.0 - cup) * (0.15 + 0.85 * low);
    let rise = (0.15 + 0.85 * tc * (0.4 + 0.6 * tc)) * (0.75 + 0.5 * r.z) * (sz / 0.45);
    let shell = mix(tube * 0.85 + 0.15, 0.75 + 0.25 * tube, cap) * rise * inb + lip * 0.12 * rise * inb;
    if (shell > best) {
      let kk = ss(0.0, 0.1, shell - best);
      best = shell;
      H = mix(H, shell * (1.0 - cup * 0.4), kk);
      lipv = mix(lipv, lip, kk); hole = mix(hole, cup, kk); tone = mix(tone, r.z, kk);
      face = mix(face, tc, kk);
    }
    body1 = max(body1, inb);
  } }
  let k2 = vis(cs * 0.25);
  var cst = 0.0;
  if (k2 > 0.0) { cst = (ss(0.3, 0.7, vn(wq, vec2i(n * 5, n), 61u)) - 0.5) * k2 * (1.0 - body1); }
  o.h = (H * 0.6 + cst * 0.03) * cs * k;
  let shade = occ * (1.0 - ss(0.1, 0.5, best));
  o.o = ((min(best, 1.4) - 0.45) * 0.9 + lipv * 0.45 - hole * 0.6 - shade * 0.45) * k + cst * 0.04;
  //
  o.m = (0.3 - lipv * 0.5 - face * body1 * 0.5 + hole * 0.75 + (tone - 0.5) * 0.12 * body1) * k;
  o.v = 1.0 - k;
  return o;
}

//
fn verr(uv: vec2f, C: vec4f) -> S {
  var o: S; o.keep = LY.keep;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  //
  let wn = max(4, n / 3);
  let w = cells(uv, vec2i(wn), 0.9, 70u, 0.5); let wr = r3(w.h);
  let rad = (0.3 + 0.32 * wr.x) * step(0.15, wr.z);
  let wk = vis(1.0 / f32(wn) * 0.6);
  let bump = sqrt(max(1.0 - (w.f1 * w.f1) / max(rad * rad, 1e-4), 0.0));
  var H = (bump * (0.6 + 0.6 * wr.y) - 0.3) * (0.3 / f32(wn)) * wk;
  var O = (bump - 0.3) * 0.45 * wk;
  var M = (0.3 - bump) * 0.6 * wk;
  let k = vis(cs * 0.6);
  if (k > 0.0) {
    let c = cells(uv, vec2i(n), 0.75, 71u, 0.5); let r = r3(c.h);
    let rr = 0.3 + 0.12 * r.x;
    let pit = 1.0 - ss(rr * 0.6, rr, c.f1);
    let rim = 1.0 - ss(0.0, 0.16, abs(c.f1 - rr - 0.06));
    let an = atan2(c.d.y, c.d.x);
    let star = mix(0.5, 0.5 + 0.5 * cos(an * 6.0 + r.y * 6.0), vis(cs * 0.2));
    let pol = step(0.5, r.z) * pit * star;
    H += (rim * 0.15 - pit * 0.2 + pol * 0.15 + 0.02) * cs * k;
    O += (rim * 0.2 - pit * 0.22 + pol * 0.25 + 0.02) * k;
    M += (pit * 0.5 - 0.15) * k;
  }
  o.h = H; o.o = O; o.m = M; o.v = 1.0 - k;
  return o;
}

//
//
fn table(uv: vec2f, C: vec4f) -> S {
  var o: S;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  let k = vis(cs * 0.6);
  var H = 0.0; var O = 0.0; var M = 0.0;
  let gn = max(3, n / 6);
  let gw = uv + (vec2f(vn(uv, vec2i(gn), 83u), vn(uv, vec2i(gn), 84u)) - 0.5) * (0.7 / f32(gn));
  let g = cells(gw, vec2i(gn), 1.0, 80u, 0.0); let gr = r3(g.h);
  let clump = (1.0 - ss(0.1, 0.85, g.f1)) * (0.4 + 0.6 * gr.x);
  let gap = (1.0 - ss(0.0, 0.3, g.f2 - g.f1)) * (0.4 + 0.6 * vn(uv, vec2i(gn * 2), 85u));
  H += (clump - 0.35 - gap * 0.6) * cs * 1.2;
  O += (clump - 0.35) * 0.3 - gap * 0.25;
  M += (gr.y - 0.5) * 0.4 * ss(0.0, 0.3, g.f2 - g.f1) + gap * 0.25 - clump * 0.2;
  if (k > 0.0) {
    let p = uv * f32(n); let i = vec2i(floor(p));
    let aa = TX / cs;
    var best = 0.0; var bo = 0.0; var bm = 0.25; var cov = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let h = hc(c, vec2i(n), 81u); let r = r3(h); let r4 = r3(hu(h + 7u));
      let q = vec2f(c) + 0.5 + (r2(h) - 0.5) * 0.7;
      let quv = q / f32(n);
      let vig = vn(quv, vec2i(gn), 86u);
      if (r4.x < 0.08) { continue; }
      let la = vn(quv, vec2i(gn), 87u) * TAU_ * 2.0 + (r4.y - 0.5) * 0.8;
      let ld = vec2f(cos(la), sin(la));
      let d0 = p - q;
      let d = vec2f(dot(d0, ld) / (1.0 + 0.6 * r4.z), dot(d0, vec2f(-ld.y, ld.x)));
      let rad = (0.42 + 0.3 * r.x * r.x) * (0.8 + 0.4 * vig);
      let l = length(d) / rad;
      if (l < 1.15) {
        let inb = 1.0 - ss(0.85, 1.1, l);
        let ml = length(d - vec2f(rad * 0.3, 0.0)) / (rad * 0.5);
        let mouth = 1.0 - ss(0.6, 1.0 + aa, ml);
        let lip = 1.0 - ss(0.1, 0.6, abs(ml - 1.3));
        let tall = 0.6 + 0.8 * r.z;
        let dome = sqrt(max(1.0 - l * l, 0.0)) * (0.7 + 0.5 * clamp(d.x / rad * 0.5 + 0.5, 0.0, 1.0));
        let hh = (dome + lip * 0.2) * tall * inb;
        if (hh > best) { best = hh; cov = inb; bo = (dome * 0.6 + lip * 0.4 - mouth * 0.8) * tall; bm = 0.1 - lip * 0.45 - dome * 0.15 + mouth * 0.7; }
      }
    } }
    H += (best - 0.4) * cs * 0.5 * k;
    O += ((bo - 0.3) * 0.5 - (1.0 - cov) * 0.15) * k;
    M += bm * 0.8 * k;
  }
  o.h = H; o.o = O; o.m = M; o.v = 1.0 - k;
  return o;
}

//
fn crust(uv: vec2f, C: vec4f) -> S {
  var o: S; o.keep = LY.keep;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  let tn = n / 3;
  let wq = uv + (vec2f(vn(uv, vec2i(tn), 90u), vn(uv, vec2i(tn), 91u)) - 0.5) * (0.6 / f32(tn));
  let t = cells(wq, vec2i(tn), 0.9, 92u, 0.0); let tr = r3(t.h);
  let zone = ss(0.35, 0.65, fbm(uv, 4, 93u));
  let rad = 0.25 + 0.3 * tr.x;
  let tub = sqrt(max(1.0 - t.f1 * t.f1 / (rad * rad), 0.0)) * step(tr.y, 0.25 + 0.7 * zone) * vis(0.5 / f32(tn));
  var H = tub * (0.4 / f32(tn)) * (0.5 + tr.z);
  var O = tub * 0.4 - 0.06;
  var M = -tub * 0.45 + (zone - 0.5) * 0.4;
  let k = vis(cs * 0.6);
  if (k > 0.0) {
    let c = cells(uv, vec2i(n), 0.8, 94u, 0.5); let r = r3(c.h);
    let an = atan2(c.d.y, c.d.x) + r.x * TAU_;
    let k2 = vis(cs * 0.2);
    let arms = mix(0.5, ss(0.3, 0.8, 0.5 + 0.5 * cos(an * 8.0)), k2);
    let rr = 0.28 + 0.15 * r.y;
    let disc = 1.0 - ss(rr * 0.7, rr, c.f1);
    let pol = disc * mix(1.0, arms, ss(0.08, 0.2, c.f1)) * (1.0 - tub);
    let pap = beads(uv, n * 2, 95u) * k2;
    H += (pol * 0.25 + pap * 0.1 - 0.06) * cs * k;
    O += (pol * 0.35 + pap * 0.1 - 0.08) * k;
    M += (pol * 0.6 - 0.12) * k;
  }
  o.h = H; o.o = O; o.m = M; o.v = 1.0 - k;
  return o;
}

//
fn deadk(uv: vec2f, C: vec4f) -> S {
  var o: S; o.keep = LY.keep;
  let n = i32(LY.n); let cs = 1.0 / LY.n;
  let k = vis(cs * 0.6);
  var H = 0.0; var O = 0.0; var M = 0.0;
  let turf = ss(0.4, 0.65, fbm(uv, 6, 100u));
  if (k > 0.0) {
    let c = cells(uv, vec2i(n), 1.0, 101u, 0.0); let r = r3(c.h);
    let rr = 0.15 + 0.35 * r.x * r.x;
    let pit = (1.0 - ss(rr * 0.7, rr, c.f1)) * step(0.3, r.y);
    let fn_ = n * 3;
    let k2 = vis(cs * 0.25);
    var fil = 0.0;
    if (k2 > 0.0) { let f = cells(uv, vec2i(fn_), 1.0, 102u, 0.0); fil = (sqrt(max(1.0 - f.f1 * f.f1 * 3.0, 0.0)) * r1(hu(f.h)) - 0.25) * k2; }
    H = (-pit * 0.4 * (1.0 - turf) + fil * 0.5 * turf + 0.05) * cs * k;
    O = (-pit * 0.4 * (1.0 - turf) + fil * 0.6 * turf + 0.06) * k;
    M = (fil * turf + (r.z - 0.5) * 0.3) * k;
  }
  o.h = H + turf * cs * 0.2; o.o = O; o.m = M + (turf - 0.4) * 0.4; o.v = 1.0 - k;
  return o;
}

${LIVE_WGSL}
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  LY = lays[part];
  TX = texel / LY.tile;
  let uv = fract(p / LY.tile);
  let C = layC(uv);
  var s: S;
  switch LY.kind {
    case 0u: { if (LY.cal2.w > 0.5) { s = meanderSoft(uv, C); } else { s = meander(uv, C); } }
    case 1u: { if (LY.cal3.z < 0.5) { s = cups(uv, C); } else if (LY.cal2.w < 0.5) { s = wallsLive(uv, C); } else { s = cupsLive(uv, C); } }
    case 2u: { s = lobes(uv, C); }
    case 3u: { if (LY.cal3.z > 0.5) { s = poritesLive(uv, C); } else { s = porites(uv, C); } }
    case 4u: { if (LY.cal3.z > 0.5) { s = acroLive(uv, C); } else { s = acro(uv, C); } }
    case 5u: { s = verr(uv, C); }
    case 6u: { if (LY.cal3.z > 0.5) { s = tableLive(uv, C); } else { s = table(uv, C); } }
    case 7u: { s = crust(uv, C); }
    default: { s = deadk(uv, C); }
  }
  var d: Detail;
  d.color = vec3f(s.o, s.m, 0.0);
  d.height = s.h * LY.tile * LY.amp;
  d.cavity = s.o; d.rough = 0.8; d.metal = 0.0; d.variance = s.v;
  return d;
}
`;
