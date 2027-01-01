import * as LY from '../../../layout.js';
import { W, TANK, TAP, STAGE, BENCH, DOOR, pathX, workSD } from '../../../gen/arch-wing-plan.js';
import { RUNS } from '../../../lighting/clouds.js';
import { PLACEMENTS } from '../../../gen/props-layout.js';

const { clamp, mix, ss, hash, fbm } = LY;
export { clamp, mix, ss, hash, fbm };

export const U = 0.115,
  CS = Math.SQRT1_2,
  GAP = 0.04 * U;
export const OZ = (W.z0 + W.zt) / 2,
  OX = pathX(OZ);
export const FL = { x0: W.x0, x1: W.x1 - 0.1, z0: W.z0, z1: W.zt - 0.174 };
export const toW = (i, j) => [OX + (i - j) * U * CS, OZ + (i + j) * U * CS];
export const toG = (x, z) => {
  const a = x - OX,
    b = z - OZ;
  return [((a + b) * CS) / U, ((b - a) * CS) / U];
};
export function cellAt(x, z) {
  const [gi, gj] = toG(x, z),
    i = Math.floor(gi),
    j = Math.floor(gj),
    m = (((i - j) % 4) + 4) % 4;
  return m === 0 ? [i, j, 0] : m === 1 ? [i - 1, j, 0] : m === 2 ? [i, j - 1, 1] : [i, j, 1];
}

export const local = (P, a, b) => (P.dir ? toW(P.i + b / U, P.j + a / U) : toW(P.i + a / U, P.j + b / U));

export const AT = { n: 1024, mw: 384, mh: 512, ax: 8, bx: 408, my: 8, tx: 8, ty: 540, ts: 128, dx: 300, dy: 548 };
AT.sx = FL.x1 - FL.x0;
AT.sz = FL.z1 - FL.z0;

const inRoom = (x, z) => x > W.x0 - 0.1 && x < W.x1 + 0.1 && z > W.z0 - 0.1 && z < W.zt;
const nz = (x, z, f, s, o = 3) => (fbm(x * f, z * f, s, o) - 0.5) * 2.6;

export const STANDS = [];
for (const p of PLACEMENTS || []) {
  const at = p.at;
  if (!at) continue;
  const x = at[0],
    y = at.length > 2 ? at[1] : 0,
    z = at[at.length - 1];
  if (!inRoom(x, z) || y > 0.05) continue;
  if (p.prop === 'pail') STANDS.push({ x, z, r: 0.12, kind: 'pail' });
  else if (p.prop === 'urn') STANDS.push({ x, z, r: (p.R || 0.28) * 0.8, kind: 'pot' });
  else if (p.prop === 'cluster')
    for (const it of p.items || []) STANDS.push({ x: x + it[0], z: z + it[1], r: it[3] * 0.8, kind: 'pot' });
  else if (p.prop === 'pot') STANDS.push({ x, z, r: (p.R || 0.15) * 0.8, kind: 'pot' });
}
export const DRIPS = (LY.LEAKS || [])
  .filter((l) => inRoom(l.x, l.z) && (l.kind === 'drip' || l.kind === 'rose') && l.x > TANK.x1)
  .map((l) => ({ x: l.x, z: l.z, k: l.strength ?? 0.6 }));
const leak = (RUNS || []).find((r) => r.x > W.x0 && r.x < W.x1 && r.z < W.zt + 1 && r.z > W.z0) || {
  x: pathX(W.zt - 1),
  z: W.zt - 1,
};
export const LEAK = { x: leak.x, z: Math.min(leak.z, FL.z1 - 0.6) };

const zA = FL.z1,
  zB = FL.z0 + 0.3;
export function walkX(z) {
  const t = clamp((zA - z) / (zA - zB), 0, 1);
  const lean = 0.28 * Math.exp(-(((z - (TANK.cz + 0.6)) / 1.7) ** 2));
  return mix(pathX(z), DOOR.cx, ss(0.1, 0.9, t)) - lean + 0.06 * Math.sin(z * 1.3);
}
const segD = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax,
    dz = bz - az,
    t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const BZ = (BENCH.z0 + BENCH.z1) / 2,
  SZ = (STAGE.z0 + STAGE.z1) / 2;

