import { X } from './kit.js';
import {
  PI,
  TAU,
  clamp,
  mix,
  ss,
  V,
  curve,
  turn,
  frames,
  loft,
  ring,
  rod,
  lump,
  block,
  nz3,
} from './ground-font-geo.js';
export function spiral(c, r0, r1, a0, turns, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = a0 + turns * TAU * t,
      r = r0 * Math.pow(r1 / r0, t);
    out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
  }
  return out;
}
export function even(P, n) {
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(...P[i].map((v, k) => v - P[i - 1][k])));
  const T = L[L.length - 1],
    out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const u = (T * i) / (n - 1);
    while (j < L.length - 2 && L[j + 1] < u) j++;
    const t = (u - L[j]) / (L[j + 1] - L[j] || 1);
    out.push(P[j].map((v, k) => mix(v, P[j + 1][k], t)));
  }
  return out;
}
export function strap(g, spine, width, dep, o = {}) {
  const F = frames(
    spine.map((p) => [p[0], p[1], o.z ? o.z(p) : 0]),
    [0, 0, 1],
  );
  const rich = (f) => {
    const w = width(f.t),
      D = dep(f.t),
      k = Math.min(1, w / 0.035),
      e = 0.012 * k,
      s = 0.03 * k;
    const H = [
      [0, -w],
      [D * 0.7, -w],
      [D * 0.82, -w * 0.9, 0.3],
      [D * 0.98, -w * 0.78],
      [D + e * 0.5, -w * 0.6],
      [D, -w * 0.42],
      [D - s, -w * 0.36, 1],
      [D - s * 1.1, 0, 0.8],
      [D - s, w * 0.36, 1],
      [D, w * 0.42],
      [D + e * 0.5, w * 0.6],
      [D * 0.98, w * 0.78],
      [D * 0.82, w * 0.9, 0.3],
      [D * 0.7, w],
      [D * 0.45, w + e * 0.3],
      [D * 0.32, w - e * 0.8, 1],
      [D * 0.22, w + e * 0.7],
      [0, w + e * 1.2],
    ];
    return [
      ...H,
      ...H.slice(1, -1)
        .reverse()
        .map((p) => [-p[0], p[1], p[2]]),
    ];
  };
  if (o.rich) return loft(g, F, rich);
  const sect = (f, i) => {
    const w = width(f.t, i),
      D = dep(f.t, i),
      e = Math.min(w * 0.28, 0.016),
      rim = w * 0.36,
      ch = Math.min(0.016, w * 0.4);
    return [
      [D, -w + e],
      [D, -w + rim],
      [D - ch, -w + rim + e * 0.6, 0.5],
      [D - ch, w - rim - e * 0.6, 0.5],
      [D, w - rim],
      [D, w - e],
      [D - e, w],
      [-D + e, w],
      [-D, w - e],
      [-D, w - rim],
      [-D + ch, w - rim - e * 0.6, 0.5],
      [-D + ch, -w + rim + e * 0.6, 0.5],
      [-D, -w + rim],
      [-D, -w + e],
      [-D + e, -w],
      [D - e, -w],
    ];
  };
  return loft(g, F, sect, { cap0: o.cap0 });
}
export function eye(g, c, r, D, petals = 5, flat = false) {
  for (const s of [1, -1])
    g.at(X.chain(X.translate(c[0], c[1], s * (D * 0.8)), X.rotX((s * PI) / 2)), () => {
      const h = r * (flat ? 0.75 : 1.3) + D * 0.2;
      turn(
        g,
        [
          [r * 1.25, -D * 0.3],
          [r * 1.25, D * 0.15],
          [r * 1.1, h * 0.55],
          [r * 0.85, h * 0.75],
          [r * 0.6, h * 0.72],
          [r * 0.5, h * 0.8],
          [r * 0.35, h * 1.05],
          [r * 0.15, h * 1.15],
          [0, h * 1.17],
        ],
        petals * 4,
        {
          raw: true,
          mod: (a, i, j, res, q) => {
            if (j >= 1 && j <= 4) {
              const k = Math.abs(Math.cos((a * petals) / 2));
              res[0] *= 0.85 + 0.25 * k;
              res[1] += r * 0.25 * k;
              q[5] = 0.5 * (1 - k);
            }
          },
        },
      );
    });
}
export function sScroll(g, cA, rA, sA, cB, rB, sB, mid, o = {}) {
  const turns = o.turns || 1.6,
    turnsB = o.turnsB || turns,
    n = o.n || 90,
    inner = o.inner || 0.3;
  const ang = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  const leave = (c, r, s, p) => ang(c, p) - s * Math.acos(clamp(r / Math.hypot(p[0] - c[0], p[1] - c[1]), -1, 1));
  const a0 = o.a0 ?? leave(cA, rA, sA, mid[0]),
    a1 = o.a1 ?? leave(cB, rB, sB, mid[mid.length - 1]);
  const A = spiral(cA, rA, rA * inner, a0, -sA * turns, 60).reverse(),
    B = spiral(cB, rB, rB * inner, a1, -sB * turnsB, 50);
  let br;
  if (o.a0 !== undefined) {
    const p0 = A[60],
      p3 = B[0],
      k = (o.pull || 0.45) * Math.hypot(p3[0] - p0[0], p3[1] - p0[1]),
      t0 = [-Math.sin(a0) * sA, Math.cos(a0) * sA],
      t1 = [-Math.sin(a1) * sB, Math.cos(a1) * sB];
    const p1 = [p0[0] + t0[0] * k, p0[1] + t0[1] * k],
      p2 = [p3[0] + t1[0] * k, p3[1] + t1[1] * k];
    br = [];
    for (let i = 1; i < 30; i++) {
      const t = i / 30,
        u = 1 - t;
      br.push([0, 1].map((e) => u * u * u * p0[e] + 3 * u * u * t * p1[e] + 3 * u * t * t * p2[e] + t * t * t * p3[e]));
    }
    br = even([...A, ...br, ...B], n);
  } else {
    const cv = curve([A[52], A[60], ...mid, B[0], B[7]], 80),
      M = mid.length + 3,
      c = cv.filter((_, i) => {
        const t = (i / 79) * M;
        return t > 1 && t < mid.length + 2;
      });
    br = even(
      curve(
        [...A.filter((_, i) => i % 2 == 0), ...c.filter((_, i) => i % 3 == 1), ...B.filter((_, i) => i % 2 == 0)],
        300,
      ),
      n,
    );
  }
  return finish(g, br, A, B, o, rA, rB, inner, turns, turnsB, cA, cB);
}
function finish(g, sp, A, B, o, rA, rB, inner, turns, turnsB, cA, cB) {
  const len = (P) => {
    let l = 0;
    for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    return l;
  };
  const la = len(A),
    lb = len(B),
    T = len(sp),
    ta = la / T,
    tb = 1 - lb / T,
    D0 = o.dep || 0.08,
    ed = o.eyeDep ?? 0.8;
  const gw = (r, tr) => r * (1 - Math.pow(inner, 1 / tr)) * (o.thick || 0.5) + r * 0.02,
    wa = gw(rA, turns),
    wb = gw(rB, turnsB);
  const width = (t) =>
    t < ta
      ? Math.max(0.004, gw(rA * (inner + (1 - inner) * (t / ta)), turns))
      : t > tb
        ? Math.max(0.004, gw(rB * (inner + (1 - inner) * ((1 - t) / (1 - tb))), turnsB))
        : mix(wa, wb, (t - ta) / (tb - ta)) * (1 + (o.swell ?? 0.5) * Math.sin(((t - ta) / (tb - ta)) * PI));
  const dep = (t) =>
    D0 *
    (t < ta
      ? mix(ed, 1, t / ta)
      : t > tb
        ? mix(ed, 1, (1 - t) / (1 - tb))
        : 1 - 0.1 * Math.sin(((t - ta) / (tb - ta)) * PI));
  g.stone();
  strap(g, sp, width, dep, o);
  for (const [c, r] of [
    [cA, rA],
    [cB, rB],
  ])
    eye(g, c, r * (inner + 0.12), D0 * ed + 0.004, o.petals || 5, o.rich);
  const N = sp.length;
  return {
    sp,
    ta,
    tb,
    width,
    dep,
    bridge: (m0 = 0, m1 = 0) => sp.slice(Math.round(ta * (N - 1)) + m0, Math.round(tb * (N - 1)) + 1 - m1),
  };
}
export function web(g, P, Q, D, rows = 6, o = {}) {
  const n = P.length - 1;
  for (const s of [1, -1])
    g.surf(
      n,
      rows,
      (i, j, q) => {
        const t = j / rows;
        q[0] = mix(P[i][0], Q[i][0], t);
        q[1] = mix(P[i][1], Q[i][1], t);
        q[2] = s * (D + (o.mod ? o.mod(i / n, t, q) : 0));
        q[5] = Math.max(q[5], 0.8 * (1 - ss(0, 0.25, t)));
      },
      { out: [0, 0, s] },
    );
}
export function leaf(g, S, side, w, o = {}) {
  const F = frames(S, side),
    lobes = o.lobes || 4,
    nu = o.nu || 8,
    th = o.th ?? w * 0.18,
    sg = o.sg || 1;
  const secs = F.map((f, i) => {
    const t = f.t,
      env = Math.pow(Math.sin(PI * clamp(0.12 + t * 0.88, 0, 1)), 0.6) * (t > 0.97 ? 0.3 : 1);
    const ph = (t * lobes) % 1,
      lb = 0.62 + 0.38 * Math.sin(ph * PI),
      W = w * env * lb + 0.002,
      top = [];
    for (let k = 0; k <= nu; k++) {
      const u = (k / nu) * 2 - 1,
        au = Math.abs(u);
      const rib = Math.exp(-au * au * 30) * th * 0.9,
        cup = w * (o.cup ?? 0.22) * env * (au * au) - w * 0.12 * env * Math.sin(ph * PI) * au;
      const vein = th * 0.5 * Math.sin((ph + au * 0.5) * TAU) * au;
      top.push([
        u * W,
        sg * (cup + rib + vein * 0.6 + (o.lift || 0) * env),
        au < 0.4 && au > 0.1 ? 0.3 : (1 - Math.sin(ph * PI)) * 0.4 * au,
        -au * W * 0.35,
      ]);
    }
    if (o.open) return top;
    return [...top, [0, sg * ((o.lift || 0) * env - th), 0.4, 0]];
  });
  return loft(g, F, (f) => secs[Math.round(f.t * (F.length - 1))], {
    closed: !o.open,
    flip: o.open ? sg > 0 : false,
    cap1: false,
  });
}
export function rosette(g, r, h = r * 0.5, petals = 8) {
  turn0(g, () =>
    turn(
      g,
      [
        [r * 0.95, -h * 0.4],
        [r, 0],
        [r, h * 0.35],
        [r * 0.85, h * 0.6],
        [r * 0.6, h * 0.55],
        [r * 0.5, h * 0.5],
        [r * 0.55, h * 0.75],
        [r * 0.35, h * 0.85],
        [r * 0.25, h * 0.8],
        [r * 0.2, h * 1.1],
        [0, h * 1.2],
      ],
      petals * 4,
      {
        raw: true,
        mod: (a, i, j, res, q) => {
          if (j < 6) {
            const k = Math.sqrt(Math.abs(Math.cos((a * petals) / 2)));
            res[0] *= 0.72 + 0.28 * k;
            res[1] += h * 0.3 * (k - 0.5) * (j > 1);
            q[5] = 0.6 * (1 - k);
          } else if (j < 8) {
            const k = Math.abs(Math.sin((a * petals) / 2));
            res[0] *= 0.75 + 0.3 * k;
            q[5] = 0.4 * (1 - k);
          }
        },
      },
    ),
  );
}
export const turn0 = (g, fn, o = [0, 0, 0]) => g.at(X.chain(X.translate(...o), X.rotX(PI / 2)), fn);
export function dentil(g, w, h, d, broken = 0) {
  const c = w * 0.16,
    D = d * (1 - broken * 0.6),
    x = w / 2;
  const pts = [
    [-x, 0],
    [x, 0],
    [x, h],
    [-x, h],
  ];
  g.surf(
    4,
    2,
    (i, j, q) => {
      const p = pts[i % 4],
        ch = j === 2 ? c : 0;
      q[0] = p[0] - Math.sign(p[0]) * ch;
      q[1] = p[1] + (p[1] ? -ch : ch);
      q[2] = j === 0 ? -0.01 : j === 1 ? D - c : D - broken * d * 0.3 * (i % 2);
      q[5] = j === 0 ? 0.6 : 0;
      q[6] = j === 1 ? 0.35 : 0;
    },
    {
      out: (i, j) => {
        const a = pts[i],
          b = pts[(i + 1) % 4];
        return [a[0] + b[0], a[1] + b[1] - h, 0.001];
      },
    },
  );
  g.poly(
    pts.map((p, i) => {
      const k = i;
      return [p[0] - Math.sign(p[0]) * c, p[1] + (p[1] ? -c : c), D - broken * d * 0.3 * (k % 2)];
    }),
    [0, 0, 1],
  );
}
export function swag(g, path, outN, R, o = {}) {
  const n = o.n || 26,
    S = [];
  for (let i = 0; i < n; i++) S.push(path(i / (n - 1)));
  const rad = (t) => R * (0.28 + 0.72 * Math.pow(Math.sin(PI * t), o.pow || 0.7));
  const F = frames(S, (i) => outN(i / (n - 1)));
  const seed = g.rand(0, 50);
  loft(g, F, (f) => {
    const r = rad(f.t) * 0.72;
    return ring(8, r, r).map((p, k) => {
      const w = 0.8 + 0.5 * nz3(f.t * 12 + seed, k * 0.9, 1);
      return [p[0] * w, p[1] * w, 0.6];
    });
  });
  const cnt = Math.round(F[n - 1].L / (R * (o.density || 0.62)));
  for (let k = 0; k < cnt; k++) {
    const t = clamp((k + g.rand(0.1, 0.9)) / cnt, 0.03, 0.97),
      f = F[Math.round(t * (n - 1))],
      r = rad(t),
      a = g.rand(-1.7, 1.7);
    const N = V.norm(V.add(V.mul(f.A, Math.cos(a)), V.mul(f.B, Math.sin(a))));
    const c = V.mad(f.p, N, r * 0.72),
      dir = t < 0.5 ? 1 : -1,
      T = V.mul(f.T, dir);
    if (g.rand() < (o.fruit ?? 0.5) && r > R * 0.45) {
      const s = r * g.rand(0.36, 0.52);
      lump(g, c, [s, s * 0.95, s], 7, 4, {
        mod: (x, y, z, q) => {
          q[5] = x * N[0] + y * N[1] + z * N[2] < 0 ? 0.7 : 0;
          return 1 - 0.2 * Math.exp(-((1 - (x * N[0] + y * N[1] + z * N[2])) * 12));
        },
      });
    } else {
      const L = Math.max(R * 1.3, r * 2.0),
        side = V.norm(V.cross(N, T)),
        jit = g.rand(-0.6, 0.6),
        D = V.norm(V.mad(T, side, jit)),
        sd = V.norm(V.cross(D, N));
      const base = V.mad(c, D, -L * 0.5),
        sp = [];
      for (let i = 0; i < 6; i++) {
        const u = i / 5;
        sp.push(V.mad(V.mad(base, D, u * L), N, r * (0.1 + 0.28 * Math.sin(u * PI * 0.8))));
      }
      leaf(g, sp, sd, L * 0.26, { nu: 4, lobes: 1, open: true, sg: -1, cup: -0.25, th: L * 0.05 });
    }
  }
  for (const t of o.ties || [0.3, 0.7]) {
    const f = F[Math.round(t * (n - 1))],
      r = rad(t) * 1.05,
      G2 = [-0.012, 0, 0.012].map((s, i) => ({ ...f, p: V.mad(f.p, f.T, s + 0), t: i / 2 }));
    loft(g, G2, (ff) => ring(10, r * (0.92 + 0.15 * Math.sin(ff.t * PI))));
  }
}
export function drop(g, top, L, R) {
  for (let i = 0, y = 0; i < 4; i++) {
    const s = R * (1 - i * 0.2);
    y -= s * 0.85;
    lump(g, [top[0], top[1] + y, top[2]], [s, s * 1.1, s * 0.8], 8, 5);
    y -= s * 0.6;
  }
  rod(g, [top, [top[0], top[1] - L, top[2]]], (t) => R * 0.4 * (1 - t * 0.8), 5, { side: [0, 0, 1] });
}
export function scallop(g, r, o = {}) {
  const ribs = o.ribs || 11,
    per = o.per || 6,
    nu = ribs * per,
    nv = o.nv || 10,
    span = o.span || 2.6,
    bulge = o.bulge ?? r * 0.35;
  g.surf(nu, nv, (i, j, q) => {
    const u = (i / nu) * 2 - 1,
      t = 0.06 + (0.94 * j) / nv,
      a = (u * span) / 2,
      ph = (i % per) / per,
      rib = Math.sin(ph * PI);
    const R = r * (t * (1 + 0.05 * rib * ss(0.6, 1, t))) * (1 - 0.25 * u * u * u * u),
      edge = j === nv ? 0 : 1;
    let z = bulge * Math.sin(Math.min(1, t * 1.05) * PI * 0.85) * Math.cos(u * 1.2) + r * 0.07 * rib * t;
    if (j === nv) z = o.back ?? -0.02;
    if (i === 0 || i === nu) z = Math.min(z, 0) + (o.back ?? -0.02);
    q[0] = Math.sin(a) * R;
    q[1] = Math.cos(a) * R * (o.sy || 1);
    q[2] = z * (j === nv ? 1 : 1 + 0.1);
    q[5] = (1 - rib) * 0.6;
  });
  lump(g, [0, r * 0.05, bulge * 0.2], [r * 0.16, r * 0.12, bulge * 0.6 + 0.01], 8, 5);
}
export function urn(g, H, o = {}) {
  const s = H / 0.5,
    P = [
      [0.09, 0],
      [0.092, 0.012],
      [0.085, 0.022],
      [0.06, 0.03],
      [0.04, 0.045],
      [0.03, 0.07],
      [0.045, 0.082],
      [0.048, 0.09],
      [0.035, 0.1],
      [0.06, 0.108],
      [0.09, 0.13],
      [0.112, 0.165],
      [0.122, 0.2],
      [0.12, 0.225],
      [0.114, 0.232],
      [0.122, 0.24],
      [0.126, 0.25],
      [0.124, 0.262],
      [0.112, 0.268],
      [0.1, 0.275],
      [0.085, 0.3],
      [0.06, 0.325],
      [0.035, 0.34],
      [0.03, 0.35],
      [0.04, 0.358],
      [0.03, 0.368],
    ].map((p) => [p[0] * s * (o.fat || 1), p[1] * s]);
  const seg = o.seg || 48,
    gad = o.gad || 12;
  turn(g, P, seg, {
    raw: true,
    mod: (a, i, j, res, q) => {
      if (j > 9 && j < 14) {
        const k = Math.pow(Math.abs(Math.sin((a * gad) / 2)), 0.6),
          e = j === 13 ? 0.5 : 1;
        res[0] += 0.012 * s * (k - 0.4) * e;
        q[5] = 0.6 * (1 - k);
      }
      if (j >= 19 && j < 22 && o.scales) {
        const k = Math.abs(Math.sin((a * gad) / 2 + (j % 2) * 1.57));
        res[0] += 0.006 * s * k;
        q[5] = 0.4 * (1 - k);
      }
    },
  });
  const C = [
    [0.03, 0.366],
    [0.045, 0.385],
    [0.052, 0.41],
    [0.048, 0.44],
    [0.036, 0.468],
    [0.018, 0.49],
    [0, 0.505],
  ].map((p) => [p[0] * s, p[1] * s]);
  const fine = [];
  for (let i = 0; i < C.length - 1; i++)
    for (let k = 0; k < 2; k++) fine.push([mix(C[i][0], C[i + 1][0], k / 2), mix(C[i][1], C[i + 1][1], k / 2)]);
  fine.push(C[C.length - 1]);
  turn(g, fine, 24, {
    raw: true,
    mod: (a, i, j, res, q) => {
      const k = 0.5 + 0.5 * Math.sin(a * 6 + j * 0.9);
      res[0] *= 1 + 0.22 * k * ss(0, 3, j);
      q[5] = 0.5 * (1 - k);
    },
  });
  if (o.handles)
    for (const sd of [1, -1])
      g.at(X.scale(sd * s, s, s), () =>
        rod(
          g,
          curve(
            [
              [0.115, 0.25, 0],
              [0.16, 0.29, 0],
              [0.17, 0.25, 0],
              [0.15, 0.2, 0],
              [0.115, 0.17, 0],
            ],
            12,
          ),
          (t) => 0.014 - 0.004 * t,
          6,
          { side: [0, 0, 1] },
        ),
      );
}
