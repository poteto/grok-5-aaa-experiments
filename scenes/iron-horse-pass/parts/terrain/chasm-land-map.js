import { trimFloor } from './scarp4/scarp-alt-ground.js';
import { pinRelief } from './scarp4/mix-drop-fit.js';
//
import { clamp, sat, ss, blur } from './ledge/kit.js';
import { readCrags, cragSlopes } from './flint-gorge-crag.js';

export const FILE = 'terrain-chasm-rock.bin',
  SHEET_FILE = 'terrain-flint-p4gorge.bin';

function uncode(buf, o, W, H, Q, RANGE, n = 1) {
  const N = W * H,
    lo = new Uint8Array(buf, o, N),
    hi = new Uint8Array(buf, o + N, N),
    tp = n > 1 ? new Uint8Array(buf, o + 2 * N, N) : null;
  const q = new Int32Array(N),
    h = new Float32Array(N);
  for (let j = 0; j < H; j++) {
    const row = j * W;
    for (let i = 0; i < W; i++) {
      const k = row + i;
      let p;
      if (i && j) {
        const a = q[k - 1],
          b = q[k - W],
          c = q[k - W - 1],
          ab = a < b ? a : b,
          ba = a < b ? b : a;
        p = a + b - c;
        p = p < ab ? ab : p > ba ? ba : p;
      } else p = i ? q[k - 1] : j ? q[k - W] : 0;
      const z = lo[k] | (hi[k] << 8) | (tp ? tp[k] << 16 : 0);
      q[k] = p + (z & 1 ? -((z + 1) >> 1) : z >> 1);
      h[k] = (q[k] * Q) / n - RANGE;
    }
  }
  return h;
}
//
function unplane(buf, o, W, H, Q, RANGE) {
  const N = W * H,
    lo = new Uint8Array(buf, o, N),
    hi = new Uint8Array(buf, o + N, N),
    q = new Int32Array(W),
    h = new Float32Array(N);
  for (let j = 0; j < H; j++) {
    const row = j * W;
    let a = 0,
      c = 0;
    for (let i = 0; i < W; i++) {
      const k = row + i,
        b = q[i],
        z = lo[k] | (hi[k] << 8);
      a = a + b - c + ((z >>> 1) ^ -(z & 1));
      q[i] = a;
      c = b;
      h[k] = a * Q - RANGE;
    }
  }
  return h;
}
function pyramid(h, W, H, n) {
  const lv = [{ W, H, h }];
  for (let l = 1; l < n; l++) {
    const s = lv[l - 1],
      w = s.W >> 1,
      hh = s.H >> 1,
      d = new Float32Array(w * hh),
      A = s.h;
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        const k = 2 * j * s.W + 2 * i;
        d[j * w + i] = 0.25 * (A[k] + A[k + 1] + A[k + s.W] + A[k + s.W + 1]);
      }
    lv.push({ W: w, H: hh, h: d });
  }
  return lv;
}
function sampler(lv, px, wrapV) {
  return (u, v, l = 0) => {
    const L = lv[l],
      s = 1 / (px * (1 << l)),
      W = L.W,
      H = L.H,
      A = L.h;
    let fx = u * s - 0.5,
      fy = v * s - 0.5;
    fx -= Math.floor(fx / W) * W;
    let j1;
    if (wrapV) {
      fy -= Math.floor(fy / H) * H;
      j1 = (fy | 0) + 1;
      if (j1 >= H) j1 = 0;
    } else {
      fy = fy < 0 ? 0 : fy > H - 1.001 ? H - 1.001 : fy;
      j1 = (fy | 0) + 1;
    }
    let i = fx | 0,
      j = fy | 0;
    if (i >= W) i = 0;
    if (j >= H) j = 0;
    const a = fx - (fx | 0),
      b = fy - (fy | 0),
      i1 = i + 1 === W ? 0 : i + 1,
      k = j * W,
      k1 = j1 * W;
    return (A[k + i] * (1 - a) + A[k + i1] * a) * (1 - b) + (A[k1 + i] * (1 - a) + A[k1 + i1] * a) * b;
  };
}

