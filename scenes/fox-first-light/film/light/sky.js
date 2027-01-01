import { COMMON_WGSL } from '../../engine/common.js';
import { shader, generateMips } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, NORMAL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import { ATMO, atmoWGSL, cpuTransmittance } from '../../modules/sky/atmosphere.js';
import { buildLuts, SKYVIEW_WGSL } from '../../modules/sky/luts.js';
import { buildCirrusTexture } from '../../modules/sky/cirrus.js';
import { kernel, ubo, lum, hue, mix3, mul3, sat3, shBasis } from './gpu.js';

export const SKY = {
  mie: 1.6,
  ozone: 1.3,
  viewKm: 0.8,
  deckKm: 3.4,
  deckThick: 0.5,
  deckCover: 0.0,
  deckDens: 0.5,
  deckScale: 14,
  cirKm: 8,
  cirCover: 0.35,
  cirDens: 0.22,
  angle: 0.5,
  gain: 1.0,
  sat: 1.0,
  disk: 200,
  glow: 0.4,
  dome: [2048, 512],
};

const DOME = /* wgsl */ `
fn domeUV(d: vec3f) -> vec2f {
  let az = atan2(d.z, d.x) / 6.2831853 + 0.5;
  let el = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
  return vec2f(az, sqrt(el));
}
fn domeDir(uv: vec2f) -> vec3f {
  let az = (uv.x - 0.5) * 6.2831853; let el = uv.y * uv.y * 1.5707963;
  return vec3f(cos(el) * cos(az), sin(el), cos(el) * sin(az));
}`;

