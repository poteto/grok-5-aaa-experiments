import { framePlants } from './arch-frame-thin.js';
import { Mesh } from './kit.js';

import { Flora, makeRng, clamp, mix, withGrad, X, openEnv, ss } from './plants-flora.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { worldEnv } from './plants-world.js';
const woods = () => [];
import * as D0 from './plants-dress.js';
const bladeProvider = () => null;
import { crownAO, crowdAO } from './plants-occl.js';
const roundKites = () => 0;
import { motionFor, flutterFill, thinAnchors } from './plants-motion.js';
import * as Tend from './plants-tend.js';
import { bed } from './plants-bed.js';
import * as Shared from './plants-shared.js';
import { CFG, MODULES, LAYOUT, SITEMOD, DRESS2 } from './plants-config.js';
const D = { ...D0, ...(DRESS2 || {}), siteClear: D0.siteClear };
if (CFG.ownFin) D.finisher = D0.finisher;

const CLASS = {
  kentia: 1,
  areca: 2,
  fanpalm: 3,
  banana: 4,
  strelitzia: 5,
  monstera: 6,
  philodendron: 6,
  alocasia: 6,
  colocasia: 7,
  fern: 8,
  treefern: 9,
  maiden: 10,
  nest: 11,
  fig: 12,
  ficus2: 12,
  lyrata: 12,
  pothos: 13,
  creeper: 13,
  hanging: 13,
  calathea: 14,
  shrub: 15,
  lantana: 15,
  marginal: 16,
  begonia: 21,
  impatiens: 21,
  bromeliad: 18,
  orchid: 19,
  staghorn: 8,
  airfern: 8,
  canna: 4,
  clivia: 16,
  cover: 21,
};
const TOP = new Set(['fig', 'palm', 'treefern', 'climb', 'epi', 'broad']);
export let REPORT = null;
let LIB = null;

export async function prepare() {
  await Shared.load();
  await LAYOUT?.load?.();
  if (CFG.blade && !LIB) {
    try {
      {
        const l = await Shared.blades();
        LIB = l && (await bladeProvider(l, CFG.blade));
      }
    } catch (e) {
      console.warn('blades unavailable', e.message);
      LIB = null;
    }
  }
}
const provider = (env) => (LIB ? LIB() : null);

export function catalog() {
  const C = {},
    owner = {};
  for (const [name, mod] of MODULES)
    for (const [k, d] of Object.entries(mod.CATALOG || {})) {
      const pick = CFG.pick?.[k] ?? CFG.pick?.[SPECIES[k]?.group];
      if (pick !== name || !SPECIES[k]) continue;
      C[k] = { ...SPECIES[k], ...d, r: d.r || ((h) => crownR(k, h)), group: SPECIES[k].group };
      owner[k] = [name, mod];
    }
  return { C, owner };
}

