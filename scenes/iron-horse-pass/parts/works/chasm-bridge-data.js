//
//

export const AW = 1024,
  MAGIC = 0x43424b34;
//
export const NB = 64,
  BW = 512,
  BH = 32,
  BLEN = 8,
  BWID = 0.4;
export const B0 = 0,
  B1 = (NB / 2) * BH,
  B2 = B1 + ((NB / 4) * BH) / 2,
  B3 = B2 + ((NB / 8) * BH) / 4;
//
export const E0 = B3,
  EW = 1024,
  EH = 256;
//
export const R0 = E0 + EH,
  RS = 512,
  RLEN = 9;
//
export const SW = 16,
  SH = 4,
  SPER = AW / SW,
  SMAX = 64 * 256,
  S0 = R0 + RS;

//
//
//
export const XMAGIC = 0x53504e31,
  SEG = 8,
  REC = 24 + 2 * SEG;
//
export const SHN = 16;
export const HN = 12,
  HW = 1024,
  HH = 64,
  HLEN = 8,
  HWID = 0.4,
  TILT = 1.2;
export const H1 = HN * HH,
  H2 = H1 + ((HN / 2) * HH) / 2,
  HLAYER = H2 + ((HN / 4) * HH) / 4;

//
export const FS_ = 1.0,
  FD = 1.0,
  FL = 1.25,
  NS = 264,
  ND = 64,
  NL = 24,
  S_0 = -54,
  L_0 = -15;
export const fieldIndex = (i, j, k) => ((k * ND + j) * NS + i) * 4;
const ROW = NS * 4,
  SLAB = NS * ND * 4;

/*                                                        */
export function fieldAt(F, s, d, l, out) {
  let x = (s - S_0) / FS_ - 0.5,
    y = d / FD - 0.5,
    z = (l - L_0) / FL - 0.5;
  x = x < 0 ? 0 : x > NS - 1.001 ? NS - 1.001 : x;
  y = y < 0 ? 0 : y > ND - 1.001 ? ND - 1.001 : y;
  z = z < 0 ? 0 : z > NL - 1.001 ? NL - 1.001 : z;
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    u = x - i,
    v = y - j,
    w = z - k;
  const a = (k * ND + j) * ROW + i * 4,
    b = a + ROW,
    c = a + SLAB,
    e = c + ROW;
  const w00 = ((1 - u) * (1 - v) * (1 - w)) / 255,
    w10 = (u * (1 - v) * (1 - w)) / 255,
    w01 = ((1 - u) * v * (1 - w)) / 255,
    w11 = (u * v * (1 - w)) / 255;
  const x00 = ((1 - u) * (1 - v) * w) / 255,
    x10 = (u * (1 - v) * w) / 255,
    x01 = ((1 - u) * v * w) / 255,
    x11 = (u * v * w) / 255;
  for (let q = 0; q < 4; q++)
    out[q] =
      F[a + q] * w00 +
      F[a + 4 + q] * w10 +
      F[b + q] * w01 +
      F[b + 4 + q] * w11 +
      F[c + q] * x00 +
      F[c + 4 + q] * x10 +
      F[e + q] * x01 +
      F[e + 4 + q] * x11;
  return out;
}

