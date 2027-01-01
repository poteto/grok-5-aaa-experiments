import { CRUST, CRUST_WGSL, CRUST_EDITS, bakeCrust } from './crust.js';
import { CONTACT_WGSL, CONTACT_EDITS, createContact } from './contact.js';
import { TRAIL, layTrail } from './trail.js';
import { trimSnow } from '../performance/snowtrim.js';

export const PARTS = { crust: false, trail: {}, contact: {}, landing: false };
const part = (O, k) => {
  const v = O['pw' + k[0].toUpperCase() + k.slice(1)] ?? PARTS[k];
  return v === true ? {} : v || null;
};
export const FLOATS = 76;

export function powderZones(O, impact) {
  const tr = part(O, 'trail'),
    ld = part(O, 'landing');
  if (!tr && !ld) return [];
  const I = impact?.position || [0, 0, 0];
  return [
    I[0],
    I[2],
    impact ? (tr?.keepR ?? TRAIL.keepR) : 0,
    ld ? (ld.soft ?? LANDING.soft) : 0,
    tr ? (tr.soft ?? 0.85) : 0,
  ];
}
export const LANDING = { soft: 0.55 };

export function powderGround(cache, { W, fox, height, t1, seed, route, O, makeCache }) {
  const tr = part(O, 'trail');
  if (!tr) return cache;
  let feet = null;
  try {
    if (W.physics.feet?.(0)?.[0]?.sole) feet = (t) => W.physics.feet(t);
  } catch {}
  try {
    return layTrail(cache, {
      feet,
      height,
      t0: -0.5,
      t1,
      seed,
      impact: fox.impact,
      route,
      fwdAt: (t) => fox.evaluate(t).fwd || [1, 0, 0],
      makeCache,
      params: tr,
    });
  } catch (e) {
    console.warn('powder trail failed', e?.stack || e);
    return cache;
  }
}

const splice = (src, fn, edits) => {
  if (!edits.every(([a]) => src.includes(a))) {
    console.warn('powder splice skipped', edits.find(([a]) => !src.includes(a))[0]);
    return src;
  }
  for (const [a, b] of edits) src = src.replace(a, () => b);
  return src.replace('@fragment fn fs(', () => fn + '@fragment fn fs(');
};
export function powderShade({ device, shader, W, T, O, seed, sun, impact, tp }) {
  const cr = part(O, 'crust'),
    ct = part(O, 'contact'),
    tr = part(O, 'trail');
  const C = cr ? { ...CRUST, ...cr } : null,
    CK = Object.keys(CRUST);
  const K = ct
    ? createContact(W, T, impact, tr?.keepR ?? TRAIL.keepR, tp, 44, {
        ...(!tr && { trailSoft: 0 }),
        ...(part(O, 'landing') && { pitSoft: part(O, 'landing').soft ?? LANDING.soft }),
        ...ct,
      })
    : null;
  W.tunables ||= {};
  if (C) W.tunables.crust = C;
  if (K) W.tunables.contact = K.params;
  return {
    tex: C ? bakeCrust(device, shader, seed * 31 + 7, sun) : null,
    code(src) {
      if (!C && !K) return src;
      if (O.snowTrim !== false) src = trimSnow(src);
      if (C) src = splice(src, CRUST_WGSL, CRUST_EDITS);
      if (K) src = splice(src, CONTACT_WGSL, CONTACT_EDITS);
      return src;
    },
    update(t) {
      if (C) for (let i = 0; i < 8; i++) tp[36 + i] = C[CK[i]];
      K?.update(t);
    },
  };
}
