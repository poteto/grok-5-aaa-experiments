//
//
import { clamp, mix, ss, ih } from './snoise.js';

const GENTLE = 0.8; //
const LEDGE = 0.55; //
const RING = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const num = (f, x, z) => {
  const v = f ? f(x, z) : 0;
  return typeof v === 'number' && v > 0 ? v : 0;
};

//
export function makeFooting(T) {
  const RR = typeof T.rockReliefAt === 'function' && typeof T.baseHeightAt === 'function' ? T.rockReliefAt : null;
  const S = RR ? (x, z) => T.baseHeightAt(x, z) + (RR(x, z) || 0) : T.heightAt;
  const g0 = T.grids?.[0],
    g1 = T.grids?.[1];
  const fine = g0?.half ?? 256,
    cell1 = g1 ? (2 * g1.half) / g1.n : 4,
    cell2 = T.grids?.[2] ? (2 * T.grids[2].half) / T.grids[2].n : 16;
  const masks = (x, z, c) => {
    const cv = T.coverAt?.(x, z) || null;
    const moved = RR ? Math.abs(c - T.baseHeightAt(x, z)) : 0;
    const rock = Math.max(cv?.rock || 0, cv ? 0.8 * num(T.rockAt, x, z) : num(T.rockAt, x, z), 0.8 * ss(1.5, 4, moved));
    const scree = Math.max(cv?.scree || 0, 0.8 * num(T.talusAt, x, z), cv ? 0 : num(T.screeAt, x, z));
    return [rock, scree, cv?.snow || 0];
  };
  //
  const near = (x, z) => {
    const c = S(x, z),
      [rock, scree] = masks(x, z, c);
    if (scree > 0.6) return 0;
    const rk = ss(0.3, 0.75, rock),
      lim = mix(GENTLE, LEDGE, rk) * mix(1, 0.75, ss(0.3, 0.8, scree));
    let lo = 0,
      hi = 0,
      ax = 0,
      az = 0,
      bx = 0,
      bz = 0,
      drop = 0;
    for (const [ux, uz] of RING) {
      const d1 = S(x + ux * 2, z + uz * 2) - c,
        d2 = S(x + ux * 6, z + uz * 6) - c;
      ax += (d1 * ux) / 8;
      az += (d1 * uz) / 8;
      bx += (d2 * ux) / 24;
      bz += (d2 * uz) / 24;
      if (-d2 > drop) drop = -d2;
      if (d1 < lo) lo = d1;
      if (d1 > hi) hi = d1;
    }
    const s1 = Math.hypot(ax, az),
      s2 = Math.hypot(bx, bz);
    //
    if (s1 > lim || -lo > lim * 2.6 + 0.6 || hi > lim * 3 + 1) return 0;
    if (s2 > lim * mix(1.25, 1.5, rk) && !(s1 < lim * 0.7 && drop < 7)) return 0;
    if (rk > 0.5 && scree + rock > 0.9 && s1 > 0.38) return 0;
    return clamp(1 - 0.6 * ss(lim * 0.5, lim, s1) - 0.35 * rk - 0.3 * ss(0.6, 1.1, s2), 0.15, 1);
  };
  //
  const far = (x, z) => {
    const r = Math.max(Math.abs(x), Math.abs(z)),
      e = r < (g1?.half ?? 2048) - 10 ? Math.max(5, cell1 * 1.5) : Math.max(12, cell2 * 0.8);
    const c = S(x, z),
      px = S(x + e, z) - c,
      mx = S(x - e, z) - c,
      pz = S(x, z + e) - c,
      mz = S(x, z - e) - c;
    const s = Math.hypot(px - mx, pz - mz) / (2 * e);
    const [rock, scree, snow] = masks(x, z, c);
    //
    if (snow > 0.5 || scree > 0.7 || rock > 0.85) return 0;
    const rk = ss(0.3, 0.75, rock),
      q = 0.06 * (ih((x * 4) | 0, (z * 4) | 0, 8801) - 0.5);
    const lim = mix(1.15, 0.75, rk) * mix(1, 0.8, ss(0.2, 0.6, scree)) + q;
    if (s > lim || -Math.min(px, mx, pz, mz) > lim * e * 1.6) return 0;
    return clamp(1 - 0.5 * ss(lim * 0.6, lim, s) - 0.3 * rk, 0.2, 1);
  };
  const inFine = (x, z) => Math.abs(x) < fine + 64 && Math.abs(z) < fine + 64;
  const at = (x, z) => (Math.abs(x) < fine - 8 && Math.abs(z) < fine - 8 ? near(x, z) : far(x, z));
  return { at, near, inFine, S, masks: (x, z) => masks(x, z, S(x, z)) };
}

//
export function siftFooting(F, E, trees) {
  const out = { steep: 0, far: 0, lone: 0 };
  const merit = new Map();
  let n = 0;
  for (const t of trees) {
    if (t.hero) {
      trees[n++] = t;
      continue;
    }
    const close = !t.skip && F.inFine(t.x, t.z);
    const f = close ? F.near(t.x, t.z) : F.at(t.x, t.z);
    if (!f && !t.framing) {
      out[close ? 'steep' : 'far']++;
      continue;
    }
    if (close && t.species !== 'log') {
      merit.set(t, f || 0.5);
      if (!t.framing && t.species !== 'snag') {
        const cv = F.masks(t.x, t.z);
        if (cv[0] > 0.5 || cv[1] > 0.35) {
          const cap = 5 + 6 * ih((t.x * 8) | 0, (t.z * 8) | 0, 8802);
          if (t.height > cap) {
            t.radius *= Math.max(0.4, (cap / t.height) ** 0.7);
            t.height = cap;
          }
        }
      }
    }
    trees[n++] = t;
  }
  trees.length = n;
  const C = 8,
    cells = new Map(),
    key = (i, j) => (i + 2048) * 4096 + j + 2048;
  for (const t of merit.keys())
    if (t.height > 2.5 && t.species !== 'snag') {
      const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
      const a = cells.get(k);
      a ? a.push(t) : cells.set(k, [t]);
    }
  const nb = (t, r, most) => {
    let c = 0;
    const i0 = Math.floor(t.x / C),
      j0 = Math.floor(t.z / C);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of cells.get(key(i0 + i, j0 + j)) || [])
          if (o !== t && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < r * r && ++c >= most) return true;
    return false;
  };
  n = 0;
  for (const t of trees) {
    const f = merit.get(t);
    if (f !== undefined && !t.framing && t.height > 2.5) {
      const p = E.line(t.x, t.z);
      //
      const poor =
        f < 0.6
          ? !nb(t, 7, 3)
          : f < 0.8
            ? !(t.height > 12 || nb(t, 7, 2))
            : t.height < 12 && p.y - t.y > 8 && p.d < 200 && !nb(t, 8, 3);
      if (poor) {
        out.lone++;
        continue;
      }
    }
    trees[n++] = t;
  }
  trees.length = n;
  return out;
}
