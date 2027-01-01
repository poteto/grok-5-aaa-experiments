import { storageBuffer, indexBuffer } from '../../engine/gpu.js';
import { rng } from '../../engine/math.js';
import { buildSkeleton } from './skeleton.js';
import { buildBody } from './body.js';
import { createDeformer } from './deform.js';
import { createDraw } from './render.js';
import { mergeSources, compliantCoat, tissueSource, weigh } from './correctives.js';

export async function create(ctx) {
  const t0 = performance.now(),
    dev = ctx.renderer.device,
    seed = ctx.seed || 1;
  const skel = buildSkeleton(),
    nb = skel.bones.length;
  globalThis.__foxForm = ctx.options?.fox?.form;
  const body = buildBody(skel, seed);
  const t1 = performance.now();
  const perf = ctx.world.physics.for('body').motion(ctx.world.motion);
  const t2 = performance.now();
  const cur = new Float32Array(nb * 16),
    prev = new Float32Array(nb * 16);
  const gpu = {
    rest: storageBuffer(dev, body.data, 'foxRest'),
    extra: storageBuffer(dev, body.extra, 'foxExtra'),
    buffer: storageBuffer(dev, body.data, 'foxSkin'),
    prevBuffer: storageBuffer(dev, body.data, 'foxSkinPrev'),
    boneBuffer: storageBuffer(dev, cur, 'foxBones'),
    prevBoneBuffer: storageBuffer(dev, prev, 'foxBonesPrev'),
    indexBuffer: indexBuffer(dev, body.indices, 'foxIndex'),
  };
  const tissue = tissueSource(body, skel, perf);
  body.corr = mergeSources(
    [
      tissue,
      weigh(compliantCoat(body, skel, perf), (t) => perf.matrices(t)),
      body.parts.legs.paws?.corrective?.(body, perf.contactEvents),
    ],
    body.vertexCount,
    tissue.dynamic,
  );
  const deform = createDeformer(ctx, body, skel, gpu),
    draw = createDraw(ctx, body, skel, gpu);
  ctx.world.fox = {
    motion: ctx.world.motion,
    ...(perf.prey !== undefined && { prey: perf.prey }),
    ...(perf.beats !== undefined && { beats: perf.beats }),
    boneCount: nb,
    coatDepth: body.pelt.depth,
    bones: skel.names,
    evaluate: (t) => perf.evaluate(t),
    contactEvents: perf.contactEvents,
    breathEvents: perf.breathEvents,
    impact: perf.impact,
    skin: {
      vertexCount: body.vertexCount,
      buffer: gpu.buffer,
      prevBuffer: gpu.prevBuffer,
      stride: 20,
      layout: {
        position: 0,
        furLength: 3,
        normal: 4,
        furDensity: 7,
        tangent: 8,
        comb: 8,
        clump: 11,
        furColor: 12,
        rootColor: 12,
        region: 15,
        tipColor: 16,
        stiffness: 19,
      },
      indexBuffer: gpu.indexBuffer,
      indexCount: body.indices.length,
      indexFormat: 'uint32',
    },
    rest: {
      vertexCount: body.vertexCount,
      data: body.data,
      coatDepth: body.pelt.depth,
      skinIndex: body.skinIndex,
      skinWeight: body.skinWeight,
      indices: body.indices,
    },
    boneBuffer: gpu.boneBuffer,
    prevBoneBuffer: gpu.prevBoneBuffer,
    boneMatrices: (t) => perf.matrices(t),
    joints: (t) => {
      const M = perf.matrices(t),
        o = [];
      skel.bones.forEach(({ head: [x, y, z], name }, b) => {
        if (/^(lid|eye|earTip)/.test(name)) return;
        for (let k = 0; k < 3; k++)
          o.push(M[b * 16 + k] * x + M[b * 16 + 4 + k] * y + M[b * 16 + 8 + k] * z + M[b * 16 + 12 + k]);
      });
      return o;
    },
    surfaceSamples: (n, s = 1) => sampleSurface(body, n, s),
  };
  return {
    name: 'fox',
    order: 10,
    features: Object.fromEntries(
      body.corr.names.map((nm, i) => [
        nm,
        (on) => {
          body.corr.gain[i] = on ? 1 : 0;
          if (nm === 'tissue') body.corr.dynGain = on ? 1 : 0;
        },
      ]),
    ),
    loadMs: performance.now() - t0,
    stats: {
      bodyMs: t1 - t0,
      animMs: ctx.world.motion.buildMs,
      vertices: body.vertexCount,
      triangles: body.indices.length / 3,
      fit: body.fit,
    },
    update(f) {
      const tp = f.time - (f.dt ?? 1 / 60);
      perf.matrices(f.time, cur);
      perf.matrices(tp, prev);
      dev.queue.writeBuffer(gpu.boneBuffer, 0, cur);
      dev.queue.writeBuffer(gpu.prevBoneBuffer, 0, prev);
      const ch = { ...perf.channels(f.time), t: f.time };
      deform.update(cur, prev, ch, { ...perf.channels(tp), t: tp });
      draw.update(cur, ch);
    },
    encodePre: (enc) => deform.encode(enc),
    drawShadow: (p) => draw.drawShadow(p),
    drawOpaque: (p) => draw.drawOpaque(p),
  };
}

function sampleSurface({ data: d, indices: I }, n, seed) {
  const cdf = new Float64Array(I.length / 3);
  let total = 0;
  for (let t = 0; t < cdf.length; t++) {
    const a = I[3 * t] * 20,
      b = I[3 * t + 1] * 20,
      c = I[3 * t + 2] * 20;
    const ux = d[b] - d[a],
      uy = d[b + 1] - d[a + 1],
      uz = d[b + 2] - d[a + 2],
      vx = d[c] - d[a],
      vy = d[c + 1] - d[a + 1],
      vz = d[c + 2] - d[a + 2];
    cdf[t] = total += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const R = rng(seed),
    out = [];
  for (let i = 0; i < n; i++) {
    const x = R() * total;
    let lo = 0,
      hi = cdf.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cdf[m] < x) lo = m + 1;
      else hi = m;
    }
    const s = Math.sqrt(R()),
      r = R(),
      bary = [1 - s, s * (1 - r), s * r];
    const get = (o) =>
      [0, 1, 2].map(
        (k) =>
          bary[0] * d[I[3 * lo] * 20 + o + k] +
          bary[1] * d[I[3 * lo + 1] * 20 + o + k] +
          bary[2] * d[I[3 * lo + 2] * 20 + o + k],
      );
    out.push({ p: get(0), n: get(4), tri: lo, bary });
  }
  return out;
}
