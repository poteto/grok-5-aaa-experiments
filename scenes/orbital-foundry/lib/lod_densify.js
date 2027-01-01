//
import { weld } from './lod_cluster.js';

//
//
export function edgeForViews(views, pixels = 4, minEdge = 0) {
  const V = new Float64Array(views.length * 4);
  views.forEach((v, i) =>
    V.set(
      [
        v.eye[0],
        v.eye[1],
        v.eye[2],
        pixels / (v.ppu ?? v.pixelsPerUnit ?? (v.height || 1080) / (2 * Math.tan((v.fovY || 0.9) / 2))),
      ],
      i * 4,
    ),
  );
  return (x, y, z) => {
    let best = Infinity;
    for (let i = 0; i < V.length; i += 4) {
      const a = x - V[i],
        b = y - V[i + 1],
        c = z - V[i + 2],
        d = Math.sqrt(a * a + b * b + c * c) * V[i + 3];
      if (d < best) best = d;
    }
    return Math.max(best, minEdge);
  };
}

class EdgeMap {
  constructor(n) {
    let c = 1024;
    while (c < n * 2) c *= 2;
    this.k = new Float64Array(c).fill(-1);
    this.v = new Int32Array(c);
    this.m = c - 1;
  }
  slot(k) {
    let h = Math.imul((k % 4294967296) | 0, 0x9e3779b1) ^ Math.imul(Math.floor(k / 4294967296) | 0, 0x85ebca6b);
    h = (h ^ (h >>> 15)) & this.m;
    while (this.k[h] !== -1 && this.k[h] !== k) h = (h + 1) & this.m;
    return h;
  }
  get(k) {
    const h = this.slot(k);
    return this.k[h] === -1 ? -1 : this.v[h];
  }
  set(k, v) {
    const h = this.slot(k);
    this.k[h] = k;
    this.v[h] = v;
  }
}

