import { ahead, take } from '../../../../../fast/cpu/early.js';
import { unbin } from '../../../../../fast/assets/bin.js';
const url = (p) => new URL(`../../../../../assets/focus/foliage/${p}`, import.meta.url);
export async function bytes(p) {
  const u = url(p);
  if (u.protocol === 'file:') {
    const fs = globalThis.process.getBuiltinModule('fs');
    const b = fs.readFileSync(u);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error('missing ' + p);
  return r.arrayBuffer();
}
export const image = (p) => take('bk:' + url(p).href, () => image0(p));
export const aheadImages = (file) => {
  for (const p of [`${file}-c.webp`, `${file}-n.webp`]) ahead('bk:' + url(p).href, () => image0(p));
};
async function image0(p) {
  return createImageBitmap(new Blob([await bytes(p)]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}
async function gunzip(p) {
  const b = await bytes(p);
  return unbin(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

const T = {
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  i8: Int8Array,
};
export async function open(path) {
  const b = await gunzip(path),
    hl = new Uint32Array(b, 0, 1)[0],
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))),
    base = 4 + hl;
  const S = {};
  for (const [k, [t, off, n, st]] of Object.entries(H.sec)) {
    if (!st) {
      S[k] = new T[t](b, base + off, n);
      continue;
    }
    const A = new T[t](n),
      B = A.BYTES_PER_ELEMENT,
      src = new Uint8Array(b, base + off, n * B),
      U = B === 2 ? new Uint16Array(A.buffer) : B === 4 ? new Uint32Array(A.buffer) : new Uint8Array(A.buffer);
    if (B === 1) for (let i = 0; i < n; i++) U[i] = src[i] + (i >= st ? U[i - st] : 0);
    else if (B === 2) for (let i = 0; i < n; i++) U[i] = (src[i] | (src[n + i] << 8)) + (i >= st ? U[i - st] : 0);
    else
      for (let i = 0; i < n; i++)
        U[i] =
          ((src[i] | (src[n + i] << 8) | (src[2 * n + i] << 16) | (src[3 * n + i] << 24)) >>> 0) +
          (i >= st ? U[i - st] : 0);
    S[k] = A;
  }
  return { H, S };
}

export function library({ H, S }) {
  const nv = S.vpos.length / 3,
    P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    U = new Float32Array(nv * 2),
    C = new Float32Array(nv * 4);
  const vp = S.vpos,
    vn = S.vnrm,
    vu = S.vuv,
    vc = S.vcol,
    lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) lut[i] = (i / 255) ** 2;
  const lib = H.lib.map(([v0, n, i0, ni, ...bx]) => {
    for (let i = v0; i < v0 + n; i++) {
      for (let k = 0; k < 3; k++) P[i * 3 + k] = bx[k] + (vp[i * 3 + k] / 65535) * bx[k + 3];
      let x = vn[i * 2] / 127,
        y = vn[i * 2 + 1] / 127;
      const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) {
        const ox = x;
        x = (1 - Math.abs(y)) * (ox < 0 ? -1 : 1);
        y = (1 - Math.abs(ox)) * (y < 0 ? -1 : 1);
      }
      const l = Math.hypot(x, y, z) || 1;
      N[i * 3] = x / l;
      N[i * 3 + 1] = y / l;
      N[i * 3 + 2] = z / l;
      U[i * 2] = vu[i * 2] / 65535;
      U[i * 2 + 1] = vu[i * 2 + 1] / 65535;
      C[i * 4] = lut[vc[i * 4]];
      C[i * 4 + 1] = lut[vc[i * 4 + 1]];
      C[i * 4 + 2] = lut[vc[i * 4 + 2]];
      C[i * 4 + 3] = vc[i * 4 + 3] / 255;
    }
    return { v0, n, i0, ni };
  });
  return { lib, P, N, U, C, E: S.vex, X: S.extab, I: S.idx, F: S.vfl, K: S.vtint };
}

