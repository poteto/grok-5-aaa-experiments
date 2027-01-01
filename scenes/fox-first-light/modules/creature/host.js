import { DURATION } from '../../world/layout.js';
import { fillFox } from '../../engine/rig.js';
import { storageBuffer, indexBuffer, shader } from '../../engine/gpu.js';
import { startGeneration } from './loader.js';
import { REF } from './contact.js';
export { startGeneration };

const LAYOUT = {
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
};
const PROXY = (NB) => /* wgsl */ `
@group(0) @binding(0) var<storage, read> bones: array<mat4x4f>;
@group(0) @binding(1) var<storage, read> rest: array<vec4f>;
@group(0) @binding(2) var<storage, read> wt: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> cur: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> prv: array<vec4f>;
fn blend(b: u32, i: vec4u, w: vec4f) -> mat4x4f { return bones[b + i.x] * w.x + bones[b + i.y] * w.y + bones[b + i.z] * w.z + bones[b + i.w] * w.w; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let v = g.x; if (v >= arrayLength(&wt) / 2u) { return; }
  let o = v * 5u; let i = wt[2u * v]; let w = bitcast<vec4f>(wt[2u * v + 1u]);
  let p = rest[o]; let n = rest[o + 1u]; let c = rest[o + 2u];
  for (var s = 0u; s < 2u; s++) {
    let M = blend(s * ${NB}u, i, w); let R = mat3x3f(M[0].xyz, M[1].xyz, M[2].xyz);
    let P = vec4f(R * p.xyz + M[3].xyz, p.w); let N = vec4f(normalize(R * n.xyz + vec3f(1e-9)), n.w); let C = vec4f(normalize(R * c.xyz + vec3f(1e-9)), c.w);
    if (s == 0u) { cur[o] = P; cur[o + 1u] = N; cur[o + 2u] = C; } else { prv[o] = P; prv[o + 1u] = N; prv[o + 2u] = C; }
  }
}`;

export function prestart(ctx) {
  if (!['legacy', 'proxy'].includes(ctx.options.body)) startGeneration(ctx.options.gen);
  return null;
}

const motionOf = (world) => world.physics.for('body').motion(world.motion);

export function motionSource(world) {
  const M = motionOf(world),
    T = world.physics.for('motion').footing(world.terrain.foxGround || world.terrain);
  return {
    skel: M.skel.bones,
    matrices: (t) => M.matrices(t),
    evaluate: (t) => M.evaluate(t),
    channels: (t) => M.channels(t),
    duration: M.duration ?? DURATION,
    ground: (x, z) => T.height(x, z),
    contactEvents: M.contactEvents,
    targets: (t) => M.targets(t),
  };
}

export function mouthMark(mk) {
  if (mk.mouth) return [...mk.mouth];
  const f = mk.headFwd || [1, 0, 0],
    u = mk.headUp || [0, 1, 0];
  return mk.nose.map((v, k) => v - 0.018 * f[k] - 0.012 * u[k]);
}

export function publishBody(ctx, spec, perf, proxy) {
  const dev = ctx.renderer.device,
    W = ctx.world,
    B = spec.bones,
    NB = B.length,
    M = motionOf(W);
  W.physics.for('coat');
  const rest = proxy;
  const rig = B.map((b) => ({
    name: b.name,
    parent: b.parent,
    head: [...b.head],
    tail: [...b.tail],
    from: REF[b.name] || b.name,
  }));
  const boneMatrices = (t) => {
    const m = new Float32Array(16 * NB),
      o = perf.matrices(t, m);
    return o && o !== m ? Float32Array.from(o) : m;
  };
  const n = rest.vertexCount,
    wb = new ArrayBuffer(n * 32),
    wu = new Uint32Array(wb),
    wf = new Float32Array(wb);
  for (let v = 0; v < n; v++)
    for (let j = 0; j < 4; j++) {
      wu[8 * v + j] = rest.skinIndex[4 * v + j];
      wf[8 * v + 4 + j] = rest.skinWeight[4 * v + j];
    }
  const bm = new Float32Array(32 * NB),
    boneBuffer = storageBuffer(dev, bm, 'foxBones');
  const buffer = storageBuffer(dev, rest.data, 'foxSkin'),
    prevBuffer = storageBuffer(dev, rest.data, 'foxSkinPrev');
  const lay = dev.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4].map((binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: binding < 3 ? 'read-only-storage' : 'storage' },
    })),
  });
  const pipe = dev.createComputePipeline({
    label: 'foxProxy',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
    compute: { module: shader(dev, PROXY(NB), 'foxProxy'), entryPoint: 'main' },
  });
  const bg = dev.createBindGroup({
    layout: lay,
    entries: [
      boneBuffer,
      storageBuffer(dev, rest.data, 'foxRest'),
      storageBuffer(dev, wu, 'foxW'),
      buffer,
      prevBuffer,
    ].map((b, binding) => ({ binding, resource: { buffer: b } })),
  });
  const mk = spec.marks;
  W.fox = fillFox(M, {
    rig,
    boneMatrices,
    rest,
    marks: { head: mk.head, nose: mk.nose, mouth: mouthMark(mk) },
    skin: {
      vertexCount: n,
      buffer,
      prevBuffer,
      stride: 20,
      layout: LAYOUT,
      indexBuffer: indexBuffer(dev, rest.indices, 'foxIndex'),
      indexCount: rest.indices.length,
      indexFormat: 'uint32',
      proxy: true,
    },
  });
  const put = (t, off) => {
    const s = bm.subarray(off, off + 16 * NB),
      o = perf.matrices(t, s);
    if (o && o !== s) s.set(o.subarray(0, 16 * NB));
  };
  return {
    update(f) {
      put(f.time, 0);
      put(f.time - (f.dt ?? 1 / 60), 16 * NB);
      dev.queue.writeBuffer(boneBuffer, 0, bm);
    },
    encode(enc) {
      const c = enc.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, bg);
      c.dispatchWorkgroups(Math.ceil(n / 64));
      c.end();
    },
  };
}

export const AO_MASK = { foxSelf: 0.3, foxForm: 0, shadeFill: 1, shadeCool: 0, furOwnsForm: false };
export function configureHost(r, ao = {}) {
  if (r.stages.ao?.params) Object.assign(r.stages.ao.params, AO_MASK, ao);
}

export function derivedSnow(fox, D) {
  const ev = (fox.contactEvents || []).filter(
    (e) => (e.kind === 'nose' || e.kind === 'impact') && (e.depth ?? (e.kind === 'impact' ? 0.3 : 0)) > 0.1,
  );
  if (!ev.length) return null;
  const hz = 30,
    n = Math.ceil(D * hz) + 2,
    v = new Float32Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const t = i / hz,
      e = fox.evaluate(t);
    if (e.snowOnHead > 0) return null;
    if (ev.some((q) => t >= q.t0 && t < q.t1 + (q.kind === 'impact' ? 1 : 0))) s = Math.min(1, s + 4 / hz);
    else s = Math.max(s > 0 ? 0.1 : 0, s - (0.02 + 1.5 * (e.shake || 0)) / hz);
    v[i] = Math.min(s, 1);
  }
  return (t) => {
    const x = Math.min(Math.max(t * hz, 0), n - 2),
      i = Math.floor(x);
    return v[i] + (v[i + 1] - v[i]) * (x - i);
  };
}
