//
//
//
import { SHAPE, rng, cross, nrm, sub, dot, add, mul } from './kit.js';
import { timberLib, TPL0 } from './timber.js';
import { wayTemplates } from './way.js';

class T {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  vert(a, b, c, d = [0, 0, 0, 0]) {
    this.v.push(...a, ...b, ...c, ...d);
    return this.n++;
  }
  P(k) {
    return [this.v[k * 16], this.v[k * 16 + 1], this.v[k * 16 + 2]];
  }
  N(k) {
    return [this.v[k * 16 + 4], this.v[k * 16 + 5], this.v[k * 16 + 6]];
  }
  tri(a, b, c, pa, pb, pc) {
    const g = cross(sub(pb || this.P(b), pa || this.P(a)), sub(pc || this.P(c), pa || this.P(a)));
    const n = add(add(this.N(a), this.N(b)), this.N(c));
    if (dot(g, n) < 0) this.i.push(a, c, b);
    else this.i.push(a, b, c);
  }
  quad(a, b, c, d, f) {
    this.tri(a, b, c, f && f(a), f && f(b), f && f(c));
    this.tri(a, c, d, f && f(a), f && f(c), f && f(d));
  }
}

//
function box(segs, bevel, ends, across = 1, noBottom = false) {
  const t = new T();
  const ref = (k) => {
    const o = k * 16,
      v = t.v;
    return [
      v[o] * 6 - v[o + 9] * v[o + 11] * 0.2 + v[o + 4] * 0.2,
      v[o + 1] + v[o + 5] * 0.2,
      v[o + 2] + v[o + 6] * 0.2,
    ];
  };
  const hasB = bevel > 0;
  //
  const faces = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  const endIn = ends && hasB ? 1 : 0;
  const ring = [];
  faces.forEach(([fy, fz], f) => {
    //
    const py = -fz,
      pz = fy;
    const pts = [];
    const nAng = hasB ? bevel : 0;
    for (let a = nAng; a >= 1; a--) {
      const th = ((a / nAng) * Math.PI) / 4;
      pts.push([-1, Math.cos(th), -Math.sin(th)]);
    }
    for (let a = 0; a <= across; a++) pts.push([-1 + (2 * a) / across, 1, 0]);
    for (let a = 1; a <= nAng; a++) {
      const th = ((a / nAng) * Math.PI) / 4;
      pts.push([1, Math.cos(th), Math.sin(th)]);
    }
    const prof = pts.map(([w, cn, sn]) => ({
      sy: fy + py * w,
      sz: fz + pz * w,
      ny: fy * cn + py * sn,
      nz: fz * cn + pz * sn,
      f,
      edge: Math.abs(w) === 1 ? 1 : 0,
    }));
    ring.push(prof);
    if (noBottom && f === 2) return;
    const cols = [];
    const stations = [];
    if (endIn)
      for (let a = nAng; a >= 1; a--)
        stations.push([0, -1, Math.cos(((a / nAng) * Math.PI) / 2), Math.sin(((a / nAng) * Math.PI) / 2)]);
    for (let s = 0; s <= segs; s++) stations.push([s / segs, s === 0 ? -1 : s === segs ? 1 : 0, 1, 0]);
    if (endIn)
      for (let a = 1; a <= nAng; a++)
        stations.push([1, 1, Math.cos(((a / nAng) * Math.PI) / 2), Math.sin(((a / nAng) * Math.PI) / 2)]);
    for (const [u, e, cr, sr] of stations)
      cols.push(prof.map((p) => t.vert([u, p.sy, p.sz, 0], [e * sr, p.ny * cr, p.nz * cr, p.edge], [1, e, f, endIn])));
    for (let s = 0; s < cols.length - 1; s++)
      for (let a = 0; a < prof.length - 1; a++)
        t.quad(cols[s][a], cols[s + 1][a], cols[s + 1][a + 1], cols[s][a + 1], ref);
  });
  for (const e of [-1, 1]) {
    const u = e < 0 ? 0 : 1,
      f = e < 0 ? 4 : 5;
    const c = t.vert([u, 0, 0, 0], [e, 0, 0, 0], [1, e, f, 0]);
    const out = [];
    for (const prof of ring) for (const p of prof) out.push(t.vert([u, p.sy, p.sz, 0], [e, 0, 0, 1], [1, e, f, 0]));
    for (let a = 0; a < out.length; a++) {
      const b = out[(a + 1) % out.length];
      if (len3(sub(ref(out[a]), ref(b))) > 1e-6) t.tri(c, out[a], b, ref(c), ref(out[a]), ref(b));
    }
  }
  return t;
}
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);

