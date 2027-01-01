export const RES = 256,
  MIPS = 7,
  MAXC = 12;

const U = /* wgsl */ `
struct LU {
  ax: vec4f,     //
  ay: vec4f,
  az: vec4f,
  cam: vec4f,    //
  right: vec4f,  //
  up: vec4f,     //
  fwd: vec4f,    //
  k: vec4f,      //
  k2: vec4f,     //
  q: vec4f,      //
  rect: vec4f,   //
  k3: vec4f,     //
  k4: vec4f,     //
  k5: vec4f,     //
  foc: vec4f,    //
  sun: vec4f,    //
  pk: vec4f,     //
};
@group(0) @binding(0) var<uniform> U: LU;
fn toSlab(p: vec3f) -> vec3f { return vec3f(dot(p, U.ax.xyz) - U.ax.w, dot(p, U.ay.xyz) - U.ay.w, dot(p, U.az.xyz) - U.az.w); }
fn fromSlab(s: vec3f) -> vec3f { return U.ax.xyz * (s.x + U.ax.w) + U.ay.xyz * (s.y + U.ay.w) + U.az.xyz * (s.z + U.az.w); }
fn rayAt(uv: vec2f) -> vec3f { let nd = uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0); return U.fwd.xyz + U.right.xyz * (nd.x * U.right.w) + U.up.xyz * (nd.y * U.up.w); }
`;

export const SLAB =
  U +
  /* wgsl */ `
@group(0) @binding(1) var d0: texture_depth_2d;
@group(0) @binding(2) var d1: texture_depth_2d;
@group(0) @binding(3) var d2: texture_depth_2d;
@group(0) @binding(4) var d3: texture_depth_2d;
@group(0) @binding(5) var m0: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(6) var m1: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(7) var m2: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(8) var m3: texture_storage_2d_array<rgba16float, write>;
var<workgroup> tile: array<vec4f, 64>;
fn cell(a: f32, b: f32) -> vec4f {
  if (a >= 0.9999 || b >= 0.9999) { return vec4f(0.0); }
  let y0 = a * U.fwd.w; let y1 = max((1.0 - b) * U.fwd.w, y0);
  return vec4f(1.0, y0, y1, 1.0);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let q = vec2i(g.xy); let L = i32(g.z);
  var c: vec4f;
  if (L == 0) { c = cell(textureLoad(d0, q, 0), textureLoad(d1, q, 0)); } else { c = cell(textureLoad(d2, q, 0), textureLoad(d3, q, 0)); }
  textureStore(m0, q, L, c); tile[li] = c;
  workgroupBarrier();
  var s = 1u;
  for (var m = 1u; m < 4u; m++) {
    let n = s * 2u; var v = vec4f(0.0);
    let on = (l.x % n) == 0u && (l.y % n) == 0u;
    if (on) { v = (tile[li] + tile[li + s] + tile[li + s * 8u] + tile[li + s * 9u]) * 0.25;
      let o = q >> vec2u(m);
      if (m == 1u) { textureStore(m1, o, L, v); } else if (m == 2u) { textureStore(m2, o, L, v); } else { textureStore(m3, o, L, v); }
    }
    workgroupBarrier();
    if (on) { tile[li] = v; }
    workgroupBarrier();
    s = n;
  }
}`;

