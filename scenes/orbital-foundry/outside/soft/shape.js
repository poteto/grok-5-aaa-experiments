//
import { clamp, smooth, noise3, norm } from './math.js';

//
export const FACES = [
  { id: '+x', a: 0, s: 1, u: 2, us: -1, v: 1, vs: 1 },
  { id: '-x', a: 0, s: -1, u: 2, us: 1, v: 1, vs: 1 },
  { id: '+y', a: 1, s: 1, u: 0, us: 1, v: 2, vs: -1 },
  { id: '-y', a: 1, s: -1, u: 0, us: 1, v: 2, vs: 1 },
  { id: '+z', a: 2, s: 1, u: 0, us: 1, v: 1, vs: 1 },
  { id: '-z', a: 2, s: -1, u: 0, us: -1, v: 1, vs: 1 },
];
export const faceOf = (id) => FACES.find((f) => f.id === id);

export function bagShape(spec) {
  const h = spec.h,
    r = Math.min(spec.round, ...h.map((v) => v * 0.8)),
    P = spec.pillow,
    seed = spec.seed ?? 3.1;
  const straps = (spec.straps || []).map((s) => s * h[0]);
  const belt = spec.belt != null ? spec.belt * h[1] : null;
  //
  const cells = (x, lo, hi, cuts) => {
    let a = lo,
      b = hi;
    for (const c of cuts) {
      if (c <= x && c > a) a = c;
      if (c > x && c < b) b = c;
    }
    const u = clamp((x - a) / (b - a));
    return Math.sin(Math.PI * u) ** 0.8;
  };
  //
  const Q = spec.quilt
    ? h.map((H) => {
        const n = Math.max(2, Math.round((2 * (H - 0.03)) / spec.quilt));
        return { n, c: (2 * (H - 0.03)) / n, o: H - 0.03 };
      })
    : null;
  const cell = (k, x) => {
    const q = Q[k],
      u = (x + q.o) / q.c;
    if (u <= 0 || u >= q.n) return 0;
    return Math.sin(Math.PI * (u - Math.floor(u))) ** 0.6;
  };
  /*                                                 */
  function swell(q) {
    const n = [Math.abs(q[0]) / h[0], Math.abs(q[1]) / h[1], Math.abs(q[2]) / h[2]];
    const prof = (k, cuts) => {
      const g = Math.sin(Math.PI * clamp((q[k] / h[k] + 1) / 2)) ** 0.7;
      return cuts.length ? g * (0.45 + 0.55 * cells(q[k], -h[k], h[k], cuts)) : g;
    };
    const px = prof(0, straps),
      py = prof(1, belt != null ? [belt] : []),
      pz = prof(2, []);
    const w = n.map((v) => v ** 6),
      ws = w[0] + w[1] + w[2] || 1;
    let s = ((w[0] * py * pz * 0.8 + w[1] * px * pz + w[2] * px * py * 1.15) / ws) * P;
    //
    s += (noise3(q[0] * 7 + seed, q[1] * 7, q[2] * 7) - 0.5) * P * (Q ? 0.3 : 0.7) * Math.min(1, s / (P * 0.5) + 0.15);
    if (Q) {
      const cx = cell(0, q[0]),
        cy = cell(1, q[1]),
        cz = cell(2, q[2]);
      let hold = 1;
      for (const x of straps)
        hold = Math.min(hold, smooth(spec.strapW * 0.4, spec.strapW * 0.5 + 0.03, Math.abs(q[0] - x)));
      //
      const win = (a, b, ca, cb, wa, wb) => smooth(0, 0.03, Math.max(Math.abs(a - ca) - wa, Math.abs(b - cb) - wb));
      const fz = Math.min(win(q[0], q[1], 0, 0.055, 0.085, 0.055), win(q[0], q[1], 0, -0.11, 0.06, 0.03));
      const fx = 1;
      s += ((w[0] * cy * cz * fx + (w[1] * cx * cz + w[2] * cx * cy * fz) * hold) / ws) * spec.loft;
    }
    return s;
  }
  /*                                                           */
  function at(q, lift = 0) {
    const k = [0, 1, 2].map((i) => clamp(q[i], -(h[i] - r), h[i] - r)),
      d = [q[0] - k[0], q[1] - k[1], q[2] - k[2]],
      n = norm(d);
    const o = r + swell(q) + lift;
    return { p: [k[0] + n[0] * o, k[1] + n[1] * o, k[2] + n[2] * o], n };
  }
  /*                                           */
  const box = (F, u, v) => {
    const q = [0, 0, 0];
    q[F.a] = F.s * h[F.a];
    q[F.u] = F.us * u;
    q[F.v] = F.vs * v;
    return q;
  };
  const uvOf = (F, q) => [q[F.u] * F.us, q[F.v] * F.vs];
  /*                                 */
  function on(F, u, v, lift = 0) {
    const c = at(box(F, u, v), lift),
      e = 0.006;
    const cl = (a, k) => clamp(a, -h[k], h[k]);
    const a = at(box(F, cl(u + e, F.u), v)).p,
      b = at(box(F, cl(u - e, F.u), v)).p,
      cc = at(box(F, u, cl(v + e, F.v))).p,
      d = at(box(F, u, cl(v - e, F.v))).p;
    const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      dv = [cc[0] - d[0], cc[1] - d[1], cc[2] - d[2]];
    const n = norm([du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]], c.n);
    return { p: c.p, n };
  }
  /*                                                     */
  const unit = (c, lift = 0) => at([c[0] * h[0], c[1] * h[1], c[2] * h[2]], lift);
  //
  const edge = Q && spec.cushion ? Q[2].o - Q[2].c * clamp(Math.round(spec.pad / Q[2].c), 1, Q[2].n - 1) : null;
  return { h, r, at, on, box, uvOf, unit, straps, belt, Q, edge, cell: Q ? cell : () => 1 };
}
