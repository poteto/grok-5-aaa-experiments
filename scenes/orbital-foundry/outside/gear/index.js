import * as __G from '../../lib/l1gen.js';
import { print as __print } from '../../lib/l1genh.js';
import * as __L1 from '../../lib/l1snap.js';

import { Kit } from './kit.js';
import { installSurfaces, ensureSurfaces, REFLECT, retag, dullerAsked, ownFinish } from './surf.js';
import { helmet, HELMET } from './helmet.js';
import { backpack, safer, PACK, SAFER } from './pack.js';
import { dcm, workstation, DCM, MWS } from './chest.js';
import { pgt, hook, PGT, HOOK } from './tools.js';
import * as BR from './bearings.js';
import * as CY from './carry.js';
import * as AB from './astro-b.js';
import { buildDense, slice, denseKeeps } from './dense.js';
import { combine, ready } from '../../stage/geo.js';
import { sub, madd, norm, cross, dot, m4p, m4d, m4mul } from '../../lib/api.js';
import { x13packHw } from './x13pack-hw.js';
const perp = (d, h) => {
  let v = madd(h, d, -dot(h, d));
  if (Math.hypot(...v) < 1e-4) v = madd([1, 0, 0], d, -d[0]);
  return norm(v);
};
/*                                                                                                           */
export const FIT = {
  neck: { at: [0, 0.59, 0.02], axis: [0, 1, 0] },
  back: { at: [0, 0.57, -0.15] },
  chest: { at: [0, 0.45, 0.16] },
  mws: { at: [0, 0.31, 0.17], reach: 0.17 },
  waist: { at: [0, 0.14, 0], axis: [0, 1, 0], r: 0.2, sz: 0.8 },
  shoulderL: { at: [0.22, 0.49, 0], axis: [0.95, -0.25, 0.15] },
  shoulderR: { at: [-0.22, 0.49, 0], axis: [-0.95, -0.25, 0.15] },
  armL: { at: [0.24, 0.36, 0], axis: [0.15, -1, 0] },
  armR: { at: [-0.24, 0.36, 0], axis: [-0.15, -1, 0] },
  wristL: { at: [0.24, -0.07, 0], axis: [0, -1, 0] },
  wristR: { at: [-0.24, -0.07, 0], axis: [0, -1, 0] },
  tool: { at: [-0.24, -0.17, 0.02], axis: [0, 0, 1], up: [0, 1, 0] },
  hook: { at: [0.25, 0.1, 0.16], axis: [0.2, -1, 0.3] },
  carry: { at: [0, 0.09, 0] },
  checklist: { at: [0.24, 0.02, 0], axis: [0, -1, 0] },
  wristMirror: { at: [-0.24, 0.02, 0], axis: [0, -1, 0] },
};

const frameY = (o, y = [0, 1, 0], z = [0, 0, 1]) => {
  y = norm(y);
  const zz = perp(y, Math.abs(dot(y, norm(z))) > 0.98 ? [0, 1, 0] : z),
    x = cross(y, zz);
  return new Float32Array([...x, 0, ...y, 0, ...zz, 0, ...o, 1]);
};
const frameZ = (o, z, up = [0, 1, 0]) => {
  z = norm(z);
  const y = perp(z, Math.abs(dot(z, norm(up))) > 0.98 ? [0, 0, 1] : norm(up)),
    x = cross(y, z);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...o, 1]);
};

