import {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  norm,
  mix,
  clamp,
  smooth,
  X,
  Y,
  Z,
  D2R,
  TAU,
  noise,
  rng,
  rrect,
} from './kit.js';
import { OPEN, openDist, openAt, openEdge, CROWN, FLANK, creasesOf } from './form.js';
const crownC = creasesOf(CROWN),
  flankC = [creasesOf(FLANK[-1]), creasesOf(FLANK[1])];
/*                                                                                         */
export function welt(d, w = 0.008, h = 0.0022) {
  if (d < -0.004 || d > w + 0.004) return 0;
  return (
    h * smooth(-0.0012, 0.0008, d) * (1 - smooth(w - 0.002, w + 0.002, d)) -
    0.3 * h * Math.exp(-(((d + 0.002) / 0.0015) ** 2))
  );
}
/*                                                      */
export function hoodRelief(c, amp = 1, widen = 1) {
  return (p, hd) => {
    const x = p[0] - c[0],
      y = p[1] - c[1],
      z = p[2] - c[2],
      ax = Math.abs(x);
    const free = smooth(OPEN.bind - 0.002, OPEN.bind + 0.012, hd);
    if (free <= 0) return 0;
    const arc = Math.atan2(-z, y) * 0.18,
      top = 1 - smooth(0.115, 0.135, ax);
    let h = 0;
    if (top > 0) {
      const ds = ax - OPEN.seam,
        dc = arc - OPEN.cross;
      const open = smooth(0.006, 0.016, Math.min(Math.abs(ds - 0.004), Math.abs(dc - 0.004)));
      h += top * (welt(ds) + welt(dc, 0.008, 0.0018) + crownC(x, arc, widen) * open);
    }
    if (top < 1) h += (1 - top) * flankC[x < 0 ? 0 : 1](z, y, widen);
    return h * free * amp;
  };
}
/* 
                                                                                                                     
                             
 */
