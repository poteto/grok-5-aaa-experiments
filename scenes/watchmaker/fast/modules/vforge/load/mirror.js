const bytes = (v) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
export function mirror(want) {
  const buf = new Map(),
    B = {};
  const S = {
    bindBuffer(t, b) {
      B[t] = b;
    },
    bindBufferBase(t, i, b) {
      B[t] = b;
      buf.delete(b);
    },
    bindBufferRange(t, i, b) {
      B[t] = b;
      buf.delete(b);
    },
    deleteBuffer(b) {
      buf.delete(b);
    },
    bufferData(t, v, u, ...more) {
      const b = B[t];
      if (!b) return;
      if (t === 0x8892 && !more.length && ArrayBuffer.isView(v) && want.has(v.byteLength)) buf.set(b, bytes(v).slice());
      else buf.delete(b);
    },
    bufferSubData(t, o, v, ...more) {
      const b = B[t],
        m = buf.get(b);
      if (!m) return;
      if (more.length || !ArrayBuffer.isView(v) || o + v.byteLength > m.length) buf.delete(b);
      else m.set(bytes(v), o);
    },
    copyBufferSubData(r, t) {
      buf.delete(B[t]);
    },
  };
  return {
    S,
    data(t, o, dst, off, len) {
      const m = t === 0x8892 && buf.get(B[t]);
      if (!m || !ArrayBuffer.isView(dst) || !dst.BYTES_PER_ELEMENT) return false;
      const e = dst.BYTES_PER_ELEMENT,
        a = (off || 0) * e,
        n = len ? len * e : dst.byteLength - a;
      if (o < 0 || o + n > m.length || a + n > dst.byteLength) return false;
      bytes(dst).set(m.subarray(o, o + n), a);
      return true;
    },
    clear() {
      buf.clear();
    },
  };
}
