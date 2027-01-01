import { SURFACE_DEF_WGSL } from '../shade/surface-wgsl.js';
import { BSDF_WGSL } from '../shade/bsdf-wgsl.js';
import { LIGHT_SHADE_WGSL } from '../light/shade-wgsl.js';
import { WIND_WGSL } from '../../world/anim/wind-wgsl.js';
import { INSIDE_WGSL } from '../../world/plan/ground.js';
import { VERTEX_IN_WGSL, VFETCH_WGSL, VS_ARGS, VS_LOAD } from '../perf/vertex-wgsl.js';

export const SURFACE_WGSL = /* wgsl */ `
struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4> };
@group(1) @binding(0) var<uniform> M: Mat;
@group(1) @binding(1) var matTex0: texture_2d<f32>;
@group(1) @binding(2) var matTex1: texture_2d<f32>;

struct Instance { m0: vec4f, m1: vec4f, m2: vec4f, params: vec4f };
@group(2) @binding(0) var<storage, read> instances: array<Instance>;

${VERTEX_IN_WGSL}struct VOut {
  @builtin(position) @invariant clip: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) col: vec4f,
  @location(4) extra: vec4f,
  @location(5) iparams: vec4f,
  @location(6) lp: vec3f,
  @location(7) windw: vec4f,
  @location(8) mv: vec2f,
  @location(9) light: vec4f,
  @location(10) vary: vec4f,
  @location(11) light2: vec4f,
};
var<private> vTime: f32;
var<private> gInd: vec3f;
var<private> gAlb: vec4f;
var<private> vPrev: f32;
var<private> vInst: u32;
var<private> vIdx: u32;
var<private> vN: vec3f;
var<private> vExtra: vec4f;
var<private> vVary: vec4f;
var<private> gVary: vec4f;
var<private> gLight: vec4f;
var<private> gLight2: vec4f;

struct SurfaceIn {
  wp: vec3f, n: vec3f, v: vec3f, uv: vec2f, col: vec4f, extra: vec4f, iparams: vec4f, lp: vec3f,
  front: bool, fragCoord: vec2f, time: f32,
};
${SURFACE_DEF_WGSL}
${WIND_WGSL}
fn instXform(inst: Instance, p: vec3f) -> vec3f { return vec3f(dot(inst.m0, vec4f(p, 1.0)), dot(inst.m1, vec4f(p, 1.0)), dot(inst.m2, vec4f(p, 1.0))); }
fn instXformDir(inst: Instance, p: vec3f) -> vec3f { return vec3f(dot(inst.m0.xyz, p), dot(inst.m1.xyz, p), dot(inst.m2.xyz, p)); }
fn instNormal(inst: Instance, n: vec3f) -> vec3f {
  let a = inst.m0.xyz; let b = inst.m1.xyz; let c = inst.m2.xyz;
  let r0 = cross(b, c); let r1 = cross(c, a); let r2 = cross(a, b);
  return normalize(vec3f(dot(r0, n), dot(r1, n), dot(r2, n)) * sign(dot(a, r0)));
}

//__MATERIAL__

${VFETCH_WGSL}
@vertex fn vs(${VS_ARGS}) -> VOut {
  ${VS_LOAD}
  let inst = instances[ii];
  let restWp = instXform(inst, v.pos);
  let n0 = instNormal(inst, v.nrm);
  vTime = F.camPos.w; vPrev = 0.0; vInst = ii; vIdx = vi; vN = n0; vExtra = v.extra; vVary = v.wind;
  let wp = materialVertex(v, inst, restWp, n0);
  let n = vN; let ex = vExtra; let vary = vVary;
  vTime = F.gustB.x; vPrev = 1.0;
  let pp = materialVertex(v, inst, restWp, n0);
  var o: VOut;
  o.clip = F.viewProj * vec4f(wp, 1.0);
  o.wp = wp; o.n = n; o.uv = v.uv; o.col = v.col; o.extra = ex; o.iparams = inst.params; o.lp = v.pos;
  o.light = vertexLight(v, vi, inst, restWp, n0); o.light2 = vertexLight2(v, vi, inst, restWp, n0); o.vary = vary;
  let q = F.prevVP * vec4f(pp, 1.0);
  o.windw = vec4f((restWp - wp) * (1.0 - min(M.q[3].w, 1.0)), q.w); o.mv = q.xy;
  return o;
}

${INSIDE_WGSL}

${BSDF_WGSL}
${LIGHT_SHADE_WGSL}
fn makeSurfaceIn(i: VOut, front: bool) -> SurfaceIn { return surfaceInAt(i, front, i.wp); }
fn surfaceInAt(i: VOut, front: bool, wp: vec3f) -> SurfaceIn {
  var si: SurfaceIn;
  shadowRest = i.windw.xyz; gLight = i.light; gLight2 = i.light2; gVary = i.vary;
  si.wp = wp; si.n = norm_safe(i.n); if (!front) { si.n = -si.n; }
  ssvGeoN = si.n;
  si.v = normalize(F.camPos.xyz - wp); si.uv = i.uv; si.col = i.col; si.extra = i.extra; si.iparams = i.iparams; si.lp = i.lp;
  si.front = front; si.fragCoord = i.clip.xy; si.time = F.camPos.w;
  return si;
}

struct FOut { @location(0) color: vec4f, @location(1) nrm: vec4f, @location(2) ind: vec4f, @location(3) alb: vec4f, @location(4) mv: vec4f };

@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> FOut {
  let hp = F.invViewProj * vec4f(i.clip.xy * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), i.clip.z, 1.0);
  let si = surfaceInAt(i, front, hp.xyz / hp.w);
  var s = materialSurface(si);
  //__ALPHATEST__
  var o: FOut;
  let c = shade(si, s);
  o.color = vec4f(clamp(c, vec3f(0.0), vec3f(4000.0)), 1.0);
  o.nrm = vec4f(s.n * 0.5 + 0.5, s.roughness);
  o.ind = vec4f(gInd, 1.0 / i.clip.w);
  o.alb = gAlb;
  let cur = (i.clip.xy * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) + F.jitter.xy;
  o.mv = vec4f((i.mv / max(i.windw.w, 1e-3) - cur) * vec2f(0.5, -0.5), 0.0, 0.0);
  //__FRAGOUT__
  return o;
}
`;