const DEFS = {
  helmet: [helmet, 'neck', 'chest', 'y', 'Helmet with closed gold visor, sunshades, lamps and camera'],
  neckRing: [BR.neckRing, 'neck', 'chest', 'y', 'Torso half of the neck ring with latch'],
  backpack: [backpack, 'back', 'chest', 'y', 'Life support backpack'],
  safer: [safer, 'back', 'chest', 'y', 'SAFER rescue jet pack around the backpack'],
  dcm: [dcm, 'chest', 'chest', 'y', 'Display and control module'],
  workstation: [
    (k, o) => (o.plan || o.carry ? CY.carry : workstation)(k, o),
    'mws',
    'chest',
    'y',
    'Mini workstation with tool bays',
  ],
  waistBearing: [BR.waistBearing, 'waist', 'pelvis', 'y', 'Body seal closure and waist bearing with tether rings'],
  shoulderL: [BR.shoulderBearing, 'shoulderL', 'chest', 'y', 'Left shoulder bearing'],
  shoulderR: [BR.shoulderBearing, 'shoulderR', 'chest', 'y', 'Right shoulder bearing'],
  armL: [BR.armBearing, 'armL', 'upperArmL', 'y', 'Left upper-arm bearing'],
  armR: [BR.armBearing, 'armR', 'upperArmR', 'y', 'Right upper-arm bearing'],
  wristL: [BR.wristBearing, 'wristL', 'forearmL', 'y', 'Left wrist disconnect and bearing', { ring: 'blue' }],
  wristR: [BR.wristBearing, 'wristR', 'forearmR', 'y', 'Right wrist disconnect and bearing', { ring: 'gold' }],
  pgt: [pgt, 'tool', 'handR', 'z', 'Pistol-grip tool'],
  hook: [hook, 'hook', 'pelvis', 'y', 'Locking safety-tether hook'],
  hookSmall: [(k, o) => hook(k, { ...o, small: true }), 'hook', 'chest', 'y', 'Equipment tether hook'],
  checklist: [CY.checklist, 'checklist', 'forearmL', 'y', 'Spiral-bound cuff checklist'],
  wristMirror: [CY.wristMirror, 'wristMirror', 'forearmR', 'y', 'Wrist mirror for reading the control panel'],
};
export const PARTS = Object.keys(DEFS);
/*                            */
export const TORSO = ['helmet', 'neckRing', 'backpack', 'safer', 'dcm', 'workstation'];
/*                                                                                                */
export const WORN = [...TORSO, 'waistBearing'];
export const RINGS = ['shoulderL', 'shoulderR', 'armL', 'armR', 'wristL', 'wristR'];
export const DIMS = {
  helmet: HELMET,
  backpack: PACK,
  safer: SAFER,
  dcm: DCM,
  workstation: MWS,
  pgt: PGT,
  hook: HOOK,
  bearings: BR.BEARINGS,
};
/*                   */

export const CREW = {
  A: { stripe: true, number: '5', folded: true },
  B: { stripe: false, number: '8' },
  C: { stripe: false, number: '3' },
};

const DENSE = { helmet: [0.004, 0.0017], dcm: [0.004, 0.0017], neckRing: [0.002, 0.0017] };
for (const n of ['waistBearing', 'shoulderL', 'shoulderR', 'armL', 'armR', 'wristL', 'wristR'])
  DENSE[n] = [0.002, 0.0017];

const BIAS = 0.6,
  TEAM = 'owner';
/* 
                                                                                                                       
                                                                                                                
 */
