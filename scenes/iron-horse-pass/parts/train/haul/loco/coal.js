//
import { M, rng, add, sub, mul, madd, norm, cross, dot, lerp, clamp, surf, Q } from './kit.js';
import { TK, heapH } from './map.js';

function cube(a, b, c) {
  const v = (i, j, k) => [i * a, j * b, k * c];
  return [
    [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)],
    [v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1)],
    [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)],
    [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)],
    [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)],
    [v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), v(1, -1, -1)],
  ];
}
/*                                                                        */
function cut(F, n, d) {
  const out = [],
    cap = [];
  for (const f of F) {
    const r = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i],
        b = f[(i + 1) % f.length],
        da = dot(n, a) - d,
        db = dot(n, b) - d;
      if (da <= 0) r.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const p = madd(a, sub(b, a), da / (da - db));
        r.push(p);
        if (!cap.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-5)) cap.push(p);
      }
    }
    if (r.length > 2) out.push(r);
  }
  if (cap.length > 2) {
    const c = mul(cap.reduce(add), 1 / cap.length),
      u = norm(sub(cap[0], c)),
      w = cross(n, u);
    cap.sort(
      (p, q) => Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u)) - Math.atan2(dot(sub(q, c), w), dot(sub(q, c), u)),
    );
    out.push(cap);
  }
  return out;
}
const LIB = [];
function lib(fine) {
  const key = fine ? 1 : 0;
  if (LIB[key]) return LIB[key];
  const r = rng(91 + key),
    L = [];
  for (let i = 0; i < (fine ? 28 : 12); i++) {
    const a = 1,
      b = 0.5 + r() * 0.35,
      c = 0.65 + r() * 0.3;
    let F = cube(a, b, c);
    const n = fine ? 9 : 4;
    for (let k = 0; k < n; k++) {
      //
      const th = r() * 6.283,
        el = k < n * 0.4 ? (r() - 0.3) * 0.5 : 0.3 + r() * 1.1;
      const d = [Math.cos(th) * Math.cos(el), Math.sin(el) * (r() < 0.2 ? -1 : 1), Math.sin(th) * Math.cos(el)];
      const ext = Math.abs(d[0]) * a + Math.abs(d[1]) * b + Math.abs(d[2]) * c;
      F = cut(F, d, ext * (0.55 + r() * 0.3));
    }
    L.push(
      F.map((f) => {
        let nn = [0, 0, 0];
        for (let k = 0; k < f.length; k++) {
          const p = f[k],
            q = f[(k + 1) % f.length];
          nn = add(nn, [(p[1] - q[1]) * (p[2] + q[2]), (p[2] - q[2]) * (p[0] + q[0]), (p[0] - q[0]) * (p[1] + q[1])]);
        }
        nn = norm(nn);
        if (dot(nn, f[0]) < 0) nn = mul(nn, -1);
        return { f, n: nn };
      }),
    );
  }
  return (LIB[key] = L);
}

/*                                                                         */
export function lump(g, p, s, r, up = [0, 1, 0], fine = !g.lod, ao = 1) {
  const L = lib(fine),
    S = L[(r() * L.length) | 0];
  const yaw = r() * 6.283,
    t1 = (r() - 0.5) * 1.3,
    t2 = (r() - 0.5) * 1.3;
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    c1 = Math.cos(t1),
    s1 = Math.sin(t1),
    c2 = Math.cos(t2),
    s2 = Math.sin(t2);
  const R = (v) => {
    const x = v[0] * c1 - v[1] * s1,
      y = v[0] * s1 + v[1] * c1,
      y2 = y * c2 - v[2] * s2,
      z = y * s2 + v[2] * c2;
    return [x * cy - z * sy, y2, x * sy + z * cy];
  };
  const k = (r() * 256) | 0,
    fresh = r();
  g.mat[0] = 6;
  g.mat[1] = 0;
  g.mat[2] = Q.coal;
  for (const F of S) {
    const n = R(F.n);
    if (dot(n, up) < -0.35) continue;
    g.mat[3] = (k + ((r() * 256) | 0)) & 255;
    //
    g.col[0] = clamp(fresh * 0.5 + r() * 0.75 - 0.1, 0, 1) * 255;
    g.col[1] = k;
    g.col[2] = 128;
    const b = g.nv,
      ox = r() * 4,
      oy = r() * 4;
    for (const v of F.f) {
      const w = R(v),
        h = w[0] * up[0] + w[1] * up[1] + w[2] * up[2];
      g.col[3] = clamp(ao * (0.35 + 0.75 * clamp(h * 0.9 + 0.45, 0, 1)), 0, 1) * 255;
      g.v(
        [p[0] + w[0] * s, p[1] + w[1] * s, p[2] + w[2] * s],
        n,
        (v[0] + v[2] * 0.7) * s + ox,
        (v[1] + v[2] * 0.5) * s + oy,
        0,
      );
    }
    for (let i = 1; i < F.f.length - 1; i++) g.tri(b, b + i, b + i + 1);
  }
  g.col[3] = 255;
}

