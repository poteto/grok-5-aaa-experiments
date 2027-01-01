import { kernel } from './guard.js';

export const LAND_N = 1024,
  LAND_L = 5;
const MAPS = 2;

export const LAND_GEN = /* wgsl */ `
@in rw o: array<vec2f>;
const N = ${LAND_N}u;
fn wr(c: vec2i, p: vec2i) -> vec2i { return ((c % p) + p) % p; }
fn hh(c: vec2i, s: u32) -> vec4f {
  var a = pcg((bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu)); let b = pcg(a);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn h1(i: i32, n: i32, s: u32) -> vec4f { return hh(wr(vec2i(i, 7), vec2i(n, 64)), s); }

fn gn(uv: vec2f, p: vec2i, s: u32) -> f32 {
  let q = uv * vec2f(p); let i = vec2i(floor(q)); let f = q - floor(q);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var v = vec4f(0);
  for (var k = 0; k < 4; k++) {
    let c = vec2i(k & 1, k >> 1u); let a = hh(wr(i + c, p), s).x * TAU; v[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(c));
  }
  return mix(mix(v.x, v.y, u.x), mix(v.z, v.w, u.x), u.y);
}
fn fb(uv: vec2f, p0: vec2i, s: u32, n: i32) -> f32 { var p = p0; var a = 1.0; var v = 0.0;
  for (var i = 0; i < n; i++) { v += a * gn(uv, p, s + u32(i)); p *= 2; a *= 0.5; } return v; }

fn n1(x: f32, n: i32, s: u32) -> f32 {
  let q = x * f32(n); let i = i32(floor(q)); let f = fract(q);
  return mix(h1(i, n, s).x, h1(i + 1, n, s).x, f * f * (3.0 - 2.0 * f));
}
struct C { e: f32, d: f32, l: vec2f, id: vec4f, nrm: vec2f };
fn cel(uv: vec2f, p: vec2i, s: u32, jit: f32) -> C {
  let q = uv * vec2f(p); let i = vec2i(floor(q)); let f = fract(q); let asp = vec2f(1.0, f32(p.x) / f32(p.y));
  var d1 = 99.0; var b = vec2f(0); var bi = vec2i(0);
  for (var k = 0; k < 25; k++) {
    let o = vec2i(k % 5 - 2, k / 5 - 2); let r = hh(wr(i + o, p), s);
    let c = (vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f) * asp; let d = dot(c, c);
    if (d < d1) { d1 = d; b = c; bi = o; } }
  var e = 9.0; var nn = vec2f(1, 0);
  for (var k = 0; k < 25; k++) { let o = bi + vec2i(k % 5 - 2, k / 5 - 2); if (k == 12) { continue; }
    let r = hh(wr(i + o, p), s); let c = (vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f) * asp;
    let n = normalize(c - b + vec2f(1e-6, 0));
    let dd = dot(0.5 * (b + c), n); if (dd < e) { e = dd; nn = n; } }
  return C(e, sqrt(d1), -b, hh(wr(i + bi, p), s + 77u), nn);
}

fn blk(l: vec2f, id: vec4f, rad: f32) -> f32 {
  var h = rad * (0.55 + 0.4 * id.w) + dot(l, id.yz - 0.5) * 0.8;
  let st = vec2f(1.0, 1.0 + 0.5 * fract(id.x * 5.3));
  for (var k = 0; k < 6; k++) { let fk = f32(k); let a = id.x * TAU + fk * 1.0472 + 0.3 * sin(fk * 3.1 + id.y * 20.0);
    let r = rad * (0.85 + 0.3 * fract(id.z * 7.0 + fk * 0.618));
    let d = dot(l * st, vec2f(cos(a), sin(a)));
    h = min(h, (r - d) * (1.3 + 1.2 * fract(id.w * 5.0 + fk * 0.37))); }
  return h;
}

fn gully(uv: vec2f, n: i32, s: u32, sway: f32) -> vec2f {
  let x = uv.x * f32(n) + sway;
  let i = i32(floor(x)); var best = 9.0; var id = 0.0;
  for (var k = -2; k <= 2; k++) { let c = i + k; let r = h1(c, n, s);
    let cx = f32(c) + 0.5 + (r.x - 0.5) * 0.8 + 0.18 * sin(uv.y * TAU * (1.0 + floor(r.y * 2.0)) + r.z * TAU);
    let d = abs(x - cx) / (0.6 + 0.8 * r.w); if (d < best) { best = d; id = r.z; } }
  return vec2f(min(best * 1.8, 1.3), id);
}

fn cliff(uv: vec2f) -> vec2f {
  let w = vec2f(fb(uv, vec2i(3, 3), 1u, 3), fb(uv, vec2i(3, 3), 9u, 3));
  let w2 = vec2f(fb(uv, vec2i(10, 10), 13u, 3), fb(uv, vec2i(10, 10), 15u, 3));
  let w3 = vec2f(fb(uv, vec2i(32, 32), 17u, 2), fb(uv, vec2i(32, 32), 19u, 2));
  let q = uv + w * vec2f(0.07, 0.025) + w2 * 0.01 + w3 * 0.004;

  let G0 = gully(q, 4, 40u, 0.5 * fb(uv, vec2i(2, 3), 41u, 2));
  let G1 = gully(q, 9, 42u, 0.4 * fb(uv, vec2i(4, 4), 43u, 2));
  let rib = mix(0.6, G0.x * 0.6 + G1.x * 0.4, 0.45 + 0.55 * smoothstep(-0.3, 0.3, fb(uv, vec2i(3, 4), 46u, 2)));
  var h = (rib - 0.6) * 0.04; var t = (rib - 0.6) * 0.35;

  let py = q.y * 4.0; let pi = i32(floor(py)); let pf = fract(py); let rp = h1(pi, 4, 21u);
  let pk = ((pi % 4) + 4) % 4;
  var nfs = array<i32, 4>(2, 3, 3, 3); let nf = nfs[pk];
  let pinch = 0.5 * gn(uv, vec2i(3, 6), 23u);
  let by = pf * f32(nf) + (0.35 * sin(pf * TAU + rp.y * 6.0) + pinch) * sin(pf * PI);
  let bi = i32(floor(by)); let bf = fract(by); let key = pk * 5 + bi;
  let rb = hh(vec2i(key, 3), 22u);
  let along = n1(uv.x + rb.x, 3, 30u + u32(key)) * 0.55 + n1(uv.x + rb.y, 7, 60u + u32(key)) * 0.3 + n1(uv.x + rb.z, 17, 90u + u32(key)) * 0.15;
  let hard = smoothstep(0.36, 0.6, along + (rb.z - 0.5) * 0.45 + (rib - 0.6) * 0.8 + 0.2);

  let shared_ = pk == 0 || pk == 2;
  let nc = select(8 + i32(rb.y * 12.0), 22 + pk * 4, shared_);
  let jk0 = select(key, pk * 5 + 4, shared_);
  let jx = (uv.x + h1(jk0, 32, 71u).x + 0.025 * gn(uv, vec2i(5, 8), 70u) + w2.x * 0.012 + (pf - 0.5) * (rp.y - 0.5) * 0.06) * f32(nc);
  let ji = i32(floor(jx)); let sd = 100u + u32(jk0);
  let a0 = f32(ji) + (h1(ji, nc, sd).x - 0.5) * 0.8; let a1 = f32(ji + 1) + (h1(ji + 1, nc, sd).x - 0.5) * 0.8;
  var c = ji; var lo = a0; var hi = a1;
  if (jx < a0) { c = ji - 1; hi = a0; lo = f32(ji - 1) + (h1(ji - 1, nc, sd).x - 0.5) * 0.8; }
  else if (jx > a1) { c = ji + 1; lo = a1; hi = f32(ji + 2) + (h1(ji + 2, nc, sd).x - 0.5) * 0.8; }
  let rc = h1(c, nc, 200u + u32(key)); let u = (jx - lo) / (hi - lo);

  let jl = h1(c, nc, 300u + u32(jk0)); let jr = h1(c + 1, nc, 300u + u32(jk0));
  let cw = (hi - lo) / f32(nc);
  let dl = u * cw; let dr = (1.0 - u) * cw;
  let jo = select(0.0, 0.25, shared_);
  let ol = smoothstep(0.3, 0.65, jl.x + jo); let orr = smoothstep(0.3, 0.65, jr.x + jo);
  let gap = max((1.0 - smoothstep(0.0, 0.005 + 0.008 * jl.y, dl)) * ol, (1.0 - smoothstep(0.0, 0.005 + 0.008 * jr.y, dr)) * orr);
  let mid = 0.25 + 0.5 * rc.x;
  let prism = select((1.0 - u) / (1.0 - mid), u / mid, u < mid);
  let thick = 0.45 + 0.35 * rb.w + (rc.w - 0.5) * 0.12;
  let y = bf + 0.05 * gn(uv, vec2i(20, 16), 24u) + 0.04 * w3.y - (rc.y - 0.5) * 0.1;
  let lip = smoothstep(0.0, 0.18, y);
  let face = lip * (1.0 - smoothstep(thick - 0.06, thick + 0.12, y));
  let apron = smoothstep(thick, 1.05, y);
  let sc = 2.5 / f32(nf);
  let prof = max(face * (0.7 + 0.45 * rc.z + 0.35 * prism), mix(0.0, 0.55, apron) + (1.0 - lip) * 0.55);
  h += hard * (prof - 0.6) * 0.024 * sc;
  let under = smoothstep(thick - 0.03, thick + 0.12, y) * (1.0 - smoothstep(thick + 0.12, 1.0, y));
  t += hard * (0.15 * face - 0.6 * under) + (rb.x - 0.5) * 0.5 * (0.4 + 0.6 * hard);
  let brk = (1.0 - smoothstep(0.0, 0.05, abs(bf - (0.3 + 0.5 * fract(rc.z * 7.0)) * thick))) * step(0.75, rc.w);
  let jk = hard * face;
  h -= (gap * 0.8 + brk * 0.3) * 0.016 * jk;
  t += ((rc.z - 0.5) * 0.35 - gap * 0.8 - brk * 0.25) * jk;

  let st = fb(uv, vec2i(20, 4), 50u, 3);
  t += st * 0.6 * (1.0 - 0.6 * hard);
  h += st * 0.007 * (1.0 - hard);
  let B = cel(q, vec2i(12, 9), 60u, 0.95);
  let bz = (1.0 - hard) * smoothstep(-0.1, 0.2, fb(uv, vec2i(4, 4), 61u, 2));
  let bk = smoothstep(0.0, 0.18, B.e);
  h += ((B.id.x - 0.3) * 0.014 + dot(B.l, B.id.yz - 0.5) * 0.03) * bk * bz;
  t += ((B.id.w - 0.5) * 0.4 - (1.0 - bk) * 0.3) * bz;
  h += (w2.y * 0.006 + w3.x * 0.002) * (0.4 + 0.6 * hard);
  return vec2f(h, t);
}

fn scree(uv: vec2f) -> vec2f {
  let w = fb(uv, vec2i(3, 2), 101u, 3);
  let q = uv + vec2f(w * 0.06, 0);
  let g1 = gully(q, 4, 110u, 0.3 * fb(uv, vec2i(2, 3), 111u, 2));
  let g2 = gully(q + vec2f(0.37, 0), 9, 112u, 0.45 * fb(uv, vec2i(3, 4), 113u, 2));
  let g3 = gully(q, 22, 114u, 0.5 * fb(uv, vec2i(6, 6), 115u, 2));
  let live = 0.55 + 0.45 * smoothstep(-0.35, 0.25, fb(uv, vec2i(3, 2), 116u, 2));
  let l2 = (0.3 + 0.7 * smoothstep(-0.25, 0.3, fb(uv, vec2i(5, 3), 117u, 2))) * smoothstep(0.05, 0.5, g1.x);

  let a1 = sqrt(g1.x + 0.02); let a2 = sqrt(g2.x + 0.02);
  var h = (a1 - 0.75) * 0.06 * live + (a2 - 0.75) * 0.03 * l2 + (g3.x - 0.6) * 0.005 * l2;
  var t = (a1 - 0.75) * 0.5 * live + (a2 - 0.75) * 0.4 * l2 + (g1.y - 0.5) * 0.3 * smoothstep(0.0, 0.5, g1.x);
  t += fb(uv, vec2i(14, 3), 120u, 3) * 0.6;
  let tongue = smoothstep(0.0, 0.3, fb(q, vec2i(5, 2), 121u, 2));
  let gather = max(tongue, 1.0 - smoothstep(0.05, 0.35, g1.x));
  var bh = 0.0; var bt = 0.0;
  for (var i = 0; i < 2; i++) {
    let n = 12 + i * 12; let B = cel(q + f32(i) * 0.31, vec2i(n, n), 130u + u32(i) * 9u, 0.6);
    let on = step(B.id.w, 0.06 + 0.55 * gather);
    let b = blk(B.l, B.id, 0.28 + 0.2 * fract(B.id.x * 13.0)) * on * 0.35 / f32(n);
    if (b > bh) { bh = b; bt = (fract(B.id.y * 7.0) - 0.4) * 0.7; }
  }
  return vec2f(h + bh, t + bt - tongue * 0.2);
}

fn crust(uv: vec2f) -> vec2f {
  let w = vec2f(fb(uv, vec2i(3, 3), 201u, 3), fb(uv, vec2i(3, 3), 209u, 3));
  let w2 = vec2f(fb(uv, vec2i(12, 12), 203u, 3), fb(uv, vec2i(12, 12), 205u, 3));
  let q = uv + w * 0.05 + w2 * 0.012;

  let ch = gully(q, 3, 220u, 0.35 * fb(uv, vec2i(2, 2), 221u, 2));
  let chk = 0.4 + 0.6 * smoothstep(-0.25, 0.2, fb(uv, vec2i(2, 2), 222u, 2));
  let chan = smoothstep(0.12, 0.4, ch.x); let lev = exp(-pow((ch.x - 0.5) * 4.0, 2.0));
  var h = ((chan - 0.7) * 0.025 + lev * 0.012) * chk;
  var t = ((chan - 0.7) * 0.45 + lev * 0.3) * chk;

  let lob = abs(gn(q, vec2i(5, 3), 210u));
  let fl = q.y * 4.0 + 0.8 * fb(uv, vec2i(3, 2), 211u, 3) - 0.6 * lob + 0.2 * fb(uv, vec2i(10, 6), 212u, 2);
  let fi = i32(floor(fl)); let ff = fract(fl); let rf = h1(fi, 4, 213u);
  let seg = smoothstep(-0.3, 0.15, gn(vec2f(uv.x + rf.x, 0.3), vec2i(3, 1), 214u + u32(((fi % 4) + 4) % 4)));
  let ramp = smoothstep(0.05, 0.8, ff) * (1.0 - smoothstep(0.84, 1.0, ff));
  let toe = 1.0 - smoothstep(0.0, 0.25, ff);
  h += (ramp - 0.45) * 0.035 * (0.35 + 0.65 * seg);
  t += ((rf.y - 0.5) * 0.5 + (ramp - 0.45) * 0.5 - toe * 0.4) * (0.35 + 0.65 * seg);

  let arc = ff * 5.0 + 1.0 * fb(uv, vec2i(6, 6), 223u, 2);
  let pr = sin(arc * TAU);
  let zone = smoothstep(0.0, 0.2, fb(uv, vec2i(3, 3), 224u, 3));
  let prk = zone * seg * smoothstep(0.3, 0.55, ff) * (1.0 - smoothstep(0.8, 0.9, ff));
  h += pr * 0.005 * prk; t += pr * 0.25 * prk;

  let S = cel(q, vec2i(9, 6), 230u, 1.0);
  let open = smoothstep(-0.25, 0.2, gn(uv, vec2i(7, 7), 231u) + (S.id.x - 0.5) * 0.5);
  let crack = (1.0 - smoothstep(0.01, 0.06 + 0.12 * open, S.e)) * (0.3 + 0.7 * open);
  let tilt = dot(S.l, S.id.xy - 0.5) * 1.8;
  let pz = 1.0 - 0.6 * zone;
  h += ((S.id.z - 0.5) * 0.014 + tilt * 0.024 - crack * 0.016) * pz;
  t += ((S.id.w - 0.5) * 0.7 + tilt * 0.3 - crack * 0.8) * pz;
  let S2 = cel(q, vec2i(22, 16), 240u, 1.0);
  let c2 = (1.0 - smoothstep(0.0, 0.1, S2.e)) * step(0.6, S.id.y) * pz;
  h -= c2 * 0.004; t -= c2 * 0.3;
  t += fb(uv, vec2i(12, 3), 250u, 2) * 0.35;
  h += fb(uv, vec2i(48, 48), 260u, 2) * 0.0015;
  return vec2f(h, t);
}

fn rubble(uv: vec2f) -> vec2f {
  let w = vec2f(fb(uv, vec2i(4, 4), 301u, 3), fb(uv, vec2i(4, 4), 309u, 3));
  let q = uv + w * 0.03;
  let heapN = fb(uv, vec2i(4, 4), 330u, 3);
  let heap = smoothstep(-0.3, 0.3, heapN);
  var h = heapN * 0.03; var t = heapN * 0.5 - heap * 0.2;
  var bh = 0.0; var bt = 0.0;
  for (var i = 0; i < 3; i++) {
    let n = 7 << u32(i); let qq = (q + f32(i) * 0.37) * f32(n); let ci = vec2i(floor(qq)); let cf = qq - floor(qq);
    for (var k = 0; k < 9; k++) {
      let o = vec2i(k % 3 - 1, k / 3 - 1); let c = wr(ci + o, vec2i(n)); let r = hh(c, 340u + u32(i));
      if (r.w > 0.15 + 0.8 * heap + 0.2 * f32(i)) { continue; }
      let l = cf - vec2f(o) - 0.5 - (r.xy - 0.5) * 0.6; let id = hh(c, 350u + u32(i));
      let b0 = blk(l, id, 0.38 + 0.22 * r.z);
      let b = b0 * 0.4 / f32(n) + select(0.0, 0.006 * f32(2 - i) * smoothstep(0.0, 0.1, b0), b0 > 0.0);
      if (b > bh) { bh = b; bt = (fract(id.x * 9.0) - 0.5) * 0.7; }
    }
  }
  return vec2f(h + bh, t + bt);
}

fn fineL(uv: vec2f) -> vec2f {
  let w = vec2f(fb(uv, vec2i(6, 6), 401u, 3), fb(uv, vec2i(6, 6), 409u, 3));
  let q = uv + w * 0.05;
  let A = cel(q, vec2i(8, 8), 410u, 1.0);
  let open = smoothstep(-0.15, 0.25, gn(uv, vec2i(6, 6), 411u));
  let cr = (1.0 - smoothstep(0.0, 0.06, A.e)) * open;
  var h = dot(A.l, A.id.xy - 0.5) * 0.02 * open - cr * 0.012; var t = (A.id.z - 0.5) * 0.4 * open - cr * 0.8;
  let V = cel(q, vec2i(28, 28), 420u, 0.9);
  let vz = smoothstep(-0.1, 0.3, fb(uv, vec2i(4, 4), 421u, 2));
  let pit = (1.0 - smoothstep(0.1, 0.2 + 0.2 * V.id.x, V.d)) * step(V.id.y, 0.6 * vz);
  h -= pit * 0.006; t -= pit * 0.6;
  let G = cel(q + 0.5, vec2i(20, 20), 430u, 0.9);
  let b = max(blk(G.l, G.id, 0.3), 0.0) * step(G.id.w, 0.5 * (1.0 - vz));
  h += b * 0.02; t += step(0.001, b) * (G.id.z - 0.5) * 0.6;
  h += fb(uv, vec2i(32, 32), 440u, 3) * 0.006;
  return vec2f(h, t);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / f32(N);
  var r: vec2f;
  switch id.z {
    case 0u: { r = cliff(uv); } case 1u: { r = scree(uv); } case 2u: { r = crust(uv); } case 3u: { r = rubble(uv); }
    default: { r = fineL(uv); }
  }
  o[(id.z * N + id.y) * N + id.x] = r;
}`;

