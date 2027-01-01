import { BONES, BI } from './rig.js';
import { repaint } from './hide-paint.js';
import { detailLayout } from './detail-layout.js';

export const CELL = 0.12;
export const NV4 = 10;
const SF = 20,
  PAD = 12;

export function triAdjacency(index) {
  const nt = index.length / 3,
    adj = new Int32Array(nt * 3).fill(-1);
  let cap = 1;
  while (cap < nt * 6) cap <<= 1;
  const ka = new Int32Array(cap).fill(-1),
    kb = new Int32Array(cap),
    kv = new Int32Array(cap);
  for (let e = 0; e < nt * 3; e++) {
    let a = index[e],
      b = index[e % 3 === 2 ? e - 2 : e + 1];
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & (cap - 1);
    for (;;) {
      if (ka[h] < 0) {
        ka[h] = a;
        kb[h] = b;
        kv[h] = e;
        break;
      }
      if (ka[h] === a && kb[h] === b) {
        if (kv[h] >= 0 && adj[e] < 0) {
          adj[e] = (kv[h] / 3) | 0;
          adj[kv[h]] = (e / 3) | 0;
          kv[h] = -1;
        }
        break;
      }
      h = (h + 1) & (cap - 1);
    }
  }
  return adj;
}

export function vertexPred(n, index) {
  const p = new Int32Array(n).fill(-1);
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = index[t + k];
      for (let j = 1; j < 3; j++) {
        const b = index[t + ((k + j) % 3)];
        if (b < a && p[a] < 0) p[a] = b;
      }
    }
  for (let i = 1; i < n; i++) if (p[i] < 0) p[i] = i - 1;
  return p;
}

export function assemble(meshes) {
  let n = 0,
    ni = 0;
  for (const m of meshes) {
    n += m.nhide;
    for (let t = 0; t < m.index.length; t += 3) if (m.index[t] < m.nhide) ni += 3;
  }
  const H = {
    count: n,
    pos: new Float32Array(n * 3),
    nrm: new Float32Array(n * 3),
    bones: new Uint8Array(n * 4),
    weights: new Float32Array(n * 4),
    soft: new Float32Array(n * 2),
    ch: new Float32Array(n * 13),
    index: new Uint32Array(ni),
  };
  let o = 0,
    oi = 0;
  for (const m of meshes) {
    const k = m.nhide;
    for (const [key, w] of [
      ['pos', 3],
      ['nrm', 3],
      ['bones', 4],
      ['weights', 4],
      ['soft', 2],
      ['ch', 13],
    ])
      H[key].set(m[key].subarray(0, k * w), o * w);
    for (let t = 0; t < m.index.length; t += 3)
      if (m.index[t] < k) for (let j = 0; j < 3; j++) H.index[oi++] = m.index[t + j] + o;
    o += k;
  }
  return H;
}

export function rebuildAtlas(H, chart, charts, texPerM, size) {
  const { pos, index, count } = H,
    nt = index.length / 3,
    pad = PAD;
  const adj = triAdjacency(index),
    fn = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = index[t * 3] * 3,
      b = index[t * 3 + 1] * 3,
      c = index[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.hypot(x, y, z) || 1e-12;
    fn[t * 3] = x / l;
    fn[t * 3 + 1] = y / l;
    fn[t * 3 + 2] = z / l;
    charts[chart[t]].tris.push(t);
  }
  const proj = (C, i, out, o) => {
    const p = i * 3;
    out[o] = C.ox + pad + (pos[p] * C.u[0] + pos[p + 1] * C.u[1] + pos[p + 2] * C.u[2] - C.x0) * C.k;
    out[o + 1] = C.oy + pad + (pos[p] * C.v[0] + pos[p + 1] * C.v[1] + pos[p + 2] * C.v[2] - C.y0) * C.k;
  };
  const src = [],
    vch = [],
    uv = [],
    idx = new Uint32Array(nt * 3),
    vm = new Int32Array(count),
    stamp = new Int32Array(count).fill(-1),
    tmp = [0, 0];
  const bake = [],
    mark = new Int32Array(nt).fill(-1);
  const rect = new Float32Array(charts.length * 8);
  charts.forEach((C, id) => {
    rect.set([C.ox, C.oy, C.ox + C.w, C.oy + C.h, 1 / C.k, 0, 0, 0], id * 8);
    const ax = C.ax;
    for (const t of C.tris) {
      mark[t] = id;
      for (let k = 0; k < 3; k++) {
        const i = index[t * 3 + k];
        if (stamp[i] !== id) {
          stamp[i] = id;
          vm[i] = src.length;
          src.push(i);
          vch.push(id);
          proj(C, i, tmp, 0);
          uv.push(tmp[0], tmp[1]);
        }
        idx[t * 3 + k] = vm[i];
      }
      bake.push(t, id * 4);
    }
    let ring = C.tris;
    for (let depth = 1; depth <= 3; depth++) {
      const next = [];
      for (const t of ring)
        for (let k = 0; k < 3; k++) {
          const o = adj[t * 3 + k];
          if (o >= 0 && mark[o] !== id && fn[o * 3] * ax[0] + fn[o * 3 + 1] * ax[1] + fn[o * 3 + 2] * ax[2] > 0.05) {
            mark[o] = id;
            next.push(o);
            bake.push(o, id * 4 + depth);
          }
        }
      ring = next;
    }
  });
  const nb = bake.length / 2,
    corners = new Float32Array(nb * 9),
    cu32 = new Uint32Array(corners.buffer),
    binfo = new Uint32Array(nb);
  for (let b = 0; b < nb; b++) {
    const t = bake[b * 2],
      C = charts[bake[b * 2 + 1] >> 2];
    binfo[b] = bake[b * 2 + 1];
    for (let k = 0; k < 3; k++) {
      const i = index[t * 3 + k];
      proj(C, i, corners, b * 9 + k * 3);
      cu32[b * 9 + k * 3 + 2] = i;
    }
  }
  return {
    vchart: Uint32Array.from(vch),
    size,
    charts,
    src: Uint32Array.from(src),
    uv: Float32Array.from(uv),
    index: idx,
    corners,
    binfo,
    rect,
    texPerM,
  };
}