export function coalLoad(g) {
  const r = rng(487),
    s0 = TK.s0 + 0.12,
    s1 = TK.coalEnd - 0.12,
    w = 1.46,
    lod = g.lod;
  const nrm = (s, z) => {
    const e = 0.15;
    return norm([heapH(s + e, z) - heapH(s - e, z), 2 * e, heapH(s, z - e) - heapH(s, z + e)]);
  };
  M(g, 'bed', 0.5);
  const nu = [36, 22, 10][lod],
    nv = [20, 12, 6][lod];
  const sink = [0.1, 0.09, 0][lod];
  surf(
    g,
    nu,
    nv,
    (u, v) => {
      const s = lerp(s0, s1, u),
        z = (v * 2 - 1) * w;
      return [-s, heapH(s, z) - sink + (lod === 2 ? 0.04 * Math.sin(u * 31 + v * 17) : 0), z];
    },
    [0, 1, 0],
    {
      uv: (u, v, p) => [p[0], p[2]],
      ao: (u, v, p) => (lod === 2 ? 0.9 : 0.5) * (0.7 + 0.3 * clamp((p[1] - 3.1) / 0.8, 0, 1)),
    },
  );
  if (lod === 2) {
    for (let i = 0; i < 24; i++) {
      const s = lerp(1.6, s1 - 0.2, r()),
        z = (r() * 2 - 1) * 1.2;
      lump(g, [-s, heapH(s, z), z], 0.24 + r() * 0.12, r, nrm(s, z), false);
    }
    return;
  }
  //
  const placed = [];
  const cell = 0.4,
    grid = new Map();
  const free = (s, z, q) => {
    const i = Math.floor(s / cell),
      j = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of grid.get((i + a) * 100 + j + b) || [])
          if (Math.hypot(o[0] - s, o[1] - z) < (o[2] + q) * 0.78) return false;
    return true;
  };
  const put = (s, z, q) => {
    const k = Math.floor(s / cell) * 100 + Math.floor(z / cell);
    (grid.get(k) || grid.set(k, []).get(k)).push([s, z, q]);
    placed.push([s, z, q]);
  };
  const passes = lod
    ? [
        [100, 0.16, 0.24],
        [340, 0.1, 0.16],
      ]
    : [
        [120, 0.15, 0.24],
        [480, 0.09, 0.15],
        [900, 0.05, 0.09],
      ];
  for (const [n, a, b] of passes)
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const s = lerp(s0 + 0.05, s1 - 0.03, r()),
        z = (r() * 2 - 1) * (w - 0.04),
        q = lerp(a, b, r() * r() * 0.6 + r() * 0.4);
      const h = heapH(s, z);
      if (a > 0.17 && h > 4.2 && r() < 0.5) continue;
      if (!free(s, z, q)) continue;
      put(s, z, q);
      i++;
      const up = nrm(s, z),
        ao = 0.75 + 0.25 * clamp((h - 3.3) / 1.0, 0, 1);
      lump(g, [-s, h - q * 0.25, z], q, r, up, !lod && q > 0.07, ao);
    }
}