export class Geo {
  constructor(nv, ni) {
    this.n = 0;
    this.ni = 0;
    this.position = new Float32Array(nv * 3);
    this.normal = new Float32Array(nv * 3);
    this.uv = new Float32Array(nv * 2);
    this.color = new Float32Array(nv * 4);
    this.wind = new Float32Array(nv * 4);
    this.extra = new Float32Array(nv * 4);
    this.index = new Uint32Array(ni);
  }
  done() {
    const n = this.n;
    return {
      position: this.position.subarray(0, n * 3),
      normal: this.normal.subarray(0, n * 3),
      uv: this.uv.subarray(0, n * 2),
      color: this.color.subarray(0, n * 4),
      wind: this.wind.subarray(0, n * 4),
      extra: this.extra.subarray(0, n * 4),
      index: this.index.subarray(0, this.ni),
    };
  }
}

export function expand(D, L, opts = {}) {
  const { H, S } = D;
  L.CM = S.cmean;
  const R = S.rec,
    tint = S.tint,
    bins = new Map();
  for (const g of H.groups) {
    if (opts.skip && opts.skip(g)) continue;
    const k = g.bin || 'all';
    let b = bins.get(k);
    if (!b) bins.set(k, (b = { nv: 0, ni: 0, gs: [] }));
    b.gs.push(g);
    for (let r = g.r0; r < g.r0 + g.nr; r++) {
      const o = L.lib[R[r * 12]];
      b.nv += o.n;
      b.ni += o.ni;
    }
    for (let s = g.s0; s < g.s0 + g.ns; s++) {
      const h = S.stem[s * 8],
        seg = S.stem[s * 8 + 1];
      b.nv += h * seg;
      b.ni += (h - 1) * seg * 6;
    }
  }
  const out = [];
  for (const [k, b] of bins) {
    if (!b.ni) continue;
    const G = new Geo(b.nv, b.ni);
    const spans = [];
    for (const g of b.gs) {
      const i0 = G.ni;
      for (let r = g.r0; r < g.r0 + g.nr; r++) {
        let dy = 0;
        if (opts.seat) {
          dy = opts.seat(r, R, g);
          if (dy === null) continue;
        }
        place(G, L, R, r * 12, g, tint, S.rec2, r, dy);
      }
      for (let s = g.s0; s < g.s0 + g.ns; s++) stem(G, L, S, s * 8, g, tint);
      spans.push([i0, G.ni, g.at, g.r || 0.3, g.phase]);
    }
    out.push({ name: k, geometry: G.done(), spans });
  }
  return out;
}

