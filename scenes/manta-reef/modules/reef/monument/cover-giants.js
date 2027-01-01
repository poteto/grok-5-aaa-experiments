import { Rng, noise, clamp, mix, sstep } from '../corals/util.js';
import { growGiant } from '../giants/body.js';
import { Geo } from '../grown/solid/geo.js';
import { growPlate } from '../grown/solid/table.js';
import { survey } from '../giants/frame.js';
import { KINDS } from '../giants/kinds.js';
import { plateHabit } from './cover-plates.js';
import { slimLimbs } from './cover-fine.js';

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function thicket(kind, c, R, d, seed, rock, room, free, boxOnly = false) {
  const K = KINDS[kind];
  const t = kind === 'antler' ? 0.5 : K.tilt;
  const a = norm([c.nx * t, c.ny * t + 1 - t, c.nz * t]);
  const p = [c.x, c.y, c.z];
  const F = survey(rock, room, free, p, a, R, K.depth);
  if (F.room < K.need || F.bad > 0.4 || F.no > 0.15) return null;
  const G = {
    kind,
    R,
    p,
    a,
    n: [c.nx, c.ny, c.nz],
    d,
    view: [c.nx, c.nz],
    seed,
    ao: c.ao,
    light: 1,
    expo: 0.7,
    o: { lk: 1, wild: 0.8 },
    F,
    col: 0,
  };
  const r = growGiant(G, boxOnly);
  if (!r.i.length || !r.nrec) return null;
  if (c.d < 26) slimLimbs({ F: new Float32Array(r.v), S: new Int8Array(r.v), I: r.i }, 0, r.i.length, 0.85);
  return { r, sp: K.sp, K, G };
}

export function layTables(c, R, n, rng, rock, clear, ox, oz, dip) {
  const face = Math.atan2(oz, ox),
    steep = 1 - sstep(0.3, 0.8, c.ny),
    P = [];
  const fits = (x, y, z, r) =>
    rock(x, y + 0.1, z) > 0.2 &&
    rock(x, y + 0.7, z) > 0.3 &&
    rock(x + ox * r * 0.8, y, z + oz * r * 0.8) > 0.15 &&
    clear(x + ox * r, y, z + oz * r) > 0;
  const off = R * mix(0.15, 0.55, steep),
    lift = mix(0.3 + R * 0.3, 0.05, steep);
  const x = c.x + ox * off,
    y = c.y + lift,
    z = c.z + oz * off;
  if (!fits(x, y, z, R)) return null;
  const rootOf = (px, py, pz, r) => {
    let rx = px - ox * r * 0.45,
      ry = py - 0.25 - r * 0.3,
      rz = pz - oz * r * 0.45;
    for (let k = 0; k < 10; k++) {
      const q = rock(rx, ry, rz);
      if (q < -0.1) break;
      const s = clamp(q, 0.08, 0.3);
      rx -= ox * s * (0.4 + steep * 0.6);
      rz -= oz * s * (0.4 + steep * 0.6);
      ry -= s * (1 - steep * 0.7);
    }
    return [rx, Math.min(ry, py - 0.3), rz];
  };
  P.push({ x, y, z, R, face, lean: dip, floor: rootOf(x, y, z, R) });
  const turn = rng.chance(0.5) ? 1 : -1,
    mode = rng.int(0, 2);
  for (let m = 1; m < n; m++)
    for (let k = 0; k < 10; k++) {
      const par = mode === 0 ? P[P.length - 1] : P[0];
      const r =
        R *
        (mode === 0 ? Math.max(0.42, 0.82 - 0.12 * m) : mode === 1 ? rng.range(0.42, 0.78) : rng.range(0.48, 0.68)) *
        rng.range(0.9, 1.1);
      const side = mode === 0 ? turn : m % 2 ? turn : -turn;
      const a = face + side * rng.range(mode === 2 ? 0.3 : 0.6, mode === 2 ? 1.3 : 1.8) + rng.sym(k * 0.1);
      const dd = (par.R + r) * (mode === 2 ? rng.range(0.5, 0.7) : rng.range(0.58, 0.9));
      let px = par.x + Math.cos(a) * dd,
        pz = par.z + Math.sin(a) * dd;
      const step = 0.28 + r * 0.35 + rng.range(0, 0.3);
      const py = par.y + (mode === 1 && rng.chance(0.3) ? step : -step * (mode === 2 ? 1 + 0.7 * (m - 1) : 1));
      const want = mix(0.35, r * 0.5, steep);
      for (let it = 0; it < 6; it++) {
        const q = clamp(rock(px, py, pz) - want, -0.5, 0.5) * (0.3 + 0.7 * steep);
        px -= ox * q;
        pz -= oz * q;
      }
      if (rock(px, py, pz) > 1.1 || !fits(px, py, pz, r)) continue;
      if (P.some((q) => Math.hypot(q.x - px, q.z - pz) < (q.R + r) * 0.8 && Math.abs(q.y - py) < 0.25)) continue;
      P.push({
        x: px,
        y: py,
        z: pz,
        R: r,
        face: face + rng.sym(0.8),
        lean: dip * rng.range(0.75, 1.35),
        floor: rootOf(px, py, pz, r),
      });
      break;
    }
  return P;
}

