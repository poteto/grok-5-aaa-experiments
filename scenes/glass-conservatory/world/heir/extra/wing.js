import * as G from '../../plan/ground.js';
import * as Lay from '../../layout.js';
import { ARCH, archPts } from '../../gen/arch-wing-plan.js';

const L = G.L,
  COR = G.CORRIDOR || {};
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const inWing = (z) => z < L.z0 - (L.partT ?? 0.5) / 2;

const NS = 300,
  CX = [],
  CY = [],
  CS = [0];
for (let i = 0; i <= NS; i++) {
  const x = mix(L.wx0, L.wx1, i / NS);
  CX.push(x);
  CY.push(G.wingRoof(x));
  if (i) CS.push(CS[i - 1] + Math.hypot(CX[i] - CX[i - 1], CY[i] - CY[i - 1]));
}
const TOTAL = CS[NS];
const slope = (x) => {
  const u = clamp((x - L.wx0) / (L.wx1 - L.wx0));
  return ((L.wEave - L.wTop) * (0.6 + 0.8 * u)) / (L.wx1 - L.wx0);
};
const xAtS = (s) => {
  s = clamp(s, 0, TOTAL);
  let lo = 0,
    hi = NS;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (CS[m] <= s) lo = m;
    else hi = m;
  }
  return mix(CX[lo], CX[hi], (s - CS[lo]) / (CS[hi] - CS[lo]));
};
const sAtX = (x) => {
  const f = clamp((x - L.wx0) / (L.wx1 - L.wx0)) * NS,
    i = Math.min(NS - 1, f | 0);
  return mix(CS[i], CS[i + 1], f - i);
};

export const roofN = (x) => {
  const s = slope(x),
    l = Math.hypot(s, 1);
  return [s / l, -1 / l, 0];
};

export const under = (x, z, d) => {
  const n = roofN(x);
  return [x + n[0] * d, G.wingRoof(x) + n[1] * d, z];
};

const len = L.wz1 - L.wz0,
  NB = COR.bays || Math.max(1, Math.round(len / 2.625)),
  BAY = len / NB;
const RIBS = Array.from({ length: NB + 1 }, (_, i) => L.wz1 - i * BAY),
  GATE = COR.threshold?.z ?? L.wz1 - 4 * BAY;
const isFull = (i) => i > 0 && i < NB && Math.abs(RIBS[i] - GATE) >= 0.05;
const RD = 0.11,
  WEB = 0.14,
  MID = RD + WEB + 0.012,
  CHORD = 0.29;

const bez = (a, b, c, d, n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      s = 1 - t;
    return [0, 1].map((k) => a[k] * s * s * s + 3 * b[k] * s * s * t + 3 * c[k] * s * t * t + d[k] * t * t * t);
  });
const CH = [];
{
  const sH = TOTAL - 1.35;
  for (let i = 0; i <= 40; i++) CH.push(under(xAtS(mix(0.15, sH, i / 40)), 0, CHORD).slice(0, 2));
  const xh = xAtS(sH),
    A = under(xh, 0, MID),
    n = roofN(xh),
    dx = -n[1],
    dy = n[0],
    B = [L.wx1 - RD - 0.02, L.wEave - 0.8];
  for (const p of bez(A, [A[0] + dx * 0.55, A[1] + dy * 0.55 - 0.12], [B[0] - 0.42, B[1] + 0.45], B, 24).slice(1))
    CH.push([p[0] - 0.01, p[1] - 0.025]);
}
const CHS = [0];
for (let i = 1; i < CH.length; i++) CHS.push(CHS[i - 1] + Math.hypot(CH[i][0] - CH[i - 1][0], CH[i][1] - CH[i - 1][1]));
const CHL = CHS[CHS.length - 1];

const chordY = (x) => {
  if (x <= CH[0][0]) return CH[0][1];
  for (let i = 1; i < CH.length; i++)
    if (CH[i][0] >= x) return mix(CH[i - 1][1], CH[i][1], (x - CH[i - 1][0]) / (CH[i][0] - CH[i - 1][0] || 1));
  return CH[CH.length - 1][1];
};
const TAB = new Float32Array(301);
for (let i = 0; i <= 300; i++) TAB[i] = chordY(mix(L.wx0, L.wx1, i / 300));
const chordAt = (x) => {
  const f = clamp((x - L.wx0) / (L.wx1 - L.wx0)) * 300,
    i = Math.min(299, f | 0);
  return mix(TAB[i], TAB[i + 1], f - i);
};