export function build(layer) {
  const sites = CFG.noSites ? [] : CFG.sites || Shared.sites(),
    env = worldEnv({ sites });
  const { C, owner } = catalog(),
    fresh = new Set(Object.keys(C));
  const ALL = C;
  const lay = LAYOUT ? LAYOUT.layout(env, makeRng(CFG.seed || 1), { budget: CFG.budget || 4.5e6 }) : { plants: [] };
  if (lay.shade) env.setShade(CFG.shadeS ? lay.shade : (x, y, z) => lay.shade(x, y, z));
  let plants = lay.plants;
  plants = limit(plants);
  if (LAYOUT && CFG.dress)
    plants = D.dress(plants, env, { sites, ...CFG.dress, ...(Tend.CROWN?.lobes ? { nLobe: Tend.CROWN.lobes } : {}) });
  if (CFG.cond) plants = D0.condition(plants, env, CFG.cond);
  if (CFG.blooms) plants = D0.blooms(plants, env, { sites, ...CFG.blooms });
  if (CFG.tend) {
    plants = Tend.tend(plants, env, CFG.tend, sites);
    env.room = CFG.tend.room ?? 0.22;
  }
  if (CFG.extra) plants = [...plants, ...CFG.extra];
  if (CFG.fit) plants = CFG.fit.grade ? D.grade(plants, env, CFG.fit) : D.fit(plants, CFG.fit);
  if (CFG.tend) plants = Tend.after(plants, env, CFG.tend, sites);
  if (CFG.bed) plants = bed(plants, env, CFG.bed, sites);
  if (env.built) plants = framePlants(settle(plants, env), env);
  const clears = sites.flatMap((s) => D.siteClear(s));
  for (const s of sites)
    if (env.pool(s.center[0], s.center[2]) < 0.3)
      env.noPad = (
        (a) => (x, z) =>
          a(x, z) || Math.hypot(x - s.center[0], z - s.center[2]) < 0.85
      )(env.noPad || avoidWater);
  const free0 = env.free,
    gapsT = CFG.tend && (CFG.tend.cut || Tend.planGaps) ? Tend.gaps(CFG.tend, sites) : [],
    gc = gapsT.length ? Tend.gapClear(gapsT, CFG.tend.gapLo) : null;
  let mine = null;
  if (clears.length || gc) {
    env.free = (x, y, z) => {
      let d = free0(x, y, z);
      if (mine) return Math.min(d, mine(x, y, z));
      for (const c of clears) d = Math.min(d, c(x, y, z));
      return gc ? Math.min(d, gc(x, y, z)) : d;
    };
    withGrad(env);
  }
  const rigs = CFG.rigs || Shared.rigZones(),
    inRig = (S, sp) =>
      sp.group !== 'cover' &&
      sp.cls !== 0 &&
      rigs.some((q) => Math.hypot(q.center[0] - S.x, q.center[1] - S.y - S.h * 0.5, q.center[2] - S.z) < q.radius);
  const F = new Flora(layer === 'top' ? 'canopy' : 'under', env, {
    sites: rigs,
    lean: true,
    blades: provider(env),
    chunk: (x, y, z) => `${Math.floor((x + 6) / 12)}_${Math.floor((z + 30) / (CFG.chunk || 8))}`,
    post: finisherFor(env, CFG),
  });
  const grow = (S) => {
    if (S.pot && ALL[S.species]) {
      env.mode(512 | 1 | 64);
      F.curClass = CLASS[S.species] ?? 0;
      F.curSp = S.species;
      F.sites = NOZ;
      const E = F.env,
        E2 = {
          ...E,
          mode() {},
          ground: () => S.y,
          floor: () => S.y - 0.3,
          soil: () => S.y,
          path: () => 5,
          pool: () => 5,
          plantable: () => true,
        };
      withGrad(E2);
      F.env = E2;
      try {
        return F.grow(ALL, S);
      } catch (e) {
        REPORT.err.push('pot ' + S.species + ' ' + e.stack);
        return null;
      } finally {
        F.env = E;
      }
    }
    const sp = SPECIES[S.species];
    if (!sp || !ALL[S.species]) return null;
    if (S.y == null) S = { ...S, y: env.ground(S.x, S.z) };
    mine = S.comp ? Tend.compClear(sites.find((q) => q.id === S.comp)) : null;
    if (clears.length && sp.cls !== 0 && S.species !== 'lily' && !S.pot && !mine) {
      S = yieldTo(S, sp, clears);
      if (!S) return null;
    }
    if (CFG.qk && !S.hero && sp.cls !== 0) {
      const q0 = S.q ?? 0.5,
        q = clamp(q0 * CFG.qk);
      S = {
        ...S,
        q,
        cap: ((S.cap ?? costOf(S.species, S.h, q0)) * costOf(S.species, S.h, q)) / costOf(S.species, S.h, q0),
      };
    }
    let mode = S.pot ? 512 | 1 | 64 : mine ? 69 : (S.opt ?? 0);
    if (S.hero && sp.cls !== 0) mode |= 64;
    if (env.room > 0.22 && !mine && (sp.group === 'broad' || sp.group === 'aroid' || S.species === 'fanpalm'))
      mode |= 1024;
    if (sp.group === 'climb') mode |= 1 | 2 | 128;
    if (sp.group === 'epi') mode |= 1 | 2;
    if (S.species === 'marginal') mode |= 4;
    env.mode(mode);
    if (S.species === 'lily') env.mode(4 | 64);
    if (S.species === 'lily' && !S.avoid) S = { ...S, avoid: env.noPad || avoidWater };
    F.curClass = C[S.species]?.cls2 ?? CLASS[S.species] ?? 0;
    F.curSp = S.species;
    if (sp.cls === 0 && CFG.figMode) env.mode(CFG.figMode);
    const rigged = rigs.length && inRig(S, sp);
    F.sites = rigged ? rigs : NOZ;
    try {
      if (
        CFG.stamp &&
        !mine &&
        !rigged &&
        !S.pot &&
        STAMP[S.species] &&
        !(CFG.noStamp || []).includes(S.species) &&
        (S.near ?? 99) > CFG.stamp &&
        !S.hero &&
        C[S.species] &&
        stamp(F, C, S)
      )
        return {};
      const B = F.grow(ALL, S);
      mine = null;
      return B;
    } catch (e) {
      mine = null;
      if (CFG.strict) throw e;
      REPORT.err.push(S.species + ' ' + (CFG.dbg ? JSON.stringify(S) : '') + ': ' + (e.stack || e));
      return null;
    }
  };
  REPORT = { err: [], n: 0 };
  if (CFG.dbg) REPORT.plants = plants;
  if (CFG.fin) F.fin = D.finisher(env, CFG.fin);
  F.guard = true;
  F.motion = motionFor(layer === 'top' ? 0 : 1);
  F.protos.setRaw = F.protos.set.bind(F.protos);
  hookInst(F);
  const inLayer = (S) => (S.layer || (TOP.has(SPECIES[S.species]?.group) ? 'top' : 'under')) === layer;
  let out = [];
  const order = plants.slice().sort((a, b) => (SPECIES[a.species]?.cls ?? 9) - (SPECIES[b.species]?.cls ?? 9));
  for (const S of order)
    if (inLayer(S)) {
      if (grow(S)) REPORT.n++;
    }
  if (layer === 'top' && F.hosts.length) {
    for (const h of F.hosts)
      for (let i = 1; i < h.pts.length; i++) {
        const r0 = Array.isArray(h.r) ? (h.r[i - 1] ?? h.r[0]) : h.r,
          r1 = Array.isArray(h.r) ? (h.r[i] ?? h.r[h.r.length - 1]) : h.r;
        env.addHost(h.pts[i - 1], h.pts[i], r0, r1);
      }
    const hosts = F.hosts.slice(),
      mod = owner.bromeliad?.[1];
    if (mod?.colonize) {
      env.mode(0);
      let L = [];
      try {
        L = mod.colonize(env, makeRng(31), hosts, { budget: CFG.epiBudget || 150000 });
      } catch (e) {
        REPORT.err.push('colonize ' + e.stack);
      }
      let ns = 0;
      for (const S of L)
        if (fresh.has(S.species) && !(S.species === 'staghorn' && ns++ >= (CFG.stag ?? 6)) && grow(S)) REPORT.n++;
    }
    if (fresh.has('pothos')) {
      const trunks = hosts
        .filter((h) => h.kind === 'trunk' && (CFG.vined || ['fig', 'ficus2', 'kentia']).includes(h.owner))
        .slice(0, 3);
      trunks.forEach((h, i) => {
        const a = h.pts[0],
          r0 = Array.isArray(h.r) ? h.r[0] : h.r;
        grow({
          species: 'pothos',
          x: a[0] + r0,
          y: env.ground(a[0] + r0, a[2]),
          z: a[2],
          h: 4.5,
          seed: 70 + i,
          n: [1, 0, 0],
          host: h,
          q: 0.7,
          cap: costOf('pothos', 4.5, 0.7),
          opt: 1,
        });
      });
    }
  }
  env.mode(0);
  env.free = free0;
  withGrad(env);
  for (const s of sites)
    if (s.own !== false && SITEMOD && layer === 'under') {
      try {
        F.curClass = F.siteClass = { drip: 6, contact: 8, perch: 15, hang: 13 }[s.kind] || 15;
        F.curSp = { drip: 'philodendron', contact: 'fern', perch: 'lantana', hang: 'hanging' }[s.kind] || 'fern';
        F.sites = NOZ;
        SITEMOD.buildSite(F, { dir: s.wind, ...s }, { CAT: C, env });
      } catch (e) {
        if (CFG.strict) throw e;
        REPORT.err.push('site ' + s.id + ' ' + e.stack);
      }
    }
  for (const k of [...F.protos.keys()]) if (k.startsWith('m_')) F.protos.delete(k);
  if (CFG.occl?.crowd) {
    const ms = [...F.ch.values()].filter((c) => !c.rig).map((c) => c.m),
      ex = [];
    for (const S of plants) {
      const sp = SPECIES[S.species];
      if (!sp || sp.cls > 3 || (inLayer(S) && !(CFG.stamp && STAMP[S.species]))) continue;
      const r = Math.min(1.5, S.r ?? 0.4),
        y = (S.y ?? 0) + S.h * 0.6;
      for (let i = 0; i < 5; i++)
        ex.push([
          S.x + Math.cos(i * 1.57) * r * 0.6 * (i < 4),
          y,
          S.z + Math.sin(i * 1.57) * r * 0.6 * (i < 4),
          Math.min(600, (S.cap || 2000) / 5),
        ]);
    }
    crowdAO(ms, ex, CFG.occl.crowd);
  }
  if (CFG.fold) {
    const seen = new Set();
    for (const [k, e] of [...F.protos]) {
      if (e.list.length > CFG.fold || Object.keys(e.o).length || seen.has(e.list)) continue;
      const group = [...F.protos].filter(([, f]) => f.list === e.list);
      seen.add(e.list);
      for (const [k2, f] of group) {
        for (const it of f.list) {
          const M = it.xf,
            m = F.bin(F.chunk(M[3], M[7], M[11]), f.mat).m,
            tv = 0.92 + 0.16 * it.p[1];
          m.add(f.mesh.src, M, (d, o) => {
            d[o + 13] = it.slot ??= F.motion.next();
            if (f.mat === 'leaf') {
              d[o + 8] *= tv;
              d[o + 9] *= tv;
              d[o + 10] *= tv;
            }
          });
        }
        F.protos.delete(k2);
      }
    }
  }
  F.anchors = thinAnchors(F.anchors);
  out = F.done();
  for (const p of out) {
    delete p.hosts;
    if (p.mat === 'blade' && !p.rig) p.lod = true;
  }
  if (out[0]?.anchors && (out[0].rig || out[0].instances)) {
    const a = out.find((p) => !p.rig && !p.instances && p.mat === 'leaf');
    if (a) {
      a.anchors = out[0].anchors;
      delete out[0].anchors;
    }
  }
  if (layer === 'top' && !env.built && !(CFG.drop || []).includes('far')) out = [...woods(), ...out];
  REPORT.stats = F.stats;
  return out;
}
function tagV(d, o, cls, id, water, lily) {
  if (d[o + 18] >= 1) return;
  let e = d[o + 16];
  const mode = Math.floor(e + 0.005);
  if (mode === 3) {
    if (lily && d[o + 1] < water + 0.08) e += 4;
    else if (e === 3 && d[o + 19] <= 0.16 && Math.abs(d[o + 17] - 0.4) < 1e-3) e = 6;
    d[o + 16] = e;
  }
  const r = Math.min(0.998, Math.max(0, d[o + 18]));
  d[o + 18] = 32 * cls + id + r;
}
function finisherFor(env, cfg) {
  const t = cfg.tag ? tagger(env) : null;
  const oc = cfg.occl;
  return (m, v0, mat, B) => {
    if (B.def.legacy) return;
    const sp = SPECIES[B.S.species] ? B.S.species : B.F.curSp,
      g = SPECIES[sp]?.group;
    if (oc && mat === 'bark') for (let i = v0; i < m.n; i++) m.d[i * 20 + 11] *= oc.bark ?? 0.92;
    if (mat !== 'leaf') return;
    const rk = cfg.round?.[sp];
    if (rk && !B.site && (!B.env.heroes || B.env.view(B.S.x, B.S.y + B.S.h * 0.6, B.S.z) < (rk.at ?? 7)))
      roundKites(m, v0, B.marks[mat][1], rk);
    if (sp !== 'lily' && sp !== 'litter' && sp !== 'cover') flutterFill(m.d, v0, m.n);
    if (oc && g !== 'water' && sp !== 'litter')
      crownAO(
        m.d,
        v0,
        m.n,
        B.p,
        (oc.k ?? 1) * (g === 'climb' ? 0.5 : 1) * (B.key.startsWith('rig') ? 0.5 : 1),
        oc.lo ?? 0.66,
      );
    if (m.n && t) t(m, v0, mat, B);
    if (B.F.fin && sp) B.F.fin(sp, SPECIES[sp].group)(m.d, v0, m.n, !!B.env.heroes, B.S);
  };
}
function tagger(env) {
  return (m, v0, mat, B) => {
    if (mat !== 'leaf') return;
    const cls = CLASS[B.S.species] ?? B.F.curClass ?? 0,
      id = (B.S.seed >>> 0) % 32,
      lily = B.S.species === 'lily';
    if (B.def.legacy) return;
    for (let i = v0; i < m.n; i++) tagV(m.d, i * 20, cls, id, env.water, lily);
  };
}
function hookInst(F) {
  const set = F.protos.set.bind(F.protos);
  F.protos.set = (k, e) => {
    if (e.mat === 'leaf' && CFG.round?.[F.curSp]) roundKites(e.mesh.src, 0, 0, CFG.round[F.curSp]);
    if (e.mat === 'leaf') flutterFill(e.mesh.src.d, 0, e.mesh.src.n);
    if (e.mat === 'leaf' && CFG.occl)
      crownAO(e.mesh.src.d, 0, e.mesh.src.n, null, (CFG.occl.k ?? 1) * 0.6, CFG.occl.lo ?? 0.66);
    if (e.mat === 'leaf' && CFG.tag)
      for (let i = 0; i < e.mesh.src.n; i++) tagV(e.mesh.src.d, i * 20, F.curClass || 0, 3, -1e9, false);
    if (e.mat === 'leaf' && F.fin && F.curSp)
      F.fin(F.curSp, SPECIES[F.curSp].group)(e.mesh.src.d, 0, e.mesh.src.n, false);
    return set(k, e);
  };
}

