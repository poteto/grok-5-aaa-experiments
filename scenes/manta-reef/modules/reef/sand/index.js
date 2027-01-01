import { buildField, buildOuter } from './field.js';
import { buildClipmapGrids, placeLevels, CLIP_LEVELS } from './floor.js';
import { FLOOR_VS, FLOOR_FS } from './floorShader.js';
import { SAND_WGSL_TEX, SAND_WGSL_FLOOR } from './material.js';
import { frustumPlanes } from '../lib/instancer.js';
import { createRubble, buildRubbleGeometry, rubblePipelines } from './rubble.js';
import { rippleHeight, moundHeight } from './ripples.js';
import { cameraSamples } from './view.js';
import { buildFloorBounds } from './floorBounds.js';
import { laneMargin } from './margin.js';
import { sandFloorWGSL, sandMaterialTextures, sandMaterialLayout } from '../material/sand/index.js';

export { SAND_WGSL, SAND_WGSL_TEX } from './material.js';

let texCache = null;

export async function createSandTextures(ctx) {
  return sandTextures(ctx);
}
function sandTextures(ctx) {
  if (texCache && texCache.device === ctx.engine.device) return texCache;
  return (texCache = sandMaterialTextures(ctx));
}

function makeTex(device, w, h, format, data, label) {
  const t = device.createTexture({
    label,
    size: [w, h],
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const bpp = format === 'rgba32float' ? 16 : 4;
  device.queue.writeTexture({ texture: t }, data, { bytesPerRow: w * bpp }, [w, h]);
  return t;
}

const pipeCache = new WeakMap();
function floorPipeline(ctx) {
  const { engine } = ctx,
    device = engine.device;
  let p = pipeCache.get(device);
  if (p) return p;
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    label: 'sandField',
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VF, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: VF, texture: { sampleType: 'float' } },
      { binding: 3, visibility: VF, texture: { sampleType: 'float' } },
      { binding: 4, visibility: VF, texture: { sampleType: 'unfilterable-float' } },
      { binding: 5, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  });
  const pipe = engine.createPipeline({
    label: 'sandFloor',
    wgsl: sandFloorWGSL(FLOOR_VS),
    bindGroupLayouts: [sandTextures(ctx).bindGroupLayout, bgl],
    buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
  });
  pipeCache.set(device, (p = { bgl, pipe }));
  return p;
}

export function preloadSand(ctx) {
  const stex = sandTextures(ctx);
  return new Promise((r) => setTimeout(r, 0)).then(() => ({
    stex,
    geom: buildRubbleGeometry(),
    grids: buildClipmapGrids(),
    cams: cameraSamples(ctx.layout),
  }));
}

export function prepareSand(ctx) {
  floorPipeline(ctx);
  rubblePipelines(ctx.engine);
}

