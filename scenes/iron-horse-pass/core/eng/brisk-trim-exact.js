//
import { register } from './brisk-trim.js';
const FILES = {
  'parts/terrain/range/gpu.js': [
    [
      'const m = n >> 1,\n    out = new Uint8Array(m * m * 4),\n    row = n * 4;',
      ' if (__bx.on && n > 1) { const __r = __bx.halve(src, n, n); if (__r) return __r; } const m = n >> 1,\n    out = new Uint8Array(m * m * 4),\n    row = n * 4;',
      569,
      '4xdni9g09pv1',
    ],
    [
      'const F = data.far,\n    M = data.mid,\n    D = data.detail,',
      ' if (__bx.on && !__bx.inner) return __bx.once(device, data, () => rangeBindEntries(device, data)); const F = data.far,\n    M = data.mid,\n    D = data.detail,',
      846,
      '9xtxyehp7a0q',
    ],
  ],
  'parts/train/hero/kit.js': [
    [
      'const w2 = Math.max(1, W >> 1),\n        h2 = Math.max(1, H >> 1),\n        o = new Uint8Array(w2 * h2 * 4);\n      if (m === n - 1) break;\n      for (let y = 0; y < h2; y++) {\n        const r0 = Math.min(H - 1, y * 2) * W,\n          r1 = Math.min(H - 1, y * 2 + 1) * W;\n        for (let x = 0; x < w2; x++) {\n          const x0 = Math.min(W - 1, x * 2),\n            x1 = Math.min(W - 1, x * 2 + 1);\n          for (let c = 0; c < 4; c++)\n            o[(y * w2 + x) * 4 + c] =\n              (d[(r0 + x0) * 4 + c] + d[(r0 + x1) * 4 + c] + d[(r1 + x0) * 4 + c] + d[(r1 + x1) * 4 + c] + 2) >> 2;\n        }\n      }\n      d = o;\n      W = w2;\n      H = h2;',
      ' if (__bx.on) { if (m === n - 1) break; const __r = __bx.halve(d, W, H); if (__r) { d = __r; W = Math.max(1, W >> 1); H = Math.max(1, H >> 1); continue; } } const w2 = Math.max(1, W >> 1),\n        h2 = Math.max(1, H >> 1),\n        o = new Uint8Array(w2 * h2 * 4);\n      if (m === n - 1) break;\n      for (let y = 0; y < h2; y++) {\n        const r0 = Math.min(H - 1, y * 2) * W,\n          r1 = Math.min(H - 1, y * 2 + 1) * W;\n        for (let x = 0; x < w2; x++) {\n          const x0 = Math.min(W - 1, x * 2),\n            x1 = Math.min(W - 1, x * 2 + 1);\n          for (let c = 0; c < 4; c++)\n            o[(y * w2 + x) * 4 + c] =\n              (d[(r0 + x0) * 4 + c] + d[(r0 + x1) * 4 + c] + d[(r1 + x0) * 4 + c] + d[(r1 + x1) * 4 + c] + 2) >> 2;\n        }\n      }\n      d = o;\n      W = w2;\n      H = h2;',
      647,
      '1n2jjl011s5yo2',
      1,
    ],
  ],
  'parts/plume/lobes.js': [
    [
      'for (const [px, py, pz, r, b0, A] of L) {',
      'for (const [px, py, pz, r, b0, A] of  (__bx.on && __bx.lay(L, N, H, G, k)) ? [] : L) {',
      813,
      '2uqeu513jui9v',
    ],
    [
      'const h = n >> 1,\n      nx = new Uint8Array(h * h * h * 4);',
      ' if (__bx.on) { cur = __bx.mip3(cur, n); n >>= 1; continue; } const h = n >> 1,\n      nx = new Uint8Array(h * h * h * 4);',
      464,
      'fgpiqjfles8n',
    ],
  ],
  'parts/terrain/flint/chisel/grain.js': [
    [
      'for (let y = 0; y < N; y++)\n      for (let x = 0; x < N; x++) {\n        const fx',
      ' const __n = __bx.on && __bx.grain(N, C, P, amp, ka, H, A) ? 0 : N; for (let y = 0; y <  __n ; y++)\n      for (let x = 0; x < N; x++) {\n        const fx',
      863,
      'y3j9s5gxz6lj',
    ],
  ],
  'parts/terrain/flint/render.js': [
    [
      'const G = 32,\n    key = new Uint16Array(nt),\n    order = new Uint32Array(G * G * G),\n    rank = new Uint16Array(G * G * G);\n  for (let i = 0; i < G * G * G; i++) order[i] = i;\n  const code = (i) => spread10(i % G) | (spread10(((i / G) | 0) % G) << 1) | (spread10((i / (G * G)) | 0) << 2);\n  const codes = Array.from(order, code);\n  order.sort((a, b) => codes[a] - codes[b]);\n  order.forEach((v, r) => (rank[v] = r));\n  ',
      'const G = 32,\n    key = new Uint16Array(nt),\n     rank = __bx.on ? __bx.mortonRank() : new Uint16Array (G * G * G) ;\n  if (!__bx.on) { const order = new Uint32Array (G * G * G);\n  for (let i = 0; i < G * G * G; i++) order[i] = i;\n  const code = (i) => spread10(i % G) | (spread10(((i / G) | 0) % G) << 1) | (spread10((i / (G * G)) | 0) << 2);\n  const codes = Array.from(order, code);\n  order.sort((a, b) => codes[a] - codes[b]);\n  order.forEach((v, r) => (rank[v] = r));\n   } ',
      419,
      '18dsz9pgjukcb',
      1,
    ],
  ],
};
let S;
const use = (k) => S.use(k);

