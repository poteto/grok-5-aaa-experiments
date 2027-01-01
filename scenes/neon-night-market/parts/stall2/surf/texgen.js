import { MATS, MATDEF, rng } from '../geo.js';
const COMMON =
  'const TAU = 6.2831853;\nconst PI = 3.14159265;\nstruct U { layer: u32, size: f32, tile: f32, depth: f32, seed: u32, mode: u32, p0: f32, p1: f32 };\n@group(0) @binding(0) var<uniform> u: U;\n@group(0) @binding(1) var ink: texture_2d_array<f32>;\n@group(0) @binding(2) var smp: sampler;\n@group(0) @binding(3) var o0: texture_storage_2d<rgba16float, write>;\n@group(0) @binding(4) var o1: texture_storage_2d<rgba16float, write>;\n\nfn hu(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }\nfn h2u(c: vec2i, s: u32) -> u32 { return hu((bitcast<u32>(c.x) * 1597334677u) ^ hu(bitcast<u32>(c.y) * 3812015801u + s * 2654435761u)); }\nfn hf(c: vec2i, s: u32) -> f32 { return f32(h2u(c, s) >> 8u) / 16777216.0; }\nfn hv(c: vec2i, s: u32) -> vec4f {\n  let a = h2u(c, s); let b = hu(a ^ 0x9e3779b9u);\n  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;\n}\nfn wr(c: vec2i, n: vec2i) -> vec2i { return ((c % n) + n) % n; }\nfn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }\nfn ss(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }\n\nfn grad(c: vec2i, n: vec2i, s: u32) -> vec2f { let a = hf(wr(c, n), s) * TAU; return vec2f(cos(a), sin(a)); }\n//\nfn gn(p: vec2f, n: vec2i, s: u32) -> f32 {\n  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q);\n  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);\n  let a = dot(grad(i, n, s), f);\n  let b = dot(grad(i + vec2i(1, 0), n, s), f - vec2f(1, 0));\n  let c = dot(grad(i + vec2i(0, 1), n, s), f - vec2f(0, 1));\n  let d = dot(grad(i + vec2i(1, 1), n, s), f - vec2f(1, 1));\n  return 1.6 * mix(mix(a, b, w.x), mix(c, d, w.x), w.y);\n}\nfn g1(p: vec2f, n: i32, s: u32) -> f32 { return gn(p, vec2i(n), s); }\nfn fbm2(p: vec2f, n: vec2i, oct: i32, s: u32) -> f32 {\n  var a = 0.5; var t = 0.0; var m = n; var nn = 0.0;\n  for (var i = 0; i < 7; i++) { if (i >= oct) { break; } t += a * gn(p + f32(i) * 0.137, m, s + u32(i) * 17u); nn += a * a; a *= 0.5; m *= 2; }\n  return t / sqrt(nn);\n}\nfn fbm(p: vec2f, n: i32, oct: i32, s: u32) -> f32 { return fbm2(p, vec2i(n), oct, s); }\n//\nfn uni(x: f32) -> f32 { return 1.0 / (1.0 + exp(-x * 4.2)); }\nfn ridge(p: vec2f, n: vec2i, oct: i32, s: u32) -> f32 {\n  var a = 0.5; var t = 0.0; var m = n; var nn = 0.0;\n  for (var i = 0; i < 6; i++) { if (i >= oct) { break; } let r = 1.0 - abs(gn(p, m, s + u32(i) * 31u)); t += a * r * r; nn += a; a *= 0.5; m *= 2; }\n  return t / nn;\n}\n//\nfn wn(p: vec2f, s: u32) -> f32 { return hf(vec2i(floor(p * u.size)), s); }\n\nstruct Cell { d1: f32, d2: f32, id: vec4f, o: vec2f, e: f32, c: vec2i };\n//\nfn vor(p: vec2f, n: vec2i, j: f32, s: u32) -> Cell {\n  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q);\n  var r: Cell; r.d1 = 9.0; r.d2 = 9.0;\n  var best = vec2i(0); var bo = vec2f(0);\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let h = hv(wr(i + c, n), s);\n    let o = vec2f(c) + 0.5 + (h.xy - 0.5) * j - f; let d = dot(o, o);\n    if (d < r.d1) { r.d2 = r.d1; r.d1 = d; best = c; bo = o; r.id = h; } else if (d < r.d2) { r.d2 = d; }\n  } }\n  r.d1 = sqrt(r.d1); r.d2 = sqrt(r.d2); r.o = bo; r.c = wr(i + best, n);\n  r.e = (r.d2 - r.d1) * 0.5;\n  return r;\n}\n//\nfn vorE(p: vec2f, n: vec2i, j: f32, s: u32) -> Cell {\n  var r = vor(p, n, j, s);\n  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q);\n  var e = 9.0;\n  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {\n    let c = vec2i(x, y); let h = hv(wr(i + c, n), s);\n    let o = vec2f(c) + 0.5 + (h.xy - 0.5) * j - f; let dd = o - r.o;\n    if (dot(dd, dd) > 1e-5) { e = min(e, dot(0.5 * (o + r.o), normalize(dd))); }\n  } }\n  r.e = e; return r;\n}\n//\nfn blobs(p: vec2f, n: vec2i, rmin: f32, rmax: f32, prob: f32, s: u32) -> vec4f {\n  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q);\n  var r = vec4f(0);\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let h = hv(wr(i + c, n), s);\n    let k = fract(h.w * 7.31 + h.z * 3.17);\n    if (k > prob) { continue; }\n    let o = vec2f(c) + 0.15 + h.xy * 0.7 - f;\n    let rad = mix(rmin, rmax, h.z * h.z);\n    let d = length(o) / rad;\n    if (d < 1.0) { let v = sqrt(1.0 - d * d); if (v > r.x) { r = vec4f(v, h.w, o / rad); } }\n  } }\n  return r;\n}\nfn I(l: i32, p: vec2f) -> vec4f { return textureSampleLevel(ink, smp, p, l, 0.0); }\nfn rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }\n\nstruct O { c: vec3f, h: f32, r: f32, cav: f32, t: vec2f };\nfn mk(c: vec3f, h: f32, r: f32) -> O { return O(c, h, r, 1.0, vec2f(0)); }\nfn g(v: f32) -> vec3f { return vec3f(v); }\n\n//\nfn weave(p: vec2f, n: vec2i, gap: f32, s: u32, tw: i32) -> vec4f {\n  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q);\n  let w = wr(i, n);\n  let over = ((w.x + w.y) % tw) < max(1, tw / 2);\n  let ax = (f.x - 0.5) * 2.0; let ay = (f.y - 0.5) * 2.0;\n  let idv = hf(vec2i(w.x, 0), s); let idh = hf(vec2i(w.y, 1), s);\n  let wv = 1.0 - gap * (0.6 + 0.8 * idv); let wh = 1.0 - gap * (0.6 + 0.8 * idh);\n  let pv = sqrt(sat(1.0 - (ax / wv) * (ax / wv))); let ph = sqrt(sat(1.0 - (ay / wh) * (ay / wh)));\n  let lv = sin(f.y * PI); let lh = sin(f.x * PI);\n  let hv_ = pv * (select(0.25, 0.55, over) + select(-0.2, 0.45, over) * lv + 0.2);\n  let hh_ = ph * (select(0.55, 0.25, over) + select(0.45, -0.2, over) * lh + 0.2);\n  if (hv_ > hh_) { return vec4f(hv_, 1.0, idv, ax / wv); }\n  return vec4f(hh_, 0.0, idh, ay / wh);\n}\n\nfn sq(x: f32) -> f32 { return x * x; }\nfn warp(p: vec2f, n: i32, a: f32, s: u32) -> vec2f { return p + a * vec2f(fbm(p, n, 3, s), fbm(p, n, 3, s + 101u)); }\n//\nfn fbmg(p: vec2f, n: vec2i, oct: i32, gain: f32, s: u32) -> f32 {\n  var a = 0.5; var t = 0.0; var m = n; var nn = 0.0;\n  for (var i = 0; i < 7; i++) { if (i >= oct) { break; } t += a * gn(p + f32(i) * 0.137, m, s + u32(i) * 17u); nn += a * a; a *= gain; m *= 2; }\n  return t / sqrt(nn);\n}\nfn vn(p: vec2f, n: vec2i, s: u32) -> f32 {\n  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q); let w = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hf(wr(i, n), s), hf(wr(i + vec2i(1, 0), n), s), w.x), mix(hf(wr(i + vec2i(0, 1), n), s), hf(wr(i + vec2i(1, 1), n), s), w.x), w.y);\n}\n//\nfn crinkle(uv: vec2f, p: vec2i, s: u32) -> vec3f {\n  let q = uv * vec2f(p); let i = vec2i(floor(q)); let f = fract(q);\n  var acc = vec3f(0); var ws = 0.0; var d1 = 9.0;\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let r = hv(wr(i + c, p), s); let d = f - (vec2f(c) + 0.1 + r.xy * 0.8); d1 = min(d1, length(d)); } }\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let r = hv(wr(i + c, p), s); let d = f - (vec2f(c) + 0.1 + r.xy * 0.8);\n    let w = exp(-(length(d) - d1) * 9.0);\n    acc += vec3f((r.zw - 0.5) * 2.0, fract(r.z * 7.13 + r.w * 3.7)) * w; ws += w; } }\n  return acc / ws;\n}\n//\nfn creases(uv: vec2f, n: i32, dens: f32, ang: f32, spread: f32, len: f32, w: f32, s: u32) -> f32 {\n  let p = vec2i(n); let q = uv * f32(n); let i = vec2i(floor(q)); let f = fract(q);\n  var acc = 0.0;\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let r = hv(wr(i + c, p), s);\n    if (r.w > dens) { continue; }\n    let r2 = hv(wr(i + c, p), s + 57u);\n    let d = rot(-(ang + (r.z - 0.5) * 2.0 * spread)) * (f - (vec2f(c) + 0.25 + r.xy * 0.5));\n    let hl = min(len * (0.4 + 0.6 * r2.x) * 0.5, 1.15);\n    let t = d.x / hl; if (abs(t) >= 1.0) { continue; }\n    let env = 1.0 - t * t;\n    let off = d.y + (r2.y - 0.5) * 0.12 * t * t;\n    let ww = w * (0.5 + r2.z) * (0.4 + 0.6 * env);\n    let lim = min(ww * 2.5, 0.95);\n    let prof = exp(-abs(off) / ww * 2.5) * (1.0 - ss(lim * 0.4, lim, abs(off)));\n    acc += prof * env * select(-1.0, 1.0, r2.w > 0.4) * (0.4 + 0.6 * fract(r2.w * 9.1));\n  } }\n  return acc;\n}\n//\nfn folds(uv: vec2f, n: i32, dens: f32, ang: f32, spread: f32, w: f32, s: u32) -> f32 {\n  let p = vec2i(n); let q = uv * f32(n); let i = vec2i(floor(q)); let f = fract(q);\n  var acc = 0.0;\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let r = hv(wr(i + c, p), s);\n    if (r.w > dens) { continue; }\n    let r2 = hv(wr(i + c, p), s + 57u);\n    let d = rot(-(ang + (r.z - 0.5) * 2.0 * spread)) * (f - (vec2f(c) + 0.3 + r.xy * 0.4));\n    let hl = 0.7 + 0.55 * r2.x;\n    let t = d.x / hl; if (abs(t) >= 1.0) { continue; }\n    let env = sq(1.0 - t * t);\n    let off = d.y + (r2.y - 0.5) * 0.25 * (t * t - 0.3);\n    let e = off / min(w * (0.6 + 0.8 * r2.z), 0.4);\n    let prof = (exp(-e * e * 1.6) - 0.35 * exp(-sq(e - 1.3) * 1.4)) * (1.0 - ss(0.8, 1.2, abs(off)));\n    acc += prof * env * select(-0.8, 1.0, r2.w > 0.45) * (0.4 + 0.6 * fract(r2.w * 9.1));\n  } }\n  return acc;\n}\n//\nfn lanes(uv: vec2f, nl: i32, nseg: i32, dens: f32, w: f32, s: u32) -> f32 {\n  let y = uv.y * f32(nl); let li = i32(floor(y)); let lw = wr(vec2i(li, 0), vec2i(nl, 1)).x;\n  let x = uv.x * f32(nseg) + hf(vec2i(lw, 7), s) * 8.0; let si = i32(floor(x));\n  let r = hv(wr(vec2i(si, lw), vec2i(nseg, nl)), s);\n  if (r.x > dens) { return 0.0; }\n  let fx = fract(x); let l0 = r.y * 0.4; let l1 = l0 + 0.2 + r.z * 0.4;\n  let t = (fx - l0) / (l1 - l0); if (t <= 0.0 || t >= 1.0) { return 0.0; }\n  let c = 0.3 + 0.4 * r.w;\n  return (1.0 - ss(w * 0.4, w, abs(fract(y) - c))) * sqrt(sin(t * PI)) * (0.5 + 0.5 * fract(r.w * 7.7));\n}\n//\nfn flake(p: vec2f, n: i32, s: u32) -> vec3f { let c = vor(p, vec2i(n), 1.0, s); return vec3f(sat(c.e * 3.0), c.id.z, c.id.w); }\n//\nfn chips(p: vec2f, n: i32, prob: f32, s: u32) -> vec2f {\n  let q = p * f32(n); let i = vec2i(floor(q)); let f = q - floor(q);\n  var r = vec2f(0);\n  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {\n    let c = vec2i(x, y); let h = hv(wr(i + c, vec2i(n)), s);\n    if (h.w > prob) { continue; }\n    let o = f - (vec2f(c) + 0.2 + h.xy * 0.6);\n    let rad = 0.12 + 0.5 * h.z * h.z;\n    let a = h.x * 6.28; let d = rot(a) * o * vec2f(1.0, 1.0 + h.y);\n    let e = max(length(d), (abs(d.x) + abs(d.y)) * 0.85) / rad;\n    let rank = 0.35 + 0.65 * fract(h.w * 13.7);\n    r.x = max(r.x, rank * sat(1.2 - e));\n    r.y = max(r.y, sat(1.0 - e / 2.2) * rank);\n  } }\n  return r;\n}\n';
