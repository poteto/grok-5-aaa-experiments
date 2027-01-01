import { PN } from './volume.js';
export const FIELDS = [
  'cam',
  'right',
  'up',
  'fwd',
  'res',
  'hres',
  'jit',
  'sun',
  'sunE',
  'k0',
  'ao',
  'con',
  'pen',
  'vol',
  'vol2',
  'f0',
  'f1',
  'd1',
  'l1',
  'l2',
  'gate',
  'resp',
  'hueB',
  'hueS',
  'near',
  'far2',
  'dbg',
];
export const FAR_AT = FIELDS.length * 4;
const UNI = /* wgsl */ `
struct ShadowU {
${FIELDS.map((f) => `  ${f}: vec4f,`).join('\n')}
  far: mat4x4f,
}
//                                                                                               
//                                                                                                             
//                                                                                                     
//                              
//                                                                                                                 
//                                                                                                                                  
//                                       
fn shadow_on() -> bool { return shadow_u.k0.x > 0.0; }
fn shadow_lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn shadow_view(px: vec2f) -> vec3f { let q = vec2f(px.x * shadow_u.res.z * 2.0 - 1.0, 1.0 - px.y * shadow_u.res.w * 2.0) - shadow_u.jit.xy; return shadow_u.fwd.xyz + shadow_u.right.xyz * q.x * shadow_u.right.w + shadow_u.up.xyz * q.y * shadow_u.up.w; }
fn shadow_proj(p: vec3f) -> vec3f { let z = dot(p, shadow_u.fwd.xyz); let q = vec2f(dot(p, shadow_u.right.xyz) / shadow_u.right.w, dot(p, shadow_u.up.xyz) / shadow_u.up.w) / max(z, 1e-4) + shadow_u.jit.xy; return vec3f((q.x * 0.5 + 0.5) * shadow_u.res.x, (0.5 - q.y * 0.5) * shadow_u.res.y, z); }
fn shadow_foot(d: f32) -> f32 { return d * 2.0 * shadow_u.up.w * shadow_u.res.w; }
fn shadow_ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn shadow_sat(c: vec3f, s: f32) -> vec3f { let l = shadow_lum(c); return max(l + (c - l) * s, vec3f(0)); }
`;

const spiral = (n, ph, pw = 0.5) =>
  `array<vec2f, ${n}>(` +
  Array.from({ length: n }, (_, i) => {
    const r = Math.pow((i + 0.5) / n, pw),
      a = i * 2.39996 + ph;
    return `vec2f(${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)})`;
  }).join(', ') +
  ')';
const HEAD = (hostShadow) => /* wgsl */ `
struct ShadowLtU { sun: vec4f }
var<private> ltU: ShadowLtU;
${hostShadow}
@group(0) @binding(0) var<uniform> shadow_u: ShadowU;
@group(0) @binding(1) var gD: texture_2d<f32>;
@group(0) @binding(2) var gN: texture_2d<f32>;
@group(0) @binding(3) var gA: texture_2d<f32>;
@group(0) @binding(4) var volT: texture_3d<f32>;
@group(0) @binding(5) var lin: sampler;
@group(0) @binding(6) var farT: texture_depth_2d_array;
${UNI}
const SPB = ${spiral(8, 0.3, 0.8)};
const SPF = ${spiral(10, 1.3)};
fn dAt(px: vec2i) -> f32 { let d = textureLoad(gD, clamp(px, vec2i(0), vec2i(shadow_u.res.xy) - 1), 0).x; return select(1e9, d, d > 0.0 && d < 1e8); }
fn nAt(px: vec2i) -> vec3f { let v = textureLoad(gN, clamp(px, vec2i(0), vec2i(shadow_u.res.xy) - 1), 0).xyz; let l = dot(v, v); return select(vec3f(0, 0, 1), v * inverseSqrt(max(l, 1e-12)), l > 1e-8 && l < 1e4); }
fn geoN(px: vec2i, p: vec3f, d: f32, n: vec3f) -> vec3f {
  let fw = shadow_foot(d); let a = vec2i(1, 0); let b = vec2i(0, 1);
  let dr = dAt(px + a); let dl = dAt(px - a); let dd = dAt(px + b); let du = dAt(px - b);
  let ex = select(p - shadow_view(vec2f(px - a) + 0.5) * dl, shadow_view(vec2f(px + a) + 0.5) * dr - p, abs(dr - d) < abs(dl - d));
  let ey = select(p - shadow_view(vec2f(px - b) + 0.5) * du, shadow_view(vec2f(px + b) + 0.5) * dd - p, abs(dd - d) < abs(du - d));
  var g = cross(ey, ex); let l = length(g);
  if (l < 1e-20 || max(length(ex), length(ey)) > fw * 12.0) { return n; }
  g /= l; if (dot(g, p) > 0.0) { g = -g; }
  return g;
}
fn edgeIn(q: vec3f) -> f32 { let e = min(q.xy, 1.0 - q.xy); return select(0.0, smoothstep(0.01, 0.1, min(e.x, e.y)), q.z > 0.0 && q.z < 1.0); }
fn onScreen(q: vec3f) -> bool { return q.z > 0.0 && all(q.xy >= vec2f(0)) && all(q.xy < shadow_u.res.xy); }
`;