function limit(plants) {
  if (!LAYOUT) return plants;
  const max = { flower: 12, aroid: 70, ...(CFG.limits || {}) },
    per = CFG.per || { fanpalm: 16, strelitzia: 10 },
    seen = {},
    fl = [];
  const rank = (p) => (p.hero ? 10 : 0) + (p.q || 0) + (p.I || 0) * 0.5;
  const keep = new Set();
  for (const p of plants.slice().sort((a, b) => rank(b) - rank(a))) {
    const sp = SPECIES[p.species];
    if (!sp) continue;
    const g = sp.group;
    if (g === 'flower' && p.species !== 'orchid') {
      const fk = 'f_' + p.species;
      if ((seen[fk] || 0) >= (CFG.perFlower || 6)) {
        p.swap = true;
        keep.add(p);
        continue;
      }
      seen[fk] = (seen[fk] || 0) + 1;
      keep.add(p);
      continue;
    }
    const k = per[p.species] ? p.species : g,
      lim = per[p.species] || (g !== 'flower' && max[g]);
    if (lim && (seen[k] = (seen[k] || 0) + 1) > lim) {
      keep.add(p);
      p.swap = true;
      continue;
    }
    keep.add(p);
  }
  return plants
    .filter((p) => keep.has(p))
    .map((p) => {
      if (!p.swap) return p;
      const sub = p.h > 0.9 ? (p.h > 1.5 ? 'shrub' : 'fern') : p.seed % 3 ? 'fern' : 'calathea';
      const h = clamp(p.h, SPECIES[sub].h[0], SPECIES[sub].h[1]);
      return { ...p, species: sub, h, r: crownR(sub, h), cap: costOf(sub, h, p.q ?? 0.5) };
    });
}

