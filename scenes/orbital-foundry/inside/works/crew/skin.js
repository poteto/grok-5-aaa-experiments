import { BI, SI, NB, HINGES, FORE_TW, hingeDrive } from './rig.js';
import { Hinge } from './hinge.js';
/*                                                                   */
export function packWeights(W, n) {
  const idx = new Uint8Array(n * 4),
    wt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let w = W[i];
    if (typeof w === 'string') w = [[w, 1]];
    else if (typeof w === 'number') w = [[w, 1]];
    else if (!w) w = [['pelvis', 1]];
    else if (!Array.isArray(w)) w = Object.entries(w);
    const acc = new Map();
    for (const [b, v] of w) {
      const k = typeof b === 'number' ? b : BI[b];
      if (k == null) throw new Error('crew: unknown bone ' + b);
      if (v > 1e-4) acc.set(k, (acc.get(k) || 0) + v);
    }
    const L = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4);
    let s = 0;
    for (const e of L) s += e[1];
    if (!s) {
      L.push([0, 1]);
      s = 1;
    }
    L.forEach(([k, v], j) => {
      idx[i * 4 + j] = k;
      wt[i * 4 + j] = v / s;
    });
  }
  return { idx, wt };
}
/*                                                          */
export class Shapes {
  constructor() {
    this.m = new Map();
  }
  add(sig, i, x, y, z) {
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 2e-5) return;
    let s = this.m.get(sig);
    if (!s) this.m.set(sig, (s = new Map()));
    const o = s.get(i);
    if (o) {
      o[0] += x;
      o[1] += y;
      o[2] += z;
    } else s.set(i, [x, y, z]);
  }
  pack() {
    return [...this.m].map(([sig, s]) => {
      const idx = new Uint32Array(s.size),
        d = new Float32Array(s.size * 3);
      let k = 0;
      for (const [i, v] of s) {
        idx[k] = i;
        d.set(v, k * 3);
        k++;
      }
      return { sig: SI[sig], idx, d };
    });
  }
}
/* 
                                                                 
                                                                                                            
                                                                                                                
                                                               
 */
