import { LIB } from './lib.js';
import { CLOSE } from './close.js';

export const TILES = [
  { name: 'cloth', size: 0.8 },
  { name: 'tarp', size: 2.0 },
  { name: 'grain', size: 0.5 },
  { name: 'weave', size: 0.48 },
  { name: 'metal', size: 0.8 },
  { name: 'scour', size: 0.4 },
  { name: 'fibre', size: 0.125 },
  { name: 'yarn', size: 0.064 },
  { name: 'sack', size: 0.08 },
  { name: 'jute', size: 0.09 },
];
export const TL = Object.fromEntries(TILES.map((t, i) => [t.name, i]));

const COMMON = /* wgsl */ `
struct Tx { h: f32, tone: f32, a: f32 };
fn tx0() -> Tx { return Tx(0.0, 1.0, 0.5); }
fn wq(d: vec2f) -> vec2f { return d - PER * round(d / PER); }
//
fn crease(p: vec2f, a: vec2f, dir: vec2f, len: f32, wid: f32, bend: f32) -> vec2f {
  let o = wq(p - a);
  let t = dot(o, dir) / len;
  if (t <= 0.0 || t >= 1.0) { return vec2f(0); }
  let env = sin(t * PI);
  let d = dot(o, vec2f(-dir.y, dir.x)) - bend * len * env;
  let w = wid * (0.35 + 0.65 * env);
  let x = d / w;
  if (abs(x) > 3.0) { return vec2f(0); }
  //
  let s = select(x * 1.5, x * 0.8, x > 0.0);
  let h = exp(-abs(s) * 1.6) - 0.18 * exp(-sq((s + 1.3) * 1.2));
  return vec2f(h * sqrt(env), exp(-abs(x) * 6.0) * env);
}
//
fn creases(p: vec2f, n: i32, ang: f32, spread: f32, len: f32, wid: f32, prob: f32, s: u32) -> vec2f {
  let z = PER / f32(n); let i = vec2i(floor(p / z)); var r = vec2f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let id = wr(c, vec2i(n)); let h = hv(id, s);
      if (h.w > prob) { continue; }
      let g = hv(id, s + 7u);
      let an = ang + (h.z - 0.5) * 2.0 * spread; let dir = vec2f(cos(an), sin(an));
      let L = min(len * (0.5 + 0.7 * g.x), z * 1.8);
      let a = (vec2f(c) + h.xy) * z - dir * L * 0.5;
      let k = crease(p, a, dir, L, wid * (0.6 + 0.8 * g.y), (g.z - 0.5) * 0.25);
      let sg = select(1.0, -0.8, g.w < 0.35);
      r.x += k.x * sg * (0.5 + 0.7 * fract(g.w * 7.1)); r.y = max(r.y, k.y);
    } }
  return r;
}
//
fn weave(p: vec2f, n: i32, gap: f32, s: u32) -> vec3f {
  let q = p / PER * f32(n); let i = vec2i(floor(q)); let f = q - floor(q) - 0.5;
  let id = wr(i, vec2i(n));
  let over = ((id.x + id.y) & 1) == 0;
  let along = select(f.y, f.x, over); let across = select(f.x, f.y, over);
  let th = select(hv(vec2i(id.x, 0), s), hv(vec2i(0, id.y), s + 1u), over);
  let prof = sqrt(sat(1.0 - sq(across * 2.0 / (1.0 - gap))));
  let arch = 0.55 + 0.45 * cos(along * PI);
  return vec3f(prof * arch, th.x - 0.5, select(0.0, 1.0, over));
}
//
fn scuffs(p: vec2f, n: i32, ang: f32, spread: f32, len: f32, w: f32, prob: f32, count: i32, tx: f32, s: u32) -> f32 {
  let z = PER / f32(n); let i = vec2i(floor(p / z)); var r = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let id = wr(c, vec2i(n)); let h = hv(id, s);
      if (h.w > prob) { continue; }
      let o = wq(p - (vec2f(c) + h.xy) * z);
      let l = rot(-(ang + (h.z - 0.5) * 2.0 * spread)) * o;
      let hl = min(len, z * 1.4) * 0.5;
      if (abs(l.x) > hl * 1.3 || abs(l.y) > z * 0.5) { continue; }
      for (var k = 0; k < count; k++) {
        let g = hv(id, s + 31u + u32(k));
        let ll = hl * (0.35 + 0.65 * g.z); let t = (l.x - (g.y - 0.5) * hl * 0.5) / ll;
        if (abs(t) >= 1.0) { continue; }
        let env = sqrt(1.0 - t * t);
        let d = l.y - (g.x - 0.5) * z * 0.4 - (fract(h.y * 5.1) - 0.5) * 0.2 * hl * t * t;
        r = max(r, line(d, w * (0.5 + g.w) * (0.3 + 0.7 * env), tx) * (0.5 + 0.5 * g.w));
      }
    } }
  return r;
}
//
fn streaks(p: vec2f, size: vec2f, wid: f32, prob: f32, tx: f32, s: u32) -> vec2f {
  let n = cells(size); let z = cellSz(size);
  let y = p.y / z.y; let li = i32(floor(y)); let lw = wr(vec2i(0, li), n).y;
  let x = p.x / z.x + hf(vec2i(lw, 5), s) * 16.0; let si = i32(floor(x));
  let r = hv(wr(vec2i(si, li), n), s);
  if (r.x > prob) { return vec2f(0); }
  let L = z.x * (0.3 + 0.7 * r.y);
  let cx = (fract(x) * z.x - (L * 0.5 + (z.x - L) * r.z)) / (L * 0.5);
  if (abs(cx) >= 1.0) { return vec2f(0); }
  let env = sqrt(1.0 - cx * cx);
  let cy = (fract(y) - 0.5 - (fract(r.w * 7.7) - 0.5) * 0.4) * z.y;
  return vec2f(line(cy, wid * (0.5 + r.w) * env, tx), fract(r.z * 13.1 + r.y * 3.3));
}
`;