//
let HB, HS;
function tables() {
  if (HB) return;
  HB = new Int32Array(65536);
  HS = new Uint8Array(65536);
  for (let i = 0; i < 65536; i++) {
    const s = i & 0x8000,
      e = (i >> 7) & 255,
      top = (i & 127) << 16;
    if (e < 103) {
      HB[i] = s;
      HS[i] = 31;
    } else if (e > 142) {
      HB[i] = s | 0x7bff;
      HS[i] = 31;
    } else if (e < 113) {
      const sh = 127 - e;
      HS[i] = sh;
      HB[i] = (s | ((0x800000 | top) >> sh)) - (top >> sh);
    } else {
      HS[i] = 13;
      HB[i] = s | ((e - 112) << 10);
    }
  }
}
function half(a) {
  if (!(a instanceof Float32Array)) return null;
  tables();
  const n = a.length,
    o = new Uint16Array(n),
    u = new Int32Array(a.buffer, a.byteOffset, n),
    B = HB,
    T = HS;
  for (let i = 0; i < n; i++) {
    const x = u[i],
      k = x >>> 16;
    o[i] = B[k] + ((x & 0x7fffff) >>> T[k]);
  }
  return o;
}
const f1 = new Float32Array(4),
  i1 = new Int32Array(f1.buffer);
const hv = (j) => {
  const x = i1[j],
    k = x >>> 16;
  return HB[k] + ((x & 0x7fffff) >>> HS[k]);
};

//
let eager = false;
function lazy(make, keys) {
  if (eager) return null;
  use('lazyLight');
  const o = {};
  const fill = () => {
    eager = true;
    let r;
    try {
      r = make();
    } finally {
      eager = false;
    }
    use('lazyLightUsed');
    for (const k of keys)
      Object.defineProperty(o, k, { value: r[k], writable: true, enumerable: true, configurable: true });
  };
  for (const k of keys)
    Object.defineProperty(o, k, {
      enumerable: true,
      configurable: true,
      get() {
        fill();
        return o[k];
      },
      set(v) {
        fill();
        o[k] = v;
      },
    });
  return o;
}

