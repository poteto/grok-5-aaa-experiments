import { meshCommon, MESH_VS, MESH_SHADOW_VS } from './mesh.wgsl.js';
import { tubeWGSL } from './tube.wgsl.js';

const swap = (src, a, b) => {
  if (!src.includes(a)) throw new Error('soft: cannot adapt shader, missing ' + a);
  return src.replace(a, b);
};

const shared = (G, guest) => {
  let m = meshCommon(G);
  m = swap(m, `@group(${G}) @binding(0) var<storage, read> mNodes: array<vec4f>;`, '');
  m = swap(m, `@group(${G}) @binding(1) var<storage, read> mSolved: array<vec4f>;`, '');
  m = m.replace(/\bmNodes\b/g, 'sNodes').replace(/\bmSolved\b/g, 'sSolved');
  return (
    tubeWGSL(G) +
    m +
    `
@group(${G}) @binding(6) var<storage, read> mVerts: array<u32>; //
fn mvf(i: u32) -> f32 { return bitcast<f32>(mVerts[i]); }
fn mv3(i: u32) -> vec3f { return vec3f(mvf(i), mvf(i + 1u), mvf(i + 2u)); }
fn mv4(i: u32) -> vec4f { return vec4f(mv3(i), mvf(i + 3u)); }
fn meshFetch(vi: u32) -> MIn {
  let o = vi * 21u;
  var v: MIn;
  v.pos = mv3(o); v.nrm = mv3(o + 3u); v.uv = vec2f(mvf(o + 6u), mvf(o + 7u));
  v.nodes = vec2u(mVerts[o + 8u], mVerts[o + 9u]); v.wa = vec2f(mvf(o + 10u), mvf(o + 11u));
  v.ext = mv4(o + 12u); v.thin = mv4(o + 16u); v.seed = mVerts[o + 20u];
  return v;
}
const TUBE_BIT: u32 = 0x40000000u;
const GUEST_BIT: u32 = 0x20000000u;
struct GuestV { wp: vec3f, nrm: vec3f, cov: f32 };
` +
    (guest
      ? `@group(${G}) @binding(7) var<storage, read> guestData: array<vec4f>;\n` + guest.vertex
      : 'fn guestVertex(pos: vec3f, nrm: vec3f, uv: vec2f, ext: vec4f, ii: u32) -> GuestV { return GuestV(pos, nrm, 1.0); }\n')
  );
};

export const unifiedVS = (guest) =>
  shared(2, guest) +
  swap(
    MESH_VS,
    '@vertex fn vsMesh(v: MIn, @builtin(instance_index) ii: u32) -> MVout {',
    'fn meshVertex(v: MIn, ii: u32) -> MVout {',
  ) +
  `
struct UOut {
  @builtin(position) @invariant clip: vec4f,
  @location(0) wp: vec3f, @location(1) @interpolate(perspective, centroid) nrm: vec3f, @location(2) @interpolate(perspective, centroid) uv: vec2f,
  @location(3) @interpolate(perspective, centroid) ext: vec4f, @location(4) lp: vec3f, @location(5) @interpolate(perspective, centroid) along: f32,
  @location(6) @interpolate(perspective, centroid) cov: vec3f,
  @location(7) @interpolate(flat) seed: u32,
};
@vertex fn vsSoft(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> UOut {
  var o: UOut;
  if ((vi & TUBE_BIT) != 0u) {
    let v = tubeVertex(vi, ii, meshCam.y, frame.camPos.xyz, meshCam.x, 0.0);
    o.clip = frame.viewProj * vec4f(v.pos, 1.0);
    o.wp = v.pos; o.nrm = v.nrm; o.uv = v.uv; o.lp = v.pos; o.along = v.along;
    o.ext = vec4f(v.ao, v.var_, f32(v.mat), v.rad * 1000.0);
    o.cov = vec3f(v.cov, v.sub, 1.0); o.seed = v.seed;
    return o;
  }
  if ((vi & GUEST_BIT) != 0u) {
    let v = meshFetch(vi & 0x1fffffffu);
    let g = guestVertex(v.pos, v.nrm, v.uv, v.ext, ii);
    o.clip = frame.viewProj * vec4f(g.wp, 1.0);
    o.wp = g.wp; o.nrm = g.nrm; o.uv = v.uv; o.ext = v.ext; o.lp = v.pos; o.along = 0.0;
    o.cov = vec3f(g.cov, 0.0, 2.0); o.seed = ii;
    return o;
  }
  let m = meshVertex(meshFetch(vi), ii);
  o.clip = m.clip; o.wp = m.wp; o.nrm = m.nrm; o.uv = m.uv; o.ext = m.ext; o.lp = m.lp; o.along = m.along;
  o.cov = vec3f(m.cov, 0.0); o.seed = m.seed;
  return o;
}
`;

export const unifiedShadowVS = (guest) =>
  shared(1, guest) +
  swap(
    MESH_SHADOW_VS,
    '@vertex fn vsMeshShadow(v: MIn) -> @builtin(position) vec4f {',
    'fn meshShadowVertex(v: MIn) -> vec4f {',
  ) +
  `
@vertex fn vsSoftShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  if ((vi & TUBE_BIT) != 0u) {
    let v = tubeVertex(vi, ii, 0.0, vec3f(0.0), 0.0, shadowView.cascade.y * 0.6);
    return shadowView.viewProj * vec4f(v.pos, 1.0);
  }
  if ((vi & GUEST_BIT) != 0u) {
    let v = meshFetch(vi & 0x1fffffffu);
    return shadowView.viewProj * vec4f(guestVertex(v.pos, v.nrm, v.uv, v.ext, ii).wp, 1.0);
  }
  return meshShadowVertex(meshFetch(vi));
}
`;

export const guestFS = (guest) =>
  `
struct GuestIn { wp: vec3f, N: vec3f, V: vec3f, uv: vec2f, ext: vec4f, lp: vec3f, ii: u32,
  dlp: vec3f, dext: vec4f, dpx: vec3f, dpy: vec3f, dex: vec4f, dey: vec4f };
` +
  (guest
    ? guest.surface
    : 'fn guestSurface(g: GuestIn) -> SoftSurf { var s: SoftSurf; s.N = g.N; s.V = g.V; return s; }\n');
