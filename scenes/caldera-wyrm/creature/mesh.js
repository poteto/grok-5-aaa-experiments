import { BONES, BI, WING } from './rig.js';
import { add, sub, mul, mad, norm, len, dist, dot, cross, mix3, lerp, clamp, ss, noise1, TAU, reject } from './m.js';

export function catmull(pts, n) {
  const out = [],
    m = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * m,
      k = Math.min(m - 1, Math.floor(x)),
      u = x - k;
    const a = pts[Math.max(0, k - 1)],
      b = pts[k],
      c = pts[k + 1],
      d = pts[Math.min(m, k + 2)];
    out.push(
      [0, 1, 2].map(
        (j) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * u +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
      ),
    );
  }
  return out;
}

export class Builder {
  constructor() {
    this.p = [];
    this.n = [];
    this.f = [];
    this.b = [];
    this.w = [];
    this.a0 = [];
    this.a1 = [];
    this.a2 = [];
    this.s = [];
    this.i = [];
    this.c = 0;
  }
  v(p, n, f, bw, a0, a1 = [0, 0, 0, 0], a2 = [0, 0, 0, -1], s = [0, 0]) {
    this.p.push(...p);
    this.n.push(...n);
    this.f.push(...f);
    let tot = 0;
    for (const [, w] of bw) tot += w;
    for (let k = 0; k < 4; k++) {
      this.b.push(bw[k] ? bw[k][0] : 0);
      this.w.push(bw[k] ? bw[k][1] / tot : 0);
    }
    this.a0.push(...a0);
    this.a1.push(...a1);
    this.a2.push(...a2);
    this.s.push(...s);
    return this.c++;
  }
  tube(pts, { seg = 10, up = [0, 1, 0], rad, bones, attr, circ = 0 }) {
    const N = pts.length,
      base = this.c;
    let acc = 0;
    let side = null;
    const rings = [];
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1),
        d = norm(sub(pts[Math.min(N - 1, i + 1)], pts[Math.max(0, i - 1)]));
      if (i) acc += dist(pts[i], pts[i - 1]);
      let s = side ? reject(side, d) : cross(up, d);
      if (len(s) < 1e-4) s = cross([1, 0, 0], d);
      s = norm(s);
      side = s;
      const v = cross(d, s);
      rings.push({ u, d, s, v, acc });
    }
    for (let i = 0; i < N; i++) {
      const R = rings[i],
        i0 = Math.max(0, i - 1),
        i1 = Math.min(N - 1, i + 1);
      const r = rad(R.u),
        r0 = rad(rings[i0].u),
        r1 = rad(rings[i1].u);
      const slope = (r1[0] + r1[1] - (r0[0] + r0[1])) / 2 / Math.max(1e-4, rings[i1].acc - rings[i0].acc);
      const bw = bones(R.u, pts[i]);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU - Math.PI / 2,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const bump = r[2] ? r[2](a) : 1;
        const off = add(mul(R.s, ca * r[0] * bump), mul(R.v, sa * r[1] * bump));
        const nn = norm(mad(norm(add(mul(R.s, ca / r[0]), mul(R.v, sa / r[1]))), R.d, -slope));
        const at = attr(R.u, sa, R.acc, (k / seg) * (circ || Math.PI * (r[0] + r[1])), ca);
        at[2] = [R.d[0], R.d[1], R.d[2], -1];
        this.v(add(pts[i], off), nn, R.d, bw, at[0], at[1], at[2], at[3]);
      }
    }
    const W = seg + 1;
    for (let i = 0; i < N - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * W + k,
          b = a + 1,
          c = a + W,
          d = c + 1;
        this.i.push(a, b, c, b, d, c);
      }
    if (rad(0.5)[2]) {
      const P = (i, k) => {
        const q = (base + i * W + ((k + seg) % seg)) * 3;
        return [this.p[q], this.p[q + 1], this.p[q + 2]];
      };
      for (let i = 0; i < N; i++)
        for (let k = 0; k <= seg; k++) {
          const n = norm(
            cross(sub(P(i, k + 1), P(i, k - 1)), sub(P(Math.min(N - 1, i + 1), k), P(Math.max(0, i - 1), k))),
          );
          this.n.splice((base + i * W + k) * 3, 3, ...n);
        }
    }
  }
  ellipsoid(c, r, bw, attr, seg = 12, rows = 8) {
    const base = this.c;
    for (let i = 0; i <= rows; i++)
      for (let k = 0; k <= seg; k++) {
        const th = (i / rows) * Math.PI,
          ph = (k / seg) * TAU;
        const q = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        const at = attr(q);
        this.v(
          add(
            c,
            q.map((x, j) => x * r[j]),
          ),
          norm(q.map((x, j) => x / r[j])),
          [0, 0, 1],
          bw,
          at[0],
          at[1],
          [0, 0, 1, -1],
          at[3],
        );
      }
    const W = seg + 1;
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * W + k,
          b = a + 1,
          cc = a + W,
          d = cc + 1;
        this.i.push(a, b, cc, b, d, cc);
      }
  }
  build() {
    return {
      count: this.c,
      pos: new Float32Array(this.p),
      nrm: new Float32Array(this.n),
      flow: new Float32Array(this.f),
      bones: new Uint8Array(this.b),
      weights: new Float32Array(this.w),
      attr0: new Float32Array(this.a0),
      attr1: new Float32Array(this.a1),
      attr2: new Float32Array(this.a2),
      soft: new Float32Array(this.s),
      index: new Uint32Array(this.i),
      textures: [],
    };
  }
}