const q16 = (v) => (v > 32767 ? v - 65536 : v) / 32767;
function place(G, L, R, o, g, tint, R2, r, dy = 0) {
  const O = L.lib[R[o]],
    bx = g.box;
  const tx = bx[0] + (R[o + 1] / 65535) * bx[3],
    ty = bx[1] + (R[o + 2] / 65535) * bx[4] + dy,
    tz = bx[2] + (R[o + 3] / 65535) * bx[5];
  let x = q16(R[o + 4]),
    y = q16(R[o + 5]),
    z = q16(R[o + 6]),
    w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  const s = R[o + 7] / 8192,
    sx = (s * (R[o + 8] & 255)) / 128,
    sy = (s * (R[o + 8] >> 8)) / 128,
    ti = R[o + 9] * 8;
  const m0 = (1 - 2 * (y * y + z * z)) * sx,
    m1 = 2 * (x * y - z * w) * sy,
    m2 = 2 * (x * z + y * w) * s;
  const m4 = 2 * (x * y + z * w) * sx,
    m5 = (1 - 2 * (x * x + z * z)) * sy,
    m6 = 2 * (y * z - x * w) * s;
  const m8 = 2 * (x * z - y * w) * sx,
    m9 = 2 * (y * z + x * w) * sy,
    m10 = (1 - 2 * (x * x + y * y)) * s;
  const a0 = (R[o + 10] & 255) / 255,
    a1 = (R[o + 10] >> 8) / 255,
    wd = (R[o + 11] & 255) / 255,
    seed = (R[o + 11] >> 8) / 256;
  const tr = tint[ti],
    tg = tint[ti + 1],
    tb = tint[ti + 2],
    cell = tint[ti + 3],
    ur = tint[ti + 4],
    ug = tint[ti + 5],
    ub = tint[ti + 6],
    wear = tint[ti + 7];
  const wr = R2 ? R2[r] / 255 : 0;
  const { P, N, U, C, E, X, I, F, K, CM } = L,
    base = G.n,
    ph = g.phase || 0,
    cls = g.cls ?? 4,
    gain = g.gain ?? 0.1,
    fl = g.fl ?? 0.2;
  const ww = Math.round(wd * 32) / 32,
    wx = gain * ww * Math.sqrt(ww),
    wc = (cls + 0.04 + 0.92 * ww) / 16;
  for (let i = 0; i < O.n; i++) {
    const a = O.v0 + i,
      b = base + i,
      p = a * 3,
      q = b * 3;
    const px = P[p],
      py = P[p + 1],
      pz = P[p + 2];
    G.position[q] = m0 * px + m1 * py + m2 * pz + tx;
    G.position[q + 1] = m4 * px + m5 * py + m6 * pz + ty;
    G.position[q + 2] = m8 * px + m9 * py + m10 * pz + tz;
    const nx = N[p],
      ny = N[p + 1],
      nz = N[p + 2],
      ex = m0 * nx + m1 * ny + m2 * nz,
      ey = m4 * nx + m5 * ny + m6 * nz,
      ez = m8 * nx + m9 * ny + m10 * nz,
      l = 1 / (Math.sqrt(ex * ex + ey * ey + ez * ez) || 1);
    G.normal[q] = ex * l;
    G.normal[q + 1] = ey * l;
    G.normal[q + 2] = ez * l;
    const e = E[a] * 4,
      kind = X[e],
      c = a * 4,
      d = b * 4,
      kk = K[a] / 255,
      f = F[a] / 255;
    let u = U[a * 2],
      v = U[a * 2 + 1];
    const mode = X[e + 1];
    if (mode === 1) {
      G.color[d] = C[c] * tr;
      G.color[d + 1] = C[c + 1] * tg;
      G.color[d + 2] = C[c + 2] * tb;
      if (cell >= 0) {
        u += (cell % 8) / 8 - Math.floor(u * 8) / 8;
        v += Math.floor(cell / 8) / 8 - Math.floor(v * 8) / 8;
      }
    } else if (mode === 2) {
      const cr = tr + (ur - tr) * kk,
        cg = tg + (ug - tg) * kk,
        cb = tb + (ub - tb) * kk;
      G.color[d] = C[c] * cr;
      G.color[d + 1] = C[c + 1] * cg;
      G.color[d + 2] = C[c + 2] * cb;
    } else if (mode === 3) {
      G.color[d] = C[c] * (1 + (tr - 1) * kk);
      G.color[d + 1] = C[c + 1] * (1 + (tg - 1) * kk);
      G.color[d + 2] = C[c + 2] * (1 + (tb - 1) * kk);
    } else {
      G.color[d] = C[c];
      G.color[d + 1] = C[c + 1];
      G.color[d + 2] = C[c + 2];
    }
    if (G.color[d] > 1) G.color[d] = 1;
    if (G.color[d + 1] > 1) G.color[d + 1] = 1;
    if (G.color[d + 2] > 1) G.color[d + 2] = 1;
    if (CM && kind !== 2) {
      const ci = (Math.min(7, (v * 8) | 0) * 8 + Math.min(7, (u * 8) | 0)) * 3,
        k = kind >= 3 ? 0.5 : 2;
      G.color[d] = Math.min(1, G.color[d] * CM[ci] * k);
      G.color[d + 1] = Math.min(1, G.color[d + 1] * CM[ci + 1] * k);
      G.color[d + 2] = Math.min(1, G.color[d + 2] * CM[ci + 2] * k);
    }
    G.uv[b * 2] = u;
    G.uv[b * 2 + 1] = v;
    G.color[d + 3] = Math.min(1, C[c + 3] * (a0 + (a1 - a0) * f));
    if (gain > 0 && wx > 0) {
      G.wind[d] = wx;
      G.wind[d + 1] = ph;
      G.wind[d + 2] = kind < 1.5 ? (Math.round(f * f * 4) / 4) * fl : 0;
      G.wind[d + 3] = wc;
    }
    G.extra[d] = kind;
    G.extra[d + 1] = mode ? Math.min(1, X[e + 2] + wear + wr) : X[e + 2];
    G.extra[d + 2] = (seed + E[a] * 0.618) % 1;
    G.extra[d + 3] = X[e + 3];
  }
  for (let i = 0; i < O.ni; i++) G.index[G.ni + i] = base + I[O.i0 + i];
  G.n += O.n;
  G.ni += O.ni;
}