const HANG = (Lay.SITES || []).find((s) => s.kind === 'hang')?.at || [-1.35, 2.7, -10.8];
const PS = [];
{
  const np = Math.max(2, Math.round(TOTAL / 2.2) - 1);
  for (let k = 1; k <= np; k++) PS.push((TOTAL * k) / (np + 1));
  if (HANG[0] > L.wx0 + 0.5 && HANG[0] < L.wx1 - 0.3 && HANG[2] < L.wz1 && HANG[2] > L.wz0) {
    const s = sAtX(HANG[0]),
      hp = PS.reduce((b, v, i) => (Math.abs(v - s) < Math.abs(PS[b] - s) ? i : b), 0);
    if (Math.abs(PS[hp] - s) < 0.5) PS[hp] = sAtX(HANG[0] - roofN(HANG[0])[0] * 0.13);
  }
}

export function wallX(y, z) {
  const i = Math.round((L.wz1 - z) / BAY),
    d = Math.abs(z - (L.wz1 - i * BAY)),
    pier = ss(0.42, 0.26, d);
  const fern = ss(GATE - 3.2, GATE - 2.6, z);
  const piped = z < L.wz1 - 5.4 && z > GATE - 3.7;
  const up = ss(2.8, 3.0, y) * fern;
  return L.wx0 + Math.max(0.25 * up, (piped ? 0.12 : 0.2) * pier * (i > 0 && i < NB ? 1 : 0), 0.02);
}

const nearest = (list, v) => list.reduce((b, q, i) => (Math.abs(q - v) < Math.abs(list[b] - v) ? i : b), 0);
const FULL = RIBS.map((z, i) => i).filter(isFull);
const AP = archPts(0.08, 60),
  APU = archPts(-0.04, 60);
const archY = (x) => {
  for (let i = 1; i < ARCH.pts.length; i++) {
    const a = ARCH.pts[i - 1],
      b = ARCH.pts[i];
    if (x >= a[0] && x <= b[0]) return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1));
  }
  return null;
};
const ATAB = new Float32Array(301);
for (let i = 0; i <= 300; i++) ATAB[i] = archY(mix(L.wx0, L.wx1, i / 300)) ?? 99;
const archAt = (x) => ATAB[Math.round(clamp((x - L.wx0) / (L.wx1 - L.wx0)) * 300)];

export const WING = {
  x0: L.wx0,
  x1: L.wx1,
  z0: L.wz0,
  z1: L.wz1,
  bay: BAY,
  gate: GATE,
  eave: L.wEave,
  top: L.wTop,
  plinth: 0.7,
  hang: HANG,
  rafters: FULL.map((i) => RIBS[i]),
  purlins: PS.map((s) => xAtS(s)),
  cx: (L.wx0 + L.wx1) / 2,
  posts: [
    ...FULL.map((i) => ({
      x: L.wx1 - 0.06,
      z: RIBS[i],
      r: 0.06,
      y0: 0.7,
      y1: L.wEave - 0.1,
      face: Math.PI,
      wall: true,
    })),
    { x: ARCH.pw, z: ARCH.z, r: 0.09, y0: 0.3, y1: ARCH.sw - 0.1, face: 0.6 },
  ],
  roof: (x) => G.wingRoof(x),
};

export function wingShell(x, y, z, tight) {
  const s = slope(x),
    k = 1 / Math.sqrt(1 + s * s),
    below = (G.wingRoof(x) - y) * k;
  let d = Math.min(
    x - wallX(y, z) - (tight ? 0.0 : 0.06),
    L.wx1 - (tight ? 0.07 : 0.14) - x,
    z - L.wz0 - 0.15,
    L.wz1 - (tight ? 0.08 : 0.12) - z,
    below - (tight ? 0.07 : 0.18),
  );
  if (!tight) {
    const i = Math.round((L.wz1 - z) / BAY),
      rz = Math.abs(z - (L.wz1 - i * BAY));
    if (rz < 0.6 && isFull(i)) d = Math.min(d, Math.max(rz - 0.08, chordAt(x) - 0.06 - y));
  }
  return d;
}
const boxD = (x, y, z, b) => {
  const a = Math.max(b[0] - x, x - b[3]),
    c = Math.max(b[1] - y, y - b[4]),
    e = Math.max(b[2] - z, z - b[5]);
  return a > 0 || c > 0 || e > 0 ? Math.hypot(Math.max(a, 0), Math.max(c, 0), Math.max(e, 0)) : Math.max(a, c, e);
};

