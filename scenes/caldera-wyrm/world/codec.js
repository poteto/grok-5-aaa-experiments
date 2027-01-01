export function parsePack(buf) {
  const u8 = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0, buf.byteLength);
  const L = new DataView(u8.buffer, u8.byteOffset, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + L)));
  const out = {};
  let o = 4 + L;
  for (const f of head.fields) {
    const N = f.w * f.h;
    if (f.raw) {
      const T = {
        f32: Float32Array,
        u32: Uint32Array,
        i16: Int16Array,
        u16: Uint16Array,
        i8: Int8Array,
        u8: Uint8Array,
      }[f.raw];
      out[f.name] = new T(u8.slice(o, o + N * T.BYTES_PER_ELEMENT).buffer);
      o += N * T.BYTES_PER_ELEMENT;
      o = (o + 3) & ~3;
      continue;
    }
    const w = f.w,
      h = f.h,
      prev = new Int32Array(w),
      A = new Float32Array(N),
      wide = f.bits === 16;
    const step = f.step,
      base = f.base,
      sq = f.enc === 'sq',
      ohi = o + N;
    if (wide) {
      if (sq) {
        let a = 0;
        for (let i = 0; i < w; i++) {
          let e = u8[o + i] | (u8[ohi + i] << 8);
          e = (e >>> 1) ^ -(e & 1);
          const q = (a + e) | 0;
          prev[i] = q;
          a = q;
          let v = q * step + base;
          A[i] = v * v * (v < 0 ? -1 : 1);
        }
        for (let j = 1; j < h; j++) {
          const row = j * w,
            orow = o + row,
            ohirow = ohi + row;
          let d = prev[0];
          let e0 = u8[orow] | (u8[ohirow] << 8);
          e0 = (e0 >>> 1) ^ -(e0 & 1);
          let a = (d + e0) | 0;
          prev[0] = a;
          let v0 = a * step + base;
          A[row] = v0 * v0 * (v0 < 0 ? -1 : 1);
          for (let i = 1; i < w; i++) {
            const b = prev[i];
            let e = u8[orow + i] | (u8[ohirow + i] << 8);
            e = (e >>> 1) ^ -(e & 1);
            const lo = a < b ? a : b,
              hi = a < b ? b : a;
            const p = d >= hi ? lo : d <= lo ? hi : a + b - d;
            const q = (p + e) | 0;
            prev[i] = q;
            d = b;
            a = q;
            let v = q * step + base;
            A[row + i] = v * v * (v < 0 ? -1 : 1);
          }
        }
      } else {
        let a = 0;
        for (let i = 0; i < w; i++) {
          let e = u8[o + i] | (u8[ohi + i] << 8);
          e = (e >>> 1) ^ -(e & 1);
          const q = (a + e) | 0;
          prev[i] = q;
          a = q;
          A[i] = q * step + base;
        }
        for (let j = 1; j < h; j++) {
          const row = j * w,
            orow = o + row,
            ohirow = ohi + row;
          let d = prev[0];
          let e0 = u8[orow] | (u8[ohirow] << 8);
          e0 = (e0 >>> 1) ^ -(e0 & 1);
          let a = (d + e0) | 0;
          prev[0] = a;
          A[row] = a * step + base;
          for (let i = 1; i < w; i++) {
            const b = prev[i];
            let e = u8[orow + i] | (u8[ohirow + i] << 8);
            e = (e >>> 1) ^ -(e & 1);
            const lo = a < b ? a : b,
              hi = a < b ? b : a;
            const p = d >= hi ? lo : d <= lo ? hi : a + b - d;
            const q = (p + e) | 0;
            prev[i] = q;
            d = b;
            a = q;
            A[row + i] = q * step + base;
          }
        }
      }
    } else if (sq) {
      let a = 0;
      for (let i = 0; i < w; i++) {
        let e = u8[o + i];
        e = (e >>> 1) ^ -(e & 1);
        const q = (a + e) | 0;
        prev[i] = q;
        a = q;
        let v = q * step + base;
        A[i] = v * v * (v < 0 ? -1 : 1);
      }
      for (let j = 1; j < h; j++) {
        const row = j * w,
          orow = o + row;
        let d = prev[0];
        let e0 = u8[orow];
        e0 = (e0 >>> 1) ^ -(e0 & 1);
        let a = (d + e0) | 0;
        prev[0] = a;
        let v0 = a * step + base;
        A[row] = v0 * v0 * (v0 < 0 ? -1 : 1);
        for (let i = 1; i < w; i++) {
          const b = prev[i];
          let e = u8[orow + i];
          e = (e >>> 1) ^ -(e & 1);
          const lo = a < b ? a : b,
            hi = a < b ? b : a;
          const p = d >= hi ? lo : d <= lo ? hi : a + b - d;
          const q = (p + e) | 0;
          prev[i] = q;
          d = b;
          a = q;
          let v = q * step + base;
          A[row + i] = v * v * (v < 0 ? -1 : 1);
        }
      }
    } else {
      let a = 0;
      for (let i = 0; i < w; i++) {
        let e = u8[o + i];
        e = (e >>> 1) ^ -(e & 1);
        const q = (a + e) | 0;
        prev[i] = q;
        a = q;
        A[i] = q * step + base;
      }
      for (let j = 1; j < h; j++) {
        const row = j * w,
          orow = o + row;
        let d = prev[0];
        let e0 = u8[orow];
        e0 = (e0 >>> 1) ^ -(e0 & 1);
        let a = (d + e0) | 0;
        prev[0] = a;
        A[row] = a * step + base;
        for (let i = 1; i < w; i++) {
          const b = prev[i];
          let e = u8[orow + i];
          e = (e >>> 1) ^ -(e & 1);
          const lo = a < b ? a : b,
            hi = a < b ? b : a;
          const p = d >= hi ? lo : d <= lo ? hi : a + b - d;
          const q = (p + e) | 0;
          prev[i] = q;
          d = b;
          a = q;
          A[row + i] = q * step + base;
        }
      }
    }
    o += (N * (wide ? 2 : 1) + 3) & ~3;
    out[f.name] = A;
    A.w = f.w;
    A.h = f.h;
  }
  return { meta: head.meta || {}, fields: out, list: head.fields };
}