export const prepCode = (h) =>
  HEAD(h) +
  /* wgsl */ `
@group(0) @binding(8) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var oB: texture_storage_2d<rgba32float, write>;
fn sun1(wp: vec3f, n: vec3f) -> f32 {
  var v = 1.0; if (shadow_u.pen.z > 0.5) { v = hostSun1(wp, n); }
  if (ltSh.texel.w > 0.0) { let q = (ltSh.m[3] * vec4f(wp + n * 2.5 * ltSh.texel.w, 1.0)).xyz;
    if (ltIn(q)) { v = min(v, textureSampleCompareLevel(ltShT, ltShS, q.xy, i32(ltSh.layer.w), q.z)); } }
  return v;
}
@compute @workgroup_size(8, 8) fn prep(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(oA); if (any(g.xy >= dim)) { return; }
  let px = min(vec2i(g.xy) * 4 + 1, vec2i(shadow_u.res.xy) - 1); let d = dAt(px);
  if (d > 1e8) { textureStore(oA, g.xy, vec4f(0)); textureStore(oB, g.xy, vec4f(0, 0, 1, 1e9)); return; }
  let n = nAt(px); let B = textureLoad(gA, px, 0);
  let alb = B.rgb * B.rgb * mix(1.0, 0.55, B.a);
  let c = dot(n, shadow_u.sun.xyz); var rad = vec3f(0); var lit = 0.0;
  if (c > 0.0) { let p = shadow_view(vec2f(px) + 0.5) * d; lit = c * sun1(p + shadow_u.cam.xyz, n); rad = alb * shadow_u.sunE.rgb * (lit / 3.14159); }
  textureStore(oA, g.xy, vec4f(min(rad, vec3f(8.0)), lit));
  textureStore(oB, g.xy, vec4f(n, d));
}`;

const PCSS = (name, T) => /* wgsl */ `
fn ${name}(m: mat4x4f, layer: i32, N: f32, wp: vec3f, ng: vec3f, R: mat2x2f, fw: f32, maxD: f32) -> vec2f {
  let ax = vec3f(m[0].x, m[1].x, m[2].x); let ay = vec3f(m[0].y, m[1].y, m[2].y); let az = vec3f(m[0].z, m[1].z, m[2].z);
  let su = length(ax); let sz = length(az); let texel = 1.0 / (su * N);
  let L = shadow_u.sun.xyz; let nl = clamp(dot(ng, L), 0.0, 1.0);
  let q = (m * vec4f(wp + ng * texel * (1.0 + 1.5 * (1.0 - nl)) + L * texel * 0.75, 1.0)).xyz;
  var sl = vec2f(dot(ng, ax), dot(ng, ay)) / su / max(nl, 0.25); sl *= min(1.0, 3.0 / max(length(sl), 1e-4)) * sz / su;
  let disc = shadow_u.sun.w; let rs = clamp(shadow_u.pen.x * disc * su, 2.0 / N, 16.0 / N);
  //                                                                     
  let e = rs * 0.7; let zb0 = q.z - e * 1.5 * sz / su; let zf0 = q.z + e * 0.5 * sz / su;
  let c0 = textureSampleCompareLevel(${T}, ltShS, q.xy, layer, q.z);
  let o1 = R * vec2f(e, e * 0.4); let o2 = vec2f(-o1.y, o1.x);
  if (c0 > 0.99) {
    let s = textureSampleCompareLevel(${T}, ltShS, q.xy + o1, layer, zb0) + textureSampleCompareLevel(${T}, ltShS, q.xy - o1, layer, zb0) + textureSampleCompareLevel(${T}, ltShS, q.xy + o2, layer, zb0) + textureSampleCompareLevel(${T}, ltShS, q.xy - o2, layer, zb0);
    if (s > 3.99) { return vec2f(1.0, -1.0); }
  } else if (c0 < 0.01) {
    let s = textureSampleCompareLevel(${T}, ltShS, q.xy + o1, layer, zf0) + textureSampleCompareLevel(${T}, ltShS, q.xy - o1, layer, zf0) + textureSampleCompareLevel(${T}, ltShS, q.xy + o2, layer, zf0) + textureSampleCompareLevel(${T}, ltShS, q.xy - o2, layer, zf0);
    if (s < 0.01 && maxD > 1e8) { return vec2f(0.0, -1.0); }
  }
  let hi = vec2i(i32(N) - 1);
  var zb = 0.0; var nb = 0.0;
  let z0 = textureLoad(${T}, clamp(vec2i(q.xy * N), vec2i(0), hi), layer, 0);
  if (z0 < q.z) { zb = z0; nb = 1.0; }
  for (var i = 0; i < 8; i++) {
    let o = R * SPB[i] * rs;
    let z = textureLoad(${T}, clamp(vec2i((q.xy + o) * N), vec2i(0), hi), layer, 0);
    if (z < q.z + min(dot(sl, o), 0.0) - texel * 1.5 * sz) { zb += z; nb += 1.0; }
  }
  if (nb == 0.0) { return vec2f(c0, -1.0); }
  let dist = max(q.z - zb / nb, 0.0) / sz; let radM = dist * disc;
  let fade = smoothstep(maxD * 0.5, maxD, dist);
  if (fade >= 1.0) { return vec2f(1.0, radM); }
  if (radM < fw * 1.5 && maxD > 1e8) { return vec2f(c0, -1.0); }
  let rad = clamp(radM * su, 1.0 / N, rs);
  var acc = 0.0;
  for (var i = 0; i < 10; i++) {
    let o = R * SPF[i] * rad;
    acc += textureSampleCompareLevel(${T}, ltShS, q.xy + o, layer, q.z + min(dot(sl, o), 0.3 * rad * sz / su) - rad * 0.2 * sz / su);
  }
  return vec2f(mix(acc * 0.1, 1.0, fade), radM);
}`;

