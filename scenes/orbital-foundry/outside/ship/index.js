/*shiponce:*/ import { shipOnce } from '../../lib/shiponce.js';
import * as soGrips from './grips.js';
import * as soRoute from './route.js';
/*/shiponce*/
import * as k from './kit.js';
import * as profile from './profile.js';
import { installSurfaces, useSatin, satinNow } from './surf.js';
import { hullSkin, fittings } from './hull.js';
import { flaps } from './flaps.js';
import { bakeAO } from '../../models/util.js';
import { engineBay } from './engines.js';
import {
  windows,
  rails,
  serviceBay,
  footRestraint,
  footPlate,
  railRuns,
  railEnds,
  railPlan,
  BOOTS,
  lay,
} from './crew.js';
import { routeOf } from './route.js';
import { sitePlan, siteSolids } from './site.js';
import { heldNow } from './grips.js';
import {
  restraint,
  slotAnchor,
  frameAnchor,
  footBase,
  yawOf,
  workAnchors,
  unitMatrix,
  footOf,
  withFoot,
  footMatrix,
  heading,
} from './restraint.js';
import { softUnit } from './unit.js';
import { airlock, lockStowage, LOCK } from './airlock.js';
import { recessRecord, footRecord as lockFoot, findStow, stowSpec, lateStow, standIns } from './stow.js';
import { splitZone, withDense, rimGen, denseMode, railModels } from './dense.js';
import { withInterior, reserve, interiorOn } from './interior.js';
import { formStrength } from './deep.js';
import L0 from '../layout.js';
import { x13hardTag } from './x13hard-wear.js';
export { profile, LOCK };
/*                                                                                            */
export const baySlot = (L = L0) => slotAnchor(L);
/*                                                                                                   */
export const workSite = (L = L0) => workAnchors(L);
/*                                                                 */
export const route = (L = L0) => routeOf(L);
const footRecord = (m, yaw, pitch) =>
  frameAnchor(m, { yaw, pitch, boots: [1, -1].map((s) => k.G.xfP(m, [s * BOOTS.apart, 0, 0])) });
/*                                                                                                                            */
export function footFrame(L = L0, yaw) {
  const B = footBase(L),
    H = heading(yaw ?? footOf(L).yaw ?? -8, B, L);
  const y = H.fixed ?? (H.at ? H.at(0) : -8);
  return footRecord(footMatrix(B, y), y, B.pitch);
}
/*                                                                           */
export const footYawOf = (d, L = L0) => yawOf(footBase(L), d);
let HOOKS = null,
  cache = new Map();
