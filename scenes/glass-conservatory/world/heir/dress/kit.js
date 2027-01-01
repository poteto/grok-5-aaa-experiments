import { Mesh, X, makeRng, add, sub, norm } from '../../gen/kit.js';
import { Obj, bake, seat, settle, TAU } from '../../gen/props-geo.js';
import { Sprays } from '../../sprays/kit.js';
import * as P from './pieces.js';
import * as Gd from './goods.js';
import { lyingSack, standSack } from './sacks.js';
import { Green } from './green.js';
import { trowel, fork, secateurs, dibber, mug, can } from '../../gen/props-tools.js';
import { tray, twine, coil } from '../../gen/props-work.js';
import { pail } from '../../gen/props-site.js';

export const MAKE = {
  ...P,
  lyingSack,
  standSack,
  riddle: Gd.riddle,
  spade: Gd.spade,
  halfPot: Gd.halfPot,
  longCan: Gd.longCan,
  hat: Gd.hat,
  seedTray: Gd.seedTray,
  trowel,
  fork,
  secateurs,
  dibber,
  mug,
  can,
  tray,
  twine,
  coil,
  pail,
};

const BOARDED = new Set(['crate', 'trestle', 'bin', 'caisse', 'tray']);

export const aimX = (dx, dz) => Math.atan2(-dz, dx);

export const aimZ = (dx, dz) => Math.atan2(dx, dz);

export class Yard {
  constructor(N, seed = 1871) {
    this.r = makeRng(seed);
    this.G = new Green(N, this.r);
    this.groups = [];
    this.cache = new Map();
    this.count = 0;
    this.litter = [];
  }
  make(kind, args = [], key) {
    if (key && this.cache.has(key)) return this.cache.get(key);
    const o = MAKE[kind](this.r, ...args);
    if (o.info.bake !== false) bake(o, o.info.bake || {});
    if (o.m.wood && !BOARDED.has(kind)) {
      o.m.bent = o.m.wood;
      delete o.m.wood;
    }
    if (key) this.cache.set(key, o);
    return o;
  }
  group(name, x, z, yaw, fn, o = {}) {
    const F = X.trs([x, o.y || 0, z], yaw),
      obj = new Obj(),
      G = this.G,
      Y = this;
    const l0 = G.leaf.n,
      s0 = G.K.sprays,
      k0 = G.K.count,
      i0 = G.leaf.ni,
      feet = [];
    const W = (p) => X.apply(F, p);
    const g = {
      r: this.r,
      G,
      F,
      W,
      obj,
      put(kind, args, px, pz, q = {}) {
        const it = typeof kind === 'string' ? Y.make(kind, args, q.key) : kind;
        let f = X.trs([px, q.y || 0, pz], q.yaw ?? Y.r() * TAU, q.s || 1, q.rx || 0, q.rz || 0);
        if (q.lie) f = settle(it, f, () => q.y || 0, { ax: 0.3, az: 0.5 });
        else if (q.rx || q.rz) f = seat(it, f, () => q.y || 0);
        if (q.sink) f[7] -= q.sink;
        obj.add(it, X.mul(F, f));
        Y.count++;
        const b = it.bounds(f),
          top = W(X.apply(f, [0, it.info.top || 0, 0]));
        if (!q.y && q.foot !== false && b.mx[1] > 0.08) {
          const c = W([(b.mn[0] + b.mx[0]) / 2, 0, (b.mn[2] + b.mx[2]) / 2]);
          feet.push([c[0], c[2], Math.max(b.mx[0] - b.mn[0], b.mx[2] - b.mn[2]) / 2, b.mx[1]]);
        }
        return {
          it,
          f: X.mul(F, f),
          top,
          r: (it.info.r || 0.1) * (q.s || 1),
          h: b.mx[1],
          at: (p) => W(X.apply(f, p)),
          local: f,
        };
      },
      pot(crop, R, px, pz, q = {}) {
        const v = g.put('clayPot', [R, q], px, pz, q);
        if (crop) G.plant(crop, v.top, q.k ?? 1, q.turn);
        if (q.tally)
          g.put('tally', [], px + R * 0.4, pz + R * 0.5, {
            y: (q.y || 0) + v.it.info.top,
            yaw: q.tally === true ? 0 : q.tally,
            key: 'tally',
          });
        return v;
      },
      vessel(kind, opt, px, pz, crop, q = {}) {
        const v = g.put(kind, [opt], px, pz, q),
          t = v.top;
        if (crop) G.plant(crop, t, q.k ?? 1, q.turn);
        const under = q.under ?? ['fernD', 'fern', 'maiden'],
          n = q.n ?? 3;
        for (let i = 0; i < n && under.length; i++) {
          const a = (i / n) * TAU + Y.r();
          G.plant(
            under[i % under.length],
            [t[0] + Math.cos(a) * v.r * 0.55, t[1], t[2] + Math.sin(a) * v.r * 0.55],
            q.uk ?? 0.9,
          );
        }
        if (q.trail !== 0)
          G.trail([t[0], t[1] + 0.03, t[2]], v.r * 1.08, q.trail ?? 7, q.tl ?? 0.4, {
            pal: q.ivy ? G.P.ivy : G.P.trail,
            floor: F[7],
            ...(q.arc ? { arc: q.arc } : {}),
          });
        if (q.cushion !== false) G.cushion(t, v.r * 0.95, 90);
        return v;
      },
      tray(px, pz, q = {}) {
        const W_ = q.W || 0.4,
          D = q.D || 0.28,
          v = g.put('tray', [{ W: W_, D, H: 0.075, fill: q.empty ? 'empty' : 'bare', q: 0.6, aged: q.aged }], px, pz, {
            yaw: 0,
            ...q,
          });
        if (!q.empty && !q.bare)
          G.seedlings(v.f, W_ / 2 - 0.015, D / 2 - 0.015, 0.058, { s: q.sk || 1, step: q.step || 0.045, gap: q.gap });
        return v;
      },
      lean(kind, args, a, b, roll = 0) {
        const it = Y.make(kind, args),
          f = X.alignY(norm(sub(b, a)), a, roll);
        obj.add(it, X.mul(F, f));
        Y.count++;
        return it;
      },
      plant(crop, p, k = 1, yaw) {
        G.plant(crop, W(p), k, yaw);
      },
      litter(px, pz, R, n, fam, q = {}) {
        const c = W([px, 0, pz]);
        Y.litter.push({ x: c[0], z: c[2], y: c[1] + (q.y || 0), R, n, fam, g: Y.groups.length, ...q });
      },
    };
    fn(g);
    const parts = [];
    for (const [mat, m] of Object.entries(obj.m))
      if (m.ni)
        parts.push(mat === 'bent' ? { mat: 'wood', bent: true, geometry: m.build() } : { mat, geometry: m.build() });
    this.groups.push({
      name,
      at: [x, o.y || 0, z],
      parts,
      leaf: [l0, G.leaf.n, i0, G.leaf.ni],
      spray: [s0, G.K.sprays, k0, G.K.count],
      feet,
      ...o,
    });
    return g;
  }
  done() {
    return {
      groups: this.groups,
      leaf: this.G.leaf.build(),
      rec: this.G.K.records(),
      litter: this.litter,
      count: this.count,
    };
  }
}
