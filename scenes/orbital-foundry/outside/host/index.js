//
import './defaults.js';
import { denseSwitch, denseHook, isDenseName } from './dense.js';
import './onecall.js';
import * as STAGE from '../../stage/shot.js';
const { shot } = STAGE;
import { runModule, fillKit, useKits, fromView } from '../../stage/parts.js';
import { installSurfaces } from '../../adopted/fresh/geo-surf.js';
import { cameraKeys, cameraAt } from '../../stage/camera.js';
import * as LAY from '../layout.js';
import { SLOTS, KITS, SETTINGS } from './registry.js';
import {
  proposalOf,
  rakeSun,
  sunEl,
  proposedSunOf,
  sunOf,
  SHOTS,
  sunDir,
  hatchSun,
  keySun,
  bandSun,
  pickSun,
  fitEarth,
  fitBoth,
  exportedProposal,
  given,
  givenCam,
  strayOf,
  pathStray,
  travelOf,
  partOf,
  evenSun,
  sunOn,
  sight,
  shipInFrame,
} from './shots.js';
import { crewOf, measure } from './crew.js';
import * as rig from './rig.js';
import { autoTag, HULL_FRAME } from './star.js';
import { hookOf } from './shothook.js';
import { skyFor, bridgePasses, steelClaim } from './sky.js';
import * as ROUTE from './route.js';
import { FILM } from './film.js';
//
const STALE = { 'work-2': { crew2: 'astro-a/perf-3' }, work: { at: [12.316, 4.999, 5.585] } }; //

const { L, hull, normal, radius } = LAY;
const { add, sub, mul, madd, norm, cross, dot, len, perp } = rig.v3;
const D = Math.PI / 180;
export const ORDER = ['gear', 'hands', 'ship', 'skin', 'astro', 'soft', 'look'];
const STANDIN = {
  ship: () => import('./standin/ship.js'),
  skin: () => import('./standin/skin.js'),
  astro: () => import('./standin/astro.js'),
  soft: () => import('./standin/soft.js'),
  look: () => import('./standin/look.js'),
};
const CREW = ['astro', 'gear', 'hands', 'soft'];
const REPORT = (globalThis.__outside = { errors: [], shots: {} });
//
const LOOK_DEFAULTS = { 'look/drop-1': { visorTint: [1.0, 0.8, 0.62], visorSat: 0.85, visor: 1.8, visorFloor: 0.03 } };

//
const LIGHT = { exposure: 0.85, rake: 0.1, occReach: 0.5, quality: [24, 36, 72] };
//
const INTERIOR = { exposure: { ev: 0.7 }, look: { ind: 1.3, contrast: 1.0, calm: 0.35, tone: 1.0, planet: 0.3 } };

const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const merge = (a, b) => {
  if (!obj(a) || !obj(b)) return b === undefined ? a : b;
  const o = { ...a };
  for (const k in b) o[k] = merge(a[k], b[k]);
  return o;
};
const names = (v) => (!v ? [] : Array.isArray(v) ? v : String(v).split(/[,+ ]/).filter(Boolean));
const fail = (where, e) => {
  const m = `${where}: ${e?.stack || e}`;
  REPORT.errors.push(m);
  console.error('[outside] ' + m);
};

//
const LAYOUT = { ...L, L };
for (const [k, v] of Object.entries({ hull, normal, radius, LAYOUT: L }))
  Object.defineProperty(LAYOUT, k, { value: v, enumerable: false });

const loaded = new Map();
const load = (k, f) => {
  if (!loaded.has(k)) loaded.set(k, Promise.resolve().then(f));
  return loaded.get(k);
};
const booted = new Set();

function settings() {
  const G = globalThis.__cfg || {},
    q = new URLSearchParams(globalThis.location?.search || '');
  const s = merge(SETTINGS || {}, G.outside || {});
  const e = G.energy ?? (q.has('energy') ? +q.get('energy') : undefined);
  if (e !== undefined) s.energy = L.energies?.[e] ?? +e;
  if (typeof s.energy === 'string') s.energy = L.energies?.[s.energy] ?? 1;
  for (const k of ['ownCam', 'ownSun', 'proposals', 'hold', 'frozen']) if (G[k] !== undefined) s[k] = G[k];
  //
  if (obj(s.hold) && obj(s.hold.hold)) s.hold = s.hold.hold;
  else if (obj(s.hold) && obj(s.hold.shots) && !s.hold.shots.camera) s.hold = s.hold.shots;
  if (G.owncam !== undefined) s.ownCam = G.owncam;
  return s;
}

/*                                                                                                     */
function earthFor(cam, sun, o, last) {
  const f = norm(sub(cam.target, cam.position)),
    r = norm(cross(f, cam.up)),
    u = cross(r, f),
    alt = o.alt ?? 400;
  const ty = Math.tan((cam.fovY * D) / 2);
  //
  //
  const k = Math.max(1, ty / Math.tan(((o.lens ?? 30) * D) / 2)) ** (o.flatten ?? 0.7);
  const t0 = Math.sqrt((6371 + alt) ** 2 - 6371 ** 2) / 6371 / k,
    R = o.radius ?? Math.round(alt / (Math.sqrt(1 + t0 * t0) - 1));
  const dip = Math.acos(R / (R + alt));
  if (o.mirror) o = { ...o, ...fitEarth(cam, o, dip) };
  else if (o.both && last) o = { ...o, ...fitBoth(cam, last, o, dip) };
  const U = rig.turn(u, f, (o.roll || 0) * D),
    e = -dip - Math.atan((o.horizon ?? 0.2) * ty);
  const up = o.up ? norm(o.up) : norm(add(mul(f, Math.sin(e)), mul(U, Math.cos(e))));
  const ex = perp(up, f),
    ez = cross(ex, up);
  //
  let L0 = o.light ? norm(o.light) : sun;
  const el = Math.asin(Math.max(-1, Math.min(1, dot(L0, up)))),
    want = o.sunEl ?? null;
  const h = perp(up, L0),
    a = want != null ? want * D : Math.max(el, (o.minEl ?? 22) * D);
  L0 = norm(add(mul(h, Math.cos(a)), mul(up, Math.sin(a))));
  return { ...o, up, ex, ez, alt, radius: R, sun: L0, center: mul(up, -1), radiusDeg: 90 - dip / D };
}

