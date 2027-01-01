import { shader } from '../../engine/gpu.js';
import { SH_N, SH_K } from './shared.js';

export const CN = 512;

const CODE = /* wgsl */ `
struct U {
  lv: array<vec4f, 8>,   // per level: origin xz, axis a ; axis b, cell size, 0
  sun: vec4f,            // direction, weight of the host's sun ceiling
  key: vec4f,            // alpine key, gain
  key2: vec4f,           // range key, alpine radiance in sun units
  cfg: vec4f,            // N, slices, steps, growth
  cfg2: vec4f,           // canopy extinction per metre, canopy albedo, -, sun turned
  crown: vec4f,          // origin xz, axis a
  sky: vec4f,            // weights of an even, zenith-heavy, horizon-heavy and sunward sky, normalised
  cfg3: vec4f,           // snow incidence gain, canopy sun share, lift in cells, 0
  crown2: vec4f,         // axis b, cell size, 0
  vale: vec4f,           // share of the valley's key on floor and crowns, canopy extinction in the crowns and for the valley's key
  vk: vec4f,             // the valley's key, reach of its shadows
  vk2: vec4f,            // cap and gain of its incidence, where it starts, crown sun
  vk3: vec4f,            // softness of its shadow, sky returned by canopy
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> geo: array<vec4f>;   // height, albedo, canopy height, canopy density
@group(0) @binding(2) var<storage, read> lit: array<vec4f>;   // sun let through, alpine weight, direct of the key, range weight
@group(0) @binding(3) var<storage, read_write> dir: array<vec4f>;  // normal xz, direct on ground, direct on canopy
@group(0) @binding(4) var<storage, read> prev: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> next: array<vec4f>;
@group(0) @binding(6) var outT: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(7) var<storage, read_write> crown: array<vec4f>;
@group(0) @binding(8) var<uniform> pass_: vec4u;
@group(0) @binding(9) var<storage, read_write> aux: array<vec4f>;   // lean of bounced sun xz, open sky, 0

const PI = 3.14159265;
fn n_() -> i32 { return i32(u.cfg.x); }
fn cell(l: i32) -> f32 { return u.lv[l * 2 + 1].z; }
fn toL(l: i32, p: vec2f) -> vec2f { let a = u.lv[l * 2]; let b = u.lv[l * 2 + 1]; let d = p - a.xy; return vec2f(dot(d, a.zw), dot(d, b.xy)) / b.z; }
fn toW(l: i32, q: vec2f) -> vec2f { let a = u.lv[l * 2]; let b = u.lv[l * 2 + 1]; return a.xy + (a.zw * q.x + b.xy * q.y) * b.z; }
fn idx(l: i32, i: i32, j: i32) -> i32 { let n = n_(); return (l * n + clamp(j, 0, n - 1)) * n + clamp(i, 0, n - 1); }
fn inside(q: vec2f) -> bool { let n = u.cfg.x - 1.0; return q.x >= 1.0 && q.y >= 1.0 && q.x < n && q.y < n; }
// finest level holding p, from l outward
fn find(l0: i32, p: vec2f) -> i32 {
  for (var l = l0; l < 3; l++) { if (inside(toL(l, p))) { return l; } }
  return 3;
}
fn at(l: i32, p: vec2f) -> i32 { let q = toL(l, p); return idx(l, i32(floor(q.x)), i32(floor(q.y))); }
fn hAt(l: i32, p: vec2f) -> f32 {
  let q = toL(l, p) - 0.5; let f = fract(q); let i = i32(floor(q.x)); let j = i32(floor(q.y));
  return mix(mix(geo[idx(l, i, j)].x, geo[idx(l, i + 1, j)].x, f.x), mix(geo[idx(l, i, j + 1)].x, geo[idx(l, i + 1, j + 1)].x, f.x), f.y);
}
fn normalAt(l: i32, i: i32, j: i32) -> vec3f {
  let c = cell(l);
  let ga = (geo[idx(l, i + 1, j)].x - geo[idx(l, i - 1, j)].x) / (2.0 * c);
  let gb = (geo[idx(l, i, j + 1)].x - geo[idx(l, i, j - 1)].x) / (2.0 * c);
  let g = u.lv[l * 2].zw * ga + u.lv[l * 2 + 1].xy * gb;
  return normalize(vec3f(-g.x, 1.0, -g.y));
}

// visibility of a distant source along a ray over the land and through the canopy
fn shadow(l0: i32, p: vec2f, y: f32, L: vec3f) -> f32 {
  let hl = max(length(L.xz), 1e-4); let d = L.xz / hl; let rise = L.y / hl;
  var t = cell(l0); var v = 1.0; var tr = 1.0; var l = l0;
  for (var s = 0; s < 56; s++) {
    let q = p + d * t; l = find(l, q);
    if (l == 3 && !inside(toL(3, q))) { break; }
    let g = geo[at(l, q)];
    let ry = y + t * rise;
    let c = cell(l);
    let step_ = max(c, t * 0.1);
    v = min(v, saturate(0.5 + (ry - g.x) / (t * 0.03 + c * 0.15)));
    if (g.w > 0.0 && ry < g.x + g.z) { tr *= exp(-u.cfg2.x * min(g.w, 2.0) * step_); }
    if (v <= 0.0 || ry > 2600.0) { break; }
    t += step_;
  }
  return v * tr;
}

// Sun let into the valley: only the relief within reach throws shadow, so the low light comes in past the far masses.
fn vShadow(l0: i32, p: vec2f, y: f32, can: f32) -> f32 {
  let L = u.vk.xyz; let hl = max(length(L.xz), 1e-4); let d = L.xz / hl; let rise = L.y / hl;
  var t = max(cell(l0), 3.0) * 1.5; var v = 1.0; var tr = 1.0; var l = l0;
  for (var s = 0; s < 64; s++) {
    if (t > u.vk.w) { break; }
    let q = p + d * t; l = find(l, q);
    let k = at(l, q); let g = geo[k];
    let ry = y + t * rise; let c = cell(l);
    let step_ = max(c, t * 0.08);
    let fade = smoothstep(u.vk.w * 0.5, u.vk.w, t);
    v = min(v, max(fade, saturate(0.5 + (ry - g.x) / (t * u.vk3.x + c * 0.3))));
    if (g.w > 0.0 && ry < g.x + g.z && t < 200.0) { tr *= exp(-u.vale.w * can * min(g.w, 1.5) * step_); }
    if (v <= 0.0) { break; }
    t += step_;
  }
  return v * tr;
}
fn vInc(x: f32) -> f32 { return u.vk2.x * (1.0 - exp(-u.vk2.y * max(x - u.vk2.z, 0.0))); }
fn vW(p: vec2f) -> f32 { return smoothstep(160.0, 380.0, length(p)) * step(1e-4, u.vk2.x); }
// the faces of the peaks above the valley keep their own light
fn vPeak(p: vec2f, y: f32) -> f32 { return smoothstep(1850.0, 2050.0, length(p)) * smoothstep(150.0, 200.0, y); }

@compute @workgroup_size(8, 8) fn direct(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x); let j = i32(id.y); let l = i32(id.z); let k = idx(l, i, j);
  let g = geo[k]; var m = lit[k]; m.y = max(m.y, 0.0);
  let p = toW(l, vec2f(f32(i) + 0.5, f32(j) + 0.5));
  let n = normalAt(l, i, j);
  let c = cell(l); let y = g.x + c * 0.1 + 0.3;
  var d = 0.0; var dc = 0.0; var vv = 0.0;
  let turned = u.cfg2.w > 0.5;
  if (m.w < 0.5) {
    // the incidence the land's own direct light uses: wrapped, rolled off on steep faces
    let ng = dot(n, u.sun.xyz);
    var nl = mix(max(ng, 0.0), max((ng + 0.3) / 1.3, 0.0) * smoothstep(-0.03, 0.08, ng), 0.4);
    let rk = u.lv[1].w; let ly = max(u.sun.y, 0.06); let f0 = (0.6 * ly + 0.4 * (ly + 0.3) / 1.3) * 1.15;
    if (rk > 0.0 && nl > f0) { nl = f0 * exp2(rk * tanh(log2(nl / f0) / rk)); }
    nl *= u.cfg3.x;
    var host = m.x; var hv = 1.0;
    if (turned || u.sun.w < 0.5) { host = shadow(l, p, y, u.sun.xyz); hv = host; }
    // the stands' own shade on the snow beneath them
    let top = select(-m.w, hv, turned || u.sun.w < 0.5);
    if (g.w > 0.0 && u.cfg2.x > 0.0) { host = min(host, exp(-u.cfg2.x * min(g.w, 1.5) * g.z * 1.2)); }
    d = nl * host * (1.0 - m.y);
    let vw = vW(p) * (1.0 - vPeak(p, y)); var top2 = top;
    if (vw > 0.0) {
      vv = vShadow(l, p, y + c * 0.3, 1.0);
      d = mix(d, vInc(dot(n, u.vk.xyz)) * vv * (1.0 - m.y), vw * u.vale.x);
      if (g.w > 0.0) { top2 = mix(top, vShadow(l, p, g.x + g.z * 0.8, 0.5), vw * u.vale.y); }
    }
    if (m.y > 0.0) {
      var a = m.z;
      if (turned) { a = (1.0 - exp(-max(dot(n, u.key.xyz), 0.0) * u.key.w * 1.8)) * shadow(l, p, y, u.key.xyz); }
      d += a * m.y * u.key2.w;
    }
    if (g.w > 0.0 && u.cfg2.x > 0.0) {
      // sun reaches only the outer shell of a stand
      let sd = normalize(u.sun.xz + vec2f(1e-5, 0.0)); var od = 0.0;
      for (var s = 1; s <= 4; s++) { let q = p + sd * (f32(s) * 8.0); let h = geo[at(l, q)]; let ry = g.x + g.z * 0.6 + f32(s) * 8.0 * 0.15; if (ry < h.x + h.z) { od += u.cfg2.x * min(h.w, 1.5) * 8.0; } }
      dc = mix(u.cfg3.y, u.vk2.w, vw * u.vale.y) * top2 * exp(-od);
    }
  } else if (turned) {
    d = 1.8 * (1.0 - exp(-2.2 * max(dot(n, u.key2.xyz), 0.0))) * shadow(l, p, y, u.key2.xyz) * u.key2.w;
  } else { d = m.z * u.key2.w; }
  dir[k] = vec4f(n.x, n.z, d, dc);
  aux[k] = vec4f(0.0, 0.0, 0.0, vv);
}

// cosine-weighted integral over elevation in one slice, from the horizon up to angle with sine s and cosine c
fn F(a: f32, b: f32, th: f32) -> f32 { let s = sin(th); return a * (0.5 * th + 0.5 * s * cos(th)) + b * 0.5 * s * s; }

var<private> fgExt: f32 = -1.0;
struct G { e: vec2f, bent: vec3f, open: f32, lean: vec2f };

// Gather at height y over p. n is the receiving normal; for crowns (vol = 1) the receiver sees all round.
fn gather(l0: i32, p: vec2f, y: f32, n: vec3f, vol: f32, rot: f32) -> G {
  var o: G;
  let D = i32(u.cfg.y); let S = i32(u.cfg.z);
  let c0 = cell(l0);
  var sky = 0.0; var bo = 0.0; var tot = 0.0; var open = 0.0;
  for (var s = 0; s < D; s++) {
    let az = (f32(s) + rot) * 2.0 * PI / f32(D);
    let d = vec2f(cos(az), sin(az));
    let a = dot(n.xz, d) * (1.0 - vol); let b = mix(n.y, 1.0, vol);
    // lowest elevation the receiver sees in this slice
    var th = max(atan2(-a, max(b, 1e-3)), -1.5);
    if (vol > 0.5) { th = -1.5; }
    var f0 = W(a, b, th, vol);
    var tr = 1.0; var t = c0; var l = l0; var ctop = -2.0; let bo0 = bo;
    for (var k = 0; k < S; k++) {
      let q = p + d * t; l = find(l, q);
      // far steps read a coarser level, which filters what one sample stands for
      while (l < 3 && t * 0.2 > cell(l + 1) * 1.5 && inside(toL(l + 1, q))) { l++; }
      if (l == 3 && !inside(toL(3, q))) { break; }
      let m = at(l, q); let g = geo[m];
      let step_ = max(c0, t * u.cfg.w);
      let th1 = atan((g.x - y) / t);
      if (th1 > th) {
        let f1 = W(a, b, th1, vol); var w = max(f1 - f0, 0.0);
        if (ctop > th) { w -= (1.0 - tr) * max(W(a, b, min(th1, ctop), vol) - f0, 0.0); }
        let r = (prev[m].xy + vec2f(0.0, dir[m].z)) * g.y;
        sky += r.x * w; bo += r.y * w; tot += w;
        th = th1; f0 = f1;
      }
      let ext = select(u.cfg2.x, fgExt, fgExt >= 0.0);
      if (g.w > 0.01 && ext > 0.0) {
        let thc = atan((g.x + g.z - y) / t);
        if (thc > th) {
          // canopy veils only the band it stands in
          let band = max(W(a, b, thc, vol) - f0, 0.0);
          var held = 0.0;
          if (ctop > th) { held = (1.0 - tr) * max(W(a, b, min(thc, ctop), vol) - f0, 0.0); }
          let ab = 1.0 - exp(-ext * min(g.w, 2.0) * min(step_, g.z * 3.0));
          let w = max(band - held, 0.0) * ab;
          let r = vec2f(u.vk3.y, prev[m].y * 0.5 + dir[m].w) * u.cfg2.y;
          sky += r.x * w; bo += r.y * w; tot += w;
          var all_ = band; var kept = held + w;
          if (ctop > thc) { all_ = max(W(a, b, ctop, vol) - f0, 0.0); kept = (1.0 - tr) * all_ + w; }
          ctop = max(ctop, thc); tr = 1.0 - saturate(kept / max(all_, 1e-5));
        }
      }
      if (t > 9000.0) { break; }
      t += step_;
    }
    o.lean += d * (bo - bo0);
    // sky over the horizon, in four bands
    let top = 0.5 * PI; var ta = max(th, 0.0); var fa = W(a, b, ta, vol);
    let sw = dot(vec3f(d.x, 0.0, d.y), u.sun.xyz);
    for (var e = 0; e < 4; e++) {
      let tb = mix(max(th, 0.0), top, f32(e * e + 2 * e + 1) / 16.0);
      let fb = W(a, b, tb, vol); var w = max(fb - fa, 0.0);
      if (ctop > ta) { w -= (1.0 - tr) * max(W(a, b, min(tb, ctop), vol) - fa, 0.0); }
      let mid = 0.5 * (ta + tb); let sy = sin(mid); let cy = cos(mid);
      let yy = max(sy, 0.0); let cs = saturate(sw * cy + u.sun.y * sy);
      let L = dot(u.sky, vec4f(1.0, 0.25 + 1.5 * yy, 0.3 + 2.0 * exp(-yy / 0.2), 0.15 + 3.0 * cs * cs * cs));
      sky += w * L; open += w; tot += w;
      o.bent += vec3f(d.x * cy, sy, d.y * cy) * w * L;
      fa = fb; ta = tb;
    }
  }
  let norm = select(2.0 / f32(D), 1.0 / f32(D), vol > 0.5);
  o.lean /= max(bo, 1e-6);
  o.e = vec2f(sky, bo) * norm; o.open = open * norm;
  return o;
}
fn W(a: f32, b: f32, th: f32, vol: f32) -> f32 {
  if (vol > 0.5) {
    // mean radiance over the whole sphere
    return 0.5 + 0.5 * sin(th);
  }
  return F(a, b, th);
}

@compute @workgroup_size(8, 8) fn bounce(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x); let j = i32(id.y); let l = i32(id.z); let k = idx(l, i, j);
  let g = geo[k]; let dd = dir[k];
  let n = vec3f(dd.x, sqrt(max(1.0 - dd.x * dd.x - dd.y * dd.y, 0.0)), dd.y);
  let p = toW(l, vec2f(f32(i) + 0.5, f32(j) + 0.5));
  let rot = fract(f32((i & 3) * 4 + ((j & 3) ^ (i & 3))) * 0.618034 + f32(pass_.x) * 0.381966);
  let r = gather(l, p, g.x + cell(l) * u.cfg3.z + 0.2, n, 0.0, rot);
  var bent = normalize(r.bent + vec3f(0.0, 1e-3, 0.0));
  var e = r.e;
  //                                                                         
  if (pass_.y == 2u && pass_.x > 0u) {
    let inc = max(e - prev[k].xy, vec2f(0.0));
    let q = clamp(g.y * (1.0 - saturate(r.open)), 0.0, 0.85);
    e += inc * q / (1.0 - q);
  }
  next[k] = vec4f(e, bent.x, bent.z);
  if (pass_.y > 0u) { aux[k] = vec4f(r.lean, r.open, aux[k].w); }
}

@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x); let j = i32(id.y); let l = i32(id.z); let k = idx(l, i, j);
  let h0 = geo[k].x; let c = cell(l);
  var acc = vec4f(0.0); var ax = vec4f(0.0); var ws = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let m = idx(l, i + x, j + y);
    let w = exp(-f32(x * x + y * y) * 0.5) * exp(-abs(geo[m].x - h0) / (c * 2.0)) * (0.05 + pow(saturate(1.0 - length(dir[m].xy - dir[k].xy)), 4.0)) * exp(-abs(geo[m].w - geo[k].w) * 2.0);
    acc += prev[m] * w; ax += aux[m] * w; ws += w;
  } }
  textureStore(outT, vec2i(i, j), l, acc / ws);
  // the key's shadow keeps its own edge
  var vs = aux[k].w * 2.0;
  vs += aux[idx(l, i - 1, j)].w + aux[idx(l, i + 1, j)].w + aux[idx(l, i, j - 1)].w + aux[idx(l, i, j + 1)].w;
  textureStore(outT, vec2i(i, j), l + 4, vec4f(ax.xyz / ws, vs / 6.0));
}

// Light arriving in the crowns, low and high in the canopy, and the side the bounced sun comes from.
@compute @workgroup_size(8, 8) fn crowns(@builtin(global_invocation_id) id: vec3u) {
  let q = (vec2f(id.xy) + 0.5) * u.crown2.z;
  let p = u.crown.xy + u.crown.zw * q.x + u.crown2.xy * q.y;
  let l = find(0, p); let k = at(l, p); let g = geo[k];
  let H = select(12.0, g.z, g.w > 0.05); let y = hAt(l, p);
  let rot = fract(f32(id.x * 7u + id.y * 13u) * 0.618034);
  fgExt = u.vale.z;
  let lo = gather(l, p, y + H * 0.25, vec3f(0.0, 1.0, 0.0), 1.0, rot);
  let hi = gather(l, p, y + H * 0.85, vec3f(0.0, 1.0, 0.0), 1.0, rot);
  // foliage around the point inside its own cell
  let sig = u.vale.z * min(g.w, 1.5);
  let reach = min(cell(l), H * 0.5);
  let tl = exp(-sig * (H * 0.75 * 0.5 + reach * 0.4)); let th_ = exp(-sig * (H * 0.15 * 0.5 + reach * 0.15));
  let inner = vec2f(u.vk3.y, dir[k].w) * u.cfg2.y;
  let o = (id.y * ${CN}u + id.x) * 2u;
  crown[o] = vec4f(lo.e * tl + inner * (1.0 - tl), hi.e * th_ + inner * (1.0 - th_));
  var lean = lo.lean * lo.e.y + hi.lean * hi.e.y; lean /= max(lo.e.y + hi.e.y, 1e-6);
  var s0 = 0.0; var s1 = 0.0;
  if (vW(p) > 0.0) { s0 = vShadow(l, p, y + H * 0.3, 1.0); s1 = vShadow(l, p, y + H * 0.95, 0.6); }
  crown[o + 1u] = vec4f(lean, s0, s1);
}

// The same light for every other surface, on a lattice around the stage that is finest near it.
@compute @workgroup_size(8, 8) fn shared_(@builtin(global_invocation_id) id: vec3u) {
  let q = (vec2f(id.xy) + 0.5) / ${SH_N}.0 * 2.0 - 1.0;
  let p = sign(q) * ${SH_K}.0 * (exp(abs(q) * ${Math.log(1 + 6000 / 120).toFixed(5)}) - 1.0);
  let l = find(0, p); let y = hAt(l, p);
  let rot = fract(f32(id.x * 7u + id.y * 13u) * 0.618034);
  let o = ${CN * CN * 2}u + id.y * ${SH_N}u + id.x;
  let r = gather(l, p, y + max(1.5, cell(l) * 0.3), vec3f(0.0, 1.0, 0.0), 1.0, rot);
  crown[o] = vec4f(r.e, 0.0, 0.0);
}
`;

