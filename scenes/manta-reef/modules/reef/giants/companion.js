import { Rng, clamp, frameOf } from '../corals/util.js';
import { Site, K, G, H, O_R, O_G, O_L, O_O, STRIDE, COS, SIN } from '../corals/site.js';
import { SPECIES, SP } from '../corals/species.js';
import { growBody } from '../corals/massive.js';
import { growBranches } from '../corals/branch.js';
import { growCorymb } from '../corals/corymb.js';
import { shadeColony } from '../corals/shade.js';
import { recoverGrowth } from '../material/coral/growth.js';

import { regrow, finish } from '../grown/index.js';
import { hash } from '../corals/util.js';

const GROW = { massive: growBody, bush: growBranches, corymb: growCorymb };

export const COMPANIONS = [
  ['porites', 0.5, 0.4],
  ['corymbose', 0.45, 0.36],
  ['favites', 0.36, 0.3],
  ['pocillopora', 0.3, 0.34],
  ['porites', 0.4, 0.34],
  ['corymbose', 0.4, 0.32],
];

export function companion(M, S, res, sp, p, a, r, h, seed, ground, occ, dist = 9) {
  const part = res.recs.length / 12;
  if (part >= res.maxParts) return false;
  const Fm = SPECIES[SP[sp]],
    [ax, ay, az] = a,
    fr = frameOf(ax, ay, az),
    D = new Float32Array(STRIDE),
    set = (k, v) => (D[H[k]] = v);
  D.set([...p, ax, ay, az, ...fr]);
  set('sp', SP[sp]);
  set('seed', seed);
  set('age', 25);
  set('R', r);
  set('dist', Math.max(S.d, dist));
  set('light', 1);
  set('expo', 0.7);
  set('ao', 0.9);
  set('hmax', h);
  set('id', S.col + part);
  set('nx', ax);
  set('ny', ay);
  set('nz', az);
  set('vigor', 1);
  set('life', 0.7);
  set('lx', fr[1]);
  set('ly', ay);
  set('lz', fr[4]);
  for (let k = 0; k < K; k++) {
    const dx = fr[0] * COS[k] + fr[3] * SIN[k],
      dy = fr[1] * COS[k] + fr[4] * SIN[k],
      dz = fr[2] * COS[k] + fr[5] * SIN[k];
    D[O_R + k] = r;
    D[O_L + k] = 0.9;
    for (let m = 0; m < G; m++) {
      const s = (r * m) / (G - 1);
      D[O_G + k * G + m] = clamp(ground(p[0] + dx * s, p[1] + dy * s, p[2] + dz * s), -0.25, 0.25);
    }
  }
  if (occ) D.set(occ, O_O);
  const s = new Site(D, 0),
    rr = new Rng(s.seed);
  M.col = S.col + part;
  M.mat = Fm.pat;
  M.uvs = 1 / Fm.tile;
  M.canopy = 0;
  M.fade = 0;
  M.extra = 0;
  M.soft = 0;
  const w0 = M.nv,
    j0 = M.ni;
  let out = null;
  if (res.regrow) {
    const st = rr.s;
    out = regrow(M, s, Fm, {
      kind: 'companion',
      H: h,
      foot: 0,
      c: p,
      rad: r,
      form: -1,
      habit: (hash(seed, 811, 3) & 0xffff) / 65536,
      wear: 0.2,
      fuse: 0,
      crown: 0,
      scale: 1,
      a: 0,
      b: 0,
      c2: 0,
      d: 0,
      stock: () => {
        const q = new Rng(0);
        q.s = st;
        return GROW[Fm.form](M, s, Fm, q, { clean: true });
      },
    });
    if (out) {
      if (out.shade !== false) shadeColony(M, s, w0);
      finish(M, s, out);
    }
  }
  if (!out) {
    out = GROW[Fm.form](M, s, Fm, rr, { clean: true });
    shadeColony(M, s, w0);
    recoverGrowth(M, w0, M.nv, j0, M.ni, s, Fm.form);
  }
  if (Fm.form !== 'massive') for (let i = w0; i < M.nv; i++) M.U[i * 32 + 21] *= 0.7;
  M.canopy = 0;
  M.extra = 0;
  M.soft = 0;
  M.fade = 0;
  const hh = out.H || h;
  (res.mixed ||= [])[part] = sp;
  res.recs.push(
    p[0] + ax * hh * 0.5,
    p[1] + ay * hh * 0.5,
    p[2] + az * hh * 0.5,
    Math.hypot(r, r, hh * 0.5),
    ax,
    ay,
    az,
    1,
    p[0] - ax * (r * 0.7 - hh * 0.6),
    p[1] - ay * (r * 0.7 - hh * 0.6),
    p[2] - az * (r * 0.7 - hh * 0.6),
    r * 0.7 + hh * 0.35,
  );
  return true;
}

export function companionRecord(recs, TM, G, r, k, gain) {
  const one = new Float32Array(24),
    s = k * 12;
  one[15] = 0.55;
  const vals = {
    x: r.recs[s],
    y: r.recs[s + 1],
    z: r.recs[s + 2],
    sp: SP[r.mixed[k]],
    seed: G.seed + k * 101,
    expo: G.expo,
    dist: G.d,
  };
  TM.colonyRecord(recs, G.col + k, (q) => vals[q] ?? 0, one, {
    stray: 0,
    jit: 0.08,
    ljit: 0.04,
    gain: 0.9 * gain,
    spread: 1.2,
    du: 0.02,
    dv: 0.04,
    tipC: 0.5,
    tipTint: 0,
    accent: 0,
  });
}
