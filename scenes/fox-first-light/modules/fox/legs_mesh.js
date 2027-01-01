import { computeNormals } from './field.js';
import { sub, add, scale, norm, len, lerp, clamp } from '../../engine/math.js';

export const LEG_NAMES = ['FL', 'FR', 'HL', 'HR'];

export class MeshBuilder {
  constructor() {
    this.pos = [];
    this.idx = [];
    this.meta = [];
  }
  vert(p, m) {
    this.pos.push(p[0], p[1], p[2]);
    this.meta.push(m);
    return this.meta.length - 1;
  }
  tube(rings, meta, { capStart = false, capEnd = false } = {}) {
    const n = rings[0].length,
      o = this.meta.length;
    rings.forEach((R, i) => R.forEach((p, j) => this.vert(p, meta(i, j, p))));
    const P = this.pos,
      tri = [];
    for (let i = 0; i < rings.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = o + i * n + j,
          b = o + i * n + ((j + 1) % n);
        tri.push(a, a + n, b + n, a, b + n, b);
      }
    let flux = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const A = tri[t] * 3,
        B = tri[t + 1] * 3,
        C = tri[t + 2] * 3;
      const ux = P[B] - P[A],
        uy = P[B + 1] - P[A + 1],
        uz = P[B + 2] - P[A + 2],
        vx = P[C] - P[A],
        vy = P[C + 1] - P[A + 1],
        vz = P[C + 2] - P[A + 2];
      const R = rings[((tri[t] - o) / n) | 0];
      let cx = 0,
        cy = 0,
        cz = 0;
      for (const q of R) {
        cx += q[0] / n;
        cy += q[1] / n;
        cz += q[2] / n;
      }
      flux +=
        (uy * vz - uz * vy) * (P[A] - cx) +
        (uz * vx - ux * vz) * (P[A + 1] - cy) +
        (ux * vy - uy * vx) * (P[A + 2] - cz);
    }
    const cap = (i, flip) => {
      const R = rings[i],
        c = [0, 0, 0];
      for (const q of R) for (let k = 0; k < 3; k++) c[k] += q[k] / n;
      const cv = this.vert(c, meta(i, 0, c, true));
      for (let j = 0; j < n; j++) {
        const a = o + i * n + j,
          b = o + i * n + ((j + 1) % n);
        flip ? tri.push(cv, b, a) : tri.push(cv, a, b);
      }
    };
    if (capStart) cap(0, false);
    if (capEnd) cap(rings.length - 1, true);
    for (let t = 0; t < tri.length; t += 3)
      flux >= 0 ? this.idx.push(tri[t], tri[t + 1], tri[t + 2]) : this.idx.push(tri[t], tri[t + 2], tri[t + 1]);
    return o;
  }
}

export function centerline(joints, spread) {
  const at = [0],
    T = [];
  for (let i = 0; i < joints.length - 1; i++) {
    const d = sub(joints[i + 1], joints[i]);
    at.push(at[i] + len(d));
    T.push(norm(d));
  }
  const point = (a) => {
    let i = 0;
    while (i < T.length - 1 && a > at[i + 1]) i++;
    return add(joints[i], scale(T[i], a - at[i]));
  };
  const frame = (a) => {
    let i = 0;
    while (i < T.length - 1 && a > at[i + 1]) i++;
    let t = T[i],
      c = point(a);
    for (let j = 1; j < T.length; j++) {
      const s = spread[j] ?? 0.01,
        d = a - at[j];
      if (Math.abs(d) < s) {
        const v = (d + s) / (2 * s),
          A = point(at[j] - s),
          B = point(at[j] + s),
          C = joints[j];
        c = [0, 1, 2].map((k) => (1 - v) ** 2 * A[k] + 2 * v * (1 - v) * C[k] + v * v * B[k]);
        t = norm([0, 1, 2].map((k) => (1 - v) * (C[k] - A[k]) + v * (B[k] - C[k])));
      }
    }
    const tt = norm([t[0], t[1], 0]);
    return { c, T: tt, F: [-tt[1], tt[0], 0], S: [0, 0, 1] };
  };
  return { at, point, frame, total: at[at.length - 1] };
}
export function gradient(f, p, e = 0.0012) {
  const [x, y, z] = p;
  const A = f(x + e, y - e, z - e),
    B = f(x - e, y - e, z + e),
    C = f(x - e, y + e, z - e),
    D = f(x + e, y + e, z + e);
  return norm([A - B - C + D, -A - B + C + D, -A + B - C + D]);
}