function stem(G, L, S, o, g, tint) {
  const H = S.stem,
    n = H[o],
    seg = H[o + 1],
    st = S.sstart[o >> 3],
    ti = H[o + 3] * 8,
    r0 = H[o + 4] * 5e-5,
    r1 = H[o + 5] * 5e-5;
  const w0 = (H[o + 6] & 255) / 255,
    w1 = (H[o + 6] >> 8) / 255,
    a0 = (H[o + 7] & 255) / 255,
    a1 = (H[o + 7] >> 8) / 255,
    bx = g.box,
    Q = S.spts,
    pts = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pts[i] = bx[i % 3] + (Q[st * 3 + i] / 65535) * bx[3 + (i % 3)];
  let nx = 0,
    ny = 0,
    nz = 0;
  const base = G.n,
    gain = g.gain ?? 0.1,
    cls = g.cls ?? 4,
    ph = g.phase || 0,
    e = tint[ti + 7] * 4,
    X = L.X;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 3,
      b = Math.min(n - 1, i + 1) * 3;
    let tx = pts[b] - pts[a],
      ty = pts[b + 1] - pts[a + 1],
      tz = pts[b + 2] - pts[a + 2];
    let l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    if (!i) {
      if (Math.abs(ty) < 0.9) {
        nx = -tz;
        ny = 0;
        nz = tx;
      } else {
        nx = 0;
        ny = tz;
        nz = -ty;
      }
    } else {
      const d = nx * tx + ny * ty + nz * tz;
      nx -= tx * d;
      ny -= ty * d;
      nz -= tz * d;
    }
    l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const cx = ty * nz - tz * ny,
      cy = tz * nx - tx * nz,
      cz = tx * ny - ty * nx;
    const t = i / (n - 1),
      r = r0 + (r1 - r0) * t,
      ao = a0 + (a1 - a0) * t,
      wd = Math.round((w0 + (w1 - w0) * t) * 32) / 32,
      wx = gain * wd * Math.sqrt(wd);
    for (let k = 0; k < seg; k++) {
      const an = (k / seg) * 6.283185,
        c = Math.cos(an),
        s = Math.sin(an),
        dx = nx * c + cx * s,
        dy = ny * c + cy * s,
        dz = nz * c + cz * s,
        v = base + i * seg + k;
      G.position[v * 3] = pts[i * 3] + dx * r;
      G.position[v * 3 + 1] = pts[i * 3 + 1] + dy * r;
      G.position[v * 3 + 2] = pts[i * 3 + 2] + dz * r;
      G.normal[v * 3] = dx;
      G.normal[v * 3 + 1] = dy;
      G.normal[v * 3 + 2] = dz;
      G.uv[v * 2] = k / seg;
      G.uv[v * 2 + 1] = t;
      G.color[v * 4] = tint[ti] + (tint[ti + 4] - tint[ti]) * t;
      G.color[v * 4 + 1] = tint[ti + 1] + (tint[ti + 5] - tint[ti + 1]) * t;
      G.color[v * 4 + 2] = tint[ti + 2] + (tint[ti + 6] - tint[ti + 2]) * t;
      G.color[v * 4 + 3] = ao;
      if (wx > 0) {
        G.wind[v * 4] = wx;
        G.wind[v * 4 + 1] = ph;
        G.wind[v * 4 + 3] = (cls + 0.04 + 0.92 * wd) / 16;
      }
      G.extra[v * 4] = X[e];
      G.extra[v * 4 + 1] = X[e + 2];
      G.extra[v * 4 + 2] = ph;
      G.extra[v * 4 + 3] = X[e + 3];
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = base + i * seg + k,
        b = base + i * seg + ((k + 1) % seg),
        I = G.index;
      let j = G.ni;
      I[j++] = a;
      I[j++] = b;
      I[j++] = b + seg;
      I[j++] = a;
      I[j++] = b + seg;
      I[j++] = a + seg;
      G.ni = j;
    }
  G.n += n * seg;
}

