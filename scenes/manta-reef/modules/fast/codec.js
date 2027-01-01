const TA = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  DataView,
};
if (globalThis.Float16Array) TA.Float16Array = Float16Array;
export function encode(v) {
  const bufs = new Map(),
    list = [];
  let off = 0;
  const B = (b) => {
    let i = bufs.get(b);
    if (i === undefined) {
      i = list.length;
      bufs.set(b, i);
      list.push({ b, off });
      off += Math.ceil(b.byteLength / 8) * 8;
    }
    return i;
  };
  const seen = new Map();
  let nid = 0;
  const enc = (x) => {
    if (x === undefined) return { $: 'u' };
    if (typeof x === 'number')
      return Number.isFinite(x) ? (Object.is(x, -0) ? { $: 'z' } : x) : { $: 'n', v: String(x) };
    if (x === null || typeof x !== 'object') return x;
    if (x instanceof ArrayBuffer) return { $: 'b', i: B(x) };
    if (ArrayBuffer.isView(x))
      return {
        $: 't',
        c: x.constructor.name,
        i: B(x.buffer),
        o: x.byteOffset,
        l: x instanceof DataView ? x.byteLength : x.length,
      };
    if (seen.has(x)) return { $: 'r', i: seen.get(x) };
    const id = nid++;
    seen.set(x, id);
    if (Array.isArray(x)) return { $: 'a', i: id, v: Array.from(x, enc) };
    if (x instanceof Map) return { $: 'm', i: id, v: [...x].map(([k, w]) => [enc(k), enc(w)]) };
    if (x instanceof Set) return { $: 's', i: id, v: [...x].map(enc) };
    const o = {};
    for (const k of Object.keys(x)) o[k] = enc(x[k]);
    return { $: 'o', i: id, v: o };
  };
  const h = enc(v);
  const head = new TextEncoder().encode(JSON.stringify({ h, b: list.map((e) => [e.off, e.b.byteLength]) }));
  const start = 8 + Math.ceil(head.length / 8) * 8;
  const out = new Uint8Array(start + off);
  new Uint32Array(out.buffer, 0, 2).set([head.length, start]);
  out.set(head, 8);
  for (const e of list) out.set(new Uint8Array(e.b), start + e.off);
  return out;
}
export function decode(ab) {
  const [hl, start] = new Uint32Array(ab, 0, 2);
  const { h, b } = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, hl)));
  const bufs = b.map(([o, l]) => ab.slice(start + o, start + o + l));
  const objs = [];
  const dec = (x) => {
    if (x === null || typeof x !== 'object') return x;
    switch (x.$) {
      case 'u':
        return undefined;
      case 'z':
        return -0;
      case 'n':
        return Number(x.v);
      case 'b':
        return bufs[x.i];
      case 't':
        return new TA[x.c](bufs[x.i], x.o, x.l);
      case 'r':
        return objs[x.i];
      case 'a': {
        const a = (objs[x.i] = new Array(x.v.length));
        for (let i = 0; i < a.length; i++) a[i] = dec(x.v[i]);
        return a;
      }
      case 'm': {
        const m = (objs[x.i] = new Map());
        for (const [k, w] of x.v) m.set(dec(k), dec(w));
        return m;
      }
      case 's': {
        const s = (objs[x.i] = new Set());
        for (const w of x.v) s.add(dec(w));
        return s;
      }
      default: {
        const o = (objs[x.i] = {});
        for (const k in x.v) o[k] = dec(x.v[k]);
        return o;
      }
    }
  };
  return dec(h);
}
