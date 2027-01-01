import { enrich } from './hide-veins.js';
import { addWingDetail } from './wing-detail.js';
export const TISSUE_FILES = ['wing-left.bin', 'wing-right.bin'];
const W = 1024,
  H = 640,
  N = W * H;

async function inflate(buf) {
  const u8 = ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf);
  if (u8[0] !== 0x1f || u8[1] !== 0x8b) return u8;
  return new Uint8Array(
    await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
}
class Rd {
  constructor(b) {
    this.b = b;
    this.d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    this.o = 0;
  }
  u8() {
    return this.b[this.o++];
  }
  u16() {
    const v = this.d.getUint16(this.o, true);
    this.o += 2;
    return v;
  }
  i16() {
    const v = this.d.getInt16(this.o, true);
    this.o += 2;
    return v;
  }
  f32() {
    const v = this.d.getFloat32(this.o, true);
    this.o += 4;
    return v;
  }
}

function plane(R, out) {
  const c = R.u8(),
    lo = R.f32(),
    sc = R.f32(),
    w = W / c,
    h = H / c,
    q = new Int32Array(w * h),
    f = new Float32Array(w * h),
    b = R.b;
  let o = R.o;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      let p = 0;
      if (x && y) {
        const l = q[i - 1],
          u = q[i - w],
          d = q[i - w - 1],
          mn = l < u ? l : u,
          mx = l < u ? u : l;
        p = d >= mx ? mn : d <= mn ? mx : l + u - d;
      } else if (x) p = q[i - 1];
      else if (y) p = q[i - w];
      q[i] = (p + b[o++]) & 255;
      f[i] = lo + q[i] * sc;
    }
  R.o = o;
  if (c === 1) {
    out.set(f);
    return out;
  }
  const row = new Float32Array(w + 2),
    half = c >> 1;
  for (let y = 0; y < H; y++) {
    const g = Math.min(h - 1, Math.max(0, (y + 0.5) / c - 0.5)),
      j = g | 0,
      t = g - j,
      r0 = j * w,
      r1 = Math.min(h - 1, j + 1) * w;
    for (let i = 0; i < w; i++) row[i + 1] = f[r0 + i] + (f[r1 + i] - f[r0 + i]) * t;
    row[0] = row[1];
    row[w + 1] = row[w];
    let k = y * W;
    for (let i = 0; i <= w; i++) {
      const a = row[i],
        d = (row[i + 1] - a) / c,
        s0 = i ? 0 : half,
        s1 = i < w ? c : half;
      let v = a + d * (s0 + 0.5);
      for (let s = s0; s < s1; s++) {
        out[k++] = v;
        v += d;
      }
    }
  }
  return out;
}

const lcg = (s) => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
function noise(out, R, f, amp) {
  const L = new Float32Array(f * f);
  for (let i = 0; i < L.length; i++) L[i] = (R() * 2 - 1) * amp;
  const xi = new Int32Array(256),
    xj = new Int32Array(256),
    xu = new Float32Array(256),
    row = new Float32Array(f);
  for (let x = 0; x < 256; x++) {
    const g = (x * f) / 256,
      i = g | 0,
      t = g - i;
    xi[x] = i;
    xj[x] = (i + 1) % f;
    xu[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < 256; y++) {
    const g = (y * f) / 256,
      j = g | 0,
      t0 = g - j,
      t = t0 * t0 * (3 - 2 * t0),
      a = j * f,
      b = ((j + 1) % f) * f;
    for (let i = 0; i < f; i++) row[i] = L[a + i] + (L[b + i] - L[a + i]) * t;
    for (let x = 0, o = y * 256; x < 256; x++) out[o + x] += row[xi[x]] + (row[xj[x]] - row[xi[x]]) * xu[x];
  }
  return out;
}
function normalize(a) {
  let m = 0,
    s = 0;
  for (let i = 0; i < a.length; i++) m += a[i];
  m /= a.length;
  for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2;
  s = 1 / Math.sqrt(s / a.length);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) * s;
  return a;
}
let cache;
function details() {
  if (cache) return cache;
  const R = lcg(90211);
  const grain = normalize(noise(noise(noise(new Float32Array(65536), R, 32, 1), R, 64, 0.8), R, 128, 0.6));
  const n = 16,
    cs = 256 / n,
    P = new Float32Array(n * n * 2),
    E = new Float32Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    P[2 * i] = R();
    P[2 * i + 1] = R();
  }
  for (let i = 0; i < E.length; i++) E[i] = R() < 0.3 ? 0 : 0.4 + 0.6 * R();
  const wa = normalize(noise(new Float32Array(65536), R, 16, 1)),
    wb = normalize(noise(new Float32Array(65536), R, 16, 1));
  const net = new Float32Array(65536);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const i = y * 256 + x,
        gx = (x + 3.5 * wa[i]) / cs + 32,
        gy = (y + 3.5 * wb[i]) / cs + 32,
        cx = gx | 0,
        cy = gy | 0;
      let d1 = 1e9,
        d2 = 1e9,
        i1 = 0,
        i2 = 0,
        ax = 0,
        ay = 0,
        bx = 0,
        by = 0;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const id = ((cy + j) & 15) * 16 + ((cx + k) & 15),
            px = cx + k + P[2 * id] - gx,
            py = cy + j + P[2 * id + 1] - gy,
            d = px * px + py * py;
          if (d < d1) {
            d2 = d1;
            i2 = i1;
            bx = ax;
            by = ay;
            d1 = d;
            i1 = id;
            ax = px;
            ay = py;
          } else if (d < d2) {
            d2 = d;
            i2 = id;
            bx = px;
            by = py;
          }
        }
      const e = ((d2 - d1) / (2 * Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2) + 1e-6)) * cs;
      if (e < 1.6) {
        const s = 1 - e / 1.6;
        net[i] = s * s * E[((i1 + i2) * 7 + ((i1 * i2) & 63)) & 1023];
      }
    }
  return (cache = { grain, net });
}

