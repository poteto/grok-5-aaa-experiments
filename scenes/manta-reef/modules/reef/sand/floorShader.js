import { CLIP_M } from './floor.js';

export const FIELD_WGSL = `
struct SandFieldU {
  rect: vec4f,   //
  dims: vec4f,   //
  outer: vec4f,  //
};
@group(3) @binding(0) var<uniform> sfield: SandFieldU;
@group(3) @binding(1) var sfGeo: texture_2d<f32>;    //
@group(3) @binding(2) var sfMatA: texture_2d<f32>;   //
@group(3) @binding(3) var sfMatB: texture_2d<f32>;   //
@group(3) @binding(4) var sfOuter: texture_2d<f32>;  //

fn sfLoad(t: texture_2d<f32>, i: vec2i, n: vec2i) -> vec4f { return textureLoad(t, clamp(i, vec2i(0), n - 1), 0); }
fn sfBilerp(t: texture_2d<f32>, g: vec2f, n: vec2i) -> vec4f {
  let fl = floor(g); let f = g - fl; let i = vec2i(fl);
  let a = sfLoad(t, i, n); let b = sfLoad(t, i + vec2i(1, 0), n);
  let c = sfLoad(t, i + vec2i(0, 1), n); let d = sfLoad(t, i + vec2i(1, 1), n);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
fn sfGrid(xz: vec2f) -> vec2f { return (xz - sfield.rect.xy) / sfield.rect.z; }
fn sfInsideW(xz: vec2f) -> f32 {
  let g = sfGrid(xz);
  let e = min(min(g.x, g.y), min(sfield.dims.x - 1.0 - g.x, sfield.dims.y - 1.0 - g.y)) * sfield.rect.z;
  let t = clamp(e / 4.0, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
fn sfOuterAt(xz: vec2f) -> vec4f {
  let g = (xz - sfield.dims.zw) / sfield.outer.x;
  return sfBilerp(sfOuter, g, vec2i(sfield.outer.yz));
}
//
fn sfGeoAt(xz: vec2f) -> vec4f {
  let w = sfInsideW(xz);
  var r = vec4f(0.0);
  if (w < 1.0) { r = sfOuterAt(xz); }
  if (w > 0.0) {
    let g = sfBilerp(sfGeo, sfGrid(xz), vec2i(sfield.dims.xy));
    r = mix(r, g, w);
  }
  return r;
}
fn sfUV(xz: vec2f) -> vec2f { return (sfGrid(xz) + 0.5) / sfield.dims.xy; }
`;

export const FLOOR_VS =
  FIELD_WGSL +
  `
struct ClipLevel { o: vec4f };   //
@group(3) @binding(5) var<uniform> clipLevels: array<ClipLevel, 16>;

struct COut {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) wpos: vec3f,
};

const CLIP_HALF = ${CLIP_M / 2}.0;

//
fn floorHeight(xz: vec2f, w: vec2f) -> f32 {
  let g = sfGeoAt(xz);
  var h = g.x;
  if (w.x > 0.0 && g.y >= 0.01) { h += rpHeight(xz, g.z, min(g.y, 1.6)) * w.x; }
  if (w.y > 0.0 && g.w > 0.01) { h += rpMound(xz).x * min(g.w, 1.5) * w.y; }
  return h;
}

fn rippleWeight(xz: vec2f, s: f32) -> vec2f {
  let d = distance(xz, frame.camPos.xz);
  return vec2f((1.0 - smoothstep(5.0, 10.0, d)) * (1.0 - smoothstep(0.05, 0.09, s)),
               (1.0 - smoothstep(10.0, 18.0, d)) * (1.0 - smoothstep(0.13, 0.25, s)));
}

@vertex fn vs(@location(0) ij: vec2f, @builtin(instance_index) li: u32) -> COut {
  let L = clipLevels[li].o;
  let s = L.z;
  var xz = L.xy + ij * s;
  //
  let cd = max(abs(xz.x - frame.camPos.x), abs(xz.y - frame.camPos.z)) / s;  //
  let alpha = clamp((cd - CLIP_HALF * 0.62) / (CLIP_HALF * 0.25), 0.0, 1.0);
  let rw = rippleWeight(xz, s);
  let odd = fract(ij * 0.5) * 2.0;  //
  let isOdd = odd.x + odd.y > 0.5;
  //
  let taps = select(1, select(2, 3, isOdd), alpha > 0.0);
  var h = 0.0; var hc = 0.0;
  for (var t = 0; t < taps; t++) {
    let q = xz + odd * s * select(select(1.0, -1.0, t == 1), 0.0, t == 0);
    let v = floorHeight(q, select(rippleWeight(q, s * 2.0), rw, t == 0));
    if (t == 0) { h = v; } else { hc += v / f32(taps - 1); }
  }
  if (taps > 1) { h = mix(h, hc, alpha); }
  var o: COut;
  o.wpos = vec3f(xz.x, h, xz.y);
  o.clip = frame.viewProj * vec4f(o.wpos, 1.0);
  return o;
}
`;

export const FLOOR_FS = `
@fragment fn fs(i: COut) -> @location(0) vec4f {
  let xz = i.wpos.xz;
  let e = sfield.rect.z;
  let w = sfInsideW(xz);
  var t: array<vec4f, 5>;
  for (var k = 0; k < 5; k++) {
    let sg = select(-e, e, (k & 1) == 1);
    t[k] = sfGeoAt(xz + select(select(vec2f(0.0, sg), vec2f(sg, 0.0), k < 3), vec2f(0.0), k == 0));
  }
  let g0 = t[0]; let dx = t[1] - t[2]; let dz = t[3] - t[4];
  let n = sandSafeNorm(vec3f(clamp(-dx.x, -4.0, 4.0), 2.0 * e, clamp(-dz.x, -4.0, 4.0)));
  let bendG = clamp(vec2f(dx.z, dz.z) / (2.0 * e), vec2f(-2.0), vec2f(2.0));
  let uv = sfUV(xz);
  var ma = textureSampleLevel(sfMatA, linearClamp, uv, 0.0);
  var mb = textureSampleLevel(sfMatB, linearClamp, uv, 0.0);
  ma = clamp(mix(vec4f(1.0, 0.12, 0.25, 0.0), ma, w), vec4f(0.0), vec4f(1.0));
  mb = clamp(mix(vec4f(0.5, 0.0, 0.0, 0.0), mb, w), vec4f(0.0), vec4f(1.0));

  var s: SandIn;
  s.wpos = i.wpos; s.n = n;
  s.vdist = distance(i.wpos, frame.camPos.xyz);
  s.px = s.vdist * 2.0 / max(frame.proj[1][1] * frame.resolution.y, 1e-3);
  s.ao = ma.x; s.rippleMask = clamp(g0.y, 0.0, 1.0); s.dark = ma.y;
  var ex: SandExtra;
  ex.hash = ma.z; ex.cyano = ma.w; ex.bio = mb.x; ex.shelter = mb.y;
  var ex2: SandExtra2;
  ex2.bend = g0.z; ex2.bendG = bendG; ex2.relief = g0.w; ex2.amp = g0.y;
  //
  ex2.rubble = max(mb.z * smoothstep(10.0, 20.0, s.vdist), mb.w * smoothstep(1.0, 4.0, s.vdist));
  let surf = sandSurfaceFull(s, ex, ex2);
  return vec4f(shadeSurface(surf, i.wpos), 1.0);
}
`;
