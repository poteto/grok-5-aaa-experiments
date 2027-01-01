import { X } from './kit.js';
import { PI, TAU, clamp, mix, ss, turn, run, cap, soften, Plan } from './ground-font-geo.js';
import { even } from './ground-font-carve.js';
import { face, baseProf } from './ground-font-body.js';
export const B = { zc: 0.45, R: 0.72, wy: 0.95, top: 0.978, bot: 0.615, depth: 0.25, end: PI / 2 + 0.05 };
const LOBES = [
  [0, 0.4, 0.02],
  [0.7, 0.38, 0.075],
  [1.24, 0.34, 0.06],
];
export function waterR(a) {
  const k = Math.abs(a) / (PI / 2);
  const L = Math.max(
    0,
    ...LOBES.map(([c, w, h]) => {
      const u = (Math.abs(a) - c) / w;
      return Math.abs(u) < 1 ? h * Math.pow(1 - u * u, 0.75) : 0;
    }),
  );
  return B.R + 0.003 + L * (1 - ss(0.85, 0.98, k));
}
export const RIMK = 0.85;
function section() {
  const S = [];
  const add = (f, y, zone, t = 0) => S.push({ f, y, zone, t });
  add(0.1, B.bot, 'under');
  add(0.2, B.bot, 'under');
  const NG = 12;
  for (let i = 0; i <= NG; i++) {
    const t = i / NG,
      an = (t * PI) / 2;
    add(
      0.24 + 0.76 * Math.sin((Math.pow(t, 0.8) * PI) / 2),
      B.bot + 0.012 + 0.215 * (1 - Math.cos(an)) + 0.02 * t,
      'belly',
      t,
    );
  }
  const rim = [
    [0.03, 0.866],
    [0.05, 0.87],
    [0.056, 0.878],
    [0.05, 0.885],
    [0.062, 0.89],
    [0.074, 0.896],
    [0.08, 0.904],
    [0.081, 0.912],
    [0.077, 0.92],
    [0.068, 0.925],
    [0.07, 0.93],
    [0.086, 0.938],
    [0.092, 0.948],
    [0.092, 0.962],
    [0.085, 0.972],
    [0.072, B.top],
    [0.045, B.top],
    [0.022, B.top - 0.002],
    [0.01, B.top - 0.01],
    [0.002, B.wy + 0.006],
    [0, B.wy],
  ];
  rim.forEach((p, i) => add(p[0] * RIMK, p[1], i >= 4 && i <= 9 ? 'rope' : 'rim', i));
  add(0.004, B.wy - 0.03, 'in', 1);
  return S;
}
export const SEC = section();
export const CREST = SEC.findIndex((s) => s.zone === 'rim' && s.t === 16);
const rimBase = (a) => waterR(a) + 0.012;
export function secPoint(a, j, gad) {
  const s = SEC[j];
  let r,
    y = s.y,
    cav = 0,
    wear = 0;
  if (s.zone === 'under') {
    r = s.f * rimBase(a);
    cav = 0.5;
  } else if (s.zone === 'belly') {
    const t = s.t,
      rr = mix(B.R + 0.02, rimBase(a) + 0.005, ss(0.1, 1, t));
    r = s.f * rr;
    const i0 = Math.max(2, j - 1),
      i1 = Math.min(14, j + 1);
    const dr = (SEC[i1].f - SEC[i0].f) * 0.74,
      dy = SEC[i1].y - SEC[i0].y,
      l = Math.hypot(dr, dy);
    const u = (((gad + t * 0.4) % 1) + 1) % 1,
      au = Math.abs(u * 2 - 1),
      e = Math.min(ss(0.02, 0.3, t), ss(1.0, 0.8, t));
    const w = 0.86 * Math.sqrt(e),
      h = e > 0 ? Math.pow(Math.max(0, 1 - (au / Math.max(w, 0.05)) ** 2.6), 0.5) : 0;
    const d = (0.025 + 0.035 * ss(0, 0.7, t)) * (h * Math.sqrt(e) - 0.2 * e);
    r += (dy / l) * d;
    y -= (dr / l) * d;
    cav = 0.9 * ss(0.6, 0, h) * ss(0, 0.3, t) + (t < 0.2 ? 0.2 : 0);
    wear = 0.3 * h;
  } else if (s.zone === 'in') {
    r = s.f + waterR(a);
    cav = 0.1;
  } else {
    r = waterR(a) + s.f;
    if (s.zone === 'rope') {
      const ph = (a * 0.8) / 0.07 + (s.t - 4) * 0.12,
        w = 0.5 + 0.5 * Math.cos(ph * 2 * PI),
        e = s.t === 4 || s.t === 9 ? 0.3 : 1;
      r += (Math.sqrt(w) - 0.6) * 0.016 * e;
      cav = ss(0.6, 0.1, w) * e;
    }
    if (s.t >= 12 && s.t <= 18) wear = 0.5;
    if (s.t < 2 || s.t === 3 || s.t === 10) cav = 0.9;
  }
  return [r, y, cav, wear];
}
export function basinSpan(g, A, shape) {
  const cols = A.length - 1,
    NGAD = 16;
  return g.surf(
    cols,
    SEC.length - 1,
    (i, j, q) => {
      const a = A[i],
        endT = ss(1.35, B.end, Math.abs(a));
      let [r, y, cav, wear] = secPoint(a, j, ((a + B.end) / (2 * B.end)) * NGAD);
      q[5] = cav;
      q[6] = wear;
      const s = SEC[j];
      if (s.zone === 'in') {
        q[8] = 0.6;
      }
      if ((s.zone === 'rim' || s.zone === 'rope') && r > 0.02) r -= 0.035 * endT;
      if (shape) {
        const o = shape(a, j, s, r, y, q);
        r = o[0];
        y = o[1];
      }
      q[0] = Math.sin(a) * r;
      q[1] = y;
      q[2] = B.zc + Math.cos(a) * r;
    },
    {
      out: (i, j) => {
        const s = SEC[j],
          a = A[i];
        if (s.zone === 'in') return [-Math.sin(a), 0, -Math.cos(a)];
        if (s.zone === 'under') return [0, -1, 0];
        if (s.zone === 'rim' && s.t >= 15) return [0, 1, 0];
        return [Math.sin(a), s.zone === 'belly' ? -0.8 : 0, Math.cos(a)];
      },
    },
  );
}
export function angles(a0, a1, step = (2 * B.end) / 234) {
  const n = Math.max(2, Math.round((a1 - a0) / step));
  return Array.from({ length: n + 1 }, (_, i) => mix(a0, a1, i / n));
}
const FC = [0, 0.76];
let REAR = null,
  RING = null,
  TAB = null;
