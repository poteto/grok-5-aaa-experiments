import { ROOT } from './jobs.js';

export const optKey = (o) =>
  o
    ? JSON.stringify(
        Object.keys(o)
          .sort()
          .map((k) => [k, o[k]]),
      )
    : '';
export const plainGet = (u, o) =>
  !(typeof Request !== 'undefined' && u instanceof Request) &&
  (!o || ((!o.method || o.method === 'GET') && !o.headers && !o.body && !o.signal && !o.cache && !o.mode));
export const inflate = (b, fmt = 'gzip') =>
  new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer();
export const isGz = (b) => {
  const h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  return h[0] === 0x1f && h[1] === 0x8b;
};

export function prefetch(list, cfg = {}) {
  const F = globalThis.fetch,
    CIB = globalThis.createImageBitmap;
  const S = { total: list.length, hits: 0, decoded: 0, inflated: 0 };
  const table = new Map(),
    blobs = new WeakMap();
  let open = true,
    next = 0;
  const real = (u, o) => F.call(globalThis, u, o);
  const startOne = (e) => {
    if (e.p) return e.p;
    e.p = real(e.url).then(async (r) => {
      if (!r.ok || r.status !== 200) throw new Error(String(r.status));
      e.headers = [...r.headers];
      e.final = r.url || e.url;
      e.type = r.headers.get('content-type') || '';
      e.buf = await r.arrayBuffer();
      if (open && e.img !== undefined && CIB) {
        e.dec = e.img
          ? CIB.call(globalThis, new Blob([e.buf], { type: e.type }), e.img)
          : CIB.call(globalThis, new Blob([e.buf], { type: e.type }));
        e.dec.catch(() => {});
      }
      if (open && e.gz && isGz(e.buf)) {
        e.inf = inflate(e.buf);
        e.inf.catch(() => {});
      }
      return e;
    });
    e.p.catch(() => {});
    return e.p;
  };
  try {
    performance.setResourceTimingBufferSize?.(Math.max(2000, list.length * 4));
  } catch {}
  for (const a of list) {
    const url = new URL(a.f, ROOT).href;
    table.set(url, { ...a, url });
  }
  const order = [...table.values()];
  const lane = async () => {
    while (open && next < order.length) {
      const e = order[next++];
      if (!e.p) await startOne(e).catch(() => {});
    }
  };
  for (let i = 0; i < (cfg.lanes || 4); i++) lane();
  const find = (u) => {
    try {
      return table.get(new URL(u, location.href).href);
    } catch {
      return undefined;
    }
  };
  const shim = function fetch(u, o) {
    if (!open || !plainGet(u, o)) return real(u, o);
    const e = find(u);
    if (!e || e.used) return real(u, o);
    e.used = true;
    return startOne(e).then(
      () => {
        const r = new Response(e.buf, { status: 200, statusText: 'OK', headers: e.headers });
        Object.defineProperty(r, 'url', { value: e.final });
        if (e.dec) {
          const b0 = r.blob.bind(r);
          r.blob = () =>
            b0().then((b) => {
              blobs.set(b, e);
              return b;
            });
        } else e.buf = null;
        S.hits++;
        return r;
      },
      () => real(u, o),
    );
  };
  const cib = function createImageBitmap(src, ...rest) {
    const e = open && src && typeof src === 'object' ? blobs.get(src) : null;
    if (e && e.dec && rest.length <= 1 && optKey(rest[0]) === optKey(e.img || undefined)) {
      const d = e.dec;
      e.dec = null;
      e.buf = null;
      S.decoded++;
      return d.catch(() => CIB.call(globalThis, src, ...rest));
    }
    return CIB.call(globalThis, src, ...rest);
  };
  globalThis.fetch = shim;
  if (CIB) globalThis.createImageBitmap = cib;
  return {
    stats: S,
    inflated(u) {
      const e = open && find(u);
      if (!e || e.used || !e.gz) return null;
      e.used = true;
      return startOne(e).then(() => {
        const r = e.inf || Promise.resolve(e.buf);
        e.inf = e.buf = null;
        S.hits++;
        S.inflated++;
        return r;
      });
    },
    done() {
      if (!open) return;
      open = false;
      if (globalThis.fetch === shim) globalThis.fetch = F;
      if (CIB && globalThis.createImageBitmap === cib) globalThis.createImageBitmap = CIB;
      for (const e of table.values()) {
        e.dec?.then(
          (b) => b.close(),
          () => {},
        );
        e.dec = e.inf = e.buf = null;
      }
      table.clear();
    },
  };
}