const INK =
  'struct Inst { a: vec4f, b: vec4f, c: vec4f, m: vec4f };\n//\n@group(0) @binding(0) var<storage, read> inst: array<Inst>;\nstruct V { @builtin(position) pos: vec4f, @location(0) l: vec2f, @location(1) @interpolate(flat) k: u32, @location(2) w: vec2f };\n\nfn hu(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }\nfn h1(x: f32, s: f32) -> f32 { return f32(hu(bitcast<u32>(i32(x)) ^ hu(u32(s * 65536.0))) >> 8u) / 16777216.0; }\nfn n1(x: f32, s: f32) -> f32 { let i = floor(x); let f = x - i; let w = f * f * (3.0 - 2.0 * f); return mix(h1(i, s), h1(i + 1.0, s), w); }\nfn n2(p: vec2f, s: f32) -> f32 {\n  let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f);\n  let o = i.x + i.y * 157.0;\n  return mix(mix(h1(o, s), h1(o + 1.0, s), w.x), mix(h1(o + 157.0, s), h1(o + 158.0, s), w.x), w.y);\n}\nfn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }\n\n@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {\n  let k = ii / 4u; let q = ii % 4u; let I = inst[k];\n  let p0 = I.a.xy; let p1 = I.a.zw; let d = p1 - p0; let L = max(length(d), 1e-6);\n  let t = select(vec2f(1, 0), d / L, L > 2e-6); let n = vec2f(-t.y, t.x);\n  let kind = i32(I.b.z);\n  var ext = I.b.x * 1.3 + 0.002;\n  var along = ext;\n  if (kind == 0 || kind == 3 || kind == 5 || kind == 6 || kind == 9) { ext += abs(I.c.x) + I.b.x; along = 0.002 + I.b.x; }\n  if (kind == 7) { ext = I.b.x * 1.6; along = ext; }\n  if (kind == 10 || kind == 11) { ext = I.b.x + I.c.x + 0.003; along = ext; }\n  let cx = array<vec2f, 6>(vec2f(0, -1), vec2f(1, -1), vec2f(1, 1), vec2f(0, -1), vec2f(1, 1), vec2f(0, 1));\n  var cc = cx; let c = cc[vi];\n  let lx = mix(-along, L + along, c.x); let ly = c.y * ext;\n  let ctr = (p0 + p1) * 0.5;\n  var off = vec2f(0);\n  if ((q & 1u) != 0u) { off.x = select(1.0, -1.0, ctr.x > 0.5); }\n  if ((q & 2u) != 0u) { off.y = select(1.0, -1.0, ctr.y > 0.5); }\n  let w = p0 + t * lx + n * ly;\n  let wp = w + off;\n  var o: V; o.pos = vec4f(wp.x * 2.0 - 1.0, 1.0 - wp.y * 2.0, 0.0, 1.0); o.l = vec2f(lx, ly); o.k = k; o.w = w;\n  return o;\n}\n\n//\nfn shape(I: Inst, l: vec2f, w: vec2f) -> vec2f {\n  let L = max(length(I.a.zw - I.a.xy), 1e-6);\n  let hw = I.b.x; let kind = i32(I.b.z); let s = I.b.w;\n  let t = clamp(l.x / L, 0.0, 1.0);\n  let px = 1.0 / 1024.0;\n  switch kind {\n    case 0: { //\n      let y = l.y - I.c.x * sin(t * 3.14159);\n      let tp = pow(max(sin(t * 3.14159), 0.0), I.c.z + 0.3);\n      let wd = hw * (0.35 + 0.65 * tp) * (0.7 + 0.6 * n1(l.x * 60.0, s));\n      let ww = max(wd, px * 0.6);\n      var v = (1.0 - ss(ww * 0.3, ww + px * 0.5, abs(y))) * min(1.0, wd / ww + 0.3) * tp;\n      v *= mix(1.0, ss(0.25, 0.6, n1(l.x * 40.0 + 3.0, s + 0.1)), I.c.y);\n      return vec2f(v, v);\n    }\n    case 1: { //\n      let q = vec2f(l.x - clamp(l.x, 0.0, L), l.y) / hw;\n      let a = atan2(q.y, q.x);\n      let dir = vec2f(cos(a), sin(a));\n      let irr = (n2(dir * 1.7 + 5.0, s) - 0.5) * 1.2 + (n2(dir * 4.3 + 9.0, s) - 0.5) * 0.6;\n      let r = length(q) / (1.0 + I.c.x * irr * 0.5);\n      let e = max(I.c.y, px / hw);\n      let v = 1.0 - ss(1.0 - e, 1.0, r);\n      return vec2f(v, sqrt(max(0.0, 1.0 - r * r)));\n    }\n    case 2: { //\n      let q = vec2f(l.x - clamp(l.x, 0.0, L), l.y) / hw;\n      let a = atan2(q.y, q.x); let dir = vec2f(cos(a), sin(a));\n      let irr = (n2(dir * 1.5 + 5.0, s) - 0.5) + (n2(dir * 5.0 + 9.0, s) - 0.5) * 0.4;\n      let r = length(q) / (1.0 + I.c.x * irr * 0.5);\n      let rw = max(I.c.z, px / hw);\n      let rim = ss(1.0 - rw * 2.5, 1.0 - rw * 0.6, r) * (1.0 - ss(1.0 - rw * 0.4, 1.0 + rw * 0.2, r));\n      let side = 0.45 + 0.55 * n2(dir * 1.2 + 2.0, s + 0.3);\n      let fill = (1.0 - ss(0.9, 1.0, r)) * I.c.y * (0.6 + 0.8 * n2(q * 3.0, s));\n      let v = max(rim * side, fill);\n      return vec2f(v, v);\n    }\n    case 3: { //\n      let y = l.y - I.c.x * (n1(t * 5.0, s) - 0.5) * 2.0 * ss(0.0, 0.3, t) - I.c.x * 0.3 * (n1(t * 17.0, s + 0.2) - 0.5);\n      let bulb = exp(-((t - 0.97) * L / (hw * 2.5)) * ((t - 0.97) * L / (hw * 2.5))) * I.c.z;\n      let wd = hw * (1.0 - 0.45 * t * I.c.y) * (0.8 + 0.4 * n1(l.x * 50.0, s)) * (1.0 + bulb * 0.6);\n      let ends = ss(-hw, hw * 4.0, l.x) * (1.0 - ss(L - hw, L + hw * 0.5, l.x));\n      let r = abs(y) / max(wd, px * 0.7);\n      let v = (1.0 - ss(0.1, 1.1, r)) * ends;\n      let fade = mix(1.0, pow(1.0 - t, 1.3), I.c.y);\n      return vec2f(v * max(fade, bulb * 0.8), v * (1.0 - r * 0.5 * min(r, 1.0)));\n    }\n    case 4: { //\n      let q = vec2f(l.x - clamp(l.x, 0.0, L), l.y) / hw;\n      let nz = n2(q * 2.5 + 7.0, s) * 0.6 + n2(q * 7.0, s) * 0.4;\n      let r = length(q) + (nz - 0.5) * I.c.x;\n      let v = 1.0 - ss(I.c.y, 1.0, r);\n      return vec2f(v, v);\n    }\n    case 5: { //\n      let y = l.y - I.c.x * sin(t * 3.14159);\n      let r = y / hw;\n      let env = (1.0 - ss(0.3, 1.0, abs(r))) * pow(max(sin(t * 3.14159), 0.0), 0.7);\n      let st = n1(y * I.c.y, s) * 0.65 + n1(y * I.c.y * 2.7, s + 0.5) * 0.35;\n      let ln = n2(vec2f(t * 4.0, y * I.c.y * 0.5), s);\n      let v = env * ss(0.3, 0.75, st * 0.7 + ln * 0.45) ;\n      return vec2f(v, env);\n    }\n    case 6: { //\n      let y = l.y - I.c.x * sin(t * 3.14159);\n      let dx = l.x - clamp(l.x, 0.0, L);\n      let tp = mix(I.c.y, I.c.z, t);\n      let r = length(vec2f(dx, y)) / (hw * max(tp, 0.05));\n      let v = pow(max(0.0, 1.0 - r), I.c.w + 1.0) * tp;\n      return vec2f(v, v);\n    }\n    case 9: { //\n      let y = l.y - I.c.x * ((n1(t * 4.0, s) - 0.5) * 2.0 + (n1(t * 13.0, s + 0.2) - 0.5) * 0.5) * ss(0.0, 0.2, t);\n      let bead = n1(l.x * 90.0, s + 0.4);\n      let wd = max(hw * (0.55 + 0.9 * bead) * (1.0 - 0.5 * t), px * 0.6);\n      let r = abs(y) / wd;\n      let ends = ss(0.0, hw * 2.0, l.x) * (1.0 - ss(L - hw * 3.0, L, l.x));\n      let body = 1.0 - ss(0.4, 1.15, r);\n      let rim = ss(0.3, 0.85, r) * body;\n      let br = mix(1.0, ss(0.2, 0.55, n1(l.x * 25.0, s + 0.7)), I.c.y);\n      let v = (body * 0.55 + rim * 0.3) * ends * br * (1.0 - 0.6 * t);\n      return vec2f(v, body * ends * br);\n    }\n    case 10: { //\n      let q = l; let r = length(q);\n      var a = atan2(q.y, q.x) - I.c.y; a = a - 6.2831853 * floor(a / 6.2831853);\n      if (a > I.c.z) { return vec2f(0); }\n      let t = a / I.c.z; let arc = a * hw;\n      let y = r - hw - (n1(arc * 12.0, s) - 0.5) * 0.004;\n      if (I.c.w <= 0.0) {\n        let tp = pow(max(sin(t * 3.14159), 0.0), 0.6);\n        let ww = max(I.c.x, px * 0.6);\n        let v = (1.0 - ss(ww * 0.3, ww + px * 0.6, abs(y))) * tp * (0.5 + 0.5 * n1(arc * 30.0, s + 0.3));\n        return vec2f(v, v);\n      }\n      let rr = y / I.c.x;\n      let ends = ss(0.0, 0.25, t) * (1.0 - ss(0.6, 1.0, t + (n1(y * 80.0, s + 0.1) - 0.5) * 0.25));\n      let env = (1.0 - ss(0.55, 1.0, abs(rr) + (n1(arc * 20.0, s + 0.2) - 0.5) * 0.3)) * ends;\n      let st = n1(y * I.c.w, s) * 0.55 + n1(y * I.c.w * 2.9, s + 0.5) * 0.3 + n1(y * I.c.w * 0.3, s + 0.7) * 0.35;\n      let ln = n2(vec2f(arc * 9.0, y * I.c.w * 0.4), s);\n      let v = env * clamp(0.35 + 1.1 * (st - 0.4) + 0.4 * (ln - 0.5), 0.0, 1.0);\n      //\n      let rim = ss(0.7, 0.95, abs(rr)) * (1.0 - ss(0.95, 1.15, abs(rr))) * ends * (0.4 + 0.6 * n1(arc * 25.0, s + 0.9));\n      return vec2f(v, rim);\n    }\n    case 11: { //\n      let q = l / hw;\n      let a = atan2(q.y, q.x); let dir = vec2f(cos(a), sin(a));\n      let irr = (n2(dir * 1.3 + 5.0, s) - 0.5) * 1.3 + (n2(dir * 3.1 + 9.0, s) - 0.5) * 0.6 + (n2(q * 6.0 + 3.0, s) - 0.5) * 0.25;\n      let r = length(q) / (0.8 + I.c.y * irr * 0.45);\n      let rw = max(I.c.x, px * 1.5 / hw);\n      let inside = 1.0 - ss(1.0 - rw * 0.3, 1.0 + rw * 0.3, r);\n      let rim = ss(1.0 - rw * 3.0, 1.0 - rw * 0.3, r) * inside * (0.55 + 0.45 * n2(dir * 1.5 + 2.0, s + 0.3));\n      let r2 = r / 0.62 + (n2(q * 2.0 + 11.0, s) - 0.5) * 0.3;\n      let rim2 = ss(1.0 - rw * 3.0, 1.0 - rw * 0.5, r2) * (1.0 - ss(0.98, 1.05, r2)) * 0.45 * step(0.5, fract(s * 7.3));\n      let fill = inside * I.c.z * (0.55 + 0.7 * n2(q * 2.5 + 4.0, s + 0.6)) * (0.7 + 0.4 * r);\n      return vec2f(max(rim, rim2), fill);\n    }\n    default: { return vec2f(0); }\n  }\n}\n\n@fragment fn fs(v: V) -> @location(0) vec4f {\n  let I = inst[v.k];\n  let sh = shape(I, v.l, v.w);\n  //\n  var o = vec4f(0);\n  for (var i = 0; i < 4; i++) {\n    let m = I.m[i];\n    if (m > 1.0) { o[i] = sh.x * (m - 1.0); }\n    else if (m > 0.0) { o[i] = sh.x * I.b.y * m; }\n    else if (m < -1.5) { o[i] = sh.y * (-m - 2.0); }\n    else if (m < -1.2) { o[i] = select(0.0, I.b.y, max(sh.x, sh.y) > 0.12); }\n    else if (m < 0.0) { o[i] = select(0.0, I.b.y * (0.55 + 0.45 * sh.x), sh.x > 0.25) * (-m); }\n  }\n  return o;\n}\n\nstruct F { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };\n//\n@fragment fn fsolid(v: V) -> F {\n  let I = inst[v.k];\n  let L = length(I.a.zw - I.a.xy); let hw = I.b.x; let s = I.b.w; let kind = i32(I.b.z);\n  var h = 0.0; var e = 0.0;\n  let ctr = vec2f(L * 0.5, 0.0);\n  if (kind == 7) {\n    let q = (v.l - ctr) / vec2f(hw + L * 0.5, hw);\n    //\n    var d = -9.0;\n    let ns = 5 + i32(s * 97.0) % 3;\n    for (var i = 0; i < 7; i++) {\n      if (i >= ns) { break; }\n      let a = (f32(i) + 0.6 * h1(f32(i), s)) / f32(ns) * 6.28318;\n      let rr = 0.62 + 0.3 * h1(f32(i) + 20.0, s);\n      d = max(d, dot(q, vec2f(cos(a), sin(a))) - rr);\n    }\n    let dc = length(q) - 0.95;\n    d = mix(dc, d, I.c.y);\n    d += (n2(q * 4.0 + 3.0, s) - 0.5) * 0.12;\n    if (d > 0.0) { discard; }\n    e = clamp(-d / 0.8, 0.0, 1.0);\n    let dome = sqrt(clamp(e * (1.0 + I.c.z * 3.0), 0.0, 1.0));\n    let tilt = (h1(40.0, s) - 0.5) * q.x * 0.3 + (h1(41.0, s) - 0.5) * q.y * 0.3;\n    h = I.c.w * (0.55 + 0.45 * dome + tilt * (1.0 - I.c.z * 0.5)) * (0.4 + 0.6 * ss(0.0, 0.25, e));\n  } else {\n    let q = (v.l - ctr) / vec2f(hw + L * 0.5, hw);\n    let bend = I.c.y * (q.x * q.x - 0.4);\n    let r = length(vec2f(q.x, (q.y - bend) * (1.0 + I.c.z * q.x)));\n    if (r > 1.0) { discard; }\n    e = 1.0 - r;\n    h = I.c.w + sqrt(1.0 - r * r) * 0.35;\n  }\n  var o: F; o.c = vec4f(h, I.b.y, I.m.x, e); o.z = clamp(1.0 - h * 0.7, 0.0, 1.0);\n  return o;\n}\n';
const POST =
  'struct U { layer: u32, size: f32, tile: f32, depth: f32, seed: u32, mode: u32, p0: f32, p1: f32 };\n@group(0) @binding(0) var<uniform> u: U;\n@group(0) @binding(1) var t0: texture_2d<f32>;\n@group(0) @binding(2) var t1: texture_2d<f32>;\n@group(0) @binding(3) var oa: texture_storage_2d_array<rgba8unorm, write>;\n@group(0) @binding(4) var ob: texture_storage_2d_array<rgba8unorm, write>;\n@group(0) @binding(5) var<storage, read_write> hist: array<atomic<u32>>;\n@group(0) @binding(6) var<storage, read_write> lut: array<f32>;\n\nconst NB = 1024u;\nfn ld0(c: vec2i) -> vec4f { let n = i32(u.size); return textureLoad(t0, ((c % n) + n) % n, 0); }\nfn ld1(c: vec2i) -> vec4f { let n = i32(u.size); return textureLoad(t1, ((c % n) + n) % n, 0); }\nfn srgb(c: vec3f) -> vec3f { let x = clamp(c, vec3f(0), vec3f(1)); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }\nfn bin(v: f32) -> u32 { return u32(clamp((v + 4.0) / 8.0, 0.0, 0.99999) * f32(NB)); }\nfn eq(v: f32, ch: u32) -> f32 {\n  let x = clamp((v + 4.0) / 8.0, 0.0, 0.99999) * f32(NB); let b = u32(x); let f = x - f32(b);\n  return mix(lut[ch * (NB + 1u) + b], lut[ch * (NB + 1u) + b + 1u], f);\n}\n\n@compute @workgroup_size(8, 8) fn histo(@builtin(global_invocation_id) id: vec3u) {\n  let v = textureLoad(t0, vec2i(id.xy), 0);\n  for (var c = 0u; c < 4u; c++) { if ((u.mode & (1u << c)) != 0u) { atomicAdd(&hist[c * NB + bin(v[c])], 1u); } }\n  if (u.p1 > 0.0) { //\n    for (var c = 0u; c < 3u; c++) { atomicAdd(&hist[4u * NB + c], u32(clamp(v[c], 0.0, 3.0) * 512.0)); }\n  }\n}\n@compute @workgroup_size(4) fn cdf(@builtin(global_invocation_id) id: vec3u) {\n  let c = id.x; var acc = 0.0; let tot = u.size * u.size;\n  for (var b = 0u; b < NB; b++) { lut[c * (NB + 1u) + b] = acc / tot; acc += f32(atomicLoad(&hist[c * NB + b])); atomicStore(&hist[c * NB + b], 0u); }\n  lut[c * (NB + 1u) + NB] = 1.0;\n  if (c < 3u) { lut[4u * (NB + 1u) + c] = f32(atomicLoad(&hist[4u * NB + c])) / 512.0 / tot; atomicStore(&hist[4u * NB + c], 0u); }\n}\n\nfn nrmAt(c: vec2i, ch: i32, k: f32) -> vec2f {\n  let l = ld0(c + vec2i(-1, 0))[ch]; let r = ld0(c + vec2i(1, 0))[ch];\n  let d = ld0(c + vec2i(0, -1))[ch]; let t = ld0(c + vec2i(0, 1))[ch];\n  return vec2f(l - r, d - t) * 0.5 * k;\n}\n\n//\n@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) id: vec3u) {\n  let c = vec2i(id.xy); let a = ld0(c); let b = ld1(c);\n  let mmPerTexel = u.tile * 1000.0 / u.size;\n  let s = nrmAt(c, 3, 1.0 / mmPerTexel) + b.zw;\n  let n = normalize(vec3f(s, 1.0));\n  var col = a.rgb;\n  if (u.p1 > 0.0) {\n    let mean = vec3f(lut[4u * (NB + 1u)], lut[4u * (NB + 1u) + 1u], lut[4u * (NB + 1u) + 2u]);\n    col = col / max(mean, vec3f(0.05)) * 0.5;\n  }\n  var cav = b.y;\n  if (u.p0 > 0.0) {\n    var occ = 0.0;\n    for (var i = 0; i < 8; i++) {\n      let an = f32(i) * 0.785398 + 0.39; let d = vec2f(cos(an), sin(an));\n      var hz = 0.0;\n      for (var j = 1; j <= 4; j++) { let rr = f32(j * j) * 1.5 * u.size / 1024.0 + 1.0; let dh = ld0(c + vec2i(round(d * rr))).a - a.a; hz = max(hz, dh / (rr * mmPerTexel)); }\n      occ += hz / sqrt(1.0 + hz * hz);\n    }\n    cav = min(cav, 1.0) * (1.0 - clamp(occ / 8.0 * u.p0, 0.0, 0.9)) ;\n    cav = mix(b.y, min(b.y, cav + 0.0), 1.0);\n  }\n  let h = clamp(a.a / u.depth + 0.5, 0.0, 1.0);\n  textureStore(oa, c, u.layer, vec4f(srgb(col), h));\n  textureStore(ob, c, u.layer, vec4f(n.xy * 0.5 + 0.5, clamp(b.x, 0.03, 1.0), clamp(cav, 0.0, 1.0)));\n}\n\nfn eqv(c: vec2i) -> vec4f { var v = ld0(c); for (var i = 0u; i < 4u; i++) { if ((u.mode & (1u << i)) != 0u) { v[i] = eq(v[i], i); } } return v; }\n@compute @workgroup_size(8, 8) fn resolveM(@builtin(global_invocation_id) id: vec3u) {\n  let c = vec2i(id.xy); var v = eqv(c);\n  if (u.p0 > 0.0) {\n    let k = u.p0 * u.size / 1024.0;\n    let s = vec2f(eqv(c + vec2i(-1, 0)).z - eqv(c + vec2i(1, 0)).z, eqv(c + vec2i(0, -1)).z - eqv(c + vec2i(0, 1)).z) * 0.5 * k;\n    v = vec4f(normalize(vec3f(s, 1.0)).xy * 0.5 + 0.5, v.z, v.w);\n  }\n  v = clamp(v, vec4f(0), vec4f(1));\n  if (u.p1 < 0.0) { v = vec4f(srgb(v.rgb), v.a); }\n  textureStore(oa, c, u.layer, v);\n}\n';
