import { COMMON_WGSL } from '../../engine/common.js';
import { shader, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, NORMAL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import { ATMO, atmoWGSL, cpuTransmittance } from './atmosphere.js';
import { buildLuts, SKYVIEW_WGSL } from './luts.js';
import { buildCirrusTexture, CIRRUS_SIZE } from './cirrus.js';

export const SKY_DEFAULTS = {
  mieScale: 1.6,
  ozoneScale: 1.0,
  viewHeightKm: 0.25,
  sunLux: 4.6,
  cloudHeightKm: 8.5,
  cirrusCover: 0.37,
  cirrusDensity: 0.26,
  cirrusAngle: 0.6,
  dawn: 0,
  dawnWarm: 1,
  dawnPale: 0.5,
  dawnGlow: 1,
  dawnLift: 1,
  sunDisk: 900.0,
};

const SKY_FN = /* wgsl */ `
@group(1) @binding(0) var<uniform> SP: array<vec4f, 8>;
// SP[0] sun dir world, w = top-of-atmosphere irradiance scale
// SP[1] sun azimuth frame x (xz), z axis (xz)
// SP[2] sun irradiance at cloud level rgb, w = cloud height
// SP[3] cirrus params: cover, density, cos angle, sin angle
// SP[4] ground-level sun irradiance rgb, w = disk scale
// SP[5] sky irradiance on ground (E/pi) estimate rgb, w = unused
@group(1) @binding(1) var skyLut: texture_2d<f32>;
@group(1) @binding(2) var frontLut: texture_2d<f32>;
@group(1) @binding(3) var frontTLut: texture_2d<f32>;
@group(1) @binding(4) var cirrusTex: texture_2d<f32>;
@group(1) @binding(5) var lutSmp: sampler;
@group(1) @binding(6) var cirSmp: sampler;

fn skyUV(d: vec3f) -> vec2f {
  let r = RG + VIEW_H;
  let hx = dot(d.xz, SP[1].xy); let hz = dot(d.xz, SP[1].zw);
  let hl = max(length(d.xz), 1e-6);
  return skyViewUV(r, d.y, hx / hl);
}
// First light: the sky pales and warms toward the horizon, most on the sun's side.
fn dawnSky(c: vec3f, d: vec3f) -> vec3f {
  let k = SP[6].x; if (k <= 0.0) { return c; }
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let hd = normalize(d.xz + vec2f(1e-5, 0.0));
  let side = 0.5 + 0.5 * dot(hd, SP[1].xy);
  let y = max(d.y, 0.0);
  let low = exp(-y / (0.08 + 0.14 * side));
  let zen = vec3f(0.62, 0.98, 1.75);
  let pale = mix(vec3f(l), c, 1.0 - SP[6].z * (0.4 + 0.6 * low));
  let away = vec3f(1.08, 0.97, 1.05); let toward = vec3f(1.5, 0.94, 0.55);
  let tint = max(mix(vec3f(1.0), mix(away, toward, side * side * (3.0 - 2.0 * side)), SP[6].y), vec3f(0.1));
  var o = mix(pale * mix(vec3f(1.0), zen * 1.0, 0.25 * (1.0 - low)), l * tint * SP[7].x, saturate(low * (0.55 + 0.45 * side)));
  let cs = max(dot(d, SP[0].xyz), 0.0);
  o += l * vec3f(1.6, 0.9, 0.4) * (pow(cs, 6.0) * 0.8 + pow(cs, 40.0) * 1.5) * SP[6].w;
  return mix(c, o, k);
}
fn clearSky(d: vec3f) -> vec3f {
  return dawnSky(textureSampleLevel(skyLut, lutSmp, skyUV(d), 0.0).rgb * SP[0].w, d);
}

fn cirrusDensity(q: vec2f, lod: f32) -> f32 {
  let a = textureSampleLevel(cirrusTex, cirSmp, q, lod);
  let b = textureSampleLevel(cirrusTex, cirSmp, q * 0.43 + vec2f(0.31, 0.77), max(lod - 1.2, 0.0));
  let cov = smoothstep(1.0 - SP[3].x, 1.0 - SP[3].x + 0.25, b.g * 0.85 + a.g * 0.25);
  return cov * (a.r * 0.7 + a.a * 0.15);
}

// returns (in-scattered cloud radiance * opacity, opacity) and modifies via premultiplied over
fn skyWithClouds(d: vec3f, pixAng: f32) -> vec4f {
  let uv = skyUV(d);
  let full = dawnSky(textureSampleLevel(skyLut, lutSmp, uv, 0.0).rgb * SP[0].w, d);
  if (d.y <= 0.0) { return vec4f(full, 0.0); }
  let r = RG + VIEW_H;
  let ro = vec3f(0.0, r, 0.0);
  let t = sphereFar(ro, rd_safe(d), RG + SP[2].w);
  let p = ro + d * t;
  // cloud plane coords (km), rotated to streak direction
  var q = p.xz;
  q = vec2f(q.x * SP[3].z - q.y * SP[3].w, q.x * SP[3].w + q.y * SP[3].z);
  let scale = 1.0 / 38.0;
  // footprint-based lod: grazing views stretch texels
  let fp = t * pixAng / max(d.y, 0.03) * scale * ${CIRRUS_SIZE}.0;
  let lod = log2(max(fp, 1.0));
  let qs = q * scale;
  let dens = cirrusDensity(qs, lod);
  if (dens <= 0.001) { return vec4f(full, 0.0); }
  // slant optical depth through a thin layer
  let slant = 1.0 / max(d.y, 0.08);
  let tau = dens * SP[3].y * min(slant, 6.0);
  let alpha = 1.0 - exp(-tau);
  // self shadowing toward the sun along the layer
  let sd = normalize(SP[0].xz);
  let sdr = vec2f(sd.x * SP[3].z - sd.y * SP[3].w, sd.x * SP[3].w + sd.y * SP[3].z);
  var sh = 0.0;
  for (var k = 1; k <= 3; k++) {
    sh += cirrusDensity(qs + sdr * (f32(k) * 0.012), lod + 1.0);
  }
  let sunVis = exp(-sh * SP[3].y * 0.9);
  let c = dot(d, SP[0].xyz);
  // ice crystal phase: strong forward peak + broad side/back scattering
  let ph = 0.55 * hgPhase(c, 0.80) + 0.30 * hgPhase(c, 0.35) + 0.15 * hgPhase(c, -0.25);
  let multi = 0.25 / (4.0 * API) * (1.0 + 0.5 * c);
  let sunL = SP[2].rgb * mix(vec3f(1.0), vec3f(1.3, 0.9, 0.75), SP[6].x) * (ph * 2.2 * sunVis + multi * (0.5 + 0.5 * sunVis) * (1.0 + 0.8 * SP[6].x));
  let ambL = SP[5].rgb * 0.9 + clearSky(vec3f(0.0, 1.0, 0.0)) * 0.25;
  let cloudL = sunL + ambL;
  let F = dawnSky(textureSampleLevel(frontLut, lutSmp, uv, 0.0).rgb * SP[0].w, d);
  let FT = textureSampleLevel(frontTLut, lutSmp, uv, 0.0).rgb;
  let col = full * (1.0 - alpha) + F * alpha + FT * cloudL * alpha;
  return vec4f(col, alpha * dot(FT, vec3f(0.333)));
}
`;

function skyCode(atmo) {
  return (
    atmo +
    SKYVIEW_WGSL +
    `fn rd_safe(d: vec3f) -> vec3f { return normalize(vec3f(d.x, max(d.y, 0.002), d.z)); }\n` +
    SKY_FN
  );
}

import { deferLoad } from '../../engine/compile.js';

export async function create(ctx) {
  const r = ctx.renderer,
    device = r.device;
  const t0 = performance.now();
  const P = { ...SKY_DEFAULTS, ...(ctx.options?.sky || {}) };
  const sunDir = r.sun.dir.slice();
  const atmo = atmoWGSL(ATMO, P.mieScale, P.ozoneScale, P.viewHeightKm);
  const hl = Math.hypot(sunDir[0], sunDir[2]) || 1;
  const ax = [sunDir[0] / hl, sunDir[2] / hl],
    az = [-ax[1], ax[0]];
  const sunLocal = [hl, sunDir[1], 0];
  const Tsun = cpuTransmittance(ATMO, P.mieScale, P.ozoneScale, P.viewHeightKm, sunDir[1]);
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const E0 = P.sunLux / lum(Tsun);
  const sunE = Tsun.map((x) => x * E0);
  const Tcl = cpuTransmittance(ATMO, P.mieScale, P.ozoneScale, P.cloudHeightKm, sunDir[1]);
  r.sun.color = sunE;
  r.sun.angularRadius = 0.00465;
  const luts = buildLuts(device, atmo, sunLocal, P.cloudHeightKm);
  const cir = buildCirrusTexture(device, (ctx.seed || 1) * 7919 + 13);
  generateMips(device, cir.tex, cir.enc);
  device.queue.submit([cir.enc.finish()]);
  const ubo = uniformBuffer(device, 128, 'skyParams');
  const sp = new Float32Array(32);
  const dawn = () => sp.set([P.dawn, P.dawnWarm, P.dawnPale, P.dawnGlow, P.dawnLift, 0, 0, 0], 24);
  dawn();
  sp.set([...sunDir, E0], 0);
  sp.set([ax[0], ax[1], az[0], az[1]], 4);
  sp.set([...Tcl.map((x) => x * E0), P.cloudHeightKm], 8);
  sp.set([P.cirrusCover, P.cirrusDensity, Math.cos(P.cirrusAngle), Math.sin(P.cirrusAngle)], 12);
  sp.set([...sunE, P.sunDisk], 16);
  sp.set([0.1, 0.12, 0.16, 0], 20);
  device.queue.writeBuffer(ubo, 0, sp);
  const cirSmp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 8,
  });
  const VF = GPUShaderStage.FRAGMENT;
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: {} },
      ...[1, 2, 3, 4].map((b) => ({ binding: b, visibility: VF, texture: { sampleType: 'float' } })),
      { binding: 5, visibility: VF, sampler: {} },
      { binding: 6, visibility: VF, sampler: {} },
    ],
  });
  const bg = device.createBindGroup({
    layout,
    entries: [
      { binding: 0, resource: { buffer: ubo } },
      { binding: 1, resource: luts.skyView.createView() },
      { binding: 2, resource: luts.front.createView() },
      { binding: 3, resource: luts.frontT.createView() },
      { binding: 4, resource: cir.tex.createView() },
      { binding: 5, resource: luts.smp },
      { binding: 6, resource: cirSmp },
    ],
  });
  const code = skyCode(atmo);
  const cubeMod = shader(device, code + CUBE_WGSL, 'skyCube');
  const faceLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }] });
  const cubePipe = device.createRenderPipeline({
    layout: device.createPipelineLayout({
      bindGroupLayouts: [device.createBindGroupLayout({ entries: [] }), layout, faceLayout],
    }),
    vertex: { module: cubeMod, entryPoint: 'vs' },
    fragment: { module: cubeMod, entryPoint: 'fs', targets: [{ format: HDR_FORMAT }] },
  });
  const emptyBG = () => device.createBindGroup({ layout: cubePipe.getBindGroupLayout(0), entries: [] });
  const faceBGs = [...Array(6)].map((_, k) => {
    const b = uniformBuffer(device, 16);
    device.queue.writeBuffer(b, 0, new Float32Array([k, 0, 0, 0]));
    return device.createBindGroup({ layout: faceLayout, entries: [{ binding: 0, resource: { buffer: b } }] });
  });
  const bgMod = shader(device, COMMON_WGSL + code + BG_WGSL, 'skyBG');
  const bgPipe = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, layout] }),
    vertex: { module: bgMod, entryPoint: 'vs' },
    fragment: {
      module: bgMod,
      entryPoint: 'fs',
      targets: [{ format: HDR_FORMAT }, { format: VEL_FORMAT }, { format: NORMAL_FORMAT }],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater-equal' },
  });
  function fillCube() {
    const ebg = emptyBG();
    const enc = device.createCommandEncoder();
    for (let k = 0; k < 6; k++) {
      const pass = enc.beginRenderPass({
        colorAttachments: [
          {
            view: r.skyCube.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1, mipLevelCount: 1 }),
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      pass.setPipeline(cubePipe);
      pass.setBindGroup(0, ebg);
      pass.setBindGroup(1, bg);
      pass.setBindGroup(2, faceBGs[k]);
      pass.draw(3);
      pass.end();
    }
    generateMips(device, r.skyCube, enc);
    device.queue.submit([enc.finish()]);
  }
  async function rebuild() {
    fillCube();
    let sh = await projectSH(device, r);
    const up = evalSH(sh, [0, 1, 0]);
    sp.set([...up, 0], 20);
    device.queue.writeBuffer(ubo, 0, sp);
    fillCube();
    sh = await projectSH(device, r);
    r.sh.set(sh);
  }
  const later = !!cubePipe.ready && ctx.options?.skyAsync !== false;
  if (!later) await rebuild();
  ctx.world.sky = {
    sunIrradianceTOA: E0,
    sunTransmittance: Tsun,
    params: P,
    skyIrradianceUp: evalSH(r.sh, [0, 1, 0]),
    luts,
    cloudSunIrradiance: Tcl.map((x) => x * E0),
  };
  if (later)
    deferLoad(
      (async () => {
        await cubePipe.ready;
        await rebuild();
        ctx.world.sky.skyIrradianceUp = evalSH(r.sh, [0, 1, 0]);
      })(),
    );
  const loadMs = performance.now() - t0;
  return {
    name: 'sky',
    order: 1000,
    loadMs,
    params: P,
    rebuild,
    update() {
      if (P.dawn > 0) {
        dawn();
        device.queue.writeBuffer(ubo, 96, sp, 24, 8);
      }
    },
    drawSky(pass) {
      pass.setPipeline(bgPipe);
      pass.setBindGroup(1, bg);
      pass.draw(3);
    },
  };
}

const CUBE_WGSL = /* wgsl */ `
@group(2) @binding(0) var<uniform> face: vec4f;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = p * 2.0 - 1.0; return o;
}
fn cubeDir(f: i32, uv: vec2f) -> vec3f {
  switch f {
    case 0: { return vec3f(1.0, -uv.y, -uv.x); }
    case 1: { return vec3f(-1.0, -uv.y, uv.x); }
    case 2: { return vec3f(uv.x, 1.0, uv.y); }
    case 3: { return vec3f(uv.x, -1.0, -uv.y); }
    case 4: { return vec3f(uv.x, -uv.y, 1.0); }
    default: { return vec3f(-uv.x, -uv.y, -1.0); }
  }
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let d = normalize(cubeDir(i32(face.x), vec2f(i.uv.x, -i.uv.y)));
  if (d.y >= 0.0) { return vec4f(skyWithClouds(d, 0.012).rgb, 1.0); }
  // snow-covered ground lit by sun and sky, fading into horizon haze at grazing angles
  let hz = clearSky(normalize(vec3f(d.x, 0.0, d.z) + vec3f(0.0, 0.002, 0.0)));
  let gnd = GROUND_ALB * (SP[4].rgb * max(SP[0].y, 0.0) / API * 0.55 + SP[5].rgb);
  let c = mix(hz, gnd, smoothstep(0.0, 0.25, -d.y));
  return vec4f(c, 1.0);
}`;

const BG_WGSL = /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) ndc: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  o.pos = vec4f(p, 0.0, 1.0); o.ndc = p; return o;
}
@fragment fn fs(i: VO) -> GOut {
  let uv = vec2f(i.ndc.x * 0.5 + 0.5, 0.5 - i.ndc.y * 0.5);
  let wp = worldFromDepth(uv, 1e-5);
  let d = normalize(wp - frame.camPos.xyz);
  let pixAng = length(fwidth(d)) * 0.7;
  var c: vec3f;
  var cloudA = 0.0;
  if (d.y >= 0.0) {
    let s = skyWithClouds(d, pixAng);
    c = s.rgb; cloudA = s.a;
  } else {
    c = skyRadiance(d);
  }
  // sun disk with wavelength-dependent limb darkening (power law, Hestroffer & Magnan 1998)
  let sd = frame.sunDir.xyz;
  let ar = frame.sunDir.w;
  let ang = atan2(length(cross(d, sd)), dot(d, sd));
  let rr = ang / ar;
  let edge = clamp(pixAng / ar, 0.02, 1.0);
  let cov = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, rr);
  if (cov > 0.0) {
    let mu = sqrt(max(1.0 - min(rr * rr, 1.0), 0.0));
    let limb = pow(vec3f(max(mu, 1e-3)), vec3f(0.397, 0.503, 0.652));
    let diskL = frame.sunColor.rgb * SP[4].w * limb / vec3f(0.86, 0.83, 0.80);
    c += diskL * cov * (1.0 - cloudA) * step(-0.01, d.y);
  }
  let far = frame.camPos.xyz + d * 5000.0;
  return gOut(c, staticVelocity(far), -d, 1.0, 0.0);
}`;

export function shBasis(d) {
  const [x, y, z] = d;
  return [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y),
  ];
}
export function evalSH(sh, n) {
  const Y = shBasis(n);
  const o = [0, 0, 0];
  for (let k = 0; k < 9; k++) for (let j = 0; j < 3; j++) o[j] += sh[k * 4 + j] * Y[k];
  return o.map((v) => Math.max(v, 0));
}
export function h2f(h) {
  const s = (h & 0x8000) >> 15,
    e = (h & 0x7c00) >> 10,
    f = h & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : s ? -Infinity : Infinity;
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}
async function projectSH(device, r) {
  const mip = 2,
    N = r.skyCubeSize >> mip;
  const bpr = 256 * Math.ceil((N * 8) / 256);
  const buf = device.createBuffer({ size: bpr * N * 6, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: r.skyCube, mipLevel: mip }, { buffer: buf, bytesPerRow: bpr, rowsPerImage: N }, [
    N,
    N,
    6,
  ]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const raw = new Uint16Array(buf.getMappedRange());
  const sh = new Float32Array(36);
  let wsum = 0;
  for (let f = 0; f < 6; f++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = ((x + 0.5) / N) * 2 - 1,
          v = ((y + 0.5) / N) * 2 - 1;
        let d;
        switch (f) {
          case 0:
            d = [1, -v, -u];
            break;
          case 1:
            d = [-1, -v, u];
            break;
          case 2:
            d = [u, 1, v];
            break;
          case 3:
            d = [u, -1, -v];
            break;
          case 4:
            d = [u, v, 1];
            break;
          default:
            d = [-u, v, -1];
        }
        const l = Math.hypot(...d);
        d = d.map((a) => a / l);
        const w = 1 / Math.pow(1 + u * u + v * v, 1.5);
        const o = ((f * N + y) * bpr) / 2 + x * 4;
        const c = [h2f(raw[o]), h2f(raw[o + 1]), h2f(raw[o + 2])];
        const Y = shBasis(d);
        for (let k = 0; k < 9; k++) for (let j = 0; j < 3; j++) sh[k * 4 + j] += c[j] * Y[k] * w;
        wsum += w;
      }
  buf.unmap();
  buf.destroy();
  const conv = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4];
  const win = (l) => 1 / (1 + 0.01 * l * l * (l + 1) * (l + 1));
  const band = [0, 1, 1, 1, 2, 2, 2, 2, 2];
  for (let k = 0; k < 9; k++)
    for (let j = 0; j < 3; j++) sh[k * 4 + j] *= ((4 * Math.PI) / wsum) * conv[k] * win(band[k]);
  return sh;
}
