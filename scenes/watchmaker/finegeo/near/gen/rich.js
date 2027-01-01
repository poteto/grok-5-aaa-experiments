export function rich(D) {
  const {
    TAU,
    clamp,
    mix,
    sstep,
    hash,
    noise,
    ID,
    isMetal,
    scaleOf,
    T,
    RY,
    RZ,
    mm,
    circle,
    range,
    DARK,
    deep,
    sub,
    cross,
    norm,
  } = D.mesh;
  const T0 = D.turn,
    C0 = D.cut,
    L = D.L;
  const { read, nrm, rmaxOf, herm } = T0;
  const P_ = (a, b) => (L.fine ? a : b);
  const N4 = (n) => Math.max(8, Math.round(n / 4) * 4);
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
  const metalOf = (O) => (O.P ? O.P.cur && O.P.cur.k === 1 : isMetal(O.s.id));
  const idOf = (O) => (O.P ? O.fin : O.s.id);
  const uvOff = (O) => (O.P ? [-(O.rad[0] || 0), -(O.rad[1] || 0)] : [O.s.uo, O.s.vo]);
  function refine(P, o = {}) {
    if (!L.fine) return T0.refine(P, { ...o, fk: Math.max(o.fk ?? 2, 2) });
    const fk = o.fk ?? 2;
    return T0.refine(P, {
      ...o,
      fk: (o.round ?? 0.12) > 0 ? Math.max(fk, 3) : fk,
      step: (o.step ?? 0.6) * 0.55,
      kmax: Math.round((o.kmax ?? 6) * 1.6),
    });
  }
  function lathe(P, o = {}) {
    const out = [P[0]],
      pitch = o.pitch || 0.55,
      dep = o.dep || 0.035,
      most = o.most || 10;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i],
        b = P[i + 1],
        len = dist(a, b),
        [nr, ny] = nrm(a, b);
      const flat = ny > 0.97,
        wall = nr > 0.97;
      if (
        (flat || (wall && o.wall !== false)) &&
        len > (o.min || 1.0) &&
        Math.min(a.r, b.r) > -1 &&
        Math.max(a.r, b.r) > 0.8
      ) {
        const m = Math.min(most, Math.floor(len / pitch));
        const w = Math.min(pitch * 0.32, 0.16) / len;
        for (let j = 0; j < m; j++) {
          if (m > 6 && j % 6 > 3) continue;
          const t = (j + 0.5) / m,
            d = dep * (0.7 + 0.6 * hash(j, len));
          if (mix(a.r, b.r, t) < 0.5) continue;
          out.push(pt(a, b, t - w, { h: true }));
          const q = pt(a, b, t, { h: true, g: 0 });
          q.r = Math.max(0, q.r - nr * d);
          q.y -= ny * d;
          q.ao *= 0.95;
          q.k *= o.ck ?? 0.94;
          q.e *= 0.3;
          out.push(q, pt(a, b, t + w, { h: true }));
        }
        L.mark(0, dep);
      }
      out.push(b);
    }
    return out;
  }
  function spin(O, P, o = {}) {
    if (P.length < 2) return T0.spin(O, P, o);
    if (L.fine && !o.keep) {
      const rmax = o.rmax || rmaxOf(P);
      if (o.n && !o.ang) {
        const want = Math.ceil(
          Math.PI / Math.acos(clamp(1 - 0.008 / Math.max(rmax * scaleOf(O.M), 0.05), -1, 0.99999)),
        );
        o = { ...o, n: N4(clamp(Math.max(want, o.n * 1.25), o.n, Math.max(o.n, Math.min(o.n * 2, 192 * L.k)))) };
      }
      if (!o.disp && !o.plain && metalOf(O) && rmax > 1.2)
        P = lathe(P, {
          dep: clamp(rmax * 0.005, 0.015, 0.03),
          pitch: clamp(rmax * 0.1, 0.35, 0.9),
          most: rmax > 8 ? 12 : 8,
          min: 0.7,
        });
    }
    return T0.spin(O, P, o);
  }
  function turn(O, prof, o = {}) {
    const P = read(prof, o.crease ?? 35);
    spin(O, refine(P, { round: 0.1, step: 0.8 / O.q, fk: 2, kmax: 4, ...o }), o);
  }
  function knurl(O, r, y0, y1, o = {}) {
    if (!L.fine) return T0.knurl(O, r, y0, y1, o);
    const len = y1 - y0,
      n = Math.max(8, Math.round((TAU * r) / (o.pitch || 1.1))),
      p = (TAU * r) / n,
      rows = Math.max(2, Math.round(len / (p / 2))),
      dy = len / rows;
    const bold = !!o.bold,
      dep = Math.min(deep(o.dep ?? p * 0.3, 1.6), r * (bold ? 0.24 : 0.16), len * 0.3),
      ch = Math.min(bold ? 0.6 : 0.45, len / 4),
      seed = O.s.seed;
    const sl = (dep / (p * 0.35)) * (bold ? 1.25 : 0.7),
      K = O.key ? O.key() : [0, 1, 0];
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
    L.mark(0, dep * 0.12);
    O.with({ id: ID.metal, x: O.s.x + (bold ? 0.12 : 0.08), pol: bold ? 0.5 : O.s.pol }, () => {
      const pos = (j, k, inset) => {
        const t = (k / (n * 2)) * TAU,
          y = clamp(y0 + j * dy, y0, y1),
          e = Math.min(y - y0, y1 - y),
          env = e >= ch ? 0 : (1 - e / ch) * Math.max(dep, r * 0.06);
        return [t, y, r - Math.max(inset, env)];
      };
      const put = (q, f, h, m = sl) => {
        const [t, y, rr] = q,
          c = Math.cos(t),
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
      const lerp3 = (a, b, t, rr) => [mix(a[0], b[0], t), mix(a[1], b[1], t), rr ?? mix(a[2], b[2], t)];
      const lite = L.k < 0.8;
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
          ];
          const C = c.map(([a, b]) => pos(a, b, dep));
          if (O.hidden && O.hidden(Math.cos(t), Math.sin(t))) {
            O.quad(...C.map((q) => put(q, 4, 0)));
            continue;
          }
          const worn = clamp(0.2 + (o.wear ?? 0.3) * noise(y * 0.1 + seed, t * 1.2) * 1.3, 0.18, 0.55);
          const T0p = pos(j, k, dep * worn * 0.5),
            tw = worn * 0.6;
          const top = C.map((q) => lerp3(T0p, q, tw, T0p[2]));
          if (lite) {
            for (let s = 0; s < 4; s++) {
              const s2 = (s + 1) % 4;
              O.quad(put(C[s], s, 0), put(C[s2], s, 0), put(top[s2], s, 1), put(top[s], s, 1));
            }
          } else {
            const root = C.map((q) => lerp3(T0p, q, 0.86, q[2]));
            const sh = C.map((q) => lerp3(T0p, q, tw + 0.14, Math.min(q[2] + dep, T0p[2] - dep * 0.1)));
            const md = C.map((q, s) => lerp3(root[s], sh[s], 0.5));
            for (let s = 0; s < 4; s++) {
              const s2 = (s + 1) % 4;
              O.quad(put(C[s], 4, 0), put(C[s2], 4, 0), put(root[s2], 4, 0), put(root[s], 4, 0));
              const a_ = put(md[s], s, 0.5, sl * 1.15),
                b_ = put(md[s2], s, 0.5, sl * 1.15);
              O.quad(put(root[s], s, 0.1, sl * 1.2), put(root[s2], s, 0.1, sl * 1.2), b_, a_);
              O.quad(a_, b_, put(sh[s2], s, 0.85, sl * 1.1), put(sh[s], s, 0.85, sl * 1.1));
              O.quad(
                put(sh[s], s, 0.9, sl * 0.5),
                put(sh[s2], s, 0.9, sl * 0.5),
                put(top[s2], s, 1, sl * 0.4),
                put(top[s], s, 1, sl * 0.4),
              );
            }
          }
          O.lit(bold ? 0.5 : 0, () => O.quad(...top.map((q) => put(q, 4, 1))));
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
    const root = o.root || 0.02;
    const half = crest / 2,
      span = 0.5 - root - half;
    const M = L.fine ? (n > 60 || L.k < 0.8 ? 4 : 7) : 2;
    const sec = [];
    const prof = (u) => mix(u, u * u, 0.3);
    sec.push([-half, 0]);
    for (let i = 0; i <= M; i++) {
      const u = i / M;
      sec.push([half + span * u, prof(u)]);
    }
    for (let i = M; i >= 0; i--) {
      const u = i / M;
      sec.push([1 - half - span * u, prof(u)]);
    }
    const K = o.lean && O.key ? O.key() : null;
    const NN = P.map((p, j) => nrm(P[Math.max(0, j - 1)], P[Math.min(P.length - 1, j + 1)]));
    const S = sec.length;
    const slope = sec.map((q, i) => {
      const a = sec[Math.max(0, i - 1)],
        b = sec[Math.min(S - 1, i + 1)];
      if (i === 0) return 0;
      if (q[1] === 1) {
        const nb = sec[i - 1][1] === 1 ? b : a;
        return (nb[1] - q[1]) / (nb[0] - q[0] || 1);
      }
      if (q[1] === 0) {
        const nb = sec[i + 1] && sec[i + 1][1] > 0 ? sec[i + 1] : a;
        return (0.5 * (nb[1] - q[1])) / (nb[0] - q[0] || 1);
      }
      return (b[1] - a[1]) / (b[0] - a[0] || 1);
    });
    L.mark(0, dep * 0.15);
    const ph = o.phase || 0;
    O.with(tone ? { id: ID.metal, x: O.s.x + 0.06 } : {}, () => {
      const keep = O.g;
      for (let i = 0; i < n; i++) {
        const gap = o.slit && o.slit(i);
        const wear = 1;
        let prev = null;
        P.forEach((p, j) => {
          const m = mask(p, j),
            [nr, ny] = NN[j],
            Dd = (gap || dep * wear) * m,
            arc = (TAU * Math.max(p.r, 0.2)) / n;
          const cur = new Array(S);
          for (let s = 0; s < S; s++) {
            const [f, d] = sec[s];
            const t = ph + ((i + f) / n) * TAU,
              r = Math.max(0, p.r - nr * Dd * d),
              c = Math.cos(t),
              z = Math.sin(t);
            const q = clamp((slope[s] * Dd) / arc, -3, 3) * (o.tilt || 1);
            let g = tone ? mix(0.85, mix(o.high ?? 1.06, o.low ?? 0.66, d), m) : p.k * (1 - (o.dark || 0) * d * m);
            if (K) {
              const l = Math.hypot(nr * c - z * q, ny, nr * z + c * q) || 1,
                dn =
                  ((nr * c - z * q) / l - nr * c) * K[0] +
                  (ny / l - ny) * K[1] +
                  ((nr * z + c * q) / l - nr * z) * K[2];
              g *= clamp(1 + o.lean * dn, 0.45, 1.9);
            }
            if (gap && o.lean) g *= 0.5;
            O.g = o.glint && d < 0.2 ? o.glint * m : 0;
            cur[s] = O.v(
              r * c,
              p.y - ny * Dd * d,
              r * z,
              nr * c - z * q,
              ny,
              nr * z + c * q,
              t * rmax,
              p.s,
              Math.max(p.e * (1 - d), 0.6 * m * (1 - d)),
              p.ao * (1 - (gap ? 0.7 : 0.35) * d * m),
              g,
            );
          }
          if (prev) for (let s = 0; s < S - 1; s++) O.quad(prev[s], prev[s + 1], cur[s + 1], cur[s]);
          prev = cur;
        });
      }
      O.g = keep;
    });
  }
  function thread(O, r, y0, y1, pitch, o = {}) {
    const len = y1 - y0,
      N = L.fine ? Math.max(o.n || 10, r > 1 ? 48 : r < 0.45 ? 12 : L.k < 0.8 ? 20 : 28) : Math.max(o.n || 10, 14);
    const dep = Math.min(deep(pitch * 0.55, 1.5), r * (O.hero ? 0.4 : 0.35)),
      turns = Math.ceil(len / pitch) + 1,
      tone = O.s.id === ID.thread;
    L.mark(dep * 0.3, dep * 0.15);
    const sec =
      L.fine && r < 0.7 && L.k < 0.8
        ? [
            [0, 1],
            [0.1, 1],
            [0.42, 0],
            [0.58, 0],
            [0.9, 1],
            [1, 1],
          ]
        : L.fine
          ? [
              [0, 1],
              [0.08, 1],
              [0.16, 0.9],
              [0.38, 0.1],
              [0.44, 0],
              [0.56, 0],
              [0.62, 0.1],
              [0.84, 0.9],
              [0.92, 1],
              [1, 1],
            ]
          : [
              [0, 1],
              [0.42, 0],
              [0.58, 0],
              [1, 1],
            ];
    const tip = o.tip ?? 0;
    O.with(tone ? { id: ID.metal } : {}, () => {
      for (let s = 0; s < sec.length - 1; s++) {
        const A = sec[s],
          B = sec[s + 1];
        const sl = ((A[1] - B[1]) * dep) / ((B[0] - A[0]) * pitch);
        let prev = null;
        for (let k = 0; k <= turns * N; k++) {
          const f0 = k / N - 1,
            t = (k / N) * TAU,
            c = Math.cos(t),
            sn = Math.sin(t);
          if (y0 + f0 * pitch > y1 + pitch) break;
          const cur = [A, B].map(([f, d]) => {
            const y = clamp(y0 + (f0 + f) * pitch, y0, y1),
              e = Math.min(y - y0, y1 - y);
            const run = clamp(e / pitch + 0.3);
            let rr = r - dep * d * run;
            if (tip) rr = Math.min(rr, r - tip * Math.max(0, 1 - (y - y0) / (pitch * 0.9)));
            const ny = clamp(-sl, -1.6, 1.6) * 0.8 * run;
            const g = O.hero
              ? mix(1.25, 0.4, d) * (sl > 0.1 ? 0.8 : sl < -0.1 ? 1.1 : 1)
              : tone
                ? mix(1.06, 0.66, d)
                : 1;
            return O.v(rr * c, y, rr * sn, c, ny, sn, t * r, y - y0, d ? 0 : 0.7, mix(1, 0.6, d), g);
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
      y1 = Math.max(...prof.map((p) => p[1])),
      H = O.hero;
    const w = ((o.w ?? R * 0.3) * (H ? 1.2 : 1)) / 2,
      yf = y1 - Math.min(deep(o.dep ?? (y1 - y0) * 0.55, 1.4) * (H ? 1.2 : 1), (y1 - y0) * 0.9);
    let P = read(prof, 60);
    let cut = 0;
    while (cut < P.length - 2 && P[cut + 1].y < yf) cut++;
    const F = pt(P[cut], P[cut + 1], clamp((yf - P[cut].y) / (P[cut + 1].y - P[cut].y || 1)));
    const small = R < 0.75 || L.k < 0.8;
    const N = L.fine
        ? N4(Math.max((o.n || 16) * (small ? 1.6 : 2.2), small ? 16 : 28))
        : N4(R < 0.75 ? 8 : Math.max(12, Math.min(o.n || 16, 16))),
      uv = o.uv || 'around',
      fl = uv === 'flat';
    T0.spin(
      O,
      [
        ...(o.under === false ? [] : [pt(P[0], P[0], 0, { r: 0, ao: 0.6 })]),
        { ...P[0], h: true },
        ...P.slice(1, cut + 1),
        F,
      ],
      { n: N, uv, rmax: R },
    );
    const top0 = [F, ...P.slice(cut + 1)],
      top = [F];
    for (let i = 0; i < top0.length - 1; i++) {
      const a = top0[i],
        b = top0[i + 1],
        pa = top0[Math.max(0, i - 1)],
        nb = top0[Math.min(top0.length - 1, i + 2)],
        len = dist(a, b);
      const k = !L.fine ? 1 : small ? 2 : 3;
      const dir = (u, v) => {
        const l = dist(u, v) || 1;
        return [(v.r - u.r) / l, (v.y - u.y) / l];
      };
      const m0 = dir(pa, b),
        m1 = dir(a, nb);
      for (let j = 1; j < k; j++) {
        const t = j / k,
          h = herm(t, len);
        top.push(
          pt(a, b, t, {
            r: Math.min(R, Math.max(0, h[0] * a.r + h[1] * m0[0] + h[2] * b.r + h[3] * m1[0])),
            y: h[0] * a.y + h[1] * m0[1] + h[2] * b.y + h[3] * m1[1],
          }),
        );
      }
      top.push(b);
    }
    const M = N >> 1,
      bv = Math.min(w * 0.45, (y1 - yf) * 0.3),
      wb = w + bv;
    L.mark(0, bv);
    for (const sg of [1, -1]) {
      let prev = null;
      const E = [],
        Bv = [];
      for (let i = 0; i < top.length; i++) {
        const p = top[i];
        let { r, y } = p,
          last = false;
        if (r <= wb * 1.02) {
          const q = top[i - 1];
          if (!q) break;
          y = mix(q.y, y, clamp((q.r - wb * 1.02) / (q.r - r || 1)));
          r = wb * 1.02;
          last = true;
        }
        const [nr, ny] = nrm(top[Math.max(0, i - 1)], top[Math.min(top.length - 1, i + 1)]),
          th = Math.asin(clamp(wb / r, 0, 1));
        const cur = range(M + 1, (k) => {
          const an = th + ((Math.PI - 2 * th) * k) / M,
            c = Math.cos(an),
            s = Math.sin(an) * sg;
          const edge = H && (k === 0 || k === M);
          O.g = H ? (edge ? 0.9 : i === 1 ? 0.7 : 0.1) : 0;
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
            H && !i ? 0.8 : 1,
          );
          O.g = 0;
          return v;
        });
        const x = r * Math.cos(th),
          d = Math.min(bv, (y - yf) * 0.5),
          x2 = Math.sqrt(Math.max(0, r * r - w * w)) * (i ? 0.98 : 1);
        O.g = H ? 0.9 : 0;
        Bv.push(
          [
            [-x, y, wb],
            [x, y, wb],
            [-x2, y - d, w],
            [x2, y - d, w],
          ].map(([X, Y, Z]) => O.v(X, Y, sg * Z, 0, 0.7, -sg * 0.7, X, sg * Z, 0.8, 1, 1.1)),
        );
        O.g = 0;
        E.push(
          [-x2, x2].map((X) =>
            O.v(X, y - d, sg * w, 0, 0.25, -sg, X, y, 0.4, i ? 0.85 : 0.6, H ? (i ? 0.9 : 0.5) : 0.8),
          ),
        );
        O.strip(prev, cur);
        prev = cur;
        if (last) break;
      }
      for (let i = 1; i < E.length; i++) {
        O.strip(E[i - 1], E[i]);
        O.quad(Bv[i - 1][0], Bv[i][0], Bv[i][2], Bv[i - 1][2]);
        O.quad(Bv[i - 1][1], Bv[i][1], Bv[i][3], Bv[i - 1][3]);
      }
      const e = Bv[Bv.length - 1];
      O.quad(e[0], e[1], e[3], e[2]);
    }
    const x = Math.sqrt(Math.max(0, F.r * F.r - w * w));
    O.quad(
      ...[
        [-x, -w],
        [x, -w],
        [x, w],
        [-x, w],
      ].map(([a, b]) => O.v(a, yf, b, 0, 1, 0, a, b, 0, 0.35, H ? 0.25 : 0.45)),
    );
  }
  function screw(O, rs, y0, ys, head, o = {}) {
    if (o.shank !== false) {
      const pitch = Math.max(0.4, rs * 0.8);
      T0.spin(
        O,
        read([
          [0, y0],
          [rs * 0.7, y0],
          [rs * 0.75, y0 + pitch * 0.5],
          [rs * 0.75, ys],
        ]),
        { n: P_(12, 8) },
      );
      thread(O, rs, y0, ys, pitch, { n: 10, tip: rs * 0.25 });
    }
    slotted(O, head, o);
  }
  const cheese = (r, y, h, round) => T0.cheese(r, y, h, round);
  const half = (Q) => [
    ...Q,
    ...Q.slice(1, -1)
      .reverse()
      .map(([f, h]) => [1 - f, h]),
  ];
  const TEETH = {
    gear: half([
      [0, 0],
      [0.2, 0.08],
      [0.28, 0.45],
      [0.36, 0.84],
      [0.5, 1],
    ]),
    leaf: half([
      [0, 0],
      [0.24, 0.1],
      [0.3, 0.5],
      [0.37, 0.9],
      [0.5, 1],
    ]),
    wolf: [
      [0, 0],
      [0.3, 0.18],
      [0.58, 0.52],
      [0.8, 1],
      [0.88, 1],
      [0.92, 0.15],
    ],
  };
  function smooth(Q, k, closed) {
    if (k < 2) return Q;
    const n = Q.length,
      at = (i) => {
        const p = Q[(i + n) % n];
        return [p[0] + Math.floor(i / n), p[1]];
      },
      out = [];
    for (let i = 0; i < n; i++) {
      const a = at(i - 1),
        b = at(i),
        c = at(i + 1),
        d = at(i + 2);
      out.push(b);
      if (!closed && i >= 3) continue;
      const l = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const tan = (u, v) => {
        const x = v[0] - u[0],
          y = v[1] - u[1],
          m = Math.hypot(x, y) || 1;
        return [x / m, y / m];
      };
      const m0 = tan(a, c),
        m1 = tan(b, d);
      for (let j = 1; j < k; j++) {
        const h = herm(j / k, l);
        out.push([
          clamp(h[0] * b[0] + h[1] * m0[0] + h[2] * c[0] + h[3] * m1[0], b[0], c[0]),
          clamp(h[0] * b[1] + h[1] * m0[1] + h[2] * c[1] + h[3] * m1[1]),
        ]);
      }
    }
    return out;
  }
  function gear(O, r, n, dep, ri, y0, y1, o = {}) {
    const th = y1 - y0,
      pitch = ((TAU * r) / n) * scaleOf(O.M),
      wolf = o.kind === 'wolf',
      H = O.hero;
    dep = Math.min(deep(dep * (H ? 1.25 : 1), 1.5), Math.max(dep, (r - ri) * 0.6));
    const fine = L.fine,
      big = pitch * L.k;
    const per = smooth(TEETH[o.kind || 'gear'], fine ? (big > 1 ? 3 : big > 0.5 ? 2 : 1) : 1, !wolf);
    L.mark(dep * 0.1, dep * 0.08);
    const root = r - dep,
      bv = Math.min((o.bv ?? 0.12) * (H ? 1.5 : 1) * 1.15, th * 0.3, dep * 0.3),
      sh = o.shift || 0,
      tilt = o.tilt || 0;
    const pts = [];
    for (let i = 0; i < n; i++)
      for (const [f, h] of per) {
        const a = ((i + f + sh) / n) * TAU;
        pts.push([Math.cos(a), Math.sin(a), root + dep * h, h]);
      }
    const m = pts.length,
      web = root - ri,
      rec = o.recess && web > 0.8 ? Math.min(deep(o.recess * (H ? 1.5 : 1), 1.8), th * 0.45) : 0;
    let r0 = o.inner ? ri + bv : ri;
    const seg = N4(clamp(n * (fine ? 2 : 1), 24, fine ? 128 : 64));
    if (rec) {
      const a = ri + web * 0.35,
        b = root - Math.max(0.3, web * 0.25);
      T0.spin(
        O,
        read(
          [
            [b, y1, 0.6],
            [b - rec * (H ? 0.5 : 1), y1 - rec, 0, 0.7, H ? 0.6 : 1],
            [a + rec, y1 - rec, 0, 0.75, H ? 0.85 : 1],
            [a, y1, 0.6, 1, H ? 1.15 : 1],
            [r0, y1],
          ],
          30,
        ),
        { n: seg, uv: 'flat' },
      );
      r0 = b;
    }
    const fan = root - bv - r0 > dep * 1.5,
      rb = fan ? root - bv - dep * 0.3 : r0;
    const X = pts.map(([c, s, q]) => [c * q, s * q]);
    const N = pts.map((_, i) => {
      const a = X[(i + m - 1) % m],
        b = X[(i + 1) % m],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    });
    const E = pts.map(([c, s, q, h]) => {
      const rr = q - bv;
      return O.v(c * rr, y1, s * rr, c * tilt, 1, s * tilt, c * rr, s * rr, o.e ?? 0.3, 1, H ? mix(0.72, 1.15, h) : 1);
    });
    if (fan) {
      const Ln = per.length,
        I = range(n, (i) => {
          const [c, s] = pts[i * Ln];
          return O.v(c * r0, y1, s * r0, 0, 1, 0, c * r0, s * r0, 0, o.aoIn ?? 1);
        });
      for (let i = 0; i < n; i++) {
        const A = I[i],
          B = I[(i + 1) % n];
        for (let j = 0; j < Ln; j++) O.t(j < Ln / 2 ? A : B, E[i * Ln + j], E[(i * Ln + j + 1) % m]);
        O.t(A, E[i * Ln + Math.ceil(Ln / 2)], B);
      }
    } else
      O.strip(
        pts.map(([c, s]) => O.v(c * rb, y1, s * rb, 0, 1, 0, c * rb, s * rb, 0, o.aoIn ?? 1)),
        E,
        true,
      );
    const aoB = o.aoB ?? 0.7;
    let B1 = null;
    if (bv) {
      if (H) O.g = 0.6;
      const steps = fine ? 2 : 1;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps,
          a = (t * Math.PI) / 2,
          d = bv * (1 - mix(t, Math.sin(a), 0.5)),
          dy = bv * mix(t, 1 - Math.cos(a), 0.5);
        const nh = mix(0.6, 1, t),
          ny = mix(0.8, 0.5, t);
        const cur = pts.map(([c, z, q, h], i) => {
          const rr = q - d;
          return O.v(
            c * rr,
            y1 - dy,
            z * rr,
            N[i][0] * nh,
            ny,
            N[i][1] * nh,
            X[i][0],
            X[i][1],
            mix(0.8, 1, t),
            1 - 0.2 * (1 - h) * t,
          );
        });
        O.strip(B1, cur, true);
        B1 = cur;
      }
      O.g = 0;
    }
    const W0 = (i, [nx, nz]) =>
      O.v(X[i][0], y0, X[i][1], nx, 0.2, nz, X[i][0], X[i][1] + th, 0.4, aoB * (0.7 + 0.3 * pts[i][3]), H ? 0.6 : 1);
    const W1 = (i, [nx, nz]) =>
      O.v(X[i][0], y1 - bv, X[i][1], nx, 0.45, nz, X[i][0], X[i][1], 1, 1, H ? mix(0.6, 1.1, pts[i][3]) : 1);
    if (wolf) {
      const L0 = pts.map((_, i) => W0(i, N[i])),
        L1 = bv ? B1 : pts.map((_, i) => W1(i, N[i]));
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        if (pts[j][3] < pts[i][3] - 0.5) {
          const l = Math.hypot(X[j][0] - X[i][0], X[j][1] - X[i][1]) || 1,
            f = [(X[j][1] - X[i][1]) / l, (X[i][0] - X[j][0]) / l];
          O.quad(W0(i, f), W0(j, f), W1(j, f), W1(i, f));
        } else O.quad(L0[i], L0[j], L1[j], L1[i]);
      }
    } else
      O.strip(
        pts.map((_, i) => W0(i, N[i])),
        bv ? B1 : pts.map((_, i) => W1(i, N[i])),
        true,
      );
    if (o.inner)
      T0.spin(
        O,
        read(
          [
            [ri + bv, y1, 0.8],
            [ri, y1 - bv, 0.5, 0.9],
            [ri, y0, 0, 0.55],
          ],
          60,
        ),
        { n: seg, uv: 'flat' },
      );
  }
  function spoke(O, a, b, wa, wb, y0, y1, flare = 1.8, o = {}) {
    const k = L.fine ? (L.k < 0.8 ? 12 : 16) : O.hero ? 10 : 7,
      S = range(k + 1, (i) => {
        const u = 0.5 - 0.5 * Math.cos((i / k) * Math.PI),
          f = (1 - sstep(0, 0.3, u)) ** 2.2 + sstep(0.72, 1, u) ** 2.2;
        return [mix(a, b, u), Math.max(0.2, mix(wa, wb, u)) * (1 + (flare - 1) * f)];
      });
    plate(O, [...S.map(([x, w]) => [x, -w]), ...S.reverse().map(([x, w]) => [x, w])], y0, y1, {
      ch: Math.min((y1 - y0) * 0.28, 0.2, wb * 0.4),
      k: 1,
      flat: true,
      aoB: 0.7,
      plainTop: true,
      ...o,
    });
  }
  function bore(O, x, y, z, r, dep, o = {}) {
    const sink = Math.min(
        Math.max(o.sink ?? 0, r * 0.5),
        deep(o.sink ?? Math.min(r * 0.3, dep * 0.4), 1.8) * (O.hero ? 1.3 : 1),
      ),
      n = o.n || 16,
      ri = r - sink,
      fr = o.step ? ri * 0.55 : ri;
    L.mark(0, sink * 0.2);
    O.at(T(x, y, z), () => {
      const metal = metalOf(O);
      const prof = o.step
        ? [
            [r, 0, 1, 1],
            [r - sink * 0.3, -sink * 0.15, 0.8, 0.95, 0.9],
            [ri, -sink, 0.3, 0.85, 0.6],
            [ri, -dep * 0.45, 0, 0.55, 0.4],
            [fr + (ri - fr) * 0.2, -dep * 0.45, 0.3, 0.5, 0.5],
            [fr, -dep * 0.45 - (ri - fr) * 0.2, 0, 0.45, 0.35],
            [fr, -dep, 0, 0.25, 0.3],
          ]
        : [
            [r, 0, 1, 1],
            [r - sink * 0.35, -sink * 0.2, 0.8, 0.95, o.floor ? 1 : 0.9],
            [ri, -sink, 0.3, 0.85, o.floor ? 1 : 0.6],
            [ri, -dep, 0, o.floor ? 0.6 : 0.3, o.floor ? 0.85 : 0.3],
          ];
      if (O.hero) {
        prof[0][4] = 1.15;
        for (let i = 1; i < prof.length; i++) prof[i][4] *= 0.8;
      }
      const go = () => T0.spin(O, read(prof, 30), { n, uv: 'flat', rmax: r });
      if (o.mat) O.with(o.mat, go);
      else go();
      if (L.fine && metal && !o.floor && !o.step && r > 0.6 && dep > 0.5 && L.k >= 0.8) {
        const pitch = clamp(ri * 0.4, 0.25, 0.5),
          len = Math.min(dep - sink, pitch * 5),
          M = 16,
          turns = Math.ceil(len / pitch);
        let prev = null;
        for (let k = 0; k <= turns * M; k++) {
          const t = (k / M) * TAU,
            c = Math.cos(t),
            s = Math.sin(t),
            yy = -sink - (k / M) * pitch;
          const cur = [
            [0, 0],
            [0.5, 0.12],
            [1, 0],
          ].map(([f, d]) =>
            O.v(
              ri * (1 - d) * c,
              Math.max(-dep, yy - f * pitch),
              ri * (1 - d) * s,
              -c,
              f < 0.5 ? 0.8 : f > 0.5 ? -0.6 : 0.3,
              -s,
              ri * c,
              ri * s,
              0,
              0.5,
              d ? 0.75 : 0.4,
            ),
          );
          O.strip(prev, cur);
          prev = cur;
        }
      }
      O.with(o.floor ? {} : DARK, () =>
        T0.spin(
          O,
          read([
            [fr, -dep, 0, 0.6, 0.85],
            [0, -dep, 0, 0.8, 0.9],
          ]),
          { n, uv: 'flat' },
        ),
      );
    });
  }
  function slabs(O, F, y, ax, az, period, cuts, f, o = {}) {
    const [ou, ov] = o.off || [0, 0],
      ao = o.ao ?? 1;
    const U = (p) => (p[0] + ou) * ax + (p[1] + ov) * az,
      V = (p) => -(p[0] + ou) * az + (p[1] + ov) * ax;
    const clip = (poly, s, keep) => {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i],
          b = poly[(i + 1) % poly.length],
          da = (a[2] - s) * keep,
          db = (b[2] - s) * keep;
        if (da >= 0) out.push(a);
        if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
          const t = da / (da - db);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, s]);
        }
      }
      return out;
    };
    const Q = F.pts.map((p) => [p[0], p[1], U(p)]);
    const along = o.along || 0;
    for (let t = 0; t < F.tris.length; t += 3) {
      const tri = [Q[F.tris[t]], Q[F.tris[t + 1]], Q[F.tris[t + 2]]];
      const lo = Math.min(tri[0][2], tri[1][2], tri[2][2]),
        hi = Math.max(tri[0][2], tri[1][2], tri[2][2]);
      for (let k = Math.floor(lo / period); k * period < hi; k++) {
        for (let s = 0; s < cuts.length; s++) {
          const s0 = (k + cuts[s]) * period,
            s1 = (k + (s + 1 < cuts.length ? cuts[s + 1] : 1)) * period;
          if (s1 <= lo || s0 >= hi) continue;
          let poly = clip(clip(tri, s0, 1), s1, -1);
          if (poly.length < 3) continue;
          const emit = (pl) => {
            const ids = pl.map((p) => {
              const [d, su, sv, tone] = f((p[2] - k * period) / period, V(p), s, k, p[0], p[1]);
              return O.v(p[0], y - d, p[1], -ax * su + az * sv, 1, -az * su - ax * sv, p[0], p[1], 0, ao, tone);
            });
            for (let i = 1; i < ids.length - 1; i++) O.t(ids[0], ids[i], ids[i + 1]);
          };
          if (along) {
            const R = poly.map((p) => [p[0], p[1], V(p)]);
            const v0 = Math.min(...R.map((p) => p[2])),
              v1 = Math.max(...R.map((p) => p[2]));
            for (let j = Math.floor(v0 / along); j * along < v1; j++) {
              const pl = clip(clip(R, j * along, 1), (j + 1) * along, -1);
              if (pl.length >= 3) emit(pl.map((p) => [p[0], p[1], U(p)]));
            }
          } else emit(poly);
        }
      }
    }
  }
  function geneva(O, F, y, th, ao) {
    const d = Math.min(0.03, th * 0.04),
      off = uvOff(O);
    L.mark(d * 2, d);
    slabs(
      O,
      F,
      y,
      0.8,
      0.6,
      1.8,
      L.fine ? [0, 0.1, 0.35, 0.65, 0.9] : [0, 0.1, 0.5, 0.9],
      (u, v, s, k) => {
        const alt = ((k % 2) + 2) % 2 ? 1 : -1,
          last = L.fine ? 4 : 3;
        if (s === 0) return [d * (1 - u / 0.1), -0.12, 0, 0.95 + (0.03 * u) / 0.1];
        if (s === last) {
          const w = (u - 0.9) / 0.1;
          return [d * w, 0.12, 0, 1.02 - 0.06 * w];
        }
        const c = u - 0.5,
          arc = L.fine ? Math.sin((v + 1.6 * u * u) * 2.6) : 0;
        return [
          d * 0.3 * (1 - 4 * c * c) + d * 0.1 * arc,
          c * 0.15,
          0.02 * arc,
          1.0 + c * 0.08 + alt * 0.04 + 0.01 * arc,
        ];
      },
      { off, ao, along: L.fine ? (L.k < 0.8 ? 1.2 : 0.6) : 0 },
    );
  }
  function perlage(O, F, y, th, ao) {
    if (!L.fine) return C0.cap(O, F, y, 1, ao);
    const d = Math.min(0.03, th * 0.04),
      off = uvOff(O),
      g = L.k < 0.8 ? 0.4 : 0.27;
    L.mark(d, d);
    grid(
      O,
      F,
      y,
      g,
      (x, z, res) => {
        const qx = (x + off[0]) / 1.6,
          qz = (z + off[1]) / 1.6,
          row = Math.floor(qz);
        let bx = 0,
          bz = 0,
          hit = false;
        for (let j = 1; j >= -1 && !hit; j--) {
          const rr = row + j,
            sx = (((rr % 2) + 2) % 2) * 0.5;
          for (let i = 1; i >= -1; i--) {
            const cx = Math.floor(qx - sx) + i + 0.5 + sx,
              ex = qx - cx,
              ez = qz - rr - 0.5;
            if (ex * ex + ez * ez < 0.8) {
              bx = ex;
              bz = ez;
              hit = true;
              break;
            }
          }
        }
        const r = Math.hypot(bx, bz) / 0.9;
        res[0] = d * (1 - r * r);
        res[1] = -bx * 0.1;
        res[2] = -bz * 0.1;
        res[3] = 1.03 - 0.06 * r * r;
      },
      ao,
    );
  }
  function ground(O, F, y, th, ao) {
    const d = Math.min(0.025, th * 0.04);
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const p of F.pts) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[1]);
      z1 = Math.max(z1, p[1]);
    }
    const ax = x1 - x0 > z1 - z0 ? 0 : 1;
    L.mark(0, d);
    slabs(
      O,
      F,
      y,
      ax,
      1 - ax,
      0.9,
      [0, 0.5],
      (u, v, s, k) => {
        const a = 0.6 + 0.8 * hash(k, 7.1),
          c = u - 0.5;
        return [d * 0.6 * a * (1 - 4 * c * c), -c * 0.08 * a, 0, 1 + (hash(k, 3.3) - 0.5) * 0.05];
      },
      { ao },
    );
  }
  function grid(O, F, y, g, f, ao = 1, uv) {
    const memo = new Map(),
      res = [0, 0, 0, 1];
    const vert = (x, z) => {
      const key = Math.round(x * 2000) * 1e6 + Math.round(z * 2000);
      let v = memo.get(key);
      if (v !== undefined) return v;
      res[0] = 0;
      res[1] = 0;
      res[2] = 0;
      res[3] = 1;
      f(x, z, res);
      const t = uv ? uv(x, z) : null;
      v = O.v(x, y - res[0], z, res[1], 1, res[2], t ? t[0] : x, t ? t[1] : z, res[4] || 0, ao * (res[5] ?? 1), res[3]);
      res[4] = 0;
      res[5] = 1;
      memo.set(key, v);
      return v;
    };
    const clip = (poly, c, s, keep) => {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i],
          b = poly[(i + 1) % poly.length],
          da = (a[c] - s) * keep,
          db = (b[c] - s) * keep;
        if (da >= 0) out.push(a);
        if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
          const t = da / (da - db),
            p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          p[c] = s;
          out.push(p);
        }
      }
      return out;
    };
    for (let t = 0; t < F.tris.length; t += 3) {
      const tri = [F.pts[F.tris[t]], F.pts[F.tris[t + 1]], F.pts[F.tris[t + 2]]];
      const x0 = Math.floor(Math.min(tri[0][0], tri[1][0], tri[2][0]) / g),
        x1 = Math.floor(Math.max(tri[0][0], tri[1][0], tri[2][0]) / g);
      for (let i = x0; i <= x1; i++) {
        const col = clip(clip(tri, 0, i * g, 1), 0, (i + 1) * g, -1);
        if (col.length < 3) continue;
        let lo = 1e9,
          hi = -1e9;
        for (const p of col) {
          lo = Math.min(lo, p[1]);
          hi = Math.max(hi, p[1]);
        }
        for (let j = Math.floor(lo / g); j * g < hi; j++) {
          const pl = clip(clip(col, 1, j * g, 1), 1, (j + 1) * g, -1);
          if (pl.length < 3) continue;
          const ids = pl.map((p) => vert(p[0], p[1]));
          for (let k = 1; k < ids.length - 1; k++) O.t(ids[0], ids[k], ids[k + 1]);
        }
      }
    }
  }
  const area = (P) => {
    let a = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) / 2;
  };
  function soften(P, o = {}) {
    if (!L.fine) return C0.soften(P, o);
    return C0.soften(P, { ...o, k: Math.max(o.k ?? 2, 4), step: (o.step ?? 1) * 0.5, long: o.long ? o.long * 0.6 : 0 });
  }
  function plate(O, P0, y0, y1, o = {}) {
    const P = C0.orient(P0),
      n = P.length,
      { en, vn } = C0.norms(P),
      th = y1 - y0,
      id = idOf(O);
    const crisp = O.hero && o.flat && !o.chip;
    const ch = Math.min((o.ch ?? 0.2) * (crisp ? deep(o.wide ?? 1.35, 1.6) : 1) * 1.1, th * (crisp ? 0.5 : 0.45)),
      both = o.both && ch > 0;
    const k = ch > 0 ? (L.fine ? (crisp ? 3 : Math.max(3, (o.k ?? 2) + 1)) : crisp ? 1 : Math.max(2, o.k ?? 2)) : 0;
    const uv = o.swap ? (p) => [p[1], p[0]] : (p) => p;
    const chip = P.map((p) => (o.chip ? o.chip(p[0], p[1]) : 0));
    const off = (q, d) => [P[q][0] - vn[q][0] * d * vn[q][2], P[q][1] - vn[q][1] * d * vn[q][2]];
    const A = area(P);
    const inner = P.map((_, i) => off(i, ch + chip[i]));
    const holes = (o.holes || []).map((h) => ({
      ...h,
      n: L.fine ? N4(Math.max(h.n || 0, O.seg(h.r, 16, 32))) : h.n || O.seg(h.r, 12, 24),
    }));
    const F = C0.fill(inner, holes);
    const ao = o.ao ?? 1;
    if (o.top) o.top(F);
    else if (!o.swap && !O.uvf && id === 6 && A > 8) geneva(O, F, y1, th, ao);
    else if (!o.swap && !O.uvf && id === 17 && A > 12 && A < 400) perlage(O, F, y1, th, ao);
    else if (!o.swap && !O.uvf && (id === 2 || id === 5) && A > 10 && A < 400 && L.fine && !o.plainTop)
      ground(O, F, y1, th, ao);
    else C0.cap(O, F, y1, 1, ao, 0, uv);
    if (o.bottom) C0.cap(O, F, y0, -1, 0.6, 0, uv);
    for (const h of F.holes)
      bore(O, h.x, y1, h.z, h.r, Math.min(h.dep ?? th * 0.8, th * 0.95), { ...h, mat: h.mat || o.edge });
    const cc = 0.766,
      yb = both ? y0 + ch : y0,
      aoB = o.aoB ?? 1,
      yt = (i) => y1 - ch - chip[i] * 0.8;
    const soft = P.map((_, i) => {
      const a = en[(i + n - 1) % n],
        b = en[i];
      return a[0] * b[0] + a[1] * b[1] > cc;
    });
    const acc = [0];
    for (let i = 0; i < n; i++) acc.push(acc[i] + Math.hypot(P[(i + 1) % n][0] - P[i][0], P[(i + 1) % n][1] - P[i][1]));
    const around = (col) => {
      let prev = col(0, soft[0] ? vn[0] : en[0], 0);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (i && !soft[i]) prev = col(i, en[i], acc[i]);
        const cur = col(j, soft[j] ? vn[j] : en[i], acc[i + 1]);
        O.strip(prev, cur);
        prev = cur;
      }
    };
    const W = o.wall || [
      [0, 0],
      [1, 0, 1, 0.2],
    ];
    around((q, nn, u) =>
      W.map(([t, d, a_ = 1, e = 0.1]) => {
        const y = mix(yb, yt(q), t),
          [x, z] = off(q, d);
        return O.v(x, y, z, nn[0], 0, nn[1], u, y, e, mix(aoB, 1, t) * a_, crisp ? mix(0.55, 0.8, t) : 1);
      }),
    );
    if (!k) return F;
    const bevel = (sg) =>
      around((q, nn, u) =>
        range(k + 1, (s) => {
          const t = s / k,
            a = (t * Math.PI) / 2,
            c = sg > 0 ? ch + chip[q] : ch,
            cv = sg > 0 ? ch + chip[q] * 0.8 : ch,
            fl = crisp ? 0.3 : o.flat ? 0.35 : 1;
          const f = mix(t, 1 - Math.cos(a), fl),
            g = mix(t, Math.sin(a), fl),
            an = crisp ? mix(0.85, a, k > 1 ? 0.25 : 0) : o.flat ? mix(Math.PI / 4, a, 0.5) : a,
            [x, z] = off(q, c * f);
          return O.v(
            x,
            sg > 0 ? y1 - cv + cv * g : y0 + cv - cv * g,
            z,
            nn[0] * Math.cos(an),
            sg * Math.sin(an),
            nn[1] * Math.cos(an),
            u,
            c * t,
            1,
            1,
          );
        }),
      );
    const go = () => {
      if (crisp && O.hero) O.lit(o.glint ?? 1, () => bevel(1));
      else bevel(1);
      if (both) bevel(-1);
    };
    if (o.edge) O.with(o.edge, go);
    else go();
    L.mark(0, ch * 0.1);
    return F;
  }
  function ribbon(O, path, w, y0, y1, o = {}) {
    const S = C0.along(
        path.map((p) => [p[0], (y0 + y1) / 2, p[1]]),
        ((o.step ?? 1) / O.q) * (L.fine ? 0.5 : 1),
        (o.max ?? 180) * (L.fine ? (L.k < 0.8 ? 1.6 : 2.2) : 1),
      ),
      b = (y1 - y0) / 2;
    L.mark(0, 0.03);
    C0.sweep(
      O,
      S,
      (s) => {
        const a = (typeof w === 'function' ? w(s.t) : w) / 2,
          H = O.hero,
          c = Math.min(a * 0.7, b * 0.6, H ? 0.3 : 0.15);
        const lo = H ? 0.5 : 1,
          mid = H ? 0.75 : 1,
          hi = H ? 1.35 : 1,
          g = H ? 1 : 0,
          e = H ? 1 : 0.8;
        return [
          [a, -b, 0, 0, H ? 0.5 : 0.55, lo],
          [a, b - c, H ? 1 : 0, 0.3, 0.9, mid],
          [a - c * 0.3, b - c * 0.3, 0, e, 1, hi, g],
          [a - c, b, H ? 1 : 0, e, 1, hi, g],
          [-a + c, b, H ? 1 : 0, e, 1, hi, g],
          [-a + c * 0.3, b - c * 0.3, 0, e, 1, hi, g],
          [-a, b - c, H ? 1 : 0, 0.3, 0.9, mid],
          [-a, -b, 0, 0, H ? 0.5 : 0.55, lo],
        ];
      },
      { open: true },
    );
  }
  function pipe(O, path, r, o = {}) {
    if (!L.fine) return C0.pipe(O, path, r, o);
    return C0.pipe(O, path, r, {
      ...o,
      n: Math.round((o.n || 10) * 1.5),
      step: (o.step ?? (o.twist && typeof r === 'number' ? Math.max(0.4, r * 1.1) : 1.2)) * 0.5,
      max: (o.max ?? 200) * 2,
    });
  }
  function forms() {
    function jewel(O, r, ro, h, hs, stone) {
      const n = L.fine ? N4(O.seg(ro, 20, 36)) : 20,
        H = O.hero,
        G = (g) => (H ? g : 0),
        K = (k) => (H ? k : 1),
        w = ro - r;
      L.mark(0, 0.03);
      T0.spin(
        O,
        read(
          [
            [ro, -0.1, 0, 0.6, K(0.6)],
            [ro, h * 0.5, 1, 1, 1, G(1)],
            [ro - w * 0.1, h * 0.82, 1, 1, K(1.1), G(1)],
            [ro - w * 0.25, h, 0.8, 1, K(1.1), G(1)],
            [r + w * 0.58, h, 0.5, 1, 1, G(0.5)],
            [r + w * 0.5, h * 0.8, 0, 0.7, K(0.6)],
            [r + w * 0.42, h, 0.5, 1, 1, G(0.5)],
            [r + w * 0.2, h * 0.5, 0, 0.6, K(0.5)],
            [r + w * 0.08, h * 0.68, 0.8, 1, K(1.1), G(0.6)],
            [r, h * 0.65, 0.8, 1, K(1.1), G(0.6)],
            [r * 0.95, h * 0.2, 0, 0.5, K(0.5)],
          ],
          30,
        ),
        { n, uv: 'flat' },
      );
      stone();
      const pr = [
        [r, hs * 0.2, 0, 1, K(0.6)],
        [r * 0.95, hs * 0.6, 0, 1, K(1)],
        [r * 0.88, hs * 0.9, 0, 1, K(1.3)],
        [r * 0.78, hs, 0, 1, K(1.4)],
        [r * 0.68, hs, 0, 1, K(1.4)],
      ];
      const J = L.fine ? 6 : 3;
      for (let i = 1; i <= J; i++) {
        const u = i / J;
        pr.push([mix(r * 0.68, r * 0.13, u), hs * (0.1 + 0.9 * Math.pow(1 - u, 1.8)), 0, 1, K(mix(1.3, 0.5, u))]);
      }
      pr.push([r * 0.1, -0.1]);
      T0.spin(O, read(pr, 50), { n, uv: 'flat' });
      O.with(DARK, () =>
        T0.spin(
          O,
          read([
            [r * 0.1, -0.1],
            [0, -0.1],
          ]),
          { n: 12 },
        ),
      );
    }
    const head = (O, r, y, h, o = {}) => slotted(O, cheese(r, y, h, O.hero && r > 0.8), { under: false, ...o });
    function hollow(O, R, y, o = {}) {
      const n = o.n || O.seg(R, 32, 80),
        d = deep((o.d ?? 0.2) * (O.hero ? 1.2 : 1), 2),
        ao = (t) => mix(o.ao0 ?? 1, o.ao1 ?? 0.8, t),
        P = [];
      const at = (t, dd = 0, e = 0, k = 1, a = 1) => P.push([R * t, y(t) - dd, e, ao(t) * a, k]);
      const w = ((o.w || 0.4) * (O.hero ? 1.15 : 1)) / R,
        K = L.fine ? 28 : 16;
      const run = (t0, t1) => {
        const m = Math.max(1, Math.round(K * (t0 - t1) * 1.5));
        for (let i = 0; i < m; i++) at(mix(t0, t1, i / m));
      };
      const ring = (t) => {
        at(t + w, 0, 0.5);
        at(t, d, 0, 0.8, 0.75);
        at(t - w, 0, 0.5);
      };
      const g = o.ring || 0.82;
      run(1, g + w);
      ring(g);
      run(g - w * 2, 0.45 + w);
      ring(0.45);
      run(0.45 - w * 2, 0);
      at(0);
      L.mark(0.05, 0.04);
      O.lit(-1, () => {
        T0.spin(O, read(P, 30), { n: L.fine ? N4(Math.max(n, Math.min(160, R * 10))) : n, uv: 'flat' });
        marks(O, R, y, g, o.mark || R * 0.06);
      });
    }
    function marks(O, R, y, g, s) {
      for (let i = -1; i <= 1; i++) {
        const x = i * s * 2.8,
          z = (R * (g + 0.45)) / 2,
          Y = (a, b) => y(Math.hypot(a, b) / R) + 0.02;
        const R2 = i ? C0.rrRing(x, z, s, s * 0.8, s * 0.3, 4) : C0.rrRing(x, z, s * 1.1, s * 1.1, s * 1.1, 6);
        let prev = null;
        for (const [dd, dy, nh, ny, k] of [
          [-s * 0.2, 0, 0, 1, 1],
          [-s * 0.08, s * 0.05, -0.3, 0.95, 1.03],
          [0, s * 0.08, -0.4, 0.9, 1.05],
          [s * 0.12, s * 0.06, 0.3, 0.95, 0.95],
          [s * 0.25, 0.01, 0.5, 0.8, 0.8],
        ]) {
          const cur = R2(dd).map(([a, b, nx, nz]) =>
            O.v(a, Y(a, b) + dy, b, -nx * nh, ny, -nz * nh, a, b, 0.5, k < 1 ? 0.7 : 1, k),
          );
          O.strip(prev, cur, true);
          prev = cur;
        }
        const c = O.v(x, Y(x, z) + 0.01, z, 0, 1, 0, x, z, 0, 0.85, 0.85);
        prev.forEach((v, j) => O.t(c, v, prev[(j + 1) % prev.length]));
      }
    }
    function coined(O, P, ya, yb, o = {}) {
      const cut = (y) => {
        let i = 0;
        while (i < P.length - 2 && !(P[i].y <= y && P[i + 1].y >= y && P[i + 1].y > P[i].y)) i++;
        const a = P[i],
          b = P[i + 1],
          t = clamp((y - a.y) / (b.y - a.y || 1));
        return [i, { ...a, r: mix(a.r, b.r, t), y, s: mix(a.s, b.s, t), h: true, e: 0.6 }];
      };
      const [i, A] = cut(ya),
        [j, B] = cut(yb);
      if (j < i) return spin(O, P, o);
      const mid = [A, ...P.slice(i + 1, j + 1).filter((p) => p.y > ya + 0.05 && p.y < yb - 0.05), B];
      const r = Math.max(...mid.map((p) => p.r)),
        dep = o.dep ?? 0.3,
        e = Math.min(0.25, (yb - ya) * 0.2);
      const lerp = (p, q) => {
        const t = e / (q.y - p.y || 1);
        return t < 0.9 ? [{ ...p, r: mix(p.r, q.r, t), y: mix(p.y, q.y, t) }] : [];
      };
      const M = [
        mid[0],
        ...lerp(mid[0], mid[1]),
        ...mid.slice(1, -1),
        ...lerp(mid[mid.length - 1], mid[mid.length - 2]),
        mid[mid.length - 1],
      ];
      const plain = (Q) =>
        o.calm ? O.lit(-1, () => spin(O, Q, { ...o, rmax: o.rmax || r })) : spin(O, Q, { ...o, rmax: o.rmax || r });
      plain([...P.slice(0, i + 1), A]);
      flutes(O, M, {
        count: o.count || Math.round((TAU * r) / (o.pitch || 1.1)),
        dep: O.hero ? dep * 1.15 : dep,
        crest: 0.3,
        dark: (o.dark ?? 0.25) * (O.hero ? 1.2 : 1),
        ...(O.hero ? { root: 0.06, lean: 0.8, glint: 0.3 } : {}),
        mask: (p, k) => (k === 0 || k === M.length - 1 ? 0 : 1),
        ...(o.fl || {}),
      });
      plain([B, ...P.slice(j + 1)]);
    }
    function blade(O, poly, y0, y1) {
      const prof = poly.filter((p) => p[1] <= 1e-6).map((p) => [p[0], Math.max(0.03, -p[1])]);
      const S = [],
        k = L.fine ? 4 : 2;
      prof.forEach((p, i) => {
        const q = prof[i + 1];
        S.push(p);
        if (q) for (let j = 1; j < k; j++) S.push([mix(p[0], q[0], j / k), mix(p[1], q[1], j / k)]);
      });
      const th = y1 - y0,
        H = O.hero,
        g = (v) => v,
        kk = (v) => v;
      L.mark(0.03, 0.03);
      if (!H) {
        C0.sweep(
          O,
          S.map(([x, a]) => ({ p: [x, y0, 0], a, s: Math.abs(x) })),
          ({ a }) => [
            [a, 0, 1, 0, 0.6],
            [a, th * 0.45, 1, 0.8],
            [a * 0.78, th * 0.64, 0, 0.7],
            [a * 0.5, th * 0.8, 0, 0.6],
            [0, th, 1, 1],
            [-a * 0.5, th * 0.8, 0, 0.6],
            [-a * 0.78, th * 0.64, 0, 0.7],
            [-a, th * 0.45, 1, 0.8],
            [-a, 0, 1, 0, 0.6],
          ],
          { open: true, caps: false },
        );
        return;
      }
      C0.sweep(
        O,
        S.map(([x, a]) => ({ p: [x, y0, 0], a, s: Math.abs(x) })),
        ({ a }) => [
          [a, 0, 1, 0, 0.6, kk(0.6)],
          [a, th * 0.35, 1, 0.8, 1, kk(0.8), g(0.3)],
          [a * 0.8, th * 0.55, 1, 1, 1, kk(1.15), g(0.6)],
          [a * 0.12, th * 0.97, 0, 0.8, 1, kk(1.2), g(0.8)],
          [0, th, 1, 1, 1, kk(1.3), g(1)],
          [-a * 0.12, th * 0.97, 0, 0.8, 1, kk(1.2), g(0.8)],
          [-a * 0.8, th * 0.55, 1, 1, 1, kk(1.15), g(0.6)],
          [-a, th * 0.35, 1, 0.8, 1, kk(0.8), g(0.3)],
          [-a, 0, 1, 0, 0.6, kk(0.6)],
        ],
        { open: true, caps: false },
      );
    }
    function dial(O, R, y, dome, sub_, uv) {
      const n = L.fine ? 128 : 72,
        Y = (x, z) => y + dome * (1 - (x * x + z * z) / (R * R)),
        rc = R * 0.06,
        rs = R * 0.2,
        zs = R * 0.4,
        g = (dome / R / R) * 2;
      const V = (x, z, d = 0, nx = x * g, nz = z * g, ao = 1, k = 1) =>
        O.v(x, Y(x, z) - d, z, nx, 1, nz, ...uv(x, z), 0, ao, k);
      const sink = (x, z, r, d, m, floor) => {
        let prev = null;
        for (const [q, dd, nh, ao, k] of [
          [1, 0, 0.3, 1, 1],
          [0.97, d * 0.3, 0.6, 0.85, 0.9],
          [0.93, d, 0.7, 0.7, 0.75],
          [0.9, d, 0, 0.8, 0.92],
        ]) {
          const cur = circle(r * q, m).map(([a, b]) => V(x + a, z + b, dd, (-a / r) * nh, (-b / r) * nh, ao, k));
          O.strip(prev, cur, true);
          prev = cur;
        }
        O.with(floor ? {} : DARK, () => {
          const c = V(x, z, d, 0, 0, 0.95, 0.95);
          prev.forEach((v, i) => O.t(c, v, prev[(i + 1) % m]));
        });
      };
      let prev = null;
      L.mark(0.03, 0.03);
      for (const t of [1, 0.96, 0.92, 0.87, 0.82, 0.77, 0.72, 0.66]) {
        const cur = circle(R * t, n).map(([x, z]) => V(x, z));
        O.strip(prev, cur, true);
        prev = cur;
      }
      const m1 = L.fine ? 24 : 16,
        m2 = L.fine ? 64 : 32;
      const H = [{ x: 0, z: 0, r: rc, n: m1 }];
      if (sub_) H.push({ x: 0, z: zs, r: rs, n: m2 });
      C0.cap(O, C0.fill(circle(R * 0.66, n), H), Y, 1, 1, 0, (p) => uv(p[0], p[1]));
      sink(0, 0, rc, 0.4, m1, false);
      if (sub_) sink(0, zs, rs, deep(O.hero ? 0.35 : 0.22, 1.5), m2, true);
    }
    return { jewel, head, hollow, coined, blade, dial };
  }
  return {
    turn: { refine, spin, turn, knurl, flutes, thread, slotted, screw, cheese },
    cut: { gear, spoke, bore, plate, soften, ribbon, pipe },
    forms,
    N4,
  };
}