//
let LT, CT, KT;
function skyTables() {
  tables();
  if (LT) return;
  LT = Float32Array.from({ length: 256 }, (_, i) => (i ? 2 ** ((i / 255) * (7 - -8) + -8) : 0));
  CT = Float32Array.from({ length: 256 }, (_, i) => 2 ** ((i + 1.5 - 128) / 48));
  KT = Float32Array.from({ length: 8 }, (_, i) => 2 ** ((((i - 4) / 8) * 15) / 255));
}
const skyOk = (e, x, n, row) =>
  x && x.length === n && e.length === n * 3 && row > 0 && e instanceof Uint8Array && x instanceof Uint8Array;
function val(c) {
  const Y = LT[c & 255],
    r = Y * CT[(c >> 8) & 255],
    b = Y * CT[(c >> 16) & 255],
    k = KT[(c >> 24) ^ 4];
  f1[0] = r;
  f1[1] = Math.max(0, (4 * Y - r - b) / 2);
  f1[2] = b;
  f1[0] = f1[0] * k;
  f1[1] = f1[1] * k;
  f1[2] = f1[2] * k;
}
function decodeSky(e, x, n, row) {
  if (!skyOk(e, x, n, row)) return null;
  skyTables();
  use('sky');
  const o = new Float32Array(n * 3),
    fr = Math.fround,
    L = LT,
    C = CT,
    K = KT,
    n2 = 2 * n;
  for (let r0 = 0, j = 0; r0 < n; r0 += row) {
    const end = Math.min(r0 + row, n);
    let y = 0,
      a = 0,
      b = 0,
      q = 0,
      last = -1,
      R = 0,
      G = 0,
      B = 0;
    for (let i = r0; i < end; i++, j += 3) {
      y = (y + e[i]) & 255;
      a = (a + e[n + i]) & 255;
      b = (b + e[n2 + i]) & 255;
      q = (q + x[i]) & 7;
      const c = y | (a << 8) | (b << 16) | (q << 24);
      if (c !== last) {
        last = c;
        const Y = L[y],
          r = Y * C[a],
          bb = Y * C[b],
          k = K[q ^ 4];
        R = fr(r) * k;
        G = fr(Math.max(0, (4 * Y - r - bb) / 2)) * k;
        B = fr(bb) * k;
      }
      o[j] = R;
      o[j + 1] = G;
      o[j + 2] = B;
    }
  }
  return o;
}

