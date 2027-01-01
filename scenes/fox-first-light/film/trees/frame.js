import { rng, vnoise, clamp, sat, lerp, sstep, TAU, D2R } from './util.js';
import { readZones, routeDist } from './place.js';

export const FRAME = {
  on: 1,
  k: 1,
  open: 0.62,
  maxOpen: 11,
  shift: 0,
  from: 9,
  to: 190,
  far: 900,
  cross: 0,
  floor: -0.6,
};

const GROUPS = [
  [-1, 15, 0.22, 3, 'rwForkA', -1],
  [-1, 27, 0.1, 3, 'rwLeanB', 1],
  [-1, 40, 0.2, 4, 'rwFanC', -1],
  [-1, 55, 0.04, 4, 'rwOldB', 1],
  [-1, 75, 0.14, 5, 'rwForkB', 1],
  [-1, 100, 0.02, 6, 'rwFanA', 1],
  [-1, 135, 0.08, 6, 'rwOldA', -1],
  [1, 19, 0.26, 3, 'rwLeanA', 1],
  [1, 31, 0.12, 3, 'rwForkC', 1],
  [1, 45, 0.0, 4, 'rwFanA', 1],
  [1, 62, 0.18, 5, 'rwOldA', -1],
  [1, 84, 0.0, 6, 'rwForkA', 1],
  [1, 112, 0.12, 6, 'rwForkA', 1],
  [1, 150, 0.0, 7, 'rwOldB', 1],
];
const MIX = [
  'rwPoleA',
  'rwLeanB',
  'rwForkC',
  'rwPoleB',
  'rwFanB',
  'rwLeanC',
  'mature2',
  'rwForkB',
  'pole2',
  'rwLeanA',
  'downy',
  'rwPoleA',
  'rwFanC',
  'mature6',
  'rwForkA',
  'pole1',
];
const YOUNG = ['rwWhipA', 'rwWhipB', 'rwBow', 'sapling2', 'rwWhipA', 'pole3'];
const ODD = ['rwSnap', 'broken1', 'snag1', 'broken2'];
const BIG = ['rwForkA', 'rwLeanA', 'rwFanC', 'rwOldB', 'rwForkB', 'veteran2', 'rwFanA', 'mature4'];

export const MID_BIRCH = ['rwForkC', 'rwFanB', 'mature3', 'rwPoleA', 'clump2', 'rwForkA', 'downy', 'pole2'];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bear = (c, x, z) => Math.atan2(x - c[0], -(z - c[2]));

export function frameView(F, o = {}) {
  const O = { ...FRAME, ...o };
  const shots = F.shots || [];
  const S = shots.find((s) => s.leap) || shots.find((s) => /hunt|leap|pounce/i.test(s.id)) || shots.find((s) => s.hunt);
  if (!S) return null;
  const LP = F.leap,
    tm = (S.t0 + S.t1) / 2;
  const ta = LP && LP.apex > S.t0 && LP.apex < S.t1 ? LP.apex : tm;
  const cam = S.at(ta),
    c = cam.position;
  const A = LP?.coil || LP?.from || F.foxAt?.(ta) || cam.target,
    B = LP?.land || LP?.to || A;
  const M = [(A[0] + B[0]) / 2, 0, (A[2] + B[2]) / 2];
  const D = Math.max(4, Math.hypot(M[0] - c[0], M[2] - c[2]));
  const half = Math.atan((Math.tan((cam.fovY * D2R) / 2) * 16) / 9);
  const look = bear(c, cam.target[0], cam.target[2]);
  let ax = bear(c, M[0], M[2]);
  if (Math.abs(wrap(ax - look)) > half) ax = look;
  ax += O.shift * half;
  const span = Math.max(Math.abs(wrap(bear(c, A[0], A[2]) - ax)), Math.abs(wrap(bear(c, B[0], B[2]) - ax)));
  const W = Math.min(
    Math.max(O.open * half, Math.min(span * 0.85, half * 0.7)),
    Math.max(O.maxOpen * D2R, Math.min(span * 0.8, 14 * D2R)),
  );
  let lo = -half,
    hi = half;
  for (let i = 0; i <= 12; i++) {
    const q = S.at(S.t0 + (S.t1 - S.t0) * (0.01 + (0.98 * i) / 12)),
      a = wrap(bear(q.position, q.target[0], q.target[2]) - ax),
      h = Math.atan((Math.tan((q.fovY * D2R) / 2) * 16) / 9);
    lo = Math.min(lo, a - h);
    hi = Math.max(hi, a + h);
  }
  return { O, S, c, D, ax, W, half, lo, hi, g: F.height(M[0], M[2]), M, top: LP?.top || 1.2 };
}

