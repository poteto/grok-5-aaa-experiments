//

export const VREC = 24; //
export const SREC = 8; //
export const BREC = 6; //
export const PREC = 8; //
export const TILES = 8; //
export const CONTACTS = 8;

const OCT = /* wgsl */ `
fn ck_wrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn ck_pack(n0: vec3f) -> u32 { let n = n0 / max(abs(n0.x) + abs(n0.y) + abs(n0.z), 1e-9); var e = n.xy; if (n.z < 0.0) { e = ck_wrap(e); } return max(pack2x16snorm(e), 1u); }
fn ck_unpack(p: u32) -> vec3f { let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(ck_wrap(n.xy), n.z); } return normalize(n); }
fn ck_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
`;

export const SKIN =
  OCT +
  /* wgsl */ `
struct CkP {
  a: vec4u,  //                                                                     
  b: vec4u,  //                                                       
  c: vec4u,  //                                                                          
  d: vec4u,  //                                           
  e: vec4f,  //                                              
  m0: vec4f, m1: vec4f, m2: vec4f, //                                    
};
@group(0) @binding(0) var<uniform> P: CkP;
@group(0) @binding(1) var<storage, read> S: array<u32>;
@group(0) @binding(2) var<storage, read> D: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> oPos: array<f32>;
@group(0) @binding(4) var<storage, read_write> oAttr: array<u32>;
@group(0) @binding(5) var<storage, read_write> oPrev: array<vec4f>;
@group(0) @binding(6) var<storage, read> K: array<u32>;

fn sf(i: u32) -> f32 { return bitcast<f32>(S[i]); }
fn s3(i: u32) -> vec3f { return vec3f(sf(i), sf(i + 1u), sf(i + 2u)); }
fn sw(k: u32, prev: u32) -> f32 { let j = k + prev * P.d.z; return D[P.b.y + (j >> 2u)][j & 3u]; }
fn kf(i: u32) -> f32 { return bitcast<f32>(K[i]); }
fn kcache(f: u32, v: u32) -> vec3f { let o = (f * P.a.x + v) * 2u; let a = unpack2x16snorm(K[o]); let b = unpack2x16snorm(K[o + 1u]); return vec3f(a, b.x) * P.e.z; }
fn toPrev(p: vec3f) -> vec3f { let h = vec4f(p, 1.0); return vec3f(dot(P.m0, h), dot(P.m1, h), dot(P.m2, h)); }

struct CkX { r0: vec4f, r1: vec4f, r2: vec4f, q: vec4f, d: vec4f, s: f32 };

fn joint(o: u32, k: u32) -> u32 { let w = S[o + 6u + (k >> 2u) * 4u + ((k >> 1u) & 1u)]; return (w >> ((k & 1u) * 16u)) & 0xffffu; }
fn weight(o: u32, k: u32) -> f32 { let w = S[o + 8u + (k >> 2u) * 4u + ((k >> 1u) & 1u)]; return f32((w >> ((k & 1u) * 16u)) & 0xffffu) / 65535.0; }

fn blend(o: u32, base: u32, dq: f32) -> CkX {
  var x: CkX;
  let q0 = D[(base + joint(o, 0u)) * ${BREC}u + 3u];
  for (var k = 0u; k < P.c.y; k++) {
    let w = weight(o, k); if (w <= 0.0) { continue; }
    let b = (base + joint(o, k)) * ${BREC}u;
    x.r0 += D[b] * w; x.r1 += D[b + 1u] * w; x.r2 += D[b + 2u] * w;
    let q = D[b + 3u]; let sg = select(w, -w, dot(q, q0) < 0.0);
    x.q += q * sg;
    if (dq > 0.0) { x.d += D[b + 4u] * sg; x.s += D[b + 5u].x * w; }
  }
  let l = max(length(x.q), 1e-8); x.q /= l; x.d /= l;
  return x;
}
fn apply(x: CkX, p: vec3f, dq: f32) -> vec3f {
  let h = vec4f(p, 1.0); let lin = vec3f(dot(x.r0, h), dot(x.r1, h), dot(x.r2, h));
  if (dq <= 0.0) { return lin; }
  let t = 2.0 * (x.q.w * x.d.xyz - x.d.w * x.q.xyz + cross(x.q.xyz, x.d.xyz));
  return mix(lin, ck_rot(x.q, p * x.s) + t, dq);
}
fn shaped(o: u32, p0: vec3f, prev: u32) -> vec3f {
  var p = p0; let s = S[o + 14u]; let n = S[o + 15u];
  for (var k = 0u; k < n; k++) { let e = s + k * ${SREC}u; let w = sw(S[e], prev); if (w != 0.0) { p += s3(e + 1u) * w; } }
  return p;
}
fn shapedN(o: u32, n0: vec3f) -> vec3f {
  var n = n0; let s = S[o + 14u]; let c = S[o + 15u];
  for (var k = 0u; k < c; k++) { let e = s + k * ${SREC}u; let w = sw(S[e], 0u); if (w != 0.0) { n += s3(e + 4u) * w; } }
  return n;
}
//                                                           
fn press(p0: vec3f, amt: f32, prev: u32) -> vec3f {
  var p = p0; if (amt <= 0.0) { return p; }
  for (var k = 0u; k < P.b.w; k++) {
    let c = P.b.z + (k + prev * ${CONTACTS}u) * 3u; let A = D[c]; let B = D[c + 1u]; let C = D[c + 2u];
    let ab = B.xyz - A.xyz; let t = clamp(dot(p - A.xyz, ab) / max(dot(ab, ab), 1e-10), 0.0, 1.0);
    let q = A.xyz + ab * t; let dv = p - q; let d = length(dv); let R = A.w; let soft = max(C.x, 1e-4);
    if (d < R + soft && d > 1e-6) {
      //                          
      let h = max(soft - abs(d - R), 0.0) / soft; let nd = max(d, R) + h * h * soft * 0.25;
      let push = min(nd - d, C.y) * B.w * amt;
      p += dv / d * push;
    }
  }
  return p;
}


struct ck_sp_Out { p: vec3f, n: vec3f };
fn ck_sp_get(i: u32) -> vec4f { return D[i]; }
fn ck_sp_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
//                                                          
fn ck_sp_field(j: u32, p: vec3f, n: vec3f) -> vec2f {
  let A = ck_sp_get(j); let B = ck_sp_get(j + 1u); let M = ck_sp_get(j + 2u); let K = ck_sp_get(j + 3u); let Q = ck_sp_get(j + 4u);
  let r = A.w; let D = B.w; let m = M.xyz; let rc = M.w;
  let W = K.z; let dr = K.w; let BW = Q.x; let SR = Q.y; let fo = Q.z; let lim = Q.w;
  let e = B.xyz - A.xyz; let ee = dot(e, e);
  var o = A.xyz - p;
  if (ee > 1e-12) { o += e * clamp(-dot(o, e) / ee, 0.0, 1.0); }
  let al = dot(o, m); let lv = -(o - al * m); let l = length(lv); let face = dot(n, m);
  let below = max(0.0, al - (r - D)); let g = ck_sp_ss(-lim, -lim * 0.5, al);
  var d = 0.0;
  if (g > 0.0) {
    var hard = 0.0;
    if (l < r) { hard = max(0.0, sqrt(r * r - l * l) - al); }
    let u = clamp((l - rc * 0.5) / (rc * 0.5 + W), 0.0, 1.0); let s = 1.0 - u * u * (3.0 - 2.0 * u);
    let soft = D * dr * s * (0.4 + 0.6 * s) * (1.0 - ck_sp_ss(0.0, 1.5 * D + W, below));
    let kk = 0.25 * D + 1e-5; let h = max(kk - abs(hard - soft), 0.0) / kk;
    d = min(max(hard, soft) + h * h * kk * 0.25 * min(1.0, min(hard, soft) / kk), lim) * g;
  }
  let x0 = (l - rc - W * 0.7) / BW;
  var bk = 0.0;
  if (x0 > 0.0 && x0 < 1.0) {
    let x = x0 * (1.6 - 0.6 * x0);
    bk = 16.0 * x * x * (1.0 - x) * (1.0 - x) * ck_sp_ss(-1.0, 0.5, face) * (1.0 - ck_sp_ss(0.5 * D, D + BW, abs(al - (r - D))));
    if (fo > 0.0 && l > 1e-6) {
      var t = vec3f(-m.z, 0.0, m.x);
      if (length(t) < 0.1) { t = vec3f(1.0, 0.0, 0.0); }
      t = normalize(t);
      let b = cross(m, t);
      let c = dot(lv, t) / l; let s2 = dot(lv, b) / l;
      let c2 = c * c - s2 * s2; let s3 = 2.0 * c * s2; let c4 = c2 * c2 - s3 * s3; let s4 = 2.0 * c2 * s3;
      bk *= 1.0 + fo * (c4 * c - s4 * s2) * (0.4 + 0.6 * x);
    }
  }
  let near = 1.0 - ck_sp_ss(rc, rc + SR, max(0.0, length(o) - r * 0.5));
  let sk = (0.25 + 0.75 * near) * (1.0 - 0.85 * ck_sp_ss(0.1, 0.9, face)) * (1.0 - 0.7 * ck_sp_ss(0.3, 0.95, -face)) * (0.3 + 0.7 * ck_sp_ss(rc, rc + W, l));
  return vec2f(d, K.x * bk + K.y * sk);
}
fn ck_sp_disp(p: vec3f, n: vec3f, first: u32, count: u32) -> vec3f {
  var dm = 0.0; var up = 0.0; var m = vec3f(0.0);
  var d1 = 0.0; var d2 = 0.0; var k1 = 99u; var u1 = 0.0;
  for (var k = 0u; k < count; k++) {
    let j = first + k * 5u;
    let f = ck_sp_field(j, p, n);
    up += f.y;
    if (f.x > 0.0) {
      dm = max(dm, f.x); m += ck_sp_get(j + 2u).xyz * (f.x * f.x);
      let q = f.x / ck_sp_get(j + 1u).w;
      if (q > d1) { d2 = d1; d1 = q; k1 = k; u1 = f.y; } else if (q > d2) { d2 = q; }
    }
  }
  //                                                
  if (count > 1u && k1 < 99u) { up = (up - u1) * (1.0 - ck_sp_ss(0.05, 0.6, d1)) + u1 * (1.0 - ck_sp_ss(0.05, 0.6, d2)); }
  let l = length(m);
  if (l > 1e-20) { return n * up - m * (dm / l); }
  return n * up;
}
// Volume-keeping press (lib/chars_press.js), evaluated in the rest space of the bone that carries the body.
fn ck_soft(o: u32, p: vec3f, prev: u32) -> vec3f {
  let id = S[o + 4u]; if (id == 0u) { return p; }
  let i = id - 1u; let base = P.d.w + prev * 66u; let h = D[base + (i >> 1u)]; let r = select(h.xy, h.zw, (i & 1u) == 1u);
  if (r.y < 0.5) { return p; }
  let m = base + 2u + i * 3u; let m0 = D[m]; let m1 = D[m + 1u]; let m2 = D[m + 2u]; let hp = vec4f(p, 1.0);
  let d = ck_sp_disp(vec3f(dot(m0, hp), dot(m1, hp), dot(m2, hp)), ck_unpack(S[o + 23u]), base + 26u + u32(r.x) * 5u, u32(r.y));
  return p + (m0.xyz * d.x + m1.xyz * d.y + m2.xyz * d.z) / max(dot(m0.xyz, m0.xyz), 1e-12) * sf(o + 19u);
}

@compute @workgroup_size(64) fn ck_skin(@builtin(global_invocation_id) g: vec3u) {
  let v = g.x; if (v >= P.a.x) { return; }
  let o = v * ${VREC}u; let rest = s3(o); let n0 = ck_unpack(S[o + 3u]);
  var p: vec3f; var pp: vec3f; var n = n0; var q = vec4f(0, 0, 0, 1);
  if (P.c.x == 0u) {
    let dq = sf(o + 18u);
    let x = blend(o, 0u, dq);
    p = apply(x, shaped(o, rest, 0u), dq);
    let y = blend(o, P.b.x, dq);
    pp = apply(y, shaped(o, rest, 1u), dq);
    let ns = shapedN(o, n0); q = x.q;
    if (dq >= 1.0) { n = ck_rot(q, ns); } else {
      n = vec3f(dot(x.r0.xyz, ns), dot(x.r1.xyz, ns), dot(x.r2.xyz, ns));
      if (dq > 0.0) { n = mix(normalize(n), ck_rot(q, ns), dq); }
    }
    let l = dot(n, n); n = select(n0, n * inverseSqrt(max(l, 1e-30)), l > 1e-20);
  } else if (P.c.x == 1u) {
    p = rest + mix(kcache(P.c.z, v), kcache(P.c.w, v), P.e.x);
    pp = toPrev(rest + mix(kcache(P.d.x, v), kcache(P.d.y, v), P.e.y));
  } else {
    let k = v * 3u; let k2 = k + P.a.x * 3u;
    p = vec3f(kf(k), kf(k + 1u), kf(k + 2u)); pp = toPrev(vec3f(kf(k2), kf(k2 + 1u), kf(k2 + 2u)));
  }
  if (P.b.w > 0u) { let amt = sf(o + 19u); p = press(p, amt, 0u); pp = press(pp, amt, 1u); }
  if (P.d.w > 0u) { p = ck_soft(o, p, 0u); pp = ck_soft(o, pp, 1u); }
  let w = (P.a.y + v) * 3u; oPos[w] = p.x; oPos[w + 1u] = p.y; oPos[w + 2u] = p.z;
  let e = P.a.z + v; oPrev[e] = vec4f(pp, 0.0); oPrev[e + 2u * P.a.w] = q;
  oAttr[(P.a.y + v) * 8u + 3u] = ck_pack(n);
}

fn gp(v: u32) -> vec3f { let w = (P.a.y + v) * 3u; return vec3f(oPos[w], oPos[w + 1u], oPos[w + 2u]); }

//                                                                                                             
//                                                                                 
@compute @workgroup_size(64) fn ck_normals(@builtin(global_invocation_id) g: vec3u) {
  let v = g.x; if (v >= P.a.x) { return; }
  let o = v * ${VREC}u; var mode = S[o + 5u] & 3u; if (P.c.x != 0u) { mode = 2u; } let cnt = S[o + 17u];
  if (mode == 0u || cnt == 0u) { return; }
  let a = gp(v); let s = S[o + 16u]; var acc = vec3f(0);
  for (var k = 0u; k < cnt; k++) {
    let b = gp(S[s + k * 2u]) - a; let c = gp(S[s + k * 2u + 1u]) - a;
    let f = cross(b, c); let l = length(f);
    if (l > 1e-14) { acc += f / l * acos(clamp(dot(normalize(b), normalize(c)), -1.0, 1.0)); }
  }
  let l = dot(acc, acc); if (l < 1e-12) { return; }
  var n = acc * inverseSqrt(l);
  if (mode == 1u) {
    let q = oPrev[P.a.z + v + 2u * P.a.w];
    let m = n + ck_rot(q, s3(o + 20u)); let ml = dot(m, m);
    if (ml > 1e-8) { n = m * inverseSqrt(ml); }
  }
  oAttr[(P.a.y + v) * 8u + 3u] = ck_pack(n);
}
`;