export function skyWeights(w, sun) {
  const acc = [0, 0, 0, 0],
    A = 64,
    E = 64;
  let tot = 0;
  for (let i = 0; i < A; i++)
    for (let j = 0; j < E; j++) {
      const az = ((i + 0.5) / A) * 2 * Math.PI,
        y = (j + 0.5) / E,
        c = Math.sqrt(1 - y * y);
      const cs = Math.max(0, Math.cos(az) * c * sun[0] + y * sun[1] + Math.sin(az) * c * sun[2]);
      const B = [1, 0.25 + 1.5 * y, 0.3 + 2 * Math.exp(-y / 0.2), 0.15 + 3 * cs ** 3];
      for (let k = 0; k < 4; k++) acc[k] += B[k] * y;
      tot += y;
    }
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((v, k) => ((v / sum) * tot) / acc[k]);
}

const PACK = /* wgsl */ `
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read> kept: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec2u>;
fn h4(v: vec4f) -> vec2u { return vec2u(pack2x16float(v.xy), pack2x16float(v.zw)); }
@compute @workgroup_size(8, 8) fn pack(@builtin(global_invocation_id) id: vec3u) {
  let n = ${SH_N}; let i = i32(id.x); let j = i32(id.y); let k = j * n + i;
  var e = vec2f(0.0); var ws = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = select(0.5, 1.0, x == 0 && y == 0);
    e += src[${CN * CN * 2} + clamp(j + y, 0, n - 1) * n + clamp(i + x, 0, n - 1)].xy * c; ws += c;
  } }
  let q = kept[k];
  dst[j * 2 * n + i] = h4(vec4f(0.0, 0.0, q.xy));
  dst[j * 2 * n + n + i] = h4(vec4f(e / ws, q.zw));
}
`;