function denseMode(v) {
  const G = globalThis.__cfg || {},
    L = G.lod;
  if (v === undefined)
    v =
      G.gearDense ??
      (G.dense === false ? false : undefined) ??
      G.gear?.dense ??
      G.outside?.gearDense ??
      G.outside?.gear?.dense ??
      G.outside?.parts?.gear?.dense;
  if (L === false || L?.dense === false || L?.teams?.[TEAM] === false || v === false || v === 0) return null;
  if (v && typeof v === 'object') return v.on === false ? null : { force: !!v.force, amp: v.amp ?? 1, q: v.q ?? 1 };
  return { force: v === 'force', amp: typeof v === 'number' ? v : 1, q: 1 };
}
/*                                                                                                    */
function lookOver(views, c, r, limit) {
  let best = Infinity;
  const seen = [];
  for (const v of views) {
    const d = [c[0] - v.pos[0], c[1] - v.pos[1], c[2] - v.pos[2]],
      l = Math.hypot(...d),
      z = d[0] * v.fwd[0] + d[1] * v.fwd[1] + d[2] * v.fwd[2];
    const t = Math.tan(((v.fov || 50) * Math.PI) / 360),
      side = Math.sqrt(Math.max(0, l * l - z * z));
    if (z < -r || side > Math.max(z, 0) * t * 2.2 + r * 1.5) continue;
    const px = (Math.max(l - r * 0.6, 0.05) * t) / 540;
    best = Math.min(best, px);
    if (px < limit * 1.5) seen.push(d.map((x) => -x / l));
  }
  const dirs = [];
  for (const s of seen) if (!dirs.some((q) => dot(q, s) > 0.97)) dirs.push(s);
  return { px: best, dirs };
}

