export const SPKEEP = ['crustlearn', 'lean'];
export const SPMODS = [
  '../core.js',
  '../spfold/families.js',
  '../spfold/hook.js',
  '../spfold/main.js',
  '../spstill/code.js',
  '../spstill/tap.js',
  '../spstill/main.js',
  '../spcrust/tap.js',
  '../../world/look.js',
  '../../film/core/host.js',
  '../../film/light/index.js',
];
export const SPMISS = [];
export const hasModule = (p) => SPMODS.includes(p) && !SPMISS.includes(p);
export const optional = (p) => (hasModule(p) ? import(p).catch(() => null) : Promise.resolve(null));

const EXT = new URL('.', import.meta.url).pathname.split('/').filter(Boolean).pop();
const seen = new Map();

export const recording = (options) => options?.spkeep === 'record';
export const hasKept = (name, options) => !recording(options) && SPKEEP.includes(name);

export function readKept(name, options) {
  if (!hasKept(name, options)) return Promise.resolve(null);
  let p = seen.get(name);
  if (!p)
    seen.set(
      name,
      (p = fetch(new URL('./' + name + '.bin', import.meta.url))
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then(
          (b) => (b && b.byteLength ? new Uint8Array(b) : null),
          () => null,
        )),
    );
  return p.then((b) => b && b.slice());
}

export function offerKept(name, make) {
  (globalThis.__spkeep ||= {})[EXT + '/' + name] = make;
}

export function hashOf(...xs) {
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  const mix = (c) => {
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  };
  const str = (s) => {
    mix(s.length);
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  };
  const f = new Float64Array(1),
    u = new Uint32Array(f.buffer);
  const go = (x) => {
    if (x === null || x === undefined) return mix(x === null ? 1 : 2);
    const t = typeof x;
    if (t === 'string') return str(x);
    if (t === 'number') {
      f[0] = x;
      mix(u[0]);
      return mix(u[1]);
    }
    if (t === 'boolean') return mix(x ? 3 : 4);
    if (t === 'function') return;
    if (ArrayBuffer.isView(x) || x instanceof ArrayBuffer) {
      const buf = x.buffer || x,
        off = x.byteOffset || 0,
        n = x.byteLength;
      mix(n);
      const w =
        off & 3 ? new Uint32Array(new Uint8Array(buf, off, n & ~3).slice().buffer) : new Uint32Array(buf, off, n >> 2);
      for (let i = 0; i < w.length; i++) mix(w[i]);
      const e = new Uint8Array(buf, off + (n & ~3), n & 3);
      for (let i = 0; i < e.length; i++) mix(e[i]);
      return;
    }
    if (Array.isArray(x) || x instanceof Set) {
      mix(x.length ?? x.size);
      for (const v of x) go(v);
      return;
    }
    if (x instanceof Map) {
      mix(x.size);
      for (const [k, v] of x) {
        go(k);
        go(v);
      }
      return;
    }
    for (const k of Object.keys(x)) {
      if (typeof x[k] === 'function') continue;
      str(k);
      go(x[k]);
    }
  };
  xs.forEach(go);
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

const TYPES = {
  Float32Array,
  Float64Array,
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  ArrayBuffer,
};
const pipe = async (u8, T) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(T)).arrayBuffer());
export async function packTree(v) {
  const parts = [];
  let at = 0;
  const enc = (x) => {
    if (typeof x === 'number')
      return Number.isFinite(x) && !Object.is(x, -0) ? x : { $n: Object.is(x, -0) ? '-0' : String(x) };
    if (x === undefined) return { $u: 1 };
    if (x === null || typeof x !== 'object') {
      if (typeof x === 'function') throw new Error('packTree: function in tree');
      return x;
    }
    if (ArrayBuffer.isView(x) || x instanceof ArrayBuffer) {
      const t = x.constructor.name;
      if (!TYPES[t]) throw new Error('packTree: ' + t);
      const u8 = x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
      const o = { $t: t, o: at, n: u8.byteLength };
      parts.push([at, u8]);
      at += (u8.byteLength + 7) & ~7;
      return o;
    }
    if (Array.isArray(x)) return Array.from(x, enc);
    if (x instanceof Map) return { $m: [...x].map(([k, y]) => [enc(k), enc(y)]) };
    if (x instanceof Set) return { $s: [...x].map(enc) };
    const o = {};
    for (const k of Object.keys(x)) o[k] = enc(x[k]);
    return Object.keys(o).some((k) => k[0] === '$') ? { $o: o } : o;
  };
  const head = new TextEncoder().encode(JSON.stringify(enc(v))),
    h = (head.length + 4 + 7) & ~7;
  const out = new Uint8Array(h + at);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  for (const [o, u8] of parts) out.set(u8, h + o);
  return pipe(out, new CompressionStream('gzip'));
}
export async function unpackTree(u8) {
  if (!u8) return null;
  try {
    const b = await pipe(u8, new DecompressionStream('gzip')),
      n = new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true),
      h = (n + 4 + 7) & ~7;
    const obj = (o) => {
      const r = {};
      for (const k in o) r[k] = dec(o[k]);
      return r;
    };
    const dec = (x) => {
      if (x === null || typeof x !== 'object') return x;
      if (Array.isArray(x)) return x.map(dec);
      if (x.$t) {
        const T = TYPES[x.$t],
          s = b.byteOffset + h + x.o;
        return T === ArrayBuffer ? b.buffer.slice(s, s + x.n) : new T(b.buffer.slice(s, s + x.n));
      }
      if (x.$n) return Number(x.$n);
      if (x.$u) return undefined;
      if (x.$m) return new Map(x.$m.map(([k, y]) => [dec(k), dec(y)]));
      if (x.$s) return new Set(x.$s.map(dec));
      return obj(x.$o || x);
    };
    return dec(JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))));
  } catch {
    return null;
  }
}
