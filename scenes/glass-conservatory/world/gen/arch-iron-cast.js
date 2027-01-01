import { clamp, mix } from '../layout.js';
import * as G from './arch-iron-geo.js';
const {
  PI,
  TAU,
  MINW,
  Iron,
  cb,
  ring,
  leaf,
  boss,
  rosette,
  plate,
  arc,
  ell,
  bez,
  d2,
  l2,
  resamp,
  spline,
  scroll,
  tendril,
  spinAt,
} = G;

const cache = new Map();
export function proto(key, fn) {
  let P = cache.get(key);
  if (!P) {
    P = new Iron(2048);
    P.paint(P.base, 0, 0.3);
    cache.set(key, P);
    fn(P);
  }
  return P;
}
export const clearProtos = () => cache.clear();
const pol = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
const angTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const W_ = (v) => Math.max(MINW, v);

export function roundel(m, cx, cy, R, o = {}) {
  const c = [cx, cy],
    w = W_(o.w ?? clamp(R * 0.13, 0.02, 0.045)),
    t = o.t ?? clamp(R * 0.14, 0.022, 0.05),
    q = o.q ?? 1;
  const sw = W_(w * 0.7),
    st = Math.max(0.018, t * 0.7),
    petals = o.petals ?? (R > 0.3 ? 8 : R > 0.16 ? 6 : 4);
  ring(m, cx, cy, R - w / 2, w, t, o.n || Math.round(G.segsFor(R, q)), { k: R > 0.25 ? 6 : 4 });
  const ri = R - w * 0.8,
    style = o.style ?? (R > 0.17 ? 'foil' : 'spoke'),
    rot = o.rot ?? PI / 2;
  if (style === 'foil') {
    const r0 = ri * 0.3;
    for (let k = 0; k < petals; k++) {
      const a = rot + (k / petals) * TAU,
        half = ((PI * r0) / petals) * 0.8,
        mid = (r0 + ri) / 2,
        spread = Math.min(mid * Math.sin(PI / petals) * 0.95, (ri - r0) * 0.4);
      const P = (s, e) => pol(pol(c, s, a), e, a + PI / 2),
        n = G.LOD.fine ? 7 : R > 0.3 ? 4 : 3;
      const A = bez(P(r0, half * 0.5), P(r0 + (ri - r0) * 0.3, spread * 1.5), P(ri, spread * 1.3), P(ri, 0), n),
        B = bez(P(ri, 0), P(ri, -spread * 1.3), P(r0 + (ri - r0) * 0.3, -spread * 1.5), P(r0, -half * 0.5), n);
      cb(m, [...A, ...B.slice(1)], sw, st, { k: 4 });
      if (R > 0.24) leaf(m, pol(c, r0 * 0.9, a), a, (ri - r0) * 0.62, spread * 0.75, st, { n: 3 });
    }
  } else if (style === 'leaf') {
    for (let k = 0; k < petals; k++) {
      const a = rot + (k / petals) * TAU;
      leaf(m, pol(c, ri * 0.15, a), a, ri * 0.95, Math.max(0.03, ((ri * 2.4) / petals) * 0.8), st, { n: 3 });
    }
  } else if (style === 'wheel') {
    for (let k = 0; k < petals; k++) {
      const a = rot + (k / petals) * TAU;
      leaf(m, pol(c, ri * 0.3, a), a, ri * 0.8, ri * 0.5, st, { n: 3 });
    }
  } else if (style === 'swirl') {
    for (let k = 0; k < petals; k++) {
      const a = rot + (k / petals) * TAU;
      cb(
        m,
        [0, 0.25, 0.5, 0.75, 1].map((u) => pol(c, mix(ri * 0.2, ri, u), a + u * 1.1)),
        sw,
        st,
        { k: 4 },
      );
    }
  } else if (style === 'quat') {
    for (let k = 0; k < 4; k++) {
      const a = rot + (k * PI) / 2,
        p = pol(c, ri * 0.55, a);
      cb(m, arc(p[0], p[1], ri * 0.42, a - 2.3, a + 2.3, 6), sw, st, { k: 4 });
    }
  } else
    for (let k = 0; k < petals; k++) {
      const a = rot + PI / petals + (k / petals) * TAU;
      cb(m, [pol(c, ri * 0.3, a), pol(c, ri, a)], sw, st, { k: 4 });
    }
  const un = o.plain ? () => 0 : m.mark();
  if (R > 0.14 && style !== 'wheel')
    rosette(m, cx, cy, ri * (style === 'foil' ? 0.36 : 0.45), t * 0.75, R > 0.3 ? 8 : 6);
  else boss(m, cx, cy, ri * 0.5, t * 0.8, 8);
  un();
}

