import { clamp, sat } from '../gen/core.js';

const APPROACH = [
  [-6.972, 6.6, 44.571, -0.7, 1.6, -15.1, 30.0],
  [-4.972, 5.42, 30.66, -0.7, 1.6, -15.1, 30.0],
  [-3.564, 4.516, 19.987, -0.7, 1.6, -15.1, 30.0],
  [-2.581, 3.824, 11.799, -0.7, 1.6, -15.1, 30.0],
  [-1.892, 3.274, 5.52, -0.691, 1.581, -15.1, 30.0],
  [-1.404, 2.816, 0.706, -0.668, 1.529, -15.098, 30.0],
  [-1.056, 2.427, -2.985, -0.633, 1.451, -15.096, 30.0],
  [-0.806, 2.094, -5.814, -0.59, 1.356, -15.094, 30.0],
  [-0.625, 1.807, -7.981, -0.542, 1.252, -15.091, 30.0],
  [-0.494, 1.56, -9.642, -0.494, 1.145, -15.088, 30.0],
  [-0.4, 1.353, -10.914, -0.448, 1.044, -15.085, 30.0],
  [-0.334, 1.183, -11.888, -0.409, 0.957, -15.083, 30.0],
  [-0.293, 1.055, -12.635, -0.379, 0.891, -15.081, 30.0],
  [-0.275, 0.97, -13.207, -0.362, 0.855, -15.08, 30.0],
  [-0.277, 0.928, -13.646, -0.36, 0.85, -15.08, 30.0],
  [-0.283, 0.9, -13.983, -0.36, 0.85, -15.08, 30.0],
];

export function seenBy(info) {
  const S = info.job.seat,
    K = info.kit;
  const toL = (x, y, z) => {
    const dx = (x - S.x) / S.s,
      dz = (z - S.z) / S.s;
    return [dx * S.c + dz * S.sn, (y - S.y) / S.s, -dx * S.sn + dz * S.c];
  };
  const dL = (d) => [d[0] * S.c + d[2] * S.sn, d[1], -d[0] * S.sn + d[2] * S.c];
  const extra = (info.views.some((v) => v.id === 'approach') ? [] : APPROACH).map((a) => {
    const v = K.viewOf(a.slice(0, 3), a.slice(3, 6), a[6]);
    return { eye: toL(...v.eye), fwd: dL(v.fwd), right: dL(v.right), up: dL(v.up), tx: v.tx, ty: v.ty };
  });
  const views = [...info.views, ...extra];
  const foot = K.footprint(views, { margin: 1.0, off: 3 });
  const dirs = [];
  for (const v of views) {
    const a = -v.eye[0],
      b = 0.3 - v.eye[1],
      c = -v.eye[2],
      d = Math.hypot(a, b, c),
      f = a * v.fwd[0] + b * v.fwd[1] + c * v.fwd[2];
    if (f < 0 || Math.abs(a * v.right[0] + b * v.right[1] + c * v.right[2]) > f * v.tx + 3 || (d * v.ty) / 540 > 0.012)
      continue;
    const e = [-a / d, -b / d, -c / d];
    if (!dirs.some((q) => q[0] * e[0] + q[1] * e[1] + q[2] * e[2] > 0.995)) dirs.push(e);
  }
  const facing = (x, y, z) => {
    if (!dirs.length) return 1;
    let m = -1;
    for (const e of dirs) m = Math.max(m, x * e[0] + y * e[1] + z * e[2]);
    return m;
  };
  return { foot: (x, y, z) => (views.length ? foot(x, y, z) : info.mpp), facing, dirs };
}

export function thinHidden(g, hidden, K, ratio = 0.2) {
  const I = g.indices,
    A = [],
    B = [];
  for (let t = 0; t < I.length; t += 3)
    (hidden[I[t]] && hidden[I[t + 1]] && hidden[I[t + 2]] ? B : A).push(I[t], I[t + 1], I[t + 2]);
  if (B.length < 3000) return g;
  const ch = K.buildChain(
    { positions: g.positions, indices: Uint32Array.from(B) },
    { ratios: [0.5, ratio], lockBorder: true, separate: g.material, dropSmall: 0, looseFallback: false },
  );
  const C = ch.levels[ch.levels.length - 1].indices,
    out = new Uint32Array(A.length + C.length);
  out.set(A);
  out.set(C, A.length);
  return { ...g, indices: out };
}