//
//
//
//
//
//
//
//
//
//
//
export function densify(mesh, o = {}) {
  const st = mesh.stride || 3,
    off = mesh.offset || 0,
    nv0 = Math.floor(mesh.positions.length / st);
  const W = weld(mesh);
  const maxT = o.maxTriangles || 2e6,
    maxPasses = o.maxPasses || 10,
    smooth = o.smooth || 0;
  if (o.edge === undefined) throw new Error('densify needs an edge length');
  const edgeAt = typeof o.edge === 'function' ? o.edge : () => o.edge;
  let I = mesh.indices
    ? Uint32Array.from(
        mesh.indices.subarray
          ? mesh.indices.subarray(0, mesh.indices.length - (mesh.indices.length % 3))
          : mesh.indices,
      )
    : Uint32Array.from({ length: nv0 }, (_, i) => i);
  let cap = Math.max(1024, nv0 * 2);
  let P = new Float32Array(cap * 3),
    N = new Float32Array(cap * 3),
    par = new Uint32Array(cap * 2),
    wid = new Int32Array(cap);
  let G = new Float32Array(cap * 3),
    GN = new Float32Array(cap * 3),
    GE = new Float32Array(cap),
    GS = new Uint32Array(cap),
    GH = new Uint8Array(cap);
  let nv = nv0,
    nw = W.count;
  const grow = () => {
    cap *= 2;
    const g = (a, s) => {
      const b = new a.constructor(cap * s);
      b.set(a);
      return b;
    };
    P = g(P, 3);
    N = g(N, 3);
    par = g(par, 2);
    wid = g(wid, 1);
    G = g(G, 3);
    GN = g(GN, 3);
    GE = g(GE, 1);
    GS = g(GS, 1);
    GH = g(GH, 1);
  };
  for (let i = 0; i < nv0; i++) {
    for (let k = 0; k < 3; k++) P[i * 3 + k] = mesh.positions[i * st + off + k];
    par[i * 2] = par[i * 2 + 1] = i;
    wid[i] = W.id[i];
  }
  for (let i = 0; i < nw; i++) {
    for (let k = 0; k < 3; k++) G[i * 3 + k] = P[W.src[i] * 3 + k];
    GS[i] = W.src[i];
  }
  {
    let n = 0;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = wid[I[t]],
        b = wid[I[t + 1]],
        c = wid[I[t + 2]];
      if (a !== b && b !== c && a !== c) {
        I[n++] = I[t];
        I[n++] = I[t + 1];
        I[n++] = I[t + 2];
      }
    }
    I = I.slice(0, n);
  }
  const geo = normalsOf(P, I, nv0, wid, nw);
  GN.set(geo.welded);
  let flip = 1;
  if (mesh.normals) {
    const ns = mesh.normalStride || st,
      no = mesh.normalOffset ?? (mesh.normals === mesh.positions ? off + 3 : 0);
    let agree = 0;
    for (let i = 0; i < nv0; i++) {
      for (let k = 0; k < 3; k++) {
        N[i * 3 + k] = mesh.normals[i * ns + no + k];
        agree += N[i * 3 + k] * geo.per[i * 3 + k];
      }
      const s0 = W.src[wid[i]] * 3;
      if (N[i * 3] * N[s0] + N[i * 3 + 1] * N[s0 + 1] + N[i * 3 + 2] * N[s0 + 2] < 0.9) GH[wid[i]] = 1;
    }
    if (agree < 0) {
      flip = -1;
      for (let i = 0; i < nw * 3; i++) GN[i] = -GN[i];
    } //
  } else N.set(geo.per);
  for (let i = 0; i < nw; i++) GE[i] = edgeAt(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]);
  const KEY = 67108864,
    key = (a, b) => (a < b ? a * KEY + b : b * KEY + a);
  const len = (a, b) => {
    a *= 3;
    b *= 3;
    const x = G[a] - G[b],
      y = G[a + 1] - G[b + 1],
      z = G[a + 2] - G[b + 2];
    return Math.sqrt(x * x + y * y + z * z);
  };
  let grow2 = 1; //
  for (let pass = 0; pass < maxPasses; pass++) {
    const nt = I.length / 3,
      E = new EdgeMap(nt * 2);
    const slotOf = new Int32Array(nt * 3),
      ratio = new Float32Array(E.k.length);
    for (let t = 0; t < nt; t++) {
      const A = wid[I[t * 3]],
        B = wid[I[t * 3 + 1]],
        C = wid[I[t * 3 + 2]];
      if (A === B || B === C || A === C) {
        slotOf[t * 3] = -1;
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const a = k === 0 ? A : k === 1 ? B : C,
          b = k === 0 ? B : k === 1 ? C : A,
          kk = key(a, b),
          h = E.slot(kk);
        slotOf[t * 3 + k] = h;
        if (E.k[h] === -1) {
          E.k[h] = kk;
          const l = len(a, b);
          //
          let e = Math.min(GE[a], GE[b]);
          if (typeof o.edge === 'function' && l > e * 0.5)
            e = Math.min(
              e,
              edgeAt((G[a * 3] + G[b * 3]) / 2, (G[a * 3 + 1] + G[b * 3 + 1]) / 2, (G[a * 3 + 2] + G[b * 3 + 2]) / 2),
            );
          ratio[h] = l / e;
        }
      }
    }
    //
    let added = 0,
      marked = 0;
    for (let tries = 0; ; tries++) {
      added = 0;
      marked = 0;
      for (let h = 0; h < ratio.length; h++)
        if (E.k[h] >= 0) {
          if (ratio[h] > grow2) {
            E.v[h] = 0;
            marked++;
          } else E.v[h] = -2;
        }
      for (let t = 0; t < nt; t++)
        if (slotOf[t * 3] >= 0)
          added += (E.v[slotOf[t * 3]] === 0) + (E.v[slotOf[t * 3 + 1]] === 0) + (E.v[slotOf[t * 3 + 2]] === 0);
      if (nt + added <= maxT) break;
      if (tries > 12 || maxT - nt < nt * 0.05) {
        marked = 0;
        break;
      }
      grow2 *= 1.25;
    }
    if (!marked) break;
    const copies = new EdgeMap(marked * 2 + 64);
    const mid = (i, j, h) => {
      let g = E.v[h];
      if (nv + 1 >= cap) grow();
      if (g === 0) {
        const a = wid[i],
          b = wid[j],
          A = a * 3,
          B = b * 3;
        g = nw++;
        E.v[h] = g;
        let mx = (G[A] + G[B]) / 2,
          my = (G[A + 1] + G[B + 1]) / 2,
          mz = (G[A + 2] + G[B + 2]) / 2;
        if (smooth && !GH[a] && !GH[b] && GN[A] * GN[B] + GN[A + 1] * GN[B + 1] + GN[A + 2] * GN[B + 2] > 0.5) {
          const da = (mx - G[A]) * GN[A] + (my - G[A + 1]) * GN[A + 1] + (mz - G[A + 2]) * GN[A + 2];
          const db = (mx - G[B]) * GN[B] + (my - G[B + 1]) * GN[B + 1] + (mz - G[B + 2]) * GN[B + 2],
            w = 0.5 * smooth;
          mx -= (da * GN[A] + db * GN[B]) * w;
          my -= (da * GN[A + 1] + db * GN[B + 1]) * w;
          mz -= (da * GN[A + 2] + db * GN[B + 2]) * w;
        }
        G[g * 3] = mx;
        G[g * 3 + 1] = my;
        G[g * 3 + 2] = mz;
        avgN(GN, a, b, GN, g);
        GE[g] = edgeAt(mx, my, mz);
        GS[g] = GS[a];
        GH[g] = 0;
      }
      const ck = key(i, j);
      let c = copies.get(ck);
      if (c < 0) {
        c = nv++;
        copies.set(ck, c);
        wid[c] = g;
        par[c * 2] = i;
        par[c * 2 + 1] = j;
        P[c * 3] = G[g * 3];
        P[c * 3 + 1] = G[g * 3 + 1];
        P[c * 3 + 2] = G[g * 3 + 2];
        avgN(N, i, j, N, c);
      } else GH[g] = 1;
      return c;
    };
    const out = new Uint32Array((nt + added) * 3);
    let n = 0;
    const tri = (a, b, c) => {
      out[n++] = a;
      out[n++] = b;
      out[n++] = c;
    };
    for (let t = 0; t < nt; t++) {
      let h0 = slotOf[t * 3],
        h1 = slotOf[t * 3 + 1],
        h2 = slotOf[t * 3 + 2],
        q;
      if (h0 < 0) continue;
      let a = I[t * 3],
        b = I[t * 3 + 1],
        c = I[t * 3 + 2];
      const m0 = E.v[h0] >= 0,
        m1 = E.v[h1] >= 0,
        m2 = E.v[h2] >= 0,
        s = m0 + m1 + m2;
      if (!s) {
        tri(a, b, c);
        continue;
      }
      if (s === 3) {
        const ab = mid(a, b, h0),
          bc = mid(b, c, h1),
          ca = mid(c, a, h2);
        tri(a, ab, ca);
        tri(ab, b, bc);
        tri(ca, bc, c);
        tri(ab, bc, ca);
        continue;
      }
      let turn = s === 1 ? (m1 ? 1 : m2 ? 2 : 0) : !m2 ? 2 : !m1 ? 1 : 0; //
      while (turn--) {
        q = a;
        a = b;
        b = c;
        c = q;
        q = h0;
        h0 = h1;
        h1 = h2;
        h2 = q;
      }
      if (s === 1) {
        const ab = mid(a, b, h0);
        tri(a, ab, c);
        tri(ab, b, c);
        continue;
      }
      const bc = mid(b, c, h1),
        ca = mid(c, a, h2);
      if (len(wid[a], wid[bc]) <= len(wid[b], wid[ca])) {
        tri(a, b, bc);
        tri(a, bc, ca);
      } else {
        tri(a, b, ca);
        tri(b, bc, ca);
      }
      tri(ca, bc, c);
    }
    I = out;
  }
  //
  const L = new Float32Array(nw),
    C = new Uint32Array(nw);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = wid[I[t + k]],
        b = wid[I[t + ((k + 1) % 3)]];
      const l = len(a, b);
      L[a] += l;
      L[b] += l;
      C[a]++;
      C[b]++;
    }
  for (let i = 0; i < nw; i++) if (C[i]) L[i] /= C[i];
  if (o.displace) {
    const before = normalsOf(P, I, nv, null, 0).per;
    const D = new Float32Array(nw * 3),
      pin = o.pinBorder ? borderOf(I, wid, nw) : null;
    for (let g = 0; g < nw; g++) {
      if (!C[g] || (pin && pin[g])) continue;
      let f = 1;
      if (o.fade) {
        f = 1 - Math.min(1, Math.max(0, (L[g] - o.fade[0]) / (o.fade[1] - o.fade[0])));
        f = f * f * (3 - 2 * f);
        if (f <= 0) continue;
      }
      const q = g * 3,
        r = o.displace(G[q], G[q + 1], G[q + 2], GN[q], GN[q + 1], GN[q + 2], L[g], GS[g]);
      if (typeof r === 'number') {
        D[q] = GN[q] * r * f;
        D[q + 1] = GN[q + 1] * r * f;
        D[q + 2] = GN[q + 2] * r * f;
      } else if (r) {
        D[q] = r[0] * f;
        D[q + 1] = r[1] * f;
        D[q + 2] = r[2] * f;
      }
    }
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] += D[wid[i] * 3 + k];
    //
    const after = normalsOf(P, I, nv, null, 0).per;
    for (let i = 0; i < nv * 3; i += 3) {
      const x = N[i] + flip * (after[i] - before[i]),
        y = N[i + 1] + flip * (after[i + 1] - before[i + 1]),
        z = N[i + 2] + flip * (after[i + 2] - before[i + 2]),
        l = Math.sqrt(x * x + y * y + z * z) || 1;
      N[i] = x / l;
      N[i + 1] = y / l;
      N[i + 2] = z / l;
    }
  }
  const res = {
    positions: P.slice(0, nv * 3),
    normals: N.slice(0, nv * 3),
    indices: I,
    parents: par.slice(0, nv * 2),
    sourceCount: nv0,
    attrs: {},
    edgeScale: grow2,
  };
  res.edge = new Float32Array(nv);
  for (let i = 0; i < nv; i++) res.edge[i] = L[wid[i]];
  for (const [name, a] of Object.entries(mesh.attrs || {}))
    res.attrs[name] = interpolate(res, a.data, a.size, a.stride || a.size, a.offset || 0, !!a.nearest);
  return res;
}

