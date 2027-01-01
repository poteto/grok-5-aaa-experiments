export const GW = 14;

export function octDec(x, y) {
  let z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
export function rgb9e5(r, g, b) {
  const M = 65408;
  r = Math.min(M, Math.max(0, r));
  g = Math.min(M, Math.max(0, g));
  b = Math.min(M, Math.max(0, b));
  const m = Math.max(r, g, b);
  if (m < 1e-8) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(m))) + 16;
  let d = Math.pow(2, e - 24);
  if (Math.floor(m / d + 0.5) === 512) {
    d *= 2;
    e++;
  }
  return (Math.floor(r / d + 0.5) | (Math.floor(g / d + 0.5) << 9) | (Math.floor(b / d + 0.5) << 18) | (e << 27)) >>> 0;
}
export const IRR_MAX = 64,
  IRR_Q = 1023;
export const decIrr = (q) => (2 ** ((q / IRR_Q) * 16) - 1) * (IRR_MAX / 65535);

let IRR = null;

export function decode(buf) {
  const u8 = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
  let off = 4 + hl;
  const nv = H.nv,
    ni = H.ni;
  const s16 = () => {
    const o = new Int32Array(nv);
    let p = 0;
    const lo = off,
      hi = off + nv;
    for (let i = 0; i < nv; i++) {
      const z = u8[lo + i] | (u8[hi + i] << 8);
      p = (p + ((z >>> 1) ^ -(z & 1))) & 0xffff;
      o[i] = p;
    }
    off += nv * 2;
    return o;
  };
  const s8 = () => {
    const o = new Uint8Array(nv);
    let p = 0;
    for (let i = 0; i < nv; i++) {
      p = (p + u8[off + i]) & 255;
      o[i] = p;
    }
    off += nv;
    return o;
  };
  const gb = new ArrayBuffer(Math.max(1, nv) * GW * 4),
    U = new Uint32Array(gb),
    F = new Float32Array(gb);
  const px = s16(),
    py = s16(),
    pz = s16();
  for (const c of H.chunks) {
    const [x, y, z] = c.o,
      q = c.q;
    for (let i = c.v0, e = c.v0 + c.nv; i < e; i++) {
      const o = i * GW;
      F[o] = x + px[i] * q;
      F[o + 1] = y + py[i] * q;
      F[o + 2] = z + pz[i] * q;
    }
  }
  const nx = s16(),
    ny = s16();
  for (let i = 0; i < nv; i++) U[i * GW + 3] = ((nx[i] << 4) & 0xffff) | (((ny[i] << 4) & 0xffff) << 16);
  const uu = s16(),
    uv = s16();
  const cr = s8(),
    cg = s8(),
    cb = s8(),
    mt = s8();
  const K = new Float64Array(256),
    B = new Float64Array(256);
  for (let m = 0; m < 256; m++) {
    const atl = H.atlasMats.includes(m),
      cu = m >= 64;
    K[m] = atl ? 1 / 65535 : cu ? 1 / 4096 : 1 / 1024;
    B[m] = atl ? 0 : cu ? 8 : 16;
  }
  for (let i = 0; i < nv; i++) {
    const o = i * GW,
      m = mt[i],
      k = K[m],
      b = B[m];
    F[o + 4] = uu[i] * k - b;
    F[o + 5] = uv[i] * k - b;
    U[o + 6] = cr[i] | (cg[i] << 8) | (cb[i] << 16) | (m << 24);
  }
  const pack4 = (w) => {
    const a = off,
      b = a + nv,
      c = b + nv,
      d = c + nv;
    let pa = 0,
      pb = 0,
      pc = 0,
      pd = 0;
    for (let i = 0, o = w; i < nv; i++, o += GW) {
      pa = (pa + u8[a + i]) & 255;
      pb = (pb + u8[b + i]) & 255;
      pc = (pc + u8[c + i]) & 255;
      pd = (pd + u8[d + i]) & 255;
      U[o] = pa | (pb << 8) | (pc << 16) | (pd << 24);
    }
    off += nv * 4;
  };
  pack4(7);
  pack4(8);
  const ax = s16(),
    aux = H.aux;
  for (let i = 0; i < nv; i++) F[i * GW + 9] = aux[ax[i]] ?? 0;
  const ir = s16(),
    ig = s16(),
    ib = s16();
  const L = (IRR ||= Float64Array.from({ length: IRR_Q + 1 }, (_, q) => decIrr(q)));
  let lr = -1,
    lg = -1,
    lb = -1,
    lw = 0;
  for (let i = 0; i < nv; i++) {
    const r = ir[i],
      g = ig[i],
      b = ib[i];
    if (r !== lr || g !== lg || b !== lb) {
      lr = r;
      lg = g;
      lb = b;
      lw = (r | g | b) <= IRR_Q ? rgb9e5(L[r], L[g], L[b]) : rgb9e5(decIrr(r), decIrr(g), decIrr(b));
    }
    U[i * GW + 10] = lw;
  }
  pack4(11);
  pack4(12);
  const I = new Uint32Array(ni);
  let hw = 0,
    at = off;
  for (let i = 0; i < ni; i++) {
    let b = u8[at++],
      v = b & 127;
    if (b & 128) {
      let s = 7;
      do {
        b = u8[at++];
        v |= (b & 127) << s;
        s += 7;
      } while (b & 128);
    }
    const x = hw - v;
    I[i] = x;
    if (x >= hw) hw = x + 1;
  }
  return { H, U, F, I, nv, ni, tail: H.tail ? u8.slice(u8.length - H.tail) : null };
}