export const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var m4: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var m5: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(3) var m6: texture_storage_2d_array<rgba16float, write>;
var<workgroup> tile: array<vec4f, 64>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let q = vec2i(g.xy); let L = i32(g.z); let b = q * 2;
  var c = (textureLoad(src, b, L, 0) + textureLoad(src, b + vec2i(1, 0), L, 0) + textureLoad(src, b + vec2i(0, 1), L, 0) + textureLoad(src, b + vec2i(1, 1), L, 0)) * 0.25;
  textureStore(m4, q, L, c); tile[li] = c;
  workgroupBarrier();
  var v = vec4f(0.0); let on = (l.x & 1u) == 0u && (l.y & 1u) == 0u;
  if (on) { v = (tile[li] + tile[li + 1u] + tile[li + 8u] + tile[li + 9u]) * 0.25; textureStore(m5, q / 2, L, v); }
  workgroupBarrier();
  if (on) { tile[li] = v; }
  workgroupBarrier();
  if ((l.x & 3u) == 0u && (l.y & 3u) == 0u) {
    textureStore(m6, q / 4, L, (tile[li] + tile[li + 2u] + tile[li + 16u] + tile[li + 18u]) * 0.25);
  }
}`;

const INFO = /* wgsl */ `struct Info { c: vec4f, lo: vec4f, hi: vec4f, flo: vec4f, fhi: vec4f, key: vec4f };`;

export const lightPass = (cache) =>
  U +
  INFO +
  /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> info: Info;
@group(0) @binding(2) var linSamp: sampler;
${cache.replace(/@group\(0\) @binding\(22\)/, '@group(0) @binding(3)').replace(/@group\(0\) @binding\(23\)/, '@group(0) @binding(4)')}
var<workgroup> A: array<vec4f, 64>;
var<workgroup> B: array<vec4f, 64>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  var a = vec4f(0.0); var b = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let i = li * 4u + k;
    let g = vec3f((f32(i & 7u) - 3.5) / 3.5, (f32(i >> 6u) - 1.5) / 1.5, (f32((i >> 3u) & 7u) - 3.5) / 3.5);
    let t = gtcFind(U.foc.xyz + g * vec3f(0.35, 0.25, 0.35));
    if (t.w > 0.0) { let K = gtcRead(t); a += vec4f(K.a, gtcMore(K).x); b += vec4f(K.b, 1.0); }
  }
  A[li] = a; B[li] = b; workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) { if (li < s) { A[li] += A[li + s]; B[li] += B[li + s]; } workgroupBarrier(); }
  if (li != 0u) { return; }
  var key = U.pk; let n = B[0].w;
  let mean = dot(A[0].xyz + B[0].xyz, vec3f(1.0 / 6.0)) / max(n, 1.0) * U.foc.w;
  if (n >= 8.0 && mean > 1e-3) {
    let v = ((A[0].xyz - B[0].xyz) * 0.5 / n * U.foc.w + U.sun.xyz * (A[0].w / n * U.sun.w)) / mean;
    var d = normalize(vec3f(v.x, max(v.y, 0.0) + 0.1, v.z));
    let h = length(d.xz); let hm = sqrt(1.0 - U.k5.w * U.k5.w);
    if (h > hm) { d = vec3f(d.x / h * hm, U.k5.w, d.z / h * hm); }
    key = vec4f(d, min(0.85, U.k5.z * (0.6 + 0.6 * min(length(v), 1.0))));
  }
  var l = vec3f(dot(key.xyz, U.ax.xyz), dot(key.xyz, U.ay.xyz), dot(key.xyz, U.az.xyz));
  let o = length(l.xy); if (o > 0.6) { l = vec3f(l.xy / o * 0.6, 0.8); }
  info.key = vec4f(normalize(vec3f(l.xy, max(l.z, 0.5))), key.w);
}`;