//
function rv(t, p, n, sub_ = 0, edge = 0, aux = 0, uv = [0, 0, 0, 0]) {
  return t.vert([p[0], p[1], p[2], 0], [n[0], n[1], n[2], 0], [2, sub_, edge, aux], uv);
}
//
function lathe(t, prof, n, flat = false, rot = 0) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [x0, r0, sb = 0] = prof[i],
      [x1, r1] = prof[i + 1];
    const dx = x1 - x0,
      dr = r1 - r0,
      l = Math.hypot(dx, dr) || 1;
    const N = (ang) => [-dr / l, (dx / l) * Math.cos(ang), (dx / l) * Math.sin(ang)];
    for (let k = 0; k < n; k++) {
      const a0 = rot + (k / n) * Math.PI * 2,
        a1 = rot + ((k + 1) / n) * Math.PI * 2,
        am = (a0 + a1) / 2;
      const pt = (x, r, a) => [x, r * Math.cos(a), r * Math.sin(a)];
      const n0 = N(flat ? am : a0),
        n1 = N(flat ? am : a1);
      const A = rv(t, pt(x0, r0, a0), n0, sb, 0, k / n),
        B = rv(t, pt(x1, r1, a0), n0, sb, 0, k / n),
        C = rv(t, pt(x1, r1, a1), n1, sb, 0, (k + 1) / n),
        D = rv(t, pt(x0, r0, a1), n1, sb, 0, (k + 1) / n);
      t.quad(A, B, C, D);
    }
  }
  return t;
}
function smoothLathe(t, prof, n, sb = 0) {
  const rows = prof.map(([x, r, s2], i) => {
    const a = prof[Math.max(0, i - 1)],
      b = prof[Math.min(prof.length - 1, i + 1)];
    const dx = b[0] - a[0],
      dr = b[1] - a[1],
      l = Math.hypot(dx, dr) || 1;
    return Array.from({ length: n + 1 }, (_, k) => {
      const g = (k / n) * Math.PI * 2;
      return rv(
        t,
        [x, r * Math.cos(g), r * Math.sin(g)],
        [-dr / l, (dx / l) * Math.cos(g), (dx / l) * Math.sin(g)],
        s2 ?? sb,
        0,
        k / n,
      );
    });
  });
  for (let i = 0; i < rows.length - 1; i++)
    for (let k = 0; k < n; k++) t.quad(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]);
  return t;
}

