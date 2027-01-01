const SHAPES = {
  morpho: {
    fore: [
      [0, 0.045],
      [0.25, 0.17],
      [0.55, 0.3],
      [0.82, 0.375],
      [0.985, 0.345],
      [0.975, 0.17],
      [0.91, -0.02],
      [0.84, -0.2],
      [0.74, -0.33],
      [0.4, -0.25],
      [0, -0.09],
    ],
    hind: [
      [0, -0.01],
      [0.22, 0.03],
      [0.46, -0.03],
      [0.62, -0.14],
      [0.7, -0.31],
      [0.69, -0.5],
      [0.6, -0.67],
      [0.45, -0.79],
      [0.27, -0.83],
      [0.1, -0.62],
      [0, -0.2],
    ],
    cell: [0.5, 0.19],
    hcell: 0.46,
    sc: [0.01, 0.022],
    vein: 1.0,
  },
  papilio: {
    fore: [
      [0, 0.04],
      [0.25, 0.18],
      [0.55, 0.33],
      [0.8, 0.42],
      [0.965, 0.43],
      [0.93, 0.25],
      [0.85, 0.08],
      [0.76, -0.1],
      [0.64, -0.22],
      [0.34, -0.21],
      [0, -0.08],
    ],
    hind: [
      [0, -0.01],
      [0.2, 0.01],
      [0.4, -0.05],
      [0.53, -0.16],
      [0.59, -0.31],
      [0.57, -0.46],
      [0.5, -0.6],
      [0.41, -0.7],
      [0.29, -0.72],
      [0.14, -0.52],
      [0.03, -0.18],
    ],
    cell: [0.6, 0.17],
    hcell: 0.48,
    sc: [0.008, 0.03],
    vein: 1.1,
    tail: [0.28, 0.045, 5],
  },
  caligo: {
    fore: [
      [0, 0.05],
      [0.24, 0.22],
      [0.52, 0.39],
      [0.78, 0.47],
      [0.93, 0.4],
      [0.95, 0.2],
      [0.91, -0.01],
      [0.86, -0.22],
      [0.76, -0.38],
      [0.42, -0.3],
      [0, -0.1],
    ],
    hind: [
      [0, -0.01],
      [0.24, 0.04],
      [0.5, -0.02],
      [0.67, -0.15],
      [0.75, -0.34],
      [0.73, -0.55],
      [0.63, -0.73],
      [0.47, -0.86],
      [0.28, -0.89],
      [0.1, -0.66],
      [0, -0.22],
    ],
    cell: [0.52, 0.2],
    hcell: 0.45,
    sc: [0.006, 0.012],
    vein: 1.0,
  },
  dryas: {
    fore: [
      [0, 0.035],
      [0.25, 0.15],
      [0.55, 0.26],
      [0.82, 0.31],
      [1.0, 0.27],
      [0.985, 0.17],
      [0.9, 0.06],
      [0.78, -0.05],
      [0.62, -0.12],
      [0.32, -0.12],
      [0, -0.06],
    ],
    hind: [
      [0, -0.01],
      [0.2, 0.02],
      [0.4, -0.01],
      [0.55, -0.07],
      [0.63, -0.17],
      [0.62, -0.29],
      [0.54, -0.39],
      [0.41, -0.45],
      [0.25, -0.45],
      [0.1, -0.34],
      [0, -0.13],
    ],
    cell: [0.52, 0.13],
    hcell: 0.42,
    sc: [0.004, 0.016],
    vein: 0.8,
  },
  heliconius: {
    fore: [
      [0, 0.035],
      [0.25, 0.15],
      [0.55, 0.26],
      [0.82, 0.32],
      [0.985, 0.28],
      [1.0, 0.17],
      [0.94, 0.05],
      [0.84, -0.06],
      [0.68, -0.14],
      [0.36, -0.13],
      [0, -0.065],
    ],
    hind: [
      [0, -0.01],
      [0.2, 0.02],
      [0.4, -0.01],
      [0.54, -0.08],
      [0.61, -0.19],
      [0.6, -0.32],
      [0.52, -0.43],
      [0.4, -0.5],
      [0.24, -0.5],
      [0.1, -0.38],
      [0, -0.14],
    ],
    cell: [0.55, 0.14],
    hcell: 0.44,
    sc: [0.004, 0.012],
    vein: 0.85,
  },
  siproeta: {
    fore: [
      [0, 0.045],
      [0.25, 0.19],
      [0.55, 0.33],
      [0.8, 0.41],
      [0.96, 0.4],
      [0.97, 0.25],
      [0.9, 0.06],
      [0.83, -0.13],
      [0.75, -0.28],
      [0.4, -0.23],
      [0, -0.085],
    ],
    hind: [
      [0, -0.01],
      [0.22, 0.03],
      [0.44, -0.03],
      [0.58, -0.14],
      [0.66, -0.3],
      [0.65, -0.48],
      [0.57, -0.63],
      [0.44, -0.73],
      [0.28, -0.76],
      [0.11, -0.57],
      [0, -0.19],
    ],
    cell: [0.48, 0.18],
    hcell: 0.44,
    sc: [0.014, 0.024],
    vein: 0.9,
    tail: [0.1, 0.05, 4],
    weak: 0.003,
  },
  pierid: {
    fore: [
      [0, 0.045],
      [0.25, 0.21],
      [0.54, 0.36],
      [0.8, 0.44],
      [0.95, 0.41],
      [0.96, 0.22],
      [0.92, 0.01],
      [0.87, -0.2],
      [0.78, -0.36],
      [0.42, -0.29],
      [0, -0.1],
    ],
    hind: [
      [0, -0.01],
      [0.24, 0.05],
      [0.5, 0],
      [0.67, -0.13],
      [0.75, -0.31],
      [0.74, -0.51],
      [0.65, -0.68],
      [0.5, -0.8],
      [0.3, -0.83],
      [0.11, -0.63],
      [0, -0.21],
    ],
    cell: [0.52, 0.19],
    hcell: 0.46,
    sc: [0.003, 0.006],
    vein: 0.75,
  },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k],
  mul = (a, k) => [a[0] * k, a[1] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
  len = (a) => Math.hypot(a[0], a[1]),
  nrm = (a) => mul(a, 1 / len(a));
function spline(P, n = 8) {
  const out = [],
    m = P.length - 1;
  for (let i = 0; i < m; i++)
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1].map((c) => {
          const [a, b, d, e] = [Math.max(i - 1, 0), i, i + 1, Math.min(i + 2, m)].map((j) => P[j][c]);
          return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * b - a - 3 * d + e)));
        }),
      );
    }
  out.push(P[m]);
  return out;
}
function chain(P) {
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + len(sub(P[i], P[i - 1])));
  const tot = L[L.length - 1];
  return {
    P,
    tot,
    at: (f) => {
      const s = Math.min(Math.max(f, 0), 1) * tot;
      let i = 1;
      while (i < L.length - 1 && L[i] < s) i++;
      return mix(P[i - 1], P[i], (s - L[i - 1]) / (L[i] - L[i - 1] || 1));
    },
  };
}
const area = (P) =>
  Math.abs(
    P.reduce((a, p, i) => {
      const q = P[(i + 1) % P.length];
      return a + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) / 2;
export const NRAY = 9,
  NST = 16,
  NOUT = 64;
export const rayAngle = (w, i, r) => {
  const f = Math.min(NST - 1.001, Math.max(0, (r / w.rmax) * (NST - 1))),
    j = Math.floor(f),
    o = i * NST + j;
  return w.tab[o] + (w.tab[o + 1] - w.tab[o]) * (f - j);
};
export const fromPolar = (w, r, th) => [w.o[0] + Math.cos(w.a0 - th) * r, w.o[1] + Math.sin(w.a0 - th) * r];

function buildWing(S, pts, hind) {
  const root = mix(pts[0], pts[10], 0.5);
  pts = pts.map((p, i) => (i % 10 ? p : mix(root, p, 0.6)));
  const [A, C, D] = [
    [0, 5],
    [4, 9],
    [8, 11],
  ].map(([a, b]) => chain(spline(pts.slice(a, b))));
  const all = chain([...A.P, ...C.P.slice(1), ...D.P.slice(1)]),
    fa = A.tot / all.tot,
    ft = fa + C.tot / all.tot;
  const tf = (f) => fa + (ft - fa) * f,
    df = (f) => ft + (1 - ft) * f,
    T = (f) => all.at(tf(f));
  const reach = len(sub(T(hind ? 0.45 : 0.35), root)),
    ax = nrm(sub(T(hind ? 0.4 : 0.22), root)),
    nx = [-ax[1], ax[0]];
  const Lc = (hind ? S.hcell : S.cell[0]) * reach,
    W = hind ? 0.214 * reach : S.cell[1] * 0.62;
  const at = ([a, b]) => {
    if (Math.abs(b) > 1.5) b = Math.sign(b) * Math.min(1, a * 1.05) ** 0.6 * (1 - 0.1 * a);
    else a = 0.91 + 0.05 * b + 0.04 * Math.abs(b);
    return add(add(root, ax, a * Lc), nx, b * W);
  };
  const ends = hind
    ? [fa * 0.62, ...[0.02, 0.2, 0.37, 0.54, 0.71, 0.88].map(tf), df(0.1), df(0.45)]
    : [0.5, 0.7, 0.86, 0.985].map((f) => fa * f).concat([0.2, 0.42, 0.63, 0.83].map(tf), df(0.03));
  const starts = (
    hind
      ? [
          [0.12, 2],
          [0.5, 2],
          [0.8, 2],
          [1, 0.6],
          [1, -0.1],
          [1, -0.75],
          [0.62, -2],
          [0.02, -2],
          [0.02, -2],
        ]
      : [
          [0.03, 2],
          [0.55, 2],
          [0.78, 2],
          [1, 0.8],
          [1, 0.25],
          [1, -0.3],
          [1, -0.8],
          [0.66, -2],
          [0.03, -2],
        ]
  ).map(at);
  const sc = S.sc[+hind];
  const edge = (e) => {
    const g = ends.findIndex((q) => q > e);
    let off = 0;
    if (g > 0 && e > fa * 0.97 && e < df(0.08))
      off =
        -sc *
        Math.sin((Math.PI * (e - ends[g - 1])) / (ends[g] - ends[g - 1])) ** 0.8 *
        Math.min(1, (e - fa * 0.97) / 0.03);
    const p = all.at(e);
    return add(p, nrm(sub(p, root)), off);
  };
  const dir = nrm(sub(T(0.5), root)),
    o = add(root, dir, -0.06),
    a0 = Math.atan2(dir[1], dir[0]);
  const pol = (p) => {
    const d = sub(p, o),
      t = a0 - Math.atan2(d[1], d[0]);
    return [len(d), t - 6.2832 * Math.round(t / 6.2832)];
  };
  const poly = [...Array(NOUT)].map((_, i) => edge(i / (NOUT - 1)));
  const rmax = Math.max(...poly.map((p) => pol(p)[0])) + 0.2,
    tab = new Float32Array(NRAY * NST);
  const r0 = starts.map((p) => pol(p)[0]),
    r1 = ends.map((e) => pol(all.at(e))[0]);
  ends.forEach((e, k) => {
    const a = starts[k],
      b = all.at(e),
      ctl = mix(mix(a, b, 0.4), add(a, ax, len(sub(b, a)) * 0.45), k && k < (hind ? 7 : 8) ? 0.44 : 0);
    const smp = [...Array(25)].map((_, j) => pol(mix(mix(a, ctl, j / 24), mix(ctl, b, j / 24), j / 24)));
    for (let j = 0; j < NST; j++) {
      const r = (j / (NST - 1)) * rmax;
      let q = 1;
      while (q < 24 && smp[q][0] < r) q++;
      const u = r <= smp[0][0] ? smp[0] : smp[q - 1],
        v = smp[q],
        slope = (v[1] - u[1]) / Math.max(v[0] - u[0], 0.01);
      tab[k * NST + j] = r <= u[0] ? u[1] : u[1] + slope * (Math.min(r, v[0]) - u[0]);
    }
  });
  for (let i = NST; i < tab.length; i++) tab[i] = Math.max(tab[i], tab[i - NST] + 0.012);
  const w = { S, hind, all, fa, ft, root, ax, Lc, W, reach, ends, edge, o, a0, poly, rmax, tab, r0, r1 };
  let hull = poly;
  if (hind && S.tail) {
    const [tl, tw, k] = S.tail,
      du = tw / all.tot,
      e = ends[k],
      b0 = edge(e - du),
      b1 = edge(e + du),
      c0 = mix(b0, b1, 0.5),
      dn = nrm(add([0.12, -1], nrm(sub(c0, root)), 0.3));
    w.tailE = [e - du, e + du];
    w.tailAng = Math.atan2(dn[1], dn[0]);
    w.tailC = add(c0, dn, tl * 0.68);
    w.tailRows = (
      tl > 0.2
        ? [0, 1, 0.14, 0.62, 0.35, 0.46, 0.62, 0.58, 0.85, 0.55, 0.96, 0.32, 1, 0.05]
        : [0, 1, 0.3, 0.55, 0.65, 0.28, 1, 0.08]
    ).reduce((R, v, i, A) => {
      if (i % 2) {
        const c = add(c0, dn, tl * A[i - 1]);
        R.push(
          i > 1
            ? [[c[0] - dn[1] * tw * v, c[1] + dn[0] * tw * v], c, [c[0] + dn[1] * tw * v, c[1] - dn[0] * tw * v]]
            : [b0, c0, b1],
        );
      }
      return R;
    }, []);
    hull = poly.concat(w.tailRows.flat());
  }
  w.mn = [0, 1].map((c) => Math.min(...hull.map((p) => p[c])));
  w.mx = [0, 1].map((c) => Math.max(...hull.map((p) => p[c])));
  return w;
}

export function wingSet(sp) {
  const S = SHAPES[sp.id] || SHAPES.siproeta;
  const k =
    1 +
    0.35 * (Math.min(1.25, Math.max(0.85, 2 / sp.AR / (area(spline(S.fore, 4)) + area(spline(S.hind, 4)) * 0.88))) - 1);
  let F = S.fore.map(([x, y], i) => [x, y + (k - 1) * (y - x * 0.12) * (i > 4 ? 1 : 0.3)]);
  const fl = len(F[4]);
  const H = S.hind.map(([x, y], i) => [
    x * Math.sqrt(k),
    y * k - (([0.02, 0.07, 0.06, 0.02][i] || 0) * S.hind[8][1]) / 0.8,
  ]);
  return [
    buildWing(
      S,
      F.map((p) => mul(p, 1 / fl)),
      false,
    ),
    buildWing(S, H, true),
  ];
}