const camEntry = (dur, camera, sun, focus, held) => ({
  duration: dur,
  camera,
  sun,
  focus,
  held,
  at: (t) => cameraAt(camera, t / dur),
});
/*                                                                                               */
function filmCameras(cfg) {
  const out = {},
    G = globalThis.__cfg || {};
  for (const [id, F] of Object.entries(FILM)) {
    const dur = L.shots?.[id] ?? 5,
      h = cfg.hold?.[id],
      tune = G.stageConfig?.[id] || {},
      own = tune.cam?.fixed || cfg.shots?.[id]?.cam?.fixed;
    const g = givenCam(h?.camera || own || F.camera, { fov: SHOTS[id]?.cam?.fov }, dur);
    if (!g) continue;
    let keys = g.keys;
    if (tune.camera)
      try {
        keys = cameraKeys(tune.camera, dur, { center: [0, 0, 0], radius: 27 });
      } catch {}
    const s = (tune.sun?.length === 3 || tune.sun?.dir ? tune.sun : null) || h?.sun || F.sun;
    out[id] = camEntry(
      dur,
      keys,
      norm(s.dir || s),
      h?.focus || F.focus,
      !!(h?.camera || own || tune.camera || (F.frozen && cfg.frozen !== false)),
    );
  }
  return out;
}
/*                                                     */
function viewsOf(cams, only, n = 8) {
  const out = [];
  for (const [id, c] of Object.entries(cams)) {
    if (only && id !== only) continue;
    for (let i = 0; i <= n; i++) {
      const t = (c.duration * i) / n,
        k = c.at(t);
      const pos = Array.from(k.position);
      out.push({
        shot: id,
        t,
        pos,
        position: pos,
        fwd: norm(sub(k.target, k.position)),
        up: Array.from(k.up),
        target: Array.from(k.target),
        fov: k.fovY,
      });
    }
  }
  return out;
}

