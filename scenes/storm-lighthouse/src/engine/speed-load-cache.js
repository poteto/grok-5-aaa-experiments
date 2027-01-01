import { STORE } from './speed-load-store.js';

const C = (globalThis.__slCache ||= {
  on: false,
  stats: { hits: [], misses: [], savedMs: 0, why: [] },
  files: new Map(),
  rec: globalThis.__slRecord ? [] : null,
});
export const stats = C.stats;

const TYPES = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
};
if (globalThis.Float16Array) TYPES.Float16Array = Float16Array;
const typeOf = (v) => Object.prototype.toString.call(v).slice(8, -1);
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

export function fingerprint(value, salt = '') {
  let a = 0x811c9dc5,
    b = 0x9747b28c;
  const w = (x) => {
    a = Math.imul(a ^ x, 0x01000193);
    b = Math.imul((b + x) | 0, 0x5bd1e995);
    b ^= b >>> 15;
  };
  const str = (s) => {
    w(s.length);
    for (let i = 0; i < s.length; i++) w(s.charCodeAt(i));
  };
  const f = new Float64Array(1),
    u = new Uint32Array(f.buffer);
  const num = (x) => {
    if ((x | 0) === x && !Object.is(x, -0)) w(x);
    else {
      f[0] = x;
      w(u[0]);
      w(u[1]);
    }
  };
  const seen = new Map();
  const go = (v) => {
    switch (typeof v) {
      case 'number':
        return num(v);
      case 'string':
        return str(v);
      case 'boolean':
        return w(v ? 11 : 12);
      case 'undefined':
        return w(13);
      case 'function':
        return str(Function.prototype.toString.call(v));
      case 'object':
        break;
      default:
        throw new Error('cannot fingerprint ' + typeof v);
    }
    if (v === null) return w(14);
    if (seen.has(v)) return w(seen.get(v) + 1000);
    seen.set(v, seen.size);
    if (ArrayBuffer.isView(v)) {
      str(typeOf(v));
      w(v.byteLength);
      let n = 0;
      if (v.byteOffset % 4 === 0) {
        const q = new Uint32Array(v.buffer, v.byteOffset, v.byteLength >> 2),
          L = q.length;
        n = L * 4;
        let x = a | 0,
          y = b | 0,
          z = 0x27d4eb2f,
          u2 = L;
        for (let i = 0; i + 1 < L; i += 2) {
          x = Math.imul(x ^ q[i], 0x01000193);
          y = Math.imul(y ^ q[i + 1], 0x5bd1e995);
          z = (z + Math.imul(q[i] ^ ((q[i + 1] << 7) | (q[i + 1] >>> 25)), 0x9e3779b1)) | 0;
          u2 = ((u2 << 5) | (u2 >>> 27)) ^ (q[i + 1] + q[i]);
        }
        if (L & 1) x = Math.imul(x ^ q[L - 1], 0x01000193);
        a = x;
        b = y ^ (y >>> 15);
        w(z);
        w(u2);
      }
      const r = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      for (let i = n; i < r.length; i++) w(r[i]);
      return;
    }
    if (Array.isArray(v)) {
      w(v.length);
      for (let i = 0; i < v.length; i++) {
        const x = v[i];
        if (typeof x === 'number') num(x);
        else go(x);
      }
      return;
    }
    if (v instanceof Map) {
      w(v.size);
      for (const [k, x] of v) {
        go(k);
        go(x);
      }
      return;
    }
    if (v instanceof Set) {
      w(v.size);
      for (const x of v) go(x);
      return;
    }
    if (!plain(v)) throw new Error('cannot fingerprint ' + typeOf(v));
    for (const k of Object.keys(v)) {
      str(k);
      go(v[k]);
    }
    w(15);
  };
  str(salt);
  go(value);
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export function pack(value, refs = []) {
  const ids = new Map(),
    blobs = [],
    runs = [];
  let size = 0;
  const mark = (v, path) => {
    if (v && typeof v === 'object' && !ids.has(v)) {
      ids.set(v, ['^', path]);
      if (Array.isArray(v)) v.forEach((x, i) => mark(x, path.concat(i)));
    }
  };
  refs.forEach((r, i) => mark(r, [i]));
  let n = 0;
  const blob = (v) => {
    const k = blobs.length;
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
    blobs.push(bytes);
    const at = size;
    size += (bytes.length + 7) & ~7;
    return [typeOf(v), at, v.length];
  };
  const go = (v) => {
    if (v === undefined) return { u: 1 };
    if (typeof v === 'number')
      return Number.isFinite(v) && !Object.is(v, -0) ? v : { n: Object.is(v, -0) ? '-0' : String(v) };
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v !== 'object') throw new Error('cannot store ' + typeof v);
    const id = ids.get(v);
    if (id) return id[0] === '^' ? { r: id[1] } : { i: id[1] };
    const me = n++;
    ids.set(v, ['i', me]);
    if (ArrayBuffer.isView(v)) {
      if (!TYPES[typeOf(v)]) throw new Error('cannot store ' + typeOf(v));
      return { t: blob(v) };
    }
    if (Array.isArray(v)) {
      const f0 = v[0];
      if (
        v.length >= 8 &&
        f0 instanceof Uint32Array &&
        f0.length * v.length > 65536 &&
        v.every((x) => x instanceof Uint32Array && x.length === f0.length && !ids.has(x)) &&
        new Set(v).size === v.length
      ) {
        const F = v.length,
          n = f0.length,
          N = F * n,
          out = new Uint8Array(N * 4);
        for (let i = 0; i < n; i++) {
          let p = 0;
          for (let f = 0; f < F; f++) {
            const x = v[f][i],
              d = (x ^ p) >>> 0,
              o = i * F + f;
            p = x;
            out[o] = d;
            out[N + o] = d >>> 8;
            out[2 * N + o] = d >>> 16;
            out[3 * N + o] = d >>> 24;
          }
        }
        const q = blob(out);
        runs.push([q[1], q[2], F]);
        return { q, F };
      }
      if (
        v.length > 64 &&
        v.every((x) => Number.isInteger(x) && x >= -2147483648 && x < 2147483648 && !Object.is(x, -0))
      )
        return { a: blob(Int32Array.from(v)) };
      return { l: Array.from(v, go) };
    }
    if (v instanceof Map) return { m: [...v].map(([k, x]) => [go(k), go(x)]) };
    if (v instanceof Set) return { s: [...v].map(go) };
    if (!plain(v)) throw new Error('cannot store ' + typeOf(v));
    return { o: Object.keys(v).map((k) => [k, go(v[k])]) };
  };
  const head = new TextEncoder().encode(JSON.stringify(go(value)));
  const start = (4 + head.length + 7) & ~7,
    out = new Uint8Array(start + size);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = start;
  for (const b of blobs) {
    out.set(b, at);
    at += (b.length + 7) & ~7;
  }
  out.runs = runs.map(([o, l, F]) => [start + o, l, F]);
  return out;
}

