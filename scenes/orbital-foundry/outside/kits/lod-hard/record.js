//
import { add, sub, mul, mad, dot, cross, len, norm, mix } from './kit.js';

export function record(Mesh, run) {
  const P = Mesh.prototype,
    saved = { grid: P.grid, tube: P.tube, box: P.box, lathe: P.lathe, build: P.build };
  const ops = [];
  let depth = 0,
    mesh = null;
  const wrap = (k, f) => {
    P[k] = function (...a) {
      mesh = this;
      if (depth) return saved[k].apply(this, a);
      const op = f.call(this, ...a),
        g = this.g?.(a[0]),
        i0 = g?.I.length;
      ops.push(op);
      depth++;
      try {
        return saved[k].apply(this, a);
      } finally {
        depth--;
        if (g) op.src = { g, i0, i1: g.I.length };
      }
    };
  };
  wrap('grid', (name, nu, nv, f) => {
    const V = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) V.push(f(i, j));
    return { t: 'grid', name, nu, nv, V };
  });
  wrap('tube', (name, pts, r, n = 8, key = () => null, o = {}) => ({ t: 'tube', name, pts, r, n, key: key(0), o }));
  wrap('box', (name, c, h, ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1], key = null) => ({
    t: 'box',
    name,
    c,
    h,
    E: [ex, ey, ez],
    key,
    ch: 0,
  }));
  wrap('lathe', (name, c, ax, prof, n = 16, key = null, u0) => ({
    t: 'lathe',
    name,
    c,
    ax: norm(ax),
    prof,
    n,
    key,
    u0,
  }));
  let out;
  try {
    out = run();
  } finally {
    Object.assign(P, saved);
  }
  //
  const res = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (
      o.t === 'grid' &&
      o.nu === 3 &&
      o.nv === 3 &&
      o.V[5][4] &&
      (o.V[5][4].rigid || o.V[5][4].mount != null) &&
      i + 5 < ops.length &&
      ops.slice(i, i + 6).every((q) => q.t === 'grid' && q.nu === 3 && q.nv === 3 && q.name === o.name)
    ) {
      const F = ops.slice(i, i + 6),
        ctr = (f) => mix(f.V[5][0], f.V[10][0], 0.5);
      const E = [],
        h = [];
      let c = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        const A = ctr(F[a * 2]),
          B = ctr(F[a * 2 + 1]);
        E.push(F[a * 2 + 1].V[5][1]);
        h.push(len(sub(B, A)) / 2);
        c = mad(c, mix(A, B, 0.5), 1 / 3);
      }
      //
      const ch = F[0].V[1][2] - F[0].V[0][2];
      res.push({ t: 'box', name: o.name, c, h, E, key: o.V[5][4], ch, src: o.src && { ...o.src, i1: F[5].src.i1 } });
      i += 5;
      continue;
    }
    if (o.t === 'grid') o.key = o.V[0][4];
    res.push(o);
  }
  return { ops: res, out, looks: mesh?.looks || {} };
}