const FIT = (G.KEEP || []).filter(
  (b) => b[5] < L.wz1 + 0.1 && b[4] > 0.5 && !(Math.abs((b[2] + b[5]) / 2 - ARCH.z) < 0.1 && b[5] - b[2] < 0.6),
);
export function wingIron(x, y, z) {
  let d = 9;
  const dz = Math.abs(z - ARCH.z);
  if (dz < 2) {
    d = Math.min(d, Math.hypot(x - ARCH.pw, z - ARCH.z) - 0.12);
    if (x > ARCH.pw - 0.1) d = Math.min(d, Math.max(dz - 0.14, archAt(x) - 0.08 - y));
  }
  for (let i = 0; i < FIT.length; i++) d = Math.min(d, boxD(x, y, z, FIT[i]));
  return Math.min(d, Math.max(Math.hypot(x - HANG[0], z - HANG[2]) - 0.25, HANG[1] - 0.6 - y));
}

export const wingFit = (x, y, z) => {
  let d = 9;
  for (let i = 0; i < FIT.length; i++) {
    const b = FIT[i];
    if (b[1] < 1) d = Math.min(d, boxD(x, y, z, b));
  }
  return d;
};

const range = (v, a, b) => (Array.isArray(v) ? v : v != null ? [v, v] : [a, b]);
export const rafterZ = (s) => {
  if (s.i != null) return WING.rafters[clamp(s.i, 0, WING.rafters.length - 1)];
  const z = typeof s.z === 'number' ? s.z : s.at ? s.at[s.at.length - 1] : WING.rafters[0];
  return WING.rafters[nearest(WING.rafters, z)];
};
const uAtX = (x) => {
  let b = 0;
  for (let i = 1; i < CH.length; i++) if (Math.abs(CH[i][0] - x) < Math.abs(CH[b][0] - x)) b = i;
  return CHS[b] / CHL;
};
function along(P, S, u) {
  const s = clamp(u) * S[S.length - 1];
  let i = 1;
  while (i < S.length - 1 && S[i] < s) i++;
  const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
  const tx = P[i][0] - P[i - 1][0],
    ty = P[i][1] - P[i - 1][1],
    l = Math.hypot(tx, ty) || 1;
  return [mix(P[i - 1][0], P[i][0], t), mix(P[i - 1][1], P[i][1], t), tx / l, ty / l];
}
const cum = (P) => {
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return S;
};
const AS = cum(AP),
  AUS = cum(APU);

