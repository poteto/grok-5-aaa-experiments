import { BIND } from './skel.js';
import { Geo, spline } from './geo.js';
import { limbFrame, limbAt, legW, armW, torsoW, torsoAt } from './body.js';
import { LEN } from './rig.js';
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  clamp,
  lerp,
  smooth,
  gauss,
  TAU,
  table,
  noise,
} from './util.js';
const blend = (A, B, t) =>
  t <= 0 ? A : t >= 1 ? B : [...A.map(([b, w]) => [b, w * (1 - t)]), ...B.map(([b, w]) => [b, w * t])];
/*                                                             */
export function boot(g, s, lod = 0) {
  const sg = s === 'L' ? 1 : -1,
    F = limbFrame('leg', 'L'),
    n = lod ? 16 : 28;
  const X = (p) => [p[0] * sg, p[1], p[2]];
  const ank = BIND.footL,
    cx = ank[0] + 0.003;
  const path = table([
    [0.0, 0.365, -0.004, 0.086, 0.09, 0],
    [0.15, 0.3, -0.01, 0.081, 0.085, 0],
    [0.3, 0.225, -0.017, 0.073, 0.078, 0],
    [0.42, 0.165, -0.02, 0.068, 0.075, 0.05],
    [0.52, 0.12, -0.018, 0.065, 0.078, 0.25],
    [0.6, 0.09, -0.003, 0.064, 0.084, 0.6],
    [0.68, 0.07, 0.032, 0.064, 0.07, 1.05],
    [0.76, 0.06, 0.082, 0.064, 0.055, 1.35],
    [0.84, 0.052, 0.132, 0.063, 0.045, 1.5],
    [0.91, 0.046, 0.178, 0.058, 0.037, 1.55],
    [0.96, 0.042, 0.21, 0.046, 0.03, 1.57],
    [1.0, 0.04, 0.23, 0.012, 0.012, 1.57],
  ]);
  const wAt = (t, y, z) => {
    if (t < 0.5) {
      const a = (F.o[1] - y) / -F.d[1];
      return blend(legW(s, Math.min(a, LEN.thigh + LEN.shin - 0.08), 0), [['an' + s, 1]], smooth(0.36, 0.5, t));
    }
    let w = blend([['an' + s, 1]], [['foot' + s, 1]], smooth(0.5, 0.66, t));
    if (y < 0.06) w = blend(w, [['foot' + s, 1]], smooth(0.06, 0.03, y));
    return blend(w, [['toe' + s, 1]], smooth(0.09, 0.15, z));
  };
  const nj = lod ? 16 : 32;
  const pt = (t, th, out = 0) => {
    const [y, z, rx, rd, tilt] = path(t);
    const fy = Math.sin(tilt),
      fz = Math.cos(tilt);
    const c = Math.cos(th),
      sn = Math.sin(th);
    const sq = lerp(1, 0.8, smooth(0.5, 0.7, t));
    const cc = Math.sign(c) * Math.pow(Math.abs(c), sq),
      ss = Math.sign(sn) * Math.pow(Math.abs(sn), sq);
    let py = y + cc * (rd + out) * fy,
      pz = z + cc * (rd + out) * fz,
      px = cx + ss * (rx + out);
    if (c < 0) {
      const h = gauss(t, 0.6, 0.07) * -c;
      pz -= 0.03 * h;
      py -= 0.02 * h;
    }
    if (py < 0.012) py = 0.012 + (py - 0.012) * 0.1;
    return [px, py, pz];
  };
  g.grid(
    n,
    nj,
    (i, j, u, v) => {
      const th = u * TAU,
        p = pt(v, th);
      const fold = 0.002 * gauss(v, 0.5, 0.08) * Math.max(0, Math.cos(th)) * Math.sin(v * 120);
      const q = pt(v, th, fold);
      return {
        p: X(q),
        u: u * 0.42,
        v: v * 0.6,
        w: wAt(v, p[1], p[2]),
        m: 0.2,
        ao: 1 - 0.3 * smooth(0.05, 0.01, p[1]),
      };
    },
    (i, j, u, v) => 'boot',
    { flip: sg > 0 },
  );
  g.grid(
    n,
    3,
    (i, j, u, v) => {
      const th = u * TAU;
      const o = [0, 0.004, 0.002, -0.012][j],
        dy = [-0.02, -0.004, 0.006, 0.0][j];
      const p = pt(0.02, th, o);
      p[1] += dy + 0.005;
      return { p: X(p), u: u * 0.45, v: v * 0.03, w: wAt(0, p[1], p[2]), m: 0.2 };
    },
    'boot',
    { flip: sg < 0 },
  );
  const last = pt(1, 0);
  const sole = (th, k = 1) => {
    const c = Math.cos(th),
      sn = Math.sin(th),
      z = lerp(-0.104, 0.236, (c + 1) / 2);
    const wdt = 0.056 + 0.012 * gauss(z, 0.12, 0.08) - 0.004 * gauss(z, 0.02, 0.04);
    const e = Math.sign(sn) * Math.pow(Math.abs(sn), 0.7);
    return [cx + e * wdt * k, 0, 0.065 + (z - 0.065) * k];
  };
  const prof = [
    [0.0, 0.0],
    [0.0, 0.93],
    [0.004, 1.0],
    [0.026, 1.0],
    [0.032, 0.95],
  ];
  g.grid(
    n,
    prof.length - 1,
    (i, j, u) => {
      const [y, k] = prof[j],
        p = sole(u * TAU, Math.max(k, 0.001));
      p[1] = y;
      return {
        p: X(p),
        u: u * 0.7,
        v: j * 0.02,
        w: blend([['foot' + s, 1]], [['toe' + s, 1]], smooth(0.09, 0.15, p[2])),
        m: 0.2,
      };
    },
    'sole',
    { flip: sg < 0 },
  );
  if (!lod) {
    const line = [];
    const L = [
      [0.12, 1.2],
      [0.12, 2.2],
      [0.45, 2.2],
      [0.62, 1.9],
      [0.7, 1.5],
      [0.45, 1.2],
      [0.12, 1.2],
    ];
    for (let k = 0; k < L.length - 1; k++)
      for (let q = 0; q < 6; q++) {
        const t = lerp(L[k][0], L[k + 1][0], q / 6),
          th = lerp(L[k][1], L[k + 1][1], q / 6);
        line.push([t, th]);
      }
    line.push(L[L.length - 1]);
    const pts = line.map(([t, th]) => X(pt(t, th, 0.001)));
    g.tube('piping', pts, 0.0022, 4, {
      wf: (u, j) => {
        const p = pt(...line[j]);
        return wAt(line[j][0], p[1], p[2]);
      },
    });
  }
  return { pt, wAt };
}
