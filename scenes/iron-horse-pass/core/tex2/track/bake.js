//
import { GEN, RESOLVE, genOf } from './gen.js';
import { AW, AH, SC, SLOT, BATCH, MIPS, S0, NTIE } from './layout.js';

export const TIE0 = Math.round(S0 / 0.56) - 2;

export function sceneData(ties, chunks = []) {
  const flip = new Map();
  for (const c of chunks)
    for (const [k, a] of c.inst)
      if (k.startsWith('tie')) for (let i = 0; i < a.length; i += 20) flip.set(a[i + 7], a[i + 17]);
  const d = new Float32Array(NTIE * 8);
  for (let i = 0; i < NTIE; i++) d.set([1e5, 0, 0, 1.3, 0.11, -9, 0.5, 0], i * 8);
  for (const t of ties) {
    const i = Math.round(t.s / 0.56) - TIE0;
    if (i < 0 || i >= NTIE) continue;
    const age = 0.45 * Math.min(1, Math.max(0, (t.v - 0.5) / 2)) + 0.55 * Math.min(1, Math.max(0, t.v - 5));
    d.set([t.s, t.l, t.yaw, t.hl, t.hw, t.top, Math.max(0.1, age), (t.v + 1) * (flip.get(t.s) ?? 1)], i * 8);
  }
  return d;
}

//
export const CAL = [1.0, 1.08, 0.8, 1.08, 1.1, 1.03, 1.2, 1.0, 0.25, 1.04];
export function baker(dev, data, ctlView) {
  const U = GPUTextureUsage,
    BU = GPUBufferUsage;
  const atlas = dev.createTexture({
    label: 't2k.atlas',
    size: [AW, AH, 2],
    format: 'rgba8unorm',
    mipLevelCount: MIPS,
    usage: U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC,
  });
  const view = atlas.createView({ dimension: '2d-array' });
  const mv = [0, 1, 2].map((m) => atlas.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 }));
  const mk = (arr, usage) => {
    const b = dev.createBuffer({ size: arr.byteLength, usage: usage | BU.COPY_DST, mappedAtCreation: true });
    new Float32Array(b.getMappedRange()).set(arr);
    b.unmap();
    return b;
  };
  const gu = mk(new Float32Array([0, 0, NTIE, 0, TIE0, CAL[0], CAL[1], 0, ...CAL.slice(2)]), BU.UNIFORM);
  const dat = mk(data, BU.STORAGE);
  const scr = dev.createBuffer({ label: 't2k.scratch', size: SC * SC * BATCH * 16, usage: BU.STORAGE });
  const smp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  const C = GPUShaderStage.COMPUTE;
  const E = [
    { binding: 0, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 1, visibility: C, buffer: { type: 'storage' } },
    { binding: 2, visibility: C, buffer: {} },
    { binding: 3, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 4, visibility: C, texture: { viewDimension: '2d-array' } },
    { binding: 5, visibility: C, sampler: {} },
  ];
  const L1 = dev.createBindGroupLayout({ entries: E }),
    L2 = dev.createBindGroupLayout({
      entries: [
        ...E,
        ...[6, 7, 8].map((binding) => ({
          binding,
          visibility: C,
          storageTexture: { format: 'rgba8unorm', viewDimension: '2d-array' },
        })),
      ],
    });
  const pipe = (code, l, label) => {
    const module = dev.createShaderModule({ code, label });
    return dev.createComputePipelineAsync({
      label,
      layout: dev.createPipelineLayout({ bindGroupLayouts: [l] }),
      compute: { module, entryPoint: 'main' },
    });
  };
  const B = { atlas, view, ok: false, err: null, bytes: AW * AH * 8 * 1.3125 + scr.size + data.byteLength, ms: 0 };
  const t0 = performance.now();
  B.ready = Promise.all([...GEN.map((c, i) => pipe(c, L1, 't2k.gen' + i)), pipe(RESOLVE, L2, 't2k.resolve')]).then(
    (p) => {
      B.p = p;
      B.ok = true;
      B.ms = performance.now() - t0;
    },
    (e) => {
      B.err = String(e?.message || e);
      console.warn('t2k:', B.err);
    },
  );
  const bufs = [];
  const group = (jb, two, p) =>
    dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: [{ buffer: jb }, { buffer: scr }, { buffer: gu }, { buffer: dat }, ctlView, smp, ...(two ? mv : [])].map(
        (resource, binding) => ({ binding, resource }),
      ),
    });
  //
  B.run = (jobs, enc) => {
    if (!B.ok || !jobs.length) return;
    const e = enc || dev.createCommandEncoder();
    let bi = 0;
    for (let ch = 0; ch < GEN.length; ch++) {
      const L = jobs.filter((j) => genOf(j) === ch);
      for (let i = 0; i < L.length; i += BATCH) {
        const part = L.slice(i, i + BATCH),
          a = new Float32Array(part.length * 12);
        part.forEach((j, k) => a.set([j.u, j.v, j.tx, j.ch, j.slot, 0, 0, 0, ...j.sun, 0], k * 12));
        let r = bufs[bi++];
        if (!r) {
          const jb = dev.createBuffer({ size: BATCH * 48, usage: BU.STORAGE | BU.COPY_DST });
          r = bufs[bi - 1] = { jb, g: [], g2: group(jb, true, B.p[GEN.length]) };
        }
        r.g1 = r.g[ch] ||= group(r.jb, false, B.p[ch]);
        dev.queue.writeBuffer(r.jb, 0, a);
        const p = e.beginComputePass({ label: 't2k' });
        p.setPipeline(B.p[ch]);
        p.setBindGroup(0, r.g1);
        p.dispatchWorkgroups(Math.ceil(SC / 8), Math.ceil(SC / 8), part.length);
        p.setPipeline(B.p[GEN.length]);
        p.setBindGroup(0, r.g2);
        p.dispatchWorkgroups(SLOT / 32, SLOT / 32, part.length);
        p.end();
      }
    }
    if (!enc) dev.queue.submit([e.finish()]);
  };
  B.dispose = () => {
    atlas.destroy();
    [gu, dat, scr, ...bufs.map((b) => b.jb)].forEach((b) => b.destroy());
  };
  return B;
}
