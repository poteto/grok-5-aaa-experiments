import { WOOD, PLASTIC, ROPE, IRON, NET, PAINT, CORK, frame, along, spline, mul, mix, madd, sub, norm } from './kit.js';

export const PINE = [0.25, 0.18, 0.11],
  DARKW = [0.11, 0.09, 0.07];
const tone = (M, c, k = 0.12) => mul(c, 1 + M.R.j(k));

export function crate(M, col, o = {}) {
  const L = (o.l || 0.6) / 2,
    W = (o.w || 0.4) / 2,
    H = o.h || 0.22,
    t = 0.012,
    ins = 0.025;
  M.set(PLASTIC, col);
  const ring = (l, w, y, ao, wear = 0) => ({ l, w, y, ao, wear });
  const corner = (q, i) => {
    const s = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ][i & 3];
    return [s[0] * q.l, q.y, s[1] * q.w];
  };
  const band = (a, b, flip = 1) => {
    for (let i = 0; i < 4; i++) {
      const p = [corner(a, i), corner(a, i + 1), corner(b, i + 1), corner(b, i)],
        n = [
          [0, 0, -1],
          [1, 0, 0],
          [0, 0, 1],
          [-1, 0, 0],
        ][i],
        e = i & 1 ? W : L;
      const k = p.map((q, j) =>
        M.vert(q, mul(n, flip), j === 0 || j === 3 ? -e : e, q[1], j < 2 ? a.ao : b.ao, j < 2 ? a.wear : b.wear),
      );
      M.quad(k[0], k[1], k[2], k[3]);
    }
  };
  const lid = (q, ny, ao) =>
    M.face(
      [0, 1, 2, 3].map((i) => corner(q, i)),
      [0, ny, 0],
      [
        [-q.l, -q.w],
        [q.l, -q.w],
        [q.l, q.w],
        [-q.l, q.w],
      ],
      ao,
    );
  const b0 = ring(L - ins, W - ins, 0, 0.7),
    b1 = ring(L - 0.012, W - 0.012, H - 0.05, 0.85),
    r0 = ring(L, W, H - 0.045, 0.9, 0.5),
    r1 = ring(L, W, H, 1, 0.8);
  const i1 = ring(L - t * 1.6, W - t * 1.6, H, 1, 0.5),
    i0 = ring(L - ins - t, W - ins - t, 0.02, 0.45);
  lid(b0, -1, 0.5);
  band(b0, b1);
  band(b1, r0);
  band(r0, r1);
  for (let i = 0; i < 4; i++)
    M.face(
      [corner(r1, i), corner(r1, i + 1), corner(i1, i + 1), corner(i1, i)],
      [0, 1, 0],
      [
        [0, 0],
        [0.5, 0],
        [0.5, 0.02],
        [0, 0.02],
      ],
      1,
      1,
    );
  band(i0, i1, -1);
  lid(i0, 1, 0.45);
  for (const s of [-1, 1]) {
    M.box([0, 0.015, s * (W - ins + 0.004)], [L - ins, 0.015, 0.008], 0.003);
    M.box([s * (L - ins + 0.004), 0.015, 0], [0.008, 0.015, W - ins], 0.003);
    for (const x of [-0.62, -0.2, 0.2, 0.62])
      M.beam([x * L, 0.02, s * (W - ins + 0.006)], [x * L, H - 0.045, s * (W - 0.006)], 0.008, 0.008, 0);
    for (const z of [-0.55, 0.55])
      M.beam([s * (L - ins + 0.006), 0.02, z * W], [s * (L - 0.006), H - 0.045, z * W], 0.008, 0.008, 0);
    M.col = mul(col, 0.18);
    M.box([s * (L - 0.012), H - 0.085, 0], [0.004, 0.018, 0.06], 0, { ao: 0.5 });
    M.col = col;
  }
  if (o.fill) {
    M.set(NET, o.fill);
    heap(M, L * 0.85, W * 0.8, 0.1, H - 0.06);
  }
}