export const BOUNDS =
  U +
  INFO +
  /* wgsl */ `
@group(0) @binding(1) var slab: texture_2d_array<f32>;
@group(0) @binding(2) var<storage, read_write> info: Info;
var<workgroup> A: array<vec4f, 64>;
var<workgroup> L0: array<vec4f, 64>;
var<workgroup> H0: array<vec4f, 64>;
var<workgroup> L1: array<vec4f, 64>;
var<workgroup> H1: array<vec4f, 64>;
var<workgroup> mid: vec4f;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  let o = vec2i(i32(li % 8u), i32(li / 8u)) * 8; let cw = U.cam.w * 4.0;
  var a = vec4f(0.0); var l1 = vec3f(1e9); var h1 = vec3f(-1e9);
  for (var j = 0; j < 8; j++) { for (var i = 0; i < 8; i++) {
      let q = o + vec2i(i, j); let f = (vec2f(q) + 0.5) * cw;
      let s = textureLoad(slab, q, 0, 2);
      if (s.x > 0.0) { a += vec4f(f, 0.5 * (s.y + s.z) / s.x, 1.0) * s.x; }
      if (U.k3.z > 1.5) {
        let t = textureLoad(slab, q, 1, 2);
        if (t.x > 0.02) { l1 = min(l1, vec3f(f - cw * 0.5, t.y / t.x)); h1 = max(h1, vec3f(f + cw * 0.5, t.z / t.x)); }
      }
    } }
  let mine = a.w;
  A[li] = a; L1[li] = vec4f(l1, 0.0); H1[li] = vec4f(h1, 0.0);
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { let k = li + s; A[li] += A[k]; L1[li] = min(L1[li], L1[k]); H1[li] = max(H1[li], H1[k]); }
    workgroupBarrier();
  }
  if (li == 0u) { mid = vec4f(A[0].xyz / max(A[0].w, 1e-3), A[0].w); }
  let M = workgroupUniformLoad(&mid);
  var b = vec4f(0.0); var l0 = vec3f(1e9); var h0 = vec3f(-1e9);
  if (mine > 0.0) {
    for (var j = 0; j < 8; j++) { for (var i = 0; i < 8; i++) {
        let q = o + vec2i(i, j); let f = (vec2f(q) + 0.5) * cw;
        let s = textureLoad(slab, q, 0, 2);
        if (s.x > 0.0) {
          let y0 = s.y / s.x; let y1 = min(s.z / s.x, y0 + 0.12); let m = vec3f(f, 0.5 * (y0 + y1));
          if (length(m - M.xyz) > 0.14) { continue; }
          b += vec4f(m, 1.0) * s.x;
          if (s.x > 0.05) { l0 = min(l0, vec3f(f - cw * 0.5, y0)); h0 = max(h0, vec3f(f + cw * 0.5, y1)); }
        }
      } }
  }
  workgroupBarrier();
  A[li] = b; L0[li] = vec4f(l0, 0.0); H0[li] = vec4f(h0, 0.0);
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { let k = li + s; A[li] += A[k]; L0[li] = min(L0[li], L0[k]); H0[li] = max(H0[li], H0[k]); }
    workgroupBarrier();
  }
  if (li != 0u) { return; }
  let n = A[0].w; let has = n > 0.5 && L0[0].x < 1e8;
  info.c = select(vec4f(0.0), vec4f(A[0].xyz / max(n, 1e-3), n * cw * cw), has);
  info.lo = L0[0]; info.hi = H0[0];
  info.flo = vec4f(L1[0].xyz, select(0.0, 1.0, L1[0].x < 1e8)); info.fhi = H1[0];
  info.key = vec4f(0.0, 0.0, 1.0, U.pk.w);
}`;