function polyhedron(seed, cuts, sub_, lump) {
  //
  const R = rng(seed),
    t = new T();
  let faces = [];
  const S = [R.r(0.85, 1), R.r(0.7, 0.9), R.r(0.75, 1)];
  for (let ax = 0; ax < 3; ax++)
    for (const sg of [-1, 1]) {
      const q = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const p = [0, 0, 0];
        p[ax] = sg * S[ax];
        p[(ax + 1) % 3] = a * S[(ax + 1) % 3];
        p[(ax + 2) % 3] = b * S[(ax + 2) % 3];
        return p;
      });
      faces.push(q);
    }
  for (let c = 0; c < cuts; c++) {
    let n = nrm([R.s(), R.s(), R.s()]);
    if (c < 8) n = nrm([(c & 1 ? 1 : -1) + R.s(0.5), (c & 2 ? 1 : -1) + R.s(0.5), (c & 4 ? 1 : -1) + R.s(0.5)]);
    const sup = Math.abs(n[0]) * S[0] + Math.abs(n[1]) * S[1] + Math.abs(n[2]) * S[2];
    const d = sup * R.r(...lump),
      capPts = [],
      out = [];
    for (const f of faces) {
      const g = [];
      for (let i = 0; i < f.length; i++) {
        const a = f[i],
          b = f[(i + 1) % f.length],
          da = dot(a, n) - d,
          db = dot(b, n) - d;
        if (da <= 0) g.push(a);
        if (da < 0 !== db < 0 && da !== db) {
          const k = da / (da - db),
            p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
          g.push(p);
          capPts.push(p);
        }
      }
      if (g.length >= 3) out.push(g);
    }
    const u = [];
    for (const p of capPts) if (!u.some((q) => len3(sub(p, q)) < 1e-5)) u.push(p);
    if (u.length >= 3) {
      const c0 = mul(u.reduce(add), 1 / u.length),
        e1 = nrm(sub(u[0], c0)),
        e2 = cross(n, e1);
      u.sort(
        (a, b) =>
          Math.atan2(dot(sub(a, c0), e2), dot(sub(a, c0), e1)) - Math.atan2(dot(sub(b, c0), e2), dot(sub(b, c0), e1)),
      );
      out.push(u);
    }
    faces = out;
  }
  const X = (p) => [p[0] * 0.5 + 0.5, p[1], p[2]];
  for (const f of faces) {
    const c0 = mul(f.reduce(add), 1 / f.length);
    let n = nrm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
    if (dot(n, c0) < 0) n = mul(n, -1);
    if (sub_) {
      const cc = rv(t, X(mul(c0, 1.12)), nrm(c0), 0, 0);
      const vs = f.map((p) => rv(t, X(p), nrm(add(mul(nrm(p), 0.7), mul(n, 0.5))), 0, 1));
      for (let i = 0; i < vs.length; i++) t.tri(cc, vs[i], vs[(i + 1) % vs.length]);
    } else {
      const vs = f.map((p) => rv(t, X(p), n, 0, 0.5));
      for (let i = 1; i < vs.length - 1; i++) t.tri(vs[0], vs[i], vs[i + 1]);
    }
  }
  return t;
}

/* 
                                                                             
                                                     
 */
