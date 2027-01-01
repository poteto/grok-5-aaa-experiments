//
//
//
import { installShade, satin, shipOwnsSatin, gearOwned } from './shade.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const off = (v) => v === false || v === 0 || v === 'off' || v === 'false';
export const stats = (globalThis.__lodhard ||= { shots: {} });
const shared = (globalThis[Symbol.for('lodhard.shared')] ||= { dressed: new WeakSet(), finished: new WeakSet() }),
  { dressed, finished } = shared;
export { dressed };

/*                                                          */
let SET = {};
/*                                                               */
async function settings() {
  try {
    SET =
      (await import(import.meta.url.includes('/host/') ? '../registry.js' : '../../host/registry.js')).SETTINGS || {};
  } catch {
    SET = {};
  }
  return SET;
}
export function options(C) {
  const G = globalThis.__cfg || {};
  const O = {
    ...(globalThis.__dense?.cfg?.hard || {}),
    ...(typeof G.dense === 'object' && G.dense ? G.dense : {}),
    ...(G.denseHard && typeof G.denseHard === 'object' ? G.denseHard : {}),
  };
  //
  const duller =
    G.mirror?.duller === true ||
    [
      G.alt,
      C?.alt,
      G.outside?.alt,
      G.outside?.parts?.alt,
      C?.cfg?.alt,
      G.skinAlt,
      G.skin?.alt,
      C?.cfg?.skin?.alt,
      G.mirror?.alt,
      G.outside?.mirror?.alt,
      G.config?.alt,
      SET.alt,
      SET.parts?.alt,
      SET.skin?.alt,
      SET.mirror?.alt,
    ]
      .flatMap((a) =>
        Array.isArray(a)
          ? a
          : typeof a === 'string'
            ? a.split(/[,+\s]+/)
            : a && typeof a === 'object'
              ? Object.keys(a).filter((k) => a[k])
              : [],
      )
      .some((a) => /^\s*(alt-)?duller\s*$/i.test(String(a)));
  const sk = off(O.satin) || off(G.denseSatin) ? 0 : +(O.satin ?? G.denseSatin ?? (duller ? 2 : 1));
  O.satinK = sk > 0 ? sk : 0;
  O.shade = { satin: O.satinK, ...(O.shade || {}) };
  return O;
}
/*                                                                      */
export const whole = () => !off((globalThis.__cfg || {}).denseHard);
const clean = (m) => {
  const o = { ...m };
  delete o._norm;
  delete o.dense;
  return o;
};

//
const unpack = (p) => {
  if (!p?.user || p.user[0] >>> 24 !== 47) return null;
  const u = p.user[0] >>> 0,
    c = p.user[1] >>> 0;
  return {
    k: u & 63,
    m: ((u >>> 6) & 63) / 63,
    w: ((u >>> 12) & 63) / 63,
    mode: (u >>> 18) & 63,
    c: [c & 255, (c >>> 8) & 255, (c >>> 16) & 255].map((v) => v / 255),
    r: (c >>> 24) / 255,
  };
};
const b8 = (v, n) => Math.round(clamp(v) * n);
const lum = (c) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];
//
export const HOUSING = [0.07, 0.072, 0.078];

