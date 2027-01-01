//
//
//
import { RECORDED } from './pipeahead-data.js';

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

export function recordPipes(device) {
  const info = new Map(),
    C = (globalThis.__pipes = { mods: [], bgls: [], pls: [], pipes: [] }),
    t0 = performance.now();
  const wrap = (n, f) => {
    const o = device[n].bind(device);
    device[n] = (d) => f(o, d);
  };
  const ser = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (info.has(v)) return info.get(v);
    if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v, ser);
    const o = {};
    for (const k in v) if (v[k] !== undefined) o[k] = ser(v[k]);
    return o;
  };
  wrap('createShaderModule', (o, d) => {
    const m = o(d);
    let i = C.mods.indexOf(d.code);
    if (i < 0) i = C.mods.push(d.code) - 1;
    info.set(m, { $m: i });
    return m;
  });
  wrap('createBindGroupLayout', (o, d) => {
    const m = o(d);
    info.set(m, { $b: C.bgls.push(ser(d)) - 1 });
    return m;
  });
  wrap('createPipelineLayout', (o, d) => {
    const m = o(d);
    info.set(m, { $p: C.pls.push(ser(d)) - 1 });
    return m;
  });
  for (const k of ['Compute', 'Render'])
    wrap(`create${k}PipelineAsync`, (o, d) => {
      C.pipes.push({ k, t: performance.now() - t0, d: ser(d) });
      return o(d);
    });
}

export async function pipesAhead(device, config) {
  if (globalThis.__recordPipes) {
    recordPipes(device);
    return;
  }
  const C = RECORDED;
  if (!C) return;
  try {
    if (C.cut !== String(config.cut) || (device.limits.maxColorAttachmentBytesPerSample || 32) < C.bytes) return;
    const root = new URL('../', import.meta.url);
    const fresh = await Promise.all(
      C.files.map(async ([f, h]) => {
        const r = await fetch(new URL(f, root));
        return r.ok && fnv(await r.text()) === h;
      }),
    );
    if (fresh.includes(false)) return;
    const D = C.data;
    const M = [],
      B = [],
      P = [];
    const get = (v) => {
      if (v === null || typeof v !== 'object') return v;
      if (v.$m !== undefined) return (M[v.$m] ||= device.createShaderModule({ code: D.mods[v.$m] }));
      if (v.$b !== undefined) return (B[v.$b] ||= device.createBindGroupLayout(D.bgls[v.$b]));
      if (v.$p !== undefined) return (P[v.$p] ||= device.createPipelineLayout(get(D.pls[v.$p])));
      if (Array.isArray(v)) return v.map(get);
      const o = {};
      for (const k in v) o[k] = get(v[k]);
      return o;
    };
    for (const p of D.pipes)
      if (!globalThis.__loadGuard?.aheadStopped?.()) device[`create${p.k}PipelineAsync`](get(p.d)).catch(() => {});
  } catch (e) {
    console.warn('early pipelines skipped: ' + e.message);
  }
}