export const TRACE =
  U +
  INFO +
  /* wgsl */ `
@group(0) @binding(1) var ind: texture_2d<f32>;
@group(0) @binding(2) var nrm: texture_2d<f32>;
@group(0) @binding(3) var alb: texture_2d<f32>;
@group(0) @binding(4) var slab: texture_2d_array<f32>;
@group(0) @binding(5) var linSamp: sampler;
@group(0) @binding(6) var<storage, read> info: Info;

fn stop(s: vec3f, rad: f32, hz: f32, L: i32, pad: f32, th: f32) -> f32 {
  let uv = s.xy / (U.cam.w * ${RES}.0);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 0.0; }
  let lod = clamp(log2(max(1.6 * rad / U.cam.w, 1.0)), 0.0, ${MIPS - 1}.0);
  let v = textureSampleLevel(slab, linSamp, uv, L, lod);
  if (v.x < 0.003) { return 0.0; }
  let z1 = v.z / v.x + pad; let z0 = max(v.y / v.x, v.z / v.x - th) - pad;
  let gap = max(max(z0 - s.z, s.z - z1), 0.0);
  return v.x * (1.0 - smoothstep(hz, hz + rad * 0.7 + 0.004, gap));
}

fn cone(p: vec3f, d: vec3f, t0: f32, t1: f32, w: f32, r0: f32, L: i32, pad: f32, th: f32, n: i32) -> f32 {
  var o = 0.0; let dt = (t1 - t0) / f32(n);
  for (var i = 0; i < n; i++) {
    let t = t0 + (f32(i) + 0.5) * dt;
    o = max(o, stop(p + d * t, r0 + t * w, 0.5 * dt * abs(d.z), L, pad, th));
  }
  return o;
}
fn facing(N: vec3f, d: vec3f, leaf: f32) -> f32 {
  let c = dot(N, d); return mix(saturate(c * 0.8 + 0.2), 0.45 + 0.55 * saturate(c * 0.7 + 0.3), leaf);
}
var<private> KT: vec3f; var<private> KB: vec3f; var<private> KD: vec3f;
fn ring(k: i32, n: i32, tilt: f32, rot: f32) -> vec3f {
  let a = (f32(k) + rot) / f32(n) * 6.28318; return normalize((KT * cos(a) + KB * sin(a)) * tilt + KD);
}

@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let uv = mix(U.rect.xy, U.rect.zw, i.pos.xy / U.q.zw);
  let dim = vec2f(textureDimensions(ind)); let q = vec2i(min(uv * dim, dim - 1.0));
  let z = textureLoad(ind, q, 0).a;
  let none = vec4f(0.0, 0.0, 0.0, min(z, 1000.0));
  if (z > 30.0) { return none; }
  let p = toSlab(U.cam.xyz + rayAt((vec2f(q) + 0.5) / dim) * z);
  let reach = U.k.y; let freach = U.k2.y;
  let toB = info.c.xyz - p; let dist = length(toB);
  let nearB = info.c.w > 0.0 && dist < reach;
  var nearF = false;
  if (info.flo.w > 0.5) {
    let o = max(max(info.flo.xyz - p, p - info.fhi.xyz), vec3f(0.0)); nearF = length(o) < freach;
  }
  if (!nearB && !nearF) { return none; }
  let n0 = textureLoad(nrm, q, 0).xyz * 2.0 - 1.0;
  let Nw = select(vec3f(0.0, 1.0, 0.0), n0 / max(length(n0), 1e-3), dot(n0, n0) > 0.1);
  let N = vec3f(dot(Nw, U.ax.xyz), dot(Nw, U.ay.xyz), dot(Nw, U.az.xyz));
  let leaf = textureLoad(alb, q, 0).a;
  let nc = i32(U.q.x); let ns = i32(U.q.y); let ks = info.key.w;
  KD = info.key.xyz; KT = normalize(cross(vec3f(0.0, 1.0, 0.0), KD)); KB = cross(KD, KT);
  var ob = 0.0; var ok = 0.0; var ofr = 0.0;

  if (nearB) {
    let ext = 0.5 * (info.hi.xyz - info.lo.xyz); let mid = 0.5 * (info.hi.xyz + info.lo.xyz);
    let W = U.cam.w * ${RES}.0; let edge = min(min(info.c.x, info.c.y), min(W - info.c.x, W - info.c.y));
    let fade = (1.0 - smoothstep(reach * 0.45, reach, dist)) * smoothstep(0.02, 0.12, edge);
    let pad = U.k4.z;
    let zlo = info.lo.z - pad; let zhi = info.hi.z + pad;
    if (p.z < zhi) {
      let w = U.k3.x; let nr = nc / 2;
      let lat = length(max(abs(p.xy - mid.xy) - ext.xy, vec2f(0.0)));
      let spread = w * 2.2 + length(KD.xy) / max(KD.z, 0.3) * 1.5;
      if (lat < max(zhi - p.z, 0.0) * spread + 0.02) {
        var acc = 0.0; var ws = 0.0;
        for (var k = 0; k <= nr; k++) {
          var d = KD; var wt = 1.0;
          if (k > 0) { d = ring(k, nr, w * 1.1, 0.25); wt = 2.0 / f32(nr); }
          let dz = max(d.z, 0.2);
          let t0 = max((zlo - p.z) / dz, 0.0); let t1 = min(max((zhi - p.z) / dz, t0 + 0.002), t0 + 0.4);
          acc += wt * cone(p, d, t0, t1, w * 0.75, 0.003, 0, pad, 1.0, ns);
          ws += wt;
        }
        ok = acc / ws * fade;
      }
    }
    let dir = select(vec3f(0.0, 0.0, 1.0), toB / max(dist, 1e-4), dist > 1e-3);
    let ax = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(dir.z) > 0.9);
    let T = normalize(cross(ax, dir)); let B = cross(dir, T);
    let e3 = ext + pad;
    let sx = length(T * e3); let sy = length(B * e3); let sz = length(dir * e3);
    let area = 3.14159 * sx * sy; let dd = max(dist, 0.5 * sz);
    let omega = 6.28318 * (1.0 - sqrt(dd * dd / (dd * dd + area / 3.14159)));
    let each = omega / f32(nc); let w = sqrt(each / 3.14159);
    var acc = 0.0;
    for (var k = 0; k < nc; k++) {
      let u = (f32(k) + 0.5) / f32(nc); let r = sqrt(u) * 0.9; let a = f32(k) * 2.39996 + 0.6;
      let v = mid + T * (r * cos(a) * sx) + B * (r * sin(a) * sy) - p; let l = max(length(v), 1e-3); let d = v / l;
      let t0 = max(l - sz, 0.0); let t1 = l + sz;
      let up = dot(d, vec3f(U.ax.y, U.ay.y, U.az.y));
      acc += cone(p, d, t0, t1, w * 0.7, 0.003, 0, pad, 1.0, max(ns - 1, 2)) * facing(N, d, leaf) * (0.75 + 0.5 * up);
    }
    ob = acc * each / 3.14159 * fade;
  }
  if (nearF) {
    let o = p + N * mix(0.01, 0.02, leaf) + vec3f(0.0, 0.0, mix(0.008, 0.03, leaf));
    let nr = 6; let nf = 5;
    var key = 0.0; var acc = 0.0; var ws = 0.0;
    let g = pow(freach / 0.012, 1.0 / f32(nf));
    for (var k = 0; k <= nr; k++) {
      var d = KD; var w = U.k3.x;
      if (k > 0) { d = ring(k, nr, 1.1, 0.1); w = U.k3.y; }
      var s = 0.0; var t = 0.012;
      for (var j = 0; j < nf; j++) {
        let t1 = t * g; let tm = 0.5 * (t + t1);
        s = max(s, stop(o + d * tm, 0.005 + tm * w, 0.5 * (t1 - t) * abs(d.z), 1, 0.0, 0.05) * (1.0 - smoothstep(freach * 0.4, freach, tm)));
        t = t1;
      }
      if (k == 0) { key = s; } else { let wt = facing(N, d, leaf) + 0.05; acc += s * wt; ws += wt; }
    }
    ofr = mix(acc / ws, key * mix(0.4, 1.0, facing(N, KD, leaf)), ks) * mix(1.0, U.k5.x, leaf);
  }
  let key = saturate(ok * mix(0.35, 1.0, facing(N, KD, leaf)) * U.k4.x);
  return vec4f(ob * (1.0 - ks) * U.k5.y, ofr, key * ks, min(z, 1000.0));
}`;

