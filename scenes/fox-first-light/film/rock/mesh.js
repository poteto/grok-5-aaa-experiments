import { Buf } from './util.js';

export const VS = 18;

export class Mesh {
  constructor() {
    this.v = new Buf(Float32Array, 1 << 16);
    this.i = new Buf(Uint32Array, 1 << 16);
  }
  get nv() {
    return this.v.n / VS;
  }
  vert(x, y, z, nx, ny, nz, ao = 1, snow = 0, fresh = 0, cav = 0, tone = 0.5, sky = 1, edge = 0, aux = 0) {
    const b = this.v;
    b.need(VS);
    const a = b.a,
      o = b.n;
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = z;
    a[o + 3] = nx;
    a[o + 4] = ny;
    a[o + 5] = nz;
    a[o + 6] = ao;
    a[o + 7] = snow;
    a[o + 8] = fresh;
    a[o + 9] = cav;
    a[o + 10] = tone;
    a[o + 11] = sky;
    a[o + 12] = edge;
    a[o + 13] = aux;
    a[o + 14] = 0.5;
    a[o + 15] = 1;
    a[o + 16] = 9;
    a[o + 17] = 0;
    b.n += VS;
    return o / VS;
  }
  tri(a, b, c) {
    this.i.push3(a, b, c);
  }
  append(m) {
    const base = this.nv,
      V = m.v.out ? m.v.a : m.v,
      nvv = m.v.out ? m.v.n : m.v.length,
      I = m.i.out ? m.i.a : m.i,
      ni = m.i.out ? m.i.n : m.i.length;
    this.v.need(nvv);
    this.v.a.set(V.subarray(0, nvv), this.v.n);
    this.v.n += nvv;
    this.i.need(ni);
    for (let k = 0; k < ni; k++) this.i.a[this.i.n + k] = I[k] + base;
    this.i.n += ni;
    return this;
  }
  out() {
    return { v: this.v.out(), i: this.i.out() };
  }
}

export function emit(out, S, attr, crease = 0.6, soft = null) {
  const P = S.pos,
    T = S.tri,
    nv = P.length / 3,
    nt = T.length / 3;
  const FN = new Float32Array(nt * 3),
    FA = new Float32Array(nt);
  const cnt = new Uint32Array(nv + 1);
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      c = T[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.hypot(x, y, z) || 1e-12;
    FN[t * 3] = x / l;
    FN[t * 3 + 1] = y / l;
    FN[t * 3 + 2] = z / l;
    FA[t] = l;
    cnt[T[t * 3] + 1]++;
    cnt[T[t * 3 + 1] + 1]++;
    cnt[T[t * 3 + 2] + 1]++;
  }
  for (let i = 0; i < nv; i++) cnt[i + 1] += cnt[i];
  const adj = new Uint32Array(nt * 3),
    fill = cnt.slice(0, nv);
  for (let t = 0; t < nt * 3; t++) adj[fill[T[t]]++] = (t / 3) | 0;
  const idx = new Uint32Array(nt * 3),
    A = new Float32Array(12);
  const gn = [],
    gi = [];
  for (let v = 0; v < nv; v++) {
    const s = cnt[v],
      e = cnt[v + 1];
    if (s === e) continue;
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    let ax = 0,
      ay = 0,
      az = 0;
    for (let q = s; q < e; q++) {
      const t = adj[q];
      ax += FN[t * 3] * FA[t];
      ay += FN[t * 3 + 1] * FA[t];
      az += FN[t * 3 + 2] * FA[t];
    }
    let l = Math.hypot(ax, ay, az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    A[0] = 1;
    A[1] = 0;
    A[2] = 0.3;
    A[3] = 0;
    A[4] = 0.5;
    A[5] = 1;
    A[6] = 0;
    A[7] = 0;
    A[8] = 0.5;
    A[9] = 1;
    A[10] = 9;
    A[11] = 0;
    if (attr) attr(x, y, z, ax, ay, az, A, v);
    gn.length = 0;
    gi.length = 0;
    let smooth = true;
    if (crease > -1 && !(soft && soft(v)))
      for (let q = s; q < e; q++) {
        const t = adj[q];
        if (FN[t * 3] * ax + FN[t * 3 + 1] * ay + FN[t * 3 + 2] * az < 0.9) {
          smooth = false;
          break;
        }
      }
    for (let q = s; q < e; q++) {
      const t = adj[q];
      let nx = ax,
        ny = ay,
        nz = az;
      if (!smooth) {
        nx = ny = nz = 0;
        const fx = FN[t * 3],
          fy = FN[t * 3 + 1],
          fz = FN[t * 3 + 2];
        for (let w = s; w < e; w++) {
          const u = adj[w];
          if (FN[u * 3] * fx + FN[u * 3 + 1] * fy + FN[u * 3 + 2] * fz > crease) {
            nx += FN[u * 3] * FA[u];
            ny += FN[u * 3 + 1] * FA[u];
            nz += FN[u * 3 + 2] * FA[u];
          }
        }
        l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
      }
      let id = -1;
      for (let g = 0; g < gi.length; g++)
        if (gn[g * 3] * nx + gn[g * 3 + 1] * ny + gn[g * 3 + 2] * nz > 0.97) {
          id = gi[g];
          break;
        }
      if (id < 0) {
        id = out.vert(x, y, z, nx, ny, nz, A[0], A[1], A[2], A[3], A[4], A[5], A[6], A[7]);
        const va = out.v.a,
          vo = id * VS;
        va[vo + 14] = A[8];
        va[vo + 15] = A[9];
        va[vo + 16] = A[10];
        va[vo + 17] = A[11];
        gi.push(id);
        gn.push(nx, ny, nz);
      }
      for (let k = 0; k < 3; k++) if (T[t * 3 + k] === v) idx[t * 3 + k] = id;
    }
  }
  out.i.need(nt * 3);
  out.i.a.set(idx, out.i.n);
  out.i.n += nt * 3;
  return out;
}

export function cullAway(S, eyes, margin = -0.35) {
  const P = S.pos,
    T = S.tri,
    out = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3,
      b = T[t + 1] * 3,
      c = T[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-12) continue;
    let keep = false;
    for (const e of eyes) {
      const dx = e[0] - P[a],
        dy = e[1] - P[a + 1],
        dz = e[2] - P[a + 2];
      if ((nx * dx + ny * dy + nz * dz) / (nl * (Math.hypot(dx, dy, dz) || 1)) > margin) {
        keep = true;
        break;
      }
    }
    if (keep) out.push(T[t], T[t + 1], T[t + 2]);
  }
  return { ...S, tri: new Uint32Array(out) };
}
