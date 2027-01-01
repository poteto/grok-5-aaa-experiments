const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return Array.isArray(v) ? p === Array.prototype : p === Object.prototype || p === null;
};

const keys = (v, i) => (i ? Object.keys(v) : Object.keys(v).filter((k) => k !== 'fx'));
const view = (v) => ArrayBuffer.isView(v) && !(v instanceof DataView);

export function index(root) {
  const list = [],
    id = new Map(),
    bufs = new Set();
  const walk = (v) => {
    const t = typeof v;
    if (t === 'function' || t === 'symbol') throw new Error('cannot copy a ' + t);
    if (t !== 'object' || v === null || id.has(v)) return;
    const i = list.length;
    id.set(v, i);
    list.push(v);
    if (view(v)) {
      if (!(v.buffer instanceof ArrayBuffer)) throw new Error('shared buffer');
      bufs.add(v.buffer);
      return;
    }
    if (!plain(v)) throw new Error('cannot copy ' + (v.constructor?.name || 'object'));
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) walk(v[i]);
    } else for (const k of keys(v, i)) walk(v[k]);
  };
  walk(root);
  return { list, id, bufs };
}

const words = (v) => (v.byteOffset % 4 === 0 ? new Uint32Array(v.buffer, v.byteOffset, v.byteLength >> 2) : null);
function keep(v) {
  const w = words(v);
  if (!w) return { b: new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice() };
  const tail = v.byteLength & 3;
  return { w: w.slice(), b: tail ? new Uint8Array(v.buffer, v.byteOffset + v.byteLength - tail, tail).slice() : null };
}
function same(v, s) {
  if (s.w) {
    const w = words(v),
      o = s.w,
      n = o.length;
    if (w.length !== n) return false;
    let i = 0;
    for (; i + 3 < n; i += 4)
      if (w[i] !== o[i] || w[i + 1] !== o[i + 1] || w[i + 2] !== o[i + 2] || w[i + 3] !== o[i + 3]) return false;
    for (; i < n; i++) if (w[i] !== o[i]) return false;
    if (s.b) {
      const b = new Uint8Array(v.buffer, v.byteOffset + 4 * n, s.b.length);
      for (let j = 0; j < b.length; j++) if (b[j] !== s.b[j]) return false;
    }
    return true;
  }
  const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  if (b.length !== s.b.length) return false;
  for (let j = 0; j < b.length; j++) if (b[j] !== s.b[j]) return false;
  return true;
}

export function snap(G) {
  return G.list.map((v, i) => {
    if (view(v)) return keep(v);
    if (Array.isArray(v)) return { a: v.slice() };
    const k = keys(v, i);
    return { k, a: k.map((q) => v[q]) };
  });
}

export function unchanged(G, S) {
  for (let i = 0; i < G.list.length; i++) {
    const v = G.list[i],
      s = S[i];
    if (!s.a) {
      if (!same(v, s)) return false;
      continue;
    }
    if (!s.k) {
      if (v.length !== s.a.length) return false;
      for (let j = 0; j < v.length; j++) if (!Object.is(v[j], s.a[j])) return false;
      continue;
    }
    const k = keys(v, i);
    if (k.length !== s.k.length) return false;
    for (let j = 0; j < k.length; j++) if (k[j] !== s.k[j] || !Object.is(v[k[j]], s.a[j])) return false;
  }
  return true;
}

export function encoder(G) {
  const refs = [],
    fresh = new Map(),
    nodes = [];
  const enc = (v, holder, key) => {
    const t = typeof v;
    if (t === 'function' || t === 'symbol') throw new Error('cannot send a ' + t);
    if (t !== 'object' || v === null) return v;
    const i = G.id.get(v);
    if (i !== undefined) {
      refs.push([holder, key, i]);
      return null;
    }
    if (fresh.has(v)) return v;
    if (v instanceof ArrayBuffer) {
      if (G.bufs.has(v)) throw new Error('aliased buffer');
      fresh.set(v, -1);
      return v;
    }
    if (view(v)) {
      if (G.bufs.has(v.buffer)) throw new Error('aliased buffer');
      fresh.set(v, -1);
      return v;
    }
    if (!plain(v)) throw new Error('cannot send ' + (v.constructor?.name || 'object'));
    const h = nodes.length;
    fresh.set(v, h);
    nodes.push(v);
    if (Array.isArray(v))
      for (let j = 0; j < v.length; j++) {
        const x = v[j];
        if (x !== null && (typeof x === 'object' || typeof x === 'function')) {
          const y = enc(x, h, j);
          if (y !== x) v[j] = y;
        }
      }
    else
      for (const k of Object.keys(v)) {
        const x = v[k];
        if (x !== null && (typeof x === 'object' || typeof x === 'function')) {
          const y = enc(x, h, k);
          if (y !== x) v[k] = y;
        }
      }
    return v;
  };
  const top = [];
  return {
    put(v) {
      top.push(enc(v, -1, top.length));
      return top.length - 1;
    },
    done: () => ({ top, nodes, refs }),
  };
}
export function decode(E, G) {
  for (const [h, k, i] of E.refs) (h < 0 ? E.top : E.nodes[h])[k] = G.list[i];
  return E.top;
}

export function changes(G, S, E) {
  const out = [];
  for (let i = 0; i < G.list.length; i++) {
    const v = G.list[i],
      s = S[i];
    if (!s.a) {
      if (!same(v, s)) return null;
      continue;
    }
    if (!s.k) {
      if (v.length < s.a.length) return null;
      for (let j = 0; j < v.length; j++) if (j >= s.a.length || !Object.is(v[j], s.a[j])) out.push([i, j, E.put(v[j])]);
      continue;
    }
    const k = keys(v, i);
    for (let j = 0; j < s.k.length; j++) if (k[j] !== s.k[j]) return null;
    for (let j = 0; j < k.length; j++)
      if (j >= s.k.length || !Object.is(v[k[j]], s.a[j])) out.push([i, k[j], E.put(v[k[j]])]);
  }
  return out;
}
export function apply(C, top, G) {
  for (const [i, k, t] of C) G.list[i][k] = top[t];
}
