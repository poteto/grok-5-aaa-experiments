import * as PLAN from '../../../layout.js';

const G = 9.81;
const P = PLAN.FONT_PTS,
  D = PLAN.FONT?.dir || [0.6, 0.8];
const C = P?.bowl || [-1.78, 0.95, -3.64],
  WATER = PLAN.L?.water ?? -0.22;
const EX = [D[1], -D[0]];

export const NAVE_FRAME = {
  c: C,
  ex: EX,
  ef: D,
  water: WATER,
  w: (x, y, f) => [C[0] + EX[0] * x + D[0] * f, y, C[2] + EX[1] * x + D[1] * f],
  d: (x, f) => [EX[0] * x + D[0] * f, EX[1] * x + D[1] * f],
  l: (x, z) => {
    const a = x - C[0],
      b = z - C[2];
    return [a * EX[0] + b * EX[1], a * D[0] + b * D[1]];
  },
};

const LOBES = [
  [0, 0.4, 0.02],
  [0.7, 0.38, 0.075],
  [1.24, 0.34, 0.06],
];
export function naveRimR(a) {
  let L = 0;
  for (const [c, w, h] of LOBES) {
    const u = (Math.abs(a) - c) / w;
    if (Math.abs(u) < 1) L = Math.max(L, h * Math.pow(1 - u * u, 0.75));
  }
  return 0.723 + L;
}
export const naveLipR = (a) => naveRimR(a) + 0.085;

const SPEC = [
  {
    id: 'main',
    angle: -0.165,
    width: 0.17,
    flow: 1,
    lps: 1.9,
    at: [-0.075, 0.95],
    land: 0.12,
    core: -0.05,
    depth: 0.012,
  },
  {
    id: 'shoulder',
    angle: -0.005,
    width: 0.1,
    flow: 0.3,
    lps: 0.5,
    at: [-0.01, 0.955],
    land: 0.05,
    core: -0.3,
    depth: 0.006,
    shoulder: true,
  },
];

function spill(s) {
  const F = NAVE_FRAME,
    r = naveLipR(s.angle),
    y = C[1] - 0.014;
  const at = (a, rr, yy) => F.w(Math.sin(a) * rr, yy, Math.cos(a) * rr);
  const from = at(s.angle, r, y),
    vy = -0.1;
  const time = (vy + Math.sqrt(vy * vy + 2 * G * (y - WATER))) / G;
  const out = F.d(Math.sin(s.angle), Math.cos(s.angle));
  const axis = F.d(Math.cos(s.angle), -Math.sin(s.angle));
  const coreAt = F.w(s.at[0], WATER, s.at[1]);
  const to = [coreAt[0] - axis[0] * s.core * s.land * 0.5, WATER, coreAt[2] - axis[1] * s.core * s.land * 0.5];
  const v0 = [(to[0] - from[0]) / time, vy, (to[2] - from[2]) / time];
  return {
    id: s.id,
    from,
    to,
    axis,
    out,
    width: s.width,
    flow: s.flow,
    lps: s.lps,
    time,
    angle: s.angle,
    v0,
    land: s.land,
    core: s.core,
    coreAt,
    depth: s.depth,
    r,
    shoulder: !!s.shoulder,
  };
}

export const NAVE_SPILLS = SPEC.map(spill);

export const NAVE_SPOUT = {
  from: [-1.757, 1.75, -3.61],
  to: [-1.45, 0.95, -3.2],
  v0: [0.733, 0.146, 0.978],
  width: 0.03,
  time: 0.419,
  body: 0.09,
};
export const NAVE_BOWL = { c: [-1.78, 0.95, -3.64], r: 0.76 };

export function naveExposure(r, t = 0) {
  const e = r.env?.exposure || 1,
    M = r.meter;
  if (!M || M.off || !M.shots || !M.cameraAt) return e;
  const c = M.cameraAt(t),
    id = c?.shot;
  if (id == null || !(id in M.shots)) return e;
  return (
    e * M.gain(M.shots[id]) * (c.exposure || 1) * (r.trims?.[id]?.ev ?? 1) * (r.stormExposure ? r.stormExposure(t) : 1)
  );
}

export const NAVE_CLUMP_PER = 0.11;
const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const H = (i, s) => (pcg((Math.imul(i | 0, 1597334677) ^ Math.imul(s >>> 0, 3812015801)) >>> 0) >>> 8) / 16777216;
export function naveClump(j) {
  return { b: (j + 0.15 + 0.7 * H(j, 301)) * NAVE_CLUMP_PER, s: H(j, 302), x: H(j, 303) * 2 - 1 };
}
export function naveClumps(b) {
  const j0 = Math.floor(b / NAVE_CLUMP_PER);
  let o = 0;
  for (let n = -1; n <= 1; n++) {
    const c = naveClump(j0 + n),
      q = (b - c.b) / 0.045;
    o += (0.3 + 1.4 * c.s * c.s) * Math.exp(-q * q);
  }
  return Math.max(-1, Math.min(1.5, (o - 0.55) * 1.6));
}