//
class Sky {
  constructor(D, L, H) {
    const e = D.sky,
      x = D.skyx,
      row = D.w,
      n = D.w * D.rows,
      C = (this.C = new Int32Array(n)),
      n2 = 2 * n;
    for (let r = 0; r < n; r += row) {
      let y = 0,
        a = 0,
        b = 0,
        q = 0;
      for (let i = r, end = r + row; i < end; i++) {
        y = (y + e[i]) & 255;
        a = (a + e[n + i]) & 255;
        b = (b + e[n2 + i]) & 255;
        q = (q + x[i]) & 7;
        C[i] = y | (a << 8) | (b << 16) | (q << 24);
      }
    }
    this.W = D.w;
    this.H = H;
    this.rows = D.rows;
    this.old = L.sky;
    this.oW = L.W;
    this.oH = L.H;
    this.col = new Int32Array(D.w);
    for (let i = 0; i < D.w; i++) this.col[i] = Math.floor((i * L.W) / D.w);
    this.length = D.w * H * 3;
  }
  oldRow(j) {
    return Math.min(this.oH - 1, Math.floor((j * this.oH) / this.H)) * this.oW * 3;
  }
  floats() {
    const { W, H, rows, C, old, col } = this,
      o = new Float32Array(W * H * 3);
    let last = -1,
      r = 0,
      g = 0,
      b = 0;
    for (let i = 0, j = 0; i < C.length; i++, j += 3) {
      const c = C[i];
      if (c !== last) {
        val(c);
        last = c;
        r = f1[0];
        g = f1[1];
        b = f1[2];
      }
      o[j] = r;
      o[j + 1] = g;
      o[j + 2] = b;
    }
    for (let j = rows; j < H; j++) {
      const s = this.oldRow(j);
      for (let i = 0, q = j * W * 3; i < W; i++, q += 3) {
        const a = s + col[i] * 3;
        o[q] = old[a];
        o[q + 1] = old[a + 1];
        o[q + 2] = old[a + 2];
      }
    }
    return o;
  }
}
//
function shrink(W, H, get) {
  const w = 512,
    h = 256,
    o = new Float32Array(w * h * 3),
    fx = W / w,
    fy = H / h,
    sx = Math.max(1, Math.floor(fx / 4)),
    sy = Math.max(1, Math.floor(fy / 4));
  for (let j = 0; j < h / 2; j++)
    for (let i = 0; i < w; i++) {
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let y = Math.floor(j * fy); y < Math.floor((j + 1) * fy); y += sy)
        for (let x = Math.floor(i * fx); x < Math.floor((i + 1) * fx); x += sx) {
          get(x, y);
          r += f1[0];
          g += f1[1];
          b += f1[2];
          n++;
        }
      const q = (j * w + i) * 3;
      o[q] = r / n;
      o[q + 1] = g / n;
      o[q + 2] = b / n;
    }
  return o;
}
const codedSky = new WeakMap();
function airSky(L, D, eng, reskyEnv) {
  const H = D.h || L.H,
    n = D.w * D.rows;
  if (!skyOk(D.sky, D.skyx, n, D.w) || D.rows > H || !(L.sky instanceof Float32Array) || L.sky.length < L.W * L.H * 3)
    return false;
  skyTables();
  use('airSky');
  const K = new Sky(D, L, H);
  if (L.env && L.det && eng.params.read('air.env', 1) >= 0.5) {
    const B = shrink(D.w, H, (x, y) => {
      if (y < K.rows) val(K.C[y * K.W + x]);
      else {
        const a = K.oldRow(y) + K.col[x] * 3;
        f1[0] = K.old[a];
        f1[1] = K.old[a + 1];
        f1[2] = K.old[a + 2];
      }
    });
    eng.airEnv = reskyEnv(L.env, L.sky, L.W, L.H, B, 512, 256);
  }
  //
  const set = (v) => {
    codedSky.delete(L);
    Object.defineProperty(L, 'sky', { value: v, writable: true, enumerable: true, configurable: true });
  };
  Object.defineProperty(L, 'sky', {
    enumerable: true,
    configurable: true,
    get() {
      const v = K.floats();
      set(v);
      return v;
    },
    set,
  });
  codedSky.set(L, K);
  L.W = D.w;
  L.H = H;
  return true;
}
function rgbHalves(u, o32, from, to) {
  const B = HB,
    T = HS;
  for (let i = from * 3, j = 0, end = to * 3; i < end; i += 3, j += 2) {
    const x = u[i],
      y = u[i + 1],
      z = u[i + 2],
      kx = x >>> 16,
      ky = y >>> 16,
      kz = z >>> 16;
    o32[j] = (B[kx] + ((x & 0x7fffff) >>> T[kx])) | ((B[ky] + ((y & 0x7fffff) >>> T[ky])) << 16);
    o32[j + 1] = (B[kz] + ((z & 0x7fffff) >>> T[kz])) | 0x3c000000;
  }
}
//
function uploadSky(dev, L, tex) {
  const K = codedSky.get(L) || L.sky,
    W = L.W,
    H = L.H,
    coded = K instanceof Sky;
  if (!coded && (!(K instanceof Float32Array) || K.length < W * H * 3)) return null;
  if (coded && (K.W !== W || K.H !== H)) {
    L.sky = K.floats();
    return uploadSky(dev, L, tex);
  }
  tables();
  use('uploadSky');
  const t = tex(dev, null, [W, H]);
  const R = Math.max(1, Math.min(H, Math.floor(262144 / W))),
    buf = new Int32Array(W * R * 2),
    b16 = new Uint16Array(buf.buffer);
  const put = (j, r) =>
    dev.queue.writeTexture(
      { texture: t, origin: [0, j, 0] },
      r === R ? b16 : b16.subarray(0, W * r * 4),
      { bytesPerRow: W * 8, rowsPerImage: r },
      [W, r],
    );
  if (!coded) {
    const u = new Int32Array(K.buffer, K.byteOffset, K.length);
    for (let j = 0; j < H; j += R) {
      const r = Math.min(R, H - j);
      rgbHalves(u, buf, j * W, (j + r) * W);
      put(j, r);
    }
    return t;
  }
  const C = K.C,
    CK = new Int32Array(1 << 15).fill(-1),
    CA = new Int32Array(1 << 15),
    CB = new Int32Array(1 << 15);
  const ou = new Int32Array(K.old.buffer, K.old.byteOffset, K.old.length),
    rowb = new Int32Array(K.oW * 2),
    col = K.col;
  let last = -1,
    A = 0,
    B = 0,
    held = -1;
  for (let j = 0; j < H; j += R) {
    const r = Math.min(R, H - j);
    for (let y = j, q = 0; y < j + r; y++) {
      if (y < K.rows) {
        for (let i = y * W, end = i + W; i < end; i++, q += 2) {
          const c = C[i];
          if (c !== last) {
            last = c;
            const h = Math.imul(c, 0x9e3779b1) >>> 17;
            if (CK[h] !== c) {
              val(c);
              CK[h] = c;
              CA[h] = hv(0) | (hv(1) << 16);
              CB[h] = hv(2) | 0x3c000000;
            }
            A = CA[h];
            B = CB[h];
          }
          buf[q] = A;
          buf[q + 1] = B;
        }
      } else {
        const s = K.oldRow(y);
        if (s !== held) {
          held = s;
          rgbHalves(ou, rowb, s / 3, s / 3 + K.oW);
        }
        for (let i = 0; i < W; i++, q += 2) {
          const a = col[i] * 2;
          buf[q] = rowb[a];
          buf[q + 1] = rowb[a + 1];
        }
      }
    }
    put(j, r);
  }
  //
  const set = (v) =>
    Object.defineProperty(L, 'sky', { value: v, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(L, 'sky', {
    enumerable: true,
    configurable: true,
    get() {
      const v = K.floats();
      set(v);
      return v;
    },
    set,
  });
  return t;
}

//
function packField(parts, tot) {
  tables();
  const ft = [0, 1, 2].map(() => new Uint16Array(tot * 4)),
    [p, q, r] = ft,
    B = HB,
    T = HS;
  let o = 0;
  for (const a of parts) if (!(a instanceof Float32Array)) return null;
  for (const a of parts) {
    const cnt = a.length / 16,
      u = new Int32Array(a.buffer, a.byteOffset, a.length);
    for (let i = 0, s = 0, d = o * 4; i < cnt; i++, s += 16, d += 4) {
      let x, k;
      x = u[s];
      k = x >>> 16;
      p[d] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 1];
      k = x >>> 16;
      p[d + 1] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 2];
      k = x >>> 16;
      p[d + 2] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 4];
      k = x >>> 16;
      p[d + 3] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 8];
      k = x >>> 16;
      q[d] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 12];
      k = x >>> 16;
      q[d + 1] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 5];
      k = x >>> 16;
      q[d + 2] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 9];
      k = x >>> 16;
      q[d + 3] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 13];
      k = x >>> 16;
      r[d] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 6];
      k = x >>> 16;
      r[d + 1] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 10];
      k = x >>> 16;
      r[d + 2] = B[k] + ((x & 0x7fffff) >>> T[k]);
      x = u[s + 14];
      k = x >>> 16;
      r[d + 3] = B[k] + ((x & 0x7fffff) >>> T[k]);
    }
    o += cnt;
  }
  return ft;
}

