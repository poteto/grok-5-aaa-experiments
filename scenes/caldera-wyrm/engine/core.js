import { f, v2, v3 } from './util.js';

export const FO = {
  vp: 0,
  pvp: 16,
  eye: 32,
  fwd: 36,
  right: 40,
  up: 44,
  res: 48,
  prm: 52,
  lens: 56,
  dpos: 60,
  extra: 64,
  size: 68,
};

export const coreWGSL = (W, L, D, capture) => `
const DURATION = ${f(D)};
const VENT = ${v3(W.vent)}; const POND = ${v3(W.pond)}; const WIND = ${v2(W.wind || [0.8, 0.6])};
const SUN = ${v3(L.sun)}; const SUNC = ${v3(L.sunColor)}; const SKYC = ${v3(L.skyColor)};
const SURFACE_GROUND = 0.0; const SURFACE_ROCK = 1.0; const SURFACE_CREATURE = 2.0;
struct Frame { vp: mat4x4f, pvp: mat4x4f, eye: vec4f, fwd: vec4f, right: vec4f, up: vec4f, res: vec4f, prm: vec4f, lens: vec4f, dpos: vec4f, extra: vec4f };
@in uniform F: Frame;
@in smp sLin; @in smp sRep; @in smp sAniso; @in tex tDet; @in tex3 tNoise3;
fn toClip(p: vec3f) -> vec4f { return F.vp * vec4f(p - F.eye.xyz, 1.0); }
fn viewRay(uv: vec2f) -> vec3f { let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0); return normalize(F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y); }
fn linZ(d: f32) -> f32 { return F.lens.z / max(d, 1e-9); }
fn worldAt(uv: vec2f, d: f32) -> vec3f { let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0); return F.eye.xyz + (F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y) * linZ(d); }
fn clipMotion(cur: vec4f, old: vec4f) -> vec4f { if (old.w <= 1e-4) { return vec4f(0); } return vec4f((old.xy / old.w - (cur.xy / cur.w - F.lens.xy)) * vec2f(0.5, -0.5), 1.0, 0.0); }
//
fn blackbody(T: f32) -> vec3f {
  let u = 1000.0 / max(T, 700.0);
  let L = exp(25.6735 - 25.8615 * u + 1.1764 * u * u) / 3230.0;
  let v = (max(T, 800.0) - 1000.0) / 1000.0;
  let g = max(0.00995 + 0.23682 * v + 0.01826 * v * v, 0.0) * 1.35 + 0.008;
  return vec3f(1.0, g * 1.15, 0.03 * g) * (pow(L, 0.8) * 6.0) / (0.2126 + 0.7152 * g) * smoothstep(760.0, 950.0, T);
}

struct SurfacePoint { p: vec3f, n: vec3f, v: vec3f, dist: f32, fp: f32, occ: f32, snow: f32, lavaDist: f32, id: f32, kind: f32, attrs: vec4f, ext0: vec4f, ext1: vec4f, px: vec2f };
fn surfacePoint(p: vec3f, n: vec3f, id: f32, kind: f32) -> SurfacePoint {
  var s: SurfacePoint; let toE = p - F.eye.xyz; s.dist = length(toE); s.v = -toE / s.dist; s.fp = s.dist * F.prm.y;
  s.p = p; s.n = n; s.id = id; s.kind = kind; s.occ = 1.0; s.lavaDist = 200.0;
  let c = F.vp * vec4f(toE, 1.0); s.px = (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * F.res.xy; return s;
}
struct Material { albedo: vec3f, n: vec3f, rough: f32, occ: f32, emission: vec3f, indirect: f32, sunOcc: f32, wrap: f32, spec: f32, trans: vec3f, rim: f32, ao: f32, ext: vec4f };
fn defaultMaterial(n: vec3f) -> Material { var m: Material; m.albedo = vec3f(0.1); m.n = n; m.rough = 0.85; m.occ = 1.0; m.indirect = 1.0; m.sunOcc = 1.0; m.spec = 0.035; m.ao = 1.0; return m; }
struct LightProbe { sun: vec3f, sunVis: f32, sky: vec3f, bounce: vec3f, bounceDir: vec3f };
struct Medium { extinction: f32, albedo: vec3f, g: f32, emission: vec3f, sunT: f32, skyT: f32, bounceT: f32 };
fn defaultMedium() -> Medium { var m: Medium; m.albedo = vec3f(0.9); m.g = 0.5; m.sunT = 1.0; m.skyT = 1.0; m.bounceT = 1.0; return m; }

struct GroundDeform { dh: f32 /**/, compaction: f32, disturbance: f32, pad: f32 };
${
  capture
    ? `struct SurfaceOut { @location(0) c: vec4f, @location(1) v: vec4f, @location(2) i0: vec4f, @location(3) i1: vec4f };
fn surfaceOut(c: vec3f, ao: f32, motion: vec4f, id: f32, n: vec3f, albedo: vec3f, vis: f32) -> SurfaceOut { return SurfaceOut(vec4f(c, ao), motion, vec4f(n, id), vec4f(sat3(albedo), sat(vis))); }`
    : `struct SurfaceOut { @location(0) c: vec4f, @location(1) v: vec4f };
fn surfaceOut(c: vec3f, ao: f32, motion: vec4f, id: f32, n: vec3f, albedo: vec3f, vis: f32) -> SurfaceOut { return SurfaceOut(vec4f(c, ao), motion); }`
}
`;

export const shadeWGSL = (withMaterial) => `
fn shadeSurface(s: SurfacePoint, m: Material, motion: vec4f) -> SurfaceOut {
  let r = lightSurfaceVis(s, m);
  return surfaceOut(r.rgb, m.ao, motion, ${withMaterial ? 'materialId(s, m)' : 's.id'}, m.n, m.albedo, r.a);
}
`;
