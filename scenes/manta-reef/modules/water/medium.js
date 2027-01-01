import { shaderModule } from '../../engine/gpu.js';
import { WATER_STRUCT_WGSL, BANDS_WGSL, PHASE_WGSL, FLOOR_WGSL, EXPINT_WGSL } from './common.js';
import { LIGHT_CORE_WGSL } from './lighting.js';
import { COLOR_VEIL_WGSL, CAL_HAZE } from './color.js';

export const MEDIUM_GRID = { x: 96, y: 54, z: 64, far: 100 };
export const ATLAS_WGSL = (G) => `
fn atlasPx(x: u32, y: u32, k: u32, block: u32) -> vec2i { return vec2i(i32((k % 8u) * ${G.x}u + x), i32((block * 8u + k / 8u) * ${G.y}u + y)); }
`;

export const VEIL_FLOOR_WGSL = `
//
//
//
//
fn wVeilFloor(v: vec3f) -> f32 {
  let t = smoothstep(W.veilF.x, W.veilF.y, v.y);
  let s = mix(1.0, sqrt(W.veilF.z), t);
  return W.camInv.z * W.camInv.w * s * s;
}

`;

export const MEDIUM_WGSL =
  `
struct WMedium { T: vec4f, L: vec4f };

fn wPhaseSun(v: vec3f) -> f32 { return phaseWaterVeil(dot(v, W.sunDirW.xyz)); }
//
fn wMediumExact(o: vec3f, v: vec3f, r: f32) -> WMedium {
  let z0 = wDepth(o);
  let vz = -v.y;                       //
  let mu = W.sunDirW.w;
  var res: WMedium;
  res.T = exp(-W.betaD * r);
  let rr = min(r, 400.0);
  //
  let p = wPhaseSun(v);
  let Esun0 = W.sunE * mu;             //
  let Ssun = W.b * p * Esun0 / mu;
  let kSun = W.cEff + W.Kd * vz;
  var L = Ssun * exp(-W.Kd * z0) * expInt(kSun, rr);
  //
  let S0ms = W.msW * W.bb * (Esun0 + W.skyE) * (1.0 - 0.6 * vz);
  L += S0ms * exp(-W.Kd * z0) * expInt(W.cEff + W.Kd * vz, rr);
  //
  let Ssky = W.b * W.skyE * wSkyPhase(vz);
  L += Ssky * exp(-W.Kd * 1.15 * z0) * expInt(W.cEff + W.Kd * 1.15 * vz, rr);
  //
  let hb = wBottomHeight(o.xz + v.xz * min(rr, 10.0) * 0.5);
  let zf = max(seaZ(hb), 1.0);
  if (zf > z0 - 2.0) {
    let alb = wBottomAlbedo(o.xz);
    let Eu0 = alb * wEd(zf) * exp(-W.Kd * W.bottom2.y * max(zf - z0, 0.0));
    let h = smoothstep(-0.2, 0.6, vz);
    let Sb = Eu0 / PI * (W.bb + (0.31 * W.b - W.bb) * h);
    let kb = W.cEff - W.Kd * W.bottom2.y * vz;
    //
    var rb = rr;
    if (vz > 1e-3) { rb = min(rr, max(zf - z0, 0.0) / vz + 2.0); }
    L += Sb * expInt(kb, rb);
  }
  res.L = L * W.light2.w;
  return res;
}

` +
  VEIL_FLOOR_WGSL +
  COLOR_VEIL_WGSL +
  `
//
fn wBackground(o: vec3f, v: vec3f) -> vec3f {
  var r = 400.0;
  if (v.y > 1e-3) { r = wDepth(o) / v.y; }
  let m = wMediumExact(o, v, r);
  return wColVeil(m.L, o, v, r);
}

//
fn wRay(o: vec3f, v: vec3f, r: f32) -> vec4f {
  let p = wPath(r) * ${CAL_HAZE};
  return vec4f(wColVeil(wMediumExact(o, v, p).L, o, v, p), 0.0);
}
`;

const BAKE = (G) =>
  WATER_STRUCT_WGSL +
  `
@group(1) @binding(0) var<uniform> W: WaterU;
@group(1) @binding(4) var wSampClamp: sampler;
@group(1) @binding(5) var wBottom: texture_2d<f32>;
@group(1) @binding(6) var atlas: texture_storage_2d<rgba16float, write>;
` +
  BANDS_WGSL +
  EXPINT_WGSL +
  FLOOR_WGSL +
  PHASE_WGSL +
  LIGHT_CORE_WGSL +
  MEDIUM_WGSL +
  ATLAS_WGSL(G) +
  `
@compute @workgroup_size(8, 8, 1)
fn bake(@builtin(global_invocation_id) id: vec3u) {
  let dims = vec2u(${G.x}u, ${G.y}u);
  if (any(id.xy >= dims)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dims);
  let o = frame.camPos.xyz;
  if (id.z >= 64u) {
    //
    let px = atlasPx(id.x, id.y, id.z - 64u, 2u);
    let az = (f32(px.x) + 0.5) / f32(dims.x * 8u) * TAU; let y = uv.y * 2.0 - 1.0; let s = sqrt(1.0 - y * y);
    textureStore(atlas, px, vec4f(wBackground(o, vec3f(cos(az) * s, y, sin(az) * s)), 1.0));
    return;
  }
  let p = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  let w = f32(id.z) / 63.0;
  textureStore(atlas, atlasPx(id.x, id.y, id.z, 0u), wRay(o, normalize(p.xyz / p.w - o), max(w * w * W.vol.x, 0.01)));
}
`;

export function createMedium(engine, waterUB, sampClamp, bottomView, prefix, o = MEDIUM_GRID) {
  const d = engine.device,
    C = GPUShaderStage.COMPUTE;
  const tex = d.createTexture({
    label: 'water.atlas',
    size: [o.x * 8, o.y * 17 + (o.extra || 0)],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const view = tex.createView();
  const bgl = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } },
      { binding: 4, visibility: C, sampler: {} },
      { binding: 5, visibility: C, texture: {} },
      { binding: 6, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float' } },
    ],
  });
  const bg = d.createBindGroup({
    layout: bgl,
    entries: [
      [0, { buffer: waterUB }],
      [4, sampClamp],
      [5, bottomView],
      [6, view],
    ].map(([binding, resource]) => ({ binding, resource })),
  });
  const module = shaderModule(d, prefix + BAKE(o), 'water.medium');
  const pipe = d.createComputePipeline({
    label: 'water.medium',
    layout: d.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, bgl] }),
    compute: { module, entryPoint: 'bake' },
  });
  return {
    o,
    view,
    params: [o.far, 0.5 / o.x, 0.5 / o.y, o.y / (o.y * 17 + (o.extra || 0))],
    run(enc) {
      const p = enc.beginComputePass({ label: 'water.medium' });
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, bg);
      p.setPipeline(pipe);
      p.dispatchWorkgroups(Math.ceil(o.x / 8), Math.ceil(o.y / 8), 72);
      p.end();
    },
  };
}
