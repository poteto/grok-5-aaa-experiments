import { SUN_DIR as PLAN_SUN } from '../../world/plan/light.js';
import { take } from '../../fast/cpu/early.js';

import { buffer } from '../gpu.js';
import { bounds } from '../geometry.js';
import { lookAt, perspectiveRevInf, mul } from '../math.js';
import { packVertices } from '../perf/vertex.js';
import { FORMAT, ID_FORMAT, withTail, ID_INSTANCES, ID_ENTRIES } from '../perf/compact.js';
import { compact, varyingExtra } from '../perf/compact-pack.js';
import { SURFACE_WGSL } from '../shaders/surface.js';
import { isTranslucentMaterial } from '../pipelines.js';
import { cutoutPre } from '../perf/cutout.js';
import { select, gather, frustum } from './kit/lod.js';
import * as G from './geo.js';
import * as motion from './motion.js';
import * as deform from './deform.js';
import * as shade from './shade.js';
import { lodBake } from './bake.js';
import { holdFast } from './fast.js';
import { buildLevels, encodeLevels, decodeLevels, fingerprint } from './build.js';
import { shadeFormat, packShade, fits as shadeFits, APPLY } from './format.js';
import { sampleViews, viewOf, footprint } from './views.js';

export const DLOD = {
  px: 1,
  budget: 1.2e6,
  maxPx: 6,
  maxTris: 2.5e6,
  maxMB: 700,
  shadowErr: 0.006,
  kindPx: { solid: 1, foliage: 1, deform: 1 },
  shaded: 0.5,
  kept: 0.75,
  hero: 0.6,
  hold: true,
  shotPx: {},
  fastMB: 120,
  near: 0.7,
};

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const num = (v, d) => (v == null || v === '' || isNaN(+v) ? d : +v);
const now = () => performance.now();

const shared = [];
export function jobsFor(engine, extra = []) {
  const t = engine.options?.tune || {};
  if (num(t.dlod, 1) === 0 || num(t.j8, 1) === 0) return [];
  return [...extra, ...shared, ...(engine.dlodJobs || [])].filter(
    (j) =>
      j &&
      num(t['dlod_' + j.team], 1) !== 0 &&
      num(t['j8_' + j.team], 1) !== 0 &&
      num(t[`j8_${j.team}_${j.part}`] ?? t[`dlod_${j.team}_${j.part}`], j.off ? 0 : 1) !== 0,
  );
}

function pool(n) {
  const idle = [],
    queue = [],
    all = [];
  let seq = 0;
  const next = (w) => {
    const j = queue.shift();
    if (!j) {
      idle.push(w);
      return;
    }
    w.job = j;
    w.postMessage({ id: ++seq, job: j.job });
  };
  const make = () => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    all.push(w);
    w.onmessage = ({ data }) => {
      const j = w.job;
      w.job = null;
      next(w);
      if (data.error) j.no(new Error(data.error));
      else {
        const b = data.out;
        if (b.h) b.h.u32 = new Uint32Array(b.h.data.buffer, b.h.data.byteOffset, b.h.data.length);
        b.ms = data.ms;
        j.ok(b);
      }
    };
    w.onerror = (e) => {
      const j = w.job;
      w.job = null;
      w.dead = true;
      all.splice(all.indexOf(w), 1);
      if (j) local(j);
      for (const q of queue.splice(0)) local(q);
    };
    return w;
  };
  const local = (j) => {
    try {
      const t0 = now(),
        b = buildLevels(j.job);
      b.ms = now() - t0;
      j.ok(b);
    } catch (e) {
      j.no(e);
    }
  };
  let broken = typeof Worker === 'undefined';
  return {
    run(job) {
      return new Promise((ok, no) => {
        const j = { job, ok, no };
        if (broken || G.tris(job.geometry) < 3000) return local(j);
        try {
          const w = idle.pop() || (all.length < n ? make() : null);
          queue.push(j);
          if (w) next(w);
        } catch (e) {
          broken = true;
          const i = queue.indexOf(j);
          if (i >= 0) queue.splice(i, 1);
          local(j);
        }
      });
    },
    close() {
      for (const w of all) w.terminate();
      all.length = 0;
    },
  };
}

function makeView(cam, aspect, height, px, uvp) {
  const m =
    uvp ||
    mul(
      perspectiveRevInf(cam.fovY, aspect, cam.near || 0.05, 0, 0),
      lookAt(cam.position, cam.target, cam.up || [0, 1, 0]),
    );
  return {
    eye: cam.position,
    ppu: height / (2 * Math.tan(cam.fovY / 2)),
    threshold: px,
    planes: frustum(m),
    pad: 0,
    ortho: false,
  };
}
const inView = (P, x, y, z, r) => {
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false;
  }
  return true;
};
const pick = (L, k) => {
  let l = 0;
  while (l + 1 < L.length && L[l + 1].error * k <= 1) l++;
  return l;
};

