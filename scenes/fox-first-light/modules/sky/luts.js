import { shader } from '../../engine/gpu.js';

const U_DECL = /* wgsl */ `@group(0) @binding(0) var<uniform> U: array<vec4f, 4>;   // [0] sun dir (local, y up), [1] misc
`;
const COMMON_LUT = /* wgsl */ `
fn sunT(r: f32, mu: f32) -> vec3f {
  let ro = vec3f(0.0, r, 0.0);
  let rd = vec3f(sqrt(max(1.0 - mu * mu, 0.0)), mu, 0.0);
  if (hitsGround(ro, rd)) {
    // soft earth shadow edge (sun disk radius) to avoid aliasing in the LUT
    let muH = -sqrt(max(1.0 - (RG * RG) / (r * r), 0.0));
    let soft = smoothstep(muH - 0.006, muH + 0.002, mu);
    if (soft <= 0.0) { return vec3f(0.0); }
    return textureSampleLevel(transLut, lutSmp, transUV(r, muH + 0.0005), 0.0).rgb * soft;
  }
  return textureSampleLevel(transLut, lutSmp, transUV(r, mu), 0.0).rgb;
}
`;

export const SKYVIEW_WGSL = /* wgsl */ `
// sky-view LUT mapping. x: azimuth from sun [0, pi], y: zenith angle, horizon at 0.5
fn skyViewUV(r: f32, cosZ: f32, cosAz: f32) -> vec2f {
  let vHorizon = sqrt(max(r * r - RG * RG, 0.0));
  let cosBeta = vHorizon / r;
  let beta = acos(clamp(cosBeta, -1.0, 1.0));
  let zha = API - beta;               // zenith angle of horizon
  let za = acos(clamp(cosZ, -1.0, 1.0));
  var v: f32;
  if (za < zha) {
    var c = za / zha; c = 1.0 - c; c = sqrt(max(c, 0.0)); c = 1.0 - c;
    v = c * 0.5;
  } else {
    var c = (za - zha) / beta; c = sqrt(max(c, 0.0));
    v = c * 0.5 + 0.5;
  }
  let u = sqrt(clamp(acos(clamp(cosAz, -1.0, 1.0)) / API, 0.0, 1.0));
  return vec2f(u, v);
}
fn skyViewParams(r: f32, uv: vec2f) -> vec2f {
  let vHorizon = sqrt(max(r * r - RG * RG, 0.0));
  let beta = acos(clamp(vHorizon / r, -1.0, 1.0));
  let zha = API - beta;
  var za: f32;
  if (uv.y < 0.5) {
    var c = 1.0 - 2.0 * uv.y; c = 1.0 - c * c;
    za = zha * c;
  } else {
    var c = uv.y * 2.0 - 1.0; c = c * c;
    za = zha + beta * c;
  }
  let az = uv.x * uv.x * API;
  return vec2f(cos(za), cos(az));
}
`;

export function buildLuts(device, atmoCode, sunDirLocal, cloudH) {
  const ubo = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ubo, 0, new Float32Array([...sunDirLocal, 0, cloudH, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  const smp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });
  const mk = (w, h, label) =>
    device.createTexture({
      size: [w, h],
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      label,
    });
  const trans = mk(256, 64, 'transLut');
  const ms = mk(32, 32, 'msLut');
  const SV_W = 256,
    SV_H = 128;
  const skyView = mk(SV_W, SV_H, 'skyViewLut');
  const front = mk(SV_W, SV_H, 'skyFrontLut');
  const frontT = mk(SV_W, SV_H, 'skyFrontTLut');
  const run = (code, label, entries, w, h) => {
    const mod = shader(device, atmoCode + code, label);
    const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: entries.map((e, i) => ({ binding: i, resource: e })),
    });
    const enc = device.createCommandEncoder();
    const p = enc.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    p.end();
    device.queue.submit([enc.finish()]);
  };
  run(
    /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(outT);
  if (g.x >= dim.x || g.y >= dim.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim);
  let rm = transParams(uv);
  let ro = vec3f(0.0, rm.x, 0.0);
  let rd = vec3f(sqrt(max(1.0 - rm.y * rm.y, 0.0)), rm.y, 0.0);
  let tMax = sphereFar(ro, rd, RT);
  var od = vec3f(0.0);
  let N = 64;
  for (var i = 0; i < N; i++) {
    let t = (f32(i) + 0.5) / f32(N) * tMax;
    od += medium(length(ro + rd * t) - RG).ext * (tMax / f32(N));
  }
  textureStore(outT, g.xy, vec4f(exp(-od), 1.0));
}`,
    'transLut',
    [trans.createView()],
    256,
    64,
  );
  run(
    /* wgsl */ `
