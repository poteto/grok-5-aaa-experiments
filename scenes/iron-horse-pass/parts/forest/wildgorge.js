//
//
import { clamp, sat, ss, ih, vn, fbm, rng, Field, blur } from './snoise.js';

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
const key8 = (i, j) => (i + 4096) * 8192 + j + 4096,
  NONE = [];
export const stem = (t) => t.height > 4 && SPI[t.species] !== undefined && !t.scrub;

//
export function canopyH(u, v = 0.5) {
  return Math.min(30, 11.5 + 16.5 * u + (v > 0.75 ? 10 * (v - 0.75) : 0));
}
export const capH = (h, cap = 25) => Math.min(30.5, h > cap ? cap + (h - cap) * 0.4 : h);

//
export function zones(D, L, X, O, gH) {
  if (!D.floorY || !D.riverX || !D.waterEdge) return null;
  const p = L.trackPos(X.river ?? 20),
    ox = Math.round(p[0] / 20) * 20 - 20,
    oz = Math.round(p[2] / 20) * 20;
  const over = (y, z) => y - D.floorY(z);
  const box = (x0, x1, z0, z1, n, floor = true) => ({
    x0: x0 + ox,
    x1: x1 + ox,
    z0: z0 + oz,
    z1: z1 + oz,
    n,
    floor,
    have: 0,
  });
  const Z = {
    up: box(-250, 250, -400, 0, O.gorgeUp),
    down: box(-300, 300, 0, 250, O.gorgeDown),
    far: box(-300, 300, -640, -400, O.gorgeFar),
    hill: box(120, 400, 0, 300, O.hillN, false),
  };
  Z.in = (b, x, y, z) => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1 && (!b.floor || over(y, z) < 46);
  Z.floor = (x, y, z) => {
    if (Math.abs(x - ox) > 420 || z < oz - 760 || z > oz + 330) return 0;
    return (1 - ss(36, 52, over(y, z))) * ss(oz - 760, oz - 640, z) * (1 - ss(340, 420, Math.abs(x - ox)));
  };
  Z.count = (b, list) => {
    b.have = 0;
    for (const t of list) if (stem(t) && Z.in(b, t.x, t.y, t.z)) b.have++;
    return b.have;
  };
  Z.ox = ox;
  Z.oz = oz;
  return Z;
}