const FOLDS = /* wgsl */ `
//
//
fn folds(p: vec2f, k: vec2f, warp: f32, pinch: f32, s: u32) -> f32 {
  let q = p / PER;
  let w = nz(p, vec2f(PER / 3.0), s) * warp + nz(p, vec2f(PER / 7.0), s + 1u) * warp * 0.35;
  let ph = dot(q, k) + w;
  let c = cos(ph * TAU);
  //
  let a = abs(sin(ph * PI));
  let prof = select(1.0 - 2.0 * pow(a, 0.6), 2.0 * pow(a, 0.6) - 1.0, pinch > 0.0);
  return mix(c, prof, abs(pinch));
}
//
fn lanes(p: vec2f, n: i32, wid: f32, wander: f32, prob: f32, s: u32) -> f32 {
  let z = PER / f32(n); let i = i32(floor(p.x / z)); var h = 0.0;
  for (var k = -2; k <= 2; k++) {
    let c = i + k; let id = wr(vec2i(c, 0), vec2i(n, 1)); let r = hv(id, s);
    if (r.w > prob) { continue; }
    let yy = vec2f(p.y, r.z * PER);
    let cx = (f32(c) + 0.2 + 0.6 * r.x) * z + nz(yy, vec2f(PER / 2.0, PER), s + 1u) * wander + nz(yy, vec2f(PER / 6.0, PER), s + 2u) * wander * 0.3;
    let env = ss(-0.35, 0.45, nz(yy + 91.0, vec2f(PER / 3.0, PER), s + 3u));
    let w = wid * (0.6 + 0.8 * r.y) * (0.6 + 0.4 * env);
    let d = (p.x - cx) / w;
    //
    h += (1.0 - 2.0 * d * d) * exp(-d * d) * env * (0.5 + 0.8 * fract(r.w * 7.3)) * select(1.0, -0.9, fract(r.x * 13.0) < 0.45);
  }
  return h;
}
`;

