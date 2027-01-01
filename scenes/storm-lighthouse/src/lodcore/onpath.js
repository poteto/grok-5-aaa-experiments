import { authoredCamera } from '../core/campath.js';
import { SHOT_LIST } from '../core/retime.js';

export const ON_PATH = { move: 0.5, slack: 1.03, aspect: 16 / 9 };

function frameOf(c) {
  const p = c.position,
    t = c.target,
    up = c.up || [0, 1, 0];
  let fx = t[0] - p[0],
    fy = t[1] - p[1],
    fz = t[2] - p[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  let rx = fy * up[2] - fz * up[1],
    ry = fz * up[0] - fx * up[2],
    rz = fx * up[1] - fy * up[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  return {
    x: p[0],
    y: p[1],
    z: p[2],
    fx,
    fy,
    fz,
    rx,
    ry,
    rz,
    ux: ry * fz - rz * fy,
    uy: rz * fx - rx * fz,
    uz: rx * fy - ry * fx,
    tan: Math.tan(c.fovY / 2),
    shot: c.shot ?? -1,
  };
}

function inside(A, f) {
  const e = f.camPos,
    F = f.camFwd,
    R = f.camRight,
    U = f.camUp;
  const dx = e[0] - A.x,
    dy = e[1] - A.y,
    dz = e[2] - A.z;
  if (dx * dx + dy * dy + dz * dz > ON_PATH.move * ON_PATH.move) return false;
  const ty = R[3],
    tx = ty * U[3],
    ly = A.tan * ON_PATH.slack,
    lx = ly * ON_PATH.aspect;
  for (let i = 0; i < 4; i++) {
    const a = i & 1 ? tx : -tx,
      b = i & 2 ? ty : -ty;
    const x = F[0] + R[0] * a + U[0] * b,
      y = F[1] + R[1] * a + U[1] * b,
      z = F[2] + R[2] * a + U[2] * b;
    const d = x * A.fx + y * A.fy + z * A.fz;
    if (
      d <= 0 ||
      Math.abs(x * A.rx + y * A.ry + z * A.rz) > lx * d ||
      Math.abs(x * A.ux + y * A.uy + z * A.uz) > ly * d
    )
      return false;
  }
  return true;
}

let samples = null;
function sampled() {
  if (samples) return samples;
  samples = [];
  for (const S of SHOT_LIST) for (let t = S.t0 + 0.005; t < S.t1; t += 0.05) samples.push(frameOf(authoredCamera(t)));
  return samples;
}

export function filmShot(fr) {
  const f = fr?.frame?.views;
  if (!f?.camPos || !f.camUp) return -1;
  try {
    const t = fr.cam?.editT;
    if (Number.isFinite(t)) {
      const A = frameOf(authoredCamera(t));
      return inside(A, f) ? A.shot : -1;
    }
    for (const A of sampled()) if (inside(A, f)) return A.shot;
  } catch {}
  return -1;
}
