import { L } from './layout.js';
export const D2R = Math.PI / 180,
  TAU = Math.PI * 2;
const S = L.ship;
const RHO = 24.8,
  CAP = 0.8;
const dx = RHO - S.r,
  yc = Math.sqrt((RHO - CAP) ** 2 - dx * dx),
  LN = yc + CAP,
  HC = (yc * RHO) / (RHO - CAP);
const shoulder = S.shoulder,
  tip = shoulder + LN,
  base = S.base;
export const H = {
  R: S.r,
  base,
  shoulder,
  tip,
  ogive: RHO,
  ring: S.ring,
  capY: shoulder + HC,
  bayTop: L.bay.y1,
  inner: 4.4,
  skirt: 4.6,
  lox: [5.5, 19.5],
  ch4: [19.5, -0.8 - base],
  tileEdge: 84,
  tile: 0.25,
  fwd: {
    az: 70,
    y0: LN - 11,
    len: 6.4,
    corners: { low: [2.4, -0.95], high: [2.8, 1.0] },
    corner: 0.3,
    thick: 0.38,
    taper: 0.8,
    fold: 6,
    out: 0.36,
    ext0: 0.7,
    ext1: 0.6,
    fair: 0.75,
    fairL: 0.3,
    bays: [],
    bay: 0.45,
    lee: 25,
  },
  aft: {
    az: 90,
    y0: 0.15,
    len: 12.0,
    span: 3.1,
    sweep: 4.5,
    rise: 0,
    corner: 0.35,
    thick: 0.48,
    taper: 0.75,
    trail: 1,
    fold: 4,
    out: 0.6,
    wrap: 0.1,
    ext0: 0,
    ext1: 2.4,
    fair: 1.3,
    fairL: 0.65,
    bays: [0.2, 0.6],
    bay: 0.7,
  },
  capLine: tip - 5.5,
  catch: { az: 80, y: tip - 12.6 },
  race: { az: 44, top: -0.6 - base },
  win: { n: 4, pitch: 17, y: 5.4, w: 0.44, h: 0.62, r: 0.17 },
  door: { ...L.door, gap: 0.5 },
};
/*                                        */
export function rad(y) {
  if (y <= H.shoulder) return H.R;
  const h = y - H.shoulder;
  if (h <= HC) return Math.sqrt(RHO * RHO - h * h) - dx;
  const d = h - yc;
  return Math.sqrt(Math.max(0, CAP * CAP - d * d));
}
export function slope(y) {
  if (y <= H.shoulder) return 0;
  const h = y - H.shoulder;
  if (h <= HC) return -h / Math.sqrt(RHO * RHO - h * h);
  const d = Math.min(h - yc, CAP * 0.9999);
  return -d / Math.sqrt(CAP * CAP - d * d);
}
export const P = (a, r, y) => [r * Math.sin(a), y, r * Math.cos(a)];
export const N = (a, y) => {
  const s = slope(y),
    k = 1 / Math.hypot(1, s);
  return [Math.sin(a) * k, -s * k, Math.cos(a) * k];
};
/*                                                       */
export const S3 = (a, y, o = 0) => {
  const p = P(a, rad(y), y);
  if (!o) return p;
  const n = N(a, y);
  return [p[0] + n[0] * o, p[1] + n[1] * o, p[2] + n[2] * o];
};

const yb = shoulder + H.fwd.y0,
  low = H.fwd.az - H.fwd.lee,
  aftTop = base + H.aft.y0 + H.aft.len;
export const EDGE = [
  [base, H.aft.az + 2],
  [aftTop, H.aft.az + 2],
  [aftTop + 3, H.tileEdge],
  [tip - 23, H.tileEdge],
  [tip - 20.4, low],
  [yb - 0.9, low],
  [yb - 0.1, H.fwd.az - 3],
  [tip, H.fwd.az - 3],
];
/*                                                                 */
export function tileEdge(y) {
  if (y >= H.capLine) return 0;
  for (let i = EDGE.length - 2; i >= 0; i--) {
    const [y0, e0] = EDGE[i],
      [y1, e1] = EDGE[i + 1];
    if (y >= y0 && y1 > y0) return e0 + (e1 - e0) * Math.min(1, (y - y0) / (y1 - y0));
  }
  return EDGE[0][1];
}