function keepShadowsLive() {
  const R = globalThis[Symbol.for('of.lod')];
  if (!R?.hooks?.frame || R.gearLive || R.halves?.core?.version !== 1) return;
  R.gearLive = true;
  R.hooks.frame.push((v, st, list) => {
    for (const d of list) if (d.lodBatch !== undefined && d.still && !d.still.every(Boolean)) d.still = null;
  });
}
function attachDense(name, model, M, po, mode, gk, ga) {
  const [reach, far] = DENSE[name],
    seed = PARTS.indexOf(name) + 1,
    gen = (k) => DEFS[name][0](k, po);
  const made = new Map();
  const level = (dirs, key = 'all') => {
    let L = made.get(key);
    if (!L)
      made.set(
        key,
        (L = {
          D: __G.take(
            'gear',
            gk + key + __print([model.mesh.positions, model.mesh.ao, model.parts.length]),
            () => ({ ...ga, dirs, dense: true }),
            () => buildDense(name, seed, M, gen, model, { q: mode.q, amp: mode.amp, ao: po.ao, views: dirs }),
          ),
          cut: {},
        }),
      );
    return L;
  };
  if (mode.force) {
    const { D } = level();
    D.parts.forEach((p) => {
      const b = model.parts.find((q) => q.gear === p.gear);
      if (b) p.seed = b.seed;
    });
    return { ...ownFinish(D), name: model.name, meta: model.meta, sockets: model.sockets };
  }
  const cutOf = (L, g) => {
    if (!(g in L.cut)) {
      const d = L.D.parts.find((x) => x.gear === g);
      L.cut[g] = d && d.count ? slice(L.D, d) : null;
    }
    return L.cut[g];
  };
  const group = `gear-${name}`,
    opt = { group, bias: BIAS, far: 'base', farError: far * 1.5, team: TEAM, shadow: 'base' };
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const p of model.parts)
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], p.bounds.min[i]);
      hi[i] = Math.max(hi[i], p.bounds.max[i]);
    }
  const c = lo.map((v, i) => (v + hi[i]) / 2),
    r = Math.hypot(...hi.map((v, i) => (v - lo[i]) / 2));
  const chosen = new Map();
  const choose = (info) => {
    const L = globalThis.__lod?.cfg || globalThis.__cfg?.lod || {};
    if (L.cover === 'all' || (L.force != null && L.force !== 'base') || !info) return level();
    const lim = far / (L.error || 1);
    if (!info.views?.length) return (info.pixel ?? 0) < lim ? level() : null;
    const key =
      info.views.length +
      ':' +
      [...info.views[0].pos, ...info.views[info.views.length - 1].pos].map((v) => v.toFixed(3)).join();
    if (!chosen.has(key)) {
      const { px, dirs } = lookOver(info.views, c, r, lim);
      chosen.set(key, px < lim ? level(dirs, key) : null);
    }
    return chosen.get(key);
  };
  for (const p of model.parts) {
    if (denseKeeps(p)) continue;
    p.dense = {
      ...opt,
      reach: Math.max(reach, 0.02),
      build: (info) => {
        const L = choose(info);
        if (!L) return null;
        const m = cutOf(L, p.gear);
        if (!m) return null;
        keepShadowsLive();
        return { ...opt, levels: [{ ...m, error: 0 }] };
      },
    };
  }
  return model;
}
const r4 = (v) => Array.from(v, (x) => +x.toFixed(4));
const CACHE = new Map();
const OPTS = [
  'lod',
  'stripe',
  'number',
  'lamps',
  'shade',
  'sideShade',
  'loaded',
  'cuff',
  'ext',
  'lamp',
  'ao',
  'ring',
  'reach',
  'folded',
  'dense',
];
function frameOf(name, fit) {
  const [, key, , kind] = DEFS[name],
    g = fit?.[name] || fit?.[key] || {};
  const f = { ...FIT[key], ...(Array.isArray(g) ? { at: g } : g) };
  if (f.matrix) return { f, M: Float32Array.from(f.matrix) };
  const M =
    kind === 'z' ? frameZ(f.at, f.axis || [0, 0, 1], f.up) : frameY(f.at, f.axis || [0, 1, 0], f.fwd || [0, 0, 1]);
  if (f.scale) {
    const s = f.scale.length ? f.scale : [f.scale, f.scale, f.scale];
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] *= s[c];
  }
  return { f, M };
}
/*                                                                                                                                    */
export function gearPart(name, opts = {}) {
  const D = DEFS[name];
  if (!D) throw new Error(`gear: unknown part ${name}. Known: ${PARTS.join(', ')}`);
  installSurfaces();
  const { f, M } = frameOf(name, opts.fit);
  const po = { ...(D[5] || {}) };
  for (const k of OPTS) if (opts[k] !== undefined) po[k] = opts[k];
  for (const k of ['r', 'sz', 'reach', 'wrap', 'rings']) if (f[k] !== undefined) po[k] = f[k];
  if (opts[name] && typeof opts[name] === 'object') Object.assign(po, opts[name]);
  po.lod = Math.max(0, Math.min(2, Math.round(po.lod || 0)));
  const dm = DENSE[name] && po.lod < 2 ? denseMode(po.dense ?? opts.dense) : null;
  delete po.dense;
  const key = name + JSON.stringify(po) + Array.from(M).join() + (dm ? JSON.stringify(dm) : '');
  if (CACHE.has(key)) return CACHE.get(key);
  const make = (inBody) => {
    const ga = __G.active() ? { name, po, M, inBody, dm, R: { ...REFLECT } } : null;
    const k = __G.take(
      'gear',
      key + inBody + (ga ? __print(ga.R) : ''),
      () => ({ ...ga }),
      () => __gear(name, po, M, inBody),
    );
    let model = k.model;
    if (name !== 'pgt') ownFinish(model);
    if (dm) model = attachDense(name, model, inBody ? M : null, po, dm, key + inBody, ga);
    if (inBody) model = x13packHw(name, model, M, po, denseMode(opts.dense), (k) => D[0](k, po));
    retag(ready(model) || model);
    const attach = Object.fromEntries(
      Object.entries(k.attach).map(([n, a]) => [n, { ...a, at: r4(a.at), dir: r4(a.dir), up: r4(a.up) }]),
    );
    return { model, attach, lights: k.lights };
  };
  const B = make(true);
  let L = null;
  const loc = () => (L ||= make(false));
  const part = {
    name,
    bone: D[2],
    about: D[4],
    model: B.model,
    attach: B.attach,
    lights: B.lights,
    mount: M,
    bounds: B.model.bounds,
    size: r4(sub(B.model.bounds.max, B.model.bounds.min)),
    triangles: B.model.triangles,
    /*                                                                                    */
    get local() {
      return loc().model;
    },
    get localAttach() {
      return loc().attach;
    },
  };
  CACHE.set(key, part);
  return part;
}
function __gear(name, po, M, inBody) {
  const D = DEFS[name];
  const k = new Kit(`gear-${name}${inBody ? '' : '-local'}`, po.lod, PARTS.indexOf(name) + 1);
  if (inBody) k.b.transform(M);
  D[0](k, po);
  let model = k.build({ ao: po.ao });
  model.meta = { ...(model.meta || {}), gear: name, bone: D[2] };
  model.sockets ||= [];
  for (const [n, a] of Object.entries(k.attach))
    model.sockets.push({
      name: n,
      kind: 'gear',
      group: 'root',
      position: a.at,
      forward: a.dir,
      up: a.up,
      size: a.r || 0.05,
    });
  return { model, attach: k.attach, lights: k.lights };
}
export function l1run({ name, po, M, inBody, dm, R, dirs, dense }) {
  installSurfaces();
  Object.assign(REFLECT, R);
  const k = __gear(name, po, M, inBody);
  if (!dense) return k;
  let model = k.model;
  if (name !== 'pgt') ownFinish(model);
  retag(ready(model) || model);
  return buildDense(name, PARTS.indexOf(name) + 1, inBody ? M : null, (q) => DEFS[name][0](q, po), model, {
    q: dm.q,
    amp: dm.amp,
    ao: po.ao,
    views: dirs,
  });
}
/*                                                                                       */
export function setReflection(o = {}) {
  installSurfaces(o.up ? { fixedUp: true, ...o } : o);
  return REFLECT;
}
export { REFLECT, ensureSurfaces };
export {
  mountOnAstro,
  astroFit,
  astroPose,
  stripAstro,
  toolIn,
  toolSeat,
  holdTool,
  aimTool,
  toolContact,
  toolReach,
  RECOMMENDED,
  REPLACES,
} from './astro-b.js';
export function loadGear(opts = {}) {
  installSurfaces(opts.reflect);
  const o = { ...(CREW[opts.who] || {}), ...opts };
  const take = o.fit === 'astro-b' || o.take === 'astro-b';
  if (take) {
    const own = typeof o.fit === 'object' ? o.fit : {},
      base = AB.astroFit();
    o.fit = { ...base };
    for (const k in own) o.fit[k] = Array.isArray(own[k]) ? { ...base[k], at: own[k] } : { ...base[k], ...own[k] };
    if (own.neck && !own.neckRing) o.fit.neckRing = { ...o.fit.neck, scale: base.neckRing.scale };
    o.cuff ??= false;
    o.neckRing ??= { cuff: true };
  } else if (typeof o.fit === 'string') o.fit = {};
  const names = o.only || PARTS.filter((n) => n !== 'checklist' && n !== 'wristMirror'),
    parts = {};
  if (o.workstation === 'folded' || o.workstation === 'flat') {
    o.folded = true;
    delete o.workstation;
  } else if (o.workstation === true || o.workstation === 'open') {
    o.folded = false;
    delete o.workstation;
  }
  const off = new Set([...(o.without || []), ...(o.workstation === false || o.noWorkstation ? ['workstation'] : [])]);
  if (typeof o.workstation !== 'object') delete o.workstation;
  for (const n of names) parts[n] = gearPart(n, o);
  const pick = (list) =>
    (list || (o.worn || (take ? AB.RECOMMENDED : WORN)).filter((n) => !off.has(n))).filter((n) => parts[n]);
  const merged = new Map();
  const gear = {
    parts,
    fit: { ...FIT, ...(o.fit || {}) },
    dims: DIMS,
    worn: pick(),
    triangles: pick().reduce((s, n) => s + parts[n].triangles, 0),
    /*                                     */
    attach: Object.fromEntries(names.flatMap((n) => Object.entries(parts[n].attach).map(([a, v]) => [`${n}.${a}`, v]))),
    /*                                                   */
    at(key, m) {
      const a = gear.attach[key];
      return a && (m ? { ...a, at: m4p(m, a.at), dir: m4d(m, a.dir), up: m4d(m, a.up) } : a);
    },
    /*                                                */
    merged(list, name = 'gear-set') {
      const l = pick(list),
        k = l.join();
      if (!merged.has(k)) {
        const m = combine(
          name,
          l.map((n) => ({ model: parts[n].model })),
          { meta: { gear: 'set' } },
        );
        m.sockets.forEach((s) => {
          s.name = l[+s.name.split('.')[0]] + '.' + s.name.split('.').slice(1).join('.');
        });
        merged.set(k, retag(m));
      }
      return merged.get(k);
    },
    /* 
                                                                                                                         
                                                                                                           
                                                     
     */
    mount(S, id = 'gear', pose, mo = {}) {
      const ids = {},
        list = pick(mo.parts);
      if (!pose) ids.all = S.add(id, gear.merged(list, id + '-set'), mo.where);
      else {
        const bones = {};
        for (const n of list) (bones[mo.split ? n : mo.root ? 'chest' : parts[n].bone] ||= []).push(n);
        for (const [b, ns] of Object.entries(bones)) {
          const bone = parts[ns[0]].bone,
            m = ns.length === 1 ? parts[ns[0]].model : gear.merged(ns, `${id}-${b}`);
          ids[b] = S.move(`${id}.${b}`, m, mo.root ? (t) => pose(t) : (t) => pose(bone, t, ns[0]), mo.item || {});
        }
      }
      if (mo.lights && parts.helmet) {
        const host = ids.all || ids.chest || ids.helmet,
          L = parts.helmet.lights;
        for (const l of mo.lights === 2
          ? L
          : [{ position: [0, L[0].position[1], L[0].position[2] + 0.05], direction: [0, -0.1, 1] }])
          S.light({
            position: l.position,
            direction: l.direction,
            color: [1, 0.95, 0.88],
            intensity: mo.lightK ?? 0.3,
            distance: 2,
            range: 8,
            radius: 0.06,
            cone: 28,
            parent: host,
          });
      }
      return ids;
    },
    /*                                                                                         */
    moverList(id = 'gear', pose, mo = {}) {
      const out = [];
      gear.mount(
        {
          add: (i, model, where) => out.push({ id: i, model, pose: () => where }),
          move: (i, model, p, it) => out.push({ id: i, model, pose: p, ...it }),
          light() {},
        },
        id,
        pose,
        mo,
      );
      return out;
    },
    /*                                                                                                    */
    carry(S, id, name, pose, mo = {}) {
      return S.move(id, parts[name].local, pose, mo);
    },
  };
  return gear;
}
/*                                                                                                  */
export function placeBy(part, key, m, p) {
  const a = part.localAttach[key].at,
    w = m4d(m, a),
    o = Float32Array.from(m);
  o[12] = p[0] - w[0];
  o[13] = p[1] - w[1];
  o[14] = p[2] - w[2];
  return o;
}
/* 
                                                                                                           
                                                                                                                
 */