export async function createSand(ctx, terrain, pre) {
  const t0 = performance.now();
  const { engine } = ctx;
  const device = engine.device;
  if (!pre || !pre.stex || pre.stex.device !== device)
    pre = { stex: sandTextures(ctx), geom: buildRubbleGeometry(), grids: buildClipmapGrids() };
  const { stex, grids } = pre;
  const { bgl: fieldBGL, pipe } = floorPipeline(ctx);
  const F = buildField(ctx, terrain, { cams: pre.cams, seed: (engine.rng('sand-field').next() * 4294967296) >>> 0 });
  const N = F.nx * F.nz;
  const tField = performance.now();
  const OC = 4,
    ON = 300;
  const { outer, oMinX, oMinZ } = buildOuter(F, ctx.layout, OC, ON);
  const outerAt = (x, z, c) => {
    const fx = Math.min(ON - 1.001, Math.max(0, (x - oMinX) / OC)),
      fz = Math.min(ON - 1.001, Math.max(0, (z - oMinZ) / OC));
    const i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j,
      k = (j * ON + i) * 4 + c;
    return (
      (outer[k] * (1 - u) + outer[k + 4] * u) * (1 - v) + (outer[k + ON * 4] * (1 - u) + outer[k + ON * 4 + 4] * u) * v
    );
  };
  const S = F.sample;
  const renderedHeight = (x, z) => {
    const e = Math.min(x - F.minX, z - F.minZ, F.maxX - x, F.maxZ - z);
    let h,
      rm,
      bend = 0,
      rl = 0;
    if (e >= 4) {
      h = S(F.height, x, z);
      rm = S(F.ripple, x, z);
      if (rm >= 0.01) bend = S(F.bend, x, z);
      rl = S(F.relief, x, z);
    } else {
      const t = Math.max(0, e / 4),
        w = t * t * (3 - 2 * t);
      h = outerAt(x, z, 0);
      rm = outerAt(x, z, 1);
      if (w > 0) {
        h += (S(F.height, x, z) - h) * w;
        rm += (S(F.ripple, x, z) - rm) * w;
        bend = S(F.bend, x, z) * w;
        rl = S(F.relief, x, z) * w;
      }
    }
    if (rm >= 0.01) h += rippleHeight(x, z, bend, Math.min(rm, 1.6));
    if (rl > 0.01) h += moundHeight(x, z) * Math.min(rl, 1.5);
    return h;
  };
  F.surfaceAt = renderedHeight;
  const tOuter = performance.now();
  laneMargin(F);
  const rubble = createRubble(ctx, terrain, F, pre.geom);
  const tRub = performance.now();
  const geo = new Float32Array(N * 4),
    ma = new Uint8Array(N * 4),
    mb = new Uint8Array(N * 4);
  const {
    height: gH,
    ripple: gR,
    bend: gB,
    relief: gL,
    ao: gA,
    contact: gC,
    dark: gD,
    hash: gS,
    cyano: gY,
    bio: gO,
    shelter: gE,
    rubbleVis: gV,
    rubbleFill: gF,
  } = F;
  for (let k = 0, o = 0; k < N; k++, o += 4) {
    geo[o] = gH[k];
    geo[o + 1] = gR[k];
    geo[o + 2] = gB[k];
    geo[o + 3] = F.swept && F.swept[k] > 0.02 ? -F.swept[k] : gL[k];
    ma[o] = gA[k] * (1 - 0.3 * gC[k]) * 255;
    ma[o + 1] = gD[k] * 255;
    ma[o + 2] = gS[k] * 255;
    ma[o + 3] = gY[k] * 255;
    mb[o] = gO[k] * 255;
    mb[o + 1] = gE[k] * 255;
    mb[o + 2] = gV[k] * 255;
    mb[o + 3] = gF[k] * 255;
  }
  const trueDist = F.dist;
  if (F.swept) F.dist = Float32Array.from(trueDist, (d, k) => d + 2.5 * F.swept[k]);
  sandMaterialLayout(F, rubble, ma, mb);
  F.dist = trueDist;
  const tGeo = makeTex(device, F.nx, F.nz, 'rgba32float', geo, 'sandGeo');
  const tMa = makeTex(device, F.nx, F.nz, 'rgba8unorm', ma, 'sandMatA');
  const tMb = makeTex(device, F.nx, F.nz, 'rgba8unorm', mb, 'sandMatB');
  const tMc = makeTex(device, F.nx, F.nz, 'rgba8unorm', F.margin.map, 'sandMargin');
  const tOut = makeTex(device, ON, ON, 'rgba32float', outer, 'sandOuter');
  const fu = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(
    fu,
    0,
    new Float32Array([F.minX, F.minZ, F.cell, 0, F.nx, F.nz, oMinX, oMinZ, OC, ON, ON, 0]),
  );
  const lvU = device.createBuffer({ size: 16 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const fieldBG = device.createBindGroup({
    layout: fieldBGL,
    entries: [
      { binding: 0, resource: { buffer: fu } },
      { binding: 1, resource: tGeo.createView() },
      { binding: 2, resource: tMa.createView() },
      { binding: 3, resource: tMb.createView() },
      { binding: 4, resource: tOut.createView() },
      { binding: 5, resource: { buffer: lvU } },
      { binding: 6, resource: tMc.createView() },
    ],
  });
  const vb = device.createBuffer({
    size: grids.verts.byteLength,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(vb, 0, grids.verts);
  const ib = device.createBuffer({
    size: grids.indices.byteLength,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(ib, 0, grids.indices);
  const planes = new Float32Array(24);
  const levels = [];
  const lvData = new Float32Array(64);
  const stats = {
    ms: 0,
    fieldMs: Math.round(tField - t0),
    outerMs: Math.round(tOuter - tField),
    rubbleMs: Math.round(tRub - tOuter),
    rockQueries: F.calls,
    floorTris: 0,
    ...rubble.stats,
  };
  const vis = [];
  const bounds = buildFloorBounds(F, outer, oMinX, oMinZ, OC, ON);
  const boxVisible = (x0, x1, z0, z1, yLo, yHi) => {
    for (let p = 0; p < 6; p++) {
      const a = planes[p * 4],
        b = planes[p * 4 + 1],
        c = planes[p * 4 + 2],
        d = planes[p * 4 + 3];
      if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? yHi : yLo) + c * (c > 0 ? z1 : z0) + d < 0) return false;
    }
    return true;
  };
  const api = {
    stats,
    field: F,
    rubble,
    heightAt: renderedHeight,
    update(enc, state) {
      frustumPlanes(engine.viewProj, planes);
      const cam = state.camera.position;
      placeLevels(cam[0], cam[2], levels);
      let tris = 0;
      vis.length = 0;
      for (let l = 0; l < CLIP_LEVELS; l++) {
        const L = levels[l];
        lvData[l * 4] = L.ox;
        lvData[l * 4 + 1] = L.oz;
        lvData[l * 4 + 2] = L.s;
        lvData[l * 4 + 3] = l;
        for (const t of grids.ranges[L.hole]) {
          const x0 = L.ox + t.i0 * L.s,
            x1 = L.ox + t.i1 * L.s,
            z0 = L.oz + t.j0 * L.s,
            z1 = L.oz + t.j1 * L.s;
          const b = bounds(x0, x1, z0, z1, L.s * 2);
          if (!boxVisible(x0, x1, z0, z1, b[0] - 0.35, b[1] + 0.35)) continue;
          vis.push(l, t.first, t.count);
          tris += t.count / 3;
        }
      }
      device.queue.writeBuffer(lvU, 0, lvData);
      stats.floorTris = tris;
      rubble.update(state, planes);
      stats.rubbleDrawn = rubble.stats.drawn;
      stats.rubbleTris = rubble.stats.tris;
      stats.shadowTris = rubble.stats.shadowTris;
    },
    drawOpaque(pass) {
      const off = globalThis.__sandOff || '';
      if (!off.includes('rubble')) rubble.drawOpaque(pass);
      if (off.includes('floor')) return;
      pass.setPipeline(pipe);
      pass.setBindGroup(2, stex.bindGroup);
      pass.setBindGroup(3, fieldBG);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (let q = 0; q < vis.length; q += 3) pass.drawIndexed(vis[q + 2], 1, vis[q + 1], 0, vis[q]);
    },
    drawShadow(pass, c) {
      if (!(globalThis.__sandOff || '').includes('rshadow')) rubble.drawShadow(pass, c);
    },
  };
  stats.ms = Math.round(performance.now() - t0);
  return api;
}