/*                                                               */
export function setSkin(h) {
  HOOKS = h;
  cache = new Map();
}
async function wrapSkin(h, ctx) {
  if (typeof h === 'function') h = await h({ profile, ctx });
  if (!h) return null;
  let mat = null;
  try {
    mat = (await import('../../stage/materials.js')).material;
  } catch {}
  const material =
    h.material &&
    ((region, info) => {
      const o = h.material(region, info);
      if (!o) return null;
      if (mat && (typeof o === 'string' || (!o.user && (o.base || o.color) && !o.finish))) return mat(o);
      return o;
    });
  return { ...h, material };
}
async function findSkin(ctx) {
  const mod = ctx.mods?.skin;
  let h =
    ctx.skin ??
    ctx.cfg?.skin ??
    HOOKS ??
    globalThis.__shipSkin ??
    mod?.shipSkin ??
    mod?.default?.shipSkin ??
    ctx.kit?.skin?.shipSkin ??
    ctx.built?.skin?.shipSkin;
  if (h && typeof h === 'object' && !h.material && !h.omit && !h.build)
    h = HOOKS ?? globalThis.__shipSkin ?? mod?.shipSkin ?? mod?.default?.shipSkin ?? null;
  if (h === false) return null;
  const listed =
    ctx.def?.parts?.skin ||
    ctx.def?.kits?.skin ||
    (Array.isArray(ctx.def?.parts) && ctx.def.parts.find((p) => String(p?.base || '').includes('/skin/')));
  if (!h && !ctx.mods && (listed || LINKED || ctx.cfg?.loadSkin)) {
    try {
      const m = listed?.module
        ? await listed.module()
        : listed?.shipSkin
          ? listed
          : await import(new URL('../skin/index.js', import.meta.url).href);
      h = m.shipSkin || m.default?.shipSkin || null;
    } catch (e) {
      console.warn('ship: skin', e);
      h = null;
    }
  }
  return wrapSkin(h, ctx);
}
const LINKED = false;
/*                                                                                                       */
export async function applySkin(built, hooks, ctx = {}) {
  const h = await wrapSkin(hooks, ctx),
    extra = [];
  for (const s of built.statics || [])
    for (const p of s.model.parts) {
      if (!p.shipSkin) continue;
      const info = { of: p.shipSkinOf, model: s.model.name, part: p };
      if (h.omit?.(p.shipSkin, info)) {
        p.count = 0;
        continue;
      }
      const o = h.material?.(p.shipSkin, info);
      if (o) k.assignSkin(p, o);
    }
  if (h.build)
    for (const region of profile.REGIONS) {
      const r = await h.build(region, { profile, ctx, lod: 0 });
      for (const it of [].concat(r || []))
        extra.push(it.mesh ? { id: `ship-skin-${region}`, model: it } : { id: `ship-skin-${region}`, ...it });
    }
  return extra;
}
/*                                                                                                                
                                                                                                                
                                                     */
export function satinOf(cfg = {}) {
  const G = globalThis.__cfg || {};
  const v = cfg.shipSatin ?? G.shipSatin ?? cfg.outside?.ship?.satin ?? G.outside?.ship?.satin ?? G.denseSatin;
  if (v === false || v === 'off') return 0;
  if (v === 'duller') return 2;
  if (v !== undefined && v !== null && v !== true && Number.isFinite(+v)) return Math.min(2, Math.max(0, +v));
  const alts = [G.alt, G.outside?.alt, G.skinAlt, G.skin?.alt, cfg.alt, cfg.skinAlt].flatMap((a) =>
    a == null ? [] : [].concat(a).flatMap((s) => String(s).split(/[,+ ]/)),
  );
  return alts.some((a) => /^(alt-)?(duller|dull|matte|matter)$/.test(a)) ||
    G.duller === true ||
    G.mirror?.duller === true
    ? 2
    : 1;
}
export async function build(ctx = {}) {
  const L = withFoot(ctx.layout?.hatch ? ctx.layout : L0),
    cfg = ctx.cfg || {};
  installSurfaces();
  const sat = satinOf(ctx.alt && cfg.alt == null ? { ...cfg, alt: ctx.alt } : cfg);
  useSatin(sat);
  const skin = await findSkin(ctx);
  const lod = cfg.lod ?? 0,
    fx = cfg.fx !== false;
  const unit = await softUnit(ctx, L.bag?.size?.length === 3 ? L.bag.size : [0.7, 0.5, 0.42], lod);
  const held = await heldNow(ctx, L, lay),
    stow = await findStow(ctx, L);
  const dm = lod ? false : denseMode(cfg);
  const inner = dm !== false && interiorOn(cfg);
  const key = JSON.stringify([
    inner && formStrength(),
    sat,
    dm,
    lod,
    fx,
    L.rails,
    L.foot,
    L.bag,
    L.bay?.lift,
    cfg.lights,
    cfg.lightGain,
    !!unit,
    held,
  ]);
  const base = (!skin && cache.get(key)) || (await buildShip(ctx, L, cfg, skin, lod, fx, unit, held, dm, inner));
  if (!skin) cache.set(key, base);
  return withStowage(withRestraint(base, ctx, L, cfg), ctx, cfg, stow, lod);
}