//
export function interpolate(dense, data, size, stride = size, offset = 0, nearest = false) {
  const n = dense.parents.length / 2,
    out = Array.isArray(data) ? new Float32Array(n * size) : new data.constructor(n * size);
  const round = !(out instanceof Float32Array || out instanceof Float64Array);
  for (let i = 0; i < dense.sourceCount; i++)
    for (let k = 0; k < size; k++) out[i * size + k] = data[i * stride + offset + k];
  for (let i = dense.sourceCount; i < n; i++) {
    const a = dense.parents[i * 2] * size,
      b = dense.parents[i * 2 + 1] * size;
    for (let k = 0; k < size; k++)
      out[i * size + k] = nearest
        ? out[a + k]
        : round
          ? Math.round((out[a + k] + out[b + k]) / 2)
          : (out[a + k] + out[b + k]) / 2;
  }
  return out;
}

//
export function interpolateSkin(dense, joints, weights, size = 4) {
  const n = dense.parents.length / 2,
    J = new (Array.isArray(joints) ? Uint16Array : joints.constructor)(n * size),
    Wt = new Float32Array(n * size);
  for (let i = 0; i < dense.sourceCount * size; i++) {
    J[i] = joints[i];
    Wt[i] = weights[i];
  }
  const js = new Float64Array(size * 2),
    ws = new Float64Array(size * 2);
  for (let i = dense.sourceCount; i < n; i++) {
    let m = 0;
    for (let s = 0; s < 2; s++) {
      const p = dense.parents[i * 2 + s] * size;
      for (let k = 0; k < size; k++) {
        const w = Wt[p + k] * 0.5;
        if (w <= 0) continue;
        let q = 0;
        while (q < m && js[q] !== J[p + k]) q++;
        if (q === m) {
          js[m] = J[p + k];
          ws[m++] = 0;
        }
        ws[q] += w;
      }
    }
    let sum = 0;
    for (let k = 0; k < size; k++) {
      let b = -1;
      for (let q = 0; q < m; q++) if (ws[q] > 0 && (b < 0 || ws[q] > ws[b])) b = q;
      if (b < 0) {
        J[i * size + k] = k ? J[i * size] : J[dense.parents[i * 2] * size];
        continue;
      }
      J[i * size + k] = js[b];
      Wt[i * size + k] = ws[b];
      sum += ws[b];
      ws[b] = 0;
    }
    if (sum > 0) for (let k = 0; k < size; k++) Wt[i * size + k] /= sum;
  }
  return { joints: J, weights: Wt };
}

