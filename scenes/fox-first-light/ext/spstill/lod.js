export function lodOf(m, part, ctx) {
  const own = m?.spLod,
    all = globalThis.spLod || ctx?.world?.spLod || (ctx?.world?.film || ctx?.film)?.spLod;
  const shared =
    all && (all === true || typeof all === 'object') && (!all.modules || [].concat(all.modules).includes(m?.name))
      ? all
      : null;
  if (!own && !shared) return null;
  const a = shared && typeof shared === 'object' ? shared : {},
    b = own && typeof own === 'object' ? own : {};
  const h = { ...a, ...b };
  const src = (k) => (typeof b[k] === 'function' ? b : typeof a[k] === 'function' ? a : null);
  const sel = src('select'),
    dr = src('draw'),
    ver = src('version');
  h.select = sel ? (f, how) => sel.select(f, { ...how, module: m }) : null;
  h.draw = dr ? (p, f, how) => dr.draw(p, f, how.module ? how : Object.assign(how, { module: m })) : null;
  h.skip = h.off === true || (Array.isArray(h.off) && h.off.includes(part));
  h.ver = ver
    ? () => {
        try {
          return ver.version(m);
        } catch {
          return NaN;
        }
      }
    : null;
  return h;
}

export function watchIndices() {
  const Q = globalThis.GPUQueue?.prototype,
    n = new WeakMap(),
    kept = new Map();
  if (!Q) return { n: () => 0, keep: () => null, stop() {} };
  const wb = Q.writeBuffer;
  let on = true;
  const w = function (b, off, data, o, len) {
    if (on && b && b.usage & 16) {
      n.set(b, (n.get(b) || 0) + 1);
      const k = kept.get(b);
      if (k && data)
        try {
          const es = data.BYTES_PER_ELEMENT || 1,
            a = (o || 0) * es,
            l = len !== undefined ? len * es : data.byteLength - a;
          if ((off || 0) + l <= k.u.length) {
            k.u.set(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, l), off || 0);
            if (!off) k.end = Math.max(k.end, l);
          }
        } catch {
          k.end = 0;
        }
    }
    return wb.apply(this, arguments);
  };
  Q.writeBuffer = w;
  return {
    n: (b) => n.get(b) || 0,
    keep(b) {
      let k = kept.get(b);
      if (!k && b.size <= 96e6) kept.set(b, (k = { u: new Uint8Array(b.size), end: 0 }));
      return k || null;
    },
    stop() {
      on = false;
      kept.clear();
      if (Q.writeBuffer === w) Q.writeBuffer = wb;
    },
  };
}
