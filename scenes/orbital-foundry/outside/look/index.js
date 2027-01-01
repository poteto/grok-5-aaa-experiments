//
//
import { EARTH, LIGHT, GRADE, FINISH, SHADOW, SHOTS, ORBIT } from './settings.js';
import * as pEarth from './earth/part.js';
import { carryVisor } from './visor.js';
import * as pShadow from './shadow/part.js';
import * as pLight from './light/part.js';
import * as pFinish from './finish/part.js';
import { ALTS as ALTS0 } from './finish/alt.js';
import { CURVE, installGrade } from './grade.js';
import { merge, isObj, dot, mad, mul, sub, cross, len, norm, rot, perp, camBasis, clamp } from './util.js';
import { offerSky, dropSky, claimOf, claimParts, steelParts, steelWanted, sunLevel } from './shared.js';

export const ownsSky = true;
const TAKE_CARRIED = true; //
const ST = (globalThis.__outsideLook ||= { shots: {}, tune: {}, views: {} });
const cfg = () => globalThis.__cfg?.outsideLook || {};
const PARTS = [
  ['earth', pEarth],
  ['shadow', pShadow],
  ['light', pLight],
  ['finish', pFinish],
];
const KEYS = [
  'earth',
  'light',
  'shadow',
  'finish',
  'grade',
  'curve',
  'bloom',
  'glare',
  'fxKit',
  'exposure',
  'steel',
  'sun',
];
const own = (o, id) =>
  isObj(o) ? Object.fromEntries(Object.entries(o).filter(([k]) => KEYS.includes(k) || k === id)) : {};
