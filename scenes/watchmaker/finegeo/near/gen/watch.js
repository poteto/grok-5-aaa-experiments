export function watch(D) {
  const { Kit } = D.geo;
  const S = D.shop;
  const { Out, TAU, clamp, mix, RY, mm, range, deep, side } = D.mesh;
  const { read, refine, spin, flutes } = D.turn;
  const { gear, plate, spoke, ribbon, pipe, edgeDist, inside } = D.cut;
  const { jewel, head, hollow, coined } = D.forms;
  const { TAP } = D.record;
  const L_ = D.L,
    X = D.rich;
  const FINID = { 1: 6, 2: 6, 3: 7, 4: 17, 6: 17, 7: 2, 8: 2 };
  const ST = { id: 2, c: [1, 1, 1], seed: 0, ao: 1, wear: 1, cav: 0, pol: 0, x: 0, uo: 0, vo: 0 };
  class Shop extends Out {
    constructor(P) {
      super({ n: 0 });
      this.P = P;
      this.s = ST;
      this.op = 4;
      this.rad = [0, 0];
      this.X = [];
      this.gain = 1;
    }
    get fin() {
      return FINID[Math.floor(this.P.cur.seed / 1000)] || 17;
    }
    seg(r, lo = 12, hi = 96) {
      const f = L_.fine ? 1.6 : 1.1;
      return clamp(
        Math.ceil(
          Math.PI / Math.acos(clamp(1 - (L_.fine ? 0.006 : 0.025) / this.q / Math.max(r, 0.05), -1, 0.99999)) / 4,
        ) * 4,
        X.N4(lo * f),
        X.N4(hi * f),
      );
    }
    v(x, y, z, nx, ny, nz, u, w, e = 0, ao = 1, k = 1) {
      const M = this.M,
        P = this.P,
        X = M[0] * x + M[1] * y + M[2] * z + M[3],
        Y = M[4] * x + M[5] * y + M[6] * z + M[7],
        Z = M[8] * x + M[9] * y + M[10] * z + M[11];
      const dark = this.s.id === 0;
      const i = P.vert(
        X,
        Y,
        Z,
        M[0] * nx + M[1] * ny + M[2] * nz,
        M[4] * nx + M[5] * ny + M[6] * nz,
        M[8] * nx + M[9] * ny + M[10] * nz,
        e > 0.7 ? 7 : this.op,
        ao * (dark ? 0.3 : 1),
        e,
        (1 - ao) * 1.3,
        [X - this.rad[0], Y, Z - this.rad[1]],
      );
      if (dark || (this.tint && k !== 1)) for (let j = 10; j < 13; j++) P.v[i * 16 + j] *= dark ? 0.15 : k;
      this.X[i * 2] = this.tint ? 1 : k * this.gain;
      this.X[i * 2 + 1] = this.g;
      return i;
    }
    t(a, b, c) {
      if (a !== b && b !== c && a !== c) this.P.tri(a, b, c);
    }
  }
  function trace(s, cell) {
    const [x0, z0, x1, z1] = s.b,
      nx = Math.ceil((x1 - x0) / cell) + 2,
      nz = Math.ceil((z1 - z0) / cell) + 2,
      W = nx + 1;
    const X = (i) => x0 + (i - 1) * cell,
      Z = (j) => z0 + (j - 1) * cell,
      F = new Float32Array(W * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) F[j * W + i] = s.f(X(i), Z(j)) || 1e-6;
    const next = new Map(),
      pos = new Map();
    const E = (a, b) => {
      const k = Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1);
      if (!pos.has(k)) {
        const t = F[a] / (F[a] - F[b]);
        pos.set(k, [mix(X(a % W), X(b % W), t), mix(Z((a / W) | 0), Z((b / W) | 0), t)]);
      }
      return k;
    };
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const q = [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i],
          ins = [],
          outs = [];
        for (let e = 0; e < 4; e++) {
          const a = q[e],
            b = q[(e + 1) % 4];
          if (F[a] < 0 && F[b] >= 0) outs.push([e, E(a, b)]);
          else if (F[a] >= 0 && F[b] < 0) ins.push([e, E(a, b)]);
        }
        for (const [e, k] of outs) {
          const m = ins.find(([f]) => f === (e + 1) % 4) || ins.find(([f]) => f === (e + 2) % 4) || ins[0];
          next.set(k, m[1]);
        }
      }
    let best = [];
    while (next.size) {
      let k = next.keys().next().value;
      const L = [];
      while (next.has(k)) {
        L.push(pos.get(k));
        const n = next.get(k);
        next.delete(k);
        k = n;
      }
      if (L.length > best.length) best = L;
    }
    const out = [best[0]];
    for (let i = 1; i < best.length - 1; i++) {
      const a = out[out.length - 1],
        b = best[i],
        c = best[i + 1],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (
        l > cell * 6 ||
        Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (l || 1) > cell * 0.06
      )
        out.push(b);
    }
    return out;
  }
  const flat = (n, o) => ({ n, uv: 'flat', ...o });
  const toP = (prof, crease = 44) =>
    read(
      prof.map((p) => [p[0], p[1], p[4], p[3], 1 - 0.3 * p[5]]),
      crease,
    );
  function watch(O, c, p0, Mx, ground, reach) {
    const K = TAP.reg.kiln,
      H = TAP.reg.shop;
    if (!K || !H) return false;
    const idx = Math.max(
        0,
        K.WATCH.findIndex((e) => 'kiln.' + e.name === O.info.name),
      ),
      P = new S.Piece(811 + idx * 37, 0.5);
    const W = new Shop(P),
      fine = L_.fine;
    W.q = O.q;
    W.lo = O.lo;
    W.hero = O.hero;
    W.tint = O.tint;
    W.key = () => {
      const keep = O.M;
      O.M = mm(mm(Mx, P.M), W.M);
      const v = O.key();
      O.M = keep;
      return v;
    };
    const hero = O.hero,
      G = (g) => (hero ? g : 0),
      dim = (g, f) => {
        W.gain = hero ? g : 1;
        try {
          return f();
        } finally {
          W.gain = 1;
        }
      };
    const lo = O.lo,
      bar0 = S.Bar.prototype.done,
      blk0 = S.Block.prototype.done;
    let held = null,
      inBar = null;
    const bar = function () {
      const b = this,
        r = b.r0,
        L = b.L,
        ri = b.ri[b.n],
        fin = b.o.fin;
      inBar = b;
      const run = (f) => {
        const keep = H.revolve;
        H.revolve = (...a) => f(...a);
        try {
          bar0.call(b);
        } finally {
          H.revolve = keep;
          inBar = null;
        }
        return b;
      };
      if (r > 15 && fin === 7)
        return run((_, prof) => {
          const R = (y) => b.ro[clamp(Math.round(y / b.dy), 0, b.n)],
            outer = [];
          const seams = [0.34, 0.7].map((t) => t * L),
            form = (y) => {
              for (const s of seams) if (Math.abs(y - s) < 0.6) return mix(R(s - 0.6), R(s + 0.6), (y - s + 0.6) / 1.2);
              return R(y);
            };
          const NY = fine ? 36 : 18,
            ys = range(NY + 1, (i) => (L * i) / NY).filter((y) => seams.every((s) => Math.abs(y - s) > 0.7));
          for (const y of ys) outer.push([form(y), y, 0.6]);
          for (const s of seams)
            outer.push(
              [form(s - 0.5), s - 0.5, 1],
              [form(s) - deep(0.6, 1.8), s, 0, 0.5, hero ? 0.45 : 0.6],
              [form(s + 0.5), s + 0.5, 1],
            );
          outer.sort((u, v) => u[1] - v[1]);
          const top = outer[outer.length - 1][0],
            bore = b.ri[Math.round((L - 1) / b.dy)];
          let fl = b.n;
          while (fl > 0 && b.ri[fl - 1] > 0) fl--;
          outer[outer.length - 1] = [top + 0.1, L - (hero ? 0.5 : 0.35), 1, 1, 1, G(0.8)];
          const Q = read(
            [
              ...outer,
              [top - (hero ? 0.4 : 0.25), L, 1, 1, 1, G(0.8)],
              [bore + 0.9, L, 0.6, 1, 1, G(0.4)],
              [bore + 0.7, L - 0.2, 0, 0.6, hero ? 0.5 : 0.7],
              [bore + 0.5, L, 0.6, 1, 1, G(0.5)],
              [bore + 0.3, L, 0.8, 1, 1, G(0.7)],
              [bore, L - 0.4, 0.5, 0.9, 1, G(0.5)],
              [bore, Math.min(L - 2, fl * b.dy + 0.5), 0, 0.6, hero ? 0.5 : 1],
            ],
            40,
          );
          const o = { n: lo ? 48 : hero ? 128 : 96, rmax: r };
          if (lo && !hero) spin(W, Q, o);
          else
            coined(W, Q, seams[0] + 0.8, seams[1] - 0.8, {
              ...o,
              dep: 0.25,
              pitch: lo ? 2 : hero ? 1.5 : 1.3,
              calm: hero,
            });
        });
      if (b.mods.length && b.mods[0].kind === 2 && r > 3)
        return run((_, prof) => {
          const m = b.mods[0],
            Q = refine(
              toP(
                prof.filter((q) => q[6]),
                60,
              ),
              { round: 0, step: 0.5, kmax: 3 },
            );
          flutes(W, [{ ...Q[0], r: 0 }, ...Q, { ...Q[Q.length - 1], r: 0 }], {
            count: m.n,
            dep: m.depth * 1.2,
            crest: 0.25,
            dark: hero ? 0.55 : 0.3,
            ...(hero ? { root: 0.08, lean: 1.4, glint: 0.5 } : {}),
            mask: (q) => clamp(Math.min(q.y - m.y0, m.y1 - q.y) / 0.6 + 0.3),
          });
        });
      if (fin === 7 && r < 2 && L < 3)
        return run(() => {
          spin(
            W,
            read(
              [
                [0, 0.05, 0, 0.4],
                [r * 0.7, 0.05, 0, 0.5],
                [r, 0.3, 1],
                [r, L - 0.3, 1],
                [r * 0.7, L - 0.05, 0, 0.5],
                [0, L - 0.05, 0, 0.4],
              ],
              40,
            ),
            { n: lo ? 10 : 20 },
          );
        });
      if (fin === 7)
        return run((_, prof) =>
          spin(
            W,
            refine(toP(prof, 50), {
              round: 0.15,
              step: 0.5,
              kmax: 3,
              cuts: lo ? null : (a, q, i, l) => (l > 1.5 && Math.abs(q.r - a.r) < 0.2 ? [[0.6, 0.25, 0.5]] : null),
              ck: 0.7,
            }),
            { n: lo ? 16 : 32, rmax: r },
          ),
        );
      if (fin === 1 && ri > 0 && L <= 0.45) {
        held = b;
        return b;
      }
      if (held && b.m.k === 4) {
        const g = held;
        held = null;
        P.body(g.m, g.o);
        if (lo) {
          bar0.call(g);
          return bar0.call(b);
        }
        jewel(W, r, g.r0, g.L, L, () => P.body(b.m, b.o));
        return b;
      }
      if (r < 0.7 && !ri && L <= 1.2)
        return run(() => {
          spin(
            W,
            read([
              [r * 0.5, 0],
              [r * 0.5, L * 0.4],
            ]),
            { n: 6 },
          );
          head(W, r, L * 0.4, L * 0.6, { n: lo ? 8 : hero ? 8 : 10, under: true });
        });
      return run((_, prof) => {
        if (lo && !hero) return spin(W, toP(prof), flat(W.seg(r, 12, 64), { rmax: r }));
        const Q = toP(prof);
        if (hero) for (const q of Q) if (q.out > 0.25) q.g = 1;
        dim(r === 2 && L > 2 ? 0.6 : 1, () =>
          spin(W, refine(Q, { round: hero ? 0.25 : 0.1, fk: 1 }), flat(W.seg(r, 12, 64), { rmax: r })),
        );
      });
    };
    const block = function () {
      const b = this,
        rr = b.shape.rr,
        o = b.o;
      if (rr && b.cuts.length === 1 && b.cuts[0].s.rr && rr[4] < 3) {
        P.body(b.m, o);
        W.rad = [0, 0];
        head(W, rr[4], 0, b.h, { w: b.cuts[0].s.rr[3], dep: b.h - b.cuts[0].y, n: lo ? 12 : 20, uv: 'flat' });
        return b;
      }
      if (rr && !b.cuts.length && rr[4] === 0 && o.radial) {
        P.body(b.m, o);
        W.rad = o.radial;
        spoke(W, rr[0] - rr[2] / 2, rr[0] + rr[2] / 2 - 0.6, rr[3] * 0.5, rr[3] * 0.4, 0, b.h, 1.8);
        W.rad = [0, 0];
        return b;
      }
      if (hero && rr && !b.cuts.length && rr[4] > 10) {
        P.body(b.m, o);
        W.rad = [0, 0];
        dim(0.6, () =>
          spin(
            W,
            read(
              [
                [rr[4], 0, 0, 0.5],
                [rr[4], b.h - 0.3, 0.5],
                [rr[4] - 0.3, b.h, 0.5],
                [0, b.h],
              ],
              30,
            ),
            flat(lo ? 40 : 72),
          ),
        );
        return b;
      }
      if (!rr && b.cuts.every((q) => q.s.rr)) {
        P.body(b.m, o);
        W.rad = o.radial || [0, 0];
        const Q = trace(
          b.shape,
          (fine ? 0.2 : hero ? 0.28 : 0.35) * clamp((b.shape.b[2] - b.shape.b[0]) / 20, 0.35, 1),
        );
        const holes = b.cuts
          .map((q) => ({ x: q.s.rr[0], z: q.s.rr[1], r: q.s.rr[4], dep: b.h - q.y, sink: 0.2, floor: 1 }))
          .filter((h) => inside(Q, h.x, h.z) && edgeDist(Q, h.x, h.z) > h.r + b.bev);
        plate(W, Q, 0, b.h, {
          ch: hero ? Math.max(b.bev, 0.25) : b.bev,
          k: 3,
          flat: true,
          aoB: 0.75,
          holes,
          wide: 1.5,
          glint: 1.2,
        });
        W.rad = [0, 0];
        return b;
      }
      return blk0.call(b);
    };
    H.revolve = (Q, prof, r, mods, o) => {
      if (inBar || Math.floor(P.cur.seed / 1000) !== 8) return H0.revolve(Q, prof, r, mods, o);
      const i = prof.findIndex((q) => !q[6]),
        E = prof[i][1],
        inn = prof.slice(i + 1),
        R = inn[0][0],
        y0 = inn[inn.length - 1][1],
        n = fine ? 160 : hero ? 128 : 96;
      const out = refine(toP(prof.slice(0, i), 40), { round: 0.2, step: 2, kmax: 3 });
      W.lit(-1, () => spin(W, out, flat(n, { rmax: r, keep: true })));
      spin(
        W,
        [
          out[out.length - 1],
          ...read(
            [
              [r - 0.3, E, 1, 1, 1, G(0.7)],
              [R + 0.6, E, 0.8, 1, 1, G(0.5)],
              [R + 0.5, E - 0.2, 0, 0.7, hero ? 0.5 : 0.7],
              [R + 0.15, E - 0.2, 0.5, 1, 1, G(0.5)],
              [R, inn[0][1], 0.5],
            ],
            30,
          ),
        ],
        flat(n, { rmax: r, keep: true }),
      );
      const Dp = inn[0][1] - y0;
      hollow(W, R, (t) => inn[0][1] - Dp * Math.sqrt(Math.max(0, 1 - t * t)), {
        n,
        d: 0.15,
        ao0: 0.82,
        ao1: 1,
        w: 0.35,
        mark: hero ? 0.9 : 0.8,
      });
    };
    H.wheel = (Q, m, r, o = {}) => {
      if (o.arbor !== false) return H0.wheel(Q, m, r, o);
      const th = o.th ?? 1,
        n = o.n ?? 32,
        dep = o.dep ?? clamp(((TAU * r) / n) * 0.75, 0.35, 3),
        sp = o.spokes ?? 0,
        ri = sp ? r - dep - (o.rim ?? 1.1) : (o.hole ?? r * 0.12),
        hub = o.hub ?? r * 0.26,
        y = o.y0 ?? 0;
      P.body(m, { r: 0.4, fin: o.ratchet ? 3 : 1, age: 0.35, ...o });
      gear(W, r, n, dep, ri, y, y + th, {
        kind: o.ratchet ? 'wolf' : 'gear',
        inner: true,
        bv: 0.15,
        recess: o.ratchet ? 0.18 : 0,
      });
      if (sp) {
        const ch = hero ? 0.2 : 0.1;
        spin(
          W,
          read(
            [
              [hub, y, 0, 0.6],
              [hub, y + th - ch, 1, 1, 1, G(1)],
              [hub - ch, y + th, 0.6, 1, 1, G(1)],
              [0, y + th],
            ],
            40,
          ),
          flat(W.seg(hub, 16, 32)),
        );
        const sw = (o.sw ?? 1.1) * 0.5;
        for (let i = 0; i < sp; i++)
          W.at(RY(-((i / sp) * 360 + (0.3 * 180) / Math.PI)), () =>
            spoke(W, hub * 0.8, ri + 0.3, sw * 1.1, sw * 0.9, y, y + th, 1.6),
          );
      }
      return th;
    };
    H.draw = (Q, m, path, sec, o = {}) => {
      if (Array.isArray(sec) && sec.length === 3) {
        P.body(m, o);
        const h = sec[1][1],
          y = path[0][1];
        ribbon(
          W,
          path.map((q) => [q[0], q[2]]),
          sec[0][0] * (hero ? 2.4 : 2),
          y - h,
          y + h,
          { step: 0.7, max: hero ? 240 : 160 },
        );
        return;
      }
      if (Array.isArray(sec) && sec.length >= 6 && !sec[0][2]) {
        P.body(m, o);
        pipe(W, path, sec[0][0], { n: lo ? 8 : hero ? 20 : 16, step: hero ? 0.9 : 1.2, sy: 0.9 });
        return;
      }
      return H0.draw(Q, m, path, sec, o);
    };
    const H0 = TAP.orig.shop;
    const marks = [];
    let depth = 0,
      seq = 0;
    const tag = (f) =>
      function (...x) {
        if (!depth++) {
          marks.push([P.i.length / 3, seq]);
          L_.u = D.watchUnit(seq++);
        }
        try {
          return f.apply(this, x);
        } finally {
          depth--;
        }
      };
    for (const k of ['revolve', 'wheel', 'draw']) H[k] = tag(H[k]);
    S.Bar.prototype.done = tag(bar);
    S.Block.prototype.done = tag(block);
    try {
      K.WATCH[idx].make(P);
    } finally {
      S.Bar.prototype.done = bar0;
      S.Block.prototype.done = blk0;
      for (const k in H) delete H[k];
    }
    const kit = new Kit(1),
      cap = kit.capture(() => K.emit(kit, P, Mx, ground, reach));
    const b = cap.parts[0][1];
    if (b.n * 16 === P.v.length) {
      const X = side(b);
      for (let i = 0; i < b.n; i++)
        if (W.X[i * 2] !== undefined) {
          X[i * 2] = W.X[i * 2];
          X[i * 2 + 1] = W.X[i * 2 + 1];
        }
    }
    const m0 = O.b.m / 3;
    O.copy(b, 0, b.m);
    D.tagWatch(O, m0, marks);
  }
  return { watch };
}