const BAKE = /* wgsl */ `
@group(0) @binding(0) var<uniform> S: array<vec4f, 10>;
// 0 sun dir, E0 ; 1 frame ; 2 deck sun rgb, deck km ; 3 cover, dens, thick, scale ; 4 cir sun, cir km ; 5 cir cover, dens, cos, sin
// 6 ambient top ; 7 ambient bottom ; 8 tint, gain ; 9 sat, seed
@group(0) @binding(1) var skyLut: texture_2d<f32>;
@group(0) @binding(2) var frontLut: texture_2d<f32>;
@group(0) @binding(3) var frontT: texture_2d<f32>;
@group(0) @binding(4) var cirTex: texture_2d<f32>;
@group(0) @binding(5) var smp: sampler;
@group(0) @binding(6) var rep: sampler;
@group(0) @binding(7) var outT: texture_storage_2d<rgba16float, write>;

fn hh(p: vec2i) -> f32 { var v = (u32(p.x) * 0x8da6b343u) ^ (u32(p.y) * 0xd8163841u) ^ u32(S[9].y); v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return f32(v & 0xffffffu) / 16777216.0; }
fn vn(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2i(1, 0)), u.x), mix(hh(i + vec2i(0, 1)), hh(i + vec2i(1, 1)), u.x), u.y); }
fn fb(p: vec2f, o: i32) -> f32 { var s = 0.0; var a = 0.5; var q = p; var t = 0.0;
  for (var i = 0; i < o; i++) { s += a * vn(q); t += a; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 7.3; a *= 0.5; } return s / t; }
fn wor(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); var m = 1.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let c = i + vec2i(x, y); let o = vec2f(f32(x), f32(y)) + vec2f(hh(c), hh(c + 91)) - f; m = min(m, dot(o, o)); } }
  return sqrt(m); }
fn rot(q: vec2f) -> vec2f { return vec2f(q.x * S[5].z - q.y * S[5].w, q.x * S[5].w + q.y * S[5].z); }
fn skyUV(d: vec3f) -> vec2f { let hx = dot(d.xz, S[1].xy); return skyViewUV(RG + VIEW_H, d.y, hx / max(length(d.xz), 1e-6)); }

// coverage of the deck: long banks with clear lanes
fn deckCov(q: vec2f) -> f32 {
  let p = rot(q) / S[3].w;
  let w = vec2f(fb(p * 0.5 + 3.0, 3), fb(p * 0.5 + 11.0, 3)) - 0.5;
  let n = fb(vec2f(p.x * 0.3, p.y) + w * 1.2, 4);
  return smoothstep(0.0, 0.22, n - (0.72 - S[3].x * 0.5));
}
fn deckD(q: vec2f, h: f32, cov: f32, det: i32) -> f32 {
  if (cov <= 0.0) { return 0.0; }
  let p = rot(q);
  let prof = smoothstep(0.0, 0.25, h) * (1.0 - smoothstep(0.3, 1.0, h / max(cov, 0.35)));
  let sp = vec2f(p.x * 0.45, p.y) + h * vec2f(0.3, 0.15);
  var n = fb(sp * 1.4, 3 + det);
  // soft billows drawn out along the wind, eroded at the edges
  let b = 1.0 - wor(sp * 3.0 + n * 2.0);
  n = n * 0.85 + b * 0.2;
  if (det > 0) { n -= (fb(sp * 7.0, det) - 0.5) * 0.35; }
  return saturate((n + cov * 0.4 - 0.78) * 2.6) * prof * S[3].y;
}
fn shell(d: vec3f, km: f32) -> f32 { return sphereFar(vec3f(0.0, RG + VIEW_H, 0.0), d, RG + km); }
fn hg(c: f32, g: f32) -> f32 { return hgPhase(c, g); }

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(outT); if (g.x >= dim.x || g.y >= dim.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim);
  var d = domeDir(uv); d = normalize(vec3f(d.x, max(d.y, 0.0015), d.z));
  let su = skyUV(d);
  let E0 = S[0].w;
  let clear = textureSampleLevel(skyLut, smp, su, 0.0).rgb * E0;
  let F = textureSampleLevel(frontLut, smp, su, 0.0).rgb * E0;
  let FT = textureSampleLevel(frontT, smp, su, 0.0).rgb;
  let L = S[0].xyz; let c = dot(d, L);
  let ro = vec3f(0.0, RG + VIEW_H, 0.0);

  // high ice cloud
  var col = clear; var alpha = 0.0;
  {
    let t = shell(d, S[4].w); let q = rot((ro + d * t).xz) / 40.0;
    let lod = log2(max(t * 0.0015 / max(d.y, 0.03) / 40.0 * 2048.0, 1.0));
    let a = textureSampleLevel(cirTex, rep, q, lod); let b = textureSampleLevel(cirTex, rep, q * 0.43 + vec2f(0.31, 0.77), max(lod - 1.2, 0.0));
    let cv = smoothstep(1.0 - S[5].x, 1.0 - S[5].x + 0.25, b.g * 0.85 + a.g * 0.25);
    let tau = cv * (a.r * 0.7 + a.a * 0.2) * S[5].y * min(1.0 / max(d.y, 0.08), 5.0);
    let al = 1.0 - exp(-tau);
    let ph = 0.5 * hg(c, 0.75) + 0.35 * hg(c, 0.3) + 0.15 * hg(c, -0.25);
    let cl = S[4].rgb * (ph * 1.8 + 0.03) + S[6].rgb * 0.6;
    let ft = sqrt(FT); let ff = clear * (1.0 - ft);
    col = clear * (1.0 - al) + (ff + ft * cl) * al; alpha = al * 0.5;
  }
  // mid deck
  if (S[3].x > 0.0) {
    let t0 = shell(d, S[2].w); let t1 = min(shell(d, S[2].w + S[3].z), t0 + 14.0);
    let fade = 1.0 - smoothstep(60.0, 160.0, t0);
    if (fade > 0.0) {
      let N = 14; let dt = (t1 - t0) / f32(N);
      let j = hh(vec2i(g.xy) + 7) * 0.8 + 0.1;
      var T = 1.0; var acc = vec3f(0.0);
      let sig = 6.0;
      for (var i = 0; i < N; i++) {
        let p = ro + d * (t0 + (f32(i) + j) * dt);
        let h = (length(p) - RG - S[2].w) / S[3].z;
        let cov = deckCov(p.xz);
        let den = deckD(p.xz, h, cov, select(2, 3, t0 < 20.0));
        if (den > 0.002) {
          var od = 0.0; var st = 0.08;
          var q = p;
          for (var k = 0; k < 5; k++) {
            q += L * st; let hq = (length(q) - RG - S[2].w) / S[3].z;
            if (hq > 1.0 || hq < 0.0) { break; }
            od += deckD(q.xz, hq, deckCov(q.xz), 0) * st; st *= 1.9;
          }
          od *= sig;
          // octaves of multiple scattering (Wrenninge 2013)
          var ms = 0.0; var a = 1.0; var b = 1.0; var e = 1.0;
          for (var k = 0; k < 4; k++) { ms += a * exp(-od * b * 0.6) * mix(hg(c, 0.7 * e), hg(c, -0.3 * e), 0.3); a *= 0.6; b *= 0.4; e *= 0.5; }
          let powder = mix(1.0, 1.0 - exp(-den * 4.0), 0.5 * saturate(0.5 - c));
          let amb = mix(S[7].rgb, S[6].rgb, saturate(h));
          let Lc = S[2].rgb * ms * powder + amb;
          let ext = den * sig; let tr = exp(-ext * dt);
          acc += T * Lc * (1.0 - tr); T *= tr;
          if (T < 0.02) { break; }
        }
      }
      let al = (1.0 - T) * fade;
      col = col * (1.0 - al) + F * al + FT * acc * fade;
      alpha = max(alpha, al);
    }
  }
  let l = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3f(l), col, S[9].x), vec3f(0.0)) * S[8].rgb * S[8].w;
  textureStore(outT, g.xy, vec4f(min(col, vec3f(200.0)), alpha));
}`;