export function stack(M, cols, o = {}) {
  let y = 0;
  cols.forEach((c, i) => {
    M.at(frame([M.R.j(0.02), y, M.R.j(0.015)], M.R.j(0.06) + (i === cols.length - 1 ? o.turn || 0 : 0)), () =>
      crate(M, tone(M, c, 0.08), i === cols.length - 1 ? { fill: o.fill } : {}),
    );
    y += 0.205;
  });
  return y;
}

export function heap(M, rx, rz, h, y0 = 0) {
  const R = M.R,
    ph = [R() * 6, R() * 6, R() * 6],
    nu = 28,
    nv = 10,
    base = M.nv;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * 6.2832,
        t = j / nv,
        e = 1 + 0.14 * Math.sin(a * 3 + ph[0]) + 0.08 * Math.sin(a * 5 + ph[1]);
      const f = Math.sin(a * 7 + t * 5 + ph[2]) * 0.5 + Math.sin(a * 4 - t * 8 + ph[0]) * 0.5;
      const r = t * e,
        y = h * Math.pow(Math.max(0, 1 - t * t), 0.7) * (1 + 0.35 * f) - (j === nv ? 0.01 : 0);
      const x = Math.cos(a) * r * rx,
        z = Math.sin(a) * r * rz;
      M.vert(
        [x, y0 + y, z],
        norm([Math.cos(a) * t * 1.2 + f * 0.3, 1 - t * 0.6, Math.sin(a) * t * 1.2]),
        x * 1.3,
        z * 1.3 + y,
        0.6 + 0.4 * f,
        0.75 - 0.3 * t,
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i;
      M.quad(a, a + 1, a + nu + 2, a + nu + 1);
    }
}

export function coil(M, col, rad = 0.2, turns = 6, r = 0.013, tail = null) {
  M.set(ROPE, col);
  const R = M.R,
    P = [],
    n = turns * 22,
    a0 = R() * 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = a0 + t * turns * 6.2832,
      lay = Math.floor((t * turns) / 3);
    const rr =
      rad * (0.62 + 0.4 * (((t * turns) / 3) % 1)) * (1 + 0.1 * Math.sin(a * 0.7 + a0) + 0.05 * Math.sin(a * 2.3));
    P.push([Math.cos(a) * rr * 1.1, r + lay * r * 1.5 + r * 0.6 * Math.sin(a * 1.3), Math.sin(a) * rr]);
  }
  if (tail) {
    const e = P[P.length - 1];
    P.push(...spline([e, ...tail.map((q) => [q[0], Math.max(r, q[1]), q[2]])], 6).slice(1));
  }
  M.tube(P, r, 6);
}

export function buoy(M, col, r = 0.2, laid = true) {
  const body = () => {
    M.set(PLASTIC, col);
    const prof = [];
    for (let k = 0; k <= 12; k++) {
      const a = -1.45 + (2.9 * k) / 12;
      prof.push([Math.cos(a) * r, Math.sin(a) * r * 0.92, 1, Math.abs(a) < 0.1 ? 0.6 : 0]);
    }
    prof.splice(6, 1, [r * 1.0, -0.012], [r * 1.03, -0.006, 1, 1], [r * 1.03, 0.006, 1, 1], [r, 0.012]);
    M.lathe([[0, -r * 0.95], ...prof, [0, r * 0.95]], 20, {
      col: (y) => (y < -r * 0.1 ? mix(col, [0.07, 0.075, 0.04], 0.7 * Math.min(1, (-y - r * 0.1) / (r * 0.3))) : col),
    });
    M.set(IRON, [0.08, 0.07, 0.06]);
    M.rod([0, r * 0.85, 0], [0, r * 1.25, 0], 0.012);
    M.rod([0, -r * 0.85, 0], [0, -r * 1.15, 0], 0.012);
    const E = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * 6.2832;
      E.push([Math.cos(a) * 0.04, r * 1.25 + 0.035 + Math.sin(a) * 0.04, 0]);
    }
    M.tube(E, 0.01, 5);
  };
  M.at(laid ? frame([0, r * 0.98, 0], 0, 0, 1.35) : frame([0, r * 1.1, 0]), body);
}