export function unpack(buf, refs = [], runs = null) {
  const len = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  const start = (4 + len + 7) & ~7,
    made = [];
  const arr = ([t, at, n]) => new TYPES[t](buf.slice(start + at, start + at + n * TYPES[t].BYTES_PER_ELEMENT));
  const keep = (v) => {
    made.push(v);
    return v;
  };
  const go = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (v.u) return undefined;
    if (v.n) return Number(v.n);
    if (v.r) {
      let x = refs;
      for (const k of v.r) x = x[k];
      return x;
    }
    if (v.i !== undefined) return made[v.i];
    if (v.t) return keep(arr(v.t));
    if (v.a) return keep(Array.from(arr(v.a)));
    if (v.q) {
      const F = v.F,
        N = v.q[2] >> 2,
        n = N / F;
      let all = runs?.[start + v.q[1]];
      if (!all || all.length !== N) {
        const b = new Uint8Array(buf, start + v.q[1], N * 4);
        all = new Uint32Array(N);
        for (let i = 0, k = 0; i < n; i++) {
          let p = 0;
          for (let f = 0, j = i; f < F; f++, k++, j += n) {
            p ^= b[k] | (b[N + k] << 8) | (b[2 * N + k] << 16) | (b[3 * N + k] << 24);
            all[j] = p;
          }
        }
      }
      return keep(Array.from({ length: F }, (_, f) => all.slice(f * n, f * n + n)));
    }
    if (v.l) {
      const o = keep([]);
      for (const x of v.l) o.push(go(x));
      return o;
    }
    if (v.m) {
      const o = keep(new Map());
      for (const [k, x] of v.m) o.set(go(k), go(x));
      return o;
    }
    if (v.s) {
      const o = keep(new Set());
      for (const x of v.s) o.add(go(x));
      return o;
    }
    const o = keep({});
    for (const [k, x] of v.o) o[k] = go(x);
    return o;
  };
  return go(head);
}