export function inHand(glove, wrist) {
  const G = glove.grip ? glove.grip('tool', wrist) : glove,
    left = (glove.side || 'R') === 'L';
  const a = (PGT.grip.rake * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const ty = [c, 0, s],
    tz = [-s, 0, c];
  const M = left
    ? [0, 1, 0, 0, -ty[0], 0, ty[2], 0, -tz[0], 0, tz[2], 0, 0, 0, 0, 1]
    : [0, -1, 0, 0, ty[0], 0, ty[2], 0, tz[0], 0, tz[2], 0, 0, 0, 0, 1];
  return m4mul(G.matrix, new Float32Array(M));
}
/*                                                                                                             */
export async function setup() {
  await ensureSurfaces();
  await AB.readAstro();
}
export async function build(ctx = {}) {
  await ensureSurfaces();
  const c = ctx.cfg || {},
    cfg = { ...(c.gear && typeof c.gear === 'object' ? c.gear : {}), ...(ctx.outside ? c : {}) };
  const G0 = globalThis.__cfg || {},
    own = { ...(c.gear && typeof c.gear === 'object' ? c.gear : {}), ...(G0.outside?.parts?.gear || {}) };
  if (own.satin != null && Number.isFinite(+own.satin)) installSurfaces({ satin: +own.satin });
  else if (G0.gearSatin == null && G0.gearSurf?.satin == null && dullerAsked(c.alt)) installSurfaces({ satin: 2 });
  const S = ctx.layout?.ship;
  if (S) {
    const L = ctx.layout,
      holes = [];
    if (L.hatch) holes.push({ ...L.hatch, c: [0.22, 0.2, 0.17] });
    if (L.bay) holes.push({ ...L.bay, c: [0.06, 0.06, 0.065] });
    installSurfaces({
      hull: { on: true, r: S.r, x0: S.x0, x1: S.noseX ? S.noseX + 8 : S.x1, c: [0, 0] },
      tile: [S.tileFrom ?? 85, S.tileTo ?? 275],
      rails: (L.rails || []).filter((q) => q.from && q.to),
      holes,
      ...(ctx.earth?.up ? { up: ctx.earth.up } : {}),
    });
  }
  const base = { lod: 0 };
  try {
    AB.watchGloves(ctx);
  } catch {}
  if (ctx.live?.('astro') && (await AB.readAstro())) base.take = 'astro-b';
  for (const k of [...OPTS, 'fit', 'take', 'reflect', 'without', 'workstation'])
    if (cfg[k] !== undefined) base[k] = cfg[k];
  const gear = loadGear(base);
  const forWho = (who, o) => loadGear({ ...base, who, ...(cfg.crew?.[who] || {}), ...o });
  const { take, ...plain } = base;
  const later = AB.watchAstro(ctx);
  const mountOnAstro = (body, o = {}) => {
    const ws = cfg.crew?.[o.who || 'A']?.workstation ?? cfg.workstation,
      kit = cfg.crew?.[o.who || 'A']?.kit ?? cfg.kit,
      carry = cfg.crew?.[o.who || 'A']?.carry ?? cfg.carry;
    return AB.mountOnAstro(
      body,
      {
        shot: ctx.shot,
        duration: ctx.duration,
        ...(ws !== undefined ? { workstation: ws, _asked: true } : {}),
        ...(kit !== undefined ? { kit } : {}),
        ...(carry !== undefined ? { carry } : {}),
        ...(later ? { _later: later } : {}),
        ...o,
      },
      (q) => loadGear({ ...plain, ...(cfg.crew?.[q.who] || {}), ...q }),
    );
  };
  const holdTool =
    ctx.shot === 'close'
      ? (b, s, o = {}) => AB.holdTool(b, s, { keep: true, duration: ctx.duration || 5, ...o, lod: 0 })
      : AB.holdTool;
  const out = {
    ...gear,
    loadGear: (o) => loadGear({ ...base, ...o }),
    for: forWho,
    mountOnAstro,
    toolIn: AB.toolIn,
    holdTool,
    toolSeat: AB.toolSeat,
    aimTool: AB.aimTool,
    toolContact: AB.toolContact,
    toolReach: AB.toolReach,
    astroFit: AB.astroFit,
    RECOMMENDED: AB.RECOMMENDED,
    REPLACES: AB.REPLACES,
    gearPart,
    setReflection,
    placeBy,
    inHand,
    PARTS,
    TORSO,
    WORN,
    RINGS,
    FIT,
    DIMS,
  };
  if (cfg.show) gear.mount(ctx, 'gear', null, { where: cfg.show === true ? undefined : cfg.show, parts: cfg.parts });
  return out;
}
