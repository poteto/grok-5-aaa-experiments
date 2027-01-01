export const WL = 5;
function inv1(a, o, st, n, t) {
  const h = n >> 1,
    m = n - 1;
  for (let i = 0; i < h; i++) {
    t[2 * i] = a[o + i * st];
    t[2 * i + 1] = a[o + (h + i) * st];
  }
  for (let i = 0; i < n; i += 2) t[i] -= (t[(i - 1) & m] + t[i + 1] + 2) >> 2;
  for (let i = 1; i < n; i += 2) t[i] += (t[i - 1] + t[(i + 1) & m]) >> 1;
  for (let i = 0; i < n; i++) a[o + i * st] = t[i];
}
export function bands(n) {
  const b = [{ x: 0, y: 0, s: n >> WL, l: WL }];
  for (let l = WL - 1; l >= 0; l--) {
    const s = n >> (l + 1);
    b.push({ x: s, y: 0, s, l }, { x: 0, y: s, s, l }, { x: s, y: s, s, l: l - 0.5 });
  }
  return b;
}
export const stepOf = (q, l) => (l === WL ? 1 : q * Math.pow(0.62, l));

export function unpack(buf) {
  const u8 = new Uint8Array(buf),
    L = new DataView(buf, 0, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + L)));
  let o = 4 + L;
  const get = () => {
    let v = u8[o++],
      s = 7,
      r = v & 127;
    while (v & 128) {
      v = u8[o++];
      r |= (v & 127) << s;
      s += 7;
    }
    return (r >>> 1) ^ -(r & 1);
  };
  const out = {};
  for (const P of head.planes) {
    const n = P.n,
      a = new Int32Array(n * n),
      t = new Int32Array(n);
    for (const B of bands(n)) {
      const st = stepOf(P.q, B.l);
      let prev = 0;
      for (let j = 0; j < B.s; j++) {
        let row = prev;
        for (let i = 0; i < B.s; i++) {
          const k = (B.y + j) * n + B.x + i;
          let c = get();
          if (B.l === WL) {
            c += row;
            row = c;
            if (!i) prev = c;
            a[k] = c;
          } else a[k] = Math.round(c * st);
        }
      }
    }
    for (let l = WL - 1; l >= 0; l--) {
      const m = n >> l;
      for (let i = 0; i < m; i++) inv1(a, i, n, m, t);
      for (let j = 0; j < m; j++) inv1(a, j * n, 1, m, t);
    }
    const f = new Float32Array(n * n);
    for (let k = 0; k < f.length; k++) f[k] = a[k] / 1024;
    f.n = n;
    out[P.name] = f;
  }
  return { meta: head.meta, planes: out };
}