function Field(A, B) {
  const pts = [...A, ...B];
  const near = (S, q) => {
    let b = 1e9,
      bp = S[0];
    for (const p of S) {
      const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
      if (d < b) {
        b = d;
        bp = p;
      }
    }
    return [Math.sqrt(b), bp];
  };
  const relax = (c, it = 8) => {
    for (let i = 0; i < it; i++) {
      const [da, a] = near(A, c),
        [db, b] = near(B, c),
        l = d2(a, b) || 1,
        s = (db - da) / 2;
      c = [c[0] + ((b[0] - a[0]) / l) * s, c[1] + ((b[1] - a[1]) / l) * s];
    }
    return c;
  };
  return { near, relax, r: (c) => Math.min(near(A, c)[0], near(B, c)[0]) };
}

export function gore(m, A, B, o = {}) {
  const Ad = resamp(A, 160),
    Bd = resamp(B, 160),
    F = Field(Ad, Bd),
    t = o.t ?? 0.03,
    w = o.w ?? 0.03;
  const med = [];
  for (let i = 3; i < 158; i += 2) {
    const c = F.relax(l2(Ad[i], F.near(Bd, Ad[i])[1], 0.5));
    med.push({ c, r: F.r(c), i });
  }
  let top = 0;
  med.forEach((e, i) => {
    if (e.r > med[top].r) top = i;
  });
  if (o.topAt !== undefined) top = Math.round(o.topAt * (med.length - 1));
  const T = med[top],
    R = T.r + w * 0.2,
    placed = [[T.c[0], T.c[1], R]];
  if (o.tall) {
    const find = (vr, d) => {
      let best = med[top];
      for (let i = top; i > 0 && i < med.length - 1; i += d) {
        if (med[i].r < vr + w * 0.35) break;
        best = med[i];
        if (d2(med[i].c, T.c) > o.tall) break;
      }
      return [best.c[0], best.c[1], vr];
    };
    const A1 = find(T.r * 0.78, 1),
      B1 = find(T.r * 0.66, -1);
    const SP = scroll(m, A1, B1, 1, -1, w * 1.1, t, { ta: 1.35, tb: 1.3, per: 18, eyes: true, cap: true });
    for (const V of [A1, B1])
      for (const S of [Ad, Bd]) {
        const [dd, q] = F.near(S, V),
          g = angTo(V, q);
        const p = SP.reduce((b, s) => (d2(s, q) < d2(b, q) ? s : b));
        cb(m, [p, pol(q, 0.025, g)], w * 0.75, t * 0.9);
      }
    return [A1, B1];
  }
  const poly = [...resamp(A, 40), ...resamp(B, 40).reverse()],
    inside = (q) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i],
          b = poly[j];
        if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
      }
      return c;
    };
  const rn = w * (o.sw ?? 0.95),
    minR = Math.max(0.05, w * 1.9);
  for (const dir of [-1, 1]) {
    let prev = placed[0],
      i = top,
      sense = dir * (o.sense ?? 1);
    const chain = [];
    while (i > 0 && i < med.length - 1 && chain.length < (o.maxN ?? 4)) {
      i += dir;
      const e = med[i];
      const vr = Math.min(e.r - rn * 0.45, o.maxV ?? 0.2);
      if (vr < minR) {
        if (chain.length || d2(e.c, prev) > prev[2]) break;
        else continue;
      }
      const V = [e.c[0], e.c[1], vr],
        paired = chain.length % 2 === 1,
        gap = !chain.length ? prev[2] + vr * 1.1 : (prev[2] + vr) * (paired ? 1.25 : 1.12);
      if (d2(e.c, prev) < gap + rn * (paired ? 1 : 1.3)) continue;
      chain.push(V);
      placed.push(V);
      prev = V;
    }
    const drawn = [],
      snap = (q) => drawn.reduce((b, s) => (d2(s, q) < d2(b, q) ? s : b), drawn[0]);
    for (let k = 0; k < chain.length; k += 2) {
      const V = chain[k],
        U2 = chain[k + 1],
        before = k ? chain[k - 1] : placed[0],
        hi = V[2] > 0.1,
        lw = rn * clamp(0.6 + V[2] * 3.2, 0.85, 1.35),
        per = hi ? 15 : 11,
        kk = hi ? 6 : 4;
      let P;
      if (U2) {
        P = scroll(m, V, U2, sense, -sense, lw * 1.15, t, { ta: 1.35, tb: 1.3, per, eyes: U2[2] > 0.075, k: kk });
        if (V[2] > 0.075 && U2[2] <= 0.075) boss(m, P[0][0], P[0][1], lw * 0.8, t * 0.75, 6);
      } else {
        const a0 = angTo(V, before),
          a1 = angTo(before, V);
        P = tendril(m, pol(before, before[2] - rn * 0.3, a1 - sense * 0.5), a1 + sense * 0.9, V, sense, lw * 1.1, t, {
          turns: 1.3,
          per,
          eye: V[2] > 0.08,
          k: kk,
          n: 6,
          reach: 0.5,
        });
      }
      drawn.push(...P);
      const ax = angTo(before, V),
        g0 = k ? snap(pol(before, before[2], ax)) : pol(before, before[2] - rn * 0.2, ax),
        g1 = snap(pol(V, V[2], ax + PI));
      {
        cb(m, [g0, g1], lw * 1.5, t * 1.5, { k: 4 });
        const gc = l2(g0, g1, 0.5);
        if (V[2] > 0.085)
          for (const sd of [-1, 1]) {
            let ll = V[2] * 1.15;
            const la = ax + sd * 1.9,
              tip = pol(gc, ll, la);
            if (!inside(tip)) ll *= 0.65;
            if (inside(pol(gc, ll, la)))
              leaf(m, gc, la, ll, V[2] * 0.42, t * 1.05, { curl: sd * 0.8, n: 5, lobes: V[2] > 0.14 });
          }
      }
      sense = -sense;
    }
    let j = clamp(i, 0, med.length - 1),
      cnt = 0;
    for (; j > 0 && j < med.length - 1; j += dir) {
      const e = med[j];
      if (e.r < 0.045) break;
      if (d2(e.c, prev) < prev[2] + e.r + rn) continue;
      ring(m, e.c[0], e.c[1], e.r - MINW * 0.35, W_(rn * 0.7), t * 0.8, 12, { k: 4 });
      cb(
        m,
        [
          chain.includes(prev) ? snap(e.c) : pol(prev, prev[2] * 0.95, angTo(prev, e.c)),
          pol(e.c, e.r - 0.01, angTo(e.c, prev)),
        ],
        W_(rn * 0.9),
        t * 0.9,
      );
      placed.push([e.c[0], e.c[1], e.r]);
      prev = placed[placed.length - 1];
      if (++cnt > 1) break;
    }
    for (const V of chain)
      for (const S of [Ad, Bd]) {
        const [dd, q] = F.near(S, V);
        if (dd > V[2] + rn * 0.8 || (drawn.length && d2(snap(q), q) > dd - V[2] + rn * 0.6 && d2(snap(q), q) < dd + rn))
          cb(m, [snap(q), q], W_(rn * 0.7), t * 0.8);
        else if (V[2] > 0.12) {
          const c = pol(V, V[2], angTo(V, q));
          cube2(m, c, angTo(V, q) + PI / 2, rn * 2.2, rn * 1.3, t * 1.5);
        }
      }
  }
  if (o.corner) {
    const C = o.corner,
      a = angTo(T.c, C),
      p = pol(T.c, R - w, a);
    leaf(m, p, a, d2(p, C) * 0.95, R * 0.35, t, { n: 6, lobes: 1 });
    for (const s of [-1, 1])
      leaf(m, pol(T.c, R - w, a + s * 0.35), a + s * 0.55, R * 0.75, R * 0.25, t, { curl: -s * 1.0, n: 5 });
  }
  return placed;
}