export const APPLY =
  U +
  /* wgsl */ `
@group(0) @binding(1) var col: texture_2d<f32>;
@group(0) @binding(2) var ind: texture_2d<f32>;
@group(0) @binding(3) var alb: texture_2d<f32>;
@group(0) @binding(4) var tr: texture_2d<f32>;
@group(0) @binding(5) var slab: texture_2d_array<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let q = vec2i(i.pos.xy); let I = textureLoad(ind, q, 0);
  let dim = vec2f(textureDimensions(ind)); let uv = i.pos.xy / dim;
  let g = (uv - U.rect.xy) / (U.rect.zw - U.rect.xy) * U.q.zw - 0.5;
  let g0 = floor(g); let f = g - g0; let mx = vec2i(U.q.zw) - 1;
  var acc = vec3f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1)); let s = textureLoad(tr, clamp(vec2i(g0 + o), vec2i(0), mx), 0);
    let bw = mix(1.0 - f, f, o); let dz = abs(s.a - I.a) / max(I.a, 0.1);
    let w = (bw.x * bw.y + 0.03) / (0.002 + dz * dz * 300.0);
    acc += s.rgb * w; ws += w;
  }
  acc /= ws;
  if (max(acc.x, max(acc.y, acc.z)) < 0.002) { discard; }
  var own = 0.0;
  if (acc.x + acc.z > 0.0) {
    let p = toSlab(U.cam.xyz + rayAt(uv) * I.a); let tc = vec2i(p.xy / U.cam.w);
    for (var k = 0; k < 9; k++) {
      let o = vec2i(k % 3 - 1, k / 3 - 1) * 2;
      let s = textureLoad(slab, clamp(tc + o, vec2i(0), vec2i(${RES - 1})), 0, 0);
      if (s.x > 0.0) {
        own = max(own, smoothstep(s.y - 0.016, s.y - 0.008, p.z) * (1.0 - smoothstep(s.z + 0.012, s.z + 0.024, p.z)));
      }
    }
    for (var k = 0; k < 4; k++) {
      let o = vec2f(f32(k & 1), f32(k >> 1)) - 0.5;
      let s = textureLoad(slab, clamp(vec2i(p.xy / (U.cam.w * 4.0) + o), vec2i(0), vec2i(${RES / 4 - 1})), 0, 2);
      if (s.x > 0.05) { let z0 = s.y / s.x; let z1 = s.z / s.x;
        own = max(own, smoothstep(z0 - 0.004, z0 + 0.006, p.z) * (1.0 - smoothstep(z1 + 0.01, z1 + 0.03, p.z)));
      }
    }
  }
  let leaf = textureLoad(alb, q, 0).a;
  let lim = U.k4.w;
  let key = acc.z * (1.0 - own); let fb = acc.x * (1.0 - own) + key;
  let ob = lim * (1.0 - exp(-fb * U.k.x / lim));
  let ofr = lim * (1.0 - exp(-acc.y * U.k4.y * U.k2.x / lim));
  let o = 1.0 - (1.0 - ob) * (1.0 - ofr);
  if (U.k2.w > 0.5) { return vec4f(vec3f(1.0 - ob, 1.0 - ofr, 1.0 - key), 1.0); }
  let C = max(textureLoad(col, q, 0).rgb, vec3f(1e-5));
  let il = min(I.rgb, C); let dl = C - il;
  let keep = mix(vec3f(1.0 - o), 1.0 - o * vec3f(0.95, 0.82, 1.0), leaf * 0.6);
  let dk = 1.0 - (1.0 - U.k.z * ob) * (1.0 - U.k3.w * ofr);
  let res = il * keep + dl * (1.0 - dk);
  return vec4f(mix(vec3f(1.0), saturate(res / C), U.k2.z), 1.0);
}`;