export function oar(M, L = 2.3, col = PINE, tip = null) {
  M.set(WOOD, col);
  const s = L * 0.68;
  M.lathe(
    [
      [0, 0],
      [0.016, 0],
      [0.018, 0.02],
      [0.018, 0.14],
      [0.028, 0.18],
      [0.034, 0.5],
      [0.031, s],
      [0.022, s + 0.3],
      [0, s + 0.45],
    ],
    10,
  );
  M.set(CORK, [0.12, 0.08, 0.05]);
  M.lathe(
    [
      [0.033, 0.62],
      [0.039, 0.63],
      [0.039, 0.8],
      [0.033, 0.81],
    ],
    10,
  );
  const blade = (a, b, c, mat) => {
    M.set(mat, c);
    const w = (t) =>
      0.024 +
      0.055 *
        Math.min(1, Math.sin(Math.min(1, t * 2.2) * 1.5708)) *
        (t > 0.93 ? Math.sqrt(Math.max(0.05, 1 - ((t - 0.93) / 0.07) ** 2)) : 1);
    const base = M.nv,
      n = 8,
      m = 8;
    for (let k = 0; k <= m; k++) {
      const t = a + ((b - a) * k) / m,
        y = s + (L - s) * t,
        hw = w(t),
        th = 0.02 - 0.012 * t;
      for (let i = 0; i <= n; i++) {
        const q = (i / n) * 6.2832;
        M.vert(
          [Math.cos(q) * hw, y, Math.sin(q) * th],
          norm([Math.cos(q) * 0.4, 0, Math.sin(q)]),
          y,
          Math.cos(q) * hw,
          1,
          Math.abs(Math.cos(q)) > 0.9 ? 0.8 : 0,
        );
      }
    }
    for (let k = 0; k < m; k++)
      for (let i = 0; i < n; i++) {
        const q = base + k * (n + 1) + i;
        M.quad(q, q + 1, q + n + 2, q + n + 1);
      }
  };
  if (tip) {
    blade(0, 0.72, col, WOOD);
    blade(0.72, 1, tip, PAINT);
  } else blade(0, 1, col, WOOD);
}
export function lean(M, foot, top, L, col, tip, hint) {
  const d = norm(sub(top, foot));
  M.at(along(foot, madd(foot, d, 1), hint), () => oar(M, L, col, tip));
}

export function hank(M, col, L = 0.6, n = 9) {
  M.set(WOOD, DARKW);
  M.rod([0, 0, -0.05], [0, 0.03, 0.18], 0.016);
  M.set(ROPE, col);
  const R = M.R,
    lean_ = R.j(0.06);
  for (let k = 0; k < n; k++) {
    const P = [],
      w = R.r(0.06, 0.12),
      l = L * R.r(0.7, 1.15),
      z = 0.04 + k * 0.013,
      o = lean_ + R.j(0.1),
      tw = R.j(0.8);
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * 6.2832,
        t = (1 - Math.cos(a)) / 2,
        x = Math.sin(a) * w * (0.45 + 0.8 * t);
      P.push([x * Math.cos(tw * t) + o * t * t, 0.03 - t * l, z + x * Math.sin(tw * t) * 0.6 + 0.01]);
    }
    M.tube(P, 0.011, 5);
  }
  const B = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * 6.2832 * 3;
    B.push([Math.cos(a) * 0.06, -0.1 - i * 0.0018, 0.1 + Math.sin(a) * 0.07]);
  }
  M.tube(B, 0.011, 5);
  M.tube(
    spline(
      [
        [0.06, -0.14, 0.15],
        [0.13, -L * 0.6, 0.15],
        [0.1, -L * 1.1, 0.1],
        [0.16, -L * 1.4, 0.08],
      ],
      6,
    ),
    0.011,
    5,
  );
}
