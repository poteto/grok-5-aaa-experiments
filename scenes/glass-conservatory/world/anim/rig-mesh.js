const BODY = {
  morpho: {
    th: [0.035, 0.028, 0.024],
    mk: [0.3, 0.22, 0.15],
    ab: [0.06, 0.045, 0.035],
    be: [0.1, 0.07, 0.05],
    eye: [0.05, 0.022, 0.012],
    ant: 0.46,
    tip: [0.03, 0.025, 0.02],
    club: 1.2,
    girth: 1.15,
    six: 0,
    pat: 0,
    sw: 0.42,
  },
  papilio: {
    th: [0.025, 0.02, 0.016],
    mk: [0.55, 0.43, 0.12],
    ab: [0.5, 0.39, 0.11],
    be: [0.5, 0.4, 0.13],
    eye: [0.04, 0.03, 0.02],
    ant: 0.42,
    tip: [0.03, 0.025, 0.02],
    club: 1.5,
    girth: 1.0,
    six: 1,
    pat: 1,
    sw: 0.45,
    leg: [0.06, 0.05, 0.035],
  },
  caligo: {
    th: [0.08, 0.06, 0.045],
    mk: [0.14, 0.11, 0.08],
    ab: [0.09, 0.07, 0.055],
    be: [0.14, 0.11, 0.08],
    eye: [0.035, 0.022, 0.015],
    ant: 0.45,
    tip: [0.1, 0.06, 0.03],
    club: 1.0,
    girth: 1.25,
    six: 0,
    pat: 3,
    sw: 0.4,
  },
  dryas: {
    th: [0.4, 0.12, 0.025],
    mk: [0.45, 0.4, 0.33],
    ab: [0.42, 0.13, 0.03],
    be: [0.32, 0.22, 0.15],
    eye: [0.06, 0.03, 0.015],
    ant: 0.5,
    tip: [0.12, 0.05, 0.02],
    club: 1.3,
    girth: 0.85,
    six: 0,
    pat: 2,
    sw: 0.5,
    leg: [0.2, 0.12, 0.06],
  },
  heliconius: {
    th: [0.02, 0.018, 0.017],
    mk: [0.62, 0.56, 0.36],
    ab: [0.022, 0.02, 0.018],
    be: [0.3, 0.25, 0.1],
    eye: [0.03, 0.025, 0.02],
    ant: 0.62,
    tip: [0.025, 0.022, 0.02],
    club: 1.3,
    girth: 0.82,
    six: 0,
    pat: 2,
    sw: 0.5,
  },
  siproeta: {
    th: [0.05, 0.035, 0.025],
    mk: [0.3, 0.36, 0.16],
    ab: [0.07, 0.048, 0.032],
    be: [0.25, 0.22, 0.14],
    eye: [0.05, 0.03, 0.015],
    ant: 0.52,
    tip: [0.3, 0.16, 0.06],
    club: 1.4,
    girth: 1.0,
    six: 0,
    pat: 0,
    sw: 0.45,
  },
  pierid: {
    th: [0.36, 0.34, 0.2],
    mk: [0.45, 0.43, 0.3],
    ab: [0.5, 0.46, 0.24],
    be: [0.52, 0.48, 0.26],
    eye: [0.16, 0.15, 0.08],
    ant: 0.36,
    tip: [0.35, 0.15, 0.12],
    club: 1.2,
    girth: 0.95,
    six: 1,
    pat: 3,
    sw: 0.4,
    tr: 0.7,
    leg: [0.35, 0.2, 0.18],
  },
};
export const bodyOf = (id) => BODY[id] || BODY.siproeta;