/*                                                                                               */
export const jointKey = (p) => {
  let h = 2166136261;
  for (let i = 0; i < 3; i++) h = Math.imul(h ^ Math.round(p.c[i] * 10), 16777619);
  h = Math.imul(h ^ Math.round(p.L * 20), 16777619);
  h = Math.imul(h ^ (Math.round(p.ax[0] * 8) * 289 + Math.round(p.ax[1] * 8) * 17 + Math.round(p.ax[2] * 8)), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
};
/*                                                                 */
export const jointZone = (K, s, up) => s > K.T0 - 40 && s < K.T1 + 16 && up > -30;

/*                                                                                                     */
export function unpack(raw) {
  raw = __fsv(raw);
  const H = new Uint32Array(raw, 0, 4);
  if (H[0] !== MAGIC || H[1] !== S0 || H[2] !== NS * ND * NL) return null;
  let o = 16;
  const take = (n) => {
    const a = new Uint8Array(raw, o, n);
    o += n;
    return a;
  };
  const atlas = take(AW * S0 * 4),
    field = take(NS * ND * NL * 4);
  const J = new Uint32Array(raw, o, H[3]);
  //
  const joints = new Map();
  for (let i = 0; i < J.length;) {
    const n = J[i + 1];
    joints.set(J[i], J.subarray(i + 2, i + 2 + n));
    i += 2 + n;
  }
  o += H[3] * 4;
  const sim = new Map(),
    cast = new Map();
  let relief = null;
  if (raw.byteLength >= o + 16) {
    const X = new Uint32Array(raw, o, 4);
    o += 16;
    if (X[0] === XMAGIC) {
      const R = take(X[1]),
        dv = new DataView(raw, R.byteOffset, R.byteLength);
      for (let i = 0; i + 4 + REC <= R.length; i += 4 + REC)
        sim.set(dv.getUint32(i, true), R.subarray(i + 4, i + 4 + REC));
      if (X[2] === 2 * HLAYER) relief = take(X[2] * AW * 4);
      if (X[3] && o + X[3] <= raw.byteLength) {
        const R2 = take(X[3]),
          d2 = new DataView(raw, R2.byteOffset, R2.byteLength);
        for (let i = 0; i + 4 + 2 * SHN <= R2.length; i += 4 + 2 * SHN)
          cast.set(d2.getUint32(i, true), R2.subarray(i + 4, i + 4 + 2 * SHN));
      }
    }
  }
  return { atlas, weather: atlas.subarray(E0 * AW * 4, (E0 + EH) * AW * 4), field, joints, sim, relief, cast };
}

let DATA = null;
export const skinData = () => DATA;

async function load() {
  try {
    let raw = globalThis.SKIN_RAW; //
    if (raw) raw = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    else {
      const url = new URL('../../assets/works-chasm-skin.bin', import.meta.url);
      if (url.protocol === 'file:') return null;
      const r = await fetch(url);
      if (!r.ok) return null;
      raw = await r.arrayBuffer();
    }
    if (new DataView(raw).getUint32(0, true) === 0x57534243) {
      async function __decImg(b, w, h) {
        const ty =
          b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
        const im = await createImageBitmap(new Blob([b], { type: ty }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });
        const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        im.close();
        return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
      }
      async function __decTiled(b, live, ca, cols, tw, th, w, h) {
        const out = new Uint8Array(w * h * 4);
        for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
        if (!live.length) return out;
        const px = await __decImg(b, tw, th);
        live.forEach((c, idx) => {
          const ox = (idx % cols) * w,
            oy = ((idx / cols) | 0) * h;
          for (let y = 0; y < h; y++) {
            const src = ((oy + y) * tw + ox) * 4,
              dst = y * w * 4 + c;
            for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
          }
        });
        return out;
      }
      async function __decSplit(rgbB, aB, ca, w, h) {
        if (aB) {
          const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
          for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
          return r;
        }
        const r = await __decImg(rgbB, w, h);
        if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
        return r;
      }
      const dv = new DataView(raw),
        hl = dv.getUint32(4, true),
        hd = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, hl))),
        base = 8 + hl;
      const sl = (r) => (r ? new Uint8Array(raw, base + r[0], r[1]) : null);
      const decT = (m, w, h) => (m ? __decTiled(sl(m.b), m.live, m.ca, m.cols, m.tw, m.th, w, h) : null);
      const fw = 6 * NS,
        fh = 4 * ND;
      const [atlas, relief, fldTiled, mBuf] = await Promise.all([
        decT(hd.atlas, AW, hd.H[1]),
        decT(hd.relief, AW, hd.X[2]),
        decT(hd.field, fw, fh),
        new Response(new Blob([sl(hd.meta)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      ]);
      const field = new Uint8Array(NS * ND * NL * 4);
      for (let k = 0; k < NL; k++) {
        const ox = (k % 6) * NS,
          oy = ((k / 6) | 0) * ND,
          dBase = k * NS * ND * 4;
        for (let y = 0; y < ND; y++)
          field.set(fldTiled.subarray(((oy + y) * fw + ox) * 4, ((oy + y) * fw + ox + NS) * 4), dBase + y * NS * 4);
      }
      const jLen = hd.H[3] * 4,
        J = new Uint32Array(mBuf, 0, hd.H[3]),
        joints = new Map();
      for (let i = 0; i < J.length;) {
        const n = J[i + 1];
        joints.set(J[i], J.subarray(i + 2, i + 2 + n));
        i += 2 + n;
      }
      const sim = new Map(),
        cast = new Map();
      const R = new Uint8Array(mBuf, jLen, hd.X[1]),
        dv1 = new DataView(mBuf, jLen, hd.X[1]);
      for (let i = 0; i + 4 + REC <= R.length; i += 4 + REC)
        sim.set(dv1.getUint32(i, true), R.subarray(i + 4, i + 4 + REC));
      if (hd.X[3]) {
        const R2 = new Uint8Array(mBuf, jLen + hd.X[1], hd.X[3]),
          dv2 = new DataView(mBuf, jLen + hd.X[1], hd.X[3]);
        for (let i = 0; i + 4 + 2 * SHN <= R2.length; i += 4 + 2 * SHN)
          cast.set(dv2.getUint32(i, true), R2.subarray(i + 4, i + 4 + 2 * SHN));
      }
      return { atlas, weather: atlas.subarray(E0 * AW * 4, (E0 + EH) * AW * 4), field, joints, sim, relief, cast };
    }
    const u = new Uint8Array(raw, 0, 2);
    if (u[0] === 0x1f && u[1] === 0x8b)
      raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return unpack(raw);
  } catch (e) {
    return null;
  }
}
if (!globalThis.BRIDGE_BAKE) DATA = await load();
function __fsv(buf) {
  const u = new Uint8Array(buf),
    L = u.length,
    v = new DataView(buf),
    M = 0x31565346;
  if (L < 24 || v.getUint32(0, true) !== M || v.getUint32(L - 4, true) !== M) return buf;
  const g = (i) => v.getUint32(i, true),
    len = g(L - 12),
    n = g(L - 8),
    out = buf.slice(0, len),
    o = new Uint8Array(out);
  new DataView(out).setUint32(0, g(L - 16), true);
  for (let r = 0, t = L - 16 - n * 20; r < n; r++, t += 20) {
    const at = g(t),
      c = g(t + 8),
      w = g(t + 12),
      m = g(t + 16),
      N = g(t + 4) / c,
      W = w * c;
    for (let k = 0; k < c; k++) {
      let s = at + k * N,
        d = at + k;
      for (let y = 0; y < N; y += w) {
        if (m === 3) for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        else if (m === 0) {
          if (y) for (let x = 0; x < w; x++, d += c) o[d] = o[d - W] + u[s++];
          else for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        } else if (m === 1 || !y) {
          let a = 0;
          for (let x = 0; x < w; x++, d += c) o[d] = a = (a + u[s++]) & 255;
        } else {
          let q = o[d - W],
            a = (o[d] = (q + u[s++]) & 255);
          d += c;
          for (let x = 1; x < w; x++, d += c) {
            const b = o[d - W],
              lo = a < b ? a : b,
              hi = a < b ? b : a;
            let p = a + b - q;
            p = p < lo ? lo : p > hi ? hi : p;
            o[d] = a = (p + u[s++]) & 255;
            q = b;
          }
        }
      }
    }
  }
  return out;
}