//
export function decode(buf) {
  buf = __fsv(buf);
  const hl = new DataView(buf).getUint32(0, true),
    hd = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const { W, H, px, Q, RANGE } = hd,
    N = W * H;
  let o = 4 + hl;
  const h = unplane(buf, o, W, H, Q, RANGE);
  o += 2 * N;
  const R = { W, H, px, h, Wm: W * px, Hm: H * px, w2: W >> 1, h2: H >> 1, broad: hd.broad };
  for (const n of hd.planes) {
    R[n] = new Uint8Array(buf, o, N >> 2);
    o += N >> 2;
  }
  //
  R.lv = pyramid(h, W, H, 6);
  R.at = sampler(R.lv, px, true);
  R.att = (A, u, v) => {
    const s = 0.5 / px;
    let i = Math.floor(u * s) % R.w2;
    if (i < 0) i += R.w2;
    let j = Math.floor(v * s) % R.h2;
    if (j < 0) j += R.h2;
    return A[j * R.w2 + i] / 255;
  };
  //
  const bh = uncode(buf, o, hd.BW, hd.BH, hd.BQ, RANGE, 16),
    blv = [null, null, ...pyramid(bh, hd.BW, hd.BH, 2)];
  //
  blv.push({ W: blv[3].W, H: blv[3].H, h: blur(blv[3].h, blv[3].W, blv[3].H, 4, 2) });
  R.B = { Wm: hd.BW * 4 * hd.bpx, at: sampler(blv, hd.bpx, false) };
  R.crag = readCrags(buf, o + 3 * hd.BW * hd.BH, hd);
  return R;
}

//
export function decodeSheet(buf) {
  buf = __fsv(buf);
  const hl = new DataView(buf).getUint32(0, true),
    hd = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const { W, H, px, Q, RANGE } = hd,
    N = W * H;
  let o = 4 + hl;
  const h = unplane(buf, o, W, H, Q, RANGE);
  o += 2 * N;
  const R = {
    W,
    H,
    px,
    h,
    Wm: W * px,
    Hm: H * px,
    w2: W >> 1,
    h2: H >> 1,
    pad: 1,
    ledges: hd.ledges || [],
    grow: hd.grow || [],
  };
  for (const n of hd.planes) {
    R[n] = new Uint8Array(buf, o, N >> 2);
    o += N >> 2;
  }
  R.lv = pyramid(h, W, H, 3);
  R.at = sampler(R.lv, px, false);
  R.crag = readCrags(buf, o, hd, R);
  trimFloor(R.floor);
  return R;
}

//
//
export const NCH = 8;
export const TILT = 0;
export const charts = (() => {
  const C = [];
  for (let i = 0; i < NCH; i++) {
    const a = (i * Math.PI) / 4,
      nx = Math.cos(a),
      nz = Math.sin(a);
    C.push({ nx, nz, tx: nz, tz: -nx });
  }
  return C;
})();

//
export function layout(site, H, mask, R, y0) {
  const st = 4,
    c = site.cell * st,
    w = Math.ceil(site.nx / st),
    h = Math.ceil(site.nz / st),
    n = w * h;
  const G = new Float32Array(n),
    Mk = new Float32Array(n);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = Math.min(site.nz - 1, j * st) * site.nx + Math.min(site.nx - 1, i * st);
      G[j * w + i] = H[k];
      Mk[j * w + i] = mask[k];
    }
  const A = blur(G, w, h, 3, 2);
  let S = Array.from({ length: NCH }, () => new Float32Array(n));
  const sl = new Float32Array(n);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i,
        gx = (A[k + 1] - A[k - 1]) / (2 * c),
        gz = (A[k + w] - A[k - w]) / (2 * c),
        g = Math.hypot(gx, gz);
      sl[k] = g;
      if (g < 0.05) continue;
      const wt = Math.min(g, 3) * (0.2 + Mk[k]);
      for (let d = 0; d < NCH; d++) {
        const e = (-gx * charts[d].nx - gz * charts[d].nz) / g;
        if (e > 0.7) S[d][k] = wt * (e - 0.7) * 3.3;
      }
    }
  S = S.map((s) => blur(s, w, h, 5, 2));
  const id = new Uint8Array(n),
    id2 = new Uint8Array(n),
    mixw = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let a = 0,
      b = 1,
      sa = -1,
      sb = -1;
    for (let d = 0; d < NCH; d++) {
      const s = S[d][k];
      if (s > sa) {
        sb = sa;
        b = a;
        sa = s;
        a = d;
      } else if (s > sb) {
        sb = s;
        b = d;
      }
    }
    id[k] = a;
    id2[k] = b;
    mixw[k] = sa > 1e-5 ? 0.5 * ss(0.6, 1, sb / sa) : 0;
  }
  //
  const off = charts.map(() => ({ su: 0, sd: 0, sw: 0, lo: 1e9, hi: -1e9 }));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (Mk[k] < 0.5 || sl[k] < 0.8) continue;
      const C = charts[id[k]],
        x = site.x0 + i * c,
        z = site.z0 + j * c,
        u = x * C.tx + z * C.tz,
        d = x * C.nx + z * C.nz,
        O = off[id[k]];
      O.su += u;
      O.sd += d;
      O.sw++;
      if (u < O.lo) O.lo = u;
      if (u > O.hi) O.hi = u;
    }
  //
  const order = off.map((o, i) => i).sort((a, b) => off[b].sw - off[a].sw);
  let cur = 20;
  const T = off.map(() => [0, 0]);
  for (const i of order) {
    const O = off[i];
    if (!O.sw) {
      T[i] = [cur, -y0];
      continue;
    }
    const span = Math.min(O.hi - O.lo, 260),
      mid = O.su / O.sw;
    T[i] = [cur + span / 2 - mid, -y0 + (TILT * O.sd) / O.sw];
    cur += span * 0.8 + 10;
    if (cur > 1300) cur -= R.Wm;
  }
  pinRelief(T);
  const cell = (x, z) =>
    clamp(Math.round((z - site.z0) / c), 0, h - 1) * w + clamp(Math.round((x - site.x0) / c), 0, w - 1);
  const U = (d, x, z) => x * charts[d].tx + z * charts[d].tz + T[d][0];
  const V = (d, x, y, z) => y - TILT * (x * charts[d].nx + z * charts[d].nz) + T[d][1];
  return { id, id2, mixw, cell, U, V, T, w, h, c };
}

