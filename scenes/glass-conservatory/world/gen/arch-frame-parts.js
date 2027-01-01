import { X, norm } from './kit.js';
import { Iron, PI, TAU, sweepS, cube, spinAt, cb, ring, leaf, boss, arc, ell, l2, d2, onXY } from './arch-iron-geo.js';
import { proto, roundel, acanthus } from './arch-iron-cast.js';
const UP = [0, 1, 0];
const newIron = (n = 2048) => {
  const m = new Iron(n);
  m.paint(m.base, 0, 0.3);
  return m;
};

export const xfDir = (p, dir, sx = 1) => {
  const A = norm([dir[0] * sx, 0, dir[1] * sx]);
  return X.basis(A, UP, [-A[2] * sx, 0, A[0] * sx], p);
};

export const column = (H, r, o = {}) =>
  proto(`rcol${H},${r},${JSON.stringify(o)}`, (m) => {
    const n = 16,
      O = [0, 0, 0],
      bands = o.bands || [];
    cube(m, o.low ? [0, 0.02, 0] : [0, -0.02, 0], [r * 3.6, o.low ? 0.06 : 0.16, r * 3.6]);
    spinAt(
      m,
      O,
      [
        [1.8, 0.05],
        [1.8, 0.1],
        [1.6, 0.12],
        [1.62, 0.16],
        [1.35, 0.21],
        [1.25, 0.27],
        [1.32, 0.3],
        [1.3, 0.34],
        [1.08, 0.4],
      ].map(([a, b]) => [a * r, b * (o.low ? 0.6 : 1)]),
      n,
    );
    const s0 = o.low ? 0.24 : 0.4,
      s1 = H - 0.36,
      fl = o.low ? s1 : s0 + (s1 - s0) * 0.42;
    spinAt(
      m,
      O,
      [
        [r * 1.04, s0],
        [r, fl],
      ],
      24,
      { mod: (a) => (Math.round((a / TAU) * 24) % 2 ? 0.86 : 1.03) },
    );
    const band = (y, q = 1) =>
      spinAt(
        m,
        O,
        [
          [r * 0.95 * q, y - 0.05],
          [r * 1.25 * q, y - 0.03],
          [r * 1.3 * q, y],
          [r * 1.25 * q, y + 0.03],
          [r * 0.95 * q, y + 0.05],
        ],
        n,
      );
    band(fl);
    if (!o.low)
      spinAt(
        m,
        O,
        [
          [r, fl],
          [r * 0.97, (fl + s1) / 2],
          [r * 0.9, s1],
        ],
        n,
      );
    for (const b of bands) band(b, 1.05);
    spinAt(
      m,
      O,
      [
        [0.9, 0],
        [1.1, 0.02],
        [1.1, 0.05],
        [0.95, 0.07],
        [1.0, 0.13],
        [1.25, 0.22],
        [1.65, 0.28],
        [1.7, 0.3],
      ].map(([a, b]) => [a * r, s1 + b]),
      n,
    );
    for (let i = 0; i < 8; i++)
      acanthus(m, (i / 8) * TAU, r * 0.98, s1 + 0.07, 0.22, r * 0.75, r * 0.95, { nv: 4, lobes: false });
    cube(m, [0, H - 0.035, 0], [r * 3.7, 0.07, r * 3.7]);
  });

