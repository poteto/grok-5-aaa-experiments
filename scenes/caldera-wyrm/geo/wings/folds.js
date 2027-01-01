import { WING2D as D } from '../../creature/rig.js';
import { rng, ss, mix } from './util.js';

function panels(mem) {
  const S = mem.stat,
    out = [];
  for (const P of mem.panels) {
    if (P.si !== 0 || P.pid > 3) continue;
    const at = (i, j, k) => S[(P.base + j * (P.nu + 1) + i) * 8 + k];
    out[P.pid] = (u, v) => {
      const x = Math.min(P.nu - 1e-4, Math.max(0, u * P.nu)),
        y = Math.min(P.nv - 1e-4, Math.max(0, v * P.nv)),
        i = x | 0,
        j = y | 0,
        fx = x - i,
        fy = y - j;
      const g = (k) =>
        (at(i, j, k) * (1 - fx) + at(i + 1, j, k) * fx) * (1 - fy) +
        (at(i, j + 1, k) * (1 - fx) + at(i + 1, j + 1, k) * fx) * fy;
      return [D.box[0] + g(0) * D.box[2], D.box[1] + g(1) * D.box[3]];
    };
  }
  return out;
}

export function folds(mem) {
  const out = [],
    Q = panels(mem);
  const put = (tile, pid, a, b, w, h, bow, lean, taper = 1) =>
    out.push(a[0], a[1], b[0], b[1], w, h, bow, lean, tile, pid, taper, 0);
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const via = (tile, pid, a, m, b, w, h, lean) => {
    const L = dist(a, b),
      c = mix(a, b, 0.5);
    put(tile, pid, a, b, w, h, ((m[0] - c[0]) * -(b[1] - a[1]) + (m[1] - c[1]) * (b[0] - a[0])) / L, lean);
  };
  const kn = D.F.map((f) => {
    const c = [D.W, ...f],
      l = [0];
    for (let i = 1; i < 4; i++) l.push(l[i - 1] + dist(c[i], c[i - 1]));
    return [l[1] / l[3], l[2] / l[3]];
  });
  for (let side = 0; side < 2; side++) {
    const R = rng(4111 + side * 977),
      j = (x) => (R() - 0.5) * 2 * x,
      k_ = () => 0.88 + 0.24 * R();
    const flow = (p, a, b, w, h, lean, bend = 0) => {
      const q = Q[p],
        m = mix(a, b, 0.5);
      via(side, p, q(a[0], a[1]), q(m[0] + bend, m[1]), q(b[0], b[1]), w, h * k_(), lean);
    };
    for (let p = 0; p < 3; p++) {
      const fl = (p + side) & 1,
        M = (u) => (fl ? 1 - u : u);
      flow(p, [0.5, 0.1], [M(0.5 + j(0.04)), 1.0], 0.24, 0.16, 0.2, j(0.03));
      flow(p, [M(0.4), 0.2], [M(0.25 + j(0.03)), 0.92 + j(0.05)], 0.19, 0.12, -0.25);
      flow(p, [M(0.6), 0.26], [M(0.76 + j(0.03)), 0.8 + j(0.06)], 0.18, 0.11, 0.25);
      const e0 = fl,
        e1 = 1 - fl;
      flow(p, [e0, kn[p + e0][0]], [e0 ? 0.88 : 0.12, Math.min(1, kn[p + e0][0] + 0.62)], 0.16, 0.12, e0 ? 0.3 : -0.3);
      flow(p, [e1, kn[p + e1][1] - 0.02], [e1 ? 0.72 : 0.28, 1.02], 0.16, 0.12, e1 ? 0.3 : -0.3);
    }
    const q = Q[3],
      fan = (a, list, w, h) =>
        list.forEach(([b, s], i) => {
          const e = mix(a, b, 0.95 + 0.1 * R());
          via(
            side,
            3,
            a,
            mix(a, e, 0.5).map((c, n) => c + (n ? 0.15 : -0.25) * (0.5 + R())),
            e,
            w * k_(),
            h * s * k_(),
            i & 1 ? 0.3 : -0.3,
          );
        });
    fan(
      D.E,
      [
        [q(0.02, 0.62 + j(0.05)), 0.8],
        [q(0.14 + j(0.03), 1), 1.1],
        [q(0.36 + j(0.03), 1), 0.95],
      ],
      0.3,
      0.17,
    );
    fan(
      D.W,
      [
        [q(0.62, 0.55), 0.75],
        [q(0.55 + j(0.03), 1), 1.1],
        [q(0.74 + j(0.03), 1), 0.95],
      ],
      0.28,
      0.17,
    );
    fan(D.F[3][0], [[q(0.87, 1), 1]], 0.22, 0.14);
    for (let p = 0; p < 4; p++) {
      const t = side + 2,
        H = 1.375;
      for (let k = 0; k < 3; k++) {
        const y = H * (0.25 + 0.25 * k) + j(0.06),
          x1 = k === 1 ? 10.6 : 7.5 + 2.5 * R();
        put(
          t,
          p,
          [0.5 + 0.6 * R() + (k === 1 ? 0 : 0.7), H * 0.5 + (y - H * 0.5) * 0.35],
          [x1, y + j(0.15)],
          0.13 + 0.03 * R(),
          (k === 1 ? 0.1 : 0.08) * k_(),
          j(0.12),
          k & 1 ? 0.35 : -0.35,
          0.5,
        );
      }
      for (let e = 0; e < 2; e++) {
        if (p === 3 && e === 0) continue;
        for (let k = 0; k < 2; k++) {
          const x = kn[Math.min(p + e, 3)][k] * 11,
            y = e ? H : 0,
            s = e ? -1 : 1;
          put(
            t,
            p,
            [x, y + s * 0.05],
            [Math.min(10.9, x + 3.8 + j(0.6)), y + s * (0.6 + j(0.12))],
            0.1 + 0.02 * R(),
            0.075 * k_(),
            s * 0.08,
            s * 0.35,
          );
        }
      }
    }
  }
  return new Float32Array(out);
}