const STATS = /* wgsl */ `
@in ro src: array<vec2f>;
const N = ${LAND_N};
fn at(c: vec2i, l: i32) -> vec2f { let k = (c + N) % N; return src[(l * N + k.y) * N + k.x]; }
fn grad(c: vec2i, l: i32) -> vec2f {
  var g = vec2f(0);
  for (var i = 0; i < 3; i++) { let d = 3 << u32(i + i / 2); let w = f32(N) / (2.0 * f32(d)) * (0.25 + 0.1 * f32(i));
    g += vec2f(at(c + vec2i(d, 0), l).x - at(c - vec2i(d, 0), l).x, at(c + vec2i(0, d), l).x - at(c - vec2i(0, d), l).x) * w;
    }
  return g;
}

fn cav(c: vec2i, l: i32, h: f32) -> f32 {
  var a = 0.0;
  for (var k = 0; k < 8; k++) { let an = f32(k) * 0.785398 + 0.3; let d = vec2f(cos(an), sin(an));
    a += (h - at(c + vec2i(round(d * 14.0)), l).x) + 0.6 * (h - at(c + vec2i(round(d * 44.0)), l).x); }
  a /= 12.0;
  if (l == 0) {
    var o = 0.0;
    for (var k = 1; k <= 6; k++) {
      let d = f32(k * k) * 1.5 + 2.0; o = max(o, at(c - vec2i(0, i32(d)), l).x - h - d / f32(N) * 0.5);
    }
    a -= o * 1.5;
  }
  return a;
}`;
const MEAN =
  STATS +
  /* wgsl */ `
@in rw mean: array<vec4f>;
var<workgroup> acc: array<vec4f, 256>; var<workgroup> acc2: array<vec4f, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  var a = vec4f(0); var b = vec4f(0); let l = i32(wg.x);
  for (var i = li * 3u; i < u32(N * N); i += 256u * 61u) {
    let c = vec2i(i32(i) % N, i32(i) / N); let S = at(c, l); let g = grad(c, l); let v = cav(c, l, S.x);
    let x = vec4f(S.x, S.y, v, 0); a += vec4f(x.xyz, 1.0); b += vec4f(x.xyz * x.xyz, dot(g, g) * 0.5);
  }
  acc[li] = a; acc2[li] = b; workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) { acc[li] += acc[li + s]; acc2[li] += acc2[li + s]; } workgroupBarrier();
  }
  if (li == 0u) { let m = acc[0].xyz / acc[0].w; let q = acc2[0] / acc[0].w;
    mean[l * 2] = vec4f(m, 0); mean[l * 2 + 1] = 1.0 / max(sqrt(max(vec4f(q.xyz - m * m, q.w), vec4f(0))), vec4f(1e-6));
    }
}`;