let pipes = null;
export function prepare(dev) {
  if (pipes && pipes.dev === dev) return pipes;
  const mod = shader(dev, CODE, 'fargiTrace');
  const lay = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, buffer: {} },
      ...['read-only-storage', 'read-only-storage', 'storage', 'read-only-storage', 'storage'].map((type, i) => ({
        binding: i + 1,
        visibility: 4,
        buffer: { type },
      })),
      { binding: 6, visibility: 4, storageTexture: { format: 'rgba16float', viewDimension: '2d-array' } },
      { binding: 7, visibility: 4, buffer: { type: 'storage' } },
      { binding: 8, visibility: 4, buffer: {} },
      { binding: 9, visibility: 4, buffer: { type: 'storage' } },
    ],
  });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [lay] });
  const all = Promise.all(
    ['direct', 'bounce', 'resolve', 'crowns', 'shared_'].map((entryPoint) =>
      dev.createComputePipelineAsync({ layout, compute: { module: mod, entryPoint } }),
    ),
  );
  all.catch(() => {});
  const pack = dev.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: shader(dev, PACK, 'fargiPack'), entryPoint: 'pack' },
  });
  pack.catch(() => {});
  return (pipes = { dev, lay, all, pack });
}

export async function trace(dev, px, out, o) {
  const N = o.N,
    M = N * N * 4;
  const bufs = [];
  const mk = (size, usage, data) => {
    const b = dev.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST, label: 'fargi' });
    if (data) dev.queue.writeBuffer(b, 0, data);
    bufs.push(b);
    return b;
  };
  const S = GPUBufferUsage.STORAGE;
  const U = new Float32Array(84);
  px.L.forEach((l, i) => U.set([l.ox, l.oz, l.ax, l.az, l.bx, l.bz, l.c, 0], i * 8));
  U.set([...o.sun, o.host], 32);
  U[7] = o.roll || 0;
  U.set([...o.key, o.keyGain], 36);
  U.set([...o.rkey, o.alpUnit], 40);
  U.set([N, o.slices, o.steps, o.growth], 44);
  U.set([o.ext, o.woodAlb, 0, o.turned ? 1 : 0], 48);
  const C = o.crown;
  U.set([C.ox, C.oz, C.ax, C.az], 52);
  U.set([C.bx, C.bz, C.c, 0, o.vfloor, o.vwood, o.vext, o.vcan], 64);
  U.set([...o.vkey, o.vreach, o.vcap, o.vgain, o.vgate, o.vcrown, o.vsoft, o.csky, 0, 0], 72);
  U.set(skyWeights(o.sky, o.sun), 56);
  U.set([o.incid, o.crownSun, o.lift, 0], 60);
  const ub = mk(336, GPUBufferUsage.UNIFORM, U);
  const geo = mk(px.geo.byteLength, S, px.geo),
    lit = mk(px.lit.byteLength, S, px.lit);
  if (o.direct) o.direct(geo, lit);
  const dir = mk(M * 16, S),
    A = mk(M * 16, S | GPUBufferUsage.COPY_SRC),
    B = mk(M * 16, S | GPUBufferUsage.COPY_SRC);
  const CB = CN * CN * 32,
    aux = mk(M * 16, S | GPUBufferUsage.COPY_SRC);
  const crown = mk(CB + SH_N * SH_N * 16, S | GPUBufferUsage.COPY_SRC);
  const P = prepare(dev),
    lay = P.lay;
  const [pd, pb, pr, pc, ps] = await P.all;
  const view = out.createView({ dimension: '2d-array', mipLevelCount: 1 });
  const group = (src, dst, i, last = 0) =>
    dev.createBindGroup({
      layout: lay,
      entries: [
        { buffer: ub },
        { buffer: geo },
        { buffer: lit },
        { buffer: dir },
        { buffer: src },
        { buffer: dst },
        view,
        { buffer: crown },
        { buffer: mk(16, GPUBufferUsage.UNIFORM, new Uint32Array([i, last, 0, 0])) },
        { buffer: aux },
      ].map((resource, binding) => ({ binding, resource })),
    });
  const enc = dev.createCommandEncoder(),
    cp = enc.beginComputePass();
  const run = (p, g, n, z) => {
    cp.setPipeline(p);
    cp.setBindGroup(0, g);
    cp.dispatchWorkgroups(n / 8, n / 8, z);
  };
  run(pd, group(A, B, 0), N, 4);
  let src = A,
    dst = B;
  for (let i = 0; i < o.bounces; i++) {
    run(pb, group(src, dst, i, i === o.bounces - 1 ? (o.tail ? 2 : 1) : 0), N, 4);
    [src, dst] = [dst, src];
  }
  const g = group(src, dst, 0);
  run(pr, g, N, 4);
  run(pc, g, CN, 1);
  run(ps, g, SH_N, 1);
  cp.end();
  if (o.dst) enc.copyBufferToBuffer(crown, 0, o.dst.buf, o.dst.off, CB);
  let gb = null,
    rb = null,
    sb = null;
  if (o.probe) {
    rb = mk(CB, GPUBufferUsage.MAP_READ);
    enc.copyBufferToBuffer(crown, 0, rb, 0, CB);
    gb = mk(M * 16, GPUBufferUsage.MAP_READ);
    enc.copyBufferToBuffer(src, 0, gb, 0, M * 16);
    sb = mk(SH_N * SH_N * 16, GPUBufferUsage.MAP_READ);
    enc.copyBufferToBuffer(crown, CB, sb, 0, SH_N * SH_N * 16);
  }
  if (o.atlas) {
    const pk = await P.pack,
      rows = mk(SH_N * SH_N * 16, S | GPUBufferUsage.COPY_SRC),
      kept = mk(o.atlas.kept.byteLength, S, o.atlas.kept);
    const c2 = enc.beginComputePass();
    c2.setPipeline(pk);
    c2.setBindGroup(
      0,
      dev.createBindGroup({
        layout: pk.getBindGroupLayout(0),
        entries: [crown, kept, rows].map((buffer, binding) => ({ binding, resource: { buffer } })),
      }),
    );
    c2.dispatchWorkgroups(SH_N / 8, SH_N / 8);
    c2.end();
    enc.copyBufferToTexture(
      { buffer: rows, bytesPerRow: SH_N * 16 },
      { texture: o.atlas.tex, origin: [0, 3 * SH_N, 0] },
      [SH_N * 2, SH_N],
    );
  }
  dev.queue.submit([enc.finish()]);
  const free = () => {
    for (const b of bufs) b.destroy();
  };
  const done = dev.queue.onSubmittedWorkDone().catch(() => {});
  if (!o.probe) {
    done.then(free);
    return { done };
  }
  const read = async (b) => {
    await b.mapAsync(GPUMapMode.READ);
    const v = new Float32Array(b.getMappedRange().slice(0));
    b.unmap();
    return v;
  };
  const [g_, cr, sh] = await Promise.all([read(gb), read(rb), read(sb)]);
  free();
  o.probe(g_, cr);
  return { sh, cr, done };
}