//
function halve(src, w, h = w) {
  if (
    !(src instanceof Uint8Array || src instanceof Uint8ClampedArray) ||
    src.byteOffset & 3 ||
    src.length < w * h * 4 ||
    w < 1 ||
    h < 1
  )
    return null;
  const W = Math.max(1, w >> 1),
    H = Math.max(1, h >> 1),
    out = new Uint8Array(W * H * 4);
  const I = new Int32Array(src.buffer, src.byteOffset, w * h),
    O = new Int32Array(out.buffer);
  const M = 0x00ff00ff,
    R = 0x00020002,
    dx = w > 1 ? 1 : 0,
    dy = h > 1 ? w : 0;
  for (let j = 0, o = 0; j < H; j++) {
    for (let i = 0, k = j * 2 * w; i < W; i++, k += 2) {
      const a = I[k],
        b = I[k + dx],
        c = I[k + dy],
        d = I[k + dy + dx];
      const lo = ((a & M) + (b & M) + (c & M) + (d & M) + R) >>> 2,
        hi = (((a >>> 8) & M) + ((b >>> 8) & M) + ((c >>> 8) & M) + ((d >>> 8) & M) + R) << 6;
      O[o++] = (lo & M) | (hi & 0xff00ff00);
    }
  }
  return out;
}