export const TRACKS = [
  [walkX(TANK.cz + 1.6), TANK.cz + 1.6, TANK.x1 + 0.55, TAP[2] + 0.1, 0.6],
  [TANK.x1 + 0.6, TAP[2], BENCH.x1 + 0.4, BZ, 0.6],
  [walkX(BZ + 0.9), BZ + 0.9, BENCH.x1 + 0.45, BZ, 0.55],
  [walkX(SZ + 1.3), SZ + 1.3, STAGE.x0 - 0.4, SZ + 0.2, 0.5],
  [walkX(SZ - 0.6), SZ - 0.6, STAGE.x0 - 0.4, SZ - 2.0, 0.4],
];
export function wearAt(x, z) {
  const d = x - walkX(z) + nz(x, z, 0.8, 71) * 0.12,
    w = 0.42 + 0.1 * nz(0, z, 0.7, 72);
  let v = Math.exp(-((d / w) ** 2));
  v = Math.max(v, 0.9 * Math.exp(-(((x - DOOR.cx) / 0.8) ** 2 + ((z - zB - 0.3) / 0.5) ** 2)));
  for (const [ax, az, bx, bz, k] of TRACKS) v = Math.max(v, k * Math.exp(-((segD(x, z, ax, az, bx, bz) / 0.3) ** 2)));
  v = Math.max(v, 0.7 * Math.exp(-(((x - TANK.x1 - 0.55) / 0.35) ** 2 + ((z - TAP[2]) / 0.6) ** 2)));
  v = Math.max(v, 0.6 * Math.exp(-(((x - BENCH.x1 - 0.4) / 0.3) ** 2 + ((z - BZ) / 0.6) ** 2)));
  return clamp(v, 0, 1);
}
export const dTank = (x, z) => Math.hypot(Math.max(0, x - TANK.x1), Math.max(TANK.z0 - z, 0, z - TANK.z1));
export const edgeAt = (x, z) =>
  Math.min(
    x - FL.x0,
    FL.x1 - x,
    z - FL.z0 - (Math.abs(x - DOOR.cx) < DOOR.hw ? 0.3 : 0),
    -workSD(x, z),
    dTank(x, z) + 0.1,
  );
export const standAt = (x, z) => {
  let k = 0;
  for (const s of STANDS) k = Math.max(k, ss(s.r + 0.3, s.r + 0.05, Math.hypot(x - s.x, z - s.z)));
  return k;
};

const L1 = LEAK.z - 0.55;
const SOAKED = [
  [LEAK.x, LEAK.z - 0.9, 1.3, 0.8],
  [TANK.x1 + 0.45, TANK.cz, 0.9, 1.8],
  [DOOR.cx, zB + 0.6, 1.2, 0.8],
  [walkX(TANK.cz - 0.5), TANK.cz - 0.5, 1.1, 1.0],
  ...DRIPS.filter((d) => d.x < STAGE.x0).map((d) => [d.x, d.z, 0.6, d.k]),
];
const BS = 160;
export function bedAt(x, z) {
  const wx = x + nz(x, z, 1.2, 81 + BS, 2) * 0.4,
    wz = z + nz(x, z, 1.2, 85 + BS, 2) * 0.4;
  return nz(wx * 0.75, wz * 1.35, 1.6, 501 + BS, 2) * 1.4 + nz(wx, wz, 3.8, 511 + BS, 2) * 0.55;
}
export function settleAt(x, z) {
  let soak = 0;
  for (const [cx, cz, r, k] of SOAKED) soak = Math.max(soak, k * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r)));
  const w = wearAt(x, z),
    loose = clamp(0.4 + 0.6 * Math.max(soak, w), 0, 1);
  let h = -1.5 * w - 3.5 * soak - 10 * Math.tanh(1.5 * bedAt(x, z)) * loose;
  const hold = Math.max(
    standAt(x, z) * 0.5,
    1 - ss(-0.05, 0.35, Math.min(x - FL.x0, FL.x1 - x, -workSD(x, z), zA - z + 0.15)),
  );
  return clamp(mix(h, h * 0.25, hold), -18, 8);
}

export const KIND = { plain: 0, fresh: 1, crack: 2, spall: 3, chip: 4, proud: 5, sunk: 6, old: 7 };

export const SPOTS = [
  [walkX(L1) + 0.45, L1 - 1.25, 0.4, KIND.fresh, 0.95],
  [walkX(TANK.cz - 1.5) - 0.7, TANK.cz - 1.5, 0.36, KIND.fresh, 0.85],
  [walkX(TANK.cz) + 0.8, TANK.cz + 0.1, 0.35, KIND.old, 0.4],
  [walkX(L1 - 0.2) + 0.95, L1 + 0.1, 0.45, KIND.crack, 0.3],
  [TANK.x1 + 1.35, TANK.cz - 0.6, 0.45, KIND.crack, 0.25],
  [walkX(L1 - 1.0) - 0.85, L1 - 0.9, 0.5, KIND.spall, 0.25],
  [STAGE.x0 - 1.0, SZ - 0.3, 0.5, KIND.spall, 0.22],
  [walkX(zB + 1.5) + 0.8, zB + 1.6, 0.4, KIND.crack, 0.25],
  [walkX(L1) + 0.2, L1 + 0.2, 0.4, KIND.proud, 0.25],
  [walkX(TANK.cz + 0.4) + 0.7, TANK.cz + 0.5, 0.45, KIND.proud, 0.25],
  [BENCH.x1 + 0.8, BZ - 0.2, 0.4, KIND.spall, 0.25],
];

