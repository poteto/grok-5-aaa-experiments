export const TX_WGSL = /*wgsl*/ `
//
//
fn txNormal(xy: vec2f) -> vec3f { let n = xy * 2.0 - 1.0; return normalize(vec3f(n, sqrt(max(1.0 - dot(n, n), 0.0004)))); }
fn txStrength(n: vec3f, k: f32) -> vec3f { return normalize(vec3f(n.xy * k, n.z)); }
//
fn txRoughen(r: f32, v: f32) -> f32 { let a = r * r; return min(sqrt(sqrt(a * a + v)), 1.0); }

//
struct TxSurf {
  albedo: vec3f,     //
  alpha: f32,        //
  normal: vec3f,     //
  rough: f32,        //
  ao: f32,
  height: f32,       //
  mask: f32,
  metal: f32,
  mask2: f32,
  mask3: f32,
};
//
fn txUnpack4(c: vec4f, n: vec4f, d: vec4f, e: vec4f, cut: bool) -> TxSurf {
  var s: TxSurf;
  s.albedo = c.rgb; s.alpha = select(1.0, c.a, cut); s.height = select(c.a, e.z, cut);
  s.normal = txNormal(n.xy); s.rough = d.x; s.ao = d.y; s.mask = d.z; s.metal = d.w;
  s.mask2 = e.x; s.mask3 = e.y;
  return s;
}
fn txUnpack(c: vec4f, n: vec4f, d: vec4f) -> TxSurf { return txUnpack4(c, n, d, vec4f(0.0, 0.0, 0.5, 0.0), false); }
//
fn txUnpackCompact(c: vec4f, n: vec4f, d: vec4f) -> TxSurf { return txUnpack4(c, n, vec4f(n.z, n.w, d.x, d.y), vec4f(d.z, d.w, 0.5, 0.0), false); }
fn txMix(a: TxSurf, b: TxSurf, t: f32) -> TxSurf {
  var s: TxSurf;
  s.albedo = mix(a.albedo, b.albedo, t); s.alpha = mix(a.alpha, b.alpha, t); s.normal = normalize(mix(a.normal, b.normal, t) + vec3f(0.0, 0.0, 1e-4));
  s.rough = mix(a.rough, b.rough, t); s.ao = mix(a.ao, b.ao, t); s.height = mix(a.height, b.height, t);
  s.mask = mix(a.mask, b.mask, t); s.metal = mix(a.metal, b.metal, t); s.mask2 = mix(a.mask2, b.mask2, t); s.mask3 = mix(a.mask3, b.mask3, t);
  return s;
}

//
fn txToWorld(n: vec3f, t: vec3f, b: vec3f, g: vec3f) -> vec3f { return normalize(t * n.x + b * n.y + g * n.z); }
fn txToTangent(v: vec3f, t: vec3f, b: vec3f, g: vec3f) -> vec3f { return vec3f(dot(v, t), dot(v, b), dot(v, g)); }
//
fn txFrame(g: vec3f, dpx: vec3f, dpy: vec3f, dux: vec2f, duy: vec2f) -> mat3x3f {
  let sg = select(1.0, -1.0, dot(cross(dpx, dpy), g) < 0.0);
  let p2 = cross(dpy, g) * sg; let p1 = cross(g, dpx) * sg;
  var t = p2 * dux.x + p1 * duy.x; var b = -(p2 * dux.y + p1 * duy.y);
  let k = inverseSqrt(max(max(dot(t, t), dot(b, b)), 1e-30));
  return mat3x3f(t * k, b * k, g);
}
fn txApply(f: mat3x3f, n: vec3f) -> vec3f { return normalize(f * n); }

//
fn txHeightBlend(t: f32, ha: f32, hb: f32, soft: f32) -> f32 {
  let d = clamp((hb - ha) * 0.9, -0.6, 0.6);
  return smoothstep(-soft, soft, (saturate(t) * 2.0 - 1.0) * (0.6 + soft) + d);
}
fn txBlend(a: TxSurf, b: TxSurf, t: f32, soft: f32) -> TxSurf { return txMix(a, b, txHeightBlend(t, a.height, b.height, soft)); }
//
fn txHeightBlend4(w: vec4f, h: vec4f, soft: f32) -> vec4f {
  let s = select(vec4f(-9.0), h + w, w > vec4f(0.001));
  let top = max(max(s.x, s.y), max(s.z, s.w)) - soft;
  let k = max(s - top, vec4f(0.0)) * min(w * 4.0, vec4f(1.0));
  return k / max(dot(k, vec4f(1.0)), 1e-5);
}

//
//
fn txParallax(t: texture_2d<f32>, s: sampler, ch: vec4f, uv: vec2f, v: vec3f, depth: f32, mid: f32, lod: f32) -> vec2f {
  if (depth <= 0.0) { return uv; }
  let off = -vec2f(v.x, -v.y) / max(v.z, 0.15) * depth;
  let n = i32(clamp(length(off) * f32(textureDimensions(t).x) / exp2(lod) * 0.5, 4.0, 20.0));
  let st = 1.0 / f32(n);
  var z = 0.0; var d = 1.0 - dot(textureSampleLevel(t, s, uv + off * (mid - 1.0), lod), ch); var prev = d;
  for (var k = 0; k < 20; k++) {
    if (k >= n || z >= d) { break; }
    prev = d - z; z += st; d = 1.0 - dot(textureSampleLevel(t, s, uv + off * (z + mid - 1.0), lod), ch);
  }
  let aft = z - d; let r = select(z - st * aft / max(aft + prev, 1e-4), 0.0, z <= 0.0);
  return uv + off * (r + mid - 1.0);
}
fn txParallaxLayer(t: texture_2d_array<f32>, s: sampler, i: i32, ch: vec4f, uv: vec2f, v: vec3f, depth: f32, mid: f32, lod: f32) -> vec2f {
  if (depth <= 0.0) { return uv; }
  let off = -vec2f(v.x, -v.y) / max(v.z, 0.15) * depth;
  let n = i32(clamp(length(off) * f32(textureDimensions(t).x) / exp2(lod) * 0.5, 4.0, 20.0));
  let st = 1.0 / f32(n);
  var z = 0.0; var d = 1.0 - dot(textureSampleLevel(t, s, uv + off * (mid - 1.0), i, lod), ch); var prev = d;
  for (var k = 0; k < 20; k++) {
    if (k >= n || z >= d) { break; }
    prev = d - z; z += st; d = 1.0 - dot(textureSampleLevel(t, s, uv + off * (z + mid - 1.0), i, lod), ch);
  }
  let aft = z - d; let r = select(z - st * aft / max(aft + prev, 1e-4), 0.0, z <= 0.0);
  return uv + off * (r + mid - 1.0);
}
// ---- end tx helpers
`;

export const txWGSL = (p) =>
  !p || p === 'tx' ? TX_WGSL : TX_WGSL.replace(/\btx(?=[A-Z])/g, p).replace(/\bTx(?=[A-Z])/g, p);
