//
//
import { add, sub, mul, mad, dot, cross, len, norm, reject } from './math.js';

const C = 0.002,
  Y0 = -0.16,
  Y1 = 0.06,
  Z0 = -0.1,
  Z1 = 0.1,
  NY = Math.round((Y1 - Y0) / C) + 1,
  NZ = Math.round((Z1 - Z0) / C) + 1,
  DU = 0.005;

//
function slice(segs) {
  return { segs: Float64Array.from(segs), F: new Float32Array(NY * NZ).fill(NaN) };
}
function cell(S, o) {
  const segs = S.segs,
    n = segs.length,
    i = (o / NZ) | 0,
    j = o - i * NZ;
  const y = Y0 + i * C,
    z = Z0 + j * C;
  let best = 1e9,
    w = 0;
  for (let k = 0; k < n; k += 4) {
    const ay = segs[k] - y,
      az = segs[k + 1] - z,
      by = segs[k + 2] - y,
      bz = segs[k + 3] - z;
    w += Math.atan2(ay * bz - az * by, ay * by + az * bz);
    const ey = by - ay,
      ez = bz - az,
      l2 = ey * ey + ez * ez;
    let t = l2 > 0 ? -(ay * ey + az * ez) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dy = ay + ey * t,
      dz = az + ez * t,
      d = dy * dy + dz * dz;
    if (d < best) best = d;
  }
  const d = Math.sqrt(best);
  S.F[o] = Math.abs(w) > Math.PI ? -d : d;
  return S.F[o];
}
const val = (S, o) => {
  const v = S.F[o];
  return v === v ? v : cell(S, o);
};

/*                                                                                */
export function railField(rails, meshes) {
  const R = rails.map((r) => {
    const X = norm(sub(r.b, r.a)),
      m = mul(add(r.a, r.b), 0.5),
      up = norm(reject(norm([0, m[1], m[2]]), X));
    return {
      id: r.id,
      run: r.run || r.id,
      a: r.a,
      b: r.b,
      X,
      Y: up,
      Z: cross(X, up),
      L: len(sub(r.b, r.a)),
      T: [],
      lo: 1e9,
      hi: -1e9,
    };
  });
  for (const M of meshes) {
    const P = M.positions,
      I = M.indices;
    if (!P || !I?.length) continue;
    //
    let own = null;
    if (R.length === meshes.length) own = R[meshes.indexOf(M)];
    for (let t = 0; t < I.length; t += 3) {
      const v = [0, 1, 2].map((k) => [P[I[t + k] * 3], P[I[t + k] * 3 + 1], P[I[t + k] * 3 + 2]]);
      let r = own;
      if (!r) {
        let bd = 1e9;
        for (const q of R) {
          const d = sub(v[0], q.a),
            u = Math.max(0, Math.min(q.L, dot(d, q.X))),
            e = len(mad(d, q.X, -u));
          if (e < bd) {
            bd = e;
            r = q;
          }
        }
      }
      const l = v.map((p) => {
        const d = sub(p, r.a);
        return [dot(d, r.X), dot(d, r.Y), dot(d, r.Z)];
      });
      const lo = Math.min(l[0][0], l[1][0], l[2][0]),
        hi = Math.max(l[0][0], l[1][0], l[2][0]);
      if (hi - lo < 1e-5) continue;
      r.T.push({ l, lo, hi });
      r.lo = Math.min(r.lo, lo);
      r.hi = Math.max(r.hi, hi);
    }
  }
  for (const r of R) {
    if (!r.T.length) {
      r.lo = 0;
      r.hi = r.L;
    }
    r.n = Math.max(1, Math.ceil((r.hi - r.lo) / DU));
    r.S = new Array(r.n);
    r.cache = new Map();
    r.bins = Array.from({ length: r.n }, () => []);
    r.T.forEach((t, i) => {
      const a = Math.max(0, Math.floor((t.lo - r.lo) / DU)),
        b = Math.min(r.n - 1, Math.floor((t.hi - r.lo) / DU));
      for (let k = a; k <= b; k++) r.bins[k].push(i);
    });
  }
  const get = (r, k) => {
    if (r.S[k]) return r.S[k];
    const u = r.lo + (k + 0.5) * DU,
      segs = [];
    for (const i of r.bins[k]) {
      const t = r.T[i];
      if (u <= t.lo || u >= t.hi) continue;
      const pts = [];
      for (let e = 0; e < 3; e++) {
        const A = t.l[e],
          B = t.l[(e + 1) % 3];
        if (A[0] < u !== B[0] < u) {
          const f = (u - A[0]) / (B[0] - A[0]);
          pts.push([A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f, A[0] < u]);
        }
      }
      if (pts.length === 2) {
        const [p, q] = pts[0][2] ? pts : [pts[1], pts[0]];
        segs.push(p[0], p[1], q[0], q[1]);
      }
    }
    const key = segs.map((v) => Math.round(v * 4000)).join(',');
    let F = r.cache.get(key);
    if (!F) {
      F = slice(segs);
      r.cache.set(key, F);
    }
    return (r.S[k] = F);
  };
  const at = (r, u, y, z) => {
    let out = 0;
    if (u < r.lo) {
      out = r.lo - u;
      u = r.lo + 1e-4;
    } else if (u > r.hi) {
      out = u - r.hi;
      u = r.hi - 1e-4;
    }
    let fy = (y - Y0) / C,
      fz = (z - Z0) / C;
    const cy = fy < 0 ? 0 : fy > NY - 1.001 ? NY - 1.001 : fy,
      cz = fz < 0 ? 0 : fz > NZ - 1.001 ? NZ - 1.001 : fz;
    const i = cy | 0,
      j = cz | 0,
      a = cy - i,
      b = cz - j,
      F = get(r, Math.min(r.n - 1, ((u - r.lo) / DU) | 0)),
      o = i * NZ + j;
    let d =
      (val(F, o) * (1 - b) + val(F, o + 1) * b) * (1 - a) + (val(F, o + NZ) * (1 - b) + val(F, o + NZ + 1) * b) * a;
    const ex = Math.hypot(fy - cy, fz - cz) * C;
    if (ex > 0) d = Math.max(d, 0) + ex;
    return out > 0 ? Math.hypot(Math.max(d, 0), out) : d;
  };
  const loc = (r, p) => {
    const d = sub(p, r.a);
    return [dot(d, r.X), dot(d, r.Y), dot(d, r.Z)];
  };
  const dist = (p, only) => {
    let m = 1e9;
    for (const r of only || R) {
      const dx = p[0] - r.a[0],
        dy = p[1] - r.a[1],
        dz = p[2] - r.a[2];
      const y = dx * r.Y[0] + dy * r.Y[1] + dz * r.Y[2],
        z = dx * r.Z[0] + dy * r.Z[1] + dz * r.Z[2];
      if (y > 0.4 || y < -0.5 || Math.abs(z) > 0.45) continue;
      const d = at(r, dx * r.X[0] + dy * r.X[1] + dz * r.X[2], y, z);
      if (d < m) m = d;
    }
    return m;
  };
  const near = (p) => {
    let best = null,
      bd = 1e9;
    for (const r of R) {
      const l = loc(r, p),
        d = Math.hypot(Math.max(0, -l[0], l[0] - r.L), l[1], l[2]);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  };
  return { R, at, loc, dist, near };
}