let REF = false;
export const setRef = (r) => {
  REF = r;
};
export function buildTemplates() {
  const out = {};
  const boxN = REF ? box(9, 2, true, 2) : box(4, 1, true, 1),
    boxM = box(2, 1, false, 1),
    boxF = box(1, 0, false, 1);
  out[SHAPE.BOX] = [boxN, boxM, boxF];
  out[SHAPE.TIE] = [box(REF ? 6 : 2, 1, false, 1), box(1, 0, false, 1), boxF];
  out[SHAPE.BLOCK] = [REF ? box(6, 2, true, 4) : box(3, 1, false, 2), box(1, 1, false, 1), boxF];
  const rod = (n, s) => {
    const t = new T();
    const pr = [];
    for (let i = 0; i <= s; i++) pr.push([i / s, 1]);
    smoothLathe(t, pr, n);
    lathe(
      t,
      [
        [0, 0, 1],
        [0, 1, 1],
      ],
      n,
    );
    lathe(
      t,
      [
        [1, 1, 1],
        [1, 0, 1],
      ],
      n,
    );
    return t;
  };
  out[SHAPE.ROD] = [rod(REF ? 14 : 10, REF ? 6 : 3), rod(7, 1), rod(4, 1)];
  //
  const bolt = (n) => {
    const t = new T();
    smoothLathe(
      t,
      [
        [-0.05, 1.0],
        [0.12, 0.98],
        [0.22, 0.72],
        [0.42, 0.52],
      ],
      n,
      0,
    );
    lathe(
      t,
      [
        [0.4, 0.52, 0],
        [0.4, 0.0],
      ],
      n,
    );
    lathe(
      t,
      [
        [0.35, 0.52, 1],
        [0.85, 0.5, 1],
        [0.92, 0.4, 1],
        [0.92, 0],
      ],
      4,
      true,
      Math.PI / 4,
    );
    lathe(
      t,
      [
        [0.9, 0.2, 1],
        [1.25, 0.19, 1],
        [1.3, 0.12, 1],
        [1.3, 0],
      ],
      6,
    );
    return t;
  };
  const boltF = () =>
    lathe(
      new T(),
      [
        [0, 1],
        [0.3, 0.6, 1],
        [0.9, 0.45, 1],
        [0.9, 0],
      ],
      5,
    );
  out[SHAPE.BOLT] = [bolt(10), boltF(), boltF()];
  const nut = () =>
    lathe(
      new T(),
      [
        [-0.1, 0.8],
        [0.1, 0.8, 1],
        [0.9, 0.75, 1],
        [1.0, 0.55, 1],
        [1.0, 0],
      ],
      4,
      true,
      Math.PI / 4,
    );
  out[SHAPE.NUT] = [
    nut(),
    nut(),
    lathe(
      new T(),
      [
        [0, 0.8, 1],
        [1.0, 0.6, 1],
        [1.0, 0],
      ],
      4,
      true,
      Math.PI / 4,
    ),
  ];
  out[SHAPE.SPIKE] = [
    lathe(
      new T(),
      [
        [-0.2, 0.7],
        [0.5, 1.0],
        [0.8, 0.8],
        [0.9, 0],
      ],
      4,
      true,
      0.4,
    ),
  ];
  out[SHAPE.SPIKE].push(out[SHAPE.SPIKE][0], out[SHAPE.SPIKE][0]);
  out[SHAPE.ROCK] = [
    polyhedron(11, 16, true, [0.55, 0.72]),
    polyhedron(11, 10, true, [0.55, 0.72]),
    polyhedron(11, 8, false, [0.6, 0.7]),
  ];
  out[SHAPE.LUMP] = [polyhedron(5, 11, false, [0.6, 0.85]), polyhedron(5, 8, false, [0.6, 0.85])];
  out[SHAPE.LUMP].push(out[SHAPE.LUMP][1]);
  //
  const barrel = (n) => {
    const t = new T(),
      r = (x) => 0.84 + 0.16 * Math.sin(Math.PI * x);
    const pr = [];
    for (let i = 0; i <= 8; i++) pr.push([i / 8, r(i / 8)]);
    smoothLathe(t, pr, n, 0);
    lathe(
      t,
      [
        [1, 0.84],
        [1, 0.76],
        [0.9, 0.76],
      ],
      n,
    );
    lathe(
      t,
      [
        [0.9, 0.77, 2],
        [0.9, 0],
      ],
      n,
    );
    lathe(
      t,
      [
        [0, 0],
        [0, 0.84],
      ],
      n,
    );
    for (const h of [0.06, 0.24, 0.7, 0.88]) {
      const a = h,
        b = h + 0.055;
      lathe(
        t,
        [
          [a, r(a), 1],
          [a, r(a) + 0.02, 1],
          [b, r(b) + 0.02, 1],
          [b, r(b)],
        ],
        n,
      );
    }
    return t;
  };
  out[SHAPE.BARREL] = [
    barrel(20),
    barrel(10),
    lathe(
      new T(),
      [
        [0, 0],
        [0, 0.9],
        [0.5, 1],
        [1, 0.9],
        [1, 0],
      ],
      6,
    ),
  ];
  //
  const bucket = (n) => {
    const t = new T();
    smoothLathe(
      t,
      [
        [0, 0.02],
        [0.12, 0.45],
        [0.3, 0.75],
        [1, 1],
      ],
      n,
    );
    lathe(
      t,
      [
        [1, 1.04],
        [1, 0.93],
        [0.3, 0.65],
        [0.3, 0],
      ],
      n,
    );
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI,
        b = ((k + 1) / 8) * Math.PI;
      const P = (g, o) => [1 + 0.75 * Math.sin(g), 0.98 * Math.cos(g), o];
      for (const sg of [-1, 1]) {
        const N = [Math.sin((a + b) / 2) * sg, Math.cos((a + b) / 2) * sg, 0];
        t.quad(rv(t, P(a, -0.06), N), rv(t, P(b, -0.06), N), rv(t, P(b, 0.06), N), rv(t, P(a, 0.06), N));
      }
    }
    return t;
  };
  out[SHAPE.BUCKET] = [bucket(12), bucket(7), bucket(5)];
  const ins = (n) =>
    lathe(
      new T(),
      [
        [0, 0.9],
        [0.05, 1],
        [0.45, 0.85],
        [0.55, 0.6],
        [0.65, 0.6],
        [0.7, 0.72],
        [0.92, 0.6],
        [1, 0],
      ],
      n,
    );
  out[SHAPE.INSUL] = [
    lathe(
      new T(),
      [
        [-1.2, 0.3, 1],
        [0, 0.3],
      ],
      5,
    ),
    null,
    null,
  ];
  lathe(
    out[SHAPE.INSUL][0],
    [
      [-0.1, 0.3],
      [-0.1, 1],
      [0.1, 1],
      [0.5, 0.8],
      [0.55, 0.6],
      [0.65, 0.6],
      [0.7, 0.72],
      [0.92, 0.6],
      [1, 0],
    ],
    10,
  );
  out[SHAPE.INSUL][1] = out[SHAPE.INSUL][2] = ins(5);
  //
  out[SHAPE.CASTING] = [casting(true), casting(false)];
  out[SHAPE.CASTING].push(out[SHAPE.CASTING][1]);
  out[SHAPE.PEBBLE] = [pebble(4), pebble(4), pebble(3)];
  if (REF) out[SHAPE.PEBBLE][0] = polyhedron(8, 9, false, [0.7, 0.85]);
  out[SHAPE.CHUNK] = [
    polyhedron(23, 11, false, [0.6, 0.82]),
    polyhedron(23, 8, false, [0.62, 0.82]),
    polyhedron(23, 6, false, [0.66, 0.8]),
  ];
  wayTemplates(out);
  {
    const hf = heroBoltFar();
    out[SHAPE.HBOLT] = [heroBolt(), hf, hf];
  }
  return out;
}
//
function pebble(n) {
  const t = new T(),
    R = rng(31 + n),
    top = [0.5 + R.s(0.15), 0.8, R.s(0.3)];
  const ring = Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.3 * R()) / n) * 6.283,
      r = R.r(0.8, 1.15);
    return [0.5 + 0.5 * r * Math.cos(a), R.r(-0.1, 0.4), r * Math.sin(a)];
  });
  const low = ring.map((p) => [0.5 + (p[0] - 0.5) * 0.9, -1, p[2] * 0.9]);
  const tri = (a, b, c) => {
    let N = nrm(cross(sub(b, a), sub(c, a)));
    const m = mul(add(add(a, b), c), 1 / 3);
    if (dot(N, sub(m, [0.5, -0.8, 0])) < 0) N = mul(N, -1);
    t.tri(rv(t, a, N), rv(t, b, N), rv(t, c, N));
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(ring[i], ring[j], top);
    tri(ring[i], low[i], low[j]);
    tri(ring[i], low[j], ring[j]);
  }
  return t;
}
function casting(fine) {
  const t = new T(),
    sec = fine
      ? [
          [-1, -1],
          [-1, -0.72],
          [-0.86, -0.72],
          [-0.3, 0.82],
          [-0.26, 1],
          [0.26, 1],
          [0.3, 0.82],
          [0.86, -0.72],
          [1, -0.72],
          [1, -1],
        ]
      : [
          [-1, -1],
          [-0.3, 1],
          [0.3, 1],
          [1, -1],
        ];
  const P = (x, q) => [x, q[1], q[0]],
    n = sec.length;
  for (let i = 0; i < n; i++) {
    const a = sec[i],
      b = sec[(i + 1) % n],
      N = nrm([0, b[0] - a[0], -(b[1] - a[1])]);
    t.quad(rv(t, P(0, a), N), rv(t, P(1, a), N), rv(t, P(1, b), N), rv(t, P(0, b), N));
  }
  for (const x of [0, 1]) {
    const N = [x ? 1 : -1, 0, 0],
      c = rv(t, [x, -0.4, 0], N),
      v = sec.map((q) => rv(t, P(x, q), N));
    for (let i = 0; i < n; i++) t.tri(c, v[i], v[(i + 1) % n]);
  }
  return t;
}

