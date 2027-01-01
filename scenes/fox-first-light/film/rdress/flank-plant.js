import { rng, hash2, vnoise, clamp, sat, lerp, sstep, TAU } from '../trees/util.js';

export const FLANK = {
  k: 1,
  rise: 100,
  gap: 55,
  share: 1,
  most: 1600,
  from: 1800,
  steep: 2.6,
  tall: 22,
  wide: 1.4,
  shade: 0.6,
  lift: 0.35,
  arc: [-50, 4],
  seed: 7,
};

const D2R = Math.PI / 180;
const bear = (x, z) => Math.atan2(x, -z);

const offRange = (x, z) => {
  const R = Math.hypot(x, z),
    b = bear(x, z) / D2R;
  return 1 - sstep(2440, 2500, R) * (1 - sstep(-37, -33, b));
};

const offHill = (x, z) => {
  const R = Math.hypot(x, z),
    b = bear(x, z) / D2R + (vnoise(x / 90, z / 90, 914) - 0.5) * 1.5;
  return 1 - sstep(-34.5, -33, b) * (1 - sstep(-25, -23.5, b)) * sstep(1850, 2000, R);
};
const SX = 0.848,
  SZ = -0.53;

export function plantFlank({ H, lib, sets, keep, clear, bodies, all, cover, O = {} }) {
  const K = { ...FLANK, ...O };
  if (!(K.k > 0)) return 0;
  const { forestLine, forestTone, forestTrack, forestApron, forestMass } = cover;
  const bare = (x, y, z) => {
    if (forestApron && forestApron(x, z, y + 10 + 40 * vnoise(x / 40, z / 40, 915)) > 0) return 1;
    return 1 - offRange(x, z) * offHill(x, z);
  };
  const R = rng(9100 + K.seed);
  const C = 12,
    grid = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (const t of all) {
    if (Math.hypot(t.x, t.z) < K.from - 200) continue;
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    grid.set(k, (grid.get(k) || 0) + 1);
  }
  const count = (x, z, r = 1) => {
    const i = Math.floor(x / C),
      j = Math.floor(z / C);
    let n = 0;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) n += grid.get(key(i + a, j + b)) || 0;
    return n;
  };
  const E = 14;
  const grad = (x, z, e = E) => [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
  const conv = (x, z, gx, gz, s) => {
    const px = -gz / s,
      pz = gx / s,
      r = 45,
      y = H(x, z);
    return (y - 0.5 * (H(x + px * r, z + pz * r) + H(x - px * r, z - pz * r))) / r;
  };
  const sunAt = (x, y, z) => {
    let m = -9;
    for (let d = 25; d < 2200; d *= 1.3) {
      const e = (H(x + SX * d, z + SZ * d) - y - 12) / d;
      if (e > m) m = e;
    }
    return 1 - sstep(0.14, 0.24, m);
  };
  const cand = [];
  for (const t of all) {
    const d = Math.hypot(t.x, t.z);
    if (d < K.from || d > 3150) continue;
    const bd = bear(t.x, t.z) / D2R;
    if (bd < K.arc[0] || bd > K.arc[1]) continue;
    const y = H(t.x, t.z),
      below = forestLine(t.x, t.z) - y;
    if (below > 120) continue;
    if (hash2(Math.floor(t.x * 3), Math.floor(t.z * 3), 911) > 0.9) continue;
    const [gx, gz] = grad(t.x, t.z, 25),
      s = Math.hypot(gx, gz);
    if (s < 0.25) continue;
    const ux = gx / s,
      uz = gz / s;
    if (count(t.x + ux * 45, t.z + uz * 45, 1) > 12) continue;
    if (count(t.x - ux * 30, t.z - uz * 30, 1) < 4) continue;
    if (bare(t.x, y, t.z) > 0.5) continue;
    cand.push({
      x: t.x,
      z: t.z,
      y,
      merit: conv(t.x, t.z, gx, gz, s) * 2 + vnoise(t.x / 150, t.z / 150, 912) + R() * 0.5,
    });
  }
  for (const c of cand) {
    c.sun = sunAt(c.x, c.y + 30, c.z);
    c.merit += c.sun - Math.max(0, forestLine(c.x, c.z) - c.y) / 80;
  }
  cand.sort((a, b) => b.merit - a.merit);
  const roots = [];
  for (const c of cand) if (!roots.some((r) => Math.hypot(r.x - c.x, r.z - c.z) < K.gap)) roots.push(c);
  const mine = [];
  const put = (x, z, u, tone, build) => {
    const y = H(x, z);
    if (bare(x, y, z) > 0.7 * R()) return;
    if (keep(x, z) > R() * 0.8) return;
    if (forestTrack && forestTrack(x, z) > 0.3) return;
    if (cover.forestCover && y < forestLine(x, z) - 110 && cover.forestCover(x, z, y, 0.3) < 0.2) return;
    if ((grid.get(key(Math.floor(x / C), Math.floor(z / C))) || 0) > 3) return;
    const [gx, gz] = grad(x, z, 8),
      s = Math.hypot(gx, gz);
    if (s > K.steep * (0.85 + 0.3 * R())) return;
    const knot = vnoise(x / 26, z / 34, 4001),
      far = sstep(1500, 3200, Math.hypot(x, z));
    const M = forestMass ? forestMass(x, z, {}) : { lift: 0.5, snow: 0.5 };
    const age = lerp(0.6, 0.35, u);
    let h = K.tall * lerp(1, 0.65, u) * (0.8 + 0.4 * knot) * (R() < 0.15 ? 0.65 + 0.15 * R() : 0.85 + 0.3 * R());
    h = clamp(h, 9, 28);
    if (clear(x, y + h, z) < 2) return;
    const pick = Math.floor(R() * 27.99),
      m =
        R() < 0.5
          ? pick < 24
            ? pick
            : pick + 8
          : Math.floor(clamp(0.1 + build * 0.85 + (R() * 0.5 - 0.25) * 0.8, 0, 0.999) * 24);
    mine.push({
      x,
      y: y - 0.05 * h - 0.4 - Math.min(s, 1.6) * 1.2 - R() * 0.06 * h,
      z,
      h,
      w: (0.95 + 0.45 * R()) * 1.45,
      m,
      tone: sat(0.5 + (tone - 0.5) * 1.3 + (R() - 0.5) * 0.3 + (1 - age) * 0.15 + K.lift * (far - 0.4)),
      snow: Math.min(1.3, (R() < 0.3 ? 0.15 : 0.5 + 0.7 * R()) * (0.35 + 1.2 * M.snow)),
      lean: (R() - 0.5) * 0.09,
      age,
      knot: sat(lerp(knot, M.lift, 0.4) + K.lift * (far - 0.4)),
      gx,
      gz,
    });
  };
  for (const r of roots) {
    if (mine.length > K.most) break;
    if (R() > K.share * K.k * lerp(K.shade, 1, r.sun)) continue;
    const rise = K.rise * (0.35 + 0.65 * R() ** 0.8);
    const wide = (26 + 30 * R()) * K.wide;
    const tone = forestTone(r.x, r.z),
      build = hash2(Math.floor(r.x / 70), Math.floor(r.z / 110), 4003);
    const ph = R() * 50;
    let x = r.x,
      z = r.z,
      run = 0,
      next = 0;
    while (run < 320) {
      const y = H(x, z),
        u = Math.max((y - r.y) / rise, (y - forestLine(x, z)) / K.rise);
      if (u > 1.15) break;
      const [gx, gz] = grad(x, z, 25),
        s = Math.hypot(gx, gz);
      if (s < 0.2) break;
      const wob = (vnoise(run / 60, ph, 913) - 0.5) * 1.2;
      let ux = gx / s,
        uz = gz / s;
      const wx = ux - uz * wob,
        wz = uz + ux * wob,
        wl = Math.hypot(wx, wz);
      ux = wx / wl;
      uz = wz / wl;
      if (run >= next) {
        const uu = sat(u);
        const n = Math.max(
          1,
          Math.round(lerp(26, 3, uu ** 1.1) * K.wide * (0.5 + R()) * Math.min(1.5, 0.6 + 0.4 * K.k)),
        );
        const w = wide * lerp(1, 0.35, uu),
          off = (R() - 0.5) * w;
        for (let q = 0; q < n; q++) {
          const a = off + R.g() * w * 0.45,
            b = R.g() * (6 + w * 0.35);
          put(x - uz * a + ux * b, z + ux * a + uz * b, uu, tone, build);
        }
        if (R() < 0.5) {
          const a = (R() < 0.5 ? -1 : 1) * (w + 10 + 25 * R());
          put(x - uz * a, z + ux * a, Math.min(1, uu + 0.2), tone, build);
        }
        next = run + lerp(8, 22, uu) * (0.6 + 0.8 * R());
      }
      x += ux * 5;
      z += uz * 5;
      run += 5;
    }
  }
  for (const c of cand) {
    if (mine.length > K.most) break;
    if (R() > 0.1 * K.k * lerp(K.shade, 1, c.sun)) continue;
    const [gx, gz] = grad(c.x, c.z, 25),
      s = Math.hypot(gx, gz),
      ux = gx / s,
      uz = gz / s;
    const up = 15 + 90 * R() ** 1.6,
      run = Math.min(200, up / s),
      side = (R() - 0.5) * 60;
    const x = c.x + ux * run - uz * side,
      z = c.z + uz * run + ux * side,
      u = sat(up / K.rise);
    const n = 3 + Math.floor(R() * lerp(12, 4, u)),
      tone = forestTone(x, z),
      build = R();
    for (let q = 0; q < n; q++) {
      const a = R.g() * 9,
        b = R.g() * 10;
      put(x - uz * a + ux * b, z + ux * a + uz * b, u, tone, build);
    }
  }
  const S = 32,
    tiles = new Map();
  for (const t of mine) {
    const k = key(Math.floor(t.x / S), Math.floor(t.z / S));
    let l = tiles.get(k);
    if (!l) tiles.set(k, (l = []));
    l.push(t);
  }
  for (const L of tiles.values()) {
    let bx = 0,
      bz = 0,
      bh = 0,
      bt = 0,
      gx = 0,
      gz = 0;
    for (const t of L) {
      bx += t.x / L.length;
      bz += t.z / L.length;
      bh += t.h / L.length;
      bt += t.tone / L.length;
      gx += t.gx / L.length;
      gz += t.gz / L.length;
      delete t.gx;
      delete t.gz;
      all.push(t);
    }
    const slope = Math.hypot(gx, gz),
      d = Math.hypot(bx, bz);
    const tier = d < 1700 ? 2 : 3,
      Cs = sets[tier].C,
      a = Cs[Math.floor(R() * Cs.length)],
      A = lib[a];
    const s = clamp(bh / A.th, 0.6, 2.2),
      gl = slope > 1.1 ? 1.1 / slope : 1;
    bodies.push({
      x: bx,
      y: H(bx, bz) - 0.4,
      z: bz,
      a,
      s,
      rot: R() * TAU,
      tx: gx * gl,
      tz: gz * gl,
      seed: R(),
      tint: 0.35 + 0.3 * bt,
      girth: clamp(Math.sqrt((L.length * 28) / Math.PI) / ((A.cr || A.stand) * s), 0.3, 1.3),
      side: 0,
      far: 1,
      valley: 1,
      fl: 1,
      gv: { list: L, near: 1, slope },
    });
  }
  return mine.length;
}
