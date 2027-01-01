import { rng, add, mul, cross, len, norm, clamp } from './util.js';
export const PRESETS = {
  schist: {
    name: 'schist',
    dip: Math.PI / 3,
    strike: 5.0,
    aspect: 2.4,
    layerK: 1.0,
    amp: 1.0,
    round: 0.03,
    gneiss: 0.4,
    plate: 1.0,
    colA: [0.11, 0.125, 0.115],
    colB: [0.2, 0.21, 0.19],
    colC: [0.27, 0.255, 0.24],
    rust: [0.23, 0.15, 0.09],
  },
  gneiss: {
    name: 'gneiss',
    dip: 0.5,
    strike: 0.5,
    aspect: 1.7,
    layerK: 1.3,
    amp: 0.9,
    round: 0.06,
    gneiss: 0.8,
    plate: 0.5,
    colA: [0.13, 0.128, 0.125],
    colB: [0.24, 0.23, 0.22],
    colC: [0.32, 0.28, 0.26],
    rust: [0.26, 0.16, 0.09],
  },
  granite: {
    name: 'granite',
    dip: 0.2,
    strike: 0.5,
    aspect: 1.2,
    layerK: 1.8,
    amp: 0.8,
    round: 0.11,
    gneiss: 1.0,
    plate: 0.15,
    colA: [0.17, 0.165, 0.16],
    colB: [0.27, 0.255, 0.245],
    colC: [0.34, 0.29, 0.27],
    rust: [0.27, 0.17, 0.1],
  },
};
export function makeGeo(kind = 'schist', o = {}) {
  const g = { ...(PRESETS[kind] || PRESETS.schist), ...o };
  const n = norm([Math.sin(g.dip) * Math.cos(g.strike), Math.cos(g.dip), Math.sin(g.dip) * Math.sin(g.strike)]);
  let t = cross([0, 1, 0], n);
  t = len(t) < 1e-3 ? [1, 0, 0] : norm(t);
  const b = cross(n, t);
  return { ...g, n, t, b, frame: [...t, ...n, ...b] };
}
export function frameFrom(n, twist = 0) {
  let t = cross([0, 1, 0], n);
  t = len(t) < 1e-3 ? [1, 0, 0] : norm(t);
  let b = cross(n, t);
  const c = Math.cos(twist),
    s = Math.sin(twist);
  const t2 = add(mul(t, c), mul(b, s)),
    b2 = add(mul(b, c), mul(t, -s));
  return [...t2, ...n, ...b2];
}

export function localGeo(kind, o, yaw) {
  const g = PRESETS[kind] || PRESETS.schist,
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    q = { ...o, strike: (o.strike ?? g.strike) + yaw };
  if (o.joints) q.joints = o.joints.map((j) => [j[0] * c - j[2] * s, j[1], j[0] * s + j[2] * c]);
  return { kind, o: q };
}
export function pickGeo(text = '') {
  const t = String(text).toLowerCase();
  if (/schist|altai|katun/.test(t)) return 'schist';
  if (/granite|karelia|esker|finland|rapakivi/.test(t)) return 'granite';
  if (/gneiss|fell|troms|abisko|scandinav|norway/.test(t)) return 'gneiss';
  return 'schist';
}

export function geoFrame(n) {
  const a = Math.atan2(n[2], n[0]),
    dip = Math.acos(clamp(n[1], -1, 1));
  return {
    N: n,
    S: [-Math.sin(a), 0, Math.cos(a)],
    D: [Math.cos(dip) * Math.cos(a), -Math.sin(dip), Math.cos(dip) * Math.sin(a)],
  };
}

export function jointSets(g, n = g.n) {
  if (g.joints) return g.joints.map(norm);
  const { N, S, D } = geoFrame(n);
  return [norm(add(add(S, mul(N, 0.22)), mul(D, 0.2))), norm(add(add(D, mul(N, -0.22)), mul(S, 0.25)))];
}

export function readGeo(G) {
  if (!G || typeof G !== 'object') return null;
  const o = {},
    az = G.azimuth ?? G.az ?? G.a ?? G.strike,
    dip = G.dip ?? G.dipDeg;
  const nn = G.normal || G.N || G.n;
  if (nn && nn.length === 3 && Number.isFinite(nn[0])) {
    const n = norm(nn[1] < 0 ? mul(nn, -1) : nn);
    o.dip = Math.acos(clamp(n[1], -1, 1));
    o.strike = Math.atan2(n[2], n[0]);
  }
  if (Number.isFinite(dip)) o.dip = Math.abs(dip) > 3.2 ? (dip * Math.PI) / 180 : dip;
  if (Number.isFinite(az)) o.strike = Math.abs(az) > 6.3 ? (az * Math.PI) / 180 : az;
  if (Array.isArray(G.joints) && G.joints.length >= 2 && G.joints.every((j) => Array.isArray(j) && j.length === 3))
    o.joints = G.joints.slice(0, 2);
  return { kind: PRESETS[G.kind || G.type] ? G.kind || G.type : null, o };
}
