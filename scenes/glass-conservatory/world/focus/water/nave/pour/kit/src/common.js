export const COMMON_LAYOUT = 'ussvvva-v-cv';
export const COMMON = /* wgsl */ `
struct FU {
  vp: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, mvp: mat4x4f, k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, k4: vec4f, k5: vec4f, k6: vec4f, k7: vec4f, k8: vec4f, k9: vec4f, k10: vec4f, k11: vec4f, k12: vec4f, k13: vec4f, k14: vec4f, k15: vec4f, k16: vec4f, k17: vec4f, k18: vec4f, k19: vec4f, k20: vec4f, k21: vec4f, k22: vec4f, k23: vec4f, k24: vec4f, k25: vec4f, k26: vec4f, k27: vec4f, k28: vec4f, k29: vec4f, k30: vec4f, k31: vec4f, k32: vec4f, dz: vec4f, rot: vec4f, pm0: vec4f, pm1: vec4f, pm2: vec4f, pm3: vec4f
};
@group(0) @binding(0) var<uniform> F: FU;
@group(0) @binding(1) var clp: sampler;
@group(0) @binding(2) var rep: sampler;
@group(0) @binding(3) var bodyT: texture_3d<f32>;
@group(0) @binding(4) var velT: texture_3d<f32>;

@group(0) @binding(5) var lightT: texture_3d<f32>;
@group(0) @binding(6) var poolT: texture_2d_array<f32>;
@group(0) @binding(8) var noiseT: texture_3d<f32>;
@group(0) @binding(10) var envT: texture_cube<f32>;
@group(0) @binding(11) var flowT: texture_3d<f32>;

fn now() -> f32 { return F.cam.w; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn guv(p: vec3f) -> vec3f { return (p - ORIG) / GSIZE; }
fn cuv(p: vec3f) -> vec3f { return (p - ORIG) / CSIZE; }
fn puv(xz: vec2f) -> vec2f { return (xz - PORG) / PSIZE; }
fn body(p: vec3f) -> vec4f { return textureSampleLevel(bodyT, clp, guv(p), 0.0); }
fn luv(p: vec3f, k: f32) -> vec3f {
  let c = cuv(p); let n = f32(CDIMS.z); return vec3f(c.xy, (clamp(c.z * n, 0.5, n - 0.5) + k * n) / (2.0 * n));
}
fn light(p: vec3f) -> vec4f { return textureSampleLevel(lightT, clp, luv(p, 0.0), 0.0); }
fn radAt(p: vec3f) -> vec4f { return textureSampleLevel(lightT, clp, luv(p, 1.0), 0.0); }
fn velAt(p: vec3f) -> vec3f { return textureSampleLevel(velT, clp, cuv(p), 0.0).xyz; }
fn pool(xz: vec2f) -> vec4f { return textureSampleLevel(poolT, clp, puv(xz), 0, 0.0); }
fn pool2(xz: vec2f) -> vec4f { return textureSampleLevel(poolT, clp, puv(xz), 1, 0.0); }

fn toWorld(d: vec3f) -> vec3f { return vec3f(F.rot.x * d.x + F.rot.y * d.z, d.y, F.rot.x * d.z - F.rot.y * d.x); }
fn env(d: vec3f, lod: f32) -> vec3f { return textureSampleLevel(envT, clp, toWorld(d), lod + F.rot.z).rgb * F.rot.w; }

fn hostZ(d: f32) -> f32 {
  if (F.dz.w > 0.5) { return select(d * F.dz.x, 1e7, d <= 0.0); }
  return F.dz.x / max((d - F.dz.y) * F.dz.z, F.dz.x * 2e-6);
}
fn rayDir(uv: vec2f) -> vec3f {
  let n = uv * 2.0 - 1.0 + F.pm2.zw;
  return normalize(F.fwd.xyz + F.right.xyz * n.x * F.right.w * F.up.w - F.up.xyz * n.y * F.right.w);
}
fn toScreen(p: vec3f) -> vec3f {
  let c = F.vp * vec4f(p, 1.0); let n = c.xy / c.w; return vec3f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5, c.w);
}
fn inGrid(p: vec3f) -> f32 {
  let e = min(p.xz - ORIG.xz, ORIG.xz + GSIZE.xz - p.xz); if (min(e.x, e.y) < 0.0) { return 0.0; }
  return smoothstep(0.0, EDGE, openDist(p.xz));
}

struct Flow { a: vec3f, b: vec3f, w: f32, n: f32 };
fn flow(p: vec3f, v: vec3f, period: f32, jit: f32) -> Flow {
  let t = now() / period + jit;
  let pa = fract(t); let pb = fract(t + 0.5);
  let ia = floor(t); let ib = floor(t + 0.5);
  var o: Flow;
  o.a = p - v * (pa - 0.5) * period + fract(vec3f(0.37, 0.71, 0.13) * ia) * 3.1;
  o.b = p - v * (pb - 0.5) * period + fract(vec3f(0.53, 0.29, 0.83) * ib) * 3.1 + 1.7;
  o.w = abs(1.0 - 2.0 * pa);
  o.n = inverseSqrt(o.w * o.w + (1.0 - o.w) * (1.0 - o.w));
  return o;
}
fn fnoise(fl: Flow, s: f32, lod: f32) -> vec4f {
  return mix(textureSampleLevel(noiseT, rep, fl.a * s, lod), textureSampleLevel(noiseT, rep, fl.b * s, lod), fl.w) * vec4f(1.0) ;
}
fn fnoiseC(fl: Flow, s: f32, lod: f32) -> vec4f { return (fnoise(fl, s, lod) - 0.5) * fl.n; }

fn fnoiseS(fl: Flow, s: f32, d: vec3f, k: f32, lod: f32) -> vec4f {
  var w = d * d; w = w * w; w /= (w.x + w.y + w.z + 1e-5);
  var r = vec4f(0.0); var n2 = 0.0;
  let ik = 1.0 / k;
  if (w.y > 0.05) {
    let sc = vec3f(1.0, ik, 1.0) * s;
    r += w.y * (mix(textureSampleLevel(noiseT, rep, fl.a * sc, lod), textureSampleLevel(noiseT, rep, fl.b * sc, lod), fl.w) - 0.5);
    n2 += w.y * w.y;
  }
  if (w.x > 0.05) {
    let sc = vec3f(ik, 1.0, 1.0) * s;
    r += w.x * (mix(textureSampleLevel(noiseT, rep, fl.a * sc + 0.31, lod), textureSampleLevel(noiseT, rep, fl.b * sc + 0.31, lod), fl.w) - 0.5);
    n2 += w.x * w.x;
  }
  if (w.z > 0.05) {
    let sc = vec3f(1.0, 1.0, ik) * s;
    r += w.z * (mix(textureSampleLevel(noiseT, rep, fl.a * sc + 0.67, lod), textureSampleLevel(noiseT, rep, fl.b * sc + 0.67, lod), fl.w) - 0.5);
    n2 += w.z * w.z;
  }
  return r * fl.n * inverseSqrt(max(n2, 0.2));
}
fn meanVel(p: vec3f) -> vec3f { return textureSampleLevel(flowT, clp, cuv(p), 0.0).xyz; }
fn flowDir(p: vec3f, v: vec3f) -> vec3f { let m = meanVel(p) + v * 0.5; return m / max(length(m), 1e-3); }
fn fgrad(fl: Flow, s: f32, lod: f32) -> vec4f {
  let a = fnoiseC(fl, s * 1.6, lod); let b = textureSampleLevel(noiseT, rep, fl.a.zxy * s * 1.6 + 0.5, lod) - 0.5;
  return vec4f(a.x, a.y, b.x * 1.2, a.z) * 0.8;
}
`;