export const nearCode = (h) =>
  HEAD(h) +
  PCSS('pcss', 'ltShT') +
  PCSS('pcssF', 'farT') +
  /* wgsl */ `
@group(0) @binding(8) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var oB: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var oC: texture_storage_2d<r32float, write>;
fn sectors(a: f32, b: f32) -> u32 {
  let s = u32(clamp(a, 0.0, 1.0) * 32.0); let e = u32(ceil(clamp(b, 0.0, 1.0) * 32.0));
  if (e <= s || s >= 32u) { return 0u; }
  let c = min(e - s, 31u); return select(((1u << c) - 1u) << s, 0xffffffffu, e - s >= 32u);
}
fn facos(x: f32) -> f32 { let r = (-0.156583 * abs(x) + 1.570796) * sqrt(max(1.0 - abs(x), 0.0)); return select(r, 3.14159265 - r, x < 0.0); }

@compute @workgroup_size(8, 8) fn near(@builtin(global_invocation_id) g: vec3u) {
  if (any(vec2f(g.xy) >= shadow_u.hres.xy)) { return; }
  let px = min(vec2i(g.xy) * 2, vec2i(shadow_u.res.xy) - 1); let fc = vec2f(px) + 0.5; let d = dAt(px);
  if (d > 1e8) { textureStore(oA, g.xy, vec4f(1, 1, 1, 0)); textureStore(oB, g.xy, vec4f(0)); textureStore(oC, g.xy, vec4f(1e9)); return; }
  let ray = shadow_view(fc); let p = ray * d; let V = -normalize(ray); let fw = shadow_foot(d);
  let n = nAt(px); let ng = geoN(px, p, d, n);
  let fr = shadow_u.jit.z; let gp = vec2f(g.xy);
  let j0 = fract(shadow_ign(gp) + fr * 0.618034); let j1 = fract(shadow_ign(gp.yx + vec2f(17.0, 59.0)) + fr * 0.754877);
  let sc = shadow_u.res.y / 1080.0;

  //                                                 
  let Rp = clamp(clamp(shadow_u.ao.x * sc * fw, shadow_u.dbg.y, shadow_u.dbg.z) / fw, 16.0 * sc, 100.0 * sc);
  let R = Rp * fw; let thick = R * shadow_u.ao.z;
  let po = p + ng * fw * 0.75;
  var vis = 0.0; var bent = vec3f(0); var wsum = 0.0;
  let cheap = shadow_u.pen.w > 0.5; let NS = select(2, 1, cheap); let NT = select(5, 4, cheap);
  for (var s = 0; s < NS; s++) {
    let phi = (f32(s) + j0) * 3.14159265 / f32(NS);
    let sd = vec2f(cos(phi), sin(phi));
    let dw = shadow_u.right.xyz * sd.x - shadow_u.up.xyz * sd.y;
    let od = normalize(dw - V * dot(dw, V)); let axis = cross(od, V);
    let pn = ng - axis * dot(ng, axis); let pl = length(pn);
    let na = select(-1.0, 1.0, dot(od, pn) > 0.0) * facos(clamp(dot(pn / max(pl, 1e-5), V), -1.0, 1.0));
    var mask = 0u;
    for (var k = 0; k < 2; k++) {
      let side = f32(k) * 2.0 - 1.0; let jj = fract(j1 + f32(s) * 0.5 + f32(k) * 0.25);
      for (var t = 0; t < NT; t++) {
        let u = (f32(t) + jj) / f32(NT);
        let q = fc + sd * side * max(u * u * Rp, 1.5 + f32(t));
        if (any(q < vec2f(0)) || any(q >= shadow_u.res.xy)) { break; }
        let qi = vec2i(q); let dq = textureLoad(gD, qi, 0).x; if (dq > 1e8) { continue; }
        let rq = shadow_view(vec2f(qi) + 0.5); let dv = rq * dq - po; let l2 = dot(dv, dv);
        if (l2 > R * R * 1.44) { continue; }
        let il = inverseSqrt(max(l2, 1e-12)); let fall = 1.0 - smoothstep(0.6, 1.2, 1.0 / (il * R));
        let bk = dv + normalize(rq) * (thick * (0.4 + 0.6 * fall));
        let a0 = side * facos(clamp(dot(dv, V) * il, -1.0, 1.0)); let a1 = side * facos(clamp(dot(normalize(bk), V), -1.0, 1.0));
        mask |= sectors((min(a0, a1) - na) * 0.3183099 + 0.515, (max(a0, a1) - na) * 0.3183099 + 0.5);
      }
    }
    var sv = 0.0; var sw = 0.0; var sb = 0.0;
    for (var k = 0; k < 8; k++) {
      let x = (f32(k) + 0.5) / 4.0 - 1.0; let w = 1.0 - x * x * 0.8;
      let o = (1.0 - f32(countOneBits((mask >> u32(k * 4)) & 15u)) * 0.25) * w;
      sv += o; sw += w; sb += o * x;
    }
    vis += sv / sw * pl; wsum += pl;
    let aa = na + sb / max(sv, 1e-3) * 1.5707963;
    bent += (od * sin(aa) + V * cos(aa)) * pl;
  }
  let ao = select(1.0, vis / wsum, wsum > 1e-3);
  bent = normalize(bent + ng * 0.1);

  //         
  let L = shadow_u.sun.xyz; let wp = p + shadow_u.cam.xyz;
  var soft = 1.0; var wsoft = 0.0; var con = 1.0; var anyLit = true;
  if ((dot(n, L) > -0.05 || dot(ng, L) > 0.0) && !cheap) {
    let rot = j1 * 6.2831853; let Rm = mat2x2f(cos(rot), sin(rot), -sin(rot), cos(rot));
    var r = vec2f(1.0, -1.0); var inNear = 0.0;
    if (ltSh.texel.w > 0.0) {
      inNear = edgeIn((ltSh.m[3] * vec4f(wp, 1.0)).xyz);
      if (inNear > 0.0) { r = pcss(ltSh.m[3], i32(ltSh.layer.w), shadow_u.pen.y, wp, ng, Rm, fw, 1e9); }
    }
    if (shadow_u.pen.z > 0.5) { let k = ltPick(wp, ng * 2.0);
      if (k >= 0) { let r2 = pcss(ltSh.m[k], i32(ltSh.layer[k]), shadow_u.pen.y, wp, ng, Rm, fw, 1e9);
        if (r2.x < r.x || (r.y < 0.0 && r2.y > 0.0 && r2.x <= r.x)) { r = r2; }
        if (shadow_u.pen.z > 1.5) { inNear = 1.0; } } }
    soft = r.x; wsoft = select(0.0, smoothstep(1.5, 4.0, r.y / fw), r.y > 0.0);
    if (inNear < 1.0) {
      var fv = 1.0;
      if (shadow_u.far2.x > 0.0) { let e = edgeIn((shadow_u.far * vec4f(wp, 1.0)).xyz);
        if (e > 0.0) { fv = mix(1.0, pcssF(shadow_u.far, 0, shadow_u.far2.z, wp, ng, Rm, fw, shadow_u.far2.w).x, e * shadow_u.far2.x); } }
      if (inNear <= 0.0) { soft = min(fv, r.x); wsoft = 1.0; } else { soft = mix(fv, r.x, inNear); wsoft = 1.0; }
    }
    anyLit = soft > 0.02;
    //                                                       
    if (anyLit && dot(ng, L) > 0.02 && shadow_u.k0.z > 0.0) {
      let C = shadow_u.con; let len = clamp(C.x * sc * fw, C.y, C.z); let o = p + ng * fw;
      for (var i = 0; i < 10; i++) {
        let u = (f32(i) + j0) / 10.0; let t = len * u * sqrt(u) + fw;
        let q = shadow_proj(o + L * t); if (!onScreen(q)) { break; }
        let dz = q.z - textureLoad(gD, vec2i(q.xy), 0).x;
        if (dz > fw * 0.6 && dz < max(len * C.w, fw * 4.0) + t * 0.2) {
          let ed = min(q.xy, shadow_u.res.xy - q.xy);
          con = max(smoothstep(0.7, 1.0, u), 1.0 - smoothstep(0.0, 24.0, min(ed.x, ed.y))); break; }
      }
    }
  }
  textureStore(oA, g.xy, vec4f(ao, con, soft * wsoft, wsoft));
  textureStore(oB, g.xy, vec4f(bent, 1.0));
  textureStore(oC, g.xy, vec4f(d));
}`;

