//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  qfromto,
  qbasis,
  qlook,
  qx,
  qy,
  qz,
  mat,
  D2R,
  reject,
} from './math.js';
import { Kit, spline } from './mesh.js';
import { FINISHES, fin } from './surf.js';

const F = {
  ...FINISHES,
  line: fin('web', [0.55, 0.5, 0.4], 0.7),
  strapO: fin('web', [0.7, 0.22, 0.03], 0.8),
  hullD: fin('hull', [0.4, 0.41, 0.43], 0.38),
};

/*                                               */
export function rail(K, a, b, n, h = 0.12) {
  const d = norm(sub(b, a)),
    L = len(sub(b, a)),
    s = norm(cross(d, n));
  const sec = [];
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    sec.push([Math.cos(t) * 0.019, Math.sin(t) * 0.014]);
  }
  K.sweep('rail', [a, b], sec, { up: n });
  const posts = Math.max(2, Math.round(L / 0.9) + 1);
  for (let i = 0; i < posts; i++) {
    const p = mad(a, d, 0.03 + ((L - 0.06) * i) / (posts - 1)),
      f = mad(p, n, -h);
    K.at(f, qbasis(s, n, cross(s, n)), () => {
      K.lathe(
        'rail',
        [
          [0.04, 0],
          [0.04, 0.008],
          [0.02, 0.02],
          [0.011, 0.05],
          [0.011, h],
          [0, h],
        ],
        12,
      );
    });
  }
}

export function testHull(G) {
  const K = new Kit(F, 1);
  K.grid(
    'hullD',
    100,
    100,
    (u, v) => {
      const x = lerp(-26, 24, u),
        th = lerp(-60, 200, v);
      return { p: G.hull(x, th, 0), uv: [x, th * D2R * G.R] };
    },
    { out: [-8, 0, 0] },
  );
  for (const r of Object.values(G.rails)) {
    //
    const m = Math.max(1, Math.round(r.len / 1.0));
    for (let i = 0; i < m; i++) rail(K, mix(r.a, r.b, (i + 0.06) / m), mix(r.a, r.b, (i + 0.94) / m), r.n, r.h);
  }
  return K.build('astro-test-hull');
}
export function testRail(a, b, n) {
  const K = new Kit(F, 1);
  rail(K, a, b, n);
  return K.build('astro-test-rail');
}

/*                                                                                      */
export function tether(id, path, o = {}) {
  const n = o.n || 40,
    m = 6,
    r = o.r || 0.006,
    w = o.w || r;
  const K = new Kit(F, 1);
  const P0 = path(o.t0 ?? 0);
  const c0 = P0(0.5);
  //
  K.grid(
    o.f || 'line',
    m,
    n,
    (u, v, i, j) => ({ p: [Math.cos(u * 6.283) * w, v * 2, Math.sin(u * 6.283) * r], uv: [u * 0.05, v * 4] }),
    { wrap: true, axis: true },
  );
  const model = K.build('astro-' + id);
  const I = model.mesh.indices,
    nv = model.mesh.positions.length / 3,
    map = new Int32Array(nv).fill(-1),
    ord = [];
  for (const v of I)
    if (map[v] < 0) {
      map[v] = ord.length;
      ord.push(v);
    }
  const bufs = [0, 1, 2].map(() => ({ t: NaN, O: new Float32Array(nv * 3), N: new Float32Array(nv * 3), c: c0 }));
  let nx = 0;
  const get = (t) => {
    for (const b of bufs) if (b.t === t) return b;
    const b = bufs[nx];
    nx = (nx + 1) % 3;
    b.t = t;
    const f = path(t),
      pts = [];
    for (let j = 0; j <= n; j++) pts.push(f(j / n));
    b.c = pts[n >> 1];
    const ring = [];
    for (let j = 0; j <= n; j++) {
      const T = norm(sub(pts[Math.min(n, j + 1)], pts[Math.max(0, j - 1)]));
      let S = cross(T, [0, pts[j][1], pts[j][2]]);
      if (len(S) < 1e-4) S = cross(T, [1, 0, 0]);
      S = norm(S);
      ring.push([S, cross(T, S)]);
    }
    for (let k = 0; k < nv; k++) {
      const v = ord[k],
        j = Math.floor(v / (m + 1)),
        i = v % (m + 1),
        a = (i / m) * 6.283,
        [S, B] = ring[j];
      const ca = Math.cos(a),
        sa = Math.sin(a);
      for (let e = 0; e < 3; e++) {
        b.O[k * 3 + e] = pts[j][e] - b.c[e] + S[e] * ca * w + B[e] * sa * r;
        b.N[k * 3 + e] = (S[e] * ca * r) / w + B[e] * sa;
      }
    }
    return b;
  };
  model.bounds = { min: [-3, -3, -3], max: [3, 3, 3] };
  return {
    id,
    model,
    pose: (t) => mat([0, 0, 0, 1], get(t).c),
    deform: (t, out) => {
      const b = get(t);
      out.set(b.O);
      return { normals: b.N };
    },
  };
}