const boxF0 = (T0) => T0[SHAPE.BOX][2];
//
function heroBolt() {
  const t = new T();
  smoothLathe(
    t,
    [
      [-0.08, 1.0],
      [0.1, 1.0],
      [0.2, 0.86],
      [0.3, 0.66],
      [0.45, 0.56],
    ],
    10,
    0,
  );
  lathe(
    t,
    [
      [0.45, 0.56, 0],
      [0.45, 0.0],
    ],
    10,
  );
  lathe(
    t,
    [
      [0.4, 0.6, 1],
      [0.95, 0.58, 1],
      [1.05, 0.44, 1],
      [1.05, 0],
    ],
    4,
    true,
    Math.PI / 4,
  );
  lathe(
    t,
    [
      [1.0, 0.24, 1],
      [1.45, 0.22, 1],
      [1.5, 0],
    ],
    5,
  );
  return t;
}
function heroBoltFar() {
  const t = new T();
  lathe(
    t,
    [
      [0, 1],
      [0.25, 0.8],
      [0.4, 0.55],
    ],
    6,
  );
  lathe(
    t,
    [
      [0.35, 0.6, 1],
      [1.0, 0.55, 1],
      [1.0, 0],
    ],
    4,
    true,
    Math.PI / 4,
  );
  return t;
}