export function drawFolds(F, tile, H, w, h, x0, y0, sx, sy, mask) {
  for (let o = 0; o < F.length; o += 12) {
    if (F[o + 8] !== tile) continue;
    const ax = F[o],
      ay = F[o + 1],
      pid = F[o + 9],
      taper = F[o + 10],
      W0 = F[o + 4],
      ht = F[o + 5],
      bow = F[o + 6],
      lean = F[o + 7];
    const abx = F[o + 2] - ax,
      aby = F[o + 3] - ay,
      L = Math.hypot(abx, aby),
      dx = abx / L,
      dy = aby / L;
    const ext = 6 * 1.4 * 1.3 * W0 + Math.abs(bow) * L;
    const xs = [ax, ax + abx],
      ys = [ay, ay + aby];
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - ext - x0) / sx)),
      i1 = Math.min(w - 1, Math.ceil((Math.max(...xs) + ext - x0) / sx));
    const j0 = Math.max(0, Math.floor((Math.min(...ys) - ext - y0) / sy)),
      j1 = Math.min(h - 1, Math.ceil((Math.max(...ys) + ext - y0) / sy));
    const end = mix(0.75, 0.6, taper);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i;
        if (mask(k) !== pid) continue;
        const rx = x0 + (i + 0.5) * sx - ax,
          ry = y0 + (j + 0.5) * sy - ay,
          t = (rx * dx + ry * dy) / L;
        if (t <= 0 || t >= 1) continue;
        const s = Math.sin(Math.PI * t);
        let x = ry * dx - rx * dy - bow * s;
        x /= W0 * mix(0.8 + 0.3 * s, 0.65 + 0.6 * t, taper) * (1 + 0.4 * lean * Math.sign(x));
        if (x > 6 || x < -6) continue;
        const env = ss(0, 0.18, t) * (1 - ss(end, 1, t)) * mix(1, 1.1 - 0.4 * t, taper);
        H[k] += ht * env * (Math.exp(-1.3 * x * x) - 0.39 * Math.exp(-0.2 * x * x)) * 1.5;
      }
  }
}
