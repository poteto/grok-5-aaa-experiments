import * as FT from '../l2/feat-suit.js';
import { BODY, DECAL, WEBS, PRINTS, TILE } from './l2-suittex-atlas.js';
const f6 = (v) => {
    const s = String(+(+v).toFixed(6));
    return /[.e]/.test(s) ? s : s + '.';
  },
  v4 = (a) => `vec4f(${a.map(f6).join(',')})`,
  WHITE = [0.504, 0.5, 0.4914],
  SLOTS = 13,
  OFF = SLOTS + 1 + Math.max(BODY.cells.length, DECAL.cells.length) * 3;
function layout(A, hand = 1) {
  const rows = [
    [A.cells.length, A === DECAL ? 1 : 0, A.gut, hand],
    ...BODY.cells.slice(0, SLOTS).map((c) => [c.u0, c.v0, c.w, c.h]),
    ...A.cells.flatMap((c) => [
      [c.x, c.y, c.W, c.H],
      [c.u0, c.v0, c.sx, c.sy],
      [c.kind, c.arg, c.wu, c.wv],
    ]),
  ].flat();
  return ((rows.length = OFF * 4), Array.from(rows, (v) => v || 0).concat(FT.layout()));
}
const cut = (s, a, b) => {
    const i = s.indexOf(a),
      j = b ? s.indexOf(b, i) : s.length;
    if (i < 0 || j < 0) throw new Error('suittex: missing ' + a);
    return s.slice(i, j);
  },
  swap = (s, a, b) => {
    if (!s.includes(a)) throw new Error('suittex: missing ' + a);
    return s.split(a).join(b);
  },
  HELP = `
fn mk_pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn mk_h2(c: vec2i, s: u32) -> f32 { return f32(mk_pcg((bitcast<u32>(c.x) * 1597334677u) ^ mk_pcg((bitcast<u32>(c.y) * 3812015801u) ^ s)) >> 8u) / 16777216.0; }
fn mk_h2v(c: vec2i, s: u32) -> vec2f { let h = mk_pcg((bitcast<u32>(c.x) * 1597334677u) ^ mk_pcg((bitcast<u32>(c.y) * 3812015801u) ^ s)); return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0; }
fn mk_ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn mk_vn(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mk_h2(i, s), mk_h2(i + vec2i(1, 0), s), u.x), mix(mk_h2(i + vec2i(0, 1), s), mk_h2(i + vec2i(1, 1), s), u.x), u.y); }
fn mk_line(d: f32, w: f32, f: f32) -> f32 { let h = max(f, 1e-6) * 0.5; return max(min(d + h, w) - max(d - h, -w), 0.0) / (2.0 * h); }
fn mk_pulses(x: f32, duty: f32, f: f32) -> f32 { let w = max(f, 1e-4); let a = x - 0.5 * w; let b = x + 0.5 * w;
  return saturate((floor(b) * duty + min(fract(b), duty) - floor(a) * duty - min(fract(a), duty)) / w); }
fn mk_lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn cw_g(x: f32, c: f32, w: f32) -> f32 { let d = (x - c) / w; return exp(-d * d); }
const TILE = ${f6(TILE)};
var<private> TILEON: bool;
fn hh(c: vec2f, s: u32) -> f32 { return mk_h2(vec2i(floor(c)), s); }
fn h2(c: vec2f, s: u32) -> vec2f { return mk_h2v(vec2i(floor(c)), s); }
var<private> PER: vec2f; //                                      
fn wr(c: vec2i) -> vec2i { if (PER.x == 0.0) { return c; } let n = vec2i(PER); return ((c % n) + n) % n; }
fn vn(p: vec2f, s: u32) -> f32 { if (PER.x == 0.0) { return mk_vn(p, s); } let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mk_h2(wr(i), s), mk_h2(wr(i + vec2i(1, 0)), s), u.x), mix(mk_h2(wr(i + vec2i(0, 1)), s), mk_h2(wr(i + vec2i(1, 1)), s), u.x), u.y); }
//                                                             
fn vm(uv: vec2f, z: vec2f, s: u32) -> f32 { if (TILEON) { let n = max(round(TILE / z), vec2f(1)); PER = n; let v = vn(uv / TILE * n, s); PER = vec2f(0); return v; } return mk_vn(uv / z, s); }
fn hc(c: vec2f, n: f32, s: u32) -> f32 { var q = c; if (TILEON) { q = c - n * floor(c / n); } return mk_h2(vec2i(floor(q)), s); }
fn vis(s: f32, t: f32) -> f32 { return 1.0 - smoothstep(0.3, 0.7, t / s); }
fn sd_h(p: vec2f) -> f32 { var q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn sd_n(p: vec2f) -> f32 { let i = floor(p); let u = fract(p); let w = u * u * (3.0 - 2.0 * u);
  return mix(mix(sd_h(i), sd_h(i + vec2f(1, 0)), w.x), mix(sd_h(i + vec2f(0, 1)), sd_h(i + 1.0), w.x), w.y); }
fn sd_vis(s: f32, f: f32) -> f32 { return 1.0 - smoothstep(0.25, 0.6, f / s); }
`,
  FINE = `
//                                                                                            
fn weave(uv: vec2f, t: f32, P: f32, tw: f32, twill: f32, rip: f32) -> vec3f {
  var o = vec3f(0);
  let wa = vec2f(vm(uv, vec2f(0.048), 1u), vm(uv, vec2f(0.048), 2u)) - 0.5;
  let N = round(TILE / P);
  let q = uv / P + wa * 5.0 + (vec2f(vm(uv, vec2f(0.012), 3u), vm(uv, vec2f(0.012), 4u)) - 0.5) * 1.4;
  //                                  
  let v0 = vis(P * 5.0, t);
  if (v0 > 0.0) { let a = vm(uv, vec2f(P * 4.0, 0.024), 5u) + vm(uv, vec2f(0.024, P * 4.0), 6u) - 1.0; o += vec3f(a * 0.00003, a * 0.05, 0.0) * v0; }
  var rib = 0.0;
  if (rip > 0.0) {
    let R = P * rip; let vr = vis(R * 0.45, t);
    if (vr > 0.0) {
      let rd = (fract(q / rip + 0.5) - 0.5) * R; var ri = floor(q / rip + 0.5); ri -= (N / rip) * floor(ri / (N / rip));
      let w0 = P * 0.5; let w = max(w0, t * 0.8); let k = w0 / w;
      let ten = 0.3 + smoothstep(vec2f(0.2), vec2f(0.85), vec2f(vm(vec2f(ri.x * 0.012, uv.y), vec2f(0.004, 0.024), 7u), vm(vec2f(uv.x, ri.y * 0.012), vec2f(0.024, 0.004), 8u)));
      let z = saturate(1.0 - rd * rd / (w * w)) * ten; let gw = max(w0 * 2.2, t);
      let gz = max(saturate(1.0 - abs(rd) / gw) - z * 0.7, vec2f(0)) * ten * (w0 * 2.2 / gw);
      rib = max(z.x, z.y);
      o += vec3f(rib * 0.00012 * k, (rib * k - 0.12) * 0.04 - (max(gz.x, gz.y) - 0.1) * 0.09, 0.0) * vr;
    }
  }
  let v1 = vis(P * 1.6, t);
  if (v1 > 0.0) {
    let c = floor(q); let u = q - c - 0.5; let ci = vec2i(c);
    var warp = ((ci.x + ci.y) & 1) == 0; var run = 0.0; var span = 1.0;
    if (twill > 0.0) { let m = (ci.x + ci.y) & 3; warp = m < 2; run = f32(m & 1) - 0.5; span = 2.0; }
    let ac = select(u.y, u.x, warp); let al = (select(u.x, u.y, warp) + run) / span;
    let yy = (ac + 0.5) * tw; let yi = min(floor(yy), tw - 1.0);
    let id = select(c.y, c.x, warp) * tw + yi + select(0.0, 4096.0, warp);
    let yr = hc(vec2f(id, 7.0), N * tw, 9u) + select(0.0, 0.37, warp);
    let sl = vm(vec2f(select(uv.x, uv.y, warp) + yr * 0.3, fract(yr) * 7.0), vec2f(0.012, 0.01), 10u);
    let ya = (yy - yi) * 2.0 - 1.0;
    let one = saturate(1.0 - ya * ya / (0.8 + 0.4 * sl)); let all = 1.0 - 4.0 * ac * ac;
    let sec = mix(all, one * 0.75 + all * 0.25, vis(P * 1.4 / tw, t));
    let h = sec * (0.6 + 0.4 * saturate(1.0 - 4.0 * al * al));
    let A = P * 0.13 * (0.8 + 0.4 * sl) * (0.8 + 0.4 * hc(c, N, 11u)) * (1.0 - 0.5 * saturate(rib));
    o += vec3f((h - 0.56) * A, (h - 0.56) * 0.3 + (fract(yr) - 0.5) * 0.05 + (sl - 0.5) * 0.06 + select(-0.02, 0.02, warp), 0.0) * v1;
  }
  return o;
}
//                                                                        
fn emb(uv: vec2f, t: f32, P: f32, L: f32, satin: f32) -> vec3f {
  let grp = vn(uv / vec2f(L * 2.0, P * 4.0), 51u) - 0.5;
  var o = vec3f(grp * 0.00005, grp * 0.12, 0.0) * vis(P * 4.0, t);
  let v = vis(P * 1.5, t);
  if (v > 0.0) {
    let a = uv.y / P + grp * 0.7; let row = floor(a); let y = (a - row) * 2.0 - 1.0; let rr = hh(vec2f(row, 1.0), 52u);
    let b = uv.x / L + mix(row * 0.3333 + rr * 0.12, rr * 0.05, satin); let cl = floor(b); let x = b - cl - 0.5;
    let c = h2(vec2f(cl, row), 53u); let sec = 1.0 - y * y;
    let e = saturate((0.5 - abs(x)) * L / max(0.0006, t));
    let ply = sin((uv.x / 0.0007 + y * 0.5) * 6.2832 + c.x * 6.0) * vis(0.0007, t);
    let h = sec * (0.35 + 0.65 * e);
    o += vec3f((h - 0.6) * P * 0.22 * (0.8 + 0.4 * c.y) + ply * 0.00002, (h - 0.6) * 0.75 + (c.x - 0.5) * 0.14 + ply * 0.1 + satin * (0.08 - x * x) * 1.2, 0.0) * v;
  }
  return o;
}
//                                                         
fn grip(uv: vec2f, t: f32) -> vec3f {
  let P = TILE / 28.0; let v = vis(P * 1.4, t); let worn = smoothstep(0.55, 0.8, vm(uv, vec2f(0.016), 61u));
  let q = vec2f(uv.x + uv.y, uv.x - uv.y) / (P * 1.4); let u = fract(q) * 2.0 - 1.0;
  let a = smoothstep(vec2f(0), vec2f(0.6), 1.0 - abs(u)); let h = a.x * a.y;
  let k = v * (1.0 - 0.6 * worn);
  return vec3f((h - 0.5) * 0.00022 * k, (h - 0.5) * 0.3 * k + (worn - 0.3) * 0.1, 0.0);
}
//                   
fn pile(uv: vec2f, t: f32) -> vec3f {
  let v = vis(0.0012, t); let n = vn(uv / 0.0007, 71u) * 0.6 + vn(uv / 0.0016, 72u) * 0.4 - 0.5;
  let m = vn(uv / 0.006, 73u) - 0.5;
  return vec3f(n * 0.0005 * v, n * 0.7 * v + m * 0.12, 0.0);
}
//         
fn knit(uv: vec2f, t: f32) -> vec3f {
  let P = 0.0024; let v = vis(P * 1.3, t); let x = fract(uv.x / P) - 0.5;
  let r = cos(x * 6.2832); let s = sin((uv.y / 0.0016 + abs(x) * 1.2) * 6.2832) * vis(0.0018, t);
  return vec3f(r * 0.00015 + s * 0.00004, r * 0.07 + s * 0.06, 0.0) * v;
}
//                                                 
fn stitch(uv: vec2f, t: f32, pitch: f32) -> vec4f {
  let cw = max(0.0016, t); let ch = exp(-uv.y * uv.y / (cw * cw)) * min(1.0, 0.0025 / cw);
  var o = vec4f(-ch * 0.0004, 0.0, ch * 0.4, 0.0);
  let v = vis(pitch * 0.8, t);
  let far = mk_line(uv.y, 0.0007, max(t, 0.0004) * 1.3) * 0.75;
  o.y = far;
  if (v > 0.0 && abs(uv.y) < 0.003) {
    let s = uv.x / pitch; let k = floor(s); let r = h2(vec2f(k, 5.0), 43u);
    let f = s - k - 0.5; let u = f * pitch; let y = uv.y - (r.x - 0.5) * 0.00012 - u * (r.y - 0.5) * 0.08;
    let hl = pitch * (0.43 + 0.03 * r.y); let e = saturate(1.0 - (u / hl) * (u / hl));
    let rad = 0.0006 * (0.55 + 0.45 * sqrt(e)) * (0.92 + 0.16 * r.x);
    let th = saturate((rad - abs(y)) / t + 0.5) * saturate((hl - abs(u)) / t + 0.5);
    let z = clamp(y / rad, -1.0, 1.0); let sec = 1.0 - z * z;
    let ply = sin((u / 0.0009 + z * 0.45) * 6.2832 + r.x * 6.0) * vis(0.0008, t);
    let hd = length(vec2f((0.5 - abs(f)) * pitch * 0.8, uv.y));
    let hole = saturate((0.00045 - hd) / t + 0.5) * (1.0 - th); let dm = exp(-hd * hd / 1.4e-6) * (1.0 - th);
    let n = vec4f(mix(o.x - dm * 0.0003, 0.0004 * sqrt(e + 0.02) * sec + ply * 0.00006, th), th, mix(o.z + dm * 0.25 + hole * 0.6, 0.25 * (1.0 - sec), th), ((sec - 0.6) * 0.35 + ply * 0.16 - (1.0 - e) * 0.15) * th);
    o = mix(o, n, v);
  }
  return o;
}
//                                          
fn vr(uv: vec2f, z: vec2f, C: f32, s: u32) -> f32 { let n = max(round(C / z.x), 1.0); PER = vec2f(n, 4096.0); let v = vn(vec2f(uv.x / C * n, uv.y / z.y), s); PER = vec2f(0); return v; }
//                                                                                                                         
fn trains(uv: vec2f, t: f32, C: f32, dens0: f32, ang0: f32, N: f32, seed: u32) -> vec2f {
  let vc = vis(C * 0.25, t * 0.8);
  if (vc <= 0.0) { return vec2f(0); }
  let c0 = floor(uv / C); var r = vec2f(0);
  for (var n = 0; n < 9; n++) {
    let c = c0 + vec2f(f32(n % 3 - 1), f32(n / 3 - 1)); var id = c; if (N > 0.0) { id.x = c.x - N * floor((c.x + 0.5) / N); }
    let a = h2(id, 21u + seed * 8u);
    if (a.x > 0.85) { continue; }
    var dens = dens0; var ang = ang0;
    if (seed > 0u) { let th = (id.x + 0.5) / N * 6.2831853 - 3.1415927; dens = 0.05 + 0.6 * wearAt(seed - 1u, (c.y + 0.5) * C, th).y; ang = 0.35 * sin(th * 2.0 + f32(seed)); }
    if (a.x > dens) { continue; }
    let b = h2(id, 22u + seed * 8u); let an = ang + (a.y - 0.5) * 0.7; let dir = vec2f(cos(an), sin(an));
    let d = uv / C - (c + 0.2 + 0.6 * b); let X = dot(d, dir); let Y = dot(d, vec2f(-dir.y, dir.x));
    let e = h2(id, 23u + seed * 8u);
    let x = X / (0.55 + 0.5 * e.x);
    if (abs(x) >= 1.0 || dot(d, d) > 1.44) { continue; }
    let env = (1.0 - x * x) * (1.0 + 0.35 * x * (e.y - 0.5) * 2.0);
    let w0 = 0.1 + 0.06 * fract(e.x * 7.7); let w = max(w0, t / C * 0.9) * (0.6 + 0.4 * saturate(env));
    let z = (Y - (e.y - 0.5) * 0.5 * (x * x - 0.3)) / w * select(-1.0, 1.0, fract(b.x * 5.3) > 0.5);
    let val = exp(-z * z * select(0.75, 1.1, z < 0.0)); let z2 = (z - 1.7) * 0.75;
    let A = env * (0.6 + 0.7 * fract(e.y * 5.1)) * (1.0 - smoothstep(0.9, 1.2, length(d)));
    r.x += (0.6 * exp(-z2 * z2) - val) * A * w0 * C * 0.28; r.y = max(r.y, val * saturate(A));
  }
  return r * vc;
}
//                                            
fn legend(p: vec2f, sz: vec2f, rows: f32, f: f32, seed: f32) -> f32 {
  if (any(p < vec2f(0)) || any(p > sz)) { return 0.0; }
  let rh = sz.y / rows; let t = p / vec2f(rh * 0.62, rh); let c = floor(t); let g = fract(t);
  let len = 0.55 + 0.45 * hh(vec2f(c.y, seed), 91u);
  if (p.x > sz.x * len) { return 0.0; }
  let word = step(0.18, hh(vec2f(floor(c.x / 4.0), c.y + seed), 92u));
  let id = u32(hh(c + seed, 93u) * 4096.0);
  let q = (g - vec2f(0.1, 0.2)) / vec2f(0.72, 0.6);
  var b = 0.0;
  if (all(q > vec2f(0)) && all(q < vec2f(1))) {
    let sw = 0.2; let L = step(q.x, sw); let R = step(1.0 - sw, q.x); let T = step(1.0 - sw, q.y); let B = step(q.y, sw); let M = step(abs(q.y - 0.5), sw * 0.5); let Cn = step(abs(q.x - 0.5), sw * 0.5);
    let m = (id & 63u) | (1u << (id % 5u)) | (1u << ((id / 7u) % 6u));
    b = max(max(max(L * f32(m & 1u), R * f32((m >> 1u) & 1u)), max(T * f32((m >> 2u) & 1u), B * f32((m >> 3u) & 1u))), max(M * f32((m >> 4u) & 1u), Cn * f32((m >> 5u) & 1u)));
  }
  return mix(0.3, b, vis(rh * 0.6, f)) * mix(0.82, word, vis(rh * 2.0, f));
}
`;
function oldCode(src) {
  let s =
    `var<private> satn: f32; var<private> satL: f32; var<private> embU: vec3f; var<private> webU: vec2f;
` +
    cut(src, '// state of the surface', '// Form of the body') +
    cut(src, 'fn sd_body', '// One evaluation of print');
  ((s = swap(s, 'let X = sd_ix[(r + 1u) / 2u];', 'let X = vec2u(fsu_t(r).xy);')),
    (s = swap(
      s,
      `for (var i = X.x; i < X.y; i++) {
    let A = sd_ft[i];`,
      `for (var i = 0u; i < X.y; i++) {
    let A = fsu_t(X.x + i * 2u);`,
    )),
    (s = swap(
      s,
      'let kk = sd_fm[i]; let k = kk & 15u; let sd = (kk >> 4u) & 3u; let pm = f32(kk >> 6u);',
      'let fm = fsu_t(X.x + i * 2u + 1u); let k = u32(fm.x); let sd = 0u; let pm = fm.y;',
    )),
    (s = swap(s, 'sdg -= n * (6.0 * t * (1.0 - t)) * H / w;', 'sdg -= n * (6.0 * t * (1.0 - t)) * H / w * sdLift;')),
    (s = swap(s, 'let w = max(0.007, f * 3.5);', 'let w = max(0.004, f * 3.0);')),
    (s = swap(s, '* saturate(H / 0.004);', '* saturate(H / 0.004) * (1.0 - smoothstep(0.012, 0.026, o));')),
    (s = swap(s, '1.0 - smoothstep(h.y - 0.015, h.y, abs(dy))', '1.0 - smoothstep(h.y - 0.03, h.y, abs(dy))')),
    (s =
      `var<private> sdLift: f32;
` + s),
    (s = swap(
      s,
      'sdg += fn_ * (2.2 * z * e + 1.2 * z2 * e2) * min(1.0, 0.004 / gw);',
      `sdg += fn_ * (2.2 * z * e + 1.2 * z2 * e2) * min(1.0, 0.005 / gw) * sdLift;
`,
    )),
    (s = swap(
      s,
      'sdg.y += M.y * select(-sin(u * 6.2832) * 0.4, -q.y / h.y * 0.35, k == 2u) * v;',
      'sdg.y += M.y * select(-sin(u * 6.2832) * 0.4, -q.y / h.y * 0.35, k == 2u) * v * sdLift;',
    )),
    (s = swap(
      s,
      'sdg += tax * cos(ph) * 0.2 * v * ins;',
      'if (ins > 0.5) { webU = tq; if (k == 4u) { col *= 0.94; } }',
    )),
    (s = swap(s, ' * (1.0 + 0.08 * sin(ph) * v);', ';')),
    (s = swap(
      s,
      'sdcav = max(sdcav, 0.6 * mk_line(abs(tq.x) - th.x + 0.01, 0.0012, f) * ins);',
      `let bt = abs(tq.x) - th.x + 0.009; let tack = mk_line(bt, 0.0018, f) * ins;
      sdcav = max(sdcav, 0.6 * tack); col *= 1.0 - 0.25 * tack * mix(0.8, step(0.4, fract(tq.y / 0.0012)), vis(0.0015, f));
      col *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, max(0.0025, f), th.y - abs(tq.y)));`,
    )),
    (s = swap(s, 'if (ins > 0.5) { sddk = 1.5; sdlay = 4u; }', 'if (ins > 0.5) { sddk = 1.0; sdlay = 6u; }')),
    (s = swap(s, 'sdg += n * exp(-max(d, 0.0) / 0.01) * (1.0 - cov) * 0.25;', '')),
    (s = swap(
      s,
      'if (sm < 0.5) { dir = vec2f(0.243, 0.970); }',
      'if (sm < 0.5) { dir = vec2f(0.0, 1.0); satn = 1.0; satL = sh; }',
    )),
    (s = swap(
      s,
      'c = mix(c, white, w); g.y = 0.25 * w * sd_vis(0.004, f);',
      `c = mix(c, white, w); g.y = 0.25 * w * sd_vis(0.004, f);
        sdcav = max(sdcav, 0.5 * exp(-abs(min(abs(hz) - 0.035, dch)) * h.x / max(0.0005, f)) * ins);
        if (w > 0.5) { satn = 0.8; satL = 0.004; dir = normalize(vec2f(sign(u.x) * 1.1, 1.0)); if (dch >= abs(hz) - 0.035) { let hu = u - vec2f(0.0, -1.25); embU = vec3f(hz * h.x + 0.0012, atan2(hu.x, hu.y) * h.x, 1.0); satL = 0.0024; } } else if (hz < 0.0) { dir = vec2f(0.995, 0.1); }`,
    )),
    (s = swap(
      s,
      'if (bm > 0.5) { dir = normalize(pb.yz + vec2f(-pb.z, pb.y) * 0.35); }',
      'if (bm > 0.5) { dir = normalize(pb.yz + vec2f(-pb.z, pb.y) * 0.35); satn = 1.0; satL = bw; embU = vec3f(-pb.x, select(pb.w, atan2(q.y, q.x) * h.x, pk < 0.5) - pb.x * 0.35, 1.0); }',
    )));
  {
    const a = s.indexOf('  // a few broad, soft folds'),
      b = s.indexOf('// length, first joint');
    s =
      s.slice(0, a) +
      `}
` +
      s.slice(b);
  }
  return (
    (s = s.slice(0, s.indexOf('// Fittings and trim of the suit.'))),
    (s = swap(s, 'g += vec2f(-q.x / h.x * 0.25, wv * 0.3);', 'g += vec2f(-q.x / h.x * 0.15, wv * 0.08);')),
    (s = swap(s, 'sd_over(c * (1.0 + wv * 0.12), ins);', 'sd_over(c * (1.0 + wv * 0.05), ins);')),
    (s = swap(
      s,
      'g.y = cos(fract(sy) * 3.14159) * 0.3 * sd_vis(sh, f) * (1.0 - sm);',
      'g.y = cos(fract(sy) * 3.14159) * 0.15 * sd_vis(sh, f) * (1.0 - sm);',
    )),
    (s = swap(s, 'stf = cov * 0.8;', 'stf = cov;')),
    (s = swap(s, 'sdlay = 1u; sddk = 0.3;', 'sdlay = 1u; sddk = 0.6;')),
    (s = swap(
      s,
      `if (m > 0.5) { sdlay = 4u; sdst.z = 0.0; } }
  else { sdg.x += cos(rph) * 0.3 * vr * m; }`,
      `if (m > 0.5) { sdlay = 4u; sdst.z = 0.0; sddk = select(1.0, 0.3, rib > 100.0); } }
  else if (m > 0.5) { sdlay = 5u; webU = uv; sddk = 0.5; }`,
    )),
    (s = swap(s, 'select(0.4, 1.0, pad)', 'select(0.0, 1.0, pad)')),
    (s = swap(
      s,
      'sduv = vec2f(dot(p, dir), dot(p, vec2f(-dir.y, dir.x)));',
      'sduv = select(vec2f(dot(p, dir), dot(p, vec2f(-dir.y, dir.x))), embU.xy, embU.z > 0.0);',
    )),
    (s = s.replace(/sd_row\(uv.x \+ uv.y[^\n]*\n[^\n]*\n/, '')),
    s
  );
}
function foldCode(src) {
  const rad = `const cw_rg = array<vec4f, 5>(${FT.RAD.map((r) => v4([0, 0, r, 0])).join(',')});
`,
    wear = cut(src, '// where the suit rubs', 'let m = cw_hold');
  let sm = cut(src, 'struct CwSeam');
  return (
    (sm = swap(sm, 'return cw_sm[i * 4u + 1u + j / 4u][j % 4u];', 'return fsu_t(i + 1u + j / 4u)[j % 4u];')),
    (sm = swap(sm, 'let S = cw_sr[r];', 'let J = fsu_t(r + 5u); let S = vec2u(J.xy);')),
    (sm = swap(
      sm,
      `for (var i = S.x; i < S.x + S.y; i++) {
    let H = cw_sm[i * 4u];`,
      `for (var i = S.x; i < S.x + S.y * 4u; i += 4u) {
    let H = fsu_t(i).zwxy;`,
    )),
    rad +
      cut(src, 'fn cw_ss', 'fn cw_chan') +
      sm +
      `fn wearAt(r: u32, s: f32, th: f32) -> vec2f { var o: vec2f; ${wear.replace(/o\.wear/g, 'o.x').replace(/o\.bend/g, 'o.y')} return o; }
`
  );
}
const MAIN = `
const WHITE = vec3f(${WHITE.map(f6).join(',')});
const WEBS = array<vec4f, 4>(${WEBS.map((w) => v4([...w, 0])).join(',')});
const PRN = array<vec4f, 2>(${PRINTS.map((w) => v4([...w, 0])).join(',')});
const TLAY = array<u32, 5>(0u, 1u, 5u, 4u, 3u);
fn maskAt(i: u32, uv: vec2f) -> vec2f {
  let S = tx_layout(i + 1u); var l = (uv - S.xy) / S.zw; if (i != 11u) { l.x = fract(l.x); }
  return tx_map(0u, (vec2f(f32(i % 4u), f32(i / 4u)) + clamp(l, vec2f(0.002), vec2f(0.998))) * 0.25).xy;
}
fn detail(p: vec2f, t0: f32) -> TxD {
  let HD = tx_layout(0u); let DEC = HD.y > 0.5; let hand0 = HD.w;
  var ci = 0u; var best = 1e9;
  for (var i = 0u; i < u32(HD.x); i++) { let A = tx_layout(${SLOTS + 1}u + i * 3u); let d = max(max(A.xy - p, p - A.xy - A.zw), vec2f(0)); let e = max(d.x, d.y); if (e < best) { best = e; ci = i; if (e == 0.0) { break; } } }
  var o = tx_d(); o.color = select(vec3f(1.0), WHITE * 0.8, DEC); o.rough = 0.0;
  if (best > HD.z) { return o; }
  let b0 = ${SLOTS + 1}u + ci * 3u; let A = tx_layout(b0); let B = tx_layout(b0 + 1u); let C = tx_layout(b0 + 2u);
  var l = (p - A.xy) / B.zw; let sz = A.zw / B.zw; let kind = u32(C.x); let arg = u32(C.y);
  l = select(clamp(l, vec2f(-0.004), sz + 0.004), fract(l / sz) * sz, C.zw > vec2f(0.5));
  var uv = B.xy + l; let t = select(t0 / B.w, t0, kind == 5u);
  embU = vec3f(0); satn = 0.0; satL = 0.004; webU = uv; PER = vec2f(0); TILEON = false;
  sd_init(uv); sdLift = 1.0;
  let hand = mix(hand0, 1.0, 0.4 * smoothstep(0.0008, 0.0016, t));
  var H = 0.0; var TONE = 1.0; var base = WHITE; var cav = 0.0; var rg = 0.0; var pale = 1.0; var ck = 0.6;
  var trP = uv; var tr = vec4f(0.06, 0.0, 0.0, 0.0); var trK = 0.0; var trN = 0.0; var trS = 0u; //                           
  var ft = max(t, 0.0009);

  if (kind == 0u) {
    let r = arg & 7u; let lead = f32(arg >> 3u); let R = cw_rg[r].z; let th = cw_wrap(uv.x / R); uv.x = th * R;
    let mk = maskAt(r, uv); let at = vec3f(uv, f32(r)); let edge = mk.x * 0.05; let lab = mk.y;
    let lit = sd_lighten(at) > 0.0 && lab < 0.75; let dark = lab > 0.25 && !lit;
    let SM = cw_seam(at); let C = R * 6.2831853;
    let wb = wearAt(r, uv.y, th); let fr = cw_hold(r, uv.y, th);
    sdLift = 0.6;
    sd_body(at, WHITE, 1.0, t, lead, wb.y, fr);
    if (sdlay == 0u) { sduv = uv * vec2f(round(C * select(1.0, 1.3, r == 0u) / TILE) * TILE / C, 1.0) + vec2f(0.0, f32(r) * 1.7); }
    if (dark && sdcov < 0.5) { sdlay = select(8u, 3u, lab > 0.75); sduv = uv; pale = 0.3; }
    let S3 = feat_suit3(vec2f(uv.x, uv.y + 8.0 * f32(r + 1u)), lead);
    // mid-scale structure is pushed harder at film distance
    let mid = mix(1.0, 1.8, smoothstep(0.0007, 0.002, t));
    let calm = 1.0 - sdhard;
    H = S3.x * 1.3 * hand * mix(1.0, mid, calm); sdg *= hand * mix(1.0, mid, calm); ck *= mix(1.0, 1.35, smoothstep(0.0007, 0.002, t));
    let b1 = vr(uv, vec2f(0.16, 0.11), C, 11u + r); let b2 = vr(uv, vec2f(0.07, 0.045), C, 21u + r);
    TONE = 1.0 + (b1 - 0.5) * 0.12 + (b2 - 0.5) * 0.06;
    H += ((b1 - 0.5) * 0.006 + (b2 - 0.5) * 0.0015) * (0.4 + 0.6 * fr) * (1.0 - sdstiff) * hand;
    cav = S3.y * 0.6 * min(mid, 1.4) * mix(hand, 1.0, 0.4);
    if (SM.k > 0.0) {
      let d = SM.d; let ad = abs(d); let gr = mk_line(d + 0.0012, 0.0016 * mid, t) * SM.k; let near = (1.0 - mk_ss(0.0, 0.03, ad)) * SM.k;
      let lapE = mk_line(d - 0.0115, 0.0014 * mid, t) * SM.k * SM.lap;
      TONE *= 1.0 - 0.34 * gr - 0.16 * lapE - 0.05 * near;
      cav = max(cav, max(gr, lapE * 0.6));
      if (sdhard < 0.5) { let r1 = d - 0.004; let r2 = d - 0.0095; sd_row(SM.along, select(r2, r1, abs(r1) < abs(r2)), SM.n, SM.k * max(SM.lap, 0.5)); }
    }
    trN = round(C / 0.13); trS = r + 1u; trP = uv + vec2f(C * 0.5, 0.0); tr = vec4f(C / trN, 0.0, 0.0, 1.2 * mid * hand * hand); trK = fr * (1.0 - max(sdstiff, S3.z * 0.8)) * select(1.0, 0.6, dark);
    let sk = select(1.0, 0.5, lit && lab > 0.25);
    TONE *= (1.0 - 0.06 * (1.0 - mk_ss(0.0, 0.015, edge)) - 0.08 * cw_g(edge, 0.0115, max(0.0025, t * 0.6))) * sk + 1.0 - sk;
    let wr = saturate(wb.x) * 0.5 * (0.45 + 0.9 * vr(uv, vec2f(0.035), C, 31u + r));
    base = mix(WHITE * TONE, WHITE * TONE * vec3f(0.80, 0.78, 0.74) + vec3f(0.012), saturate(wr) * 0.8);
    sdc *= mix(TONE, 1.0, 0.5 * sdhard);
    TONE = sdtone * 0.955 * (1.0 - 0.05 * (1.0 - hand)) * mix(0.915, 1.0, smoothstep(0.0007, 0.002, t));
  } else if (kind == 1u) {
    base = select(vec3f(0.50, 0.497, 0.485), vec3f(0.40, 0.398, 0.39), arg == 13u);
    var edge = maskAt(ci, uv).x;
    if (arg == 12u) { //                                                                          
      let a = uv.x / 0.04; let u = saturate((uv.y - 0.008) / 0.092); let a0 = -1.9 + 0.15 * u; let a1 = 0.95 + 0.3 * smoothstep(0.1, 1.0, u);
      let w = saturate((a - a0) / (a1 - a0)); let e = abs(w * 2.0 - 1.0);
      edge = max(0.0, min(0.1 - 0.022 * e * e * e - 0.002 * (1.0 - e) - uv.y, min(w, 1.0 - w) * 0.11));
    }
    sd_glove(arg, uv, edge, base, t);
    let G = feat_suit_glove(uv, arg - 9u, edge);
    H = G.x * hand; cav = G.y * 0.4;
    trP = uv + 1.3; tr = vec4f(0.03, select(0.35, 0.6, arg < 12u), 0.0, 0.8); trK = (1.0 - sdcov) * select(1.0, 0.5, arg == 12u);
    TONE = sdtone * 1.06; ck = 0.5;
  } else if (kind == 2u) {
    let E = WEBS[arg]; let c = uv.x - E.x; base = vec3f(0.1); pale = 0.0; ck = 0.45;
    sdlay = 5u; sddk = 1.2; webU = uv.yx;
    TONE = 0.94 + 0.14 * vn(uv * vec2f(60.0, 25.0), 5u);
    if (E.y > 0.0) {
      sd_row(uv.y, abs(c) - E.y, vec2f(sign(c), 0), 1.0);
      TONE *= 1.0 - 0.25 * smoothstep(E.y + 0.002, E.y + 0.005, abs(c));
      let e = vec2f((fract(uv.y / 0.16) - 0.5) * 0.16, c);
      cav = E.z * mk_line(abs(abs(e.x) - abs(e.y) * 1.3) * 0.6, 0.0012, t) * step(abs(e.x), 0.016) * step(abs(c), E.y);
    }
  } else if (kind == 3u) {
    TILEON = true; tr = vec4f(0.048, 0.5, 0.4, 0.8); trN = 2.0; trK = 1.0;
  } else if (kind == 4u) {
    sddk = 0.0;
    let band = sd_in(uv.x - 0.0135, t) * sd_in(0.021 - uv.x, t); let v = vis(0.003, t);
    let kq = fract(vec2f(uv.y / 0.003 + uv.x / 0.004, uv.y / 0.003 - uv.x / 0.004)) - 0.5; let kn = 1.0 - 2.0 * max(abs(kq.x), abs(kq.y));
    let tick = 0.8 * mk_line((fract(uv.y / 0.03) - 0.5) * 0.03, 0.0015, t) * sd_in(0.0025 - abs(uv.x - 0.0235), t);
    H = band * kn * v * 0.0006;
    TONE = (1.0 - band * (0.15 + 0.35 * (0.5 - kn) * v)) * (1.0 - tick);
    rg = band * 0.15;
  } else if (kind == 5u) {
    let E = PRN[arg]; let fw = t / E.y; let q = uv * 0.5 + 0.5; let asp = vec2f(E.z, 1.0); let tag = E.x > 0.5;
    sddk = 0.0; base = vec3f(0.56, 0.55, 0.51);
    sdtq = vec4f((q - 0.12) * asp, vec2f(0.78, 0.76) * asp); sdtr = vec4f(select(6.0, 3.0, tag), fw * 0.5, 4.0, 1.0); sdti = vec4f(vec3f(0.03), 0);
    sdc = select(vec3f(0.55, 0.36, 0.04), vec3f(0.42, 0.04, 0.03), tag);
    sdcov = select(0.6 * sd_in(0.06 - abs(q.y - 0.82), fw), sd_in(0.09 - q.x, fw), tag);
    TONE = 1.0 - 0.3 * sd_in(max(abs(uv.x), abs(uv.y)) - 0.93, fw);
  } else {
    TILEON = true; sdlay = TLAY[arg]; ft = t; sddk = select(1.0, 1.6, arg == 4u);
  }

  if (trK > 0.0) { let c = trains(trP, t, tr.x, tr.y, tr.z, trN, trS) * trK; H += c.x * tr.w; cav = max(cav, c.y * 0.3); }
  var COL = mix(base, sdc, sdcov);
  if (sdtr.w > 0.0) { COL = mix(COL, sdti.rgb, 0.9 * sdtr.w * legend(sdtq.xy, sdtq.zw, sdtr.x, sdtr.y, sdtr.z)); }
  var st = vec4f(0);
  if (sdst.z > 0.0 && abs(sdst.y) < max(0.012, t * 3.0)) { st = stitch(sdst.xy, t, sdpitch) * vec4f(vec3f(sdst.z), 1.0); }
  let th = saturate(st.y);
  if (sddk > 0.0) {
    var d = vec3f(0); let u = sduv; let tile = kind == 7u;
    if (sdlay <= 1u || sdlay == 5u || sdlay == 8u) {
      //                                                                                                       
      var q = u; var P = 0.0012; var tw = 2.0; var twl = 0.0; var rip = select(8.0, 0.0, tile); var k = 1.0;
      if (sdlay == 1u) { P = 0.001; tw = 1.0; rip = 0.0; }
      if (sdlay == 8u) { P = 0.0012; tw = 1.0; rip = 0.0; let g = abs(fract(vec2f(u.x + u.y, u.x - u.y) * 0.7071 / 0.0032) - 0.5) * 2.0; let v = vis(0.002, t); let ln = smoothstep(0.6, 1.0, max(g.x, g.y)); d = vec3f(-ln * 0.0002 * v, mix(0.04, 0.3 * ln - 0.03, v), 0.0); }
      if (sdlay == 5u) {
        q = vec2f(webU.x + abs(fract(webU.y / 0.008) - 0.5) * 0.008, webU.y); tw = 1.0; twl = 1.0; rip = 0.0; k = select(0.0, 1.2, tile);
        if (!tile) { let rib = sin(webU.x / 0.004 * 6.2832) * vis(0.0048, t); d = vec3f(rib * 0.00025, rib * 0.1 + (vn(webU / vec2f(0.024, 0.003), 81u) - 0.5) * 0.1 * vis(0.004, t), 0.0); }
      }
      if (k > 0.0) { d += weave(q, ft, P, tw, twl, rip) * k; }
    } else if (sdlay == 2u) { d = emb(u, t, select(0.00075, 0.00065, satn > 0.5), select(0.004, satL, satn > 0.5), satn); }
    else if (sdlay == 3u) { d = knit(u, select(max(t, 0.0012), t, tile)); }
    else if (sdlay == 4u) { d = grip(u, ft); }
    else { d = pile(u, t); }
    d *= sddk * (1.0 - th); H += d.x; TONE *= 1.0 + d.y * mix(1.5, 1.0, pale);
  }
  H += st.x;
  let c = saturate(max(max(sdcav, cav), st.z));
  let thc = mix(COL * 1.8 + vec3f(0.035), COL * vec3f(0.62, 0.57, 0.48), smoothstep(0.1, 0.3, mk_lum(COL)));
  COL = mix(COL, thc * (1.0 + st.w), th * mix(0.9, 0.6, smoothstep(0.001, 0.003, t))) * TONE * exp2(-c * ck);
  o.height = H; o.slope = sdg / (1.0 + length(sdg) / 1.2); o.cavity = 1.0 - c;
  if (DEC) { o.color = COL * 0.8; o.rough = select(0.5 * saturate(max(sdstiff, sdcov)) + 0.5 * sdcov, 1.0, kind == 5u); return o; }
  let rf = select(select(WHITE, base, kind == 1u), vec3f(0.1), kind == 2u);
  o.color = vec3f(mk_lum(COL) / mk_lum(rf));
  // body: below 0 stiffness, above 0 cover of webbing. gloves: grip or metal above 0, strap below
  o.rough = rg;
  if (kind == 0u) { o.rough = select(-0.5 * saturate(sdstiff), 0.5 * sdcov, sdlay == 5u && sdcov > 0.0); }
  if (kind == 1u) { o.rough = select(0.5 * sdhard, 0.5 * sdmet - 0.5 * sdcov * (1.0 - sdmet), arg >= 12u); }
  return o;
}
`;
function genCode(dress, folds) {
  return HELP + FT.wgsl(OFF) + foldCode(folds) + FINE + oldCode(dress) + MAIN;
}
export { WHITE, f6, genCode, layout };