export function offset(P, dist) {
  return P.map((p, i) => {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(P.length - 1, i + 1)],
      l = d2(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * dist, p[1] + ((b[0] - a[0]) / l) * dist];
  });
}

export function bracket(Wd, Ht, o = {}) {
  return proto(`br${Wd},${Ht},${JSON.stringify(o)}`, (m) => {
    const s = Math.min(Wd, Ht),
      cw = clamp(s * 0.06, 0.03, 0.065),
      t = o.t ?? clamp(s * 0.04, 0.024, 0.04),
      ft = t * 1.5;
    const kq = o.full ?? 0.36,
      A = bez(
        [cw * 0.4, -Ht],
        [Wd * kq * 0.3, -Ht * kq],
        [Wd * kq, -Ht * kq * 0.3],
        [Wd, -cw * 0.4],
        s > 0.8 ? 18 : 12,
      );
    cb(m, A, cw, ft, { k: 6, cap: true });
    cb(
      m,
      [
        [cw * 0.4, -Ht],
        [cw * 0.4, 0],
      ],
      cw * 0.8,
      t * 1.2,
      { k: 4, cap: true },
    );
    cb(
      m,
      [
        [0, -cw * 0.4],
        [Wd, -cw * 0.4],
      ],
      cw * 0.8,
      t * 1.15,
      { k: 4, cap: true },
    );
    const Ai = offset(A, cw / 2).filter((p) => p[0] > cw * 0.6 && p[1] < -cw * 0.6);
    gore(
      m,
      Ai,
      [
        [cw * 0.8, -Ht],
        [cw * 0.8, -cw * 0.8],
        [Wd, -cw * 0.8],
      ],
      {
        t,
        w: clamp(s * 0.032, 0.02, 0.04),
        maxN: o.maxN ?? 2,
        corner: s > 0.7 ? [cw, -cw] : null,
        roundel: o.roundel,
        sense: -1,
      },
    );
    if (o.cusps) {
      const Q = resamp(A, 40);
      for (let k = 0; k < o.cusps; k++) {
        const i = Math.round(mix(4, 36, k / (o.cusps - 1))),
          j = i + Math.max(1, Math.floor(32 / o.cusps));
        if (j > 40 || k === o.cusps - 1) break;
        const c = l2(Q[i], Q[j], 0.5),
          r = d2(Q[i], Q[j]) / 2,
          a = angTo(Q[i], Q[j]);
        cb(
          m,
          ell(0, 0, r, r * 0.6, 0, -PI, 6).map(([u, v]) => [
            c[0] + u * Math.cos(a) - v * Math.sin(a),
            c[1] + u * Math.sin(a) + v * Math.cos(a),
          ]),
          W_(cw * 0.4),
          t * 0.8,
          { k: 4 },
        );
        leaf(m, Q[i], a - PI / 2, cw * 1.3, cw * 0.8, t * 0.8, { n: 3 });
      }
    }
  });
}