@group(0) @binding(0) var transLut: texture_2d<f32>;
@group(0) @binding(1) var lutSmp: sampler;
@group(0) @binding(2) var outMS: texture_storage_2d<rgba16float, write>;
${COMMON_LUT}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(outMS);
  if (g.x >= dim.x || g.y >= dim.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim);
  let muS = uv.x * 2.0 - 1.0;
  let r = RG + max(uv.y * (RT - RG), 0.01);
  let ro = vec3f(0.0, r, 0.0);
  let sun = vec3f(sqrt(max(1.0 - muS * muS, 0.0)), muS, 0.0);
  var L2 = vec3f(0.0); var fms = vec3f(0.0);
  let SQ = 8;
  for (var a = 0; a < SQ; a++) { for (var b = 0; b < SQ; b++) {
    let u = (f32(a) + 0.5) / f32(SQ); let v = (f32(b) + 0.5) / f32(SQ);
    let cosT = 1.0 - 2.0 * u; let sinT = sqrt(max(1.0 - cosT * cosT, 0.0)); let phi = 2.0 * API * v;
    let rd = vec3f(sinT * cos(phi), cosT, sinT * sin(phi));
    let gHit = hitsGround(ro, rd);
    var tMax = sphereFar(ro, rd, RT);
    if (gHit) { tMax = sphereNear(ro, rd, RG); }
    let N = 20;
    var T = vec3f(1.0); var L = vec3f(0.0); var F = vec3f(0.0);
    let iso = 1.0 / (4.0 * API);
    for (var i = 0; i < N; i++) {
      let dt = tMax / f32(N);
      let p = ro + rd * ((f32(i) + 0.5) * dt);
      let pr = length(p);
      let m = medium(pr - RG);
      let st = exp(-m.ext * dt);
      let sc = m.scatR + m.scatM;
      let S = sc * sunT(pr, dot(p / pr, sun)) * iso;
      let ext = max(m.ext, vec3f(1e-7));
      L += T * (S - S * st) / ext;
      F += T * (sc - sc * st) / ext;
      T *= st;
    }
    if (gHit) {
      let p = ro + rd * tMax; let n = normalize(p);
      let mu = dot(n, sun);
      L += T * sunT(RG + 0.001, mu) * max(mu, 0.0) * GROUND_ALB / API;
    }
    L2 += L * iso * 4.0 * API; fms += F * iso * 4.0 * API;
  } }
  let n = f32(SQ * SQ);
  L2 /= n; fms /= n;
  let psi = L2 / (1.0 - fms);
  textureStore(outMS, g.xy, vec4f(psi, 1.0));
}`,
    'msLut',
    [trans.createView(), smp, ms.createView()],
    32,
    32,
  );
  run(
    /* wgsl */ `
@group(0) @binding(1) var transLut: texture_2d<f32>;
@group(0) @binding(2) var lutSmp: sampler;
@group(0) @binding(3) var msLut: texture_2d<f32>;
@group(0) @binding(4) var outSky: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var outFront: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var outFrontT: texture_storage_2d<rgba16float, write>;
${U_DECL}${COMMON_LUT}
${SKYVIEW_WGSL}
fn msSample(r: f32, muS: f32) -> vec3f {
  let uv = vec2f(muS * 0.5 + 0.5, (r - RG) / (RT - RG));
  return textureSampleLevel(msLut, lutSmp, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).rgb;
}
struct Seg { L: vec3f, T: vec3f };
fn march(ro: vec3f, rd: vec3f, t0: f32, t1: f32, N: i32, sun: vec3f, Tin: vec3f) -> Seg {
  var s: Seg; s.L = vec3f(0.0); s.T = Tin;
  let c = dot(rd, sun);
  let pr = rayleighPhase(c);
  let pm = miePhase(c, MIE_G);
  let len = t1 - t0;
  for (var i = 0; i < N; i++) {
    let a0 = f32(i) / f32(N); let a1 = f32(i + 1) / f32(N);
    let ta = t0 + len * a0 * a0; let tb = t0 + len * a1 * a1;
    let dt = tb - ta;
    let p = ro + rd * (ta + dt * 0.5);
    let r = length(p);
    let m = medium(r - RG);
    let muS = dot(p / r, sun);
    let st = exp(-m.ext * dt);
    let S = (m.scatR * pr + m.scatM * pm) * sunT(r, muS) + (m.scatR + m.scatM) * msSample(r, muS);
    let ext = max(m.ext, vec3f(1e-7));
    s.L += s.T * (S - S * st) / ext;
    s.T *= st;
  }
  return s;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(outSky);
  if (g.x >= dim.x || g.y >= dim.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim);
  let r = RG + VIEW_H;
  let pz = skyViewParams(r, uv);
  let cosZ = pz.x; let cosAz = pz.y;
  let sinZ = sqrt(max(1.0 - cosZ * cosZ, 0.0));
  let rd = vec3f(sinZ * cosAz, cosZ, sinZ * sqrt(max(1.0 - cosAz * cosAz, 0.0)));
  let ro = vec3f(0.0, r, 0.0);
  let sun = U[0].xyz;
  let gHit = hitsGround(ro, rd);
  var tMax = sphereFar(ro, rd, RT);
  if (gHit) { tMax = sphereNear(ro, rd, RG); }
  var L = vec3f(0.0); var F = vec3f(0.0); var FT = vec3f(1.0);
  if (!gHit) {
    let tc = min(sphereFar(ro, rd, RG + U[1].x), tMax);
    let a = march(ro, rd, 0.0, tc, 32, sun, vec3f(1.0));
    let b = march(ro, rd, tc, tMax, 16, sun, a.T);
    F = a.L; FT = a.T; L = a.L + b.L;
  } else {
    let a = march(ro, rd, 0.0, tMax, 32, sun, vec3f(1.0));
    let p = ro + rd * tMax; let n = normalize(p);
    let mu = dot(n, sun);
    L = a.L + a.T * sunT(RG + 0.001, mu) * max(mu, 0.0) * GROUND_ALB / API;
    F = L; FT = vec3f(0.0);
  }
  textureStore(outSky, g.xy, vec4f(L, 1.0));
  textureStore(outFront, g.xy, vec4f(F, 1.0));
  textureStore(outFrontT, g.xy, vec4f(FT, 1.0));
}`,
    'skyViewLut',
    [
      { buffer: ubo },
      trans.createView(),
      smp,
      ms.createView(),
      skyView.createView(),
      front.createView(),
      frontT.createView(),
    ],
    SV_W,
    SV_H,
  );
  return { trans, ms, skyView, front, frontT, smp, ubo };
}
