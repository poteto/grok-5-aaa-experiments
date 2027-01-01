import * as S from './vol-wgsl.js';
import { tex, shader, buffer } from '../gpu.js';
import { airField } from '../../world/air.js';
import { quickAir } from '../../fast/cpu/air.js';
import { airOn } from '../spd/load/air.js';
import { spdVol } from '../spd/post/vol.js';

function noise3(d) {
  const N = 64,
    a = new Uint8Array(N * N * N);
  let s = 7;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const acc = new Float32Array(N * N * N);
  for (const [C, amp] of [
    [4, 0.55],
    [8, 0.28],
    [16, 0.17],
  ]) {
    const lat = Float32Array.from({ length: C * C * C }, r),
      at = (x, y, z) => lat[((z % C) * C + (y % C)) * C + (x % C)];
    for (let z = 0, i = 0; z < N; z++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++, i++) {
          const fx = (x * C) / N,
            fy = (y * C) / N,
            fz = (z * C) / N,
            ix = fx | 0,
            iy = fy | 0,
            iz = fz | 0;
          let u = fx - ix,
            v = fy - iy,
            w = fz - iz;
          u *= u * (3 - 2 * u);
          v *= v * (3 - 2 * v);
          w *= w * (3 - 2 * w);
          const L = (p, q, t) => p + (q - p) * t;
          acc[i] +=
            amp *
            L(
              L(L(at(ix, iy, iz), at(ix + 1, iy, iz), u), L(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), u), v),
              L(
                L(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), u),
                L(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), u),
                v,
              ),
              w,
            );
        }
  }
  for (let i = 0; i < a.length; i++) a[i] = Math.max(0, Math.min(255, (acc[i] - 0.5) * 2.2 * 255 + 128));
  const t = tex(d, N, N, 'r8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
    depth: N,
    dimension: '3d',
  });
  d.queue.writeTexture({ texture: t }, a, { bytesPerRow: N, rowsPerImage: N }, [N, N, N]);
  return t;
}

const t3 = (d, dims, f, usage) => tex(d, dims[0], dims[1], f, usage, { depth: dims[2], dimension: '3d' });

function build(pc) {
  const r = pc.r,
    d = r.device,
    s = pc.set;
  const A = airOn ? quickAir(0.2) : airField(0.2);
  const fld = t3(d, A.dims, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
  d.queue.writeTexture({ texture: fld }, A.data, { bytesPerRow: A.dims[0] * 4, rowsPerImage: A.dims[1] }, A.dims);
  const U = new Float32Array([
    ...A.lo,
    0,
    ...A.hi,
    0,
    ...A.min,
    0,
    ...A.size.map((v) => 1 / v),
    0,
    s.mfloor,
    s.mgap,
    s.mopen,
    s.mstri,
    s.mamb,
    0,
    0,
    0,
  ]);
  const ub = buffer(d, U, GPUBufferUsage.UNIFORM);
  const ld = A.size.map((v) => Math.ceil(v / 0.5));
  const lit = t3(d, ld, 'rgba16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING);
  const bl = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {} },
      {
        binding: 1,
        visibility: GPUShaderStage.COMPUTE,
        storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
      },
    ],
  });
  const pipe = d.createComputePipeline({
    layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, bl] }),
    compute: { module: shader(d, S.BAKE, 'mistBake'), entryPoint: 'main' },
  });
  const enc = d.createCommandEncoder(),
    p = enc.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(0, r.frameBG);
  p.setBindGroup(
    1,
    d.createBindGroup({
      layout: bl,
      entries: [
        { binding: 0, resource: { buffer: ub } },
        { binding: 1, resource: lit.createView() },
      ],
    }),
  );
  p.dispatchWorkgroups(...ld.map((v) => Math.ceil(v / 4)));
  p.end();
  d.queue.submit([enc.finish()]);
  pc.mistG = { fld, lit, V: { buffer: ub } };
}

const plain = {
  settings: {
    air: 0.01,
    mist: 0.03,
    plume: 0.02,
    beam: 4.0,
    mfloor: 0.009,
    mgap: 1.8,
    mopen: 0.5,
    mstri: 1.0,
    mamb: 0.35,
    mres: 3,
  },
  init({ pc, r, mk, K, HDR }) {
    mk('vol', S.VOLUME(pc.density), HDR);
    mk('vacc', S.ACCUMV, HDR);
    mk('comb', S.COMBINE, HDR);
    pc.kV = K(0.12, 1.5, 1, 0);
    pc.nz = noise3(r.device);
  },
  resize({ pc, T, again, w, h, ow, oh, hw, hh }) {
    const q = pc.set.mres;
    const vw = q ? Math.ceil(w / q) : hw,
      vh = q ? Math.ceil(h / q) : hh;
    pc.v0 = T(vw, vh);
    pc.vh = [T(vw, vh), T(vw, vh)];
    pc.comb = again(pc.leOut, w, h);
  },
  run({ pc, r, E, a, b, skip }) {
    if (!pc.mistG) build(pc);
    if (!skip) {
      pc.pass(E(), 'vol', pc.v0, { cz: pc.cz, nz: pc.nz, ...pc.mistG });
      pc.pass(E(), 'vacc', pc.vh[a], { cur: pc.v0, hist: pc.vh[b], mv: r.mvTex, K: pc.kV });
    }
    pc.pass(E(), 'comb', pc.comb, { col: pc.lit, vol: pc.vh[a], cz: pc.cz, dep: r.depthMS });
  },
};
export const stage = spdVol(plain);