//
const shared = new WeakMap();
function sig(data) {
  const F = data.far,
    M = data.mid,
    D = data.detail,
    A = [F.m0, F.m1, F.g0, F.g1, M.m0, M.m1, M.g0, M.g1, F.g2, D.px];
  let h = (F.nx * 31 + D.size * 7 + D.layers) | 0;
  for (const a of A) {
    if (!a || !a.length) return null;
    const st = (a.length / 2048) | 0 | 1;
    h = (Math.imul(h, 31) + a.length) | 0;
    for (let i = 0; i < a.length; i += st) h = (Math.imul(h, 31) + a[i]) | 0;
  }
  return { A, h };
}
function once(dev, data, make) {
  const run = () => {
    S.inner = true;
    try {
      return make();
    } finally {
      S.inner = false;
    }
  };
  let s = null;
  try {
    s = sig(data);
  } catch {}
  if (!s) return run();
  let L = shared.get(dev);
  if (!L) shared.set(dev, (L = []));
  let e = L.find((e) => e.h === s.h && e.A.every((a, i) => a === s.A[i]));
  if (e) use('sharedRange');
  else {
    e = { ...s, r: run() };
    L.push(e);
  }
  return e.r.map((x) => ({ ...x }));
}

//
function lay(L, N, H, G, k) {
  const W = new Int32Array(3 * N);
  for (let i = 0; i < 3 * N; i++) W[i] = i % N;
  for (let m = 0; m < L.length; m++) {
    const e = L[m],
      px = e[0],
      py = e[1],
      pz = e[2],
      r = e[3],
      b0 = e[4],
      A = e[5],
      ir = 1 / (r * r);
    const x0 = Math.floor(px - r),
      y0 = Math.floor(py - r),
      z0 = Math.floor(pz - r);
    for (let z = z0; z <= pz + r; z++) {
      const dz = z + 0.5 - pz,
        zz = dz * dz,
        iz = W[z + N] * N;
      if (zz * ir >= 1.000001) continue;
      for (let y = y0; y <= py + r; y++) {
        const dy = y + 0.5 - py,
          yy = dy * dy,
          iy = (iz + W[y + N]) * N;
        if ((yy + zz) * ir >= 1.000001) continue;
        for (let x = x0; x <= px + r; x++) {
          const dx = x + 0.5 - px,
            q = (dx * dx + yy + zz) * ir;
          if (q >= 1) continue;
          const i = iy + W[x + N],
            h = b0 + A * Math.sqrt(1 - q);
          if (h > H[i]) {
            H[i] = h;
            const g = i * 3;
            G[g] += k * (dx / r - G[g]);
            G[g + 1] += k * (dy / r - G[g + 1]);
            G[g + 2] += k * (dz / r - G[g + 2]);
          }
        }
      }
    }
  }
  use('lobes');
  return true;
}
function mip3(cur, n) {
  const h = n >> 1,
    nx = new Uint8Array(h * h * h * 4),
    I = new Int32Array(cur.buffer, cur.byteOffset, n * n * n),
    O = new Int32Array(nx.buffer);
  const M = 0x00ff00ff,
    r = n,
    s = n * n;
  for (let z = 0, o = 0; z < h; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0, k = (2 * z * n + 2 * y) * n; x < h; x++, k += 2) {
        const a = I[k],
          b = I[k + 1],
          c = I[k + r],
          d = I[k + r + 1],
          e = I[k + s],
          f = I[k + s + 1],
          g = I[k + s + r],
          q = I[k + s + r + 1];
        const lo = ((a & M) + (b & M) + (c & M) + (d & M) + (e & M) + (f & M) + (g & M) + (q & M)) >>> 3;
        const hi =
          (((a >>> 8) & M) +
            ((b >>> 8) & M) +
            ((c >>> 8) & M) +
            ((d >>> 8) & M) +
            ((e >>> 8) & M) +
            ((f >>> 8) & M) +
            ((g >>> 8) & M) +
            ((q >>> 8) & M)) <<
          5;
        O[o++] = (lo & M) | (hi & 0xff00ff00);
      }
  return nx;
}