const NOZ = [];
let bankEnv;
const STAMP = {
  fern: [3, 4],
  maiden: [1, 3],
  calathea: [2, 2],
  cover: [1, 4],
  nest: [1, 3],
  shrub: [3, 2],
  begonia: [1, 2],
  areca: [2, 2],
  fanpalm: [1, 2],
  colocasia: [2, 2],
};
function stamp(F, C, S) {
  const sp = SPECIES[S.species],
    y = S.y ?? F.env.ground(S.x, S.z),
    r = S.r ?? sp.k * S.h,
    cover = sp.group === 'cover';
  if (CFG.tend?.lens && !cover && S.z > -9 && F.env.cam(S.x, y + S.h * 0.7, S.z) < r * 1.2 + CFG.tend.lens)
    return false;
  if (cover)
    for (let i = 0; i < 5; i++) {
      const x = S.x + Math.cos(i * 1.257) * r * 0.8,
        z = S.z + Math.sin(i * 1.257) * r * 0.8;
      if (Math.abs(F.env.ground(x, z) - y) > 0.12 || F.env.path(x, z) < 0.02) return false;
    }
  else if (F.env.free(S.x, y + S.h * 0.7, S.z) < -0.05 && sp.group !== 'palm') return false;
  const [nb, nv] = STAMP[S.species],
    u = (S.h - sp.h[0]) / (sp.h[1] - sp.h[0]),
    b = clamp((u * nb) | 0, 0, nb - 1),
    hsh = Math.imul(S.seed | 0, 2654435761) >>> 0,
    kin = CFG.kin ? (S.taxon ?? S.form) : undefined,
    kn = CFG.kin?.[S.species],
    v = (hsh >>> 7) % (kn && kin !== undefined ? kn : nv),
    key = `${S.species}_${b}_${v}` + (kn && kin !== undefined ? '_' + kin : '');
  let e = F.protos.get('m_' + key);
  if (!e) {
    bankEnv ||= openEnv();
    const h = mix(sp.h[0], sp.h[1], (b + 0.5) / nb),
      q = CFG.stampQ ?? 0.5,
      rr = cover ? 0.4 : C[S.species].r(h);
    const T = new Flora('bank', bankEnv, { sites: [], lean: true, chunk: () => 'k', post: F.post });
    T.curClass = F.curClass;
    T.curSp = F.curSp;
    T.fin = F.fin;
    T.guard = true;
    hookInst(T);
    T.grow(C, {
      species: S.species,
      x: 0,
      y: 0,
      z: 0,
      h,
      r: rr,
      q,
      cap: costOf(S.species, h, q) * (CFG.stampK ?? 0.9),
      seed: 1000 + b * 77 + v * 13 + S.species.length * 7,
      moist: sp.niche.moist,
      I: sp.niche.I + (v % 2) * 0.1,
      care: CFG.dress?.care?.[S.species] ?? 0.45,
      age: 0.5 + 0.15 * v,
      ...(kn && kin !== undefined ? (S.taxon ? { taxon: kin } : { form: kin }) : {}),
    });
    const byMat = {};
    const get = (m) => (byMat[m] ||= new Mesh(2048));
    for (const c of T.ch.values()) get(c.mat).add(c.m);
    for (const pe of T.protos.values()) for (const it of pe.list) get(pe.mat).add(pe.mesh.src, it.xf);
    const probe = [],
      L = byMat.leaf;
    if (L && L.n)
      for (let i = 0; i < 16; i++) {
        const o = ((((i * 0.618034 + 0.1) % 1) * L.n) | 0) * 20;
        probe.push([L.d[o] * 0.9, L.d[o + 1], L.d[o + 2] * 0.9]);
      }
    e = { h, r: rr, tris: 0, list: [], probe };
    if (byMat.bark && L && byMat.bark.tris < 4000) {
      const k = byMat.bark;
      for (let i = 0; i < k.n; i++) {
        const o = i * 20;
        k.d[o + 6] = 0.5;
        k.d[o + 7] = 0.5;
        k.d[o + 16] = CFG.tag ? 6 : 3;
        k.d[o + 17] = 0.4;
        k.d[o + 18] = (CFG.tag ? 32 * (F.curClass || 0) + 5 : 0) + 0.5;
        k.d[o + 19] = 0.02;
      }
      L.add(k);
      delete byMat.bark;
    }
    for (const [mat, m] of Object.entries(byMat)) {
      if (!m.ni) continue;
      F.protos.setRaw('s_' + key + '_' + mat, { mesh: { src: m, g: m.build(), m }, mat, list: e.list, o: {} });
      e.tris += m.tris;
    }
    F.protos.setRaw('m_' + key, e);
  }
  if (!e.tris) return false;
  const rng = makeRng(S.seed + 5),
    k = clamp(S.h / e.h, 0.7, 1.4),
    kr = clamp(r / e.r, k * 0.85, k * 1.2),
    a0 = rng() * 6.283;
  let xf = null,
    kr2 = kr;
  for (let t = 0; t < (cover ? 1 : 8) && !xf; t++) {
    if (t === 3) kr2 = kr * 0.85;
    if (t === 6) kr2 = kr * 0.7;
    const M = X.trs([S.x, y - 0.02, S.z], a0 + t * 1.3, [kr2, k, kr2]);
    let bad = 0;
    if (!cover)
      for (const [px, py, pz] of e.probe) {
        const X0 = M[0] * px + M[1] * py + M[2] * pz + M[3],
          Y0 = M[4] * px + M[5] * py + M[6] * pz + M[7],
          Z0 = M[8] * px + M[9] * py + M[10] * pz + M[11];
        if (F.env.free(X0, Y0, Z0) < -0.12 && ++bad > 2) break;
        if (Y0 < F.env.ground(X0, Z0) - 0.05 && py > 0.1 && ++bad > 2) break;
      }
    if (bad <= 2) xf = M;
  }
  if (!xf) return false;
  const ph = rng();
  e.list.push({ xf, p: [ph, rng(), 0, 0] });
  const st = (F.stats[S.species] ||= { n: 0, tris: 0, ms: 0 });
  st.n++;
  st.tris += e.tris;
  return true;
}

