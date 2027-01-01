const T = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, u8: Uint8Array };
const names = new Map(Object.entries(T).map(([k, v]) => [v, k]));
export function encode(spec) {
  const parts = [];
  let off = 0;
  const walk = (o) => {
    if (ArrayBuffer.isView(o)) {
      const r = { $t: names.get(o.constructor), o: off, n: o.length };
      parts.push([off, o]);
      off += (o.byteLength + 3) & ~3;
      return r;
    }
    if (Array.isArray(o)) return o.map(walk);
    if (o && typeof o === 'object') {
      const r = {};
      for (const k in o) if (typeof o[k] !== 'function' && o[k] !== undefined) r[k] = walk(o[k]);
      return r;
    }
    return o;
  };
  let js = new TextEncoder().encode(JSON.stringify(walk(spec)));
  const J = (js.length + 3) & ~3,
    buf = new ArrayBuffer(8 + J + off),
    u8 = new Uint8Array(buf);
  u8.set([70, 79, 88, 65]);
  new DataView(buf).setUint32(4, J, true);
  u8.fill(32, 8, 8 + J);
  u8.set(js, 8);
  for (const [o, a] of parts) u8.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), 8 + J + o);
  return u8;
}
export function decode(u8) {
  const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  const J = new DataView(buf).getUint32(4, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, J)), (k, v) =>
    v && v.$t ? new T[v.$t](buf, 8 + J + v.o, v.n) : v,
  );
}