export function frieze(len, h, b = 0.036) {
  return proto(`fz${len},${h},${b}`, (m) => {
    const y = -h / 2,
      R = h / 2 + 0.006,
      sw = b * 0.9,
      free = len / 2 - R,
      t = Math.max(0.026, b * 0.9),
      ri = R - b * 0.8,
      c = [0, y];
    ring(m, 0, y, R - b / 2, b, t * 1.3, 24, { flat: true });
    for (let k = 0; k < 6; k++) {
      const a = PI / 2 + (k / 6) * TAU;
      leaf(m, pol(c, ri * 0.15, a), a, ri * 0.95, ri * 0.42, t, { n: 4 });
    }
    {
      const un = m.mark();
      boss(m, 0, y, ri * 0.3, 0.03, 10);
      un();
    }
    if (free < 0.04) return;
    const H = new Iron(2048);
    H.paint(H.base, 0);
    const x0 = R - 0.012,
      x1 = len / 2,
      Lf = x1 - R;
    if (Lf < h * 0.55) {
      cb(
        H,
        [
          [x0, y],
          [x1 + 0.008, y],
        ],
        sw * 1.1,
        t,
      );
      if (Lf > 0.11) {
        const vr = Math.min(h * 0.16, Lf * 0.36),
          cx = R + Lf / 2,
          dy = Math.min(h * 0.5 - vr - 0.03, vr * 1.7);
        scroll(H, [cx, y + dy, vr], [cx, y - dy, vr], -1, -1, sw, t, {
          ta: 0.95,
          tb: 0.95,
          per: 14,
          sh: 0.6,
          bow: 0.05,
        });
      }
    } else {
      const k = Math.max(1, Math.max(Math.round(Lf / (h * 1.5)), Lf > h * 1.6 ? 2 : 1)),
        P = Lf / k,
        vr = Math.min((h - sw) * 0.31, P * 0.22),
        dy = (h - sw * 0.8) / 2 - vr + 0.004;
      for (let j = 0; j < k; j++) {
        const sd = j % 2 ? -1 : 1,
          a = R + j * P,
          span = P - 2 * vr - Math.min(0.06, P * 0.06),
          cx = a + P / 2;
        const A = [cx - span / 2, y - sd * dy, vr],
          B = [cx + span / 2, y + sd * dy, vr];
        scroll(H, A, B, -sd, sd, sw * 1.12, t, { ta: 1.2, tb: 1.2, per: 16, sh: 0.62, eyes: true, plain: true });
        cb(
          H,
          [
            [j ? a - 0.004 : R * 0.6, A[1]],
            [A[0] - vr + 0.012, A[1]],
          ],
          sw * 1.1,
          t * 1.1,
        );
        cb(
          H,
          [
            [B[0] + vr - 0.012, B[1]],
            [a + P + 0.008, B[1]],
          ],
          sw * 1.1,
          t * 1.1,
        );
      }
    }
    m.put(H, G.onXY(0, 0, 0));
    m.put(H, G.onXY(0, 0, 0, -1, 1));
  });
}

