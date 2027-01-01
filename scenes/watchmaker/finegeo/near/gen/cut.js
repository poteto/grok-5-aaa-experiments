export function cut(D) {
  const { TAU, D2R, clamp, mix, sstep, scaleOf, T, sub, cross, norm, circle, range, DARK, deep } = D.mesh;
  const { read, spin, herm } = D.turn;
  function orient(P) {
    let a = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a < 0 ? P.slice().reverse() : P.slice();
  }
  const L2 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  function norms(P) {
    const n = P.length,
      en = P.map((a, i) => {
        const b = P[(i + 1) % n],
          l = L2(a, b) || 1;
        return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
      });
    const vn = P.map((_, i) => {
      const a = en[(i + n - 1) % n],
        b = en[i],
        x = a[0] + b[0],
        z = a[1] + b[1],
        l = Math.hypot(x, z) || 1;
      return [x / l, z / l, Math.min(2, 1 / Math.max(0.5, (x / l) * a[0] + (z / l) * a[1]))];
    });
    return { en, vn };
  }
  function inside(P, x, z) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i],
        b = P[j];
      if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  const segD = (a, b, x, z) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
  };
  function edgeDist(P, x, z) {
    let m = 1e9;
    for (let i = 0; i < P.length; i++) m = Math.min(m, segD(P[i], P[(i + 1) % P.length], x, z));
    return m;
  }
  function clean(P) {
    const o = [];
    for (const p of P) if (!o.length || L2(o[o.length - 1], p) > 1e-3) o.push([p[0], p[1]]);
    if (o.length > 2 && L2(o[0], o[o.length - 1]) < 1e-3) o.pop();
    return o;
  }
  const lp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
  function soften(P0, o = {}) {
    const P = clean(P0),
      n = P.length,
      out = [],
      cc = Math.cos((o.crease ?? 40) * D2R),
      rad = o.rad ?? 0.2,
      step = o.step ?? 1;
    const { en } = norms(P),
      at = (i) => P[(i + n) % n],
      len = P.map((p, i) => L2(p, at(i + 1)));
    const dot = (i) => {
      const a = en[(i + n - 1) % n],
        b = en[i];
      return a[0] * b[0] + a[1] * b[1];
    };
    const soft = P.map((_, i) => dot(i) > cc && dot(i) < 0.9999);
    const R = P.map((_, i) => (dot(i) <= cc ? Math.min(rad, len[i] * 0.4, len[(i + n - 1) % n] * 0.4) : 0));
    const tan = (i) => {
      const a = at(i - 1),
        b = at(i + 1),
        l = L2(a, b) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        a = P[i],
        b = P[j],
        L = len[i],
        d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      if (R[i] > 1e-3) {
        const A = lp(a, at(i - 1), R[i] / len[(i + n - 1) % n]),
          B = lp(a, b, R[i] / L),
          k = o.k ?? 2;
        for (let s = 0; s < k; s++) {
          const t = s / k;
          out.push(lp(lp(A, a, t), lp(a, B, t), t));
        }
      }
      const t0 = R[i] / L,
        t1 = 1 - R[j] / L;
      out.push(lp(a, b, t0));
      const la = len[(i + n - 1) % n],
        lb = len[j];
      if ((soft[i] || soft[j]) && L > step * 0.7 && L < 3 * Math.max(soft[i] ? la : 0, soft[j] ? lb : 0)) {
        const m0 = soft[i] ? tan(i) : d,
          m1 = soft[j] ? tan(j) : d,
          k = clamp(Math.ceil(L / step), 2, 5);
        for (let s = 1; s < k; s++) {
          const h = herm(mix(t0, t1, s / k), L);
          out.push([0, 1].map((c) => h[0] * a[c] + h[1] * m0[c] + h[2] * b[c] + h[3] * m1[c]));
        }
      } else if (o.long && L > o.long * 1.5) {
        const k = Math.min(60, Math.ceil(L / o.long));
        for (let s = 1; s < k; s++) out.push(lp(a, b, mix(t0, t1, s / k)));
      }
    }
    return clean(out);
  }
  const cr2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function fill(P, holes = []) {
    let pts = orient(P);
    const H = holes
      .map((h) => {
        const ring = orient(h.ring || circle(h.r, h.n || 16, h.x, h.z)).reverse();
        return { ...h, ring, mx: Math.max(...ring.map((p) => p[0])) };
      })
      .sort((a, b) => b.mx - a.mx);
    const hit = (a, b, c, d) => cr2(a, b, c) * cr2(a, b, d) < 0 && cr2(c, d, a) * cr2(c, d, b) < 0;
    const same = (a, b) => a[0] === b[0] && a[1] === b[1];
    const opens = (i, a) => {
      const n = pts.length,
        p = pts[(i + n - 1) % n],
        q = pts[i],
        r = pts[(i + 1) % n];
      return cr2(p, q, r) > 0 ? cr2(q, a, p) > 0 && cr2(a, q, r) > 0 : !(cr2(q, a, r) >= 0 && cr2(a, q, p) >= 0);
    };
    H.forEach((h, hi) => {
      let bi = 0,
        bk = 0,
        best = 1e18;
      for (let k = 0; k < h.ring.length; k += Math.max(1, h.ring.length >> 3))
        for (let i = 0; i < pts.length; i++) {
          const a = h.ring[k],
            b = pts[i],
            d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
          if (d >= best) continue;
          let ok = opens(i, a) && inside(pts, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          for (let j = 0; ok && j < pts.length; j++) {
            const p = pts[j];
            if (hit(a, b, p, pts[(j + 1) % pts.length]) || (!same(p, b) && segD(a, b, p[0], p[1]) < 1e-3)) ok = false;
          }
          for (let j = hi; ok && j < H.length; j++) {
            const g = H[j].ring;
            if (g.some((p, m) => hit(a, b, p, g[(m + 1) % g.length]) || (p !== a && segD(a, b, p[0], p[1]) < 1e-3)))
              ok = false;
          }
          if (ok) {
            best = d;
            bi = i;
            bk = k;
          }
        }
      if (best === 1e18) {
        h.lost = true;
        return;
      }
      const ring = [...h.ring.slice(bk), ...h.ring.slice(0, bk)];
      pts = [...pts.slice(0, bi + 1), ...ring, ring[0], ...pts.slice(bi)];
    });
    const idx = pts.map((_, i) => i),
      tris = [];
    for (let i = 0, miss = 0; idx.length > 3;) {
      const n = idx.length;
      i %= n;
      const ia = idx[(i + n - 1) % n],
        ib = idx[i],
        ic = idx[(i + 1) % n],
        a = pts[ia],
        b = pts[ib],
        c = pts[ic];
      let ok = cr2(a, b, c) > 1e-10;
      for (let j = 0; ok && j < n; j++) {
        const p = pts[idx[j]];
        if (!same(p, a) && !same(p, b) && !same(p, c) && cr2(a, b, p) >= 0 && cr2(b, c, p) >= 0 && cr2(c, a, p) >= 0)
          ok = false;
      }
      if (ok || miss > n) {
        tris.push(ia, ib, ic);
        idx.splice(i, 1);
        miss = 0;
        i = Math.max(0, i - 1);
      } else {
        i++;
        miss++;
      }
    }
    tris.push(idx[0], idx[1], idx[2]);
    return { pts, tris, holes: H.filter((h) => !h.lost) };
  }
  function cap(O, F, y, s = 1, ao = 1, e = 0, uv = (p) => p) {
    const id = F.pts.map((p) => {
      const [u, w] = uv(p);
      return O.v(
        p[0],
        typeof y === 'number' ? y : y(p[0], p[1]),
        p[1],
        0,
        s,
        0,
        u,
        w,
        typeof e === 'number' ? e : e(p[0], p[1]),
        ao,
      );
    });
    for (let i = 0; i < F.tris.length; i += 3) O.t(id[F.tris[i]], id[F.tris[i + 1]], id[F.tris[i + 2]]);
  }
  function bore(O, x, y, z, r, dep, o = {}) {
    const sink = Math.min(
        Math.max(o.sink ?? 0, r * 0.5),
        deep(o.sink ?? Math.min(r * 0.3, dep * 0.4), 1.8) * (O.hero ? 1.3 : 1),
      ),
      n = o.n || 16,
      ri = r - sink,
      fr = o.step ? ri * 0.55 : ri;
    O.at(T(x, y, z), () => {
      const prof = o.step
        ? [
            [r, 0, 1, 1],
            [ri, -sink, 0.3, 0.85, 0.6],
            [ri, -dep * 0.45, 0, 0.55, 0.4],
            [fr, -dep * 0.45, 0, 0.45, 0.35],
            [fr, -dep, 0, 0.25, 0.3],
          ]
        : [
            [r, 0, 1, 1],
            [ri, -sink, 0.3, 0.85, o.floor ? 1 : 0.6],
            [ri, -dep, 0, o.floor ? 0.6 : 0.3, o.floor ? 0.85 : 0.3],
          ];
      if (O.hero) {
        prof[0][4] = 1.15;
        for (let i = 1; i < prof.length; i++) prof[i][4] *= 0.8;
      }
      const go = () => spin(O, read(prof, 30), { n, uv: 'flat', rmax: r });
      if (o.mat) O.with(o.mat, go);
      else go();
      O.with(o.floor ? {} : DARK, () =>
        spin(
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
  function mould(O, ring, prof, o = {}) {
    const sg = o.out ? 1 : -1;
    let prev = null,
      R;
    for (let i = 0; i < prof.length; i++) {
      const [d, y, nh, ny, ao = 1, e = 0, k = 1, hard] = prof[i];
      R = ring(d, i);
      const mk = (a, b) =>
        R.map(([x, z, nx, nz], j) => {
          const q = o.mod ? o.mod(x, z, i, d, y, j) : null;
          return q
            ? O.v(x - nx * q[0], y + q[1], z - nz * q[0], sg * nx * a, b, sg * nz * a, x, z + y, e, ao, k)
            : O.v(x, y, z, sg * nx * a, b, sg * nz * a, x, z + y, e, ao, k);
        });
      const cur = mk(nh, ny);
      O.strip(prev, cur, true);
      prev = hard ? mk(hard[0], hard[1]) : cur;
    }
    return prev;
  }
  function rows(P, crease = 40) {
    const Q = read(
      P.map((p) => [-p[0], p[1], p[2] ?? 0, p[3] ?? 1, p[4] ?? 1]),
      crease,
    );
    const N = (i) => {
      const a = Q[i],
        b = Q[i + 1],
        l = dist2(a, b);
      return [(b.y - a.y) / l, (a.r - b.r) / l];
    };
    return Q.map((p, i) => {
      const A = i ? N(i - 1) : N(0),
        B = i < Q.length - 1 ? N(i) : A;
      return p.h ? [-p.r, p.y, A[0], A[1], p.ao, p.e, p.k, B] : [-p.r, p.y, A[0] + B[0], A[1] + B[1], p.ao, p.e, p.k];
    });
  }
  const dist2 = (a, b) => Math.hypot(b.r - a.r, b.y - a.y) || 1;
  function ringOf(P0) {
    const P = orient(P0),
      { vn } = norms(P);
    return (d) => P.map((p, i) => [p[0] - vn[i][0] * d * vn[i][2], p[1] - vn[i][1] * d * vn[i][2], vn[i][0], vn[i][1]]);
  }
  function rrRing(cx, cz, hw, hd, r, k = 4, ex = 0, ez = 0) {
    return (d) => {
      const o = [],
        rr = Math.max(0.05, r - d),
        C = [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ];
      C.forEach(([sx, sz], c) => {
        const [tx, tz] = C[(c + 1) % 4],
          gap = c & 1 ? hd - r > 1e-6 : hw - r > 1e-6;
        for (let i = 0; i <= (gap ? k : k - 1); i++) {
          const a = ((c + i / k) * Math.PI) / 2,
            nx = Math.cos(a),
            nz = Math.sin(a);
          o.push([cx + sx * (hw - r) + rr * nx, cz + sz * (hd - r) + rr * nz, nx, nz]);
        }
        const m = !gap ? 0 : c & 1 ? ez : ex,
          a = ((c + 1) * Math.PI) / 2,
          nx = Math.round(Math.cos(a)),
          nz = Math.round(Math.sin(a));
        for (let i = 1; i <= m; i++)
          o.push([
            cx + mix(sx, tx, i / (m + 1)) * (hw - r) + rr * nx,
            cz + mix(sz, tz, i / (m + 1)) * (hd - r) + rr * nz,
            nx,
            nz,
          ]);
      });
      return o;
    };
  }
  function plate(O, P0, y0, y1, o = {}) {
    const P = orient(P0),
      n = P.length,
      { en, vn } = norms(P),
      th = y1 - y0;
    const crisp = O.hero && o.flat && !o.chip;
    const ch = Math.min((o.ch ?? 0.2) * (crisp ? deep(o.wide ?? 1.35, 1.6) : 1), th * (crisp ? 0.5 : 0.45)),
      k = ch > 0 ? (O.lo || crisp ? 1 : (o.k ?? 2)) : 0,
      both = o.both && ch > 0;
    const uv = o.swap ? (p) => [p[1], p[0]] : (p) => p;
    const chip = P.map((p) => (o.chip ? o.chip(p[0], p[1]) : 0));
    const off = (q, d) => [P[q][0] - vn[q][0] * d * vn[q][2], P[q][1] - vn[q][1] * d * vn[q][2]];
    const F = fill(
      P.map((_, i) => off(i, ch + chip[i])),
      (o.holes || []).map((h) => ({ ...h, n: h.n || O.seg(h.r, 12, 24) })),
    );
    cap(O, F, y1, 1, o.ao ?? 1, 0, uv);
    if (o.bottom) cap(O, F, y0, -1, 0.6, 0, uv);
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
    for (let i = 0; i < n; i++) acc.push(acc[i] + L2(P[i], P[(i + 1) % n]));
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
      W.map(([t, d, ao = 1, e = 0.1]) => {
        const y = mix(yb, yt(q), t),
          [x, z] = off(q, d);
        return O.v(x, y, z, nn[0], 0, nn[1], u, y, e, mix(aoB, 1, t) * ao, crisp ? mix(0.55, 0.8, t) : 1);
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
            fl = o.flat ? 0.35 : 1;
          const f = crisp ? t : mix(t, 1 - Math.cos(a), fl),
            g = crisp ? t : mix(t, Math.sin(a), fl),
            an = crisp ? 0.85 : o.flat ? mix(Math.PI / 4, a, 0.5) : a,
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
      if (crisp) O.lit(o.glint ?? 1, () => bevel(1));
      else bevel(1);
      if (both) bevel(-1);
    };
    if (o.edge) O.with(o.edge, go);
    else go();
    return F;
  }
  const half = (L) => [
    ...L,
    ...L.slice(1, -1)
      .reverse()
      .map(([f, h]) => [1 - f, h]),
  ];
  const TEETH = {
    gear: [
      half([
        [0, 0],
        [0.2, 0.08],
        [0.28, 0.45],
        [0.36, 0.84],
        [0.5, 1],
      ]),
      half([
        [0, 0],
        [0.24, 0.15],
        [0.33, 0.75],
        [0.5, 1],
      ]),
      [
        [0.05, 0],
        [0.35, 0.85],
        [0.5, 1],
        [0.65, 0.85],
      ],
    ],
    leaf: [
      half([
        [0, 0],
        [0.24, 0.1],
        [0.3, 0.5],
        [0.37, 0.9],
        [0.5, 1],
      ]),
      half([
        [0, 0],
        [0.26, 0.15],
        [0.34, 0.8],
        [0.5, 1],
      ]),
    ],
    wolf: [
      [
        [0, 0],
        [0.3, 0.18],
        [0.58, 0.52],
        [0.8, 1],
        [0.88, 1],
        [0.92, 0.15],
      ],
      [
        [0, 0],
        [0.4, 0.25],
        [0.7, 0.65],
        [0.88, 1],
        [0.92, 0.1],
      ],
      [
        [0, 0],
        [0.5, 0.4],
        [0.88, 1],
      ],
    ],
  };
  TEETH.leaf[2] = TEETH.gear[2];
  function gear(O, r, n, dep, ri, y0, y1, o = {}) {
    const th = y1 - y0,
      pitch = ((TAU * r) / n) * scaleOf(O.M) * O.q,
      wolf = o.kind === 'wolf',
      H = O.hero;
    dep = Math.min(deep(dep * (H ? 1.25 : 1), 1.5), Math.max(dep, (r - ri) * 0.6));
    const per = TEETH[o.kind || 'gear'][O.lo ? 2 : pitch > (H ? 0.9 : 1.5) ? 0 : pitch > 0.6 ? 1 : 2];
    const root = r - dep,
      bv = O.lo ? 0 : Math.min((o.bv ?? 0.12) * (H ? 1.5 : 1), th * 0.3, dep * 0.3),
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
    if (rec) {
      const a = ri + web * 0.35,
        b = root - Math.max(0.3, web * 0.25);
      spin(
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
        { n: O.seg(r, 24, 48), uv: 'flat' },
      );
      r0 = b;
    }
    const fan = root - bv - r0 > dep * 1.5,
      rb = fan ? root - bv - dep * 0.3 : r0;
    const X = pts.map(([c, s, q]) => [c * q, s * q]);
    const N = pts.map((_, i) => {
      const a = X[(i + m - 1) % m],
        b = X[(i + 1) % m],
        l = L2(a, b) || 1;
      return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    });
    const E = pts.map(([c, s, q, h]) => {
      const rr = q - bv;
      return O.v(c * rr, y1, s * rr, c * tilt, 1, s * tilt, c * rr, s * rr, o.e ?? 0.3, 1, H ? mix(0.72, 1.15, h) : 1);
    });
    if (fan) {
      const L = per.length,
        I = range(n, (i) => {
          const [c, s] = pts[i * L];
          return O.v(c * r0, y1, s * r0, 0, 1, 0, c * r0, s * r0, 0, o.aoIn ?? 1);
        });
      for (let i = 0; i < n; i++) {
        const A = I[i],
          B = I[(i + 1) % n];
        for (let j = 0; j < L; j++) O.t(j < L / 2 ? A : B, E[i * L + j], E[(i * L + j + 1) % m]);
        O.t(A, E[i * L + Math.ceil(L / 2)], B);
      }
    } else
      O.strip(
        pts.map(([c, s]) => O.v(c * rb, y1, s * rb, 0, 1, 0, c * rb, s * rb, 0, o.aoIn ?? 1)),
        E,
        true,
      );
    const aoB = o.aoB ?? 0.7;
    if (bv) {
      if (H) O.g = 0.6;
      const B0 = pts.map(([c, s, q], i) =>
        O.v(c * (q - bv), y1, s * (q - bv), N[i][0] * 0.6, 0.8, N[i][1] * 0.6, X[i][0], X[i][1], 0.8, 1),
      );
      var B1 = pts.map((p, i) =>
        O.v(X[i][0], y1 - bv, X[i][1], N[i][0], 0.5, N[i][1], X[i][0], X[i][1], 1, 1 - 0.2 * (1 - p[3])),
      );
      O.strip(B0, B1, true);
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
          const l = L2(X[i], X[j]) || 1,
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
      spin(
        O,
        read(
          [
            [ri + bv, y1, 0.8],
            [ri, y1 - bv, 0.5, 0.9],
            [ri, y0, 0, 0.55],
          ],
          60,
        ),
        { n: O.seg(ri, 16, 36), uv: 'flat' },
      );
  }
  function spoke(O, a, b, wa, wb, y0, y1, flare = 1.8, o = {}) {
    const k = O.lo ? 4 : O.hero ? 8 : 5,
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
      ...o,
    });
  }
  const cr = (p0, p1, p2, p3, t) =>
    0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  function along(pts, step, max = 300) {
    const n = pts.length;
    let L = 0;
    for (let i = 1; i < n; i++) L += d3(pts[i], pts[i - 1]);
    const out = [],
      g = (j) => pts[clamp(j, 0, n - 1)];
    let s = 0;
    const add = (p) => {
      if (out.length) s += d3(p, out[out.length - 1].p);
      out.push({ p, s });
    };
    for (let i = 0; i < n - 1; i++) {
      const k = clamp(Math.ceil(d3(pts[i], pts[i + 1]) / Math.max(step, L / max)), 1, 40);
      for (let j = 0; j < k; j++) add([0, 1, 2].map((c) => cr(g(i - 1)[c], g(i)[c], g(i + 1)[c], g(i + 2)[c], j / k)));
    }
    add(pts[n - 1].slice());
    for (const q of out) q.t = q.s / (s || 1);
    return out;
  }
  function stations(st, at) {
    const n = st.length,
      acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + d3(st[i].p, st[i - 1].p));
    const L = acc[n - 1],
      g = (j) => st[clamp(j, 0, n - 1)],
      m = typeof at === 'number' ? Math.max(1, Math.ceil(L / at)) : 0;
    let i = 0;
    return (m ? range(m + 1, (j) => (L * j) / m) : at(L)).map((s) => {
      s = clamp(s, 0, L);
      while (i < n - 2 && acc[i + 1] < s) i++;
      const t = clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1)),
        f = (q) => cr(q(g(i - 1)), q(g(i)), q(g(i + 1)), q(g(i + 2)), t);
      return {
        p: [0, 1, 2].map((c) => f((q) => q.p[c])),
        w: Math.max(
          0.05,
          f((q) => q.w),
        ),
        h: Math.max(
          0.05,
          f((q) => q.h),
        ),
        s,
        t: s / (L || 1),
        e: st[i].e,
      };
    });
  }
  function sweep(O, S, sec, o = {}) {
    const up = o.up || [0, 1, 0],
      m = S.length;
    const F = S.map((s, i) => {
      const t = norm(sub(S[Math.min(m - 1, i + 1)].p, S[Math.max(0, i - 1)].p));
      let sd = cross(t, up);
      if (Math.hypot(...sd) < 1e-3) sd = cross(t, [1, 0, 0]);
      sd = norm(sd);
      return { t, sd, u: cross(sd, t), q: sec(s, i) };
    });
    const N = F[0].q.length,
      G = (i, k) => {
        const f = F[i],
          q = f.q[k];
        return [0, 1, 2].map((c) => S[i].p[c] + f.sd[c] * q[0] + f.u[c] * q[1]);
      };
    const fn = (i, k) => {
      const a = F[i].q[k],
        b = F[i].q[(k + 1) % N],
        l = L2(a, b) || 1;
      return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    };
    const vert = (i, k, side, run) => {
      const f = F[i],
        q = f.q[k],
        A = fn(i, (k + N - 1) % N),
        B = fn(i, k);
      const n2 = q[2] ? (side ? B : A) : [A[0] + B[0], A[1] + B[1]],
        l = Math.hypot(n2[0], n2[1]) || 1,
        a = n2[0] / l,
        b = n2[1] / l;
      const i0 = run > 0 ? i : Math.max(0, i - 1),
        i1 = run < 0 ? i : Math.min(m - 1, i + 1);
      const g0 = F[i0].q[k],
        g1 = F[i1].q[k],
        sl = ((g1[0] - g0[0]) * a + (g1[1] - g0[1]) * b) / (S[i1].s - S[i0].s || 1);
      const nn = [0, 1, 2].map((c) => f.sd[c] * a + f.u[c] * b - f.t[c] * sl);
      if (q[6] === undefined)
        return O.v(...G(i, k), ...nn, S[i].s, Math.abs(a) > 0.7 ? q[1] : q[0], q[3] ?? 0.05, q[4] ?? 1, q[5] ?? 1);
      const keep = O.g;
      O.g = q[6];
      const id = O.v(...G(i, k), ...nn, S[i].s, Math.abs(a) > 0.7 ? q[1] : q[0], q[3] ?? 0.05, q[4] ?? 1, q[5] ?? 1);
      O.g = keep;
      return id;
    };
    const row = (i, run = 0) =>
      range(N, (k) => {
        const a = vert(i, k, 0, run);
        return [a, F[i].q[k][2] ? vert(i, k, 1, run) : a];
      });
    let prev = row(0);
    for (let i = 1; i < m; i++) {
      const cur = row(i, S[i].cut ? -1 : 0);
      for (let k = 0; k < (o.open ? N - 1 : N); k++) {
        const k2 = (k + 1) % N;
        O.quad(prev[k][1], prev[k2][0], cur[k2][0], cur[k][1]);
      }
      prev = S[i].cut && i < m - 1 ? row(i, 1) : cur;
    }
    if (o.caps !== false)
      for (const [i, s] of [
        [0, -1],
        [m - 1, 1],
      ]) {
        const nn = F[i].t.map((v) => v * s),
          r = range(N, (k) => O.v(...G(i, k), ...nn, F[i].q[k][0], F[i].q[k][1], 0.5));
        for (let k = 1; k < N - 1; k++) O.t(r[0], r[k], r[k + 1]);
      }
  }
  function rsec(w, h, c, k = 2, e = 0.05) {
    c = Math.min(c, w * 0.9, h * 0.9);
    const o = [];
    [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].forEach(([sx, sy], a0) => {
      for (let i = 0; i <= k; i++) {
        const a = ((a0 + i / k) * Math.PI) / 2;
        o.push([sx * (w - c) + c * Math.cos(a), sy * (h - c) + c * Math.sin(a), 0, i && i < k ? 1 : Math.max(e, 0.5)]);
      }
    });
    return o;
  }
  function csec(w, h, c, g = 1, top = 1) {
    c = Math.min(c, w * 0.8, h * 0.8);
    return [
      [w, -h + c, 1, 0.3, 0.7, 0.7, 0],
      [w, h - c, 1, 1, 1, 1.1, g],
      [w - c, h, 1, 1, 1, 1.1 * top, g],
      [-w + c, h, 1, 1, 1, 1.1 * top, g],
      [-w, h - c, 1, 1, 1, 1.1, g],
      [-w, -h + c, 1, 0.3, 0.7, 0.7, 0],
      [-w + c, -h, 1, 0.2, 0.6, 0.6, 0],
      [w - c, -h, 1, 0.2, 0.6, 0.6, 0],
    ];
  }
  function ribbon(O, path, w, y0, y1, o = {}) {
    const S = along(
        path.map((p) => [p[0], (y0 + y1) / 2, p[1]]),
        ((o.step ?? 1) / O.q) * (O.lo ? 2.5 : 1),
        o.max ?? 180,
      ),
      b = (y1 - y0) / 2;
    sweep(
      O,
      S,
      (s) => {
        const a = (typeof w === 'function' ? w(s.t) : w) / 2,
          c = Math.min(a * 0.7, b * 0.6, O.hero ? 0.3 : 0.15);
        if (O.hero && O.lo)
          return [
            [a, -b, 0, 0, 0.5, 0.5],
            [a, b, 0, 0.8, 1, 1.3, 0.8],
            [-a, b, 0, 0.8, 1, 1.3, 0.8],
            [-a, -b, 0, 0, 0.5, 0.5],
          ];
        if (O.hero)
          return [
            [a, -b, 0, 0, 0.5, 0.5],
            [a, b - c, 1, 0.3, 0.9, 0.75],
            [a - c, b, 1, 1, 1, 1.35, 1],
            [-a + c, b, 1, 1, 1, 1.35, 1],
            [-a, b - c, 1, 0.3, 0.9, 0.75],
            [-a, -b, 0, 0, 0.5, 0.5],
          ];
        return O.lo
          ? [
              [a, -b, 0, 0, 0.6],
              [a, b, 0, 0.6],
              [-a, b, 0, 0.6],
              [-a, -b, 0, 0, 0.6],
            ]
          : [
              [a, -b, 0, 0, 0.55],
              [a, b - c, 0, 0.3, 0.9],
              [a - c, b, 0, 0.8],
              [-a + c, b, 0, 0.8],
              [-a, b - c, 0, 0.3, 0.9],
              [-a, -b, 0, 0, 0.55],
            ];
      },
      { open: true },
    );
  }
  function pipe(O, path, r, o = {}) {
    const r0 = typeof r === 'number' ? r : r(0.5),
      K = o.n || (O.lo ? 6 : 10);
    const S = along(path, (o.step ?? (o.twist ? Math.max(0.4, r0 * 1.1) : 1.2)) * (O.lo ? 2.5 : 1), o.max ?? 200);
    sweep(
      O,
      S,
      (s) => {
        const rr = typeof r === 'number' ? r : r(s.t);
        return range(K, (k) => {
          const a = (k / K) * TAU,
            l = o.twist ? Math.abs(Math.cos(a - (s.s / (r0 * 6)) * TAU)) : 1,
            q = o.twist ? rr * (0.75 + 0.3 * l) : rr;
          return [q * Math.cos(a), q * (o.sy || 1) * Math.sin(a), 0, 0, 0.7 + 0.3 * l, o.twist ? 0.88 + 0.18 * l : 1];
        });
      },
      o,
    );
  }
  return {
    orient,
    norms,
    inside,
    edgeDist,
    soften,
    fill,
    cap,
    bore,
    mould,
    rows,
    ringOf,
    rrRing,
    plate,
    gear,
    spoke,
    along,
    stations,
    sweep,
    rsec,
    csec,
    ribbon,
    pipe,
  };
}