export function plantsOf(parts, gen = 'understory') {
  const M = new Map();
  for (const p of parts) {
    const g = p.geometry;
    if (
      p.gen !== gen ||
      p.mat !== 'leaf' ||
      p.instances ||
      p.rig ||
      p.skin ||
      p.bind ||
      p.bkTag ||
      !g?.wind ||
      !g.extra ||
      !g.index ||
      /^under-bloom2/.test(p.name || '')
    )
      continue;
    const P = g.position,
      E = g.extra,
      W = g.wind;
    let last = -1,
      e;
    const live = new Uint8Array(P.length / 3);
    for (let i = 0; i < g.index.length; i++) live[g.index[i]] = 1;
    for (let v = 0, n = P.length / 3; v < n; v++) {
      if (!live[v]) continue;
      const k = Math.round(W[v * 4 + 1] * 4096);
      if (k !== last) {
        last = k;
        e = M.get(k);
        if (!e)
          M.set(
            k,
            (e = {
              k,
              n: 0,
              petal: 0,
              pad: 0,
              cls: E[v * 4 + 2] >> 5,
              lo: [1e9, 1e9, 1e9],
              hi: [-1e9, -1e9, -1e9],
              age: 0,
            }),
          );
      }
      e.n++;
      const m = E[v * 4];
      if (m === 4) {
        e.petal++;
        e.age = E[v * 4 + 1] >= 2 ? 0.35 : E[v * 4 + 1];
      } else if (m >= 7 && m < 8) e.pad++;
      for (let i = 0; i < 3; i++) {
        const c = P[v * 3 + i];
        if (c < e.lo[i]) e.lo[i] = c;
        if (c > e.hi[i]) e.hi[i] = c;
      }
    }
  }
  return M;
}

const NONE = () => new Uint32Array(3);
export function cutPlants(parts, keys, gen = 'understory') {
  if (!keys.size) return parts;
  return parts.map((p) => {
    const g = p.geometry;
    if (
      p.gen !== gen ||
      p.mat !== 'leaf' ||
      p.instances ||
      p.rig ||
      p.skin ||
      p.bind ||
      p.bkTag ||
      !g?.wind ||
      !g.index
    )
      return p;
    const I = g.index,
      W = g.wind,
      A = new Uint32Array(I.length);
    let a = 0;
    for (let i = 0; i < I.length; i += 3)
      if (!keys.has(Math.round(W[I[i] * 4 + 1] * 4096))) {
        A[a++] = I[i];
        A[a++] = I[i + 1];
        A[a++] = I[i + 2];
      }
    if (a === I.length) return p;
    return { ...p, geometry: { ...g, index: a ? A.slice(0, a) : NONE() }, bkWas: p.bkWas || p };
  });
}

export function evict(parts, discs, plants, keys) {
  if (!discs?.length) return parts;
  const hit = (x, z, h) =>
    discs.some(
      (d) =>
        Math.abs(d[0] - x) < d[2] && Math.abs(d[1] - z) < d[2] && Math.hypot(d[0] - x, d[1] - z) < d[2] && h < d[3],
    );
  for (const e of plants.values()) {
    const h = e.hi[1] - e.lo[1],
      wd = Math.max(e.hi[0] - e.lo[0], e.hi[2] - e.lo[2]);
    if (!e.pad && e.cls && wd < 1.8 && hit((e.lo[0] + e.hi[0]) / 2, (e.lo[2] + e.hi[2]) / 2, h)) keys.add(e.k);
  }
  return parts.map((p) => {
    const M = p.instances,
      g = p.geometry;
    if (p.gen !== 'understory' || !M || !g?.position || p.mat !== 'leaf' || p.bkTag || p.keep) return p;
    let top = 0,
      cx = 0,
      cy = 0,
      cz = 0;
    const P = g.position,
      nv = P.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      top = Math.max(top, P[i + 1]);
      cx += P[i];
      cy += P[i + 1];
      cz += P[i + 2];
    }
    cx /= nv;
    cy /= nv;
    cz /= nv;
    const frond = Math.hypot(cx, cz) > 0.1;
    const A = [];
    for (let i = 0; i < M.length; i += 16) {
      const h = top * Math.hypot(M[i + 1], M[i + 5], M[i + 9]);
      let k = hit(M[i + 3], M[i + 11], h);
      if (!k && frond)
        k = hit(
          M[i] * cx + M[i + 1] * cy + M[i + 2] * cz + M[i + 3],
          M[i + 8] * cx + M[i + 9] * cy + M[i + 10] * cz + M[i + 11],
          h,
        );
      if (!k) A.push(i);
    }
    if (A.length * 16 === M.length) return p;
    const was = p.bkWas || p;
    if (!A.length) return { ...p, geometry: { ...g, index: NONE() }, bkWas: was };
    const o = new Float32Array(A.length * 16);
    A.forEach((i, k) => o.set(M.subarray(i, i + 16), k * 16));
    return { ...p, instances: o, bkWas: was };
  });
}

