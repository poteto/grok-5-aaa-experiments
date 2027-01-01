//
//
const F = 'texture-compression-bc';
export function wantBC() {
  const P = globalThis.GPUAdapter?.prototype;
  if (!P || P.__bc) return;
  P.__bc = 1;
  const rd = P.requestDevice;
  P.requestDevice = function (d = {}, ...r) {
    try {
      if (this.features.has(F) && !(d.requiredFeatures || []).includes(F))
        d = { ...d, requiredFeatures: [...(d.requiredFeatures || []), F] };
    } catch {}
    return rd.call(this, d, ...r);
  };
}
export const bcReady = (dev) => !!dev?.features?.has?.(F);
//
const FMT = {
  bc7: ['bc7-rgba-unorm', 16, 0],
  bc5: ['bc5-rg-unorm', 16, 1],
  bc4: ['bc4-r-unorm', 8, 2],
  r8: ['r8unorm', 16, 3],
};
/*                                   */
export const bcBytes = (f, w, h, l, m) => {
  let n = 0;
  for (let i = 0; i < m; i++) {
    const x = Math.max(1, w >> i),
      y = Math.max(1, h >> i);
    n += (f === 'r8' ? x * y : f === 'rgba8' ? x * y * 4 : Math.ceil(x / 4) * Math.ceil(y / 4) * FMT[f][1]) * l;
  }
  return n;
};
export const bcTexture = (dev, f, w, h, layers, mips) =>
  dev.createTexture({
    label: 'flite ' + f,
    size: [w, h, layers],
    format: FMT[f][0],
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });

const CODE = /*wgsl*/ `
struct U { w: vec4f, n: vec4u, m: vec4u };
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> u: U;
var<private> px: array<vec4f, 16>;
var<private> ix: array<u32, 16>;
var<private> ia: array<u32, 16>;
var<private> o: vec4u;
var<private> at: u32;
var<private> cw: vec4f;
fn put(v: u32, n: u32) { let i = at >> 5u; let s = at & 31u; o[i] |= v << s; if (s + n > 32u) { o[i + 1u] |= v >> (32u - s); } at += n; }
fn wt(i: u32, n: u32) -> f32 {
  if (n == 4u) { var t = array<f32, 4>(0.0, 21.0, 43.0, 64.0); return t[i] / 64.0; }
  if (n == 8u) { var t = array<f32, 8>(0.0, 9.0, 18.0, 27.0, 37.0, 46.0, 55.0, 64.0); return t[i] / 64.0; }
  var t = array<f32, 16>(0.0, 4.0, 9.0, 13.0, 17.0, 21.0, 26.0, 30.0, 34.0, 38.0, 43.0, 47.0, 51.0, 55.0, 60.0, 64.0); return t[i] / 64.0;
}
struct E { a: vec4f, b: vec4f };
// endpoints along the main axis of the block
fn axis(m: vec4f) -> E {
  var mu = vec4f(0.0); var lo = vec4f(255.0); var hi = vec4f(0.0);
  for (var i = 0; i < 16; i++) { mu += px[i]; lo = min(lo, px[i]); hi = max(hi, px[i]); }
  mu /= 16.0;
  var c0 = vec4f(0.0); var c1 = c0; var c2 = c0; var c3 = c0;
  for (var i = 0; i < 16; i++) { let d = (px[i] - mu) * m; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; c3 += d * d.w; }
  let M = mat4x4f(c0, c1, c2, c3);
  var v = (hi - lo) * m + vec4f(0.01, 0.013, 0.017, 0.019) * m;
  var best = c0; var bl = dot(c0, c0);
  if (dot(c1, c1) > bl) { best = c1; bl = dot(c1, c1); } if (dot(c2, c2) > bl) { best = c2; bl = dot(c2, c2); } if (dot(c3, c3) > bl) { best = c3; bl = dot(c3, c3); }
  if (bl > 1e-6) { v = best; }
  for (var k = 0; k < 5; k++) { v = M * v; let l = length(v); if (l < 1e-6) { break; } v /= l; }
  var t0 = 1e9; var t1 = -1e9;
  for (var i = 0; i < 16; i++) { let t = dot((px[i] - mu) * m, v); t0 = min(t0, t); t1 = max(t1, t); }
  let s = v / max(m, vec4f(1e-3));
  return E(clamp(mu + s * t0, vec4f(0.0), vec4f(255.0)), clamp(mu + s * t1, vec4f(0.0), vec4f(255.0)));
}
fn pick(e: E, n: u32, m: vec4f) -> f32 {
  let d = (e.b - e.a) * m; let k = f32(n - 1u) / max(dot(d, d), 1e-6); var err = 0.0;
  for (var i = 0; i < 16; i++) {
    let q = u32(clamp(round(dot((px[i] - e.a) * m, d) * k), 0.0, f32(n - 1u))); ix[i] = q;
    let r = (mix(e.a, e.b, wt(q, n)) - px[i]) * m; err += dot(r, r);
  }
  return err;
}
fn fit(e: E, n: u32) -> E {
  var aa = 0.0; var bb = 0.0; var ab = 0.0; var ax = vec4f(0.0); var bx = ax;
  for (var i = 0; i < 16; i++) { let b = wt(ix[i], n); let a = 1.0 - b; aa += a * a; bb += b * b; ab += a * b; ax += a * px[i]; bx += b * px[i]; }
  let det = aa * bb - ab * ab; if (abs(det) < 1e-4) { return e; }
  return E(clamp((ax * bb - bx * ab) / det, vec4f(0.0), vec4f(255.0)), clamp((bx * aa - ax * ab) / det, vec4f(0.0), vec4f(255.0)));
}
// 7 bits and a shared low bit
fn q6(v: vec4f) -> vec4f {
  let a = clamp(round(v / 2.0), vec4f(0.0), vec4f(127.0)) * 2.0; let b = clamp(round((v - 1.0) / 2.0), vec4f(0.0), vec4f(127.0)) * 2.0 + 1.0;
  let da = (a - v) * cw; let db = (b - v) * cw; return select(a, b, dot(db, db) < dot(da, da));
}
fn mode6() -> f32 {
  var e = axis(cw); var q = E(q6(e.a), q6(e.b)); var err = pick(q, 16u, cw);
  for (var k = 0; k < 2; k++) {
    let f = fit(q, 16u); let g = E(q6(f.a), q6(f.b)); let e2 = pick(g, 16u, cw);
    if (e2 < err) { q = g; err = e2; } else { err = pick(q, 16u, cw); break; }
  }
  if (ix[0] >= 8u) { q = E(q.b, q.a); for (var i = 0; i < 16; i++) { ix[i] = 15u - ix[i]; } }
  o = vec4u(0u); at = 0u; put(64u, 7u);
  let A = vec4u(q.a); let B = vec4u(q.b);
  for (var c = 0; c < 4; c++) { put(A[c] >> 1u, 7u); put(B[c] >> 1u, 7u); }
  put(A.x & 1u, 1u); put(B.x & 1u, 1u);
  put(ix[0], 3u); for (var i = 1; i < 16; i++) { put(ix[i], 4u); }
  return err;
}
fn rot(v: vec4f, r: u32) -> vec4f { if (r == 1u) { return v.agbr; } if (r == 2u) { return v.rabg; } if (r == 3u) { return v.rgab; } return v; }
fn ex(v: vec4f, bits: f32) -> vec4f { let s = exp2(8.0 - bits); return v * s + floor(v / exp2(2.0 * bits - 8.0)); }
fn qn(v: vec4f, bits: f32) -> vec4f { return clamp(round(v / 255.0 * (exp2(bits) - 1.0)), vec4f(0.0), vec4f(exp2(bits) - 1.0)); }
// modes 4 and 5: three channels on one axis, the fourth on its own
fn mode45(r: u32, five: bool, sel: bool) -> f32 {
  for (var i = 0; i < 16; i++) { px[i] = rot(px[i], r); }
  let w = rot(cw, r); let m = vec4f(w.rgb, 0.0); let ma = vec4f(0.0, 0.0, 0.0, max(w.a, 1e-3));
  let cb = select(5.0, 7.0, five); let ab = select(6.0, 8.0, five);
  let nc = select(4u, 8u, sel); let na = select(select(8u, 4u, sel), 4u, five);
  var lo = 255.0; var hi = 0.0; for (var i = 0; i < 16; i++) { lo = min(lo, px[i].a); hi = max(hi, px[i].a); }
  var qa = vec2f(qn(vec4f(lo), ab).x, qn(vec4f(hi), ab).x);
  var ea = E(vec4f(ex(vec4f(qa.x), ab).x), vec4f(ex(vec4f(qa.y), ab).x));
  var erra = pick(ea, na, ma);
  { let f = fit(ea, na); let g = vec2f(qn(f.a, ab).x, qn(f.b, ab).x); let eg = E(vec4f(ex(vec4f(g.x), ab).x), vec4f(ex(vec4f(g.y), ab).x)); let e2 = pick(eg, na, ma);
    if (e2 < erra) { qa = g; erra = e2; } else { erra = pick(ea, na, ma); } }
  if (ia_flip(na)) { qa = qa.yx; }
  ia = ix;
  let e = axis(m); var A = qn(e.a, cb); var B = qn(e.b, cb); var q = E(ex(A, cb), ex(B, cb)); var err = pick(q, nc, m);
  { let f = fit(q, nc); let A2 = qn(f.a, cb); let B2 = qn(f.b, cb); let g = E(ex(A2, cb), ex(B2, cb)); let e2 = pick(g, nc, m);
    if (e2 < err) { A = A2; B = B2; err = e2; } else { err = pick(q, nc, m); } }
  if (ia_flip(nc)) { let t = A; A = B; B = t; }
  for (var i = 0; i < 16; i++) { px[i] = rot(px[i], r); }
  o = vec4u(0u); at = 0u;
  if (five) { put(32u, 6u); put(r, 2u); } else { put(16u, 5u); put(r, 2u); put(select(0u, 1u, sel), 1u); }
  let nb = u32(cb); for (var c = 0; c < 3; c++) { put(u32(A[c]), nb); put(u32(B[c]), nb); }
  put(u32(qa.x), u32(ab)); put(u32(qa.y), u32(ab));
  if (sel) { put(ia[0], 1u); for (var i = 1; i < 16; i++) { put(ia[i], 2u); } put(ix[0], 2u); for (var i = 1; i < 16; i++) { put(ix[i], 3u); } }
  else { put(ix[0], 1u); for (var i = 1; i < 16; i++) { put(ix[i], 2u); } put(ia[0], na / 4u); for (var i = 1; i < 16; i++) { put(ia[i], na / 4u + 1u); } }
  return err + erra;
}
fn ia_flip(n: u32) -> bool { if (ix[0] < n / 2u) { return false; } for (var i = 0; i < 16; i++) { ix[i] = n - 1u - ix[i]; } return true; }

// one channel in eight levels (BC4); returns the 64-bit block
var<private> v1: array<f32, 16>;
var<private> i1: array<u32, 16>;
fn pal(a: f32, b: f32, k: u32) -> f32 {
  if (k == 0u) { return a; } if (k == 1u) { return b; }
  if (a > b) { let t = f32(k - 1u); return ((7.0 - t) * a + t * b) / 7.0; }
  if (k == 6u) { return 0.0; } if (k == 7u) { return 255.0; }
  let t = f32(k - 1u); return ((5.0 - t) * a + t * b) / 5.0;
}
fn pick1(a: f32, b: f32) -> f32 {
  var err = 0.0;
  for (var i = 0; i < 16; i++) {
    let v = v1[i]; var k = 0u; var e = 1e9;
    if (a > b) {
      let t = u32(clamp(round((a - v) / (a - b) * 7.0), 0.0, 7.0)); k = select(select(t + 1u, 1u, t == 7u), 0u, t == 0u);
      let d = pal(a, b, k) - v; e = d * d;
    } else {
      let t = u32(clamp(round((v - a) / max(b - a, 1e-3) * 5.0), 0.0, 5.0)); k = select(select(t + 1u, 1u, t == 5u), 0u, t == 0u);
      var d = pal(a, b, k) - v; e = d * d;
      d = v; if (d * d < e) { e = d * d; k = 6u; } d = 255.0 - v; if (d * d < e) { e = d * d; k = 7u; }
    }
    i1[i] = k; err += e;
  }
  return err;
}
fn pack1(a: f32, b: f32) -> vec2u {
  var r = vec2u(u32(a) | (u32(b) << 8u), 0u);
  for (var i = 0u; i < 16u; i++) { let s = 16u + 3u * i; if (s < 32u) { r.x |= i1[i] << s; if (s > 29u) { r.y |= i1[i] >> (32u - s); } } else { r.y |= i1[i] << (s - 32u); } }
  return r;
}
fn bc4(c: i32) -> vec2u {
  var lo = 255.0; var hi = 0.0; var lo2 = 255.0; var hi2 = 0.0;
  for (var i = 0; i < 16; i++) { let v = px[i][c]; v1[i] = v; lo = min(lo, v); hi = max(hi, v); if (v > 0.0 && v < 255.0) { lo2 = min(lo2, v); hi2 = max(hi2, v); } }
  if (lo == hi) { for (var i = 0; i < 16; i++) { i1[i] = 0u; } return pack1(lo, lo); }
  var err = pick1(hi, lo); var best = pack1(hi, lo);
  for (var k = 0; k < 2; k++) {
    if (err < 4.0) { break; }
    var aa = 0.0; var bb = 0.0; var ab = 0.0; var ax = 0.0; var bx = 0.0;
    for (var i = 0; i < 16; i++) { let q = i1[i]; let t = select(select(f32(q) - 1.0, 7.0, q == 1u), 0.0, q == 0u) / 7.0; let s = 1.0 - t; aa += s * s; bb += t * t; ab += s * t; ax += s * v1[i]; bx += t * v1[i]; }
    let det = aa * bb - ab * ab; if (det < 1e-4) { break; }
    let a = clamp(round((ax * bb - bx * ab) / det), 0.0, 255.0); let b = clamp(round((bx * aa - ax * ab) / det), 0.0, 255.0);
    if (a <= b) { break; }
    let e = pick1(a, b); if (e < err) { err = e; best = pack1(a, b); } else { break; }
  }
  if ((lo == 0.0 || hi == 255.0) && err > 4.0) {
    if (lo2 > hi2) { lo2 = 0.0; hi2 = 0.0; }
    let e = pick1(lo2, hi2); if (e < err) { err = e; best = pack1(lo2, hi2); }
  }
  return best;
}
var<private> best: vec4u;
var<private> berr: f32;
fn keep(e: f32) { if (e < berr) { berr = e; best = o; } }
fn ch(v: vec4f, v2: vec4f, c: u32) -> f32 {
  if (c < 4u) { return v[c]; } if (c < 8u) { return v2[c - 4u]; }
  if (c == 10u) { return round(dot(v.rgb, vec3f(0.375, 0.375, 0.25))); }
  return select(0.0, 255.0, c == 9u);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.n.x || g.y >= u.n.y) { return; }
  let dim = vec2i(textureDimensions(src)) - 1;
  cw = u.w; let mode = u.m.x; let f = u.m.y; let two = u.m.z == 2u; let sw = u.m.w;
  let l = i32(g.z * u.m.z); let o0 = vec2i(g.xy) * 4;
  if (f == 3u) {
    for (var j = 0; j < 4; j++) { var r = 0u; for (var i = 0; i < 4; i++) { r |= u32(round(textureLoad(src, min(o0 + vec2i(i, j), dim), l, 0)[sw & 3u] * 255.0)) << (u32(i) * 8u); } dst[((g.z * u.n.y + g.y) * 4u + u32(j)) * u.n.z + g.x] = r; }
    return;
  }
  for (var i = 0; i < 16; i++) {
    let q = min(o0 + vec2i(i & 3, i >> 2), dim);
    let v = round(textureLoad(src, q, l, 0) * 255.0); var v2 = vec4f(0.0);
    if (two) { v2 = round(textureLoad(src, q, l + 1, 0) * 255.0); }
    px[i] = vec4f(ch(v, v2, sw & 15u), ch(v, v2, (sw >> 4u) & 15u), ch(v, v2, (sw >> 8u) & 15u), ch(v, v2, sw >> 12u));
  }
  let idx = (g.z * u.n.y + g.y) * u.n.z + g.x;
  if (f == 2u) { let a = bc4(0); dst[idx * 2u] = a.x; dst[idx * 2u + 1u] = a.y; return; }
  if (f == 1u) { best = vec4u(bc4(0), bc4(1)); }
  else {
    berr = mode6(); best = o;
    if (mode > 0u && berr > 200.0) {
      let r0 = select((mode & 7u) & 3u, 0u, (mode & 7u) == 5u); let r1 = select(r0, 3u, (mode & 7u) == 5u);
      for (var r = r0; r <= r1; r++) { keep(mode45(r, true, false)); keep(mode45(r, false, false)); keep(mode45(r, false, true)); }
    }
  }
  dst[idx * 4u] = best.x; dst[idx * 4u + 1u] = best.y; dst[idx * 4u + 2u] = best.z; dst[idx * 4u + 3u] = best.w;
}`;

