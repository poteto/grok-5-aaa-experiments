import { Mesh, X, add, sub, scale, madd, cross, norm, mix3 } from '../../gen/kit.js';
import { Sprays } from '../../sprays/kit.js';
const TAU = Math.PI * 2;
const jit = (r, d, k) => norm([d[0] + (r() - 0.5) * k, d[1] + (r() - 0.5) * k, d[2] + (r() - 0.5) * k]);

const CROPS = {
  fern: ['fern', 0.42, 3, { S: { taxon: 'nephrolepis' }, cap: 3000, drop: 0.15 }],
  fernB: ['fern', 0.5, 2, { S: { taxon: 'athyrium' }, cap: 3200 }],
  fernC: ['fern', 0.45, 2, { S: { taxon: 'dryopteris' }, cap: 3000 }],
  fernD: ['fern', 0.32, 2, { S: { taxon: 'davallia' }, cap: 2200, drop: 0.15 }],
  fernE: ['fern', 0.75, 2, { S: { taxon: 'nephrolepis' }, cap: 5500, drop: 0.3, rim: 0.2 }],
  young: ['fern', 0.26, 3, { S: { taxon: 'dryopteris', age: 0.3 }, cap: 1300, q: 0.45 }],
  youngM: ['maiden', 0.26, 2, { cap: 1300, q: 0.45 }],
  maiden: ['maiden', 0.42, 2, { cap: 3200 }],
  nest: ['nest', 0.5, 2, { cap: 3000 }],
  calathea: ['calathea', 0.5, 2, { cap: 3000 }],
  airS: ['fern', 0.6, 2, { S: { taxon: 'nephrolepis' }, cap: 5000, droop: [0.26, 2.0, 1.15] }],
  kentia: ['kentia', 1.7, 2, { cap: 11000, q: 0.6 }],
  kentiaS: ['kentia', 1.1, 1, { cap: 7000 }],
  areca: ['areca', 1.5, 1, { cap: 10000, q: 0.6 }],
  fan: ['fanpalm', 1.1, 1, { cap: 7000 }],
  alocasia: ['alocasia', 0.8, 1, { cap: 6000 }],
  philo: ['philodendron', 0.8, 1, { cap: 7000 }],
  lyrata: ['lyrata', 1.4, 1, { cap: 8000 }],
  brom: ['bromeliad', 0.55, 1, { cap: 4000 }],
};

function cascade(m, r0, fall, reach) {
  const d = m.d,
    N = 48,
    S = 1.2,
    step = S / N;
  const E = 16,
    tab = [];
  for (let j = 0; j <= E; j++) {
    const e0 = -0.1 + (j / E) * 1.7,
      w = 1 - 0.7 * Math.min(1, Math.max(0, (e0 - 0.55) / 0.8)),
      P = new Float32Array((N + 1) * 3);
    let r = 0,
      y = 0;
    for (let i = 0; i <= N; i++) {
      const s = i * step,
        t = Math.min(1, Math.max(0, (s - r0 * 0.4) / 0.5)),
        a = Math.max(-1.45, e0 - fall * w * t * (2 - t) - 0.3 * Math.min(1, s / 0.3));
      P[i * 3] = r;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = a - e0;
      r += Math.cos(a) * step;
      y += Math.sin(a) * step;
    }
    tab.push(P);
  }
  for (let i = 0; i < m.n; i++) {
    const q = i * 20,
      x = d[q],
      y = d[q + 1],
      z = d[q + 2],
      r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const s = Math.min(S - 1e-3, Math.hypot(r, y) * reach),
      e = Math.atan2(y, r),
      fj = Math.min(E - 1e-3, Math.max(0, ((e + 0.1) / 1.7) * E)),
      j = fj | 0,
      u = fj - j;
    const fi = s / step,
      k = fi | 0,
      v = fi - k,
      A = tab[j],
      B = tab[j + 1];
    const g = (c) =>
      (A[k * 3 + c] * (1 - v) + A[k * 3 + 3 + c] * v) * (1 - u) + (B[k * 3 + c] * (1 - v) + B[k * 3 + 3 + c] * v) * u;
    let R = g(0);
    const Y = g(1),
      da = g(2);
    if (Y < 0.05) {
      const need = r0 * 1.12 * Math.sqrt(Math.max(0, 1 - Math.min(1, -Y / 0.3) ** 2 * 0.6));
      if (R < need) R += (need - R) * Math.min(1, (0.05 - Y) / 0.1);
    }
    const cx = x / r,
      cz = z / r;
    d[q] = cx * R;
    d[q + 1] = Y;
    d[q + 2] = cz * R;
    const nr = d[q + 3] * cx + d[q + 5] * cz,
      ny = d[q + 4],
      c = Math.cos(da),
      sn = Math.sin(da),
      dr = nr * c - ny * sn - nr;
    d[q + 3] += cx * dr;
    d[q + 5] += cz * dr;
    d[q + 4] = nr * sn + ny * c;
    if (d[q + 16] < 2) {
      d[q + 8] *= 0.92;
      d[q + 9] *= 1.12;
      d[q + 10] *= 0.8;
    }
  }
}