export function crest(w, h, cheap = false) {
  return proto(`cr${w},${h},${cheap}`, (m) => {
    const n = cheap ? 6 : 9;
    cb(
      m,
      [
        [0, -0.01],
        [0, h * 0.75],
      ],
      0.024,
      0.024,
    );
    leaf(m, [0, h * 0.68], PI / 2, h * 0.32, w * 0.22, 0.03, { n: 4 });
    const r = w * 0.17;
    for (const s of [-1, 1]) {
      tendril(m, [0, h * 0.2], s > 0 ? 0.9 : PI - 0.9, [s * w * 0.3, h * 0.45, r], -s, 0.022, 0.022, {
        turns: 0.85,
        per: n + 2,
        n: 4,
      });
      if (!cheap) leaf(m, [s * w * 0.5, 0], PI / 2, h * 0.3, w * 0.16, 0.026, { n: 3 });
    }
  });
}

export const finial = (h = 0.5, r = 0.06) =>
  proto('fin' + h + r, (m) =>
    spinAt(
      m,
      [0, 0, 0],
      [
        [1, 0],
        [1, 0.05],
        [0.55, 0.1],
        [0.4, 0.16],
        [0.9, 0.26],
        [1.05, 0.34],
        [0.8, 0.43],
        [0.35, 0.5],
        [0.3, 0.58],
        [0.6, 0.65],
        [0.3, 0.73],
        [0.18, 0.85],
        [r > 0.07 ? 0.008 / r : 0.008 / r, 1],
      ]
        .map(([a, b]) => [Math.max(0.008, a * r), b * h])
        .concat([[0, h]]),
      10,
    ),
  );

