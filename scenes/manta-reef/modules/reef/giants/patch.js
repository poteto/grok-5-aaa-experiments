import { Rng, frameOf } from '../corals/util.js';
import { Site as Patch, K, G, H, O_R, O_C, O_G, O_L, STRIDE, COS, SIN } from '../corals/site.js';
import { SPECIES, SP } from '../corals/species.js';
import { growBranches } from '../corals/branch.js';
import { growCorymb } from '../corals/corymb.js';
import { shadeColony } from '../corals/shade.js';
import { recoverGrowth } from '../material/coral/growth.js';

import { regrow, finish } from '../grown/index.js';
import { hash } from '../corals/util.js';

const GROW = { branch: growBranches, corymb: growCorymb };

let memo = null;
export function patchMemo(m) {
  memo = m;
}
export const newMemo = (bare) => ({ rec: true, bare, map: new Map() });
const same = (A, B) => {
  for (let i = 0; i < STRIDE; i++) if (A[i] !== B[i]) return false;
  return true;
};

export function patch(M, o) {
  const F = SPECIES[SP[o.sp]],
    D = new Float32Array(STRIDE),
    [ax, ay, az] = o.a,
    f = frameOf(ax, ay, az);
  const set = (k, v) => (D[H[k]] = v);
  D.set([...o.p, ax, ay, az, ...f]);
  set('sp', SP[o.sp]);
  set('seed', o.seed);
  set('age', 30);
  set('R', o.R);
  set('dist', o.dist);
  set('light', 1);
  set('expo', 0.75);
  set('ao', 1);
  set('hmax', o.hmax);
  set('id', M.col);
  set('nx', ax);
  set('ny', ay);
  set('nz', az);
  set('lift', o.lift || 0);
  set('vigor', 1);
  set('life', o.life ?? 1);
  set('clone', o.clone || 0);
  const L = o.light || [0, 1, 0];
  set('lx', L[0] * f[0] + L[1] * f[1] + L[2] * f[2]);
  set('ly', L[0] * ax + L[1] * ay + L[2] * az);
  set('lz', L[0] * f[3] + L[1] * f[4] + L[2] * f[5]);
  for (let k = 0; k < K; k++) {
    const d = [f[0] * COS[k] + f[3] * SIN[k], f[1] * COS[k] + f[4] * SIN[k], f[2] * COS[k] + f[5] * SIN[k]];
    const r = o.rad ? o.rad(d, k) : o.R;
    D[O_R + k] = r;
    D[O_C + k] = o.contact ? o.contact(d, k, r) : 0;
    D[O_L + k] = o.open ?? 0.85;
    for (let j = 0; j < G; j++) {
      const s = (r * j) / (G - 1);
      D[O_G + k * G + j] = o.ground
        ? o.ground(o.p[0] + d[0] * s, o.p[1] + d[1] * s, o.p[2] + d[2] * s, s)
        : o.lift
          ? -o.lift
          : 0;
    }
  }
  const s = new Patch(D, 0),
    rng = new Rng(s.seed);
  M.mat = F.pat;
  M.uvs = rng.range(0.9, 1.1) / F.tile;
  M.canopy = 0;
  M.fade = 0;
  M.extra = 0;
  M.soft = 0;
  const v0 = M.nv,
    i0 = M.ni;
  let r = null;
  let kept = null;
  if (memo && !memo.rec) {
    kept = memo.map.get(s.seed);
    if (kept && !same(kept.D, D)) kept = null;
  }
  const again = () => {
    const nv = kept.v.length / 8,
      ni = kept.i.length,
      d = M.nv - kept.v0;
    M.reserve(nv, ni);
    M.W.set(kept.v, M.nv * 8);
    const I = M.I,
      K2 = kept.i,
      o0 = M.ni;
    for (let t = 0; t < ni; t++) I[o0 + t] = K2[t] + d;
    M.nv += nv;
    M.ni += ni;
    return { ...kept.r };
  };
  if (o.regrow) {
    const st = rng.s;
    r = regrow(M, s, F, {
      kind: 'patch',
      H: o.hmax,
      foot: 0,
      c: o.p,
      rad: o.R,
      form: -1,
      habit: (hash(o.clone || s.seed, 811, 3) & 0xffff) / 65536,
      wear: 0.3,
      fuse: 1,
      crown: 0,
      scale: 1,
      a: 0,
      b: 0,
      c2: 0,
      d: 0,
      ...o.regrow,
      stock: (V) => {
        if (kept && !V) return again();
        const q = new Rng(0);
        q.s = st;
        return GROW[F.form](M, s, F, q, V ? { build: V } : undefined);
      },
    });
    if (r) {
      finish(M, s, r);
      r = { ...r, H: r.H ?? o.hmax };
    }
  }
  if (!r) {
    r = kept ? again() : GROW[F.form](M, s, F, rng);
    if (memo && memo.rec)
      memo.map.set(s.seed, { D: D.slice(), v0, v: M.W.slice(v0 * 8, M.nv * 8), i: M.I.slice(i0, M.ni), r: { ...r } });
    if (!(memo && memo.rec && memo.bare)) recoverGrowth(M, v0, M.nv, i0, M.ni, s, F.form);
  }
  M.canopy = 0;
  M.extra = 0;
  M.soft = 0;
  M.fade = 0;
  return { ...r, v0, i0, v1: M.nv, s };
}

let A0 = new Uint8Array(4096);
export function shadePatch(M, o, near, k = 0.5) {
  const O = o.s.occ,
    U = M.U,
    H2 = M.H;
  near.slice(0, O.length / 5).forEach((q, m) => O.set(q, m * 5));
  if (A0.length < o.v1 - o.v0) A0 = new Uint8Array((o.v1 - o.v0) * 2);
  const a0 = A0;
  for (let i = o.v0; i < o.v1; i++) a0[i - o.v0] = U[i * 32 + 20];
  const nv = M.nv;
  M.nv = o.v1;
  shadeColony(M, o.s, o.v0);
  M.nv = nv;
  for (let i = o.v0; i < o.v1; i++) {
    const pk = H2[i * 16 + 9],
      a = a0[i - o.v0];
    if (pk & 4096 && a) H2[i * 16 + 9] = (pk & ~4095) | Math.round((pk & 4095) * (1 - k * (1 - U[i * 32 + 20] / a)));
  }
}