export function buildMesh(sp, wings, detail) {
  const B = bodyOf(sp.id),
    hi = detail > 0.75;
  const V = [],
    I = [];
  let n = 0;
  const vert = (p, nr, uv, c, w, e) => {
    V.push(
      p[0],
      p[1],
      p[2],
      nr[0],
      nr[1],
      nr[2],
      uv[0],
      uv[1],
      c[0],
      c[1],
      c[2],
      c[3] ?? 1,
      w[0],
      w[1],
      w[2],
      w[3],
      e[0],
      e[1],
      e[2],
      e[3],
    );
    return n++;
  };
  const tri = (a, b, c) => I.push(a, b, c),
    quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  const Z4 = [0, 0, 0, 0];
  let seed = 7 + sp.id.length * 31;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const w of wings) {
    const per = hi ? 4 : 2,
      nc = hi ? 10 : 5;
    const es = [],
      e1 = Math.min(w.ends[8] + (1 - w.ends[8]) * (w.hind ? 0.3 : 0.05), 0.95);
    const k0 = w.hind ? 1 : 2,
      a = w.ends[k0];
    for (let i = 0; i < nc; i++) es.push(0.0 + (a * i) / nc);
    for (let k = k0; k < 9; k++) {
      const s0 = w.ends[k],
        s1 = k < 8 ? w.ends[k + 1] : Math.max(e1, s0 + 0.05);
      for (let i = 0; i < per; i++) es.push(s0 + ((s1 - s0) * i) / per);
    }
    const last = es[es.length - 1] + (1 - es[es.length - 1]) * 0.15;
    const nd = hi ? 6 : 3;
    for (let i = 0; i < nd; i++) es.push(last + ((1 - last) * i) / nd);
    es.push(1);
    const stride = per;
    let rim = es.map((e) => ({ e, p: w.edge(e) }));
    if (w.tailE) {
      const [p, q] = w.tailE;
      rim = rim
        .filter((r) => r.e < p - 0.004 || r.e > q + 0.004)
        .concat([p, q].map((e) => ({ e, p: w.edge(e), tail: 1 })))
        .sort((m, n) => m.e - n.e);
    }
    const L = rim.length;
    const piv = w.hind ? [0.1 * w.reach + 0.02, -0.2] : [0.16, -0.03];
    if (w.hind) piv[1] = w.all.at(w.ft)[1] * 0.32;
    const nr = hi ? 4 : 3;
    const coarse = [];
    for (let i = 0; i < L; i += stride) coarse.push(i);
    if (coarse[coarse.length - 1] !== L - 1) coarse.push(L - 1);
    for (const side of [1, -1]) {
      const mk = (x, y) =>
        vert([y, 0, side * x], [0, 1, 0], w.uv(x, y), [1, 1, 1, 1], Z4, [w.hind ? 1 : 0, side, x, y]);
      const T = tri,
        Q = quad;
      const c = mk(piv[0], piv[1]);
      let outer = rim.map((r) => mk(r.p[0], r.p[1]));
      const f1 = hi ? 0.84 : 0.74;
      const at = (i, f) => {
        const b = rim[i].p;
        return mk(piv[0] + (b[0] - piv[0]) * f, piv[1] + (b[1] - piv[1]) * f);
      };
      let ring = coarse.map((i) => at(i, f1));
      for (let j = 0; j < coarse.length; j++) {
        const j2 = (j + 1) % coarse.length,
          i0 = coarse[j],
          i1 = j2 ? coarse[j2] : L,
          mid = (i0 + i1) >> 1;
        for (let i = i0; i < i1; i++) T(i < mid ? ring[j] : ring[j2], outer[i], outer[(i + 1) % L]);
        T(ring[j], outer[mid % L], ring[j2]);
      }
      for (let r = 1; r < nr; r++) {
        const f = f1 * (1 - r / nr);
        const nx = coarse.map((i) => at(i, f));
        for (let j = 0; j < coarse.length; j++) {
          const j2 = (j + 1) % nx.length;
          Q(nx[j], ring[j], ring[j2], nx[j2]);
        }
        ring = nx;
      }
      for (let j = 0; j < coarse.length; j++) T(c, ring[j], ring[(j + 1) % ring.length]);
      if (w.tailRows) {
        const R = w.tailRows
          .filter((_, i) => hi || i % 2 === 0 || i === w.tailRows.length - 1)
          .map((r) => [hi ? r : [r[0], r[2]]].flat());
        const i0 = rim.findIndex((r) => r.tail);
        let pr = hi ? [outer[i0], mk(...R[0][1]), outer[i0 + 1]] : [outer[i0], outer[i0 + 1]];
        for (const r of R.slice(1)) {
          const nx = r.map((q) => mk(q[0], q[1]));
          for (let j = 0; j < nx.length - 1; j++) Q(pr[j], nx[j], nx[j + 1], pr[j + 1]);
          pr = nx;
        }
      }
    }
  }
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 20,
      b = I[i + 1] * 20,
      c = I[i + 2] * 20;
    const cy = (V[b + 2] - V[a + 2]) * (V[c] - V[a]) - (V[b] - V[a]) * (V[c + 2] - V[a + 2]);
    if (cy < 0) {
      const t = I[i + 1];
      I[i + 1] = I[i + 2];
      I[i + 2] = t;
    }
  }
  const BL = Math.max(sp.LR, 0.46),
    g = 0.095 * BL * B.girth,
    Hx = BL * 0.36;
  const neck = Hx - BL * 0.12,
    waist = Hx - BL * 0.46;
  const norm = (v) => {
      const l = Math.hypot(...v) || 1;
      return v.map((q) => q / l);
    },
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const addv = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    lp = (a, b, k) => a.map((q, i) => q + (b[i] - q) * k);
  const PR = [
    [0, 0.1, 0.15, -0.1],
    [0.04, 0.55, 0.55, -0.1],
    [0.09, 0.6, 0.6, -0.08],
    [0.125, 0.42, 0.45, -0.02],
    [0.17, 0.85, 0.8, 0.08],
    [0.25, 1.15, 1.0, 0.15],
    [0.33, 1.1, 0.95, 0.12],
    [0.41, 0.8, 0.72, 0.05],
    [0.465, 0.45, 0.45, -0.03],
    [0.52, 0.62, 0.55, -0.08],
    [0.62, 0.74, 0.64, -0.14],
    [0.74, 0.72, 0.62, -0.2],
    [0.86, 0.58, 0.5, -0.25],
    [0.95, 0.42, 0.36, -0.27],
    [1, 0.12, 0.1, -0.27],
  ];
  const prof = (t) => {
    let i = 1;
    while (i < PR.length - 1 && PR[i][0] < t) i++;
    const a = PR[i - 1],
      b = PR[i],
      u = (t - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map((k) => (a[k] + (b[k] - a[k]) * u) * g);
  };
  const ts = hi ? [...PR.slice(0, 9).map((q) => q[0])] : [0, 0.05, 0.125, 0.2, 0.3, 0.4, 0.465, 0.6, 0.8, 0.93, 1];
  if (hi)
    for (let k = 0; k < 7; k++) {
      const t = 0.47 + (k + 1) / 14;
      ts.push([t - 0.015, 1.03], [t, 0.97]);
    }
  if (hi) ts.push(1);
  const NRC = hi ? 10 : 6,
    rows = ts.map((e) => {
      const [t, m = 1] = [].concat(e),
        [ry, rz, cy] = prof(t),
        d = (prof(Math.min(1, t + 0.02))[0] - prof(Math.max(0, t - 0.02))[0]) / (0.04 * BL),
        row = [];
      for (let j = 0; j <= NRC; j++) {
        const an = (j / NRC) * 6.2832,
          c = Math.cos(an),
          s = Math.sin(an),
          bump = t > 0.13 && t < 0.46 ? 1 + 0.06 * Math.sin(an * 3 + t * 40) : 1;
        row.push(
          vert(
            [Hx - t * BL, cy + ry * m * bump * c * (c < 0 ? 0.9 : 1), rz * m * bump * s],
            norm([d, c, s]),
            [t, j / NRC],
            [1, 1, 1],
            Z4,
            [2, t, c, s],
          ),
        );
      }
      return row;
    });
  const skin = (G, wrap) => {
    for (let i = 0; i < G.length - 1; i++) {
      const m = G[i].length;
      for (let j = 0; j < m - (wrap ? 0 : 1); j++) quad(G[i][j], G[i + 1][j], G[i + 1][(j + 1) % m], G[i][(j + 1) % m]);
    }
  };
  skin(rows);
  const er = g * 0.6;
  for (const s of [1, -1]) {
    const c = [Hx - BL * 0.055, -g * 0.05, s * g * 0.5],
      R = hi ? 4 : 2,
      S = hi ? 9 : 6,
      G = [];
    for (let i = 0; i <= R; i++) {
      const row = [];
      for (let j = 0; j <= S; j++) {
        const ph = (i / R) * 1.9,
          an = (j / S) * 6.2832;
        const d = [Math.sin(ph) * Math.cos(an), Math.sin(ph) * Math.sin(an), s * Math.cos(ph)];
        row.push(
          vert(
            [c[0] + d[0] * er * 0.85, c[1] + d[1] * er * 1.1, c[2] + d[2] * er * 0.8],
            d,
            [i / R, j / S],
            B.eye,
            Z4,
            [3, 0, 0, 0],
          ),
        );
      }
      G.push(row);
    }
    skin(G);
  }
  const tube = (pts, rad, col, part, sides, alt = pts, meta = () => 0) =>
    skin(
      pts.map((c, i) => {
        const d = norm(addv(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)], -1)),
          t = i / (pts.length - 1);
        const t1 = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
          t2 = cross(d, t1),
          row = [],
          r = rad[i];
        for (let j = 0; j < sides; j++) {
          const an = (j / sides) * 6.2832 + 0.3,
            o = addv(
              t1.map((q) => q * Math.cos(an)),
              t2,
              Math.sin(an),
            );
          row.push(
            part === 8
              ? vert(addv(c, o, r), o, [0, 0], col(t), Z4, [8, 0, 0, 0])
              : vert(c, o, [t, r], col(t), [...alt[i], meta(t)], [part, ...o.map((q) => q * r)]),
          );
        }
        return row;
      }),
      true,
    );
  const dark = B.th[0] > 0.3 ? B.leg : [0.025, 0.021, 0.018],
    legc = B.leg || lp(B.th, [0.05, 0.04, 0.032], 0.5);
  const palp = lp(lp(B.be, B.mk, 0.2), B.th, 0.4),
    ab0 = [Hx - BL * 0.06, g * 0.5],
    legs = B.six
      ? [
          [0.25, 0.16, 0.1],
          [0, -0.02, 0.14],
          [-0.25, -0.2, 0.12],
        ]
      : [
          [0.1, 0.11, 0.12],
          [-0.2, -0.18, 0.12],
        ];
  const stand = sp.stand / sp.R;
  for (const s of [1, -1]) {
    tube(
      [
        [Hx - BL * 0.06, -g * 0.45, s * g * 0.18],
        [Hx + g * 0.15, -g * 0.35, s * g * 0.2],
        [Hx + g * 0.4, -g * 0.05, s * g * 0.2],
      ],
      [g * 0.22, g * 0.22, g * 0.06],
      () => palp,
      8,
      hi ? 5 : 3,
    );
    const L = B.ant,
      st = hi ? [0, 0.2, 0.4, 0.6, 0.78, 0.86, 0.92, 0.97, 1] : [0, 0.4, 0.78, 0.9, 1];
    const P = st.map((t) => [
      ab0[0] + L * 0.72 * t,
      ab0[1] + L * (0.62 * t - (sp.id === 'papilio' ? 0.06 : 0.17) * t * t),
      s * (g * 0.25 + L * (0.32 * t + 0.1 * t * t)),
    ]);
    tube(
      P,
      st.map((t) => (t === 1 ? 0.002 : 0.0032 + 0.0055 * B.club * Math.exp(-(((t - 0.92) / 0.06) ** 2)))),
      (t) => (t > 0.8 ? B.tip : dark),
      4,
      3,
      P.map(() => [...ab0, s * g * 0.25]),
      () => s,
    );
    for (const [o, f0, z0] of legs) {
      const fx = f0 + (rnd() - 0.5) * 0.05,
        fz = s * z0 * (0.9 + 0.2 * rnd()),
        rx = waist + (neck - waist) * (0.45 + o),
        r = 0.0052 * B.girth;
      const root = [rx, -g * 0.7, s * g * 0.4],
        knee = [rx + fx * 0.5 + 0.015, -g * 1.05, fz * 0.7],
        ank = [rx + fx * 0.85, -stand * 0.9, fz],
        foot = [rx + fx, -stand, fz * 1.18],
        toe = [rx + fx * 1.1, -stand, fz * 1.32];
      const A = [
        root,
        [rx + 0.03, -g * 1.2, s * g * 0.7],
        [rx - 0.05, -g * 1.25, s * g * 0.6],
        [rx - 0.09, -g * 1.1, s * g * 0.45],
        [rx - 0.11, -g, s * g * 0.4],
      ];
      const mid = lp(root, knee, 0.5),
        shin = addv(lp(knee, ank, 0.5), [0.004, 0.004, 0]);
      const lc = (t) => legc.map((q) => q * (1.15 - 0.5 * t));
      if (hi)
        tube(
          [root, mid, knee, shin, ank, foot, toe],
          [1.5, 1.6, 0.95, 0.8, 0.7, 0.6, 0.35].map((k) => k * r),
          lc,
          5,
          3,
          [A[0], lp(A[0], A[1], 0.5), A[1], lp(A[1], A[2], 0.5), A[2], A[3], A[4]],
        );
      else
        tube(
          [root, knee, ank, toe],
          [1.5, 1, 0.8, 0.5].map((k) => k * r),
          lc,
          5,
          3,
          [A[0], A[1], A[2], A[4]],
        );
    }
  }
  const nP = hi ? 14 : 8,
    pb = [Hx - BL * 0.05, -g * 0.6, 0],
    PT = [...Array(nP + 1)].map((_, i) => [pb[0] + (i / nP) * 0.3, pb[1], 0]);
  tube(
    PT,
    PT.map((_, i) => 0.0034 - (0.0014 * i) / nP),
    () => [0.04, 0.028, 0.02],
    6,
    3,
    PT.map(() => pb),
    (t) => t,
  );
  for (let i = 0; i < (hi ? 160 : 0); i++) {
    const t = 0.08 + rnd() * 0.42,
      an = (rnd() * 2 - 1) * 2.7,
      [ry, rz, cy] = prof(t),
      nr = [0, Math.cos(an), Math.sin(an)];
    const d = norm([-0.9 - rnd() * 0.3, nr[1] * (0.15 + 0.2 * rnd()), nr[2] * (0.15 + 0.2 * rnd())]),
      b = [Hx - t * BL, cy + ry * 0.88 * nr[1], rz * 0.88 * nr[2]];
    const L = g * (0.25 + 0.2 * rnd()),
      wd = g * 0.07,
      tg = norm(cross(d, nr)),
      v = 0.9 + 0.3 * rnd();
    const base =
      t > 0.46
        ? B.ab
        : Math.abs(an) > 2
          ? B.be
          : B.pat === 1 && Math.abs(Math.abs(an) - 1) < 0.2
            ? lp(B.th, B.mk, 0.6)
            : lp(B.th, B.mk, 0.04);
    const h = (o) =>
      vert(
        b,
        nr,
        [0, 0],
        base.map((q) => q * v),
        Z4,
        [7, ...o],
      );
    tri(h(tg.map((q) => q * wd)), h(tg.map((q) => -q * wd)), h(d.map((q) => q * L)));
  }
  const f = new Float32Array(V),
    get = (o, k) => {
      const a = new Float32Array(n * k);
      for (let i = 0; i < n; i++) a.set(f.subarray(i * 20 + o, i * 20 + o + k), i * k);
      return a;
    };
  return {
    geometry: {
      position: get(0, 3),
      normal: get(3, 3),
      uv: get(6, 2),
      color: get(8, 4),
      wind: get(12, 4),
      extra: get(16, 4),
      index: new Uint32Array(I),
    },
    tris: I.length / 3,
    waist,
  };
}
