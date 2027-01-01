import { densify, noise } from './lod-densify.js';
import { buildChain } from './lod-kit.js';

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gs = (x, c, w) => {
  const d = (x - c) / w;
  return Math.exp(-d * d);
};
const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const FIELDS = 6;

function h3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function cobble(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let d1 = 9,
    d2 = 9;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let c = -1; c <= 1; c++) {
        const u = i + a,
          v = j + b,
          w = k + c,
          dx = u + 0.15 + 0.7 * h3(u, v, w) - x,
          dy = v + 0.15 + 0.7 * h3(v + 71, w, u) - y,
          dz = w + 0.15 + 0.7 * h3(w + 13, u + 5, v) - z,
          d = dx * dx + dy * dy + dz * dz;
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
  return ss(0.02, 0.4, Math.sqrt(d2) - Math.sqrt(d1));
}

function relief(F, k, id, x, y, z, nzz, fine) {
  let d = 0;
  if (k === 3 && id === 1) {
    if (fine) {
      const c = 1 / 0.0017;
      d += 0.00016 * (cobble(x * c, y * c, z * c) - 0.6);
    }
    d += 0.00008 * noise(x * 300, y * 300, z * 300);
  } else if ((k === 0 || k === 2) && (id === 0 || id === 2)) {
    const e = F[0];
    if (e < 0.014 && e > -0.002) {
      const up = F[1],
        u = F[2],
        mid = 1 - ss(0.7, 1.3, Math.abs(u)),
        wob = 0.0004 * noise(x * 150, y * 150, z * 150);
      d += 0.00022 * gs(e, 0.0011, 0.0007) * mid;
      d -= (0.00016 + 0.00026 * up) * gs(e + wob, 0.0036 + 0.001 * up, 0.0009) * mid;
      d += 0.00014 * gs(e + wob, 0.0062 + 0.001 * up, 0.0014) * mid;
    }
    if (k === 0) {
      const l = F[3];
      if (l < 0.008) {
        d -= 0.0004 * gs(l, 0, 0.0008);
        d += 0.0002 * gs(F[4], 0.0026, 0.0012);
      }
      const nd = F[5];
      if (fine && l > 0.003 && l < 0.016 && nd > 0.004 && nd < 0.03 && Math.abs(nzz) > 0.4) {
        const c = 1 / 0.0042,
          q = cobble(x * c, y * c, z * c);
        d += 0.00012 * ss(0.7, 1, q) * ss(0.016, 0.01, l) * ss(0.03, 0.02, nd);
      }
      if (nd > 0 && nd < 0.004) d -= 0.00015 * gs(nd, 0.0008, 0.0007);
    }
  }
  return d;
}

function posed(J, mats) {
  const { P, n, bi, bw } = J;
  return mats.map((M) => {
    const Q = new Float32Array(3 * n);
    for (let v = 0; v < n; v++) {
      const x = P[3 * v],
        y = P[3 * v + 1],
        z = P[3 * v + 2];
      let ws = 0,
        X = 0,
        Y = 0,
        Z = 0;
      for (let j = 4 * v; j < 4 * v + 4; j++) {
        const w = bw[j];
        if (!w) continue;
        ws += w;
        const o = 16 * bi[j];
        X += w * (M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]);
        Y += w * (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13]);
        Z += w * (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14]);
      }
      if (ws > 0) {
        Q[3 * v] = X / ws;
        Q[3 * v + 1] = Y / ws;
        Q[3 * v + 2] = Z / ws;
      }
    }
    return Q;
  });
}

export async function loadPoses() {
  try {
    const at = (f) => import(new URL('../../modules/creature/keyed/' + f, import.meta.url).href);
    const [F, C, K, { CFG }] = await Promise.all(['finish.js', 'codec.js', 'track.js', 'cfg.js'].map(at));
    const T =
      globalThis.__keyedTake ||
      C.walkUnq(await F.loadBin(new URL('../../modules/creature/keyed/' + CFG.take, import.meta.url)));
    const P = K.playTake(T);
    return [5.0, 10.6].map((t) => Float32Array.from(P.matrices(t)));
  } catch {
    return [];
  }
}

