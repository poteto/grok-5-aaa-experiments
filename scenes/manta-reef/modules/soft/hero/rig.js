import { sub, add, dist, resample, spline, arclen, clamp, at } from './geo.js';

export const SUB = 2;
export const DW = 12;

const cr = (A, o, n, f, out, q) => {
  const i = Math.min(n - 1, Math.floor(f)),
    t = f - i,
    t2 = t * t,
    t3 = t2 * t;
  const w1 = 0.5 * (2 - 5 * t2 + 3 * t3),
    w0 = 0.5 * (-t + 2 * t2 - t3),
    w2 = 0.5 * (t + 4 * t2 - 3 * t3),
    w3 = 0.5 * (t3 - t2);
  for (let k = 0; k < 3; k++) {
    const b = A[o + i * 3 + k],
      c = A[o + i * 3 + 3 + k];
    const a = i > 0 ? A[o + i * 3 - 3 + k] : 2 * b - c,
      d = i + 2 <= n ? A[o + i * 3 + 6 + k] : 2 * c - b;
    out[q + k] = w0 * a + w1 * b + w2 * c + w3 * d;
  }
};

export class Rig {
  constructor(origin) {
    this.origin = origin.slice();
    this.strands = [];
    this.bodies = [];
    this.groups = [];
    this.points = [];
    this.mixes = [];
    this.nd = 1;
    this.data = null;
  }
  W(p) {
    return add(p, this.origin);
  }
  body(spec) {
    const b = { ...spec, id: this.bodies.length };
    this.bodies.push(b);
    return b;
  }
  pin(body, p) {
    const id = this.nd++;
    this.points.push({ id, body, p: p.slice() });
    return [id, id, 0];
  }
  lattice(body, samples) {
    const ids = samples.map((p) => this.pin(body, p)[0]);
    return (p) => {
      let a = 0,
        b = 0,
        da = 1e9,
        db = 1e9;
      for (let i = 0; i < samples.length; i++) {
        const d = dist(samples[i], p) + 1e-4;
        if (d < da) {
          b = a;
          db = da;
          a = i;
          da = d;
        } else if (d < db) {
          b = i;
          db = d;
        }
      }
      const wa = 1 / (da * da * da),
        wb = 1 / (db * db * db);
      return [ids[a], ids[b], wb / (wa + wb)];
    };
  }
  follow(lead, root, gain = 1) {
    const m = lead.n * SUB,
      first = this.nd;
    this.nd += m + 1;
    (this.followers ||= []).push({ lead: lead.first, first, m, root: root.slice(), gain });
    return {
      b: (u) => {
        const f = clamp(u) * m,
          i = Math.min(m - 1, Math.floor(f));
        return [first + i, first + i + 1, f - i];
      },
    };
  }
  blend(A, B, w) {
    const id = this.nd++;
    this.mixes.push([id, A, B, w]);
    return id;
  }
  group(g) {
    const G = { segments: 5, variation: 0.2, ...g, list: [] };
    this.groups.push(G);
    return G;
  }
  strand(G, pts, o = {}) {
    const n = G.segments;
    let P = resample(pts, n);
    let attach = o.attach;
    if (o.parent) {
      const Q = o.parent.P;
      attach = o.parent.nearest(P[0]);
      const sh = sub(o.parent.poly(attach), P[0]);
      P = P.map((p, k) => [p[0] + sh[0], p[1] + sh[1], p[2] + sh[2]]);
    }
    const s = { G, i: G.list.length, n, P, first: this.nd, L: arclen(P)[n], o, attach, idx: this.strands.length };
    s.at = (u) => spline(P, u);
    s.poly = (u) => {
      const f = clamp(u) * n,
        i = Math.min(n - 1, Math.floor(f)),
        t = f - i;
      return [0, 1, 2].map((k) => P[i][k] + (P[i + 1][k] - P[i][k]) * t);
    };
    s.dir = (u) => {
      const d = sub(spline(P, Math.min(1, u + 0.04)), spline(P, Math.max(0, u - 0.04))),
        l = Math.hypot(...d) || 1;
      return d.map((v) => v / l);
    };
    s.b = (u) => {
      const m = n * SUB,
        f = clamp(u) * m,
        i = Math.min(m - 1, Math.floor(f));
      return [s.first + i, s.first + i + 1, f - i];
    };
    s.nearest = (p) => {
      let best = 0,
        bd = 1e9;
      for (let k = 0; k <= 100; k++) {
        const d = dist(s.poly(k / 100), p);
        if (d < bd) {
          bd = d;
          best = k / 100;
        }
      }
      return best;
    };
    this.nd += n * SUB + 1;
    G.list.push(s);
    this.strands.push(s);
    return s;
  }
  register(w) {
    for (const b of this.bodies) {
      const { id, ...spec } = b;
      if (spec.center) spec.center = this.W(spec.center);
      if (spec.points) spec.points = spec.points.map((p) => this.W(p));
      b.h = w.addSoftBody(spec);
      b.pts = this.points.filter((q) => q.body === b);
      if (b.pts.length) b.m = w.bindMesh(b.h, Float32Array.from(b.pts.flatMap((q) => this.W(q.p))));
    }
    for (const G of this.groups) {
      if (!G.list.length) continue;
      G.h = w.addStrands({
        material: G.material,
        segments: G.segments,
        variation: G.variation,
        body: G.body?.h,
        roots: G.list.map((s) => ({
          points: s.P.map((p) => this.W(p)),
          radius: s.o.radius,
          width: s.o.width,
          normal: s.o.normal,
          up: s.o.up,
          material: s.o.material,
          ...(s.o.parent ? { parent: s.o.parent.i, attach: s.attach } : {}),
        })),
      });
    }
    this.prepare();
  }
  prepare() {
    const D = (this.data = new Float32Array(this.nd * DW));
    for (let i = 0; i < this.nd; i++) D[i * DW + 11] = 1;
    let tot = 0;
    for (const s of this.strands) tot += s.n + 1;
    this.rest = new Float32Array(tot * 3);
    this.cur = new Float32Array(tot * 3);
    let o = 0;
    for (const s of this.strands) {
      s.o3 = o;
      s.P.forEach((p, k) => this.rest.set(p, o + k * 3));
      o += (s.n + 1) * 3;
      const m = s.n * SUB;
      s.rt = new Float32Array((m + 1) * 3);
      for (let k = 0; k <= m; k++) cr(this.rest, s.o3, s.n, k / SUB, D, (s.first + k) * DW);
      tangents(D, s.first, m, s.rt);
    }
    for (const q of this.points) D.set(q.p, q.id * DW);
    for (const f of this.followers || [])
      for (let k = 0; k <= f.m; k++)
        for (let j = 0; j < 3; j++)
          D[(f.first + k) * DW + j] = f.root[j] + (D[(f.lead + k) * DW + j] - D[f.lead * DW + j]) * f.gain;
    this.doMix(D);
    this.tmp = new Float32Array(this.nd * DW);
    this.tt = new Float32Array(300);
    this.zs = new Float32Array(1024);
  }
  update(out) {
    const D = this.data,
      S = out.strands,
      C = this.cur,
      T = this.tmp,
      [ox, oy, oz] = this.origin;
    for (const s of this.strands) {
      const n = s.n,
        m = n * SUB,
        src = (s.src ?? s.G.h.first + s.i * s.G.h.nodes) * 4;
      for (let k = 0; k <= n; k++) {
        C[s.o3 + k * 3] = S[src + k * 4] - ox;
        C[s.o3 + k * 3 + 1] = S[src + k * 4 + 1] - oy;
        C[s.o3 + k * 3 + 2] = S[src + k * 4 + 2] - oz;
      }
      if (s.G.relax) {
        const R = this.rest,
          Z = this.zs;
        for (let j = 0; j <= n * 3 + 2; j++) Z[j] = C[s.o3 + j] - R[s.o3 + j];
        for (let it = 0; it < s.G.relax; it++)
          for (let k = 1; k < n; k++)
            for (let j = k * 3; j < k * 3 + 3; j++) Z[j] = 0.5 * Z[j] + 0.25 * (Z[j - 3] + Z[j + 3]);
        for (let j = 0; j <= n * 3 + 2; j++) C[s.o3 + j] = R[s.o3 + j] + Z[j];
      }
      for (let k = 0; k <= m; k++) cr(C, s.o3, n, k / SUB, T, (s.first + k) * DW);
      if (this.tt.length < (m + 1) * 3) this.tt = new Float32Array((m + 1) * 3);
      tangents(T, s.first, m, this.tt);
      let qx = 0,
        qy = 0,
        qz = 0,
        qw = 1;
      for (let k = 0; k <= m; k++) {
        const q = (s.first + k) * DW,
          j = k * 3;
        D[q + 4] = T[q] - D[q];
        D[q + 5] = T[q + 1] - D[q + 1];
        D[q + 6] = T[q + 2] - D[q + 2];
        D[q + 3] = S[src + Math.min(n, Math.round(k / SUB)) * 4 + 3];
        const ax = s.rt[j],
          ay = s.rt[j + 1],
          az = s.rt[j + 2];
        const cx = 2 * (qy * az - qz * ay),
          cy = 2 * (qz * ax - qx * az),
          cz = 2 * (qx * ay - qy * ax);
        const rx = ax + qw * cx + (qy * cz - qz * cy),
          ry = ay + qw * cy + (qz * cx - qx * cz),
          rz = az + qw * cz + (qx * cy - qy * cx);
        const bx = this.tt[j],
          by = this.tt[j + 1],
          bz = this.tt[j + 2];
        const dx = ry * bz - rz * by,
          dy = rz * bx - rx * bz,
          dz = rx * by - ry * bx,
          dw = 1 + rx * bx + ry * by + rz * bz;
        const nx = dw * qx + qw * dx + (dy * qz - dz * qy),
          ny = dw * qy + qw * dy + (dz * qx - dx * qz),
          nz = dw * qz + qw * dz + (dx * qy - dy * qx),
          nw = dw * qw - (dx * qx + dy * qy + dz * qz);
        const il = 1 / (Math.hypot(nx, ny, nz, nw) || 1);
        qx = nx * il;
        qy = ny * il;
        qz = nz * il;
        qw = nw * il;
        D[q + 8] = qx;
        D[q + 9] = qy;
        D[q + 10] = qz;
        D[q + 11] = qw;
      }
    }
    const M = out.mesh;
    for (const b of this.bodies)
      if (b.m)
        b.pts.forEach((p, i) => {
          const q = p.id * DW,
            a = (b.m.first + i) * 4;
          D[q + 4] = M[a] - ox - D[q];
          D[q + 5] = M[a + 1] - oy - D[q + 1];
          D[q + 6] = M[a + 2] - oz - D[q + 2];
          D[q + 3] = M[a + 3];
        });
    for (const f of this.followers || [])
      for (let k = 0; k <= f.m; k++) {
        const a = (f.lead + k) * DW,
          q = (f.first + k) * DW;
        for (let j = 4; j < 12; j++) D[q + j] = D[a + j];
        D[q + 4] *= f.gain;
        D[q + 5] *= f.gain;
        D[q + 6] *= f.gain;
      }
    this.doMix(D);
    return D;
  }
  doMix(D) {
    if (!this.flatMix || this.flatMix.length !== this.mixes.length * 9) {
      const F = (this.flatMix = new Float64Array(this.mixes.length * 9));
      let i = 0;
      for (const [id, A, B, w] of this.mixes) {
        F.set(
          [
            A[0] * DW,
            A[1] * DW,
            B[0] * DW,
            B[1] * DW,
            id * DW,
            (1 - w) * (1 - A[2]),
            (1 - w) * A[2],
            w * (1 - B[2]),
            w * B[2],
          ],
          i,
        );
        i += 9;
      }
    }
    const F = this.flatMix;
    for (let i = 0; i < F.length; i += 9) {
      const a = F[i],
        b = F[i + 1],
        c = F[i + 2],
        d = F[i + 3],
        o = F[i + 4],
        ka = F[i + 5],
        kb = F[i + 6],
        kc = F[i + 7],
        kd = F[i + 8];
      for (let k = 0; k < 12; k++) D[o + k] = ka * D[a + k] + kb * D[b + k] + kc * D[c + k] + kd * D[d + k];
    }
  }
}
function tangents(A, first, m, out) {
  for (let k = 0; k <= m; k++) {
    const a = (first + Math.max(0, k - 1)) * DW,
      b = (first + Math.min(m, k + 1)) * DW;
    const x = A[b] - A[a],
      y = A[b + 1] - A[a + 1],
      z = A[b + 2] - A[a + 2],
      l = 1 / (Math.hypot(x, y, z) || 1);
    out[k * 3] = x * l;
    out[k * 3 + 1] = y * l;
    out[k * 3 + 2] = z * l;
  }
}