function yieldTo(S, sp, clears) {
  const r = S.r ?? crownR(S.species, S.h);
  const hit = (h) => {
    const tallish = (sp.kind === 'palm' && S.species === 'kentia') || sp.group === 'treefern';
    const hs = tallish ? [h * 0.8, h * 0.95] : [h * 0.3, h * 0.55, h * 0.8, h];
    for (const c of clears) {
      if (c(S.x, S.y + 0.2, S.z) < 0 && S.species !== 'cover') return true;
      for (const y of hs) {
        if (c(S.x, S.y + y, S.z) < 0.05) return true;
        for (let i = 0; i < 8; i++) {
          const a = i * 0.785,
            k = r * 0.75;
          if (c(S.x + Math.cos(a) * k, S.y + y, S.z + Math.sin(a) * k) < 0) return true;
        }
      }
    }
    return false;
  };
  if (sp.group === 'cover') return clears.some((c) => c(S.x, S.y + S.h, S.z) < -0.1) && S.h > 0.2 ? null : S;
  if (!hit(S.h)) return S;
  if (S.hero) return S;
  if (sp.cls === 4 || S.species === 'marginal' || sp.group === 'climb')
    return sp.group === 'climb' && S.species === 'creeper' ? S : null;
  for (const f of [0.7, 0.5, 0.35]) {
    const h = S.h * f;
    if (h < 0.25) break;
    if (sp.cls === 1) break;
    if (!hit(h)) return { ...S, h, r: r * Math.sqrt(f), cap: S.cap && S.cap * f };
  }
  if (sp.cls === 1) return { ...S, species: 'fern', h: 0.4, r: 0.4, cap: costOf('fern', 0.4, S.q ?? 0.5), swapped: 1 };
  return sp.cls >= 2 && !hit(0.2) ? { ...S, species: 'fern', h: 0.25, r: 0.3, cap: 1500 } : null;
}
const avoidWater = (x, z) =>
  (z < -0.1 && x < 1.2 * ss(-2.6, -1.2, z) && x > -2.75 + Math.max(0, z + 1.0) * 1.1) ||
  Math.hypot(x + 2.15, z + 2.05) < 0.8;