function withRestraint(base, ctx, L, cfg) {
  const set = cfg.footYaw ?? cfg.ship?.footYaw,
    dflt = typeof L.foot.yaw === 'number' ? L.foot.yaw : -8;
  const R = restraint(ctx, L, set ?? (typeof L.foot.yaw === 'number' ? undefined : L.foot.yaw), dflt);
  const id = 'ship-foot';
  const out = {
    ...base.out,
    statics: [...base.out.statics],
    movers: [],
    anchors: { ...base.out.anchors },
    footRestraint: R,
  };
  const rec = (t) => footRecord(R.matrix(t), R.yaw(t), R.pitch);
  const anchor = {};
  for (const f of Object.keys(rec(0))) Object.defineProperty(anchor, f, { enumerable: true, get: () => rec(0)[f] });
  anchor.frameAt = rec;
  x13hardTag(base.plate, 'foot');
  out.anchors.footFrame = anchor;
  const staged = typeof ctx.add === 'function' && ctx.byId instanceof Map;
  if (!staged) {
    if (R.moves()) out.movers.push({ id, model: base.plate, at: (t) => R.matrix(t) });
    else out.statics.push({ id, model: base.plate, matrix: R.matrix(0) });
    return out;
  }
  const it = ctx.byId.get(ctx.add(id, base.plate, { matrix: R.matrix(0) }));
  let fixed = null,
    memo = null;
  const rest = () => fixed || (memo ||= Float32Array.from(R.matrix(0)));
  const pose = (t) => Float32Array.from(R.matrix(t));
  const set0 = R.set;
  R.set = (v) => {
    memo = null;
    return set0(v);
  };
  let crewSeen = ctx.crew;
  const fresh = () => {
    if (crewSeen !== ctx.crew) {
      crewSeen = ctx.crew;
      memo = null;
    }
  };
  Object.defineProperty(it, 'rest', {
    configurable: true,
    enumerable: true,
    get: () => (fresh(), rest()),
    set: (v) => {
      fixed = v;
    },
  });
  Object.defineProperty(it, 'pose', {
    configurable: true,
    enumerable: true,
    get: () => (R.moves() ? pose : null),
    set() {},
  });
  Object.defineProperty(it, 'moving', { configurable: true, enumerable: true, get: () => R.moves(), set() {} });
  return out;
}