const MIP =
  '@group(0) @binding(0) var src: texture_2d_array<f32>;\n@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;\nfn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }\nfn srgb(c: vec3f) -> vec3f { let x = clamp(c, vec3f(0), vec3f(1)); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }\n@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) id: vec3u) {\n  let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; }\n  let c = vec2i(id.xy) * 2;\n  var s = array<vec4f, 4>(textureLoad(src, c, id.z, 0), textureLoad(src, c + vec2i(1, 0), id.z, 0), textureLoad(src, c + vec2i(0, 1), id.z, 0), textureLoad(src, c + vec2i(1, 1), id.z, 0));\n  var o = (s[0] + s[1] + s[2] + s[3]) * 0.25;\n  if (MODE == 0) { o = vec4f(srgb((lin(s[0].rgb) + lin(s[1].rgb) + lin(s[2].rgb) + lin(s[3].rgb)) * 0.25), o.a); }\n  if (MODE == 1) {\n    var n = vec3f(0); var a2 = 0.0;\n    for (var i = 0; i < 4; i++) { let xy = s[i].xy * 2.0 - 1.0; n += vec3f(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))); let r = s[i].z; a2 += r * r * r * r; }\n    n *= 0.25; a2 *= 0.25; let l = clamp(length(n), 0.05, 1.0);\n    a2 = min(1.0, a2 + min(0.5 * (1.0 - l) / l, 0.2));\n    o = vec4f(normalize(n).xy * 0.5 + 0.5, sqrt(sqrt(a2)), o.a);\n  }\n  textureStore(dst, vec2i(id.xy), id.z, o);\n}\n';