function avgN(A, a, b, B, c) {
  const x = A[a * 3] + A[b * 3],
    y = A[a * 3 + 1] + A[b * 3 + 1],
    z = A[a * 3 + 2] + A[b * 3 + 2],
    l = Math.sqrt(x * x + y * y + z * z) || 1;
  B[c * 3] = x / l;
  B[c * 3 + 1] = y / l;
  B[c * 3 + 2] = z / l;
}

export function normalsOf(P, I, nv, wid, nw) {
  const per = new Float32Array(nv * 3),
    w = wid ? new Float32Array(nw * 3) : null;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      per[v * 3] += x;
      per[v * 3 + 1] += y;
      per[v * 3 + 2] += z;
      if (w) {
        const g = wid[v] * 3;
        w[g] += x;
        w[g + 1] += y;
        w[g + 2] += z;
      }
    }
  }
  for (const A of [per, w])
    if (A)
      for (let i = 0; i < A.length; i += 3) {
        const l = Math.sqrt(A[i] * A[i] + A[i + 1] * A[i + 1] + A[i + 2] * A[i + 2]);
        if (l > 0) {
          A[i] /= l;
          A[i + 1] /= l;
          A[i + 2] /= l;
        } else A[i + 1] = 1;
      }
  return { per, welded: w };
}