//
function grain(N, C, P, amp, ka, H, A) {
  const cs = N / C,
    W = new Int32Array(C + 3);
  for (let i = -1; i <= C + 1; i++) W[i + 1] = ((i % C) + C) % C;
  for (let y = 0; y < N; y++) {
    const fy = y / cs,
      j = fy | 0;
    for (let x = 0; x < N; x++) {
      const fx = x / cs,
        i = fx | 0;
      let b1 = 9,
        b2 = 9,
        id = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const rw = W[j + dj + 1] * C,
          oy = j + dj;
        for (let di = -1; di <= 1; di++) {
          const k = (rw + W[i + di + 1]) * 4,
            dx = i + di + P[k] - fx,
            dy = oy + P[k + 1] - fy,
            d = dx * dx + dy * dy;
          if (d < b1) {
            b2 = b1;
            b1 = d;
            id = k;
          } else if (d < b2) b2 = d;
        }
      }
      const e = Math.min(1, (Math.sqrt(b2) - Math.sqrt(b1)) * 3);
      H[y * N + x] += amp * (P[id + 3] * 0.6 + e * 0.8 - 0.4);
      A[y * N + x] += ka * P[id + 2] * (0.6 + 0.4 * e) - (1 - e) * 0.3 * ka;
    }
  }
  use('grain');
  return true;
}

//
let RANK;
function mortonRank() {
  if (RANK) return RANK;
  const sp = (v) => {
    v &= 1023;
    v = (v | (v << 16)) & 0x030000ff;
    v = (v | (v << 8)) & 0x0300f00f;
    v = (v | (v << 4)) & 0x030c30c3;
    v = (v | (v << 2)) & 0x09249249;
    return v;
  };
  RANK = new Uint16Array(32768);
  for (let i = 0; i < 32768; i++) RANK[i] = sp(i & 31) | (sp((i >> 5) & 31) << 1) | (sp(i >> 10) << 2);
  return RANK;
}

S = register({
  name: 'exact',
  alias: '__bx',
  files: FILES,
  api: { half, lazy, decodeSky, airSky, uploadSky, packField, halve, once, lay, mip3, grain, mortonRank },
});
export default S;