export function fanlight(m, cx, cy, R, o = {}) {
  const c = [cx, cy],
    w = clamp(R * 0.05, 0.03, 0.07),
    t = clamp(R * 0.05, 0.035, 0.07),
    sw = clamp(R * 0.024, 0.02, 0.034),
    st = t * 0.6;
  const N = o.rays ?? (R > 1.4 ? 12 : R > 1 ? 8 : 6),
    nA = Math.round(14 + R * 12),
    dirY = o.down ? -1 : 1;
  const P = (r, a) => [cx + r * Math.cos(a), cy + dirY * r * Math.sin(a)],
    A = (r, a0, a1, n) => arc(cx, cy, r, a0 * dirY, a1 * dirY, n);
  cb(m, A(R - w / 2, 0, PI, nA), w, t, { k: 6 });
  const r0 = R * (o.hub ?? 0.24),
    r1 = R * 0.78;
  cb(m, A(r0, 0, PI, 14), w * 0.7, t * 0.8);
  if (!o.down && !o.noBase)
    cb(
      m,
      [
        [cx - R, cy + w * 0.3],
        [cx + R, cy + w * 0.3],
      ],
      w * 0.8,
      t * 0.9,
      { k: 4 },
    );
  const da = PI / N;
  cb(m, A(r1, 0, PI, nA - 6), W_(w * 0.55), st * 1.2);
  for (let k = 0; k < N; k++) {
    const a = (k + 0.5) * da,
      a0 = k * da,
      a1 = a0 + da;
    if (k) cb(m, [P(r0, a0), P(r1, a0)], sw, st);
    const rr = r1 * 0.86,
      hw = da * 0.5;
    const L1 = bez(
      P(r0, a0 + (k ? 0 : 0.02)),
      P(mix(r0, rr, 0.75), a0),
      P(rr * 0.95, a - hw * 0.5),
      P(rr * 1.0 + (r1 - rr) * 0.9, a),
      4,
    );
    const L2 = bez(
      P(rr * 1.0 + (r1 - rr) * 0.9, a),
      P(rr * 0.95, a + hw * 0.5),
      P(mix(r0, rr, 0.75), a1 - (k === N - 1 ? 0.02 : 0)),
      P(r0, a1 - (k === N - 1 ? 0.02 : 0)),
      4,
    );
    cb(m, [...L1, ...L2.slice(1)], sw, st);
    if (R > 0.75) {
      leaf(m, P(r0 + 0.01, a), a * dirY, (r1 - r0) * 0.4, r0 * da * 0.7, st, { n: 3 });
    }
    const band = R - w - r1,
      er = Math.min(band / 2, (r1 + band / 2) * Math.sin(da / 2)),
      mid = r1 + band / 2,
      e = P(mid, a);
    ring(m, e[0], e[1], band / 2, sw, st, 10);
    if (R > 1.0 && k % 2 === 0) {
      const un = m.mark();
      boss(m, e[0], e[1], er * 0.38, st * 1.1, 6);
      un();
      cb(m, [P(r1, a), P(R - w * 0.7, a)], sw, st * 0.8);
    }
  }
  const nh = 5;
  for (let k = 0; k < nh; k++) {
    const a = ((k + 0.5) / nh) * PI,
      e = P(r0 * 0.68, a),
      hr = r0 * 0.68 * Math.sin(PI / nh / 2) * 1.0;
    cb(m, arc(e[0], e[1], hr, a * dirY - 2.2, a * dirY + 2.2, 6), sw, st);
  }
  const un = m.mark();
  if (o.down || o.fullHub) rosette(m, cx, cy, r0 * 0.5, t * 0.9, 8);
  else {
    const pts = A(r0 * 0.5, 0, PI, 10);
    plate(m, pts, t * 1.4);
  }
  un();
}

export function rose(m, cx, cy, R) {
  const c = [cx, cy],
    w = R * 0.06,
    t = 0.07,
    sw = 0.03,
    N = 12,
    r0 = R * 0.3,
    r1 = R * 0.76;
  ring(m, cx, cy, R - w / 2, w, t, 36);
  ring(m, cx, cy, r1, w * 0.6, t * 0.8, 30, { k: 4 });
  ring(m, cx, cy, r0, w * 0.6, t * 0.8, 18, { k: 4 });
  for (let k = 0; k < N; k++) {
    const da = TAU / N,
      a = k * da,
      a0 = a - da / 2,
      a1 = a + da / 2;
    cb(
      m,
      [
        ...bez(pol(c, r0, a0), pol(c, r1 * 0.85, a0), pol(c, r1 * 0.95, a - da * 0.3), pol(c, r1, a), 4),
        ...bez(pol(c, r1, a), pol(c, r1 * 0.95, a + da * 0.3), pol(c, r1 * 0.85, a1), pol(c, r0, a1), 4).slice(1),
      ],
      sw,
      0.04,
    );
    leaf(m, pol(c, r0, a), a, (r1 - r0) * 0.5, r0 * da, 0.04, { n: 3 });
    const band = R - w - r1,
      e = pol(c, r1 + band / 2, a + da / 2);
    ring(m, e[0], e[1], band / 2, sw, 0.04, 10);
  }
  roundel(m, cx, cy, r0, { style: 'swirl', petals: 8, t: 0.06 });
}

