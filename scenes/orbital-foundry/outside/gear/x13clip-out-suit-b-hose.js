const ROUTES = {
  'wide/B': {
    frame: 'flat',
    tether: 12,
    mid: [
      [-0.1431, 0.0038, 0.2496],
      [-0.0209, -0.0173, 0.303],
      [0.1109, 0.014, 0.2822],
    ],
  },
  'wide/C': {
    frame: 'flat',
    tether: 0,
    mid: [
      [-0.1647, 0.0551, 0.2543],
      [-0.0999, -0.0227, 0.3102],
      [0.0799, -0.0125, 0.2988],
    ],
  },
  'work-2/B': {
    frame: 'open',
    tether: 2,
    plain: true,
    mid: [
      [0.1349, 0.0315, 0.3763],
      [0.0625, 0.0276, 0.3994],
      [-0.105, -0.0069, 0.364],
    ],
  },
};
/*                                                                                                                 */
export function routeKit(kit, shot, who, body, dur, o, clear, items, frameShape) {
  if (!kit || kit.pick?.tether == null) return kit;
  const R = ROUTES[shot + '/' + who];
  const mid = R && kit.frame === R.frame && kit.pick.tether === R.tether ? R.mid : null;
  let out = mid;
  try {
    if (body?.suit?.soft && items) out = guard(kit, mid, body, dur || 5, o, clear, items, frameShape, R?.plain);
  } catch (e) {
    console.warn('gear: hose route', e?.message || e);
  }
  return out ? { ...kit, route: out, ...(out === mid && R.plain ? { plain: true } : {}) } : kit;
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mad3 = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const R_HOSE = 0.0085;
/*                                                            */
function line(P, eased) {
  const n = P.length,
    d0 = unit(sub3(P[1], P[0])),
    d1 = unit(sub3(P[n - 2], P[n - 1]));
  const Q = [mad3(P[0], d0, 0.085), ...P.slice(1, -1), mad3(P[n - 1], d1, 0.085)];
  if (eased) return easeRoute(Q, d0, d1, 16);
  const g = (i) => Q[Math.max(0, Math.min(n - 1, i))],
    out = [];
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < 6; k++) {
      const t = k / 6,
        a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2);
      out.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t),
        ),
      );
    }
  out.push(Q[n - 1]);
  return out;
}
/*                                                                                            */
function legsFront(body, dur) {
  const soft = body.suit.soft,
    segs = soft.segs.filter((s) => /^leg/.test(s.piece || ''));
  if (!segs.length) return null;
  const C = 0.01,
    X0 = -0.4,
    Y0 = -0.3,
    NX = 80,
    NY = 50,
    G = new Float32Array(NX * NY).fill(-1),
    O = new Float32Array(soft.P.length);
  const put = (x, y, z) => {
    const i = Math.floor((x - X0) / C),
      j = Math.floor((y - Y0) / C);
    if (i >= 0 && j >= 0 && i < NX && j < NY && z > G[j * NX + i]) G[j * NX + i] = z;
  };
  for (let f = 0; f <= 10; f++) {
    const pose = body.state((dur * f) / 10).P;
    for (const s of segs) {
      soft.pose(s, pose, O);
      for (let j = 0; j < s.rows - 1 && s.S[j] < 0.6; j++)
        for (let i = 0; i < s.cols; i++) {
          const a = (s.base + j * s.W + i) * 3,
            b = a + 3,
            c = a + s.W * 3;
          if (O[a + 2] < 0.05 || O[a + 1] < Y0 - 0.03) continue;
          const x = O[a],
            y = O[a + 1],
            z = O[a + 2],
            ux = O[b] - x,
            uy = O[b + 1] - y,
            uz = O[b + 2] - z,
            vx = O[c] - x,
            vy = O[c + 1] - y,
            vz = O[c + 2] - z;
          for (let u = 0; u < 1; u += 0.34)
            for (let v = 0; v < 1; v += 0.34) put(x + ux * u + vx * v, y + uy * u + vy * v, z + uz * u + vz * v);
        }
    }
  }
  return (p, m = 4) => {
    const ci = Math.floor((p[0] - X0) / C),
      cj = Math.floor((p[1] - Y0) / C);
    let best = m * C;
    for (let j = Math.max(0, cj - m); j <= Math.min(NY - 1, cj + m); j++)
      for (let i = Math.max(0, ci - m); i <= Math.min(NX - 1, ci + m); i++) {
        const z = G[j * NX + i];
        if (z < 0) continue;
        const d = Math.hypot((i - ci) * C, (j - cj) * C, Math.max(0, p[2] - z));
        if (d < best) best = d;
      }
    return best - R_HOSE;
  };
}
const capGap = (p, L) => {
  let g = 1;
  for (const [a, b, r] of L) {
    const d = sub3(b, a),
      q = sub3(p, a),
      t = Math.max(
        0,
        Math.min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1)),
      );
    g = Math.min(g, len3(sub3(p, mad3(a, d, t))) - r - R_HOSE);
  }
  return g;
};
const least = (L, f) => {
  let g = 1;
  for (const p of L) g = Math.min(g, f(p));
  return g;
};
/*                                                                                                             */
function guard(kit, mid, body, dur, o, clear, items, frameShape, plain) {
  const all = items(kit.frame, o),
    T = all.find((i) => i.id === 'tether')?.list[kit.pick.tether];
  if (!T) return mid;
  const gap = legsFront(body, dur);
  if (!gap) return mid;
  const P0 = [T.shape[0][0], ...T.shape.map((s) => s[1])],
    n = P0.length,
    P = reroute(P0, mid),
    L0 = line(P, !!mid && !plain);
  if (least(L0, gap) > -0.002) return mid;
  const own = [
    ...frameShape(kit.frame),
    ...all
      .filter((i) => i.id !== 'tether' && kit.pick[i.id] != null)
      .flatMap((i) => i.list[kit.pick[i.id]]?.shape || []),
  ];
  const own0 = Math.min(
    0.008,
    least(L0.slice(3, -3), (p) => capGap(p, own)),
  );
  const caps = (M) => M.map((p, i) => [i ? M[i - 1] : P0[0], p, 0.014]).concat([[M[M.length - 1], P0[n - 1], 0.014]]);
  const room0 = clear ? Math.min(0, clear(caps(P.slice(1, -1)))) : 0;
  const C = [];
  for (let dy = 0; dy <= 0.121; dy += 0.015)
    for (let dz = 0; dz <= 0.121; dz += 0.015)
      for (const b of [0, -0.7, 0.7]) C.push([dy, dz, b, Math.hypot(dy, dz * 1.2) * (1 + Math.abs(b) * 0.4)]);
  C.sort((a, b) => a[3] - b[3]);
  let best = mid,
    bg = least(L0, gap);
  for (const [dy, dz, b] of C) {
    const M = P.slice(1, -1).map((p, i) => {
      const w = 1 + b * (((i + 1) / (n - 1)) * 2 - 1);
      return [p[0], +(p[1] + dy * w).toFixed(4), +(p[2] + dz * w).toFixed(4)];
    });
    if (len3(sub3(M[0], P0[0])) < 0.1 || len3(sub3(M[M.length - 1], P0[n - 1])) < 0.1) continue;
    const L = line([P0[0], ...M, P0[n - 1]], true),
      g = least(L, gap);
    if (g <= bg || least(L.slice(3, -3), (p) => capGap(p, own)) < own0) continue;
    if (clear && clear(caps(M)) < room0 - 0.005) continue;
    best = M;
    bg = g;
    if (g >= 0.015) break;
  }
  return best;
}
/*                                                                */
export function reroute(P, mid, plain) {
  return mid && mid.length === P.length - 2 ? Object.assign([P[0], ...mid, P[P.length - 1]], { eased: !plain }) : P;
}
/*                                                                                                         */
export function easeRoute(Q, d0, d1, n = 24) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    len = (a) => Math.hypot(a[0], a[1], a[2]);
  const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const m = Q.length,
    lead = 0.02;
  const K = [
    Q[0],
    madd(Q[0], d0, lead),
    ...Q.slice(1, -1).filter((p) => len(sub(p, Q[0])) > 0.07 && len(sub(p, Q[m - 1])) > 0.07),
    madd(Q[m - 1], d1, lead),
    Q[m - 1],
  ];
  const G = [madd(Q[0], d0, -lead), ...K, madd(Q[m - 1], d1, -lead)],
    D = [];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (let i = 1; i < G.length - 2; i++) {
    const [p0, p1, p2, p3] = [G[i - 1], G[i], G[i + 1], G[i + 2]],
      h = (a, b) => Math.sqrt(Math.max(len(sub(a, b)), 1e-4));
    const t1 = h(p0, p1),
      t2 = t1 + h(p1, p2),
      t3 = t2 + h(p2, p3);
    for (let k = 0; k < 12; k++) {
      const t = t1 + ((t2 - t1) * k) / 12;
      const a1 = mix(p0, p1, t / t1),
        a2 = mix(p1, p2, (t - t1) / (t2 - t1)),
        a3 = mix(p2, p3, (t - t2) / (t3 - t2));
      D.push(mix(mix(a1, a2, t / t2), mix(a2, a3, (t - t1) / (t3 - t1)), (t - t1) / (t2 - t1)));
    }
  }
  D.push(Q[m - 1]);
  const S = [0];
  for (let i = 1; i < D.length; i++) S.push(S[i - 1] + len(sub(D[i], D[i - 1])));
  const out = [];
  let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = (S[S.length - 1] * i) / n;
    while (j < S.length - 1 && S[j] < s) j++;
    out.push(mix(D[j - 1], D[j], Math.min(1, (s - S[j - 1]) / (S[j] - S[j - 1] || 1))));
  }
  for (let it = 0; it < 12; it++)
    for (let i = 2; i < n - 1; i++) out[i] = mix(out[i], mix(out[i - 1], out[i + 1], 0.5), 0.5);
  return out;
}
/*                                                                                     */
export function hoseArgs(k, P, Q, d0, d1, r) {
  const n = k.n(10, 6);
  if (!P.eased) return ['braid', Q, r, n, { smooth: 6, noEdge: true }];
  const m = (Q.length - 1) * k.b.seg(6, 2),
    E = easeRoute(Q, d0, d1),
    N = E.length - 1;
  const path =
    m === N
      ? E
      : Array.from({ length: m + 1 }, (_, i) => {
          const x = (i / m) * N,
            j = Math.min(N - 1, Math.floor(x)),
            t = x - j;
          return E[j].map((v, c) => v + (E[j + 1][c] - v) * t);
        });
  return ['braid', path, r, n, { smooth: false, noEdge: true }];
}
