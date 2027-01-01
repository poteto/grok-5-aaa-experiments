import { storageBuffer, indexBuffer, shader } from '../../engine/gpu.js';
import { rng } from '../../engine/math.js';
import { buildSkeleton } from '../../modules/fox/skeleton.js';
import { take } from './aside.js';

const SKIN = (NB) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> bones: array<mat4x4f>;
@group(0) @binding(1) var<storage, read> rest: array<vec4f>;
@group(0) @binding(2) var<storage, read> wt: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> cur: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> prv: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let v = g.x; if (v >= arrayLength(&wt) / 2u) { return; }
  let o = v * 5u; let i = wt[2u * v]; let w = bitcast<vec4f>(wt[2u * v + 1u]);
  let p = rest[o]; let n = rest[o + 1u]; let c = rest[o + 2u];
  for (var s = 0u; s < 2u; s++) {
    let b = s * ${NB}u;
    let M = bones[b + i.x] * w.x + bones[b + i.y] * w.y + bones[b + i.z] * w.z + bones[b + i.w] * w.w;
    let R = mat3x3f(M[0].xyz, M[1].xyz, M[2].xyz);
    let P = vec4f(R * p.xyz + M[3].xyz, p.w); let N = vec4f(normalize(R * n.xyz + vec3f(1e-9)), n.w); let C = vec4f(normalize(R * c.xyz + vec3f(1e-9)), c.w);
    if (s == 0u) { cur[o] = P; cur[o + 1u] = N; cur[o + 2u] = C; } else { prv[o] = P; prv[o + 1u] = N; prv[o + 2u] = C; }
  }
}`;

export const bodyKey = (seed, form) => JSON.stringify([seed || 1, form || null]);

export async function createStandIn(ctx) {
  const t0 = performance.now(),
    dev = ctx.renderer.device,
    seed = ctx.seed || 1,
    form = ctx.options?.fox?.form;
  const skel = buildSkeleton(),
    nb = skel.bones.length;
  globalThis.__foxForm = form;
  let body = await take('body', bodyKey(seed, form));
  if (!body) {
    const b = (await import('../../modules/fox/body.js')).buildBody(skel, seed);
    body = { ...b, depth: b.pelt.depth };
  }
  const perf = ctx.world.physics.for('body').motion(ctx.world.motion);
  const n = body.vertexCount,
    bm = new Float32Array(nb * 32),
    cur = bm.subarray(0, nb * 16),
    prev = bm.subarray(nb * 16);
  const wb = new ArrayBuffer(n * 32),
    wu = new Uint32Array(wb),
    wf = new Float32Array(wb);
  for (let v = 0; v < n; v++)
    for (let j = 0; j < 4; j++) {
      wu[8 * v + j] = body.skinIndex[4 * v + j];
      wf[8 * v + 4 + j] = body.skinWeight[4 * v + j];
    }
  const bones = storageBuffer(dev, bm, 'perfBones');
  const gpu = {
    buffer: storageBuffer(dev, body.data, 'foxSkin'),
    prevBuffer: storageBuffer(dev, body.data, 'foxSkinPrev'),
    boneBuffer: storageBuffer(dev, cur, 'foxBones'),
    prevBoneBuffer: storageBuffer(dev, prev, 'foxBonesPrev'),
    indexBuffer: indexBuffer(dev, body.indices, 'foxIndex'),
  };
  const lay = dev.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4].map((binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: binding < 3 ? 'read-only-storage' : 'storage' },
    })),
  });
  const pipe = dev.createComputePipeline({
    label: 'perfStandIn',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
    compute: { module: shader(dev, SKIN(nb), 'perfStandIn'), entryPoint: 'main' },
  });
  const bg = dev.createBindGroup({
    layout: lay,
    entries: [
      bones,
      storageBuffer(dev, body.data, 'foxRest'),
      storageBuffer(dev, wu, 'perfW'),
      gpu.buffer,
      gpu.prevBuffer,
    ].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  ctx.world.fox = {
    motion: ctx.world.motion,
    ...(perf.prey !== undefined && { prey: perf.prey }),
    ...(perf.beats !== undefined && { beats: perf.beats }),
    boneCount: nb,
    coatDepth: body.depth,
    bones: skel.names,
    evaluate: (t) => perf.evaluate(t),
    contactEvents: perf.contactEvents,
    breathEvents: perf.breathEvents,
    impact: perf.impact,
    skin: {
      vertexCount: n,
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
      vertexCount: n,
      data: body.data,
      coatDepth: body.depth,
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
    surfaceSamples: (k, s = 1) => sampleSurface(body, k, s),
  };
  const api = {
    name: 'fox',
    order: 10,
    features: {},
    loadMs: performance.now() - t0,
    on: true,
    stats: { vertices: n, triangles: body.indices.length / 3, fit: body.fit },
    update(f) {
      perf.matrices(f.time, cur);
      perf.matrices(f.time - (f.dt ?? 1 / 60), prev);
      dev.queue.writeBuffer(gpu.boneBuffer, 0, cur);
      dev.queue.writeBuffer(gpu.prevBoneBuffer, 0, prev);
      if (api.on) dev.queue.writeBuffer(bones, 0, bm);
    },
    encodePre(enc) {
      if (!api.on) return;
      const c = enc.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, bg);
      c.dispatchWorkgroups(Math.ceil(n / 64));
      c.end();
    },
  };
  return api;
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

export function lazySkin(skin) {
  if (!skin || !Object.isExtensible(skin)) return () => false;
  let used = false;
  for (const k of ['buffer', 'prevBuffer', 'indexBuffer']) {
    let v = skin[k];
    Object.defineProperty(skin, k, {
      enumerable: true,
      configurable: true,
      get() {
        used = true;
        return v;
      },
      set(x) {
        used = true;
        v = x;
      },
    });
  }
  return () => !used;
}
