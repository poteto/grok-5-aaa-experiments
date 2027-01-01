//
//
import { weld } from './lod_cluster.js';

class Table {
  constructor(n) {
    let c = 1024;
    while (c < n * 2) c *= 2;
    this.a = new Int32Array(c).fill(-1);
    this.b = new Int32Array(c);
    this.v = new Int32Array(c);
    this.m = c - 1;
  }
  slot(a, b) {
    let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b);
    h = (h ^ (h >>> 15)) & this.m;
    while (this.a[h] !== -1 && (this.a[h] !== a || this.b[h] !== b)) h = (h + 1) & this.m;
    return h;
  }
}
const grow = (a, n) => {
  const b = new a.constructor(n);
  b.set(a);
  return b;
};

/* 
                                              
                                                                
                                                                                                                                         
                                                                            
 */
export function refine(base, o) {
  const P0 = base.positions,
    N0 = base.normals,
    U0 = base.uvs,
    I0 = base.indices,
    nv0 = P0.length / 3;
  const W = weld({ positions: P0, indices: I0 });
  const cap = Math.max(I0.length / 3, Math.floor(o.cap || 4e5)),
    smooth = o.smooth || 0;
  const relief = U0 && o.relief ? o.relief : null,
    tol = o.tol || 0,
    coarse = o.coarse || 3;
  let vc = Math.max(1024, Math.min(cap, nv0 * 4) + nv0),
    gc = vc;
  let P = new Float32Array(vc * 3),
    N = new Float32Array(vc * 3),
    U = new Float32Array(vc * 2),
    par = new Uint32Array(vc * 2),
    wid = new Int32Array(vc);
  let G = new Float32Array(gc * 3),
    GN = new Float32Array(gc * 3),
    GE = new Float32Array(gc),
    GH = new Uint8Array(gc);
  let nv = nv0,
    nw = W.count;
  P.set(P0.subarray(0, nv0 * 3));
  N.set(N0.subarray(0, nv0 * 3));
  if (U0) U.set(U0.subarray(0, nv0 * 2));
  for (let i = 0; i < nv0; i++) {
    par[i * 2] = par[i * 2 + 1] = i;
    wid[i] = W.id[i];
  }
  let I = new Uint32Array(I0.length),
    O = new Uint32Array(I0.length / 3),
    nt = 0;
  for (let t = 0; t + 2 < I0.length; t += 3) {
    const a = wid[I0[t]],
      b = wid[I0[t + 1]],
      c = wid[I0[t + 2]];
    if (a === b || b === c || a === c) continue;
    I[nt * 3] = I0[t];
    I[nt * 3 + 1] = I0[t + 1];
    I[nt * 3 + 2] = I0[t + 2];
    O[nt++] = t / 3;
  }
  I = I.subarray(0, nt * 3);
  O = O.subarray(0, nt);
  for (let g = 0; g < nw; g++) {
    const s = W.src[g] * 3;
    G[g * 3] = P0[s];
    G[g * 3 + 1] = P0[s + 1];
    G[g * 3 + 2] = P0[s + 2];
    GE[g] = Infinity;
  }
  if (typeof o.edge === 'number') GE.fill(o.edge, 0, nw);
  else for (let i = 0; i < nv0; i++) if (o.edge[i] < GE[wid[i]]) GE[wid[i]] = o.edge[i];
  for (let t = 0; t < nt; t++) {
    const a = wid[I[t * 3]] * 3,
      b = wid[I[t * 3 + 1]] * 3,
      c = wid[I[t * 3 + 2]] * 3,
      ux = G[b] - G[a],
      uy = G[b + 1] - G[a + 1],
      uz = G[b + 2] - G[a + 2],
      vx = G[c] - G[a],
      vy = G[c + 1] - G[a + 1],
      vz = G[c + 2] - G[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    GN[a] += x;
    GN[a + 1] += y;
    GN[a + 2] += z;
    GN[b] += x;
    GN[b + 1] += y;
    GN[b + 2] += z;
    GN[c] += x;
    GN[c + 1] += y;
    GN[c + 2] += z;
  }
  let agree = 0;
  for (let i = 0; i < nv0; i++) {
    const g = wid[i] * 3;
    agree += N[i * 3] * GN[g] + N[i * 3 + 1] * GN[g + 1] + N[i * 3 + 2] * GN[g + 2];
    const s = W.src[wid[i]] * 3;
    if (N[i * 3] * N[s] + N[i * 3 + 1] * N[s + 1] + N[i * 3 + 2] * N[s + 2] < 0.9) GH[wid[i]] = 1;
  }
  for (let g = 0; g < nw * 3; g += 3) {
    const l = (Math.sqrt(GN[g] * GN[g] + GN[g + 1] * GN[g + 1] + GN[g + 2] * GN[g + 2]) || 1) * (agree < 0 ? -1 : 1);
    GN[g] /= l;
    GN[g + 1] /= l;
    GN[g + 2] /= l;
  }
  const len = (a, b) => {
    a *= 3;
    b *= 3;
    const x = G[a] - G[b],
      y = G[a + 1] - G[b + 1],
      z = G[a + 2] - G[b + 2];
    return Math.sqrt(x * x + y * y + z * z);
  };
  let scale = o.scale || 1;
  const slotOf = o.slot;
  //
  const bend = (i, j, s) => {
    const u0 = U[i * 2],
      v0 = U[i * 2 + 1],
      du = U[j * 2] - u0,
      dv = U[j * 2 + 1] - v0,
      h0 = relief(u0, v0, s),
      dh = relief(u0 + du, v0 + dv, s) - h0;
    let m = 0;
    for (let k = 1; k < 4; k++) {
      const f = k / 4,
        d = Math.abs(relief(u0 + du * f, v0 + dv * f, s) - h0 - dh * f);
      if (d > m) m = d;
    }
    return m;
  };
  for (let pass = 0; pass < (o.maxPasses || 8); pass++) {
    const E = new Table(nt * 2),
      es = new Int32Array(nt * 3),
      ratio = new Float32Array(E.m + 1),
      list = new Int32Array(nt * 3);
    let ne = 0;
    for (let t = 0; t < nt; t++)
      for (let k = 0; k < 3; k++) {
        const i = I[t * 3 + k],
          j = I[t * 3 + ((k + 1) % 3)];
        let a = wid[i],
          b = wid[j];
        if (a > b) {
          const q = a;
          a = b;
          b = q;
        }
        const h = E.slot(a, b);
        es[t * 3 + k] = h;
        if (E.a[h] === -1) {
          E.a[h] = a;
          E.b[h] = b;
          E.v[h] = -1;
          list[ne++] = h;
          const r = len(a, b) / Math.min(GE[a], GE[b]);
          ratio[h] = r;
          if (relief && r > scale && r < coarse * scale) {
            const d = bend(i, j, slotOf ? slotOf[O[t]] : 0);
            if (d < tol * scale) ratio[h] = 0;
          }
        }
      }
    let added = 0,
      marked = 0;
    for (let tries = 0; ; tries++) {
      added = 0;
      marked = 0;
      for (let e = 0; e < ne; e++) {
        const h = list[e];
        if (ratio[h] > scale) {
          E.v[h] = 0;
          marked++;
        } else E.v[h] = -2;
      }
      for (let e = 0; e < nt * 3; e++) if (E.v[es[e]] === 0) added++;
      if (nt + added <= cap) break;
      if (tries > 10 || cap - nt < nt * 0.05) {
        marked = 0;
        break;
      }
      scale *= Math.max(1.1, Math.min(1.6, Math.sqrt((nt + added) / cap)));
    }
    if (!marked || (pass > 0 && added < nt * 0.02)) break;
    if (nv + marked * 2 + 8 > vc) {
      while (nv + marked * 2 + 8 > vc) vc *= 2;
      P = grow(P, vc * 3);
      N = grow(N, vc * 3);
      U = grow(U, vc * 2);
      par = grow(par, vc * 2);
      wid = grow(wid, vc);
    }
    if (nw + marked + 8 > gc) {
      while (nw + marked + 8 > gc) gc *= 2;
      G = grow(G, gc * 3);
      GN = grow(GN, gc * 3);
      GE = grow(GE, gc);
      GH = grow(GH, gc);
    }
    const first = new Int32Array(marked),
      g0 = nw,
      v0 = nv;
    let nextC = new Int32Array(marked * 2 + 8);
    const mid = (i, j, h) => {
      let g = E.v[h];
      if (g === 0) {
        const a = wid[i],
          b = wid[j],
          A = a * 3,
          B = b * 3;
        g = nw++;
        E.v[h] = g;
        first[g - g0] = -1;
        let mx = (G[A] + G[B]) / 2,
          my = (G[A + 1] + G[B + 1]) / 2,
          mz = (G[A + 2] + G[B + 2]) / 2;
        if (smooth && !GH[a] && !GH[b] && GN[A] * GN[B] + GN[A + 1] * GN[B + 1] + GN[A + 2] * GN[B + 2] > 0.5) {
          const da = (mx - G[A]) * GN[A] + (my - G[A + 1]) * GN[A + 1] + (mz - G[A + 2]) * GN[A + 2],
            db = (mx - G[B]) * GN[B] + (my - G[B + 1]) * GN[B + 1] + (mz - G[B + 2]) * GN[B + 2],
            w = 0.5 * smooth;
          mx -= (da * GN[A] + db * GN[B]) * w;
          my -= (da * GN[A + 1] + db * GN[B + 1]) * w;
          mz -= (da * GN[A + 2] + db * GN[B + 2]) * w;
        }
        const C = g * 3;
        G[C] = mx;
        G[C + 1] = my;
        G[C + 2] = mz;
        avg(GN, A, B, C);
        GE[g] = (GE[a] + GE[b]) / 2;
        GH[g] = 0;
      }
      for (let c = first[g - g0]; c >= 0; c = nextC[c - v0]) {
        const p = par[c * 2],
          q = par[c * 2 + 1];
        if ((p === i && q === j) || (p === j && q === i)) return c;
      }
      const c = nv++,
        k = c - v0;
      if (c >= vc) {
        vc *= 2;
        P = grow(P, vc * 3);
        N = grow(N, vc * 3);
        U = grow(U, vc * 2);
        par = grow(par, vc * 2);
        wid = grow(wid, vc);
      }
      if (k >= nextC.length) nextC = grow(nextC, nextC.length * 2);
      if (first[g - g0] >= 0) GH[g] = 1;
      nextC[k] = first[g - g0];
      first[g - g0] = c;
      wid[c] = g;
      par[c * 2] = i;
      par[c * 2 + 1] = j;
      P[c * 3] = G[g * 3];
      P[c * 3 + 1] = G[g * 3 + 1];
      P[c * 3 + 2] = G[g * 3 + 2];
      avg(N, i * 3, j * 3, c * 3);
      U[c * 2] = (U[i * 2] + U[j * 2]) / 2;
      U[c * 2 + 1] = (U[i * 2 + 1] + U[j * 2 + 1]) / 2;
      return c;
    };
    const out = new Uint32Array((nt + added) * 3),
      oo = new Uint32Array(nt + added);
    let n = 0,
      org = 0;
    const tri = (a, b, c) => {
      oo[n / 3] = org;
      out[n++] = a;
      out[n++] = b;
      out[n++] = c;
    };
    for (let t = 0; t < nt; t++) {
      let h0 = es[t * 3],
        h1 = es[t * 3 + 1],
        h2 = es[t * 3 + 2],
        a = I[t * 3],
        b = I[t * 3 + 1],
        c = I[t * 3 + 2],
        q;
      org = O[t];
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
      let turn = s === 1 ? (m1 ? 1 : m2 ? 2 : 0) : !m2 ? 2 : !m1 ? 1 : 0;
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
    O = oo;
    nt = n / 3;
  }
  const L = new Float32Array(nw),
    C = new Uint32Array(nw);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = wid[I[t + k]],
        b = wid[I[t + ((k + 1) % 3)]],
        l = len(a, b);
      L[a] += l;
      L[b] += l;
      C[a]++;
      C[b]++;
    }
  const edge = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const g = wid[i];
    edge[i] = C[g] ? L[g] / C[g] : 0;
  }
  return {
    positions: P.slice(0, nv * 3),
    normals: N.slice(0, nv * 3),
    indices: I,
    parents: par.slice(0, nv * 2),
    sourceCount: nv0,
    edge,
    edgeScale: scale,
    from: O,
    weld: { id: wid.slice(0, nv), count: nw },
  };
}
function avg(A, a, b, c) {
  const x = A[a] + A[b],
    y = A[a + 1] + A[b + 1],
    z = A[a + 2] + A[b + 2],
    l = Math.sqrt(x * x + y * y + z * z) || 1;
  A[c] = x / l;
  A[c + 1] = y / l;
  A[c + 2] = z / l;
}
