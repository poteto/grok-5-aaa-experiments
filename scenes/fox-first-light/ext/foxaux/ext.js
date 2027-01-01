import { live as eyes } from './eyes-live.js';
import { live as ears } from './ears-live.js';
import { live as muzzle } from './muzzle-live.js';
import { groomLive as groom, coatLive } from './furmods-live.js';
import { live as pelt } from './pelt-live.js';
import { live as brush } from './brush-live.js';
import { live as shade } from './shade-live.js';
import { live as lod } from './lod-live.js';
import { live as rig } from './rig-live.js';
import * as ship from './rig-ship.js';
import { MORE } from './rig-more-live.js';
const ALL = [
  ['rig', rig],
  ['eyes', eyes],
  ['ears', ears],
  ['muzzle', muzzle],
  ['groom', groom],
  ['pelt', coatLive(pelt)],
  ['brush', coatLive(brush)],
  ['shade', coatLive(shade)],
  ['lod', coatLive(lod)],
].filter(([, l]) => l);
for (const [name, l, always] of MORE)
  if (l && !ALL.some(([n]) => n === name)) ALL.splice(ALL.length - 1, 0, [name, always ? l : coatLive(l)]);
let L = ALL;
const H = { name: 'foxaux', order: 10 };
const warned = new Set();
const oops = (n, k, e) => {
  const id = n + '.' + k;
  if (warned.has(id)) return;
  warned.add(id);
  const s = `[foxaux] ${id}: ${e?.stack || e}`;
  console.error(s);
  globalThis.__foxInst?.current?.world?.foxbody?.S?.err?.push(s);
};
const has = (k) => ALL.some(([, l]) => l[k]);
H.prepare = (P, spec, I) => {
  const fx = spec?.fx?.foxaux;
  L = fx ? ALL.filter(([n]) => !fx.off?.includes(n)) : [];
  for (const [n, l] of L)
    if (l.prepare)
      try {
        l.prepare(P, spec, I);
      } catch (e) {
        oops(n, 'prepare', e);
      }
  for (const k of ['pose', 'after', 'uniforms', 'inertia', 'frame', 'tufts'])
    if (has(k)) {
      if (L.some(([, l]) => l[k] && (!l.needs || l.needs(k)))) H[k] = W[k];
      else delete H[k];
    }
};
const W = {};
for (const k of ['rig', 'attach', 'uniforms', 'inertia', 'frame'])
  if (has(k))
    W[k] = (...a) => {
      for (const [n, l] of L)
        if (l[k])
          try {
            l[k](...a);
          } catch (e) {
            oops(n, k, e);
          }
    };
if (has('code'))
  W.code = (c, label, user) => {
    for (const [n, l] of L)
      if (l.code)
        try {
          c = l.code(c, label, user) || c;
        } catch (e) {
          oops(n, 'code', e);
        }
    return c;
  };
for (const k of ['pose', 'after'])
  if (has(k))
    W[k] = (m, t, s, I) => {
      for (const [n, l] of L)
        if (l[k])
          try {
            m = l[k](m, t, s, I) || m;
          } catch (e) {
            oops(n, k, e);
          }
      return m;
    };
if (has('tufts'))
  W.tufts = (tv, t, I) => {
    let any = false;
    for (const [n, l] of L)
      if (l.tufts)
        try {
          if (l.tufts(tv, t, I)) any = true;
        } catch (e) {
          oops(n, 'tufts', e);
        }
    return any;
  };
Object.assign(H, W);
(globalThis.__foxHooks ||= []).push(H);
export const ext = {
  name: 'foxaux',
  order: 1070,
  async create(ctx, api) {
    const o = ctx.options || {};
    if (o.foxaux === false || o.foxParts === false || !ctx.world?.foxbody?.fx?.foxaux) return null;
    for (const [n, l] of L)
      if (l.create)
        try {
          await l.create(ctx, api);
        } catch (e) {
          oops(n, 'create', e);
        }
    return null;
  },
};
if (ship.OFF) ext.options = { foxaux: false };