export function cast(f, c, d, maxR = 0.05, step = 0.002, guess = 0) {
  const at = (r) => f(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r);
  let r0 = Math.max(0, guess),
    d0 = at(r0);
  while (d0 > 0) {
    if (r0 === 0) return 0;
    r0 = Math.max(0, r0 - Math.max(step * 2, d0 * 1.5));
    d0 = at(r0);
  }
  while (r0 < maxR) {
    const r1 = r0 + Math.max(step * 0.5, -d0 * 0.9);
    const d1 = at(r1);
    if (d1 > 0) {
      let a = r0,
        b = r1,
        fa = d0,
        fb = d1;
      for (let i = 0; i < 4; i++) {
        const m = a + (b - a) * clamp(fa / (fa - fb), 0.1, 0.9),
          fm = at(m);
        if (Math.abs(fm) < 3e-5) return m;
        if (fm > 0) {
          b = m;
          fb = fm;
          fa *= 0.5;
        } else {
          a = m;
          fa = fm;
          fb *= 0.5;
        }
      }
      return a + ((b - a) * fa) / (fa - fb);
    }
    r0 = r1;
    d0 = d1;
  }
  return maxR;
}

export function assemble(parts, shade) {
  const total = parts.reduce((s, p) => s + p.mb.meta.length, 0) * 2;
  const pos = new Float32Array(total * 3),
    idx = [],
    metas = [];
  const moved = [];
  let o = 0;
  for (const part of parts)
    for (const side of [1, -1]) {
      const { mb } = part,
        sd = side > 0 ? 'R' : 'L',
        leg = LEG_NAMES.indexOf((part.isFore ? 'F' : 'H') + sd);
      for (let i = 0; i < mb.meta.length; i++) {
        pos[(o + i) * 3] = mb.pos[i * 3];
        pos[(o + i) * 3 + 1] = mb.pos[i * 3 + 1];
        pos[(o + i) * 3 + 2] = mb.pos[i * 3 + 2] * side;
        const m = mb.meta[i];
        metas.push({ m, part, side, sd, p: [mb.pos[i * 3], mb.pos[i * 3 + 1], mb.pos[i * 3 + 2]] });
        if (m.art) moved.push({ i: o + i, leg, side, art: m.art, p: metas[o + i].p });
      }
      for (let t = 0; t < mb.idx.length; t += 3)
        side > 0
          ? idx.push(o + mb.idx[t], o + mb.idx[t + 1], o + mb.idx[t + 2])
          : idx.push(o + mb.idx[t], o + mb.idx[t + 2], o + mb.idx[t + 1]);
      o += mb.meta.length;
    }
  const I = Uint32Array.from(idx),
    N = computeNormals(pos, I);
  metas.forEach(({ m, side }, i) => {
    if (!m.n || m.nw <= 0) return;
    const w = m.nw,
      o = i * 3,
      v = norm([lerp(N[o], m.n[0], w), lerp(N[o + 1], m.n[1], w), lerp(N[o + 2], m.n[2] * side, w)]);
    N.set(v, o);
  });
  const attr = (i) => {
    const { m, part, side, sd, p } = metas[i],
      n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2] * side];
    const s = shade(m, p, n, part);
    const c = s.comb || [1, 0, 0];
    s.comb = [c[0], c[1], c[2] * side];
    if (!m.bind) return s;
    const [a, b, w] = m.bind;
    if (w <= 0.001) s.bones = [[part.bones[a] + sd, 1]];
    else if (w >= 0.999) s.bones = [[part.bones[b] + sd, 1]];
    else
      s.bones = [
        [part.bones[a] + sd, 1 - w],
        [part.bones[b] + sd, w],
      ];
    return s;
  };
  return { mesh: { pos, idx: I, nrm: N, count: total, attr }, moved };
}
