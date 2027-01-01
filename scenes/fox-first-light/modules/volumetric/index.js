import { COMMON_WGSL } from '../../engine/common.js';
import { landVisWGSL } from '../../film/core/fl.js';
import { FIELD_WGSL as LT_FIELD } from '../wood/gx/light-field.js';
import { shader, uniformBuffer } from '../../engine/gpu.js';
import { screenPass, E } from '../../engine/fullscreen.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import { interleave } from './perf_interleave.js';
import { getEnvMap, ENV_WGSL } from './envmap.js';
import { buildNoise3D } from './noise3d.js';
import { buildStandLight, standLightTexture } from './standlight.js';
import { buildMistMap, mistMapTexture, MIST_EXTENT } from './mistmap.js';

export const VOL_DEFAULTS = {
  grid: [240, 135, 64],
  near: 0.3,
  far: 140,
  fogDensity: 0.0012,
  fogFalloff: 0.12,
  fogBase: 0.0,
  fogG: 0.72,
  fogAlbedo: [0.94, 0.96, 1.0],
  mist: 1.0,
  mistDensity: 0.012,
  mistHeight: 0.7,
  shaftLayer: 0.06,
  shaftHeight: 4.5,
  shaftScale: 0.08,
  shaftCut: 0.55,
  clearingClear: 0.8,
  ambient: 0.6,
  temporal: 0.88,
  fgKeep: 0.25,
  poolDensity: 0.22,
  poolHeight: 0.38,
  poolRise: 0.015,
  layerKeep: 0.11,
  layerHeight: 2.6,
  standMix: 0.85,
  standLo: 0.22,
  standHi: 0.6,
  standFloor: 0.1,
  poolSun: 1.8,
  poolSelf: 0.5,
  msKeep: 0.6,
  tailKeep: 0.4,
  tailSun: 0.8,
  poolAmb: 0.5,
  airDensity: 0.00022,
  airFalloff: 0.0022,
  airBase: 0,
  airColor: [0.9, 0.94, 1],
  airSky: 0.7,
  airSun: 0.6,
  airG: 0.6,
};

const VOL_COMMON = /* wgsl */ `
@group(1) @binding(0) var<uniform> V: array<vec4f, 24>;
// V[0..3] prev viewProj (unjittered) rows as mat4 ; V[4] grid dims + history valid ; V[5] near, far, log(far/near), frame
// V[6] mist density, mist height, temporal weight, time ; V[7] jitter xyz, w = wind time
// V[8] shaft layer density, height, 0, 0 ; V[9] tail params ; V[10] ; V[11]
fn prevVP() -> mat4x4f { return mat4x4f(V[0], V[1], V[2], V[3]); }
fn sliceToDepth(s: f32) -> f32 { return V[5].x * exp(V[5].z * s); }       // s in [0,1]
fn depthToSlice(d: f32) -> f32 { return log(max(d, V[5].x) / V[5].x) / V[5].z; }
`;

