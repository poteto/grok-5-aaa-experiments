import { Rng } from './util.js';
import { Mesh } from './mesh.js';
import { shadeColony } from './shade.js';
import { liftUnderside } from '../lib/habitat-canopy.js';
import { recoverGrowth } from '../material/coral/growth.js';
import { Site, STRIDE } from './site.js';
import { SPECIES } from './species.js';
import { growBody } from './massive.js';
import { growBranches } from './branch.js';
import { growCorymb } from './corymb.js';
import { growTable, growShelf, growWhorl } from './plates.js';

import { regrow, finish, willRegrow } from '../grown/index.js';
import { readPlan } from '../grown/plan.js';
import { LW, packLook } from '../grown/looks.js';
import { stature } from '../grown/cover.js';
import { bendPlate } from '../monument/cover-plates.js';
import { GONE, MID, FULL, ARBOR, LEAD } from '../cover-heads.js';
import { MARK, MIDK, NAMES } from '../cover-habit.js';

const GROW = {
  massive: growBody,
  crust: growBody,
  branch: growBranches,
  bush: growBranches,
  column: growBranches,
  corymb: growCorymb,
  hispid: growBranches,
  table: growTable,
  shelf: growShelf,
  whorl: growWhorl,
};

export const IW = 6;

let shared = null;

function extent(M, v0, r, info, c) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = v0 * 8, e = M.nv * 8; i < e; i += 8) {
    const x = M.F[i],
      y = M.F[i + 1],
      z = M.F[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  info.set(
    [r.H, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, r.foot || 0],
    c * IW,
  );
}

function regrowBatch(D, X) {
  const M = shared || (shared = new Mesh(1 << 16));
  M.nv = 0;
  M.ni = 0;
  const n = D.length / STRIDE,
    info = new Float32Array(n * IW),
    seen = new Float32Array(n * IW),
    looks = new Float32Array(n * LW),
    ms = {};
  for (let c = 0; c < n; c++) {
    const s = new Site(D, c * STRIDE),
      F = SPECIES[s.sp],
      rng = new Rng(s.seed);
    M.col = s.id;
    M.mat = F.pat;
    M.uvs = rng.range(0.85, 1.2) / F.tile;
    rng.next();
    M.canopy = 0;
    M.fade = 0;
    M.extra = 0;
    M.soft = 0;
    const v0 = M.nv,
      i0 = M.ni,
      t0 = performance.now(),
      st = rng.s;
    const g = readPlan(X, c);
    g.kind = 'reef';
    let stockDone = null,
      kv = 0,
      ki = 0;
    const stock = () => {
      const q = new Rng(0);
      q.s = st;
      return GROW[F.form](M, s, F, q);
    };
    const unknown = g.H < 0;
    if (!unknown) info.set([g.H, ...g.c, g.rad, g.foot], c * IW);
    g.stock = stock;
    const gone = g.d === GONE;
    let extra = false;
    const swapped = g.d >= LEAD;
    if (!gone) {
      if (swapped) {
        g.H = g.scale;
        g.scale = 1;
        g.d -= LEAD;
      }
      if (g.d >= MARK && g.d < MARK + 2 * MIDK) {
        const m = g.d - MARK;
        if (m >= MIDK) g.mid = true;
        if (swapped) g.full = true;
        g.near = NAMES[m % MIDK];
        g.d = 0;
      }
      if (g.d === MID) {
        g.mid = true;
        g.d = 0;
      } else if (g.d === FULL) {
        g.far = 30;
        g.full = true;
        g.d = 0;
      } else if (g.d === ARBOR) {
        g.far = 30;
        g.full = true;
        g.arbor = true;
        g.mid = true;
        g.d = 0;
      }
      extra = g.d === -2;
      if (extra) {
        g.d = 0;
        g.infill = true;
      }
    }
    if (unknown) {
      const bare = gone || GROW[F.form] === growBody || willRegrow(s, F, g);
      M.bare = bare;
      stockDone = stock();
      extent(M, v0, stockDone, info, c);
      M.bare = false;
      if (!swapped) g.H = info[c * IW];
      g.c = [info[c * IW + 1], info[c * IW + 2], info[c * IW + 3]];
      g.rad = info[c * IW + 4];
      g.foot = info[c * IW + 5];
      if (bare) stockDone = null;
      else {
        kv = M.nv;
        ki = M.ni;
      }
      M.nv = v0;
      M.ni = i0;
      M.canopy = 0;
      M.fade = 0;
      M.extra = 0;
      M.soft = 0;
    }
    if (gone) {
      seen.set(info.subarray(c * IW, c * IW + IW), c * IW);
      continue;
    }
    const capH = (h) => {
      if (extra && h > s.hmax * 1.3) {
        const k = Math.max(0.7, (s.hmax * 1.3) / h);
        stature(M, s, v0, k);
        return h * k;
      }
      return h;
    };
    const r = regrow(M, s, F, g);
    if (r) {
      if (extra) r.H = capH(r.H ?? g.H);
      if (r.shade !== false) shadeColony(M, s, v0);
      if (r.F.form === 'table' && r.lift !== false) liftUnderside(M, s, v0);
      finish(M, s, r);
      packLook(looks, c, r.look);
      if (M.nv > v0) extent(M, v0, { H: r.H ?? g.H, foot: r.foot ?? g.foot }, seen, c);
      else seen.set(info.subarray(c * IW, c * IW + IW), c * IW);
    } else {
      let q = stockDone;
      if (q) {
        M.nv = kv;
        M.ni = ki;
      } else q = GROW[F.form](M, s, F, rng);
      if (extra) q.H = capH(q.H);
      if (F.form === 'table') bendPlate(M, s, v0, new Rng(s.seed + 613));
      shadeColony(M, s, v0);
      if (F.form === 'table') liftUnderside(M, s, v0);
      recoverGrowth(M, v0, M.nv, i0, M.ni, s, F.form);
      extent(M, v0, q, seen, c);
      if (g.look) packLook(looks, c, g.look);
    }
    const key = r ? 'new.' + r.F.form : F.form;
    ms[key] = (ms[key] || 0) + performance.now() - t0;
  }
  return { ...M.pack(), info, seen, looks, ms };
}

export function growBatch(D) {
  if (D.X) return regrowBatch(D.D, D.X);
  const M = shared || (shared = new Mesh(1 << 16));
  M.nv = 0;
  M.ni = 0;
  const n = D.length / STRIDE,
    info = new Float32Array(n * IW);
  const ms = {};
  for (let c = 0; c < n; c++) {
    const s = new Site(D, c * STRIDE),
      F = SPECIES[s.sp],
      rng = new Rng(s.seed);
    M.col = s.id;
    M.mat = F.pat;
    M.uvs = rng.range(0.85, 1.2) / F.tile;
    rng.next();
    M.canopy = 0;
    M.fade = 0;
    M.extra = 0;
    M.soft = 0;
    const v0 = M.nv,
      i0 = M.ni,
      t0 = performance.now();
    const r = GROW[F.form](M, s, F, rng);
    shadeColony(M, s, v0);
    if (F.form === 'table') liftUnderside(M, s, v0);
    recoverGrowth(M, v0, M.nv, i0, M.ni, s, F.form);
    ms[F.form] = (ms[F.form] || 0) + performance.now() - t0;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let i = v0 * 8, e = M.nv * 8; i < e; i += 8) {
      const x = M.F[i],
        y = M.F[i + 1],
        z = M.F[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    info.set(
      [r.H, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, r.foot || 0],
      c * IW,
    );
  }
  return { ...M.pack(), info, ms };
}