const M = {
  plain: {
    depth: 1,
    body: '\n  let a = fbm(p, 4, 4, 1u); let b = fbm(p, 32, 3, 2u);\n  return mk(g(1.0 + 0.04 * a + 0.02 * b), 0.1 * b, 0.6 + 0.05 * a + 0.03 * b);',
    cav: 1,
  },
  steel: {
    depth: 1,
    body: '\n  //\n  //\n  let q = p + vec2f(0, 0.002 * g1(p, 3, 10u));\n  let f1 = gn(q, vec2i(6, 256), 11u); let f2 = gn(q, vec2i(10, 128), 12u); let f3 = gn(q, vec2i(3, 48), 13u);\n  let f4 = lanes(q, 200, 6, 0.6, 0.45, 14u);\n  let band = fbm2(p, vec2i(1, 6), 4, 15u);\n  let wave = fbm(p, 2, 3, 16u);\n  let smudge = fbm(p, 5, 4, 17u);\n  let sw = I(10, p);\n  let br = f1 * 0.45 + f2 * 0.5 + f3 * 0.35;\n  let h = f2 * 0.012 + f3 * 0.03 + band * 0.08 + wave * 0.45 - sw.a * 0.03;\n  let r = 0.27 + 0.045 * br + 0.035 * band + 0.03 * smudge + 0.06 * f4 + 0.08 * sw.b + 0.06 * sw.a - 0.03 * sw.r;\n  var o = mk(g(1.0 + 0.09 * br + 0.05 * band + 0.03 * smudge - 0.1 * f4 + 0.12 * sw.b - 0.15 * sw.a), h, r);\n  o.cav = sat(0.5 + 0.3 * br + 0.15 * band + 0.25 * f4);\n  return o;',
    cav: 0,
  },
  alu: {
    depth: 2,
    body: '\n  //\n  let q = p + vec2f(0, 0.0015 * g1(p, 4, 20u));\n  let f1 = gn(q, vec2i(2, 200), 21u); let f2 = gn(q, vec2i(3, 90), 22u); let f3 = gn(q, vec2i(1, 24), 23u);\n  let cl = fbm(p, 4, 5, 24u); let cl2 = fbm(p, 20, 3, 27u);\n  let d1 = blobs(p, vec2i(5), 0.3, 0.8, 0.5, 28u); let d2 = blobs(p + 0.3, vec2i(11), 0.3, 0.7, 0.35, 29u);\n  let dent = sq(d1.x) * (0.5 + d1.y) + sq(d2.x) * 0.4 * (0.5 + d2.y);\n  let sw = I(10, p + 0.37);\n  let h = f2 * 0.015 + f3 * 0.05 + fbm(p, 3, 2, 25u) * 0.5 - dent * 0.9;\n  let r = 0.33 + 0.04 * f1 + 0.04 * f2 + 0.04 * f3 + 0.07 * cl + 0.03 * cl2 + 0.06 * sw.b + 0.05 * sw.a;\n  var o = mk(g(1.0 + 0.05 * f1 + 0.05 * f2 + 0.05 * f3 + 0.07 * cl + 0.03 * cl2 - 0.1 * sw.a), h, r);\n  o.cav = sat(0.5 + 0.2 * f2 + 0.2 * f3 + 0.25 * cl);\n  return o;',
    cav: 0,
  },
  iron: {
    depth: 1.5,
    body: '\n  //\n  let w = p + 0.004 * vec2f(g1(p, 60, 36u), g1(p, 60, 37u));\n  let pit = blobs(w, vec2i(160), 0.15, 0.45, 0.25, 31u);\n  let pit2 = blobs(w, vec2i(60), 0.12, 0.35, 0.12, 32u);\n  let sand = fbm(p, 160, 3, 33u); let mid = fbm(p, 40, 4, 38u);\n  let seas = fbm(p, 5, 5, 34u);\n  let ham = fbm(p, 12, 2, 35u);\n  let sc = I(0, p + vec2f(0.61, 0.43));\n  let h = sand * 0.07 + mid * 0.08 - pit.x * 0.15 - pit2.x * 0.25 + ham * 0.25 - sc.r * 0.04;\n  let r = 0.45 + 0.1 * seas + 0.05 * sand + 0.04 * mid + 0.12 * pit.x - 0.08 * sc.r;\n  var o = mk(vec3f(1.0 + 0.16 * seas, 1.0 + 0.13 * seas, 1.0 + 0.10 * seas) * (1.0 - 0.2 * pit.x + 0.07 * sand + 0.06 * mid), h, r);\n  o.cav = sat(0.75 + 0.2 * mid + 0.1 * sand - pit.x * 0.5 - pit2.x * 0.5 - 0.2 * sc.r);\n  return o;',
    cav: 0.6,
  },
  galv: {
    depth: 1,
    body: '\n  let w = p + 0.003 * vec2f(g1(p, 30, 41u), g1(p, 30, 42u));\n  let c = vor(w, vec2i(50), 1.0, 43u);\n  let id = c.id; let ang = id.z * TAU;\n  let q = rot(ang) * c.o;\n  let th = atan2(q.y, q.x); let rr = length(q);\n  let sa = th / (TAU / 6.0); let sect = floor(sa); let arm = abs(fract(sa) - 0.5);\n  let sv = hf(vec2i(i32(sect) + 10, i32(id.w * 4000.0)), 46u);\n  //\n  let feath = sin((rr * 1.0 + arm * 1.2) * 30.0 + sv * 6.0) * 0.5 + 0.5;\n  let feath2 = gn(p, vec2i(300), 49u);\n  let k = id.w * 0.65 + sv * 0.35;\n  let edge = 1.0 - ss(0.0, 0.03, c.e);\n  let dull = fbm(p, 4, 5, 47u);\n  let con = 0.6 + 0.4 * ss(-0.5, 0.5, dull);\n  let kk = (k - 0.5) * con;\n  let col = 1.0 + 0.16 * kk + 0.035 * (feath - 0.5) + 0.02 * feath2 - 0.025 * edge + 0.05 * dull;\n  let r = 0.38 - 0.16 * kk + 0.04 * (feath - 0.5) + 0.07 * dull;\n  var o = mk(vec3f(col * 0.995, col, col * 1.008), 0.012 * feath + fbm(p, 3, 2, 48u) * 0.35 + kk * 0.02, r);\n  o.t = (vec2f(fract(id.x * 3.1 + sv * 0.7), fract(id.y * 5.3 + sv)) - 0.5) * 0.035;\n  o.cav = sat(0.7 + 0.4 * kk - 0.15 * edge);\n  return o;',
    cav: 0.3,
  },
  brass: {
    depth: 0.5,
    body: '\n  let f1 = gn(p, vec2i(3, 300), 51u); let cl = fbm(p, 6, 5, 52u);\n  let sc = I(0, p + vec2f(0.2, 0.7));\n  let pit = blobs(p, vec2i(80), 0.1, 0.4, 0.15, 53u);\n  var o = mk(g(1.0 + 0.06 * cl + 0.02 * f1 - 0.2 * pit.x), f1 * 0.008 + fbm(p, 4, 2, 54u) * 0.15 - pit.x * 0.1 - sc.g * 0.02, 0.24 + 0.06 * cl + 0.03 * f1 + 0.1 * sc.g + 0.08 * sc.b);\n  o.cav = sat(0.7 + 0.2 * f1 - pit.x * 0.5 - sc.g * 0.3 - sc.b * 0.2);\n  return o;',
    cav: 0.3,
  },
  paint: {
    depth: 1.5,
    body: '\n  //\n  let peel = fbm(p, 120, 2, 61u);\n  let brush = gn(p, vec2i(3, 160), 62u) * 0.6 + gn(p, vec2i(2, 40), 63u) * 0.4;\n  let wave = fbm(p, 3, 3, 65u);\n  let mot = fbm(p, 6, 4, 66u);\n  let d1 = blobs(p, vec2i(7), 0.3, 0.8, 0.5, 68u); let d2 = blobs(p + 0.3, vec2i(16), 0.3, 0.7, 0.4, 69u);\n  let dent = sq(d1.x) * (0.5 + d1.y) + sq(d2.x) * 0.4;\n  let h = peel * 0.04 + brush * 0.04 + wave * 0.6 - dent * 1.0;\n  var o = mk(g(1.0 + 0.05 * mot + 0.025 * brush), h, 0.42 + 0.06 * mot + 0.03 * brush + 0.03 * peel);\n  o.cav = sat(0.7 + 0.2 * mot + 0.1 * brush);\n  return o;',
    cav: 0.2,
  },
  enamel: {
    depth: 1,
    body: '\n  let wave = fbm(p, 4, 3, 71u); let peel = fbm(p, 90, 2, 72u);\n  let mot = fbm(p, 8, 4, 73u);\n  let spk = blobs(p, vec2i(120), 0.15, 0.4, 0.012, 74u);\n  var o = mk(g(1.0 + 0.025 * mot) * (1.0 - 0.4 * ss(0.2, 0.6, spk.x)), wave * 0.3 + peel * 0.012 - spk.x * 0.05, 0.12 + 0.03 * mot + 0.02 * peel + 0.3 * spk.x);\n  o.cav = sat(0.7 + 0.15 * peel - spk.x * 0.5);\n  return o;',
    cav: 0.3,
  },
  wood: {
    depth: 4,
    body: '\n  //\n  let w1 = fbm2(p, vec2i(1, 3), 3, 81u);\n  let w2 = fbm2(p, vec2i(2, 12), 2, 82u);\n  let w3 = fbm2(p, vec2i(6, 60), 2, 89u);\n  let NR = 40.0;\n  let swell = sin(p.x * TAU + 0.8) * 0.5 + 0.5;\n  let swell2 = sin(p.x * TAU + 3.4 + p.y * TAU) * 0.5 + 0.5;\n  let h1 = exp(-sq((fract(p.y - 0.28 + 0.5) - 0.5) / 0.13));\n  let h2 = exp(-sq((fract(p.y - 0.74 + 0.5) - 0.5) / 0.11));\n  //\n  var bend = 0.0; var knot = 0.0; var halo = 0.0;\n  for (var k = 0; k < 3; k++) {\n    var K = vec3f(0.18, 0.52, 0.022);\n    if (k == 1) { K = vec3f(0.62, 0.12, 0.016); } if (k == 2) { K = vec3f(0.8, 0.6, 0.028); }\n    var d = p - K.xy; d -= round(d);\n    let e = length(d * vec2f(0.6, 1.0)) / K.z;\n    bend += sign(d.y) * exp(-sq(d.x / (K.z * 5.0))) * exp(-abs(d.y) / (K.z * 2.5)) * 2.2;\n    let ee = e + w3 * 0.15;\n    knot = max(knot, 1.0 - ss(0.8, 1.05, ee));\n    halo = max(halo, (1.0 - ss(0.9, 2.6, ee)) * (0.6 + 0.4 * sin(ee * 14.0)));\n  }\n  let rc = p.y * NR + h1 * (1.0 + 5.0 * swell * swell) + h2 * (0.5 + 4.0 * swell2) + w1 * 2.5 + w2 * 0.35 + w3 * 0.07 - bend;\n  let rw = rc + 0.9 * sin(rc * TAU / 8.0) + 0.5 * sin(rc * TAU / 20.0 + 1.0) + 0.3 * sin(rc * TAU / 4.0 + 2.0);\n  let f = fract(rw);\n  let rr = hf(wr(vec2i(i32(floor(rw)), 0), vec2i(40, 1)), 79u);\n  let along = ss(-0.8, 0.6, gn(vec2f(p.x, rc / NR), vec2i(3, 20), 74u));\n  let late = ss(0.3 + 0.3 * rr, 0.8, f) * (1.0 - ss(0.88, 1.0, f)) * (0.5 + 0.5 * rr) * (0.55 + 0.45 * along);\n  let q = vec2f(p.x, p.y + (rc - p.y * NR) / NR);\n  let fib = gn(q, vec2i(6, 200), 84u) + gn(q, vec2i(14, 100), 85u) * 0.7;\n  let fib2 = fbm2(q, vec2i(3, 40), 3, 78u);\n  let pore = lanes(q, 120, 20, 0.6, 0.4, 86u) * (1.0 - late * 0.7);\n  let tone = fbm2(p, vec2i(1, 4), 4, 88u);\n  let k = I(15, p);\n  let chk = max(k.g * 0.7, lanes(q + 0.4, 40, 4, 0.25, 0.12, 76u) * 0.6);\n  let dens = late * 0.85 + fib * 0.3 + fib2 * 0.4 + pore * 0.6 + tone * 0.4 + chk * 1.3 + k.r * 0.5 + knot * 1.0 + halo * 0.35 + k.b * 0.5;\n  let col = exp(-vec3f(0.72, 0.95, 1.22) * (dens - 0.45));\n  let h = late * 0.7 + fib * 0.15 + fib2 * 0.35 - pore * 0.5 - chk * 1.3 - k.r * 0.6 + tone * 0.4 + knot * 0.3;\n  var o = mk(col, h, 0.72 - 0.15 * late + 0.1 * pore + 0.06 * fib + 0.06 * tone + 0.15 * chk);\n  o.cav = sat(0.62 + late * 0.3 - pore * 0.3 + fib2 * 0.2 - chk * 0.5 - k.r * 0.3);\n  return o;',
    cav: 0.5,
  },
  bamboo: {
    depth: 1.5,
    body: '\n  let q = p + vec2f(0, fbm2(p, vec2i(2, 3), 2, 91u) * 0.005);\n  let f1 = gn(q, vec2i(4, 200), 92u); let f2 = gn(q, vec2i(8, 80), 93u); let f3 = gn(q, vec2i(2, 16), 94u);\n  let vb = lanes(q, 120, 6, 0.5, 0.3, 95u);\n  let mot = fbm2(p, vec2i(3, 5), 4, 96u);\n  let nx = abs(fract(p.x + 0.25 + g1(p, 4, 98u) * 0.004) - 0.5);\n  let node = exp(-sq(nx / 0.008)); let nodew = exp(-sq(nx / 0.05));\n  let spot = ss(0.5, 0.8, fbm(p, 20, 3, 97u)) * ss(0.0, 0.5, mot);\n  let d = vb * 0.6 + f2 * 0.2 + f3 * 0.3 + mot * 0.35 + spot * 0.7 + node * 0.6 + nodew * 0.2;\n  var o = mk(exp(-vec3f(0.6, 0.85, 1.2) * d), f1 * 0.05 + f2 * 0.1 - vb * 0.12 + f3 * 0.2 + node * 0.5, 0.42 + 0.08 * f2 + 0.1 * vb + 0.1 * mot + 0.2 * spot);\n  o.cav = sat(0.7 - vb * 0.4 + f2 * 0.2 + f3 * 0.2);\n  return o;',
    cav: 0.3,
  },
  wicker: {
    depth: 6,
    body: '\n  let q = p + 0.004 * vec2f(g1(p, 8, 101u), g1(p, 8, 102u));\n  let nw = 24.0; let ns = 10.0;\n  let row = floor(q.y * nw); let fy = fract(q.y * nw);\n  let rw = i32(row + 24.0) % 24;\n  let id = hf(vec2i(rw, 1), 104u);\n  let ph = q.x * ns + f32(rw % 2);\n  let und = sin(ph * PI); //\n  let col_i = i32(floor(q.x * ns + 10.0)) % 10;\n  let fx = fract(q.x * ns);\n  let wid = 0.97 + 0.08 * id;\n  let ay = (fy - 0.5) * 2.0 / wid;\n  let inw = 1.0 - ss(0.9, 1.0, abs(ay));\n  let fibw = gn(vec2f(q.x, q.y + id), vec2i(8, 360), 105u);\n  let hw = (1.6 + und * 1.0 + 0.5 * (1.0 - ay * ay * ay * ay)) ;\n  let ax = (fx - 0.5) * 2.0 / 0.4;\n  let ins = 1.0 - ss(0.85, 1.0, abs(ax));\n  let hs = 1.6 - und * 1.0 + 0.8 * sqrt(sat(1.0 - ax * ax));\n  let sid = hf(vec2i(col_i, 7), 106u);\n  var h = -1.0; var c = g(0.45); var r = 0.8; var cv = 0.2;\n  if (ins > 0.5) { h = hs; c = g(0.8 + 0.25 * sid) * vec3f(1.0, 0.97, 0.92); r = 0.5; cv = 0.7; }\n  if (inw > 0.5 && hw > h) { h = hw + fibw * 0.05; c = (0.82 + 0.36 * id) * vec3f(1.0, 0.98 + 0.04 * id, 0.95) * (1.0 + 0.1 * fibw) * (1.0 - 0.2 * ss(0.6, 1.0, abs(ay))); r = 0.45 + 0.15 * id; cv = 0.75 + 0.25 * sat(und * 0.5 + 0.5); }\n  var o = mk(c, h, r); o.cav = cv; return o;',
    cav: 1,
  },
  concrete: {
    depth: 6,
    body: '\n  let w = p + 0.03 * vec2f(fbm(p, 5, 3, 119u), fbm(p, 5, 3, 120u));\n  let mot = fbm(w, 4, 7, 111u); let mid = fbm(w, 20, 5, 112u);\n  let sand = fbm(p, 300, 2, 113u); let grit = wn(p, 114u) - 0.5;\n  let clus = ss(0.0, 0.6, fbm(p, 8, 3, 117u));\n  let v1 = blobs(w, vec2i(260), 0.2, 0.5, 0.15, 115u);\n  let v2 = blobs(w, vec2i(90), 0.15, 0.4, 0.10, 116u);\n  let voids = max(v1.x * clus * 0.7, v2.x * step(0.5, clus) * 0.8);\n  let st = I(7, p);\n  let expo = ss(0.35, 0.8, fbm(w, 6, 5, 118u));\n  let stone = ss(0.35, 0.6, st.r) * expo;\n  let tr = I(2, p).b;\n  let fine = fbm(p, 90, 3, 110u);\n  var c = 1.0 + 0.13 * mot + 0.08 * mid + 0.07 * fine + 0.1 * sand + 0.07 * grit - 0.04 * tr;\n  c = mix(c, 0.8 + 0.45 * st.g, stone * 0.6);\n  c *= 1.0 - 0.18 * ss(0.0, 0.6, voids);\n  let h = mid * 0.5 + mot * 0.8 + sand * 0.25 + fine * 0.2 + grit * 0.1 - voids * 0.8 + stone * st.r * 0.6 - expo * 0.5;\n  var o = mk(vec3f(c, c * (1.0 + 0.01 * mot), c * (0.99 - 0.02 * mid)), h, 0.86 + 0.06 * sand - 0.1 * stone + 0.04 * mot);\n  o.cav = sat(0.7 - voids * 0.5 + 0.15 * fine + 0.06 * mid + 0.1 * sand);\n  return o;',
    cav: 1,
  },
  plaster: {
    depth: 4,
    body: '\n  let mot = fbm(p, 3, 6, 121u);\n  let w = p + 0.04 * vec2f(fbm(p, 4, 3, 122u), fbm(p, 4, 3, 123u));\n  let sk = fbm(w, 6, 5, 124u);\n  let skim = ss(-0.1, 0.25, sk);\n  let lipn = ss(0.0, 0.03, sk) - ss(0.03, 0.2, sk);\n  let tr = I(2, p).b; let tr2 = I(2, p.yx + 0.4).b;\n  let sand = fbm(p, 320, 2, 125u); let mid = fbm(p, 60, 3, 126u);\n  let h = skim * 0.25 + lipn * 0.1 + mot * 0.8 + (tr + tr2) * 0.25 + sand * 0.1 + mid * 0.12;\n  var o = mk(g(1.0 + 0.035 * mot + 0.01 * (skim - 0.5) + 0.025 * sand + 0.02 * mid - 0.02 * tr), h, 0.84 + 0.05 * sand - 0.05 * skim + 0.04 * mot);\n  o.cav = sat(0.7 + 0.1 * mid + 0.1 * sand - 0.1 * (tr + tr2));\n  return o;',
    cav: 1,
  },
  brick: {
    depth: 16,
    body: '\n  let wq = p + 0.0015 * vec2f(g1(p, 64, 131u), g1(p, 64, 132u));\n  let q = wq * vec2f(5.0, 16.0);\n  let row = floor(q.y); let x = q.x + 0.5 * (row - 2.0 * floor(row / 2.0));\n  let ci = vec2i(i32(floor(x)), i32(row)); let id = hv(wr(ci, vec2i(5, 16)), 133u);\n  let f = vec2f(fract(x), fract(q.y));\n  let ed = min(min(f.x, 1.0 - f.x) * 240.0, min(f.y, 1.0 - f.y) * 75.0);\n  let lp = p + id.xy;\n  let chipn = fbm(lp, 48, 3, 134u);\n  let e2 = ed - 5.0 + chipn * 3.0 * (0.4 + id.z);\n  let isb = ss(-0.5, 1.0, e2);\n  let face = fbm2(lp, vec2i(24, 48), 4, 135u);\n  let fine = fbm(lp, 200, 2, 136u);\n  let pits = blobs(lp, vec2i(150), 0.15, 0.5, 0.25, 137u).x;\n  let fire = id.w;\n  var bc = mix(vec3f(0.26, 0.135, 0.09), vec3f(0.16, 0.085, 0.062), fire);\n  bc = mix(bc, vec3f(0.24, 0.17, 0.12), step(0.8, id.z) * 0.6);\n  bc *= 0.85 + 0.3 * id.x;\n  let flash = ss(0.2, 1.0, abs(f.x - id.y) * 1.5 + face * 0.4);\n  bc *= (1.0 + 0.18 * face + 0.1 * fine) * (1.0 - 0.3 * flash * id.x) * (1.0 - 0.3 * pits);\n  let mort = vec3f(0.26, 0.245, 0.22) * (0.85 + 0.3 * fbm(p, 128, 3, 138u));\n  let hb = 4.0 * ss(0.0, 4.0, e2) + (id.y - 0.5) * 2.0 + face * 0.8 + fine * 0.3 - pits * 1.2;\n  let hm = -1.0 + fbm(p, 160, 2, 139u) * 0.8;\n  var o = mk(mix(mort, bc, isb), mix(hm, hb, isb), mix(0.93, 0.82 + 0.1 * fine, isb));\n  o.cav = mix(0.35, 1.0 - pits * 0.5, isb);\n  return o;',
    cav: 1,
  },
  tile: {
    depth: 5,
    body: '\n  let q = p * 6.0; let ci = vec2i(floor(q)); let f = fract(q);\n  let id = hv(wr(ci, vec2i(6)), 141u);\n  let jit = (id.xy - 0.5) * 1.2;\n  let mm = (f - 0.5) * 100.0 - jit;\n  let ed = 50.0 - max(abs(mm.x), abs(mm.y)) - 2.2;\n  let isT = ss(-0.3, 0.5, ed);\n  let cush = sqrt(sat(ed / 5.0));\n  let lp = p + id.zw;\n  let wav = fbm(lp, 18, 3, 142u);\n  let glz = fbm(lp, 12, 3, 143u);\n  let cz = vor(lp + 0.01 * vec2f(g1(lp, 40, 144u), g1(lp, 40, 145u)), vec2i(60), 1.0, 146u);\n  let craze = (1.0 - ss(0.0, 0.1, cz.e)) * step(0.55, id.x) * ss(-0.4, 0.4, glz);\n  let ca = id.y * TAU; let cn = vec2f(cos(ca), sin(ca));\n  let cd = abs(dot(mm, cn) - (id.z - 0.5) * 40.0 + g1(lp, 30, 147u) * 6.0 + g1(lp, 120, 148u) * 1.5);\n  let crack = (1.0 - ss(0.4, 1.6, cd)) * step(0.86, fract(id.w * 3.7));\n  //\n  let corner = sign(id.zw - 0.5) * 48.0;\n  let chipd = length(mm - corner) + g1(lp, 60, 150u) * 5.0;\n  let chip = (1.0 - ss(12.0, 14.0, chipd)) * step(0.84, fract(id.z * 5.3 + id.x));\n  let tone = 1.0 + glz * 0.1 - 0.08 * (1.0 - ss(0.0, 14.0, ed));\n  var tc = vec3f(tone) * (1.0 - 0.1 * (1.0 - cush));\n  tc = mix(tc, tc * vec3f(0.7, 0.6, 0.48), craze * 0.7);\n  tc *= 1.0 - 0.55 * crack;\n  tc = mix(tc, vec3f(0.62, 0.52, 0.42), chip);\n  let gn_ = fbm(p, 200, 2, 149u);\n  let gc = vec3f(0.42, 0.40, 0.37) * (1.0 + 0.3 * gn_);\n  let dome = (1.0 - dot(mm, mm) / 2500.0) * 0.4;\n  let h = mix(-1.6 + gn_ * 0.25, cush * 1.2 + dome + wav * 0.35 - crack * 0.5 - chip * 0.8, isT);\n  var o = mk(mix(gc, tc, isT), h, mix(0.9, 0.14 + 0.05 * glz + 0.15 * craze + 0.6 * max(crack, chip), isT));\n  o.t = (vec2f(fract(id.x * 7.1), fract(id.y * 3.3)) - 0.5) * 0.04 * isT;\n  o.cav = mix(0.0, 1.0 - crack * 0.4 - craze * 0.15 - (1.0 - cush) * 0.2 - chip * 0.3, isT);\n  return o;',
    cav: 0.5,
  },
  ground: {
    depth: 6,
    body: '\n  //\n  let a = I(4, p); let b = I(7, p); let b2 = I(7, p * 2.0 + 0.37);\n  let fine = fbm(p, 400, 1, 151u); let grit = wn(p, 152u) - 0.5;\n  let w = p + 0.03 * vec2f(fbm(p, 4, 3, 155u), fbm(p, 4, 3, 156u));\n  let mot = fbm(w, 5, 5, 153u); let mid = fbm(w, 24, 4, 154u); let sm = fbm(p, 110, 3, 157u);\n  let worn = ss(-0.5, 0.6, fbm(w, 4, 3, 158u));\n  let ha = a.r * 3.1; let hb = b.r * 2.0 + 0.9; let hc = b2.r * 1.4 + 1.3;\n  let binder = 2.4 + sm * 0.25 + mid * 0.2 + (0.5 - worn) * 0.4;\n  var h = binder + fine * 0.15 + sm * 0.15; var c = 0.93 + 0.06 * fine + 0.05 * grit + 0.06 * sm; var r = 0.86; var st = 0.0; var tint = vec3f(1);\n  if (hc > h) { h = hc; c = 0.95 + 0.14 * b2.g; st = 0.3; }\n  if (hb > h) { h = hb; c = 0.94 + 0.24 * b.g; r = 0.82; st = 0.6; }\n  if (ha > h) { h = ha + fine * 0.08; c = 0.95 + 0.35 * a.g * a.g + 0.05 * fine; r = 0.78 - 0.1 * a.a; st = 1.0; tint = mix(vec3f(1.0), vec3f(1.05, 1.0, 0.94), a.b); }\n  let cap = binder + 0.6 - worn * 0.3;\n  let hh = min(h, cap + (h - cap) * 0.3);\n  c = mix(c, 1.0, 0.2 * worn) * (1.0 + 0.12 * mot + 0.1 * mid + 0.08 * (worn - 0.5));\n  var o = mk(c * tint, (hh - 2.4) * 1.1 + mid * 0.5 + mot * 0.6, r + 0.04 * mid - 0.08 * worn * st);\n  o.cav = sat(0.6 + 0.4 * sat((h - binder + 0.3) / 0.9));\n  return o;',
    cav: 0.6,
  },
  plastic: {
    depth: 1,
    body: '\n  // moulded plastic: stipple, flow lines, scuffs\n  let tx = fbm(p, 120, 2, 161u);\n  let flow = fbm2(p + 0.1 * g1(p, 3, 162u), vec2i(3, 10), 4, 163u);\n  let wave = fbm(p, 3, 2, 164u);\n  let sc = I(13, p);\n  let tx2 = fbm(p, 50, 2, 165u);\n  let scr = sat(sc.r + sc.g);\n  var o = mk(g(1.0 + 0.05 * flow + 0.03 * tx + 0.03 * tx2 + 0.25 * scr + 0.06 * sc.a), tx * 0.05 + tx2 * 0.06 + wave * 0.3 - scr * 0.15, 0.3 + 0.06 * tx + 0.06 * tx2 + 0.08 * flow + 0.2 * scr + 0.08 * sc.a);\n  o.cav = sat(0.7 + 0.2 * flow + 0.12 * tx + 0.12 * tx2 - 0.4 * scr);\n  return o;',
    cav: 0.3,
  },
  film: {
    depth: 6,
    body: '\n  //\n  let w = p + vec2f(g1(p, 5, 1u), g1(p, 5, 31u)) * 0.015 + vec2f(g1(p, 16, 32u), g1(p, 16, 33u)) * 0.003;\n  let dens = ss(-0.5, 0.6, fbm(p, 3, 3, 2u));\n  let f1 = crinkle(w, vec2i(9, 5), 40u);\n  let f2 = crinkle(w + 0.3, vec2i(20, 12), 41u);\n  let f3 = crinkle(w + 0.6, vec2i(44, 30), 42u);\n  let a = creases(w, 5, 0.8, 1.5, 0.3, 2.0, 0.3, 3u);\n  let b = creases(w, 10, 0.8, 1.65, 0.5, 1.9, 0.22, 7u);\n  let c = creases(w, 18, 0.7, 0.6, 1.2, 1.8, 0.18, 11u);\n  let wrk = fbmg(w, vec2i(24, 6), 3, 0.6, 50u);\n  let cr = sat(abs(a) + abs(b) + abs(c));\n  let fold = a + b * 0.7 + c * 0.5 * dens;\n  let h = (a * 0.35 + b * 0.25 + c * 0.15 * dens + wrk * 0.08 + fbm(p, 3, 2, 20u) * 0.25) * 6.0;\n  var o = mk(g(1.0 + cr * 0.08 + (f1.z - 0.5) * 0.06 + (f2.z - 0.5) * 0.04 + wrk * 0.04 - sat(-fold) * 0.08), h * 0.7, 0.3 + dens * 0.06 + (f2.z - 0.5) * 0.05 + cr * 0.04);\n  o.t = f1.xy * 0.08 + f2.xy * (0.04 + 0.06 * dens) + f3.xy * (0.02 + 0.04 * dens);\n  o.cav = sat(0.5 + cr * 0.3 + (f1.z - 0.5) * 0.25);\n  return o;',
    cav: 0,
  },
  ceramic: {
    depth: 1.5,
    body: '\n  let thr = gn(p, vec2i(2, 30), 181u) * 0.7 + gn(p, vec2i(3, 70), 182u) * 0.3;\n  let pool = fbm(p, 5, 4, 183u);\n  let peel = fbm(p, 100, 2, 184u);\n  let spk = blobs(p, vec2i(140), 0.15, 0.4, 0.02, 185u);\n  let pin = blobs(p, vec2i(70), 0.1, 0.25, 0.04, 186u);\n  let c = vec3f(1.0 + 0.03 * pool, 1.0 + 0.03 * pool + 0.005, 1.0 + 0.02 * pool) * (1.0 + 0.01 * thr) * mix(vec3f(1), vec3f(0.6, 0.5, 0.42), ss(0.1, 0.7, spk.x) * 0.4);\n  var o = mk(c * (1.0 + 0.025 * thr), thr * 0.18 + pool * 0.2 + peel * 0.03 - pin.x * 0.25, 0.08 + 0.03 * pool + 0.025 * peel + 0.015 * thr + 0.3 * pin.x);\n  o.cav = sat(0.7 + 0.1 * thr - pin.x * 0.4);\n  return o;',
    cav: 0.3,
  },
  rubber: {
    depth: 0.8,
    body: '\n  let tx = fbm(p, 128, 3, 191u); let mot = fbm(p, 5, 4, 192u);\n  let ck = vor(p + 0.02 * g1(p, 10, 193u), vec2i(10, 30), 1.0, 194u);\n  let crk = (1.0 - ss(0.0, 0.05, ck.e)) * ss(0.5, 0.8, mot) * 0.6;\n  var o = mk(g(1.0 + 0.12 * mot + 0.08 * tx), tx * 0.05 + mot * 0.15 - crk * 0.2, 0.62 + 0.08 * mot + 0.05 * tx);\n  o.cav = 1.0 - crk * 0.7; return o;',
    cav: 1,
  },
  cloth: {
    depth: 1.5,
    body: '\n  //\n  let q = p + 0.002 * vec2f(g1(p, 10, 201u), g1(p, 10, 202u));\n  let w = weave(q, vec2i(150), 0.08, 203u, 2);\n  let slub = gn(q, vec2i(150, 8), 204u) * 0.5 + gn(q, vec2i(8, 150), 205u) * 0.5;\n  let slub2 = gn(q, vec2i(40, 4), 208u) * 0.5 + gn(q, vec2i(4, 40), 209u) * 0.5;\n  let fuzz = fbm(p, 220, 2, 206u);\n  let mot = fbm(p, 4, 4, 207u);\n  let cr = folds(p, 4, 0.6, 0.7, 1.2, 0.3, 211u);\n  let c = 0.88 + 0.18 * w.x + 0.1 * (w.z - 0.5) + 0.1 * slub + 0.08 * slub2 + 0.06 * fuzz + 0.04 * mot;\n  var o = mk(g(c), w.x * 0.4 + slub * 0.15 + slub2 * 0.15 + fuzz * 0.08 + cr * 0.6, 0.9 + 0.04 * fuzz);\n  o.cav = sat(0.7 + (w.x - 0.6) * 0.4 + slub * 0.2 + slub2 * 0.2); return o;',
    cav: 0.3,
  },
  terry: {
    depth: 3,
    body: '\n  //\n  let clump = fbm(p, 12, 3, 216u);\n  let q = p + 0.005 * vec2f(fbm(p, 16, 2, 211u), fbm(p, 16, 2, 212u));\n  let c2 = vor(q, vec2i(110, 90), 0.9, 214u);\n  let lp = sqrt(sat(1.0 - c2.d1 * 1.4));\n  let c3 = vor(q + 0.3, vec2i(48, 40), 0.9, 218u); let tuft = sqrt(sat(1.0 - c3.d1 * 1.3));\n  let fz = fbm(p, 300, 2, 215u);\n  let row = sin(q.y * TAU * 45.0);\n  let h = lp * 0.8 + tuft * 0.45 + fz * 0.2 + clump * 0.35 + row * 0.1;\n  var o = mk(g(0.8 + 0.28 * lp + 0.14 * tuft + 0.1 * (c2.id.z - 0.5) + 0.05 * clump + 0.07 * fz + 0.02 * row), h, 0.95);\n  o.cav = sat(0.7 + (lp - 0.5) * 0.4 + (tuft - 0.5) * 0.3 + clump * 0.15); return o;',
    cav: 0.4,
  },
  tarp: {
    depth: 8,
    body: '\n  //\n  let q = p + 0.001 * vec2f(g1(p, 8, 220u), g1(p, 8, 227u));\n  let w = weave(q, vec2i(128), 0.05, 221u, 2);\n  let ww = p + vec2f(g1(p, 4, 224u), g1(p, 4, 225u)) * 0.015;\n  let crease = folds(ww, 4, 0.6, 0.6, 1.0, 0.3, 226u) * 0.5 + folds(ww, 8, 0.5, 2.3, 1.2, 0.3, 228u) * 0.25 + creases(ww, 12, 0.35, 1.2, 1.6, 2.2, 0.3, 229u) * 0.12;\n  let soft = fbm(p, 3, 4, 222u);\n  let mot = fbm(p, 10, 5, 223u);\n  let band = gn(p, vec2i(32, 2), 219u) + gn(p, vec2i(2, 32), 218u);\n  let h = w.x * 0.35 + crease * 6.0 + soft * 1.5;\n  let c = 0.88 + 0.14 * w.x + 0.12 * (w.z - 0.5) + 0.06 * (w.y - 0.5) + 0.05 * band + 0.05 * mot + 0.04 * soft + 0.12 * crease;\n  var o = mk(g(c), h, 0.42 + 0.08 * mot + (w.z - 0.5) * 0.06 + w.y * 0.04 + 0.06 * soft);\n  o.cav = sat(0.7 + (w.x - 0.6) * 0.4 + (w.z - 0.5) * 0.15 + crease * 0.4); return o;',
    cav: 0.3,
  },
  sack: {
    depth: 1.5,
    body: '\n  let q = p + 0.0015 * vec2f(g1(p, 10, 231u), g1(p, 10, 232u));\n  let w = weave(q, vec2i(120), 0.06, 233u, 2);\n  let st = select(gn(p, vec2i(20, 480), 234u), gn(p, vec2i(480, 20), 235u), w.y > 0.5);\n  let c = 0.86 + 0.18 * w.x + 0.08 * (w.z - 0.5) + 0.04 * st;\n  var o = mk(g(c), w.x * 0.5 + st * 0.03, 0.5 + 0.1 * w.z + 0.1 * (1.0 - w.x));\n  o.cav = sat(0.7 + (w.x - 0.6) * 0.6 + (w.z - 0.5) * 0.2 + st * 0.1); return o;',
    cav: 0.5,
  },
  burlap: {
    depth: 3,
    body: '\n  let q = p + 0.004 * vec2f(g1(p, 20, 241u), g1(p, 20, 242u));\n  let w = weave(q, vec2i(100), 0.25, 243u, 2);\n  let st = select(gn(q, vec2i(30, 400), 244u), gn(q, vec2i(400, 30), 245u), w.y > 0.5);\n  let hair = I(3, p).a;\n  let c = (0.45 + 0.7 * w.x) * (0.85 + 0.3 * w.z) * (1.0 + 0.15 * st) + hair * 0.2;\n  var o = mk(g(c * 1.05), w.x * 1.2 + st * 0.12, 0.92);\n  o.cav = sat(w.x * 1.4); return o;',
    cav: 1,
  },
  rope: {
    depth: 4,
    body: '\n  let ph = (p.x * 6.0 + p.y * 4.0);\n  let s = fract(ph); let a = (s - 0.5) * 2.0;\n  let prof = sqrt(sat(1.0 - a * a));\n  let fq = fract(p.x * 36.0 - p.y * 12.0 + g1(p, 8, 251u) * 0.5);\n  let yarn = sin(fq * PI);\n  let fz = fbm(p, 64, 3, 252u);\n  let sid = hf(vec2i(i32(floor(ph)) % 2, 0), 253u);\n  var o = mk(g((0.55 + 0.55 * prof) * (0.9 + 0.15 * yarn) * (0.95 + 0.1 * sid) * (1.0 + 0.1 * fz)), prof * 1.0 + yarn * 0.15 + fz * 0.1, 0.88);\n  o.cav = sat(prof * 1.3); return o;',
    cav: 1,
  },
  paper: {
    depth: 1,
    body: '\n  let fl = fbm(p, 24, 4, 261u); let fb = I(3, p).a; let fz = fbm(p, 200, 2, 262u);\n  let cock = fbm(p, 4, 3, 263u);\n  var o = mk(g(1.0 + 0.03 * fl + 0.02 * fz - 0.04 * fb), cock * 0.35 + fz * 0.02 + fl * 0.03, 0.8 + 0.05 * fl);\n  o.cav = sat(0.7 + 0.2 * fl + 0.1 * fz - 0.2 * fb); return o;',
    cav: 0.3,
  },
  card: {
    depth: 2,
    body: '\n  let fl = sin(p.x * TAU * 50.0);\n  let fb = I(3, p).a; let mot = fbm(p, 8, 5, 271u); let fz = fbm(p, 200, 2, 272u);\n  let mach = gn(p, vec2i(4, 100), 273u);\n  let spk = step(0.985, wn(p, 274u));\n  let cr = I(3, p + 0.5);\n  var o = mk(g(1.0 + 0.07 * mot + 0.04 * fz + 0.03 * mach - 0.12 * fb - 0.3 * spk + 0.02 * fl), fl * 0.12 + fz * 0.03 + mot * 0.4 + (cr.g - cr.b) * 0.1, 0.85 + 0.05 * fz);\n  o.cav = sat(0.7 - cr.b * 0.4 + 0.15 * fl + 0.15 * mach + 0.1 * fz); return o;',
    cav: 0.3,
  },
  foam: {
    depth: 2,
    body: '\n  let c = vorE(p, vec2i(56), 0.9, 281u);\n  let bead = sqrt(sat(c.e * 3.0));\n  let inner = fbm(p, 256, 2, 282u);\n  var o = mk(g(0.93 + 0.07 * bead + 0.04 * (c.id.z - 0.5)), bead * 0.35 + (c.id.w - 0.5) * 0.2 + inner * 0.05, 0.6 + 0.1 * c.id.z + 0.1 * (1.0 - bead));\n  o.cav = sat(0.5 + bead); return o;',
    cav: 1,
  },
  glass: {
    depth: 1,
    body: '\n  let w = fbm2(p, vec2i(12, 3), 3, 291u); let w2 = fbm(p, 20, 2, 292u);\n  return mk(g(1.0 + 0.03 * w), w * 0.25 + w2 * 0.04, 0.05 + 0.02 * w2);',
    cav: 0,
  },
  liquid: {
    depth: 2,
    body: '\n  let w = fbm(p, 6, 3, 301u); let sw = fbm(p + w * 0.1, 5, 4, 302u);\n  return mk(g(1.0 + 0.15 * sw), w * 0.6, 0.05);',
    cav: 0,
  },
  food: {
    depth: 6,
    body: '\n  let w = p + 0.05 * vec2f(fbm(p, 5, 3, 311u), fbm(p, 5, 3, 312u));\n  let c = vor(w, vec2i(10), 1.0, 313u);\n  let lump = ss(0.9, 0.1, c.d1);\n  let n = fbm(w, 10, 6, 314u); let fz = fbm(w, 64, 3, 315u);\n  let fib = gn(w, vec2i(12, 60), 316u);\n  let blis = blobs(w, vec2i(40), 0.2, 0.6, 0.3, 317u).x;\n  let h = lump * 1.0 + n * 1.0 + fz * 0.15 + fib * 0.12 + blis * 0.25;\n  let br = ss(0.0, 0.9, n * 0.9 + lump * 0.5 + fz * 0.2 - 0.1);\n  let col = exp(-br * vec3f(0.35, 0.6, 0.95)) * (0.93 + 0.14 * c.id.z) * (1.0 + 0.08 * fz + 0.05 * fib);\n  var o = mk(col, h, 0.45 + 0.12 * fz + 0.1 * br);\n  o.cav = sat(0.7 + h * 0.2); return o;',
    cav: 0.6,
  },
  produce: {
    depth: 1,
    body: '\n  let pore = vor(p, vec2i(90), 1.0, 321u);\n  let pr = ss(0.25, 0.0, pore.d1) * step(0.4, pore.id.z);\n  let st = fbm2(p, vec2i(24, 3), 3, 322u);\n  let mot = fbm(p, 5, 4, 323u);\n  let bump = fbm(p, 12, 3, 324u);\n  let col = vec3f(1.0 + 0.08 * mot + 0.05 * st, 1.0 + 0.1 * mot + 0.03 * st, 1.0 + 0.06 * mot) * (1.0 + 0.1 * pr);\n  var o = mk(col, bump * 0.25 - pr * 0.04 + st * 0.03, 0.35 + 0.08 * mot + 0.1 * pr);\n  o.cav = 1.0 - pr * 0.4; return o;',
    cav: 0.5,
  },
  leaf: {
    depth: 2,
    body: '\n  let w = p + 0.015 * vec2f(fbm(p, 4, 3, 331u), fbm(p, 4, 3, 332u));\n  //\n  let vx = w.x * 8.0 + w.y * 3.0 + 0.08 * sin(w.y * TAU);\n  let d1 = abs(fract(vx) - 0.5);\n  let v1 = 1.0 - ss(0.0, 0.025, d1);\n  let c = vorE(w, vec2i(36, 24), 1.0, 333u);\n  let v2 = (1.0 - ss(0.0, 0.06, c.e)) * ss(-0.4, 0.4, fbm(p, 12, 2, 336u));\n  let c3 = vor(w, vec2i(90), 1.0, 334u);\n  let v3 = 1.0 - ss(0.0, 0.08, c3.e);\n  let puck = sqrt(sat(d1 * 2.5)) * 0.7 + sat(c.e * 3.0) * 0.3;\n  let mot = fbm(p, 5, 5, 335u);\n  let col = mix(vec3f(1.0 + 0.12 * mot, 1.0 + 0.1 * mot, 1.0 + 0.05 * mot), vec3f(1.45, 1.3, 1.05), v1 * 0.35 + v2 * 0.08 + v3 * 0.03);\n  var o = mk(col, puck * 0.25 - v1 * 0.1 + mot * 0.4, 0.42 + 0.08 * mot + 0.12 * v1);\n  o.cav = sat(0.7 + puck * 0.4); return o;',
    cav: 0.5,
  },
  grain: {
    depth: 4,
    body: '\n  let a = I(5, p);\n  let fz = fbm(p, 128, 2, 341u);\n  let c = select(0.7, (0.88 + 0.24 * a.g) * (0.85 + 0.2 * sat(a.a * 2.0)), a.r > 0.0);\n  var o = mk(g(c * 1.1) * (1.0 + 0.05 * fz), a.r * 3.0 - 1.5, 0.5 + 0.2 * a.b);\n  o.cav = 0.4 + 0.6 * sat(a.r * 1.2) * sat(a.a * 3.0 + 0.3); return o;',
    cav: 0.5,
  },
  emit: { depth: 1, body: 'let m = fbm(p, 8, 3, 351u); return mk(g(1.0 + 0.04 * m), 0.0, 0.3);', cav: 0 },
  label: {
    depth: 1.5,
    body: 'let m = fbm(p, 32, 3, 361u); let f = fbm(p, 160, 2, 362u); let fb = I(3, p).a; let ck = fbm(p, 6, 3, 363u); let cr = I(3, p + 0.3);\n  return mk(g(0.97 + 0.03 * m), m * 0.16 + f * 0.05 + fb * 0.08 + ck * 0.35 + (cr.g - cr.b) * 0.25, 0.5 + 0.08 * m + 0.05 * f + 0.1 * fb);',
    cav: 0,
  },
  sign: {
    depth: 1,
    body: 'let m = fbm(p, 8, 3, 371u); return mk(g(0.97 + 0.03 * m), m * 0.2, 0.3 + 0.05 * m);',
    cav: 0,
  },
  lantern: {
    depth: 3,
    body: '\n  let ry = fract(p.y * 12.0 + 0.02 * g1(p, 6, 381u));\n  let d = abs(ry - 0.5) * 2.0;\n  let rib = 1.0 - ss(0.04, 0.12, 1.0 - d);\n  let bil = sin(ry * PI);\n  let fb = I(3, p).a; let fl = fbm(p, 20, 4, 382u);\n  let crk = gn(p, vec2i(60, 12), 383u);\n  var o = mk(g((1.0 + 0.1 * fl - 0.1 * fb + 0.04 * crk) * (1.0 - 0.55 * rib)), bil * 1.2 + crk * 0.08, 0.7);\n  o.cav = 1.0 - rib; return o;',
    cav: 0.3,
  },
  mesh: {
    depth: 2,
    body: '\n  let q = p * 10.0; let f = fract(q) - 0.5; \n  let d = min(abs(f.x), abs(f.y)) * 2.0; // 0 centre .. 1 cell edge midpoint between wires\n  var o = mk(g(1.0), (1.0 - d), 0.4);\n  o.cav = d; return o;',
    cav: 0,
  },
  tape: {
    depth: 1,
    body: '\n  let cr = gn(p, vec2i(160, 6), 391u); let cr2 = fbm2(p, vec2i(80, 8), 3, 392u);\n  let w = fbm(p, 4, 3, 393u);\n  let c = I(3, p);\n  var o = mk(g(1.0 + 0.025 * cr2 + 0.04 * w), cr * 0.025 + cr2 * 0.04 + w * 0.3 + (c.g - c.b) * 0.2, 0.45 + 0.1 * cr2);\n  o.cav = sat(0.7 + cr2 * 0.3 - c.b * 0.3); return o;',
    cav: 0.3,
  },
};
const K = [
  {
    eq: [2, 3],
    body: '\n  let s = I(1, p); let k = I(0, p);\n  let w = p + 0.01 * vec2f(fbm(p, 12, 3, 501u), fbm(p, 12, 3, 502u));\n  let base = fbm(w, 6, 4, 503u);\n  let c1 = vor(w, vec2i(70), 1.0, 504u); let c2 = vor(w + 0.5, vec2i(150), 1.0, 505u);\n  let fl = I(6, p).b;\n  //\n  let chip = base * 0.3 + (c1.id.z - 0.5) * 0.15 + (c2.id.z - 0.5) * 0.2 + fl * 3.0 + fbm(p, 90, 3, 506u) * 0.3;\n  let w2 = p + 0.04 * vec2f(fbm(p, 3, 2, 507u), fbm(p, 3, 2, 508u));\n  let grime = fbm(w2, 3, 4, 509u) + 0.25 * fbm(w2, 16, 3, 510u) + 0.08 * fbm(p, 128, 2, 511u);\n  return vec4f(s.r, k.a, chip, grime);',
  },
  {
    eq: [1, 2, 3],
    body: '\n  let f = I(2, p);\n  let wq = p + vec2f(0.004 * fbm(p, 3, 2, 521u), 0);\n  let wash = fbm2(wq, vec2i(10, 3), 5, 522u) * 0.7 + fbm2(wq, vec2i(60, 4), 3, 528u) * 0.3 + fbm(wq, 3, 3, 529u) * 0.6 + f.a * 1.0;\n  let gu = p + vec2f(0, 0.006 * fbm(p, 4, 2, 520u));\n  let along = fbm2(gu, vec2i(2, 14), 5, 523u) * 0.9 + fbm2(gu, vec2i(6, 90), 3, 524u) * 0.4 + fbm(p, 3, 3, 519u) * 0.4 + I(0, p).b * 0.4;\n  let r = I(1, p);\n  let cloud = fbm(p + 0.04 * g1(p, 5, 525u), 5, 4, 526u);\n  let scale = cloud + r.b * 0.5 + fbm(p, 96, 2, 527u) * 0.12;\n  return vec4f(f.g, wash, along, scale);',
  },
  {
    eq: [2, 3],
    nrm: 6,
    body: '\n  let w = p + 0.015 * vec2f(fbm(p, 10, 3, 531u), fbm(p, 10, 3, 532u));\n  let n = fbm(w, 6, 4, 533u);\n  let mid = fbm(w, 18, 4, 530u);\n  //\n  let b0 = blobs(w, vec2i(16), 0.4, 0.9, 0.45, 536u + 100u); let b1 = blobs(w, vec2i(32), 0.4, 0.95, 0.6, 534u); let b2 = blobs(w, vec2i(64), 0.4, 0.95, 0.8, 535u); let b3 = blobs(w, vec2i(120), 0.4, 0.95, 0.85, 536u);\n  let grit = fbm(p, 140, 2, 537u);\n  let clump = 0.3 + 0.9 * ss(-0.6, 0.6, n + mid * 0.5);\n  let h = n * 0.5 + mid * 0.5 + (b0.x * (0.5 + b0.y) * 0.8 + b1.x * (0.5 + b1.y) * 0.7 + b2.x * (0.5 + b2.y) * 0.5) * clump + b3.x * 0.35 + grit * 0.2;\n  let pits = blobs(w, vec2i(110), 0.2, 0.7, 0.6, 538u);\n  let corr = fbm(w, 5, 5, 539u) * 0.7 + fbm(w, 28, 4, 540u) * 0.6 + pits.x * 0.5 + b2.x * 0.3;\n  return vec4f(0, 0, h, corr);',
  },
  {
    eq: [0, 1, 2, 3],
    body: '\n  let w = p + 0.05 * vec2f(fbm(p, 3, 2, 541u), fbm(p, 3, 2, 542u));\n  return vec4f(fbm(w, 4, 4, 543u), fbm(w + 0.3, 5, 3, 544u), fbm(p + (w - p) * 0.5, 4, 3, 545u) + 0.06 * fbm(p, 24, 3, 547u), fbm(w + 0.7, 10, 4, 546u));',
  },
  {
    eq: [3],
    nrm: 14,
    body: '\n  let d = I(8, p);\n  let sc = I(0, p + 0.5); let f = I(2, p + 0.25);\n  let abr = fbm2(p, vec2i(4, 48), 4, 551u) * 0.7 + fbm(p, 4, 3, 552u) * 0.6 + sc.b * 0.8 + sc.r * 0.5 + sc.g * 0.4 + f.b * 0.3;\n  return vec4f(0, 0, d.g, abr);',
  },
  {
    eq: [2, 3],
    body: '\n  //\n  let k = I(10, p); let sp = I(11, p);\n  let w = warp(p, 3, 0.06, 561u);\n  let smear = fbmg(w, vec2i(3, 10), 4, 0.55, 562u);\n  let film = fbm(w, 3, 4, 563u) * 0.9 + smear * 0.5 + sp.a * 0.8 + sp.g * 0.4 + k.g * 0.5 - k.r * 0.6;\n  let w2 = warp(p + 0.5, 4, 0.05, 564u);\n  let fl = flake(warp(p, 16, 0.01, 566u), 40, 567u);\n  let fl2 = flake(warp(p, 30, 0.006, 568u), 90, 569u);\n  let hold = fbm(w2, 3, 4, 565u) * 1.3 + fbmg(w2, vec2i(12), 4, 0.6, 570u) * 0.35 + sp.r * 0.7 + sp.b * 0.45 + (fl.y - 0.5) * 0.22 + (fl2.y - 0.5) * 0.18 - k.a * 0.4;\n  return vec4f(k.r, max(k.b, k.a), film, hold);',
  },
  {
    eq: [2],
    body: '\n  let q = I(9, p);\n  let w = p + 0.03 * vec2f(fbm(p, 4, 2, 581u), fbm(p, 4, 2, 582u));\n  let haze = fbm(w, 4, 4, 583u) + I(1, p).a * 0.3;\n  let soft = fbm2(p, vec2i(16, 2), 4, 585u);\n  let runs = sat(q.a * 0.8 + q.b * 0.5 + ss(0.0, 1.2, soft) * 0.3);\n  return vec4f(q.r, q.g, haze, runs);',
  },
  {
    eq: [0, 1, 2, 3],
    body: '\n  let w = p + 0.05 * vec2f(fbm(p, 3, 2, 591u), fbm(p, 3, 2, 592u));\n  let plume = fbm2(w, vec2i(6, 2), 4, 593u);\n  let mot = fbm2(w, vec2i(14, 6), 4, 595u) + 0.2 * fbm(p, 80, 2, 596u);\n  let chk = fbm2(w, vec2i(8, 60), 4, 599u);\n  let ash = fbm(p, 10, 4, 600u) + blobs(p, vec2i(120), 0.2, 0.6, 0.4, 601u).x * 0.6;\n  return vec4f(plume, mot, chk, ash);',
  },
  {
    eq: [3],
    nrm: 9,
    body: '\n  //\n  let w = warp(p, 8, 0.02, 611u);\n  let lump = fbm(w, 5, 4, 612u);\n  let th = ss(-0.6, 0.7, lump);\n  let mid = fbmg(w, vec2i(16), 4, 0.65, 613u);\n  let gw = p + vec2f(g1(p, 24, 614u), g1(p, 24, 615u)) * 0.004;\n  let b0 = blobs(gw, vec2i(20), 0.3, 0.8, 0.5, 616u); let b1 = blobs(gw, vec2i(44), 0.3, 0.8, 0.8, 617u); let b2 = blobs(p, vec2i(100), 0.3, 0.8, 0.8, 618u);\n  let pl = vor(gw, vec2i(26), 1.0, 619u);\n  let plate = ss(0.0, 0.12, pl.e) * (0.4 + 0.6 * pl.id.z);\n  let grit = fbm(p, 128, 2, 620u);\n  let h = 0.45 + lump * 0.15 + mid * 0.15 + b0.x * 0.25 * (0.2 + th) * (0.5 + b0.y) + b1.x * 0.2 * (0.4 + th) * (0.5 + b1.y) + b2.x * 0.1 + plate * 0.12 * th + grit * 0.05 - 0.12;\n  return vec4f(0, 0, h, fbm(w + 0.3, 6, 4, 621u) + (b1.y - 0.5) * b1.x + mid * 0.5);',
  },
  {
    eq: [2],
    body: '\n  // stains: r density with tide rims, g rank, b broad mottle, a spots\n  let st = I(12, p + 0.004 * vec2f(g1(p, 40, 631u), g1(p, 40, 632u)));\n  let w = warp(p, 3, 0.06, 633u);\n  return vec4f(sat(st.g * 0.6 + st.r * 0.6), st.b, fbm(w, 3, 5, 634u) + 0.3 * fbm(w, 12, 3, 635u), st.a);',
  },
  {
    eq: [1],
    body: '\n  // gravity: r distinct runs, g streak field, b limescale, a spatter\n  let k = I(14, p);\n  let wx = p + vec2f(g1(p, 3, 641u) * 0.02 + g1(p, 12, 642u) * 0.004, 0);\n  let broad = fbmg(wx, vec2i(8, 2), 5, 0.65, 643u) + fbm(wx, 5, 4, 644u) * 0.45;\n  let fine = fbmg(wx, vec2i(40, 6), 4, 0.6, 645u);\n  let sp = I(11, p);\n  let lime = sat(k.b * (0.6 + 0.6 * uni(fbm(p, 40, 3, 646u))) + k.a * 0.8);\n  return vec4f(sat(k.r * 1.2), broad + fine * 0.45 + k.g * 1.2 + k.r * 0.6, lime, max(sp.b, I(9, p).r * 0.7));',
  },
  {
    eq: [],
    nrm: 40,
    body: '\n  // broad folds of hanging sheet: normal, fold, scuffs\n  let tw = p + vec2f(g1(p, 5, 651u), g1(p, 5, 652u)) * 0.02;\n  let zone = g1(p, 3, 653u);\n  let a = folds(tw, 6, 0.65, 0.8, 0.45, 0.28, 654u) * ss(-0.4, 0.3, zone);\n  let b = folds(tw, 8, 0.6, 2.2, 0.5, 0.28, 655u) * ss(0.4, -0.3, zone);\n  let c = folds(tw, 14, 0.4, 1.5, 1.2, 0.3, 656u);\n  let sc = I(13, p);\n  return vec4f(0, 0, sat(0.5 + (a * 0.9 + b * 0.8 + c * 0.35 + fbm(p, 6, 3, 657u) * 0.35) * 0.5), sat(sc.r + sc.g + sc.b * 0.8));',
  },
  {
    eq: [0, 1, 2, 3],
    into: 'label',
    body: '\n  //\n  let k = I(15, p + 0.31);\n  let gu = p + vec2f(0, 0.01 * g1(p, 4, 701u));\n  let fib = fbmg(gu, vec2i(3, 32), 5, 0.6, 702u); let fib2 = fbmg(gu + 0.5, vec2i(4, 64), 4, 0.65, 703u);\n  let w = warp(p, 3, 0.06, 704u);\n  let soak = fbmg(w, vec2i(3, 6), 5, 0.55, 705u) + fib * 0.6 + k.a * 1.2;\n  let burn = fbmg(w + 0.4, vec2i(2, 6), 4, 0.5, 706u) + fib2 * 1.0 + I(13, p).a * 0.6;\n  let grey = fbmg(w + 0.7, vec2i(2, 8), 5, 0.6, 707u) + fib2 * 0.5;\n  let ch = fbmg(w + 0.2, vec2i(4, 10), 4, 0.6, 708u) + k.b;\n  return vec4f(soak, burn, grey, ch);',
  },
  {
    eq: [0, 1, 2, 3],
    into: 'sign',
    body: '\n  //\n  let w = warp(p, 12, 0.012, 711u);\n  let c1 = chips(w, 7, 0.45, 712u); let c2 = chips(w + 0.3, 16, 0.4, 713u); let c3 = chips(w + 0.6, 36, 0.3, 714u);\n  let sc = I(13, p + 0.2);\n  let zone = fbm(p, 3, 3, 715u);\n  let grit = fbm(p, 90, 3, 716u) + fbm(p, 24, 3, 717u) * 0.6;\n  let chip = max(max(c1.x, c2.x * 0.9), c3.x * 0.7) * 2.2 + sc.g * 1.6 + sc.r * 0.6 + zone * 1.3 + grit * 0.2;\n  let rust = max(max(c1.y, c2.y), c3.y) * 1.5 + fbmg(w, vec2i(6), 5, 0.6, 718u) * 0.8 + grit * 0.3;\n  let gr = fbmg(warp(p, 4, 0.05, 719u), vec2i(4, 5), 5, 0.55, 720u) + I(11, p + 0.4).a * 0.8 + I(11, p + 0.4).b * 0.6;\n  return vec4f(chip, rust, gr, grit);',
  },
  {
    eq: [0, 1, 2, 3],
    into: 'mesh',
    body: '\n  // 14 floor water: r basin, g broken shore, b fine shore, a ripples\n  let w = warp(p, 3, 0.08, 731u);\n  let basin = fbmg(w, vec2i(4), 5, 0.55, 732u);\n  let shore = fbmg(warp(p, 8, 0.04, 733u), vec2i(8), 6, 0.68, 734u);\n  let fine = fbmg(p, vec2i(48), 3, 0.7, 735u) + (I(7, p).r - 0.5) * 0.8;\n  let rip = fbm(p, 12, 3, 736u);\n  return vec4f(basin, shore, fine, rip);',
  },
];