function stroke(D, n, xs, ys, rs, as, soft) {
  for (let s = 0; s < n - 1; s++) {
    const ax = xs[s],
      ay = ys[s],
      dx = xs[s + 1] - ax,
      dy = ys[s + 1] - ay,
      r0 = rs[s],
      dr = rs[s + 1] - r0,
      a0 = as[s],
      da = as[s + 1] - a0;
    const rm = Math.max(r0, rs[s + 1]) + 1,
      il = 1 / (dx * dx + dy * dy || 1e-6);
    const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - rm)),
      x1 = Math.min(W - 1, Math.ceil(Math.max(ax, ax + dx) + rm));
    const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - rm)),
      y1 = Math.min(H - 1, Math.ceil(Math.max(ay, ay + dy) + rm));
    const ady = Math.abs(dy),
      sl = ady > 1e-3 ? dx / dy : 0,
      hw = ady > 1e-3 ? (rm * Math.sqrt(1 / il)) / ady : 1e9;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - ay,
        cx = ax + py * sl,
        xa = Math.max(x0, Math.floor(cx - hw)),
        xb = Math.min(x1, Math.ceil(cx + hw));
      for (let x = xa, o = y * W + xa; x <= xb; x++, o++) {
        const px = x + 0.5 - ax;
        let t = (px * dx + py * dy) * il;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t,
          ey = py - dy * t,
          d2 = ex * ex + ey * ey,
          r = r0 + dr * t;
        let v;
        if (soft) {
          const q = d2 / (r * r);
          if (q >= 1) continue;
          v = (1 - q) * (1 - q);
        } else {
          if (d2 >= (r + 0.8) * (r + 0.8)) continue;
          const d = Math.sqrt(d2);
          v = (r + 0.6 - d) / (0.6 + 0.45 * r);
          if (v <= 0) continue;
          if (v > 1) v = 1;
          v = v * v * (3 - 2 * v);
        }
        v *= a0 + da * t;
        if (v > D[o]) D[o] = v;
      }
    }
  }
}

function cut(C, p) {
  const n = p.length / 2;
  let ya = H,
    yb = 0;
  for (let i = 0; i < n; i++) {
    ya = Math.min(ya, p[2 * i + 1]);
    yb = Math.max(yb, p[2 * i + 1]);
  }
  ya = Math.max(0, Math.floor(ya));
  yb = Math.min(H - 1, Math.ceil(yb));
  const acc = new Float32Array(W + 1);
  for (let y = ya; y <= yb; y++) {
    acc.fill(0);
    let any = false;
    for (let s = 0; s < 4; s++) {
      const sy = y + (s + 0.5) / 4,
        xs = [];
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ay = p[2 * j + 1],
          by = p[2 * i + 1];
        if (ay > sy !== by > sy) xs.push(p[2 * j] + ((sy - ay) / (by - ay)) * (p[2 * i] - p[2 * j]));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, xs[i]),
          b = Math.min(W, xs[i + 1]);
        if (b <= a) continue;
        any = true;
        for (let x = a | 0; x < b; x++) acc[x] += (Math.min(b, x + 1) - Math.max(a, x)) * 0.25;
      }
    }
    if (any) for (let x = 0; x < W; x++) if (acc[x] > 0) C[y * W + x] = Math.min(C[y * W + x], 1 - Math.min(1, acc[x]));
  }
}
function b8(v) {
  return v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;
}
function normals(h, L, k) {
  for (let y = 1; y < H - 1; y++)
    for (let o = y * W + 1, e = o + W - 2; o < e; o++) {
      const gx = (h[o - 1] - h[o + 1]) * k,
        gy = (h[o - W] - h[o + W]) * k,
        m = 127 / Math.sqrt(1 + gx * gx + gy * gy);
      L[o << 2] = (128.5 + gx * m) | 0;
      L[(o << 2) + 1] = (128.5 + gy * m) | 0;
    }
}

