//

/*                                                                     */
export function topology(P, I, tp = null, { eps = 2e-5 } = {}) {
  const n = P.length / 3,
    map = new Map(),
    rep = new Int32Array(n),
    src = [];
  const q = 1 / eps;
  for (let i = 0; i < n; i++) {
    const k = Math.round(P[i * 3] * q) + ',' + Math.round(P[i * 3 + 1] * q) + ',' + Math.round(P[i * 3 + 2] * q);
    let r = map.get(k);
    if (r === undefined) {
      r = src.length;
      src.push(i);
      map.set(k, r);
    }
    rep[i] = r;
  }
  const nv = src.length,
    T = [],
    TT = [];
  for (let t = 0; t < I.length / 3; t++) {
    const a = rep[I[t * 3]],
      b = rep[I[t * 3 + 1]],
      c = rep[I[t * 3 + 2]];
    if (a === b || b === c || a === c) continue;
    T.push(a, b, c);
    TT.push(tp ? tp[t] : 0);
  }
  const nt = T.length / 3,
    par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (x) => {
    while (par[x] !== x) {
      par[x] = par[par[x]];
      x = par[x];
    }
    return x;
  };
  for (let t = 0; t < nt; t++) {
    const a = find(T[t * 3]),
      b = find(T[t * 3 + 1]);
    if (a !== b) par[b] = a;
    const c = find(T[t * 3 + 2]),
      a2 = find(a);
    if (a2 !== c) par[c] = a2;
  }
  const E = new Map();
  for (let t = 0; t < nt; t++)
    for (let j = 0; j < 3; j++) {
      const a = T[t * 3 + j],
        b = T[t * 3 + ((j + 1) % 3)],
        k = a < b ? a * nv + b : b * nv + a;
      const e = E.get(k);
      if (e) {
        e[0]++;
        e[1] += a < b ? 1 : -1;
      } else E.set(k, [1, a < b ? 1 : -1, a, b, t]);
    }
  const comp = new Map(),
    shells = [];
  for (let t = 0; t < nt; t++) {
    const r = find(T[t * 3]);
    let s = comp.get(r);
    if (!s) {
      s = { tris: [], open: 0, edges: 0, bad: 0, border: [] };
      comp.set(r, s);
      shells.push(s);
    }
    s.tris.push(t);
  }
  for (const e of E.values()) {
    const s = comp.get(find(e[2]));
    s.edges++;
    if (e[0] === 1) {
      s.open++;
      s.border.push([e[2], e[3], e[4]]);
    } else if (e[1] !== 0) s.bad++;
  }
  const vtag = new Int32Array(nv).fill(-1);
  for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) if (vtag[T[t * 3 + j]] < 0) vtag[T[t * 3 + j]] = TT[t];
  return { src: Int32Array.from(src), T: Int32Array.from(T), TT: Int32Array.from(TT), nv, nt, shells, vtag };
}
export function gather(topo, P, out = new Float64Array(topo.nv * 3)) {
  const s = topo.src;
  for (let i = 0; i < s.length; i++) {
    const k = s[i] * 3;
    out[i * 3] = P[k];
    out[i * 3 + 1] = P[k + 1];
    out[i * 3 + 2] = P[k + 2];
  }
  return out;
}

/*                                                                                                             */
function loops(border) {
  const next = new Map();
  for (const [a, b, t] of border) {
    let l = next.get(a);
    if (!l) next.set(a, (l = []));
    l.push([b, t]);
  }
  const out = [];
  for (const [a0] of next) {
    while (next.get(a0).length) {
      const L = [];
      let a = a0,
        t0 = next.get(a0)[0][1];
      for (let g = 0; g < 100000; g++) {
        const l = next.get(a);
        if (!l || !l.length) break;
        const [b] = l.pop();
        L.push(a);
        a = b;
        if (a === a0) break;
      }
      if (L.length >= 3) out.push({ L, t: t0, closed: a === a0 });
    }
  }
  return out;
}