/*                                                                                                               */
export function darken(base, st, tone = HOUSING) {
  const of = (m) => (st ? base.parts[st.wear.get(m)] : base.parts.find((p) => p.name === 'gear-' + m));
  if (base.meta?.finish === 'dark') return null;
  const body = of(st ? st.role.body : 'satin'),
    F = unpack(body);
  if (!F || gearOwned(body) || lum(F.c) < 0.6 || Math.max(...F.c) - Math.min(...F.c) > 0.08) return null;
  //
  if (body.tint && Math.max(...body.tint) < 0.6) return null;
  const set = new Set([body]);
  for (const m of ['slots', 'slots2', 'knurl', 'flute']) {
    const p = of(m);
    const g = unpack(p);
    if (g && !gearOwned(p) && lum(g.c) > 0.55 && Math.max(...g.c) - Math.min(...g.c) < 0.08) set.add(p);
  }
  return base.parts.map((p) => {
    if (!set.has(p)) return { ...p };
    const g = unpack(p),
      k = tone.map((v) => v * (p === body ? 1 : 1.35)),
      r = Math.max(g.r, 0.45),
      mt = Math.min(g.m, 0.7);
    const user = [
      ((47 << 24) | g.k | (b8(mt, 63) << 6) | (b8(Math.min(g.w, 0.4), 63) << 12) | (g.mode << 18)) >>> 0,
      (b8(k[0], 255) | (b8(k[1], 255) << 8) | (b8(k[2], 255) << 16) | (b8(r, 255) << 24)) >>> 0,
    ];
    //
    return {
      ...p,
      user,
      gearFrame: undefined,
      tint: k.map((v) => v / 0.25),
      finish: 'steel',
      finishId: undefined,
      ...(p.fxSurface && typeof p.fxSurface === 'object'
        ? {
            fxSurface: {
              ...p.fxSurface,
              color: k,
              rough: r,
              ...(p.fxSurface.metal !== undefined ? { metal: mt } : {}),
            },
          }
        : {}),
    };
  });
}

export const isTool = (it) =>
  it.model &&
  !Array.isArray(it.model) &&
  it.model.parts &&
  (it.model.meta?.gear === 'pgt' || /^gear-pgt/.test(it.model.name || ''));
const isFit = (it) =>
  it.model && !Array.isArray(it.model) && it.model.parts && /^close-/.test(it.model.meta?.gear || '');
export const tidy = (parts) => {
  for (const p of parts) for (const k of ['finishId', 'gearFrame']) if (p[k] === undefined) delete p[k];
  return parts;
};

/*                                                                                                      */
const plain = new Map();
export async function refinish(C, O, H) {
  const out = [];
  for (const it of C.items) {
    if (isFit(it)) {
      out.push(it);
      continue;
    }
    if (!isTool(it)) continue;
    out.push(it);
    if (dressed.has(it) || O.tone === false) continue;
    const orig = it.model;
    let m = plain.get(orig);
    if (m === undefined) {
      let st = null;
      if (H.study && /-local/.test(orig.name || ''))
        try {
          st = await H.study(orig);
        } catch {}
      const dark = darken(orig, st, O.tone || HOUSING);
      plain.set(orig, (m = dark ? clean({ ...orig, name: orig.name + '-lh', parts: tidy(dark) }) : null));
    }
    if (m) it.model = C._model(m, it.id, it.o);
  }
  return out;
}

/*                                          */
export async function finish(C, O, H = {}) {
  if (!whole() || !C?.items || finished.has(C)) return;
  const skip = globalThis.__cfg?.outside?.skip;
  if (skip && [].concat(skip).join(',').split(',').includes('lod-hard')) return;
  finished.add(C);
  await settings();
  O ||= options(C);
  const rep = (stats.shots[C.shot] ||= {});
  if (O.finish === false) return;
  try {
    const kit = C.kit?.kits?.['lod-hard'];
    const tools = await refinish(C, O, H.study || !kit?.study ? H : { ...H, study: kit.study });
    if (!(O.satinK > 0) || /clay/.test(O.proof || '')) return;
    const list = [...tools];
    for (const b of Object.values(C.built?.soft?.solution?.bags || {}))
      if (b.spec?.unit) {
        const it = C.byId.get('soft.' + b.id);
        if (it) list.push(it);
      }
    //
    //
    const ship = O.ship ?? !shipOwnsSatin(C, SET.from?.ship);
    if (!ship) rep.ship = 'own';
    for (const id of ship ? ['ship-bay', 'ship-unit'] : ['ship-unit']) {
      const it = C.byId.get(id);
      if (it) list.push(it);
    }
    let n = 0;
    for (const it of list) for (const m of [].concat(it.model || [])) if (m?.parts) n += satin(m, O.satinK, ship);
    if (list.length) installShade(O.shade);
    rep.satin = n;
    rep.satinK = O.satinK;
  } catch (e) {
    rep.finish = { error: String(e?.stack || e) };
    console.warn('[outside] lodhard finish: ' + (e?.message || e));
  }
}
