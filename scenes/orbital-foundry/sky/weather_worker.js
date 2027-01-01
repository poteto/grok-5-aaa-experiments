import { given } from '../lib/l1z.js';

import { loadWeather } from './sky.js';
globalThis.GPUTextureUsage ??= { COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8 };
globalThis.GPUBufferUsage ??= { COPY_DST: 8, UNIFORM: 64, STORAGE: 128 };
globalThis.GPUShaderStage ??= { COMPUTE: 4 };
self.onmessage = async ({ data: a }) => {
  if (a.l1) given('sky/assets/weather-events.bin', a.l1);
  try {
    const ops = [],
      moved = new Set();
    let dbg = null;
    globalThis.wxDebug = (d) => (dbg = d);
    const enc = (v) => {
      if (v === null || typeof v !== 'object') return v;
      if (v.wxRef !== undefined) return { ref: v.wxRef };
      if (ArrayBuffer.isView(v)) {
        moved.add(v.buffer);
        return v;
      }
      if (Array.isArray(v)) return v.map(enc);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]));
    };
    const rec =
      (to, name) =>
      (...args) => {
        const o = { wxRef: ops.length, destroy() {}, createView: (...x) => rec(o.wxRef, 'createView')(...x) };
        ops.push([to, name, enc(args)]);
        return o;
      };
    const dev = {
      queue: {
        writeTexture: rec('q', 'writeTexture'),
        writeBuffer: rec('q', 'writeBuffer'),
        onSubmittedWorkDone: async () => {},
      },
    };
    for (const n of ['createTexture', 'createBuffer', 'createSampler', 'createBindGroupLayout', 'createBindGroup'])
      dev[n] = rec(-1, n);
    const r = await loadWeather(dev, new URL(a.base), a.seed, a.region, a.opts);
    self.postMessage({ ops, layout: enc(r.bindLayout), group: enc(r.bindGroup), deferred: enc(r.deferred), dbg }, [
      ...moved,
    ]);
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
