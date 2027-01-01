import * as __G from '../../lib/l1gen.js';
import { print as __print } from '../../lib/l1genh.js';
import * as __L1 from '../../lib/l1snap.js';

import * as k from './kit.js';
import * as PR from './profile.js';
import { buildLevels, formStrength } from './deep.js';
import { lockDeep } from './lockdeep.js';
import { useSatin, satinNow } from './surf.js';
import { bayDeep } from './baydeep.js';
import { workSpec } from './restraint.js';
import * as x13drooms from './x13drooms-lod.js';
import { LOCK, INSIDE, FILL } from './airlock.js';

export const INTERIOR = {
  lock: { errors: [0, 0.001], levels: [0, 2], e: 0.016, hold: ['lock'] },
  bay: { errors: [0, 0.0017, 0.006], e: 0.009, hold: ['work', 'close', 'work-2'] },
};
const keyOf = (name) => String(name).replace(/^ss-/, '').split('#').slice(0, 2).join('#').replace(/#$/, '');
const inv = (F, p) => {
  const x = p[0] - F[12],
    y = p[1] - F[13],
    z = p[2] - F[14];
  return [x * F[0] + y * F[1] + z * F[2], x * F[4] + y * F[5] + z * F[6], x * F[8] + y * F[9] + z * F[10]];
};
const invD = (F, d) => [0, 4, 8].map((i) => d[0] * F[i] + d[1] * F[i + 1] + d[2] * F[i + 2]);
/*                                                                      */
export const interiorOn = (cfg) => {
  const v = cfg?.interior ?? globalThis.__cfg?.shipInterior ?? globalThis.__cfg?.outside?.ship?.interior;
  return !(v === false || v === 'off' || v === 0);
};
const cache = new Map();
export function l1run({ kind, W, A, sun, str, satin, fx }) {
  useSatin(satin);
  k.useFx(fx);
  const S = specs(null, W)[kind];
  return Array.from(
    buildLevels(S.gen, {
      F: S.F,
      fill: S.fill,
      remap: S.remap,
      e: INTERIOR[kind].e,
      bake: { ...S.bake, sun: k.norm(sun) },
      around: A,
      name: 'ship-' + kind,
      str,
      levels: INTERIOR[kind].levels,
    }),
  );
}
const __around = (S, around) => {
  if (!around?.mesh) return null;
  const P = around.mesh.positions,
    Q = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) Q.set(inv(S.F, [P[i], P[i + 1], P[i + 2]]), i);
  return { positions: Q, indices: around.mesh.indices };
};
const __ik = (kind, S, A, str) => kind + str + __print([S.key || '', A, satinNow(), k.FX]);