const CUBE = /* wgsl */ `
@group(0) @binding(0) var<uniform> C: array<vec4f, 2>;
@group(0) @binding(1) var dome: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var outC: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var<storage, read_write> probe: array<vec4f>;
fn cdir(f: u32, uv: vec2f) -> vec3f {
  switch f { case 0u: { return vec3f(1.0, -uv.y, -uv.x); } case 1u: { return vec3f(-1.0, -uv.y, uv.x); }
    case 2u: { return vec3f(uv.x, 1.0, uv.y); } case 3u: { return vec3f(uv.x, -1.0, -uv.y); }
    case 4u: { return vec3f(uv.x, -uv.y, 1.0); } default: { return vec3f(-uv.x, -uv.y, -1.0); } }
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(outC).x; if (g.x >= n || g.y >= n) { return; }
  let uv = (vec2f(g.xy) + 0.5) / f32(n) * 2.0 - 1.0;
  let d = normalize(cdir(g.z, uv));
  let up = normalize(vec3f(d.x, max(d.y, 0.01), d.z) + vec3f(1e-5, 0.0, 0.0));
  var c = textureSampleLevel(dome, smp, domeUV(up), 2.5).rgb;
  c = mix(c, C[0].rgb, smoothstep(0.0, 0.3, -d.y));
  textureStore(outC, g.xy, g.z, vec4f(c, 1.0));
  if ((g.x & 7u) == 4u && (g.y & 7u) == 4u) {
    let m = n / 8u; probe[(g.z * m + g.y / 8u) * m + g.x / 8u] = vec4f(textureSampleLevel(dome, smp, domeUV(up), 4.5).rgb, d.y);
  }
}`;