function borderOf(I, wid, nw) {
  const E = new EdgeMap(I.length),
    K = 67108864,
    key = (a, b) => (a < b ? a * K + b : b * K + a),
    out = new Uint8Array(nw);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const kk = key(wid[I[t + k]], wid[I[t + ((k + 1) % 3)]]);
      E.set(kk, Math.max(0, E.get(kk)) + 1);
    }
  for (let h = 0; h < E.k.length; h++)
    if (E.k[h] >= 0 && E.v[h] === 1) {
      out[Math.floor(E.k[h] / K)] = 1;
      out[E.k[h] % K] = 1;
    }
  return out;
}

//
//
export function cavity(dense, { radius, strength = 1, floor = 0.3 } = {}) {
  const P = dense.positions,
    N = dense.normals,
    I = dense.indices,
    nv = P.length / 3,
    W = weld(dense),
    nw = W.count;
  const X = new Float32Array(nw * 3),
    M = new Float32Array(nw * 3);
  for (let g = 0; g < nw; g++) for (let k = 0; k < 3; k++) X[g * 3 + k] = P[W.src[g] * 3 + k];
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) M[W.id[i] * 3 + k] += N[i * 3 + k];
  let mean = 0,
    cnt = 0;
  if (dense.edge)
    for (let i = 0; i < nv; i += 97)
      if (dense.edge[i] > 0) {
        mean += dense.edge[i];
        cnt++;
      }
  mean = cnt ? mean / cnt : 1;
  const R = radius || mean * 6,
    steps = Math.max(2, Math.min(40, Math.round((R / mean) ** 2 / 3)));
  let A = X.slice(),
    B = new Float32Array(nw * 3);
  const C = new Float32Array(nw);
  for (let t = 0; t < I.length; t++) C[W.id[I[t]]] += 2;
  for (let s = 0; s < steps; s++) {
    B.fill(0);
    for (let t = 0; t < I.length; t += 3) {
      const a = W.id[I[t]] * 3,
        b = W.id[I[t + 1]] * 3,
        c = W.id[I[t + 2]] * 3;
      for (let k = 0; k < 3; k++) {
        B[a + k] += A[b + k] + A[c + k];
        B[b + k] += A[a + k] + A[c + k];
        B[c + k] += A[a + k] + A[b + k];
      }
    }
    for (let g = 0; g < nw; g++) for (let k = 0; k < 3; k++) B[g * 3 + k] = C[g] ? B[g * 3 + k] / C[g] : A[g * 3 + k];
    [A, B] = [B, A];
  }
  const out = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const g = W.id[i] * 3,
      l = Math.sqrt(M[g] ** 2 + M[g + 1] ** 2 + M[g + 2] ** 2) || 1;
    const d = ((A[g] - X[g]) * M[g] + (A[g + 1] - X[g + 1]) * M[g + 1] + (A[g + 2] - X[g + 2]) * M[g + 2]) / l;
    out[i] = Math.max(floor, Math.min(1, 1 - (Math.max(0, d) / R) * 4 * strength));
  }
  return out;
}