const close = (fn) => `{ let F = ${fn}(p, tx); o.h = F.h; o.tone = F.tone; o.a = F.g; }`;
const BODY = {
  fibre: close('gFibre'),
  yarn: close('gCloth'),
  sack: close('gSack'),
  jute: close('gJute'),
  cloth: `
  let w = p + vec2f(nz(p, vec2f(400.0, 400.0), 1u) * 30.0, nz(p, vec2f(400.0), 2u) * 20.0);
  let f1 = lanes(w, 7, 34.0, 45.0, 0.95, 3u);
  let f2 = lanes(w + vec2f(130.0, 0.0), 15, 14.0, 22.0, 0.8, 7u);
  let grp = ss(-0.1, 0.5, nz(p, vec2f(266.0), 11u));
  let f3 = lanes(w.yx + 50.0, 9, 14.0, 40.0, 0.45, 15u) * grp;
  let drape = folds(p, vec2f(6.0, 1.0), 0.5, 0.7, 19u);
  let warp = nz(p, vec2f(8.0, 200.0), 23u);
  let weft = nz(p, vec2f(200.0, 8.0), 25u);
  let wv = weave(p + vec2f(f1, f3) * 1.5, 200, 0.08, 27u);
  let rel = f1 * 16.0 + f2 * 5.0 + f3 * 2.0 + drape * 8.0;
  o.h = rel + wv.x * 0.4;
  o.tone = exp(rel * 0.022 + (wv.x - 0.6) * 0.1 + (warp + weft) * 0.03);
  o.a = sat(0.5 + rel * 0.025);`,
  tarp: `
  let w = p + vec2f(nz(p, vec2f(1000.0), 11u), nz(p, vec2f(1000.0), 12u)) * 60.0;
  let g1 = ss(-0.2, 0.5, nz(p, vec2f(1000.0), 13u));
  let f1 = creases(w, 3, 0.5, 0.35, 900.0, 90.0, 0.8, 15u);
  let f2 = creases(w + 300.0, 4, -0.7, 0.4, 600.0, 60.0, 0.6, 17u);
  let f3 = creases(w + 700.0, 8, 0.3, 0.6, 300.0, 22.0, 0.5, 19u) * g1;
  let swell = nz(p, vec2f(1000.0, 666.0), 23u);
  let wv = weave(p, 200, 0.12, 30u);
  let rel = f1.x * 30.0 + f2.x * 20.0 + f3.x * 6.0 + swell * 30.0;
  o.h = rel + wv.x * 0.4;
  o.tone = exp(rel * 0.012 + (wv.x - 0.6) * 0.06);
  o.a = sat(0.5 + rel * 0.015);`,
  grain: `
  let uv = p / PER;
  let R = rings(uv); let rc = R.x; let rw = R.y; let knot = KNOT;
  let q = vec2f(p.x, p.y + (rc - uv.y * 40.0) / 40.0 * 500.0);
  let rf = rw * 2.0 + nz(q, vec2f(100.0, 12.0), 73u) * 0.5;
  let ri = wr(vec2i(i32(floor(rf)), 0), vec2i(80, 1)).x;
  let rr = hf(vec2i(ri, 0), 79u);
  let f = fract(rf);
  //
  let along = ss(-0.3, 0.5, nz(vec2f(q.x + rr * 300.0, f32(ri) * 37.0), vec2f(62.5, 500.0), 74u) + nz(q, vec2f(125.0, 25.0), 75u) * 0.6);
  let late = pow(ss(0.35 + 0.3 * rr, 0.85, f), 1.4) * (1.0 - ss(0.88, 0.98, f)) * (0.4 + 0.9 * rr) * (0.35 + 0.65 * along);
  let early = 1.0 - ss(0.05, 0.4, fract(f - 0.95));
  let clump = ss(-0.2, 0.5, nz(q, vec2f(40.0, 8.0), 76u));
  let pore = streaks(q, vec2f(31.25, 3.125), 2.2, 0.1 + 0.6 * early * (0.4 + 0.6 * clump), tx, 25u);
  let fib = streaks(q, vec2f(62.5, 3.9), 3.0, 0.8, tx, 26u);
  let chk = streaks(q + 7.0, vec2f(100.0, 31.25), 2.5, 0.18, tx, 27u);
  let zs = nz(q, vec2f(166.0, 31.0), 28u) * 0.6 + nz(q, vec2f(83.0, 12.5), 29u) * 0.4;
  //
  let rub = ss(0.05, 0.5, nz(p, vec2f(166.0, 62.5), 81u) + nz(q, vec2f(50.0, 8.0), 82u) * 0.3);
  let dens = (late * 0.85 + pore.x * 0.55 + (fib.y - 0.5) * fib.x * 0.6 + zs * 0.55) * (1.0 - 0.35 * rub) - rub * 0.4 + chk.x * 0.9 + knot.x * 0.7 + knot.y * 0.25;
  o.h = late * 1.1 - pore.x * 0.4 - chk.x * 2.0;
  o.tone = exp(-dens * 0.5);
  o.a = sat(0.5 + (dens - 0.1) * 0.5);`,
  weave: `
  let w = p + vec2f(nz(p, vec2f(120.0), 31u), nz(p, vec2f(120.0), 32u)) * 1.5;
  let wv = weave(w, 80, 0.12, 33u);
  let fib = select(nz(p, vec2f(1.5, 30.0), 34u), nz(p, vec2f(30.0, 1.5), 35u), wv.z > 0.5);
  let slub = streaks(p, vec2f(120.0, 6.0), 5.0, 0.2, tx, 36u);
  o.h = wv.x * 1.4 + fib * 0.2;
  o.tone = 1.0 + (wv.x - 0.58) * 0.34 + wv.y * 0.14 + fib * 0.07 + (slub.y - 0.5) * slub.x * 0.25;
  o.a = wv.x;`,
  metal: `
let b1 = nz(p, vec2f(400.0, 100.0), 51u);
let b2 = nz(p, vec2f(266.0, 40.0), 52u);
let b3 = nz(p, vec2f(200.0, 10.0), 53u);
let b4 = nz(p, vec2f(133.0, 4.0), 56u);
let grp = ss(0.0, 0.5, nz(p, vec2f(266.0), 54u));
let sc = scuffs(p, 6, 0.2, 0.4, 120.0, 2.5, 0.6, 6, tx, 55u) * grp;
var dent = 0.0;
{ let n = 6; let z = PER / 6.0; let i = vec2i(floor(p / z));
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let h = hv(wr(c, vec2i(n)), 57u);
      if (h.w > 0.4) { continue; } let o = rot(h.x * 9.0) * wq(p - (vec2f(c) + 0.2 + h.xy * 0.6) * z);
      let d = length(o * vec2f(0.75, 1.0)) / (22.0 + 22.0 * h.z); dent -= exp(-d * d * 1.5) * (3.0 + 3.0 * h.z);
    }
  }
}
let br = b1 * 0.8 + b2 * 0.55 + b3 * 0.3 + b4 * 0.2;
o.h = dent + b1 * 1.0;
o.tone = exp(br * 0.45 + sc * 0.2);
o.a = sat(0.5 + br * 0.4 + sc * 0.4);
`,
  scour: `
  var s = 0.0; var lit = 0.0;
  for (var L = 0; L < 3; L++) {
    let fl = f32(L);
    let n = vec2i(3 + L, 14 + L * 9); let z = vec2f(PER) / vec2f(n);
    let q = p + vec2f(fl * 77.0, fl * 31.0 + nz(p, vec2f(200.0, 100.0), 400u + u32(L)) * 6.0);
    let li = i32(floor(q.y / z.y)); let lw = wr(vec2i(0, li), n).y;
    let x = q.x / z.x + hf(vec2i(lw, L), 401u) * 9.0;
    let r = hv(wr(vec2i(i32(floor(x)), li), n), 402u + u32(L));
    let len = 0.5 + 0.5 * r.y;
    let t = (fract(x) - r.z * (1.0 - len)) / len;
    if (t <= 0.0 || t >= 1.0) { continue; }
    let env = ss(0.0, 0.4, t) * (1.0 - ss(0.45, 1.0, t));
    let hw = z.y * (0.25 + 0.22 * r.w);
    let d = (fract(q.y / z.y) - 0.5) * z.y;
    let body = 1.0 - ss(hw * 0.1, hw, abs(d));
    let comb = nz(vec2f(q.x, q.y), vec2f(100.0, 2.0), 410u + u32(L));
    let sg = r.x * 2.0 - 1.0;
    let wgt = 1.0 - fl * 0.28;
    s += sg * body * env * wgt * (0.75 + 0.5 * comb);
    lit += (exp(-sq((d + hw) / (hw * 0.3 + 0.6))) - exp(-sq((d - hw) / (hw * 0.3 + 0.6)))) * env * wgt;
  }
  let fine = nz(p, vec2f(200.0, 1.6), 420u);
  o.h = s * 0.5 + fine * 0.1;
  o.tone = exp(s * 0.6 + lit * 0.06 + fine * 0.18);
  o.a = sat(0.5 + s * 0.4);`,
};