export const CAST = /* wgsl */ `
struct CkC { m: mat4x4f };
@group(0) @binding(0) var<uniform> C: CkC;
@group(0) @binding(1) var<storage, read> pos: array<f32>;
@vertex fn ck_cast(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return C.m * vec4f(pos[v * 3u], pos[v * 3u + 1u], pos[v * 3u + 2u], 1.0); }
`;

//
export const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> U: vec4f; //                                           
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q * 2.0 - 1.0, 0, 1), vec2f(q.x, 1.0 - q.y)); }
fn dec(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let n = i32(U.y); var acc = vec4f(0);
  for (var y = 0; y < n; y++) { for (var x = 0; x < n; x++) {
    let off = ((vec2f(f32(x), f32(y)) + 0.5) / f32(n) - 0.5) * U.zw;
    var c = textureSampleLevel(src, smp, i.uv + off, 0.0);
    if (U.x > 0.5) { c = vec4f(dec(c.rgb), c.a); }
    acc += c;
  } }
  acc /= f32(n * n);
  if (U.x > 0.5) { acc = vec4f(enc(acc.rgb), acc.a); }
  return acc;
}
`;

export const HOOK_DEFAULT = `fn ch_hook(o: MkOut, i: MkIn, V: vec3f, x: MkExtra, c: ChSurf) -> MkOut { return o; }`;

/*                                                          */
export function resolveCode(hook, finish) {
  return /* wgsl */ `