function settle(plants, env) {
  const out = [];
  for (const p of plants) {
    const sp = SPECIES[p.species];
    if (sp.cls <= 3 || p.species === 'litter') {
      if (sp.cls > 0 && !env.plantable(p.x, p.z, sp.cls >= 2 ? 0.04 : 0.1)) {
        let q = null;
        if (sp.cls <= 2 || p.hero)
          for (let i = 0; i < 16 && !q; i++) {
            const a = i * 2.4,
              d = 0.2 + i * 0.05,
              x = p.x + Math.cos(a) * d,
              z = p.z + Math.sin(a) * d;
            if (
              env.plantable(x, z, 0.12) &&
              !out.some((o) => SPECIES[o.species].cls === sp.cls && Math.hypot(o.x - x, o.z - z) < 0.3)
            )
              q = { ...p, x, z };
          }
        if (!q) {
          if (p.hero) out.push(p);
          continue;
        }
        out.push({ ...q, y: env.ground(q.x, q.z) });
        continue;
      }
      out.push({ ...p, y: env.ground(p.x, p.z) });
    } else out.push(p);
  }
  const kinds = ['fern', 'clivia', 'calathea', 'maiden', 'impatiens', 'nest'],
    rg = makeRng(4242);
  (env.sockets || []).forEach((s, i) => {
    const [x, y, z] = s.pos,
      hang = y > 1.8,
      sp = SPECIES[s.species] ? s.species : hang ? 'fern' : s.r > 0.13 ? 'fern' : s.r > 0.1 ? 'clivia' : kinds[i % 6],
      h = s.h || (hang ? 0.3 : clamp(s.r * 5, 0.25, 0.8)),
      q = 0.6;
    out.push({
      species: sp,
      x,
      y,
      z,
      h,
      r: crownR(sp, h) * (hang ? 1.2 : 0.9),
      seed: 6000 + i * 53,
      q,
      cap: costOf(sp, h, q),
      pot: 1,
      layer: 'under',
      care: 0.9,
      age: 0.7,
      I: 0.7,
      near: 3,
    });
    if (hang)
      for (let j = 0; j < 3; j++) {
        const a = rg() * 6.28 + j * 2;
        out.push({
          species: 'hanging',
          x: x + Math.cos(a) * s.r * 0.8,
          y: y + 0.02,
          z: z + Math.sin(a) * s.r * 0.8,
          h: rg.range(0.4, 0.75),
          r: 0.12,
          n: [0, -1, 0],
          seed: 6500 + i * 17 + j,
          q,
          cap: 1500,
          pot: 1,
          layer: 'under',
          near: 3,
        });
      }
  });
  return out;
}