export function outside(eid) {
  const V = globalThis.__cfg?.outside?.variants?.[eid],
    id = V?.of || eid;
  const S0 = V ? merge(SHOTS[id], V) : SHOTS[id],
    dur = L.shots?.[id] ?? 5;
  return shot(eid, {
    name: S0.name,
    duration: dur,
    lod: S0.lod,
    layout: LAYOUT,
    bounds: { min: [L.ship.x0, -L.ship.r - 1, -L.ship.r - 4], max: [L.ship.x1, L.ship.r + 2.5, L.ship.r + 4] },
    shot: { near: 0.05 },
    config: { lightingLook: { quality: LIGHT.quality } },
    async build(C) {
      C.shot = id;
      C.id = id;
      const cfg = settings(),
        tune = C.tune || {},
        rep = (REPORT.shots[eid] = { slots: {}, ms: {} });
      const spec = merge(
        S0,
        merge(cfg.shots?.[id] || {}, { cam: tune.cam, sunAt: tune.sunAt, earth: tune.earth, lookCfg: tune.lookCfg }),
      );
      if (spec.cam.solve && spec.sun.solved) spec.sun = { ...spec.sun.solved, ...(cfg.shots?.[id]?.sun || {}) };
      if (tune.sunAt) spec.sun = merge(spec.sun, tune.sunAt);
      //
      for (const o of [V?.cam, cfg.shots?.[id]?.cam, tune.cam])
        if (o?.fixed) spec.cam = { ...spec.cam, fixed: o.fixed };
      //
      //
      const held = cfg.hold?.[id] || null,
        swapped = !!cfg.swapped;
      const S1 = STALE[id],
        stale = S1?.crew2 && cfg.from?.crew2 === S1.crew2 ? S1 : null;
      let listen = !held && cfg.proposals !== false && (!swapped || !!cfg.ownCam) && !stale;
      //
      //
      let FZ =
        !held && spec.frozen && cfg.frozen !== false && !spec.cam.solve && !(swapped && cfg.ownCam)
          ? spec.frozen
          : null;
      const by = FZ && (cfg.from?.['shots/' + id] || cfg.from?.[FZ.by]);
      //
      if (
        FZ?.later &&
        by &&
        by.split('/')[0] === String(FZ.was).split('/')[0] &&
        +(String(by).match(/-(\d+)$/) || [0, 0])[1] >= FZ.later.since
      ) {
        const { since, ...more } = FZ.later;
        FZ = { ...FZ, ...more };
      }
      const fresh = !!FZ && listen && !!by && by !== FZ.was && (FZ.slack ?? 0) > 0;
      if (FZ) {
        rep.frozen = { by: by || null, took: false, open: fresh };
        listen = fresh;
      }
      const fixed0 = FZ ? givenCam(spec.cam.fixed, spec.cam, dur) : null;
      const fits = (g) => {
        if (!g?.keys) return false;
        const t0 = strayOf(g.keys, fixed0.keys, dur),
          slack = FZ.slack,
          aimMax = FZ.aim ?? slack * 1.5;
        //
        const d = FZ.retime ? pathStray(g.keys, fixed0.keys, dur, slack / aimMax) : t0;
        //
        const ov =
            FZ.over && (FZ.retime ? pathStray(g.keys, FZ.over, dur, slack / aimMax) : strayOf(g.keys, FZ.over, dur)),
          far = (q) => q.pos + q.aim + q.fov * 0.05;
        //
        const old = FZ.before && strayOf(g.keys, FZ.before, dur);
        const stale = (!!ov && far(ov) < far(d)) || (!!old && old.pos < 0.01 && old.aim < 0.015 && t0.pos > 0.03);
        const lens = (q) => q.fov <= (FZ.fov ?? 3) + (FZ.fov ? 0.05 : 0) && q.roll <= (FZ.roll ?? 5);
        let ok = !stale && d.pos <= slack + 0.01 && d.aim <= aimMax + 0.01 && lens(d);
        //
        const W = FZ.swing;
        if (!ok && !stale && W?.path) {
          const u = W.from / dur,
            a0 = pathStray(partOf(g.keys, 0, u), fixed0.keys, dur, slack / aimMax),
            a1 = pathStray(partOf(g.keys, u, 1), W.path, dur, W.slack / W.aim);
          const share = travelOf(g.keys, u, 1) / Math.max(1e-6, travelOf(W.path, W.over ?? 0.5, 1));
          if (
            a0.pos <= slack + 0.01 &&
            a0.aim <= aimMax + 0.01 &&
            lens(a0) &&
            a1.pos <= W.slack &&
            a1.aim <= W.aim &&
            lens(a1) &&
            share <= (W.most ?? 0.85)
          ) {
            ok = true;
            rep.frozen.swing = { ...a1, share: +share.toFixed(2) };
          }
        }
        //
        const same = t0.pos < 0.003 && t0.aim < 0.003 && t0.fov < 0.02 && t0.roll < 0.3;
        Object.assign(rep.frozen, { stray: d, took: ok && !same, same, ...(stale ? { stale } : {}) });
        if (!ok && !stale)
          console.warn(
            `[outside] ${id}: ${by} moves the frozen camera ${d.pos} m (aim ${d.aim} m, lens ${d.fov}°, roll ${d.roll}°); keeping the frozen one`,
          );
        return ok && !same;
      };
      const sunFits = (s) => {
        if (!s || !FZ) return s;
        const a = Math.acos(Math.max(-1, Math.min(1, dot(norm(s), norm(spec.sun.dir))))) / D;
        rep.frozen.sun = +a.toFixed(2);
        return FZ.sun > 0 && a > 0.1 && a <= FZ.sun ? s : null;
      };
      if (obj(held?.focus) && held.focus.center) {
        const f = { radius: 2.5, ...held.focus };
        spec.focus = () => f;
      }
      if (held?.camera) spec.cam = { ...spec.cam, fixed: held.camera, solve: false };
      if (!listen) spec.cam = { ...spec.cam, proposed: false };
      if (held?.sun) spec.sun = { ...spec.sun, dir: held.sun, lit: undefined, az: undefined, hatch: false };
      const earth0 = spec.earth;
      if (held?.earth) spec.earth = { ...spec.earth, ...held.earth };
      //
      if (
        cfg.from?.look === 'look/drop-2' &&
        cfg.fallback !== false &&
        spec.subject &&
        !names(cfg.star).includes('steel')
      ) {
        spec.earth = { mirror: 0.25, give: [0.12, 15], flatten: 1.3, ...spec.earth };
        spec.cam = { ...spec.cam, mirror: spec.earth };
      }
      const energy = tune.parts?.energy ?? tune.energy ?? cfg.energy ?? L.energy ?? 1;
      const DN = denseSwitch();
      //
      //
      const ALT = globalThis.__cfg?.alt ?? cfg.alt,
        ownAlt = ALT === 'duller' ? { alt: ALT } : {};
      const base = {
        energy,
        duration: dur,
        dur,
        ...ownAlt,
        formStrength: DN.strength ?? 1,
        ...(DN.on ? {} : { dense: false }),
        ...(cfg.ownCam ? { ownCam: true } : {}),
        ...(cfg.parts || {}),
        ...(tune.parts || {}),
      };
      //
      C.cameras = REPORT.cameras ||= filmCameras(cfg);
      globalThis.__filmCameras = C.cameras;
      C.camHeld = !!(held?.camera || FZ || tune.camera);
      C.dense = { ...DN, views: viewsOf(C.cameras, id), allViews: () => viewsOf(C.cameras) };
      C.route = ROUTE.ROUTE?.shots?.[id] || null;
      C.film = ROUTE.ROUTE || null;
      //
      if (held && C.route && C.cameras[id]) {
        const e = C.cameras[id];
        C.route = {
          ...C.route,
          camera: {
            ease: e.camera.ease || 'linear',
            keys: e.camera.keys.map((q) => ({
              t: q.u * dur,
              position: q.position,
              target: q.target,
              up: q.up,
              fov: q.fovY,
            })),
          },
          sun: e.sun,
          focus: e.focus,
        };
        C.film = { ...C.film, shots: { ...C.film.shots, [id]: C.route } };
      }
      C.filmSky = skyFor(eid);
      C.cfg = { ...base };
      C.alt = ALT ?? null;
      C.energy = energy;
      C.dur = dur;
      rep.energy = energy;
      rep.duration = dur;
      Object.assign(C, {
        hull,
        normal,
        radius,
        rig,
        mods: {},
        slots: {},
        crew: null,
        outside: true,
        hullFrame: HULL_FRAME,
      });
      //
      C.star = names(cfg.star).filter((k) => !names(cfg.starOff).includes(k));
      for (const k of names(cfg.starOff)) C.fxKit = { ...C.fxKit, [k]: false };
      if (cfg.fxKit) C.fxKit = merge(C.fxKit || {}, cfg.fxKit);
      if (spec.fxKit) C.fxKit = merge(C.fxKit || {}, spec.fxKit);
      C.standin = (k) => C.slots[k] === 'standin';
      C.live = (k) => C.slots[k] === 'live';
      const only = names(cfg.only),
        skip = names(cfg.skip),
        stub = names(cfg.stub);
      const order = [...ORDER.slice(0, -1), ...Object.keys(SLOTS).filter((k) => !ORDER.includes(k)), 'look'];
      const wanted = (k) =>
        !skip.includes(k) &&
        (!only.length || only.includes(k) || (k === 'look' && !cfg.bare)) &&
        !(isDenseName(k) && (!DN.on || foreign(cfg.from?.[k])));
      //
      const B = { center: [0, 0, 0], radius: 27 };
      const fixedSun = tune.sun?.length === 3 || !!tune.sun?.dir;
      const want = tune.sun?.length === 3 ? norm(tune.sun) : tune.sun?.dir ? norm(tune.sun.dir) : sunDir(spec.sun);
      const aimSun = (crew, cam) => {
        if (fixedSun) return want;
        const at = spec.sun.at ?? 0.5,
          sc = cam && cam(dur * at, at);
        if (cam && crew?.ids?.length && spec.sun.lit) {
          const who = spec.subject || ['A'],
            at = spec.focus(crew, dur).center,
            e = evenSun(cam, spec.sun, at, crew, dur, who);
          let h = hatchSun(e.dir, crew, dur, spec.sun);
          //
          if (h?.turned && e.lit) {
            const l = sunOn(cam, crew, dur, who, h.dir);
            if (Math.min(...Object.values(l)) < Math.min(...Object.values(e.lit)) - 0.08)
              h = { dir: e.dir, lit: h.lit, inside: true, kept: true };
            else e.lit = l;
          }
          rep.hatch = h;
          rep.lit = e.lit;
          return h ? h.dir : e.dir;
        }
        const w =
          cam && spec.sun.az != null
            ? pickSun(sc, spec.sun, crew ? spec.focus(crew, dur).center : null, crew, dur, spec.subject || ['A'])
            : cam && spec.sun.band != null
              ? bandSun(sc, spec.sun.band, spec.sun.slide)
              : cam
                ? keySun(want, sc, spec.sun.key)
                : want;
        const h = hatchSun(w, crew, dur, spec.sun);
        rep.hatch = h;
        return h ? h.dir : w;
      };
      //
      const rake = spec.sun.rake === false ? false : (cfg.rake ?? spec.sun.rake ?? [15, 35]),
        raked = (s) => (rake && spec.sun.site != null ? rakeSun(s, spec.sun.site, rake) : s);
      let camFn = spec.build(spec.cam, null, dur),
        sun = aimSun(null, camFn);
      const frameNow = () => {
        const keys = !tune.camera && camFn.keys ? camFn.keys : cameraKeys(tune.camera || camFn, dur, B, C),
          mid = cameraAt(keys, 0.5);
        C.over = {
          ...(C.over || {}),
          camera: keys,
          sun: { dir: sun, strength: spec.sun.strength ?? 1.25, clamp: false },
        };
        const ec = spec.earth.at != null ? cameraAt(keys, spec.earth.at) : mid,
          last = cameraAt(keys, 1);
        C.earth = earthFor(ec, sun, spec.earth, last);
        //
        if (held?.earth?.up && Object.keys(held.earth).length === 1 && !spec.earth.mirror) {
          const e = earthFor(ec, sun, earth0, last);
          if (len(sub(e.up, C.earth.up)) < 1e-9) C.earth = e;
        }
        C.cam = (t) => cameraAt(keys, t / dur);
        C._review();
        return mid;
      };
      frameNow();
      await fillKit(C.kit);
      await STAGE.sinkSurfaces?.();
      openSurfaces();
      //
      const denseKit = (k) => isDenseName(k) || isDenseName(String(cfg.from?.['kit:' + k] || ''));
      const foreign = (t) => swapped && !String(t || '').startsWith('crew/');
      for (const [k, f] of Object.entries(KITS)) {
        if (denseKit(k) && foreign(cfg.from?.['kit:' + k])) continue;
        try {
          await useKits(C, { [k]: await load('kit:' + k, f) });
        } catch (e) {
          fail(`kit ${k}`, e);
        }
      }
      //
      for (const k of order) {
        if (!wanted(k)) {
          C.slots[k] = 'off';
          continue;
        }
        if (SLOTS[k] && !stub.includes(k) && !stub.includes('all')) {
          try {
            C.mods[k] = await load(k, SLOTS[k]);
            C.slots[k] = 'live';
            continue;
          } catch (e) {
            fail(`${k} (import)`, e);
          }
        }
        //
        if (swapped && CREW.includes(k) && !stub.includes(k) && !stub.includes('all')) {
          C.slots[k] = 'off';
          continue;
        }
        if (STANDIN[k]) {
          C.mods[k] = await load('standin:' + k, STANDIN[k]);
          C.slots[k] = 'standin';
        } else C.slots[k] = 'off';
      }
      //
      let early = null,
        earlySun = null;
      if (C.live('astro') && listen && !spec.cam.given) {
        try {
          const m = C.mods.astro,
            args = [id, LAYOUT, dur, energy];
          const two =
            id === 'work-2' && cfg.crew2 !== false && m.acts?.loadCrew2
              ? await load('crew2', () => m.acts.loadCrew2()).catch(() => null)
              : null;
          const mods = [
            [swapped ? null : await hookOf(id), id],
            [two, 'work-2'],
            [m, 'work'],
            [m.acts, 'work'],
          ];
          early = exportedProposal(mods, id, args);
          for (const [q, own] of mods) {
            const v = q?.proposedSun ?? q?.proposedSuns ?? q?.default?.proposedSun;
            if (v == null) continue;
            earlySun =
              own === id ? sunOf(v, id, args) : typeof v === 'object' && v[id] != null ? sunOf(v[id], id, args) : null;
            if (earlySun) break;
          }
          if (early && FZ && !fits(givenCam(early, spec.cam, dur))) early = null;
          if (FZ) earlySun = sunFits(earlySun);
          if (early) {
            const g = spec.build({ ...spec.cam, given: early }, null, dur);
            if (g.keys) {
              camFn = g;
              sun = aimSun(null, camFn);
            }
          }
          if (earlySun && !fixedSun) sun = raked(earlySun);
          if (early || earlySun) frameNow();
        } catch (e) {
          console.warn('[outside] early camera:', e?.message || e);
        }
      }
      //
      const sk = C.live('skin') ? C.mods.skin : null,
        hooks = sk && (sk.shipSkin || sk.default?.shipSkin);
      if (hooks) {
        try {
          if (typeof sk.setup === 'function' && !booted.has('skin')) {
            booted.add('skin');
            await sk.setup(C);
          }
        } catch (e) {
          fail('skin setup', e);
        }
        C.skin = hooks;
      }
      openSurfaces();
      const proposals = {};
      const runOne = async (k, mod, live) => {
        const m = obj(mod.default) ? { ...mod, ...mod.default } : mod;
        const mark = {
          chars: (C.chars || []).length,
          items: C.items.length,
          lamps: C.lamps.length,
          fxs: C.fxs.length,
          raw: C.raw.length,
          later: (C.later || []).length,
          passes: { ...C.passes },
          fxKit: C.fxKit,
        };
        const keep = C.over;
        C.over = { ...keep };
        C.cfg = { ...base, ...(obj(base[k]) ? base[k] : {}), ...(cfg[k] && obj(cfg[k]) ? cfg[k] : {}) };
        if (k === 'ship' && obj(cfg.skin)) C.cfg.skin = cfg.skin;
        if (k === 'ship' && swapped) {
          C.cfg.fitGrips ??= false;
          C.cfg.softUnit ??= false;
        }
        if (k === 'astro' && cfg.crew2 === false) C.cfg.crew2 = false;
        if (k === 'astro' && cfg.fabric === false && !swapped) C.cfg.fabric = false;
        if (k === 'astro' && spec.astro && !swapped) C.cfg = { ...spec.astro, ...C.cfg };
        //
        if (
          k === 'astro' &&
          spec.stage &&
          !swapped &&
          spec.stage[cfg.from?.astro] &&
          C.cfg.variant == null &&
          C.cfg.opt?.variant == null
        )
          C.cfg = { ...spec.stage[cfg.from.astro], ...C.cfg };
        if (k === 'astro' && stale?.astro) C.cfg = { ...stale.astro, ...C.cfg };
        if (k === 'soft' && !swapped) {
          const r = C.crew?.raw || {};
          C.cfg = {
            ...(spec.soft || {}),
            ...(r.standinShot && r.soft === false ? { bags: false } : {}),
            ...(obj(r.softCfg) ? r.softCfg : {}),
            ...C.cfg,
          };
          const bare = (spec.untethered || []).filter((w) => C.crew?.ids.includes(w));
          if (bare.length && Array.isArray(r.contacts) && !C.cfg.contacts && !r.hook) {
            const line = (c) => c && bare.includes(c.tether) && !c.from && !c.local;
            //
            if (!r.contacts.some((c) => line(c) && c.anchor))
              C.cfg.contacts = [...r.contacts.filter((c) => !line(c)), ...bare.map((w) => ({ tether: w, off: true }))];
          }
        }
        if (k === 'look')
          C.cfg = merge(
            merge(
              {
                earth: { radius: C.earth.radius },
                light: { ...LOOK_DEFAULTS[cfg.from?.look], exposure: tune.exposure ?? spec.exposure ?? 0.85 },
              },
              spec.lookCfg || {},
            ),
            C.cfg,
          );
        if (
          ownAlt.alt &&
          (k === 'look' || k === 'skin' || k === 'steel') &&
          C.cfg.alt === ownAlt.alt &&
          cfg[k]?.alt === undefined &&
          base[k]?.alt === undefined
        )
          delete C.cfg.alt;
        if (k === 'look' && V) C.shot = eid;
        C._base = new URL(live ? `../${k}/index.js` : `./standin/${k}.js`, import.meta.url);
        const t0 = performance.now();
        try {
          if (typeof m.setup === 'function' && !booted.has(k)) {
            booted.add(k);
            await m.setup(C);
          }
          const build = m.build || m.prepare || (typeof mod.default === 'function' ? mod.default : null);
          if (build || m.movers || m.createMovers) {
            const wrapped = { ...m, build: build ? async (c) => posed(await build(c)) : () => null };
            delete wrapped.default;
            if (k === 'look' || !cfg.ownCam) delete wrapped.view;
            await runModule(C, wrapped, k);
          } else if (typeof m.extend === 'function')
            (C.later ||= []).push((q, ctx) => m.extend(q, Object.assign(Object.create(ctx), { addFx: C.addFx }), C));
          if (live && k === 'look' && m.view) {
            const v =
              typeof m.view === 'function' ? await m.view({ layout: LAYOUT, shot: id, dur, base: spec }) : m.view[id];
            if (v) Object.assign(C.over, fromView(v));
          }
          const p = {};
          for (const f in C.over) if (C.over[f] !== keep[f]) p[f] = C.over[f];
          proposals[k] = p;
          for (let i = mark.items; i < C.items.length; i++) C.items[i].slot = k;
          C._charHost?.tag(C, mark.chars, k);
          rep.ms[k] = Math.round(performance.now() - t0);
          return { r: C.built[k], mark, passes: Object.keys(C.passes).filter((x) => !(x in mark.passes)) };
        } catch (e) {
          for (const it of C.items.splice(mark.items)) C.byId.delete(it.id);
          C._charHost?.drop(C, mark.chars);
          C.lamps.length = mark.lamps;
          C.fxs.length = mark.fxs;
          C.raw.length = mark.raw;
          if (C.later) C.later.length = mark.later;
          C.passes = mark.passes;
          C.fxKit = mark.fxKit;
          delete C.built[k];
          C.part = undefined;
          throw e;
        } finally {
          C.shot = id;
          C.over = keep;
          C._base = null;
          C.cfg = { ...base };
        }
      };
      const runSlot = async (k) => {
        if (C.slots[k] === 'off') return null;
        if (C.slots[k] === 'live') {
          try {
            return await runOne(k, C.mods[k], true);
          } catch (e) {
            fail(`${id}/${k}`, e);
            if (cfg.strict) throw e;
            if (!STANDIN[k]) {
              C.slots[k] = 'failed';
              return null;
            }
            C.mods[k] = await load('standin:' + k, STANDIN[k]);
            C.slots[k] = 'standin';
            rep.failed = [...(rep.failed || []), k];
          }
        }
        return runOne(k, C.mods[k], false);
      };
      for (const k of order) {
        if (k === 'look') break;
        //
        if (k === 'soft' && C.crew?.raw?.soft === false && !C.crew.raw.standinShot) {
          C.slots.soft = 'off';
          continue;
        }
        const got = await runSlot(k);
        if (k === 'soft' && C.live('soft') && listen && got?.r) {
          //
          const r = got.r;
          let pc = r.proposedCamera?.[id] ?? r.proposedCamera,
            ps = sunOf(r.proposedSun, id);
          if (FZ) {
            if (pc && !fits(givenCam(pc, spec.cam, dur))) pc = null;
            ps = sunFits(ps);
          }
          if (obj(r.focus) && r.focus.center && (!FZ || rep.frozen.took))
            spec.focus = () => ({ radius: 2.5, ...r.focus });
          if (pc || ps) {
            if (pc && spec.cam.proposed !== false) {
              const g = spec.build({ ...spec.cam, given: pc }, C.crew, dur);
              if (g.keys) {
                camFn = g;
                spec.cam = { ...spec.cam, given: pc };
              }
            }
            if (ps && !fixedSun && cfg.proposals !== 'camera') {
              sun = raked(ps);
              rep.sunFrom = 'soft';
            }
            frameNow();
          }
        }
        if (k === 'astro') {
          C.crew = got ? crewOf(got.r, C.mods.astro, C) : null;
          //
          if (
            C.crew &&
            C.live('astro') &&
            L.shift &&
            cfg.reseat !== false &&
            !swapped &&
            !C.crew.raw?.hook &&
            onOldSite(C.crew, dur)
          ) {
            const X = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, L.shift, 0, 0, 1],
              carry = (q) => {
                q.xf = q.xf ? rig.m4mul(X, q.xf) : X;
              };
            C.items.slice(got.mark.items).forEach(carry);
            C._charHost?.carry(C, got.mark.chars, X);
            C.lamps.slice(got.mark.lamps).forEach(carry);
            C.fxs.slice(got.mark.fxs).forEach(carry);
            C.crew = crewOf(got.r, C.mods.astro, C, L.shift);
            rep.reseated = L.shift;
            console.warn(`[outside] ${id}: astro stands on the first layout; moved +${L.shift} m in x`);
          }
          if (got && !C.crew && C.live('astro'))
            console.warn('[outside] astro returned no readable joints(t); cameras frame the layout instead');
          measure(C.crew, got ? C.items.slice(got.mark.items) : [], (it, t) => C._world(it, t), dur);
          rep.measured = C.crew?.measured;
          const up0 = C.earth.up;
          const drop = (who) => {
            const owns = (it, k) => it.id === 'astro.' + k || String(it.id).startsWith('astro.' + k + '.');
            who =
              cfg.keepCast === true
                ? []
                : (who || []).filter(
                    (k) =>
                      C.crew?.ids.includes(k) &&
                      (C.items.slice(got.mark.items).some((it) => owns(it, k)) ||
                        C._charHost?.has(C, got.mark.chars, (it) => owns(it, k))),
                  );
            if (!who.length) return false;
            C._charHost?.drop(C, got.mark.chars, (it) => who.some((k) => owns(it, k)));
            for (let i = C.items.length - 1; i >= got.mark.items; i--) {
              const it = C.items[i];
              if (who.some((k) => owns(it, k))) {
                C.items.splice(i, 1);
                C.byId.delete(it.id);
              }
            }
            rep.left = [...(rep.left || []), ...who];
            C.crew = measure(
              crewOf(got.r, C.mods.astro, C, C.crew.dx, rep.left),
              C.items.slice(got.mark.items),
              (it, t) => C._world(it, t),
              dur,
            );
            return true;
          };
          if (C.crew && C.live('astro')) {
            C.crew.proposal = early;
            C.crew.proposedSun = earlySun;
          }
          //
          if (listen && S1?.at && C.crew && !swapped) {
            const p = proposalOf(C.crew, id)?.position;
            if (p?.length === 3 && len(sub(Array.from(p), S1.at)) < 0.05) {
              listen = false;
              spec.cam = { ...spec.cam, proposed: false };
            }
          }
          rep.performance = C.crew?.raw?.standinShot
            ? 'stand-in'
            : C.crew?.raw?.hook
              ? 'hook'
              : swapped
                ? 'swapped'
                : 'own';
          //
          if (spec.never && C.crew) drop(spec.never);
          //
          if (!(
            C.crew &&
            (C.crew.raw?.hook ||
              swapped ||
              (id === 'work-2' && !stale) ||
              given(spec.cam, C.crew, dur, id) ||
              ((FZ || held) && proposalOf(C.crew, id)))
          ))
            drop(spec.without);
          //
          const stow = () => {
            const s = spec.stow;
            if (
              !s ||
              swapped ||
              cfg.keepCast === true ||
              cfg.stow === false ||
              !C.crew ||
              !L.foot ||
              C.crew.ids.includes(s.user)
            )
              return;
            const at = hull(L.foot.x, L.foot.th, L.foot.h);
            for (let i = 0; i <= 10; i++)
              for (const k of C.crew.ids) {
                const j = C.crew.joints((dur * i) / 10, k);
                if (j && [j.footL, j.footR, j.handL, j.handR].some((p) => p && len(sub(p, at)) < 0.3)) return;
              }
            const its = C.items.filter((it) => it.slot === 'ship' && s.items.includes(it.id));
            //
            const own = (it) => {
              const P = it.model?.mesh?.positions,
                M = C._world(it, 0);
              if (!P?.length || !M) return false;
              for (let i = 0; i < P.length; i += 3 * Math.max(1, Math.floor(P.length / 600))) {
                const x = P[i],
                  y = P[i + 1],
                  z = P[i + 2];
                if (
                  len(
                    sub(
                      [
                        M[0] * x + M[4] * y + M[8] * z + M[12],
                        M[1] * x + M[5] * y + M[9] * z + M[13],
                        M[2] * x + M[6] * y + M[10] * z + M[14],
                      ],
                      at,
                    ),
                  ) > 0.9
                )
                  return false;
              }
              return true;
            };
            if (!its.length || !its.every(own)) return;
            for (const it of its) {
              C.items.splice(C.items.indexOf(it), 1);
              C.byId.delete(it.id);
            }
            rep.stowed = its.map((it) => it.id);
            spec.cam = { ...spec.cam, noIdle: true };
          };
          stow();
          //
          if (FZ && listen && spec.cam.given && C.crew && energy !== 1) {
            const own = proposalOf({ ...C.crew, proposal: null }, id),
              g = own && givenCam(own, spec.cam, dur);
            if (g && fits(g)) spec.cam = { ...spec.cam, given: own };
          }
          camFn = spec.build(spec.cam, C.crew, dur);
          if (FZ && listen && !spec.cam.given && camFn.chosen?.proposed && !fits(camFn)) {
            listen = false;
            spec.cam = { ...spec.cam, proposed: false };
            camFn = spec.build(spec.cam, C.crew, dur);
          }
          if (spec.spare && camFn.chosen?.front >= 2 && drop(spec.spare))
            camFn = spec.build(camFn.chosen.side ? { ...spec.cam, side: camFn.chosen.side } : spec.cam, C.crew, dur);
          const ps =
            listen && !fixedSun && cfg.proposals !== 'camera' && C.live('astro')
              ? sunFits(proposedSunOf(C.crew, id))
              : null;
          //
          const pf = (listen || (held && !held.focus && !swapped && !spec.frozen)) && C.crew?.raw?.proposedFocus;
          if (obj(pf) && pf.center) spec.focus = () => ({ radius: 2.5, ...pf });
          sun = ps ? raked(ps) : aimSun(C.crew, camFn);
          rep.sunFrom = ps ? 'proposed' : held?.sun ? 'held' : FZ ? 'frozen' : 'host';
          if (cfg.ownCam)
            for (const p of Object.values(proposals)) {
              if (p.camera) camFn = p.camera;
              if (p.sun?.dir) sun = p.sun.dir;
            }
          frameNow();
          //
          if (got)
            for (const it of C.items.slice(got.mark.items))
              for (const m of [].concat(it.model))
                for (const p of m?.parts || [])
                  if (
                    p.extra?.length === 4 &&
                    /visor|mirror/i.test(p.name || '') &&
                    [0, 1, 2].every((i) => Math.abs(p.extra[i + 1] - up0[i]) < 1e-5)
                  )
                    p.extra = [p.extra[0], ...C.earth.up];
        }
      }
      if (cfg.ownCam) {
        for (const p of Object.values(proposals)) if (p.camera) camFn = p.camera;
        frameNow();
      }
      const mid = C.cam(dur / 2);
      C.cameras[eid] = camEntry(dur, C.over.camera, sun, spec.focus(C.crew, dur), C.camHeld);
      C.dense.views = viewsOf(C.cameras, eid);
      //
      if (DN.on) {
        const hooks = [
          ...Object.keys(C.mods)
            .filter((k) => C.live(k) && k !== 'look')
            .map((k) => [k, denseHook(C.mods[k], false), `../${k}/index.js`]),
          ...Object.keys(KITS)
            .filter((k) => denseKit(k) && !skip.includes(k))
            .map((k) => [k, denseHook(C.kit.kits?.[k], true), `../kits/${k}/index.js`]),
        ];
        for (const [k, f, at] of hooks) {
          if (!f) continue;
          const t0 = performance.now(),
            lb = C.loadBin,
            url = new URL(at, import.meta.url);
          C._base = url;
          C.loadBin = (q) => C.api.loadBin(new URL(q, url));
          C.cfg = { ...base, ...(obj(base[k]) ? base[k] : {}), ...(obj(cfg[k]) ? cfg[k] : {}) };
          const n0 = C.items.length;
          try {
            const r = await f(C, C.dense);
            if (obj(r) && (r.statics || r.movers)) C.take(posed(r));
          } catch (e) {
            fail(`${id}/dense ${k}`, e);
          } finally {
            for (let i = n0; i < C.items.length; i++) C.items[i].slot ||= k;
            C._base = null;
            C.loadBin = lb;
            C.cfg = { ...base };
          }
          rep.ms['dense:' + k] = Math.round(performance.now() - t0);
        }
      }
      /*lodhard*/ try {
        await (await import('./hardfinish/finish.js')).finish(C);
      } catch (e) {
        console.warn('[outside] lod-hard: ' + (e?.message || e));
      }
      /*/lodhard*/ rep.dense = {
        on: DN.on,
        live: DN.live,
        sources: C.items.reduce(
          (n, it) =>
            n +
            []
              .concat(it.model || [])
              .reduce((a, m) => a + (m?.dense ? 1 : 0) + (m?.parts?.filter?.((p) => p?.dense).length || 0), 0),
          0,
        ),
      };
      //
      const starEarth = C.star.includes('earth') && C.fxKit?.earth !== false;
      let lk = null,
        useStar = starEarth;
      C.steel = steelClaim(C);
      rep.steel = C.steel || 'look';
      if (C.live('look')) {
        lk = await runSlot('look');
        if (C.live('look')) {
          const r = lk?.r || {},
            m = C.mods.look,
            p = proposals.look || {};
          const own =
            r.earth === false ||
            m.earth === false ||
            m.ownsSky ||
            r.ownsSky ||
            p.sky !== undefined ||
            p.look?.skyStage !== undefined ||
            (lk?.passes || []).some((x) => /earth|sky|planet/i.test(x));
          if (obj(r.earth)) C.earth = earthFor(mid, sun, { ...spec.earth, ...r.earth });
          useStar = starEarth && !own && C.fxKit?.earth !== false;
          //
          if (lk?.passes?.length) bridgePasses(C.passes, lk.passes, eid, C.steel);
          if (lk?.passes?.length) {
            const first = Object.fromEntries(lk.passes.map((x) => [x, C.passes[x]]));
            C.passes = { ...first, ...C.passes };
          }
          if ((!own || r.earth === true || obj(r.earth)) && !useStar) {
            const mine = C.passes;
            C.passes = {};
            await (await load('standin:look', STANDIN.look)).build(C);
            Object.assign(C.passes, mine);
          }
        }
      }
      if (C.standin('look') && !useStar) lk = await runSlot('look');
      openSurfaces();
      if (C.star.length && cfg.autoTag !== false) rep.tagged = autoTag(C.items, C.star, names(cfg.noTag));
      //
      const focus = spec.focus(C.crew, dur),
        close = focus.radius < 5.5;
      //
      const look = {
        ind: 0.55,
        contrast: 1.3,
        ao: 1.6,
        occ: 0.8,
        occR: +((LIGHT.occReach * 20) / focus.radius).toFixed(2),
        warm: 0.02,
        cool: 0.12,
        planet: 0,
        specSky: useStar ? 1.2 : 0.7,
        rake: LIGHT.rake,
        ...(spec.interior ? INTERIOR.look : {}),
        ...(spec.look || {}),
      };
      const grade = { contrast: 1.25, saturation: 1.08, split: 0.3, toe: 0.2, ...(spec.grade || {}) };
      const O = {
        ...C.over,
        focus,
        exposure: spec.interior ? INTERIOR.exposure : (spec.exposure ?? LIGHT.exposure),
        look,
        grade,
        //
        sky: useStar
          ? { preset: 'earth', dir: C.earth.center, ...(C.earth.star || {}) }
          : { stock: true, gain: 0, rotation: skyRows(C.earth), stage: false },
        shadow: {
          windows: [
            { center: [(L.ship.x0 + L.ship.x1) / 2, 0, 0], half: (L.ship.x1 - L.ship.x0) / 2 + 4 },
            { center: focus.center, half: 10 },
            { center: focus.center, half: spec.near ?? Math.max(3, focus.radius * 0.9) },
          ],
        },
        moverShadow: moverWindow(C, focus, sun, dur, spec.subject, spec.near ? 1.4 : 2.5),
      };
      for (const [k, p] of Object.entries(proposals))
        for (const [f, v] of Object.entries(p)) {
          if (f === 'camera' || f === 'duration' || f === 'bounds') continue;
          if (
            k === 'look'
              ? f !== 'sun' || cfg.ownCam || cfg.ownSun || proposals.look.ownSun || lk?.r?.ownSun
              : cfg.ownCam || (['look', 'grade'].includes(f) && (k === 'skin' || k === 'steel'))
          ) {
            if (f === 'sky') O.sky = v;
            else O[f] = obj(v) && obj(O[f]) && f !== 'sun' ? merge(O[f], v) : v;
          }
        }
      C.over = O;
      C._review();
      rep.slots = { ...C.slots };
      rep.sun = sun;
      if (spec.sun.site != null) rep.sunEl = +sunEl(sun, spec.sun.site).toFixed(1);
      rep.camera = C.over.camera;
      rep.hold = { camera: C.over.camera, sun, earth: { up: C.earth.up }, focus };
      rep.cam = mid;
      rep.focus = focus;
      rep.moverShadow = O.moverShadow;
      rep.crew = C.crew?.ids || [];
      rep.earth = {
        mirror: C.earth.mirror,
        horizon: C.earth.horizon,
        roll: C.earth.roll,
        up: C.earth.up,
        sun: C.earth.sun,
        star: useStar,
        radius: C.earth.radius,
      };
      rep.layout = L.version || 1;
      rep.chosen = camFn.chosen;
      if (C.route?.provisional) rep.provisional = C.route.provisional;
      rep.events = C.crew?.beats || [];
      rep.shadow = O.shadow.windows;
      rep.exposure = O.exposure;
      rep.star = C.star;
      rep.items = {};
      for (const it of C.items) {
        const s = (rep.items[it.slot || '?'] ||= { n: 0, moving: 0, deform: 0, tris: 0 });
        const m = Array.isArray(it.model) ? it.model[0] : it.model;
        s.n++;
        if (it.moving) s.moving++;
        if (it.o.deform) s.deform++;
        s.tris += (m?.mesh?.indices?.length || 0) / 3;
      }
      C.sight = (t) => (C.crew ? sight(C.cam(t), C.crew, t) : null);
      C.shipInFrame = (t) => shipInFrame(C.cam(t));
      C._charHost?.count(C, rep.items);
      REPORT[eid] = C;
      rep.frame = framing(C, dur);
    },
  });
}