const urlOf = (file) => new URL('../../assets/speed-load/' + file, import.meta.url).href;
const here = (file) =>
  fetch(urlOf(file))
    .then((r) => {
      if (!r.ok) throw new Error('missing ' + file);
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    })
    .then((buf) => ({ buf }));
const keepFile = (file, p) => {
  p.catch(() => {});
  C.files.set(file, p);
  return p;
};
const load = (file) => C.files.get(file) || keepFile(file, here(file));
function prefetch() {
  const L = STORE.entries.filter((e) => !C.files.has(e.file));
  if (!L.length) return;
  let w = null;
  const wait = new Map();
  const end = () => {
    for (const [u, q] of wait) q(here(q.file));
    wait.clear();
    try {
      w?.terminate();
    } catch {}
  };
  try {
    w = new Worker(new URL('./speed-load-unpack.js', import.meta.url), { type: 'module' });
    for (const e of L)
      keepFile(
        e.file,
        new Promise((res) => {
          res.file = e.file;
          wait.set(urlOf(e.file), res);
        }),
      );
    w.onmessage = ({ data: m }) => {
      const q = wait.get(m.url);
      if (!q) return;
      wait.delete(m.url);
      q(m.error ? here(q.file) : m);
      if (!wait.size) end();
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      end();
    };
    w.postMessage(L.map((e) => [urlOf(e.file), e.runs || []]));
  } catch {
    end();
    for (const e of L) load(e.file);
  }
}
export function enable() {
  C.on = true;
  if (!C.rec) prefetch();
}
export const active = (name) => C.on && (!!C.rec || STORE.entries.some((e) => e.name === name));

export async function lookup(name, inputs, refs = []) {
  if (!active(name)) return null;
  let key;
  try {
    key = fingerprint(inputs, name + ':' + (STORE.code[name] || ''));
  } catch (e) {
    stats.why.push(name + ': ' + e.message);
    return null;
  }
  if (C.rec)
    return {
      hit: false,
      store(value, ms, again) {
        try {
          if (again && fingerprint(again, name + ':' + (STORE.code[name] || '')) !== key)
            throw new Error('changes its inputs');
          const data = pack(value, refs);
          C.rec.push({ name, key, ms: Math.round(ms), data, runs: data.runs });
        } catch (e) {
          C.rec.push({ name, key, error: e.message });
        }
      },
    };
  const e = STORE.entries.find((q) => q.name === name && q.key === key);
  if (!e) {
    stats.misses.push(name);
    return null;
  }
  try {
    const f = await load(e.file),
      value = unpack(f.buf, refs, f.runs);
    C.files.delete(e.file);
    stats.hits.push(name);
    stats.savedMs += e.ms || 0;
    return { hit: true, value };
  } catch (err) {
    stats.misses.push(name);
    stats.why.push(name + ': ' + (err?.message || err));
    return null;
  }
}

export async function cached(name, fn, args, refs = args) {
  const L = await lookup(name, args, refs);
  if (L?.hit) return L.value;
  const t = performance.now(),
    v = fn(...args);
  L?.store(v, performance.now() - t, args);
  return v;
}