const PACK =
  STATS +
  /* wgsl */ `
@in ro mean: array<vec4f>; @out texA dst: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); let l = i32(id.z); let S = at(c, l); let M = mean[l * 2]; let K = mean[l * 2 + 1];
  let g = grad(c, l) * K.w;
  let t = ((S.y - M.y) * K.y * 0.75 + (cav(c, l, S.x) - M.z) * K.z * 0.75) * 0.9;
  let v = vec4f(g, t, (S.x - M.x) * K.x) * 0.3;
  textureStore(dst, c, l, clamp(v / (1.0 + 0.15 * abs(v)) * 1.05, vec4f(-1), vec4f(1)) * 0.5 + 0.5);
}`;

const MIP = /* wgsl */ `
@in texA src; @out texA dst: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; } let p = vec2i(id.xy) * 2;
  let l = i32(id.z);
  textureStore(dst, id.xy, l, 0.25 * (textureLoad(src, p, l, 0) + textureLoad(src, p + vec2i(1, 0), l, 0) + textureLoad(src, p + vec2i(0, 1), l, 0) + textureLoad(src, p + vec2i(1, 1), l, 0)));
}`;

const CORE = [300, 250, 2048],
  PHASE = 104,
  TILT = 'vec3f(-0.0207, 0.0518, 148.0)';