function holdFit(S, fitSun) {
  if (!S?.casters || S.folHeld) return;
  S.folHeld = true;
  let cur = S.fit;
  Object.defineProperty(S, 'fit', {
    configurable: true,
    enumerable: true,
    get: () => cur,
    set(f) {
      cur = f;
      try {
        const L = S.casters();
        if (!L.some((o) => o.folFit)) return;
        const was = L.filter((o) => o.folFit !== 'new').map((o) =>
          o.folFit
            ? {
                geometry: o.folFit.geometry,
                instData: o.folFit.instances || o.instData,
                instCount: o.folFit.instances ? o.folFit.instances.length / 16 : o.instCount,
                localBounds: o.localBounds,
              }
            : o,
        );
        Object.assign(
          f,
          fitSun(S.r.env.sunDir, was, {
            texels: S.P.texels,
            align: 128,
            maxDim: Math.min(8192, S.d.limits.maxTextureDimension2D),
          }),
        );
      } catch (e) {
        console.warn('bloom fit: ' + e);
      }
    },
  });
}

async function defer(engine) {
  let Q = engine.folSwap;
  if (!Q) {
    Q = engine.folSwap = { jobs: [], was: null };
    const perf = (await import('../../../../perf/module.js')).default,
      { fitSun } = await import('../../../../../engine/shadows/fit.js');
    Q.fitSun = fitSun;
    if (!perf.folWrapped) {
      perf.folWrapped = true;
      const finish = perf.finish;
      perf.finish = async function (parts, ctx) {
        const q = ctx?.engine?.folSwap;
        if (q?.jobs.length) {
          const t = performance.now();
          let out = parts;
          for (const j of q.jobs.splice(0)) {
            try {
              out = (await j(out, ctx)) || out;
            } catch (e) {
              console.warn('bloom: ' + e);
            }
          }
          q.was = parts;
          parts = out;
          if (ctx.engine.fol7) ctx.engine.fol7.stats.swap = Math.round(performance.now() - t);
        }
        return finish.call(this, parts, ctx);
      };
    }
  }
  return Q;
}

export function partHooks({ id, mat, file, over, make, pick, swap, late }) {
  const jobs = new WeakMap();
  return {
    ahead(E) {
      aheadImages(file);
      import('./shade.js').catch(() => {});
      ahead('bkmake:' + id, () => make(E.options?.tune || {}));
    },
    async materials(M, k) {
      const j = take('bkmake:' + id, () => make(k.tune || {}));
      j.catch(() => {});
      jobs.set(k.engine, j);
      await defer(k.engine);
      const { material } = await import('./shade.js');
      M[mat] = await material(k.engine, mat, file, over);
    },
    async early(parts, ctx) {
      const E = ctx.engine;
      if (!E || !parts.some((p) => p.gen === 'understory')) return parts;
      try {
        const mine = await (jobs.get(E) || make({}));
        jobs.delete(E);
        if (!mine.length) return parts;
        const H = mine[0].bkHead,
          sel = pick(parts, H);
        (E.bkBloom ||= {})[id] = { tris: mine.reduce((s, p) => s + p.geometry.index.length / 3, 0), ms: mine[0].bkMs };
        E.folSwap.jobs.push(async (ps, c) => {
          let add = mine.map((p) => ({ ...p, bkTag: id, gen: 'extra', settle: 'fixed' }));
          const rest = swap(ps, H, sel);
          if (late) add = (await late([...rest, ...add], c)).filter((p) => p.bkTag === id);
          return [...rest, ...add];
        });
      } catch (e) {
        console.warn('bloom ' + id + ': ' + e);
      }
      return parts;
    },
    object(p, o, E) {
      const Q = E?.folSwap;
      if (!Q) return o;
      if (Q.was && E.parts) {
        E.parts = Q.was;
        Q.was = null;
        holdFit(E.renderer?.shadows, Q.fitSun);
      }
      if (p.bkTag === id) o.folFit = 'new';
      else if (p.bkWas) o.folFit = p.bkWas;
      return o;
    },
  };
}