export function hood(k, m, H) {
  const { c, surf } = H,
    fine = !!k.dense;
  const rel = hoodRelief(c, fine ? k.amp : 0.8, fine ? 1.25 : 2);
  const dir = (ph, l) => [Math.sin(l), Math.cos(l) * Math.sin(ph), Math.cos(l) * Math.cos(ph)];
  const tuck = OPEN.bind * 0.6;
  const at = (d, hd) => {
    const p = surf(d, 0);
    if (!k.mid) return p;
    return surf(d, rel(p, hd) - 0.0015 * (1 - smooth(OPEN.bind - 0.004, OPEN.bind + 0.001, hd)));
  };
  const e = fine ? 0.0052 / k.q : [0.016, 0.026, 0.045][k.lod],
    k0 = 0.165,
    mid = 170 * D2R;
  const edgeAt = (l, sg) => {
    let a = mid,
      b = mid + sg * Math.PI;
    for (let i = 0; i < 22; i++) {
      const t = (a + b) / 2;
      if (openDist(dir(t, l)) > tuck) a = t;
      else b = t;
    }
    return (a + b) / 2;
  };
  const lamAt = (x) => {
    let a = 0,
      b = 1.4;
    for (let i = 0; i < 20; i++) {
      const t = (a + b) / 2;
      if (surf(dir(1.6, t), 0)[0] - c[0] < x) a = t;
      else b = t;
    }
    return (a + b) / 2;
  };
  const L0 = 58 * D2R,
    half = [0];
  const seamOff = fine
    ? [-0.004, -0.002, -0.0008, 0.001, 0.006, 0.008, 0.0105, 0.015]
    : k.mid
      ? [-0.006, 0.002, 0.012]
      : [0.004];
  const pre = OPEN.seam + seamOff[0],
    n0 = Math.max(1, Math.round(pre / e));
  for (let i = 1; i < n0; i++) half.push(lamAt((pre * i) / n0));
  for (const o of seamOff) half.push(lamAt(OPEN.seam + o));
  {
    const a = half[half.length - 1],
      n = Math.max(1, Math.round(((L0 - a) * k0) / e));
    for (let i = 1; i <= n; i++) half.push(mix(a, L0, i / n));
  }
  const L = [
    ...half
      .slice(1)
      .reverse()
      .map((v) => -v),
    ...half,
  ];
  const A = L.map((l) => edgeAt(l, -1)),
    B = L.map((l) => edgeAt(l, 1));
  const fromHem = (i, s) => {
    if (s <= tuck) return A[i];
    let a = A[i],
      b = mid;
    for (let n = 0; n < 18; n++) {
      const t = (a + b) / 2;
      if (openDist(dir(t, L[i])) < s) a = t;
      else b = t;
    }
    return (a + b) / 2;
  };
  const near = fine ? [tuck, 0.022, 0.027, 0.034, 0.042, 0.05, 0.058] : [tuck, 0.03, 0.05];
  const P0 = Math.max(...A.map((_, i) => fromHem(i, near[near.length - 1]))) + 0.03;
  const PC = Math.PI / 2 + OPEN.cross / 0.18,
    P1 = 250 * D2R;
  const shared = [];
  const backSeen = fine && k.seen([0, 0.2, -1]);
  const span = (a, b, st) => {
    const n = Math.max(1, Math.round(((b - a) * k0) / st));
    for (let i = 0; i < n; i++) shared.push(mix(a, b, i / n));
  };
  const PM = Math.max(P0 + 0.2, 125 * D2R),
    c0 = PC + seamOff[0] / 0.18;
  span(P0, PM, e);
  span(PM, c0, fine && !backSeen ? e * 2.4 : e * 1.2);
  for (const o of seamOff) shared.push(PC + o / 0.18);
  span(shared.pop(), P1, fine && !backSeen ? 0.025 : e * 1.8);
  shared.push(P1);
  const nb = fine ? 3 : 1,
    nt = fine ? 3 : 2;
  const cols = L.map((l, i) => {
    const R = near.map((s) => Math.min(fromHem(i, s), P0 - ((0.07 - s) / k0) * 0.5)),
      a = R[R.length - 1];
    for (let n = 1; n < nb; n++) R.push(mix(a, P0, n / nb));
    R.push(...shared);
    for (let n = 1; n <= nt; n++) R.push(mix(P1, Math.max(B[i], P1 + 0.01), n / nt));
    return R;
  });
  const nj = cols[0].length - 1;
  k.mesh(
    m,
    L.length - 1,
    nj,
    (i, j, o) => {
      const d = dir(cols[i][j], L[i]),
        hd = openDist(d);
      o.p = at(d, hd);
      o.u = L[i] * k0 + 1;
      o.v = cols[i][j] * k0;
      o.e = Math.max(0, hd);
    },
    { away: c },
  );
  for (const sg of [-1, 1]) {
    const seen = fine && k.seen([sg, 0, 0]),
      ef = fine ? (seen ? e * 1.1 : 0.02) : e * 1.2;
    const edge = cols[sg > 0 ? L.length - 1 : 0],
      gap = edge[0] + TAU - edge[nj],
      ng = Math.max(2, Math.round((gap * 0.09) / ef));
    const PH = [...edge, ...Array.from({ length: ng - 1 }, (_, i) => edge[nj] + (gap * (i + 1)) / ng)];
    const nr = Math.max(2, Math.round(((1.54 - L0) * k0) / ef));
    const S = [];
    for (let j = 0; j <= nr; j++)
      for (let i = 0; i < PH.length; i++) {
        const d = dir(PH[i], sg * mix(L0, 1.54, j / nr));
        S.push({ d, hd: openDist(d) });
      }
    const W = PH.length;
    k.mesh(
      m,
      W,
      nr,
      (i, j, o, ii) => {
        const q = S[j * W + i];
        o.p = at(q.d, Math.max(q.hd, 0));
        o.u = (ii / W) * 0.6 + 3;
        o.v = j * ef;
        o.e = Math.max(0, q.hd);
      },
      {
        wrap: true,
        away: c,
        cut: (i, j) => {
          const i1 = (i + 1) % W;
          return (
            S[j * W + i].hd < tuck &&
            S[j * W + i1].hd < tuck &&
            S[(j + 1) * W + i].hd < tuck &&
            S[(j + 1) * W + i1].hd < tuck
          );
        },
      },
    );
  }
}
/*                                                                   */
function along(k, m, E, prof, place, o = {}) {
  const D = E.map((q) => prof.map(([s]) => openAt(q.d, q.g, s)));
  return k.mesh(
    m,
    E.length - 1,
    prof.length - 1,
    (i, j, out) => {
      const [s, l, v] = prof[j];
      out.p = place(D[i][j], l, s, i);
      out.u = E[i].s;
      out.v = v ?? s;
      out.e = o.edge ? o.edge(s, l, j) : Math.max(0, s);
    },
    o,
  );
}
/* 
                                                                                                                   
                        
 */