const BG = /* wgsl */ `
@group(1) @binding(0) var<uniform> B: array<vec4f, 3>;
@group(1) @binding(1) var dome: texture_2d<f32>;
@group(1) @binding(2) var smp: sampler;
struct VO { @builtin(position) pos: vec4f, @location(0) ndc: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { var o: VO; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0; o.pos = vec4f(p, 0.0, 1.0); o.ndc = p; return o; }
@fragment fn fs(i: VO) -> GOut {
  let uv = vec2f(i.ndc.x * 0.5 + 0.5, 0.5 - i.ndc.y * 0.5);
  let d = normalize(worldFromDepth(uv, 1e-5) - frame.camPos.xyz);
  let pixAng = 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  let du = normalize(vec3f(d.x, max(d.y, 0.002), d.z));
  let lod = max(log2(pixAng / (6.2831853 / B[1].x)), 0.0);
  let s = textureSampleLevel(dome, smp, domeUV(du), lod);
  var c = flDawn(s.rgb, du);
  // The visible dawn: apricot low down, rising through rose to a soft lavender, and thin high cloud catching it.
  let wk = B[1].z;
  if (wk > 0.0) {
    let l = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-5);
    c = mix(c, flSkyDawn(du, l, saturate(s.a * 2.0) * B[2].y), wk);
  }
  if (d.y < 0.0) { c = mix(c, skyRadianceLod(d, 2.0), smoothstep(0.0, 0.15, -d.y)); }
  let sd = frame.sunDir.xyz; let ar = frame.sunDir.w;
  let cs = dot(d, sd);
  let ang = atan2(length(cross(d, sd)), cs);
  let rr = ang / ar; let edge = clamp(pixAng / ar, 0.05, 1.0);
  let cov = (1.0 - smoothstep(1.0 - edge, 1.0 + edge, rr)) * min(1.0, 1.0 / (edge * edge));
  let open = 1.0 - s.a * 0.9;
  if (cov > 0.0) { let mu = sqrt(max(1.0 - min(rr * rr, 1.0), 0.0)); c += frame.sunColor.rgb * B[0].w * pow(vec3f(max(mu, 1e-3)), vec3f(0.397, 0.503, 0.652)) * cov * open; }
  // aureole of fine ice in the air
  c += frame.sunColor.rgb * B[1].y * (0.5 * exp(-ang / 0.02) + 0.08 * exp(-ang / 0.06) + 0.008 * exp(-ang / 0.3)) * mix(0.4, 1.0, open);
  return gOut(c * B[0].rgb, staticVelocity(frame.camPos.xyz + d * 20000.0), -d, 1.0, 0.0);
}`;

