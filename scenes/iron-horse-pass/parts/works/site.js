import * as L from '../../layout.js';
import * as GEO from '../../world/geo/site.js';
import * as SH from '../../shots.js';
export const sight = (p) => {
  try {
    return SH.sightClearance ? SH.sightClearance(p, 4) : 9;
  } catch {
    return 9;
  }
};
export const camDist = (p) => {
  try {
    return SH.cameraDistance ? SH.cameraDistance(p) : 99;
  } catch {
    return 99;
  }
};
const sp = (L.SPANS && L.SPANS[0]) || { s0: -10, s1: 18, depth: 3.5 };
const T = GEO.TRUSS || {};
export const TRUSS = {
  s0: sp.s0,
  s1: sp.s1,
  depth: sp.depth ?? T.depth ?? 3.5,
  topUp: T.topUp ?? -0.9,
  halfGauge: T.halfGauge ?? 2.0,
  panels: T.panels || Math.max(4, 2 * Math.round((sp.s1 - sp.s0) / 7)),
};
export const CROSS = { s0: L.TRESTLE.sStart, s1: L.TRESTLE.sEnd };
export const LEDGES = GEO.LEDGES || [];
export const ledge = (kind) => LEDGES.find((l) => l.kind === kind);
export const STANDS = GEO.STANDS || [];
export const PORTALS = GEO.PORTALS || [];
export const SLIP = GEO.SLIP_ZONE || { s0: 0, s1: 0 };
export const HERO_TREES = GEO.HERO_TREES || [];
export const POLES = GEO.POLE_LINE || { lat: -7.5, spacing: 45 };
export const clear = (p, m = 1.5) =>
  (!GEO.viewClearance || !L.VIEW_AREAS || GEO.viewClearance(L.VIEW_AREAS, p) > m) && camDist(p) > 6;
export { GEO };
let EYES;
export function eyes(n = 4) {
  if (EYES) return EYES;
  const out = [];
  try {
    const shots = SH.SHOTS || [];
    for (const s of shots)
      for (let k = 0; k < n; k++) {
        const c = SH.shotCamera ? SH.shotCamera(s.t0 + ((s.t1 - s.t0) * (k + 0.5)) / n) : null;
        if (!c?.position) continue;
        out.push([...c.position, (1300 * Math.tan(((c.fovY || 45) * Math.PI) / 360)) / 540]);
      }
  } catch {
    out.length = 0;
  }
  if (!out.length) out.push([...L.trackAt(0, 30, 0), 1], [...L.trackAt(-120, 8, 1), 1]);
  return (EYES = out);
}
export function seen() {
  const V = [];
  try {
    for (const s of SH.SHOTS || []) {
      const n = Math.max(2, Math.ceil((s.t1 - s.t0) / 0.6));
      for (let k = 0; k <= n; k++) {
        const c = SH.shotCamera(s.t0 + (s.t1 - s.t0) * (0.01 + (0.98 * k) / n));
        const d = c.target.map((v, i) => v - c.position[i]),
          l = Math.hypot(...d);
        V.push({ p: c.position, d: d.map((v) => v / l), th: Math.tan(((c.fovY || 45) * Math.PI) / 360) });
      }
    }
  } catch {
    V.length = 0;
  }
  return (p, r = 1) => {
    let b = 0;
    for (const { p: c, d, th } of V) {
      const x = p[0] - c[0],
        y = p[1] - c[1],
        z = p[2] - c[2],
        f = x * d[0] + y * d[1] + z * d[2];
      if (f < -r) continue;
      const zz = Math.max(f, 0.5),
        px = (r / (zz * th)) * 1080;
      if (px <= b) continue;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - f * f));
      if (off > zz * th * 2.1 + r) continue;
      b = px;
    }
    return b;
  };
}
let SEEN;
export const seenPx = (p, r) => (SEEN ||= seen())(p, r);
export function targetEyes() {
  const V = [],
    pick = GEO.TARGET_SHOTS || [2, 5, 6];
  try {
    for (const n of pick) {
      const s = SH.SHOTS?.[n - 1];
      if (!s) continue;
      for (let k = 0; k <= 8; k++) {
        const c = SH.shotCamera(s.t0 + (s.t1 - s.t0) * (0.01 + (0.98 * k) / 8)),
          d = c.target.map((v, i) => v - c.position[i]),
          l = Math.hypot(...d);
        V.push({ p: c.position, d: d.map((v) => v / l), th: Math.tan(((c.fovY || 45) * Math.PI) / 360) });
      }
    }
  } catch {
    V.length = 0;
  }
  return (p, r = 0.5) => {
    let b = null;
    for (const { p: c, d, th } of V) {
      const x = p[0] - c[0],
        y = p[1] - c[1],
        z = p[2] - c[2],
        f = x * d[0] + y * d[1] + z * d[2];
      if (f < 0.3) continue;
      const m = (f * th) / 540;
      if (b && m >= b.m) continue;
      const l = Math.hypot(x, y, z);
      if (Math.sqrt(Math.max(0, l * l - f * f)) > f * th * 2.05 + r) continue;
      b = { m, eye: [-x / l, -y / l, -z / l] };
    }
    return b;
  };
}
export function targetViews() {
  const V = [];
  try {
    for (const n of GEO.TARGET_SHOTS || [2, 5, 6]) {
      const s = SH.SHOTS?.[n - 1];
      if (!s) continue;
      for (let k = 0; k <= 4; k++) {
        const c = SH.shotCamera(s.t0 + (s.t1 - s.t0) * (0.01 + (0.98 * k) / 4)),
          d = c.target.map((v, i) => v - c.position[i]),
          l = Math.hypot(...d);
        V.push({ p: c.position, d: d.map((v) => v / l), th: Math.tan(((c.fovY || 45) * Math.PI) / 360) });
      }
    }
  } catch {
    V.length = 0;
  }
  return V;
}
