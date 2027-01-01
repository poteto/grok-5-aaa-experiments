//
//
//
//
import { HM, HV, K } from './mat.js';
import { readSections } from '../../hero/kit.js';
import { ATLAS_CARS } from './atlas.js';
import { RETAG } from './looks.js';

const AO = globalThis.HAUL_BAKE ? null : await readSections('train-haul-ao.bin').catch(() => null);

//
export const extCode = (h) => Math.max(1, Math.min(440, Math.ceil(40 * Math.log2(h / 0.004))));
export const extHalf = (c) => 0.004 * Math.pow(2, c / 40);
const NOEXT = new Set([
  K.BARK,
  K.ENDGRAIN,
  K.STONE,
  K.CANVAS,
  K.SACK,
  K.ROPE,
  K.STRAW,
  K.GLOW,
  K.COAL,
  K.GRAVEL,
  K.CLOTH,
  K.PEELED,
]);
const KEEP_UV = new Set([K.ENDGRAIN]);

export function finishCar(g, v, l, d, C) {
  const { P, N, UV, M, A2, idx } = g,
    I = idx.a,
    nv = g.nv,
    nt = idx.n / 3;
  for (let i = 0; i < nv; i++)
    if (M[i * 4] === HM) {
      A2[i * 2] = 0;
      A2[i * 2 + 1] = 0;
    }
  const tag = RETAG[v];
  if (tag)
    for (let i = 0; i < nv; i++)
      if (M[i * 4] === HM) {
        const k = tag(
          M[i * 4 + 1],
          M[i * 4 + 2] ? M[i * 4 + 2] / 255 : 0.5,
          g.C[i * 4] / 255,
          g.C[i * 4 + 1] / 255,
          g.C[i * 4 + 2] / 255,
          P[i * 3 + 1],
        );
        if (k !== undefined) M[i * 4 + 1] = k;
      }
  //
  const par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3];
    const m = M[a * 4];
    if (m !== HM && m !== HV) continue;
    const ra = find(a),
      rb = find(I[t * 3 + 1]),
      rc = find(I[t * 3 + 2]);
    if (rb !== ra) par[rb] = ra;
    if (rc !== ra) par[find(rc)] = ra;
  }
  const isl = new Map();
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3],
      m = M[a * 4];
    if (m !== HM && m !== HV) continue;
    const r = find(a);
    let L = isl.get(r);
    if (!L) isl.set(r, (L = []));
    L.push(t);
  }
  const seen = new Int32Array(nv).fill(-1);
  const faces = [];
  for (const [r, L] of isl) {
    const a0 = I[L[0] * 3],
      kind = M[a0 * 4 + 1];
    const vs = [];
    let area = 0,
      uarea = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    for (const t of L) {
      const a = I[t * 3],
        b = I[t * 3 + 1],
        c = I[t * 3 + 2];
      for (const q of [a, b, c])
        if (seen[q] !== r) {
          seen[q] = r;
          vs.push(q);
        }
      const e1x = P[b * 3] - P[a * 3],
        e1y = P[b * 3 + 1] - P[a * 3 + 1],
        e1z = P[b * 3 + 2] - P[a * 3 + 2];
      const e2x = P[c * 3] - P[a * 3],
        e2y = P[c * 3 + 1] - P[a * 3 + 1],
        e2z = P[c * 3 + 2] - P[a * 3 + 2];
      const cx = e1y * e2z - e1z * e2y,
        cy = e1z * e2x - e1x * e2z,
        cz = e1x * e2y - e1y * e2x;
      nx += cx;
      ny += cy;
      nz += cz;
      area += Math.hypot(cx, cy, cz) / 2;
      uarea +=
        Math.abs(
          (UV[b * 2] - UV[a * 2]) * (UV[c * 2 + 1] - UV[a * 2 + 1]) -
            (UV[c * 2] - UV[a * 2]) * (UV[b * 2 + 1] - UV[a * 2 + 1]),
        ) / 2;
    }
    if (area < 1e-8) continue;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const flat = nl / 2 > area * 0.97;
    //
    const ratio = Math.sqrt(uarea / area);
    if (!KEEP_UV.has(kind) && (ratio < 0.02 || (area > 1.5 && ratio < 0.45 && kind !== K.GLASS && kind !== K.GLOW))) {
      const ax = Math.abs(nx),
        ay = Math.abs(ny),
        az = Math.abs(nz);
      let U, V;
      if (!flat) {
        U = [1, 0.3, 0.2];
        V = [0.1, 0.8, 0.6];
      } else if (ay >= ax && ay >= az) {
        U = [1, 0, 0];
        V = [0, 0, 1];
      } else if (az >= ax) {
        U = [1, 0, 0];
        V = [0, 1, 0];
      } else {
        U = [0, 0, 1];
        V = [0, 1, 0];
      }
      if (flat && !KEEP_UV.has(kind)) {
        //
        let u0 = 1e9,
          u1 = -1e9,
          v0 = 1e9,
          v1 = -1e9;
        for (const q of vs) {
          const u = P[q * 3] * U[0] + P[q * 3 + 1] * U[1] + P[q * 3 + 2] * U[2],
            w = P[q * 3] * V[0] + P[q * 3 + 1] * V[1] + P[q * 3 + 2] * V[2];
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
          v0 = Math.min(v0, w);
          v1 = Math.max(v1, w);
        }
        if (v1 - v0 > (u1 - u0) * 1.2 && kind !== K.ROOF) [U, V] = [V, U];
      }
      for (const q of vs) {
        UV[q * 2] = P[q * 3] * U[0] + P[q * 3 + 1] * U[1] + P[q * 3 + 2] * U[2];
        UV[q * 2 + 1] = P[q * 3] * V[0] + P[q * 3 + 1] * V[1] + P[q * 3 + 2] * V[2];
      }
    }
    if (!flat || M[a0 * 4] !== HM || NOEXT.has(kind) || area < 0.0006 || g.E[a0] > 0.3) continue;
    //
    let T = null;
    for (const t of L) {
      const a = I[t * 3],
        b = I[t * 3 + 1],
        c = I[t * 3 + 2];
      const s1 = UV[b * 2] - UV[a * 2],
        s2 = UV[c * 2] - UV[a * 2],
        t1 = UV[b * 2 + 1] - UV[a * 2 + 1],
        t2 = UV[c * 2 + 1] - UV[a * 2 + 1],
        det = s1 * t2 - s2 * t1;
      if (Math.abs(det) < 1e-12) continue;
      const D = [0, 1, 2].map((k) => ((P[b * 3 + k] - P[a * 3 + k]) * t2 - (P[c * 3 + k] - P[a * 3 + k]) * t1) / det);
      const dn = D[0] * nx + D[1] * ny + D[2] * nz;
      D[0] -= nx * dn;
      D[1] -= ny * dn;
      D[2] -= nz * dn;
      const dl = Math.hypot(...D);
      if (dl < 1e-9) continue;
      T = D.map((x) => x / dl);
      break;
    }
    if (!T) continue;
    const B = [ny * T[2] - nz * T[1], nz * T[0] - nx * T[2], nx * T[1] - ny * T[0]];
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (const q of vs) {
      const x = P[q * 3],
        y = P[q * 3 + 1],
        z = P[q * 3 + 2],
        u = x * T[0] + y * T[1] + z * T[2],
        w = x * B[0] + y * B[1] + z * B[2];
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (w < v0) v0 = w;
      if (w > v1) v1 = w;
    }
    const fill = area / Math.max(1e-9, (u1 - u0) * (v1 - v0));
    if (fill < 0.9) continue;
    faces.push({
      vs,
      T,
      B,
      u0,
      u1,
      v0,
      v1,
      n: [nx, ny, nz],
      off: P[a0 * 3] * nx + P[a0 * 3 + 1] * ny + P[a0 * 3 + 2] * nz,
      key: (M[a0 * 4 + 1] << 16) | (M[a0 * 4 + 3] << 8) | g.C[a0 * 4],
      bone: g.B[a0 * 2],
    });
  }
  //
  const at = new Map(),
    qk = (q) => `${Math.round(P[q * 3] * 500)},${Math.round(P[q * 3 + 1] * 500)},${Math.round(P[q * 3 + 2] * 500)}`;
  for (const f of faces) {
    f.kind = M[f.vs[0] * 4 + 1];
    f.seed = M[f.vs[0] * 4 + 3];
    for (const q of f.vs) {
      const k = qk(q);
      let L = at.get(k);
      if (!L) at.set(k, (L = []));
      L.push(f);
    }
  }
  for (const L of at.values()) {
    if (L.length < 2 || L.length > 12) continue;
    for (let i = 0; i < L.length; i++)
      for (let j = i + 1; j < L.length; j++) {
        const a = L[i],
          b = L[j];
        if (a === b || a.kind !== b.kind || a.seed !== b.seed) continue;
        const c = a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2];
        if (c > 0.8 && c < 0.9995) a.shell = b.shell = true;
      }
  }
  //
  const groups = new Map();
  for (const f of faces) {
    if (f.shell) continue;
    const k = `${f.key}|${f.bone}|${Math.round(f.n[0] * 20)},${Math.round(f.n[1] * 20)},${Math.round(f.n[2] * 20)}|${Math.round(f.off * 400)}|${Math.round(f.v0 * 400)},${Math.round(f.v1 * 400)}|${Math.round(f.T[0] * 20)},${Math.round(f.T[1] * 20)},${Math.round(f.T[2] * 20)}`;
    let G = groups.get(k);
    if (!G) groups.set(k, (G = []));
    G.push(f);
  }
  for (const G of groups.values()) {
    G.sort((a, b) => a.u0 - b.u0);
    let run = [G[0]],
      u1 = G[0].u1;
    const flush = () => {
      const f0 = run[0],
        cu = (f0.u0 + u1) / 2,
        cv = (f0.v0 + f0.v1) / 2,
        hu = (u1 - f0.u0) / 2,
        hv = (f0.v1 - f0.v0) / 2;
      if (hu < 0.006 || hv < 0.006) return;
      const ku = extCode(hu),
        kv = extCode(hv),
        qu = extHalf(ku),
        qv = extHalf(kv);
      for (const f of run)
        for (const q of f.vs) {
          const x = P[q * 3],
            y = P[q * 3 + 1],
            z = P[q * 3 + 2];
          A2[q * 2] = ku * 8 + 4 + (x * f0.T[0] + y * f0.T[1] + z * f0.T[2] - cu) / qu;
          A2[q * 2 + 1] = kv * 8 + 4 + (x * f0.B[0] + y * f0.B[1] + z * f0.B[2] - cv) / qv;
        }
    };
    for (let i = 1; i < G.length; i++) {
      if (G[i].u0 - u1 < 0.002) {
        run.push(G[i]);
        u1 = Math.max(u1, G[i].u1);
      } else {
        flush();
        run = [G[i]];
        u1 = G[i].u1;
      }
    }
    flush();
  }
  if (d?.g) {
    const D = d.g;
    for (let i = 0; i < D.nv; i++) D.M[i * 4] = HM;
    //
    const cell = 0.08,
      key = (x, y, z) =>
        (Math.floor(x / cell) + 512) * 262144 + (Math.floor(y / cell) + 256) * 512 + Math.floor(z / cell) + 256;
    let grid = null;
    if (D.nv)
      for (let i = 0; i < nv; i++)
        if (M[i * 4] === HV && M[i * 4 + 2] === 3)
          (grid ||= new Map()).set(key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), i);
    if (grid)
      for (let i = 0; i < D.nv; i++) {
        const x = D.P[i * 3],
          y = D.P[i * 3 + 1],
          z = D.P[i * 3 + 2];
        let best = -1,
          bd = 0.15;
        for (let a = -2; a <= 2; a++)
          for (let b = -2; b <= 2; b++)
            for (let c = -2; c <= 2; c++) {
              const q = grid.get(key(x + a * cell, y + b * cell, z + c * cell));
              if (q === undefined) continue;
              const dd = Math.hypot(P[q * 3] - x, P[q * 3 + 1] - y, P[q * 3 + 2] - z);
              if (dd < bd) {
                bd = dd;
                best = q;
              }
            }
        if (best >= 0) {
          D.M[i * 4] = HV;
          D.M[i * 4 + 2] = 3;
          D.A2[i * 2] = A2[best * 2];
          D.A2[i * 2 + 1] = A2[best * 2 + 1];
        }
      }
  }
  //
  const ci = ATLAS_CARS.indexOf(v);
  if (AO && ci >= 0 && l < 2) {
    try {
      const a = AO(ci * 2 + l, Uint8Array);
      if (a.length === nv)
        for (let i = 0; i < nv; i++) {
          const m = M[i * 4];
          if (m === HM || m === HV) g.C[i * 4 + 3] = Math.min(g.C[i * 4 + 3], a[i]);
        }
    } catch (e) {
      /* unbaked */
    }
  }
}
