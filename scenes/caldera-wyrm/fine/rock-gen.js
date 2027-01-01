export const ROCK_GEN = /* wgsl */ `
@in ro r_mask: array<f32>;
const RK_SUN = vec3f(-0.935, 0.292, -0.199);
var<private> rk_L: vec2f;
var<private> rk_Lm: vec2f;
var<private> rk_rise: f32;
var<private> rk_side: f32;
const RK_T0 = 0.25; const RK_T1 = 0.185; const RK_S0 = 0.1; const RK_S1 = -0.01;
const RK_FORM = 0.6;

fn rk_n1(x: f32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x);
  return mix(r1(vec2i(i, 7), s), r1(vec2i(i + 1, 7), s), f * f * (3.0 - 2.0 * f));
}
fn rk_l1(x: f32, s: u32) -> f32 {
  let i = i32(floor(x)); return mix(r1(vec2i(i, 3), s), r1(vec2i(i + 1, 3), s), fract(x));
}

fn rk_l2(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let f = fract(p);
  return mix(mix(r1(i, s), r1(i + vec2i(1, 0), s), f.x), mix(r1(i + vec2i(0, 1), s), r1(i + vec2i(1, 1), s), f.x), f.y);
  }
fn rk_w2(p: vec2f, s: u32) -> vec2f { return vec2f(vn2(p, s), vn2(p + 17.3, s + 1u)) - 0.5; }
fn rk_lw2(p: vec2f, s: u32) -> vec2f { return vec2f(rk_l2(p, s), rk_l2(p + 17.3, s + 1u)) - 0.5; }
fn rk_dir(a: f32) -> vec2f { return vec2f(cos(a), sin(a)); }
fn rk_u(x: f32) -> u32 { return u32(i32(x) & 1023); }

fn rk_crack(d: f32, w: f32, t: f32) -> f32 {
  let e = max(w, t * 0.9); return (1.0 - smoothstep(e * 0.4 - t * 0.5, e + t * 0.7, abs(d))) * sqrt(min(1.0, w / e));
}
fn rk_ss(a: f32, b: f32, x: f32, t: f32) -> f32 {
  let c = 0.5 * (a + b); let h = max(0.5 * (b - a), t * 0.75); return smoothstep(c - h, c + h, x);
}

struct RkC { e: f32, l: vec2f, n: vec2f, id: vec4f, c: vec2i, nb: vec2i, sh: f32 };
fn rk_cell(p: vec2f, s: u32, jit: f32, L: vec2f, amp: f32, soft: f32) -> RkC {
  let i = vec2i(floor(p)); let f = fract(p);
  var C: array<vec2f, 9>; var d1 = 9.0; var b = 0;
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1); let h = hs(i + o, s);
    let r = vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0;
    let c = vec2f(o) + 0.5 + (r - 0.5) * jit - f; C[k] = c;
    let d = dot(c, c); if (d < d1) { d1 = d; b = k; }
  }
  let cb = C[b]; var e = 9.0; var nn = vec2f(1, 0); var nb = b;
  var o: RkC; o.c = i + vec2i(b % 3 - 1, b / 3 - 1); o.id = r4(o.c, s + 1u);
  for (var k = 0; k < 9; k++) {
    if (k == b) { continue; }
    let dv = C[k] - cb; let il = inverseSqrt(max(dot(dv, dv), 1e-6)); let n = dv * il;
    let dd = max(dot(0.5 * (cb + C[k]), n), 0.0);
    if (dd < e) { e = dd; nn = n; nb = k; }
    let dn = dot(n, L);
    if (amp > 0.0 && dn > 0.0 && dd < 0.6) {
      let hz = r4(i + vec2i(k % 3 - 1, k / 3 - 1), s + 1u).z;
      let dh = (hz - o.id.z + 0.15) * amp;

      let len = min(dh / rk_rise, 0.45) * dn;
      let tv = C[k] - n * dot(C[k], n);
      let flank = 1.0 - smoothstep(0.25, 0.6, length(tv) * il * 1.2);
      o.sh = max(o.sh, (1.0 - smoothstep(len * 0.5 - soft, len + soft, dd)) * smoothstep(0.0, amp * 0.25, dh) * flank);
    }
  }
  o.e = e; o.l = -cb; o.n = nn; o.nb = i + vec2i(nb % 3 - 1, nb / 3 - 1);
  return o;
}
fn rk_pair(a: vec2i, b: vec2i, s: u32) -> f32 { return r1(a * 3 + b * 3 + abs(a - b) * vec2i(31, 17), s); }

fn rk_cut(i: f32, s: u32, j: f32) -> f32 { return i + (r1(vec2i(i32(i), 11), s) - 0.5) * j; }
fn rk_part(x: f32, s: u32, j: f32) -> vec4f {
  var i = floor(x); var a = rk_cut(i, s, j); var b = rk_cut(i + 1.0, s, j);
  if (x < a) { i -= 1.0; b = a; a = rk_cut(i, s, j); } else if (x >= b) { i += 1.0; a = b; b = rk_cut(i + 1.0, s, j); }
  return vec4f(i, (x - a) / (b - a), b - a, a);
}

struct RkF { l: vec2f, e: f32, id: vec4f, n: vec2f, sh: f32, lvl: f32 };
fn rk_split(l0: vec2f, size: f32, seed: u32, depth: i32, keep: f32, L: vec2f, amp: f32, t: f32) -> RkF {
  var o: RkF; o.l = l0; o.e = 9.0; o.n = vec2f(1, 0);
  var h = pcg(seed); var sz = size; var a = f32(h & 1023u) / 1023.0 * TAU;
  for (var i = 0; i < 4; i++) {
    if (i >= depth) { break; }
    h = pcg(h + u32(i) * 77u);
    let r = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    if (i > 0 && r.z < keep) { break; }
    a += 1.5708 + (r.x - 0.5) * 1.3;
    let n = rk_dir(a);
    let d = dot(o.l, n) - (r.y - 0.5) * sz * 0.5;
    let sg = select(-1.0, 1.0, d > 0.0);
    let outn = -n * sg;
    if (abs(d) < o.e) { o.e = abs(d); o.n = outn; o.lvl = f32(i); }

    let dh = (fract(r.z * 7.31 + r.x * 3.1) - 0.5) * sg * amp * (1.0 - 0.2 * f32(i));
    let len = min(max(dh, 0.0) / rk_rise, sz * 0.3) * max(dot(outn, L), 0.0);
    o.sh = max(o.sh, (1.0 - smoothstep(len * 0.5 - t, len + t + 0.02, abs(d))) * smoothstep(0.0, 0.03, len));
    o.l -= n * sg * sz * 0.25;
    h = pcg(h * 2u + select(0u, 1u, d > 0.0) + 0x9e37u);
    sz *= 0.62;
  }
  let h2 = pcg(h);
  o.id = vec4f(f32(h & 0xffffu), f32(h >> 16u), f32(h2 & 0xffffu), f32(h2 >> 16u)) / 65535.0;
  return o;
}

struct RkM { h: f32, tone: f32, cav: f32, g: vec2f, sh: f32, ves: f32, brk: f32, s0: f32 };

fn rk_cast(dh: f32, dist: f32, lim: f32, t: f32) -> f32 {
  let len = min(max(dh, 0.0) / rk_rise, lim);
  return (1.0 - smoothstep(len * 0.3 - t, len + t + 0.03, dist)) * smoothstep(0.0, 0.05, dh);
}

fn rk_vis(s: f32, t: f32) -> f32 { return select(vis(s, t), 1.0, g_form); }

fn rk_slabs(F: vec2f, p: vec2f, t: f32) -> RkM {
  var o: RkM;
  let sz = vec2f(3.6, 4.8); let sm = 4.1;
  let W = F + rk_lw2(p * 0.7, 3110u) * 0.7 + rk_lw2(p * 2.9, 3112u) * 0.16;
  let C = rk_cell(W / sz, 3120u, 0.9, normalize(rk_Lm / sz), 0.16, 0.01 + t / sm);
  let e = C.e * sm; let l = C.l * sz;
  let id = C.id; let id2 = r4(C.c, 3125u);
  let tl = rk_dir(id.x * TAU) * (0.08 + 0.16 * id.y);
  var h = dot(l, tl) * 0.8 + (id.z - 0.5) * 0.4; var g = tl;
  var sh = C.sh;
  let pr = rk_pair(C.c, C.nb, 3126u);
  let open_ = smoothstep(0.1, 0.6, pr);
  let w = 0.04 + 0.16 * open_ * (0.6 + 0.8 * rk_l2(p * 1.5, 3127u));
  let crack = rk_crack(e, w, t);
  let bev = rk_ss(0.0, 0.25 + 0.35 * id.w, e, t);
  var tone = (id2.x - 0.5) * 0.3;
  var cav = max(crack, (1.0 - bev) * 0.35 * open_);

  let brk = smoothstep(0.15, 0.75, id2.w);
  let bk = (0.7 + 0.3 * brk) * rk_vis(0.4, t);
  let S = rk_split(l + rk_lw2(p * 4.0, 3128u) * 0.1, 4.0, hs(C.c, 3129u), 3 + i32(brk * 1.99), 0.15, rk_Lm, 0.3 * bk, t);
  let bt = (S.id.xy - 0.5) * 0.6 * bk;
  let sc = rk_crack(S.e, (0.055 - 0.01 * S.lvl) * (0.5 + brk), t) * bk;
  let sb = 1.0 - rk_ss(0.0, 0.16, S.e, t);
  h += (dot(S.l, bt) * 0.6 + (S.id.z - 0.5) * 0.2 * bk) * (1.0 - sb) - sb * 0.04 * bk - sc * 0.04;
  g += bt - S.n * sb * 0.6 * bk;
  sh = max(sh, S.sh * 0.85);
  tone += (S.id.w - 0.5) * 1.3 * bk;
  cav = max(cav, sc * 0.85);

  let lk = smoothstep(0.45, 0.7, id2.y) * rk_vis(0.3, t);
  if (lk > 0.0) {
    let ld = normalize(tl);
    let P = rk_part((dot(l, ld) + 0.35 * rk_l2(l * 1.2 + S.id.x * 9.0, 3134u)) / 0.5, 3135u + rk_u(f32(C.c.x)), 0.8);
    let rl = r1(vec2i(i32(P.x), C.c.y), 3136u);
    let stp = smoothstep(0.0, 0.3, P.y);
    h += (stp * (1.0 - P.y * 0.7) * (1.0 - smoothstep(0.8, 1.0, P.y)) - 0.45) * 0.08 * lk;
    g += ld * select(-0.15, 0.8, P.y < 0.3) * lk;
    tone += ((rl - 0.5) * 0.6 + (stp - 0.8) * 0.8) * lk;
    cav = max(cav, (1.0 - stp) * 0.5 * lk);
  }
  h = h * bev - (1.0 - bev) * (0.1 + 0.15 * open_) - crack * 0.06;
  g -= C.n * (1.0 - bev) * 0.8;
  o.h = h; o.g = g; o.tone = tone - 0.04; o.cav = cav; o.sh = sh; o.s0 = -0.19;
  o.ves = id2.z; o.brk = sat(0.25 + 0.6 * brk * (0.4 + 0.8 * S.id.x) + (1.0 - bev) * 0.6);
  return o;
}

fn rk_lobes(F: vec2f, p: vec2f, t: f32) -> RkM {
  var o: RkM;
  let W = F + rk_w2(p * 0.4, 3210u) * 1.3 + rk_lw2(p * 1.6, 3212u) * 0.35 + rk_lw2(p * 5.0, 3214u) * 0.08;
  let cw = 3.6; let cl = 4.2;
  let q = W / vec2f(cw, cl); let i = vec2i(floor(q)); let f = fract(q);
  var best = 1e9; var near = 1e9; var L = vec2f(0); var d0 = 9.0; var nrm = vec2f(0, 1); var cc = vec2i(0);
  var rw0 = 2.0;
  var D: array<f32, 12>; var O: array<f32, 12>; var V: array<vec2f, 12>;
  for (var k = 0; k < 12; k++) {
    let oo = vec2i(k % 3 - 1, k / 3 - 2); let r = r4(i + oo, 3220u);
    let c = vec2f(oo) + vec2f(0.25 + 0.5 * r.x, 0.8 * r.y) - f;
    var l = -c * vec2f(cw, cl);
    l.x -= l.y * (fract(r.z * 7.0) - 0.5) * 0.2;

    let rad = 2.3 + 0.6 * r.z; let len = 6.8 + 1.4 * r.w;
    let y = clamp(l.y, -1.6, len - rad);
    let rw = rad * (0.72 + 0.28 * sat(y / (len - rad)));
    let dv = vec2f(l.x, (l.y - y) * select(1.15, 1.5, l.y < y)); let dl = max(length(dv), 1e-3);
    let d = dl - rw;
    let ord = f32(i.y + oo.y) + 0.8 * r.y;
    D[k] = d; O[k] = ord; V[k] = dv / dl;

    let key = select(ord, 1e5 + d, d >= 0.0);
    if (key < near) { near = key; best = ord; L = l; d0 = d; nrm = dv / dl; cc = i + oo; rw0 = rw; }
  }
  var under = 9.0; var sh = 0.0; var below = 0.0;
  for (var k = 0; k < 12; k++) {
    if (O[k] > best) { let xb = sat(-D[k] / 1.5); below = max(below, 1.0 - (1.0 - xb) * (1.0 - xb)); }
    if (O[k] < best || d0 >= 0.0) {
      under = min(under, D[k]);
      let facing = sat(dot(V[k], -rk_Lm) * 1.4 + 0.1);
      sh = max(sh, rk_cast(0.45 * facing, max(D[k], 0.0), 1.1, t));
    }
  }
  let r2 = r4(cc, 3221u);
  let inset = max(-d0, 0.0);
  let rim = smoothstep(0.0, 1.2, inset);
  let x = sat(inset / 1.5);
  let dome = 1.0 - (1.0 - x) * (1.0 - x);
  let foot = 1.0 - smoothstep(0.0, 0.8, max(under, 0.0));
  var h = max(dome, below * 0.7) * 0.5 - 0.34 + (r2.x - 0.5) * 0.15 * rim - foot * 0.06;
  var g = -nrm * (1.0 - x) * 0.7 * step(d0, 0.0);
  var tone = (r2.y - 0.5) * 0.3 * rim + (rim - 0.75) * 0.4;
  var cav = max(rk_crack(min(abs(d0), max(under, 0.0)), 0.09, t), max(foot * 0.55, smoothstep(0.0, 0.3, d0) * 0.7));
  let lx = clamp(L.x / rw0, -1.2, 1.2);

  let fk = smoothstep(0.3, 0.6, r2.w) * rk_vis(0.35, t) * smoothstep(0.2, 0.8, inset);
  let P = rk_part((L.y - 2.0 * lx * lx + 0.7 * vn2(L * 0.7 + r2.xy * 9.0, 3225u)) / 0.8, 3226u + rk_u(f32(cc.x * 7 + cc.y)), 0.9);
  let rf = r4(vec2i(i32(P.x), cc.x * 31 + cc.y), 3227u);
  let span = smoothstep(0.4, 0.6, vn2(vec2f(L.x * 0.8 + rf.x * 20.0, P.x * 3.3), 3228u));
  let amp = fk * span * (0.5 + rf.y);
  let prof = smoothstep(0.0, 0.7, P.y) * (1.0 - smoothstep(0.7, 1.0, P.y));
  h += (prof - 0.45) * 0.2 * amp;
  let fd = normalize(vec2f(-4.0 * lx / rw0, 1.0));
  g += fd * mix(0.45, -0.9, smoothstep(0.6, 0.8, P.y)) * (1.0 - smoothstep(0.92, 1.0, P.y)) * amp;
  tone += (prof - 0.45) * 0.9 * amp;
  cav = max(cav, (1.0 - smoothstep(0.0, 0.25, min(P.y, 1.0 - P.y))) * 0.6 * sat(amp));

  let pk = (1.0 - 0.4 * fk) * rk_vis(0.45, t) * smoothstep(0.0, 0.4, inset);
  let S = rk_split(vec2f(L.x, L.y - 3.0) + rk_lw2(p * 3.0, 3229u) * 0.14, 4.5, hs(cc, 3230u), 4, 0.15, rk_Lm, 0.25 * pk, t);
  let pt = (S.id.xy - 0.5) * 0.55 * pk;
  let pc = rk_crack(S.e, 0.065 - 0.012 * S.lvl, t) * pk;
  h += (dot(S.l, pt) * 0.5 + (S.id.z - 0.5) * 0.16) * pk * rk_ss(0.0, 0.12, S.e, t) - pc * 0.05;
  g += pt;
  sh = max(sh, S.sh * 0.8);
  tone += (S.id.w - 0.5) * 1.3 * pk;
  cav = max(cav, pc * 0.9);
  o.h = h; o.g = g; o.tone = tone + 0.015; o.cav = cav; o.sh = sh; o.s0 = 0.05;
  o.ves = sat(r2.z * 0.8 + (1.0 - rim) * 0.4); o.brk = sat(0.25 + 0.6 * pk * S.id.x + foot * 0.6);
  return o;
}

fn rk_face(p: vec2f, t: f32) -> RkM {
  var o: RkM;
  let q = p + rk_w2(p * 0.3, 4101u) * 0.8 + rk_lw2(p * 2.1, 4103u) * 0.14 + rk_lw2(p * 7.0, 4140u) * 0.05 * rk_vis(0.1, t);

  let yb = (q.y + q.x * 0.05 + 2.0 * vn2(p * vec2f(0.05, 0.1), 4105u)) / 3.8;
  let Bd = rk_part(yb, 4106u, 0.7);
  let bi = Bd.x; let th = Bd.z * 3.8; let ym = Bd.y * th;
  let rb = r4(vec2i(i32(bi), 5), 4107u); let bs = 4200u + rk_u(bi) * 16u;
  let zn = vn2(vec2f(p.x * 0.11, bi * 3.7), 4108u) + (rb.x - 0.5) * 0.35;
  let topd = th * (0.08 + 0.25 * rb.w) + (rk_l1(q.x * 0.9, bs) - 0.5) * 0.8 + (rk_l1(q.x * 3.1, bs + 12u) - 0.5) * 0.25;
  let core = smoothstep(topd - 0.04, topd + 0.08, ym);
  var h = (rb.z - 0.5) * 0.25; var g = vec2f(0); var tone = (rb.y - 0.5) * 0.25; var cav = 0.0; var sh = 0.0;
  var ves = 0.75; var brk = 0.8;
  let sx = select(-1.0, 1.0, rk_Lm.x > 0.0);
  let cw = 0.6 + 0.6 * rb.y;
  let lean = (rb.x - 0.5) * 0.3 + (vn2(vec2f(p.x * 0.08, bi), 4109u) - 0.5) * 0.4;
  let X = rk_part((q.x + ym * lean) / cw, bs + 1u, 0.8);
  let ci = i32(X.x); let cf = X.y; let wd = X.z * cw;
  let rc = r4(vec2i(ci, 1), bs + 2u);

  let colk = step(0.44, zn + (rc.w - 0.5) * 0.08) * core;
  if (colk > 0.0) {
    let dl = 1.1 + 1.8 * rc.y;
    let Y = rk_part(ym / dl + rc.z * 9.0 + (cf - 0.5) * (rc.w - 0.5) * 0.4, bs + 3u + u32(ci & 63) * 977u, 0.9);
    let rd = r4(vec2i(ci, i32(Y.x)), bs + 4u);
    let grp = (rk_n1(X.x * 0.3, bs + 5u) - 0.5) * 0.5;
    let outc = (rc.z - 0.5) * 0.3 + grp + (rd.w - 0.5) * 0.12;
    let rn = r4(vec2i(ci + i32(sx), 1), bs + 2u);
    let outn = (rn.z - 0.5) * 0.3 + (rk_n1((X.x + sx) * 0.3, bs + 5u) - 0.5) * 0.5;
    let m1 = 0.2 + 0.45 * fract(rc.x * 3.7 + rd.x * 0.2);
    let m2 = min(0.92, m1 + 0.5 * fract(rc.y * 5.1) * step(0.4, rc.w));
    let s1 = 0.5 + 0.9 * rc.y * 0.7 + 0.3 * rd.x; let s2 = (rd.z - 0.5) * 0.7; let s3 = -0.5 - 0.9 * rc.x;
    var sl = s3; var fi = 2.0;
    if (cf < m1) { sl = s1; fi = 0.0; } else if (cf < m2) { sl = s2; fi = 1.0; }
    let hh = (min(cf, m1) * s1 + clamp(cf - m1, 0.0, m2 - m1) * s2 + max(cf - m2, 0.0) * s3) * wd * 0.4;
    let ex = min(cf, 1.0 - cf) * wd; let ey = min(Y.y, 1.0 - Y.y) * Y.z * dl;
    let eb = smoothstep(0.0, max(min(0.2, wd * 0.4), t), ex) * smoothstep(0.0, max(0.15, t), ey);
    let jx = rk_crack(ex, 0.025 + 0.06 * rc.w * rc.w, t);
    let jy = rk_crack(ey, 0.03, t) * step(0.35, fract(rd.z * 3.3 + step(0.5, Y.y) * 0.5) );
    let ch = (ym + rc.y * 5.0 + 0.08 * cf * cf) / (0.16 + 0.12 * rc.z);
    let chisel = (smoothstep(0.0, 0.7, fract(ch)) - 0.5) * rk_vis(0.14, t) * step(0.6, rd.y);
    let v = colk * rk_vis(cw * 0.6, t);
    let dist = select(cf, 1.0 - cf, sx > 0.0) * wd / max(abs(rk_Lm.x), 0.45);
    h += ((hh - 0.1 + outc - grp) * eb + grp - (1.0 - eb) * 0.04 - jx * 0.04 - jy * 0.03 + chisel * 0.01) * v;
    g += vec2f(sl * 0.7, (rd.x - 0.5) * 0.35) * v;
    sh = max(sh, rk_cast(outn - ((rc.z - 0.5) * 0.3 + grp) + 0.06 + (rd.w - 0.5) * 0.08, dist, wd * 0.6, t + 0.04) * 0.85 * v);
    let fr = fract(rd.y * 5.3 + fi * 0.37);
    tone += ((rc.x - 0.5) * 0.8 + (rd.z - 0.5) * 0.6 + (fr - 0.5) * 0.5 + chisel * 0.2) * v;
    cav = max(cav, max(jx, jy * 0.8) * v);
    ves = mix(ves, 0.1 + 0.5 * rd.w * rd.x + 0.4 * (1.0 - smoothstep(topd, topd + 0.8, ym)), colk);
    brk = mix(brk, 0.15 + 0.7 * rd.y, colk);
  }
  let bedk = 1.0 - colk;
  if (bedk > 0.0) {

    let v = bedk * rk_vis(0.3, t);
    let bsz = vec2f(1.6 + 1.2 * rb.y, 0.5 + 0.3 * rb.w);
    let bq = vec2f(q.x, ym + bi * 7.0 + 0.3 * (vn2(vec2f(q.x * 0.5, bi), 4120u) - 0.5));
    let C = rk_cell(bq / bsz, bs + 6u, 0.85, normalize(rk_Lm / bsz), 0.5, 0.03 + t / bsz.y);
    let l = C.l * bsz;

    let nm = normalize(C.n / bsz);
    let e = C.e / length(C.n / bsz);
    let course = rk_part(ym / 0.9 + 0.5 * vn2(vec2f(q.x * 0.25, 3.0), bs + 10u), bs + 11u, 0.8);
    let rcs = r4(vec2i(i32(course.x), 4), bs + 14u);
    let tl = (C.id.xy - 0.5) * vec2f(0.6, 0.9);
    let pr = rk_pair(C.c, C.nb, bs + 8u);
    let horiz = abs(nm.y);
    let op = mix(step(0.55, pr), 0.4 + 0.6 * pr, horiz);
    let cr = rk_crack(e, 0.03 + 0.03 * pr, t) * op;
    let bv = 1.0 - rk_ss(0.0, 0.14, e, t);

    let tread = bv * sat(-nm.y * 1.5);
    h += (((C.id.z - 0.5) * 0.3 + dot(l, tl) * 0.5) * rk_ss(0.0, 0.25, e, t) + (rcs.x - 0.5) * 0.12 * smoothstep(0.0, 0.2, min(course.y, 1.0 - course.y))) * v - (bv * 0.05 + cr * 0.04) * v;
    g += (tl - nm * bv * 1.1) * v;
    sh = max(sh, C.sh * v);
    tone += ((C.id.w - 0.5) * 1.0 + (rcs.y - 0.5) * 0.4 + tread * 0.35) * v;
    cav = max(cav, max(cr * 0.9, bv * sat(nm.y) * 0.45) * v);
    ves = mix(ves, 0.35 + 0.6 * rcs.z, bedk); brk = mix(brk, 0.4 + 0.6 * C.id.x, bedk);
  }
  let bd = min(ym, th - ym);
  let con = 0.35 + 0.65 * smoothstep(0.25, 0.55, vn2(vec2f(p.x * 0.2, (bi + step(0.5, Bd.y)) * 4.1), 4130u));
  let seam = rk_crack(bd, 0.1, t) * con;
  let rec = (1.0 - smoothstep(0.0, 0.7, ym)) * con;
  h = h * smoothstep(0.0, 0.3, bd) - seam * 0.08 - rec * 0.18 * smoothstep(0.0, 0.12, ym);
  cav = max(cav, max(seam, rec * 0.55));
  sh = max(sh, rk_cast(0.25 * con * max(-rk_Lm.y, 0.3), ym, 0.8, t));
  o.h = h + 0.04; o.g = g; o.tone = tone; o.cav = cav; o.sh = sh; o.ves = sat(ves); o.brk = brk;
  return o;
}

struct RkO { h: f32, tone: f32, sun: f32 };

fn rk_facets(p: vec2f, sz: vec2f, s: u32, t: f32, open_: f32, L: vec2f) -> vec4f {
  let q = p / sz; let sm = 0.5 * (sz.x + sz.y);
  let C = rk_cell(q + rk_lw2(q * 1.3, s + 3u) * 0.4, s, 0.95, normalize(L / sz), 0.3, 0.03 + t / sm);
  let pr = rk_pair(C.c, C.nb, s + 5u);
  let op = smoothstep(0.95 - open_, 1.1 - open_, pr);
  let e = C.e * sm;
  let tl = (C.id.xy - 0.5) * 1.4;
  let cn = rk_dir(fract(C.id.z * 5.7) * TAU); let cd = dot(C.l, cn) - 0.12 - 0.2 * C.id.w;
  let chip = smoothstep(-0.02, 0.02, cd);
  var g = tl - cn * 1.2 * chip;
  var h = dot(C.l, tl) * 0.3 + (C.id.z - 0.5) * 0.25 - max(cd, 0.0) * 0.6;
  let cr = rk_crack(e, sm * (0.015 + 0.03 * fract(pr * 7.0)), t) * op;
  let bv = 1.0 - smoothstep(0.0, max(sm * 0.1, t * 1.5), e);
  h = h * (1.0 - bv) - bv * 0.06 * op - cr * 0.06;
  g -= C.n * bv * op * 0.8;
  return vec4f(h, (C.id.w - 0.5) - 0.25 * chip + 0.05, max(cr, bv * op * 0.3), mix(clamp(-dot(g, L) * 0.8, -0.8, 0.8), -0.8, C.sh * 0.8));
}

fn rk_ves(p: vec2f, sz: f32, s: u32, t: f32, dens: f32, st: f32, L: vec2f) -> vec4f {
  let q = p / vec2f(sz * st, sz); let i = vec2i(floor(q)); let f = fract(q);
  var o = vec4f(0);
  let b = vec2i(floor(f - 0.5));
  for (var k = 0; k < 4; k++) {
    let oo = b + vec2i(k & 1, k >> 1); let r = r4(i + oo, s);
    if (r.w > dens) { continue; }
    let c = f - (vec2f(oo) + 0.3 + 0.4 * r.xy);
    let rad = 0.16 + 0.3 * r.z * r.z * (0.6 + 0.4 * r.z);
    if (dot(c, c) > rad * rad * 3.0) { continue; }
    let u = fract(r.x * 37.0 + r.w * 11.0);
    var l = rot(c, (u - 0.5) * 1.6) / rad;
    l.y *= 1.0 + 0.7 * fract(u * 7.0);

    let a = atan2(l.y, l.x + 1e-5);
    let d = length(l) * (1.0 + 0.16 * sin(a * 3.0 + u * 40.0) + 0.1 * sin(a * 5.0 + r.y * 50.0) + 0.06 * sin(a * 8.0 + r.x * 70.0));
    if (d > 1.4) { continue; }
    let aa = min(t / (rad * sz), 0.8);
    let ins = 1.0 - smoothstep(1.0 - aa * 0.7 - 0.04, 1.0 + aa * 0.5, d);
    let dep = ins * (0.6 + 0.4 * sqrt(sat(1.0 - d * d))) * (0.75 + 0.25 * r.z);
    let wl = -dot(c / rad, L);
    if (dep > o.x) { o.x = dep; o.z = clamp(wl * 1.8 - 0.6, -1.0, 0.5) * ins; }
    o.w = max(o.w, ins);
    o.y = max(o.y, 1.0 - smoothstep(0.0, 0.3 + aa, abs(d - 1.12)));
  }
  o.y *= 1.0 - o.w;
  return o;
}

fn rk_stone(p: vec2f, t: f32, M: RkM, s: u32) -> RkO {
  var o: RkO;
  let brk = sat(M.brk);
  if (vis(0.25, t) <= 0.0) { return o; }
  let patch_ = smoothstep(0.3, 0.7, vn2(p * 1.8, s + 1u));
  let grain = select(vec2f(1.35, 1.0), vec2f(1.0, 1.25), rk_side > 0.5);
  for (var i = 0; i < 4; i++) {
    var sz = 0.6; var A = 1.3; var op = 0.25 + 0.6 * brk;
    if (i == 1) { sz = 0.2; A = 1.3; op = 0.3 + 0.6 * brk; }
    if (i == 2) { sz = 0.075; A = 1.2; op = 0.25 + 0.5 * brk; }
    if (i == 3) { sz = 0.028; A = 0.9; op = 0.35; }
    let v = vis(sz * 0.5, t);
    if (v <= 0.0) { break; }
    let k = v * A * mix(0.55, 1.2, sat(brk * 0.8 + (patch_ - 0.5) * 0.8));
    let ra = (f32(i & 1) - 0.5) * 0.7 + f32(i) * 0.2;
    let F = rk_facets(rot(p, ra) + f32(i) * 3.1, sz * grain, s + 10u + u32(i) * 10u, t, op, rot(rk_L, ra));
    o.h += F.x * sz * 0.4 * k;
    let fk = select(1.35, 1.0, i == 0);
    o.tone += (F.y * 0.5 - F.z * 1.0 + 0.09 * op + select(0.02, 0.05, i == 0)) * k * fk;
    o.sun += (F.w * 0.6 + 0.055) * k * fk;
  }

  if (vis(0.06, t) > 0.0) {
    let clus = vn2(p * vec2f(3.0, 6.0), s + 61u);
    let vb = smoothstep(0.15, 0.75, M.ves * 0.9 + (vn2(p * vec2f(1.2, 3.0), s + 60u) - 0.5) * 0.9 + (clus - 0.5) * 0.7);
    let st = 1.2 + 0.3 * rk_side;
    let pw = p + rk_lw2(p * 40.0, s + 62u) * 0.006;
    for (var i = 0; i < 4; i++) {
      var sz = 0.14; var d = 0.08 + 0.6 * vb * vb;
      if (i == 1) { sz = 0.07; d = 0.2 + 0.8 * vb; }
      if (i == 2) { sz = 0.034; d = 0.3 + 0.7 * vb; }
      if (i == 3) { sz = 0.014; d = 0.3 + 0.6 * vb; }
      let v = vis(sz * 0.45, t);
      if (v <= 0.0) { break; }
      let V = rk_ves(pw + f32(i) * 5.3, sz, s + 70u + u32(i), t, d, st, rk_L);
      let mean = 0.15 * d;
      o.h += (V.y * 0.03 - V.x * 0.25) * sz * v;
      o.tone += ((mean - V.x) * 1.5 + V.y * 0.15) * v;
      o.sun += (V.z * 1.3 + mean * 0.5) * v;
    }
  }

  for (var i = 0; i < 2; i++) {
    let sz = select(0.04, 0.016, i == 1);
    let cv = vis(sz * 0.35, t);
    if (cv <= 0.0) { break; }
    let cl = smoothstep(0.4, 0.7, vn2(p * 5.0, s + 80u)) * (1.0 - M.ves * 0.7);
    let q = p / sz + f32(i) * 9.0; let c = vec2i(floor(q)); let r = r4(c, s + 81u + u32(i));
    if (r.w > 0.6 * cl) { continue; }
    let l0 = fract(q) - 0.5 - (r.xy - 0.5) * 0.3;
    let l = rot(l0, r.z * TAU);
    let d = max(max(abs(l.x) - 0.26, abs(l.y) - 0.11 - 0.07 * r.x), (abs(l.x) + abs(l.y)) * 0.75 - 0.24);
    let x = edge(-d * sz, t) * cv;
    o.tone += select(-0.5, 0.6, fract(r.z * 13.0) > 0.35) * x; o.h += x * sz * 0.05;
    o.sun += x * clamp(dot(l0, rk_L) * 4.0, -0.6, 0.6);
  }
  return o;
}

struct RkK { h: f32, c: f32, id: f32, lit: f32, sh: f32, ao: f32 };
fn rk_clasts(p: vec2f, sz: f32, s: u32, t: f32, dens: f32, L: vec2f) -> RkK {
  var o: RkK;
  let q = p / sz; let i = vec2i(floor(q)); let f = fract(q);
  for (var k = 0; k < 9; k++) {
    let oo = vec2i(k % 3 - 1, k / 3 - 1); let r = r4(i + oo, s);
    if (r.w > dens) { continue; }
    let c = f - (vec2f(oo) + 0.2 + 0.6 * r.xy);
    let rad = 0.24 + 0.36 * r.z * (0.5 + 0.5 * r.z) + 0.04;
    if (dot(c, c) > rad * rad * 3.2) { continue; }
    let r2 = r4(i + oo, s + 1u);
    let an = r2.x * TAU; let ca = cos(an); let sa = sin(an);
    let el = 1.0 + 0.6 * r2.y;
    let l = vec2f(ca * c.x + sa * c.y, (ca * c.y - sa * c.x) * el) / rad;
    let cs = c + L * rad * 0.55;
    let ls = vec2f(ca * cs.x + sa * cs.y, (ca * cs.y - sa * cs.x) * el) / rad;

    var d = -9.0; var ds = -9.0; var hmin = 9.0; var fn_ = vec2f(0);
    for (var j = 0; j < 6; j++) {
      let jr = fract(r2.x * 7.0 + f32(j) * 0.618 + r.y * 3.1);
      let a = (f32(j) + 0.7 * jr) * 1.0472;
      let n = vec2f(cos(a), sin(a)); let off = 0.7 + 0.32 * fract(jr * 17.0);
      let e = dot(l, n) - off;
      d = max(d, e);
      ds = max(ds, dot(ls, n) - off);
      let hj = -e * (0.9 + 1.6 * fract(jr * 31.0));
      if (hj < hmin) { hmin = hj; fn_ = n; }
    }

    let lump = 0.15 + 0.5 * fract(r2.y * 9.1);
    let rr = length(l) - 0.95 - 0.08 * sin(l.x * 7.0 + r.x * 30.0) * sin(l.y * 6.0 + r.y * 30.0);
    d = mix(d, rr, lump); ds = mix(ds, length(ls) - 0.95, lump);
    let cov = edge(-d * rad * sz, t);
    o.sh = max(o.sh, 1.0 - smoothstep(-0.2, 0.2 + t / (rad * sz), ds));
    o.ao = max(o.ao, 1.0 - smoothstep(-0.05, 0.4, d));
    if (cov <= 0.0) { continue; }
    let top = (r2.zw - 0.5) * 1.0;
    let cap = 0.55 + 0.3 * r2.w - dot(c / rad, top) * 0.4;
    let nw = vec2f(ca * fn_.x - sa * fn_.y, sa * fn_.x + ca * fn_.y);
    let nrm = mix(select(nw, top, hmin > cap), c / rad * 1.1, 0.2 + lump * 0.5);
    let H = (0.2 * sat(-d * 4.0) + mix(min(hmin, cap), sqrt(sat(-d * 1.3)) * 0.7, lump)) * rad * (0.7 + 0.5 * r.z);
    if (H * cov > o.h) { o.h = H * cov; o.c = cov; o.id = r2.z; o.lit = dot(nrm, L); }
  }
  return o;
}

fn rk_cinder(p: vec2f, t: f32, M: RkM, s: u32) -> RkO {
  var o: RkO;
  let drift = sat(smoothstep(0.3, 0.7, fb2(p * 0.8, s + 1u, 2)) * 0.8 + M.cav * 0.5 + (M.ves - 0.5) * 0.4);
  var cov = 0.0;

  let mv = vis(0.35, t);
  if (mv > 0.0) {
    let F = rot(p, 0.5);
    let C = rk_cell((F + rk_lw2(p * 2.5, s + 3u) * 0.25) / vec2f(0.7, 1.3), s + 5u, 0.95, normalize(rot(rk_L, 0.5) / vec2f(0.7, 1.3)), 0.35, 0.08 + t);
    let ash = smoothstep(0.35, 0.65, C.id.w * 0.6 + (1.0 - drift) * 0.5);
    let ed = smoothstep(0.0, 0.2, C.e);
    let tl = (C.id.xy - 0.5) * 1.2;
    o.tone += ((ash - 0.5) * 0.9 - (1.0 - ed) * 0.3 + 0.02) * mv;
    o.sun += (mix(-dot(tl, rot(rk_L, 0.5)), -0.8, C.sh) + 0.12) * 0.8 * mv;
    o.h += ((C.id.z - 0.5) * 0.08 * ed + dot(C.l, tl) * 0.05) * mv;
  }
  for (var i = 0; i < 6; i++) {
    var sz = 0.6; var d = 0.1 + 0.5 * drift * drift;
    if (i == 1) { sz = 0.26; d = 0.15 + 0.8 * drift; }
    if (i == 2) { sz = 0.11; d = 0.3 + 0.7 * drift; }
    if (i == 3) { sz = 0.05; d = 0.95 - 0.4 * drift; }
    if (i == 4) { sz = 0.022; d = 0.9; }
    if (i == 5) { sz = 0.0085; d = 0.9; }
    let v = vis(sz * 0.4, t);
    if (v <= 0.0 || cov > 0.97) { break; }
    let ra = f32(i) * 1.1;
    let C = rk_clasts(rot(p, ra) + f32(i) * 17.0, sz, s + 10u + u32(i) * 7u, t, min(d, 1.0), rot(rk_L, ra));
    let dd = min(d, 1.0);
    let free = (1.0 - cov) * v;
    let amp = select(1.0, 0.7, i >= 3);
    let k = C.c * free;
    let under = free * (1.0 - C.c);
    o.sun += ((0.2 * dd * free) - C.sh * 1.1 * under) * amp;
    o.tone += ((0.1 * dd * free) - C.ao * 0.8 * under) * amp;
    if (k > 0.0) {

      var ct = (C.id - 0.5) * 0.8 + 0.1;
      if (C.id > 0.97) { ct = 0.45; }
      var pit = 0.0;
      let pv = vis(sz * 0.08, t);
      if (i < 4 && pv > 0.0) {
        let V = rk_ves(p + C.id * 9.0, max(sz * 0.15, 0.008), s + 90u, t, 0.9, 1.1, rk_L);
        pit = (V.x - 0.14) * pv; o.sun += (V.z + 0.08) * 0.8 * pv * k;
      }
      o.h += (C.h * 0.75 - pit * 0.05) * sz * k;
      o.tone += (ct - pit * 1.2) * k * amp;
      o.sun += clamp(C.lit * 1.3, -1.1, 1.0) * k * amp;
    }
    cov += k;
  }
  return o;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var o = detailInit();
  let t = texel;
  rk_side = select(1.0, 0.0, part == 3u);
  var q = p; var gw = 0.0; var M: RkM;

  let tm = max(t, 0.004);
  if (part == 3u) {
    rk_L = normalize(RK_SUN.xz); rk_rise = 0.4; rk_Lm = rot(rk_L, 0.5);
    let mq = clamp(p * 2.0 - 0.5, vec2f(0), vec2f(254.99)); let mi = vec2i(mq); let mf = fract(mq);
    let mk = mi.y * 256 + mi.x;
    let gm = mix(mix(r_mask[mk], r_mask[mk + 1], mf.x), mix(r_mask[mk + 256], r_mask[mk + 257], mf.x), mf.y);
    gw = smoothstep(0.35, 0.65, gm + (vn2(p * 1.3, 77u) - 0.5) * 0.5 * (1.0 - abs(gm * 2.0 - 1.0)));
    let F = rot(p, 0.5) + rk_w2(p * 0.04, 3101u) * 6.0;
    let z = vn2(p * 0.08, 3199u) + (rk_l2(p * 0.8, 3198u) - 0.5) * 0.06;
    if (z > 0.56) { M = rk_lobes(F, p, tm); } else { M = rk_slabs(F, p, tm); }
  } else {
    q = p + vec2f(f32(part) * 57.0, 0);
    rk_L = normalize(select(vec2f(RK_SUN.x, -RK_SUN.y), vec2f(RK_SUN.z, -RK_SUN.y), part == 4u));
    rk_Lm = rk_L; rk_rise = select(0.4, 0.8, part == 4u);
    M = rk_face(q, tm);
  }
  let bury = 1.0 - 0.4 * gw;
  if (g_form) {

    let hf = M.h * bury * RK_FORM;
    o.height = 0.4 * hf / sqrt(0.16 + hf * hf);
    return o;
  }
  let face = clamp(-dot(M.g, rk_Lm) * 1.4, -1.0, 1.0);
  var r: RkO;
  r.h = M.h * bury;
  let side = rk_side;

  let mk = mix(0.6, 1.0, smoothstep(0.003, 0.014, t));
  r.tone = (M.tone * 1.1 - M.cav * 1.2 + clamp(M.h, -0.4, 0.4) * 0.3 + mix(RK_T0, RK_T1, side)) * mix(1.0, 0.85, gw) * mk;
  r.sun = (mix(face * 0.8 + 0.3, -1.0, M.sh) - M.cav * 0.3 + M.s0 + select(mix(RK_S0, RK_S1, side), RK_S1 - 0.1, part == 4u)) * mix(1.0, 0.8, gw) * mk;
  var a: RkO; var b: RkO;
  if (gw < 1.0) { a = rk_stone(q, t, M, 5000u); }
  if (gw > 0.0) { b = rk_cinder(q, t, M, 6000u); }
  r.h += mix(a.h, b.h, gw);
  r.tone += mix(a.tone, b.tone, gw);
  r.sun += mix(a.sun, b.sun, gw) * (1.0 - 0.5 * M.sh);
  o.height = r.h;
  o.color = vec3f(1.0 + clamp(r.tone * 0.5, -1.0, 1.0));
  g_aux = clamp(r.sun * 0.75, -1.0, 1.0);
  g_cavk = 0.1;
  return o;
}`;
