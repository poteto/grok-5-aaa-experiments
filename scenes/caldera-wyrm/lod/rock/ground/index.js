import { loadAsset } from '../../../engine/util.js';
import { parsePack } from '../../../world/codec.js';
import OPT from './opt.js';
import { makeRelief, bedLook } from './bed.js';
import * as loose from './loose.js';
import { worldJob } from '../../../fast/world/pool.js';

const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
let loading = null,
  data = null,
  bed = null,
  eng = null,
  last = null,
  lastKey = '';
const rawBed = !inWorker && OPT.bed ? loadAsset(new URL('./bed.bin', import.meta.url)) : null;
const rawLoose = !inWorker && OPT.loose ? loadAsset(new URL('./loose.bin', import.meta.url)) : null;
rawBed?.catch(() => {});
rawLoose?.catch(() => {});

const loadBed = () =>
  rawBed.then((buf) =>
    worldJob('lodBed', [buf], { prio: 1, local: () => ({ pk: parsePack(buf), a16: null, B: null }) }).then(
      ({ pk, a16, B }) => {
        if (a16) pk._relief = { a16, B };
        return pk;
      },
    ),
  );
const loadLoose = () =>
  rawLoose.then((buf) => {
    const mm = loose.LOOK.morphMax ?? 1600;
    return worldJob('lodLoose', [buf, mm], {
      prio: 1,
      local: () => {
        const pk = parsePack(buf);
        return { pk, kit: loose.prepare(pk) };
      },
    });
  });
let again = null;
export function loadGround() {
  if (data?.kit && !data.kit.chains)
    return (again ||= loadLoose().then((l) => {
      data.loose = l.pk;
      data.kit = l.kit;
      again = null;
      return data;
    }));
  if (!loading) {
    const t0 = performance.now();
    const bedP = rawBed ? loadBed() : null;
    const looseP = rawLoose ? loadLoose() : null;
    loading = Promise.all([bedP, looseP]).then(([b, l]) => {
      data = { bed: b, loose: l ? l.pk : null, fetchMs: performance.now() - t0, kit: l ? l.kit : null };
      return data;
    });
    loading.catch((e) => console.error('lod-rock ground:', e));
  }
  return loading;
}

const active = (E, f) => {
  const s = E.lod ? E.lod.shot(f) : 5;
  return s >= 4 && s <= 7;
};
const tauOf = (E, f) => (E.lodRockGroundTau ? E.lodRockGroundTau(f) : E.lod ? E.lod.px('rock', f) : 1);
const kOf = (E, f) => (E.lod ? E.lod.k(f) : (f.T?.outH || 1080) / (2 * f.cam.ty));
const dbgOf = (E) => (E.lod ? E.lod.debug('rock') : 0);

export function groundBed(E, D, b) {
  eng = E;
  bed = null;
  last = null;
  lastKey = '';
  if (!OPT.bed) {
    b.consts += 'fn rg_vert(p0: vec2f, P: vec4f) -> vec3f { return vec3f(p0 + w_snap(p0), 0.0); }\n';
    return b;
  }
  const p = loadGround();
  b.rgReady = async () => {
    const d = await p;
    if (!d.bed) return;
    const k = d.bed.fields ? d.bed : await loadBed();
    bed = makeRelief(E, D, b, k);
    d.bed.fields = d.bed._relief = null;
  };
  const dis = b.dispose;
  b.dispose = () => {
    groundDispose();
    dis();
  };
  return b;
}
export function groundBedLook(code) {
  return bed && data?.bed ? bedLook(code, data.bed.meta) : code;
}

export function groundLook(code, d) {
  d = d || data;
  return OPT.loose && d?.kit ? loose.look(code, d.kit, eng) : code;
}
export function groundKit(a) {
  eng = a.E;
  last = null;
  lastKey = '';
  const d = a.data || data;
  if (!OPT.loose || !d?.kit) return { meshes: a.meshes, SC: a.SC, stats: {} };
  return loose.kit({ ...a, tick: groundUpdate }, d.kit);
}

export function groundAttach(a) {
  const d = a.data || data;
  eng = eng || a.E;
  if (OPT.loose && d?.kit) loose.attach(a, d.kit);
  const b = a.batch;
  if (b?.frame && !b.rgTick) {
    const fr = b.frame;
    b.rgTick = true;
    b.frame = (f) => {
      fr.call(b, f);
      groundUpdate(f);
    };
  }
}

export function groundUpdate(f) {
  if (!eng || !f?.cam) return;
  const e = f.cam.eye,
    tau = tauOf(eng, f),
    k = kOf(eng, f),
    on = active(eng, f),
    dbg = dbgOf(eng);
  const key = `${f.t}|${e[0]}|${e[1]}|${e[2]}|${f.cam.f[0]}|${f.cam.f[1]}|${tau}|${k}|${dbg}`;
  if (key === lastKey && f === last) return;
  last = f;
  lastKey = key;
  const shot = eng.lod ? eng.lod.shot(f) : 5;
  if (bed) bed.update(f, tau, k, on, dbg, shot);
  if (OPT.loose && data?.kit) loose.update(f, tau, k, on, dbg, shot);
}

export function groundStats() {
  const b = bed?.stats,
    l = OPT.loose && data?.kit ? loose.stats() : null,
    n = Math.max(b?.levels.length || 0, l?.levels.length || 0);
  const levels = Array.from({ length: n }, (_, i) => (b?.levels[i] || 0) + (l?.levels[i] || 0));
  return {
    active: !!((b && b.active) || (l && l.active)),
    sourceTris: (b?.sourceTris || 0) + (l?.sourceTris || 0),
    tris: (b?.tris || 0) + (l?.tris || 0),
    shadowTris: 0,
    levels,
    clusters: (b?.clusters || 0) + (l?.clusters || 0),
    memMB: +((b?.memMB || 0) + (l?.memMB || 0)).toFixed(1),
    loadMs: Math.round((b?.loadMs || 0) + (l?.loadMs || 0) + (data?.kit?.ms || 0)),
    overflow: 0,
    bed: b && { ...b, levels: b.levels.slice() },
    loose: l,
  };
}
export function groundLoaded() {
  if (data?.kit) {
    data.kit = { ms: data.kit.ms };
    data.loose = null;
  }
}
export function groundDispose() {
  bed?.dispose();
  bed = null;
  loose.dispose();
  last = null;
  lastKey = '';
}