function compose(D, K, S, L0, L1, L2) {
  const [kGrain, kNet, kFib, kFibH, kVeinH, , , ox, oy, kGrainH, kFibR, kRel] = K,
    [TH, PG, GL, SC, HT, CR, NT, C, VE, FB] = S;
  const { grain, net } = D;
  for (let y = 0; y < H; y++) {
    const row = ((y + oy) & 255) << 8,
      row2 = ((y + oy + 97) & 255) << 8;
    for (let x = 0, o = y * W; x < W; x++, o++) {
      const q = o << 2,
        col = (x + ox) & 255,
        g = grain[row | col],
        g2 = grain[row2 | ((col + 131) & 255)];
      const th0 = TH[o],
        sc = SC[o],
        keep = 1 - 0.8 * sc,
        open = (1 - th0) * keep,
        fb = FB[o] * keep,
        ve = VE[o] * (1 - 0.7 * sc);
      const nt = net[row | col] * NT[o] * keep;
      L0[q] = b8(th0 + open * (kFib * fb + kGrain * g + 0.04 * nt));
      L0[q + 1] = b8(ve + kNet * nt + 0.05);
      L0[q + 2] = b8(PG[o] + 0.025 * g2 + 0.05 * fb);
      L0[q + 3] = b8(C[o]);
      L1[q + 2] = b8(GL[o] + 0.06 * g2);
      L1[q + 3] = b8(sc);
      L2[q + 2] = b8(0.5 + 0.5 * (kRel * HT[o] + kFibR * fb));
      L2[q + 3] = b8(0.5 + 0.5 * CR[o]);
      HT[o] += kFibH * fb + kVeinH * ve + kGrainH * g * (0.4 + th0);
    }
  }
}

function build(bytes, D, S, seed) {
  const R = new Rd(bytes);
  if (R.u16() !== 0x5759) throw new Error('tissue: bad data');
  const K = [];
  for (let i = 0; i < 12; i++) K.push(R.f32());
  const HT = S[4],
    CR = S[5],
    C = S[7],
    VE = S[8],
    FB = S[9];
  for (let i = 0; i < 7; i++) plane(R, S[i]);
  C.fill(1);
  VE.fill(0);
  FB.fill(0);
  for (let i = R.u16(); i > 0; i--) {
    const p = new Float32Array(R.u16() * 2);
    for (let k = 0; k < p.length; k++) p[k] = R.i16() / 8;
    cut(C, p);
  }
  const xs = new Float32Array(4096),
    ys = new Float32Array(4096),
    rs = new Float32Array(4096),
    as = new Float32Array(4096);
  for (let i = R.u16(); i > 0; i--) {
    const kind = R.u8(),
      n = R.u16();
    let x = R.i16(),
      y = R.i16();
    for (let k = 0; k < n; k++) {
      if (k) {
        const dx = (R.u8() << 24) >> 24;
        if (dx === -128) {
          x += R.i16();
          y += R.i16();
        } else {
          x += dx * 2;
          y += ((R.u8() << 24) >> 24) * 2;
        }
      }
      xs[k] = x / 8;
      ys[k] = y / 8;
      const r = R.u8();
      let rr = 0.3 + r * r * 0.0012,
        a = R.u8() / 255;
      const mn = kind ? 1.3 : 0.7;
      if (rr < mn) {
        a *= rr / mn;
        rr = mn;
      }
      rs[k] = rr;
      as[k] = a;
    }
    stroke(kind ? FB : VE, n, xs, ys, rs, as, kind);
  }
  enrich(S, W, H, stroke, seed);
  const L0 = new Uint8Array(N * 4),
    L1 = new Uint8Array(N * 4),
    L2 = new Uint8Array(N * 4);
  new Uint32Array(L1.buffer).fill(0x00008080);
  new Uint32Array(L2.buffer).fill(0x80808080);
  compose(D, K, S, L0, L1, L2);
  normals(HT, L1, K[5]);
  normals(CR, L2, K[6]);
  return [L0, L1, L2];
}

export const TISSUE_W = W,
  TISSUE_H = H;
export async function buildOneWing(buf, seed) {
  const bytes = await inflate(buf);
  const D = details(),
    S = Array.from({ length: 10 }, () => new Float32Array(N));
  return build(bytes, D, S, seed);
}

export async function buildTissue(load) {
  return addWingDetail(await buildTissue0(load));
}
async function buildTissue0(load) {
  const pending = Promise.all(
    TISSUE_FILES.map(async (n) => inflate(await (typeof load === 'function' ? load(n) : load[n]))),
  );
  const D = details(),
    S = Array.from({ length: 10 }, () => new Float32Array(N));
  const [l, r] = (await pending).map((b, i) => build(b, D, S, 101 + i * 977));
  return { w: W, h: H, layers: [l[0], r[0], l[1], r[1], l[2], r[2]] };
}
