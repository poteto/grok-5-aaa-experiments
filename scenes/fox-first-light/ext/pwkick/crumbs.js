import { clamp, mix, rng, quant } from './read.js';

export const CRUMB = {
  crumbAuto: 1,
  crumbTarget: 2.0,
  crumbPer: 0.2,
  crumbMin: 3,
  crumbMax: 400,
  crumbGap: 0.035,
  crumbR: [0.006, 0.016],
  crumbFit: 1,
  crumbSteep: 1.1,
  crumbDeep: 0.05,
  hole: 0.62,
};

export function placeCrumbs(list, C, P, cache, env, over = {}, room = 1000) {
  const K = { ...CRUMB, ...over },
    R = rng(23),
    info = { solved: list.length, outside: 0, hole: 0, steep: 0 };
  const nHole = P.nHole ?? 0,
    hole = P.list.slice(0, nHole),
    trail = P.list.slice(nHole);
  const mine = (c) => C.full || (C.near(c.t - 0.15) && (C.inSpan(c.t - 0.15) || C.inSpan(c.t - 0.3) || C.inSpan(c.t)));
  const kept = trail.filter((c) => !mine(c)),
    gone = trail.filter(mine);
  const H = P.H ? [P.H.cx, P.H.cz] : env.land || [0, 0];
  let L = [];
  for (const [t, x, z, r] of list) {
    if (!C.near(t)) {
      info.outside++;
      continue;
    }
    if (
      Math.hypot(x - H[0], z - H[1]) < K.hole ||
      (t > C.hold[0] && t < C.hold[1] && Math.hypot(x - H[0], z - H[1]) < 1.2)
    ) {
      info.hole++;
      continue;
    }
    L.push({ t, x, z, r });
  }
  info.used = L.length;
  const rs = L.map((c) => c.r).filter((r) => r > 0);
  let med = quant(rs, 0.5) || 0.009;
  const ru = med > 0.2 ? 0.001 : 1;
  med *= ru;
  info.r = [0.1, 0.5, 0.9].map((q) => +(quant(rs, q) * ru * 1000).toFixed(1));
  const varied = quant(rs, 0.9) > quant(rs, 0.1) * 1.2;
  const fit = K.crumbFit && (med < 0.0065 || med > 0.013) ? 0.009 / med : 1;
  info.fit = +fit.toFixed(2);
  const off = (x, z) => cache.offset(x, z, 1e3);
  const cand = [];
  for (const c of L) {
    const e = 0.024,
      gx = (off(c.x + e, c.z) - off(c.x - e, c.z)) / (2 * e),
      gz = (off(c.x, c.z + e) - off(c.x, c.z - e)) / (2 * e),
      sl = Math.hypot(gx, gz),
      h = off(c.x, c.z);
    if (sl > K.crumbSteep) {
      info.steep++;
      continue;
    }
    const r0 = (c.r > 0 ? c.r * ru : med) * fit;
    const r = varied ? clamp(r0, K.crumbR[0], K.crumbR[1]) : mix(K.crumbR[0], K.crumbR[1] * 0.85, R() ** 1.8);
    const w =
      Math.pow(clamp(r0 / 0.009, 0.4, 2.5), 1.5) * (h < -K.crumbDeep ? 0.35 : 1) * (1.2 - 0.6 * Math.min(1, sl));
    cand.push({ ...c, r, gx, gz, h, key: Math.pow(R(), 1 / w) });
  }
  cand.sort((a, b) => b.key - a.key);
  const stances = (env.stances || []).filter((t) => C.inSpan(t) && !C.held(t)).length;
  const v3 = gone.filter((c) => c.rank < 1).length;
  const ref =
    stances > 40
      ? Math.max(v3, K.crumbPer * stances * 0.5)
      : Math.max(K.crumbPer * Math.max(stances, 1), Math.min(v3, K.crumbPer * stances * 2));
  let want = K.crumbAuto ? Math.max(K.crumbMin, Math.round(ref * K.crumbTarget)) : cand.length;
  want = Math.max(0, Math.min(want, K.crumbMax, Math.floor(room / 1.6)));
  const total = Math.min(room, Math.ceil(want * 1.6), K.crumbAuto ? 1e9 : cand.length);
  const out = [],
    grid = new Map(),
    cellK = (i, j) => i * 65536 + j,
    cs = Math.max(0.05, K.crumbGap);
  const near = (c) => {
    const i = Math.floor(c.x / cs),
      j = Math.floor(c.z / cs);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of grid.get(cellK(i + a, j + b)) || [])
          if (Math.hypot(o.x - c.x, o.z - c.z) < Math.max(K.crumbGap, (o.r + c.r) * 1.3)) return true;
    return false;
  };
  const dens = new Map(),
    dk = (c) => Math.floor(c.x / 0.3) * 65536 + Math.floor(c.z / 0.3);
  const cells = new Set(cand.map(dk)).size,
    perCell = K.crumbAuto ? Math.max(2, Math.ceil((3 * total) / Math.max(1, cells))) : 1e9;
  for (const c of cand) {
    if (out.length >= total) break;
    if (near(c) || (dens.get(dk(c)) || 0) >= perCell) continue;
    dens.set(dk(c), (dens.get(dk(c)) || 0) + 1);
    const k = cellK(Math.floor(c.x / cs), Math.floor(c.z / cs));
    (grid.get(k) || grid.set(k, []).get(k)).push(c);
    const rank = out.length < want ? ((out.length + 0.5) / want) * 0.87 : 1 + (out.length - want + 0.5) / want;
    out.push({
      x: c.x,
      z: c.z,
      y: env.ground(c.x, c.z) + c.h,
      r: c.r,
      t: c.t,
      rank,
      gx: c.gx,
      gz: c.gz,
      d: 0.05,
      h: c.h,
      soft: 0,
      seed: R(),
      yaw: R() * 6.283,
      shape: (R() * 64) | 0,
      tall: R.r(0.8, 1.15),
      solved: true,
      rank0: rank,
      r0: c.r,
    });
  }
  Object.assign(info, {
    v3,
    stances,
    shown: out.filter((c) => c.rank < 1).length,
    stored: out.length,
    keptV3: kept.filter((c) => c.rank < 1).length,
    hole3: hole.length,
  });
  for (const c of gone) {
    c.gone = true;
    c.rank0 = c.rank;
    c.r0 = c.r;
  }
  return { list: [...hole, ...kept, ...out], gone, info };
}