function chainW(ids, x, blend = 0.18) {
  const n = ids.length;
  x = clamp(x, 0, n - 1e-4);
  const k = Math.floor(x),
    f = x - k;
  if (f < blend && k > 0) {
    const w = 0.5 + 0.5 * (f / blend);
    return [
      [ids[k], w],
      [ids[k - 1], 1 - w],
    ];
  }
  if (f > 1 - blend && k < n - 1) {
    const w = 0.5 + 0.5 * ((1 - f) / blend);
    return [
      [ids[k], w],
      [ids[k + 1], 1 - w],
    ];
  }
  return [[ids[k], 1]];
}
const spar = (u, up, al, ar, ker = 0, wear = 0, pad = 0) => [
  [u, up, al, ar],
  [ker, wear, pad, 0],
  [0, 0, 0, -1],
  [0, 0],
];

export function buildSpars(skip = []) {
  const B = new Builder();
  const { S, E, W, F } = WING;
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ]) {
    const m = (p) => [p[0] * k, p[1], p[2]];
    const id = (n) => BI[n + s];
    const seed = k > 0 ? 3 : 8;
    const dh = norm(sub(E, S)),
      dfa = norm(sub(W, E)),
      bis = norm(add(dh, dfa));
    const fa = [
      mad(E, dh, -0.7),
      mad(E, dh, -0.25),
      mad(E, dfa, 0.3),
      add(mix3(E, W, 0.35), [0.04, 0.02, 0.1]),
      mix3(E, W, 0.7),
      mad(W, dfa, 0.12),
    ].map(m);
    const lobe = (t, c, w) => {
      const d = Math.atan2(Math.sin(t - c), Math.cos(t - c));
      return Math.exp(-(d * d) / (w * w));
    };
    const G = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
    const front = k > 0 ? 0 : Math.PI,
      rear = front + Math.PI;
    const armOn = !skip.includes('arm');
    if (armOn)
      B.tube(catmull(fa, 72), {
        seg: 28,
        circ: 2.2,
        rad: (u) => {
          const x = clamp((u - 0.3) / 0.7);
          const r = lerp(0.46, 0.29, ss(0.15, 0.85, x)) + 0.06 * ss(0.86, 1, x);
          const e = lerp(0.7, 1, ss(0, 0.2, u));
          const fold = (G(x, 0.06, 0.07) + G(x, 0.9, 0.06)) * Math.sin(x * 95 + 2 * noise1(x * 20, seed));
          return [
            r * 1.12 * e,
            r * e,
            (t) =>
              1 +
              0.42 * G(x, 0.22, 0.2) * lobe(t, rear - 1.0 * k, 0.8) +
              0.34 * G(x, 0.15, 0.17) * lobe(t, front + 0.8 * k, 0.7) +
              0.16 * G(x, 0.3, 0.2) * lobe(t, -1.57 + 0.4, 0.5) +
              0.12 *
                ss(0.4, 0.75, x) *
                (lobe(t, front + 0.9 * k, 0.22) + lobe(t, rear - 1.1 * k, 0.22) + lobe(t, -1.9, 0.25)) -
              0.12 * G(x, 0.55, 0.25) * lobe(t, 1.7, 0.3) +
              0.14 * G(x, 0.94, 0.06) * (lobe(t, 0, 0.6) + lobe(t, Math.PI, 0.6)) +
              0.05 * fold +
              0.03 * noise1(x * 9 + t * 1.5, seed),
          ];
        },
        bones: (u) => {
          const w = ss(0.08, 0.4, u);
          return [
            [id('forearm'), w + 1e-3],
            [id('humerus'), 1 - w],
          ];
        },
        attr: (u, up, al, ar) => spar(0.2 + 0.15 * u, up * 0.6 + 0.35, al + 3, ar, 0, ss(0.85, 1, u) * 0.3),
      });
    const ou = norm(sub(dh, dfa));
    if (armOn)
      B.ellipsoid(
        m(mad(mad(E, ou, 0.2), bis, 0.02)),
        [0.27, 0.27, 0.27],
        [
          [id('humerus'), 0.4],
          [id('forearm'), 0.6],
        ],
        (q) => spar(0.2, 0.4, 3 + q[2] * 0.3, q[0] * 0.3, 0, 0.35),
        14,
        10,
      );
    const wb = [[id('forearm'), 1]];
    const fd = norm(sub(m(W), m(E))),
      fv = cross(fd, norm(cross([0, 1, 0], fd)));
    if (armOn)
      B.tube(catmull([mad(m(W), fd, -0.55), mad(m(W), fd, 0.0), mad(m(W), fd, 0.28)], 18), {
        seg: 20,
        up: fv,
        circ: 2.2,
        rad: (u) => {
          const e = Math.sqrt(Math.max(0.02, 1 - (u * 2 - 1) ** 2)) * lerp(1.1, 0.9, u);
          return [
            0.3 * e,
            0.24 * e,
            (t) => 1 + 0.14 * (lobe(t, 0.3, 0.5) + lobe(t, 2.8, 0.5)) - 0.06 * lobe(t, 1.57, 0.3),
          ];
        },
        bones: () => wb,
        attr: (u, up, al, ar) => spar(0.4, up * 0.8 + 0.2, al + 7, ar, 0, 0.2),
      });
    if (!skip.includes('fingers'))
      F.forEach((f, i) => {
        const pts = [W, ...f];
        const ids = ['a', 'b', 'c'].map((c) => id(`f${i + 1}${c}`));
        const r0 = BONES[ids[0]].r[0] * [1.15, 0.9, 0.86, 0.84][i];
        const sm = catmull(pts.map(m), 72);
        B.tube(sm, {
          seg: 12,
          circ: 0.8,
          rad: (u) => {
            const x = u * 3,
              j = Math.abs(x - Math.round(x)),
              kn = Math.round(x) % 3 ? 0.42 * G(j, 0.025, 0.035) + 0.12 * G(j, 0, 0.12) - 0.12 * G(j, 0, 0.012) : 0;
            const r =
              (r0 * Math.pow(1 - u, 1.0) + 0.02) *
              (1 + kn * 1.0 + 0.3 * (1 - ss(0, 0.12, u)) - 0.1 * Math.sin(Math.PI * (x % 1)) ** 0.8) *
              (1 + 0.05 * noise1(u * 14, seed + i));
            const mus = (i === 0 ? 0.7 : 0.35) * G(u, 0.14, 0.13);
            return [
              r * (i === 0 ? 1.2 : 0.85),
              r * (i === 0 ? 0.9 : 1.15),
              (a) =>
                1 + kn * 0.5 * Math.abs(Math.cos(a)) + mus * lobe(a, i ? 1.57 : front, 0.7) + 0.06 * lobe(a, 1.6, 0.3),
            ];
          },
          bones: (u) => chainW(ids, u * 3, 0.3),
          attr: (u, up, al, ar) => spar(0.4 + 0.6 * u, up * 0.6 + 0.4, al + 7.5, ar + i * 1.3, ss(0.88, 1, u) * 0.6),
        });
      });
    if (!skip.includes('fingers')) {
      const ids = F.map((_, i) => id(`f${i + 1}a`)),
        ax = [W, ...[0.08, 0.16, 0.24].map((u) => mix3(mix3(W, F[1][0], u), mix3(W, F[2][0], u), 0.5))];
      B.tube(catmull(ax.map(m), 14), {
        seg: 16,
        circ: 1.6,
        rad: (u) => {
          const e = Math.sqrt(Math.max(0.03, Math.min(1, (u + 0.05) / 0.3, (1 - u) / 0.7)));
          return [
            lerp(0.3, 0.5, u) * e,
            lerp(0.22, 0.12, u) * e,
            (t) => 1 + 0.1 * Math.cos(8 * t) * Math.abs(Math.sin(t)),
          ];
        },
        bones: (u) => [
          [ids[1], 0.5],
          [ids[2], 0.5],
        ],
        attr: (u, up, al, ar) => spar(0.42, up * 0.6 + 0.4, al + 7.2, ar, 0, 0.1),
      });
    }
    const ca = BONES[id('claw')].head,
      cb = BONES[id('claw')].tail,
      cd = norm(sub(cb, ca)),
      cs = norm(cross([0, 1, 0], cd));
    const hb = [[id('claw'), 1]],
      GY = -0.42,
      H = (f, r, y) => mad(mad(mad(ca, cd, f), cs, r), [0, 1, 0], y);
    if (armOn) {
      B.tube(
        catmull(
          [
            H(-0.5, 0, 0.12),
            H(-0.3, 0, 0.02),
            H(-0.08, 0, GY + 0.3),
            H(0.2, 0, GY + 0.24),
            H(0.45, 0, GY + 0.21),
            H(0.64, 0, GY + 0.17),
          ],
          26,
        ),
        {
          seg: 24,
          circ: 2.0,
          rad: (u) => {
            const e = Math.sqrt(Math.max(0.02, Math.min(1, u / 0.22, (1 - u) / 0.25)));
            return [
              lerp(0.3, 0.44, ss(0.25, 0.75, u)) * e,
              lerp(0.3, 0.23, ss(0.25, 0.8, u)) * e,
              (t) =>
                1 +
                0.13 * Math.cos(7.5 * (t - 1.57)) * ss(0.5, 0.85, u) * (Math.sin(t) > 0 ? 1 : 0.2) +
                0.08 * lobe(t, -1.57, 0.8) * G(u, 0.4, 0.15),
            ];
          },
          bones: () => hb,
          attr: (u, up, al, ar) =>
            spar(0.41, up * 0.6 + 0.3, al + 7.4, ar + 2, 0, 0.2 + 0.3 * ss(0, -0.8, up), ss(-0.5, -0.95, up)),
        },
      );
      [
        [0.05, 1.15, 0.15],
        [1.0, 1.0, 0.14],
        [-0.95, 0.95, 0.135],
      ].forEach(([o, L, r], j) => {
        const a = H(0.42, o * 0.32, GY + 0.16),
          dir = norm(mad(cd, cs, o * 0.8));
        const P = (x, y) => mad(mad(a, dir, x * L), [0, 1, 0], y);
        B.tube(catmull([P(-0.3, 0.03), P(0.05, 0.02), P(0.3, 0.07), P(0.5, 0.05), P(0.66, 0.04)], 20), {
          seg: 14,
          circ: 0.8,
          rad: (u) => {
            const q =
              r * (1.35 - 0.4 * u) * (1 + 0.2 * G(u, 0.55, 0.1) + 0.1 * G(u, 0.85, 0.08) - 0.12 * G(u, 0.7, 0.07));
            return [q, q * 1.0, (t) => 1 + 0.12 * lobe(t, 1.57, 0.5)];
          },
          bones: () => hb,
          attr: (u, up, al, ar) => spar(0.43, up * 0.6 + 0.3, al + 8 + j * 2, ar, 0, 0.25),
        });
        const e = k > 0 && j === 1 ? 0.78 : 1;
        const cq = catmull([P(0.6, 0.05), P(0.82, 0.08), P(1.0, 0.0), P(1.1, -0.17)], 16).slice(0, Math.round(17 * e));
        B.tube(cq, {
          seg: 10,
          rad: (u) => {
            const q = Math.max(r * 0.95 * (1.0 - u * e) ** 0.8, 0.008);
            return [q * 0.62, q * 1.15];
          },
          bones: () => hb,
          attr: (u, up, al, ar) => spar(0.1 + 0.5 * u, up, al + 9, ar + j, 1, 0.2 + 0.4 * u),
        });
      });
    }
  }
  const M = B.build();
  for (let i = 0; i < M.count; i++)
    if (M.attr1[i * 4] < 0.9 && (M.bones[i * 4] === BI.clawL || M.bones[i * 4] === BI.clawR))
      M.attr2.fill(0, i * 4, i * 4 + 3);
  M.claws = (i) => M.attr1[i * 4] > 0.9;
  return M;
}