const shootsOf = (R, d) => clamp(R * R * (d < 24 ? 2600 : 1500), 900, 4500);
export const tablesCost = (P, d) => P.reduce((s, p) => s + 1500 + shootsOf(p.R, d) * 1.4, 0);

export const trim = (R) => (R > 0.45 ? 0.45 + (R - 0.45) * 0.6 : R);

export function growTables(M, P0, d, seed, rock) {
  const k = trim(P0[0].R) / P0[0].R,
    L = P0[0];
  const P = P0.map((p) => {
    const x = mix(L.x, p.x, mix(1, k, 0.7)),
      z = mix(L.z, p.z, mix(1, k, 0.7)),
      y = mix(L.y, p.y, mix(1, k, 0.5));
    return {
      ...p,
      x,
      y,
      z,
      R: trim(p.R),
      floor: [p.floor[0] + x - p.x, Math.min(p.floor[1], y - 0.3), p.floor[2] + z - p.z],
    };
  });
  const rng = new Rng(seed),
    g = new Geo(M, null);
  const k0 = rng.int(0, 3);
  P.forEach((p, n) => {
    const fx = Math.cos(p.face),
      fz = Math.sin(p.face),
      R = p.R,
      ph = rng.range(0, 90),
      hb = plateHabit(rng, R, p.face, 0.9, (k0 + n) % 4);
    const mid = (x, z, f) =>
      -(x * fx + z * fz) * p.lean + 0.65 * hb.lift(x, z, f) + 0.04 * R * noise(x * 0.9 + ph, z * 0.9, 1) * (0.4 + f);
    const v0 = M.nv;
    growPlate(g, rng, {
      x: p.x,
      y: p.y,
      z: p.z,
      R,
      dist: Math.min(d, 21),
      root: p.floor,
      foot: clamp(R * 0.3, 0.18, 0.5),
      deep: 0.32 * R,
      texK: 1.1,
      budget: shootsOf(R, d),
      tall: hb.tall,
      tipK: 0.35,
      aoTop: 0.8,
      aoUnder: 0.68,
      lim: (a, m) => {
        const ca = Math.cos(a),
          sa = Math.sin(a),
          lim = R * m * 0.95 * hb.shape(a);
        for (let f = 0.3; f <= 1.001; f += 0.1) {
          const s = lim * f;
          if (rock(p.x + ca * s, p.y + mid(ca * s, sa * s, f) + 0.05, p.z + sa * s) < 0) return Math.max(0.35 * R, s);
        }
        return lim;
      },
      mid,
      shade: (x, z) => {
        let s = 1;
        for (const q of P)
          if (q.y > p.y + 0.15) s = Math.min(s, mix(0.65, 1, sstep(0.75, 1.2, Math.hypot(x - q.x, z - q.z) / q.R)));
        return s;
      },
    });
    const th = clamp(0.035 + R * 0.05, 0.05, 0.1) * hb.thick;
    for (let i = v0; i < M.nv; i++) {
      const b = i * 32;
      if (M.S[b + 15] > 0) continue;
      M.U[b + 21] *= 0.5;
      const ny0 = M.S[b + 13] / 127;
      if (ny0 > 0.2) continue;
      M.F[i * 8 + 1] -= th * sstep(0.2, -0.3, ny0);
      if (ny0 < -0.1) {
        let nx = (M.S[b + 12] / 127) * 1.4 + fx * 0.6,
          nz = (M.S[b + 14] / 127) * 1.4 + fz * 0.6,
          ny = -0.45;
        const l = Math.hypot(nx, ny, nz) || 1;
        M.setN(i, nx / l, ny / l, nz / l);
        M.setQ(i, nx / l, ny / l, nz / l);
      }
    }
  });
  M.canopy = 0;
  M.fade = 0;
  M.soft = 0;
  M.extra = 0;
}