export const wideCode = (h) =>
  HEAD(h) +
  /* wgsl */ `
@group(0) @binding(8) var iA: texture_2d<f32>;
@group(0) @binding(9) var iB: texture_2d<f32>;
@group(0) @binding(10) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var oB: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var<storage, read_write> outB: array<vec4u>;
fn onb(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }
fn toward(o: vec3f, D: vec3f, R: f32, fw: f32, j: f32, dim: vec2i) -> f32 {
  var v = 1.0;
  for (var t = 0; t < 4; t++) {
    let u = (f32(t) + j) / 4.0; let q = shadow_proj(o + D * (R * (0.08 + 0.92 * u * u)));
    if (!onScreen(q)) { break; }
    let dz = q.z - textureLoad(iB, min(vec2i(q.xy) / 4, dim - 1), 0).w;
    if (dz > fw * 3.0) { v = min(v, mix(u * 0.8, 1.0, smoothstep(R * 0.3, R * 0.8, dz))); }
  }
  return v;
}
fn cube(A: vec4f, B: vec2f, m: vec3f) -> f32 { let q = m * m; return q.x * select(A.y, A.x, m.x > 0.0) + q.y * select(A.w, A.z, m.y > 0.0) + q.z * select(B.y, B.x, m.z > 0.0); }
@compute @workgroup_size(8, 8) fn wide(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(oA)); let c = vec2i(g.xy); if (any(c >= dim)) { return; }
  let slot = i32(shadow_u.hres.x) * i32(shadow_u.hres.y) + dim.x * dim.y + c.y * dim.x + c.x;
  let S = textureLoad(iB, c, 0); if (S.w > 1e8) { textureStore(oA, c, vec4f(0)); textureStore(oB, c, vec4f(1, 0.5, 1, 0)); outB[slot] = vec4u(0); return; }
  let fc = vec2f(c * 4 + 1) + 0.5; let d = S.w; let p = shadow_view(fc) * d; let n = S.xyz; let fw = shadow_foot(d);
  let sc = shadow_u.res.y / 1080.0; let R = clamp(shadow_u.near.x * sc * fw, 4.0, shadow_u.near.w);
  let gp = vec2f(g.xy); let j0 = shadow_ign(gp); let j1 = shadow_ign(gp.yx + 31.0);
  let o = p + n * fw * 5.0;

  //               
  let wp = p + shadow_u.cam.xyz + n * shadow_u.vol2.y; let vq = (wp - shadow_u.vol.xyz) * shadow_u.vol.w; let ed = min(vq, 1.0 - vq);
  let w = smoothstep(0.0, 0.1, min(ed.x, min(ed.y, ed.z))) * shadow_u.vol2.x;
  let uq = clamp(vq, vec3f(0.5 / ${PN}.0), vec3f(1.0 - 0.5 / ${PN}.0)) * vec3f(1, 1, 0.5);
  let G0 = textureSampleLevel(volT, lin, uq, 0.0); let G1 = textureSampleLevel(volT, lin, uq + vec3f(0, 0, 0.5), 0.0);
  var A = mix(shadow_u.f0, G0, w); var B = mix(shadow_u.f1.xy, G1.xy, w);
  let open = mix(1.0, G1.z, w); let share = mix(0.0, G1.w, w);
  //                          
  let deep = smoothstep(shadow_u.gate.x * 0.25, shadow_u.gate.x, open);
  A *= deep; B *= deep;

  let T = onb(n);
  //                                                   
  let e0 = cube(A, B, n);
  let x0 = cube(A, B, normalize(n + T[0] * 1.5)); let x1 = cube(A, B, normalize(n - T[0] * 1.5));
  let y0 = cube(A, B, normalize(n + T[1] * 1.5)); let y1 = cube(A, B, normalize(n - T[1] * 1.5));
  let top = max(e0, max(max(x0, x1), max(y0, y1))); let mean = (e0 * 2.0 + x0 + x1 + y0 + y1) / 6.0;
  let D = normalize(n * (e0 + 0.25 * mean + 1e-6) + (T[0] * (x0 - x1) + T[1] * (y0 - y1)) * 1.5);
  outB[slot] = vec4u(pack2x16float(A.xy), pack2x16float(A.zw), pack2x16float(B), pack2x16float(vec2f(top, mean)));

  let lit = textureLoad(iA, c, 0).a;
  var acc = vec3f(0); var vis = 1.0;
  if (lit < shadow_u.l2.z * 1.5) {
    if (shadow_u.resp.w > 0.0) { vis = mix(1.0, toward(o, D, R * 0.35, fw, j0, dim), shadow_u.resp.w); }
    if (shadow_u.near.y > 0.0) {
      for (var i = 0; i < 6; i++) {
        let u = (f32(i) + j1) / 6.0; let r = sqrt(u) * 0.95; let a = f32(i) * 2.39996 + j0 * 6.2831853;
        let rd = T * vec3f(r * cos(a), r * sin(a), sqrt(1.0 - r * r));
        for (var t = 0; t < 4; t++) {
          let v = (f32(t) + fract(j0 + f32(i) * 0.618)) / 4.0;
          let q = shadow_proj(o + rd * (R * (0.05 + 0.95 * v * v))); if (!onScreen(q)) { break; }
          let qc = min(vec2i(q.xy) / 4, dim - 1); let Q = textureLoad(iB, qc, 0); let dz = q.z - Q.w;
          if (dz > fw * 2.0 && dz < R * 0.45) {
            let hq = shadow_view(vec2f(qc * 4 + 1) + 0.5) * Q.w - p; let hl = length(hq); let hd = hq / max(hl, 1e-6);
            let k = clamp(dot(hd, n) * 1.5, 0.0, 1.0) * (1.0 - smoothstep(R * 0.6, R * 1.3, hl)) * clamp(dot(Q.xyz, -hd) * 2.0 + 0.3, 0.0, 1.0);
            acc += textureLoad(iA, qc, 0).rgb * k; break;
          }
        }
      }
    }
  }
  textureStore(oA, c, vec4f(acc / 6.0, 1.0 - smoothstep(shadow_u.l2.z, shadow_u.l2.z * 1.5, lit)));
  textureStore(oB, c, vec4f(vis, share, open, 1.0));
}`;

