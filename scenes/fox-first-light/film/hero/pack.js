import { generate } from './gen/gen.js';
import { buildDense, denseTransfers } from './dense/hook.js';
export const XSTRIDE = 32;
import { clamp, sstep, lerp, sat } from './gen/core.js';

export const VSTRIDE = 40,
  TSTRIDE = 12;
const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
const s8 = (x) => (x <= -1 ? -127 : x >= 1 ? 127 : Math.round(x * 127)) & 255;
const pk = (a, b, c, d) => (a | (b << 8) | (c << 16) | (d << 24)) >>> 0;

export function seatAt(G, x, z) {
  const n = G.n,
    k = (n - 1) / (2 * G.ext);
  let fx = clamp((x + G.ext) * k, 0, n - 1.001),
    fz = clamp((z + G.ext) * k, 0, n - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    q = j * n + i,
    H = G.h;
  return (H[q] * (1 - u) + H[q + 1] * u) * (1 - v) + (H[q + n] * (1 - u) + H[q + n + 1] * u) * v;
}

function blocked(K, x, y, z) {
  for (let i = 0; i < K.length; i += 7) {
    const dx = K[i + 3] - K[i],
      dy = K[i + 4] - K[i + 1],
      dz = K[i + 5] - K[i + 2];
    const t = sat(((x - K[i]) * dx + (y - K[i + 1]) * dy + (z - K[i + 2]) * dz) / (dx * dx + dy * dy + dz * dz || 1));
    const ex = K[i] + dx * t - x,
      ey = K[i + 1] + dy * t - y,
      ez = K[i + 2] + dz * t - z;
    if (ex * ex + ey * ey + ez * ez < K[i + 6] * K[i + 6]) return true;
  }
  return false;
}

export function pack(g, S) {
  const nv = g.positions.length / 3,
    ni = g.indices.length;
  const buf = new ArrayBuffer(Math.max(1, nv) * VSTRIDE),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  const P = g.positions,
    N = g.normals,
    I = g.indices,
    UV = g.uvs,
    X = g.aux,
    B = g.base,
    M = g.material;
  const { c, sn, s } = S,
    lying = S.mode === 'lie',
    G = S.G;
  const T = new Float32Array(nv * 3),
    Bt = new Float32Array(nv * 3);
  for (let t = 0; t < ni; t += 3) {
    const a = I[t],
      b = I[t + 1],
      d = I[t + 2];
    if (M[a] > 1 && M[a] !== 3 && M[a] !== 5) continue;
    const e1x = P[b * 3] - P[a * 3],
      e1y = P[b * 3 + 1] - P[a * 3 + 1],
      e1z = P[b * 3 + 2] - P[a * 3 + 2],
      e2x = P[d * 3] - P[a * 3],
      e2y = P[d * 3 + 1] - P[a * 3 + 1],
      e2z = P[d * 3 + 2] - P[a * 3 + 2];
    const u1 = UV[b * 2] - UV[a * 2],
      v1 = UV[b * 2 + 1] - UV[a * 2 + 1],
      u2 = UV[d * 2] - UV[a * 2],
      v2 = UV[d * 2 + 1] - UV[a * 2 + 1];
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-12) continue;
    const k = det > 0 ? 1 : -1;
    const tx = (e1x * v2 - e2x * v1) * k,
      ty = (e1y * v2 - e2y * v1) * k,
      tz = (e1z * v2 - e2z * v1) * k;
    const bx = (e2x * u1 - e1x * u2) * k,
      by = (e2y * u1 - e1y * u2) * k,
      bz = (e2z * u1 - e1z * u2) * k;
    const il = 1 / (Math.hypot(tx, ty, tz) || 1),
      jl = 1 / (Math.hypot(bx, by, bz) || 1);
    for (let q = 0; q < 3; q++) {
      const o = I[t + q] * 3;
      T[o] += tx * il;
      T[o + 1] += ty * il;
      T[o + 2] += tz * il;
      Bt[o] += bx * jl;
      Bt[o + 1] += by * jl;
      Bt[o + 2] += bz * jl;
    }
  }
  const lift = (x, y, z, mat) => {
    if (!G) return 0;
    const h = seatAt(G, x, z);
    if (mat === 6 || lying) return h;
    const w = 1 - sstep(0.1, 1.6, y);
    const far = sstep(0.8, 1.6, Math.hypot(x, z)) * (1 - sstep(0.3, 2.0, y));
    return h * Math.max(w * (S.foot ?? 0.6), far);
  };
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const grow = (x, y, z) => {
    if (x < lo[0]) lo[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (x > hi[0]) hi[0] = x;
    if (y > hi[1]) hi[1] = y;
    if (z > hi[2]) hi[2] = z;
  };
  const relief = g.lod === 0 ? (S.relief ?? 1) : g.lod === 1 ? 0.3 : 0;
  for (let i = 0; i < nv; i++) {
    const o = i * 10,
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      m = M[i];
    let yy = y * s;
    if (!lying && y < -0.15 && m !== 6) yy -= (-0.15 - y) * (S.deep ?? 1.5);
    const wx = S.x + (x * c - z * sn) * s,
      wz = S.z + (x * sn + z * c) * s,
      wy = S.y + yy + lift(x, y, z, m);
    F[o] = wx;
    F[o + 1] = wy;
    F[o + 2] = wz;
    grow(wx, wy, wz);
    let nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2];
    if (G && (lying || m === 6)) {
      const e = 0.3,
        gx = (seatAt(G, x + e, z) - seatAt(G, x - e, z)) / (2 * e * s),
        gz = (seatAt(G, x, z + e) - seatAt(G, x, z - e)) / (2 * e * s);
      nx -= gx * ny;
      nz -= gz * ny;
      const l = 1 / (Math.hypot(nx, ny, nz) || 1);
      nx *= l;
      ny *= l;
      nz *= l;
    }
    U[o + 3] = pk(s8(nx * c - nz * sn), s8(ny), s8(nx * sn + nz * c), m);
    F[o + 4] = UV[i * 2];
    F[o + 5] = UV[i * 2 + 1];
    U[o + 6] = pk(u8(Math.sqrt(B[i * 3])), u8(Math.sqrt(B[i * 3 + 1])), u8(Math.sqrt(B[i * 3 + 2])), u8(g.ao[i]));
    if (m === 2 || m === 6) U[o + 7] = pk(u8(X[i * 4] / 0.1), 0, 0, 0);
    else U[o + 7] = pk(u8(X[i * 4]), u8(X[i * 4 + 1]), u8(X[i * 4 + 2]), u8(X[i * 4 + 3]));
    let tx = T[i * 3],
      ty = T[i * 3 + 1],
      tz = T[i * 3 + 2];
    const n0 = N[i * 3],
      n1 = N[i * 3 + 1],
      n2 = N[i * 3 + 2];
    const d = tx * n0 + ty * n1 + tz * n2;
    tx -= n0 * d;
    ty -= n1 * d;
    tz -= n2 * d;
    let tl = Math.hypot(tx, ty, tz),
      sg = 1;
    if (tl < 1e-6) {
      tx = n2;
      ty = 0;
      tz = -n0;
      tl = Math.hypot(tx, tz);
      if (tl < 1e-4) {
        tx = 1;
        tz = 0;
        tl = 1;
      }
    }
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const cx = n1 * tz - n2 * ty,
      cy = n2 * tx - n0 * tz,
      cz = n0 * ty - n1 * tx;
    if (cx * Bt[i * 3] + cy * Bt[i * 3 + 1] + cz * Bt[i * 3 + 2] < 0) sg = -1;
    U[o + 8] = pk(s8(tx * c - tz * sn), s8(ty), s8(tx * sn + tz * c), s8(sg * (g.dscale ? g.dscale[i] : 1)));
    U[o + 9] = pk(u8(g.roughness[i]), u8(g.sway[i]), u8(relief * (1 - sstep(3, 6, y))), u8(g.info?.hoops ?? 0));
  }
  let xb = null;
  if (g.grown) {
    const Q = g.grown;
    xb = new ArrayBuffer(Math.max(1, nv) * XSTRIDE);
    const XF = new Float32Array(xb),
      XU = new Uint32Array(xb);
    for (let i = 0; i < nv; i++) {
      const o = i * 8,
        a = i * 3,
        b = i * 8,
        dx = Q.D[a],
        dz = Q.D[a + 2],
        nx = Q.N2[a],
        nz = Q.N2[a + 2];
      XF[o] = (dx * c - dz * sn) * s;
      XF[o + 1] = Q.D[a + 1] * s;
      XF[o + 2] = (dx * sn + dz * c) * s;
      XU[o + 3] = pk(s8(nx * c - nz * sn), s8(Q.N2[a + 1]), s8(nx * sn + nz * c), s8(Q.mode[i] || 0));
      XU[o + 4] = pk(u8(Q.B[b] || 0), u8(Q.B[b + 1] || 0), u8(Q.B[b + 2] || 0), u8(Q.B[b + 3] || 0));
      XU[o + 5] = pk(u8(Q.B[b + 4] || 0), u8(Q.B[b + 5] || 0), u8(Q.B[b + 6] || 0), u8(Q.B[b + 7] || 0));
      XF[o + 6] = Q.G[i * 2] || 0;
      XF[o + 7] = Q.G[i * 2 + 1] || 0;
    }
  }
  const bands = S.bands || [],
    cell = S.cell || 0,
    nc = cell ? 4 : 1,
    nb = (bands.length + 1) * nc * nc;
  const ci = (v) => (cell ? clamp(Math.floor(v / cell) + 2, 0, 3) : 0);
  const cellOf = (x, y, z) => {
    let b = 0;
    while (b < bands.length && y > bands[b]) b++;
    return (b * nc + ci(z)) * nc + ci(x);
  };
  const band = new Uint8Array(ni / 3),
    cnt = new Int32Array(nb);
  for (let t = 0; t < ni; t += 3) {
    const a = I[t] * 3,
      y = Math.min(P[a + 1], P[I[t + 1] * 3 + 1], P[I[t + 2] * 3 + 1]);
    const b = cellOf(P[a], y, P[a + 2]);
    band[t / 3] = b;
    cnt[b] += 3;
  }
  const idx = new Uint32Array(ni),
    off = new Int32Array(nb);
  for (let b = 1; b < nb; b++) off[b] = off[b - 1] + cnt[b - 1];
  const chunks = [];
  for (let b = 0; b < nb; b++)
    chunks.push({
      i0: off[b],
      ni: cnt[b],
      lo: [1e9, 1e9, 1e9],
      hi: [-1e9, -1e9, -1e9],
      tlo: [1e9, 1e9, 1e9],
      thi: [-1e9, -1e9, -1e9],
      t0: 0,
      nt: 0,
      s0: 0,
      ns: 0,
    });
  for (let t = 0; t < ni; t += 3) {
    const b = band[t / 3],
      C = chunks[b];
    for (let q = 0; q < 3; q++) {
      const v = I[t + q];
      idx[off[b]++] = v;
      for (let k = 0; k < 3; k++) {
        const w = F[v * 10 + k];
        if (w < C.lo[k]) C.lo[k] = w;
        if (w > C.hi[k]) C.hi[k] = w;
      }
    }
  }
  const W = g.twigs,
    nt = W.length / 16,
    SP = g.sprays || [],
    ns = SP.length / 16;
  const tb = new ArrayBuffer(Math.max(1, nt + ns) * TSTRIDE * 4),
    TF = new Float32Array(tb),
    TU = new Uint32Array(tb);
  const tband = new Int8Array(nt),
    tc = new Int32Array(nb);
  const cc = g.crownInfo?.c || g.crown || [0, 10, 0],
    cr = (g.crownInfo?.r || 0) * s;
  const wp = (x, y, z, o) => {
    o[0] = S.x + (x * c - z * sn) * s;
    o[2] = S.z + (x * sn + z * c) * s;
    o[1] = S.y + y * s + lift(x, y, z, 4);
  };
  const A = [0, 0, 0],
    E = [0, 0, 0];
  for (let i = 0; i < nt; i++) {
    const q = i * 16,
      b = cellOf(W[q], Math.min(W[q + 1], W[q + 5]), W[q + 2]);
    tband[i] = b;
    tc[b]++;
  }
  const to = new Int32Array(nb);
  for (let b = 0; b < nb; b++) {
    to[b] = b ? to[b - 1] + tc[b - 1] : 0;
    chunks[b].t0 = to[b];
    chunks[b].nt = tc[b];
  }
  const rime = S.rime || 0;
  for (let i = 0; i < nt; i++) {
    const b = tband[i];
    if (b < 0) continue;
    const q = i * 16,
      o = to[b]++ * TSTRIDE,
      C = chunks[b];
    wp(W[q], W[q + 1], W[q + 2], A);
    wp(W[q + 4], W[q + 5], W[q + 6], E);
    TF[o] = A[0];
    TF[o + 1] = A[1];
    TF[o + 2] = A[2];
    TF[o + 3] = W[q + 3] * s;
    TF[o + 4] = E[0];
    TF[o + 5] = E[1];
    TF[o + 6] = E[2];
    TF[o + 7] = W[q + 7] * s;
    grow(...A);
    grow(...E);
    for (let k = 0; k < 3; k++) {
      C.tlo[k] = Math.min(C.tlo[k], A[k], E[k]);
      C.thi[k] = Math.max(C.thi[k], A[k], E[k]);
    }
    TU[o + 8] = pk(u8(Math.sqrt(W[q + 8])), u8(Math.sqrt(W[q + 9])), u8(Math.sqrt(W[q + 10])), u8(W[q + 11]));
    const dy =
      Math.abs(W[q + 5] - W[q + 1]) / (Math.hypot(W[q + 4] - W[q], W[q + 5] - W[q + 1], W[q + 6] - W[q + 2]) || 1);
    const rm = rime * sstep(0.8, 0.3, dy) * sstep(0.001, 0.004, W[q + 3]),
      snow = Math.max(W[q + 15], rm),
      snow1 = Math.max(g.load1 ? g.load1[i] : W[q + 15], rm);
    const sw = S.sway ?? 1;
    TU[o + 9] = pk(u8(W[q + 12] * sw), u8(W[q + 13] * sw), u8((W[q + 14] - 1) / 15), u8(snow));
    let ox = W[q] - cc[0],
      oy = (W[q + 1] - cc[1]) / 1.6 + 0.3,
      oz = W[q + 2] - cc[2];
    const ol = 1 / (Math.hypot(ox, oy, oz) || 1);
    ox *= ol;
    oy *= ol;
    oz *= ol;
    TU[o + 10] = pk(s8(ox * c - oz * sn), s8(oy), s8(ox * sn + oz * c), 0);
    TU[o + 11] = pk(u8(g.sunVis ? g.sunVis[i] : 1), u8(cr / 10), u8(snow1), 0);
  }
  let total = 0;
  for (const v of tc) total += v;
  const sb = new Int32Array(ns),
    sc = new Int32Array(nb),
    so = new Int32Array(nb);
  for (let i = 0; i < ns; i++) {
    const q = i * 16;
    sb[i] = cellOf(SP[q], Math.min(SP[q + 1], SP[q + 5]), SP[q + 2]);
    sc[sb[i]]++;
  }
  for (let b = 0; b < nb; b++) {
    so[b] = b ? so[b - 1] + sc[b - 1] : total;
    chunks[b].s0 = so[b];
    chunks[b].ns = sc[b];
  }
  for (let i = 0; i < ns; i++) {
    const b = sb[i],
      q = i * 16,
      o = so[b]++ * TSTRIDE,
      C = chunks[b],
      hw = SP[q + 3] * s;
    wp(SP[q], SP[q + 1], SP[q + 2], A);
    wp(SP[q + 4], SP[q + 5], SP[q + 6], E);
    TF[o] = A[0];
    TF[o + 1] = A[1];
    TF[o + 2] = A[2];
    TF[o + 3] = hw;
    TF[o + 4] = E[0];
    TF[o + 5] = E[1];
    TF[o + 6] = E[2];
    TF[o + 7] = SP[q + 7];
    for (let k = 0; k < 3; k++) {
      C.tlo[k] = Math.min(C.tlo[k], A[k] - hw, E[k] - hw);
      C.thi[k] = Math.max(C.thi[k], A[k] + hw, E[k] + hw);
    }
    grow(A[0] - hw, A[1] - hw, A[2] - hw);
    grow(E[0] + hw, E[1] + hw, E[2] + hw);
    grow(E[0] - hw, E[1] - hw, E[2] - hw);
    grow(A[0] + hw, A[1] + hw, A[2] + hw);
    TU[o + 8] = pk(u8(Math.sqrt(SP[q + 8])), u8(Math.sqrt(SP[q + 9])), u8(Math.sqrt(SP[q + 10])), u8(SP[q + 11]));
    const sw = S.sway ?? 1;
    TU[o + 9] = pk(
      u8(SP[q + 12] * 0.6 * sw),
      u8(Math.min(1, SP[q + 12] * 1.3) * sw),
      (SP[q + 14] | 0) + (SP[q + 15] ? 16 : 0),
      u8(rime),
    );
    let ox = SP[q] - cc[0],
      oy = (SP[q + 1] - cc[1]) / 1.6 + 0.3,
      oz = SP[q + 2] - cc[2];
    const ol = 1 / (Math.hypot(ox, oy, oz) || 1);
    ox *= ol;
    oy *= ol;
    oz *= ol;
    TU[o + 10] = pk(s8(ox * c - oz * sn), s8(oy), s8(ox * sn + oz * c), 0);
    TU[o + 11] = pk(u8(SP[q + 13]), u8(cr / 10), 0, 255);
  }
  return { lod: g.lod, xb, vb: buf, nv, idx, tb, nt: total, ns, chunks, lo, hi, info: g.info, stats: g.stats };
}