//
export const UVR = 2048,
  UV0 = 400;
export function pack(U, o, u, v) {
  let a = ((u + UV0) * (65535 / UVR) + 0.5) | 0,
    b = ((v + UV0) * (65535 / UVR) + 0.5) | 0;
  a = a < 0 ? 0 : a > 65535 ? 65535 : a;
  b = b < 0 ? 0 : b > 65535 ? 65535 : b;
  U[o] = a >> 8;
  U[o + 1] = a & 255;
  U[o + 2] = b >> 8;
  U[o + 3] = b & 255;
}

//
export const SMAX = 3;
const LUT = (() => {
  const L = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) {
    const s = ((i - 2048) / 2048) * SMAX,
      a = Math.min(1, Math.sqrt(Math.abs(s) / SMAX));
    L[i] = (128 + (s < 0 ? -127 : 127) * a) | 0;
  }
  return L;
})();
function mips(A, w, h, n) {
  const L = [A];
  for (let l = 1; l < n; l++) {
    const s = L[l - 1],
      w2 = w >> 1,
      h2 = h >> 1,
      o = new Uint32Array(w2 * h2);
    for (let j = 0, k = 0; j < h2; j++)
      for (let i = 0, b = j * 2 * w; i < w2; i++, k++, b += 2) {
        const a = s[b],
          c = s[b + 1],
          d = s[b + w],
          e = s[b + w + 1];
        const lo = (((a & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff) + (e & 0xff00ff) + 0x20002) >>> 2) & 0xff00ff;
        const hi =
          ((((a >>> 8) & 0xff00ff) +
            ((c >>> 8) & 0xff00ff) +
            ((d >>> 8) & 0xff00ff) +
            ((e >>> 8) & 0xff00ff) +
            0x20002) >>>
            2) &
          0xff00ff;
        o[k] = lo | (hi << 8);
      }
    L.push(o);
    w = w2;
    h = h2;
  }
  return L;
}
export function layers(R) {
  const { W, H, px, w2, h2 } = R,
    A = new Uint32Array(W * H),
    B = new Uint32Array(w2 * h2),
    inv = (0.25 / px) * (2048 / SMAX),
    h = R.h,
    ao = R.ao,
    tn = R.tone;
  for (let j = 0; j < H; j++) {
    const r = j * W,
      ju = (j < H - 1 ? j + 1 : j) * W,
      jd = (j > 0 ? j - 1 : j) * W,
      row = (j >> 1) * w2;
    let ul = h[ju],
      dl = h[jd],
      uc = ul,
      dc = dl,
      l = h[r],
      c = l;
    for (let i = 0; i < W; i++) {
      const ir = i < W - 1 ? i + 1 : i,
        ur = h[ju + ir],
        dr = h[jd + ir],
        rt = h[r + ir],
        q = row + (i >> 1);
      let su = ((rt - l + 0.5 * (ur - ul + dr - dl)) * inv + 2048) | 0,
        sv = ((uc - dc + 0.5 * (ul - dl + ur - dr)) * inv + 2048) | 0;
      su = su < 0 ? 0 : su > 4096 ? 4096 : su;
      sv = sv < 0 ? 0 : sv > 4096 ? 4096 : sv;
      A[r + i] = LUT[su] | (LUT[sv] << 8) | (ao[q] << 16) | (tn[q] << 24);
      ul = uc;
      dl = dc;
      uc = ur;
      dc = dr;
      l = c;
      c = rt;
    }
  }
  cragSlopes(R, A, LUT, SMAX);
  const h1 = R.lv[1].h;
  for (let q = 0; q < w2 * h2; q++)
    B[q] = R.streak[q] | (R.moss[q] << 8) | (R.dmg[q] << 16) | (((sat(h1[q] / 16 + 0.5) * 255) | 0) << 24);
  return { W, H, px, wrap: 1, A: mips(A, W, H, 7), B: mips(B, w2, h2, 6) };
}