export function acanthus(m, a, r0, y0, hgt, flare, wid, o = {}) {
  const nv = o.nv || 6,
    nu = 4,
    ca = Math.cos(a),
    sa = Math.sin(a),
    b = m.n,
    th = 0.012;
  const S = bez(
    [r0, y0],
    [r0 + flare * 0.1, y0 + hgt * 0.7],
    [r0 + flare * 0.6, y0 + hgt * 1.12],
    [r0 + flare, y0 + hgt * 0.86],
    nv,
  );
  for (let side = 0; side < 2; side++)
    for (let j = 0; j <= nv; j++) {
      const u = j / nv,
        p = S[j],
        q0 = S[Math.max(0, j - 1)],
        q1 = S[Math.min(nv, j + 1)];
      let tr = q1[0] - q0[0],
        ty = q1[1] - q0[1];
      const l = Math.hypot(tr, ty) || 1,
        nr = ty / l,
        ny = -tr / l;
      let wd =
        wid *
        (0.45 + 0.55 * Math.sin(PI * Math.min(1, u * 0.85 + 0.1))) *
        (j === nv ? 0.25 : 1) *
        (o.lobes !== false && j % 2 === 1 && j < nv - 1 ? 0.78 : 1);
      for (let i = 0; i <= nu; i++) {
        const v = (i / nu) * 2 - 1,
          rib =
            (1 - Math.abs(v)) * wid * 0.14 -
            (Math.abs(v) > 0.3 && Math.abs(v) < 0.7 ? wid * 0.06 : 0) +
            (side ? -th : th * 0.3);
        const R = p[0] + nr * rib,
          Y = p[1] + ny * rib,
          L_ = (v * wd) / 2,
          tilt = v * 0.5 + (Math.abs(v) === 0.5 ? 0 : 0),
          sg = side ? -1 : 1;
        const N = [-sa * tilt * 0.6 + ca * nr * sg, ny * sg, ca * tilt * 0.6 + sa * nr * sg],
          nl = Math.hypot(...N);
        m.V(
          [ca * R - sa * L_, Y, sa * R + ca * L_],
          N.map((e) => e / nl),
          L_,
          u * hgt,
          Math.abs(v) === 0.5 ? -0.5 : 0.6,
          (Math.abs(v) === 0.5 ? 0.45 : 0) + (1 - u) * 0.3 + side * 0.3,
        );
      }
    }
  const Wq = nu + 1,
    off = (nv + 1) * Wq;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const p = b + j * Wq + i;
      m.F4(p, p + 1, p + 1 + Wq, p + Wq);
      m.F4(off + p, off + p + 1, off + p + 1 + Wq, off + p + Wq);
    }
    for (const i of [0, nu]) {
      const p = b + j * Wq + i;
      m.F4(p, p + Wq, off + p + Wq, off + p);
    }
  }
}

function cube2(m, c, a, l, w, t) {
  cb(m, [pol(c, -l / 2, a), pol(c, l / 2, a)], w, t, { k: 4, cap: true });
}