const GEN = (C.gen ||= new Map());
function spawn(g, args, asset) {
  return new Promise((res) => {
    let w,
      over = false;
    const timer = setTimeout(() => end(null), 20000);
    const end = (r) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      try {
        w?.terminate();
      } catch {}
      res(r);
    };
    try {
      w = new Worker(new URL('./speed-load-gen.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => end(e.data?.error ? null : e.data);
      w.onerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
      w.postMessage({ url: new URL('../' + g.file, import.meta.url).href, fn: g.fn, args, asset });
    } catch {
      end(null);
    }
  });
}
export function startGens(list, o) {
  if (typeof Worker !== 'function' || C.started) return;
  C.started = true;
  C.gens = list;
  stats.gens = 0;
  const seed = (o.seed ?? 1) >>> 0;
  const MAX_WORKERS = 3;
  let running = 0;
  const q = [];
  const pump = () => {
    while (running < MAX_WORKERS && q.length) {
      const item = q.shift();
      running++;
      spawn(item.g, item.args, item.assetUrl)
        .then(item.res, () => item.res(null))
        .finally(() => {
          running--;
          pump();
        });
    }
  };
  const enqueue = (g, args, assetUrl, delayMs) =>
    new Promise((res) => {
      const push = () => {
        q.push({ g, args, assetUrl, res });
        pump();
      };
      if (delayMs) setTimeout(push, delayMs);
      else push();
    });
  for (const g of list) {
    if (g.asset) {
      const assetUrl = g.asset.startsWith('src/')
        ? new URL('../' + g.asset.slice(4), import.meta.url).href
        : new URL('../../assets/' + g.asset, import.meta.url).href;
      GEN.set(g.file + ':' + g.fn, enqueue(g, [], assetUrl, g.delayMs || 0));
      continue;
    }
    const args = g.args.map((a) => (a === 'seed' ? seed + (g.add || 0) : a === 'tex' ? o.surfaceTex || g.def : a));
    GEN.set(g.file + ':' + g.fn + ':' + JSON.stringify(args), enqueue(g, args, undefined, g.delayMs || 0));
  }
}
export async function generated(file, fn, live, args) {
  const k = file + ':' + fn + ':' + JSON.stringify(args),
    job = GEN.get(k);
  if (job) {
    GEN.delete(k);
    const r = await job;
    if (r) {
      stats.gens++;
      return r.v;
    }
  }
  return live(...args);
}

export async function decodedAsset(file, fn, url, live, fetchFn = fetch) {
  const k = file + ':' + fn,
    job = GEN.get(k);
  if (job) {
    GEN.delete(k);
    const r = await job;
    if (r && r.v !== undefined) {
      stats.gens++;
      return r.v;
    }
  }
  const res = await fetchFn(url);
  if (!res.ok) throw new Error('cannot load ' + url);
  return live(await res.arrayBuffer());
}

export async function decoded(file, fn, live, buf) {
  const k = file + ':' + fn,
    job = GEN.get(k);
  if (job) {
    GEN.delete(k);
    const r = await job;
    if (r && r.v !== undefined) {
      stats.gens++;
      return r.v;
    }
  }
  return live(buf);
}

export async function links(name, fn, S, head, data) {
  if (S && S._preLinks) {
    const pre = S._preLinks;
    delete S._preLinks;
    return pre;
  }
  if (!active(name)) return fn(S, head, data);
  let pos = data;
  if (ArrayBuffer.isView(data) && S.E > 0 && head.frames > 0) {
    const nE = Math.ceil(head.frames / S.E) + 1,
      w = S.ns * 4;
    pos = new data.constructor(nE * w);
    for (let e = 0; e < nE; e++) {
      const B = Math.min(head.frames - 1, e * S.E) * head.count * 4;
      pos.set(data.subarray(B, B + w), e * w);
    }
  }
  const L = await lookup(name, [
    S.ns,
    S.E,
    S.reach,
    S.attr,
    S.live,
    head.count,
    head.frames,
    head.spacing,
    head.qs,
    pos,
  ]);
  if (L?.hit) return L.value;
  const t = performance.now(),
    v = fn(S, head, data);
  L?.store(v, performance.now() - t);
  return v;
}