//
//
export function gorgeStands(C) {
  const { O, Z, D, R, standing, gH, view, fits, room, mk, clump, allowed, stats, seen, shy } = C;
  const out = [];
  if (!Z || O.gorge <= 0) return out;
  const Q = R.Q,
    rnd = rng(6060);
  const G = new Map(),
    put = (t) => {
      const k = key8(Math.floor(t.x / 8), Math.floor(t.z / 8));
      let l = G.get(k);
      if (!l) G.set(k, (l = []));
      l.push(t);
    };
  const near = standing.filter(
    (t) => t.height > 3 && Math.abs(t.x - Z.ox) < 450 && t.z > Z.oz - 800 && t.z < Z.oz + 350,
  );
  const E = new Field(128, 512, 0, Z.ox, Z.oz - 200);
  for (const t of near) {
    put(t);
    if (E.inside(t.x, t.z) && t.height > 8) E.d[E.idx(t.x, t.z)] += 1;
  }
  E.d = blur(E.d, 128, 2);
  const gapAt = (x, z, h) => {
    let g = 9;
    const ci = Math.floor(x / 8),
      cj = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const t of G.get(key8(ci + a, cj + b)) || NONE) {
          const d = Math.hypot(t.x - x, t.z - z) - 0.12 * (h + Math.min(t.height, 24));
          if (d < g) g = d;
        }
    return g;
  };
  const soil = (c) =>
    c.w < 0.5 ? 0 : (1 - ss(0.3, 0.5, c.gravel)) * (1 - ss(0.4, 0.7, Math.max(c.rock, c.scree || 0, c.ava)));
  const A = new Field(128, 512, 0, Z.ox, Z.oz - 200);
  for (let k = 0; k < A.d.length; k++) {
    const x = A.cx(k),
      z = A.cz(k);
    if (Math.abs(x - Z.ox) > 360 || z < Z.oz - 700 || z > Z.oz + 300) continue;
    A.d[k] = soil(R.cover(x, z)) * (1 - ss(30, 48, gH(x, z) - D.floorY(z)));
  }
  A.d = blur(A.d, 128, 2);
  const merit = (x, y, z) => {
    const rx = D.riverX(z),
      d = x - rx,
      side = d < 0 ? -1 : 1,
      e = D.waterEdge(x, z),
      above = y - D.floorY(z),
      zz = z - Z.oz;
    const swing = vn(z / 170, 3.1, 5001),
      swell = vn(z / 90, side * 5.3, 5002);
    const wide = (8 + 8 * ss(40, -80, zz)) * O.corridor * clamp(1 + 0.9 * swing * side + 0.6 * swell, 0.2, 2.2);
    const bar = D.barW ? Math.min(40, D.barW(z, side)) * 0.3 : 0;
    const c = (e - bar - wide) / 18 + 0.5 * vn(x / 14, z / 30, 5003);
    if (c < -0.6) return -9;
    const w = 14 * vn(z / 120, d / 80, 5004);
    let s = 1.5 * fbm((d + w) / 80 + 3.1, z / 240, 2, 5005) + 0.25 * vn((d + w) / 20, z / 50, 5006);
    s += 0.25 * ss(1, 10, above) + Math.min(0, c) * 2 + 0.3 * ss(0, 2, c);
    s += 0.3 * sat(E.at(x, z) / 0.8);
    s -= 1.6 * (1 - ss(0.35, 0.9, A.at(x, z)));
    const wob = 40 * vn(x / 70, z / 70, 5007);
    s -= 2.2 * ss(-470, -660, zz + wob) + 1.5 * ss(190, 270, zz + wob) + 1.5 * ss(200, 290, Math.abs(x - Z.ox) + wob);
    return s;
  };
  const S = 3.6;
  stats.gorge = [];
  for (const b of [Z.up, Z.down, Z.far]) {
    let have = 0;
    for (const t of near) if (stem(t) && Z.in(b, t.x, t.y, t.z)) have++;
    const want = Math.round(b.n * O.gorge) - have;
    if (want <= 0) {
      stats.gorge.push(have, 0);
      continue;
    }
    const cand = [];
    for (let z0 = b.z0; z0 < b.z1; z0 += S)
      for (let x0 = b.x0; x0 < b.x1; x0 += S) {
        const x = x0 + rnd() * S,
          z = z0 + rnd() * S,
          u = rnd(),
          u2 = rnd(),
          u3 = rnd(),
          u4 = rnd();
        if (x >= b.x1 || z >= b.z1) continue;
        const y = gH(x, z);
        if (y - D.floorY(z) > 44) continue;
        let s = merit(x, y, z);
        if (s < -8) continue;
        if (shy(x, y, z)) continue;
        const w = seen(x + 24 * (u - 0.5), y, z + 24 * (u2 - 0.5));
        if (w <= -1) {
          if (u3 > 0.3) continue;
          s -= 0.8;
        } else s += w;
        const so = soil(R.cover(x, z));
        if (so <= u4) continue;
        const rm = room(x, y, z);
        if (rm < 8) continue;
        const k = clump(x * 1.4, z * 0.8, 20, 5100);
        const f = 0.65 * clump(x, z, 11, 5300).c + 0.35 * u4;
        cand.push({ x, y, z, u, u2, u3, rm, s, f, fam: k.a, kb: k.b });
      }
    const F = 0.55 * O.feather;
    for (const c of cand) c.k = c.s + (0.5 - c.f) * 2 * F;
    cand.sort((p, q) => q.k - p.k);
    const th = cand.length ? cand[Math.min(cand.length - 1, Math.round(want / 0.62))].k : 0;
    for (const c of cand) c.k -= th;
    let n = 0;
    for (const c of cand) {
      if (n >= want) break;
      const { x, y, z, u, u2, u3, rm } = c;
      const rim = 1 - ss(-0.1, 0.6, c.k),
        low = u2 < 0.08 + 0.18 * rim;
      let h = low ? 8 + 6 * u : canopyH(u, u3) * (0.94 + 0.12 * c.fam) * (1 - 0.15 * rim);
      if (gapAt(x, z, h) < (low ? -1.2 : 0) + 1.5 * rim) continue;
      let cut = false;
      if (rm < h) {
        if (rm < 0.6 * h && u3 > 0.35) continue;
        h = rm * (0.8 + 0.2 * u);
        cut = h < 12;
      }
      if (!fits(x, y, z, h) || !allowed(x, y, z, h)) continue;
      const sl = Math.hypot(gH(x + 2, z) - gH(x - 2, z), gH(x, z + 2) - gH(x, z - 2)) / 4;
      if (sl > (Q.maxSlope ? Q.maxSlope(x, z) : 1.8)) continue;
      const v = view(x, y, z);
      const t = mk(
        { species: c.kb * 0.7 + 0.3 * u3 < 0.55 ? 'spruce' : 'fir', crowd: 0.7, edge: 0.1 + 0.5 * rim },
        x,
        y,
        z,
        h,
        v.cam,
      );
      t.form = 'normal';
      t.y = y - Math.max(0.4, Math.min(1.4, sl * 0.6));
      put(t);
      out.push({ t, v, low: low || cut });
      n++;
    }
    stats.gorge.push(have, n);
  }
  return out;
}

//
export function capLarch(list, share, clump, toConifer, can) {
  const fl = list.filter(stem),
    L = fl.filter((t) => t.species === 'larch'),
    keep = Math.floor(fl.length * share);
  let n = L.filter((t) => !can(t)).length;
  const free = L.filter(can),
    G = new Map(),
    K = (x, z) => key8(Math.floor(x / 30), Math.floor(z / 30));
  for (const t of free) G.set(K(t.x, t.z), (G.get(K(t.x, t.z)) || 0) + 1);
  const mass = (t) => {
    let m = 0;
    for (let a = -30; a <= 30; a += 30) for (let b = -30; b <= 30; b += 30) m += G.get(K(t.x + a, t.z + b)) || 0;
    return m;
  };
  //
  const ord = free
    .map((t) => [mass(t) * (0.7 + 0.6 * clump(t.x, t.z, 24, 5200).a) * (0.85 + 0.3 * ih(t.id, 3, 52)), t])
    .sort((a, b) => b[0] - a[0]);
  for (const [, t] of ord) {
    if (n < keep) n++;
    else toConifer(t);
  }
  return [fl.length, n];
}