export class Skinned {
  constructor(g) {
    const n = g.P.length / 3;
    this.n = n;
    this.g = g;
    const root = g.root || Int32Array.from({ length: n }, (_, i) => i);
    const map = new Int32Array(n).fill(-1);
    let m = 0;
    const src = [];
    for (let i = 0; i < n; i++)
      if (root[i] === i) {
        map[i] = m++;
        src.push(i);
      }
    this.m = m;
    this.src = Int32Array.from(src);
    this.of = new Int32Array(n);
    for (let i = 0; i < n; i++) this.of[i] = map[root[i]];
    this.P = new Float32Array(m * 3);
    this.idx = new Uint8Array(m * 4);
    this.wt = new Float32Array(m * 4);
    src.forEach((i, k) => {
      this.P.set(g.P.subarray(i * 3, i * 3 + 3), k * 3);
      this.idx.set(g.idx.subarray(i * 4, i * 4 + 4), k * 4);
      this.wt.set(g.wt.subarray(i * 4, i * 4 + 4), k * 4);
    });
    this.T = Uint32Array.from(g.I, (v) => this.of[v] * 3);
    this.F = null;
    if (g.follow && g.follow.v.length) {
      const f = g.follow,
        k = f.v.length,
        isF = new Uint8Array(m);
      const F = (this.F = {
        n: k,
        v: new Int32Array(k),
        t: new Int32Array(k * 3),
        b: Float32Array.from(f.b),
        o: Float32Array.from(f.o),
      });
      for (let j = 0; j < k; j++) {
        F.v[j] = this.of[f.v[j]] * 3;
        isF[this.of[f.v[j]]] = 1;
        for (let c = 0; c < 3; c++) F.t[j * 3 + c] = this.of[f.t[j * 3 + c]] * 3;
      }
      const A = [],
        B = [];
      for (let t = 0; t < this.T.length; t += 3)
        (isF[this.T[t] / 3] || isF[this.T[t + 1] / 3] || isF[this.T[t + 2] / 3] ? B : A).push(
          this.T[t],
          this.T[t + 1],
          this.T[t + 2],
        );
      this.TB = Uint32Array.from(A);
      this.TF = Uint32Array.from(B);
      const need = new Uint8Array(m);
      for (const t of F.t) need[t / 3] = 1;
      const A2 = [];
      for (let t = 0; t < A.length; t += 3)
        if (need[A[t] / 3] || need[A[t + 1] / 3] || need[A[t + 2] / 3]) A2.push(A[t], A[t + 1], A[t + 2]);
      this.TN = Uint32Array.from(A2);
      this.FN = Int32Array.from([...need.keys()].filter((i) => need[i]).map((i) => i * 3));
      this.FV = F.v;
    }
    this.setShapes(g.shapes || []);
    this.R = new Float32Array(m * 3);
    this.O = new Float32Array(m * 3);
    this.NN = new Float32Array(m * 3);
    this.gain = 1;
    this.H = [];
    if (g.hinge)
      HINGES.forEach((H, h) => {
        const L = [];
        for (let k = 0; k < m; k++) if (g.hinge.id[src[k]] === h) L.push(k);
        if (!L.length) return;
        const d1 = H.d1,
          e = {
            h,
            H,
            map: new Hinge(H.o),
            v: Int32Array.from(L, (k) => k * 3),
            s: new Float32Array(L.length),
            r: new Float32Array(L.length * 3),
            w: new Float32Array(L.length),
            tw: new Float32Array(L.length),
            f: new Float32Array(L.length),
            q: new Float32Array(L.length),
          };
        L.forEach((k, j) => {
          const i = src[k],
            x = g.hinge.loc[i * 3],
            y = g.hinge.loc[i * 3 + 1],
            z = g.hinge.loc[i * 3 + 2],
            s = x * d1[0] + y * d1[1] + z * d1[2];
          e.s[j] = s;
          e.r[j * 3] = x - d1[0] * s;
          e.r[j * 3 + 1] = y - d1[1] * s;
          e.r[j * 3 + 2] = z - d1[2] * s;
          e.w[j] = g.hinge.w[i];
          e.tw[j] = g.hinge.tw[i];
          e.f[j] = g.hinge.fold[i];
          e.q[j] = g.hinge.rest[i];
        });
        this.H.push(e);
      });
  }
  setShapes(shapes) {
    const root = this.g.root;
    this.shapes = shapes.map((s) => {
      const keep = [];
      for (let k = 0; k < s.idx.length; k++) if (!root || root[s.idx[k]] === s.idx[k]) keep.push(k);
      const idx = new Uint32Array(keep.length),
        d = new Float32Array(keep.length * 3);
      keep.forEach((k, j) => {
        idx[j] = this.of[s.idx[k]] * 3;
        d[j * 3] = s.d[k * 3];
        d[j * 3 + 1] = s.d[k * 3 + 1];
        d[j * 3 + 2] = s.d[k * 3 + 2];
      });
      return { sig: s.sig, idx, d };
    });
  }
  skin(st) {
    const { R, O, idx, wt, m } = this,
      M = st.M;
    for (let i = 0, o = 0, q = 0; i < m; i++, o += 3, q += 4) {
      const x = R[o],
        y = R[o + 1],
        z = R[o + 2];
      let b = idx[q] * 12,
        w = wt[q];
      let X = (M[b] * x + M[b + 1] * y + M[b + 2] * z + M[b + 3]) * w,
        Y = (M[b + 4] * x + M[b + 5] * y + M[b + 6] * z + M[b + 7]) * w,
        Z = (M[b + 8] * x + M[b + 9] * y + M[b + 10] * z + M[b + 11]) * w;
      for (let k = 1; k < 4; k++) {
        w = wt[q + k];
        if (w === 0) break;
        b = idx[q + k] * 12;
        X += (M[b] * x + M[b + 1] * y + M[b + 2] * z + M[b + 3]) * w;
        Y += (M[b + 4] * x + M[b + 5] * y + M[b + 6] * z + M[b + 7]) * w;
        Z += (M[b + 8] * x + M[b + 9] * y + M[b + 10] * z + M[b + 11]) * w;
      }
      O[o] = X;
      O[o + 1] = Y;
      O[o + 2] = Z;
    }
  }
  bend(st) {
    const O = this.O,
      R = this.R,
      P = this.P;
    for (const e of this.H) {
      const S = st.hinges[e.h];
      if (S.phi < 1e-3) continue;
      const H = e.map;
      H.set(S.phi);
      const [cx, cy, cz] = S.c,
        [dx, dy, dz] = S.d1,
        [ix, iy, iz] = S.in,
        [sx, sy, sz] = S.side,
        [lx, ly, lz] = S.inL,
        [mx, my, mz] = S.sideL;
      const [ax, ay, az] = e.H.d1;
      const on = Math.min(1, S.phi / 0.25),
        gain = this.gain,
        fold = e.H.fold * gain * hingeDrive(S.phi, e.H.span),
        bulge = e.H.bulge * Math.min(1, S.phi / 1.8) * gain;
      for (let j = 0; j < e.v.length; j++) {
        const o = e.v[j];
        let rx = e.r[j * 3] + R[o] - P[o],
          ry = e.r[j * 3 + 1] + R[o + 1] - P[o + 1],
          rz = e.r[j * 3 + 2] + R[o + 2] - P[o + 2];
        const t = S.tw * e.tw[j];
        if (t !== 0) {
          const c = Math.cos(t),
            s = Math.sin(t),
            qx = ay * rz - az * ry,
            qy = az * rx - ax * rz,
            qz = ax * ry - ay * rx;
          rx = rx * c + qx * s;
          ry = ry * c + qy * s;
          rz = rz * c + qz * s;
        }
        let a = rx * lx + ry * ly + rz * lz,
          b = rx * mx + ry * my + rz * mz;
        const s = e.s[j],
          rad = Math.sqrt(a * a + b * b) || 1e-6;
        const a2 = a > 0 ? a + (H.squeeze(a) - a) * Math.exp(-(s * s) / 0.012) : a;
        H.map(s, a2);
        let x = H.x,
          y = H.y;
        const ca = a / rad;
        let d = fold * e.f[j];
        if (ca > 0) d *= 1 - 0.75 * Math.min(1, Math.max(0, (S.phi - 0.9) / 0.9)) * ca * Math.exp(-(s * s) / 0.004);
        if (d !== 0) {
          const ka = d * ca,
            kb = (d * b) / rad;
          H.map(s, a2 + ka);
          x = H.x;
          y = H.y;
          b += kb;
        }
        if (bulge > 0) b *= 1 + bulge * Math.exp(-(s * s) / 0.006);
        const X = cx + dx * x + ix * y + sx * b,
          Y = cy + dy * x + iy * y + sy * b,
          Z = cz + dz * x + iz * y + sz * b;
        const w = e.w[j] * on;
        O[o] += (X - O[o]) * w;
        O[o + 1] += (Y - O[o + 1]) * w;
        O[o + 2] += (Z - O[o + 2]) * w;
      }
    }
  }
  /*                                                 */
  follow() {
    const { O, NN: N, F } = this;
    acc(O, N, this.TN, this.FN);
    const { v, t, b, o } = F;
    for (let j = 0, q = 0; j < F.n; j++, q += 3) {
      const A = t[q],
        B = t[q + 1],
        C = t[q + 2],
        wa = b[q],
        wb = b[q + 1],
        wc = b[q + 2];
      let nx = N[A] * wa + N[B] * wb + N[C] * wc,
        ny = N[A + 1] * wa + N[B + 1] * wb + N[C + 1] * wc,
        nz = N[A + 2] * wa + N[B + 2] * wb + N[C + 2] * wc;
      let l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= l;
      ny *= l;
      nz *= l;
      const h = o[q],
        e = o[q + 1],
        f = o[q + 2];
      let x = O[A] * wa + O[B] * wb + O[C] * wc + nx * h,
        y = O[A + 1] * wa + O[B + 1] * wb + O[C + 1] * wc + ny * h,
        z = O[A + 2] * wa + O[B + 2] * wb + O[C + 2] * wc + nz * h;
      if (e !== 0 || f !== 0) {
        let tx = O[B] - O[A],
          ty = O[B + 1] - O[A + 1],
          tz = O[B + 2] - O[A + 2];
        const d = tx * nx + ty * ny + tz * nz;
        tx -= nx * d;
        ty -= ny * d;
        tz -= nz * d;
        l = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
        tx *= l;
        ty *= l;
        tz *= l;
        x += tx * e + (ny * tz - nz * ty) * f;
        y += ty * e + (nz * tx - nx * tz) * f;
        z += tz * e + (nx * ty - ny * tx) * f;
      }
      const i = v[j];
      O[i] = x;
      O[i + 1] = y;
      O[i + 2] = z;
    }
  }
  eval(st, outP, outN) {
    const { R, O, P } = this;
    R.set(P);
    if (this.gain)
      for (const s of this.shapes) {
        const w = st.sig[s.sig] * this.gain;
        if (w < 1e-3) continue;
        const I = s.idx,
          D = s.d;
        for (let k = 0, j = 0; k < I.length; k++, j += 3) {
          const o = I[k];
          R[o] += D[j] * w;
          R[o + 1] += D[j + 1] * w;
          R[o + 2] += D[j + 2] * w;
        }
      }
    this.skin(st);
    if (this.H.length) this.bend(st);
    if (this.post) this.post(O, st);
    if (this.F) this.follow();
    const of = this.of,
      n = this.n;
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const s = of[i] * 3;
      outP[o] = O[s];
      outP[o + 1] = O[s + 1];
      outP[o + 2] = O[s + 2];
    }
    if (outN) {
      const N = this.normals();
      for (let i = 0, o = 0; i < n; i++, o += 3) {
        const s = of[i] * 3;
        outN[o] = N[s];
        outN[o + 1] = N[s + 1];
        outN[o + 2] = N[s + 2];
      }
    }
  }
  normals(O = this.O, N = this.NN) {
    const T = this.T,
      m = this.m;
    N.fill(0);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t],
        b = T[t + 1],
        c = T[t + 2],
        ux = O[b] - O[a],
        uy = O[b + 1] - O[a + 1],
        uz = O[b + 2] - O[a + 2],
        vx = O[c] - O[a],
        vy = O[c + 1] - O[a + 1],
        vz = O[c + 2] - O[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      N[a] += x;
      N[a + 1] += y;
      N[a + 2] += z;
      N[b] += x;
      N[b + 1] += y;
      N[b + 2] += z;
      N[c] += x;
      N[c + 1] += y;
      N[c + 2] += z;
    }
    for (let o = 0; o < m * 3; o += 3) {
      const l = Math.sqrt(N[o] * N[o] + N[o + 1] * N[o + 1] + N[o + 2] * N[o + 2]) || 1;
      N[o] /= l;
      N[o + 1] /= l;
      N[o + 2] /= l;
    }
    return N;
  }
}
function acc(O, N, T, V) {
  for (let j = 0; j < V.length; j++) {
    const o = V[j];
    N[o] = N[o + 1] = N[o + 2] = 0;
  }
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t],
      b = T[t + 1],
      c = T[t + 2],
      ux = O[b] - O[a],
      uy = O[b + 1] - O[a + 1],
      uz = O[b + 2] - O[a + 2],
      vx = O[c] - O[a],
      vy = O[c + 1] - O[a + 1],
      vz = O[c + 2] - O[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let j = 0; j < V.length; j++) {
    const o = V[j],
      l = Math.sqrt(N[o] * N[o] + N[o + 1] * N[o + 1] + N[o + 2] * N[o + 2]) || 1;
    N[o] /= l;
    N[o + 1] /= l;
    N[o + 2] /= l;
  }
}
