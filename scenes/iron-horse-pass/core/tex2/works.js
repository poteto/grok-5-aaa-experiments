//
//
//
//
import { tex2 } from './index.js';
import * as timber from './timber/index.js';
import * as track from './track/index.js';
import * as timberW from './timber/wgsl.js';
import * as trackW from './track/wgsl.js';

//
function blank(dev, code) {
  const Fr = GPUShaderStage.FRAGMENT,
    layout = [],
    entries = [],
    all = [];
  for (const [, b, sp, ty] of code.matchAll(
    /@group\(1\)\s*@binding\((\d+)\)\s*var\s*(<[^>]*>)?\s*\w+\s*:\s*([^;]+);/g,
  )) {
    const binding = +b;
    if (sp) {
      const u = /uniform/.test(sp),
        buf = dev.createBuffer({ size: 4096, usage: u ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE });
      all.push(buf);
      layout.push({ binding, visibility: Fr, buffer: { type: u ? 'uniform' : 'read-only-storage' } });
      entries.push({ binding, resource: { buffer: buf } });
    } else if (/sampler/.test(ty)) {
      layout.push({ binding, visibility: Fr, sampler: {} });
      entries.push({ binding, resource: dev.createSampler() });
    } else {
      const ui = /u32/.test(ty),
        dim = /array/.test(ty) ? '2d-array' : '2d';
      const t = dev.createTexture({
        size: [1, 1, 1],
        format: ui ? 'rgba32uint' : 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING,
      });
      all.push(t);
      layout.push({ binding, visibility: Fr, texture: { sampleType: ui ? 'uint' : 'float', viewDimension: dim } });
      entries.push({ binding, resource: t.createView({ dimension: dim }) });
    }
  }
  return layout.length
    ? { layout, entries, stats: () => ({ off: true }), dispose: () => all.forEach((r) => r.destroy()) }
    : null;
}
//
const hush = (dev, f) => () => {
  for (const l of f.layout || [])
    if (l.buffer?.type === 'uniform') {
      const b = f.entries.find((e) => e.binding === l.binding)?.resource.buffer;
      if (b) dev.queue.writeBuffer(b, 0, new Float32Array(4));
    }
};

export function tex2Works(a) {
  const T = tex2(a.ctx),
    L = [];
  for (const [n, m, w] of [
    ['timber', timber, timberW],
    ['track', track, trackW],
  ]) {
    let f = null;
    try {
      if (T.knob(n, 'fail', 0) > 0) throw new Error('forced');
      f = m.create({ ...a, T });
    } catch (e) {
      console.warn(`tex2: ${n} off:`, e?.message || e);
      f = null;
    }
    f ||= m.idle?.(a.dev) || blank(a.dev, w.LIVE || '');
    if (f) {
      f.stop ||= hush(a.dev, f);
      L.push(f);
      T.add(n, f);
    }
  }
  return {
    layout: L.flatMap((f) => f.layout || []),
    entries: L.flatMap((f) => f.entries || []),
    prepare(e, fr) {
      const s = T.settle(fr);
      for (const f of L)
        if (f.prepare && !f.dead)
          try {
            f.prepare(e, fr, s);
          } catch (x) {
            f.dead = true;
            console.warn('tex2: stopped:', x?.message || x);
            try {
              f.stop();
            } catch {}
          }
    },
    dispose() {
      for (const f of L)
        try {
          f.dispose?.();
        } catch {}
    },
    any: L.length > 0,
  };
}