const MEDIUM =
  landVisWGSL(COMMON_WGSL) +
  /* wgsl */ `
@group(1) @binding(1) var envTex: texture_2d<f32>;
@group(1) @binding(2) var noise3: texture_3d<f32>;
@group(1) @binding(3) var repSmp: sampler;
${ENV_WGSL}
fn envAt(xz: vec2f) -> vec4f { return textureSampleLevel(envTex, linearSmp, envUV(xz), 0.0); }
@group(1) @binding(7) var standTex: texture_3d<f32>;
@group(1) @binding(8) var mistTex: texture_2d<f32>;
fn mistAt(xz: vec2f) -> vec4f { return textureSampleLevel(mistTex, linearSmp, xz / ${MIST_EXTENT.toFixed(1)} + 0.5, 0.0); }
fn standAt(p: vec3f) -> f32 {
  let c = vec3f(dot(V[12].xyz, p), dot(V[13].xyz, p), dot(V[14].xyz, p));
  let uvw = (c - vec3f(V[12].w, V[13].w, V[14].w)) * V[15].xyz;
  let inside = all(uvw > vec3f(0.0)) && all(uvw < vec3f(1.0));
  return select(1.0, textureSampleLevel(standTex, linearSmp, uvw, 0.0).r, inside);
}

// returns (extinction, mist fraction)
// fg: 0..1 weight of the foreground clearing in front of the focused subject
fn mediumAt(p: vec3f, env: vec4f, fg: f32) -> vec2f {
  let hag = p.y - env.r;                       // height above snow
  let base = frame.fogParams.x * exp(-max(p.y - frame.fogParams.z, -2.0) * frame.fogParams.y);
  let wt = V[7].w;
  let wind = vec3f(frame.wind.x, 0.0, frame.wind.y) * wt;
  // drifting wisps, stretched horizontally
  let q = (p - wind) * vec3f(0.045, 0.11, 0.045);
  let n1 = textureSampleLevel(noise3, repSmp, q, 0.0);
  let n2 = textureSampleLevel(noise3, repSmp, q * 2.7 + vec3f(0.0, wt * 0.01, 0.0) + n1.x * 0.15, 0.0);
  let wisp = smoothstep(0.25, 0.85, n1.y * 0.75 + n2.z * 0.55 - 0.12);
  let pool = env.a;
  let mh = V[6].y * (0.6 + 0.8 * pool);
  let mist = V[6].x * frame.fogColor.w * pool * exp(-max(hag, 0.0) / mh) * (0.25 + 1.5 * wisp);
  let haze = base * (0.7 + 0.6 * n1.x) * (1.0 - env.g * V[10].x * 0.6);
  // trunk-height haze in drifting banks: shafts read where a bank sits between the trunks
  let bank = textureSampleLevel(noise3, repSmp, (p - wind * 1.5) * vec3f(V[8].z, 0.05, V[8].z) + vec3f(0.37, 0.11, 0.71), 0.0).x;
  // thinner over the open clearing, so the subject stays crisp and the haze builds up between the trunks behind it
  let inForest = 1.0 - env.g * V[10].x;
  let layer = V[8].x * inForest * exp(-max(hag, 0.0) / V[8].y) * (0.08 + 2.5 * smoothstep(V[8].w, V[8].w + 0.2, bank));
  let keep = mix(1.0, V[10].w, fg);
  var pools = 0.0;
  if (V[16].x > 0.0) {
    let mm = mistAt(p.xz);
    let ph = V[16].y * mm.g * (0.6 + 0.8 * n1.x);
    let hh = max(hag, 0.0);
    // a pool has a fairly level body and a soft top
    let hr = hh / ph;
    let prof = exp(-hr * hr * 0.6) + V[16].z * exp(-hr * 0.3);
    pools = V[16].x * mm.r * prof * (0.45 + 1.1 * wisp);
  }
  let total = haze + (mist + layer + pools) * keep;
  return vec2f(total, (pools + layer * 0.7) * keep / max(total, 1e-6));
}

fn volShadow(p: vec3f) -> f32 {
  let vd = viewDepth(p);
  var ci = cascadeIndex(vd);
  for (var k = 0; k < 4; k++) {
    if (ci > 3) { break; }
    let sp = frame.shadowMat[ci] * vec4f(p, 1.0);
    let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
    if (all(uv > vec2f(0.002)) && all(uv < vec2f(0.998)) && sp.z > 0.0 && sp.z < 1.0) {
      return textureSampleCompareLevel(shadowMap, shadowSmp, uv, ci, sp.z);
    }
    ci++;
  }
  return -1.0;
}

fn fogPhase(c: f32) -> f32 {
  let g = frame.fogParams.w;
  return mix(phaseHG(c, g), phaseHG(c, -0.2), 0.18);
}
`;