/*                                                                             */
export function safetyLine(anchor, waist, R, o = {}) {
  return (t) => {
    const a = anchor,
      b = waist(t),
      lag = waist(Math.max(-0.5, t - 0.5));
    const L = len(sub(b, a));
    const mid = mix(mix(a, b, 0.5), mix(a, lag, 0.5), 0.5);
    const n = norm([0, mid[1], mid[2]]),
      s = norm(cross(sub(b, a), n));
    const slack = o.slack ?? 0.2;
    const c = mad(mad(mid, n, slack * 0.8), s, slack * (0.6 + 0.3 * Math.sin(t * 1.3)));
    return (u) => {
      const v = 1 - u;
      let p = [0, 1, 2].map((k) => v * v * a[k] + 2 * u * v * (2 * c[k] - 0.5 * (a[k] + b[k])) + u * u * b[k]);
      p = mad(p, s, 0.04 * Math.sin(u * 9 - t * 2) * Math.sin(u * Math.PI) * Math.min(1, L));
      const r = Math.hypot(p[1], p[2]),
        lim = R + 0.04;
      return r < lim ? [p[0], (p[1] * lim) / r, (p[2] * lim) / r] : p;
    };
  };
}

/*                                         */
export function bagProp(bag, size) {
  const K = new Kit({ ...F, pad: fin('cover', [0.5, 0.49, 0.46], 0.85, 0, [0.12, 0.12, 0, 0.5]) }, 1);
  K.box(
    'pad',
    [0, 0, 0],
    size.map((v) => v / 2),
    0.06,
    [0, 0, 0, 1],
    { m: 6 },
  );
  const model = K.build('astro-unit');
  return {
    id: 'unit',
    model,
    pose: (t) => bag(t).matrix,
    deform: (t, out, rest) => {
      const s = bag(t).squash * 0.12;
      for (let i = 0; i < rest.length; i += 3) {
        out[i] = rest[i] * (1 + s * 0.4);
        out[i + 1] = rest[i + 1] * (1 + s * 0.4);
        out[i + 2] = rest[i + 2] * (1 - s);
      }
    },
  };
}

/* 
                                                                                                                  
                                                                         
 */
export function reelProp(id, at, axis, n, toward, o = {}) {
  const K = new Kit(
    { ...F, reelShell: fin('paint', [0.42, 0.42, 0.42], 0.6), reelMetal: fin('metal', [0.5, 0.5, 0.51], 0.55) },
    1,
  );
  const R = o.r ?? 0.045,
    hw = o.hw ?? 0.02,
    lead = o.lead ?? 0.09,
    cy = lead - R + 0.004;
  //
  const q = qfromto([0, 1, 0], [1, 0, 0]);
  K.at([0, cy, 0], q, () => {
    K.lathe(
      'reelShell',
      [
        [0, -hw],
        [R - 0.008, -hw],
        [R, -hw + 0.008],
        [R, hw - 0.008],
        [R - 0.008, hw],
        [0, hw],
      ],
      20,
    );
  });
  //
  K.box('reelMetal', [0, lead - 0.002, 0], [0.018, 0.008, 0.012], 0.004);
  //
  K.rod('reelMetal', [-0.022, 0, 0], [0.022, 0, 0], 0.024, 12);
  const model = K.build('astro-' + id);
  return {
    id,
    model,
    pose: (t) => {
      const Y = norm(reject(sub(toward(t), at), axis)),
        Z = cross(axis, Y);
      return mat(qbasis(axis, Y, Z), at);
    },
  };
}
