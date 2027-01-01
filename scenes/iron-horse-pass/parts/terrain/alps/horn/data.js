//
//
export const DATA = 'alps-horn-land.bin';
export const MASKS = ['snow', 'talus', 'flow', 'forest', 'ice', 'zone', 'wear'];
const MAGIC = 0x48524e34,
  Q = 4,
  HD = 64,
  GH = 32;
const msize = (g, m) => (g.full & (1 << m) ? g.nx * g.ny : (g.nx * g.ny) / 4);

export function pack(grids, extra) {
  let size = HD;
  for (const g of grids) {
    size += GH + g.nx * g.ny * 2;
    MASKS.forEach((_, m) => (size += msize(g, m)));
  }
  const out = new Uint8Array(size),
    dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, grids.length, true);
  extra.forEach((v, i) => dv.setFloat32(8 + i * 4, v, true));
  let o = HD;
  for (const g of grids) {
    const { nx, ny } = g,
      N = nx * ny;
    dv.setUint32(o, nx, true);
    dv.setUint32(o + 4, ny, true);
    [g.u0, g.v0, g.c].forEach((v, i) => dv.setFloat32(o + 8 + i * 4, v, true));
    dv.setUint32(o + 20, g.full || 0, true);
    o += GH;
    const v = new Int32Array(N);
    for (let k = 0; k < N; k++) v[k] = Math.round(g.h[k] * Q);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          pr = i && j ? v[k - 1] + v[k - nx] - v[k - nx - 1] : i ? v[k - 1] : j ? v[k - nx] : 0,
          d = v[k] - pr,
          z = d < 0 ? -2 * d - 1 : 2 * d;
        out[o + k] = z & 255;
        out[o + N + k] = z >> 8;
      }
    o += 2 * N;
    for (const m of MASKS) {
      out.set(g.M[m], o);
      o += g.M[m].length;
    }
  }
  return out;
}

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
export async function unpack(buf) {
  if (buf && buf.byteLength >= 8 && new DataView(buf).getUint32(0, true) === 0x57504c41) {
    const dv = new DataView(buf),
      hl = dv.getUint32(4, true),
      hd = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))),
      base = 8 + hl;
    const grids = await Promise.all(
      hd.grids.map(async (gm) => {
        const [hBuf, ...ms] = await Promise.all([
          new Response(
            new Blob([new Uint8Array(buf, base + gm.h[0], gm.h[1])])
              .stream()
              .pipeThrough(new DecompressionStream('gzip')),
          ).arrayBuffer(),
          ...MASKS.map(async (mn) => {
            const mm = gm.M[mn],
              px = await __decImg(new Uint8Array(buf, base + mm.b[0], mm.b[1]), mm.w, mm.h);
            const a = new Uint8Array(mm.w * mm.h);
            for (let i = 0; i < a.length; i++) a[i] = px[i * 4];
            return [mn, a];
          }),
        ]);
        const { nx, ny, u0, v0, c, full } = gm,
          N = nx * ny,
          b = new Uint8Array(hBuf),
          v = new Int32Array(N),
          h = new Float32Array(N);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const k = j * nx + i,
              z = b[k] | (b[N + k] << 8),
              d = z & 1 ? -((z + 1) >> 1) : z >> 1;
            v[k] = d + (i && j ? v[k - 1] + v[k - nx] - v[k - nx - 1] : i ? v[k - 1] : j ? v[k - nx] : 0);
            h[k] = v[k] / hd.Q;
          }
        return { nx, ny, u0, v0, c, full, h, M: Object.fromEntries(ms) };
      }),
    );
    return { extra: hd.extra, grids };
  }
  if (!buf || buf.byteLength < HD) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) return null;
  const extra = Array.from({ length: 12 }, (_, i) => dv.getFloat32(8 + i * 4, true)),
    grids = [];
  let o = HD;
  for (let q = 0; q < dv.getUint32(4, true); q++) {
    const nx = dv.getUint32(o, true),
      ny = dv.getUint32(o + 4, true),
      N = nx * ny;
    const [u0, v0, c] = [0, 1, 2].map((i) => dv.getFloat32(o + 8 + i * 4, true)),
      full = dv.getUint32(o + 20, true);
    o += GH;
    const b = new Uint8Array(buf, o, N * 2),
      v = new Int32Array(N),
      h = new Float32Array(N);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          z = b[k] | (b[N + k] << 8),
          d = z & 1 ? -((z + 1) >> 1) : z >> 1;
        v[k] = d + (i && j ? v[k - 1] + v[k - nx] - v[k - nx - 1] : i ? v[k - 1] : j ? v[k - nx] : 0);
        h[k] = v[k] / Q;
      }
    o += 2 * N;
    const M = {},
      g = { nx, ny, u0, v0, c, full, h, M };
    MASKS.forEach((m, i) => {
      const n = msize(g, i);
      M[m] = new Uint8Array(buf, o, n);
      o += n;
    });
    grids.push(g);
  }
  return { extra, grids };
}

//
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function ownW(u, v) {
  const r = Math.hypot(u, v),
    b = (Math.atan2(u, v) * 180) / Math.PI,
    k = r / 57.29578;
  const cor = ss(-16, -9, b) * (1 - ss(9, 15, b)),
    rIn = 2850 + (2050 - 2850) * cor;
  const outside = ss(10000, 11500, Math.max(Math.abs(u), Math.abs(v)));
  const dB = (52 - b) * k,
    d = Math.min((b + 40) * k + outside * 6000, dB, (r - rIn) * (1 + 0.6 * cor));
  return ss(30, 600, d) * ss(60, 900, dB);
}