/*                                                                                                                         */
function stitch(V, A, B) {
  const d = (i, j) => Math.hypot(V[i * 3] - V[j * 3], V[i * 3 + 1] - V[j * 3 + 1], V[i * 3 + 2] - V[j * 3 + 2]);
  const a = A.slice(),
    b = B.slice().reverse(); //
  let k0 = 0;
  for (let k = 1; k < b.length; k++) if (d(a[0], b[k]) < d(a[0], b[k0])) k0 = k;
  const bb = b.slice(k0).concat(b.slice(0, k0));
  a.push(a[0]);
  bb.push(bb[0]);
  //
  const q = Math.floor(A.length / 4),
    r = Math.floor(B.length / 4),
    o = Math.floor((3 * B.length) / 4);
  if (d(a[q], bb[r]) > d(a[q], bb[o])) return null;
  const T = [];
  let i = 0,
    j = 0;
  while (i < a.length - 1 || j < bb.length - 1) {
    if (j === bb.length - 1 || (i < a.length - 1 && d(a[i + 1], bb[j]) <= d(a[i], bb[j + 1]))) {
      T.push(a[i + 1], a[i], bb[j]);
      i++;
    } else {
      T.push(a[i], bb[j], bb[j + 1]);
      j++;
    }
  }
  return T;
}

/* 
                                                    
                                                                                   
                                                                                                                                      
 */