const BEDS = [
  [-297.7, -185.2, 0.64],
  [-185.2, -147.7, 0.52],
  [-147.7, -112.6, 0.47],
  [-112.6, -27.9, 0.28],
  [-27.9, 9.5, 0.36],
  [9.5, 99.4, 0.79],
  [99.4, 142.6, 0.26],
  [142.6, 199.5, 0.3],
  [199.5, 257.9, 0.21],
  [257.9, 299.8, 0.81],
  [299.8, 341.5, 0.72],
  [341.5, 410.5, 0.76],
  [410.5, 535.2, 0.4],
  [535.2, 614.4, 0.7],
  [614.4, 665.7, 0.76],
  [665.7, 727.3, 0.16],
  [727.3, 774.6, 0.82],
  [774.6, 907.7, 0.7],
  [907.7, 943.3, 0.81],
  [943.3, 999.9, 0.18],
  [999.9, 1111.0, 0.65],
  [1111.0, 1197.7, 0.34],
  [1197.7, 1242.1, 0.95],
  [1242.1, 1286.6, 0.48],
  [1286.6, 1374.8, 0.81],
  [1374.8, 1473.9, 0.84],
  [1473.9, 1578.1, 0.76],
  [1578.1, 1624.6, 0.38],
  [1624.6, 1704.6, 0.61],
  [1704.6, 1758.4, 0.66],
  [1758.4, 1795.4, 0.3],
  [1795.4, 1932.4, 0.72],
];

