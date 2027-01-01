export const bytesOf = (d, o = 0, n) => {
  const e = d.BYTES_PER_ELEMENT || 1,
    a = (o || 0) * e;
  return new Uint8Array(d.buffer || d, (d.byteOffset || 0) + a, n !== undefined ? n * e : d.byteLength - a);
};
const bufOf = (q) => q?.buffer || (typeof GPUBuffer !== 'undefined' && q instanceof GPUBuffer ? q : null);

const KEPT = /^(heroRest|heroIdx|heroHeads|heroPts|skinList|skinIdx)$/;

const LIVE = /^(heroU|heroJobs|heroBones)$/;
const NAMED = /^(heroOut|heroSkin|skinLit)$/;

export const T = (globalThis.__spdrawSeen ||= (() => {
  const t = {
    on: true,
    dev: null,
    tag: new Map(),
    groups: new Map(),
    list: [],
    strips: new Map(),
    grooms: [],
    filled: [],
    bound: [],
    wrote: null,
    pipe: [],
    mods: new Map(),
    mine: false,
    err: '',
  };
  const D = globalThis.GPUDevice?.prototype,
    B = globalThis.GPUBuffer?.prototype,
    Q = globalThis.GPUQueue?.prototype;
  if (!D || !B || !Q) return t;
  const guard = (f) => {
    try {
      return f();
    } catch (e) {
      t.err ||= String(e?.message || e);
      console.warn('[spdraw] ' + (e?.stack || e));
    }
  };
  const cb = D.createBuffer,
    bg = D.createBindGroup,
    gm = B.getMappedRange,
    um = B.unmap,
    wb = Q.writeBuffer;
  Object.defineProperty(t, 'under', { value: { cb, bg, gm, um, wb } });
  const pend = new Map();
  let seq = 0;
  D.createBuffer = function (d) {
    const b = cb.call(this, d);
    if (!t.on || t.mine || !d) return b;
    const L = d.label || '';
    if (!L && !(d.mappedAtCreation && d.usage & 16 && t.list.length)) return b;
    guard(() => {
      if (KEPT.test(L)) {
        const c = {
          b,
          L,
          dev: this,
          seq: seq++,
          size: d.size,
          usage: d.usage,
          mem: null,
          who: globalThis.__foxInst?.building || null,
        };
        t.tag.set(b, c);
        t.list.push(c);
        if (d.mappedAtCreation) pend.set(b, c);
      } else if (
        (L === 'strip' ||
          (d.usage & 16 && !(d.usage & 32) && d.size >= 24 && d.size % 24 === 0 && !LIVE.test(L) && !NAMED.test(L))) &&
        d.mappedAtCreation
      )
        pend.set(b, { b, L, strip: true, size: d.size });
      else if (LIVE.test(L) && d.size <= 8 << 20) {
        const u = new Uint32Array(d.size >> 2);
        const c = {
          b,
          L,
          dev: this,
          seq: seq++,
          size: d.size,
          live: true,
          u,
          f: new Float32Array(u.buffer),
          u8: new Uint8Array(u.buffer),
          n: 0,
          ver: 0,
          who: globalThis.__foxInst?.building || null,
        };
        t.tag.set(b, c);
        t.list.push(c);
        if (d.mappedAtCreation) pend.set(b, c);
      } else if (NAMED.test(L)) {
        const c = { b, L, dev: this, seq: seq++, size: d.size, who: globalThis.__foxInst?.building || null };
        t.tag.set(b, c);
        t.list.push(c);
      }
    });
    return b;
  };
  const fill = (c, mem) => {
    c.mem = mem;
    for (const f of t.filled) guard(() => f(c));
  };
  B.getMappedRange = function (o, n) {
    const m = n === undefined ? (o === undefined ? gm.call(this) : gm.call(this, o)) : gm.call(this, o, n);
    if (pend.size) {
      const c = pend.get(this);
      if (c && !o) c.map = m;
    }
    return m;
  };
  B.unmap = function () {
    const c = pend.size ? pend.get(this) : null;
    if (c) {
      pend.delete(this);
      const m = c.map;
      c.map = null;
      if (m && m.byteLength >= 16)
        guard(() => {
          if (c.strip) {
            const s = stripOf(new Uint32Array(m, 0, m.byteLength >> 2));
            if (s) {
              t.strips.set(this, s);
              t.stripped?.();
            }
          } else if (c.live) c.u8.set(new Uint8Array(m, 0, Math.min(m.byteLength, c.u8.length)));
          else fill(c, m.slice(0));
        });
    }
    return um.call(this);
  };
  D.createBindGroup = function (d) {
    const g = bg.call(this, d);
    if (t.on && !t.mine && t.tag.size && d?.entries)
      guard(() => {
        let hit = false;
        const r = [];
        for (const e of d.entries) {
          const b = bufOf(e?.resource);
          if (b && t.tag.has(b)) {
            hit = true;
            break;
          }
        }
        if (!hit) return;
        const E = [];
        for (const e of d.entries) {
          const q = e.resource,
            b = bufOf(q);
          E.push({ binding: e.binding, resource: q && q.buffer ? { ...q } : q });
          if (b) r[e.binding] = { b, c: t.tag.get(b) || null, off: q.offset || 0, size: q.size };
        }
        const G = { g, layout: d.layout, E, r, n: E.length, label: d.label };
        t.groups.set(g, G);
        for (const f of t.bound) f(G);
      });
    return g;
  };
  Q.writeBuffer = function (b, off, data, o, n) {
    const c = t.tag.size ? t.tag.get(b) : undefined;
    if (c) {
      if (c.live) {
        if (t.passing === c) {
          t.passing = null;
          return n === undefined
            ? o === undefined
              ? wb.call(this, b, off, data)
              : wb.call(this, b, off, data, o)
            : wb.call(this, b, off, data, o, n);
        }
        let alt = null;
        guard(() => {
          const v = bytesOf(data, o, n);
          if (off + v.length > c.u8.length) {
            c.lost = true;
            return;
          }
          c.u8.set(v, off);
          c.ver++;
          if (off === 0) c.n = v.length;
          else c.hi = Math.max(c.hi || 0, off + v.length);
          if (t.wrote) alt = t.wrote(c, off, v.length, this);
        });
        if (alt) return wb.call(this, b, off, alt);
      } else if (!c.mem && KEPT.test(c.L) && off === 0 && !c.used)
        guard(() => {
          const v = bytesOf(data, o, n);
          if (v.length >= c.size - 16 || (c.L === 'heroRest' && v.length >= 9600 && v.length % 96 === 0))
            fill(c, v.slice().buffer);
        });
      else if (c.L === 'skinList' || c.L === 'skinIdx') c.changed = true;
      else if (c.mem && c.L === 'heroRest' && !c.used)
        guard(() => {
          const v = bytesOf(data, o, n);
          if (off + v.length <= c.mem.byteLength) new Uint8Array(c.mem).set(v, off);
        });
    }
    return n === undefined
      ? o === undefined
        ? wb.call(this, b, off, data)
        : wb.call(this, b, off, data, o)
      : wb.call(this, b, off, data, o, n);
  };
  t.outer = (wants) => {
    const inner = Q.writeBuffer;
    const pass = (q, c, off, ...a) => {
      t.passing = c;
      try {
        return inner.call(q, c.b, off, ...a);
      } finally {
        t.passing = null;
      }
    };
    t.put = (q, c, words) => pass(q, c, 0, words);
    Q.writeBuffer = function (b, off, data, o, n) {
      const c = t.wrote && t.tag.get(b);
      if (c && c.live && wants(c)) {
        let alt = null,
          took = false;
        guard(() => {
          const v = bytesOf(data, o, n);
          if (off + v.length > c.u8.length) return;
          c.u8.set(v, off);
          c.ver++;
          took = true;
          if (off === 0) c.n = v.length;
          else c.hi = Math.max(c.hi || 0, off + v.length);
          alt = t.wrote(c, off, v.length, this);
        });
        if (alt) return pass(this, c, off, alt);
        if (took) return pass(this, c, off, ...[...arguments].slice(2));
      }
      return n === undefined
        ? o === undefined
          ? inner.call(this, b, off, data)
          : inner.call(this, b, off, data, o)
        : inner.call(this, b, off, data, o, n);
    };
  };
  t.put = (q, c, words) => wb.call(q, c.b, 0, words);
  for (const [k, comp] of [
    ['createRenderPipeline', 0],
    ['createComputePipeline', 1],
  ]) {
    const a = D[k],
      z = D[k + 'Async'];
    const look = (d, dev) => {
      if (!t.on || !t.pipe.length || !d) return null;
      for (const f of t.pipe) {
        const q = guard(() => f(d, comp, dev));
        if (q) return q;
      }
      return null;
    };
    D[k] = function (d) {
      const p = a.call(this, d),
        q = look(d, this);
      if (q) guard(() => q(p));
      return p;
    };
    D[k + 'Async'] = function (d) {
      const pr = z.call(this, d),
        q = look(d, this);
      return q
        ? pr.then((p) => {
            guard(() => q(p));
            return p;
          })
        : pr;
    };
  }
  t.under.rp = D.createRenderPipelineAsync;
  const WP = globalThis.Worker?.prototype;
  if (WP && typeof WP.postMessage === 'function') {
    const post = WP.postMessage,
      heard = new WeakSet();
    WP.postMessage = function (...a) {
      if (t.on && t.listen !== false && !heard.has(this))
        try {
          heard.add(this);
          this.addEventListener('message', (e) => {
            if (!t.on || t.listen === false) return;
            try {
              const d = e.data,
                p = groomIn(d);
              if (p && t.grooms.length < 8) t.grooms.push({ P: p, spec: d.spec || d.result?.spec || null });
            } catch {}
          });
        } catch {}
      return post.apply(this, a);
    };
  }
  return t;
})());

