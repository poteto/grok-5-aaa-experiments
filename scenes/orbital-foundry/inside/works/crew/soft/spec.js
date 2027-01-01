import { L } from '../layout.js';
const S = L.sat || { size: [0.6, 0.7, 0.6], handle: [0.36, 0.18, 0] };
const size = S.size,
  H = S.handle;
const D = {
  axis: [0, 0.7071, 0.7071],
  quat: [0.3827, 0, 0, 0.9239],
  leverEnd: [-1.05, 1.83, 2.3],
  leverAxis: [1, 0, 0],
  ...(L.deployer || {
    seat: [-0.5, 2.0, 2.05],
    travel: 1.4,
    rails: { x: [-1.2, 0.2], y: 1.3, z0: 0.6, z1: 4.3 },
    lever: [-1.05, 1.95, 2.45],
  }),
};
const hy = size[1] / 2;

function leverSpec() {
  const a = D.lever,
    b = D.leverEnd,
    len = 0.24;
  const my = (a[1] + b[1]) / 2,
    mz = (a[2] + b[2]) / 2,
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    c = Math.hypot(dy, dz) || 0.1;
  let ny = -dz / c,
    nz = dy / c;
  if (ny > 0) {
    ny = -ny;
    nz = -nz;
  }
  const h = Math.sqrt(Math.max(0.01, len * len - (c * c) / 4)),
    pivot = [a[0], my + ny * h, mz + nz * h];
  const ang = (p) => Math.atan2(p[2] - pivot[2], p[1] - pivot[1]);
  return { pivot, axis: [1, 0, 0], len, a0: ang(a), a1: ang(b), r: L.rail?.r ?? 0.018, grip: 0.14 };
}
export const SPEC = {
  size,
  envelope: S.envelope || [0.4, 0.45, 0.36],
  tether: S.tether || [0, -0.2, 0.31],
  core: [size[0] - 0.14, 0.41, size[2] - 0.1],
  coreY0: -hy + 0.09,
  wing: { x0: size[0] / 2 - 0.034, pitch: 0.019, w: size[2] - 0.12, h: 0.37, y: -0.085, open: 0.012 },
  press: { at: [-size[0] / 2 - 0.01, 0.05, -0.15], normal: [-1, 0, 0] },
  handle: {
    at: H.slice(),
    dir: S.handleAxis || [0, 0, 1],
    len: S.handleLen || 0.16,
    r: S.handleR || 0.016,
    vertical: false,
  },
  ring: { r: 0.2, ri: 0.15, lip: 0.022, neck: 0.172 },
  clampPhase: Math.PI / 6,
  deployer: D,
  lever: leverSpec(),
};