//
//
//
export function heightMap(data, width, rows, { tile = 1, height = 0.05, mid = 0.5 } = {}) {
  const mips = [{ d: Float32Array.from(data), w: width, h: rows }];
  while (mips.at(-1).w > 1 && mips.at(-1).h > 1) {
    const m = mips.at(-1),
      w = m.w >> 1,
      h = m.h >> 1,
      d = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * 2 * m.w + x * 2;
        d[y * w + x] = (m.d[i] + m.d[i + 1] + m.d[i + m.w] + m.d[i + m.w + 1]) / 4;
      }
    mips.push({ d, w, h });
  }
  const at = (m, u, v) => {
    const x = u * m.w - 0.5,
      y = v * m.h - 0.5,
      i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j;
    const x0 = ((i % m.w) + m.w) % m.w,
      x1 = (x0 + 1) % m.w,
      y0 = ((j % m.h) + m.h) % m.h,
      y1 = (y0 + 1) % m.h,
      d = m.d;
    return (
      (d[y0 * m.w + x0] * (1 - fx) + d[y0 * m.w + x1] * fx) * (1 - fy) +
      (d[y1 * m.w + x0] * (1 - fx) + d[y1 * m.w + x1] * fx) * fy
    );
  };
  return (x, y, z, nx, ny, nz, edge) => {
    const l = Math.max(0, Math.min(mips.length - 1, Math.log2(Math.max(1e-9, (edge * 2 * width) / tile)))),
      l0 = Math.floor(l),
      l1 = Math.min(mips.length - 1, l0 + 1),
      f = l - l0;
    const s = (u, v) => at(mips[l0], u / tile, v / tile) * (1 - f) + at(mips[l1], u / tile, v / tile) * f;
    const a = nx ** 4,
      b = ny ** 4,
      c = nz ** 4,
      t = a + b + c || 1;
    return (
      (((a > 0.01 ? s(z, y) * a : 0) + (b > 0.01 ? s(x, z) * b : 0) + (c > 0.01 ? s(x, y) * c : 0)) /
        ((a > 0.01 ? a : 0) + (b > 0.01 ? b : 0) + (c > 0.01 ? c : 0) || t) -
        mid) *
      height
    );
  };
}

//
//

function hash(x, y, z) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = hash(i, j, k),
    b = hash(i + 1, j, k),
    c = hash(i, j + 1, k),
    d = hash(i + 1, j + 1, k),
    e = hash(i, j, k + 1),
    f = hash(i + 1, j, k + 1),
    g = hash(i, j + 1, k + 1),
    h = hash(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v,
    q = e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v;
  return (p + (q - p) * w) * 2 - 1;
}
//
export function relief({ scale = 1, height = 0.1, octaves = 6, gain = 0.5, ridged = true } = {}) {
  return (x, y, z, nx, ny, nz, edge) => {
    let s = 0,
      f = 1 / scale,
      a = height;
    for (let o = 0; o < octaves; o++, f *= 2.03, a *= gain) {
      const keep = Math.min(1, Math.max(0, 1 / (f * edge * 2) - 1));
      if (keep <= 0) break;
      let n = noise(x * f + o * 17.1, y * f + o * 3.7, z * f);
      if (ridged) n = 0.5 - Math.abs(n) * 1.6;
      s += n * a * keep;
    }
    return s;
  };
}