export class Solid {
  constructor(
    topo,
    V,
    {
      cap = true,
      one = false,
      keep = null,
      maxCap = 1.0,
      maxFlat = 0.62,
      minTh = 0.001,
      rings = false,
      all = false,
    } = {},
  ) {
    this.topo = topo;
    const tri = [],
      tag = [],
      grp = [],
      caps = [];
    this.groups = [];
    this.dropped = [];
    this.capped = 0;
    const T = topo.T;
    let gi = 0;
    const info = [];
    for (const s of topo.shells) {
      if (keep && !keep(s)) continue;
      const o = T[s.tris[0] * 3] * 3,
        ox = V[o],
        oy = V[o + 1],
        oz = V[o + 2];
      let vol = 0,
        area = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        capA = 0;
      const acc = (ax, ay, az, bx, by, bz, cx, cy, cz, isCap) => {
        const ux = bx - ax,
          uy = by - ay,
          uz = bz - az,
          vx = cx - ax,
          vy = cy - ay,
          vz = cz - az,
          X = uy * vz - uz * vy,
          Y = uz * vx - ux * vz,
          Z = ux * vy - uy * vx,
          A = Math.hypot(X, Y, Z) / 2;
        if (isCap) capA += A;
        else {
          area += A;
          nx += X / 2;
          ny += Y / 2;
          nz += Z / 2;
        }
        vol += (ax * X + ay * Y + az * Z) / 6;
      };
      for (const t of s.tris) {
        const a = T[t * 3] * 3,
          b = T[t * 3 + 1] * 3,
          c = T[t * 3 + 2] * 3;
        acc(
          V[a] - ox,
          V[a + 1] - oy,
          V[a + 2] - oz,
          V[b] - ox,
          V[b + 1] - oy,
          V[b + 2] - oz,
          V[c] - ox,
          V[c + 1] - oy,
          V[c + 2] - oz,
          false,
        );
      }
      let L = s.border.length ? loops(s.border) : [],
        ring = null;
      if (rings && L.length === 2 && L.every((l) => l.closed && l.L.length >= 12)) {
        ring = stitch(V, L[0].L, L[1].L);
        if (ring) {
          for (let k = 0; k < ring.length; k += 3) {
            const a = ring[k] * 3,
              b = ring[k + 1] * 3,
              c = ring[k + 2] * 3;
            acc(
              V[a] - ox,
              V[a + 1] - oy,
              V[a + 2] - oz,
              V[b] - ox,
              V[b + 1] - oy,
              V[b + 2] - oz,
              V[c] - ox,
              V[c + 1] - oy,
              V[c + 2] - oz,
              true,
            );
          }
          L = [];
        }
      }
      for (const { L: l } of L) {
        let x = 0,
          y = 0,
          z = 0;
        for (const i of l) {
          x += V[i * 3];
          y += V[i * 3 + 1];
          z += V[i * 3 + 2];
        }
        x = x / l.length - ox;
        y = y / l.length - oy;
        z = z / l.length - oz;
        for (let i = 0; i < l.length; i++) {
          const a = l[i] * 3,
            b = l[(i + 1) % l.length] * 3;
          acc(V[b] - ox, V[b + 1] - oy, V[b + 2] - oz, V[a] - ox, V[a + 1] - oy, V[a + 2] - oz, x, y, z, true);
        }
      }
      info.push({ s, vol, area, net: Math.hypot(nx, ny, nz), capA, L, ring });
    }
    this.info = info;
    const add = (i, g, flip) => {
      const s = i.s;
      for (const t of s.tris) {
        tri.push(T[t * 3], flip ? T[t * 3 + 2] : T[t * 3 + 1], flip ? T[t * 3 + 1] : T[t * 3 + 2]);
        tag.push(topo.TT[t]);
        grp.push(g);
      }
      if (i.ring) {
        this.capped++;
        for (let k = 0; k < i.ring.length; k += 3) {
          tri.push(i.ring[k], i.ring[k + (flip ? 2 : 1)], i.ring[k + (flip ? 1 : 2)]);
          tag.push(-1 - topo.TT[s.tris[0]]);
          grp.push(g);
        }
      }
      if (cap)
        for (const { L, t } of i.L) {
          const c = topo.nv + caps.length;
          caps.push(Int32Array.from(L));
          this.capped++;
          for (let k = 0; k < L.length; k++) {
            const a = L[k],
              b = L[(k + 1) % L.length];
            tri.push(flip ? a : b, flip ? b : a, c);
            tag.push(-1 - topo.TT[t]);
            grp.push(g);
          }
        }
    };
    if (all) {
      for (const i of info) {
        for (const t of i.s.tris) {
          tri.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]);
          tag.push(topo.TT[t]);
          grp.push(0);
        }
      }
      this.groups.push({ closed: false });
    } else if (one) {
      //
      const big = Math.max(0, ...info.map((i) => i.area));
      for (const i of info) {
        if (i.area < big * 0.02 && i.s.open && i.net / i.area > 0.5) {
          this.dropped.push(i);
          continue;
        }
        add(i, 0, i.vol < 0);
      }
      this.groups.push({ closed: true });
      gi = 1;
    } else
      for (const i of info) {
        const { s, vol, area, net, capA } = i;
        if (area <= 0) continue;
        const open = s.open > 0;
        if (i.ring) {
          if ((2 * Math.abs(vol)) / area < minTh || capA / area > 1.5) {
            this.dropped.push(i);
            continue;
          }
          add(i, gi++, vol < 0);
          this.groups.push({ closed: true });
          continue;
        }
        if (open && (!cap || net / area > maxFlat || capA / area > maxCap || (2 * Math.abs(vol)) / area < minTh)) {
          this.dropped.push(i);
          continue;
        }
        if (Math.abs(vol) < 1e-11) {
          this.dropped.push(i);
          continue;
        }
        add(i, gi++, vol < 0);
        this.groups.push({ closed: !open && !s.bad });
      }
    this.caps = caps;
    this.I = Int32Array.from(tri);
    this.tag = Int32Array.from(tag);
    this.grp = Int32Array.from(grp);
    this.nt = this.tag.length;
    this.V = new Float64Array((topo.nv + caps.length) * 3);
    this.fill(V);
    this.build();
    this.hid = new Uint8Array(this.nt);
    this.exact =
      !all && (cap || rings) && info.every((i) => this.dropped.includes(i) || (!i.s.bad && i.L.every((l) => l.closed)));
  }
  /*                                                                                      */
  expose(e = 4e-4) {
    if (this.groups.length < 2) return;
    const { I, V } = this;
    for (let t = 0; t < this.nt; t++) {
      const a = I[t * 3] * 3,
        b = I[t * 3 + 1] * 3,
        c = I[t * 3 + 2] * 3;
      const ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        vx = V[c] - V[a],
        vy = V[c + 1] - V[a + 1],
        vz = V[c + 2] - V[a + 2];
      let X = uy * vz - uz * vy,
        Y = uz * vx - ux * vz,
        Z = ux * vy - uy * vx;
      const l = Math.hypot(X, Y, Z);
      if (l < 1e-14) {
        this.hid[t] = 1;
        continue;
      }
      X *= e / l;
      Y *= e / l;
      Z *= e / l;
      const mx = (V[a] + V[b] + V[c]) / 3,
        my = (V[a + 1] + V[b + 1] + V[c + 1]) / 3,
        mz = (V[a + 2] + V[b + 2] + V[c + 2]) / 3;
      if (!this.inside(mx + X, my + Y, mz + Z)) continue;
      let hid = 1;
      if (l > 4e-4)
        for (const k of [a, b, c]) {
          if (
            !this.inside(0.25 * mx + 0.75 * V[k] + X, 0.25 * my + 0.75 * V[k + 1] + Y, 0.25 * mz + 0.75 * V[k + 2] + Z)
          ) {
            hid = 0;
            break;
          }
        }
      this.hid[t] = hid;
    }
  }
  fill(V) {
    const W = this.V,
      n = this.topo.nv;
    W.set(V);
    this.caps.forEach((L, k) => {
      let x = 0,
        y = 0,
        z = 0;
      for (const i of L) {
        x += W[i * 3];
        y += W[i * 3 + 1];
        z += W[i * 3 + 2];
      }
      const o = (n + k) * 3;
      W[o] = x / L.length;
      W[o + 1] = y / L.length;
      W[o + 2] = z / L.length;
    });
  }
  build() {
    const nt = this.nt,
      I = this.I,
      V = this.V,
      C = new Float64Array(nt * 3),
      ord = new Int32Array(nt);
    for (let t = 0; t < nt; t++) {
      ord[t] = t;
      for (let k = 0; k < 3; k++)
        C[t * 3 + k] = (V[I[t * 3] * 3 + k] + V[I[t * 3 + 1] * 3 + k] + V[I[t * 3 + 2] * 3 + k]) / 3;
    }
    const maxN = Math.max(1, 2 * nt),
      L = new Int32Array(maxN),
      R = new Int32Array(maxN),
      S = new Int32Array(maxN),
      N = new Int32Array(maxN),
      G = new Int32Array(maxN);
    let nn = 0;
    const rec = (s, e) => {
      const id = nn++;
      S[id] = s;
      N[id] = e - s;
      L[id] = -1;
      R[id] = -1;
      let g = this.grp[ord[s]];
      for (let i = s + 1; i < e; i++)
        if (this.grp[ord[i]] !== g) {
          g = -1;
          break;
        }
      G[id] = g;
      if (e - s <= 6) return id;
      let lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = s; i < e; i++)
        for (let k = 0; k < 3; k++) {
          const v = C[ord[i] * 3 + k];
          if (v < lo[k]) lo[k] = v;
          if (v > hi[k]) hi[k] = v;
        }
      const ax =
        hi[0] - lo[0] > hi[1] - lo[1] ? (hi[0] - lo[0] > hi[2] - lo[2] ? 0 : 2) : hi[1] - lo[1] > hi[2] - lo[2] ? 1 : 2;
      const mid = (s + e) >> 1;
      //
      let a = s,
        b = e - 1;
      while (a < b) {
        const pv = C[ord[(a + b) >> 1] * 3 + ax];
        let i = a,
          j = b;
        while (i <= j) {
          while (C[ord[i] * 3 + ax] < pv) i++;
          while (C[ord[j] * 3 + ax] > pv) j--;
          if (i <= j) {
            const q = ord[i];
            ord[i] = ord[j];
            ord[j] = q;
            i++;
            j--;
          }
        }
        if (mid <= j) b = j;
        else if (mid >= i) a = i;
        else break;
      }
      L[id] = rec(s, mid);
      R[id] = rec(mid, e);
      return id;
    };
    if (nt) rec(0, nt);
    this.nn = nn;
    this.L = L;
    this.R = R;
    this.S = S;
    this.N = N;
    this.G = G;
    //
    const I2 = new Int32Array(nt * 3),
      t2 = new Int32Array(nt),
      g2 = new Int32Array(nt);
    for (let i = 0; i < nt; i++) {
      const t = ord[i];
      I2[i * 3] = I[t * 3];
      I2[i * 3 + 1] = I[t * 3 + 1];
      I2[i * 3 + 2] = I[t * 3 + 2];
      t2[i] = this.tag[t];
      g2[i] = this.grp[t];
    }
    this.I = I2;
    this.tag = t2;
    this.grp = g2;
    this.B = new Float64Array(nn * 6);
    this.D = new Float64Array(nn * 7); //
    this.refit();
  }
  update(V) {
    this.fill(V);
    this.refit();
  }
  refit() {
    const { I, V, L, R, S, N, B, D } = this;
    for (let n = this.nn - 1; n >= 0; n--) {
      const o = n * 6,
        d = n * 7;
      if (L[n] < 0) {
        let x0 = 1e9,
          y0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          y1 = -1e9,
          z1 = -1e9,
          cx = 0,
          cy = 0,
          cz = 0,
          nx = 0,
          ny = 0,
          nz = 0,
          A = 0;
        for (let t = S[n]; t < S[n] + N[n]; t++) {
          const a = I[t * 3] * 3,
            b = I[t * 3 + 1] * 3,
            c = I[t * 3 + 2] * 3;
          const ax = V[a],
            ay = V[a + 1],
            az = V[a + 2],
            bx = V[b],
            by = V[b + 1],
            bz = V[b + 2],
            qx = V[c],
            qy = V[c + 1],
            qz = V[c + 2];
          x0 = Math.min(x0, ax, bx, qx);
          y0 = Math.min(y0, ay, by, qy);
          z0 = Math.min(z0, az, bz, qz);
          x1 = Math.max(x1, ax, bx, qx);
          y1 = Math.max(y1, ay, by, qy);
          z1 = Math.max(z1, az, bz, qz);
          const ux = bx - ax,
            uy = by - ay,
            uz = bz - az,
            vx = qx - ax,
            vy = qy - ay,
            vz = qz - az,
            X = (uy * vz - uz * vy) / 2,
            Y = (uz * vx - ux * vz) / 2,
            Z = (ux * vy - uy * vx) / 2,
            w = Math.sqrt(X * X + Y * Y + Z * Z) + 1e-20;
          cx += (w * (ax + bx + qx)) / 3;
          cy += (w * (ay + by + qy)) / 3;
          cz += (w * (az + bz + qz)) / 3;
          nx += X;
          ny += Y;
          nz += Z;
          A += w;
        }
        B[o] = x0;
        B[o + 1] = y0;
        B[o + 2] = z0;
        B[o + 3] = x1;
        B[o + 4] = y1;
        B[o + 5] = z1;
        D[d] = cx / A;
        D[d + 1] = cy / A;
        D[d + 2] = cz / A;
        D[d + 3] = nx;
        D[d + 4] = ny;
        D[d + 5] = nz;
        this._w ||= new Float64Array(this.nn);
        this._w[n] = A;
      } else {
        const l = L[n],
          r = R[n],
          lo = l * 6,
          ro = r * 6,
          ld = l * 7,
          rd = r * 7,
          wl = this._w[l],
          wr = this._w[r],
          w = wl + wr;
        for (let k = 0; k < 3; k++) {
          B[o + k] = Math.min(B[lo + k], B[ro + k]);
          B[o + 3 + k] = Math.max(B[lo + 3 + k], B[ro + 3 + k]);
          D[d + k] = (D[ld + k] * wl + D[rd + k] * wr) / w;
          D[d + 3 + k] = D[ld + 3 + k] + D[rd + 3 + k];
        }
        this._w[n] = w;
      }
      const ex = Math.max(D[d] - B[o], B[o + 3] - D[d]),
        ey = Math.max(D[d + 1] - B[o + 1], B[o + 4] - D[d + 1]),
        ez = Math.max(D[d + 2] - B[o + 2], B[o + 5] - D[d + 2]);
      D[d + 6] = ex * ex + ey * ey + ez * ez;
    }
  }
  box() {
    return this.B.subarray(0, 6);
  }
  /*                                                            */
  wind(px, py, pz) {
    if (!this.nn) return 0;
    const { I, V, L, R, S, N, D } = this,
      st = STK;
    let sp = 0,
      w = 0;
    st[sp++] = 0;
    while (sp) {
      const n = st[--sp],
        d = n * 7,
        dx = D[d] - px,
        dy = D[d + 1] - py,
        dz = D[d + 2] - pz,
        r2 = dx * dx + dy * dy + dz * dz;
      if (r2 > 6.25 * D[d + 6]) {
        w += (dx * D[d + 3] + dy * D[d + 4] + dz * D[d + 5]) / (r2 * Math.sqrt(r2));
        continue;
      }
      if (L[n] >= 0) {
        st[sp++] = L[n];
        st[sp++] = R[n];
        continue;
      }
      for (let t = S[n]; t < S[n] + N[n]; t++) {
        const a = I[t * 3] * 3,
          b = I[t * 3 + 1] * 3,
          c = I[t * 3 + 2] * 3;
        const ax = V[a] - px,
          ay = V[a + 1] - py,
          az = V[a + 2] - pz,
          bx = V[b] - px,
          by = V[b + 1] - py,
          bz = V[b + 2] - pz,
          cx = V[c] - px,
          cy = V[c + 1] - py,
          cz = V[c + 2] - pz;
        const la = Math.sqrt(ax * ax + ay * ay + az * az),
          lb = Math.sqrt(bx * bx + by * by + bz * bz),
          lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
        const num = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
        const den =
          la * lb * lc +
          (ax * bx + ay * by + az * bz) * lc +
          (bx * cx + by * cy + bz * cz) * la +
          (cx * ax + cy * ay + cz * az) * lb;
        w += 2 * Math.atan2(num, den);
      }
    }
    return w / (4 * Math.PI);
  }
  /*                                                                     */
  cross(px, py, pz) {
    const { I, V, L, R, S, N, B } = this,
      st = STK;
    let sp = 0,
      w = 0;
    st[sp++] = 0;
    //
    const dy = 0.000137,
      dz = 0.000291;
    while (sp) {
      const n = st[--sp],
        o = n * 6;
      if (B[o + 3] < px) continue;
      const far = B[o + 3] - px,
        near = Math.max(0, B[o] - px);
      if (
        py + dy * far < B[o + 1] ||
        py + dy * near > B[o + 4] ||
        pz + dz * far < B[o + 2] ||
        pz + dz * near > B[o + 5]
      )
        continue;
      if (L[n] >= 0) {
        st[sp++] = L[n];
        st[sp++] = R[n];
        continue;
      }
      for (let t = S[n]; t < S[n] + N[n]; t++) {
        const a = I[t * 3] * 3,
          b = I[t * 3 + 1] * 3,
          c = I[t * 3 + 2] * 3;
        const ax = V[a] - px,
          bx = V[b] - px,
          cx = V[c] - px;
        if (ax < 0 && bx < 0 && cx < 0) continue;
        const ay = V[a + 1] - py - dy * ax,
          az = V[a + 2] - pz - dz * ax,
          by = V[b + 1] - py - dy * bx,
          bz = V[b + 2] - pz - dz * bx,
          cy = V[c + 1] - py - dy * cx,
          cz = V[c + 2] - pz - dz * cx;
        const u = by * cz - bz * cy,
          v = cy * az - cz * ay,
          q = ay * bz - az * by;
        if ((u < 0 || v < 0 || q < 0) && (u > 0 || v > 0 || q > 0)) continue;
        const sum = u + v + q;
        if (sum === 0) continue;
        //
        if ((u === 0 || v === 0 || q === 0) && !owns(u, v, q, sum, ay, az, by, bz, cy, cz)) continue;
        if ((u * ax + v * bx + q * cx) / sum > 0) w += sum > 0 ? 1 : -1;
      }
    }
    return w;
  }
  inside(x, y, z) {
    const B = this.B;
    if (!this.nn || x < B[0] || y < B[1] || z < B[2] || x > B[3] || y > B[4] || z > B[5]) return false;
    return this.exact ? this.cross(x, y, z) > 0 : this.wind(x, y, z) > 0.5;
  }
  /*                                                         */
  near(px, py, pz, r, hit = HIT, mode = 0) {
    hit.d = r;
    hit.t = -1;
    if (!this.nn) return hit;
    const { I, V, L, R, S, N, B, tag, hid } = this;
    let best = r * r;
    const bd = (n) => {
      const o = n * 6;
      let s = 0,
        v = B[o] - px;
      if (v > 0) s += v * v;
      else if ((v = px - B[o + 3]) > 0) s += v * v;
      v = B[o + 1] - py;
      if (v > 0) s += v * v;
      else if ((v = py - B[o + 4]) > 0) s += v * v;
      v = B[o + 2] - pz;
      if (v > 0) s += v * v;
      else if ((v = pz - B[o + 5]) > 0) s += v * v;
      return s;
    };
    let sp = 0;
    STK[sp] = 0;
    STD[sp++] = bd(0);
    while (sp) {
      sp--;
      if (STD[sp] >= best) continue;
      const n = STK[sp];
      if (L[n] >= 0) {
        const l = L[n],
          q = R[n],
          dl = bd(l),
          dr = bd(q);
        if (dl < dr) {
          if (dr < best) {
            STK[sp] = q;
            STD[sp++] = dr;
          }
          if (dl < best) {
            STK[sp] = l;
            STD[sp++] = dl;
          }
        } else {
          if (dl < best) {
            STK[sp] = l;
            STD[sp++] = dl;
          }
          if (dr < best) {
            STK[sp] = q;
            STD[sp++] = dr;
          }
        }
        continue;
      }
      for (let t = S[n]; t < S[n] + N[n]; t++) {
        if (mode && (hid[t] || (mode === 2 && tag[t] < 0))) continue;
        const d2 = closest(px, py, pz, V, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3);
        if (d2 < best) {
          best = d2;
          hit.t = t;
          hit.x = CP[0];
          hit.y = CP[1];
          hit.z = CP[2];
        }
      }
    }
    if (hit.t >= 0) hit.d = Math.sqrt(best);
    return hit;
  }
  /*                                                    */
  depth(px, py, pz, max = 0.3, out = HIT) {
    let h = this.near(px, py, pz, max, out, 1);
    if (h.t < 0) h = this.near(px, py, pz, max, out, 0);
    if (h.t < 0) {
      out.d = max;
      out.x = px;
      out.y = py;
      out.z = pz;
    }
    return out;
  }
}
const STK = new Int32Array(256),
  STD = new Float64Array(256),
  CP = new Float64Array(3);