const MAP = /* wgsl */ `
@in smp sLin; @in smp sRep; @in texA m_place; @in tex m_mac; @in tex w_hC; @in texA w_lv; @in texA w_lm; @in texA w_ly;
@out texA dst: rgba8unorm;
const TILT = ${TILT}; const CC = vec2f(${CORE[0]}.0, ${CORE[1]}.0); const CS = ${CORE[2]}.0; const EXT = 7168.0;
const BEDS = array<vec3f, ${BEDS.length}>(${BEDS.map((b) => `vec3f(${b.map((v) => v.toFixed(2)).join(',')})`).join(',')});
fn H(p: vec2f, fp: f32) -> f32 {
  return textureSampleLevel(w_hC, sLin, (p - CC) / CS + 0.5, clamp(log2(fp), 0.0, 7.0)).x;
}
fn down(p: vec2f, e: f32) -> vec2f {
  return vec2f(H(p - vec2f(e, 0), e) - H(p + vec2f(e, 0), e), H(p - vec2f(0, e), e) - H(p + vec2f(0, e), e)) / (2.0 * e);
}
fn pl(p: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(m_place, sLin, p / EXT + 0.5, l, lod); }
fn mac(p: vec2f, sc: f32) -> vec4f { return textureSampleLevel(m_mac, sRep, p / sc, 0.0) - 0.5; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uc = (vec2f(id.xy) + 0.5) / ${LAND_N}.0; let p = (uc - 0.5) * CS + CC; let um = p / EXT + 0.5;
  let h = H(p, 4.0);
  let A = pl(p, 0, 0.5); let B = pl(p, 1, 0.5); let C = pl(p, 2, 0.5); let E4 = pl(p, 4, 1.0);
  let q2 = vec2f(p.x + h * 0.83, p.y - h * 0.71);
  let mB = mac(q2 + 50.0, 410.0); let mC = mac(q2.yx, 57.0);
  let LD = pl(p + mC.xy * 10.0 + mB.xy * 14.0, 8, 0.5); let LG = pl(p, 9, 0.5) - 0.5;
  let RL = textureSampleLevel(m_place, sLin, uc, 5, 2.0) - 0.5;
  let L2 = textureSampleLevel(w_ly, sLin, um, 2, 0.0);
  let lv = textureSampleLevel(w_lv, sLin, uc, 0, 1.0);

  let soff = textureSampleLevel(w_lm, sLin, um, 1, 0.0).z;
  let hs = H(p, 64.0); let qs = vec2f(p.x + hs * 0.83, p.y - hs * 0.71);
  let so = soff + (textureSampleLevel(m_mac, sRep, (qs + 50.0) / 410.0, 6.0).x - 0.5) * 14.0;
  let sy = h + so;
  var bed = vec2f(0.5, 0.5);
  for (var i = 0; i < ${BEDS.length}; i++) {
    let b = BEDS[i]; let y = sy - mB.x * 10.0; if (y >= b.x && y < b.y) { bed = vec2f(b.z, (y - b.x) / (b.y - b.x)); }
  }

  let g = mix(down(p, 10.0), (E4.xy * 2.0 - 1.0) * 1.6, 0.5);
  let sl = length(g); let curv = (E4.w - 0.5) * 2.0;
  let near = 1.0 - smoothstep(10.0, 160.0, lv.x);
  let young = max(LD.w, A.x * (1.0 - smoothstep(0.2, 0.7, B.y)));
  let steep = smoothstep(0.4, 0.9, sl);

  let flow = max(A.x * (1.0 - smoothstep(0.03, 0.2, B.y) * smoothstep(0.4, 0.8, sl)), 1.0 - smoothstep(0.0, 25.0, lv.x));

  let calm = smoothstep(0.3, 0.7, LD.x + (mC.y * 0.5 - LG.z * 0.3) * sat(LD.x * 4.0)) * (1.0 - 0.75 * smoothstep(0.7, 1.5, sl));
  let ash = smoothstep(0.3, 0.8, A.w) * (1.0 - steep);
  let cv = clamp((h - H(p, 40.0)) / 4.0, -1.5, 1.5);
  var ks = 0.5 + 0.3 * curv + 0.35 * cv + 0.9 * (bed.x - 0.5) + 0.8 * mB.x + 0.5 * (LD.y - 0.5) - 0.25 * (1.0 - smoothstep(0.08, 0.2, bed.y)) + 0.4 * RL.z;
  var kf = 0.5 + 0.35 * young + 0.4 * near + 0.3 * cv + 0.6 * (LD.y - 0.5) - 0.3 * C.y * (1.0 - A.x) + 1.0 * max(E4.z - 0.1, 0.0) + 0.3 * L2.w + 0.5 * mC.x + 0.6 * mB.y;
  var k = mix(kf, ks, steep) * (1.0 - 0.7 * calm) * (1.0 - 0.6 * ash);
  k = mix(0.35, 1.2, smoothstep(0.3, 0.9, k));
  k = max(k, 1.05 * (1.0 - smoothstep(0.0, 50.0, lv.x)) * (1.0 - steep));

  var f = vec2f(0);
  for (var i = 0; i < 9; i++) { let a = f32(i) * 2.4; let o = vec2f(cos(a), sin(a)) * 12.0 * f32(i);
    let d = textureSampleLevel(w_lv, sLin, uc + o / CS, 1, 3.0).xy; f += d / max(length(d), 0.05); }
  let gw = down(p, 60.0);
  f = normalize(f / 9.0 + gw * 1.5 + vec2f(0.3, 0.6) * 0.3);
  let tilt = dot(TILT, vec3f(p, 1.0));
  let ph = fract((tilt + clamp(so - tilt, -48.0, 48.0)) / ${PHASE}.0) * TAU;
  textureStore(dst, id.xy, ${LAND_L}, vec4f(clamp(g / 2.0, vec2f(-1), vec2f(1)) * 0.5 + 0.5, sat(k / 1.3), sat(flow)));
  textureStore(dst, id.xy, ${LAND_L + 1}, vec4f(f * 0.5 + 0.5, vec2f(cos(ph), sin(ph)) * 0.5 + 0.5));
}`;
const MAP_SRC = ['m_place', 'm_mac', 'w_hC', 'w_lv', 'w_lm', 'w_ly'];