export function frameWood(placed, lib, L, F, o = {}, all = lib) {
  const V = frameView(F, o);
  if (!V || !V.O.on || V.O.k <= 0) return placed;
  const { O, c, D, ax, W, g } = V,
    H = L.height,
    R = rng(o.seed || 4127);
  const id = {};
  lib.forEach((a, i) => (id[a.name] = i));
  const model = (n) => id[n] ?? id.mature2 ?? 0;
  const at = (a, d) => [c[0] + Math.sin(ax + a) * d, c[2] - Math.cos(ax + a) * d];
  const pol = (x, z) => [wrap(bear(c, x, z) - ax), Math.hypot(x - c[0], z - c[2])];
  const edge = (side, d) =>
    W *
    (1 +
      0.12 * (vnoise(d / 23, side * 7.1, 3) - 0.5) * 2 +
      0.3 * (1 - sstep(D + 8, D + 35, d)) -
      0.2 * sstep(D + 50, D + 150, d));
  const inside = (a, d, pad = 0) => Math.abs(a) < edge(a < 0 ? -1 : 1, d) + pad / Math.max(d, 5);
  const floorE = Math.tan(O.floor * D2R);
  const blocks = (t, a, d) => {
    const A = all[t.a] || lib[t.a];
    if (!A) return false;
    const h = A.h * t.s;
    if (d < D + 1 || d > O.far) return false;
    const pad = A.stand
      ? A.cr * t.s * 0.6
      : A.kind !== 'birch'
        ? A.cr * t.s * 0.7
        : A.clo * t.s < 3
          ? A.cr * t.s * 0.4
          : 0.4;
    if (!inside(a, d, pad)) return false;
    if (d > O.to && (t.y + h - c[1]) / d < floorE) return false;
    return true;
  };
  const reachA = Math.min(0.9, Math.max(W * 2.6, Math.max(-V.lo, V.hi) + 0.08));
  const reachM = (d) => Math.min(d * W + 45, Math.max(d * Math.tan(reachA), d * W + 14));
  let ZN;
  try {
    ZN = readZones(L, L.place?.views || []);
  } catch {
    ZN = { open: null, vistas: [] };
  }
  const wide = (F.shots || []).filter((s) => s !== V.S && s.id !== V.S.id && (s.establish || /exit/.test(s.id)));
  const massif = L.massif || L.meta?.massif;
  const guards =
    massif && Number.isFinite(massif.x)
      ? wide.map((s) => {
          const p = s.cam.position;
          return { p, a: bear(p, massif.x, massif.z) };
        })
      : [];
  const toPeak = guards.length ? Math.abs(wrap(ax - bear(c, massif.x, massif.z))) : 9;
  const gw = toPeak > 22 * D2R ? Math.min(20 * D2R, toPeak - W * 1.5) : 6 * D2R;
  const onPeak = (x, z, y, h, cr) =>
    guards.some((G) => {
      const d = Math.hypot(x - G.p[0], z - G.p[2]);
      if (d < 8) return false;
      return Math.abs(wrap(bear(G.p, x, z) - G.a)) < gw + (cr * 0.5) / d && (y + h - G.p[1]) / d > 0.04;
    });
  const solid = [];
  for (const q of L.heroes || []) {
    if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.z) || q.inHeight || q.size > 80 || q.owner === 'trees')
      continue;
    if (/log|fallen|trunk/.test(q.kind || '')) {
      const s = (q.size || 4) * 0.5,
        r = q.rot || 0;
      for (let k = -1; k <= 1; k += 0.5) solid.push([q.x + Math.cos(r) * s * k, q.z + Math.sin(r) * s * k, 0.7]);
    } else solid.push([q.x, q.z, Math.max(1.0, q.clear || 0) + 0.4]);
  }
  for (const t of F.trees || []) solid.push([t.x, t.z, 1.3]);
  for (const t of F.occluders || []) solid.push([t.x, t.z, (t.r || 0.5) + 0.6]);
  const route = L.place?.route;
  const kept = [];
  let nNear = 0,
    cut = 0;
  const inZone = (a, d) => d > D + 2 && d < O.to && Math.abs(a) < 1.4 && Math.abs(Math.tan(a) * d) < reachM(d);
  placed.trees.forEach((t, i) => {
    const [a, d] = pol(t.x, t.z),
      A = lib[t.a];
    let drop = blocks(t, a, d);
    if (!drop && O.keepRight && a < 0 && d > D + 2 && d < (O.leftFrom ?? 50) - 10 && Math.abs(a) < 1.2 && !t.caster)
      drop = true;
    if (!drop && !t.caster && inZone(a, d) && !(O.keepRight && a > 0)) {
      if (A.kind !== 'birch') drop = d < 45;
      else drop = d < 110 ? R() < 0.8 * Math.min(1, O.k) : R() < 0.25;
    }
    if (drop) {
      cut++;
      return;
    }
    kept.push(t);
    if (i < placed.nNear) nNear++;
    if (d < O.to + 20) solid.push([t.x, t.z, A.stand ? 3 : 0.8]);
  });
  const add = [];
  const cols = [];
  for (const t of F.trees || []) {
    const [a, d] = pol(t.x, t.z);
    if (d > D && d < 80 && (t.h || 0) > 5) cols.push([a, d, 0.5 / d]);
  }
  const crowded = (a, d, r) =>
    d < 110 && cols.some((q) => Math.abs(q[1] - d) < 30 && Math.abs(q[0] - a) < q[2] + r / d + 0.004);
  const free = (x, z, r) => {
    for (const s of solid) if (Math.abs(s[0] - x) < r + s[2] && Math.hypot(s[0] - x, s[1] - z) < r + s[2]) return false;
    return true;
  };
  const plant = (x, z, name, o2 = {}) => {
    let a = model(name),
      A = lib[a];
    const [an, d] = pol(x, z);
    if (d < D + 4) return null;
    if (!o2.cross && inside(an, d, o2.young ? 0.3 : 0.5)) return null;
    const y = H(x, z);
    let s = o2.s ?? R.r(0.85, 1.12);
    const need = c[1] + ((g - c[1]) * d) / D - y;
    if (need > 8) return null;
    if (need > 3 && !o2.young) {
      if (A.h < 16) {
        a = model(R.pick(['rwForkB', 'mature2', 'mature1', 'rwForkA']));
        A = lib[a];
      }
      s = clamp((need + 11) / A.h, 1, 1.2);
    }
    if (o2.young && need > 2.5) return null;
    const h = A.h * s,
      cr = A.cr * s;
    const e = 1.5,
      sl = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
    if (sl > 0.8 || (L.rock && L.rock(x, z) > 0.6)) return null;
    if (!free(x, z, o2.sp ?? (o2.young ? 0.4 : 0.9))) return null;
    if (!o2.young && !o2.loose && crowded(an, d, A.r * s * (A.stems > 1 ? 2.5 : 1.3))) return null;
    if (route && Math.abs(x - V.M[0]) < 60 && Math.abs(z - V.M[2]) < 60 && routeDist(x, z, route) < 4) return null;
    if (F.blocksView && F.blocksView(x, z, A.r * s + 0.2, h)) return null;
    if (F.blocksSun && !o2.young && F.blocksSun(x, z, A.r * s + 0.3, h * 0.6, 0.6)) return null;
    if (onPeak(x, z, y, h, cr) && !(o2.lead && d < D + 45 && Math.abs(an) < W * 1.5)) return null;
    if (ZN.open && ZN.open(x, z, 0.3, h)) return null;
    for (const Z of ZN.vistas || []) if (Z.at(x, z) > 0.4 && y + h > Z.ceiling(x, z)) return null;
    const side = an < 0 ? -1 : 1,
      right = ax + an;
    const rx = Math.cos(right),
      rz = Math.sin(right);
    const dir = (o2.lean ?? (R() < 0.4 ? 1 : -1)) * -side;
    const rot = Math.atan2(rz * dir, rx * dir) + R.g() * 0.3;
    const sh = (o2.shear ?? R.r(0, 0.07)) * dir;
    const t = {
      x,
      y: y - sl * A.r * s * 1.5 - 0.06 - A.r * s * 0.2,
      z,
      a,
      s,
      rot,
      tx: rx * sh + R.g() * 0.02,
      tz: rz * sh + R.g() * 0.02,
      seed: R(),
      tint: R(),
      girth: o2.girth ?? R.r(0.9, 1.15),
      sp: 0.8,
      hero: 1,
      rw: o2.lead ? 0.01 : 0.05 + 0.95 * R(),
      calm: o2.cross ? 1 : 0,
    };
    if (!o2.young && d < 140) cols.push([an, d, (A.r * s * (A.stems > 1 ? 2.5 : 1.3)) / d]);
    add.push(t);
    solid.push([x, z, o2.sp ?? (o2.young ? 0.4 : 0.9)]);
    return t;
  };
  const K = clamp(O.k, 0, 2.5);
  let mi = 0,
    yi = 0;
  const group = (side, d, off, n, lead, lean, spread = 1) => {
    const base = Math.tan(edge(side, d)) * d;
    const P = (o_, dd) => {
      const dd2 = Math.max(D + 5, dd),
        b = Math.tan(edge(side, dd2)) * dd2;
      return at(side * Math.atan2(Math.max(b + 0.6, o_), dd2), dd2);
    };
    const o0 = base + off;
    let t = null;
    for (let k = 0; k < 8 && !t; k++) {
      const [x, z] = P(o0 + k * 0.7, d + (k % 2) * 1.5);
      t = plant(x, z, lead, {
        lead: spread === 1 ? 1 : 0,
        loose: spread !== 1,
        lean,
        s: R.r(0.95, 1.1),
        girth: R.r(1.0, 1.15),
      });
    }
    const m = Math.round(n * K),
      sp = (2.0 + d * 0.04) * spread;
    for (let k = 1, tries = 0; k < m && tries < m * 5; tries++) {
      const ang = R() * TAU,
        rr = sp * (0.4 + Math.sqrt(R()) * 1.3);
      const [x, z] = P(
        o0 + Math.abs(Math.cos(ang)) * rr * 0.9 + Math.cos(ang) * rr * 0.4,
        d + Math.sin(ang) * rr * 1.6,
      );
      const nm = MIX[mi++ % MIX.length];
      if (plant(x, z, nm, { loose: spread !== 1, s: R.r(0.75, 1.1) * (1 - 0.15 * sat(rr / (sp * 1.7))) })) k++;
    }
    const ny = Math.round((d < 90 ? 2 : 1) * K);
    for (let k = 0, tries = 0; k < ny && tries < 8; tries++) {
      const [x, z] = P(o0 + R.r(-0.8, 2.5), d - R.r(1, 4));
      if (plant(x, z, YOUNG[yi++ % YOUNG.length], { young: 1, s: R.r(0.6, 1.05) })) k++;
    }
  };
  for (const [side, dd, out, n, lead, lean] of GROUPS) {
    if (O.keepRight && side > 0) continue;
    const d = D + dd + (O.from - 9);
    if (d > O.to) continue;
    if (O.keepRight && dd < (O.leftFrom ?? 50)) continue;
    group(side, d, out * W * d, n, lead, lean);
  }
  for (const side of O.keepRight ? [-1] : [-1, 1]) {
    let gi = side > 0 ? 3 : 0;
    for (let d = D + O.from + (O.keepRight ? (O.leftFrom ?? 50) - 5 : 10); d < O.to; d += 9 + d * 0.09) {
      const w = reachM(d) - Math.tan(edge(side, d)) * d;
      for (let off = 6 + d * 0.06 + R() * 3; off < w; off += 8 + d * 0.08 + R() * 4) {
        if (R() > 0.7 * Math.min(1.2, K)) continue;
        group(side, d + R.r(-4, 4), off, 3 + ((R() * 3) | 0), BIG[gi++ % BIG.length], R() < 0.5 ? 1 : -1, 1.1);
      }
    }
    for (let k = 0; k < (O.keepRight ? 0 : 3); k++) {
      const d = D + 20 + k * 28 + R() * 10,
        [x, z] = at(side * Math.atan2(Math.tan(edge(side, d)) * d + R.r(0.8, 4), d), d);
      plant(x, z, ODD[(k + (side > 0 ? 1 : 0)) % ODD.length], { lean: 1 });
    }
  }
  const CROSS = [
    [-1, 60, 0.48, 'rwPoleB'],
    [1, 95, 0.49, 'rwLeanC'],
    [-1, 120, 0.42, 'pole1'],
  ];
  for (let k = 0; k < Math.min(O.cross, CROSS.length); k++) {
    const [side, dd, f, nm] = CROSS[k],
      [x, z] = at(side * W * f, D + dd);
    plant(x, z, nm, { cross: 1, lean: -1, s: 1, girth: 0.9 });
  }
  const MID = O.mid || [];
  const look = ax - O.shift * V.half;
  let midN = 0;
  const CON = ['spruce1', 'fir1', 'spruce2', 'fir2', 'spruce3', 'fir3', 'spruce4'],
    BIR = MID_BIRCH;
  for (const [deg, d0, n, hw, top, con] of MID) {
    for (let k = 0; k < n; k++) {
      const u = R() + R() - 1,
        a = look - ax + (deg + u * hw) * D2R,
        d = d0 + R.r(-0.12, 0.12) * d0;
      const [x, z] = at(a, d),
        y = H(x, z);
      const isC = R() < con,
        nm = isC ? R.pick(CON) : R.pick(BIR);
      if (id[nm] === undefined) continue;
      const ai = id[nm],
        A = lib[ai];
      const e = top * (1 - 0.75 * Math.abs(u)) * R.r(0.7, 1.15);
      const want = c[1] + Math.tan(e * D2R) * d - y;
      if (want < 3) continue;
      const s = clamp(want / A.h, 0.45, isC ? 1.1 : 1.15);
      const rot = R() * TAU,
        sh = isC ? 0 : R.r(0, 0.06);
      add.push({
        x,
        y: y - 0.15,
        z,
        a: ai,
        s,
        rot,
        tx: Math.cos(rot) * sh,
        tz: Math.sin(rot) * sh,
        seed: R(),
        tint: R(),
        girth: R.r(0.9, 1.1),
        sp: 0.8,
        hero: 1,
        rw: 0.05 + 0.9 * R(),
        calm: 0,
        mid: 1,
      });
      midN++;
    }
  }
  const trees = [...add, ...kept];
  return {
    ...placed,
    trees,
    nNear: nNear + add.length,
    frame: {
      mid: midN,
      added: add.length,
      cut,
      axis: +(ax / D2R).toFixed(1),
      open: +(W / D2R).toFixed(1),
      D: +D.toFixed(1),
    },
    frameEye: c,
    frameCut: (t) => {
      const [a, d] = pol(t.x, t.z);
      return blocks(t, a, d);
    },
  };
}