const over = (S, o0, id) => {
  const { [id]: mine, ...all } = own(o0, id);
  return merge(merge(S, all), isObj(mine) ? mine : {});
};
//
const OWN = {};
const ALTS = { ...ALTS0, ...(pEarth.ALTS || {}), ...OWN };
const namesOf = (a) => (Array.isArray(a) ? a : String(a ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean);
const pick = (a) => namesOf(a).find((x) => ALTS[x]) || null;
//
const TUNE = {};
const altOf = (layers) => {
  let a = globalThis.__cfg?.alt ?? globalThis.__cfg?.lighting;
  for (const o of layers) if (isObj(o) && (o.alt ?? o.lighting) !== undefined) a = o.alt ?? o.lighting;
  return pick(a);
};

function settingsFor(id, layers, alt) {
  let S = merge(
    merge(
      { earth: ORBIT.altitude ? { altitude: ORBIT.altitude } : {}, light: LIGHT, grade: GRADE, shadow: SHADOW },
      FINISH,
    ),
    SHOTS[id],
  );
  for (const [, p] of PARTS) {
    if (p.DEFAULTS) S = over(S, p.DEFAULTS, id);
    if (p.SHOTS?.[id]) S = merge(S, p.SHOTS[id]);
  }
  S = over(S, TUNE, id);
  if (alt) {
    if (ALTS0[alt] && !OWN[alt] && isObj(S.earth)) S = merge(S, { earth: { altitude: 400 } });
    S = over(S, ALTS[alt].settings, id);
  }
  for (const o0 of layers) S = over(S, o0, id);
  return S;
}
const report = (where, e) => {
  console.error('outside look: ' + where, e);
  globalThis.__outside?.errors?.push('look/' + where + ': ' + (e.stack || e));
};
//
function steelShadow(S) {
  const k = S.shadow?.onSteel;
  if (!k || !isObj(S.light) || !S.light.steel?.mirror) return S;
  const m = {};
  if (k.far != null) m.shadow = k.far;
  if (k.close != null && S.light.steel.mirror.close) m.close = { shadow: k.close };
  return merge(S, { light: { steel: { mirror: m } } });
}
const live = (rec) => {
  const T = ST.tune || {};
  if (!Object.keys(T).length) return rec.S;
  const { [rec.id]: mine, ...all } = T;
  return steelShadow(merge(merge(rec.S, all), mine));
};

/*                                                        */
function refitMover(ctx, focus, was, dir) {
  const f = mul(norm(dir), -1),
    r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
    u = cross(r, f),
    dur = ctx.duration || 5,
    pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = (dur * i) / 10;
    for (const id of ctx.crew?.ids || []) {
      const j = ctx.crew.joints(t, id);
      if (j)
        for (const k of ['head', 'pelvis', 'handL', 'handR', 'footL', 'footR', 'kneeL', 'kneeR', 'elbowL', 'elbowR'])
          if (j[k]) pts.push(j[k]);
    }
    try {
      const b = ctx.crew?.bag?.(t),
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
  }
  const lim = Math.max(4.8, was.half),
    s0 = Math.max(0.8, Math.min(was.half, 2.5) - 0.6);
  let x0 = -s0,
    x1 = s0,
    y0 = -s0,
    y1 = s0;
  for (const p of pts) {
    const d = sub(p, focus);
    if (len(d) > lim * 1.6) continue;
    const x = dot(d, r),
      y = dot(d, u);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return {
    ...was,
    center: mad(mad(focus, r, (x0 + x1) / 2), u, (y0 + y1) / 2),
    half: Math.min(lim, Math.max(Math.min(was.half, 2.5), Math.max(x1 - x0, y1 - y0) / 2 + 0.6)),
  };
}

/*
 */
function raised(rec, H, h, mine) {
  const h0 = H.alt ?? 400,
    R0 = H.radius || 6371,
    Rt = EARTH.radius || 6371,
    tan = (a) => Math.sqrt((Rt + a) ** 2 - Rt * Rt) / Rt;
  const dip0 = Math.acos(R0 / (R0 + h0));
  const t = Math.tan(dip0) * Math.pow(tan(h) / tan(h0), mine.bend ?? 0.3) * (mine.bow ?? 1),
    R = h / (Math.sqrt(1 + t * t) - 1),
    dip = Math.atan(t);
  let up = norm(H.up);
  try {
    const dur = rec.ctx.duration || 5,
      c = rec.ctx.cam((typeof H.at === 'number' ? clamp(H.at) : 0.5) * dur),
      f = camBasis(c).f;
    const ax = cross(up, perp(f, up));
    if (len(ax) > 1e-4) up = norm(rot(up, norm(ax), dip0 - dip));
  } catch {}
  return { up, R, dip };
}
const heightOf = (mine, H) => mine.altitude ?? (EARTH.altitude !== 400 ? EARTH.altitude : (H?.alt ?? EARTH.altitude));

/*                                                                              */
function earthOf(rec) {
  const mine = live(rec).earth || {},
    H = rec.hostEarth;
  const { radius, ...rest } = mine;
  const h = heightOf(mine, H);
  if (H?.up && Math.abs(h - (H.alt ?? 400)) > 1) {
    const Q = raised(rec, H, h, mine),
      own = {
        ...rest,
        altitude: h,
        hostRadius: Q.R,
        ...(rec.leaveVisor ? { visorEnv: { on: 0, ...(rest.visorEnv || {}) } } : {}),
      };
    if (mine.up || mine.horizon != null) return own;
    return {
      up: Q.up,
      ...(typeof H.at === 'number' ? { placedAt: H.at } : {}),
      ...(H.sun ? { light: H.sun } : {}),
      ...own,
    };
  }
  const hostR = H?.radius && (radius == null || radius === H.radius) ? H.radius : null;
  let own = hostR ? { ...rest, hostRadius: hostR } : mine;
  if (rec.leaveVisor) own = { ...own, visorEnv: { on: 0, ...(own.visorEnv || {}) } };
  if (!H?.up || mine.up || mine.horizon != null) return own;
  return {
    up: H.up,
    altitude: H.alt ?? EARTH.altitude,
    ...(typeof H.at === 'number' ? { placedAt: H.at } : {}),
    ...(H.sun ? { light: H.sun } : {}),
    ...own,
  };
}
ST.earthOf = earthOf;
ST.heightOf = (rec) => heightOf(live(rec).earth || {}, rec.hostEarth);
ST.live = live;

/*                                                                                                           */
function profile(h, radius, sh, tiles) {
  const form = (rho, tip) => {
    const cy = h.r - rho,
      dc = Math.sqrt(Math.max(0, (rho - tip) ** 2 - cy ** 2)),
      x0 = h.x1 - (dc + tip),
      xj = x0 + (dc * rho) / (rho - tip);
    return {
      rho,
      tip,
      x0,
      at: (x) => {
        if (x <= x0) return h.r;
        if (x <= xj) {
          const d = x - x0;
          return Math.sqrt(Math.max(0, rho * rho - d * d)) + cy;
        }
        const d = Math.min(tip, x - (x0 + dc));
        return Math.sqrt(Math.max(0, tip * tip - d * d));
      },
    };
  };
  const ln = h.x1 - h.noseX,
    pointed = (h.r * h.r + ln * ln) / (2 * h.r);
  let P = sh.noseArc ? form(sh.noseArc, sh.tipR || 0) : form(pointed, 0);
  if (typeof radius === 'function') {
    const err = (Q) => {
      let m = 0;
      for (let i = 0; i <= 40; i++) {
        const x = h.x1 - 20 * (i / 40) ** 1.5;
        m = Math.max(m, Math.abs(Q.at(x) - radius(x)));
      }
      return m;
    };
    if (err(P) > 0.01) {
      //
      let x0 = h.x1;
      while (x0 > h.x0 && radius(x0) < h.r - 1e-4) x0 -= 0.02;
      let best = { e: err(P), P };
      for (let tip = 0; tip <= 1.6; tip += 0.05) {
        //
        let lo = h.r + 0.01,
          hi = 400;
        for (let k = 0; k < 40; k++) {
          const m = (lo + hi) / 2;
          if (form(m, tip).x0 > x0) lo = m;
          else hi = m;
        }
        const Q = form((lo + hi) / 2, tip),
          e = err(Q);
        if (e < best.e) best = { e, P: Q };
      }
      P = best.P;
    }
  }
  h.noseX = P.x0;
  h.rho = P.rho;
  h.tip = P.tip;
  h.at = P.at;
  //
  h.edge = Array.from({ length: 16 }, (_, i) => {
    const x = h.noseX + ((h.x1 - h.noseX) * i) / 15;
    let a = h.tile;
    try {
      if (tiles) a = tiles(Math.min(x, h.x1 - 1e-3))[0];
      else if (x > h.x1 - 1.5) a = 0;
    } catch {}
    return a <= 0 ? 1.01 : Math.cos((a * Math.PI) / 180);
  });
}

const recOf = (s) => ST.shots[s?.id] || ST.byShot?.[s?.id] || null;
const FILMS = new WeakMap();
/*                                                                                                                        */
function filmOf(device, c) {
  let F = FILMS.get(c.film);
  if (F) return F;
  const made = new Map();
  let users = 0;
  F = {
    earth(i) {
      if (!made.has(i)) {
        const rec = recOf(c.film.shots[i]);
        made.set(
          i,
          !rec
            ? Promise.resolve(null)
            : Promise.all([import('./earth.js'), import('../../direction/camera.js')]).then(
                ([{ createEarth }, { aimCamera }]) =>
                  createEarth(device, {
                    film: c.film,
                    aim: aimCamera,
                    only: i,
                    want: () => earthOf(rec),
                    subject: rec.subject,
                    hull: rec.hull,
                    crew: rec.bodies,
                    sunE: sunLevel(c, i),
                  }),
              ),
        );
      }
      return made.get(i);
    },
    drop(i) {
      made
        .get(i)
        ?.then((e) => e?.dispose())
        .catch(() => {});
      made.delete(i);
      if (--users <= 0) {
        dropSky(F.sky);
        FILMS.delete(c.film);
        for (const p of made.values()) p.then((e) => e?.dispose()).catch(() => {});
        made.clear();
      }
    },
    use() {
      users++;
    },
  };
  FILMS.set(c.film, F);
  const any = c.film.shots.map(recOf).find(Boolean);
  if (any && any.S.light?.sharedSky !== false && !globalThis.__star?.installed?.earth)
    F.sky = offerSky(
      c.film,
      (i) => {
        const r = recOf(c.film.shots[i]);
        return r && r.S.earth !== false ? F.earth(i) : null;
      },
      (i) => recOf(c.film.shots[i])?.S.light?.sharedGain ?? 1,
      (i) => recOf(c.film.shots[i]),
    );
  return F;
}

export async function build(ctx) {
  if (cfg().off || ctx.cfg?.off) return {};
  const id = ctx.shot || ctx.id;
  const asked = ctx.def?.look?.outside;
  if (asked === false) return {};
  const layers = [asked, ctx.cfg?.look, ctx.cfg, cfg()],
    alt = altOf(layers);
  const S = steelShadow(settingsFor(id, layers, alt));
  const L = ctx.layout?.L || ctx.layout?.default || ctx.layout || {};
  const sh = L.ship || {};
  const F = ctx.frame || { point: (p) => p, dir: (d) => d };
  const crew = ctx.crew;
  const hull = {
    o: F.point([0, 0, 0]),
    x: F.dir([1, 0, 0]),
    y: F.dir([0, 1, 0]),
    r: sh.r ?? 4.5,
    x0: sh.x0 ?? -26,
    x1: sh.x1 ?? 26,
    noseX: sh.noseX ?? 12.4,
    tile: sh.tileFrom ?? 85,
    ring: sh.ring ?? 1.83,
  };
  //
  const SP = ctx.live?.('ship') ? ctx.mods?.ship?.profile : null;
  const stale = SP?.HULL && SP.radius && Math.abs(SP.HULL.noseX - hull.noseX) > 0.5;
  if (stale) {
    hull.noseX = SP.HULL.noseX;
    profile(hull, SP.radius, SP.HULL, SP.tileSpan);
  } else profile(hull, ctx.radius || ctx.layout?.radius, sh, SP?.tileSpan);
  const rings = SP?.RINGS || SP?.welds;
  hull.weld0 =
    SP?.HULL?.weld0 ??
    (Array.isArray(rings) && typeof rings[0] === 'number' ? Math.min(...rings) - hull.ring : hull.x0);
  //
  hull.tileAt = (x) => {
    try {
      return SP?.tileSpan ? SP.tileSpan(x)[0] : hull.tile;
    } catch {
      return hull.tile;
    }
  };
  //
  hull.holes = [L.hatch, L.bay]
    .filter((o) => o && o.len && o.w)
    .map((o) => [o.x, ((o.th * Math.PI) / 180) * hull.r, o.len / 2 + 0.1, o.w / 2 + 0.1]);
  //
  const subject = [];
  for (let x = hull.x0 + 2; x < hull.x1; x += 3) subject.push([...F.point([x, 0, 0]), Math.max(1, hull.at(x))]);
  if (crew?.ids?.length)
    for (const k of crew.ids) {
      const j = crew.joints((ctx.duration || 5) / 2, k);
      for (const n of ['head', 'chest', 'pelvis', 'handL', 'handR', 'footL', 'footR'])
        if (j?.[n]) subject.push([...F.point(j[n]), 0.25]);
    }
  const bodies = crew?.ids?.length
    ? (t) => {
        const o = [];
        for (const k of crew.ids) {
          const j = crew.joints(t, k);
          for (const n of ['head', 'chest', 'pelvis', 'footL', 'footR']) if (j?.[n]) o.push([...F.point(j[n]), 0.22]);
        }
        return o;
      }
    : null;
  const limbsOf = (all) =>
    crew?.ids?.length
      ? (t) =>
          crew.ids.map((k) => {
            const j = crew.joints(t, k);
            if (!j?.head || !j.pelvis) return null;
            const o = {};
            for (const n of [
              'head',
              'chest',
              'pelvis',
              'handL',
              'handR',
              'footL',
              'footR',
              'shoulderL',
              'shoulderR',
              'hipL',
              'hipR',
              'elbowL',
              'elbowR',
              'kneeL',
              'kneeR',
            ])
              if (j[n]) o[n] = F.point(j[n]);
            o.chest ||= o.pelvis.map((v, i) => (v + o.head[i]) / 2);
            //
            const q = o.chest.map((v, i) => v - hull.o[i]),
              x = q[0] * hull.x[0] + q[1] * hull.x[1] + q[2] * hull.x[2];
            o.id = k;
            o.inside = Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - x * x)) < hull.r - 0.2;
            return o.inside && !all ? null : o;
          })
      : null;
  const limbs = limbsOf(false),
    crewAll = limbsOf(true);
  let rails = [];
  try {
    const hr = ctx.built?.ship?.handrails;
    if (Array.isArray(hr))
      rails = hr
        .filter((r) => r.a?.length === 3 && r.b?.length === 3)
        .map((r) => ({ a: F.point(r.a), b: F.point(r.b) }));
    else if (ctx.hull && L.rails)
      rails = L.rails
        .filter((r) => r.from && r.to)
        .map((r) => ({
          a: F.point(ctx.hull(r.from[0], r.from[1], r.h ?? 0.12)),
          b: F.point(ctx.hull(r.to[0], r.to[1], r.h ?? 0.12)),
        }));
  } catch {
    rails = [];
  }
  const rec = (ST.shots[id] = {
    id,
    S,
    alt: OWN[alt] ? null : alt,
    variant: alt,
    ctx,
    hostEarth: ctx.earth || null,
    hull,
    subject,
    bodies,
    limbs,
    crewAll,
    rails,
    frame: F,
    wave: ctx.live?.('skin') ? 0 : 0.35,
    heads: crew?.ids?.length
      ? (t) =>
          crew.ids.map((k) => {
            const j = crew.joints(t, k);
            return j?.head ? F.point(j.head) : null;
          })
      : null,
  });
  rec.altitude = heightOf(S.earth || {}, rec.hostEarth);
  const high =
    rec.hostEarth?.up && Math.abs(rec.altitude - (rec.hostEarth.alt ?? 400)) > 1
      ? raised(rec, rec.hostEarth, rec.altitude, S.earth || {})
      : null;
  if (high) rec.globe = high;
  //
  //
  if (S.light !== false) {
    const own = S.light.visorOwner || 'auto',
      gear = ctx.built?.gear?.setReflection ? ctx.built.gear : ctx.mods?.gear;
    const shared = !!globalThis.__star?.suit && S.fxKit?.suit !== false;
    rec.takeVisor = own === 'look';
    rec.takeCarried = own === 'look' || (own === 'auto' && TAKE_CARRIED);
    rec.leaveVisor = own === 'gear' || own === 'owner';
    if (gear?.setReflection && !shared) {
      try {
        if (rec.takeVisor) gear.setReflection({ own: false });
        //
        else
          gear.setReflection({
            ...(own === 'gear' ? { own: true } : {}),
            gold: S.light.visorTint.slice(),
            ...(ctx.earth?.radius && ctx.earth.radiusDeg ? { dip: 90 - ctx.earth.radiusDeg } : {}),
            ...(high ? { dip: (high.dip * 180) / Math.PI } : {}),
          });
        if (high && !rec.takeVisor) {
          const G = (globalThis.__gearSurf ||= {}),
            E = (G.env ||= {});
          E[id] = {
            ...(E[id] || ctx.built?.astro?.env || {}),
            up: high.up,
            radiusDeg: 90 - (high.dip * 180) / Math.PI,
          };
        }
      } catch (e) {
        console.warn('outside look: gear', e);
      }
    }
  }
  //
  const mods = alt && !OWN[alt] ? [...PARTS, ['alt', ALTS[alt]]] : PARTS;
  const extra = {},
    fxs = [];
  const take = (r) => {
    if (!r) return;
    const { fx, lights, look, ...rest } = r;
    if (fx) fxs.push(fx);
    if (lights) (extra.lights ||= []).push(...[].concat(lights));
    if (look) extra.look = merge(extra.look || {}, look);
    Object.assign(extra, rest);
  };
  let sun = null;
  if (alt && ALTS[alt].sun) {
    try {
      sun = await ALTS[alt].sun(ctx, rec, S);
    } catch (e) {
      report('alt sun', e);
    }
  }
  if (S.sun?.dir) sun = S.sun;
  if (sun?.dir) {
    sun = { strength: ctx.over?.sun?.strength ?? 1.25, ...sun };
    rec.sun = sun;
    if (rec.hostEarth && S.earth?.light === undefined) rec.hostEarth = { ...rec.hostEarth, sun: sun.dir };
  }
  //
  if (alt && ALTS[alt].pre) {
    try {
      await ALTS[alt].pre(ctx, rec, S);
    } catch (e) {
      report('alt pre', e);
    }
  }
  for (const [k, p] of mods)
    if (p.build) {
      try {
        take(await p.build(ctx, rec, S));
      } catch (e) {
        report(k, e);
      }
    }
  //
  if (
    high &&
    !rec.takeVisor &&
    S.earth?.visor !== false &&
    (ctx.built?.gear?.setReflection || ctx.mods?.gear?.setReflection)
  ) {
    const l = clamp(Math.log(rec.altitude / 400) / Math.log(2500 / 400), 0, 1.6),
      V = { ...{ k: 1.3, rim: 0.7, cover: 0.1, bow: 0.15, sharp: 0.6 }, ...(S.earth?.visorFar || {}) };
    const { cloudScale, rho, bow, ...rest } = { ...(S.earth?.visor || {}), ...(rec.visorReflect || {}) };
    let done = false;
    try {
      done =
        V.k > 0 &&
        carryVisor({ k: 1 + V.k * l, rim: 1 / (1 + V.rim * l), cover: V.cover * Math.min(l, 1.2), sharp: V.sharp });
    } catch (e) {
      console.warn('outside look: visor', e);
    }
    rec.visorCarried = done;
    rec.visorReflect = done
      ? { bow: +(0.9 + V.bow * l).toFixed(3), ...rest }
      : {
          cloudScale: cloudScale ?? +(26 * (1 + 0.3 * l)).toFixed(1),
          ...(rho ? { rho } : {}),
          bow: bow ?? +(0.9 + V.bow * l).toFixed(3),
          ...rest,
        };
  }
  //
  if (rec.visorReflect && !rec.takeVisor)
    try {
      (ctx.built?.gear?.setReflection ? ctx.built.gear : ctx.mods?.gear)?.setReflection?.(rec.visorReflect);
    } catch (e) {
      report('visor', e);
    }
  //
  const asked4 = (k) => ctx.built?.[k]?.steel ?? ctx.mods?.[k]?.steel ?? ctx.mods?.[k]?.default?.steel;
  rec.claim = claimOf(S.steel ?? asked4('skin') ?? asked4('steel') ?? asked4('mirror') ?? ctx.steel);
  if (S.grade !== false)
    await installGrade(
      { ...CURVE, ...S.curve },
      (f) => {
        const r = ST.shots[f?.shot?.id];
        return r ? live(r).grade : null;
      },
      rec,
    );
  let opened;
  const ready = new Promise((r) => (opened = r));
  const pass = async (device, c, shot, i) => {
    try {
      return await pass0(device, c, shot, i);
    } finally {
      opened(true);
    }
  };
  const pass0 = async (device, c, shot, i) => {
    if (!c.wgsl) return null;
    try {
      const [{ createLight }] = await Promise.all([import('./light.js')]);
      const film = filmOf(device, c);
      film.use();
      if (shot?.id && shot.id !== id) (ST.byShot ||= {})[shot.id] = rec;
      const [earth, light] = await Promise.all([
        film.earth(i),
        S.light === false
          ? null
          : createLight(device, c, rec).catch((e) => {
              console.error(e);
              return null;
            }),
      ]);
      if (!earth) {
        film.drop(i);
        return null;
      }
      const view = (ST.views[id] = { earth, light, i, rec, c, device, sky: film.sky, now: () => live(rec), parts: [] });
      if (film.sky) film.sky.attach(i, view, rec.claim);
      else if (light && rec.claim) {
        view.steelShared = true;
        const t = claimParts(c, i, rec.claim);
        light.leave(t, t ? 0 : 1);
      }
      for (const [k, p] of mods)
        if (p.create) {
          try {
            const h = await p.create(device, c, view);
            if (h) view.parts.push({ k, h });
          } catch (e) {
            report(k, e);
          }
        }
      const run = (view.run = (stage, enc, f, E, now) => {
        for (const P of view.parts)
          if (P.h[stage] && !P.dead && !ST.skip?.includes(P.k)) {
            try {
              P.h[stage](enc, f, E, now);
            } catch (e) {
              P.dead = true;
              report(P.k, e);
            }
          }
      });
      const sid = c.film.shots[i]?.id ?? id;
      //
      if (light && steelWanted(sid) && S.light.sharedSteel !== 'ignore') {
        view.shared = steelParts(c, i, sid)
          .then((r) => {
            if (!r || view.gone) return;
            view.steelShared = true;
            light.leave(r.table || null, !!r.all);
            const more = S.light.sharedSteel;
            if (isObj(more) && more.set) globalThis.__star?.steel?.set?.(i, more.set);
          })
          .catch((e) => console.warn('outside look: shared steel', e));
      }
      return {
        resize() {},
        encode(enc, f) {
          if (f.debugView) return;
          const V = ST.views[id] || view,
            now = live(rec);
          V.T = f.targets;
          //
          const skip = ST.skip;
          if (skip?.includes('all')) return;
          if (now.earth !== false && !skip?.includes('earth')) V.earth.render(enc, f);
          const E = V.earth.shots[i];
          run('sky', enc, f, E, now);
          run('before', enc, f, E, now);
          if (E && V.light && now.light !== false && !skip?.includes('light')) V.light.encode(enc, f, E, now.light);
          run('after', enc, f, E, now);
          if (!rec.late) run('late', enc, f, E, now);
        },
        dispose() {
          view.gone = true;
          for (const P of view.parts) P.h.dispose?.();
          film.drop(i);
          view.light?.dispose();
          if (ST.views[id] === view) delete ST.views[id];
        },
      };
    } catch (e) {
      console.error('outside look:', e);
      globalThis.__outside?.errors?.push('look: ' + (e.stack || e));
      return null;
    }
  };
  //
  const late = async (device, c, shot, i) => {
    await Promise.race([ready, new Promise((r) => setTimeout(r, 60000))]);
    const V = ST.views[id];
    if (!V?.run || !V.parts.some((P) => P.h.late)) return null;
    return {
      resize() {},
      encode(enc, f) {
        if (f.debugView || V.gone || ST.skip?.includes('all')) return;
        V.run('late', enc, f, V.earth.shots[i], live(rec));
      },
      dispose() {},
    };
  };
  const fx = async (q) => {
    const look = { ...(q.shot.look || {}) };
    look.skyStage = false;
    if (S.light !== false) {
      look.exposure ??= S.light.exposure ?? 1;
      Object.assign(look, S.light.engine);
    }
    if (S.grade !== false) look.outsideGrade = { ...S.grade };
    q.shot.look = look;
    q.config = merge({ lightingLook: { grade: { bloom: S.bloom ?? 0.05, glare: S.glare ?? 0.5 } } }, q.config || {});
    if (sun?.dir) {
      q.shot.sun = { ...q.shot.sun, dir: Array.from(sun.dir), strength: sun.strength };
      delete q.shot.sun.keys;
      delete q.shot.sun.dirEnd;
      if (q.shot.stageLight) q.shot.stageLight.keepSky = true;
      const fc = q.shot.focus?.center;
      if (!extra.moverShadow && q.shot.moverShadow?.half && fc)
        try {
          q.shot.moverShadow = refitMover(ctx, Array.from(fc), q.shot.moverShadow, q.shot.sun.dir);
        } catch (e) {
          report('mover window', e);
        }
    }
    for (const f of fxs) {
      try {
        await f(q);
      } catch (e) {
        report('fx', e);
      }
    }
    try {
      const reg = globalThis.__forgeFxReg,
        key = (q.id ?? id) + '#look-late';
      if (reg && mods.some(([, p]) => p.create)) {
        reg.delete(key);
        reg.set(key, late);
        rec.late = true;
      }
    } catch (e) {
      report('late', e);
    }
  };
  const out = { ...extra, earth: false, ownsSky: true, passes: { 'earth-look': pass }, fx };
  if (S.exposure != null) out.exposure = S.exposure;
  if (S.fxKit !== undefined) out.fxKit = S.fxKit;
  return out;
}
