import { H, STRIDE, O_R, O_C, K } from '../corals/site.js';
import { SPECIES } from '../corals/species.js';
import { XW } from './plan.js';
import { SOFT } from './softseats.js';

export const COVER = {
  on: true,
  far: 40,
  grow: { corymb: 1.1, bush: 1.15, hispid: 1.08, branch: 1.05 },
  view: true,
  viewK: 0.65,
  viewMin: 6.0,
  viewPad: 1.3,
  save: 1.15,
  saveFrom: 13,
};

export function cover(D0, n, X, layout, o = COVER) {
  const D = D0.slice();
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      sp = o.grow[SPECIES[D0[b + H.sp]].form];
    if (!sp || D0[b + H.dist] > o.far) continue;
    const x = D0[b],
      y = D0[b + 1],
      z = D0[b + 2],
      R = D0[b + H.R];
    if (SOFT.some((q) => Math.hypot(q[0] - x, q[1] - y, q[2] - z) < q[3] + R + 0.5)) continue;
    for (let q = 0; q < K; q++) D[b + O_R + q] *= D0[b + O_C + q] ? 1 + (sp - 1) * 0.6 : sp;
    D[b + H.R] *= 1 + (sp - 1) * 0.8;
  }
  if (layout && o.view) trueView(layout, D, n, X, o);
  return D;
}

function trueView(layout, D, n, X, o) {
  const cams = [];
  for (let i = 0; i < 108; i++) {
    const c = layout.cameraAt(((i + 0.5) / 108) * layout.DURATION),
      p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz);
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz);
    rx /= rl;
    rz /= rl;
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    cams.push([p[0], p[1], p[2], fx, fy, fz, rx, rz, -rz * fy, rz * fx - rx * fz, rx * fy, ty, (ty * 16) / 9]);
  }
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      d0 = D[b + H.dist];
    if (d0 < 4.5 || d0 > 26) continue;
    const fm = SPECIES[D[b + H.sp]].form;
    let best = d0;
    if (fm === 'branch' || fm === 'hispid') {
      const e = X[i * XW] > 0,
        x = e ? X[i * XW + 1] : D[b],
        y = e ? X[i * XW + 2] : D[b + 1] + 0.2,
        z = e ? X[i * XW + 3] : D[b + 2],
        r = e ? X[i * XW + 4] * 0.3 : D[b + H.R] * 0.4;
      for (const c of cams) {
        const dx = x - c[0],
          dy = y - c[1],
          dz = z - c[2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= best) continue;
        const f = dx * c[3] + dy * c[4] + dz * c[5];
        if (
          f > 0.5 &&
          Math.abs(dx * c[6] + dz * c[7]) < f * c[12] + r &&
          Math.abs(dx * c[8] + dy * c[9] + dz * c[10]) < f * c[11] + r
        )
          best = d;
      }
    }
    if (best < d0 * o.viewK) D[b + H.dist] = Math.max(o.viewMin, best * o.viewPad);
    else if (o.save && d0 > o.saveFrom && d0 < 23.5) D[b + H.dist] = Math.min(23.5, d0 * o.save);
  }
}

export function stature(M, s, v0, k) {
  const F = M.F;
  for (let i = v0 * 8; i < M.nv * 8; i += 8) {
    const h = (F[i] - s.x) * s.ax + (F[i + 1] - s.y) * s.ay + (F[i + 2] - s.z) * s.az;
    if (h <= 0) continue;
    const d = h * (k - 1);
    F[i] += s.ax * d;
    F[i + 1] += s.ay * d;
    F[i + 2] += s.az * d;
  }
}