export function binding(k, H) {
  const { c, surf, onB } = H,
    fine = !!k.dense,
    W = OPEN.bind,
    lip = OPEN.lip,
    A = fine ? k.amp : 1;
  const n = fine ? Math.round(150 * Math.max(0.7, k.q)) : k.n(72, 24);
  const E = openEdge(n, -60);
  const h = 0.0032 * (0.6 + 0.4 * A),
    s2 = W - 0.006;
  let prof = fine
    ? [
        [0.006, -0.0045],
        [-0.002, -0.0012],
        [-lip + 0.001, 0.0002],
        [-lip, 0.0009],
        [-lip + 0.0005, 0.0019],
        [-lip + 0.002, h * 0.85],
        [0.002, h],
        [s2 - 0.003, h + 0.0002],
        [s2 - 0.0012, h],
        [s2, h - 0.0005],
        [s2 + 0.0012, h],
        [W - 0.0015, h * 0.92],
        [W - 0.0002, h * 0.5],
        [W + 0.0008, -0.0012],
      ]
    : k.mid
      ? [
          [0.006, -0.0045],
          [-lip, 0.0002],
          [-lip + 0.0005, h * 0.7],
          [0.002, h],
          [W - 0.0015, h],
          [W + 0.0005, -0.0012],
        ]
      : [
          [0.004, -0.004],
          [-lip, 0.0005],
          [-lip + 0.002, h * 0.9],
          [W, h * 0.8],
          [W + 0.001, -0.001],
        ];
  prof = prof.map(([s, l]) => [s, l, s + lip]);
  const place = (d, l, s) => surf(d, l + (s < 0 ? 0.0012 * (-s / lip) * smooth(0.1, 0.6, d[1]) : 0));
  along(k, 'bindH', E, prof, place, { away: c, crease: 0.75, edge: (s) => Math.max(0, W - s) });
  const r0 = -lip - 0.004;
  const rim = fine
    ? [
        [r0, -0.002],
        [r0 + 0.0005, 0.003],
        [r0 + 0.0015, 0.0045],
        [r0 + 0.003, 0.005],
        [0.004, 0.005],
      ]
    : [
        [r0, -0.002],
        [r0 + 0.001, 0.004],
        [r0 + 0.003, 0.005],
        [0.004, 0.005],
      ];
  along(k, 'shell', E, rim, (d, l) => onB(d, l), { away: c, crease: 0.6, edge: (s) => Math.max(0, s - r0) });
  const inner = [
    [-0.002, 0.004],
    [0.004, -0.004],
  ];
  k.mesh(
    'lining',
    E.length - 1,
    1,
    (i, j, out) => {
      const q = E[i],
        d = openAt(q.d, q.g, inner[j][0]);
      out.p = j ? surf(d, inner[j][1]) : onB(d, inner[j][1]);
      out.u = q.s;
      out.v = j * 0.01;
      out.e = 0.01;
    },
    { away: madd(c, Z, -1) },
  );
}
/* 
                                                                                                                      
 */