function inkLayers(rng) {
  const L = [];
  const mkL = (solid = false) => {
    const a = [];
    a.solid = solid;
    L.push(a);
    return a;
  };
  const put = (a, x0, y0, x1, y1, hw, val, kind, s, c = [0, 0, 0, 0], m = [1, 0, 0, 0]) => {
    const ox = Math.floor((x0 + x1) / 2),
      oy = Math.floor((y0 + y1) / 2);
    a.push(
      x0 - ox,
      y0 - oy,
      x1 - ox,
      y1 - oy,
      hw,
      val,
      kind,
      s,
      c[0] || 0,
      c[1] || 0,
      c[2] || 0,
      c[3] || 0,
      m[0],
      m[1],
      m[2],
      m[3],
    );
  };
  const R = rng(9173);
  const seg = (a, x, y, ang, len, hw, val, kind, c, m) => {
    const dx = (Math.cos(ang) * len) / 2,
      dy = (Math.sin(ang) * len) / 2;
    put(a, x - dx, y - dy, x + dx, y + dy, hw, val, kind, R(), c, m);
  };
  const dot = (a, x, y, r, val, kind, c, m) => put(a, x, y, x + 1e-5, y, r, val, kind, R(), c, m);
  const clusters = (n) => Array.from({ length: n }, () => [R(), R(), R.r(0.04, 0.14), R()]);
  const near = (C, spread = 1) => {
    const c = R.pick(C);
    return [c[0] + R.g(0, c[2] * spread), c[1] + R.g(0, c[2] * spread), c];
  };
  {
    const a = mkL();
    const C = clusters(9).map((c) => [...c, R.g(0, 0.25)]);
    for (let i = 0; i < 420; i++) {
      const cl = R() < 0.7;
      const [x, y, c] = cl ? near(C) : [R(), R(), [0, 0, 0, R(), 0]];
      const len = Math.min(0.4, R.logn(0.07, 0.7)),
        rank = 0.15 + 0.85 * Math.min(1, cl ? c[3] * 0.5 + R() * 0.5 : R() * 0.7);
      seg(
        a,
        x,
        y,
        c[4] * 0.5 + R.g(0, 0.06),
        len,
        R.r(0.0005, 0.0012),
        rank,
        0,
        [R.g(0, len * 0.03), R.r(0, 0.7), 0.3],
        [R.r(0.4, 1), 0, 0, -1],
      );
    }
    for (let i = 0; i < 160; i++) {
      const [x, y, c] = R() < 0.6 ? near(C, 1.3) : [R(), R(), [0, 0, 0, R(), 0]];
      const len = Math.min(0.35, R.logn(0.06, 0.7)),
        rank = 0.1 + 0.8 * (c[3] * 0.4 + R() * 0.6);
      seg(
        a,
        x,
        y,
        R.r(-1.6, 1.6),
        len,
        R.r(0.0006, 0.0016),
        rank,
        0,
        [R.g(0, len * 0.08), R.r(0, 0.6), 0.4],
        [0, R.r(0.5, 1), 0, -1],
      );
    }
    for (let i = 0; i < 40; i++) {
      const [x, y] = near(C);
      const len = R.r(0.06, 0.2);
      seg(a, x, y, R.g(0, 0.4), len, R.r(0.008, 0.03), R.r(0.4, 1), 5, [R.g(0, 0.02), R.r(300, 700)], [0, 0, 1, 0]);
    }
  }
  {
    const a = mkL();
    const C = clusters(14);
    for (let i = 0; i < 2200; i++) {
      const cl = R() < 0.85;
      const [x, y, c] = cl ? near(C) : [R(), R(), [0, 0, 0, R() * 0.6]];
      const r = Math.min(0.004, R.logn(0.0013, 0.5));
      const rank = 0.08 + 0.92 * Math.min(1, Math.max(0, c[3] * 0.55 + R() * 0.45));
      const el = R() < 0.3 ? r * R.r(0.5, 2.5) : 1e-5,
        ang = Math.atan2(y - c[1], x - c[0]);
      put(
        a,
        x,
        y,
        x + Math.cos(ang) * el,
        y + Math.sin(ang) * el,
        r,
        rank,
        1,
        R(),
        [r > 0.004 ? 0.9 : 0.4, 0.15],
        [-1, -3, 0, 0],
      );
    }
    for (let i = 0; i < 500; i++) {
      const [x, y] = R() < 0.6 ? near(C, 1.2) : [R(), R()];
      const r = Math.min(0.03, R.logn(0.006, 0.6));
      dot(a, x, y, r, R.r(0.4, 1), 2, [0.5, R.r(0.1, 0.5), R.r(0.06, 0.15)], [0, 0, 1, 0]);
    }
    for (let i = 0; i < 5000; i++) {
      const [x, y] = near(C, 1.4);
      dot(a, x, y, R.r(0.0007, 0.0016), R.r(0.3, 1), 1, [0.2, 0.5], [0, 0, 0, 1]);
    }
  }
  {
    const a = mkL();
    const C = clusters(10);
    for (let s = 0; s < 26; s++) {
      const sx = R(),
        sy = R(),
        spread = R.r(0.01, 0.08),
        n = 3 + Math.floor(R() * 14),
        L0 = R.logn(0.18, 0.5),
        st = R.r(0.4, 1);
      for (let i = 0; i < n; i++) {
        const x = sx + R.g(0, spread),
          y = sy + R.g(0, 0.01);
        const len = Math.min(0.46, L0 * R.logn(1, 0.5)),
          w = Math.min(0.007, R.logn(0.003, 0.4));
        put(
          a,
          x,
          y,
          x + R.g(0, 0.004),
          y - len,
          w,
          st * R.r(0.5, 1),
          3,
          R(),
          [R.r(0.001, 0.004), R.r(0.7, 1), R.r(0, 0.3)],
          [0.8, 1, 0, 0],
        );
      }
      put(a, sx, sy + 0.01, sx, sy - Math.min(0.46, L0 * 1.4), spread + 0.01, st, 3, R(), [0.01, 1.0, 0], [0, 0, 0, 1]);
    }
    for (let i = 0; i < 46; i++) {
      const len = R.r(0.12, 0.35);
      seg(
        a,
        R(),
        R(),
        R.r(0, 3.14),
        len,
        R.r(0.02, 0.06),
        R.r(0.35, 1),
        5,
        [R.r(-0.08, 0.08), R.r(150, 400)],
        [0, 0, 1, 0],
      );
    }
    for (let i = 0; i < 90; i++) {
      const x = R(),
        y = R(),
        len = R.r(0.2, 0.45);
      put(a, x, y, x + R.g(0, 0.01), y - len, R.r(0.006, 0.025), R.r(0.4, 1), 3, R(), [0.01, 1.0, 0], [0, 0, 0, 1]);
    }
  }
  {
    const a = mkL();
    const walk = (x, y, ang, n, st, w, val, m, kind, jit, depth) => {
      for (let i = 0; i < n; i++) {
        ang += R.g(0, jit);
        const nx = x + Math.cos(ang) * st,
          ny = y + Math.sin(ang) * st;
        const t0 = Math.sin((Math.PI * i) / n) ** 0.6,
          t1 = Math.sin((Math.PI * (i + 1)) / n) ** 0.6;
        put(a, x, y, nx, ny, w, val, kind, R(), [0, Math.max(0.1, t0), Math.max(0.1, t1), m[0] ? 0 : 0.6], m);
        if (depth > 0 && R() < 0.12)
          walk(
            nx,
            ny,
            ang + R.pick([-1, 1]) * R.r(0.5, 1.1),
            Math.ceil(n * 0.5),
            st,
            w * 0.7,
            val,
            m,
            kind,
            jit,
            depth - 1,
          );
        x = nx;
        y = ny;
      }
    };
    for (let i = 0; i < 7; i++) walk(R(), R(), R() * 6.28, 40, 0.012, 0.0022, 1, [1, 0, 0, 0], 6, 0.35, 2);
    for (let i = 0; i < 46; i++) {
      const up = R() < 0.5;
      const fam = R() < 0.6 ? 0.6 : 2.3;
      walk(
        R(),
        R(),
        fam + R.g(0, 0.35),
        14,
        R.r(0.015, 0.03),
        R.r(0.012, 0.035),
        R.r(0.3, 1),
        up ? [0, 1, 0, 0] : [0, 0, 1, 0],
        6,
        0.07,
        0,
      );
    }
    for (let i = 0; i < 1500; i++)
      seg(a, R(), R(), R() * 6.28, R.r(0.005, 0.025), 0.0007, R.r(0.3, 1), 0, [R.g(0, 0.003), 0, 0.5], [0, 0, 0, 1]);
  }
  {
    const a = mkL(true);
    for (let i = 0; i < 60000; i++) {
      const r = R.logn(0.0017, 0.3);
      const t = R() * 6.28,
        e = r * R.r(0, 0.8);
      const x = R(),
        y = R();
      put(
        a,
        x,
        y,
        x + Math.cos(t) * e,
        y + Math.sin(t) * e,
        r,
        R(),
        7,
        R(),
        [0, 0.85, R.r(0.3, 1), R.r(0.7, 1.05) * (0.8 + r * 80)],
        [R(), 0, 0, 0],
      );
    }
  }
  {
    const a = mkL(true);
    for (let i = 0; i < 4000; i++) {
      const r = R.r(0.011, 0.015),
        t = R() * 6.28,
        e = r * R.r(2.2, 3.2);
      const x = R(),
        y = R();
      put(
        a,
        x,
        y,
        x + Math.cos(t) * e,
        y + Math.sin(t) * e,
        r,
        R(),
        8,
        R(),
        [0, R.g(0, 0.1), R.r(-0.2, 0.2), R.r(0.1, 0.65)],
        [R(), 0, 0, 0],
      );
    }
  }
  {
    const a = mkL();
    const C = clusters(12);
    for (let i = 0; i < 600; i++)
      seg(
        a,
        R(),
        R(),
        R.g(0, 0.03),
        R.r(0.05, 0.3),
        R.r(0.0006, 0.0015),
        R.r(0.3, 1),
        0,
        [0.002, 0.5, 0.5],
        [1, 0, 0, 0],
      );
    for (let i = 0; i < 120; i++) {
      const [x, y] = near(C);
      seg(
        a,
        x,
        y,
        1.57 + R.g(0, 0.5),
        R.r(0.04, 0.16),
        R.r(0.0008, 0.0016),
        R.r(0.5, 1),
        0,
        [0.003, 0.1, 0.2],
        [0, 1, 0, 0],
      );
    }
    const C2 = clusters(60).map((c) => [c[0], c[1], c[2] * 0.35, c[3], R.g(0, 0.5)]);
    for (let i = 0; i < 1800; i++) {
      const [x, y, c] = R() < 0.75 ? near(C2, 1.0) : [R(), R(), [0, 0, 0, R() * 0.6, R()]];
      const r = Math.min(0.008, R.logn(0.003, 0.55));
      const t = c[4] + R.g(0, 0.4),
        e = r * R.r(0.3, 3);
      put(
        a,
        x,
        y,
        x + Math.cos(t) * e + 1e-5,
        y + Math.sin(t) * e,
        r,
        0.3 + 0.7 * (c[3] * 0.3 + R() * 0.7),
        1,
        R(),
        [1.2, 0.7],
        [0, 0, 1, 0],
      );
    }
    for (let i = 0; i < 60; i++) dot(a, R(), R(), R.r(0.01, 0.04), R.r(0.3, 1), 4, [0.3, 0.0], [0, 0, 0, 1]);
  }
  {
    const a = mkL(true);
    for (let i = 0; i < 40000; i++) {
      const r = R.logn(0.0014, 0.3);
      const x = R(),
        y = R();
      put(a, x, y, x + r * 0.4, y, r, R(), 7, R(), [0, 0.6, 0.3, R.r(0.4, 1.0)], [R(), 0, 0, 0]);
    }
  }
  {
    const a = mkL();
    const C = clusters(8);
    for (let i = 0; i < 700; i++) {
      const [x, y] = R() < 0.6 ? near(C, 1.3) : [R(), R()];
      const r = Math.min(0.01, R.logn(0.0038, 0.5));
      const e = r > 0.008 ? r * R.r(0, 1.0) : 1e-5;
      put(a, x, y, x, y - e, r, 0.2 + 0.8 * R(), 1, R(), [0.2, 0.1], [-1, -(2 + Math.min(1, 0.25 + r * 70)), 0, 0]);
    }
  }
  {
    const a = mkL();
    const C = clusters(14);
    for (let i = 0; i < 7000; i++) {
      const cl = R() < 0.8;
      const [x, y, c] = cl ? near(C, 1.2) : [R(), R(), [0, 0, 0, R() * 0.6]];
      const r = Math.min(0.007, R.logn(0.002, 0.6));
      const th = Math.min(1, 0.3 + R() * 0.6 + r * 60);
      const rank = 0.1 + 0.9 * Math.min(1, c[3] * 0.6 + R() * 0.4);
      const el = R() < 0.3 ? r * R.r(0.5, 2.5) : 1e-5,
        ang = Math.atan2(y - c[1], x - c[0]) + R.g(0, 0.4);
      put(a, x, y, x + Math.cos(ang) * el, y + Math.sin(ang) * el, r, rank, 1, R(), [0.7, 0.35], [1 + th, -1.4, 0, 0]);
    }
    for (let s = 0; s < 30; s++) {
      const sx = R(),
        sy = R(),
        spread = R.r(0.01, 0.07),
        n = 3 + Math.floor(R() * 12),
        L0 = R.logn(0.16, 0.5),
        st = R.r(0.45, 1);
      for (let i = 0; i < n; i++) {
        const x = sx + R.g(0, spread),
          y = sy + R.g(0, 0.012);
        const len = Math.min(0.46, L0 * R.logn(1, 0.5));
        const w = Math.min(0.01, R.logn(0.004, 0.45));
        put(
          a,
          x,
          y,
          x + R.g(0, 0.006),
          y - len,
          w,
          1,
          9,
          R(),
          [R.r(0.002, 0.01), R.r(0, 0.6)],
          [0, 0, 0, 1 + Math.min(1, st * R.r(0.7, 1.3))],
        );
      }
      put(
        a,
        sx,
        sy + 0.01,
        sx + R.g(0, 0.01),
        sy - Math.min(0.46, L0 * 1.3),
        spread * 0.9 + 0.01,
        st,
        3,
        R(),
        [0.01, 1.0, 0],
        [0, 0, 1, 0],
      );
    }
    for (let i = 0; i < 60; i++) {
      const x = R(),
        y = R(),
        len = R.r(0.15, 0.45);
      put(a, x, y, x + R.g(0, 0.01), y - len, R.r(0.005, 0.02), R.r(0.3, 0.9), 3, R(), [0.01, 1.0, 0], [0, 0, 1, 0]);
    }
  }
  {
    const a = mkL();
    const Q = rng(4411);
    const arc = (x, y, r, hw, a0, sw, dens, val, m) =>
      put(a, x, y, x + 1e-5, y, r, val, 10, Q(), [hw, a0, sw, dens], m);
    for (let i = 0; i < 16; i++) {
      const x = Q(),
        y = Q(),
        r = Q.r(0.14, 0.3),
        a0 = Q() * 6.28,
        sw = Q.r(0.7, 1.6),
        st = Q.r(0.5, 1);
      const n = 1 + Math.floor(Q() * 3);
      for (let k = 0; k < n; k++)
        arc(
          x + Q.g(0, 0.02),
          y + Q.g(0, 0.02),
          Math.min(0.36, r + k * 0.05),
          Q.r(0.035, 0.07),
          a0 + k * 0.2,
          sw,
          Q.r(180, 420),
          st * Q.r(0.7, 1),
          [1, -3, 0, 0],
        );
    }
    for (let c = 0; c < 22; c++) {
      const x = Q(),
        y = Q(),
        r0 = Q.r(0.04, 0.16),
        a0 = Q() * 6.28,
        n = 8 + Math.floor(Q() * 30),
        st = Q.r(0.4, 1),
        spread = Q.r(0.01, 0.05);
      for (let i = 0; i < n; i++)
        arc(
          x + Q.g(0, spread),
          y + Q.g(0, spread),
          Math.max(0.02, r0 + Q.g(0, spread)),
          Q.r(0.0006, 0.0013),
          a0 + Q.g(0, 0.6),
          Q.r(0.4, 2.2),
          0,
          st * Q.r(0.3, 1),
          [0, 0, 1, 0],
        );
    }
    for (let i = 0; i < 500; i++)
      arc(Q(), Q(), Q.r(0.05, 0.3), Q.r(0.0006, 0.0011), Q() * 6.28, Q.r(0.1, 0.5), 0, Q.r(0.2, 0.8), [0, 0, 1, 0]);
    for (let i = 0; i < 70; i++) {
      const x = Q(),
        y = Q(),
        an = Q() < 0.6 ? Q.g(0.3, 0.25) : Q() * 3.14,
        len = Math.min(0.4, Q.logn(0.12, 0.6));
      const n = Q() < 0.4 ? 3 : 1;
      for (let k = 0; k < n; k++) {
        const ox = -Math.sin(an) * k * 0.006,
          oy = Math.cos(an) * k * 0.006,
          dx = (Math.cos(an) * len) / 2,
          dy = (Math.sin(an) * len) / 2;
        put(
          a,
          x + ox - dx,
          y + oy - dy,
          x + ox + dx,
          y + oy + dy,
          Q.r(0.0009, 0.002),
          Q.r(0.4, 1),
          0,
          Q(),
          [Q.g(0, len * 0.06), Q.r(0.1, 0.6), 0.2],
          [0, 0, 0, 1],
        );
      }
    }
  }
  {
    const a = mkL();
    const Q = rng(5521);
    const d = (x, y, r, val, kind, c, m) => put(a, x, y, x + 1e-5, y, r, val, kind, Q(), c, m);
    for (let i = 0; i < 26; i++) {
      const x = Q(),
        y = Q(),
        r = Math.min(0.13, Q.logn(0.05, 0.6)),
        st = Q.r(0.5, 1),
        an = Q() * 6.28;
      const n = 2 + Math.floor(Q() * 5);
      for (let k = 0; k < n; k++) {
        const o = r * Q.r(0, 1.3),
          aa = an + Q.g(0, 0.8);
        d(x + Math.cos(aa) * o, y + Math.sin(aa) * o, r * Q.r(0.4, 1), st * Q.r(0.6, 1), 1, [1.6, 0.5], [1, 0, 0, 0]);
      }
      d(x, y, r * 1.9, st, 4, [0.8, 0.0], [0, 0, 0, 1]);
      for (let k = 0; k < 40; k++) {
        const aa = an + Q.g(0, 1.2),
          o = r * (1 + Math.abs(Q.g(0, 1.6))),
          rr = Math.min(0.012, Q.logn(0.0035, 0.6)),
          e = rr * Q.r(0.2, 3);
        const px = x + Math.cos(aa) * o,
          py = y + Math.sin(aa) * o;
        put(a, px, py, px + Math.cos(aa) * e, py + Math.sin(aa) * e, rr, Q.r(0.5, 1), 1, Q(), [1.0, 0.3], [0, 0, 1, 0]);
      }
    }
    for (let i = 0; i < 60; i++)
      d(
        Q(),
        Q(),
        Math.min(0.1, Q.logn(0.025, 0.6)),
        Q.r(0.4, 1),
        2,
        [1.4, Q.r(0.1, 0.4), Q.r(0.05, 0.12)],
        [0, 1, 0, 0],
      );
    for (let i = 0; i < 1500; i++)
      d(Q(), Q(), Math.min(0.006, Q.logn(0.0022, 0.5)), Q.r(0.3, 1), 1, [0.8, 0.3], [0, 0, 1, 0]);
  }
  {
    const a = mkL();
    const Q = rng(6631);
    const d = (x, y, r, val, kind, c, m) => put(a, x, y, x + 1e-5, y, r, val, kind, Q(), c, m);
    for (let i = 0; i < 34; i++) {
      const r = Math.min(0.16, Q.logn(0.06, 0.55)),
        rank = 0.15 + 0.85 * Q(),
        st = Q.r(0.6, 1);
      d(Q(), Q(), r, rank, 11, [Q.r(0.03, 0.07), Q.r(0.6, 1.2), Q.r(0.35, 0.8)], [1 + st, -(2 + st), -1.4, 0]);
    }
    for (let c = 0; c < 16; c++) {
      const x = Q(),
        y = Q(),
        sp = Q.r(0.03, 0.1),
        n = 10 + Math.floor(Q() * 40);
      for (let i = 0; i < n; i++)
        d(x + Q.g(0, sp), y + Q.g(0, sp), Math.min(0.02, Q.logn(0.006, 0.6)), Q.r(0.4, 1), 1, [1.2, 0.5], [0, 0, 0, 1]);
    }
  }
  {
    const a = mkL();
    const Q = rng(7741);
    const sg = (x, y, an, len, hw, val, kind, c, m) => {
      const dx = (Math.cos(an) * len) / 2,
        dy = (Math.sin(an) * len) / 2;
      put(a, x - dx, y - dy, x + dx, y + dy, hw, val, kind, Q(), c, m);
    };
    for (let c = 0; c < 30; c++) {
      const x = Q(),
        y = Q(),
        an = Q() < 0.6 ? Q.g(0, 0.3) : Q() * 3.14,
        st = Q.r(0.5, 1),
        n = 3 + Math.floor(Q() * 8);
      for (let i = 0; i < n; i++)
        sg(
          x + Q.g(0, 0.04),
          y + Q.g(0, 0.04),
          an + Q.g(0, 0.12),
          Q.r(0.04, 0.2),
          Q.r(0.004, 0.02),
          st * Q.r(0.5, 1),
          5,
          [Q.g(0, 0.015), Q.r(250, 600)],
          [1, 0, 0, 0],
        );
      for (let i = 0; i < 8; i++)
        sg(
          x + Q.g(0, 0.06),
          y + Q.g(0, 0.06),
          an + Q.g(0, 0.3),
          Q.r(0.03, 0.25),
          Q.r(0.0008, 0.0022),
          Q.r(0.4, 1),
          0,
          [Q.g(0, 0.01), Q.r(0.2, 0.8), 0.3],
          [0, 1, 0, 0],
        );
      put(a, x, y, x + 1e-5, y, Q.r(0.06, 0.14), st, 4, Q(), [0.8, 0.1], [0, 0, 0, 1]);
    }
    for (let c = 0; c < 24; c++) {
      const x = Q(),
        y = Q(),
        sp = Q.r(0.04, 0.12);
      for (let i = 0; i < 160; i++) {
        const px = x + Q.g(0, sp),
          py = y + Q.g(0, sp);
        put(a, px, py, px + 1e-5, py, Q.r(0.0015, 0.004), Q.r(0.5, 1), 1, Q(), [0.6, 0.4], [0, 0, 1, 0]);
      }
    }
  }
  {
    const a = mkL();
    const Q = rng(8851);
    for (let s = 0; s < 22; s++) {
      const sx = Q(),
        sy = Q(),
        spread = Q.r(0.02, 0.1),
        n = 4 + Math.floor(Q() * 14),
        L0 = Q.r(0.15, 0.4),
        st = Q.r(0.5, 1);
      for (let i = 0; i < n; i++) {
        const x = sx + Q.g(0, spread),
          y = sy + Q.g(0, 0.015),
          len = Math.min(0.47, L0 * Q.logn(0.8, 0.5)),
          w = Math.min(0.008, Q.logn(0.0032, 0.5));
        put(
          a,
          x,
          y,
          x + Q.g(0, 0.006),
          y - len,
          w,
          st * Q.r(0.6, 1),
          9,
          Q(),
          [Q.r(0.002, 0.012), Q.r(0, 0.5)],
          [1, 0, 0, 0],
        );
      }
      put(
        a,
        sx,
        sy + 0.02,
        sx,
        sy - Math.min(0.47, L0 * 1.3),
        spread + 0.02,
        st,
        3,
        Q(),
        [0.015, 1.0, 0],
        [0, 1, 0, 0],
      );
    }
    for (let s = 0; s < 12; s++) {
      const sx = Q(),
        sy = Q(),
        spread = Q.r(0.03, 0.12),
        n = 6 + Math.floor(Q() * 16),
        L0 = Q.r(0.1, 0.35);
      for (let i = 0; i < n; i++) {
        const x = sx + Q.g(0, spread),
          y = sy + Q.g(0, 0.02),
          len = Math.min(0.45, L0 * Q.logn(0.8, 0.5));
        put(
          a,
          x,
          y,
          x + Q.g(0, 0.01),
          y - len,
          Q.r(0.003, 0.014),
          Q.r(0.4, 1),
          3,
          Q(),
          [Q.r(0.004, 0.015), Q.r(0.6, 1), 0.3],
          [0, 0, 1, 0],
        );
      }
      for (let i = 0; i < 120; i++) {
        const x = sx + Q.g(0, spread * 1.2),
          y = sy - Math.abs(Q.g(0, L0 * 0.5));
        put(
          a,
          x,
          y,
          x + 1e-5,
          y,
          Math.min(0.015, Q.logn(0.005, 0.5)),
          Q.r(0.4, 1),
          2,
          Q(),
          [0.8, Q.r(0.2, 0.7), 0.15],
          [0, 0, 0, 1],
        );
      }
    }
  }
  {
    const a = mkL();
    const Q = rng(9961);
    const sg = (x, y, an, len, hw, val, kind, c, m) => {
      const dx = (Math.cos(an) * len) / 2,
        dy = (Math.sin(an) * len) / 2;
      put(a, x - dx, y - dy, x + dx, y + dy, hw, val, kind, Q(), c, m);
    };
    for (let c = 0; c < 6; c++) {
      const x = Q(),
        y = Q(),
        an = 1.57 + Q.g(0, 0.6),
        n = 8 + Math.floor(Q() * 22);
      for (let i = 0; i < n; i++)
        sg(
          x + Q.g(0, 0.06),
          y + Q.g(0, 0.05),
          an + Q.g(0, 0.25),
          Q.r(0.05, 0.2),
          Q.r(0.0012, 0.0028),
          Q.r(0.5, 1),
          0,
          [0.004, 0.15, 0.2],
          [1, 0, 0, 0],
        );
    }
    for (let i = 0; i < 30; i++)
      sg(
        Q(),
        Q(),
        Q() * 3.14,
        Q.r(0.06, 0.25),
        Q.r(0.001, 0.0022),
        Q.r(0.3, 0.8),
        0,
        [Q.g(0, 0.01), 0.4, 0.3],
        [1, 0, 0, 0],
      );
    for (let i = 0; i < 26; i++) {
      const len = Q.r(0.12, 0.42);
      sg(Q(), Q(), Q.g(0, 0.03), len, Q.r(0.0015, 0.004), Q.r(0.6, 1), 0, [Q.g(0, 0.006), 0.25, 0.4], [0, 1, 0, 0]);
    }
    for (let i = 0; i < 35; i++)
      sg(Q(), Q(), Q.g(0, 0.08), Q.r(0.02, 0.08), Q.r(0.002, 0.006), Q.r(0.3, 0.8), 1, [1.2, 0.5], [0, 1, 0, 0]);
    for (let i = 0; i < 7; i++) {
      const x = Q(),
        y = Q();
      put(a, x, y, x + 1e-5, y, Q.r(0.06, 0.11), Q.r(0.6, 1), 10, Q(), [0.004, Q() * 6, Q.r(3, 6), 0], [0, 0, 1, 0]);
    }
    for (let i = 0; i < 10; i++) {
      const x = Q(),
        y = Q();
      put(a, x, y, x + 1e-5, y, Q.r(0.008, 0.03), Q.r(0.6, 1), 4, Q(), [0.7, 0.3], [0, 0, 1, 0]);
    }
    for (let i = 0; i < 22; i++) {
      const x = Q(),
        y = Q(),
        r = Q.r(0.03, 0.1),
        st = Q.r(0.5, 1),
        len = r * Q.r(1, 3);
      put(a, x, y, x + len, y + Q.g(0, 0.01), r, st, 4, Q(), [0.9, 0.2], [0, 0, 0, 1]);
    }
  }
  return L;
}

