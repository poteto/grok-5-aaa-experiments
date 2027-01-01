import * as Gr from '../../plan/ground.js';
import * as Lt from '../../plan/light.js';
import { SITES, sightlineDist } from '../../plan/timeline.js';
import * as F from '../../gen/plants-field.js';
import '../../gen/arch-frame-thin.js';
import { cameraAt, SHOTS } from '../../camera.js';
import { clamp } from '../plant/util.js';

export const SUN = Lt.SUN_DIR;
export const FONT = Gr.FONT,
  FONT_PTS = Gr.FONT_PTS,
  HOUSE = Gr.L;
export const ground = (x, z) => F.surfH(x, z);
export const pathD = (x, z) => F.pd(x, z);
export const poolD = (x, z) => F.wd(x, z);
export const inHall = (x, z) => z > -8.8 && z < 8.8 && Math.abs(x) < 5.2;

export const OPENINGS = (Lt.OPENINGS || []).filter((o) => o.at[2] > -12);
export const opening = (id) => OPENINGS.find((o) => o.id === id);
const along = (x, y, z) => x * SUN[0] + y * SUN[1] + z * SUN[2];

export function sunD(x, y, z, from = 0.6) {
  let d = 9;
  const t = along(x, y, z);
  for (const o of OPENINGS) {
    if (!o.clear) continue;
    const s = t - o.t0 - o.clear[0] * from;
    if (s < -0.5) continue;
    const q = Math.max(Lt.openD(o, x, y, z, 0), -s);
    if (q < d) d = q;
  }
  return d;
}

export function litD(x, y, z) {
  let d = 9;
  const t = along(x, y, z);
  for (const o of OPENINGS) {
    const q = Math.max(Lt.openD(o, x, y, z, 0), o.t0 - t - 2.5);
    if (q < d) d = q;
  }
  return d;
}

export const clearD = (x, y, z) => sightlineDist(x, y, z);
export const solidD = (x, y, z) =>
  Math.min(F.fontD(x, y, z, true), F.keepD(x, y, z), F.shellD(x, y, z, false, true), colD(x, z) - 0.04);
export function colD(x, z) {
  let d = 9;
  for (const c of Gr.COLUMNS) {
    const q = Math.hypot(x - c[0], z - c[1]) - 0.11;
    if (q < d) d = q;
  }
  return d;
}

const EV = SITES.find((s) => s.id === 'perch') || { center: [0.8, 0.87, 3.15], eye: [0.46, 1.23, 5.33] };
export const PERCH = EV.show?.center || EV.center,
  PERCH_EYE = EV.eye;
const segD = (x, z, a, b) => {
  const ex = b[0] - a[0],
    ez = b[2] - a[2],
    t = clamp(((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez));
  return Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t);
};

export const eventD = (x, z) =>
  Math.min(Math.hypot(x - PERCH[0], z - PERCH[2]) - 1.5, segD(x, z, PERCH, PERCH_EYE) - 0.8);

export function eventSunD(x, y, z) {
  const dx = x - PERCH[0],
    dy = y - PERCH[1],
    dz = z - PERCH[2],
    t = along(dx, dy, dz);
  return Math.max(Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) - 0.8, 0.4 - t);
}

export function soil(x, z, edge = false) {
  if (!inHall(x, z) || eventD(x, z) < 0) return false;
  if (F.pd(x, z) < (edge ? -0.02 : 0.08) || F.wd(x, z) < (edge ? 0.16 : 0.32)) return false;
  if (Math.hypot(x - FONT.pier[0], z - FONT.pier[1]) < FONT.pierR + 0.25 || F.fontD(x, 0.5, z, true) < 0.15)
    return false;
  if (colD(x, z) < 0.15 || F.keepD(x, 0.3, z) < 0.06) return false;
  if (!edge && F.inRock(x, z, 0)) return false;
  return true;
}

export const down = (f, x, z, e = 0.15) => {
  const a = f(x - e, z) - f(x + e, z),
    b = f(x, z - e) - f(x, z + e),
    l = Math.hypot(a, b) || 1;
  return [a / l, b / l];
};

export function view(name, u = 0.5) {
  const s = SHOTS.find((q) => q.name === name) || SHOTS[0],
    c = cameraAt(s.t0 + (s.t1 - s.t0) * clamp(u, 0.002, 0.998));
  const e = Array.from(c.position),
    a = Array.from(c.target),
    nrm = (v) => {
      const l = Math.hypot(...v) || 1;
      return v.map((q) => q / l);
    },
    cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const fw = nrm(a.map((v, i) => v - e[i])),
    rt = nrm(cr(fw, [0, 1, 0])),
    up = cr(rt, fw),
    ty = Math.tan(c.fovY / 2),
    tx = (ty * 16) / 9,
    fl = Math.hypot(fw[0], fw[2]) || 1;
  const f2 = [fw[0] / fl, fw[2] / fl],
    r2 = [-f2[1], f2[0]];
  const V = {
    name,
    e,
    a,
    fw,
    rt,
    up,
    f2,
    r2,
    tx,
    ty,
    path: [s.p0, s.p1 || s.p0],
    at: (sx, sy, d) => [0, 1, 2].map((i) => e[i] + (fw[i] + rt[i] * sx * tx + up[i] * sy * ty) * d),
    spot: (sx, d) => [e[0] + f2[0] * d + r2[0] * sx * tx * d, e[2] + f2[1] * d + r2[1] * sx * tx * d],
    see: (x, y, z) => {
      const qx = x - e[0],
        qy = y - e[1],
        qz = z - e[2],
        d = qx * fw[0] + qy * fw[1] + qz * fw[2];
      return [(qx * rt[0] + qy * rt[1] + qz * rt[2]) / (d * tx), (qx * up[0] + qy * up[1] + qz * up[2]) / (d * ty), d];
    },
    reach: (x, z, g, sy) => {
      const d = (x - e[0]) * f2[0] + (z - e[2]) * f2[1];
      return e[1] + (d * (fw[1] + up[1] * sy * ty)) / Math.max(0.2, fl + (up[0] * f2[0] + up[2] * f2[1]) * sy * ty) - g;
    },
    win: (b, d0, d1) => (x, y, z) => {
      const qx = x - e[0],
        qy = y - e[1],
        qz = z - e[2],
        d = qx * fw[0] + qy * fw[1] + qz * fw[2];
      if (d < d0 - 1 || d > d1 + 1) return 1;
      const X = qx * rt[0] + qy * rt[1] + qz * rt[2],
        Y = qx * up[0] + qy * up[1] + qz * up[2],
        kx = Math.max(d, 0.1) * tx,
        ky = Math.max(d, 0.1) * ty;
      return Math.max(b[0] * kx - X, X - b[1] * kx, b[2] * ky - Y, Y - b[3] * ky, d0 - d, d - d1);
    },
  };
  return V;
}
export const lensD = (V, x, y, z) => {
  const [a, b] = V.path,
    ex = b[0] - a[0],
    ey = b[1] - a[1],
    ez = b[2] - a[2],
    t = clamp(((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / (ex * ex + ey * ey + ez * ez || 1));
  return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t, z - a[2] - ez * t);
};
