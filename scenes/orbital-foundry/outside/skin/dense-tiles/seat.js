//
import { rng, r4, cellHash, clamp, mix, ss, n1, Mesh } from './util.js';

export const SEAT = {
  gap: 0.004,
  felt: 0.17,
  knot: 1.5,
  wall: 1,
  hot: 1,
  taper: 0.08,
  shoulder: 0.02,
  drop: 0.003,
  crown: 0.001, //
  rim: 0.0012, //
  bare: 0.0005, //
  sink: 0.0012, //
  odd: 0.07, //
  open: 0.0012, //
  run: 0.08, //
  deep: 1,
  spread: 1, //
  shots: ['wide'],
  errors: [0, 0.003, 0.0048, 0.009],
};
/*                                                                              */
export function seatAt(k, over = {}) {
  const m = Math.max(0, (k - 1) / 0.6),
    lo = Math.min(1, k),
    m1 = Math.min(1.5, m);
  const Q = {
    ...SEAT,
    k,
    more: m,
    shoulder: mix(0.02, 0.026, m) * (0.5 + 0.5 * lo),
    drop: mix(0.003, 0.005, m) * lo,
    crown: mix(0.001, 0.0012, m) * lo,
    //
    open: mix(0.0012, 0.005, m) * lo,
    run: 0.08,
    deep: mix(1, 1.15, m),
    spread: mix(1, 0.55, Math.min(1, m)),
    feltGain: mix(1.07, 1.05, m1),
    gain: 1,
    lift: mix(0.048, 0.06, m1),
    sheen: 3,
    relMax: mix(1.5, 2.0, m1),
    ...over,
  };
  return Q;
}
//
const mean = (Q) => [+(Q.shoulder * 0.7875).toFixed(5), +(Q.drop * 0.744).toFixed(5)];
const A1 = seatAt(1),
  A2 = seatAt(1.6);
export const HAND = {
  shoulder: mean(A1),
  shoulder2: mean(A2), //
  shoulderMax: [0.02, 0.003],
  shoulderMax2: [0.026, 0.005],
  gain: 1,
  lift: A1.lift,
  lift2: A2.lift,
  sheen: A1.sheen,
  relMax: A1.relMax,
  relMax2: A2.relMax,
  rim: A1.rim,
  bare: A1.bare,
  widthK: 1.2, //
  feltDepth: [0.0002, 0.0008],
  feltGain: A1.feltGain,
  feltGain2: A2.feltGain,
  thresholds: [0.4, 0.6, 0.85],
  deep: 1,
  deep2: 1.15,
  spread: 1,
  spread2: 0.55,
  //
  run: A1.run,
  runOpen: 0.0012,
  runOpen2: 0.005,
  open: 0.001,
  open2: 0.003,
  openAt: [0.6, 0.85],
  openAt2: [0.6, 0.85],
};
export const SEED = 2501;
const D2R = Math.PI / 180;

/*                                                                        */
export function seatOf(i, j, seed, Q = SEAT) {
  const q = r4(cellHash(i, j, (seed + SEED) >>> 0));
  const odd = q[0] < Q.odd,
    deg = odd ? 0.7 + 0.3 * q[1] : 0.2 + 0.3 * q[1],
    an = q[2] * 6.2832;
  return { odd, gu: Math.cos(an) * deg * D2R, gv: Math.sin(an) * deg * D2R, dz: (q[3] - 0.5) * 0.0008 };
}

//
const LV = [
  { seg: 3, arc: 4, rim: 2, sh: 2, face: [0.5] },
  { seg: 1, arc: 2, rim: 1, sh: 1, face: [] },
  { seg: 1, arc: 1, rim: 1, sh: 1, face: [] },
];

/*                                                           */
export function variant(v, F, open = 0, each = null) {
  const Q = F.Q,
    R = rng(4100 + v * 13);
  const hw = F.gap / 2 + open + (Q.bare || 0);
  const gap = [0, 1, 2, 3, 4, 5].map((k) => hw * (0.9 + 0.2 * R()) + (each ? each[k] : 0));
  return {
    seed: 4100 + v,
    gap,
    open,
    each,
    knots: [1, 0, 1, 0, 1, 0],
    w: Q.shoulder * 0.8,
    d: Math.min(Q.drop * 0.75, Q.sink ?? 1),
    crown: Q.crown * (0.35 + 0.65 * R()),
    co: [(R() - 0.5) * 0.06, (R() - 0.5) * 0.06],
    vary: [1, 1, 1, 1, 1, 1],
    seated: true,
  };
}