const SIZE = 1024;
const EXTRA = { terry: 0.2, burlap: 0.3 };

export async function makeTextures(device) {
  const names = [...MATS, ...Object.keys(EXTRA)];
  const NL = names.length,
    NM = K.filter((m) => !m.into).length,
    mips = Math.log2(SIZE) + 1;
  const TU = GPUTextureUsage;
  const usage = TU.TEXTURE_BINDING | TU.COPY_DST | TU.COPY_SRC | TU.RENDER_ATTACHMENT;
  const A = device.createTexture({
    label: 'surfA',
    size: [SIZE, SIZE, NL],
    format: 'rgba8unorm-srgb',
    mipLevelCount: mips,
    usage,
    viewFormats: ['rgba8unorm'],
  });
  const B = device.createTexture({
    label: 'surfB',
    size: [SIZE, SIZE, NL],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: usage | TU.STORAGE_BINDING,
  });
  const Mt = device.createTexture({
    label: 'surfM',
    size: [SIZE, SIZE, NM],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: usage | TU.STORAGE_BINDING,
  });
  const tmp = [];
  const T = (d) => {
    const t = device.createTexture(d);
    tmp.push(t);
    return t;
  };
  const Bf = (d) => {
    const b = device.createBuffer(d);
    tmp.push(b);
    return b;
  };
  const mod = (code, label) => device.createShaderModule({ code, label });
  const cp = (code, entryPoint, layout = 'auto') =>
    device.createComputePipelineAsync({ layout, compute: { module: mod(code, entryPoint), entryPoint } });
  const layers = inkLayers(rng);
  const ink = T({
    size: [SIZE, SIZE, layers.length],
    format: 'rgba16float',
    usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT,
  });
  const dep = T({ size: [SIZE, SIZE], format: 'depth32float', usage: TU.RENDER_ATTACHMENT });
  const im = mod(INK, 'ink');
  const mx = { srcFactor: 'one', dstFactor: 'one', operation: 'max' };
  const pInk = device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: im, entryPoint: 'vs' },
    fragment: { module: im, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: { color: mx, alpha: mx } }] },
  });
  const pSol = device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: im, entryPoint: 'vs' },
    fragment: { module: im, entryPoint: 'fsolid', targets: [{ format: 'rgba16float' }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const C = GPUShaderStage.COMPUTE;
  const gl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } },
      { binding: 1, visibility: C, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: C, sampler: {} },
      { binding: 3, visibility: C, storageTexture: { format: 'rgba16float' } },
      { binding: 4, visibility: C, storageTexture: { format: 'rgba16float' } },
    ],
  });
  const gpl = device.createPipelineLayout({ bindGroupLayouts: [gl] });
  const jobs = [];
  names.forEach((n, i) => {
    const m = M[n] || M.plain;
    jobs.push({ i, n, m, mask: false });
  });
  K.forEach((m, i) => jobs.push({ i, n: 'k' + i, m, mask: true }));
  const G = 4,
    groups = [];
  for (let s = 0; s < jobs.length; s += G) {
    const js = jobs.slice(s, s + G);
    let code = COMMON;
    js.forEach((j, k) => {
      code += j.mask ? `fn f${k}(p: vec2f) -> vec4f {${j.m.body}}\n` : `fn f${k}(p: vec2f) -> O {${j.m.body}}\n`;
    });
    code += `@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {\n let p = (vec2f(id.xy) + 0.5) / u.size; let c = vec2i(id.xy);\n switch u.seed {\n`;
    js.forEach((j, k) => {
      code += j.mask
        ? `case ${k}u: { textureStore(o0, c, f${k}(p)); textureStore(o1, c, vec4f(0)); }\n`
        : `case ${k}u: { let o = f${k}(p); textureStore(o0, c, vec4f(o.c, o.h)); textureStore(o1, c, vec4f(o.r, o.cav, o.t)); }\n`;
    });
    code += `default: {} } }`;
    js.forEach((j, k) => {
      j.k = k;
      j.g = groups.length;
    });
    groups.push(cp(code, 'main', gpl));
  }
  const pl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } },
      { binding: 1, visibility: C, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: C, texture: { sampleType: 'unfilterable-float' } },
      { binding: 3, visibility: C, storageTexture: { format: 'rgba8unorm', viewDimension: '2d-array' } },
      { binding: 4, visibility: C, storageTexture: { format: 'rgba8unorm', viewDimension: '2d-array' } },
      { binding: 5, visibility: C, buffer: { type: 'storage' } },
      { binding: 6, visibility: C, buffer: { type: 'storage' } },
    ],
  });
  const ppl = device.createPipelineLayout({ bindGroupLayouts: [pl] });
  const pm = mod(POST, 'post');
  const pp = (e) => device.createComputePipelineAsync({ layout: ppl, compute: { module: pm, entryPoint: e } });
  const [pi, ps, gp, pH, pC, pR, pM, ...pMip] = await Promise.all([
    pInk,
    pSol,
    Promise.all(groups),
    pp('histo'),
    pp('cdf'),
    pp('resolve'),
    pp('resolveM'),
    ...[0, 1, 2].map((m) => cp(`const MODE = ${m};\n` + MIP, 'mip')),
  ]);
  let enc = device.createCommandEncoder();
  layers.forEach((L, i) => {
    const data = new Float32Array(L);
    const buf = Bf({ size: Math.max(64, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buf, 0, data);
    const p = L.solid ? ps : pi;
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: ink.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        },
      ],
      ...(L.solid
        ? {
            depthStencilAttachment: {
              view: dep.createView(),
              depthLoadOp: 'clear',
              depthClearValue: 1,
              depthStoreOp: 'discard',
            },
          }
        : {}),
    });
    pass.setPipeline(p);
    pass.setBindGroup(
      0,
      device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }] }),
    );
    pass.draw(6, (data.length / 16) * 4);
    pass.end();
  });
  device.queue.submit([enc.finish()]);
  const smp = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
  });
  const st = TU.STORAGE_BINDING | TU.TEXTURE_BINDING;
  const t0 = T({ size: [SIZE, SIZE], format: 'rgba16float', usage: st }),
    t1 = T({ size: [SIZE, SIZE], format: 'rgba16float', usage: st });
  const scr = T({ size: [SIZE, SIZE, 1], format: 'rgba8unorm', mipLevelCount: mips, usage: st | TU.COPY_SRC });
  const hist = Bf({ size: (4 * 1024 + 4) * 4, usage: GPUBufferUsage.STORAGE });
  const lut = Bf({ size: (4 * 1025 + 4) * 4, usage: GPUBufferUsage.STORAGE });
  const ub = Bf({ size: 256 * jobs.length * 2, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ud = new ArrayBuffer(256 * jobs.length * 2);
  const setU = (slot, layer, tile, depth, seed, mode, p0, p1) => {
    const o = slot * 256;
    const U32 = new Uint32Array(ud, o, 8),
      F = new Float32Array(ud, o, 8);
    U32[0] = layer;
    F[1] = SIZE;
    F[2] = tile;
    F[3] = depth;
    U32[4] = seed;
    U32[5] = mode;
    F[6] = p0;
    F[7] = p1;
    return { buffer: ub, offset: o, size: 32 };
  };
  const v0 = t0.createView(),
    v1 = t1.createView(),
    iv = ink.createView({ dimension: '2d-array' });
  const lvl = (t, m, l0 = 0, n) =>
    t.createView({
      dimension: '2d-array',
      baseMipLevel: m,
      mipLevelCount: 1,
      baseArrayLayer: l0,
      ...(n ? { arrayLayerCount: n } : {}),
    });
  const mipBG = (p, t, m) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: lvl(t, m - 1) },
        { binding: 1, resource: lvl(t, m) },
      ],
    });
  const scrBG = [];
  for (let m = 1; m < mips; m++) scrBG.push(mipBG(pMip[0], scr, m));
  const doMips = (e, p, bgs, n) => {
    const pass = e.beginComputePass();
    pass.setPipeline(p);
    for (let m = 1; m < mips; m++) {
      const w = Math.ceil((SIZE >> m) / 8);
      pass.setBindGroup(0, bgs[m - 1]);
      pass.dispatchWorkgroups(w, w, n);
    }
    pass.end();
  };
  const plan = jobs.map((j, s) => {
    const def = MATDEF[j.n];
    const tile = def ? def.tile : EXTRA[j.n] || 1;
    const gU = setU(s * 2, j.i, tile, 1, j.k, 0, 0, 0);
    let pU;
    if (j.mask)
      pU = setU(
        s * 2 + 1,
        j.m.into ? 0 : j.i,
        1,
        1,
        0,
        j.m.eq.reduce((a, c) => a | (1 << c), 0),
        j.m.nrm || 0,
        j.m.into ? -1 : 0,
      );
    else pU = setU(s * 2 + 1, 0, tile, j.m.depth, 0, 0, j.m.cav, def && def.fixed ? 0 : 1);
    const gb = device.createBindGroup({
      layout: gl,
      entries: [gU, iv, smp, v0, v1].map((resource, binding) => ({ binding, resource })),
    });
    const pb = device.createBindGroup({
      layout: pl,
      entries: [
        pU,
        v0,
        v1,
        j.mask && !j.m.into ? lvl(Mt, 0) : lvl(scr, 0),
        j.m.into ? lvl(B, 0, names.indexOf(j.m.into), 1) : j.mask ? lvl(scr, 0) : lvl(B, 0, j.i, 1),
        { buffer: hist },
        { buffer: lut },
      ].map((resource, binding) => ({ binding, resource })),
    });
    return { j, gb, pb };
  });
  device.queue.writeBuffer(ub, 0, ud);
  const W = SIZE / 8;
  enc = device.createCommandEncoder();
  plan.forEach(({ j, gb, pb }, s) => {
    const pass = enc.beginComputePass();
    pass.setPipeline(gp[j.g]);
    pass.setBindGroup(0, gb);
    pass.dispatchWorkgroups(W, W);
    pass.setBindGroup(0, pb);
    pass.setPipeline(pH);
    pass.dispatchWorkgroups(W, W);
    pass.setPipeline(pC);
    pass.dispatchWorkgroups(1);
    pass.setPipeline(j.mask ? pM : pR);
    pass.dispatchWorkgroups(W, W);
    pass.end();
    if (!j.mask || j.m.into) {
      const L = j.mask ? names.indexOf(j.m.into) : j.i;
      doMips(enc, pMip[0], scrBG, 1);
      for (let m = 0; m < mips; m++)
        enc.copyTextureToTexture({ texture: scr, mipLevel: m }, { texture: A, mipLevel: m, origin: [0, 0, L] }, [
          SIZE >> m,
          SIZE >> m,
          1,
        ]);
    }
    if (s % 8 === 7) {
      device.queue.submit([enc.finish()]);
      enc = device.createCommandEncoder();
    }
  });
  const chain = (p, t) => {
    const b = [];
    for (let m = 1; m < mips; m++) b.push(mipBG(p, t, m));
    return b;
  };
  doMips(enc, pMip[1], chain(pMip[1], B), NL);
  doMips(enc, pMip[2], chain(pMip[2], Mt), NM);
  device.queue.submit([enc.finish()]);
  device.queue.onSubmittedWorkDone().then(
    () => {
      for (const t of tmp) t.destroy();
    },
    () => {},
  );
  return { A, B, M: Mt };
}

export const TEX_SIZE = SIZE;
export const TEX_EXTRA = Object.fromEntries(Object.keys(EXTRA).map((n, i) => [n, MATS.length + i]));