const MORE = [
  'wall',
  'wallF',
  'pntW',
  'pntC',
  'pntG',
  'pntD',
  'pntR',
  'pntY',
  'pntB',
  'primeY',
  'mill',
  'millW',
  'millS',
  'millT',
  'millK',
  'millD',
  'millG',
  'millB',
  'bright',
  'brass',
  'void',
  'dark',
  'rubber',
  'seal',
  'port',
  'pipe',
  'pipeW',
  'ductR',
  'cable',
  'cableW',
  'cableO',
  'cableB',
  'fabW',
  'fabC',
  'fabG',
  'fabN',
  'fabK',
  'qltW',
  'qltG',
  'webC',
  'webK',
  'webG',
  'silver',
  'kapton',
  'tag',
  'ink',
  'card',
  'cardY',
];
function specs(L, W0) {
  const [H, B] = PR.OPENINGS,
    W = W0 || (L && workSpec(L));
  return {
    bay: W && {
      F: k.on(B.x, PR.HULL.r, B.th * k.D2R),
      fill: 0.05,
      remap: null,
      gen: (K) => bayDeep(K, W),
      hide: [0, -0.52, 0.6],
      shot: 'work-2',
      key: JSON.stringify(W),
      W,
      sun: [-0.87, 0.5, 0.06],
      bake: {
        lo: [-1.0, -0.56, -0.8],
        hi: [1.02, 0.05, 0.82],
        cs: 0.012,
        reach: 0.16,
        sunReach: 0.14,
        floor: 0.3,
        gain: 1.0,
        keyK: 0.3,
        lift: 1.2,
        key: (x, y, z) => [
          [x * 0.5, 0.3, z * 0.5],
          [0, 0.3, 0],
        ],
      },
    },
    lock: {
      F: k.on(H.x, PR.radius(H.x), H.th * k.D2R),
      fill: FILL,
      remap: INSIDE,
      gen: (K) => lockDeep(K, LOCK),
      hide: [H.len / 2 + 0.3, -0.2, 0],
      shot: 'lock',
      sun: [-0.38, 0.7, 0.6],
      bake: {
        lo: [-0.95, -2.65, -1.42],
        hi: [1.55, -0.3, 1.42],
        cs: 0.02,
        reach: 0.3,
        sunReach: 0.3,
        floor: 0.3,
        gain: 1.0,
        keyK: 0.4,
        lift: 1.25,
        key: (x, y, z) => [
          [0.3, 0, 0],
          [-0.4, 0, 0.3],
          [0.5, -0.3, -0.4],
        ],
      },
    },
  };
}
/*                                                                                                                 */
export function reserve(K, kind, zone, L) {
  const S = specs(L)[kind];
  const have = new Set(
    [...K.b].filter(([n, g]) => g.ni && n.endsWith('#' + zone)).map(([n]) => n.slice(0, -zone.length - 1)),
  );
  const z0 = K.zone,
    f0 = K.fill,
    r0 = K.remap;
  K.zone = zone;
  K.fill = S.fill;
  K.remap = null;
  const p = k.G.xfP(S.F, S.hide);
  for (const n of MORE.map((m) => m + '#' + S.fill))
    if (!have.has(n)) {
      k.box(K.g(n.split('#')[0]), 0.001, 0.001, 0.001, p);
      have.add(n);
    }
  K.zone = z0;
  K.fill = f0;
  K.remap = r0;
}
function levelsOf(kind, S, base, around, sun) {
  const str = formStrength(),
    ck = kind + str + (S.key || '') + sun.map((v) => v.toFixed(2));
  let L = cache.get(ck);
  if (L) return L;
  const A = __around(S, around),
    ik = __ik(kind, S, A, str);
  L = __G.take(
    'interior',
    ik,
    () => ({ kind, W: S.W || null, A, sun, str, satin: satinNow(), fx: k.FX }),
    () =>
      Array.from(
        buildLevels(S.gen, {
          F: S.F,
          fill: S.fill,
          remap: S.remap,
          e: INTERIOR[kind].e,
          bake: { ...S.bake, sun: k.norm(sun) },
          around: A,
          name: 'ship-' + kind,
          str,
          levels: INTERIOR[kind].levels,
        }),
      ),
    { hint: { sun }, sun: __print(sun) },
    __print(sun),
  );
  cache.set(ck, L);
  (globalThis.__shipInterior ||= {})[kind] = {
    ms: Math.round(L.ms),
    tris: L.map((m) => m.triangles),
    base: base.triangles,
  };
  return L;
}
function mapped(base, d) {
  const ids = new Map(base.parts.map((p, i) => [keyOf(p.name), i]));
  const remap = d.parts.map((p) => {
    const i = ids.get(keyOf(p.name));
    if (i === undefined) {
      console.warn('ship: no base part for', p.name);
      return 0;
    }
    return i;
  });
  return { mesh: { ...d.mesh, partIds: d.mesh.partIds.map((v) => remap[v]) }, remap };
}
export function withInterior(base, kind, mode, around, L) {
  if (!base) return base;
  const S = specs(L)[kind],
    E = INTERIOR[kind].errors;
  if (mode === 'show' || typeof mode === 'number') {
    const d = levelsOf(kind, S, base, around, S.sun)[mode === 'show' ? 0 : Math.min(E.length - 1, mode)],
      { mesh, remap } = mapped(base, d);
    const parts = d.parts.map((p, i) => ({
      ...base.parts[remap[i]],
      id: i,
      start: p.start,
      count: p.count,
      bounds: p.bounds,
    }));
    return {
      ...base,
      name: base.name + '-dense',
      mesh: { ...mesh, partIds: d.mesh.partIds },
      parts,
      triangles: d.triangles,
      bounds: d.bounds,
      meta: { ...base.meta },
    };
  }
  if (__G.active()) {
    const A = __around(S, around),
      str = formStrength();
    __G.early('interior', __ik(kind, S, A, str), (h) => ({
      kind,
      W: S.W || null,
      A,
      sun: h.sun,
      str,
      satin: satinNow(),
      fx: k.FX,
    }));
  }
  base.dense = {
    name: base.name,
    reach: 0.1,
    far: 'last',
    team: 'owner',
    keepSmall: true,
    shadow: 'same',
    hold: INTERIOR[kind].hold,
    zoom: 3,
    maxTriangles: 900000,
    build: (info) => {
      const v = (info?.views || []).find((q) => q.shot === S.shot && q.sun?.length === 3),
        sun = v ? invD(S.F, v.sun) : S.sun;
      const L = levelsOf(kind, S, base, around, sun);
      if (info?.views?.length) cache.clear();
      return { levels: L.map((d, i) => ({ ...mapped(base, d).mesh, error: E[i] })) };
    },
  };
  base.dense = x13drooms.extend(base.dense, base, kind, S, INTERIOR[kind]);
  return base;
}