/*                                                                                                                             */
function posed(r) {
  if (Array.isArray(r?.movers))
    for (const m of r.movers)
      if (
        m &&
        typeof m.pose === 'function' &&
        typeof m.at === 'function' &&
        /^\(?\s*(key|name|k)\s*,/.test(String(m.at))
      ) {
        m.attach = m.at;
        delete m.at;
      }
  return r;
}

/*                                                               */
function openSurfaces() {
  if (!globalThis.__forgeSurf?.fresh) installSurfaces();
  const F = globalThis.__forgeSurf;
  if (!F) return;
  if (!F.outside) {
    const ids = F.ids || [F.id];
    F.ids = {
      includes(id) {
        ids.includes(id);
        return true;
      },
    };
    F.transit = true;
    F.outside = true;
  }
  //
  if (!F.film?.vessel) {
    const f0 = F.film;
    F.film = (l) => {
      const r = f0?.call(F, l),
        w = String(F.wgsl ?? '');
      if (!/fn\s+fs_vessel\s*\(/.test(w)) {
        const v = w + '\nfn fs_vessel(s: MkSurf, x: MkExtra) -> MkSurf { return s; }\n';
        Object.defineProperty(F, 'wgsl', { configurable: true, enumerable: true, writable: true, value: v });
      }
      return r;
    };
    F.film.vessel = true;
  }
}

function onOldSite(crew, dur) {
  const t = dur / 2,
    c = crew.ids.length > 2 ? crew.center(t, 'C') : null,
    b = crew.ids.length > 1 ? crew.center(t, 'B') : null;
  const [p, x] = c ? [c, L.hatch.x] : b ? [b, L.foot.x] : [null, 0];
  return !!p && Math.abs(p[0] - (x - L.shift)) < 2.5 && Math.abs(p[0] - x) > 3;
}

function skyRows(e) {
  return [e.ex, e.up, e.ez];
}

/*                                                                         */
function moverWindow(C, focus, sun, dur, subject, least = 2.5) {
  const f = mul(sun, -1),
    r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
    u = cross(r, f);
  const pts = [],
    who = C.crew?.ids || subject || [];
  for (let i = 0; i <= 10; i++) {
    const t = (dur * i) / 10;
    if (C.crew)
      for (const id of who) {
        const j = C.crew.joints(t, id);
        if (j)
          for (const k of ['head', 'pelvis', 'handL', 'handR', 'footL', 'footR', 'kneeL', 'kneeR', 'elbowL', 'elbowR'])
            if (j[k]) pts.push(j[k]);
      }
    //
    try {
      const b = C.crew?.bag?.(t),
        p =
          b &&
          (b.position ||
            (b.matrix
              ? [b.matrix[12], b.matrix[13], b.matrix[14]]
              : b.length === 16
                ? [b[12], b[13], b[14]]
                : b.length === 3
                  ? b
                  : null));
      if (p) pts.push(Array.from(p));
    } catch {}
    if (subject)
      for (const it of C.items) {
        if (!it.moving || !['astro', 'soft', 'gear', 'hands'].includes(it.slot) || /line|tether|rope|hook/i.test(it.id))
          continue;
        try {
          const m = C._world(it, t);
          if (m && len(sub([m[12], m[13], m[14]], focus.center)) < 3) pts.push([m[12], m[13], m[14]]);
        } catch {}
      }
  }
  const lim = subject ? 4.8 : 5.5,
    s0 = least - 0.6;
  let x0 = -s0,
    x1 = s0,
    y0 = -s0,
    y1 = s0;
  for (const p of pts) {
    const d = sub(p, focus.center);
    if (len(d) > lim * 1.6) continue;
    const x = dot(d, r),
      y = dot(d, u);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const c = madd(madd(focus.center, r, (x0 + x1) / 2), u, (y0 + y1) / 2);
  return { center: c, half: Math.min(lim, Math.max(least, Math.max(x1 - x0, y1 - y0) / 2 + 0.5)) };
}

/*                                                                                                                                           */
function framing(C, dur) {
  if (!C.crew) return {};
  const out = {};
  for (const id of C.crew.ids) {
    const S = [];
    for (let i = 0; i <= 10; i++) {
      const t = (dur * i) / 10,
        j = C.crew.joints(t, id),
        c = C.cam(t);
      if (!j) continue;
      const f = norm(sub(c.target, c.position)),
        r = norm(cross(f, c.up)),
        u = cross(r, f),
        ty = Math.tan((c.fovY * D) / 2);
      let b = [9, 9, -9, -9];
      for (const p of C.crew.outline(t, id)) {
        const d = sub(p, c.position),
          z = dot(d, f);
        if (z < 0.1) continue;
        const x = 0.5 + dot(d, r) / z / ty / (16 / 9) / 2,
          y = 0.5 - dot(d, u) / z / ty / 2;
        b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
      }
      if (b[0] < 9 && b[3] - b[1] < 4 && b[2] > 0 && b[0] < 1 && b[3] > 0 && b[1] < 1)
        S.push({
          t: +t.toFixed(2),
          box: b.map((v) => +v.toFixed(3)),
          h: +(b[3] - b[1]).toFixed(3),
          size: +Math.max(b[3] - b[1], ((b[2] - b[0]) * 16) / 9).toFixed(3),
        });
    }
    out[id] = S;
  }
  return out;
}