export function web(m, W, h, kind = 0, t = 0.02) {
  const n = Math.max(1, Math.round(W / (h * (kind ? 1.0 : 1.15)))),
    w = W / n;
  for (let i = 0; i < n; i++) {
    const a = i * w,
      b = a + w,
      c = (a + b) / 2;
    if (kind === 0) {
      cb(
        m,
        [
          [a, 0],
          [b, h],
        ],
        0.03,
        t,
      );
      cb(
        m,
        [
          [a, h],
          [b, 0],
        ],
        0.03,
        t * 1.4,
      );
      cb(
        m,
        [
          [a, 0],
          [a, h],
        ],
        0.028,
        t * 1.2,
      );
      if (i % 2 === 0) ring(m, c, h / 2, h * 0.28, 0.024, t * 1.8, 12);
      else boss(m, c, h / 2, 0.035, 0.03, 6);
    } else {
      ring(m, c, h / 2, Math.min(w, h) / 2 - 0.01, 0.026, t * 1.3, 14);
      cb(
        m,
        [
          [a, 0],
          [a, h],
        ],
        0.026,
        t,
      );
      if (i % 3 === 1) roundel(m, c, h / 2, h * 0.36, { style: 'quat', t: t * 1.1, plain: true });
    }
  }
  cb(
    m,
    [
      [W, 0],
      [W, h],
    ],
    0.03,
    t,
  );
}

export function ellipse(cx, cz, a, b) {
  const N = 1440,
    S = [0],
    T = [0];
  for (let i = 1; i <= N; i++) {
    const t0 = ((i - 1) / N) * TAU,
      t1 = (i / N) * TAU;
    S.push(S[i - 1] + Math.hypot(a * (Math.cos(t1) - Math.cos(t0)), b * (Math.sin(t1) - Math.sin(t0))));
    T.push(t1);
  }
  const L = S[N];
  const tAt = (s) => {
    const w = ((s % L) + L) % L;
    let lo = 0,
      hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (S[m] <= w) lo = m;
      else hi = m;
    }
    return T[lo] + ((T[lo + 1] - T[lo]) * (w - S[lo])) / (S[lo + 1] - S[lo]);
  };
  const sAt = (t) => {
    const w = ((t % TAU) + TAU) % TAU,
      f = (w / TAU) * N,
      i = Math.min(N - 1, Math.floor(f));
    return S[i] + (S[i + 1] - S[i]) * (f - i) + Math.floor(t / TAU) * L;
  };
  const nT = (t) => {
    const x = Math.cos(t) / a,
      z = Math.sin(t) / b,
      l = Math.hypot(x, z);
    return [x / l, z / l];
  };
  const pT = (t, y, off = 0) => {
    const n = nT(t);
    return [cx + a * Math.cos(t) + n[0] * off, y, cz + b * Math.sin(t) + n[1] * off];
  };
  const p = (s, y, off) => pT(tAt(s), y, off);
  return { L, tAt, sAt, nT, pT, p, cx, cz, a, b };
}

export function hoop(m, E, y, sec, off = 0, n = 128) {
  const pts = [],
    U = [];
  for (let i = 0; i < n; i++) {
    pts.push(E.p((i / n) * E.L, y, off));
    U.push(UP);
  }
  sweepS(m, pts, sec, null, { loop: true, U });
}

export function bend(m, P, E, s0, y0, scale = 1) {
  const b0 = m.n,
    i0 = m.ni;
  m.put(P, X.translate(0, 0, 0));
  const d = m.d,
    I = m.idx;
  for (let i = i0; i < m.ni; i += 3) {
    const q = I[i + 1];
    I[i + 1] = I[i + 2];
    I[i + 2] = q;
  }
  for (let i = b0; i < m.n; i++) {
    const o = i * 20,
      t = E.tAt(s0 + d[o] * scale),
      [nx, nz] = E.nT(t),
      z = d[o + 2];
    const tx = -nz,
      tz = nx,
      a = d[o + 3],
      c = d[o + 5];
    d[o] = E.cx + E.a * Math.cos(t) + nx * z;
    d[o + 1] += y0;
    d[o + 2] = E.cz + E.b * Math.sin(t) + nz * z;
    d[o + 3] = tx * a + nx * c;
    d[o + 5] = tz * a + nz * c;
  }
}
const seg = (a, b, st = 0.25) => {
  const n = Math.max(1, Math.ceil(d2(a, b) / st));
  return Array.from({ length: n + 1 }, (_, i) => l2(a, b, i / n));
};