const HEAD = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> buf: array<vec4f>;
`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let c = vec2i(g.xy) * 2; let l = i32(g.z);
  textureStore(dst, vec2i(g.xy), l, (textureLoad(src, c, l, 0) + textureLoad(src, c + vec2i(1, 0), l, 0) + textureLoad(src, c + vec2i(0, 1), l, 0) + textureLoad(src, c + vec2i(1, 1), l, 0)) * 0.25);
}
`;

const RINGS = /* wgsl */ `
var<private> KNOT: vec2f;
fn rings(p: vec2f) -> vec2f {
  let w1 = fbm2(p, vec2i(1, 3), 3, 81u);
  let w2 = fbm2(p, vec2i(2, 12), 2, 82u);
  let w3 = fbm2(p, vec2i(6, 60), 2, 89u);
  let swell = sin(p.x * TAU + 0.8) * 0.5 + 0.5;
  let swell2 = sin(p.x * TAU + 3.4 + p.y * TAU) * 0.5 + 0.5;
  let h1 = exp(-sq((fract(p.y - 0.28 + 0.5) - 0.5) / 0.13));
  let h2 = exp(-sq((fract(p.y - 0.74 + 0.5) - 0.5) / 0.11));
  var bend = 0.0; KNOT = vec2f(0);
  for (var k = 0; k < 3; k++) {
    var K = vec3f(0.18, 0.52, 0.022);
    if (k == 1) { K = vec3f(0.62, 0.12, 0.016); } if (k == 2) { K = vec3f(0.8, 0.6, 0.028); }
    var d = p - K.xy; d -= round(d);
    let e = length(d * vec2f(0.6, 1.0)) / K.z + w3 * 0.15;
    KNOT = max(KNOT, vec2f(1.0 - ss(0.9, 0.97, e), (1.0 - ss(0.9, 2.6, e)) * (0.6 + 0.4 * sin(e * 14.0))));
    bend += sign(d.y) * exp(-sq(d.x / (K.z * 5.0))) * exp(-abs(d.y) / (K.z * 2.5)) * 2.2;
  }
  let rc = p.y * 40.0 + h1 * (1.0 + 5.0 * swell * swell) + h2 * (0.5 + 4.0 * swell2) + w1 * 2.5 + w2 * 0.35 + w3 * 0.07 - bend;
  let rw = rc + 0.9 * sin(rc * TAU / 8.0) + 0.5 * sin(rc * TAU / 20.0 + 1.0) + 0.3 * sin(rc * TAU / 4.0 + 2.0);
  return vec2f(rc, rw);
}

`;
const JOBS = [
  ['cloth'],
  ['tarp'],
  ['grain', RINGS],
  ['weave'],
  ['metal'],
  ['scour'],
  ...Object.keys(CLOSE).map((n) => [n, CLOSE[n]]),
];