const isGroom = (p) =>
  !!p &&
  typeof p === 'object' &&
  Array.isArray(p.clusters) &&
  p.clusters.length > 0 &&
  p.nc > 0 &&
  p.K >= 2 &&
  typeof p.clusters[0]?.start === 'number';
export function groomIn(o, depth = 1) {
  if (!o || typeof o !== 'object' || ArrayBuffer.isView(o)) return null;
  if (isGroom(o)) return o;
  if (isGroom(o.packed)) return o.packed;
  if (depth <= 0) return null;
  for (const k of Object.keys(o)) {
    let v;
    try {
      v = o[k];
    } catch {
      continue;
    }
    if (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && (isGroom(v) || isGroom(v.packed)))
      return isGroom(v) ? v : v.packed;
  }
  return null;
}

export function stripOf(I) {
  if (I.length < 6 || I[0] !== 0 || I[1] !== 1 || I[2] !== 2 || I[3] !== 2 || I[4] !== 1 || I[5] !== 3) return null;
  let k = 1;
  while (6 * k + 5 < I.length && I[6 * k] === 2 * k) k++;
  const M = k + 1,
    per = 6 * k;
  if (M > 64 || I.length % per) return null;
  const n = I.length / per;
  if (n > 1) {
    const o = (n - 1) * per;
    if (I[o] !== (n - 1) * M * 2 || I[I.length - 1] !== (n * M - 1) * 2 + 1) return null;
  }
  return { M, n };
}

export function ownBuffer(dev, data, usage, label, seen = false) {
  const d = { size: Math.max(16, Math.ceil(data.byteLength / 4) * 4), usage: usage | 8, label, mappedAtCreation: true };
  T.mine = true;
  try {
    const b = seen ? dev.createBuffer(d) : T.under.cb.call(dev, d);
    const m = seen ? b.getMappedRange() : T.under.gm.call(b);
    new Uint8Array(m).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    if (seen) b.unmap();
    else T.under.um.call(b);
    return b;
  } finally {
    T.mine = false;
  }
}
export function ownGroup(dev, d) {
  T.mine = true;
  try {
    return T.under.bg.call(dev, d);
  } finally {
    T.mine = false;
  }
}