export function arcade(m, W, H, o = {}) {
  const gap = o.gap ?? 0.16,
    rise = H - gap,
    hw = W / 2,
    t = o.t ?? 0.05,
    w = o.w ?? 0.07;
  const pw = o.pw ?? 2.3;
  const A = (u) => {
    const q = Math.abs(u);
    return rise * Math.pow(Math.max(0, 1 - Math.pow(q, pw)), 1 / pw);
  };
  const Y = (x) => A((x - hw) / hw);
  const nC = W > 4.5 ? 64 : 36,
    curve = (off, n = nC) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = PI - (i / n) * PI,
          c = Math.cos(a),
          s = Math.sin(a);
        return [
          hw + Math.sign(c) * (hw - off) * Math.pow(Math.abs(c), 2 / pw),
          Math.max(0, rise - off) * Math.pow(Math.max(0, s), 2 / pw),
        ];
      });
  cb(m, curve(0), w, t, { k: 6 });
  cb(m, curve(w * 0.95), 0.026, t * 0.6, { k: 4 });
  cb(m, seg([0, -0.02], [0, H]), 0.05, t * 0.8);
  cb(m, seg([W, -0.02], [W, H]), 0.05, t * 0.8);
  const C = curve(-w / 2, 80);
  const dist = (x, y) => {
    let b = H - y;
    b = Math.min(b, x);
    for (const q of C) b = Math.min(b, Math.hypot(q[0] - x, q[1] - y));
    return b;
  };
  const H2 = newIron(4096);
  let best = [0, 0, 0];
  for (let i = 1; i < 24; i++)
    for (let j = 1; j < 24; j++) {
      const x = (hw * i) / 30,
        y = H * (1 - j / 28);
      if (y < Y(x)) continue;
      const r = dist(x, y);
      if (r > best[2]) best = [x, y, r];
    }
  let [cx, cy, r] = best;
  const cap = o.cap ?? 0.2;
  if (r > cap) {
    const k = r - cap;
    cx -= k * 0.55;
    cy += k * 0.55;
    r = cap;
    best = [cx, cy, r];
  }
  if (r > 0.06) {
    roundel(H2, cx, cy, r + 0.008, {
      style: r > 0.15 ? 'foil' : 'quat',
      petals: 6,
      t: t * 0.6,
      w: 0.028,
      plain: !o.accent,
    });
    cb(
      H2,
      [
        [cx, cy + r - 0.01],
        [cx, H],
      ],
      0.026,
      t * 0.5,
    );
    cb(
      H2,
      [
        [cx - r + 0.01, cy],
        [0, cy],
      ],
      0.026,
      t * 0.5,
    );
  }
  const wide2 = W > 4.5,
    trail = (dirX) => {
      let last = best;
      for (let k = 0; k < (wide2 ? 9 : 5); k++) {
        let nb = null;
        for (let i = 2; i < 120; i++) {
          const f = i / 120;
          let x, y, rr;
          if (dirX) {
            x = last[0] + f * hw;
            rr = (H - Y(x)) / 2 - 0.02;
            y = H - rr;
            rr = dist(x, y);
            y = H - rr;
            rr = dist(x, y);
            y = H - rr;
          } else {
            y = last[1] - f * H;
            if (y < 0.02) break;
            x = 0.08 + 0.3 * (1 - f);
            for (let it = 0; it < 6; it++) {
              rr = Math.max(0.01, dist(x, y));
              x = rr;
            }
            rr = dist(x, y);
          }
          if (x > hw - 0.12) break;
          if (rr < 0.035) break;
          rr = Math.min(rr, 0.14);
          y = dirX ? H - rr : y;
          if (!dirX) x = rr;
          if (Math.hypot(x - last[0], y - last[1]) >= rr + last[2] - 0.005) {
            nb = [x, y, rr];
            break;
          }
        }
        if (!nb || nb[2] < 0.04) break;
        if (!dirX && k > 1) break;
        if (nb[2] > 0.12)
          roundel(H2, nb[0], nb[1], nb[2] + 0.008, { style: 'spoke', petals: 4, t: t * 0.6, plain: true, w: 0.024 });
        else ring(H2, nb[0], nb[1], nb[2], 0.024, t * 0.55, nb[2] > 0.07 ? 12 : 8);
        last = nb;
      }
      return last[0] + last[2];
    };
  const xs = trail(1);
  trail(0);
  const span = hw - Math.max(xs, cx + r);
  if (span > 0.1 && o.frieze) {
    const x0 = Math.max(xs, cx + r),
      n = Math.max(1, Math.round(span / 0.3));
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) * span) / n,
        g = H - Y(x) - w / 2,
        rr = Math.min(g, span / n) / 2;
      ring(H2, x, H - g / 2, rr - 0.004, 0.024, t * 0.5, 12);
      cb(
        H2,
        [
          [x0 + (i * span) / n, Y(x0 + (i * span) / n)],
          [x0 + (i * span) / n, H],
        ],
        0.026,
        t * 0.5,
      );
    }
  } else if (span > 0.1) {
    const n = Math.max(1, Math.round(span / 0.34));
    for (let i = 0; i < n; i++) {
      const x = hw - ((i + 0.5) * span) / n;
      cb(
        H2,
        [
          [x, Y(x)],
          [x, H],
        ],
        0.026,
        t * 0.6,
      );
    }
  }
  if (o.cusps) {
    const Q = curve(w * 0.95 + 0.01, 200).slice(30, 101);
    const nk = Math.round(hw / 0.3);
    for (let i = 0; i < nk; i++) {
      const a = Q[Math.round((i / nk) * 70)],
        b = Q[Math.round(((i + 1) / nk) * 70)],
        c = l2(a, b, 0.5),
        rr = d2(a, b) / 2,
        an = Math.atan2(b[1] - a[1], b[0] - a[0]);
      cb(
        H2,
        ell(0, 0, rr, rr * 0.6, PI, 0, 6).map(([u, v]) => [
          c[0] + u * Math.cos(an) + v * Math.sin(an),
          c[1] + u * Math.sin(an) - v * Math.cos(an),
        ]),
        0.024,
        0.028,
      );
    }
  }
  m.put(H2, onXY(0, 0, 0));
  m.put(H2, onXY(W, 0, 0, -1, 1));
  cb(
    m,
    [
      [hw, rise],
      [hw, H],
    ],
    0.05,
    t,
  );
  leaf(m, [hw, rise - w * 0.8], -PI / 2, 0.13, 0.07, t * 0.7, { n: 4 });
}