/*                                    */
export function seatBody(S, F, lv) {
  const L = LV[lv],
    M = new Mesh(),
    P = F.P,
    ap = P / 2,
    rim = F.Q.rim;
  const N = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos(((k + 0.5) * Math.PI) / 3), Math.sin(((k + 0.5) * Math.PI) / 3)]);
  //
  const O = [];
  for (let k = 0; k < 6; k++) {
    const a = (k + 5) % 6,
      A = N[a],
      B = N[k];
    const r = mix(F.corner, F.knotCorner, S.knots[k]);
    //
    const da = ap - S.gap[a] - r,
      db = ap - S.gap[k] - r,
      det = A[0] * B[1] - A[1] * B[0];
    const cx = (da * B[1] - db * A[1]) / det,
      cy = (A[0] * db - B[0] * da) / det;
    O.push({ cx, cy, r, k, a });
  }
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const c = O[k],
      n = O[(k + 1) % 6],
      a0 = ((k - 0.5) * Math.PI) / 3;
    for (let i = 0; i <= L.arc; i++) {
      const u = i / L.arc,
        an = a0 + (u * Math.PI) / 3,
        nx = Math.cos(an),
        ny = Math.sin(an);
      pts.push({
        x: c.cx + nx * c.r,
        y: c.cy + ny * c.r,
        nx,
        ny,
        e: u < 0.5 ? c.a : k,
        s: mix(S.vary[c.a], S.vary[k], u),
        r: c.r,
      });
    }
    const nx = N[k][0],
      ny = N[k][1],
      x0 = c.cx + nx * c.r,
      y0 = c.cy + ny * c.r,
      x1 = n.cx + nx * n.r,
      y1 = n.cy + ny * n.r;
    for (let i = 1; i < L.seg; i++) {
      const u = i / L.seg;
      pts.push({ x: mix(x0, x1, u), y: mix(y0, y1, u), nx, ny, e: k, s: S.vary[k], r: 1 });
    }
  }
  const n = pts.length;
  //
  const RC = 0.15;
  const crown = (x, y) => {
    const ox = (x - S.co[0]) / RC,
      oy = (y - S.co[1]) / RC,
      r2 = Math.min(1, ox * ox + oy * oy),
      w = 1 - r2;
    const g = (-4 * S.crown * w) / RC;
    return [S.crown * w * w, g * ox, g * oy];
  };
  const ring = (f) => pts.map((p) => f(p));
  const strip = (A, B, m) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      M.quad(m, A[i], B[i], B[j], A[j]);
    }
  };
  const GLAZE = 0,
    WALL = 1;
  //
  const rows = [];
  for (let i = L.sh; i >= 0; i--) {
    const t = Math.pow(i / L.sh, 1.4); //
    rows.push(
      ring((p) => {
        const w = S.w,
          d = S.d,
          o = rim + w * t;
        const x = p.x - p.nx * o,
          y = p.y - p.ny * o,
          u = 1 - t;
        const [cz, gx, gy] = crown(x, y);
        return M.vert(x, y, cz * t - d * (1.5 * u * u - 0.5 * u * u * u), -gx * t, -gy * t, 1, x, y, 0, 1);
      }),
    );
  }
  for (let i = 0; i < rows.length - 1; i++) strip(rows[i], rows[i + 1], GLAZE);
  //
  const inner = pts.map((p) => {
    const o = rim + S.w;
    return [p.x - p.nx * o, p.y - p.ny * o];
  });
  let prev = rows[0],
    idx = pts.map((_, i) => i);
  for (const f of L.face) {
    const cur = idx.map((i) => {
      const x = inner[i][0] * f,
        y = inner[i][1] * f,
        [z, gx, gy] = crown(x, y);
      return M.vert(x, y, z, -gx, -gy, 1, x, y, 0, 1);
    });
    strip(prev, cur, GLAZE);
    prev = cur;
  }
  {
    const [z, gx, gy] = crown(0, 0),
      c = M.vert(0, 0, z, -gx, -gy, 1, 0, 0, 0, 1);
    for (let i = 0; i < n; i++) M.tri(GLAZE, c, prev[i], prev[(i + 1) % n]);
  }
  //
  prev = rows[rows.length - 1];
  const zEnd = (p) => -S.d - rim;
  for (let i = 1; i <= L.rim; i++) {
    const an = (((i / L.rim) * Math.PI) / 2) * 0.95,
      ca = Math.cos(an),
      sa = Math.sin(an);
    const cur = ring((p) => {
      const d = S.d,
        o = rim * (1 - sa),
        dz = rim * (1 - ca);
      const x = p.x - p.nx * o,
        y = p.y - p.ny * o,
        sl = 0.5 * sa;
      return M.vert(x, y, -d - dz, p.nx * sl, p.ny * sl, ca + 0.3, x + p.nx * dz * 0.25, y + p.ny * dz * 0.25, 0, 1);
    });
    strip(prev, cur, GLAZE);
    prev = cur;
  }
  //
  const wall = (dep, ao) =>
    ring((p) => {
      const z = zEnd(p) - dep,
        g = 2 * S.gap[p.e];
      return M.vert(p.x, p.y, z, p.nx, p.ny, 0.2, p.x - p.nx * z, p.y - p.ny * z, dep, ao, [
        p.nx,
        p.ny,
        g,
        -z,
        rim,
        -z,
      ]);
    });
  //
  if (S.open) {
    const k = (ap - F.gap / 2) / (ap - F.gap / 2 - S.open);
    for (let i = 0; i < M.n; i++) {
      M.v[i * 10 + 6] *= k;
      M.v[i * 10 + 7] *= k;
    }
  }
  if (S.each)
    for (let i = 0; i < M.n; i++) {
      const x = M.v[i * 10 + 6],
        y = M.v[i * 10 + 7];
      let pu = 0,
        pv = 0,
        ws = 0;
      for (let k = 0; k < 6; k++) {
        const t = Math.max(0, (x * N[k][0] + y * N[k][1]) / ap - 0.4);
        const w = t * t * t;
        pu += N[k][0] * S.each[k] * w;
        pv += N[k][1] * S.each[k] * w;
        ws += w;
      }
      if (ws > 0) {
        const f = Math.min(1, Math.hypot(x, y) / ap);
        M.v[i * 10 + 6] += (pu / ws) * f;
        M.v[i * 10 + 7] += (pv / ws) * f;
      }
    }
  const W = [wall(0, 0.85), wall(0.018, 0.45)];
  for (let i = 0; i < W.length - 1; i++) strip(W[i], W[i + 1], WALL);
  return M.done(0, { level: lv });
}
