import {
  Kit,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  dist,
  mix,
  clamp,
  smooth,
  TAU,
  X,
  Y,
  Z,
  rrect,
  fillet,
  offset2,
  xf2,
  spline,
  perp,
  noise,
} from './kit.js';
export {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  dist,
  mix,
  clamp,
  smooth,
  TAU,
  X,
  Y,
  Z,
  rrect,
  fillet,
  offset2,
  xf2,
  spline,
  perp,
  noise,
};

const MET = ['aluS', 'alu', 'anod', 'steel', 'frameL', 'satin', 'gun', 'frameD'],
  CL = ['clothS', 'clothG', 'cloth2', 'flap', 'cloth3', 'cloth'];
const DK = ['gun', 'frameD', 'anod', 'black', 'void', ...MET],
  LT = ['alu', 'aluS', 'steel', 'satin', 'frameL', ...MET];
const FIN = {
  alu: [5, LT],
  steel: [5, ['steel', ...LT]],
  spoke: [5, ['satin', ...LT]],
  mid: [0, ['anod', 'frameD', 'aluS', ...MET]],
  dark: [2, DK],
  knurl: [5, ['knurl', ...LT]],
  knurlD: [2, ['knurl', ...DK]],
  shell: [7, ['shellG', 'grey', ...LT]],
  grey: [10, ['grey', 'anod', ...MET]],
  black: [6, ['black', 'void', ...DK]],
  hole: [6, ['void', 'black', ...DK]],
  yellow: [3, ['black', ...DK]],
  red: [4, ['black', ...DK]],
  web: [1, ['webT', 'clothG', ...CL]],
  webD: [12, ['webT', 'clothG', ...CL]],
  cloth: [13, CL],
  cover: [8, ['cover', 'cloth3', 'cloth', ...CL]],
  cover2: [8, ['cloth2', 'cloth', 'cover', ...CL]],
};
export class Hw extends Kit {
  constructor(have, q = 1) {
    super('x13pack', 0, 7);
    this.have = have;
    this.q = q;
    this.A = [];
    this.T = [];
    this.map = {};
    this.mount = null;
    this.aoK = 1;
    for (const n in FIN) {
      const f = FIN[n][1].find((c) => have.has(c));
      if (f) this.map[n] = f;
    }
    this.any = [...have][0];
  }
  m(name) {
    const F = this.map && FIN[name];
    if (!F) {
      this.tint = -1;
      return super.m(name);
    }
    this.tint = F[0];
    return super.m(this.map[name] || this.any);
  }
  /*                                                                    */
  flush() {
    const b = this.b,
      n = b.E.length;
    for (let v = this.A.length; v < n; v++) {
      let a = this.aoK;
      const M = this.mount;
      if (M) {
        const h =
          (b.P[v * 3] - M.o[0]) * M.n[0] + (b.P[v * 3 + 1] - M.o[1]) * M.n[1] + (b.P[v * 3 + 2] - M.o[2]) * M.n[2];
        a *= M.lo + (1 - M.lo) * smooth(0, M.r, h);
      }
      this.A.push(this.C?.[v] != null ? a * this.C[v] : a);
      this.T.push(this.tint);
    }
  }
  use(m) {
    this.flush();
    this.m(m);
    return this.b;
  }
  n(a, min = 6) {
    return Math.max(min, Math.round(a * this.q * 0.75));
  }
  /*                                                        */
  on3(p, n, up, fn, r = 0.012, lo = 0.55) {
    this.flush();
    const keep = this.mount;
    this.face(
      p,
      n,
      () => {
        const o = this.b.W([0, 0, 0]),
          t = this.b.W([0, 0, r]);
        this.mount = { o, n: norm(sub(t, o)), r: dist(o, t), lo };
        fn();
        this.flush();
      },
      up,
    );
    this.mount = keep;
    return this;
  }
  shade(k, fn) {
    this.flush();
    const o = this.aoK;
    this.aoK = o * k;
    fn();
    this.flush();
    this.aoK = o;
    return this;
  }
  spin(deg, fn, ax = Z) {
    return this.rot(ax, deg, fn);
  }
  scl(s, fn) {
    this.b.with(() => {
      this.b.scale(s, s, s);
      fn();
    });
    return this;
  }
  box(m, c, s, r = 0.0015) {
    this.use(m).box(c, s, Math.min(r, Math.min(...s) * 0.45), { nb: r > 0.003 ? 2 : 1 });
    return this;
  }
  /*                      */
  rev(m, P, n = 32, o = {}) {
    const b = this.use(m);
    b.with(() => {
      b.turn(X, Math.PI / 2);
      b.lathe(P, { n: this.n(n, 8), crease: o.crease ?? 0.6, ...(o.round ? { round: o.round, rn: 2 } : {}), ...o });
    });
    return this;
  }
  cyl(m, r, z0, z1, n = 24, bev) {
    const e = Math.min(bev ?? Math.min(r * 0.15, 0.0015), (z1 - z0) * 0.4, r * 0.4);
    return this.rev(
      m,
      [
        [0, z0],
        [r, z0],
        [r, z1 - e],
        [r - e, z1],
        [0, z1],
      ],
      n,
      { crease: 0.9 },
    );
  }
  ring(m, ri, ro, z0, z1, n = 32, bev = 0.001) {
    const e = Math.min(bev, (ro - ri) * 0.4, (z1 - z0) * 0.4);
    return this.rev(
      m,
      [
        [ri, z0],
        [ro, z0],
        [ro, z1 - e],
        [ro - e, z1],
        [ri + e, z1],
        [ri, z1 - e],
        [ri, z0],
      ],
      n,
      { crease: 0.9 },
    );
  }
  disc(m, r, z, n = 24) {
    return this.rev(
      m,
      [
        [r, z],
        [0, z],
      ],
      n,
    );
  }
  rod(m, a, c, r, n = 12, r1 = r) {
    const L = dist(a, c),
      e = Math.min(r, r1) * 0.35;
    this.use(m).along(a, c, () =>
      this.b.lathe(
        [
          [0, 0],
          [r - e, 0],
          [r, e],
          [r1, L - e],
          [r1 - e, L],
          [0, L],
        ],
        { n: this.n(n, 6), crease: 0.9 },
      ),
    );
    return this;
  }
  tube(m, P, r, n = 10, o = {}) {
    this.use(m).tube(P, r, { n: this.n(n, 6), smooth: o.smooth ?? 3, ...o });
    return this;
  }
  pipe(m, P, r, bend = r * 2.5, n = 10) {
    this.use(m).tube(fillet(P, bend, 3), r, { n: this.n(n, 6), smooth: false });
    return this;
  }
  sweep(m, P, prof, up = Z, o = {}) {
    this.use(m).sweep(P, prof, { up, crease: 0.7, ...o });
    return this;
  }
  ext(m, O, z0, z1, bev = 0.0012, o = {}) {
    this.use(m).extrude(O, z0, z1, { b: Math.min(bev, (z1 - z0) * 0.4), round: true, nb: bev > 0.002 ? 2 : 1, ...o });
    return this;
  }
  plate(m, c, w, h, z0, z1, r = 0.004, bev) {
    return this.ext(m, xf2(rrect(w, h, r, 2), 1, 1, c[0], c[1]), z0, z1, bev ?? Math.min(0.0015, (z1 - z0) * 0.3));
  }
  /*                                      */
  wallX(m, O, x0, x1, bev = 0.001) {
    return this.basis([0, 0, 0], Y, Z, X, () => this.ext(m, O, x0, x1, bev));
  }
  /*                                      */
  wallY(m, O, y0, y1, bev = 0.001) {
    return this.basis([0, 0, 0], X, Z, [0, -1, 0], () => this.ext(m, O, -y1, -y0, bev));
  }
  /*                                     */
  hoop(m, O, I, z0, z1, bev = 0.001) {
    const b = this.use(m);
    b._part();
    const L = (P, z) => P.map(([x, y]) => [x, y, z]);
    b._closedLoop(
      [L(O, z0), L(O, z1 - bev), L(offset2(O, -bev), z1), L(offset2(I, bev), z1), L(I, z1 - bev), L(I, z0)],
      { crease: 0.9 },
    );
    return this;
  }
  frameR(m, c, w, h, t, z0, z1, r = 0.005) {
    const f = (P) => xf2(P, 1, 1, c[0], c[1]);
    return this.hoop(
      m,
      f(rrect(w, h, r, 2)),
      f(rrect(w - 2 * t, h - 2 * t, Math.max(r - t, 0.001), 2)),
      z0,
      z1,
      Math.min(t * 0.3, 0.0012),
    );
  }
  grid(m, ni, nj, f, o = {}) {
    this.use(m);
    this.C ||= [];
    return this.mesh(m, ni, nj, f, o);
  }
  /*                                  */
  knurl(m, r, z0, z1, o = {}) {
    const N = o.n || Math.max(10, Math.round((TAU * r) / (o.pitch || 0.006))),
      per = 4,
      L = z1 - z0;
    const dep = o.dep ?? Math.min(((TAU * r) / N) * 0.3, r * 0.16),
      ch = Math.min(L * 0.18, o.ch ?? 0.0015);
    const rows = [
      [z0, 1, 0],
      [z0 + ch, 0, 1],
      [z1 - ch, 0, 1],
      [z1, 1, 0],
    ];
    this.grid(
      m,
      N * per,
      rows.length - 1,
      (i, j, s, ii) => {
        const a = (ii / (N * per)) * TAU,
          t = (i % per) / per,
          g = (i % per === 0 ? 1 : i % per === 2 ? 0 : 0.6) * rows[j][2] + t * 0;
        const rr = r - dep * g - rows[j][1] * (ch + dep * 0.5);
        s.p = [rr * Math.cos(a), rr * Math.sin(a), rows[j][0]];
        s.u = a * r;
        s.v = rows[j][0];
        s.c = 1 - 0.55 * g;
        s.e = 0.004;
      },
      { wrap: true, sign: 1, crease: 1.0 },
    );
    const rc = r - ch - dep * 0.5 + 0.0002;
    this.rev(
      m,
      [
        [rc, z1],
        [o.ri || 0, z1],
      ],
      Math.max(16, N),
    );
    if (o.ri)
      this.rev(
        m,
        [
          [o.ri, z1],
          [o.ri, z0],
        ],
        Math.max(16, N),
      );
    if (o.under)
      this.rev(
        m,
        [
          [o.ri || 0, z0],
          [rc, z0],
        ],
        Math.max(16, N),
      );
    return this;
  }
  hex(m, r, z0, z1) {
    return this.ext(
      m,
      Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * TAU) / 6), r * Math.sin((i * TAU) / 6)]),
      z0,
      z1,
      Math.min(r * 0.15, (z1 - z0) * 0.3),
      { round: false, nb: 1 },
    );
  }
  screw(x, y, z, r = 0.003, m = 'steel') {
    return this.at([x, y, z], () => {
      this.rev(
        m,
        [
          [r, -r * 0.3],
          [r, r * 0.5],
          [r * 0.8, r * 0.75],
          [r * 0.45, r * 0.75],
        ],
        10,
      );
      this.disc('hole', r * 0.5, r * 0.6, 8);
    });
  }
  /*                       */
  snap(x, y, z, r = 0.007) {
    return this.at([x, y, z], () => {
      this.rev(
        'steel',
        [
          [r * 1.25, -0.002],
          [r * 1.25, 0.001],
          [r, 0.0018],
          [r * 0.95, 0.0035],
          [r * 0.7, 0.005],
          [r * 0.35, 0.0055],
          [0, 0.0052],
        ],
        20,
        { crease: 0.8 },
      );
    });
  }
  /*                         */
  port(x, y, z, r, m = 'shell', h = 0.004) {
    return this.at([x, y, z], () => {
      this.rev(
        m,
        [
          [r * 1.6, -0.003],
          [r * 1.55, h * 0.4],
          [r * 1.35, h],
          [r * 1.08, h],
          [r, h * 0.7],
          [r, 0],
        ],
        20,
        { crease: 0.8 },
      );
      this.rev(
        'hole',
        [
          [r * 1.02, h * 0.75],
          [r * 0.7, 0.0008],
          [0, 0.0008],
        ],
        16,
      );
    });
  }
  /*                                                      */
  buckle(w, o = {}) {
    const m = o.m || 'dark',
      W = w + 0.012,
      H = o.h || w * 1.15,
      t = 0.005,
      z = o.z ?? 0.003,
      d = o.d || 0.006;
    this.frameR(m, [0, 0], W, H, t, z, z + d, 0.006);
    this.rod('steel', [-W / 2 + 0.002, 0, z + d * 0.55], [W / 2 - 0.002, 0, z + d * 0.55], 0.0032, 12);
    this.box(m, [0, -H * 0.2, z + d * 0.5], [W - 0.004, 0.004, d * 0.8], 0.001);
    const wm = o.web || 'web';
    this.sweep(
      wm,
      [
        [0, H * 0.9, z * 0.6],
        [0, H * 0.5, z + 0.001],
        [0, 0.006, z + d * 0.5],
        [0, 0.001, z + d + 0.001],
        [0, -0.006, z + d * 0.6],
        [0, -H * 0.3, z + 0.0015],
      ],
      rrect(w, 0.003, 0.0012, 1),
      Z,
      { smooth: 4 },
    );
    if (o.tail !== false)
      this.sweep(
        wm,
        [
          [0, -0.004, z + d],
          [0, -H * 0.55, z + d + 0.001],
          [0.002, -H * 1.1, z + 0.006],
          [0.004, -H * 1.6, z + 0.009],
        ],
        rrect(w, 0.003, 0.0012, 1),
        Z,
        { smooth: 4 },
      );
    return this;
  }
  /*                                                                */
  pull(L = 0.05, o = {}) {
    const w = o.w || 0.018,
      lift = o.lift ?? 0.01;
    this.ext(
      'dark',
      fillet(
        [
          [-0.008, -0.012],
          [0.008, -0.012],
          [0.011, 0.006],
          [0.006, 0.012],
          [-0.006, 0.012],
          [-0.011, 0.006],
        ],
        0.003,
        3,
        true,
      ),
      -0.003,
      0.007,
      0.0018,
    );
    this.box('steel', [0, 0, 0.008], [0.006, 0.014, 0.005], 0.0015);
    this.spin(o.ang || 0, () => {
      this.frameR('steel', [0, 0.014], [0.014][0], 0.024, 0.0035, 0.007, 0.0105, 0.004);
      const P = [
        [0, 0.022, 0.009],
        [0, 0.03, 0.008],
        [0, 0.022 + L * 0.5, 0.004 + lift * 0.3],
        [0.002, 0.022 + L * 0.85, 0.004 + lift * 0.8],
        [0.003, 0.022 + L, 0.004 + lift],
      ];
      this.sweep(o.web || 'web', P, rrect(w, 0.0035, 0.0014, 1), Z, { smooth: 5 });
      this.sweep(
        o.end || 'webD',
        [
          [0.002, 0.022 + L * 0.78, 0.004 + lift * 0.72],
          [0.003, 0.022 + L + 0.001, 0.004 + lift],
        ],
        rrect(w + 0.002, 0.007, 0.003, 2),
        Z,
      );
    });
    return this;
  }
  /*                                    */
  latch(w = 0.026, L = 0.06, o = {}) {
    const m = o.m || 'dark';
    this.plate(m, [0, 0], w * 1.3, L, -0.004, 0.003, 0.005);
    for (const s of [-1, 1])
      this.wallX(
        'mid',
        fillet(
          [
            [-L * 0.4, 0.002],
            [L * 0.1, 0.002],
            [L * 0.05, 0.012],
            [-L * 0.3, 0.014],
          ],
          0.003,
          2,
          true,
        ),
        s * w * 0.5 - 0.002,
        s * w * 0.5 + 0.002,
      );
    this.rod('steel', [-w * 0.62, -L * 0.22, 0.009], [w * 0.62, -L * 0.22, 0.009], 0.0035);
    this.wallX(
      o.lever || 'alu',
      fillet(
        [
          [-L * 0.3, 0.006],
          [L * 0.45, 0.008],
          [L * 0.62, 0.016],
          [L * 0.58, 0.021],
          [L * 0.4, 0.015],
          [-L * 0.3, 0.014],
        ],
        0.002,
        2,
        true,
      ),
      -w * 0.38,
      w * 0.38,
      0.0015,
    );
    this.pipe(
      'steel',
      [
        [-w * 0.4, -L * 0.1, 0.012],
        [-w * 0.4, -L * 0.75, 0.006],
        [w * 0.4, -L * 0.75, 0.006],
        [w * 0.4, -L * 0.1, 0.012],
      ],
      0.0022,
      0.005,
      8,
    );
    this.box(m, [0, -L * 0.78, 0.003], [w, 0.012, 0.012], 0.002);
    return this;
  }
  /*                                                                   */
  toggle(s = 1, lean = 1, o = {}) {
    return this.scl(s, () => {
      this.cyl('dark', 0.0085, -0.001, 0.0015, 20);
      this.hex('steel', 0.007, 0.0015, 0.0055);
      this.cyl('steel', 0.0045, 0.005, 0.01, 14);
      const tip = [0, 0.009 * lean, 0.03];
      this.use('steel').along([0, 0, 0.008], tip, (L) =>
        this.b.lathe(
          [
            [0.0026, 0],
            [0.0024, L * 0.45],
            [0.0042, L * 0.8],
            [0.0044, L * 0.92],
            [0.003, L],
            [0, L + 0.001],
          ],
          { n: this.n(14, 8), crease: 1 },
        ),
      );
      if (o.tip) this.rod(o.tip, mix([0, 0, 0.008], tip, 0.62), mix([0, 0, 0.008], tip, 1.04), 0.0048, 14, 0.0052);
      if (o.guard !== false)
        for (const e of [-1, 1])
          this.wallX(
            o.g || 'alu',
            fillet(
              [
                [-0.017, -0.002],
                [0.017, -0.002],
                [0.017, 0.012],
                [0.009, 0.026],
                [-0.009, 0.026],
                [-0.017, 0.012],
              ],
              0.004,
              3,
              true,
            ),
            e * 0.012 - 0.0018,
            e * 0.012 + 0.0018,
            0.001,
          );
    });
  }
  knob(r, h, o = {}) {
    this.hex('dark', r * 1.25, -0.001, h * 0.16);
    this.knurl(o.m || 'knurl', r, h * 0.16, h, { under: true, n: o.n });
    this.rev(
      o.cap || 'alu',
      [
        [r * 0.8, h - 0.001],
        [r * 0.8, h + 0.0015],
        [r * 0.7, h + 0.0028],
        [r * 0.5, h + 0.0028],
        [r * 0.45, h + 0.0015],
        [0, h + 0.0015],
      ],
      28,
    );
    this.spin(o.ang || 30, () =>
      this.box(o.mark || 'black', [0, r * 0.42, h + 0.0026], [r * 0.24, r * 0.8, 0.002], 0.0005),
    );
    return this;
  }
  /*                                                      */
  wicket(m, x, span, h, r = 0.0025) {
    return this.pipe(
      m,
      [
        [x, -span / 2, -0.003],
        [x, -span / 2, h],
        [x, span / 2, h],
        [x, span / 2, -0.003],
      ],
      r,
      Math.min(span, h) * 0.35,
      10,
    );
  }
  /* 
                                                                                                          
                                        
   */
  pad(m, at, w, h, t, o = {}) {
    const e = o.e || Math.min(t * 0.9, 0.008),
      step = ((o.step || 0.012) * 1.4) / this.q,
      rc = o.rc || 0.012;
    const axis = (L) => {
      const A = [0, e * 0.15, e * 0.45, e, e * 1.6, e * 2.2].filter((v) => v < L / 3);
      const a0 = A[A.length - 1],
        n = Math.max(1, Math.round((L - 2 * a0) / step));
      const out = [...A];
      for (let i = 1; i < n; i++) out.push(a0 + ((L - 2 * a0) * i) / n);
      return out.concat(A.map((v) => L - v).reverse());
    };
    const U = axis(w),
      V = axis(h);
    this.grid(
      m,
      U.length - 1,
      V.length - 1,
      (i, j, s) => {
        let a = U[i],
          b = V[j];
        const ca = clamp(a, rc, w - rc),
          cb = clamp(b, rc, h - rc),
          da = a - ca,
          db = b - cb;
        if (da && db) {
          const l = Math.hypot(da, db),
            k = Math.max(Math.abs(da), Math.abs(db)) / l;
          a = ca + da * k;
          b = cb + db * k;
        }
        const d = da && db ? rc - Math.hypot(a - ca, b - cb) : Math.min(a, w - a, b, h - b);
        const u = a / w,
          v = b / h,
          [p, n] = at(u, v);
        const tt = t * (o.lift ? o.lift(u, v) : 1);
        let z = tt * Math.sqrt(clamp(d / e)) - (d < 1e-5 ? (o.sink ?? 0.004) : 0);
        z -= (o.groove ?? 0.0012) * Math.exp(-(((d - e * 1.6) / (e * 0.35)) ** 2));
        z += (o.dome || 0) * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
        s.p = madd(p, n, z + (o.z || 0));
        s.u = a;
        s.v = b;
        s.e = Math.max(0, d - 0.004);
        s.c = 0.6 + 0.4 * smooth(0, e, d);
      },
      { away: o.away, sign: o.sign, crease: 1.3 },
    );
    return this;
  }
  /*                                 */
  fpad(m, c, w, h, t, o = {}) {
    return this.pad(m, (u, v) => [[c[0] + (u - 0.5) * w, c[1] + (v - 0.5) * h, c[2] || 0], Z], w, h, t, {
      sign: 1,
      ...o,
    });
  }
  /*                          */
  out(aoAt) {
    this.flush();
    const b = this.b,
      G = new Map();
    for (const p of b.parts) {
      if (!p.count) continue;
      let g = G.get(p.name);
      if (!g) G.set(p.name, (g = { P: [], N: [], U: [], E: [], A: [], I: [], map: new Map() }));
      for (let i = p.start; i < p.start + p.count; i++) {
        const v = b.T[i];
        let w = g.map.get(v);
        if (w === undefined) {
          w = g.A.length;
          g.map.set(v, w);
          const x = b.P[v * 3],
            y = b.P[v * 3 + 1],
            z = b.P[v * 3 + 2],
            c = this.T[v];
          g.P.push(x, y, z);
          g.N.push(b.N[v * 3], b.N[v * 3 + 1], b.N[v * 3 + 2]);
          const u = b.U[v * 2],
            q = b.U[v * 2 + 1];
          g.U.push(u, this.map.knurl === p.name ? q - 512 : q);
          g.E.push(b.E[v]);
          g.A.push(clamp(this.A[v] * (aoAt ? aoAt(x, y, z) : 1), 0.15, 1));
        }
        g.I.push(w);
      }
    }
    const R = {};
    for (const [n, g] of G)
      R[n] = {
        positions: Float32Array.from(g.P),
        normals: Float32Array.from(g.N),
        uvs: Float32Array.from(g.U),
        edges: Float32Array.from(g.E),
        ao: Float32Array.from(g.A),
        indices: Uint32Array.from(g.I),
      };
    return R;
  }
}