export function rinceau(m, A, B, o = {}) {
  const Ad = resamp(A, 200),
    Bd = resamp(B, 200),
    F = Field(Ad, Bd),
    t = o.t ?? 0.035,
    w = o.w ?? 0.04;
  const med = [];
  for (let i = 1; i < 200; i += 2) {
    const a = Ad[i - 1],
      b = Ad[i + 1] || a,
      l = d2(a, b) || 1,
      n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    let g = 0.02,
      sg =
        F.near(Bd, [Ad[i][0] + n[0] * 0.2, Ad[i][1] + n[1] * 0.2])[0] <
        F.near(Bd, [Ad[i][0] - n[0] * 0.2, Ad[i][1] - n[1] * 0.2])[0]
          ? 1
          : -1;
    let c = Ad[i];
    for (let k = 0; k < 80; k++) {
      c = [Ad[i][0] + n[0] * g * sg, Ad[i][1] + n[1] * g * sg];
      const db = F.near(Bd, c)[0],
        da = F.near(Ad, c)[0];
      if (db <= da) break;
      g += Math.max(0.005, (db - da) / 2);
    }
    if (med.length && d2(med[med.length - 1].c, c) < 0.01) continue;
    med.push({ c, r: F.r(c) });
  }
  let top = 0;
  med.forEach((e, i) => {
    if (e.r > med[top].r) top = i;
  });
  const T = med[top],
    R = o.R ?? T.r + w * 0.3;
  roundel(m, T.c[0], T.c[1], R, { t: t * 1.5, ...(o.roundel || {}) });
  for (const dir of [-1, 1]) {
    const run = [];
    let s = 0;
    for (let i = top; i >= 0 && i < med.length; i += dir) {
      if (run.length) s += d2(med[i].c, run[run.length - 1].c);
      run.push({ ...med[i], s });
    }
    if (run.length < 4 || s < R + 0.1) continue;
    const at = (q) => {
      let i = 1;
      while (i < run.length - 1 && run[i].s < q) i++;
      const a = run[i - 1],
        b = run[i],
        c = l2(a.c, b.c, clamp((q - a.s) / (b.s - a.s || 1), 0, 1));
      const a2 = F.near(Ad, c)[1],
        b2 = F.near(Bd, c)[1],
        l = d2(a2, b2) || 1;
      return { c, r: mix(a.r, b.r, 0.5), n: [(b2[0] - a2[0]) / l, (b2[1] - a2[1]) / l] };
    };
    const P = (q, v) => {
      const e = at(q);
      return [e.c[0] + e.n[0] * v, e.c[1] + e.n[1] * v];
    };
    const e0 = at(R),
      e1 = at(R + 0.1),
      left = (e1.c[0] - e0.c[0]) * e0.n[1] - (e1.c[1] - e0.c[1]) * e0.n[0] > 0 ? 1 : -1;
    let q = R + 0.05,
      side = 1;
    const cells = [];
    while (q < s - 0.1) {
      const e = at(q + at(q).r * 0.9),
        vr = Math.min(e.r * (o.fill ?? 0.66), o.maxV ?? 0.26);
      if (vr < w * 1.7) break;
      const cq = q + vr + w * 0.3,
        f = at(cq),
        vr2 = Math.min(vr, f.r * (o.fill ?? 0.66)),
        off = -(f.r - vr2 - w * 0.3) * side;
      cells.push({ q: cq, vr: vr2, off, side, f });
      q = cq + vr2 + w * 0.6 + (o.gap ?? 0.07) * (0.5 + vr2 * 3);
      side = -side;
    }
    if (!cells.length) continue;
    const ctl = [P(R - w * 0.5, cells[0].f.r * 0.1 * cells[0].side)];
    cells.forEach((c, i) => {
      const v = (c.f.r - w * 0.5) * c.side;
      ctl.push(P(c.q, v));
      const nx = cells[i + 1];
      ctl.push(P(nx ? (c.q + c.vr + nx.q - nx.vr) / 2 : c.q + c.vr * 1.3, 0));
    });
    const stem = spline(ctl, 6);
    cb(m, stem, (u) => w * mix(1.35, 0.75, u), t * 1.2, { k: 6 });
    cells.forEach((c, i) => {
      const C = P(c.q, c.off),
        si = 6 + i * 12,
        st = i * 12 + 1;
      const b0 = stem[st],
        h = angTo(stem[st], stem[st + 1]);
      const sg = -c.side * left;
      const big = c.vr > 0.11;
      tendril(m, b0, h, [C[0], C[1], c.vr], sg, w * clamp(0.6 + c.vr * 3.5, 0.75, 1.3), t, {
        turns: big ? 1.4 : 1.05,
        per: big ? 18 : 12,
        eye: c.vr > 0.08,
        n: 8,
        reach: 0.45,
        k: c.vr > 0.16 ? 6 : 4,
        leafy: true,
      });
      const ma = angTo(stem[si - 1], stem[si + 1]);
      if (big) {
        leaf(m, stem[si + 2], ma + left * c.side * -0.5, c.vr * 1.1, c.vr * 0.42, t, {
          curl: -left * c.side * 0.9,
          n: 6,
          lobes: 1,
        });
        leaf(m, stem[si - 2], ma + PI + left * c.side * 0.6, c.vr * 0.8, c.vr * 0.32, t, {
          curl: left * c.side * 0.8,
          n: 4,
        });
      }
      const [dd, fq] = F.near(c.off > 0 ? Bd : Ad, C);
      if (dd > c.vr) cube2(m, l2(fq, pol(C, c.vr, angTo(C, fq)), 0.5), angTo(C, fq), dd - c.vr + w, w * 1.4, t * 1.5);
    });
    const end = stem[stem.length - 1];
    let cur = [end[0], end[1], 0];
    let tails = 0;
    for (let e = q + 0.02; e < s && tails < 3; e += 0.02) {
      const f = at(e);
      if (f.r < 0.05) break;
      if (d2(f.c, cur) < cur[2] + f.r + 0.01) continue;
      ring(m, f.c[0], f.c[1], f.r - 0.008, W_(w * 0.65), t * 0.8, 10);
      cb(
        m,
        [pol(cur, Math.max(0, cur[2] - 0.01), angTo(cur, f.c)), pol(f.c, f.r - 0.01, angTo(f.c, cur))],
        W_(w * 0.65),
        t * 0.8,
      );
      cur = [f.c[0], f.c[1], f.r];
      tails++;
    }
  }
  return [T.c[0], T.c[1], R];
}