export function lampCover(k, s, seed) {
  const fine = !!k.dense,
    hx = 0.0305,
    hy = 0.062,
    cy = 0.001,
    z0 = 0.031,
    z1 = -0.062,
    rc = 0.008;
  const st = fine ? 0.006 / k.q : k.fine ? 0.02 : 0.05,
    nc = fine ? 4 : k.fine ? 2 : 1;
  const O = [];
  const C4 = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  for (let q = 0; q < 4; q++) {
    const [sx, sy] = C4[q],
      cx = sx * (hx - rc),
      yy = sy * (hy - rc);
    for (let i = 0; i < nc; i++) {
      const a = ((q + i / nc) * Math.PI) / 2;
      O.push([cx + rc * Math.cos(a), yy + rc * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
    const a = ((q + 1) * Math.PI) / 2,
      nx = Math.round(Math.cos(a)),
      ny = Math.round(Math.sin(a));
    const [tx, ty] = C4[(q + 1) % 4],
      p0 = [cx + rc * nx, yy + rc * ny],
      p1 = [tx * (hx - rc) + rc * nx, ty * (hy - rc) + rc * ny];
    const m = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / st));
    for (let i = 0; i < m; i++) O.push([mix(p0[0], p1[0], i / m), mix(p0[1], p1[1], i / m), nx, ny]);
  }
  const U = [0];
  for (let i = 1; i <= O.length; i++) {
    const a = O[i - 1],
      b = O[i % O.length];
    U.push(U[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const L = z0 - z1,
    bw = 0.014;
  const R = rng(seed * 71 + (s > 0 ? 5 : 9)),
    j0 = (R() - 0.5) * 0.02;
  const cr = creasesOf([
    [-0.05, 0.04 + j0, 0.03, -0.01 + j0, 0.007, 0.0022],
    [-0.055, -0.03, 0.0, -0.045, 0.006, 0.0018],
    [0.02, 0.055, -0.01, 0.02, 0.006, 0.0016],
  ]);
  const pt = (q, t, g) => {
    const back = clamp((t - (L - 0.014)) / 0.014),
      sh = 0.012 * (1 - Math.sqrt(Math.max(0, 1 - back * back)));
    const taper = (0.002 * t) / L;
    return [q[0] + q[2] * (g - sh - taper), cy + q[1] + q[3] * (g - sh - taper), z0 - t];
  };
  const rows = [bw * 0.5];
  const nb = Math.max(1, Math.round((L - 0.014 - bw * 0.5) / st));
  for (let i = 1; i <= nb; i++) rows.push(mix(bw * 0.5, L - 0.014, i / nb));
  for (const f of fine ? [0.4, 0.7, 0.9, 1] : [0.6, 1]) rows.push(L - 0.014 + 0.014 * f);
  k.mesh(
    'hood',
    O.length,
    rows.length - 1,
    (i, j, o, ii) => {
      const q = O[i],
        t = rows[j],
        outer = clamp(q[2] * s);
      let g = 0;
      if (k.mid && outer > 0)
        g = cr(z0 - t, q[1], fine ? 1.2 : 2.2) * outer * smooth(bw, bw + 0.01, t) * (fine ? k.amp : 0.8);
      o.p = pt(q, t, g);
      o.u = U[ii];
      o.v = t;
      o.e = Math.max(0, Math.min(t - bw, L - 0.008 - t));
    },
    { wrap: true, away: [0, cy, (z0 + z1) / 2] },
  );
  k.m('hood');
  k.b._part(2, [0, 0]);
  k.b.cap(
    O.map((q) => pt(q, L, 0)),
    [0, 0, -1],
    true,
    { edge: 0.02 },
  );
  const h = 0.0028;
  const prof = fine
    ? [
        [0.012, -0.004],
        [0.001, -0.0035],
        [0, -0.002],
        [0, 0.0012],
        [0.0012, h],
        [0.005, h],
        [0.007, h - 0.001],
        [0.009, h],
        [bw - 0.001, h],
        [bw + 0.0006, -0.0008],
      ]
    : [
        [0.012, -0.004],
        [0, -0.003],
        [0, h * 0.8],
        [bw - 0.001, h],
        [bw + 0.0005, -0.0008],
      ];
  k.mesh(
    'bind',
    O.length,
    prof.length - 1,
    (i, j, o, ii) => {
      const [t, g] = prof[j];
      o.p = pt(O[i], t, g);
      o.u = U[ii];
      o.v = j === 0 ? -0.01 : t;
      o.e = Math.max(0, bw - t);
    },
    { wrap: true, away: [0, cy, (z0 + z1) / 2 - 0.05], crease: 0.75 },
  );
}
/*                                                                             */
export function denseLamp(k) {
  k.turn(
    'steel',
    [
      [0.0158, 0],
      [0.0158, 0.0016],
      [0.0152, 0.0022],
      [0.0146, 0.0022],
      [0.0144, 0.0032],
      [0.0134, 0.0034],
      [0.0128, 0.0028],
      [0.0126, 0.001],
    ],
    k.hi ? 24 : 16,
    { crease: 0.5 },
  );
}
/*                                                                                        */
export function slots(N, fill, wall = 0.08) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const a = (1 - fill) / 2;
    for (const f of [0, a, a + wall, 1 - a - wall, 1 - a]) out.push((i + f) / N);
  }
  out.push(1);
  return out;
}
export const slotCut = (t, N, fill, wall = 0.08) => {
  const f = Math.abs(((t * N) % 1) - 0.5) * 2;
  return clamp((fill - f) / (wall * 2));
};
/*                                                                         */
export function denseNeck(k, R) {
  const n = k.hi ? 80 : 64,
    ro = R + 0.014;
  k.turn(
    'shellG',
    [
      [R - 0.006, 0],
      [R + 0.011, 0],
      [ro - 0.0008, 0.003],
      [ro, 0.0045],
      [ro, 0.0055],
      [ro - 0.002, 0.0058],
      [ro - 0.002, 0.0092],
      [ro, 0.0095],
    ],
    n,
    { crease: 0.5 },
  );
  k.turn(
    'shellG',
    [
      [ro, 0.0095],
      [ro, 0.016],
      [ro - 0.001, 0.0175],
      [R + 0.008, 0.022],
      [R + 0.004, 0.0235],
      [R - 0.01, 0.03],
    ],
    n,
    { crease: 0.5 },
  );
  k.turn(
    'anod',
    [
      [R, 0.006],
      [R + 0.015, 0.006],
      [R + 0.0155, 0.0068],
      [R + 0.0155, 0.0082],
      [R + 0.015, 0.009],
      [R, 0.009],
    ],
    n,
    { crease: 0.5 },
  );
}
/*                                                                                    */
export function denseBand(k, m, f, W, L, t, c) {
  const bev = Math.min(0.0025, t * 0.4, Math.min(W, L) * 0.3);
  const axis = (S, n) => {
    const b = bev / S,
      out = [
        [0, 1],
        [b * 0.3, 0.3],
        [b, 0],
      ];
    for (let i = 1; i < n; i++) out.push([b + ((1 - 2 * b) * i) / n, 0]);
    out.push([1 - b, 0], [1 - b * 0.3, 0.3], [1, 1]);
    return out;
  };
  const U = axis(W, k.seg(W, 0.014, 1)),
    Vv = axis(L, k.seg(L, 0.016, 1));
  k.mesh(
    m,
    U.length - 1,
    Vv.length - 1,
    (i, j, o) => {
      const [u, a] = U[i],
        [v, b] = Vv[j];
      o.p = f(u, v, -bev * Math.max(a, b));
      o.u = u * W;
      o.v = v * L;
      o.e = Math.min(Math.min(u, 1 - u) * W, Math.min(v, 1 - v) * L);
    },
    { away: c },
  );
  const ring = [];
  for (let i = 0; i < U.length - 1; i++) ring.push([U[i][0], 0]);
  for (let j = 0; j < Vv.length - 1; j++) ring.push([1, Vv[j][0]]);
  for (let i = U.length - 1; i > 0; i--) ring.push([U[i][0], 1]);
  for (let j = Vv.length - 1; j > 0; j--) ring.push([0, Vv[j][0]]);
  const mid = f(0.5, 0.5, -t / 2);
  k.mesh(
    m,
    ring.length,
    1,
    (i, j, o, ii) => {
      const [u, v] = ring[i];
      o.p = f(u, v, j ? -t : -bev);
      o.u = ii * 0.008;
      o.v = j * t;
      o.e = j ? t : 0;
      o.c = j ? 0.8 : 1;
    },
    { wrap: true, away: mid },
  );
  const G = k.grid((u, v) => f(u, v, -t), Math.max(1, Math.round(W / 0.03)), Math.max(1, Math.round(L / 0.03)));
  k.skin(m, G, { away: c, flip: true, noEdge: true });
  return k.grid((u, v) => f(u, v, 0), k.seg(W, 0.008, 4), 1);
}
/*                                                                                          */
export function pivot(k) {
  const n = k.dense ? 36 : k.n(24, 12);
  const P = k.dense
    ? [
        [0.034, -0.012],
        [0.034, 0.004],
        [0.0325, 0.007],
        [0.03, 0.0085],
        [0.022, 0.009],
        [0.021, 0.0075],
        [0.019, 0.0075],
        [0.018, 0.011],
        [0.016, 0.0125],
        [0, 0.013],
      ]
    : [
        [0.034, -0.012],
        [0.034, 0.005],
        [0.031, 0.0085],
        [0.02, 0.009],
        [0.017, 0.0125],
        [0, 0.013],
      ];
  k.m('shell');
  k.b.lathe(P, { n, crease: 0.6 });
  if (k.mid) {
    k.m('gun');
    k.b.lathe(
      [
        [0.007, 0.012],
        [0.007, 0.014],
        [0.006, 0.015],
        [0, 0.015],
      ],
      { n: Math.round(n / 2), crease: 0.6 },
    );
  }
  if (k.dense) k.radial(6, () => k.screw([0.0262, 0.0088, 0], Y, 0.003, 'gun'), Math.PI / 6);
}
/*                                   */
export function denseTab(k) {
  const P = [
    [0, 0],
    [0.0085, 0],
    [0.0085, 0.004],
    [0.007, 0.006],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 0.008 + i * 0.0055,
      r = 0.0078 - i * 0.0003;
    P.push([r, y + 0.0008], [r, y + 0.003], [r - 0.0012, y + 0.004], [r - 0.0012, y + 0.0052]);
  }
  P.push([0.006, 0.026], [0.0045, 0.029], [0, 0.0305]);
  k.turn('rubber', P, k.hi ? 16 : 12, { crease: 0.7 });
}
/*                                           */
export function denseShadeTab(k) {
  k.box('shellG', [0, 0, 0.003], [0.032, 0.009, 0.008], 0.0025);
  for (let i = -3; i <= 3; i++) k.box('shellG', [i * 0.0038, 0, 0.0078], [0.0022, 0.007, 0.0026], 0);
}
export function denseValve(k) {
  k.turn(
    'shellG',
    [
      [0, 0],
      [0.021, 0],
      [0.021, 0.018],
      [0.019, 0.021],
      [0.019, 0.023],
      [0.017, 0.025],
      [0, 0.025],
    ],
    28,
    { crease: 0.5 },
  );
  k.knurled('knurl', 0.014, 0.025, 0.038, { flute: true });
  k.turn(
    'redM',
    [
      [0, 0.038],
      [0.008, 0.038],
      [0.008, 0.0405],
      [0.0065, 0.042],
      [0.004, 0.042],
      [0.0035, 0.041],
      [0, 0.041],
    ],
    16,
    { crease: 0.5 },
  );
}
export function denseSwitch(k) {
  k.hex('anod', 0.0105, -0.002, 0.003);
  k.knurled('anod', 0.009, 0.003, 0.012, { flute: true });
}
/*                                                                                                   */
export function denseHousing(k, O, lit) {
  k.ext('aluS', O, -0.03, 0.028, 0.004);
  const B = rrect(0.046, 0.078, 0.006, 6).map(([x, y]) => [x, y - 0.012]);
  k.ext('satin', B, 0.027, 0.032, 0.0012);
  k.box('gun', [0, 0.0295, 0.0282], [0.044, 0.0016, 0.001], 0);
  for (const y of [0.006, -0.03]) {
    k.disc('gun', [0, y, 0.0324], Z, 0.0162, 20, 0);
    k.on([0, y, 0.032], Z, () => denseLamp(k), Y);
    k.disc(lit ? 'lamp' : 'lampOff', [0, y, 0.0335], Z, 0.0128, 20, 0.002);
  }
  for (const e of [-1, 1]) {
    k.box('steel', [e * 0.0195, -0.012, 0.033], [0.004, 0.01, 0.0025], 0.0008);
    k.rod('steel', [e * 0.0195, -0.018, 0.034], [e * 0.0195, -0.006, 0.034], 0.0013, 8);
  }
  k.screws([0, -0.012, 0.032], Z, X, Y, 0.019, 0.035, 0.0026, 'gun');
  k.box('black', [0, 0.041, 0.0285], [0.018, 0.015, 0.004], 0.001);
  for (const e of [-1, 1]) {
    k.box('aluS', [e * 0.0105, 0.041, 0.0295], [0.003, 0.021, 0.005], 0.001);
    k.box('aluS', [0, 0.041 + e * 0.009, 0.0295], [0.024, 0.003, 0.005], 0.001);
  }
}
/*                                         */
export function denseWebTab(k, s) {
  const P = [
    [0.03, -0.02, -0.036],
    [0.034, -0.02, -0.032],
    [0.0365, -0.02, -0.024],
    [0.036, -0.02, -0.018],
    [0.0335, -0.02, -0.018],
    [0.0325, -0.02, -0.026],
    [0.0315, -0.02, -0.034],
  ].map(([x, y, z]) => [s * x, y, z]);
  k.m('webT');
  k.b.sweep(P, rrect(0.02, 0.0018, 0.0008, 1), { up: [s, 0, 0], smooth: 2, crease: 1 });
}