export function createSystem(engine, r, env = {}) {
  const t = engine.options?.tune || {},
    d = r.device;
  const cfg = { ...DLOD, ...(env.config || {}) };
  cfg.px = num(t.dlod_px, cfg.px);
  cfg.shaded = num(t.dlod_shaded, cfg.shaded);
  cfg.kept = num(t.dlod_shaded, cfg.kept);
  cfg.kindPx = { ...cfg.kindPx };
  for (const k in cfg.kindPx) cfg.kindPx[k] = num(t['dlod_k_' + k], cfg.kindPx[k]);
  cfg.budget = num(t.dlod_budget, cfg.budget);
  cfg.hold = !!num(t.dlod_hold, +cfg.hold);
  cfg.shotPx = { ...cfg.shotPx };
  for (let i = 0; i < 12; i++) if (t['dlod_s' + i] != null) cfg.shotPx[i] = num(t['dlod_s' + i], cfg.px);
  const fixed = t.dlod_px != null;
  const S = (r.lod = {
    on: true,
    px: cfg.px,
    full: !!num(t.dlod_full, 0),
    view: num(t.dlod_view, 0),
    cfg,
    assets: [],
    shots: [],
    draws: [],
    items: [],
    hidden: [],
    rests: [],
    stats: {
      source: 0,
      drawn: 0,
      clusters: 0,
      draws: 0,
      selectMs: 0,
      uploadMs: 0,
      bytes: 0,
      overflow: 0,
      px: cfg.px,
      shot: -1,
      buildMs: 0,
      loadMs: 0,
    },
    errors: [],
    outside: [],
  });
  const own = [];
  const buf = (data, usage, label) => {
    const b = buffer(d, data, usage, label);
    own.push(b);
    S.stats.bytes += b.size;
    return b;
  };
  const empty = (size, usage, label) => {
    const b = d.createBuffer({
      size: Math.max(16, Math.ceil(size / 16) * 16),
      usage: usage | GPUBufferUsage.COPY_DST,
      label,
    });
    own.push(b);
    S.stats.bytes += b.size;
    return b;
  };
  const U = GPUBufferUsage;
  const workers = pool(Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency || 4) - 1)));
  const pending = [];
  const views = env.cameraAt ? sampleViews(env.cameraAt, env.duration || 25) : [];
  for (const c of [...(env.views || []), ...(engine.dlodViews || [])]) views.push(viewOf(c));
  const instBG = (b, offset, size) =>
    d.createBindGroup({
      layout: r.instLayout,
      entries: [{ binding: 0, resource: size ? { buffer: b, offset, size } : { buffer: b } }],
    });
  const find = (q) =>
    typeof q === 'function'
      ? r.objects.filter(q)
      : q instanceof RegExp
        ? r.objects.filter((o) => q.test(o.name || ''))
        : typeof q === 'string'
          ? r.objects.filter((o) => o.name === q)
          : list(q).filter(Boolean);
  const testOf = (w) =>
    !w
      ? null
      : typeof w === 'function'
        ? w
        : w.box
          ? (
              (b) => (x, y, z) =>
                x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5]
            )(w.box.flat())
          : w.sphere
            ? (
                ([cx, cy, cz, R]) =>
                (x, y, z) =>
                  (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 <= R * R
              )(w.sphere)
            : null;
  const cuts = new Map();
  function cut(obj, o = {}) {
    obj = find(obj)[0];
    if (!obj) return null;
    const g = obj.geometry,
      test = testOf(o.where || (o.box && { box: o.box }) || (o.sphere && { sphere: o.sphere }));
    const C = cuts.get(obj) || { obj, index: g.index, inst: null, whole: false };
    const multi = obj.instCount > 1 || o.instances != null;
    if (multi && obj.instData.length === obj.instCount * 16) {
      C.inst ||= Uint8Array.from({ length: obj.instCount }, () => 1);
      const want = o.instances != null ? new Set(list(o.instances)) : null,
        take = [];
      for (let i = 0; i < obj.instCount; i++) {
        if (!C.inst[i]) continue;
        const m = i * 16;
        const c = G.xfPoint(obj.instData, m, ...obj.localBounds.center);
        if (want ? want.has(i) : !test || test(c[0], c[1], c[2], i)) {
          take.push(i);
          C.inst[i] = 0;
        }
      }
      if (!take.length) return null;
      cuts.set(obj, C);
      const I = new Float32Array(take.length * 16);
      take.forEach((i, k) => I.set(obj.instData.subarray(i * 16, i * 16 + 16), k * 16));
      const local = G.normalize(g),
        world = o.local ? null : G.concat(take.map((i) => G.transform(local, obj.instData, i * 16))).geometry;
      return { obj, material: obj.material, geometry: world || local, local, instances: I, ids: take, cut: C };
    }
    let [A, B] = test ? G.splitBy({ position: g.position, index: C.index }, test) : [C.index, new Uint32Array(0)];
    if (test && o.whole) {
      const sub = { position: g.position, index: C.index },
        pc = G.pieces(sub),
        acc = new Float64Array(pc.count * 4),
        P = g.position;
      for (const v of C.index) {
        const p = pc.id[v] * 4;
        acc[p] += P[v * 3];
        acc[p + 1] += P[v * 3 + 1];
        acc[p + 2] += P[v * 3 + 2];
        acc[p + 3]++;
      }
      const yes = Uint8Array.from({ length: pc.count }, (_, p) =>
        acc[p * 4 + 3] &&
        test(acc[p * 4] / acc[p * 4 + 3], acc[p * 4 + 1] / acc[p * 4 + 3], acc[p * 4 + 2] / acc[p * 4 + 3])
          ? 1
          : 0,
      );
      [A, B] = G.splitBy(sub, (x, y, z, i) => yes[pc.id[C.index[i * 3]]]);
    }
    if (!A.length) return null;
    C.index = B;
    cuts.set(obj, C);
    const { geometry, map } = G.extract(G.normalize(g), A);
    return {
      obj,
      material: obj.material,
      geometry,
      local: geometry,
      instances: obj.instData.slice(0, 16),
      map,
      cut: C,
    };
  }
  const pipeKey = (m, layer, vf) =>
    r._pipelineKey(m, layer) +
    (vf ? '|' + vf.key : '') +
    '|' +
    (m.shadeWgsl || '') +
    (m.alphaTest != null ? '|cut' + cutoutPre(r, m) + (m.alphaWgsl || '') : '');
  function pipelineFor(m, layer, g, nInst, shaded, allIndex, like) {
    const has = (vf) => r.pipelines.get(pipeKey(m, layer, vf));
    let C =
      num(t.dlod_pack, 1) && !/instances\s*\[/.test(r._srcOf(m))
        ? compact(g, nInst > 1 ? { maxTable: 16384 } : {})
        : null;
    if (C) C = { data: C.data.slice(), tail: C.tail };
    if (shaded) return { C, vf: shadeFormat(!!C, r.lodShade || APPLY) };
    if (!C) return { C, vf: null };
    const idp = has(ID_FORMAT),
      fp = has(FORMAT),
      raw = has(null);
    const idOk = () => {
      if (m.alphaTest != null || nInst > ID_INSTANCES || (nInst + C.tail.length / 16) * 4 >= ID_ENTRIES) return false;
      const mask = varyingExtra(g.extra, allIndex);
      if (mask & (mask - 1)) return false;
      new Float32Array(C.tail.buffer)[C.tail.length - 13] = mask ? 31 - Math.clz32(mask) : 0;
      return true;
    };
    if (idp && (like === ID_FORMAT || !fp) && idOk()) return { C, vf: ID_FORMAT };
    if (!fp && raw) return { C: null, vf: null };
    return { C, vf: FORMAT };
  }
  function upload(name, g, m, inst, nInst, shadowIndex, o = {}) {
    const layer = r._layerOf({ material: m, layer: o.layer || m.layer });
    const { C, vf } = o.raw
      ? { C: null, vf: o.shaded ? shadeFormat(false, r.lodShade || APPLY) : null }
      : pipelineFor(m, layer, g, nInst, o.shaded, o.allIndex || g.index, o.like);
    const b0 = S.stats.bytes;
    const vb = buf(C ? C.data : packVertices(g), U.VERTEX | U.STORAGE | U.COPY_DST, name);
    const vb2 = o.shaded ? buf(packShade(g, o.shadeK), U.VERTEX, name + ':shade') : null;
    const ib = buf(shadowIndex.length ? shadowIndex : new Uint32Array(3), U.INDEX | U.STORAGE, name);
    const instBuf = o.shareInst
      ? o.shareInst.instBuf
      : buf(C ? withTail(inst, C.tail) : inst, U.STORAGE | U.COPY_DST, name + ':inst');
    const pl = r._getPipeline(m, layer, vf || undefined);
    let mbuf, matBG;
    if (o.shareMat && o.shareMat.pl === pl) ({ mbuf, matBG } = o.shareMat);
    else {
      const mp = new Float32Array(36);
      mp.set(m.params || [], 0);
      if (m.params2) mp.set(m.params2, 16);
      mp.set(pl.sel, 32);
      mbuf = buf(mp, U.UNIFORM | U.COPY_DST);
      matBG = m.sceneCopy
        ? r.sceneCopy.bindGroup(mbuf)
        : d.createBindGroup({
            layout: r.matLayout,
            entries: [
              { binding: 0, resource: { buffer: mbuf } },
              { binding: 1, resource: (m.tex0 || r.whiteTex).createView() },
              { binding: 2, resource: (m.tex1 || r.whiteTex).createView() },
            ],
          });
    }
    const lb = o.bounds || bounds(g);
    const obj = {
      ...(o.extra || {}),
      name,
      geometry: g,
      material: m,
      instances: inst,
      layer,
      vb,
      ib,
      instBuf,
      instCount: nInst,
      instData: inst,
      indexCount: shadowIndex.length,
      mbuf,
      matBG,
      instBG: o.shareInst ? o.shareInst.instBG : instBG(instBuf),
      localBounds: lb,
      pl,
      castShadow: !!o.castShadow && shadowIndex.length > 0,
      visible: true,
      cull: null,
      noCull: false,
      noLod: true,
      noGI: true,
      dynamic: false,
      module: 'dlod',
      dlodStride: C ? 40 : 80,
      dlodVb2: vb2,
    };
    if (C) obj.vtail = C.tail;
    obj.rawGeom = (ownB) => {
      const mk = (a) => {
        const x = buffer(d, a, U.STORAGE, name + ':raw');
        ownB(x);
        return x;
      };
      return [C ? mk(packVertices(g)) : vb, ib];
    };
    obj.worldBounds = r._worldBounds(obj);
    if (obj.castShadow && nInst === 1) obj.liveLod = liveOf(g, shadowIndex, o.groups);
    if (o.liveShadow != null) obj.liveShadow = o.liveShadow;
    obj.dlodBytes = S.stats.bytes - b0;
    if (!o.detached) r.objects.push(obj);
    return obj;
  }
  function liveOf(g, I, groups) {
    const P = g.position,
      spans = groups?.length ? groups : [[0, I.length]];
    return {
      I,
      still: null,
      groups: spans.map(([s0, n]) => {
        const lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9];
        for (let i = s0; i < s0 + n; i++)
          for (let k = 0; k < 3; k++) {
            const v = P[I[i] * 3 + k];
            if (v < lo[k]) lo[k] = v;
            if (v > hi[k]) hi[k] = v;
          }
        return { s: s0, n, lo, hi };
      }),
    };
  }
  function add(spec, who = {}) {
    const A = {
      name: spec.name || `${who.team || 'dlod'}-${S.assets.length}`,
      team: spec.team || who.team || 'other',
      part: who.part || '',
      kind: spec.kind || 'auto',
      path: '',
      engaged: false,
      why: '',
      source: 0,
      drawn: 0,
      levels: 0,
      level: 0,
      bytes: 0,
      ms: 0,
      center: [0, 0, 0],
      radius: 0,
      obj: null,
      stored: false,
    };
    S.assets.push(A);
    const job = (async () => {
      try {
        await prepare(A, spec);
      } catch (e) {
        A.why = String(e?.message || e);
        A.engaged = false;
        S.errors.push(`${A.name}: ${A.why}`);
        console.warn(`dlod ${A.name} skipped: ` + (e?.stack || e));
        release(A.reps || spec.replaces);
      }
      return A;
    })();
    pending.push(job);
    return A;
  }
  const release = (reps) => {
    for (const c of list(reps))
      if (c?.cut) {
        c.cut.failed = true;
      }
  };
  const KINDS = { leaf: 'foliage', petal: 'foliage', flower: 'foliage', body: 'solid', kit: 'auto' };
  async function prepare(A, spec) {
    const t0 = now();
    const host = spec.adopt ? find(spec.adopt)[0] : null;
    if (spec.adopt && !host) throw new Error('nothing to adopt: ' + spec.adopt);
    if (host) {
      if (host.dlod || host.gs || host.ownPipeline || host.soft) throw new Error('cannot adopt ' + host.name);
      const rigged = !!(
        host.skin ||
        host.dynamic ||
        host.lodRig ||
        /^creature-/.test(host.name || '') ||
        host.instData.length !== host.instCount * 16
      );
      A.name = spec.name || host.name;
      spec = {
        ...spec,
        geometry: spec.geometry || host.geometry,
        material: host.material,
        ...(rigged ? { follow: host, bind: false } : { instances: host.instData.slice(0, host.instCount * 16) }),
      };
    }
    const reps = (A.reps = list(spec.replaces).flatMap((c) =>
      c?.cut
        ? [c]
        : find(c)
            .map((o) => cut(o))
            .filter(Boolean),
    ));
    spec = { ...spec, replaces: reps };
    const follow = spec.follow ? find(spec.follow)[0] : null;
    if (spec.follow && !follow) throw new Error('nothing to follow: ' + spec.follow);
    let m =
      typeof spec.material === 'string'
        ? engine.mats[spec.material]
        : spec.material || (spec.mat && engine.mats[spec.mat]) || follow?.material || reps[0]?.material;
    if (!m) throw new Error('no material ' + (spec.mat || spec.material || ''));
    if (spec.doubleSided && !m.doubleSided) m = { ...m, doubleSided: true };
    let inst = spec.instances ? Float32Array.from(spec.instances) : null;
    if (
      !inst &&
      !follow &&
      !host &&
      reps.length === 1 &&
      reps[0].geometry === reps[0].local &&
      !G.isIdentity(reps[0].instances)
    )
      inst = reps[0].instances.slice(0, 16);
    if (!inst && reps.length === 1 && reps[0].ids && spec.local) inst = reps[0].instances;
    const nInst = follow ? 1 : inst ? inst.length / 16 : 1;
    if (!(nInst >= 1) || nInst % 1) throw new Error('instances need 16 floats each');
    const leafy = isTranslucentMaterial(m) || /leaf|bloom|petal|flower|crt-plant/i.test(m.name || '');
    let kind = KINDS[spec.kind] || spec.kind || 'auto';
    if (kind === 'auto') kind = follow || spec.at ? 'deform' : leafy ? 'foliage' : 'solid';
    if (follow && kind !== 'deform') {
      spec.foliage ??= kind === 'foliage';
      kind = 'deform';
    }
    A.kind = kind;
    A.shadeKind =
      spec.shadeKind ||
      (['leaf', 'petal', 'body'].includes(spec.kind) ? spec.kind : leafy ? 'leaf' : follow ? 'body' : 'solid');
    let g = spec.geometry;
    if (spec.generate)
      g = await spec.generate({
        views,
        footprint: (o) => footprint(views, o),
        edge: edgeFor,
        source: reps[0]?.geometry,
        densify: G.densify,
        sunDir: PLAN_SUN,
        M: engine.mats,
      });
    g = G.normalize(g);
    A.source = G.tris(g) * nInst;
    const mo =
      spec.motion === false || host
        ? null
        : spec.motion || spec.air || (kind === 'foliage' && reps.length && !follow ? { from: reps } : null);
    if (mo) g = await bind(g, mo, inst, nInst, A);
    let rig = null,
      parts = null;
    if (follow) {
      if (spec.follow.cut) throw new Error('follow takes a whole object');
      if (spec.bind !== false && follow.skin && (!g.wind || spec.bind))
        g = deform.bindToCage({ ...g }, follow.geometry, {
          src: spec.bind?.src || g.src,
          ...(typeof spec.bind === 'object' ? spec.bind : {}),
        });
      g = { ...g };
      delete g.binding;
      delete g.geometry;
      delete g.bind;
      try {
        rig = env.rigOf?.(engine, follow, g) || null;
      } catch (e) {
        console.warn('dlod rig: ' + e);
      }
      if (rig?.index && !host) rig = null;
      if (rig) {
        spec.foliage ??= rig.foliage;
        if (
          spec.groups !== 1 &&
          !spec.levels?.length &&
          !spec.at &&
          ((spec.foliage && G.tris(g) > 30000) || spec.groups > 1)
        ) {
          const L = rig.groups(spec.groups ? { groups: spec.groups } : { maxTris: 25000 });
          if (L.length > 1) parts = L;
        }
      }
    }
    if (!host && env.codeAo && (spec.plainAo || (spec.plainAo !== false && spec.mat === 'leaf' && !spec.material))) {
      const c = env.codeAo(g, m);
      if (c) {
        g = c.geometry;
        m = c.material;
        spec.coded = true;
      }
    }
    if (spec.coded === undefined) spec.coded = !!(env.isCoded?.(m) || shade.isCoded(m));
    let sh = spec.shade === true ? {} : spec.shade;
    if (sh) {
      sh = { ...sh };
      const sk = spec.shadeKind || (['leaf', 'petal', 'body'].includes(spec.kind) ? spec.kind : null);
      if (sk && !sh.kind) sh.kind = sk;
      if (sh.reach && !sh.radius) sh.radius = sh.reach;
      if (sh.sun && !sh.sunDir && nInst === 1 && !follow) {
        const L = PLAN_SUN;
        if (inst && !G.isIdentity(inst)) {
          const I = G.xfInverse(inst);
          const v = [0, 1, 2].map((i) => I[i * 4] * L[0] + I[i * 4 + 1] * L[1] + I[i * 4 + 2] * L[2]),
            l = Math.hypot(...v);
          sh.sunDir = v.map((x) => x / l);
        } else sh.sunDir = [...L];
      }
      for (const k of ['sun', 'into', 'strength', 'sunStrength', 'apply']) delete sh[k];
    } else sh = null;
    const jg = { ...g };
    delete jg.src;
    delete jg.edge;
    delete jg.pieces;
    delete jg.pin;
    if (!spec.pieces && g.pieces?.length === G.nv(g)) spec.pieces = g.pieces;
    if (!spec.pin && g.pin?.length === G.nv(g)) spec.pin = g.pin;
    const job = {
      geometry: jg,
      kind,
      mat: m.name || '',
      foliage: spec.foliage ?? (kind === 'deform' && leafy),
      instanced: nInst > 1,
      levels: spec.levels,
      keep: spec.keep,
      ratios: spec.ratios,
      lockBorder:
        spec.lockBorder ?? (!!(reps[0] && reps[0].cut.index.length && kind === 'solid' && !reps[0].ids) || undefined),
      poses: spec.poses,
      pin: spec.pin,
      pieces: spec.pieces,
      shade: sh,
      groups: spec.groups ?? (rig ? 1 : undefined),
      clusters: spec.clusters,
      carry: spec.carry,
      dropSmall: spec.dropSmall,
      coded: spec.coded,
      attrs: spec.attrs,
      vertexShade: !!spec.vertexShade,
      opts: m.alphaTest != null && kind === 'foliage' ? { ribbons: false, ...(spec.opts || {}) } : spec.opts,
      rig: rig?.opts,
      parts: parts?.map((p) => ({ index: p.index, pin: p.pin })),
      full: !!num(t.dlod_nobuild, 0),
    };
    let b = null;
    let file = spec.cache || (env.cache && env.cache[A.name]),
      print = null;
    const useCache = !job.full && num(t.dlod_cache, 1) && !S.recording;
    if (useCache && env.cache && !spec.cache && Object.keys(env.cache).length) {
      print = fingerprint(job);
      if (file?.print !== print)
        file =
          Object.values(env.cache).find((f) => f?.print === print) ||
          file ||
          env.cache[Object.keys(env.cache).find((k) => k.replace(/-\d+$/, '') === A.name.replace(/-\d+$/, ''))];
    }
    if (file && useCache) {
      try {
        const url = new URL(file.file || file, env.base || location.href),
          fits = !file.print || file.print === (print || fingerprint(job));
        const got = fits ? await take('dlod:' + url.href, () => storedBytes(url)) : null;
        if (got) {
          b = decodeLevels(job, got.stored ? null : new Uint8Array(got), print, got.stored);
          A.stored = !!b;
        }
      } catch (e) {
        b = null;
      }
      if (!b) {
        A.stale = true;
        S.stats.stale = (S.stats.stale || 0) + 1;
      }
    }
    if (!b) b = await workers.run(job);
    if (S.recording)
      S.recording.push({
        name: A.name,
        print: fingerprint(job),
        ms: Math.round(b.ms || 0),
        bytes: encodeLevels(job, b),
      });
    if (rig) {
      spec.rig = rig;
      spec.parts = parts && b.groups?.length === parts.length ? parts : null;
    }
    A.ms = Math.round(b.ms ?? now() - t0);
    S.stats.buildMs += A.ms;
    if (S.stats.bytes > cfg.maxMB * 1e6) {
      S.stats.overflow++;
      throw new Error('over the GPU memory cap');
    }
    place(A, spec, b, m, inst || Float32Array.from(G.ID16), nInst, follow, reps, host);
  }
  async function bind(g, mo, inst, nInst, A) {
    if (mo === true) return g;
    const srcs = list(mo.from || (mo.skeleton ? [] : mo));
    let from = srcs
      .map((f) =>
        f?.geometry ? (nInst > 1 && f.local ? f.local : f.geometry) : f?.position ? f : find(f)[0]?.geometry,
      )
      .filter((f) => f?.wind);
    const opts = {
      src:
        mo.src ||
        (from.length === 1 && g.src && (from[0] === srcs[0]?.geometry || from[0] === srcs[0]) ? g.src : undefined),
      rigid: mo.rigid,
      reach: mo.reach,
      limb: mo.limb,
      s: mo.s,
    };
    if (mo.skeleton && engine.dlodAir?.bind) {
      const out = { ...g };
      const q = await engine.dlodAir.bind(out, { ...mo, ...opts, instanced: nInst > 1 });
      A.motion = q?.kept ? 'skeleton not declared' : 'skeleton';
      return out;
    }
    if (!from.length) {
      if (mo.skeleton) A.motion = 'no air installed';
      return g;
    }
    let src = from.length > 1 ? G.concat(from.map((f) => G.normalize(f))).geometry : from[0];
    if (nInst === 1 && inst && !G.isIdentity(inst) && list(mo.from)[0]?.ids) src = G.transform(src, G.xfInverse(inst));
    const out = { ...g };
    const q = engine.dlodAir?.bind
      ? await engine.dlodAir.bind(out, { ...mo, ...opts, from: src, instanced: nInst > 1 })
      : null;
    if (!engine.dlodAir?.bind || q?.kept)
      motion.bindMotion(
        out,
        src,
        Object.fromEntries(
          Object.entries({ ...opts, instanced: nInst > 1 || undefined }).filter(([, v]) => v !== undefined),
        ),
      );
    A.motion = 'bound';
    return out;
  }
  function place(A, spec, b, m, inst, nInst, follow, reps, host) {
    let g = b.geometry,
      folded = false;
    const sk = spec.shade && typeof spec.shade === 'object' ? spec.shade : {};
    const shadeK = { ao: sk.strength ?? 1, sun: sk.sunStrength ?? 1 };
    const any = !!(g.ao || g.sun || g.rough) && sk.apply !== false && num(t.dlod_shade, 1) !== 0;
    const layer = r._layerOf({ material: m, layer: spec.layer || m.layer });
    const shaded =
      any &&
      (sk.into === 'side' || (!sk.into && !!(g.sun || g.rough))) &&
      shadeFits(SURFACE_WGSL) &&
      !['glass', 'water', 'particle'].includes(layer);
    if (any && !shaded && g.ao) {
      const c = G.channel(sk.into && sk.into !== 'side' ? sk.into : 'color.a'),
        X = g[c.k] ? g[c.k].slice() : new Float32Array(G.nv(g) * c.s).fill(1);
      const coded = spec.coded && c.k === 'color' && c.i === 3;
      for (let i = 0; i < g.ao.length; i++) {
        const k = Math.max(0.05, 1 - (1 - g.ao[i]) * shadeK.ao),
          j = i * c.s + c.i;
        X[j] = coded ? Math.max(0, Math.min(1, X[j] + Math.log(k) / 5)) : X[j] * k;
      }
      g = { ...g, [c.k]: X };
      folded = true;
    }
    let cast =
      spec.shadow ??
      (host ? (host.castShadow || host.dynShadow ? 'coarse' : 'none') : reps.length || follow ? 'keep' : 'coarse');
    if (cast === true) cast = 'coarse';
    if (cast === false) cast = 'none';
    if (!host && cast !== 'keep' && reps.some((c) => (c.cut.inst ? c.cut.inst.some(Boolean) : c.cut.index.length)))
      cast = 'keep';
    const moving = !follow && (A.kind === 'foliage' || g.wind);
    const it = {
      A,
      spec,
      type: b.type,
      k:
        (spec.px != null ? spec.px / cfg.px : 1) *
        (spec.bias ?? 1) *
        (spec.hero ? cfg.hero : 1) *
        (cfg.kindPx[A.kind] ?? 1) *
        (spec.px == null && (shaded || folded || spec.vertexShade)
          ? A.kind === 'solid' && spec.attrs !== false && !spec.levels
            ? cfg.kept
            : cfg.shaded
          : 1),
      pad: spec.pad ?? (moving ? motion.motionPad(g) : 0.01),
      at: spec.at,
      ranges: [],
      inst,
      nInst,
      follow,
      host,
    };
    let coarse,
      all,
      spans = null;
    const scale0 = follow ? spec.rig?.scale || 1 : G.xfScale(inst),
      serr = spec.shadowErr ?? cfg.shadowErr;
    if (b.type === 'clusters') {
      const h = (it.h = b.h);
      all = h.indices;
      let top = 0;
      for (let i = 0; i < h.count; i++) if (h.level[i] > top) top = h.level[i];
      A.levels = top + 1;
      A.source = h.sourceTriangles;
      A.path = 'clusters';
      it.inv = G.isIdentity(inst) ? null : G.xfInverse(inst);
      it.scale = scale0;
      coarse = gather(
        h,
        select(h, { eye: [0, 0, 0], ppu: scale0, ortho: true, threshold: serr, planes: null, pad: 0 }, { cull: false }),
      ).slice();
      it.cap = Math.min(h.sourceTriangles, cfg.maxTris);
      it.ib = empty(it.cap * 12, U.INDEX, A.name + ':cut');
      it.cpu = null;
      it.prev = null;
      it.selA = new Uint32Array(h.count);
      it.selB = new Uint32Array(h.count);
      it.held = {};
      it.sphere = G.sphereOf(g.position);
    } else {
      const n = b.groups.reduce((a, q) => a + q.levels.reduce((s, l) => s + l.index.length, 0), 0);
      all = new Uint32Array(n);
      let w = 0;
      const sh = [];
      it.groups = b.groups.map((q, gi) => {
        const L = q.levels.map((l) => {
          all.set(l.index, w);
          const o = { first: w, count: l.index.length, error: l.error, tris: l.index.length / 3 };
          w += l.index.length;
          return o;
        });
        sh.push(q.levels[pick(L, scale0 / serr)].index);
        const c = follow ? q.sphere : G.xfPoint(inst, 0, q.sphere[0], q.sphere[1], q.sphere[2]);
        return {
          L,
          held: [],
          c: [c[0], c[1], c[2], q.sphere[3] * scale0],
          local: q.sphere,
          at: spec.parts?.[gi]?.at,
          bone: follow ? boneOf(g, q.levels[q.levels.length - 1].index) : 0,
        };
      });
      coarse = new Uint32Array(sh.reduce((a, x) => a + x.length, 0));
      let o = 0;
      spans = [];
      for (const x of sh) {
        coarse.set(x, o);
        spans.push([o, x.length]);
        o += x.length;
      }
      it.ib = buf(all, U.INDEX, A.name + ':levels');
      if (!follow && nInst === 1 && cfg.hold && num(t.dlod_fast, 1)) it.all = all;
      it.sphere = G.sphereOf(g.position, g.index);
      A.levels = Math.max(...it.groups.map((q) => q.L.length));
      A.path = nInst > 1 ? 'instances' : it.groups.length > 1 ? 'groups' : 'chain';
      if (nInst > 1) {
        const sp = it.groups[0].local;
        it.C = new Float32Array(nInst * 4);
        it.J = new Float32Array(nInst);
        for (let i = 0; i < nInst; i++) {
          const c = G.xfPoint(inst, i * 16, sp[0], sp[1], sp[2]),
            s = G.xfScale(inst, i * 16);
          it.C.set([c[0], c[1], c[2], s], i * 4);
          it.J[i] = 1 + (spec.stagger ?? 0.1) * ((Math.imul(i + 1, 2654435761) >>> 8) / 16777216 - 0.5) * 2;
        }
        it.R = sp[3];
        it.cnt = new Uint32Array(it.groups[0].L.length);
        it.held = {};
        it.pick = new Int8Array(nInst).fill(-2);
        it.out = new Float32Array(nInst * 16);
      }
    }
    const ownI = cast instanceof Uint32Array;
    const keepLive = host && !follow && host.liveLod?.I?.length && sameVerts(host.geometry, g) ? host.liveLod : null;
    if (keepLive && spec.shadow === undefined) {
      const Q = keepLive.still;
      coarse = keepLive.I;
      spans = null;
      if (Q?.length) {
        coarse = new Uint32Array(keepLive.I.length + Q.length);
        coarse.set(keepLive.I);
        coarse.set(Q, keepLive.I.length);
      }
    }
    const shadowI = ownI ? cast : cast === 'coarse' ? coarse : new Uint32Array(0);
    if (ownI) spans = null;
    const stands = !host && (reps.length > 0 || (!!follow && spec.hide !== false));
    const restI = shadowI.length || stands ? shadowI : coarse;
    if (follow) {
      const ex = {
        skin: follow.skin,
        soft: follow.soft,
        solid: follow.solid,
        dynShadow: !host && shadowI.length > 0 && !!follow.dynShadow,
        bounds: follow.bounds,
      };
      it.obj = upload(A.name, g, m, follow.instData, follow.instCount, restI, {
        raw: true,
        shaded,
        shadeK,
        bounds: follow.bounds || follow.localBounds,
        extra: ex,
        castShadow: !!follow.castShadow && shadowI.length > 0,
        layer: follow.layer,
        shareInst: follow,
        shareMat: m === follow.material ? follow : null,
        detached: !!host,
      });
      it.obj.noCull = follow.noCull;
      it.obj.liveLod = undefined;
      it.obj.dynamic = follow.dynamic;
      it.casts = !host && shadowI.length > 0;
      if (!host && spec.hide !== false) hide(follow);
      if (!it.at && spec.rig) {
        it.at = spec.rig.at;
        it.ms = scale0;
      }
      if (!it.at) {
        it.rig = rigMap(follow);
        if (it.rig) it.groups.forEach((q) => (q.bone = it.rig(q.bone)));
        else it.at = followFn(follow, it.sphere);
      }
      A.path = 'follow';
    } else {
      it.obj = upload(A.name, g, m, inst, nInst, restI, {
        shaded,
        shadeK,
        allIndex: all,
        castShadow: shadowI.length > 0,
        liveShadow: spec.liveShadow,
        layer: host?.layer || spec.layer,
        extra: spec.object,
        groups: spans,
        like: (host || reps[0]?.obj)?.pl?.vfmt,
        detached: !!host,
        shareMat: host,
      });
      if (it.C) {
        const tail = it.obj.vtail ? it.obj.vtail.byteLength : 0,
          L = it.groups[0].L.length;
        it.slot = Math.ceil((nInst * 64 + tail) / 256) * 256;
        if (tail && L * it.slot > 64e6) throw new Error('instance tables too large');
        it.ibuf = empty(it.slot * L, U.STORAGE, A.name + ':vis');
        it.bgs = it.groups[0].L.map((_, l) => {
          if (tail) d.queue.writeBuffer(it.ibuf, l * it.slot + nInst * 64, it.obj.vtail);
          return instBG(it.ibuf, l * it.slot, nInst * 64 + tail);
        });
      }
    }
    if (host) {
      const N = it.obj;
      host.vb.destroy();
      if (!host.ibShared) host.ib.destroy();
      if (!follow) host.instBuf.destroy();
      host.cull?.buf?.destroy();
      if (host.castShadow) r.shadowDirty = true;
      for (const k of [
        'geometry',
        'vb',
        'ib',
        'indexCount',
        'instBuf',
        'instBG',
        'mbuf',
        'matBG',
        'pl',
        'rawGeom',
        'dlodStride',
        'dlodVb2',
        'dlodBytes',
      ])
        host[k] = N[k];
      host.vtail = N.vtail;
      host.ibOff = 0;
      host.ibShared = null;
      host.cull = null;
      host.perf = null;
      host.noLod = true;
      if (cast === 'none') {
        host.castShadow = false;
        if (host.dynShadow) host.dynShadow = false;
      }
      host.liveLod = keepLive || N.liveLod || null;
      if (spec.liveShadow != null) host.liveShadow = spec.liveShadow;
      it.obj = host;
    } else if (cast !== 'keep') for (const c of reps) c.cut.noCast = true;
    const obj = it.obj;
    obj.dlod = it;
    obj.boundsPad = it.pad;
    it.stands = stands;
    wire(it, obj, A);
    const wb = it.at
      ? it.at(spec.rig?.times?.[0] ?? 0) || it.at(env.mid?.(spec.rig) ?? 0)
      : it.rig
        ? posed(it, { local: it.sphere, bone: it.groups[0].bone })
        : null;
    A.center = wb
      ? Array.from(wb).slice(0, 3)
      : it.C
        ? obj.worldBounds.center
        : G.xfPoint(inst, 0, it.sphere[0], it.sphere[1], it.sphere[2]);
    A.radius = wb ? wb[3] : it.C ? obj.worldBounds.radius : it.sphere[3] * scale0;
    A.obj = obj;
    A.bytes = obj.dlodBytes + it.ib.size + (it.ibuf?.size || 0);
    A.engaged = true;
    A.shaded = shaded ? 'side' : folded ? 'color.a' : '';
    A.feature = spec.feature ?? meanEdge(g);
    A.px = +(cfg.px * it.k).toFixed(3);
    A.draw =
      (follow ? 'forward, rigged' : 'forward') +
      (obj.dlodStride === 40 ? ', compact' : ', raw') +
      (shaded ? ', side channel' : '') +
      (obj.pl?.pre ? ', prepass' : '');
    A.drawWhy = follow
      ? 'rigged meshes draw outside the GPU scene'
      : 'indices chosen per view draw outside the GPU scene';
    const { minPx, shadeKind, kind: k0, vertexShade, live: lv, at: at0, name: n0 } = spec;
    it.spec = {
      minPx,
      shadeKind,
      kind: k0,
      vertexShade,
      live: lv,
      at: at0,
      name: n0,
      hold: spec.hold,
      fast: spec.fast,
    };
    A.reps = null;
    S.stats.source += A.source;
    S.items.push(it);
  }
  function followFn(f, sp) {
    return () => followAt(f, sp);
  }
  function wire(it, obj, A) {
    it.live = (p) => (live ? drawItem(p, it) : -1);
    it.draw = {
      obj,
      ib: it.ib,
      stride: obj.dlodStride,
      ranges: it.ranges,
      asset: A,
      draw: (p, only) => drawItem(p, it, only),
    };
  }
  const sameVerts = (a, b) => {
    const n = a.position.length;
    if (b.position.length < n) return false;
    for (let i = 0; i < n; i += 97) if (a.position[i] !== b.position[i]) return false;
    return true;
  };
  function meanEdge(g) {
    const P = g.position,
      I = g.index,
      st = Math.max(1, (I.length / 3 / 500) | 0) * 3;
    let s = 0,
      n = 0;
    for (let i = 0; i < I.length; i += st) {
      const a = I[i] * 3,
        b = I[i + 1] * 3;
      s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
      n++;
    }
    return n ? s / n : 0;
  }
  function boneOf(g, I) {
    const W = g.wind;
    if (!W || !I.length) return 0;
    const v = I[((I.length / 6) | 0) * 3] * 4;
    return Math.round(W[v + 2] >= 0.5 ? W[v] : W[v + 1]);
  }
  function rigMap(o) {
    if (!o.skin) return null;
    const vs = o.material.vertexWgsl || '';
    if (/2u \* u32\(v\.wind\.x/.test(vs)) return (k) => 16 + k * 32;
    if (/instances\[o \+ u32\(v\.wind\.x\)\]/.test(vs)) return (k) => 16 + k * 16;
    return null;
  }
  function posed(it, q) {
    const M = it.follow.instData,
      o = q.bone,
      sp = q.local;
    if (o + 12 > M.length) return [...sp];
    const s = G.xfScale(M, o);
    if (!(s > 0)) return null;
    const c = G.xfPoint(M, o, sp[0], sp[1], sp[2]);
    return [c[0], c[1], c[2], sp[3] * s];
  }
  function followAt(o, sp) {
    const M = o.instData;
    if (!o.skin && M) {
      const c = G.xfPoint(M, 0, sp[0], sp[1], sp[2]);
      return [c[0], c[1], c[2], sp[3] * G.xfScale(M)];
    }
    return env.atOf?.(o, sp) || [...sp];
  }
  function hide(o) {
    if (!o.dlodHide) {
      o.dlodHide = true;
      S.hidden.push(o);
    }
  }
  function finishCuts() {
    for (const C of cuts.values()) {
      const o = C.obj;
      if (C.failed || C.done) continue;
      C.done = true;
      hide(o);
      if (C.noCast) {
        o.castShadow = false;
        o.dynShadow = false;
      }
      let g = o.geometry,
        inst = o.instData;
      if (C.inst) {
        const keep = [];
        for (let i = 0; i < C.inst.length; i++) if (C.inst[i]) keep.push(i);
        if (!keep.length) continue;
        inst = new Float32Array(keep.length * 16);
        keep.forEach((i, k) => inst.set(o.instData.subarray(i * 16, i * 16 + 16), k * 16));
      } else {
        if (!C.index.length) continue;
        g = G.extract(G.normalize(g), C.index).geometry;
      }
      const desc = {};
      for (const k of [
        'name',
        'material',
        'layer',
        'giMode',
        'lod',
        'lodBias',
        'hardLod',
        'noLod',
        'boundsPad',
        'gen',
        'meta',
        'inertRig',
        'rig',
        'far',
      ])
        if (o[k] !== undefined) desc[k] = o[k];
      const rest = r.addObject({
        ...desc,
        name: o.name + ':rest',
        geometry: g,
        instances: inst.slice(0, C.inst ? inst.length : o.instCount * 16),
        castShadow: false,
        noGI: true,
      });
      if (rest) {
        rest.dlodRest = o;
        rest.module = o.module;
        S.rests.push(rest);
      }
    }
  }
  function drawItem(p, it, only) {
    const o = it.obj;
    p.setVertexBuffer(0, o.vb);
    if (o.dlodVb2 && only === undefined) p.setVertexBuffer(1, o.dlodVb2);
    p.setIndexBuffer(it.ib, 'uint32');
    let n = 0,
      bg = null;
    for (let i = 0; i < it.ranges.length; i++) {
      if (only !== undefined && only !== i) continue;
      const R = it.ranges[i];
      if (R.bg !== bg) p.setBindGroup(2, (bg = R.bg));
      p.drawIndexed(R.count, R.inst, R.first, 0, R.instFirst);
      n += (R.count / 3) * R.inst;
    }
    return n;
  }
  let live = false;
  S.drawOne = (p, o) => drawItem(p, o.dlod);
  const trim = (px, dist) =>
    px <= cfg.px ? px : cfg.px + (px - cfg.px) * (cfg.near + (1.3 - cfg.near) * Math.min(1, dist / 6));
  function localView(it, V, full) {
    let eye = V.eye,
      planes = V.planes;
    const s = it.scale;
    if (it.inv) {
      eye = G.xfPoint(it.inv, 0, eye[0], eye[1], eye[2]);
      const M = it.inst;
      planes = planes.map((p) => {
        const x = p[0] * M[0] + p[1] * M[4] + p[2] * M[8],
          y = p[0] * M[1] + p[1] * M[5] + p[2] * M[9],
          z = p[0] * M[2] + p[1] * M[6] + p[2] * M[10],
          l = Math.hypot(x, y, z) || 1;
        return [x / l, y / l, z / l, (p[0] * M[3] + p[1] * M[7] + p[2] * M[11] + p[3]) / l];
      });
    }
    const sp = it.sphere;
    if (!inView(planes, sp[0], sp[1], sp[2], sp[3] + it.pad / s)) return null;
    const dist = Math.max(0, Math.hypot(sp[0] - eye[0], sp[1] - eye[1], sp[2] - eye[2]) - sp[3]) * s;
    return {
      eye,
      ppu: V.ppu,
      planes,
      pad: it.pad / s,
      ortho: false,
      threshold: full ? -1 : trim(V.threshold, dist) * it.k,
    };
  }
  function spansOf(it, C) {
    const h = it.h,
      o = it.obj,
      out = [];
    let at = 0;
    for (const c of C) {
      const k = h.u32[c * 16 + 15],
        l = h.level[c],
        L = out[out.length - 1];
      if (L && L.level === l) L.count += k;
      else out.push({ first: at, count: k, inst: 1, instFirst: 0, level: l, bg: o.instBG, instBG: o.instBG });
      at += k;
    }
    return out;
  }
  const rangeOf = (q, l, o, bg) => {
    const R = (q.R ||= []);
    return R[l] && R[l].bg === bg
      ? R[l]
      : (R[l] = {
          first: q.L[l].first,
          count: q.L[l].count,
          inst: o.instCount,
          instFirst: 0,
          level: l,
          bg,
          instBG: bg,
        });
  };
  function choose(it, V, time, write, held = -1) {
    const e = V.eye,
      full = S.full,
      o = it.obj;
    if (write) it.ranges.length = 0;
    if (full || it.spec.hold === false) held = -1;
    let n = 0,
      lv = 0,
      lw = 0;
    if (it.h) {
      const h = it.h;
      const H = held >= 0 && write ? it.held[held] : null;
      if (H) {
        if (it.prev !== H.C) {
          it.prev = H.C;
          it.lv = H.lv;
          it.whole = H.whole;
          const t0 = now();
          if (H.n) {
            it.cpu = gather(
              h,
              { clusters: H.C, triangles: H.n },
              it.cpu && it.cpu.length >= H.n * 3
                ? it.cpu
                : new Uint32Array(Math.max(H.n, ...Object.values(it.held).map((x) => x.n)) * 3),
            );
            it.cpu = new Uint32Array(it.cpu.buffer);
            d.queue.writeBuffer(it.ib, 0, it.cpu, 0, H.n * 3);
          }
          S.stats.uploadMs += now() - t0;
        }
        S.stats.clusters += H.C.length;
        if (H.n) {
          if (S.view === 1) it.ranges.push(...H.lv);
          else it.ranges.push(H.whole);
        }
        it.A.level = H.level;
        return H.n;
      }
      const v = localView(it, V, full);
      if (!v) return 0;
      let sel = select(h, v, { out: it.selA });
      if (!write) return sel.triangles;
      if (sel.triangles > it.cap) {
        if (full && !it.grown) {
          it.cap = h.sourceTriangles;
          it.ib.destroy();
          it.ib = it.draw.ib = empty(it.cap * 12, U.INDEX, it.A.name + ':cut');
          it.cpu = new Uint32Array(it.cap * 3);
          it.grown = true;
          it.prev = null;
        } else {
          S.stats.overflow++;
          let th = Math.max(v.threshold, 0.5);
          for (let i = 0; i < 12 && sel.triangles > it.cap; i++) {
            th *= 1.5;
            sel = select(h, v, { threshold: th, out: it.selA });
          }
        }
      }
      const C = sel.clusters;
      let same = it.prev && it.prev.length === C.length;
      if (same)
        for (let i = 0; i < C.length; i++)
          if (it.prev[i] !== C[i]) {
            same = false;
            break;
          }
      if (!same) {
        if (!it.cpu || it.cpu.length < sel.triangles * 3) it.cpu = new Uint32Array(it.cap * 3);
        gather(h, sel, it.cpu);
        it.prev = C;
        const sw = it.selA;
        it.selA = it.selB;
        it.selB = sw;
        const t0 = now();
        if (sel.triangles) d.queue.writeBuffer(it.ib, 0, it.cpu, 0, sel.triangles * 3);
        S.stats.uploadMs += now() - t0;
        it.lv = spansOf(it, C);
        it.whole = {
          first: 0,
          count: sel.triangles * 3,
          inst: 1,
          instFirst: 0,
          level: 0,
          bg: o.instBG,
          instBG: o.instBG,
        };
      }
      S.stats.clusters += C.length;
      if (sel.triangles) {
        if (S.view === 1) it.ranges.push(...it.lv);
        else it.ranges.push(it.whole);
      }
      for (const L of it.lv) {
        lv += L.level * L.count;
        lw += L.count;
      }
      it.A.level = lw ? lv / lw : 0;
      return sel.triangles;
    }
    if (it.C) {
      const L = it.groups[0].L,
        C = it.C,
        cnt = it.cnt,
        HI = held >= 0 ? it.held[held] : null;
      cnt.fill(0);
      let changed = false;
      for (let i = 0; i < it.nInst; i++) {
        const x = C[i * 4],
          y = C[i * 4 + 1],
          z = C[i * 4 + 2],
          s = C[i * 4 + 3],
          R = it.R * s;
        let l = -1;
        if (inView(V.planes, x, y, z, R + it.pad)) {
          const dist = Math.max(Math.hypot(x - e[0], y - e[1], z - e[2]) - R, 0.01);
          if (full) l = 0;
          else if (HI) l = HI[i];
          else if (!(it.spec.minPx && ((2 * R) / dist) * V.ppu < it.spec.minPx))
            l = pick(L, ((V.ppu / dist) * s) / (trim(V.threshold, dist) * it.k * it.J[i]));
          if (l >= 0) {
            cnt[l]++;
            n += L[l].tris;
          }
        }
        if (write && it.pick[i] !== l) {
          it.pick[i] = l;
          changed = true;
        }
      }
      if (!write) return n;
      if (changed) {
        const t0 = now();
        for (let l = 0; l < L.length; l++) {
          if (!cnt[l]) continue;
          let w = 0;
          const X = it.out,
            Y = it.inst;
          for (let i = 0; i < it.nInst; i++)
            if (it.pick[i] === l) {
              for (let j = 0; j < 16; j++) X[w + j] = Y[i * 16 + j];
              w += 16;
            }
          d.queue.writeBuffer(it.ibuf, l * it.slot, it.out, 0, w);
        }
        S.stats.uploadMs += now() - t0;
      }
      for (let l = 0; l < L.length; l++)
        if (cnt[l]) {
          const R = rangeOf(it.groups[0], l, o, it.bgs[l]);
          R.inst = cnt[l];
          it.ranges.push(R);
          lv += l * cnt[l];
          lw += cnt[l];
        }
      it.A.level = lw ? lv / lw : 0;
      return n;
    }
    const at = it.at ? it.at(time) : null;
    if (it.at && !at) return 0;
    for (const q of it.groups) {
      const c = q.at ? q.at(time) : at || (it.rig ? posed(it, q) : q.c);
      if (!c) continue;
      if (!inView(V.planes, c[0], c[1], c[2], c[3] + it.pad + (it.follow ? (it.ms ? 0.05 : 0.25) : 0))) continue;
      const dist = Math.max(Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]) - c[3], 0.01),
        s = it.ms || (at || it.rig ? c[3] / (q.local[3] || 1) : scale0Of(it));
      const l = full
          ? 0
          : held >= 0 && q.held[held] != null
            ? q.held[held]
            : pick(q.L, ((V.ppu / dist) * s) / (trim(V.threshold, dist) * it.k)),
        L = q.L[l];
      n += L.tris;
      if (write) {
        const bg = it.follow ? it.follow.instBG : o.instBG,
          R = rangeOf(q, l, o, bg);
        R.inst = o.instCount;
        it.ranges.push(R);
        lv += l * L.tris;
        lw += L.tris;
      }
    }
    if (write) it.A.level = lw ? lv / lw : 0;
    return n;
  }
  const scale0Of = (it) => (it.s0 ??= G.xfScale(it.inst));
  const count = (V, time) => {
    let n = 0;
    for (const it of S.items)
      if (!it.follow || it.ms || (it.follow.visible && it.follow.instCount > 0)) n += choose(it, V, time, false);
    return n;
  };
  function holdShot(id, px, cams, asp, H) {
    const views = cams.map(([c, tt]) => [makeView(c, asp, H, px), tt]);
    for (const [V] of views) V.planes = V.planes.map((p) => [p[0], p[1], p[2], p[3] + 0.3]);
    let total = 0;
    for (const it of S.items) {
      if (it.h) {
        const vs = views.map(([V]) => localView(it, V, false)).filter(Boolean);
        let sel = vs.length
          ? select(it.h, vs, { threshold: Math.min(...vs.map((v) => v.threshold)) })
          : { clusters: new Uint32Array(0), triangles: 0 };
        if (sel.triangles > it.cap) {
          S.stats.overflow++;
          let th = Math.max(sel.threshold, 0.5);
          for (let i = 0; i < 12 && sel.triangles > it.cap; i++) {
            th *= 1.5;
            sel = select(it.h, vs, { threshold: th });
          }
        }
        const C = sel.clusters.slice(),
          lv = spansOf(it, C);
        let a = 0,
          b = 0;
        for (const L of lv) {
          a += L.level * L.count;
          b += L.count;
        }
        it.held[id] = {
          C,
          n: sel.triangles,
          lv,
          level: b ? a / b : 0,
          whole: {
            first: 0,
            count: sel.triangles * 3,
            inst: 1,
            instFirst: 0,
            level: 0,
            bg: it.obj.instBG,
            instBG: it.obj.instBG,
          },
        };
        total += sel.triangles;
        continue;
      }
      if (it.C) {
        const L = it.groups[0].L,
          C = it.C,
          HI = (it.held[id] = new Int8Array(it.nInst));
        for (let i = 0; i < it.nInst; i++) {
          const x = C[i * 4],
            y = C[i * 4 + 1],
            z = C[i * 4 + 2],
            s = C[i * 4 + 3],
            R = it.R * s;
          let best = L.length;
          for (const [V] of views) {
            const e = V.eye,
              dist = Math.max(Math.hypot(x - e[0], y - e[1], z - e[2]) - R, 0.01);
            if (it.spec.minPx && ((2 * R) / dist) * V.ppu < it.spec.minPx) continue;
            const l = pick(L, ((V.ppu / dist) * s) / (trim(px, dist) * it.k * it.J[i]));
            if (l < best) best = l;
          }
          HI[i] = best === L.length ? -1 : best;
        }
        continue;
      }
      (it.seen ||= {})[id] = false;
      for (const q of it.groups) {
        let best = q.L.length - 1;
        for (const [V, tt] of views) {
          const at = it.at ? it.at(tt) : null;
          if (it.at && !at) continue;
          const c = q.at ? q.at(tt) : at || (it.rig ? posed(it, q) : q.c);
          if (!c) continue;
          const e = V.eye,
            dist = Math.max(Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]) - c[3], 0.01),
            s = it.ms || (at || it.rig ? c[3] / (q.local[3] || 1) : scale0Of(it));
          if (!it.seen[id] && inView(V.planes, c[0], c[1], c[2], c[3] + it.pad)) it.seen[id] = true;
          const l = pick(q.L, ((V.ppu / dist) * s) / (trim(px, dist) * it.k));
          if (l < best) best = l;
        }
        q.held[id] = best;
      }
    }
    return total;
  }
  function solve(V, time, want) {
    if (want) {
      V.threshold = want;
      return { px: want, tris: count(V, time) };
    }
    let px = cfg.px;
    V.threshold = px;
    let n = count(V, time);
    if (fixed || n <= cfg.budget) return { px, tris: n };
    let lo = px,
      hi = px;
    while (n > cfg.budget && hi < cfg.maxPx) {
      lo = hi;
      hi = Math.min(cfg.maxPx, hi * 1.6);
      V.threshold = hi;
      n = count(V, time);
    }
    for (let i = 0; i < 4 && n <= cfg.budget; i++) {
      const mid = (lo + hi) / 2;
      V.threshold = mid;
      const k = count(V, time);
      if (k <= cfg.budget) {
        hi = mid;
        n = k;
      } else lo = mid;
    }
    return { px: hi, tris: n };
  }
  function solveShots() {
    S.shots = [];
    if (!env.cameraAt) return;
    const moves = S.items.some((it) => it.follow && !it.ms),
      T = r.temporal,
      saved = { ...T },
      t0 = r.time || 0;
    const pose = (c, tt) => {
      if (!moves) return;
      Object.assign(T, { reset: true, dt: 0 });
      for (const u of engine.updaters) u(tt, engine);
      r.time = tt;
      for (const h of r.frameHooks) h(c, tt);
    };
    const asp = (r.ow || 16) / (r.oh || 9),
      H = r.oh || 1080,
      by = new Map();
    for (let tt = 0.02; tt < (env.duration || 25); tt += 0.25) {
      const c = env.cameraAt(tt),
        id = c.shot ?? 0;
      let s = by.get(id);
      if (!s) by.set(id, (s = { id, t0: tt, t1: tt, px: cfg.px, tris: 0, cams: [] }));
      s.t1 = tt;
      s.cams.push([c, tt]);
    }
    const was = S.full;
    S.full = false;
    for (const s of by.values()) {
      const step = Math.max(1, Math.floor(s.cams.length / 5)),
        want = fixed ? 0 : cfg.shotPx[s.id] || 0,
        use = [];
      for (let i = 0; i < s.cams.length; i += step) use.push(s.cams[i]);
      if (use[use.length - 1] !== s.cams[s.cams.length - 1]) use.push(s.cams[s.cams.length - 1]);
      if (want) s.px = want;
      for (const [c, tt] of use) {
        pose(c, tt);
        const q = solve(makeView(c, asp, H, cfg.px), tt, want);
        s.px = Math.max(s.px, q.px);
        s.tris = Math.max(s.tris, q.tris);
      }
      if (cfg.hold) {
        const dense = s.cams.filter((_, i) => i % 2 === 0 || i === s.cams.length - 1);
        for (let round = 0; ; round++) {
          if (moves) pose(use[use.length >> 1][0], use[use.length >> 1][1]);
          holdShot(s.id, s.px, dense, asp, H);
          let m = 0;
          for (const [c, tt] of use) {
            pose(c, tt);
            const V = makeView(c, asp, H, s.px);
            let k = 0;
            for (const it of S.items)
              k += it.h
                ? it.spec.hold === false
                  ? choose(it, V, tt, false)
                  : it.held[s.id].n
                : choose(it, V, tt, false, s.id);
            m = Math.max(m, k);
          }
          s.tris = m;
          s.held = true;
          if (want || fixed || m <= cfg.budget * 1.05 || s.px >= cfg.maxPx || round >= 5) break;
          s.px = Math.min(cfg.maxPx, s.px * Math.max(1.15, Math.min(2, m / cfg.budget)));
        }
      }
      delete s.cams;
      S.shots.push(s);
    }
    S.shots.forEach((s, i) => {
      s.t0 = i ? s.t0 - 0.25 : 0;
    });
    S.full = was;
    if (moves) {
      pose(env.cameraAt(t0), t0);
      Object.assign(T, saved);
    }
  }
  let cam = null,
    time = 0,
    solved = false;
  function onPath(a, b, tt) {
    if (env.freeStops && b.fStop !== a.fStop && env.freeStops.some((q) => q.f === b.fStop && tt >= q.t0 && tt <= q.t1))
      return false;
    if (
      Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > 0.05 ||
      Math.abs(a.fovY / b.fovY - 1) > 0.03
    )
      return false;
    const ax = a.target[0] - a.position[0],
      ay = a.target[1] - a.position[1],
      az = a.target[2] - a.position[2],
      bx = b.target[0] - b.position[0],
      by = b.target[1] - b.position[1],
      bz = b.target[2] - b.position[2];
    return (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1) > 0.999;
  }
  const sync = () => {
    for (const it of S.items) {
      const f = it.follow;
      if (!f || it.host) continue;
      it.obj.visible = f.visible && f.instCount > 0;
      it.obj.instCount = f.instCount;
      if (it.casts && f.dynShadow) {
        it.obj.dynShadow = true;
        f.dynShadow = false;
      }
    }
  };
  const hook = (c, tt) => {
    cam = c;
    time = tt;
  };
  function frame() {
    if (!solved) S.solve();
    const t0 = now();
    S.stats.uploadMs = 0;
    S.stats.clusters = 0;
    S.draws.length = 0;
    const V = makeView(cam, r.w / r.h, r.oh || r.h, S.px, r.uvp);
    let px = S.px,
      shot = -1,
      held = -1;
    if (!S.manual && !S.full) {
      const base = env.cameraAt?.(time);
      let s = null;
      if (base && !cam.free && onPath(base, cam, time))
        for (const q of S.shots)
          if (q.id === (base.shot ?? 0)) {
            s = q;
            break;
          }
      if (s) {
        px = s.px;
        shot = s.id;
        if (s.held) held = s.id;
      } else if (!fixed) px = solve(V, time).px;
    }
    V.threshold = px;
    S.stats.px = px;
    S.stats.shot = shot;
    S.stats.held = held >= 0;
    let n = 0,
      dc = 0,
      fast = 0;
    const F = r.lodFast,
      useFast = held >= 0 && F?.on && F.ready && !S.view;
    for (const it of S.items) {
      let k = 0;
      it.now = null;
      if (it.obj.visible && it.obj.instCount > 0 && it.A.engaged) {
        k = choose(it, V, time, true, held);
        const c = useFast && it.fast ? it.fast[held] : null;
        if (c && F.ready(c)) {
          it.now = c;
          fast += k;
        }
      } else it.ranges.length = 0;
      it.A.drawn = k;
      n += k;
      dc += it.ranges.length;
      if (it.ranges.length) S.draws.push(it.draw);
    }
    S.stats.drawn = n;
    S.stats.deferred = fast;
    S.stats.draws = dc;
    S.stats.selectMs = now() - t0;
    if (S.stats.selectMs > (S.stats.selectMax || 0)) S.stats.selectMax = S.stats.selectMs;
  }
  function install() {
    r.frameHooks.push(hook);
    r.features.unshift({ name: 'dlod', owner: 'perf', prepare: () => sync(), dispose: () => S.dispose() });
    const vis0 = r._visible;
    let set0 = r.visibleSet,
      inside = false,
      outer;
    let main = false;
    r._visible = function (o, planes) {
      if (o.dlodFast) return live && o.dlodFast.it.now === o.dlodFast && vis0.call(this, o, planes);
      if (o.dlod) {
        if (main && S.on) return !o.dlod.now && o.dlod.ranges.length > 0;
        return !o.dlod.stands && o.indexCount > 0 && vis0.call(this, o, planes);
      }
      if (o.dlodHide) return !(main && S.on) && vis0.call(this, o, planes);
      if (o.dlodRest) return main && S.on && o.dlodRest.visible && vis0.call(this, o, planes);
      return vis0.call(this, o, planes);
    };
    const mine = (outer = function (planes) {
      if (inside) return Object.getPrototypeOf(r).visibleSet.call(this, planes);
      main = !!this._gsMain;
      if (main) sync();
      if (main && S.on && cam) {
        try {
          frame();
        } catch (e) {
          console.warn('dlod off: ' + (e?.stack || e));
          S.errors.push(String(e));
          S.on = false;
        }
      }
      live = main && S.on && !!cam;
      inside = true;
      try {
        const out = set0.call(this, planes);
        if (live && r.gs?.on && !r.gs.active)
          for (const it of S.items)
            if (it.now) {
              it.now = null;
              out.push(it.obj);
            }
        return out;
      } finally {
        main = false;
        inside = false;
      }
    });
    Object.defineProperty(r, 'visibleSet', {
      configurable: true,
      enumerable: true,
      get: () => outer,
      set: (f) => {
        if (inside && f !== mine) set0 = f;
        else outer = f;
      },
    });
  }
  S.set = (o) => {
    if (o.px !== undefined) {
      S.manual = o.px != null;
      S.px = o.px ?? cfg.px;
    }
    if (o.full !== undefined) S.full = !!o.full;
    if (o.view !== undefined) S.view = +o.view;
    if (o.on !== undefined) S.on = !!o.on;
    return S;
  };
  S.setShot = (id, px) => {
    cfg.shotPx[id] = px;
    S.solve();
    return S.shots;
  };
  S.fast = async () => {
    try {
      return await holdFast(engine, r, { maxMB: cfg.fastMB });
    } catch (e) {
      console.warn('dlod fast: ' + e);
    }
  };
  S.regions = () =>
    S.items.map((it) => ({
      name: it.A.name,
      team: it.A.team,
      kind: it.A.shadeKind,
      center: it.A.center,
      radius: it.A.radius,
      feature: it.A.feature,
      groups:
        it.groups && !it.C
          ? it.groups
              .map((q) => (q.at ? q.at(time) : it.rig ? posed(it, q) : it.at ? it.at(time) : q.c))
              .filter(Boolean)
          : null,
      at: it.at ? (tt) => it.at(tt) : it.rig ? () => posed(it, { local: it.sphere, bone: it.groups[0].bone }) : null,
    }));
  S.track = (x) => {
    if (x && !S.outside.includes(x)) S.outside.push(x);
    return x;
  };
  const known = () => {
    try {
      return env.outside?.() || [];
    } catch (e) {
      return [];
    }
  };
  S.report = () => (
    r.lodFast?.describe && S.items.forEach(r.lodFast.describe),
    {
      ...S.stats,
      mb: +(S.stats.bytes / 1e6).toFixed(1),
      shots: S.shots,
      errors: S.errors,
      outside: [...new Set([...S.outside, ...(engine.dlodOutside || []), ...(r.dlodOutside || []), ...known()])].map(
        (x) => {
          let n = 0;
          try {
            n = +(typeof x.drawn === 'function' ? x.drawn() : x.drawn) || 0;
          } catch {}
          return { name: x.name, team: x.team || '', source: x.source || 0, drawn: n, draw: x.draw || 'own selector' };
        },
      ),
      assets: S.assets.map(({ obj, reps, ...a }) => ({
        ...a,
        center: a.center.map((v) => +v.toFixed(3)),
        radius: +a.radius.toFixed(3),
        level: +a.level.toFixed(2),
      })),
    }
  );
  function edgeFor(px = 2, min = 0.0005, max = Infinity, o) {
    const f = footprint(views, { radius: 0.2, ...o });
    return (x, y, z) => {
      const e = f(x, y, z) * px;
      return e > max ? Infinity : Math.max(min, e);
    };
  }
  S.context = (who = {}) => ({
    engine,
    r,
    M: engine.mats,
    tune: t,
    objects: r.objects,
    parts: engine.parts || [],
    acts: engine.acts || [],
    sunDir: PLAN_SUN,
    cameraAt: env.cameraAt,
    views,
    footprint: (o) => footprint(views, o),
    edge: edgeFor,
    addViews: (cs) => {
      for (const c of cs) views.push(viewOf(c));
    },
    find,
    get: (q) => find(q)[0] || null,
    cut,
    add: (spec) => add(spec, who),
    adopt: (obj, spec = {}) => add({ ...spec, adopt: obj }, who),
    hide: (q) => {
      for (const o of find(q)) hide(o);
    },
    densify: G.densify,
    extract: (g, i) => G.extract(g, i).geometry,
    concat: (L) => G.concat(L).geometry,
    transform: G.transform,
    bindMotion: motion.bindMotion,
    bindToCage: deform.bindToCage,
    bakeShade: lodBake,
    track: (x) => S.track({ team: who.team, ...x }),
    rng: (name) => engine.rng('dlod:' + (who.team || '') + name),
    load: async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('missing ' + url);
      return res.arrayBuffer();
    },
  });
  S.add = (spec, who) => add(spec, who);
  S.finish = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
    workers.close();
    finishCuts();
    for (const it of S.items)
      if (it.casts) {
        it.follow.castShadow = false;
        it.follow.dynShadow = false;
      }
    cuts.clear();
    if (S.items.length) {
      if (!env.later) S.solve();
      install();
    }
    const st = S.stats;
    engine.loadLog?.push(
      `dlod: ${S.items.length}/${S.assets.length} assets, ${(st.source / 1e6).toFixed(2)}M source triangles, ${(st.bytes / 1e6).toFixed(0)} MB, build ${Math.round(st.buildMs)} ms` +
        (st.stale ? `, ${st.stale} stored results stale` : '') +
        S.shots.map((s) => ` [${s.id}: ${s.px.toFixed(2)}px ${(s.tris / 1e3).toFixed(0)}k]`).join('') +
        (S.errors.length ? '; skipped ' + S.errors.join('; ') : ''),
    );
    return S;
  };
  S.solve = () => {
    if (!S.items.length) return;
    solved = true;
    for (const it of S.items) it.prev = null;
    try {
      solveShots();
    } catch (e) {
      console.warn('dlod shots: ' + e);
    }
    for (const it of S.items)
      if (it.fast)
        for (const id in it.fast) if (it.fast[id].key !== it.groups.map((q) => q.held[id]).join()) delete it.fast[id];
    if (env.later)
      engine.loadLog?.push(
        'dlod shots:' + S.shots.map((s) => ` [${s.id}: ${s.px.toFixed(2)}px ${(s.tris / 1e3).toFixed(0)}k]`).join(''),
      );
  };
  S.dispose = () => {
    for (const b of own) b.destroy();
    own.length = 0;
  };
  if (num(t.dlod_record, 0)) S.recording = [];
  return S;
}

export async function storedBytes(url) {
  const res = await fetch(url);
  return res.ok ? res.arrayBuffer() : null;
}