export const Q = { h: [-24, 12], t: [-0.07, 0.07], c: [-4, 4], d: [-16, 10], o: [-6, 6] };
export const enc = (v, [a, b]) => Math.round(clamp((v - a) / (b - a), 0, 1) * 255);
export const dec = (q, [a, b]) => a + ((b - a) * q) / 255;
const qz = (v, r) => dec(enc(v, r), r);

let TABLE = null;
export function pavers() {
  if (TABLE) return TABLE;
  TABLE = new Map();
  const R = AT.ts / 2;
  for (let i = -R; i < R; i++)
    for (let j = -R; j < R; j++) {
      const m = (((i - j) % 4) + 4) % 4;
      if (m !== 0 && m !== 3) continue;
      const dir = m === 3 ? 1 : 0,
        P = { i, j, dir };
      const [x, z] = local(P, U, U / 2);
      if (x < FL.x0 - 0.3 || x > FL.x1 + 0.3 || z < FL.z0 - 0.3 || z > FL.z1 + 0.3) continue;
      const r = (k) => hash(i + 500, j + 500, 900 + k);
      const wear = wearAt(x, z),
        hold = standAt(x, z),
        edge = edgeAt(x, z);
      let kind = KIND.plain;
      if (hold < 0.2 && edge > 0.2) {
        for (const [sx, sz, sr, k, sh] of SPOTS) {
          const d = Math.hypot(x - sx, (z - sz) * 0.8) / sr + (r(1) - 0.5) * (k === KIND.fresh ? 0.4 : 0.5);
          if (d < 1 && r(2) < sh) {
            kind = k;
            break;
          }
        }
        if (!kind) {
          const q = r(3),
            risk = 0.5 + wear;
          if (q < 0.006 * risk) kind = KIND.crack;
          else if (q > 0.01 && q < 0.016) kind = KIND.spall;
          else if (q > 0.02 && q < 0.03) kind = KIND.proud;
          else if (q > 0.03 && q < 0.04) kind = KIND.sunk;
          else if (q > 0.05 && q < 0.05 + 0.14 * risk) kind = KIND.chip;
          else if (q > 0.94) kind = KIND.old;
        }
      }
      const e = 0.12,
        h0 = settleAt(x, z);
      const [ax, az] = local(P, U + e, U / 2),
        [bx, bz] = local(P, U, U / 2 + e);
      let ta = clamp((settleAt(ax, az) - h0) / (e * 1000), -0.03, 0.03),
        tb = clamp((settleAt(bx, bz) - h0) / (e * 1000), -0.03, 0.03);
      const ex = (k) => Math.min(2.5, -Math.log(1 - r(k) * 0.97)) * (r(k + 1) < 0.5 ? -1 : 1);
      const own = (r(4) - 0.5) * 2.6;
      let h = h0 + own,
        crown = 0.6 + (r(5) - 0.5) * 1.6 - 1.6 * wear;
      ta += ex(6) * 0.011;
      tb += ex(8) * 0.014;
      if (kind === KIND.proud) {
        h += 3 + 2 * r(10);
        ta += (r(11) < 0.5 ? -1 : 1) * (0.015 + 0.012 * r(12));
        tb += (r(13) - 0.5) * 0.03;
      }
      if (kind === KIND.sunk) {
        h -= 4 + 2 * r(10);
        ta += (r(11) - 0.5) * 0.04;
      }
      if (kind === KIND.fresh) {
        h += 1.5;
        crown = 0.8;
        ta *= 0.5;
        tb *= 0.5;
      }
      if (kind === KIND.crack) ta += (r(11) - 0.5) * 0.03;
      h = mix(h, h0, hold);
      ta *= 1 - hold;
      tb *= 1 - hold;
      const por =
        kind === KIND.fresh
          ? 0.25
          : kind === KIND.old
            ? 0.85
            : kind === KIND.spall
              ? 0.8
              : clamp(0.25 + 0.6 * r(14) - 0.15 * wear, 0, 1);
      Object.assign(P, {
        x,
        z,
        wear,
        kind,
        own: qz(clamp(h - h0, -6, 6), Q.o),
        seed: r(16),
        h: qz(h, Q.h),
        ta: qz(ta, Q.t),
        tb: qz(tb, Q.t),
        crown: qz(crown, Q.c),
        por: qz(por, [0, 1]),
      });
      P.seed = qz(P.seed, [0, 1]);
      TABLE.set(key(i, j), P);
    }
  return TABLE;
}
export const key = (i, j) => (i + 128) * 256 + (j + 128);