const PACKED = true;
const MAP8 = MAP.replace('* 14.0, 8, 0.5)', '* 14.0, 7, 0.5)').replace('pl(p, 9, 0.5)', 'pl(p, 3, 0.5)');

export function createLand(g) {
  const mips = Math.log2(LAND_N) + 1,
    layers = LAND_L + MAPS;
  const T = g.tex(LAND_N, LAND_N, 'rgba8unorm', { layers: layers, mips, label: 'fine/land' });
  g.named.st_land = T;
  const P = [
    kernel(g, 'fine/landGen', LAND_GEN),
    kernel(g, 'fine/landMean', MEAN),
    kernel(g, 'fine/landPack', PACK),
    kernel(g, 'fine/landMip', MIP),
  ];
  const mapP = kernel(g, 'fine/landMap', PACKED ? MAP8 : MAP).catch(() => null);
  const bake = ([gen, mean, pack, mip], map) => {
    const src = g.sbo(LAND_N * LAND_N * LAND_L * 8),
      mb = g.sbo(LAND_L * 32);
    const view = (m) => T.t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
    let useMap =
      !!map &&
      MAP_SRC.every((n) => g.named[n]) &&
      (PACKED ? g.named.m_place.layers === 8 && !!g.named.m_tint3 : (g.named.m_place.layers || 0) >= 10);
    let mapBind = null;
    if (useMap) {
      try {
        mapBind = map.bind({ dst: view(0) });
      } catch {
        useMap = false;
      }
    }
    if (!useMap) {
      const z = new Uint8Array(LAND_N * LAND_N * 4);
      for (let i = 0; i < MAPS; i++)
        g.d.queue.writeTexture({ texture: T.t, origin: [0, 0, LAND_L + i] }, z, { bytesPerRow: LAND_N * 4 }, [
          LAND_N,
          LAND_N,
          1,
        ]);
    }
    g.run((e) => {
      const c = e.beginComputePass({ label: 'fine/land' });
      const go = (p, b, x, y, z) => {
        c.setPipeline(p.pipe);
        c.setBindGroup(0, p.bind(b));
        c.dispatchWorkgroups(x, y, z);
      };
      go(gen, { o: src }, LAND_N / 8, LAND_N / 8, LAND_L);
      go(mean, { src, mean: mb }, LAND_L, 1, 1);
      go(pack, { src, mean: mb, dst: view(0) }, LAND_N / 8, LAND_N / 8, LAND_L);
      if (useMap) {
        c.setPipeline(map.pipe);
        c.setBindGroup(0, mapBind);
        c.dispatchWorkgroups(LAND_N / 8, LAND_N / 8, 1);
      }
      for (let m = 1; m < mips; m++) {
        const s = Math.ceil((LAND_N >> m) / 8);
        go(mip, { src: view(m - 1), dst: view(m) }, s, s, layers);
      }
      c.end();
    });
    src.destroy();
    mb.destroy();
  };
  const all = Promise.all(P);
  all.catch(() => {});
  let ready = null;
  return {
    T,
    get ready() {
      return (ready ||= Promise.all([all, mapP]).then(([p, m]) => bake(p, m)));
    },
    destroy() {
      T.destroy();
      delete g.named.st_land;
    },
  };
}