export const blurNear = /* wgsl */ `
@group(0) @binding(0) var<uniform> shadow_u: ShadowU;
${UNI}
@group(0) @binding(8) var iA: texture_2d<f32>;
@group(0) @binding(9) var iB: texture_2d<f32>;
@group(0) @binding(10) var iC: texture_2d<f32>;
@group(0) @binding(11) var<storage, read_write> outB: array<vec4u>;
@compute @workgroup_size(8, 8) fn blurN(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(iA)); let c = vec2i(g.xy); if (any(c >= dim)) { return; }
  let d = textureLoad(iC, c, 0).x; let idx = c.y * dim.x + c.x;
  if (d > 1e8) { outB[idx] = vec4u(bitcast<u32>(d), pack2x16float(vec2f(1)), 0u, 0u); return; }
  let tol = 1.0 / (shadow_foot(d) * 5.0);
  var sa = vec4f(0); var sb = vec3f(0); var ws = 0.0; var wc = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    if (abs(x) == 2 && abs(y) == 2) { continue; }
    let q = clamp(c + vec2i(x, y), vec2i(0), dim - 1); let dq = textureLoad(iC, q, 0).x; if (dq > 1e8) { continue; }
    let r2 = f32(x * x + y * y); let e = abs(dq - d) * tol / (1.0 + r2 * 0.25);
    let w0 = exp(-e * e); if (w0 < 0.01) { continue; }
    let a = textureLoad(iA, q, 0); let b = textureLoad(iB, q, 0).xyz;
    let w = w0 * exp(-r2 / 5.0); let w2 = w0 * exp(-r2 / 1.2);
    sa += vec4f(a.x * w, a.y * w2, a.zw * w); sb += b * w; ws += w; wc += w2;
  } }
  sa /= max(vec4f(ws, wc, ws, ws), vec4f(1e-5));
  outB[idx] = vec4u(bitcast<u32>(d), pack2x16float(sa.xy), pack2x16float(sa.zw), pack4x8snorm(vec4f(sb / max(ws, 1e-5), 0.0)));
}`;
export const blurWide = (last) => /* wgsl */ `
@group(0) @binding(0) var<uniform> shadow_u: ShadowU;
${UNI}
@group(0) @binding(8) var iA: texture_2d<f32>;
@group(0) @binding(9) var iB: texture_2d<f32>;
@group(0) @binding(10) var iC: texture_2d<f32>;
${
  last
    ? '@group(0) @binding(11) var<storage, read_write> outB: array<vec4u>;'
    : `@group(0) @binding(11) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var oB: texture_storage_2d<rgba16float, write>;`
}
@compute @workgroup_size(8, 8) fn blurW(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(iA)); let c = vec2i(g.xy); if (any(c >= dim)) { return; }
  let S = textureLoad(iC, c, 0); var A = textureLoad(iA, c, 0); var B = textureLoad(iB, c, 0);
  if (S.w < 1e8) {
    let tol = 1.0 / (shadow_foot(S.w) * 16.0 + S.w * 0.01);
    var sa = vec4f(0); var sb = vec4f(0); var ws = 0.0; var wb = 0.0;
    for (var i = -4; i <= 4; i++) {
      let q = clamp(c + ${last ? 'vec2i(0, i * 2)' : 'vec2i(i * 2, 0)'}, vec2i(0), dim - 1); let Q = textureLoad(iC, q, 0); if (Q.w > 1e8) { continue; }
      let e = abs(Q.w - S.w) * tol / (1.0 + abs(f32(i)) * 0.8); let nd = max(dot(Q.xyz, S.xyz), 0.0);
      let w = max(exp(-e * e) * exp(-f32(i * i) / 10.0) * (0.2 + nd * nd), select(0.0, 1e-4, i == 0));
      if (w < 1e-5) { continue; }
      let a = textureLoad(iA, q, 0); let b = textureLoad(iB, q, 0);
      sa += vec4f(a.rgb * a.a, a.a) * w; ws += w;
      let k = w * (0.05 + a.a); sb += b * k; wb += k;
    }
    A = vec4f(sa.rgb / max(sa.a, 1e-5), ${last ? 'sa.a / ws' : 'min(sa.a / ws * 4.0, 1.0)'}); B = sb / max(wb, 1e-8);
  }
  ${
    last
      ? `outB[i32(shadow_u.hres.x) * i32(shadow_u.hres.y) + c.y * dim.x + c.x] = vec4u(bitcast<u32>(S.w), pack2x16float(A.xy), pack2x16float(vec2f(A.z, B.x)), pack2x16float(B.yz));`
      : 'textureStore(oA, c, A); textureStore(oB, c, B);'
  }
}`;