export function splitCage(I, hw) {
  const H = new Uint32Array(I.length),
    B = new Uint32Array(I.length);
  let h = 0,
    b = 0;
  for (let t = 0; t < I.length; t += 3) {
    const x = I[t],
      y = I[t + 1],
      z = I[t + 2];
    if (x === y || y === z || x === z) continue;
    if (hw[x] > 0.5 && hw[y] > 0.5 && hw[z] > 0.5) {
      H[h++] = x;
      H[h++] = y;
      H[h++] = z;
    } else {
      B[b++] = x;
      B[b++] = y;
      B[b++] = z;
    }
  }
  return [H.slice(0, h), B.slice(0, b)];
}

export function geometry(J, mats, own) {
  const { n, P, N, id, part, dom, HI, BI, back, F, O } = J;
  const nh = back.length,
    map = new Int32Array(n).fill(-1);
  const CP = new Float32Array(3 * nh),
    CN = new Float32Array(3 * nh);
  for (let i = 0; i < nh; i++) {
    const v = back[i];
    map[v] = i;
    for (let k = 0; k < 3; k++) {
      CP[3 * i + k] = P[3 * v + k];
      CN[3 * i + k] = N[3 * v + k];
    }
  }
  const CI = new Uint32Array(HI.length);
  for (let i = 0; i < HI.length; i++) CI[i] = map[HI[i]];
  const seam = new Uint8Array(nh);
  for (let i = 0; i < BI.length; i++) {
    const q = map[BI[i]];
    if (q >= 0) seam[q] = 1;
  }
  const cell = 0.004,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < 3 * nh; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = CP[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const g0 = lo.map((v) => Math.floor(v / cell) - 2),
    dim = hi.map((v, k) => Math.min(400, Math.floor(v / cell) + 3 - g0[k]));
  const grid = new Float32Array(dim[0] * dim[1] * dim[2]).fill(1000);
  const gi = (v, k) => Math.max(1, Math.min(dim[k] - 2, Math.floor(v / cell) - g0[k]));
  const feat = new Float32Array(nh);
  for (let i = 0; i < nh; i++) {
    const k = part[back[i]],
      f = FIELDS * i;
    feat[i] = k === 5 ? 1 : k === 3 || k === 2 || k === 4 ? 0 : Math.min(F[f], F[f + 3], F[f + 5]);
    const g = (gi(CP[3 * i], 0) * dim[1] + gi(CP[3 * i + 1], 1)) * dim[2] + gi(CP[3 * i + 2], 2),
      val = k === 5 ? 100 : k === 1 ? 200 : feat[i];
    if (val < grid[g]) grid[g] = val;
  }
  const look = (x, y, z) => {
    const g = (gi(x, 0) * dim[1] + gi(y, 1)) * dim[2] + gi(z, 2);
    let b = grid[g];
    if (b < 1000) return b;
    b = 300;
    for (let a = -1; a <= 1; a++)
      for (let c = -1; c <= 1; c++)
        for (let d = -1; d <= 1; d++) {
          const q = grid[g + (a * dim[1] + c) * dim[2] + d];
          if (q < b) b = q;
        }
    return b;
  };
  const e1 = O.edge1 ?? 0.0018,
    e2 = O.edge2 ?? 0.001,
    reach = O.reach ?? 0.009;
  const edge1 = (x, y, z) => {
    const q = look(x, y, z);
    return q === 200 ? Infinity : q === 100 ? e1 * 2 : q < reach ? e1 * 0.5 : e1;
  };
  const edge2 = (x, y, z) => {
    const q = look(x, y, z);
    return q === 200 ? Infinity : q === 100 ? e2 * 3 : q < reach ? e2 * (q < 0.001 ? 0.6 : 1) : Infinity;
  };
  const D1 = densify(
    { positions: CP, normals: CN, indices: CI },
    { edge: edge1, smooth: O.round ?? 0.6, maxPasses: 1, maxTriangles: Math.min(O.maxTris1 || 130000, 200000) },
  );
  const n1 = D1.positions.length / 3;
  const D2 = densify(
    { positions: D1.positions, normals: D1.normals, indices: D1.indices },
    {
      edge: edge2,
      smooth: O.round ?? 0.6,
      maxPasses: 1,
      maxTriangles: Math.min(O.maxTris || 220000, 2 * (190000 - n)),
    },
  );
  const n2 = D2.positions.length / 3;
  const par = new Uint32Array(2 * n2);
  par.set(D1.parents);
  par.set(D2.parents.subarray(2 * n1), 2 * n1);
  const bi = new Uint32Array(3 * n2),
    bw = new Float32Array(3 * n2);
  for (let i = 0; i < nh; i++) {
    bi[3 * i] = bi[3 * i + 1] = bi[3 * i + 2] = i;
    bw[3 * i] = 1;
  }
  const ai = new Int32Array(6),
    aw = new Float64Array(6);
  for (let i = nh; i < n2; i++) {
    let c = 0;
    for (let s = 0; s < 2; s++) {
      const p = 3 * par[2 * i + s];
      for (let k = 0; k < 3; k++) {
        const w = bw[p + k];
        if (!(w > 0)) continue;
        let j = 0;
        while (j < c && ai[j] !== bi[p + k]) j++;
        if (j === c) {
          ai[c] = bi[p + k];
          aw[c++] = 0;
        }
        aw[j] += w / 2;
      }
    }
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      let b = -1;
      for (let j = 0; j < c; j++) if (aw[j] > 0 && (b < 0 || aw[j] > aw[b])) b = j;
      if (b < 0) {
        bi[3 * i + k] = bi[3 * i];
        continue;
      }
      bi[3 * i + k] = ai[b];
      bw[3 * i + k] = aw[b];
      sum += aw[b];
      aw[b] = 0;
    }
    for (let k = 0; k < 3; k++) bw[3 * i + k] /= sum;
  }
  const flat = new Float32Array(3 * n2),
    fn = new Float32Array(3 * n2);
  for (let i = 0; i < 3 * n2; i += 3) {
    let x = 0,
      y = 0,
      z = 0,
      a = 0,
      b = 0,
      c = 0;
    for (let k = i; k < i + 3; k++) {
      const w = bw[k];
      if (!w) continue;
      const v = 3 * bi[k];
      x += w * CP[v];
      y += w * CP[v + 1];
      z += w * CP[v + 2];
      a += w * CN[v];
      b += w * CN[v + 1];
      c += w * CN[v + 2];
    }
    const l = hyp(a, b, c) || 1;
    flat[i] = x;
    flat[i + 1] = y;
    flat[i + 2] = z;
    fn[i] = a / l;
    fn[i + 1] = b / l;
    fn[i + 2] = c / l;
  }
  const fade = new Float32Array(nh).fill(1);
  for (let i = 0; i < nh; i++) if (seam[i]) fade[i] = 0;
  for (let r = 1; r <= 4; r++) {
    const lim = (r - 0.5) / 5,
      to = Math.fround(r / 5);
    for (let t = 0; t < CI.length; t += 3) {
      const a = CI[t],
        b = CI[t + 1],
        c = CI[t + 2];
      if (fade[a] < lim || fade[b] < lim || fade[c] < lim) {
        if (fade[a] === 1) fade[a] = to;
        if (fade[b] === 1) fade[b] = to;
        if (fade[c] === 1) fade[c] = to;
      }
    }
  }
  const o1 = new Float32Array(3 * n2),
    o2 = new Float32Array(3 * n2),
    lim = O.maxLift ?? 0.0012,
    amp = O.relief ?? 1,
    Q = new Float64Array(FIELDS);
  const rel = (i, fine) => {
    const q = 3 * i,
      h = bi[q],
      v = back[h],
      k = part[v];
    let d = 0;
    if (amp > 0 && (k === 2 || k === 3 || (k === 0 && feat[h] <= 0.036))) {
      for (let f = 0; f < FIELDS; f++)
        Q[f] =
          bw[q] * F[FIELDS * h + f] + bw[q + 1] * F[FIELDS * bi[q + 1] + f] + bw[q + 2] * F[FIELDS * bi[q + 2] + f];
      d = amp * relief(Q, k, id[v], flat[q], flat[q + 1], flat[q + 2], fn[q + 2], fine);
    }
    if (own) {
      const e = own(flat[q], flat[q + 1], flat[q + 2], fn[q], fn[q + 1], fn[q + 2], v);
      if (Number.isFinite(e)) d += e;
    }
    return d ? d * (bw[q] * fade[h] + bw[q + 1] * fade[bi[q + 1]] + bw[q + 2] * fade[bi[q + 2]]) : 0;
  };
  const cap3 = (A, i) => {
    const d = hyp(A[i], A[i + 1], A[i + 2]);
    if (d > lim) {
      const s = lim / d;
      A[i] *= s;
      A[i + 1] *= s;
      A[i + 2] *= s;
    }
  };
  const r1 = new Float32Array(n1),
    r2 = new Float32Array(n2),
    P1 = D1.positions,
    P2 = D2.positions;
  for (let i = 0; i < n1; i++) {
    const q = 3 * i;
    r1[i] = rel(i, false);
    for (let c = q; c < q + 3; c++) o1[c] = P1[c] - flat[c] + fn[c] * r1[i];
    cap3(o1, q);
  }
  for (let i = 0; i < n2; i++) {
    const q = 3 * i,
      a = par[2 * i],
      b = par[2 * i + 1],
      nw = i >= n1;
    if (nw) for (let c = 0; c < 3; c++) o1[q + c] = 0.5 * (o1[3 * a + c] + o1[3 * b + c]);
    const d = (r2[i] = !nw && !own && !fineAt(i) ? r1[i] : rel(i, true)),
      was = nw ? 0.5 * (r1[a] + r1[b]) : r1[i];
    for (let c = 0; c < 3; c++)
      o2[q + c] = (nw ? P2[q + c] - 0.5 * (P1[3 * a + c] + P1[3 * b + c]) : 0) + fn[q + c] * (d - was);
    cap3(o2, q);
  }
  function fineAt(i) {
    const k = part[back[bi[3 * i]]];
    if (k === 3) return true;
    if (k !== 0) return false;
    for (let j = 3 * i; j < 3 * i + 3; j++) {
      const f = FIELDS * bi[j];
      if (bw[j] > 0 && F[f + 3] < 0.02 && F[f + 5] < 0.034) return true;
    }
    return false;
  }
  const geo = (X, T) => {
    const G = new Float32Array(3 * n2);
    for (let t = 0; t < T.length; t += 3) {
      const a = 3 * T[t],
        b = 3 * T[t + 1],
        c = 3 * T[t + 2];
      const ux = X[b] - X[a],
        uy = X[b + 1] - X[a + 1],
        uz = X[b + 2] - X[a + 2],
        vx = X[c] - X[a],
        vy = X[c + 1] - X[a + 1],
        vz = X[c + 2] - X[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      G[a] += x;
      G[a + 1] += y;
      G[a + 2] += z;
      G[b] += x;
      G[b + 1] += y;
      G[b + 2] += z;
      G[c] += x;
      G[c + 1] += y;
      G[c + 2] += z;
    }
    for (let i = 0; i < 3 * n2; i += 3) {
      const l = hyp(G[i], G[i + 1], G[i + 2]) || 1;
      G[i] /= l;
      G[i + 1] /= l;
      G[i + 2] /= l;
    }
    return G;
  };
  const X2 = new Float32Array(3 * n2);
  for (let i = 0; i < 3 * n2; i++) X2[i] = flat[i] + o1[i] + o2[i];
  const G0 = geo(P2, D2.indices),
    G1 = geo(X2, D2.indices);
  let agree = 0;
  for (let i = 0; i < 3 * n2; i += 31) agree += G0[i] * fn[i];
  const sg = (agree < 0 ? -1 : 1) * (O.reliefN ?? 1);
  const slot = new Int32Array(n2).fill(-1),
    list = new Uint32Array(n2);
  let ne = 0;
  for (let i = 0, q = 0; i < nh; i++, q += 3)
    if (
      Math.abs(o1[q]) +
        Math.abs(o1[q + 1]) +
        Math.abs(o1[q + 2]) +
        Math.abs(o2[q]) +
        Math.abs(o2[q + 1]) +
        Math.abs(o2[q + 2]) >
      2e-6
    ) {
      slot[i] = ne;
      list[ne++] = i;
    }
  for (let i = nh; i < n1; i++) {
    slot[i] = ne;
    list[ne++] = i;
  }
  const ne1 = ne;
  for (let i = n1; i < n2; i++) {
    slot[i] = ne;
    list[ne++] = i;
  }
  const remap = (T) => {
    const R = new Uint32Array(T.length);
    for (let i = 0; i < T.length; i++) {
      const v = T[i];
      R[i] = slot[v] >= 0 ? n + slot[v] : back[v];
    }
    return R;
  };
  const eb = new Uint32Array(3 * ne),
    ew = new Float32Array(3 * ne),
    eo = new Float32Array(12 * ne),
    ec = new Float32Array(ne);
  for (let e = 0; e < ne; e++) {
    const i = list[e],
      q = 3 * i;
    for (let c = 0; c < 3; c++) {
      eb[3 * e + c] = back[bi[q + c]];
      ew[3 * e + c] = bw[q + c];
      eo[12 * e + c] = o1[q + c];
      eo[12 * e + 3 + c] = o2[q + c];
      eo[12 * e + 6 + c] = sg * (G1[q + c] - G0[q + c]);
      eo[12 * e + 9 + c] = fn[q + c];
    }
    ec[e] = 1 - (O.cavity ?? 0.2) * ss(0.00005, 0.0004, -r2[i]);
  }
  const off = (A, a, b) => {
    const L = new Float32Array(Math.max(0, Math.ceil((b - a) / 3)));
    for (let i = a, j = 0; i < b; i += 3, j++) L[j] = hyp(A[3 * i], A[3 * i + 1], A[3 * i + 2]);
    L.sort();
    return L[Math.floor(L.length * 0.9)] || 0;
  };
  const head = [
    { idx: HI, err: 0, extra: 0 },
    { idx: remap(D1.indices), err: off(o1, nh, n1), extra: ne1 },
    { idx: remap(D2.indices), err: off(o2, n1, n2), extra: ne },
  ];
  const body = [{ idx: BI, err: 0 }];
  let headFar = [];
  if (O.thin !== 0) {
    const poses = mats?.length ? posed(J, mats) : [];
    const sep = new Float64Array(n);
    for (let v = 0; v < n; v++) {
      const b = dom[v] || 0;
      sep[v] =
        id[v] * 100 + (part[v] || 0) * 10 + (b >= 16 && b < 34 ? 1 + (b < 21 ? 0 : b < 26 ? 1 : b < 30 ? 2 : 3) : 0);
    }
    const ch = buildChain(
      { positions: P, indices: BI },
      { ratios: O.ratios || [0.5, 0.25], poses, lockBorder: true, separate: sep, dropSmall: 0 },
    );
    for (const L of ch.levels.slice(1))
      body.push({ idx: Uint32Array.from(L.indices), err: Math.max(L.error, 0.0004 * body.length) });
    const hc = buildChain(
      { positions: P, indices: HI },
      { ratios: [O.headRatio || 0.5], poses: [], lockBorder: true, separate: sep, dropSmall: 0 },
    );
    headFar = hc.levels.slice(1).map((L) => ({ idx: Uint32Array.from(L.indices), err: Math.max(L.error, 0.0003) }));
  }
  const mean = (T) => {
    let s = 0,
      c = 0;
    for (let t = 0; t < T.length; t += 3 * 37) {
      const a = 3 * T[t],
        b = 3 * T[t + 1];
      s += hyp(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
      c++;
    }
    return c ? s / c : 0.005;
  };
  return {
    n,
    ne,
    ne1,
    eb,
    ew,
    eo,
    ec,
    head,
    headFar,
    body,
    edge: mean(HI),
    bodyEdge: mean(BI),
    poses: mats?.length || 0,
  };
}