export function faceAt(P, a, b) {
  const u = (a - U) / U,
    v = (b - U / 2) / (U / 2);
  return P.h + (P.ta * (a - U) + P.tb * (b - U / 2)) * 1000 + P.crown * (1 - 0.5 * (u * u + v * v));
}

export const SPILLS = [];
{
  const L = STAGE.z1 - STAGE.z0;
  for (const [t, r, o] of [
    [0.86, 0.42, 0.55],
    [0.78, 0.3, 0.2],
    [0.6, 0.45, 0.55],
    [0.47, 0.3, 0.25],
    [0.2, 0.38, 0.4],
    [0.06, 0.3, 0.25],
    [0.7, 0.4, -0.35],
    [0.35, 0.4, -0.4],
  ])
    SPILLS.push([STAGE.x0 - o, STAGE.z0 + L * t, r, -1, 0.35]);
  SPILLS.push(
    [STAGE.x0 - 0.95, STAGE.z0 + L * 0.84, 0.24, -0.7, 0.7, 0.7],
    [STAGE.x0 - 1.0, STAGE.z0 + L * 0.64, 0.22, -0.9, 0.5, 0.65],
  );
  SPILLS.push(
    [BENCH.x1 + 0.3, BZ + 0.15, 0.5, 1, 0.3],
    [BENCH.x1 + 0.15, BZ - 0.55, 0.32, 1, -0.2],
    [BENCH.x1 - 0.3, BZ, 0.5, 1, 0],
    [BENCH.x1 + 0.75, BZ + 0.6, 0.25, 1, 0.6],
  );
}

export const RINGS = [];
{
  const L = STAGE.z1 - STAGE.z0;
  for (const [t, o, r, f] of [
    [0.9, 1.2, 0.18, 0],
    [0.74, 1.25, 0.17, 0],
    [0.7, 0.85, 0.16, 1],
    [0.5, 1.2, 0.18, 0],
    [0.42, 0.85, 0.17, 1],
    [0.14, 0.85, 0.18, 0],
  ])
    RINGS.push([STAGE.x0 - o, STAGE.z0 + L * t, r, f]);
  RINGS.push(
    [TANK.x1 + 0.7, TANK.z0 - 0.75, 0.19, 0],
    [BENCH.x1 + 0.85, BZ - 0.45, 0.15, 1],
    [BENCH.x1 + 1.05, BZ + 0.2, 0.12, 0],
    [DOOR.cx + 1.25, zB + 1.25, 0.17, 0],
    [DOOR.cx - 1.3, zB + 1.3, 0.15, 1],
  );
}

const fr = (v) => v - Math.floor(v);
export const BASE = -0.003;
export function crackD(P, a, b) {
  const s = P.seed,
    c = U * (0.65 + 0.7 * fr(s * 7.31)),
    sl = (fr(s * 3.17) - 0.5) * 1.1;
  return a - (c + sl * (b - U / 2) + 0.006 * Math.sin(b * 70 + s * 40));
}
export function cutAt(P, a, b) {
  const s = P.seed;
  if (P.kind === KIND.chip || P.kind === KIND.spall || P.kind === KIND.crack) {
    const q = Math.floor(fr(s * 5.13) * 4),
      ca = q & 1 ? 2 * U : 0,
      cb = q & 2 ? U : 0;
    const ra = 0.035 + 0.04 * fr(s * 11.7),
      rb = 0.025 + 0.025 * fr(s * 13.1);
    const d = Math.abs(a - ca) / ra + Math.abs(b - cb) / rb;
    let cut = P.kind === KIND.spall ? 0 : ss(1.1, 0.85, d);
    if (P.kind === KIND.chip && fr(s * 17.3) > 0.4) {
      const m = U * (0.4 + 1.2 * fr(s * 19.1)),
        eb = fr(s * 23.9) < 0.5 ? b : U - b;
      cut = Math.max(cut, ss(1.1, 0.8, Math.hypot((a - m) / 0.04, eb / 0.03)));
    }
    if (P.kind === KIND.spall) {
      const m = U * (0.3 + 1.4 * fr(s * 7.7)),
        n = fr(s * 9.3) < 0.5 ? 0.012 : U - 0.012;
      cut = ss(
        1.05,
        0.8,
        Math.hypot((a - m) / (0.05 + 0.035 * fr(s * 3.3)), (b - n) / 0.055) +
          0.22 * Math.sin(a * 80 + s * 30) * Math.sin(b * 95 + s * 11) +
          0.1 * Math.sin(a * 210 + b * 170),
      );
    }
    return cut;
  }
  return 0;
}
