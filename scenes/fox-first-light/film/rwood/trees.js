import { rng, clamp, lerp, vnoise, TAU } from '../trees/util.js';
import { at, loc, huntB, inLane, laneU, CLUMPS, CONIFERS, LOGS, CORE, GAPS, inGap, RX, RZ } from './plan.js';

const MID = [
  'mature3',
  'pole2',
  'mature5',
  'downy',
  'pole1',
  'clump2',
  'mature1',
  'pole3',
  'mature6',
  'pole2',
  'clump3',
  'mature4',
];
const FAR = [
  'mature3',
  'pole2',
  'rwForkA',
  'mature5',
  'rwLeanB',
  'downy',
  'clump2',
  'rwPoleB',
  'mature1',
  'rwFanC',
  'pole1',
  'lean1',
  'mature4',
  'rwForkB',
];
const YOUNG = ['sapling2', 'sapling1', 'rwWhipB', 'sapling2'];

export const inZone = (x, z) => {
  const [s, d] = loc(x, z);
  if (d < 44.5 || d > 190) return false;
  const u = s / d;
  return u > -0.32 && u < 0.19;
};

export function regroup(placed, lib, L, F, W) {
  const H = L.height,
    R = rng(9157),
    id = {};
  lib.forEach((a, i) => {
    if (!a.valley && !a.stand && id[a.name] === undefined) id[a.name] = i;
  });
  const solid = [];
  for (const q of L.heroes || []) {
    if (!q || q.owner !== 'hero' || !Number.isFinite(q.x)) continue;
    if (/log|fallen/.test(q.kind)) {
      const s = (q.size || 4) * 0.5,
        r = q.rot || 0;
      for (let k = -1; k <= 1; k += 0.5) solid.push([q.x + Math.cos(r) * s * k, q.z + Math.sin(r) * s * k, 0.8]);
    } else solid.push([q.x, q.z, 1.4]);
  }
  const kept = [];
  let nNear = 0,
    cut = 0;
  const core = [];
  placed.trees.forEach((t, i) => {
    if (!t.caster && inZone(t.x, t.z)) {
      const [s, d] = loc(t.x, t.z),
        u = s / d,
        A = lib[t.a];
      if (Math.abs(u) >= CORE || !A || A.stand || A.kind !== 'birch') {
        cut++;
        return;
      }
      if (inGap(u, d) || (A.cls === 'sapling' && d < 90)) {
        cut++;
        return;
      }
      let du = 0;
      for (const g of GAPS)
        if (d > g[2] - 5 && d < g[3] + 5) {
          const o = u - g[0],
            e = Math.abs(o) - g[1];
          if (e > 0 && e < 0.02) du += Math.sign(o) * 0.006 * (1 - e / 0.02);
        }
      const [x, z] = at((u + du) * d, d);
      const band = vnoise(u * 22 + 7, d / 22, 91);
      const q = { ...t, x, z, y: t.y + H(x, z) - H(t.x, t.z), wood: 1, lit: clamp(0.45 + band * 0.9, 0.5, 1) };
      const r = R();
      q.girth = clamp(
        t.girth * (r < 0.25 ? 0.9 : r > 0.75 ? 1.2 : 1.05),
        Math.min(t.girth, 0.7),
        Math.max(t.girth, 2.0),
      );
      if (Math.hypot(t.tx, t.tz) < 0.08 && R() < 0.5) {
        const sh = (R() < 0.5 ? -1 : 1) * R.r(0.03, 0.09);
        q.tx += RX * sh;
        q.tz += RZ * sh;
      }
      core.push(q);
      solid.push([x, z, 0.7]);
      return;
    }
    kept.push(t);
    if (i < placed.nNear) nNear++;
    if (Math.abs(t.x) < 120 && t.z < 0 && t.z > -220) solid.push([t.x, t.z, 1.0]);
  });
  for (const [u, d, yaw] of LOGS) {
    const [x, z] = at(u * d, d),
      a = Math.atan2(RZ, RX) + (yaw * Math.PI) / 180;
    for (let k = -3; k <= 3; k += 1.5) solid.push([x + Math.cos(a) * k, z + Math.sin(a) * k, 0.7]);
  }
  const add = [];
  const free = (x, z, r) => {
    for (const q of solid) if (Math.hypot(q[0] - x, q[1] - z) < r + q[2]) return false;
    return true;
  };
  const plant = (s, d, name, o = {}) => {
    const a = id[name];
    if (a === undefined) return null;
    const A = lib[a],
      con = A.kind !== 'birch';
    const sc = o.h ? clamp(o.h / A.h, con ? 0.2 : 0.35, 1.5) : (o.s ?? 1);
    const cr = A.cr * sc;
    if (!o.free && (Math.abs(s / d) < CORE ? inGap(s / d, d, con ? 0.004 : 0) : inLane(s, d, 0.1))) return null;
    const [x, z] = at(s, d);
    if (huntB(x, z) < -8 + ((con ? cr : 1.5) / Math.max(10, d - 9)) * 57) return null;
    const sp = con ? cr * 0.45 : o.young ? 0.4 : 0.55 + d * 0.004;
    if (!free(x, z, sp)) return null;
    if (F.routeDist && F.routeDist(x, z) < 8) return null;
    if (F.blocksView && F.blocksView(x, z, 0.4, A.h * sc)) return null;
    const e = 1.2,
      g = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
    const girth = o.girth ?? 1,
      sh = o.lean || 0;
    const t = {
      x,
      y: H(x, z) - g * A.r * sc * girth * 1.5 - 0.08 - A.r * sc * 0.3 - (con ? 0.12 : 0),
      z,
      a,
      s: sc,
      rot: o.rot ?? R() * TAU,
      tx: RX * sh + R.g() * (con ? 0.01 : 0.025),
      tz: RZ * sh + R.g() * (con ? 0.01 : 0.025),
      seed: R(),
      tint: o.tint ?? R(),
      girth,
      sp: 0.8,
      hero: 1,
      wood: 1,
      lit: o.lit ?? 0.8,
      con: con ? 1 : 0,
    };
    add.push(t);
    solid.push([x, z, sp]);
    return t;
  };
  if (W.conifer > 0)
    CONIFERS.forEach(([u, d, h, m], i) => {
      if (W.conifer < 1 && (i * 0.618) % 1 > W.conifer) return;
      const side = u > laneU(d) ? 1 : -1;
      for (let k = 0; k < 8; k++)
        if (plant(u * d + side * k * 0.5, d + (k % 2), m, { h, girth: R.r(1.1, 1.3), tint: R.r(0.0, 0.3), lit: 0.8 }))
          break;
    });
  let mi = 0,
    yi = 0;
  const across = Math.atan2(RZ, RX);
  for (const [u, d, n, lead, lean, lit] of CLUMPS) {
    const s0 = u * d,
      far = d > 100,
      side = u > laneU(d) ? 1 : -1;
    const spread = 0.9 + d * 0.012;
    for (let k = 0; k < 8; k++)
      if (
        plant(s0 + side * k * 0.5, d, lead, {
          s: R.r(0.95, 1.12),
          girth: /clump/.test(lead) ? R.r(1.15, 1.35) : R.r(1.35, 1.75),
          lean: lean * R.r(0.04, 0.12),
          lit,
        })
      )
        break;
    const m = Math.max(1, Math.round(n * (Math.abs(u) > 0.12 || d > 145 ? 0.75 : 1) * W.fill));
    const gk = R.pick([0.85, 1.05, 1.3]),
      hk = R.r(0.88, 1.12),
      tk = R();
    for (let k = 1, tries = 0; k < m && tries < m * 8; tries++) {
      const ang = R() * TAU,
        rr = spread * (0.6 + R() * 1.1);
      const ds = Math.cos(ang) * rr * 0.8 + side * 0.4,
        dd = Math.sin(ang) * rr * 2.2 + 1;
      const nm = (far ? FAR : MID)[(mi++ % MID.length) + (far ? tries % 4 : 0)];
      const thick = R();
      const girth = thick < 0.3 ? R.r(0.7, 0.9) : thick < 0.8 ? R.r(0.95, 1.25) : R.r(1.4, 1.8);
      const out = Math.sign(ds || side) * R.r(0.02, 0.16) * (R() < 0.8 ? 1 : -0.6);
      const own = R() < 0.17 ? R.r(0.62, 0.75) : R.r(0.88, 1.1);
      const o = {
        s: clamp(hk * own * (1.1 - (0.2 * rr) / (spread * 1.7)), 0.6, 1.25),
        girth: clamp(girth * gk, 0.65, 1.9),
        tint: clamp(tk + R.g() * 0.15, 0, 1),
        lean: out,
        lit: clamp(lit + R.g() * 0.12, 0, 1),
      };
      if (/lean/i.test(nm)) {
        o.rot = across + (out < 0 ? Math.PI : 0) + R.g() * 0.3;
        o.lean = out * 0.4;
      }
      if (plant(s0 + ds, d + dd, nm, o)) k++;
    }
    const ny = d > 60 && d < 110 && R() < 0.6 ? 1 : 0;
    for (let k = 0, tries = 0; k < ny && tries < 6; tries++) {
      if (
        plant(s0 - side * R.r(0.3, 1.8) * (0.6 + d / 100), d - R.r(1.5, 4), YOUNG[yi++ % YOUNG.length], {
          young: 1,
          s: R.r(0.6, 1.0),
          girth: R.r(0.9, 1.2),
          lean: -side * R.r(0.03, 0.15),
          lit,
        })
      )
        k++;
    }
  }
  for (let k = 0, tries = 0; k < Math.round(10 * W.fill) && tries < 300; tries++) {
    const d = R.r(130, 185),
      u = k < 5 ? R.r(-0.05, 0.06) : R.r(-0.27, -0.12);
    if (
      plant(u * d, d, FAR[(k * 5) % FAR.length], {
        s: R.r(0.85, 1.15),
        girth: R.r(0.9, 1.6),
        lean: R.g() * 0.08,
        lit: R.r(0.5, 0.9),
        free: 1,
      })
    )
      k++;
  }
  return {
    ...placed,
    trees: [...core, ...add, ...kept],
    nNear: nNear + add.length + core.length,
    wood: { cut, kept: core.length, added: add.length, conifers: add.filter((t) => t.con).length },
  };
}

export function shade(trees, W) {
  for (const t of trees) {
    if (!t.wood) continue;
    const k = lerp(0.25, 1, t.lit);
    t.v1 = lerp(t.v1 ?? 1, k, 0.7 * W.shade);
    t.v2 = lerp(t.v2 ?? 1, Math.max(0.4, k), 0.5 * W.shade);
  }
}