export const BIND = 60;
export const shadeDecl = /* wgsl */ `
@group(0) @binding(${BIND}) var<uniform> shadow_u: ShadowU;
@group(0) @binding(${BIND + 1}) var<storage, read> shadow_b: array<vec4u>;
${UNI}
var<private> shadow_A: vec4f;   //                                               
var<private> shadow_N: vec3f;   //            
var<private> shadow_W: vec3f;   //            
var<private> shadow_Q: vec3f;   //                                                            
var<private> shadow_C0: vec4f;  //                                
var<private> shadow_C1: vec4f;  //                                              
var<private> shadow_add: vec3f;
fn shadow_fetch(px: vec2i, d: f32, n: vec3f) {
  let dim = vec2i(shadow_u.hres.xy); let fw = shadow_foot(d); let tol = 1.0 / (fw * 3.0 + d * 0.002);
  let h = vec2f(px) * 0.5; let b = px / 2; let f = h - floor(h);
  var A = vec4f(0); var B = vec3f(0); var ws = 0.0; var best = 1e30; var bb = vec4u(0);
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1); let c = min(b + o, dim - 1); let v = shadow_b[c.y * dim.x + c.x];
    let e = abs(bitcast<f32>(v.x) - d) * tol; if (e < best) { best = e; bb = v; }
    let bw = select(1.0 - f, f, o == vec2i(1)); let w = (bw.x * bw.y + 0.01) * exp(-e * e);
    A += vec4f(unpack2x16float(v.y), unpack2x16float(v.z)) * w; B += unpack4x8snorm(v.w).xyz * w; ws += w;
  }
  if (ws > 1e-3) { shadow_A = A / ws; shadow_N = B / ws; }
  else if (bitcast<f32>(bb.x) < 1e8) { shadow_A = vec4f(unpack2x16float(bb.y), unpack2x16float(bb.z)); shadow_N = unpack4x8snorm(bb.w).xyz; }
  else { shadow_A = vec4f(1, 1, 0, 0); shadow_N = n; }
  shadow_N = normalize(shadow_N + n * 0.05); shadow_add = vec3f(0);
}
fn shadow_fetchW(px: vec2i, d: f32) {
  let dim = vec2i(shadow_u.hres.xy); let wd = (vec2i(shadow_u.res.xy) + 3) / 4; let base = dim.x * dim.y; let base2 = base + wd.x * wd.y;
  let h = max((vec2f(px) - 1.0) * 0.25, vec2f(0)); let b = vec2i(h); let f = fract(h); let tol = 1.0 / (shadow_foot(d) * 10.0 + d * 0.01);
  var W = vec3f(0); var Q = vec3f(0); var C0 = vec4f(0); var C1 = vec4f(0); var ws = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1); let c = min(b + o, wd - 1); let k = c.y * wd.x + c.x; let v = shadow_b[base + k];
    let dq = bitcast<f32>(v.x); if (dq > 1e8) { continue; }
    let e = abs(dq - d) * tol; let bw = select(1.0 - f, f, o == vec2i(1)); let w = (bw.x * bw.y + 0.02) * (exp(-e * e) + 1e-3);
    let m = unpack2x16float(v.z); W += vec3f(unpack2x16float(v.y), m.x) * w; Q += vec3f(m.y, unpack2x16float(v.w)) * w; ws += w;
    let u = shadow_b[base2 + k]; C0 += vec4f(unpack2x16float(u.x), unpack2x16float(u.y)) * w; C1 += vec4f(unpack2x16float(u.z), unpack2x16float(u.w)) * w;
  }
  if (ws > 0.0) { shadow_W = W / ws; shadow_Q = Q / ws; shadow_C0 = C0 / ws; shadow_C1 = C1 / ws; }
  else { shadow_W = vec3f(0); shadow_Q = vec3f(1, 0, 1); shadow_C0 = shadow_u.f0; let m = (dot(shadow_u.f0, vec4f(1)) + shadow_u.f1.x + shadow_u.f1.y) / 6.0; shadow_C1 = vec4f(shadow_u.f1.xy, m * 1.5, m); }
}
fn shadow_ao() -> f32 {
  let a = pow(clamp(shadow_A.x, 0.0, 1.0), shadow_u.ao.y * max(shadow_u.k0.y, 1.0));
  let m = a / (1.0 - shadow_u.ao.w * (1.0 - a));   //                                 
  return mix(1.0, m, min(shadow_u.k0.y, 1.0));
}
fn shadow_crisp(m: mat4x4f, layer: i32, texel: f32, wp: vec3f, ng: vec3f) -> f32 {
  let L = shadow_u.sun.xyz; let nl = clamp(dot(ng, L), 0.0, 1.0);
  let q = (m * vec4f(wp + ng * texel * (1.0 + 1.5 * (1.0 - nl)) + L * texel * 0.75, 1.0)).xyz; let o = 0.55 / shadow_u.pen.y;
  return 0.5 * (textureSampleCompareLevel(ltShT, ltShS, q.xy + vec2f(o, o * 0.5), layer, q.z) + textureSampleCompareLevel(ltShT, ltShS, q.xy - vec2f(o, o * 0.5), layer, q.z));
}
fn shadow_geo(px: vec2i, p: vec3f, d: f32, n: vec3f) -> vec3f {
  let fw = shadow_foot(d); let mx = vec2i(shadow_u.res.xy) - 1;
  let pr = min(px + vec2i(1, 0), mx); let pl = max(px - vec2i(1, 0), vec2i(0)); let pd = min(px + vec2i(0, 1), mx); let pu = max(px - vec2i(0, 1), vec2i(0));
  let dr = hostD(pr); let dl = hostD(pl); let dd = hostD(pd); let du = hostD(pu);
  let ex = select(p - shadow_view(vec2f(pl) + 0.5) * dl, shadow_view(vec2f(pr) + 0.5) * dr - p, abs(dr - d) < abs(dl - d));
  let ey = select(p - shadow_view(vec2f(pu) + 0.5) * du, shadow_view(vec2f(pd) + 0.5) * dd - p, abs(dd - d) < abs(du - d));
  let g = cross(ey, ex); let l = length(g);
  if (l > 1e-20 && max(length(ex), length(ey)) < fw * 12.0) { return select(g, -g, dot(g, p) > 0.0) / l; }
  return n;
}
fn shadow_sun(px: vec2i, p: vec3f, d: f32, wp: vec3f, n: vec3f) -> f32 {
  if (!shadow_on() || shadow_u.pen.w > 0.5) { return hostSun(wp, n); }
  let ws = clamp(shadow_A.w, 0.0, 1.0); var v = shadow_A.z / max(ws, 1e-3);
  if (ws < 0.98) {
    let ng = shadow_geo(px, p, d, n); var c = 1.0;
    if (ltSh.texel.w > 0.0 && ltIn((ltSh.m[3] * vec4f(wp, 1.0)).xyz)) { c = shadow_crisp(ltSh.m[3], i32(ltSh.layer.w), ltSh.texel.w, wp, ng); }
    if (shadow_u.pen.z > 0.5) { let k = ltPick(wp, ng * 2.0); if (k >= 0) { c = min(c, shadow_crisp(ltSh.m[k], i32(ltSh.layer[k]), ltSh.texel[k], wp, ng)); } }
    v = mix(c, v, ws);
  }
  v = min(v, mix(1.0, shadow_A.y, shadow_u.k0.z));
  if (shadow_u.k0.x < 1.0) { v = mix(hostSun(wp, n), v, shadow_u.k0.x); }
  return v;
}
//                                                  
fn shadow_cav() -> f32 { if (!shadow_on()) { return 1.0; } return mix(1.0, smoothstep(0.1, 0.65, shadow_A.x), shadow_u.k0.w); }

//                                                                                          
fn shadow_bounce(px: vec2i, d: f32, n: vec3f, alb: vec3f, metal: f32, rough: f32, nl: f32, sh: f32, prior: f32) -> vec3f {
  let l1 = shadow_u.l1; let l2 = shadow_u.l2; let gt = shadow_u.gate; let rs = shadow_u.resp;
  let y = max(shadow_lum(alb), 0.01);
  let a = min(alb / y, vec3f(2.0)) * (rs.z * pow(y / rs.z, rs.y)) * mix(1.0, rs.x * mix(0.5, 1.2, rough), metal);
  let had = prior / max(shadow_lum(a) * l1.x, 1e-4);   //                                  
  let shade = (1.0 - smoothstep(0.02, l2.z, sh * max(nl, 0.0))) * (1.0 - smoothstep(gt.w, gt.w * 2.5, had));
  if (shade <= 0.0 || l1.x <= 0.0) { return vec3f(0); }
  shadow_fetchW(px, d);
  let q = n * n; let C0 = shadow_C0; let C1 = shadow_C1;
  var e = q.x * select(C0.y, C0.x, n.x > 0.0) + q.y * select(C0.w, C0.z, n.y > 0.0) + q.z * select(C1.y, C1.x, n.z > 0.0);
  //                                                                   
  let gv = vec3f(C0.x - C0.y, C0.z - C0.w, C1.x - C1.y); let avg = (C0.x + C0.y + C0.z + C0.w + C1.x + C1.y) / 6.0;
  let gl = length(gv); let aniso = clamp(gl / max(2.0 * avg, 1e-6), 0.0, 1.0);
  let D = normalize(gv / max(gl, 1e-7) + shadow_u.d1.xyz * shadow_u.d1.w + vec3f(1e-5));
  let dq = D * D; let peak = dq.x * select(C0.y, C0.x, D.x > 0.0) + dq.y * select(C0.w, C0.z, D.y > 0.0) + dq.z * select(C1.y, C1.x, D.z > 0.0);
  let lobe = max(peak, avg * (1.0 + min(shadow_u.d1.w, 1.0))) * smoothstep(l2.y, 0.95, dot(n, D));
  e = mix(e, lobe, l2.x * max(smoothstep(0.1, 0.5, aniso), min(shadow_u.d1.w, 1.0)));
  e *= shadow_Q.x * mix(1.0, l2.w, smoothstep(0.0, 0.5, nl));
  e = l1.w * pow(max(e, 0.0) / l1.w, l1.z);
  var c = mix(shadow_u.hueS.rgb, shadow_u.hueB.rgb, clamp(shadow_Q.y, 0.0, 1.0)) * e;
  let nq = shadow_sat(shadow_W, 0.7) * (shadow_u.near.y / l1.x);
  c += nq / (1.0 + shadow_lum(nq) / max(shadow_u.near.z, 1e-5));
  //                                                                         
  c *= smoothstep(gt.y * 0.5, gt.y, shadow_A.x) * shade;
  let l = shadow_lum(c); let kept = max(l - had * gt.z, l * 0.25);
  c *= kept / max(l, 1e-6);
  let x = kept / max(l1.y, 1e-5); c /= sqrt(1.0 + x * x);
  return a * c * (l1.x * shadow_u.k0.x);
}
`;