function rearEdge(A) {
  if (REAR) return REAR;
  const fr = A.fillet,
    zE = A.edge,
    cx = A.rx + fr,
    cz = zE - fr,
    H = [
      [B.R + 0.003, B.zc],
      [B.R - 0.03, B.zc + 0.01],
    ];
  for (let i = 1; i <= 8; i++) H.push([mix(B.R - 0.03, cx, i / 8), mix(B.zc + 0.01, zE, ss(0, 0.5, i / 8))]);
  for (let i = 1; i <= 8; i++) {
    const a = ((i / 8) * PI) / 2;
    H.push([cx - Math.sin(a) * fr, cz + Math.cos(a) * fr]);
  }
  for (let i = 0; i <= 16; i++) {
    const a = mix(PI / 2, 0, i / 16);
    H.push([Math.sin(a) * A.rx, A.zc - Math.cos(a) * A.rz]);
  }
  const P = even(
    [
      ...H,
      ...H.slice(0, -1)
        .reverse()
        .map((p) => [-p[0], p[1]]),
    ],
    81,
  );
  RING = [];
  const NF = 96;
  for (let i = 0; i < NF; i++) {
    const a = mix(-PI / 2, PI / 2, i / NF),
      r = waterR(a);
    RING.push([Math.sin(a) * r, B.zc + Math.cos(a) * r]);
  }
  RING.push(...P.slice(0, -1));
  REAR = P;
  REAR.half = H;
  return P;
}
export const outline = (A) => (rearEdge(A), RING);
function depthAt(t) {
  return B.depth * Math.pow(Math.max(0, 1 - Math.pow(clamp(t, 0, 1), 3)), 0.7);
}
const ringPt = (p, t) => [mix(FC[0], p[0], t), mix(FC[1], p[1], t)];
export function bowlInside(g, A) {
  const R = outline(A),
    n = R.length,
    T = [0, 0.25, 0.45, 0.6, 0.72, 0.81, 0.88, 0.93, 0.965, 0.99, 1.0, 1.012];
  g.surf(
    n,
    T.length - 1,
    (i, j, q) => {
      const p = ringPt(R[i % n], T[j]);
      q[0] = p[0];
      q[2] = p[1];
      q[1] = B.wy - 0.008 * ss(0.9, 1, T[j]) - depthAt(T[j]);
      q[8] = 2;
      q[5] = 0.15;
    },
    { out: [0, 1, 0] },
  );
  for (const s of [1, -1]) {
    const P = SEC.map((_, j) => {
      const [r, y] = secPoint(s * B.end, j, 0);
      return [Math.sin(s * B.end) * r, y, B.zc + Math.cos(B.end) * r - 0.004];
    });
    g.poly(P.slice(1, CREST + 4), [0, 0, -1]);
  }
}
export function waterDepth(x, z) {
  const a = Math.atan2(x - FC[0], z - FC[1]);
  if (!TAB) {
    const tab = (TAB = new Float32Array(361));
    for (let k = 0; k < RING.length; k++) {
      const p = RING[k],
        q = RING[(k + 1) % RING.length];
      for (let m = 0; m < 12; m++) {
        const px = mix(p[0], q[0], m / 8) - FC[0],
          pz = mix(p[1], q[1], m / 8) - FC[1],
          b = Math.round(((Math.atan2(px, pz) + PI) / TAU) * 360);
        tab[b] = Math.hypot(px, pz);
      }
    }
    for (let it = 0; it < 40; it++)
      for (let k = 0; k <= 360; k++) if (!tab[k]) tab[k] = tab[(k + 1) % 360] || tab[(k + 359) % 360];
  }
  return depthAt(Math.hypot(x - FC[0], z - FC[1]) / (TAB[clamp(Math.round(((a + PI) / TAU) * 360), 0, 360)] || 1));
}
export const FOCUS = FC;
export function kerb(g, A, top) {
  rearEdge(A);
  const H = REAR.half,
    m = 18;
  for (const s of [1, -1]) {
    g.stone();
    const sec = [
      [-0.01, 0],
      [0, 0.0],
      [0, 0.3],
      [0.006, 0.42],
      [0.012, 0.55],
      [0.012, 0.8],
      [0.004, 0.95],
      [-0.015, 1],
      [-0.1, 0.99],
    ];
    g.surf(
      m,
      sec.length - 1,
      (i, j, q) => {
        const k = i,
          p = H[k],
          a = H[Math.max(0, k - 1)],
          b = H[k + 1],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const nx = (b[1] - a[1]) / l,
          nz = -(b[0] - a[0]) / l;
        const inF = ss(12, m, k),
          yt = top,
          dd = sec[j][0] * (j === sec.length - 1 ? mix(1, 0.3, inF) : sec[j][0] > 0 ? 1 - inF : 1);
        q[0] = s * (p[0] + nx * dd);
        q[2] = p[1] + nz * dd;
        q[1] = j === 0 ? B.wy - 0.04 : mix(B.wy - 0.02, yt, sec[j][1]);
        if (j === 0) {
          q[0] = s * (p[0] - nx * 0.01);
          q[2] = p[1] - nz * 0.01;
        }
        if (q[1] < B.wy + 0.02) q[8] = 0.7;
        if (j === 5) q[6] = 0.4;
      },
      {
        out: (i, j) => {
          const a = H[Math.max(0, i)],
            b = H[i + 1];
          return j >= 6 ? [0, 1, 0] : [s * (b[1] - a[1]), 0.2, -(b[0] - a[0])];
        },
      },
    );
    g.stone();
    g.at(X.chain(X.translate(s * 0.765, 0, B.zc + 0.01), X.scale(s, 1, 1), X.rotY(-0.6)), () => {
      const pl = new Plan(
        [
          [-0.045, 0.04],
          [0.05, 0.04],
          [0.05, -0.1],
          [-0.045, -0.1],
        ],
        true,
        0.02,
      );
      run(
        g,
        pl.span(0, pl.L, 0.2),
        soften(
          [
            [-0.03, 0.86],
            [-0.015, 0.885],
            [-0.005, 0.9],
            [-0.005, top - 0.035],
            [0.006, top - 0.027],
            [0.008, top],
            [0, top + 0.008],
          ],
          0.004,
        ),
      );
      cap(g, pl, 0.86, -0.03, -1, 0.2);
      cap(g, pl, top + 0.008, 0, 1, 0.2);
    });
  }
}
export function brackets(g) {
  g.mark('brackets');
  g.kind = 8;
  const y0 = 0.23,
    y1 = 0.5;
  const F = [
      [-0.2, 0.44],
      [-0.2, 0.61],
      [-0.15, 0.66],
      [0.15, 0.66],
      [0.2, 0.61],
      [0.2, 0.44],
    ],
    pl = new Plan(F, false, 0.006),
    S = pl.span(0, pl.L, 0.08);
  g.stone();
  run(
    g,
    S,
    baseProf(0.11).map((p) => [p[0] * 1.3, p[1]]),
  );
  face(g, F[2], F[3], y0, y1, 0.03, 1);
  for (const i of [0, 4]) face(g, F[i], F[i + 1], y0, y1, 0.025, 0.6);
  run(g, S, [
    [-0.002, y0],
    [-0.002, y1],
  ]);
  g.stone();
  const C = [
    [-0.01, y1 - 0.005],
    [0, y1],
    [0, y1 + 0.02],
    [0.012, y1 + 0.025],
    [0.015, y1 + 0.035],
    [0.004, y1 + 0.045],
    [0.004, y1 + 0.055],
  ];
  for (let i = 1; i <= 6; i++) {
    const t = ((i / 6) * PI) / 2;
    C.push([0.004 + 0.056 * (1 - Math.cos(t)), y1 + 0.055 + 0.07 * Math.sin(t)]);
  }
  C.push([0.075, 0.628], [0.078, 0.635], [0.078, 0.69]);
  run(g, pl.span(0, pl.L, 0.04), C, {
    mod: (c, p, i, j, r, q) => {
      if (j > 6) {
        r[0] = 0.004 + (p[0] - 0.004) * (1 + 3.5 * Math.abs(c.nx));
        r[1] += 0.05 * Math.abs(c.nx) * ss(6, 12, j) - 0.03 * (1 - Math.abs(c.nx)) * ss(6, 14, j);
      }
      q[5] = j === 5 || j === 6 ? 0.8 : 0;
    },
  });
  g.kind = 0;
}