export const HIT = { d: 0, x: 0, y: 0, z: 0, t: -1 };
function closest(px, py, pz, V, a, b, c) {
  const ax = V[a],
    ay = V[a + 1],
    az = V[a + 2],
    bx = V[b],
    by = V[b + 1],
    bz = V[b + 2],
    cx = V[c],
    cy = V[c + 1],
    cz = V[c + 2];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az,
    acx = cx - ax,
    acy = cy - ay,
    acz = cz - az,
    apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let x, y, z;
  set: {
    if (d1 <= 0 && d2 <= 0) {
      x = ax;
      y = ay;
      z = az;
      break set;
    }
    const bpx = px - bx,
      bpy = py - by,
      bpz = pz - bz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      x = bx;
      y = by;
      z = bz;
      break set;
    }
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      x = ax + v * abx;
      y = ay + v * aby;
      z = az + v * abz;
      break set;
    }
    const cpx = px - cx,
      cpy = py - cy,
      cpz = pz - cz,
      d5 = abx * cpx + aby * cpy + abz * cpz,
      d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) {
      x = cx;
      y = cy;
      z = cz;
      break set;
    }
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      x = ax + w * acx;
      y = ay + w * acy;
      z = az + w * acz;
      break set;
    }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      x = bx + w * (cx - bx);
      y = by + w * (cy - by);
      z = bz + w * (cz - bz);
      break set;
    }
    const den = 1 / (va + vb + vc),
      v = vb * den,
      w = vc * den;
    x = ax + abx * v + acx * w;
    y = ay + aby * v + acy * w;
    z = az + abz * v + acz * w;
  }
  CP[0] = x;
  CP[1] = y;
  CP[2] = z;
  return (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
}

function owns(u, v, q, sum, ay, az, by, bz, cy, cz) {
  const e = (y0, z0, y1, z1) => {
    if (sum < 0) {
      [y0, y1] = [y1, y0];
      [z0, z1] = [z1, z0];
    }
    return y1 > y0 || (y1 === y0 && z1 > z0);
  };
  return (u !== 0 || e(by, bz, cy, cz)) && (v !== 0 || e(cy, cz, ay, az)) && (q !== 0 || e(ay, az, by, bz));
}