//
//
export const PLINTHS = [
  [-18.6, 0.3, 14.5, -56.3, -53.9, 1, 3.6, 2.0, 2.4],
  [51.7, 71.1, 14.5, -58.8, -56.6, -1, 8.0, 4.2, 2.6],
];
//
export function plinthFrame(site, s0, s1, dir) {
  const sc = (s0 + s1) / 2,
    c = site.trackXZ(sc, 0),
    c1 = site.trackXZ(sc + 5, 0),
    c2 = site.trackXZ(sc, 5);
  const ux = (c1[0] - c[0]) * dir,
    uz = (c1[2] - c[2]) * dir,
    ul = Math.hypot(ux, uz),
    vx = c2[0] - c[0],
    vz = c2[2] - c[2],
    vl = Math.hypot(vx, vz);
  return { sc, ha: (s1 - s0) / 2, c, ux: ux / ul, uz: uz / ul, vx: vx / vl, vz: vz / vl };
}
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
export async function unwrapDiet(buf) {
  if (!buf || buf.byteLength < 8 || new DataView(buf).getUint32(0, true) !== 0x50575243) return buf;
  const dv = new DataView(buf),
    ml = dv.getUint32(4, true),
    m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, ml)));
  let p = 8 + ml;
  const hdB = new Uint8Array(buf, p, m.hdLen);
  p += m.hdLen;
  const hd = JSON.parse(new TextDecoder().decode(hdB));
  const w2 = hd.W >> 1,
    h2 = hd.H >> 1,
    n2 = w2 * h2,
    N = hd.W * hd.H;
  const oAT = p;
  p += m.atLen;
  const oSt = p;
  p += m.stLen;
  const oMs = p;
  p += m.msLen;
  const oDm = p;
  p += m.dmLen;
  const oR = p;
  p += m.restLen;
  const oT = p;
  const [atPx, stPx, msPx, dmPx, hData, tBuf] = await Promise.all([
    __decImg(new Uint8Array(buf, oAT, m.atLen), w2 * 2, h2),
    __decImg(new Uint8Array(buf, oSt, m.stLen), w2, h2),
    __decImg(new Uint8Array(buf, oMs, m.msLen), w2, h2),
    __decImg(new Uint8Array(buf, oDm, m.dmLen), w2, h2),
    m.hVp8l
      ? __decImg(new Uint8Array(buf, oR, m.restLen), hd.W, hd.H)
      : new Response(
          new Blob([new Uint8Array(buf, oR, m.restLen)]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer(),
    m.hVp8l && m.tGzLen
      ? new Response(
          new Blob([new Uint8Array(buf, oT, m.tGzLen)]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer()
      : Promise.resolve(null),
  ]);
  const out = new ArrayBuffer(4 + m.hdLen + 2 * N + hd.planes.length * n2 + m.tailLen);
  new DataView(out).setUint32(0, m.hdLen, true);
  const oU = new Uint8Array(out);
  oU.set(hdB, 4);
  if (m.hVp8l) {
    const ho = 4 + m.hdLen;
    for (let i = 0; i < N; i++) {
      oU[ho + i * 2] = hData[i * 4];
      oU[ho + i * 2 + 1] = hData[i * 4 + 1];
    }
  } else {
    oU.set(new Uint8Array(hData, 0, 2 * N), 4 + m.hdLen);
  }
  let po = 4 + m.hdLen + 2 * N;
  for (const name of hd.planes) {
    if (name === 'ao') {
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) oU[po + y * w2 + x] = atPx[(y * w2 * 2 + x) * 4];
    } else if (name === 'tone') {
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) oU[po + y * w2 + x] = atPx[(y * w2 * 2 + w2 + x) * 4];
    } else if (name === 'streak') {
      for (let i = 0; i < n2; i++) oU[po + i] = stPx[i * 4];
    } else if (name === 'moss') {
      for (let i = 0; i < n2; i++) oU[po + i] = msPx[i * 4];
    } else if (name === 'dmg') {
      for (let i = 0; i < n2; i++) oU[po + i] = dmPx[i * 4];
    }
    po += n2;
  }
  if (m.hVp8l) {
    if (tBuf) oU.set(new Uint8Array(tBuf), po);
  } else oU.set(new Uint8Array(hData, 2 * N), po);
  return out;
}
