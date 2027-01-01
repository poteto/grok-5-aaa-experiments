export function turn(D) {
  const { TAU, D2R, clamp, mix, noise, ID, range, deep } = D.mesh;
  function read(prof, crease = 35) {
    const P = [];
    let s = 0;
    for (const p of prof) {
      const q = P[P.length - 1];
      if (q) {
        const l = Math.hypot(p[0] - q.r, p[1] - q.y);
        if (l < 1e-6) continue;
        s += l;
      }
      P.push({ r: p[0], y: p[1], e: p[2], ao: p[3] ?? 1, k: p[4] ?? 1, g: p[5] || 0, s, h: false });
    }
    const cc = Math.cos(crease * D2R);
    for (let i = 1; i < P.length - 1; i++) {
      const a = nrm(P[i - 1], P[i]),
        b = nrm(P[i], P[i + 1]),
        p = P[i];
      p.d = a[0] * b[0] + a[1] * b[1];
      p.out = a[0] * b[1] - a[1] * b[0];
      p.h = p.d < cc;
      p.e ??= p.out > 0.3 ? 1 : 0;
    }
    for (const p of P) p.e ??= 0;
    return P;
  }
  function nrm(a, b) {
    const dr = b.r - a.r,
      dy = b.y - a.y,
      l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  }
  const pt = (a, b, t, o) => ({
    r: mix(a.r, b.r, t),
    y: mix(a.y, b.y, t),
    e: mix(a.e, b.e, t),
    ao: mix(a.ao, b.ao, t),
    k: mix(a.k, b.k, t),
    g: mix(a.g || 0, b.g || 0, t),
    s: mix(a.s, b.s, t),
    h: false,
    ...o,
  });
  const dist = (a, b) => Math.hypot(b.r - a.r, b.y - a.y);
  const herm = (t, L) => {
    const t2 = t * t,
      t3 = t2 * t;
    return [2 * t3 - 3 * t2 + 1, (t3 - 2 * t2 + t) * L, 3 * t2 - 2 * t3, (t3 - t2) * L];
  };
  function refine(P, o = {}) {
    const n = P.length,
      out = [],
      round = o.round ?? 0.12,
      step = o.step ?? 0.6;
    const F = P.map((p, i) =>
      i && i < n - 1 && p.h && p.out > 0.2
        ? Math.min(round, dist(P[i - 1], p) * (o.share ?? 0.4), dist(p, P[i + 1]) * (o.share ?? 0.4), p.r * 0.3)
        : 0,
    );
    const dirAt = (i) => {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(n - 1, i + 1)],
        l = dist(a, b) || 1;
      return [(b.r - a.r) / l, (b.y - a.y) / l];
    };
    const curved = (i) => i > 0 && i < n - 1 && !P[i].h && P[i].d < 0.9995;
    for (let i = 0; i < n - 1; i++) {
      const a = P[i],
        b = P[i + 1],
        L = dist(a, b),
        ta = F[i] / L,
        tb = 1 - F[i + 1] / L;
      if (F[i]) {
        const A = pt(P[i - 1], a, 1 - F[i] / dist(P[i - 1], a)),
          B = pt(a, b, ta),
          k = o.fk ?? 2;
        for (let j = 0; j < k; j++) {
          const t = j / k,
            u = 1 - t;
          out.push(
            pt(A, B, t, {
              r: u * u * A.r + 2 * u * t * a.r + t * t * B.r,
              y: u * u * A.y + 2 * u * t * a.y + t * t * B.y,
              e: a.e,
              ao: a.ao,
              h: k === 1,
            }),
          );
        }
      }
      out.push(ta ? pt(a, b, ta, { e: a.e, h: (o.fk ?? 2) === 1 }) : a);
      const ca = curved(i),
        cb = curved(i + 1),
        cuts = o.cuts && o.cuts(a, b, i, L);
      if (cuts && cuts.length) {
        const [nr, ny] = nrm(a, b);
        for (const [t, dep0, w] of cuts) {
          const dep = deep(dep0);
          const hw = w / 2 / L;
          if (t - hw <= ta || t + hw >= tb) continue;
          for (const [tt, d] of [
            [t - hw, 0],
            [t, dep],
            [t + hw, 0],
          ]) {
            const q = pt(a, b, tt, { h: true, e: d ? 0 : 0.7 });
            q.r = Math.max(0, q.r - nr * d);
            q.y -= ny * d;
            if (d) {
              q.ao *= 0.55;
              q.k *= o.ck ?? 1;
            }
            out.push(q);
          }
        }
      } else if ((ca || cb) && L > step * 0.7) {
        const d0 = [(b.r - a.r) / L, (b.y - a.y) / L],
          m0 = ca ? dirAt(i) : d0,
          m1 = cb ? dirAt(i + 1) : d0,
          k = clamp(Math.ceil(L / step), 2, o.kmax ?? 6);
        for (let j = 1; j < k; j++) {
          const t = mix(ta, tb, j / k),
            h = herm(t, L);
          out.push(
            pt(a, b, t, {
              r: Math.max(0, h[0] * a.r + h[1] * m0[0] + h[2] * b.r + h[3] * m1[0]),
              y: h[0] * a.y + h[1] * m0[1] + h[2] * b.y + h[3] * m1[1],
            }),
          );
        }
      }
    }
    out.push(P[n - 1]);
    return out;
  }
  const rmaxOf = (P) => {
    let r = 0;
    for (const p of P) r = Math.max(r, p.r ?? p[0]);
    return r;
  };
  function spin(O, P, o = {}) {
    const n = P.length;
    if (n < 2) return;
    const rmax = o.rmax || rmaxOf(P),
      a0 = o.a0 || 0,
      a1 = o.a1 ?? TAU,
      mode = o.uv,
      D = o.disp;
    const N = o.ang ? o.ang.length - 1 : o.n || O.seg(rmax);
    const A = o.ang || range(N + 1, (k) => a0 + ((a1 - a0) * k) / N),
      cs = A.map(Math.cos),
      ss = A.map(Math.sin);
    const sn = range(n - 1, (i) => nrm(P[i], P[i + 1]));
    const normal = (i, side) => {
      const u = sn[i - 1],
        v = sn[i];
      if (!u || !v) return u || v;
      if (P[i].h) return side ? v : u;
      const x = u[0] + v[0],
        y = u[1] + v[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    const uv = (r, k, s) =>
      mode === 'flat' ? [r * cs[k], r * ss[k]] : mode === 'axial' ? [s, A[k] * rmax] : [A[k] * rmax, s];
    let G;
    if (D)
      G = P.map((p, i) => {
        const u = sn[i - 1] || sn[i],
          v = sn[i] || sn[i - 1],
          l = Math.hypot(u[0] + v[0], u[1] + v[1]) || 1,
          nr = (u[0] + v[0]) / l,
          ny = (u[1] + v[1]) / l;
        return A.map((t, k) => {
          const d = D(p.r, p.y, t, nr, ny),
            r = Math.max(0, p.r - nr * d);
          return [r * cs[k], p.y - ny * d, r * ss[k], d];
        });
      });
    const ring = (i, side) => {
      const p = P[i],
        [nr, ny] = normal(i, side),
        keep = O.g;
      if (p.g) O.g = p.g;
      const out = ring0(i, side, p, nr, ny);
      O.g = keep;
      return out;
    };
    const ring0 = (i, side, p, nr, ny) => {
      if (p.r < 1e-6) {
        const [u, w] = uv(0, 0, p.s);
        return new Array(N + 1).fill(O.v(0, p.y, 0, 0, ny < 0 ? -1 : 1, 0, u, w, p.e, p.ao, p.k));
      }
      return range(N + 1, (k) => {
        const [u, w] = uv(p.r, k, p.s);
        if (!G) return O.v(p.r * cs[k], p.y, p.r * ss[k], nr * cs[k], ny, nr * ss[k], u, w, p.e, p.ao, p.k);
        const g = G[i][k],
          ga = G[i][(k + N - 1) % N],
          gb = G[i][(k + 1) % N],
          gc = G[p.h && side ? i : Math.max(0, i - 1)][k],
          gd = G[p.h && !side ? i : Math.min(n - 1, i + 1)][k];
        let nx = nr * cs[k],
          nyy = ny,
          nz = nr * ss[k];
        if (g[3] || ga[3] || gb[3] || gc[3] || gd[3]) {
          const tx = gb[0] - ga[0],
            ty = gb[1] - ga[1],
            tz = gb[2] - ga[2],
            sx = gd[0] - gc[0],
            sy = gd[1] - gc[1],
            sz = gd[2] - gc[2];
          const X = sy * tz - sz * ty,
            Y = sz * tx - sx * tz,
            Z = sx * ty - sy * tx,
            f = X * nx + Y * ny + Z * nz < 0 ? -1 : 1;
          nx = X * f;
          nyy = Y * f;
          nz = Z * f;
        }
        return O.v(
          g[0],
          g[1],
          g[2],
          nx,
          nyy,
          nz,
          u,
          w,
          p.e,
          p.ao,
          o.shade ? p.k * o.shade(g[3], nx, nyy, nz, nr * cs[k], ny, nr * ss[k]) : p.k,
        );
      });
    };
    let prev = ring(0, 1);
    for (let i = 1; i < n; i++) {
      const cur = ring(i, 0);
      O.strip(prev, cur);
      prev = P[i].h && i < n - 1 ? ring(i, 1) : cur;
    }
  }
  function turn(O, prof, o = {}) {
    const P = read(prof, o.crease ?? 35);
    spin(O, O.lo && !o.keep ? P : refine(P, { round: 0.1, step: 0.8 / O.q, fk: 2, kmax: 4, ...o }), o);
  }
  function knurl(O, r, y0, y1, o = {}) {
    const L = y1 - y0,
      n = Math.max(8, Math.round((TAU * r) / (o.pitch || 1.1))),
      p = (TAU * r) / n,
      rows = Math.max(2, Math.round(L / (p / 2))),
      dy = L / rows;
    const bold = !!o.bold,
      dep = Math.min(deep(o.dep ?? p * 0.3, 1.6), r * (bold ? 0.24 : 0.16), L * 0.3),
      ch = Math.min(bold ? 0.6 : 0.45, L / 4),
      seed = O.s.seed,
      W = n * 2 + 1;
    const sl = (dep / (p * 0.35)) * (bold ? 1.25 : 0.7),
      K = O.key ? O.key() : [0, 1, 0];
    const ids = new Int32Array((rows + 3) * W * 5).fill(-1);
    const F = [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
      [0, 0],
    ];
    const hi = bold ? 1.25 : 1.02,
      lo = bold ? 0.3 : 0.6,
      lean = bold ? 1.5 : 0;
    O.with({ id: ID.metal, x: O.s.x + (bold ? 0.12 : 0.08), pol: bold ? 0.5 : O.s.pol }, () => {
      const pos = (j, k, inset) => {
        const t = (k / (n * 2)) * TAU,
          y = clamp(y0 + j * dy, y0, y1),
          e = Math.min(y - y0, y1 - y),
          env = e >= ch ? 0 : (1 - e / ch) * Math.max(dep, r * 0.06);
        return [t, y, r - Math.max(inset, env)];
      };
      const put = (t, y, rr, f, h, m = sl) => {
        const c = Math.cos(t),
          s = Math.sin(t),
          [ft, fy] = F[f];
        let nx = c - s * ft * m,
          ny = fy * m,
          nz = s + c * ft * m;
        const l = Math.hypot(nx, ny, nz);
        nx /= l;
        ny /= l;
        nz /= l;
        const d = (nx - c) * K[0] + ny * K[1] + (nz - s) * K[2];
        const g = clamp(1 + lean * d, 0.4, 1.9) * mix(lo, hi, h);
        return O.v(
          rr * c,
          y,
          rr * s,
          nx,
          ny,
          nz,
          t * r,
          y - y0,
          h > 0.5 ? (bold ? 0.8 : 0.6) : 0,
          mix(bold ? 0.55 : 0.8, 1, h),
          g,
        );
      };
      const V = (j, k, f) => {
        const tip = ((j + k) & 1) === 0,
          key = ((j + 1) * W + k) * 5 + f;
        if (ids[key] >= 0) return ids[key];
        const q = pos(j, k, tip ? 0 : dep);
        if (tip && !bold) {
          const worn = clamp((o.wear ?? 0.35) * (0.5 + noise(q[1] * 0.12 + seed, q[0] * 1.5)), 0, 0.7);
          q[2] = Math.min(q[2], r - dep * worn * 0.6);
          return (ids[key] = put(...q, f, 1, sl * (1 - worn * 0.5)));
        }
        return (ids[key] = put(...q, f, tip ? 1 : 0));
      };
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i < n; i++) {
          const k = i * 2 + (j & 1),
            t = (k / (n * 2)) * TAU,
            y = y0 + j * dy;
          const c = [
              [j - 1, k],
              [j, k + 1],
              [j + 1, k],
              [j, k - 1],
            ],
            w = (a, sh) => (a < 0 ? a + n * 2 : a + sh);
          if (O.hidden && O.hidden(Math.cos(t), Math.sin(t))) {
            O.quad(...c.map(([a, b]) => V(a, w(b, 0), 4)));
            continue;
          }
          if (!bold || O.lo) {
            for (let s = 0; s < 4; s++) {
              const sh = !k && s >= 2 ? n * 2 : 0,
                a = c[s],
                b = c[(s + 1) % 4];
              O.t(V(a[0], w(a[1], sh), s), V(b[0], w(b[1], sh), s), V(j, k + sh, s));
            }
            continue;
          }
          const worn = clamp(0.22 + (o.wear ?? 0.3) * noise(y * 0.1 + seed, t * 1.2) * 1.4, 0.2, 0.6);
          const C = c.map(([a, b]) => pos(a, b, dep)),
            T0 = pos(j, k, dep * worn * 0.5);
          const top = C.map((q) => [mix(t, q[0], worn * 0.6), mix(T0[1], q[1], worn * 0.6), T0[2]]);
          for (let s = 0; s < 4; s++) {
            const s2 = (s + 1) % 4;
            O.quad(put(...C[s], s, 0), put(...C[s2], s, 0), put(...top[s2], s, 1), put(...top[s], s, 1));
          }
          O.lit(0.5, () => O.quad(...top.map((q) => put(...q, 4, 1))));
        }
    });
  }
  function flutes(O, P, o = {}) {
    const rmax = rmaxOf(P),
      n = o.count || Math.max(10, Math.round((TAU * rmax) / (o.pitch || 0.9))),
      dep = deep(o.dep ?? Math.min(0.3, ((TAU * rmax) / n) * 0.33), 2);
    const mask = o.mask || (() => 1),
      crest = o.crest ?? 0.18,
      tone = O.s.id === ID.flute || O.s.id === ID.knurl;
    const root = o.root || 0;
    const sec =
      crest > 0 && !O.lo
        ? [
            [crest / 2, 0],
            ...(root
              ? [
                  [0.5 - root, 1],
                  [0.5 + root, 1],
                ]
              : [[0.5, 1]]),
            [1 - crest / 2, 0],
            [1 + crest / 2, 0],
          ]
        : [
            [0, 0],
            [0.5, 1],
            [1, 0],
          ];
    const K = o.lean && O.key ? O.key() : null;
    const NN = P.map((p, j) => nrm(P[Math.max(0, j - 1)], P[Math.min(P.length - 1, j + 1)]));
    O.with(tone ? { id: ID.metal, x: O.s.x + 0.06 } : {}, () => {
      for (let i = 0; i < n; i++) {
        const gap = o.slit && o.slit(i);
        for (let s = 0; s < sec.length - 1; s++) {
          const A = sec[s],
            B = sec[s + 1];
          let prev = null;
          P.forEach((p, j) => {
            const m = mask(p, j),
              [nr, ny] = NN[j],
              D = (gap && A[1] + B[1] ? gap : dep) * m;
            const tl = ((B[1] - A[1]) * D) / Math.max(0.02, ((B[0] - A[0]) * TAU * Math.max(p.r, 0.2)) / n);
            const cur = [A, B].map(([f, d]) => {
              const t = ((i + f) / n) * TAU,
                r = Math.max(0, p.r - nr * D * d),
                c = Math.cos(t),
                z = Math.sin(t),
                q = clamp(tl, -3, 3) * (o.tilt || 1);
              let g = tone ? mix(0.85, d ? (o.low ?? 0.66) : (o.high ?? 1.06), m) : p.k * (1 - (o.dark || 0) * d * m);
              if (K) {
                const l = Math.hypot(nr * c - z * q, ny, nr * z + c * q) || 1,
                  dn =
                    ((nr * c - z * q) / l - nr * c) * K[0] +
                    (ny / l - ny) * K[1] +
                    ((nr * z + c * q) / l - nr * z) * K[2];
                g *= clamp(1 + o.lean * dn, 0.45, 1.9);
              }
              if (gap && o.lean) g *= 0.5;
              O.g = o.glint && !d && (O.lo || (!A[1] && !B[1])) ? o.glint * m : 0;
              const v = O.v(
                r * c,
                p.y - ny * D * d,
                r * z,
                nr * c - z * q,
                ny,
                nr * z + c * q,
                t * rmax,
                p.s,
                d ? 0 : Math.max(p.e, 0.6 * m),
                p.ao * (1 - (gap ? 0.7 : 0.35) * d * m),
                g,
              );
              O.g = 0;
              return v;
            });
            O.strip(prev, cur);
            prev = cur;
          });
        }
      }
    });
  }
  function thread(O, r, y0, y1, pitch, o = {}) {
    const L = y1 - y0,
      N = o.n || 10,
      dep = Math.min(deep(pitch * 0.55, 1.5), r * (O.hero ? 0.4 : 0.35)),
      turns = Math.ceil(L / pitch) + 1,
      tone = O.s.id === ID.thread;
    O.with(tone ? { id: ID.metal } : {}, () => {
      for (const sg of [0, 1]) {
        let prev = null;
        for (let k = 0; k <= turns * N; k++) {
          const f0 = k / N + sg * 0.5 - 1,
            t = (k / N) * TAU,
            c = Math.cos(t),
            s = Math.sin(t);
          const cur = [0, 1].map((h) => {
            const d = sg ? h : 1 - h,
              y = clamp(y0 + (f0 + h * 0.5) * pitch, y0, y1),
              rr = r - dep * d * clamp(Math.min(y - y0, y1 - y) / pitch + 0.3);
            return O.v(
              rr * c,
              y,
              rr * s,
              c,
              sg ? 0.9 : -0.9,
              s,
              t * r,
              y - y0,
              d ? 0 : 0.7,
              d ? 0.6 : 1,
              O.hero ? (d ? 0.4 : 1.25) * (sg ? 1.1 : 0.8) : tone ? (d ? 0.66 : 1.06) : 1,
            );
          });
          O.strip(prev, cur);
          prev = cur;
        }
      }
    });
  }
  function slotted(O, prof, o = {}) {
    const R = rmaxOf(prof),
      y0 = prof[0][1],
      y1 = Math.max(...prof.map((p) => p[1]));
    const w = ((o.w ?? R * 0.3) * (O.hero ? 1.2 : 1)) / 2,
      yf = y1 - Math.min(deep(o.dep ?? (y1 - y0) * 0.55, 1.4) * (O.hero ? 1.2 : 1), (y1 - y0) * 0.9);
    const P = read(prof, 60);
    let cut = 0;
    while (cut < P.length - 2 && P[cut + 1].y < yf) cut++;
    const F = pt(P[cut], P[cut + 1], clamp((yf - P[cut].y) / (P[cut + 1].y - P[cut].y || 1)));
    const N = O.hero && !O.lo ? Math.round(((o.n || 16) * 1.5) / 4) * 4 : o.n || O.seg(R, 12, 20),
      uv = o.uv || 'around',
      fl = uv === 'flat';
    spin(
      O,
      [
        ...(o.under === false ? [] : [pt(P[0], P[0], 0, { r: 0, ao: 0.6 })]),
        { ...P[0], h: true },
        ...P.slice(1, cut + 1),
        F,
      ],
      { n: N, uv, rmax: R },
    );
    const top = [F, ...P.slice(cut + 1)],
      M = N >> 1;
    for (const sg of [1, -1]) {
      let prev = null;
      const E = [];
      for (let i = 0; i < top.length; i++) {
        const p = top[i];
        let { r, y } = p,
          last = false;
        if (r <= w * 1.02) {
          const q = top[i - 1];
          if (!q) break;
          y = mix(q.y, y, clamp((q.r - w * 1.02) / (q.r - r || 1)));
          r = w * 1.02;
          last = true;
        }
        const [nr, ny] = nrm(top[Math.max(0, i - 1)], top[Math.min(top.length - 1, i + 1)]),
          th = Math.asin(clamp(w / r, 0, 1));
        const cur = range(M + 1, (k) => {
          const an = th + ((Math.PI - 2 * th) * k) / M,
            c = Math.cos(an),
            s = Math.sin(an) * sg;
          const edge = O.hero && (k === 0 || k === M);
          O.g = O.hero ? (edge ? 0.9 : i === 1 ? 0.7 : 0.1) : 0;
          const v = O.v(
            r * c,
            y,
            r * s,
            nr * c,
            ny,
            nr * s,
            fl ? r * c : an * R,
            fl ? r * s : p.s,
            p.e,
            p.ao,
            O.hero && !i ? 0.8 : 1,
          );
          O.g = 0;
          return v;
        });
        const x = r * Math.cos(th);
        E.push(
          [-x, x].map((X) =>
            O.v(X, y, sg * w, 0, 0.25, -sg, X, y, 0.4, i ? 0.85 : 0.6, O.hero ? (i ? 0.9 : 0.5) : 0.8),
          ),
        );
        O.strip(prev, cur);
        prev = cur;
        if (last) break;
      }
      for (let i = 1; i < E.length; i++) O.strip(E[i - 1], E[i]);
    }
    const x = Math.sqrt(Math.max(0, F.r * F.r - w * w));
    O.quad(
      ...[
        [-x, -w],
        [x, -w],
        [x, w],
        [-x, w],
      ].map(([a, b]) => O.v(a, yf, b, 0, 1, 0, a, b, 0, 0.35, O.hero ? 0.25 : 0.45)),
    );
  }
  function screw(O, rs, y0, ys, head, o = {}) {
    if (o.shank !== false) {
      spin(
        O,
        read([
          [0, y0],
          [rs * 0.75, y0],
          [rs * 0.75, ys],
        ]),
        { n: 6 },
      );
      thread(O, rs, y0, ys, Math.max(0.4, rs * 0.8), { n: 8 });
    }
    slotted(O, head, o);
  }
  const cheese = (r, y, h, round) =>
    round
      ? [
          [r, y, 0.5],
          [r, y + h * 0.5, 1],
          [r * 0.95, y + h * 0.72, 1],
          [r * 0.84, y + h * 0.9, 0.8],
          [r * 0.66, y + h, 0.5],
          [r * 0.4, y + h * 1.05],
          [0, y + h * 1.07],
        ]
      : [
          [r, y, 0.5],
          [r, y + h * 0.7, 1],
          [r * 0.8, y + h, 0.6],
          [0, y + h * 1.04],
        ];
  return { read, nrm, herm, refine, rmaxOf, spin, turn, knurl, flutes, thread, slotted, screw, cheese };
}