export class Green {
  constructor(N, rng) {
    this.N = N;
    this.r = rng;
    this.cache = new Map();
    this.leaf = new Mesh(16384);
    this.K = new Sprays('hrDress');
    const K = this.K;
    this.P = {
      stem: K.palette({ col: [0.06, 0.08, 0.03], trans: 0, gloss: 0.2 }),
      trail: K.palette({ col: [0.045, 0.09, 0.028], shape: 'heart', gloss: 0.4, trans: 0.6 }),
      ivy: K.palette({ col: [0.035, 0.075, 0.025], shape: 'lobed', gloss: 0.5, trans: 0.5 }),
      small: K.palette({ col: [0.06, 0.11, 0.03], shape: 'round', gloss: 0.3, trans: 0.7 }),
      seed: K.palette({ col: [0.065, 0.12, 0.03], shape: 'ovate', gloss: 0.25, trans: 0.8 }),
      cut: K.palette({
        col: [0.07, 0.1, 0.03],
        shape: 'ovate',
        gloss: 0.3,
        trans: 0.5,
        cup: 0.35,
        young: [0.14, 0.12, 0.04],
      }),
      dry: K.palette({
        col: [0.14, 0.1, 0.05],
        shape: 'lance',
        gloss: 0.15,
        trans: 0.2,
        cup: 0.5,
        young: [0.1, 0.1, 0.04],
      }),
    };
  }
  grow(name, v) {
    const key = name + v;
    if (this.cache.has(key)) return this.cache.get(key);
    const [sp, h, , o = {}] = CROPS[name];
    let seed = 2000 + v * 131;
    for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) % 100000;
    let M = this.N.grow(sp, h, seed, {
      q: o.q ?? 0.55,
      cap: o.cap,
      S: o.S,
      fold: true,
      drop: o.drop,
      rim: o.rim ?? 0.1,
    });
    if (!M || !M.leaf) M = this.N.grow('fern', 0.4, seed, { fold: true });
    if (o.droop) cascade(M.leaf, ...o.droop);
    this.cache.set(key, M.leaf);
    return M.leaf;
  }
  plant(name, p, s = 1, yaw, tilt = 0) {
    const r = this.r,
      v = Math.floor(r() * CROPS[name][2]),
      m = this.grow(name, v),
      k = r.range(0.94, 1.06),
      ph = r();
    this.leaf.add(m, X.trs([p[0], p[1] - 0.015, p[2]], yaw ?? r() * TAU, s, tilt), (d, o) => {
      d[o + 8] *= k;
      d[o + 9] *= k;
      d[o + 10] *= k;
      d[o + 13] = (d[o + 13] + ph) % 1;
    });
  }
  trail(c, R, n, L, { pal = this.P.trail, arc = [0, TAU], size = 1, out = 0.08, floor = -9 } = {}) {
    const K = this.K,
      r = this.r;
    for (let i = 0; i < n; i++) {
      const a = arc[0] + ((i + r() * 0.8) / n) * (arc[1] - arc[0]),
        d = [Math.cos(a), 0, Math.sin(a)],
        l = Math.min(L * r.range(0.45, 1.15), c[1] - floor - 0.03),
        ph = r() * 6;
      const seg = Math.max(4, (l / 0.07) | 0),
        pts = [];
      for (let k = 0; k <= seg; k++) {
        const t = k / seg,
          o =
            R * 0.85 +
            (R * 0.15 + out) * Math.sin(Math.min(1, t * 3.5) * 1.57) -
            out * 0.4 * t +
            0.02 * Math.sin(t * 7 + ph),
          w = 0.05 * Math.sin(t * 5 + ph);
        pts.push([
          c[0] + d[0] * o - d[2] * w,
          c[1] + 0.04 * Math.sin(Math.min(1, t * 4) * 3.14) - l * t,
          c[2] + d[2] * o + d[0] * w,
        ]);
      }
      K.spray(pts[0], pts[seg], { flex: 0.35, flutter: 0.25 });
      K.stem(pts, 0.004, 0.002, this.P.stem);
      const nl = seg * 4;
      for (let k = 0; k < nl; k++) {
        const t = k / nl,
          f = t * seg,
          j = Math.min(seg - 1, f | 0),
          q0 = mix3(pts[j], pts[j + 1], f - j),
          sd = k % 2 ? 1 : -1,
          wd = 0.05 * (1 - t * 0.7);
        const q = [q0[0] + (r() - 0.5) * wd * 2, q0[1], q0[2] + (r() - 0.5) * wd * 2];
        const dir = jit(r, [d[0] * 0.6 - d[2] * sd, -0.5, d[2] * 0.6 + d[0] * sd], 1.0),
          sz = (0.06 - 0.03 * t) * r.range(0.7, 1.3) * size;
        K.leaf(q, dir, jit(r, [d[0], 0.5, d[2]], 0.6), sz, sz * 0.9, pal, { tone: 0.4 + t * 0.4 });
      }
    }
  }
  cushion(c, R, n = 120, pal = this.P.small, h = 0.08) {
    const K = this.K,
      r = this.r;
    for (let i = 0; i < n; i++) {
      if (i % 60 === 0) K.spray(c, add(c, [R * 0.5, h, 0]), { flex: 0.05, flutter: 0.1 });
      const a = r() * TAU,
        t = Math.sqrt(r()),
        d = [Math.cos(a), 0, Math.sin(a)],
        q = [c[0] + d[0] * R * t, c[1] + h * (1 - t * t * 0.8) * r.range(0.5, 1.1), c[2] + d[2] * R * t];
      const s = r.range(0.03, 0.05);
      K.leaf(q, jit(r, [d[0], 0.3, d[2]], 0.8), jit(r, [d[0] * t, 1, d[2] * t], 0.5), s, s, pal, {
        tone: r.range(0.3, 0.8),
      });
    }
  }
  skirt(c, R, H, n = 160, pal = this.P.small) {
    const K = this.K,
      r = this.r;
    for (let i = 0; i < n; i++) {
      if (i % 40 === 0) K.spray([c[0], c[1] - H, c[2]], c, { flex: 0.05, flutter: 0.15 });
      const a = r() * TAU,
        t = 1 - Math.pow(r(), 1.6) * 0.85,
        rr = R * Math.sqrt(Math.max(0.05, 1 - (1 - t) ** 2 * 0.95)) + 0.015,
        d = [Math.cos(a), 0, Math.sin(a)];
      const q = [c[0] + d[0] * rr, c[1] - H * (1 - t), c[2] + d[2] * rr],
        s = r.range(0.045, 0.075);
      K.leaf(q, jit(r, [d[0] * 0.7, -0.7, d[2] * 0.7], 0.9), jit(r, [d[0], 0.2, d[2]], 0.6), s, s * 0.85, pal, {
        tone: r.range(0.35, 0.85),
      });
    }
  }
  seedlings(F, w, d, y, { step = 0.045, s = 1, gap = 0.1 } = {}) {
    const K = this.K,
      r = this.r;
    K.spray(X.apply(F, [-w, y, -d]), X.apply(F, [w, y + 0.06, d]), { flex: 0, flutter: 0.1 });
    const four = s > 1.2;
    for (let x = -w + step / 2; x < w; x += step) {
      K.spray(X.apply(F, [x, y, -d]), X.apply(F, [x, y + 0.06, d]), { flex: 0, flutter: 0.1 });
      for (let z = -d + step / 2; z < d; z += step) {
        if (r() < gap) continue;
        const b = X.apply(F, [x + (r() - 0.5) * 0.012, y, z + (r() - 0.5) * 0.012]),
          h = r.range(0.03, 0.065) * s,
          t = add(b, [(r() - 0.5) * 0.01, h, (r() - 0.5) * 0.01]),
          a = r() * 3;
        K.twig(b, t, 0.002, 0.0015, this.P.stem);
        for (let k = 0; k < (four ? 4 : 2); k++) {
          const q = a + k * (four ? 1.57 : 3.14);
          K.leaf(t, [Math.cos(q), 0.35, Math.sin(q)], [0, 1, 0], 0.035 * s, 0.026 * s, this.P.seed, {
            tone: r.range(0.6, 0.95),
          });
        }
      }
    }
  }
  cuttings(F, A, B, y, n = 16, L = 0.4) {
    const K = this.K,
      r = this.r;
    for (let i = 0; i < n; i++) {
      const a = (r() < 0.5 ? 0 : Math.PI) + r.range(-0.5, 0.5),
        l = L * r.range(0.7, 1.2),
        z0 = r.range(-B, B) * 0.7,
        x0 = -Math.cos(a) * A * r.range(0.3, 0.9),
        y0 = y + r() * 0.06,
        dry = r() < 0.4;
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        pts.push(
          X.apply(F, [x0 + Math.cos(a) * l * t, y0 + 0.08 * Math.sin(t * 2.6) + 0.02 * t, z0 + Math.sin(a) * l * t]),
        );
      }
      K.spray(pts[0], pts[6], { flex: 0.03, flutter: 0.05 });
      K.stem(pts, 0.004, 0.002, this.P.stem);
      for (let k = 1; k < 12; k++) {
        const t = k / 12,
          f = t * 6,
          j = f | 0,
          q = mix3(pts[j], pts[j + 1], f - j),
          d = norm(sub(pts[j + 1], pts[j])),
          sd = norm(cross(d, [0, 1, 0]));
        for (const s of [-1, 1]) {
          const sz = 0.07 * (1 - t * 0.6) * r.range(0.8, 1.2);
          K.leaf(
            q,
            jit(r, add(scale(sd, s), scale(d, 0.5)), 0.4),
            jit(r, [0, 1, 0], 0.6),
            sz,
            sz * 0.35,
            dry ? this.P.dry : this.P.cut,
            { tone: r(), curl: 0.3 },
          );
        }
      }
    }
  }
}
