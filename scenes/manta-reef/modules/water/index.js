import { seaZ } from '../reef/monument/sea.js';
import { VISTA, vistaLook } from '../reef/monument/vista.js';

import { WaveSystem, DEFAULT_SEA } from './waves.js';
import { Caustics } from './caustics.js';
import { createComposite } from './composite.js';
import { lightingWGSL } from './lighting.js';
import { createSurge } from './surge.js';
import { mixWater, deriveCoefficients, rgbToBands, fresnel, IOR, bandWhiteBalance, cameraMatrix } from './optics.js';
import { createMedium, MEDIUM_GRID } from './medium.js';
import { skyIrradiance } from './sky.js';
import { WU, TAB_N, TAB_STEP, WATER_UNIFORM_SIZE } from './common.js';
import { installGrade } from './grade.js';
import { createColor } from './color.js';
import { createFieldLighting, wrapLighting, FIELD_LAYOUT, beamGrid, withBeams } from '../gi/field.js';
import { prefetchCache } from '../gi/cache.js';
import { FRAME_WGSL, NOISE_WGSL, SHADOW_WGSL } from '../../engine/shaders.js';

export const WATER_SETTINGS = {
  color: {},
  waterMix: 0.35,
  skyScale: 0.5,
  ambientScale: 0.62,
  sandAlbedo: 0.42,
  causticStrength: 1.0,
  caustics: { res: 512, cells: 256 },
  causticContrast: 0.95,
  causticBlend: 1.2,
  causticSoften: 0.5,
  causticDeep: 0.68,
  causticWall: [0.05, 0.75],
  midShoulder: [0.45, 0.8],
  causticFar: [1.4, 0.85],
  sunGain: 2.0,
  downGain: 0.9,
  upGain: 1.0,
  clear: [0.48, 34, 0.0, 1.0],
  midLight: [4, 14, 0.1, 0.0],
  bodyShadow: [0.85, 0.8, 0.4, 0.85],
  veilGain: 1.0,
  occlusion: {
    radius: 0.8,
    strength: 3.0,
    fade: [20, 34],
    cast: 0.12,
    lit: 1.05,
    formR: 0.15,
    form: 1.9,
    sep: 0.55,
    formTo: 90,
    formUp: 0.9,
    formBias: 0.03,
  },
  causticBody: [0.3, 2.2],
  nearColor: [0.88, 1.5, 15],
  nearTint: [1.04, 1.0, 0.94, 0.85],
  nearMedium: [0.8, 0.2, 1.5, 0.5],
  veilFade: [-0.12, 0.55, 0.5, 0.55],
  surfaceSlopes: [1.1, 0.7, 0.3, 0.1],
  surfaceLobe: [0.6, 0.035, 1.5, 0.4],
  surfaceSoft: 0.04,
  snellWindow: [0.8, 0.5, 0.9],
  snellWindow2: [1.5, 0.8, 0.4],
  surfaceCross: [0.8, 0.6, 0, 0],
  sunLobe: 0.004,
  veilForward: 0.3,
  shaftGain: 3.0,
  shaftContrast: 1.1,
  wallFade: 1.0,
  veilCap: 0.6,
  clouds: 0.5,
  windowSky: 1.4,
  skyScatterUp: 0.5,
  wb: { strength: 0.85, cap: [8, 3, 2, 1], tint: [1, 1, 1, 1], refDepth: 11, follow: 0.7, minDepth: 4, maxDepth: 14 },
  redFill: 0.0,
  redFillBlue: 0.55,
  redFloor: 0.45,
  redFloorFar: 0.73,
  redFloorGuard: [1.0, 0.25, 16, 32],
  veilTrim: [
    [1.0, 0.1, 0.14],
    [0.0, 1.0, 0.4],
    [0.0, 0.05, 0.8],
  ],
  farTrim: [10, 35, 0.8],
  wideAmbient: 0.25,
  ambientWrap: 0.15,
  meter: { key: 0.2, min: 0.25, max: 6, highlight: 5, adapt: 0.7, ref: 0.135 },
  viewExposure: [0.3, 0.3, -0.29],
  tone: [1.2, 1.15, 0.2, 3],
  grade: [
    [1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, 0.0, 1.0],
  ],
  post: {
    exposure: 1.0,
    bloom: 0.05,
    vignette: 0.3,
    saturation: 1.05,
    whiteBalance: [1.0, 1.0, 1.0],
    contrast: 0.12,
    lift: [0.0, 0.0, 0.0],
    grain: 0.0,
  },
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const smooth = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
function gamutClip(c) {
  const m = Math.min(...c);
  if (m >= 0) return c;
  const l = Math.max(lum(c), 0),
    t = l / Math.max(l - m, 1e-6);
  return c.map((v) => Math.max(l + (v - l) * t, 0));
}

function pinv(M) {
  const A = M.map((r) => M.map((s) => r.reduce((a, v, i) => a + v * s[i], 0)));
  const [[a, b, c], [d, e, f], [g, h, i]] = A;
  const K = [
    [e * i - f * h, c * h - b * i, b * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b * g - a * h, a * e - b * d],
  ];
  const det = a * K[0][0] + b * K[1][0] + c * K[2][0];
  return [0, 1, 2, 3].map((k) =>
    [0, 1, 2].map((j) => (M[0][k] * K[0][j] + M[1][k] * K[1][j] + M[2][k] * K[2][j]) / det),
  );
}

function buildBottomTexture(device, layout) {
  const N = 256,
    size = 160,
    x0 = -size / 2,
    z0 = -size / 2 - 10;
  const data = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = x0 + ((i + 0.5) / N) * size,
        z = z0 + ((j + 0.5) / N) * size;
      const h = layout.macroHeight(x, z);
      const sand = Math.min(1, Math.max(0, (-h - 12.5) / 1.5));
      const alb = 0.16 + (WATER_SETTINGS.sandAlbedo - 0.16) * sand;
      const q = (j * N + i) * 4;
      data[q] = h;
      data[q + 1] = alb;
      data[q + 3] = 1;
    }
  const tex = device.createTexture({
    size: [N, N],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const f16 = new Uint16Array(N * N * 4);
  for (let i = 0; i < data.length; i++) f16[i] = toHalf(data[i]);
  device.queue.writeTexture({ texture: tex }, f16, { bytesPerRow: N * 8 }, [N, N]);
  return { tex, view: tex.createView(), x0, z0, size };
}
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | (m >>> 13);
}

export default async function create(ctx) {
  const { engine, device, layout, shared } = ctx;
  prefetchCache();
  const S = { ...WATER_SETTINGS, ...(ctx.options?.water || {}) };
  S.vista = { ...VISTA, ...(S.vista || {}) };
  let more = [];
  const duration = layout.DURATION;
  const sharedPrefix = FRAME_WGSL + NOISE_WGSL + SHADOW_WGSL;
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  const lightBGL = device.createBindGroupLayout({
    label: 'water.light',
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VF, texture: { sampleType: 'float' } },
      { binding: 2, visibility: VF, texture: { sampleType: 'float' } },
      { binding: 3, visibility: VF, sampler: { type: 'filtering' } },
      { binding: 4, visibility: VF, sampler: { type: 'filtering' } },
      { binding: 5, visibility: VF, texture: { sampleType: 'float' } },
      { binding: 6, visibility: VF, texture: { sampleType: 'float' } },
      ...FIELD_LAYOUT(),
    ],
  });
  const lw = wrapLighting(lightingWGSL());
  const linClamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const bodyShadow = device.createTexture({
    size: [1, 1],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  let body = null;
  const comp = createComposite(
    engine,
    lightBGL,
    { prefix: sharedPrefix, light: withBeams(lw, MEDIUM_GRID) },
    bodyShadow.createView(),
  );
  const water = mixWater(S.waterMix);
  const co = deriveCoefficients(water);
  const sunAir = engine.sun.dirAir.slice();
  const sunW = engine.sunDirWater();
  const cosA = sunAir[1];
  const F = fresnel(cosA, 1, IOR);
  const sunIrr = engine.sun.color.map((c) => c * engine.sun.intensity);
  const sunPerpW = sunIrr.map((c) => (c * (1 - F) * cosA) / sunW[1]);
  const sunE = rgbToBands(sunPerpW);
  const skyE_rgb = skyIrradiance(sunAir).map((v, i) => v * engine.sun.intensity * S.skyScale * 0.94);
  const skyE = rgbToBands(skyE_rgb);
  const waves = new WaveSystem(
    engine,
    { ...structuredClone(DEFAULT_SEA), ...(S.sea || {}), ...(globalThis.__seaOpts || {}) },
    duration,
    engine.seed * 7 + 3,
  );
  const surge = createSurge(duration, {}, (x, z) => layout.macroHeight(x, z));
  const swellData = new Float32Array(40);
  surge.comps.forEach((c, j) => {
    swellData.set([c.k * c.dir[0], c.k * c.dir[1], c.omega, c.a], j * 8);
    swellData.set([c.phase, c.dir[0], c.dir[1], c.k], j * 8 + 4);
  });
  const bottom = buildBottomTexture(device, layout);
  const waterUB = device.createBuffer({
    size: WATER_UNIFORM_SIZE,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: 'water.u',
  });
  const medium = createMedium(engine, waterUB, linClamp, bottom.view, FRAME_WGSL, beamGrid(MEDIUM_GRID));
  const caus = new Caustics(engine, waves, {
    ...(S.shafts ? { shaft: S.shafts } : {}),
    ...(S.caustics || {}),
    ...(globalThis.__causOpts || {}),
  });
  const shafts = caus.shafts;
  const W = new Float32Array(WATER_UNIFORM_SIZE / 4);
  const put = (slot, arr) => W.set(arr, slot * 4);
  put(WU.a, water.a);
  put(WU.b, water.b);
  put(WU.bb, water.bb);
  put(WU.Kd, water.Kd);
  put(WU.betaD, water.betaD);
  put(WU.cEff, co.cEff);
  put(WU.msW, co.msWeight);
  put(WU.Rinf, co.R);
  put(WU.sunE, sunE);
  put(WU.skyE, skyE);
  const ud = [sunW[0], sunW[1] + 2, sunW[2]],
    un = Math.hypot(...ud);
  let tabKey = '';
  function fillTables(C) {
    const g = (slot) => Array.from(W.subarray(slot * 4, slot * 4 + 4));
    const sun = g(WU.sunE),
      sky = g(WU.skyE),
      mu = sunW[1];
    const zs = caus.opts.layers.map((l) => l.z);
    const key = [
      sun,
      S.sunGain,
      S.ambientWrap,
      S.causticStrength,
      S.causticContrast,
      S.causticBlend,
      S.causticSoften,
      S.causticDeep,
      zs,
      C[0],
    ].join();
    if (key === tabKey) return;
    tabKey = key;
    put(WU.tabP, [1 / TAB_STEP, TAB_N - 1.001]);
    put(WU.ambDir, [...ud.map((v) => v / un), 1 / (1 + S.ambientWrap)]);
    const rgb = (b) => gamutClip(C.map((r) => r[0] * b[0] + r[1] * b[1] + r[2] * b[2] + r[3] * b[3]));
    const m0 = (zs[0] + zs[1]) / 2,
      h = S.causticBlend;
    for (let i = 0; i < TAB_N; i++) {
      const z = i * TAB_STEP;
      const Ep = sun.map((e, k) => e * Math.exp(-beamK[k] * z));
      put(
        WU.tab + i,
        rgb(Ep).map((v) => v * S.sunGain),
      );
      const a = smooth(m0 - h, m0 + h, z),
        w = [1 - a, a];
      const gain =
        (S.causticContrast *
          S.causticStrength *
          (1 + (S.causticDeep - 1) * smooth(zs[0], zs[1] + 3, z)) *
          smooth(0.5, 3, z)) /
        Math.hypot(...w);
      put(WU.ctab + i, [...w.map((v) => v * gain), 1, S.causticSoften * smooth(zs[0], zs[1] + 4, z)]);
    }
    put(
      WU.refl,
      sun.map((e, k) => co.msWeight[k] * water.bb[k] * (e * mu + sky[k]) + water.b[k] * (0.0012 * e + 0.004 * sky[k])),
    );
  }
  const beamK = co.cEff.map((c) => c / sunW[1]);
  function updateWhiteBalance() {
    const wb = S.wb;
    const camDepth = Math.min(Math.max(seaZ(engine.camera.position[1]), wb.minDepth), wb.maxDepth);
    const d = wb.refDepth + (camDepth - wb.refDepth) * wb.follow;
    const g = bandWhiteBalance(beamK, d, wb);
    put(WU.wb, g);
    put(
      WU.sunE,
      sunE.map((e, i) => e * g[i]),
    );
    put(
      WU.skyE,
      skyE.map((e, i) => e * g[i]),
    );
    const C = cameraMatrix(S);
    for (let r = 0; r < 3; r++) put(WU.cam + r, C[r]);
    put(WU.camInv, [S.redFill, S.redFill * S.redFillBlue, S.redFloor, S.redFloorFar]);
    const T = S.veilTrim;
    const V = T.map((t) => [0, 1, 2, 3].map((c) => t[0] * C[0][c] + t[1] * C[1][c] + t[2] * C[2][c]));
    for (let r = 0; r < 3; r++) put(WU.veil + r, V[r]);
    pinv(V).forEach((row, k) => put(WU.veilInv + k, row));
    put(WU.look, [S.wallFade, S.shaftContrast, S.wideAmbient, S.ambientWrap]);
    put(WU.misc, [S.sunLobe, S.veilForward, W[WU.misc * 4 + 2], S.shaftGain]);
    put(WU.bottom2, [1, 1.2, S.ambientScale, S.causticStrength]);
    put(WU.shadowQ, [S.veilCap, S.clouds, S.windowSky, S.skyScatterUp]);
    put(WU.look2, [S.farTrim[0], S.farTrim[1], S.farTrim[2], S.causticContrast]);
    put(WU.look3, S.redFloorGuard);
    put(WU.light, [S.downGain, S.upGain, S.midShoulder[0], S.midShoulder[1]]);
    put(WU.light2, [...S.nearColor, S.veilGain]);
    const tl = lum(S.nearTint);
    put(WU.light3, [S.nearTint[0] / tl, S.nearTint[1] / tl, S.nearTint[2] / tl, S.nearTint[3]]);
    put(WU.surf, S.surfaceSlopes);
    put(WU.near2, S.nearMedium);
    put(WU.surf3, [S.surfaceCross[0], S.surfaceCross[1], S.bodyShadow[0], S.bodyShadow[1]]);
    put(WU.surf2, S.surfaceLobe);
    put(WU.veilF, S.veilFade);
    W.set(S.causticBody, WU.tabP * 4 + 2);
    put(WU.win, S.snellWindow);
    put(WU.win2, S.snellWindow2);
    put(WU.clear, S.clear);
    put(WU.mid, S.midLight);
    put(WU.look4, [S.causticWall[0], S.causticWall[1], S.surfaceSoft, 0]);
    put(WU.caus, [
      caus.tileL,
      Math.log2(((3.0 / (engine.height * engine.proj[5])) * caus.opts.res) / caus.tileL),
      S.causticFar[0],
      S.causticFar[1],
    ]);
    fillTables(C);
  }
  put(WU.sunDirW, [...sunW, sunW[1]]);
  put(WU.sunDirA, [...sunAir, IOR]);
  put(WU.bottom, [S.sandAlbedo, bottom.x0, bottom.z0, 1 / bottom.size]);
  put(WU.bottom2, [1, 1.2, S.ambientScale, S.causticStrength]);
  put(WU.caus2, [4, shafts.L, 1, 0]);
  put(WU.sliceZ, [2.0, 6.5, 10.0, 15.0]);
  put(
    WU.casc,
    waves.cascades.map((c) => c.L),
  );
  W.set(swellData, WU.swell * 4);
  put(WU.surge, [surge.P.refDepth, surge.P.skew, surge.P.current.speed, surge.P.surfaceScale]);
  put(WU.surge2, [surge.curDir[0], surge.curDir[1], surge.P.current.z0, surge.P.heading]);
  put(WU.misc, [S.sunLobe, S.veilForward, 0, S.shaftGain]);
  put(WU.shadowQ, [S.veilCap, S.clouds, S.windowSky, S.skyScatterUp]);
  put(WU.sky, [engine.sun.intensity * S.skyScale, ...sunIrr]);
  const wp = engine.waterParams;
  wp.set(water.betaD.slice(1, 4).length ? [water.betaD[1], water.betaD[2], water.betaD[3]] : [0, 0, 0], 0);
  const lit = await createFieldLighting(ctx, {
    S,
    water,
    waterUB,
    shafts,
    repeat: caus.sampRepeat,
    clamp: linClamp,
    medium,
    shaftGain: WATER_SETTINGS.shaftGain,
  });
  put(WU.vol, medium.params);
  const lightBG = device.createBindGroup({
    layout: lightBGL,
    entries: [
      ...lit.entries,
      { binding: 0, resource: { buffer: waterUB } },
      { binding: 1, resource: caus.view },
      { binding: 2, resource: lit.beams.view },
      { binding: 3, resource: caus.sampRepeat },
      { binding: 4, resource: caus.sampClamp },
      { binding: 5, resource: bottom.view },
      { binding: 6, resource: medium.view },
    ],
  });
  engine.setLighting({ wgsl: lw, bindGroupLayout: lightBGL, bindGroup: lightBG });
  const color = createColor({
    S,
    W,
    slot: WU.col,
    sunSlot: WU.sunE,
    skySlot: WU.skyE,
    veilSlot: WU.veil,
    veilInvSlot: WU.veilInv,
    camSlot: WU.cam,
    tab: WU.tab,
    tabStep: TAB_STEP,
    sunW,
    water,
    co,
    camDepth: () => seaZ(engine.camera.position[1]),
    viewDir: () => {
      const { position: p, target: q } = engine.camera;
      return [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    },
  });
  const grade = installGrade(engine, S.grade, S.meter, S.tone, color, S.post);
  const sunH = Math.hypot(sunW[0], sunW[2]) || 1;
  function viewExposure() {
    const { position: p, target: q } = engine.camera;
    const f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      n = Math.hypot(...f) || 1;
    const toward = (f[0] * sunW[0] + f[2] * sunW[2]) / (n * sunH);
    const [a, b, c] = S.viewExposure;
    return 2 ** Math.min(Math.max(a * toward + b * (f[1] / n) + c, -0.3), 0.2);
  }
  Object.assign(engine.post.settings, S.post, { whiteBalance: S.post.whiteBalance.slice(), lift: S.post.lift.slice() });
  let volDone = false;
  const hooked = Array.isArray(engine.afterShadowHooks);
  let last = null;
  const runVol = (enc) => lit.march(enc, last);
  const hookFn = (enc) => {
    volDone = true;
    runVol(enc);
  };
  if (hooked) engine.afterShadowHooks.push(hookFn);
  const mod = {
    name: 'water',
    look: [...color.look, ...lit.look, ...vistaLook(S.vista)],
    preUpdate(state) {
      const t = state.time;
      const ref = surge.velocity([0, -10, 0], t);
      engine.surge = [ref[0], ref[1], ref[2], (t / duration) % 1];
    },
    update(encoder, state) {
      volDone = false;
      updateWhiteBalance();
      color.update();
      grade.setMeter({ gain: viewExposure() });
      waves.update(encoder, state.time);
      caus.run(encoder, state.time);
      lit.step(encoder, (last = state));
      put(WU.caus2, [4, lit.beams.L, S.bodyShadow?.[3] ?? 0.85, state.time]);
      const manta = (engine.modules.some((m) => m.name === 'manta') && state.manta?.position) || null;
      body = (S.bodyShadow && engine.shadow.enabled && manta) || null;
      put(WU.body, manta ? [manta[0], manta[1], manta[2], 0] : [0, 1e4, 0, 0]);
      more = [];
      if (manta) {
        try {
          more = (shared.cut?.bodies?.(state.time) || [])
            .slice(1, 4)
            .map((b) => b?.pos)
            .filter((p) => p && Number.isFinite(p[0] + p[1] + p[2]));
        } catch {}
      }
      for (let k = 0; k < 3; k++) put(WU.more + k, more[k] ? [more[k][0], more[k][1], more[k][2], 1] : [0, 1e4, 0, 0]);
      W[WU.look4 * 4 + 3] = lit.tagged ? (lit.sharedBody ? 2 : 1) : 0;
      device.queue.writeBuffer(waterUB, 0, W);
      medium.run(encoder);
    },
    composite(encoder, io, state) {
      if (!volDone) runVol(encoder);
      const bg = comp.bindGroup(io.hdr.view, io.depthView, null, waves);
      const p = encoder.beginRenderPass({
        label: 'water.composite',
        colorAttachments: [{ view: io.hdr2.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(comp.pipe);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, lightBG);
      p.setBindGroup(2, bg);
      p.draw(3);
      p.end();
      io.swap();
    },
    dispose() {
      grade.dispose();
      bodyShadow.destroy();
      lit.destroy();
      if (hooked) {
        const i = engine.afterShadowHooks.indexOf(hookFn);
        if (i >= 0) engine.afterShadowHooks.splice(i, 1);
      }
    },
  };
  shared.water = {
    surgeVelocity: (p, t) => surge.velocity(p, t),
    surgeDisplacement: (p, t) => surge.displacement(p, t),
    surgeParams: surge.params,
    surfaceHeight: (x, z, t) => surge.surface(x, z, t)[0],
    sunDirWater: sunW,
    optics: { bands: ['R1', 'R2', 'G', 'B'], ...water, ...co },
    settings: S,
  };
  shared.water.colorRanges = color.ranges;
  engine.waterDebug = { color, shafts, waves, caus, field: lit, W, mod, surge, grade, settings: S };
  mod.shared = shared.water;
  return mod;
}