const stowModels = new Map();
function stowModel(spec, lod) {
  const key = JSON.stringify([spec, lod, satinNow()]);
  if (!stowModels.has(key)) {
    const K = new k.Kit(57, lod);
    lockStowage(K, spec);
    const model = K.build('ship-stowage');
    if (model.triangles) bakeAO(model, 48, { floor: 0.35, reach: 0.12 });
    stowModels.set(key, model.triangles ? model : null);
  }
  return stowModels.get(key);
}
function withStowage(out, ctx, cfg, spec0, lod) {
  const inH = out.airlockSpace.matrix,
    id = 'ship-stowage';
  const space = (out.airlockSpace = { ...out.airlockSpace });
  const publish = (s) => {
    if (s.recess) {
      space.recess = recessRecord(s.recess);
      out.anchors.recess = frameAnchor(k.M(inH, space.recess.matrix), {
        size: [...s.recess.size],
        wall: s.recess.wall,
        shelf: [...s.recess.shelf],
        along: k.G.xfD(inH, s.recess.along),
        across: k.G.xfD(inH, s.recess.across),
      });
    } else {
      delete space.recess;
      delete out.anchors.recess;
    }
    if (s.foot) space.foot = lockFoot(s.foot);
    else delete space.foot;
    if (it && ctx.anchors) {
      if (out.anchors.recess) ctx.anchors.recess = out.anchors.recess;
      else delete ctx.anchors.recess;
    }
  };
  let it = null;
  publish(spec0);
  const model0 = stowModel(spec0, lod);
  const staged = typeof ctx.add === 'function' && ctx.byId instanceof Map;
  let spec = spec0,
    model = model0,
    fixed = false,
    seenA,
    seenS,
    seenN = -1;
  const NONE = { recess: null, foot: null };
  const ctl = (out.stowage = {
    /*                                                                                                         */
    set(s) {
      fixed = true;
      apply(s === false ? NONE : stowSpec(s?.center ? { recess: s } : s, spec));
      return space;
    },
    /*                                                                                                 */
    hide(part) {
      fixed = true;
      apply(
        part === 'recess' || part === 'shelf'
          ? { ...spec, recess: null }
          : part === 'foot'
            ? { ...spec, foot: null }
            : NONE,
      );
      return space;
    },
    get spec() {
      return spec;
    },
  });
  const apply = (s) => {
    spec = s;
    model = stowModel(s, lod);
    publish(s);
  };
  if (!staged) {
    if (model0) out.statics.push({ id, model: model0 });
    return out;
  }
  if (!model0) return out;
  it = ctx.byId.get(ctx.add(id, model0));
  let ready = it.model,
    from = model0;
  const prep = (m) => {
    if (m !== from) {
      from = m;
      ready = m ? (ctx._model ? ctx._model(m, id, {}) : m) : nothing();
    }
    return ready;
  };
  const nothing = () => {
    const K = new k.Kit(1, 1),
      p = k.G.xfP(inH, [0, -3, 0]);
    k.box(K.g('dark'), 0.001, 0.001, 0.001, p);
    const m = K.build('ship-stowage-off');
    return ctx._model ? ctx._model(m, id, {}) : m;
  };
  const follow = cfg.stowage !== true && cfg.ship?.stowage !== true;
  const sync = () => {
    if (fixed || !follow) return;
    const A = ctx.crew?.raw || ctx.built?.astro,
      S = ctx.built?.soft,
      n = ctx.items?.length ?? 0;
    if (A === seenA && S === seenS && n === seenN) return;
    seenA = A;
    seenS = S;
    seenN = n;
    if (!A && !S) return;
    try {
      let s = lateStow(spec0, [A, S]);
      if (ctx.shot === 'lock' && !A?.standinShot) {
        const o = standIns(ctx.items);
        if (o.recess) s = { ...s, recess: null };
        if (o.foot) s = { ...s, foot: null };
      }
      if (JSON.stringify(s) !== JSON.stringify(spec)) apply(s);
    } catch (e) {
      console.warn('ship: stowage', e);
    }
  };
  Object.defineProperty(it, 'model', {
    configurable: true,
    enumerable: true,
    get: () => (sync(), prep(model)),
    set: (v) => {
      ready = v;
      from = model;
    },
  });
  return out;
}