export function wingSupport(s, on) {
  const zr = (def0, def1) => {
    let [a, b] = Array.isArray(s.z)
      ? s.z
      : s.bay != null
        ? [RIBS[clamp(s.bay, 0, NB - 1)], RIBS[clamp(s.bay, 0, NB - 1) + 1]]
        : [def0, def1];
    a = clamp(a, L.wz0 + 0.25, L.wz1 - 0.2);
    b = clamp(b, L.wz0 + 0.25, L.wz1 - 0.2);
    return [a, b];
  };
  if (on === 'rafter' || on === 'roof' || on === 'rib' || on === 'wing') {
    const z = rafterZ(s);
    let u0, u1;
    if (s.u) [u0, u1] = s.u;
    else if (s.x) {
      u0 = uAtX(s.x[0]);
      u1 = uAtX(s.x[1]);
    } else {
      u0 = uAtX(L.wx0 + 0.45);
      u1 = uAtX(L.wx1 - 1.0);
    }
    const fn = (u, zz = z) => {
      const [x, y, tx, ty] = along(CH, CHS, mix(u0, u1, u));
      return [
        [x + ty * 0.03, y - tx * 0.03, zz],
        [ty, -tx, 0],
      ];
    };
    const k = WING.rafters.indexOf(z),
      nb = [WING.rafters[k - 1], WING.rafters[k + 1]].filter((q) => q != null && Math.abs(q - z) < BAY * 1.1);
    return {
      fn: (u) => fn(u),
      len: Math.abs(u1 - u0) * CHL,
      kind: 'rib',
      band: 0.45,
      z,
      next: nb.length ? (u, j) => [fn(u)[0], fn(u, nb[j % nb.length])[0]] : null,
    };
  }
  if (on === 'purlin') {
    const i =
        s.i != null
          ? clamp(s.i, 0, PS.length - 1)
          : nearest(WING.purlins, typeof s.x === 'number' ? s.x : WING.purlins[0]),
      x = WING.purlins[i],
      n = roofN(x),
      [a, b] = zr(L.wz1 - 0.3, GATE + 0.3);
    return { fn: (u) => [under(x, mix(a, b, u), 0.17), n], len: Math.abs(b - a), kind: 'rib', band: 0.45 };
  }
  if (on === 'ceiling') {
    const d = s.off ?? 0.22;
    if (Array.isArray(s.x) && typeof s.z === 'number') {
      const [a, b] = s.x;
      return {
        fn: (u) => {
          const x = mix(a, b, u);
          return [under(x, s.z, d), roofN(x)];
        },
        len: Math.abs(b - a) * 1.1,
        kind: 'rib',
        band: 0.5,
      };
    }
    const x = typeof s.x === 'number' ? s.x : WING.cx - 1,
      sag = s.sag ?? 0;
    let [a, b] = zr(L.wz1 - 0.3, GATE + 0.3);
    if (s.snap) {
      a = RIBS[nearest(RIBS, a)];
      b = RIBS[nearest(RIBS, b)];
    }
    return {
      fn: (u) => {
        const z = mix(a, b, u),
          f = ((L.wz1 - z) / BAY) % 1,
          p = under(x, z, d);
        p[1] -= sag * 4 * f * (1 - f);
        return [p, roofN(x)];
      },
      len: Math.abs(b - a),
      kind: 'rib',
      band: 0.5,
    };
  }
  if (on === 'eave') {
    const [a, b] = zr(L.wz1 - 0.3, GATE + 0.3),
      y = typeof s.y === 'number' ? s.y : L.wEave - 0.12;
    return {
      fn: (u) => [
        [L.wx1 - 0.14, y, mix(a, b, u)],
        [-1, -0.3, 0],
      ],
      len: Math.abs(b - a),
      kind: 'path',
      band: 0.25,
    };
  }
  if (on === 'plate' || on === 'cornice') {
    const [a, b] = zr(L.wz1 - 0.3, GATE + 0.3),
      y = typeof s.y === 'number' ? s.y : L.wTop - 0.55;
    return {
      fn: (u) => {
        const z = mix(a, b, u);
        return [
          [wallX(y, z) + 0.06, y, z],
          [1, -0.2, 0],
        ];
      },
      len: Math.abs(b - a),
      kind: 'path',
      band: 0.35,
    };
  }
  if (on === 'wall') {
    if (typeof s.z === 'number') {
      const [y0, y1] = range(s.y, 0.6, L.wTop - 0.4),
        z = s.z;
      return {
        fn: (u) => {
          const y = mix(y0, y1, u);
          return [
            [wallX(y, z) + 0.05, y, z],
            [1, 0, 0],
          ];
        },
        len: Math.abs(y1 - y0),
        kind: 'wall',
        band: 0.5,
        face: (u, dz, o = 0) => {
          const y = mix(y0, y1, u);
          return [wallX(y, z + dz) + 0.04 + o, y, z + dz];
        },
        lo: -1.2,
        hi: 1.2,
      };
    }
    const [a, b] = zr(L.wz1 - 0.3, GATE + 0.3),
      y = Array.isArray(s.y) ? (s.y[0] + s.y[1]) / 2 : (s.y ?? 3.6),
      hw = Array.isArray(s.y) ? Math.abs(s.y[1] - s.y[0]) / 2 : 0.8;
    return {
      fn: (u) => {
        const z = mix(a, b, u);
        return [
          [wallX(y, z) + 0.05, y, z],
          [1, 0, 0],
        ];
      },
      len: Math.abs(b - a),
      kind: 'wall',
      band: Math.min(0.8, hw),
      face: (u, dy, o = 0) => {
        const z = mix(a, b, u),
          yy = Math.min(L.wTop - 0.3, y + dy);
        return [wallX(yy, z) + 0.04 + o, yy, z];
      },
      lo: -hw,
      hi: Math.min(hw, L.wTop - 0.3 - y),
    };
  }
  if (on === 'arch' || on === 'gate' || on === 'threshold') {
    const [u0, u1] = s.u || [0, 0.6],
      sg = s.side === 'north' || s.side === 'back' ? -1 : 1,
      hangU = s.hanging;
    return {
      fn: (u) => {
        const [x, y] = along(hangU ? APU : AP, hangU ? AUS : AS, mix(u0, u1, u));
        return hangU
          ? [
              [x, y, ARCH.z + sg * 0.13],
              [0, -0.5, sg],
            ]
          : [
              [x, y + 0.1, ARCH.z + sg * 0.16],
              [0, 0.1, sg],
            ];
      },
      len: Math.abs(u1 - u0) * AS[AS.length - 1],
      kind: 'path',
      band: 0.35,
    };
  }
  if (on === 'hanger')
    return {
      fn: (u) => [
        [HANG[0] + mix(-0.18, 0.18, u), HANG[1], HANG[2]],
        [0, -1, 0.01],
      ],
      len: 0.36,
      kind: 'under',
      band: 0.15,
    };
  return null;
}
export function wingPost(s) {
  const P = WING.posts;
  if (s.i != null) return P[clamp(s.i, 0, P.length - 1)];
  const q = s.at || (typeof s.z === 'number' ? [L.wx1, s.z] : null);
  if (!q) return P[0];
  return P.reduce((b, p) =>
    Math.hypot(p.x - q[0], p.z - q[q.length - 1]) < Math.hypot(b.x - q[0], b.z - q[q.length - 1]) ? p : b,
  );
}
