import { shader, uniformBuffer } from '../../engine/gpu.js';

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function toHalf(arr) {
  if (typeof Float16Array !== 'undefined') return new Uint16Array(new Float16Array(arr).buffer);
  const out = new Uint16Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    f32[0] = arr[i];
    const x = u32[0],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112;
    out[i] = e <= 0 ? s : e >= 31 ? s | 0x7bff : s | (e << 10) | ((x & 0x7fffff) >>> 13);
  }
  return out;
}
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const hue = (c) => {
  const l = Math.max(lum(c), 1e-6);
  return [c[0] / l, c[1] / l, c[2] / l];
};
export const mix3 = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
export const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const sat3 = (a, s) => {
  const l = lum(a);
  return [0, 1, 2].map((i) => Math.max(0, l + (a[i] - l) * s));
};
export const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function kernel(r, label, code, spec, { frame = true, fmt = 'rgba16float', entry = 'main' } = {}) {
  const dev = r.device,
    V = GPUShaderStage.COMPUTE;
  const entries = [...spec].map((k, binding) => ({
    binding,
    visibility: V,
    ...{
      u: { buffer: {} },
      t: { texture: {} },
      T: { texture: { viewDimension: '3d' } },
      U: { texture: { sampleType: 'unfilterable-float' } },
      s: { sampler: {} },
      d: { texture: { sampleType: 'depth' } },
      w: { storageTexture: { format: fmt } },
      W: { storageTexture: { format: fmt, viewDimension: '3d' } },
      b: { buffer: { type: 'storage' } },
      r: { buffer: { type: 'read-only-storage' } },
    }[k],
  }));
  const lay = dev.createBindGroupLayout({ entries });
  const pipe = dev.createComputePipeline({
    label,
    layout: dev.createPipelineLayout({ bindGroupLayouts: frame ? [r.frameLayout, lay] : [lay] }),
    compute: { module: shader(dev, code, label), entryPoint: entry },
  });
  return {
    pipe,
    lay,
    bind: (res) =>
      dev.createBindGroup({
        layout: lay,
        entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
      }),
    run(cp, bg, x, y = 1, z = 1) {
      cp.setPipeline(pipe);
      if (frame) cp.setBindGroup(0, r.frameBG);
      cp.setBindGroup(frame ? 1 : 0, bg);
      cp.dispatchWorkgroups(x, y, z);
    },
  };
}
export const ubo = (r, n, label) => ({
  buf: uniformBuffer(r.device, n * 16, label),
  d: new Float32Array(n * 4),
  put() {
    r.device.queue.writeBuffer(this.buf, 0, this.d);
  },
});

export function shBasis([x, y, z]) {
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
  const Y = shBasis(n),
    o = [0, 0, 0];
  for (let k = 0; k < 9; k++) for (let j = 0; j < 3; j++) o[j] += sh[k * 4 + j] * Y[k];
  return o.map((v) => Math.max(v, 0));
}