export async function createSky(ctx, cfg, design) {
  const r = ctx.renderer,
    dev = r.device,
    P = { ...SKY, ...cfg };
  const L = r.sun.dir.slice(),
    hl = Math.hypot(L[0], L[2]) || 1,
    ax = [L[0] / hl, L[2] / hl];
  const atmo = atmoWGSL(ATMO, P.mie, P.ozone, P.viewKm);
  const Tg = cpuTransmittance(ATMO, P.mie, P.ozone, P.viewKm, L[1]);
  const rig = design(Tg);
  const E0 = (lum(rig.sunE) / Math.max(lum(Tg), 1e-4)) * (P.e0 ?? 1);
  const luts = buildLuts(dev, atmo, [hl, L[1], 0], P.deckKm);
  const cir = buildCirrusTexture(dev, (ctx.seed || 1) * 7919 + 13);
  generateMips(dev, cir.tex, cir.enc);
  dev.queue.submit([cir.enc.finish()]);
  const [DW, DH] = P.dome;
  const dome = dev.createTexture({
    size: [DW, DH],
    format: HDR_FORMAT,
    mipLevelCount: 8,
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    label: 'flDome',
  });
  const dsmp = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
  });
  const rsmp = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const cloudSun = (km) => {
    const T = cpuTransmittance(ATMO, P.mie, P.ozone, km, L[1] + (P.cloudLift ?? 0.01));
    const e = mul3(T, E0);
    return mul3(mix3(hue(e), hue(rig.sunE), 0.6), lum(e) * (P.cloudGain ?? 0.8));
  };
  const U = ubo(r, 10, 'flSky');
  U.d.set([
    ...L,
    E0,
    ax[0],
    ax[1],
    -ax[1],
    ax[0],
    ...cloudSun(P.deckKm),
    P.deckKm,
    P.deckCover,
    P.deckDens,
    P.deckThick,
    P.deckScale,
    ...cloudSun(P.cirKm),
    P.cirKm,
    P.cirCover,
    P.cirDens,
    Math.cos(P.angle),
    Math.sin(P.angle),
    ...mul3(rig.skyUp, 1.1),
    0,
    ...mul3(mix3(rig.bounce, rig.skyUp, 0.5), 0.7),
    0,
    ...(P.tint || [1, 1, 1]),
    P.gain,
    P.sat,
    (ctx.seed || 1) * 17,
    0,
    0,
  ]);
  U.put();
  const bakeSrc =
    P.deckCover > 0
      ? BAKE
      : BAKE.slice(0, BAKE.indexOf('  // mid deck')) + BAKE.slice(BAKE.indexOf('  let l = dot(col,'));
  const bake = kernel(r, 'flSkyBake', atmo + SKYVIEW_WGSL + DOME + bakeSrc, 'uttttssw', { frame: false });
  let enc = dev.createCommandEncoder(),
    cp = enc.beginComputePass();
  bake.run(
    cp,
    bake.bind([
      U.buf,
      luts.skyView.createView(),
      luts.front.createView(),
      luts.frontT.createView(),
      cir.tex.createView(),
      luts.smp,
      rsmp,
      dome.createView({ mipLevelCount: 1 }),
    ]),
    Math.ceil(DW / 8),
    Math.ceil(DH / 8),
  );
  cp.end();
  generateMips(dev, dome, enc);
  dev.queue.submit([enc.finish()]);
  const domeV = dome.createView();
  const N = r.skyCubeSize,
    M = N / 8;
  const tmp = dev.createTexture({
    size: [N, N, 6],
    format: HDR_FORMAT,
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
  });
  const pb = dev.createBuffer({ size: M * M * 6 * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rb = dev.createBuffer({ size: M * M * 6 * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const C = ubo(r, 2);
  C.d.set([...rig.bounce, 1]);
  C.put();
  const lay = dev.createBindGroupLayout({
    entries: [
      { buffer: {} },
      { texture: {} },
      { sampler: {} },
      { storageTexture: { format: HDR_FORMAT, viewDimension: '2d-array' } },
      { buffer: { type: 'storage' } },
    ].map((e, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...e })),
  });
  const cpipe = dev.createComputePipeline({
    layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
    compute: { module: shader(dev, DOME + CUBE, 'flCube'), entryPoint: 'main' },
  });
  enc = dev.createCommandEncoder();
  cp = enc.beginComputePass();
  cp.setPipeline(cpipe);
  cp.setBindGroup(
    0,
    dev.createBindGroup({
      layout: lay,
      entries: [{ buffer: C.buf }, domeV, dsmp, tmp.createView({ dimension: '2d-array' }), { buffer: pb }].map(
        (resource, binding) => ({ binding, resource }),
      ),
    }),
  );
  cp.dispatchWorkgroups(N / 8, N / 8, 6);
  cp.end();
  enc.copyTextureToTexture({ texture: tmp }, { texture: r.skyCube }, [N, N, 6]);
  generateMips(dev, r.skyCube, enc);
  enc.copyBufferToBuffer(pb, 0, rb, 0, rb.size);
  dev.queue.submit([enc.finish()]);
  const sh = new Float32Array(36),
    got = { horizon: [0.5, 0.5, 0.5], zenith: [0.5, 0.5, 0.5], band: [0.5, 0.5, 0.5] };
  for (let j = 0; j < 3; j++) sh[j] = 1 / 0.282095;
  const probed = (async () => {
    await rb.mapAsync(GPUMapMode.READ);
    const pr = new Float32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    let wsum = 0;
    const hz = [0, 0, 0];
    let hn = 0;
    const zen = [0, 0, 0];
    let zn = 0;
    const band = [0, 0, 0];
    let bn = 0;
    for (let f = 0; f < 6; f++)
      for (let y = 0; y < M; y++)
        for (let x = 0; x < M; x++) {
          const u = ((x * 8 + 4.5) / N) * 2 - 1,
            v = ((y * 8 + 4.5) / N) * 2 - 1;
          let d = [
            [1, -v, -u],
            [-1, -v, u],
            [u, 1, v],
            [u, -1, -v],
            [u, -v, 1],
            [-u, -v, -1],
          ][f];
          const l = Math.hypot(...d);
          d = d.map((a) => a / l);
          const w = 1 / (1 + u * u + v * v) ** 1.5;
          wsum += w;
          const o = ((f * M + y) * M + x) * 4;
          if (d[1] <= 0) continue;
          const Y = shBasis(d);
          for (let k = 0; k < 9; k++) for (let j = 0; j < 3; j++) sh[k * 4 + j] += pr[o + j] * Y[k] * w;
          if (d[1] < 0.12) {
            for (let j = 0; j < 3; j++) hz[j] += pr[o + j];
            hn++;
          }
          if (d[1] > 0.08 && d[1] < 0.35 && d[0] * L[0] + d[2] * L[2] < 0.6) {
            for (let j = 0; j < 3; j++) band[j] += pr[o + j];
            bn++;
          }
          if (d[1] > 0.8) {
            for (let j = 0; j < 3; j++) zen[j] += pr[o + j];
            zn++;
          }
        }
    const conv = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25];
    for (let k = 0; k < 9; k++) for (let j = 0; j < 3; j++) sh[k * 4 + j] *= ((4 * Math.PI) / wsum) * conv[k];
    Object.assign(got, {
      horizon: mul3(hz, 1 / Math.max(hn, 1)),
      zenith: mul3(zen, 1 / Math.max(zn, 1)),
      band: mul3(band, 1 / Math.max(bn, 1)),
    });
  })();
  probed.catch(() => {});
  const B = ubo(r, 3, 'flSkyBG');
  const bl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, buffer: {} },
      { binding: 1, visibility: 2, texture: {} },
      { binding: 2, visibility: 2, sampler: {} },
    ],
  });
  const mod = shader(dev, COMMON_WGSL + DOME + BG, 'flSkyBG');
  const pipe = dev.createRenderPipeline({
    label: 'flSkyBG',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, bl] }),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: {
      module: mod,
      entryPoint: 'fs',
      targets: [{ format: HDR_FORMAT }, { format: VEL_FORMAT }, { format: NORMAL_FORMAT }],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater-equal' },
  });
  const bg = dev.createBindGroup({
    layout: bl,
    entries: [{ buffer: B.buf }, domeV, dsmp].map((resource, binding) => ({ binding, resource })),
  });
  ctx.world.sky = {
    sunIrradianceTOA: E0,
    sunTransmittance: Tg,
    params: P,
    skyIrradianceUp: rig.skyUp,
    luts,
    cloudSunIrradiance: cloudSun(P.cirKm),
  };
  return {
    name: 'sky',
    order: 1000,
    shUp: sh,
    probed,
    get horizon() {
      return got.horizon;
    },
    get zenith() {
      return got.zenith;
    },
    get band() {
      return got.band;
    },
    rig,
    E0,
    set(tint, disk = P.disk, glow = P.glow, warm = 0, tall = 1, lvl = 1, cloud = 0.6, chroma = 1) {
      B.d.set([...tint, disk, DW, glow, warm, tall, lvl, cloud, chroma, 0]);
      B.put();
    },
    drawSky(pass) {
      pass.setPipeline(pipe);
      pass.setBindGroup(1, bg);
      pass.draw(3);
    },
  };
}