export function build(job) {
  const out = [];
  let first = null;
  for (const lod of job.lods) {
    const S = job.seat,
      K = S.keep?.length ? S.keep : null,
      V = S.vista;
    const wx = (x, z) => S.x + (x * S.c - z * S.sn) * S.s,
      wz = (x, z) => S.z + (x * S.sn + z * S.c) * S.s;
    const inVista = (x, y, z) => {
      const i = Math.floor((wx(x, z) - V.x0) / V.cs),
        j = Math.floor((wz(x, z) - V.z0) / V.cs);
      return i >= 0 && j >= 0 && i < V.n && j < V.n && S.y + y * S.s > V.c[j * V.n + i];
    };
    const cut =
      K || V
        ? (t) => {
            const low = K && t.p[1] * S.s <= 6;
            if (!low && !V) return false;
            for (let i = 0; i < t.n; i++) {
              const x = t.p[i * 3],
                y = t.p[i * 3 + 1],
                z = t.p[i * 3 + 2];
              if ((low && blocked(K, wx(x, z), S.y + y * S.s, wz(x, z))) || (V && inVista(x, y, z))) return true;
            }
            return false;
          }
        : null;
    const cutAxis = V ? (A) => A.P.some((p) => inVista(p[0], p[1], p[2])) : null;
    const go = {
      cut,
      cutAxis,
      form: job.form,
      twigMesh: false,
      sprays: true,
      sun: job.sun,
      maxSprays: job.maxSprays,
      hero: job.hero,
      top: job.top,
      face: job.face,
      ground: !!job.ground,
      detail: lod === 0 ? job.detail : 1,
      px: job.px,
      maxSegs: job.maxSegs,
      snow: job.snow,
      twigs: job.twigs,
      wind: job.wind,
      grown: !!job.grown,
      gy: S.raw ? (x, z) => seatAt(S.raw, x, z) : null,
    };
    const g = generate(job.kind, job.seed, lod, go);
    const W = g.twigs;
    let cx = 0,
      cy = 0,
      cz = 0;
    const n = W.length / 16;
    for (let i = 0; i < W.length; i += 16) {
      cx += W[i];
      cy += W[i + 1];
      cz += W[i + 2];
    }
    g.crown = n ? [cx / n, cy / n, cz / n] : [0, 0, 0];
    out.push(pack(g, job.seat));
    if (!first) first = { go, g };
  }
  if (job.lodx && first) {
    try {
      const d = buildDense(job, first.go, first.g, pack);
      if (d) out[0].dense = d;
    } catch (e) {
      out[0].denseErr = String(e.stack || e);
    }
  }
  return out;
}
export const transfers = (list) =>
  list.flatMap((p) => [p.vb, p.idx.buffer, p.tb, ...(p.xb ? [p.xb] : []), ...denseTransfers(p.dense)]);