export const LAND_WGSL = /* wgsl */ `
@in texA st_land;

struct StL { g: vec3f, t: f32, h: f32, sh: f32, ao: f32, ex: f32, k: f32, n: vec3f };
struct StLF { U: vec3f, V: vec3f, q: vec2f, l: i32, w: f32 };
const ST_LANDCORE = vec3f(${CORE[0]}.0, ${CORE[1]}.0, ${CORE[2]}.0);

fn st_landFrame(p: vec3f, l: i32, hd: f32, sy: f32, w: f32) -> StLF {
  let a = hd * 0.7853982; let d = vec3f(cos(a), 0, sin(a));
  var fr: StLF; fr.l = l; fr.w = w; fr.U = vec3f(-d.z, 0, d.x);
  if (l == 0) { fr.V = vec3f(0, -1, 0); fr.q = vec2f(dot(p, fr.U) + hd * 37.0, -sy); return fr; }
  if (l == 1) {
    fr.V = normalize(d * 0.85 - vec3f(0, 0.53, 0)); fr.q = vec2f(dot(p, fr.U) + hd * 37.0, dot(p, fr.V)); return fr;
  }
  fr.V = d; fr.q = vec2f(dot(p, fr.U), dot(p, fr.V)) + hd * 21.0; return fr;
}

fn st_landWarp(sy: f32) -> f32 {
  let w = sy / 13.0 + 7.0; return (w + 0.4 * sin(w * 0.83) + 0.18 * sin(w * 2.1 + 1.0)) * 13.0;
}
fn st_landUV(fr: StLF, k: f32) -> vec2f {
  let o = fract(vec2f(k * 0.618, k * 0.382) + f32(fr.l) * 0.21);

  return fr.q / (13.0 * exp2(k)) + vec2f(o.x, select(o.y, 0.0, fr.l == 0));
}

fn st_landAt(s: SurfacePoint, rock: bool, cheap: bool) -> StL {
  var o: StL;
  let fp = max(s.fp, 0.002);
  let mc = (s.p.xz - ST_LANDCORE.xy) / ST_LANDCORE.z + 0.5;
  let me = max(abs(mc.x - 0.5), abs(mc.y - 0.5));
  let mlod = clamp(log2(fp * 0.5), 0.0, 4.0);
  let M0 = textureSampleLevel(st_land, sAniso, mc, ${LAND_L}, mlod);
  let M1 = textureSampleLevel(st_land, sAniso, mc, ${LAND_L + 1}, mlod);
  let ph = M1.zw * 2.0 - 1.0;
  let mapped = me < 0.49 && dot(ph, ph) > 0.01;
  let sn = s.n.xz / max(s.n.y, 0.1);
  var gd = sn; var zone = 0.8; var flow = 1.0 - smoothstep(20.0, 120.0, s.lavaDist); var fd = vec2f(0.45, 0.89);
  var off = 0.0;
  if (mapped) {
    gd = (M0.xy * 2.0 - 1.0) * 2.0; zone = M0.z * 1.3; flow = M0.w; fd = M1.xy * 2.0 - 1.0;
    let tilt = dot(${TILT}, vec3f(s.p.xz, 1.0)) / ${PHASE}.0;
    off = (tilt + fract(atan2(ph.y, ph.x) / 6.2831853 - tilt + 0.5) - 0.5) * ${PHASE}.0;
  }

  let edge = smoothstep(0.43, 0.49, me);
  zone = mix(zone, 0.8, edge); flow = mix(flow, 1.0 - smoothstep(20.0, 120.0, s.lavaDist), edge);
  gd = mix(gd, sn, edge);
  if (rock) {

    gd = sn; flow = 0.0; zone = 0.9;
    if (s.id < 4.5 && s.attrs.w < 0.5) { off = fract(s.attrs.z) * 50.0; }
  }
  let n = normalize(vec3f(gd.x, 1.0, gd.y)); o.n = n;
  let slope = length(gd);

  var r = cross(s.v, n); r = select(vec3f(1, 0, 0), normalize(r), dot(r, r) > 1e-6);
  let nv = max(abs(dot(n, s.v)), 0.12);
  let dx = r * fp; let dy = cross(n, r) * fp / max(nv, 0.2);
  let eff = fp / pow(nv, 0.65);

  let close = 1.0 - smoothstep(0.04, 0.09, fp);
  let lv = max(log2(eff * 260.0 * (1.0 + 1.0 * close) / 13.0), -4.0);
  let k0 = floor(lv); let f = smoothstep(0.25, 0.75, lv - k0);

  let jit = sin(s.p.x * 0.11 + sin(s.p.z * 0.07) * 2.0) * sin(s.p.z * 0.13 + s.p.y * 0.1);
  var wall = smoothstep(0.5, 0.64, slope + 0.2 * (zone - 0.8) + 0.08 * jit) * (1.0 - 0.8 * flow);
  var top = max(1.0 - smoothstep(0.2, 0.3, slope + 0.05 * jit), smoothstep(0.4, 0.6, flow) * (1.0 - smoothstep(0.4, 0.52, slope)));
  if (rock) { top = smoothstep(0.6, 0.75, s.n.y); wall = 1.0 - top; }
  let crust = smoothstep(0.4, 0.6, flow + 0.1 * jit);
  let sy = st_landWarp(s.p.y + off);

  var la = 1; var lb = 1; var wb = 0.0;
  let lt = select(3, 2, crust > 0.5);
  if (wall > 0.0 && wall >= top) { la = select(1, lt, top > 0.5); lb = 0; wb = wall; }
  else if (top > 0.0 && top < 1.0) { la = 1; lb = lt; wb = top; }
  else if (top >= 1.0) { la = 3; lb = 2; wb = crust; }
  if (wb > 0.97) { la = lb; wb = 0.0; }
  if (wb < 0.03) { wb = 0.0; }

  let hdS = atan2(gd.y, gd.x + 1e-5) / 0.7853982; let hdF = atan2(fd.y, fd.x + 1e-5) / 0.7853982;
  let dom = select(la, lb, wb > 0.5);
  let hd = select(hdS, hdF, dom >= 2);
  let i0 = floor(hd); let hf = smoothstep(0.38, 0.62, hd - i0);
  var A = st_landFrame(s.p, la, select(floor(hdS + 0.5), floor(hdF + 0.5), la >= 2), sy, 1.0 - wb);
  var B = st_landFrame(s.p, lb, select(floor(hdS + 0.5), floor(hdF + 0.5), lb >= 2), sy, wb);
  if (wb == 0.0 && !cheap) {

    if (hf > 0.97) { A = st_landFrame(s.p, la, i0 + 1.0, sy, 1.0); }
    else if (hf < 0.03) { A = st_landFrame(s.p, la, i0, sy, 1.0); }
    else { A = st_landFrame(s.p, la, i0, sy, 1.0 - hf); B = st_landFrame(s.p, la, i0 + 1.0, sy, hf); }
  }
  if (cheap) { if (B.w > 0.5) { A = B; } A.w = 1.0; B.w = 0.0; }
  let ff = select(f, step(0.5, f), cheap);

  let rich = select(sat(st_rich()), 0.0, cheap);
  let D = select(0, 1, B.w > 0.5);
  var Dm = A; if (D == 1) { Dm = B; }
  let kd = k0 + step(0.5, ff);

  let solo = smoothstep(0.5, 0.9, max(1.0 - B.w, B.w)) * smoothstep(0.5, 0.9, max(ff, 1.0 - ff));
  let xr = 700.0 + 400.0 * rich;
  let ex = rich * (1.0 - smoothstep(0.2 * xr, xr, s.dist)) * mix(0.7, 1.0, sat(zone));
  let ns = dot(n, SUN);
  let ts = SUN - n * ns;
  let tdir = vec2f(dot(ts, Dm.U), dot(ts, Dm.V));
  let rise = clamp(ns, 0.12, 0.6) / max(length(tdir), 0.5);
  let tdn = tdir / max(length(tdir), 1e-3);
  let fineW = ex * mix(0.3, 1.0, close);
  let shW = smoothstep(0.0, 0.15, ns) * mix(0.4, 1.0, solo);
  let aoW = mix(0.4, 1.0, solo);
  let ssW = (1.0 - smoothstep(0.4, 0.7, nv)) * solo;

  let on = ex > 0.0;
  let cS = select(0, i32(clamp(ceil(ex / 0.15), 0.0, 3.0)), on && ssW > 0.0);
  let cH = select(0, i32(clamp(ceil(ex / 0.04), 0.0, 8.0)), on && shW > 0.0);
  let cO = select(0, i32(clamp(ceil(ex / 0.06), 0.0, 6.0)), on);
  let e1 = 4; let e2 = e1 + cS; let e3 = e2 + select(0, 1, on); let e4 = e3 + cH; let count = e4 + cO;
  let invD = 1.0 / (13.0 * exp2(kd));
  let along = vec2f(dot(dy, Dm.U), dot(dy, Dm.V)) * invD;

  var SA = vec4f(0); var SB = vec4f(0); var FN = vec4f(0); var h0 = 0.0; var sh = 0.0; var ao = 0.0;
  var S0 = vec4f(0); var SS = vec4f(0); var sw = 0.0;

  for (var t = 0; t < count; t++) {
    var fr = Dm; var k = kd; var w = 1.0; var ofs = vec2f(0); var blur = 1.0; var lay = Dm.l; var st = 0.0; var j = 0.0;
    if (t < e1) {
      fr = A; if (t >= 2) { fr = B; }
      w = select(1.0 - ff, ff, (t & 1) == 1); k = k0 + f32(t & 1);
      if (fr.w <= 0.0 || w <= 0.0) { continue; }
      lay = fr.l;
    } else if (t < e2) {
      j = f32(t - e1); w = sat((ex - j * 0.15) / 0.7) * ssW;
      ofs = along * (0.3 - 0.6 * (j - 2.0 * floor(j * 0.5))) * select(1.0, 1.5, j > 1.5); blur = 0.6;
    } else if (t < e3) {
      lay = 4; k = kd - 1.0;
    } else if (t < e4) {
      j = f32(t - e3); w = sat((ex - j * 0.04) / 0.7);

      let i = f32((i32(j) * 3) % 8);
      st = 0.008 * (1.0 + i * 1.0 + i * i * 0.15);
      ofs = tdn * st; blur = 1.2 + i * 0.4;
    } else {
      j = f32(t - e4); w = sat((ex - j * 0.06) / 0.7);
      let an = j * 2.39996 + 0.7; st = 0.015 + 0.009 * j;
      ofs = vec2f(cos(an), sin(an)) * st; blur = 2.0 + j * 0.6;
    }
    let inv = 1.0 / (13.0 * exp2(k));
    let uv = st_landUV(fr, k) + ofs;
    let gx = vec2f(dot(dx, fr.U), dot(dx, fr.V)) * inv * blur;
    let gy = vec2f(dot(dy, fr.U), dot(dy, fr.V)) * inv * blur;
    let T = (textureSampleGrad(st_land, sAniso, uv, lay, gx, gy) * 2.0 - 1.0) / 0.3;
    if (t < e1) {
      if (t < 2) { SA += T * w; } else { SB += T * w; }
      if ((t >> 1u) == D && k == kd) { h0 = T.w; S0 = T; }
    } else if (t < e2) { SS += (T - S0) * w; sw += w; }
    else if (t < e3) { FN = T; }
    else if (t < e4) { sh += w * tanh(clamp((T.w - h0) * 0.03 / (0.012 + st * rise * 1.5), -6.0, 6.0)); }
    else { ao += w * clamp((h0 - T.w) * 0.02 / (st + 0.01), -1.5, 1.5); }
  }
  if (sw > 0.0) {
    let wd = max(ff, 1.0 - ff);
    let add = (SS / (1.0 + sw) + S0 * 0.06 * sw) * wd;
    if (D == 0) { SA += add; } else { SB += add; }
  }
  let hold = inverseSqrt((1.0 - ff) * (1.0 - ff) + ff * ff);
  var wB = B.w;
  if (wB > 0.0) { wB = sat(wB + (SB.w - SA.w) * 0.25 * (1.0 - abs(wB * 2.0 - 1.0))); }
  let S = mix(SA, SB, wB) * hold;
  o.g = ((A.U * SA.x + normalize(A.V) * SA.y) * (1.0 - wB) + (B.U * SB.x + normalize(B.V) * SB.y) * wB) * hold;
  o.t = S.z; o.h = S.w;
  o.g += (Dm.U * FN.x + normalize(Dm.V) * FN.y) * fineW * 0.6; o.t += FN.z * fineW * 0.5;

  o.sh = sh / 5.0 * shW;
  o.ao = ao / 5.0 * aoW;
  o.ex = ex;
  o.k = zone;
  return o;
}
`;