export const jobOf = (name) => JOBS.find((j) => j[0] === name);
export function jobCode([a, extra = '']) {
  const per = (TILES[TL[a]].size * 1000).toFixed(1);
  return (
    LIB +
    COMMON +
    FOLDS +
    extra +
    /* wgsl */ HEAD +
    `
const PERMM = ${per};
fn gen(p: vec2f, tx: f32) -> Tx { var o = tx0(); ${BODY[a]} return o; }
@compute @workgroup_size(8, 8) fn make(@builtin(global_invocation_id) g: vec3u) {
  PER = PERMM; let tx = PERMM / 1024.0;
  let o = gen((vec2f(g.xy) + 0.5) * tx, tx);
  buf[g.y * 1024u + g.x] = vec4f(o.h, o.tone, o.a, 0.0);
}
`
  );
}

const PACK = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> buf: array<vec4f>;
@group(0) @binding(1) var outA: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> J: vec4f; //
fn H(c: vec2i) -> f32 { let q = (c + 1024) % 1024; return buf[q.y * 1024 + q.x].x; }
//
@compute @workgroup_size(1) fn mean() {
  var s = 0.0;
  for (var y = 0u; y < 128u; y++) { for (var x = 0u; x < 128u; x++) { s += max(buf[(y * 8u + (x & 7u)) * 1024u + x * 8u + (y & 7u)].y, 0.05); } }
  buf[0].w = 16384.0 / s;
}
@compute @workgroup_size(8, 8) fn put(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let v = buf[g.y * 1024u + g.x];
  var s = -vec2f(H(c + vec2i(1, 0)) - H(c - vec2i(1, 0)), H(c + vec2i(0, 1)) - H(c - vec2i(0, 1))) / (2.0 * J.x);
  s = s / sqrt(1.0 + dot(s, s));
  textureStore(outA, c, i32(J.y), vec4f(s * 0.5 + 0.5, clamp(log2(max(v.y * buf[0].w, 0.05)) / 4.0 + 0.5, 0.0, 1.0), clamp(v.z, 0.0, 1.0)));
}`;

export function compileTiles(d) {
  const L = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, buffer: { type: 'storage' } },
      { binding: 1, visibility: 4, storageTexture: { format: 'rgba8unorm', viewDimension: '2d-array' } },
      { binding: 2, visibility: 4, buffer: { type: 'uniform' } },
    ],
  });
  const layout = d.createPipelineLayout({ bindGroupLayouts: [L] });
  const one = async (code, entry, label) => {
    d.pushErrorScope('validation');
    const m = d.createShaderModule({ code, label });
    d.popErrorScope().catch(() => {});
    try {
      return await d.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: entry } });
    } catch (e) {
      const i = await m.getCompilationInfo();
      throw new Error(
        label +
          ': ' +
          i.messages
            .filter((x) => x.type === 'error')
            .slice(0, 4)
            .map((x) => `${x.message} | ${code.split('\n')[x.lineNum - 1]}`)
            .join('\n') +
          e.message,
      );
    }
  };
  const mip = d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: d.createShaderModule({ code: MIP, label: 'fine-mip' }), entryPoint: 'mip' },
  });
  const P = Promise.all([
    mip,
    one(PACK, 'mean', 'fine-pack'),
    one(PACK, 'put', 'fine-pack'),
    Promise.all(JOBS.map((j) => one(jobCode(j), 'make', 'fine-' + j[0]))),
  ]);
  P.catch(() => {});
  return { L, P };
}

export async function bakeTiles(d, tex, first, C = compileTiles(d)) {
  const [mip, mean, put, jobs] = await C.P;
  const n = TILES.length;
  const view = (m) =>
    tex.createView({
      dimension: '2d-array',
      baseMipLevel: m,
      mipLevelCount: 1,
      baseArrayLayer: first,
      arrayLayerCount: n,
    });
  const buf = d.createBuffer({ size: 1024 * 1024 * 16, usage: 128 });
  const U = new Float32Array(64 * jobs.length);
  JOBS.forEach(([a], i) => U.set([(TILES[TL[a]].size * 1000) / 1024, TL[a]], i * 64));
  const ub = d.createBuffer({ size: U.byteLength, usage: 64 | 8 });
  d.queue.writeBuffer(ub, 0, U);
  const out = view(0),
    e = d.createCommandEncoder(),
    p = e.beginComputePass();
  jobs.forEach((a, i) => {
    p.setBindGroup(
      0,
      d.createBindGroup({
        layout: C.L,
        entries: [
          { binding: 0, resource: { buffer: buf } },
          { binding: 1, resource: out },
          { binding: 2, resource: { buffer: ub, offset: i * 256, size: 16 } },
        ],
      }),
    );
    p.setPipeline(a);
    p.dispatchWorkgroups(128, 128);
    p.setPipeline(mean);
    p.dispatchWorkgroups(1);
    p.setPipeline(put);
    p.dispatchWorkgroups(128, 128);
  });
  p.setPipeline(mip);
  for (let m = 1; m < tex.mipLevelCount; m++) {
    p.setBindGroup(
      0,
      d.createBindGroup({
        layout: mip.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view(m - 1) },
          { binding: 1, resource: view(m) },
        ],
      }),
    );
    const w = Math.ceil((1024 >> m) / 8);
    p.dispatchWorkgroups(w, w, n);
  }
  p.end();
  d.queue.submit([e.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    buf.destroy();
    ub.destroy();
  });
}
