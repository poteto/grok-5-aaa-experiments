import { buildDense } from '../../lod/dragon/build.js';
import { lattice, slots, seamTris } from '../../lod/dragon/dense.js';
import { POSED } from '../../lod/dragon/poses.js';

const MAXP = 16,
  ROW = 200,
  TILE = 5;
const LAT = lattice(4);
const UP = LAT.up.map((u, q) => u || [q, q]);
const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function h16(v) {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
const p16 = (a, b) => (h16(a) | (h16(b) << 16)) >>> 0;
const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
const p8 = (a, b, c, d) => (s8(a) | (s8(b) << 8) | (s8(c) << 16) | (s8(d) << 24)) >>> 0;

export function packDragonLodCpu(body, M, carrierIdx, cfg, opt) {
  const t0 = performance.now();
  const B = buildDense(body, M, { carrier: carrierIdx, off: opt.off, sides: opt.both ? 'both' : 'right' });
  const { D, parts, partOf, gauges, gape } = B,
    n = D.n;
  if (!n || parts.length > MAXP) return { empty: true, ms: performance.now() - t0 };
  const bb = new Uint32Array(n * 12);
  for (const p of parts)
    for (let v = p.S.first; v < p.S.first + p.S.count; v++) {
      const o = v * 12,
        i = v * 3;
      bb[o] = D.par[i];
      bb[o + 1] = D.par[i + 1];
      bb[o + 2] = D.par[i + 2];
      bb[o + 3] = (Math.round(D.w[i] * 65535) | (Math.round(D.w[i + 1] * 65535) << 16)) >>> 0;
      bb[o + 4] = p8(D.nrm[i], D.nrm[i + 1], D.nrm[i + 2], D.cv[v * 2 + 1]);
      bb[o + 5] = p16(D.h[v * 2], D.h[v * 2 + 1]);
      bb[o + 6] = p16(D.s[v], D.ga[v]);
      F32[0] = D.tn[v * 2 + 1];
      bb[o + 7] = U32[0];
      bb[o + 8] = D.hz[v * 2];
      bb[o + 9] = D.hz[v * 2 + 1];
      bb[o + 10] = p.id;
    }
  for (const p of parts) {
    p.sl = slots(p.S);
    if (p.cap) continue;
    for (let t = 0; t < p.S.ntri; t++) for (let q = 0; q < 15; q++) if (LAT.up[q]) bb[p.sl[t * 15 + q] * 12 + 11] = 1;
  }
  const dCv = D.cv,
    dSl = D.sl,
    dH = D.h;
  for (let v = 0; v < n; v++) {
    const v3 = v * 3,
      sx = dSl[v3],
      sy = dSl[v3 + 1],
      sz = dSl[v3 + 2];
    const c = Math.min(
      1,
      Math.abs(dCv[v * 2]) * 4 + Math.sqrt(sx * sx + sy * sy + sz * sz) * 4 + Math.abs(dH[v * 2]) * 100,
    );
    bb[v * 12 + 11] |= Math.round(c * 255) << 8;
  }
  let nT = 0;
  for (const p of parts) {
    p.t0 = nT;
    nT += p.S.ntri;
  }
  const MW = ROW * TILE,
    MH = Math.ceil(nT / ROW) * TILE,
    map0 = new Uint8Array(MW * MH * 4).fill(128),
    tiles = new Uint32Array(nT * 16);
  const inv14 = 1 / 1.4,
    idGrid = LAT.id,
    up0 = new Int32Array(15),
    up1 = new Int32Array(15);
  for (let q = 0; q < 15; q++) {
    up0[q] = UP[q][0];
    up1[q] = UP[q][1];
  }
  const tv0 = new Float32Array(15),
    tv1 = new Float32Array(15),
    tv2 = new Float32Array(15),
    tv3 = new Float32Array(15);
  const c8 = (x) => 128 + Math.round((x < -1 ? -1 : x > 1 ? 1 : x) * 127);
  for (const p of parts) {
    const psl = p.sl,
      ntri = p.S.ntri,
      pt0 = p.t0;
    for (let t = 0; t < ntri; t++) {
      const T = pt0 + t,
        ox = (T % ROW) * TILE,
        oy = ((T / ROW) | 0) * TILE,
        sb = t * 15,
        tb = T * 16;
      for (let q = 0; q < 15; q++) {
        const s = psl[sb + q];
        tiles[tb + q] = s >>> 0;
        if (s >= 0) {
          const s3 = s * 3;
          tv0[q] = dSl[s3] * inv14;
          tv1[q] = dSl[s3 + 1] * inv14;
          tv2[q] = dSl[s3 + 2] * inv14;
          tv3[q] = dCv[s * 2];
        }
      }
      for (let q = 0; q < 15; q++)
        if (psl[sb + q] < 0) {
          const a = up0[q],
            b = up1[q];
          tv0[q] = 0.5 * (tv0[a] + tv0[b]);
          tv1[q] = 0.5 * (tv1[a] + tv1[b]);
          tv2[q] = 0.5 * (tv2[a] + tv2[b]);
          tv3[q] = 0.5 * (tv3[a] + tv3[b]);
        }
      for (let j = 0; j <= 4; j++) {
        const rowO = (oy + j) * MW + ox,
          lim = j === 0 ? 4 : 5 - j;
        for (let i = 0; i <= lim; i++) {
          const o = (rowO + i) * 4;
          if (i + j <= 4) {
            const q = idGrid[j][i];
            map0[o] = c8(tv0[q]);
            map0[o + 1] = c8(tv1[q]);
            map0[o + 2] = c8(tv2[q]);
            map0[o + 3] = c8(tv3[q]);
          } else {
            const qa = idGrid[j][i - 1],
              qb = idGrid[j - 1][i],
              qc = idGrid[j - 1][i - 1];
            map0[o] = c8(tv0[qa] + tv0[qb] - tv0[qc]);
            map0[o + 1] = c8(tv1[qa] + tv1[qb] - tv1[qc]);
            map0[o + 2] = c8(tv2[qa] + tv2[qb] - tv2[qc]);
            map0[o + 3] = c8(tv3[qa] + tv3[qb] - tv3[qc]);
          }
        }
      }
    }
  }
  const I = B.I,
    nt = I.length / 3,
    LV = [LAT.t0, LAT.t1, LAT.t2];
  const all = new Uint32Array(I.length + nT * (48 + 12 + 3));
  let at = 0;
  const put = (A) => {
    const r = { first: at, n: A.length };
    all.set(A, at);
    at += A.length;
    return r;
  };
  const rest = [];
  const coarse = parts.map(() => []);
  for (let t = 0; t < nt; t++) (partOf[t] < 0 ? rest : coarse[partOf[t]]).push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
  const R0 = put(rest);
  let source = rest.length / 3;
  for (const p of parts) {
    p.r = LV.map((L0, l) => {
      if (l < (p.cap || 0)) return null;
      const r = { first: at, n: 0 };
      for (let t = 0; t < p.S.ntri; t++) {
        const L = p.seam[t] ? seamTris(1 << l, p.seam[t]) : L0;
        for (let q = 0; q < L.length; q++) all[at++] = (p.t0 + t) * 16 + L[q];
      }
      r.n = at - r.first;
      return r;
    });
    p.rc = put(coarse[p.id]);
    p.dense = p.r[p.cap || 0].n / 3;
    source += p.dense;
    const pk = POSED[p.name] || [cfg.proj, cfg.proj],
      e2 = p.err.e2b * pk[1];
    p.e = [0, Math.min(e2, p.err.e1b * pk[0]), e2];
    p.lv = 3;
    p.w = [0, 0, 0];
    p.S = { first: p.S.first, count: p.S.count };
    p.sl = p.seam = null;
    p.tris = p.tris.length;
  }
  let casterPieces = null;
  if (!opt.off.includes('casters')) {
    const H = body.meshes[0],
      nh = H.index.length,
      A = M.att,
      I0 = M.idx,
      mn = M.n,
      nH = H.count,
      nk = mn - nH;
    const par = new Int32Array(nk);
    for (let i = 0; i < nk; i++) par[i] = i;
    const find = (i) => {
      while (par[i] !== i) {
        par[i] = par[par[i]];
        i = par[i];
      }
      return i;
    };
    const join = (a, b) => {
      a = find(a);
      b = find(b);
      if (a !== b) par[a] = b;
    };
    let cap = 16;
    while (cap < nk * 2) cap <<= 1;
    const gm = cap - 1,
      tab = new Int32Array(cap).fill(-1);
    const qx = new Int32Array(nk),
      qy = new Int32Array(nk),
      qz = new Int32Array(nk);
    for (let i = nH; i < mn; i++) {
      const j = i - nH,
        i20 = i * 20,
        x = Math.round(A[i20] * 2000),
        y = Math.round(A[i20 + 1] * 2000),
        z = Math.round(A[i20 + 2] * 2000);
      qx[j] = x;
      qy[j] = y;
      qz[j] = z;
      let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & gm;
      for (;;) {
        const e = tab[h];
        if (e < 0) {
          tab[h] = j;
          break;
        }
        if (qx[e] === x && qy[e] === y && qz[e] === z) {
          join(j, e);
          break;
        }
        h = (h + 1) & gm;
      }
    }
    for (let t = nh; t < I0.length; t += 3) {
      join(I0[t] - nH, I0[t + 1] - nH);
      join(I0[t] - nH, I0[t + 2] - nH);
    }
    const box = new Map();
    for (let i = nH; i < mn; i++) {
      const r = find(i - nH);
      let b = box.get(r);
      if (!b) box.set(r, (b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]));
      const i20 = i * 20;
      for (let k = 0; k < 3; k++) {
        const v = A[i20 + k];
        if (v < b[k]) b[k] = v;
        if (v > b[k + 3]) b[k + 3] = v;
      }
    }
    const size = new Float32Array(nk);
    for (const [r, b] of box) {
      let d0 = b[3] - b[0],
        d1 = b[4] - b[1],
        d2 = b[5] - b[2],
        t;
      if (d0 > d1) {
        t = d0;
        d0 = d1;
        d1 = t;
      }
      if (d1 > d2) {
        t = d1;
        d1 = d2;
        d2 = t;
      }
      if (d0 > d1) {
        t = d0;
        d0 = d1;
        d1 = t;
      }
      size[r] = d1;
    }
    const pieces = (min) => {
      const o = [];
      for (let t = nh; t < I0.length; t += 3)
        if (A[I0[t] * 20 + 11] === 20 || size[find(I0[t] - nH)] >= min) o.push(I0[t], I0[t + 1], I0[t + 2]);
      return Uint32Array.from(o);
    };
    const sunTexel = (2 * 26) / 2048,
      conTexel = 44 / 288;
    casterPieces = { sun: pieces(cfg.casterMin * sunTexel), con: pieces(cfg.casterMin * conTexel) };
  }
  return {
    empty: false,
    n,
    nT,
    MW,
    MH,
    nt,
    bb,
    tiles,
    map0,
    ibData: all.slice(0, at),
    R0,
    source,
    parts,
    gauges,
    gape,
    casterPieces,
    ms: performance.now() - t0,
  };
}