function calmWalls(m) {
  const ids = new Set(m.parts.filter((p) => /^ss-wall#/.test(p.name)).map((p) => p.id)),
    { ao, partIds } = m.mesh;
  for (let i = 0; i < ao.length; i++) if (ids.has(partIds[i])) ao[i] = 1 - (1 - ao[i]) * 0.5;
}
async function buildShip(ctx, L, cfg, skin, lod, fx, unit, held, dm = false, inner = false) {
  k.useSkin(skin);
  k.useFx(fx);
  /*shiponce:*/ const SO = shipOnce(
    ctx,
    k,
    skin,
    () => [satinNow(), L, lod, fx, !!unit, dm, inner, formStrength()],
    () => [soGrips.tablesFor(L), soRoute.HOLDS, held],
  );
  soCut = SO;
  /*/shiponce*/ const statics = [];
  let seed = 1;
  const dense = dm !== false && dm !== 'off';
  /*shiponce:%20%20const%20put%20%3D%20(id%2C%20fn%2C%20ao)%20%3D%3E%20%7B%0A%20%20%20%20const%20K%20%3D%20new%20k.Kit(seed%2B%2B%20%2A%207%2C%20lod)%3B%20fn(K)%3B%20const%20model%20%3D%20K.build('ship-'%20%2B%20id)%3B%0A%20%20%20%20if%20(ao%20%26%26%20model.triangles)%20bakeAO(model%2C%20ao%2C%20%7B%20floor%3A%200.35%2C%20reach%3A%200.12%20%7D)%3B%0A%20%20%20%20if%20(id%20%3D%3D%3D%20'airlock')%20calmWalls(model)%3B%0A*/ const put =
    (id, fn, ao) => {
      const sd = seed++ * 7,
        mk = () => {
          const K = new k.Kit(sd, lod);
          fn(K);
          const model = K.build('ship-' + id);
          if (ao && model.triangles) bakeAO(model, ao, { floor: 0.35, reach: 0.12 });
          if (id === 'airlock') calmWalls(model);
          return model;
        },
        model = SO ? SO.once(id + sd, mk, id === 'rails') : mk();
      /*/shiponce*/ if (model.triangles) statics.push({ id: 'ship-' + id, model });
    };
  put('hull', (K) => hullSkin(K));
  put('flaps', (K) => flaps(K));
  put('fittings', (K) => fittings(K));
  put('engines', (K) => engineBay(K));
  put('windows', (K) => windows(K));
  put(
    'airlock',
    (K) => {
      airlock(K, L, dense);
      if (inner) reserve(K, 'lock', 'inside');
    },
    72,
  );
  if (dense) {
    const it = statics[statics.length - 1],
      [rest, rim] = /*shiponce:splitZone(*/ soSplit(/*/shiponce*/ it.model, 'rim', 'ship-rim');
    it.model = rest;
    if (inner) {
      const [r2, ins] = /*shiponce:splitZone(*/ soSplit(/*/shiponce*/ rest, 'inside', 'ship-airlock-in');
      it.model = r2;
      if (ins) statics.push({ id: 'ship-airlock-in', model: withInterior(ins, 'lock', dm, r2) });
    }
    if (rim) statics.push({ id: 'ship-rim', model: withDense(rim, 'rim', 'rim', rimGen(LOCK.top), dm, { ao: true }) });
  }
  put(
    'bay',
    (K) => {
      serviceBay(K, L, !unit, inner);
      if (inner) reserve(K, 'bay', 'inside', L);
    },
    72,
  );
  if (inner) {
    const it = statics[statics.length - 1],
      [rest, ins] = /*shiponce:splitZone(*/ soSplit(/*/shiponce*/ it.model, 'inside', 'ship-bay-in');
    it.model = rest;
    if (ins) statics.push({ id: 'ship-bay-in', model: withInterior(ins, 'bay', dm, rest, L) });
  }
  if (unit) statics.push({ id: 'ship-unit', model: unit, matrix: unitMatrix(L) });
  put('site', (K) => footRestraint(K, L));
  if (dense)
    statics.push(
      .../*shiponce:railModels(railPlan(L%2C%20held)%2C%20(K%2C%20p)%20%3D%3E%20rails(K%2C%20L%2C%20held%2C%20p)%2C%20seed%2B%2B%20%2A%207%2C%20dm)*/ ((
        sd,
        mk,
      ) => (SO && dm === true ? SO.once('rails' + sd, () => mk(sd), true) : mk(sd)))(seed++ * 7, (sd) =>
        railModels(railPlan(L, held), (K, p) => rails(K, L, held, p), sd, dm),
      ) /*/shiponce*/,
    );
  else put('rails', (K) => rails(K, L, held));
  /*shiponce:const%20PK%20%3D%20new%20k.Kit(91%2C%20lod)%3B%20footPlate(PK%2C%20L.foot.pitch%2C%20L.foot.h)%3B%20const%20plate%20%3D%20PK.build('ship-foot')%3B*/ const mkPlate =
      () => {
        const PK = new k.Kit(91, lod);
        footPlate(PK, L.foot.pitch, L.foot.h);
        return PK.build('ship-foot');
      },
    plate = SO ? SO.once('plate', mkPlate) : mkPlate(); /*/shiponce*/
  /*shiponce:*/ soCut = null;
  /*/shiponce*/ if (skin?.build)
    for (const region of profile.REGIONS) {
      const r = await skin.build(region, { profile, ctx, lod });
      for (const it of [].concat(r || []))
        statics.push(it.mesh ? { id: `ship-skin-${region}`, model: it } : { id: `ship-skin-${region}`, ...it });
    }
  const [H, B] = profile.OPENINGS,
    at = profile.point;
  const inH = k.on(H.x, profile.radius(H.x), H.th * k.D2R),
    inB = k.on(B.x, profile.HULL.r, B.th * k.D2R);
  const h = (p) => k.G.xfP(inH, p),
    b = (p) => k.G.xfP(inB, p),
    g = cfg.lightGain ?? 1;
  const lights =
    cfg.lights === false
      ? []
      : [
          {
            id: 'ship-lock',
            position: h([-0.55, -0.75, 0.3]),
            color: [1, 0.9, 0.8],
            intensity: 1.0 * g,
            range: 4,
            radius: 0.04,
          },
          {
            id: 'ship-bay',
            position: b([0, -0.1, -0.5]),
            color: [0.85, 0.92, 1],
            intensity: 0.3 * g,
            range: 2.2,
            radius: 0.05,
          },
        ];
  const runs = railRuns(L, held),
    route = routeOf(L),
    C = LOCK.clear,
    P = L.panel || profile.FITTINGS.find((f) => f.id === 'gap');
  const slot = slotAnchor(L);
  const anchors = {
    hatch: at(H.x, H.th),
    airlock: at(H.x, H.th, -1.3),
    bay: at(B.x, B.th),
    foot: at(L.foot.x, L.foot.th, L.foot.h),
    panel: at(P.x, P.th),
    baySlot: slot,
    ...workAnchors(L),
    flapFwd: profile.FLAPS[2].outline.map((q) => profile.FLAPS[2].pos(...q)),
    ...Object.fromEntries(L.rails.map((r) => ['rail-' + r.id, railEnds(r)])),
  };
  const handrails = [...runs, ...route.holds].map((r) => {
    const [a, e] = railEnds(r);
    return { id: r.id, run: r.run, a, b: e, ...(r.kind ? { kind: r.kind } : {}) };
  });
  const links = route.links.map((l) => ({
    id: l.id,
    kind: l.kind,
    from: l.from,
    to: l.to,
    path: l.path.map((q) => lay(...q, L.rails[0]?.h ?? 0.12)),
    holds: l.holds.map((r) => {
      const [a, e] = railEnds(r);
      return { id: r.id, a, b: e, from: r.from, to: r.to, h: r.h };
    }),
  }));
  anchors.route = { links, ...route.routes };
  const SP = sitePlan(L);
  const equipment = { solids: siteSolids(L), tethers: SP.tethers.map((q) => at(q[0], q[1], 0.03)) };
  const airlockSpace = {
    matrix: inH,
    clear: { min: [C.x0, C.y0, -C.hw], max: [C.x1, -0.45, C.hw] },
    room: { min: [LOCK.x0, -H.depth, -LOCK.hw], max: [LOCK.x1, LOCK.top, LOCK.hw] },
  };
  return {
    plate,
    out: { statics, movers: [], lights, anchors, handrails, route: anchors.route, equipment, airlockSpace },
  };
}
/*                                                                                                                     */
export const recess = () => recessRecord();
export default { footFrame, recess, build, setSkin, applySkin, profile, baySlot, workSite, route, footYawOf };
/*shiponce:*/
const soSplit = (m, z, n) => (soCut ? soCut.split(splitZone, m, z, n) : splitZone(m, z, n));
let soCut = null;
/*/shiponce*/