export function rail(m, W, h = 0.95) {
  const n = Math.max(3, Math.round(W / 0.13)),
    w = W / n,
    hy = h - 0.16;
  for (let i = 0; i < n; i++) {
    const x = i * w;
    if (i)
      cb(
        m,
        [
          [x, 0.1],
          [x, hy],
        ],
        0.022,
        0.022,
      );
    ring(m, x + w / 2, hy + 0.066, Math.min(0.062, w / 2 - 0.006), 0.02, 0.024, 8);
  }
  const g = Math.max(1, Math.round(n / 3)),
    gw = W / g;
  for (let i = 0; i < g; i++) cb(m, arc((i + 0.5) * gw, hy, gw / 2, PI, TAU, 9), 0.022, 0.026);
}

export const girder = (W, d, kind = 0, cw = 0.12) =>
  proto(`rg${W.toFixed(2)},${d},${kind},${cw}`, (m) => {
    cube(m, [W / 2, -0.016, 0], [W, 0.032, cw]);
    cube(m, [W / 2, -d + 0.016, 0], [W, 0.032, cw]);
    const P = newIron();
    web(P, W, d - 0.06, kind);
    m.put(P, X.translate(0, -d + 0.03, 0));
  });
export function girderAB(m, a, b, d, kind = 0, cw) {
  const W = Math.hypot(b[0] - a[0], b[2] - a[2]);
  m.put(girder(W, d, kind, cw), xfDir(a, [b[0] - a[0], b[2] - a[2]]));
}