//
function weld(t) {
  const map = new Map(),
    v = [],
    remap = new Uint32Array(t.n);
  let n = 0;
  for (let k = 0; k < t.n; k++) {
    let key = '';
    for (let j = 0; j < 12; j++) key += Math.round(t.v[k * 16 + j] * 2000) + ',';
    let m = map.get(key);
    if (m === undefined) {
      m = n++;
      map.set(key, m);
      for (let j = 0; j < 16; j++) v.push(t.v[k * 16 + j]);
    }
    remap[k] = m;
  }
  const i = [];
  for (let k = 0; k < t.i.length; k += 3) {
    const a = remap[t.i[k]],
      b = remap[t.i[k + 1]],
      c = remap[t.i[k + 2]];
    if (a !== b && b !== c && a !== c) i.push(a, b, c);
  }
  return { v: new Float32Array(v), i: new Uint32Array(i), n };
}
export { weld };
export function packTemplates() {
  const T0 = buildTemplates(),
    seen = new Map(),
    ranges = {};
  let nv = 0,
    ni = 0;
  for (const k in T0)
    for (const t of T0[k])
      if (!seen.has(t)) {
        const w = weld(t);
        w.base = nv;
        w.first = ni;
        nv += w.n;
        ni += w.i.length;
        seen.set(t, w);
      }
  const lib = timberLib();
  if (lib) {
    lib.meshes.forEach((m, i) => {
      for (const w0 of m) {
        if (seen.has(w0)) continue;
        const w = { ...w0, base: nv, first: ni };
        nv += w.n;
        ni += w.i.length;
        seen.set(w0, w);
      }
      T0[TPL0 + i] = [m[0], m[1], m[2] || (m.aspect ? m[1] : boxF0(T0))];
      T0[TPL0 + 100 + i] = [m[1], m[1], m[2] || (m.aspect ? m[1] : boxF0(T0))];
    });
  }
  const v = new Float32Array(nv * 16),
    i = new Uint32Array(ni);
  for (const w of seen.values()) {
    v.set(w.v, w.base * 16);
    i.set(w.i, w.first);
  }
  for (const k in T0)
    ranges[k] = T0[k].map((t) => {
      const w = seen.get(t);
      return { first: w.first, count: w.i.length, base: w.base };
    });
  return { v, i, ranges };
}
