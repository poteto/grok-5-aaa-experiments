import { X, makeRng, add, sub } from './kit.js';
import { groundH, roofAt } from '../layout.js';
import { Obj, Scene, seat, settle, onGround, cachedH, weld } from './props-geo.js';
import * as T from './props-tools.js';
import * as W from './props-work.js';
import * as S_ from './props-site.js';
import { PLACEMENTS, floorH } from './props-layout.js';
const { mk, potShape } = T;
const shape = (o) => potShape(o.R || 0.1, o.H || (o.R || 0.1) * (o.kind === 'long' ? 2.3 : 1.85), o);
export const LIBRARY = {
  bench: W.bench,
  staging: W.staging,
  underStage: W.underStage,
  basket: W.basket,
  tray: W.tray,
  crate: W.crate,
  urn: W.urn,
  cluster: W.cluster,
  can: T.can,
  mug: T.mug,
  sack: T.sack,
  trowel: T.trowel,
  fork: T.fork,
  dibber: T.dibber,
  secateurs: T.secateurs,
  twine: (r, o) => W.twine(r, o?.tail),
  coil: W.coil,
  pot: (r, o = {}) =>
    mk((q) => {
      onePot(q, r, o);
    }),
  pots: (r, o = {}) =>
    mk((q) => {
      stackOf(q, r, o);
    }),
  label: (r, o = {}) =>
    mk((q) => {
      T.label(q, r, { bury: 0.08, ...o });
      return { fit: 'fixed' };
    }),
  rota: (r, o = {}) =>
    mk((q) => {
      T.rota(q, r, o);
      return { bake: { flat: false } };
    }),
  rootball: (r, o = {}) => W.rootball(r, shape(o)),
  ladder: S_.ladder,
  gardenBench: S_.gardenBench,
  pail: S_.pail,
  limbProp: S_.limbProp,
  heating: S_.heatingRun,
  standpipe: S_.standpipe,
};
function onePot(q, r, o) {
  const S = shape(o);
  let y = 0;
  if (o.saucer) y = T.saucer(q, S.rb / 0.7, r);
  T.pot(q.T(0, y, 0), S, r, { soil: o.socket ? 0.85 : 0, ...o });
}
function stackOf(q, r, o) {
  T.potStack(q, shape({ R: 0.11, ...o }), o.n || 3, r, { seg: 20, ...o });
}
Object.assign(LIBRARY, {
  planting: (r, { g = () => 0 } = {}) => {
    const G = W.group(),
      put = (o, x, z) => G.put('p', o, seat(o, X.trs([x, g(x, z), z], 0), g));
    put(
      mk((q) =>
        T.pot(q, potShape(0.14, 0.25, { kind: 'bell' }), r, {
          q: 0.7,
          soil: 0.85,
          socket: true,
          wet: 0.6,
          chips: 1,
          seg: 24,
        }),
      ),
      0,
      0,
    );
    put(
      mk((q) => T.potStack(q, potShape(0.095, 0.17), 3, r, { seg: 18 })),
      0.255,
      0.02,
    );
    G.o.edit((d, o, k) => {
      if (k !== 'clay') return;
      d[o + 8] *= 0.68;
      d[o + 9] *= 0.54;
      d[o + 10] *= 0.46;
      d[o + 16] = 0;
    });
    G.o.leak([0, g(0, 0), 0], 0.3, 0.5, 'puddle');
    G.o.info.fit = 'fixed';
    G.o.info.bake = { floor: g(0, 0) };
    return G.o;
  },
});
export function place(S, name, xf, rng = makeRng(1), opts = {}) {
  const make = LIBRARY[name];
  if (!make) throw new Error('unknown prop ' + name);
  const g = opts.ground || S.ground,
    local = S_.localGround(xf, g);
  const o = make(rng, { g: local, ground: local, ...opts });
  let fit = opts.fit || o.info.fit || 'drop';
  if (name === 'gardenBench') return emit(S, opts.id || name, o, S_.seatBench(o, xf, g), opts.keep);
  if (name === 'ladder') return emit(S, opts.id || name, o, S_.leanLadder(o, xf, g, opts));
  let F = xf;
  if (fit === 'tilt') {
    F = seat(o, onGround(xf[3], xf[11], opts.r || 0.12, Math.atan2(xf[2], xf[0]), g, opts.lean ?? 0.8), g, 0.03);
  } else if (fit === 'drop') F = seat(o, xf, g);
  else if (fit === 'settle') F = settle(o, xf, g, { ax: 0.3, az: 0.5, ...opts.settle });
  if (opts.sink) F[7] -= opts.sink;
  return emit(S, opts.id || name, o, F, opts.keep);
}
function emit(S, name, o, F, keep) {
  const it = S.put(name, o, F, { bake: o.info.bake !== false, keep });
  if (o.info.boxes)
    it.boxes = o.info.boxes.map(([a, b]) => {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < 8; i++) {
        const p = X.apply(F, [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k]);
          hi[k] = Math.max(hi[k], p[k]);
        }
      }
      return [...lo, ...hi];
    });
  return it;
}
export function placeRow(S, row) {
  if (row.off) return null;
  const { prop, at, yaw = 0, rx = 0, rz = 0, seed = 1, off, ...o } = row,
    rng = makeRng(seed);
  const y = at.length === 3 ? at[1] : S.ground(at[0], at[1]),
    [x, z] = at.length === 3 ? [at[0], at[2]] : at;
  if (at.length === 3 && !o.fit) o.fit = 'fixed';
  delete o.hose;
  if (prop === 'limbProp' && o.top !== undefined) o.h = o.top - y;
  if (prop === 'basket') o.hang = roofAt(x, z) - y;
  const it = place(S, prop, X.trs([x, y, z], yaw, 1, rx, rz), rng, { ...o, id: row.id || prop });
  if (row.hose)
    emit(
      S,
      'hose',
      S_.hose(X.apply(it.xf, it.info.out), X.applyDir(it.xf, [1, 0, 0]), row.hose, S.ground),
      X.identity(),
    );
  return it;
}
export function build(rows = PLACEMENTS, off = []) {
  const S = new Scene('props', cachedH(floorH, 0.025));
  for (const r of rows) if (!off.includes(r.id || r.prop)) placeRow(S, r);
  return S;
}
export function pack(S) {
  for (const k in S.parts.m) if (k !== 'leaf') weld(S.parts.m[k], k === 'wood' || k === 'rope' || k === 'paint');
  return S;
}
export function generate(rng, opts = {}) {
  return pack(build(PLACEMENTS, opts.off)).parts.done();
}
