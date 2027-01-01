const snowy = (c) => typeof c === 'string' && /\bfn\s+shade\s*\(/.test(c);
const H = (globalThis.__spgTap ||= (() => {
  const h = { on: false, code: new WeakMap(), pipes: [], list: [], pl: new WeakMap(), late: null };
  if (typeof GPUDevice === 'undefined') return h;
  const D = GPUDevice.prototype;
  const mk = (h.make = D.createShaderModule);
  D.createShaderModule = function (d) {
    const m = mk.call(this, d);
    if (h.on && d && snowy(d.code)) h.code.set(m, { code: d.code, label: d.label || '' });
    return m;
  };
  const a = D.createRenderPipeline,
    b = D.createRenderPipelineAsync;
  const want = (d) => {
    if (!d?.fragment) return false;
    if (h.late)
      try {
        h.late(d);
      } catch {}
    return h.on && h.code.has(d.fragment.module);
  };
  D.createRenderPipeline = function (d) {
    const p = a.call(this, d);
    if (want(d)) h.pipes.push({ d, p });
    return p;
  };
  D.createRenderPipelineAsync = function (d) {
    const w = want(d),
      pr = b.call(this, d);
    if (w) h.pipes.push({ d, p: null });
    return pr;
  };
  const pl = D.createPipelineLayout,
    bg = D.createBindGroup;
  D.createPipelineLayout = function (d) {
    const l = pl.call(this, d);
    if (h.on && d?.bindGroupLayouts) h.pl.set(l, [...d.bindGroupLayouts]);
    return l;
  };
  D.createBindGroup = function (d) {
    const g = bg.call(this, d);
    if (h.on && d?.entries && d.entries.length >= 8) h.list.push({ g, layout: d.layout, entries: [...d.entries] });
    return g;
  };
  return h;
})());
export const tap = H;

export function pipes() {
  const out = tap.pipes.slice(),
    F = globalThis.__spfHooks;
  try {
    if (F?.pipes instanceof Map)
      for (const k of F.pipes.values()) {
        if (k?.c || !k?.d?.fragment || !k.d.vertex || !snowy(k.M?.code)) continue;
        if (!tap.code.has(k.d.fragment.module))
          tap.code.set(k.d.fragment.module, { code: k.M.code, label: k.M.label || '' });
        if (!out.some((e) => e.d === k.d)) out.push({ d: k.d, p: k.p });
      }
  } catch {}
  return out;
}