export function unpackHide(body, live, eyeR, size, ab) {
  const S8 = new Uint8Array(ab);
  let o = 0;
  const vint = () => {
    let v = 0,
      s = 0,
      b;
    do {
      b = S8[o++];
      v |= (b & 127) << s;
      s += 7;
    } while (b & 128);
    return v >>> 0;
  };
  const hl = new Uint32Array(ab, 0, 1)[0];
  const M = JSON.parse(new TextDecoder().decode(S8.subarray(4, 4 + hl)));
  o = 4 + hl;
  const hd = M.hand,
    hn = hd.n,
    n = M.n,
    nt = M.nt,
    S40 = NV4 * 4,
    n0 = n - hn;
  if (body.nhide !== n0) throw new Error('creature: hide.bin does not match body.bin');
  let he = ab.byteLength - hn * 72 - hd.ni * 4;
  const take = (T, len) => {
    const X = new T(ab.slice(he, he + len * T.BYTES_PER_ELEMENT));
    he += X.byteLength;
    return X;
  };
  const und = (X) => {
    for (let i = 1; i < X.length; i++) X[i] += X[i - 1];
    return Uint32Array.from(X);
  };
  const Q = Array.from({ length: 16 }, () => take(Float32Array, hn)),
    hb = take(Uint8Array, hn * 4),
    hsrc = und(take(Int32Array, hn));
  const K = {
    count: hn,
    nhide: hn,
    index: und(take(Int32Array, hd.ni)),
    pos: new Float32Array(hn * 3),
    nrm: new Float32Array(hn * 3),
    bones: hb.map((b) => BI[hd.bones[b]] ?? 0),
    weights: new Float32Array(hn * 4),
    soft: new Float32Array(hn * 2),
    ch: new Float32Array(hn * 13),
  };
  const put = (X, w, c0) => {
    for (let i = 0; i < hn; i++) for (let k = 0; k < w; k++) X[i * w + k] = Q[c0 + k][i];
  };
  put(K.pos, 3, 0);
  put(K.nrm, 3, 3);
  put(K.weights, 4, 6);
  put(K.soft, 2, 10);
  for (let i = 0; i < hn; i++) [0, 3, 5, 6].forEach((c, k) => (K.ch[i * 13 + c] = Q[12 + k][i]));
  const fits = hd.spars[0] === live.S.count && hd.spars[1] === live.S.index.length && hd.spars[2] === live.rest.length;
  const H = assemble([body, K]),
    P = H.pos,
    N = H.nrm,
    ch = H.ch;
  if (H.index.length / 3 !== nt) throw new Error('creature: hide.bin does not match body.bin');
  const column = (len, wide, pred) => {
    const lo = o,
      hi = o + len;
    o += wide ? 2 * len : len;
    const q = new Uint16Array(len);
    for (let i = 0; i < len; i++) {
      const z = wide ? S8[lo + i] | (S8[hi + i] << 8) : S8[lo + i];
      q[i] = ((z >>> 1) ^ -(z & 1)) + (pred && pred[i] >= 0 ? q[pred[i]] : 0);
    }
    return q;
  };
  const charts = M.charts.map((c) => ({
    u: c.slice(0, 3),
    v: c.slice(3, 6),
    ax: c.slice(6, 9),
    x0: c[9],
    y0: c[10],
    k: c[11],
    ox: c[12],
    oy: c[13],
    w: c[14],
    h: c[15],
    tris: [],
  }));
  const chart = new Int32Array(nt);
  for (let t = 0, c = 0; t < nt;) {
    const z = vint();
    c += (z >>> 1) ^ -(z & 1);
    const r = vint();
    chart.fill(c, t, t + r);
    t += r;
  }
  const A = rebuildAtlas(H, chart, charts, M.texPerM, size);
  const V = new Float32Array(n * S40),
    thick = new Float32Array(n),
    taper = new Float32Array(n),
    pred = vertexPred(n, H.index);
  for (let i = 0; i < n; i++) {
    const f = i * S40,
      c = i * 13,
      p = i * 3;
    V[f] = P[p];
    V[f + 1] = P[p + 1];
    V[f + 2] = P[p + 2];
    V[f + 7] = ch[c + 2];
    V[f + 16] = ch[c + 5];
    V[f + 17] = ch[c + 6];
    V[f + 20] = ch[c + 3];
  }
  for (const [k, base, step, wide] of M.vcols) {
    const q = column(n, wide, pred),
      X = k === -1 ? thick : taper;
    if (k < 0) for (let i = 0; i < n; i++) X[i] = base + q[i] * step;
    else if (k >= 4 && k <= 6) for (let i = 0; i < n; i++) N[i * 3 + k - 4] += base + q[i] * step;
    else for (let i = 0; i < n; i++) V[i * S40 + k] = base + q[i] * step;
  }
  for (let i = 0; i < n; i++) {
    const p = i * 3,
      l = Math.hypot(N[p], N[p + 1], N[p + 2]) || 1;
    for (let k = 0; k < 3; k++) V[i * S40 + 4 + k] = N[p + k] = N[p + k] / l;
  }
  let ns = M.ns,
    D = new Float32Array(ns * SF),
    sp = new Int32Array(ns).fill(-1);
  for (let i = 1; i < ns; i++) sp[i] = i - 1;
  for (const [k, base, step, wide, d] of M.scols) {
    const q = column(ns, wide, d ? sp : null);
    for (let i = 0; i < ns; i++) D[i * SF + k] = base + q[i] * step;
  }
  for (let i = 0; i < ns; i++) {
    const q = i * SF;
    let nx = D[q + 8],
      ny = D[q + 9],
      nz = D[q + 10],
      l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let tx = D[q + 4],
      ty = D[q + 5],
      tz = D[q + 6];
    const d = tx * nx + ty * ny + tz * nz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    l = Math.hypot(tx, ty, tz) || 1;
    D[q + 8] = nx;
    D[q + 9] = ny;
    D[q + 10] = nz;
    D[q + 4] = tx / l;
    D[q + 5] = ty / l;
    D[q + 6] = tz / l;
  }
  const RP = detailLayout(H, V, repaint(H, V, D, ns, n0), n0);
  D = RP.D;
  ns = RP.ns;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3;
    if (P[i] < lo[k]) lo[k] = P[i];
    if (P[i] > hi[k]) hi[k] = P[i];
  }
  for (let k = 0; k < 3; k++) lo[k] -= 0.1;
  const dim = [0, 1, 2].map((k) => Math.ceil((hi[k] + 0.1 - lo[k]) / CELL)),
    nc = dim[0] * dim[1] * dim[2];
  const cnt = new Uint32Array(nc + 1),
    B = new Int32Array(ns * 6);
  const cc = (v, k) => Math.min(dim[k] - 1, Math.max(0, Math.floor((v - lo[k]) / CELL)));
  for (let id = 0; id < ns; id++) {
    const q = id * SF,
      e = D[q + 12] === 3 ? 1.15 : 1.8,
      L = D[q + 3] * e + 0.004,
      W = D[q + 7] * e + 0.004,
      Hh = 0.8 * Math.max(D[q + 3], D[q + 7]) + 0.04;
    const tx = D[q + 4],
      ty = D[q + 5],
      tz = D[q + 6],
      nx = D[q + 8],
      ny = D[q + 9],
      nz = D[q + 10];
    const bx = ny * tz - nz * ty,
      by = nz * tx - nx * tz,
      bz = nx * ty - ny * tx;
    const rx = Math.abs(tx) * L + Math.abs(bx) * W + Math.abs(nx) * Hh,
      ry = Math.abs(ty) * L + Math.abs(by) * W + Math.abs(ny) * Hh,
      rz = Math.abs(tz) * L + Math.abs(bz) * W + Math.abs(nz) * Hh;
    const b = id * 6;
    B[b] = cc(D[q] - rx, 0);
    B[b + 1] = cc(D[q] + rx, 0);
    B[b + 2] = cc(D[q + 1] - ry, 1);
    B[b + 3] = cc(D[q + 1] + ry, 1);
    B[b + 4] = cc(D[q + 2] - rz, 2);
    B[b + 5] = cc(D[q + 2] + rz, 2);
    for (let z = B[b + 4]; z <= B[b + 5]; z++)
      for (let y = B[b + 2]; y <= B[b + 3]; y++)
        for (let x = B[b]; x <= B[b + 1]; x++) cnt[x + (y + z * dim[1]) * dim[0] + 1]++;
  }
  for (let c = 0; c < nc; c++) cnt[c + 1] += cnt[c];
  const cells = new Uint32Array(nc + 1 + cnt[nc]);
  cells.set(cnt);
  for (let id = 0; id < ns; id++) {
    const b = id * 6;
    for (let z = B[b + 4]; z <= B[b + 5]; z++)
      for (let y = B[b + 2]; y <= B[b + 3]; y++)
        for (let x = B[b]; x <= B[b + 1]; x++) cells[nc + 1 + cnt[x + (y + z * dim[1]) * dim[0]]++] = id;
  }
  const axes = new Float32Array(A.charts.length * 8);
  A.charts.forEach((C, id) => {
    axes.set(C.u, id * 8);
    axes.set(C.v, id * 8 + 4);
  });
  const m = A.src.length;
  const O = {
    count: m,
    pos: new Float32Array(m * 3),
    nrm: new Float32Array(m * 3),
    bones: new Uint8Array(m * 4),
    weights: new Float32Array(m * 4),
    soft: new Float32Array(m * 2),
    index: A.index,
    attr0: new Float32Array(m * 4),
    attr1: new Float32Array(m * 4),
    attr2: new Float32Array(m * 4),
  };
  for (let j = 0; j < m; j++) {
    const i = A.src[j],
      f = i * S40;
    for (let k = 0; k < 3; k++) {
      O.pos[j * 3 + k] = P[i * 3 + k];
      O.nrm[j * 3 + k] = N[i * 3 + k];
      O.attr1[j * 4 + k] = V[f + 8 + k];
    }
    O.attr1[j * 4 + 3] = thick[i];
    for (let k = 0; k < 4; k++) {
      O.bones[j * 4 + k] = H.bones[i * 4 + k];
      O.weights[j * 4 + k] = H.weights[i * 4 + k];
    }
    O.soft[j * 2] = H.soft[i * 2];
    O.soft[j * 2 + 1] = H.soft[i * 2 + 1];
    O.attr0[j * 4] = A.uv[j * 2] / size;
    O.attr0[j * 4 + 1] = A.uv[j * 2 + 1] / size;
    O.attr0[j * 4 + 2] = 0.2 + 0.8 * ch[i * 13];
    const mo = ch[i * 13 + 2];
    O.attr2[j * 4] = V[f + 3];
    O.attr2[j * 4 + 1] = V[f + 31];
    O.attr2[j * 4 + 2] = A.vchart[j];
    O.attr2[j * 4 + 3] = mo > 0.05 ? mo : -taper[i];
  }
  if (fits) {
    const S = live.S;
    for (let j = 0; j < m; j++) {
      const i = A.src[j] - n0;
      if (i < 0) continue;
      const q = hsrc[i];
      for (let k = 0; k < 3; k++) {
        O.pos[j * 3 + k] = S.pos[q * 3 + k];
        const d = S.nrm[q * 3 + k] - K.nrm[i * 3 + k];
        if (d !== 0) O.nrm[j * 3 + k] += d;
      }
      for (let k = 0; k < 4; k++) {
        O.bones[j * 4 + k] = S.bones[q * 4 + k];
        O.weights[j * 4 + k] = S.weights[q * 4 + k];
      }
    }
  } else O.index = A.index.filter((_, t) => A.src[A.index[t - (t % 3)]] < n0);
  return {
    paint: RP,
    rest: fits ? live.rest : live.S.index,
    mesh: O,
    bake: { detail: RP.detail, A, V, axes, eye: [...BONES[BI.eyeR].head, eyeR], scales: D, cells, lo, dim },
    nScales: ns,
  };
}