export function create(r, ctx) {
  const device = r.device;
  const P = { ...VOL_DEFAULTS, ...(ctx?.options?.volumetric || {}) };
  const S = r.settings;
  Object.assign(S, {
    fogDensity: P.fogDensity,
    fogFalloff: P.fogFalloff,
    fogBase: P.fogBase,
    fogG: P.fogG,
    fogAlbedo: P.fogAlbedo,
    mist: P.mist,
  });
  const [GX, GY, GZ] = P.grid;
  const world = ctx?.world || r.world || {};
  const mkVol = (label) =>
    device.createTexture({
      size: [GX, GY, GZ],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label,
    });
  const scatter = [mkVol('volScatter0'), mkVol('volScatter1')];
  const integ = mkVol('volInteg');
  const noiseTex = buildNoise3D(device, (ctx?.seed || 1) + 5);
  const repSmp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  const ubo = uniformBuffer(device, 384, 'volParams');
  const injectSrc =
    LT_FIELD +
    /* wgsl */ `
@group(1) @binding(4) var histTex: texture_3d<f32>;
@group(1) @binding(5) var outTex: texture_storage_3d<rgba16float, write>;

fn froxelWorld(uvw: vec3f) -> vec3f {
  // uvw.xy screen uv, uvw.z slice fraction -> world position on that view-depth plane
  let d = sliceToDepth(uvw.z);
  let ndc = vec2f(uvw.x * 2.0 - 1.0, 1.0 - uvw.y * 2.0);
  let pn = frame.invViewProj * vec4f(ndc, 1.0, 1.0);
  let pf = frame.invViewProj * vec4f(ndc, 0.001, 1.0);
  let a = pn.xyz / pn.w; let b = pf.xyz / pf.w;
  let rd = normalize(b - a);
  return frame.camPos.xyz + rd * (d / max(dot(rd, frame.camFwd.xyz), 1e-3));
}

@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec3u(V[4].xyz);
  if (any(g >= dim)) { return; }
  let cell = vec3f(g);
  let fdim = vec3f(dim);
  // per-froxel decorrelated jitter
  let hj = hash33(cell + vec3f(0.5));
  let jit = fract(V[7].xyz + hj);
  let uvwJ = (cell + jit) / fdim;
  let p = froxelWorld(uvwJ);
  let env = envAt(p.xz);
  // long lenses sit far back, often inside the forest edge: thin the medium between lens and subject
  // so the subject stays crisp while the haze builds up behind it
  let vd = dot(p - frame.camPos.xyz, frame.camFwd.xyz);
  let fg = V[11].y * (1.0 - smoothstep(V[10].z * 0.75, V[10].z * 1.25, vd));
  let med = mediumAt(p, env, fg);
  let sigma = med.x;
  let rd = normalize(p - frame.camPos.xyz);

  var vis = volShadow(p);
  let canopy = env.b;
  let hag = max(p.y - env.r, 0.0);
  // beyond the shadow cascades: statistical visibility through the canopy
  var farVis = exp(-canopy * 2.2);
  let pf = med.y;
  if (V[17].x > 0.0) {
    let st = mix(V[17].w, 1.0, smoothstep(V[17].y, V[17].z, standAt(p)));
    farVis = mix(farVis, st, V[17].x);
    if (vis >= 0.0) { vis = mix(vis, st * mix(0.45, 1.0, vis), V[17].x); }
  }
  if (vis < 0.0) { vis = farVis; }
  vis *= hostLandVis(p); farVis *= hostLandVis(p);
  if (frame.params3.x > 0.0) { vis = mix(vis, 0.12 + 0.95 * ltPool(p, 0.5), 0.7 * ltZone(p) * saturate(frame.params3.x)); }
  // sunlight attenuation through the mist layer above (slant path), keeps dense mist from glowing uniformly
  let mistAbove = V[6].x * frame.fogColor.w * env.a * V[6].y * exp(-hag / V[6].y);
  var sunT = exp(-mistAbove / max(frame.sunDir.y, 0.08) * 0.35);
  if (pf > 0.01) {
    // sunlight crossing the pool above this point: pool tops glow, their bases sit in shade
    let mm = mistAt(p.xz + frame.sunDir.xz * 2.0);
    let ph0 = V[16].y * mm.g;
    let above = V[16].x * mm.r * ph0 * exp(-hag / ph0 * 1.3);
    sunT *= mix(1.0, exp(-above / max(frame.sunDir.y, 0.08) * 0.15 * V[18].y), pf);
  }

  let c = dot(rd, frame.sunDir.xyz);
  let ph = fogPhase(c);
  // multiple scattering approximation: broader lobe, less shadowed
  let phMS = mix(phaseHG(c, 0.3), 1.0 / (4.0 * PI), 0.5);
  let gain = mix(1.0, V[18].x, pf);
  let sunL = frame.sunColor.rgb * sunT * (vis * ph * gain + (0.12 * vis + 0.04 * farVis) * phMS * 0.6 * V[18].z);

  // ambient: sky dome from above (occluded by canopy), snow bounce from below
  let skyUp = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let skyVis = 1.0 - canopy * 0.75 * exp(-hag / 9.0);
  let bounce = skyIrradiance(vec3f(0.0, -1.0, 0.0));
  let amb = (skyUp * skyVis * 0.75 + bounce * 0.25) * mix(V[10].y, V[18].w, pf);

  let albedo = frame.fogColor.rgb;
  let core = pow(saturate(c), 8.0); let fk = mix(1.0, mix(0.45, 1.3, core), frame.lk[4].x);
  var Ls = (sunL * fk + amb * mix(1.0, 0.6, frame.lk[4].x)) * albedo * sigma * frame.lk[2].z;
  if (frame.params.z == 9.0) { Ls = vec3f(vis) * sigma; }
  var cur = vec4f(Ls, sigma);

  // temporal reprojection of the froxel center
  if (V[4].w > 0.5) {
    let pc = froxelWorld((cell + 0.5) / fdim);
    let pclip = prevVP() * vec4f(pc, 1.0);
    if (pclip.w > 0.0) {
      let pndc = pclip.xy / pclip.w;
      let puv = vec2f(pndc.x * 0.5 + 0.5, 0.5 - pndc.y * 0.5);
      let pz = depthToSlice(pclip.w);
      if (all(puv > vec2f(0.0)) && all(puv < vec2f(1.0)) && pz > 0.0 && pz < 1.0) {
        let h = textureSampleLevel(histTex, linearSmp, vec3f(puv, pz), 0.0);
        cur = mix(cur, h, V[6].z);
      }
    }
  }
  textureStore(outTex, g, cur);
}`;
  const IL = interleave(injectSrc, ctx?.options?.volInterleave !== false);
  const injectMod = shader(device, COMMON_WGSL + VOL_COMMON + MEDIUM + IL.src, 'volInject');
  const integMod = shader(
    device,
    COMMON_WGSL +
      VOL_COMMON +
      /* wgsl */ `
@group(1) @binding(1) var srcTex: texture_3d<f32>;
@group(1) @binding(2) var outTex: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec3u(V[4].xyz);
  if (g.x >= dim.x || g.y >= dim.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim.xy);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let pn = frame.invViewProj * vec4f(ndc, 1.0, 1.0);
  let pf = frame.invViewProj * vec4f(ndc, 0.001, 1.0);
  let rd = normalize(pf.xyz / pf.w - pn.xyz / pn.w);
  let invCos = 1.0 / max(dot(rd, frame.camFwd.xyz), 1e-3);
  var L = vec3f(0.0); var T = 1.0;
  var prevD = 0.0;
  for (var z = 0u; z < dim.z; z++) {
    let d = sliceToDepth(f32(z + 1u) / f32(dim.z));
    let ds = (d - prevD) * invCos;
    prevD = d;
    let s = textureLoad(srcTex, vec3u(g.xy, z), 0);
    let ext = max(s.a, 1e-7);
    let st = exp(-ext * ds);
    L += T * (s.rgb - s.rgb * st) / ext;
    T *= st;
    textureStore(outTex, vec3u(g.xy, z), vec4f(L, T));
  }
}`,
    'volIntegrate',
  );
  const C = GPUShaderStage.COMPUTE;
  const injLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: {} },
      { binding: 1, visibility: C, texture: { sampleType: 'float' } },
      { binding: 2, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 3, visibility: C, sampler: {} },
      { binding: 4, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
      {
        binding: 5,
        visibility: C,
        storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
      },
      { binding: 7, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 8, visibility: C, texture: { sampleType: 'float' } },
    ],
  });
  const intLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: {} },
      { binding: 1, visibility: C, texture: { sampleType: 'unfilterable-float', viewDimension: '3d' } },
      {
        binding: 2,
        visibility: C,
        storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
      },
    ],
  });
  const injPipe = device.createComputePipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, injLayout] }),
    compute: { module: injectMod, entryPoint: 'main' },
  });
  const intPipe = device.createComputePipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, intLayout] }),
    compute: { module: integMod, entryPoint: 'main' },
  });
  const comp = screenPass(
    r,
    'volComposite',
    VOL_COMMON +
      MEDIUM +
      /* wgsl */ `
@group(1) @binding(4) var integTex: texture_3d<f32>;
@group(1) @binding(5) var depthTex: texture_depth_2d;
@group(1) @binding(6) var colTex: texture_2d<f32>;

fn sampleInteg(uv: vec2f, d: f32) -> vec4f {
  let n = V[4].z;
  let s = depthToSlice(d) * n;        // number of slices traversed
  if (d <= V[5].x) { let a = textureSampleLevel(integTex, linearSmp, vec3f(uv, 0.5 / n), 0.0); return mix(vec4f(0.0, 0.0, 0.0, 1.0), a, d / V[5].x); }
  if (s < 1.0) {
    let a = textureSampleLevel(integTex, linearSmp, vec3f(uv, 0.5 / n), 0.0);
    return mix(vec4f(0.0, 0.0, 0.0, 1.0), a, s);
  }
  return textureSampleLevel(integTex, linearSmp, vec3f(uv, (s - 0.5) / n), 0.0);
}

// analytic optical depth of the base haze between distances t0 and t1 along rd
fn hazeOD(ro: vec3f, rd: vec3f, t0: f32, t1: f32) -> f32 {
  let k = frame.fogParams.y;
  let h0 = ro.y + rd.y * t0 - frame.fogParams.z;
  let L = t1 - t0;
  let kdy = k * rd.y * L;
  var integ: f32;
  if (abs(kdy) > 1e-4) { integ = (1.0 - exp(-kdy)) / kdy; } else { integ = 1.0 - 0.5 * kdy; }
  return frame.fogParams.x * exp(-k * max(h0, -2.0)) * integ * L;
}

@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let d = textureLoad(depthTex, px, 0);
  let col = textureLoad(colTex, px, 0);
  if (frame.params.z == 1.0 || frame.params.z == 2.0 || frame.params.z == 5.0 || frame.params.z == 6.0 || frame.params.z == 7.0 || frame.params.z == 8.0) { return col; }
  let isSky = d <= 0.0;
  let wp = worldFromDepth(i.uv, max(d, 1e-7));
  var rd = wp - frame.camPos.xyz;
  let dist = length(rd);
  rd /= dist;
  let cosF = max(dot(rd, frame.camFwd.xyz), 1e-3);
  let vdepth = select(dist * cosF, 1e9, isSky);
  let far = V[5].y;
  var v = sampleInteg(i.uv, min(vdepth, far));
  var L = v.rgb; var T = v.a;

  // landscape air beyond the froxel grid: exponential height haze lit by sky and sun
  if (vdepth > far) {
    let t0 = far / cosF;
    let t1 = select(min(dist, 12000.0), 9000.0, isSky);
    if (t1 > t0) {
      let k = V[20].y;
      let h0 = clamp(frame.camPos.y + rd.y * t0 - V[20].z, -300.0, 6000.0);
      let len = t1 - t0;
      let kdy = clamp(k * rd.y * len, -20.0, 40.0);
      var integ = 1.0 - 0.5 * kdy;
      if (abs(kdy) > 1e-3) { integ = (1.0 - exp(-kdy)) / kdy; }
      let od = V[20].x * exp(clamp(-k * h0, -40.0, 1.5)) * integ * len;
      let tailT = exp(-od);
      let c = dot(rd, frame.sunDir.xyz);
      let skyUp = skyIrradiance(vec3f(0.0, 1.0, 0.0));
      let mid = frame.camPos.xyz + rd * (t0 + min(len, 2500.0) * 0.5);
      let vis = 0.35 + 0.65 * hostLandVis(mid + vec3f(0.0, 60.0, 0.0));
      let lit = (frame.sunColor.rgb * vis * mix(phaseHG(c, V[21].w), 1.0 / (4.0 * PI), 0.3) * V[20].w + skyUp * 0.9);
      let skyR = skyRadianceLod(normalize(vec3f(rd.x, max(rd.y, 0.0) * 0.5 + 0.02, rd.z)), 2.0);
      let ap = mix(lit, skyR, V[22].x) * V[21].rgb;
      let w = select(1.0, 1.0 - smoothstep(0.0, 0.25, rd.y), isSky);
      let tt = mix(1.0, tailT, w);
      L += T * (1.0 - tt) * ap;
      T *= tt;
    }
  }
  if (frame.params.z == 3.0) { return vec4f(L, 1.0); }
  if (frame.params.z == 9.0) { return vec4f(L / max(1.0 - T, 1e-4), 1.0); }
  if (frame.params.z == 4.0) { return vec4f(vec3f(T), 1.0); }
  L *= frame.lk[2].w; T = mix(1.0, T, frame.lk[2].w);
  let skc = frame.lk[4].y; let bg = select(vec3f(1.0), frame.lk[1].w * vec3f(1.0 - skc, 1.0, 1.0 + skc), isSky);
  return vec4f(col.rgb * T * bg + L * frame.lk[1].z, 1.0);
}`,
    [HDR_FORMAT],
    { entries: [E.ubo(0), E.tex(1), E.tex(2, 'float', '3d'), E.smp(3), E.tex(4, 'float', '3d'), E.depth(5), E.tex(6)] },
  );
  let env = null,
    injBG = null,
    intBG = null,
    compBG = {};
  let idx = 0,
    valid = false,
    prevViewProj = null;
  const V = new Float32Array(96);
  let standV = null,
    mistV = null;
  const stats = { bakeMs: 0 };
  function setup() {
    env = getEnvMap(r, world);
    const t0 = performance.now();
    const sv = buildStandLight(world.forest?.trees || [], r.sun.dir, P.stand || {});
    standV = standLightTexture(device, sv).createView();
    mistV = mistMapTexture(device, buildMistMap(world, { seed: ctx?.seed || 1, ...(P.pools || {}) })).createView();
    stats.bakeMs = performance.now() - t0;
    V.set(
      [...sv.U, sv.lo[0], ...sv.V, sv.lo[1], ...sv.L, sv.lo[2], 1 / sv.size[0], 1 / sv.size[1], 1 / sv.size[2], 0],
      48,
    );
    injBG = [0, 1].map((k) =>
      device.createBindGroup({
        layout: injLayout,
        entries: [
          { binding: 0, resource: { buffer: ubo } },
          { binding: 1, resource: env.view },
          { binding: 2, resource: noiseTex.createView() },
          { binding: 3, resource: repSmp },
          { binding: 4, resource: scatter[k ^ 1].createView() },
          { binding: 5, resource: scatter[k].createView() },
          { binding: 7, resource: standV },
          { binding: 8, resource: mistV },
        ],
      }),
    );
    intBG = [0, 1].map((k) =>
      device.createBindGroup({
        layout: intLayout,
        entries: [
          { binding: 0, resource: { buffer: ubo } },
          { binding: 1, resource: scatter[k].createView() },
          { binding: 2, resource: integ.createView() },
        ],
      }),
    );
  }
  const halton = (i, b) => {
    let f = 1,
      x = 0;
    while (i > 0) {
      f /= b;
      x += f * (i % b);
      i = Math.floor(i / b);
    }
    return x;
  };
  return {
    params: P,
    stats,
    resize() {
      compBG = {};
    },
    resetHistory() {
      valid = false;
    },
    encode(enc, f, io) {
      if (!env) setup();
      const histOK = valid && f.historyValid && prevViewProj;
      const fi = r.frameIndex;
      V.set(histOK ? prevViewProj : f.viewProjNJ, 0);
      V.set([GX, GY, GZ, histOK ? 1 : 0], 16);
      const fovY = 2 * Math.atan(1 / f.proj[5]);
      const near = Math.max(P.near, Math.min(4.0, 0.25 / Math.tan(fovY * 0.5)));
      V.set([near, P.far, Math.log(P.far / near), fi], 20);
      const F = env.hasForest;
      const shaftLayer = F ? P.shaftLayer * P.layerKeep : 0;
      V.set([shaftLayer, P.layerHeight, P.shaftScale, P.shaftCut], 32);
      V.set(
        F
          ? [
              P.poolDensity,
              P.poolHeight,
              P.poolRise,
              0,
              P.standMix,
              P.standLo,
              P.standHi,
              P.standFloor,
              P.poolSun,
              P.poolSelf,
              P.msKeep,
              P.poolAmb,
            ]
          : [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1, P.ambient],
        64,
      );
      let subj = f.cam?.focusDist || f.cam?.focusDistance || 0;
      if (!(subj > 0) && world.fox?.evaluate) {
        const e = world.fox.evaluate(f.time);
        if (e?.root)
          subj = Math.hypot(
            e.root[0] - f.cam.position[0],
            e.root[1] - f.cam.position[1],
            e.root[2] - f.cam.position[2],
          );
      }
      if (!(subj > 0)) subj = 0.9 / Math.tan(fovY * 0.5);
      const tele = 1 - Math.min(1, Math.max(0, (fovY - 0.2) / 0.2));
      V.set([P.clearingClear, P.ambient, subj, P.fgKeep], 40);
      V.set([0, tele, 0, 0], 44);
      const windT = f.time * 0.35 * (S.wind?.[2] ?? 1);
      V.set([P.mistDensity, P.mistHeight, P.temporal, f.time], 24);
      const j = (fi % 1024) + 1;
      V.set([halton(j, 2), halton(j, 3), halton(j, 5), windT], 28);
      V.set([0.65, F ? P.shaftLayer * 0.25 * P.tailKeep : 0, P.shaftHeight, F ? P.tailSun : 1], 36);
      V.set([P.airDensity, P.airFalloff, P.airBase, P.airSun, ...P.airColor, P.airG, P.airSky, 0, 0, 0], 80);
      device.queue.writeBuffer(ubo, 0, V);
      const cp = enc.beginComputePass({ label: 'volumetrics' });
      cp.setBindGroup(0, r.frameBG);
      cp.setPipeline(injPipe);
      cp.setBindGroup(1, injBG[idx]);
      cp.dispatchWorkgroups(Math.ceil(GX / (8 * IL.div)), Math.ceil(GY / 8), GZ);
      cp.setPipeline(intPipe);
      cp.setBindGroup(1, intBG[idx]);
      cp.dispatchWorkgroups(Math.ceil(GX / 8), Math.ceil(GY / 8), 1);
      cp.end();
      const key = io.color();
      if (!compBG[key])
        compBG[key] = comp.bind([
          { buffer: ubo },
          env.view,
          noiseTex.createView(),
          repSmp,
          integ.createView(),
          r.views.depth,
          io.src(),
        ]);
      comp.run(enc, compBG[key], [io.dst()], [0, 0, 0, 1]);
      io.swap();
      idx ^= 1;
      valid = true;
      prevViewProj = f.viewProjNJ.slice ? Float32Array.from(f.viewProjNJ) : f.viewProjNJ;
    },
  };
}