struct ChTile { a: vec4f, b: vec4f, c: vec4f, k: vec4f };
struct ChU { n: vec4u, L: vec4f, t: array<ChTile, ${TILES}> };
@group(2) @binding(40) var ch_maps: texture_2d_array<f32>;
@group(2) @binding(41) var ch_smp: sampler;
@group(2) @binding(42) var ch_shT: texture_depth_2d_array;
@group(2) @binding(43) var ch_shS: sampler_comparison;
@group(2) @binding(44) var<uniform> ch_u: ChU;
//                                                                                                            
struct ChSurf { tag: u32, who: u32, shader: u32, params: vec4f, uv: vec2f, albedo: vec4f, orm: vec4f, mapped: u32, color: vec3f, rough: f32, metal: f32, foot: f32, wn: vec3f, wV: vec3f };
${hook || HOOK_DEFAULT}
fn ch_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn ch_q2m(q: vec4f) -> mat3x3f { return mat3x3f(ch_rot(q, vec3f(1, 0, 0)), ch_rot(q, vec3f(0, 1, 0)), ch_rot(q, vec3f(0, 0, 1))); }
fn ch_arc(a: vec3f, b: vec3f) -> mat3x3f {
  let k = cross(a, b); let d = dot(a, b); let I = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);
  if (d < -0.999) { let ax = normalize(cross(a, select(vec3f(1, 0, 0), vec3f(0, 1, 0), abs(a.x) > 0.9))); return mat3x3f(ax * ax.x, ax * ax.y, ax * ax.z) * 2.0 - I; }
  let K = mat3x3f(vec3f(0, k.z, -k.y), vec3f(-k.z, 0, k.x), vec3f(k.y, -k.x, 0));
  return I + K + K * K * (1.0 / (1.0 + d));
}
fn ch_e(v: u32, blk: u32) -> vec4f { return mr_prev[v - mr_cfg[0].x + blk * mr_cfg[1].y]; }
//                                                                                                 
fn ch_turn(va: u32, vb: u32, vc: u32, bc: vec3f, nr: vec3f, no: vec3f) -> mat3x3f {
  let a = ch_e(va, 2u); var b = ch_e(vb, 2u); var c = ch_e(vc, 2u);
  if (dot(a, b) < 0.0) { b = -b; } if (dot(a, c) < 0.0) { c = -c; }
  let R = ch_q2m(normalize(a * bc.x + b * bc.y + c * bc.z + vec4f(0, 0, 0, 1e-7)));
  return ch_arc(normalize(R * nr), no) * R;
}
fn ch_tan(va: u32, vb: u32, vc: u32, bc: vec3f) -> vec4f { let a = ch_e(va, 3u); return vec4f(a.xyz * bc.x + ch_e(vb, 3u).xyz * bc.y + ch_e(vc, 3u).xyz * bc.z, a.w); }
fn ch_row(v: u32) -> u32 { return mr_cfg[1].z + u32(max(abs(ch_e(v, 3u).w) - 1.0, 0.0)) * ${PREC}u; }
fn ch_f(r: u32) -> vec4f { return bitcast<vec4f>(mr_tab[r]); }
fn ch_lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn ch_tex(uv: vec2f, l: u32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(ch_maps, ch_smp, uv, i32(l), dx, dy); }
fn ch_h(p: vec3f) -> f32 { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
fn ch_vn(p: vec3f) -> f32 {
  let c = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ch_h(c), ch_h(c + vec3f(1, 0, 0)), u.x), mix(ch_h(c + vec3f(0, 1, 0)), ch_h(c + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(ch_h(c + vec3f(0, 0, 1)), ch_h(c + vec3f(1, 0, 1)), u.x), mix(ch_h(c + vec3f(0, 1, 1)), ch_h(c + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
fn ch_own(r: u32) -> bool { return (mr_tab[r + 3u].x & 1u) == 0u; }
//                                                      
fn ch_in(i0: MkIn, r: u32, va: u32, vb: u32, vc: u32, bc: vec3f) -> MkIn {
  var i = i0; let k = ch_f(r + 7u).x; let tg = ch_tan(va, vb, vc, bc); let N = i.ng;
  let T = tg.xyz - N * dot(tg.xyz, N); let tl = dot(T, T);
  if (tl > 1e-10 && (i.flags & 1u) == 0u) { i.tangent = T * inverseSqrt(tl); i.btan = cross(N, i.tangent) * select(1.0, -1.0, tg.w < 0.0); }
  if (k > 0.0 && k != 1.0 && (i.flags & 1u) == 0u) { i.uv *= k; i.duvx *= k; i.duvy *= k; i.ext *= k; }
  return i;
}

fn ch_shade(base: MkOut, i0: MkIn, V: vec3f, x: MkExtra, r: u32, who: u32, uv0: vec2f, dx0: vec2f, dy0: vec2f, tg: vec4f) -> MkOut {
  let c0 = ch_f(r); let c1 = ch_f(r + 1u); let c2 = ch_f(r + 2u); let L = mr_tab[r + 3u]; let L2 = mr_tab[r + 4u]; let c5 = ch_f(r + 5u);
  let fl = L.x; let uv = uv0 * c5.xy; let dx = dx0 * c5.xy; let dy = dy0 * c5.xy;
  var i = i0; let N = i.ng;
  var T = tg.xyz - N * dot(tg.xyz, N); let tl = dot(T, T);
  if (tl > 1e-10) { T *= inverseSqrt(tl); i.tangent = T; i.btan = cross(N, T) * select(1.0, -1.0, tg.w < 0.0); }
  i.uv = uv; i.duvx = dx; i.duvy = dy;
  let foot = max(length(i.dpx), length(i.dpy));
  var alb = vec4f(1); var orm = vec4f(1, 1, 1, 1); var tn = vec3f(0, 0, 1);
  if ((fl & 2u) != 0u) { let t = ch_tex(uv, L.y, dx, dy); alb = vec4f(ch_lin(t.rgb), t.a); }
  if ((fl & 8u) != 0u) { orm = ch_tex(uv, L.w, dx, dy); }
  if ((fl & 4u) != 0u) { let t = ch_tex(uv, L.z, dx, dy).xyz * 2.0 - 1.0; tn = vec3f(t.xy * c2.y * vec2f(1.0, select(1.0, -1.0, (fl & 512u) != 0u)), max(t.z, 0.05)); }
  if ((fl & 32u) != 0u) { let t = ch_tex(uv * c5.z, L2.z, dx * c5.z, dy * c5.z).xy * 2.0 - 1.0; tn = vec3f(tn.xy + t * c5.w, tn.z); }
  var grain = 1.0;
  if ((fl & 64u) != 0u) {
    //                                                         
    let pitch = c5.z; let vis = 1.0 - smoothstep(0.25, 0.8, foot / pitch);
    let low = ch_vn(i.pos * 18.0) * 0.6 + ch_vn(i.pos * 70.0) * 0.4;
    grain = 1.0 + (low - 0.5) * 0.16 * c5.w;
    if (vis > 0.0) {
      let w = vec2f(dot(i.pos, i.tangent), dot(i.pos, i.btan)) / pitch * 6.2832;
      let g = vec2f(sin(w.x) * sign(sin(w.y * 0.5)), sin(w.y) * -sign(sin(w.x * 0.5)));
      tn = vec3f(tn.xy + g * 0.22 * vis * c5.w, tn.z);
    }
  }
  let nb = normalize(i.tangent * tn.x + i.btan * tn.y + N * tn.z);
  var o = base;
  if ((fl & 1u) != 0u) {
    o.s.albedo *= alb.rgb * grain;
    if ((fl & 8u) != 0u) { if ((fl & 128u) == 0u) { o.s.rough = orm.g * c0.w; o.s.metal = orm.b * c1.x; } o.occl *= mix(1.0, orm.r, c2.w); }
    if ((fl & 100u) != 0u) { o.s.n = normalize(o.s.n + nb - N); }
  } else {
    var s = mk_default_surf(nb);
    s.albedo = c0.rgb * alb.rgb * i.tint * grain; s.rough = clamp(c0.w * orm.g, 0.03, 1.0); s.metal = saturate(c1.x * orm.b);
    s.sheen = c1.y; s.coat = c1.z; s.coatRough = c1.w; s.f0 = c2.x; s.aniso = c2.z; s.anisoDir = i.tangent;
    s.cavity = mix(1.0, orm.r, c2.w);
    o.s = s; o.emit = x.emit * x.state; o.occl = i.ao * s.cavity; o.selfShadow = 0.0;
  }
  if ((fl & 16u) != 0u) { o.emit = o.emit * ch_lin(ch_tex(uv, L2.x, dx, dy).rgb); }
  ${finish ? 'if ((fl & 257u) == 256u) { o = sf_finish(o, i, V, x); }' : ''}
  var c: ChSurf; c.tag = L2.y; c.shader = L2.w; c.who = who; c.params = ch_f(r + 6u); c.uv = uv; c.albedo = alb; c.orm = orm; c.mapped = fl;
  c.color = c0.rgb; c.rough = c0.w; c.metal = c1.x; c.foot = foot; c.wn = x.toWorld * o.s.n; c.wV = x.toWorld * V;
  return ch_hook(o, i, V, x, c);
}

//                                                      
fn ch_shadow(p: vec3f, n: vec3f) -> f32 {
  var lit = 1.0; let L = ch_u.L.xyz;
  for (var k = 0u; k < ch_u.n.x; k++) {
    let t = ch_u.t[k]; let tx = t.k.x;
    let h = vec4f(p + n * tx * 1.5 + L * tx, 1.0);
    let q = vec3f(dot(t.a, h), dot(t.b, h), dot(t.c, h));
    if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0 || q.z <= 0.0) { continue; }
    let z = min(q.z, 0.99999); let lay = i32(t.k.z); let px = 1.0 / ch_u.L.w;
    var a = textureSampleCompareLevel(ch_shT, ch_shS, q.xy, lay, z);
    let sp = 1.5 * px;
    a += textureSampleCompareLevel(ch_shT, ch_shS, q.xy + vec2f(sp, sp * 0.4), lay, z) + textureSampleCompareLevel(ch_shT, ch_shS, q.xy - vec2f(sp, sp * 0.4), lay, z);
    a += textureSampleCompareLevel(ch_shT, ch_shS, q.xy + vec2f(-sp * 0.4, sp), lay, z) + textureSampleCompareLevel(ch_shT, ch_shS, q.xy - vec2f(-sp * 0.4, sp), lay, z);
    let reach = clamp(q.z * t.k.y * 0.0047 / tx, 2.0, 12.0);
    if (a >= 5.0) {
      //                                                         
      if (reach < 3.0) { continue; }
      let w = reach * 0.7 * px;
      let b = textureSampleCompareLevel(ch_shT, ch_shS, q.xy + vec2f(w, 0), lay, z) + textureSampleCompareLevel(ch_shT, ch_shS, q.xy - vec2f(w, 0), lay, z)
            + textureSampleCompareLevel(ch_shT, ch_shS, q.xy + vec2f(0, w), lay, z) + textureSampleCompareLevel(ch_shT, ch_shS, q.xy - vec2f(0, w), lay, z);
      if (b >= 4.0) { continue; }
    }
    //                                                
    let dim = ch_u.L.w; var zb = 0.0; var nb = 0.0;
    let sr = reach;
    for (var j = 0; j < 6; j++) {
      let an = f32(j) * 2.4; let o = vec2f(cos(an), sin(an)) * sr * sqrt((f32(j) + 0.5) / 6.0);
      let d = textureLoad(ch_shT, clamp(vec2i(q.xy * dim + o), vec2i(0), vec2i(i32(dim) - 1)), lay, 0);
      if (d < z) { zb += d; nb += 1.0; }
    }
    if (a <= 0.0 && (nb < 6.0 || (z - zb / nb) * t.k.y * 0.0047 / tx < 2.0)) { lit = min(lit, 1.0 - t.k.w); continue; }
    let rad = select(1.2, clamp((z - zb / max(nb, 1.0)) * t.k.y * 0.0047 / tx, 1.0, 12.0), nb > 0.0);
    var acc = 0.0;
    for (var j = 0; j < 10; j++) {
      let an = f32(j) * 2.39996 + 0.7; let rr = sqrt((f32(j) + 0.5) / 10.0) * rad;
      acc += textureSampleCompareLevel(ch_shT, ch_shS, q.xy + vec2f(cos(an), sin(an)) * rr * px, lay, z - max(rr - 1.0, 0.0) * tx * 2.0 / t.k.y);
    }
    lit = min(lit, 1.0 - (1.0 - acc / 10.0) * t.k.w);
  }
  return 1.0 - lit;
}
`;
}