const cache = new WeakMap();
function state(dev) {
  let s = cache.get(dev);
  if (s) return s;
  const C = GPUShaderStage.COMPUTE;
  const l = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: C, buffer: { type: 'storage' } },
      { binding: 2, visibility: C, buffer: { type: 'uniform' } },
    ],
  });
  const desc = {
    label: 'brisk-flite',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [l] }),
    compute: { module: dev.createShaderModule({ label: 'brisk-flite', code: CODE }), entryPoint: 'main' },
  };
  s = { l, desc, p: null, buf: null, old: [], us: new Map(), err: '' };
  dev.createComputePipelineAsync(desc).then(
    (p) => {
      s.p ||= p;
    },
    (e) => {
      s.err = String(e?.message || e);
    },
  );
  cache.set(dev, s);
  return s;
}
/*                                                                         */
export const bcWarm = (dev) => (bcReady(dev) ? state(dev).err : 'no bc');

/*                                                                               
                                                                                                      
                                          */
export function bcEncode(dev, enc, src, srcMip, dst, dstMip, P, { n = 1, step = 1, dstLayer = 0, dstY = 0 } = {}) {
  const s = state(dev);
  s.p ||= dev.createComputePipeline(s.desc);
  const W = Math.max(1, src.width >> srcMip),
    H = Math.max(1, src.height >> srcMip),
    f = FMT[P.f][2];
  const bw = Math.ceil(W / 4),
    bh = Math.ceil(H / 4),
    B = [16, 16, 8, 4][f],
    al = 256 / B,
    stride = Math.ceil(bw / al) * al,
    rh = f === 3 ? bh * 4 : bh,
    size = stride * rh * n * B;
  if (!s.buf || s.buf.size < size) {
    if (s.buf) s.old.push(s.buf);
    s.buf = dev.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  }
  const sw = P.ch.reduce((a, c, i) => a | (c << (i * 4)), 0),
    w = P.w || [1, 1, 1, 1],
    key = [bw, bh, f, P.rot || 0, step, sw, ...w].join();
  let ub = s.us.get(key);
  if (!ub) {
    const a = new ArrayBuffer(48);
    new Float32Array(a).set(w);
    new Uint32Array(a).set([bw, bh, stride, 0, P.rot || 0, f, step, sw], 4);
    ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(ub, 0, a);
    s.us.set(key, ub);
  }
  const view = src.createView({
    dimension: '2d-array',
    baseMipLevel: srcMip,
    mipLevelCount: 1,
    arrayLayerCount: n * step,
  });
  const g = dev.createBindGroup({
    layout: s.l,
    entries: [
      { binding: 0, resource: view },
      { binding: 1, resource: { buffer: s.buf } },
      { binding: 2, resource: { buffer: ub } },
    ],
  });
  const p = enc.beginComputePass();
  p.setPipeline(s.p);
  p.setBindGroup(0, g);
  p.dispatchWorkgroups(Math.ceil(bw / 8), Math.ceil(bh / 8), n);
  p.end();
  enc.copyBufferToTexture(
    { buffer: s.buf, bytesPerRow: stride * B, rowsPerImage: rh },
    { texture: dst, mipLevel: dstMip, origin: [0, dstY, dstLayer] },
    f === 3 ? [W, H, n] : [bw * 4, bh * 4, n],
  );
}
/*                                                  */
export function bcDone(dev) {
  const s = cache.get(dev);
  if (!s) return;
  for (const b of [...s.old, s.buf]) b?.destroy();
  s.old = [];
  s.buf = null;
  for (const b of s.us.values()) b.destroy();
  s.us.clear();
}
