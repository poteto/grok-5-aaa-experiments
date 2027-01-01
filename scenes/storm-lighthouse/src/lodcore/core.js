import { unpackU8 } from '../engine/zstd.js';
import { mxCollect, mxAttach, mxFrame, mxDraw } from '../geofx/masonry/index.js'; /*geofx-masonry*/
export { mxEarly as lodcoreEarly } from '../geofx/masonry/index.js'; /*geofx-masonry*/

import { Geo, MAT, xform, IDENT } from '../station/geo.js';
import { LAYOUT } from '../station/layout.js';
import { lodControl } from './control.js';
import { extraProviders } from './registry.js';
import { filmCameras, makeViewFn } from './cameras.js';
import {
  copyMesh,
  view as meshView,
  boundsOf,
  packInst,
  instScale,
  isIdentity,
  xformBox,
  classify,
  windingOf,
  applyMarks,
  chunks,
  geoFrom,
  densifyGeo,
} from './mesh.js';
import { runJobs, splitJob, joinTrees, prebuild, creaseMesh, ladderFor, SHADING } from './reduce.js';
import { unpack, pack } from './kit/lod.js';
import { Builder, compile, PLAIN } from './draw.js';
import { debugShader, flagShader } from './debug.js';
import { compare } from './kit/match.js';

export const DEFAULTS = {
  errors: [0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.8],
  treeMin: 12000,
  minTris: 48,
  part: 200000,
  restReduce: true,
  buildBudget: 4e6,
  reducer: 'hybrid',
  shading: null,
  shadingScale: SHADING,
  cull: true,
};
const warn = (...a) => console.warn('[lodcore]', ...a);

export async function readAsset(url) {
  const u =
    url instanceof URL
      ? url
      : /^(https?|file|blob|data):/.test(url) || url.startsWith('/')
        ? new URL(url, import.meta.url)
        : new URL('../../' + url.replace(/^\.\//, ''), import.meta.url);
  const r = await fetch(u);
  if (!r.ok) throw new Error(`lodcore: ${u} -> ${r.status}`);
  let raw = new Uint8Array(await r.arrayBuffer());
  raw = await unpackU8(raw);
  return raw;
}

async function loadProviders() {
  let list = [];
  try {
    const m = await import('./providers.js');
    list = [...(m.PROVIDERS || m.default || [])];
  } catch (e) {
    console.error('[lodcore] providers.js failed to load', e);
  }
  list.push(...extraProviders());
  const seen = new Set(),
    out = [];
  for (let p of list) {
    if (p && !p.build && p.default) p = p.default;
    if (!p?.build) continue;
    const k = p.name || p;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

export function lodcoreStart(ctx, world, scene) {
  try {
    const ctl = lodControl(ctx.engine);
    const host = new Map();
    scene.pages.forEach((pg, p) =>
      pg.items.forEach((it) => host.set(it.m, { ...it, page: p, pg, wind: pg.V ? pg.V[it.v0 * 32 + 24] & 192 : -1 })),
    );
    const h = { ctx, world, scene, ctl, host, ready: null };
    h.ready = build(h).catch((e) => {
      console.error('[lodcore] build failed; base meshes stay.', e);
      ctl.register('core', { stats: () => ({ source: 0, drawn: 0, error: String(e) }) });
      return null;
    });
    return h;
  } catch (e) {
    console.error('[lodcore]', e);
    return null;
  }
}

function worldBox(lo, hi, inst) {
  if (!inst) return [lo, hi];
  const L = [Infinity, Infinity, Infinity],
    H = [-Infinity, -Infinity, -Infinity],
    b = [0, 0, 0, 0, 0, 0];
  for (let o = 0; o < inst.length; o += 16) {
    xformBox(inst, o, lo, hi, b);
    for (let a = 0; a < 3; a++) {
      L[a] = Math.min(L[a], b[a]);
      H[a] = Math.max(H[a], b[a + 3]);
    }
  }
  return [L, H];
}
const spins = (inst) => {
  if (inst) for (let o = 15; o < inst.length; o += 16) if (inst[o] !== 0) return true;
  return false;
};
const valid = (g) => g && g.nv > 0 && g.ni >= 3 && g.b && g.idx;

async function build(h) {
  const { ctx, world, host } = h,
    E = ctx.engine;
  const cfg = { ...DEFAULTS, ...(E.options?.lodcore || {}) };
  cfg.shadingScale = { ...SHADING, ...(E.options?.lodcore?.shadingScale || {}) };
  const providers = await loadProviders();
  const R = { cfg, provs: [], srcs: [], dropped: [], hidden: new Map(), times: {}, errors: [] };
  if (!providers.length) return R;
  let cameras = [];
  const t00 = performance.now();
  try {
    cameras = await filmCameras(E);
  } catch (e) {
    warn('no film cameras; keeping every source', e);
  }
  const view = makeViewFn(cameras);
  const find = (q) =>
    typeof q === 'function'
      ? world.meshes.filter(q)
      : q instanceof RegExp
        ? world.meshes.filter((m) => q.test(m.name || ''))
        : world.meshes.filter((m) => m.name === q);
  const resolve = (q) => (q && typeof q === 'object' ? [q] : find(q));
  const broken = new Set();
  for (const p of providers) {
    const P = { p, name: p.name || 'provider' + R.provs.length, on: null, srcs: [] };
    const mine = [];
    const env = (P.env = {
      ctx,
      device: ctx.device,
      world,
      Geo,
      MAT,
      xform,
      IDENT,
      layout: LAYOUT,
      cameras,
      find,
      view,
      readAsset,
      geoFrom,
      densify: densifyGeo,
      packHierarchy: pack,
      compare,
      SHADING,
      crease: (g, o) => {
        const m = creased(copyMesh(g), o);
        return geoFrom(m.buf, m.idx, m.nv);
      },
      prebuild: (g, o) => prebuild(g.b.slice(0, g.nv * 32), g.idx.subarray(0, g.ni), o),
      add(s) {
        if (!s) return null;
        const r = { s, P, name: s.name || `${P.name}-${mine.length}` };
        mine.push(r);
        return r.name;
      },
    });
    const t = performance.now();
    try {
      await p.build(env);
    } catch (e) {
      console.error(`[lodcore] provider ${P.name} failed; its base meshes stay.`, e);
      R.errors.push(`${P.name}: ${e.message || e}`);
      continue;
    }
    P.buildMs = Math.round(performance.now() - t);
    R.provs.push(P);
    for (const r of mine) {
      let q = null;
      try {
        q = prepare(r, resolve);
      } catch (e) {
        warn('bad source', r.name, e);
        r.why = String(e);
      }
      if (q) {
        R.srcs.push(q);
        continue;
      }
      R.dropped.push({ name: r.name, why: r.why });
      if (r.why !== 'empty')
        for (const x of repList(r.s)) {
          const part = isPart(x);
          if (!part || x.all || x.instAll) for (const m of resolve(part ? x.mesh : x)) broken.add(m);
        }
    }
  }
  const t1 = performance.now();
  R.times.provide = R.provs.reduce((a, P) => a + P.buildMs, 0);
  const parent = R.srcs.map((_, i) => i),
    root = (i) => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
  const owner = new Map();
  R.srcs.forEach((r, i) => {
    for (const x of r.rep)
      if (x.all) {
        const k = x.mesh;
        if (owner.has(k)) parent[root(i)] = root(owner.get(k));
        else owner.set(k, i);
      }
  });
  const keep = new Set(),
    bad = new Set();
  for (const m of broken) if (owner.has(m)) bad.add(root(owner.get(m)));
  R.srcs.forEach((r, i) => {
    if (r.s.keep || (!keep.has(root(i)) && view(r.wlo, r.whi).seen)) keep.add(root(i));
  });
  R.srcs = R.srcs.filter((r, i) => {
    const g = root(i);
    if (keep.has(g) && !bad.has(g)) return true;
    R.dropped.push({ name: r.name, why: bad.has(g) ? 'group member failed' : 'unseen' });
    return false;
  });
  for (const r of R.srcs)
    for (const x of r.rep) {
      if (!host.has(x.mesh)) continue;
      let H = R.hidden.get(x.mesh);
      if (!H)
        R.hidden.set(
          x.mesh,
          (H = { mesh: x.mesh, h: host.get(x.mesh), parts: [], provs: new Set(), shProvs: new Set() }),
        );
      H.parts.push({ ...x, P: r.P, sh: r.shadow !== 'base' });
      H.provs.add(r.P);
      if (r.shadow !== 'base') H.shProvs.add(r.P);
    }
  const rests = [];
  for (const H of R.hidden.values()) {
    const m = H.mesh,
      g = m.geo,
      nt = (g.ni / 3) | 0,
      nI = m.inst ? m.inst.length / 16 : 0;
    const flat = !m.inst || (nI === 1 && isIdentity(m.inst));
    const split = (n, claims) => {
      const keys = new Map([['', []]]),
        tag = new Array(n).fill('');
      for (const c of claims) {
        const id = R.provs.indexOf(c.P) + (c.sh ? 's' : 'b');
        for (const [a, b] of c.spans)
          for (let i = Math.max(0, a); i < Math.min(n, b); i++) {
            const t = tag[i];
            let k = keys.get(t);
            if (k.some((q) => q.id === id)) continue;
            const nk = t + ',' + id;
            if (!keys.has(nk)) keys.set(nk, [...k, { id, P: c.P, sh: c.sh }]);
            tag[i] = nk;
          }
      }
      const out = new Map();
      for (let i = 0; i < n; i++) {
        const t = tag[i];
        let L = out.get(t);
        if (!L) out.set(t, (L = []));
        L.push(i);
      }
      return [...out]
        .filter(([t]) => !(H.provs.size === 1 && keys.get(t).some((q) => q.sh)))
        .map(([t, L]) => ({ claims: keys.get(t), L }));
    };
    const triClaims = [],
      instClaims = [];
    for (const x of H.parts) {
      if (x.all) (flat ? triClaims : instClaims).push({ ...x, spans: [[0, flat ? nt : nI]] });
      else if (x.ranges)
        triClaims.push({ ...x, spans: x.ranges.map(([a, b]) => [Math.floor(a / 3), Math.floor(b / 3)]) });
      else if (x.insts)
        (flat ? triClaims : instClaims).push({
          ...x,
          spans: flat ? (x.insts.includes(0) ? [[0, nt]] : []) : x.insts.map((k) => [k, k + 1]),
        });
    }
    if (H.parts.some((x) => x.all && (x.sh || !H.shProvs.size)) && H.provs.size === 1) continue;
    const gather = (L) => {
      const I = new Uint32Array(L.length * 3);
      L.forEach((t, i) => {
        I[i * 3] = g.idx[t * 3];
        I[i * 3 + 1] = g.idx[t * 3 + 1];
        I[i * 3 + 2] = g.idx[t * 3 + 2];
      });
      return I;
    };
    const T = split(nt, triClaims);
    for (const tp of T) {
      const I = gather(tp.L),
        q = { H, flat, I, claims: tp.claims };
      if (!flat)
        q.groups = split(nI, instClaims).map((ip) => {
          const A = new Float32Array(ip.L.length * 16);
          ip.L.forEach((k, i) => A.set(m.inst.subarray(k * 16, k * 16 + 16), i * 16));
          return { claims: [...tp.claims, ...ip.claims], inst: A };
        });
      if (!flat && !q.groups.length) continue;
      if (tp.L.length < nt) {
        const keepT = new Uint8Array(nt);
        for (const t of tp.L) keepT[t] = 1;
        const O = [];
        for (let t = 0; t < nt; t++) if (!keepT[t]) O.push(t);
        q.outside = gather(O);
      }
      rests.push(q);
    }
  }
  R.baseTris = 0;
  for (const H of R.hidden.values()) R.baseTris += (H.mesh.geo.ni / 3) * (H.mesh.inst ? H.mesh.inst.length / 16 : 1);
  for (const q of rests)
    if (!q.claims.length)
      R.baseTris -=
        (q.I.length / 3) * (q.flat ? 1 : q.groups.reduce((a, g) => a + (g.claims.length ? 0 : g.inst.length / 16), 0));
  const jobs = [],
    jobOf = [],
    hostJobs = [];
  let budget = cfg.buildBudget;
  const hostLib = ctx.services.perf?.geometry;
  const eyes = cameras.filter((c, i) => i % 8 === 4 || i === 0).map((c) => c.position);
  for (const r of R.srcs) {
    const s = r.s,
      nt = r.M.idx.length / 3,
      mode = s.reduce || 'simplify';
    r.mode = mode;
    const kind = s.shading ?? (mode === 'thin' ? null : (r.P.p.shading ?? cfg.shading));
    r.k = 1;
    if (kind != null) {
      if (Object.hasOwn(cfg.shadingScale, kind) && cfg.shadingScale[kind] > 0) {
        r.k = cfg.shadingScale[kind];
        r.shading = kind;
      } else warn(r.name, 'unknown shading', kind, '; use', Object.keys(cfg.shadingScale).join(', '));
    }
    r.ladder = s.errors || ladderFor(cfg.errors, r.k);
    if (s.levels?.length) {
      r.mode = 'authored';
      continue;
    }
    if (s.chain?.length) {
      r.mode = 'chain';
      r.chain = s.chain.map((l) => ({ error: l.error ?? l.err ?? 0, idx: Uint32Array.from(l.idx || l.indices) }));
      continue;
    }
    if (s.hierarchy && r.flat) {
      try {
        const H = s.hierarchy,
          T = H.data && H.u32 ? H : unpack(typeof H === 'string' || H instanceof URL ? await readAsset(H) : H);
        for (let i = 0; i < T.indices.length; i++)
          if (T.indices[i] >= r.M.nv) throw new Error('hierarchy does not match geo');
        if (Math.abs(T.sourceTriangles - nt) > nt * 0.05 + 8)
          throw new Error(`hierarchy has ${T.sourceTriangles} triangles, geo has ${nt}`);
        r.tree = T;
        r.mode = 'tree';
        continue;
      } catch (e) {
        r.tree = null;
        warn('bad hierarchy on', r.name, e);
      }
    }
    if (mode === 'none') continue;
    if (mode === 'thin') {
      const opts = {
        errors: s.errors ? s.errors.map((e) => e / r.scale) : null,
        eyes,
        ...(typeof s.thin === 'object' ? s.thin : {}),
      };
      jobs.push({ kind: 'thin', bytes: r.M.b, nv: r.M.nv, idx: r.M.idx, inst: r.flat ? null : r.inst, opts });
      jobOf.push(r);
      continue;
    }
    if (nt < cfg.minTris) {
      r.mode = 'none';
      continue;
    }
    if (nt > budget) {
      r.mode = 'none';
      r.capped = true;
      continue;
    }
    budget -= nt;
    const reducer = s.reducer || (mode === 'host' || mode === 'kit' ? mode : cfg.reducer);
    if (reducer === 'host' && hostLib?.build) {
      hostJobs.push(r);
      r.mode = 'host';
      continue;
    }
    const tree = r.flat && (mode === 'tree' || (mode !== 'chain' && nt >= cfg.treeMin));
    r.mode = tree ? 'tree' : 'chain';
    const errs = r.ladder.map((e) => e / r.scale);
    const job = {
      kind: tree ? 'tree' : 'chain',
      reducer,
      bytes: r.M.b,
      nv: r.M.nv,
      idx: r.M.idx,
      errors: errs,
      opts: { ...(s.kit || {}) },
    };
    for (const j of tree && reducer !== 'kit' ? splitJob(job, cfg.part) : [job]) {
      jobs.push(j);
      jobOf.push(r);
    }
  }
  if (cfg.restReduce)
    for (const q of rests) {
      const m = q.H.mesh,
        g = m.geo,
        nt = q.I.length / 3;
      if (m.soft || m.noLod || nt > budget || nt < (q.flat ? cfg.treeMin : cfg.minTris)) continue;
      budget -= nt;
      let sc = 1;
      if (!q.flat) {
        sc = 0;
        const n = m.inst.length / 16;
        for (let i = 0; i < n; i++) sc += instScale(m.inst, i * 16);
        sc = sc / n || 1;
      }
      const job = {
        kind: q.flat ? 'tree' : 'chain',
        reducer: 'hybrid',
        bytes: g.b.slice(0, g.nv * 32),
        nv: g.nv,
        idx: q.I,
        errors: cfg.errors.map((e) => e / sc),
        opts: {},
      };
      for (const j of splitJob(job, q.flat ? cfg.part : Infinity, q.outside)) {
        jobs.push(j);
        jobOf.push(q);
      }
    }
  const hostP = Promise.all(
    Object.values(
      hostJobs.reduce((g, r) => {
        (g[r.ladder.join()] ||= []).push(r);
        return g;
      }, {}),
    ).map(async (L) => {
      try {
        const plan = await hostLib.build(
          L.map((r) => ({
            bytes: r.M.b,
            nv: r.M.nv,
            idx: r.M.idx,
            offset: 0,
            inst: r.flat ? null : r.inst,
            noChunk: !r.flat,
            tag: r,
          })),
          { errors: L[0].ladder },
        );
        for (const it of plan.items) (it.mesh.tag.parts ||= []).push(it);
      } catch (e) {
        warn('host simplifier failed', e);
      }
    }),
  );
  const res = await runJobs(jobs, cfg.workers);
  await hostP;
  const got = new Map();
  res.forEach((o, i) => {
    const r = jobOf[i];
    if (!got.has(r)) got.set(r, []);
    got.get(r).push(o);
  });
  for (const [r, L] of got) {
    const bad = L.find((o) => o.error);
    if (bad) {
      warn('reduction failed for', r.name || r.H.mesh.name, bad.error);
      r.mode = 'none';
    } else if ('thin' in L[0]) {
      const T = L[0].thin,
        mk = (l) => ({ ...l, mesh: meshView(l.bytes.buffer, l.nv ?? r.M.nv, l.idx || r.M.idx) });
      if (!T || (!r.flat && !T.levels.length)) r.mode = 'none';
      else if (r.flat) {
        r.thin = T.map((g) => ({ ...g, levels: g.levels.map((l) => (l.bytes ? mk(l) : l)) }));
        r.fit = T[0].levels.slice(1).map((l) => +l.cov.toFixed(3));
      } else {
        r.chain = T.levels.map(mk);
        r.thinI = T.order;
        r.fit = T.levels.map((l) => +l.cov.toFixed(3));
        for (const l of r.chain) {
          const [lo, hi] = boundsOf(l.mesh.f, null, l.mesh.nv);
          for (let a = 0; a < 3; a++) {
            r.lo[a] = Math.min(r.lo[a], lo[a]);
            r.hi[a] = Math.max(r.hi[a], hi[a]);
          }
        }
      }
    } else if (L[0].tree) r.tree = joinTrees(L);
    else r.chain = L[0].chain;
  }
  R.times.reduce = Math.round(performance.now() - t1);
  const B = new Builder();
  B.limit = Math.min(B.limit, Math.floor((ctx.device.limits?.maxBufferSize || 268435456) / 32) - 16);
  const add = (it) => {
    it.id = B.items.length;
    B.items.push(it);
    return it;
  };
  const cullOf = (mark) => (!cfg.cull ? 0 : mark === 0 ? 1 : mark === 64 ? 2 : 0);
  const box = (lo, hi, pad) =>
    Float64Array.from([lo[0] - pad, lo[1] - pad, lo[2] - pad, hi[0] + pad, hi[1] + pad, hi[2] + pad]);
  const mono = (L) => {
    let e = 0;
    L.forEach((l, i) => {
      l.error = i ? (e = Math.max(e, +l.error || 0)) : 0;
    });
    return L;
  };
  const treeOf = (H, off, ni, pad, scale) => {
    const first = B.addIdx(H.indices, off),
      F = new Float32Array(H.data),
      U = new Uint32Array(F.buffer),
      col = new Uint8Array(H.count);
    let top = 0;
    for (let i = 0; i < H.count; i++) {
      U[i * 16 + 14] += first;
      top = Math.max(top, H.level[i]);
      const e = F[i * 16 + 12] * scale;
      col[i] = e > 0 ? Math.max(1, Math.min(6, 1 + Math.ceil(Math.log2(e / 0.0105)))) : 0;
    }
    return {
      F,
      U,
      count: H.count,
      near: Math.max(0.05, H.near),
      pad,
      cap: Math.max(H.sourceTriangles * 3, ni),
      col,
      out: {},
      H,
      top,
    };
  };
  for (const r of R.srcs) {
    const s = r.s,
      pad = r.C.swayMax + 0.02 + (r.flat ? 0.6 * Math.max(0, r.rec[14]) : 0);
    const base = {
      src: r,
      bias: (s.bias > 0 ? s.bias : 1) * r.k,
      sbias: s.bias > 0 ? s.bias : 1,
      maxDist: s.maxDist || 0,
      shadow: r.shadow === 'lod',
      cull: cullOf(r.C.mark) + (r.flag ? 3 : 0),
      rec: r.rec,
      pad,
    };
    const blocks = [r.M];
    for (const l of r.authored || r.chain || []) if (l.mesh) blocks.push(l.mesh);
    if (r.thin) for (const g of r.thin) for (const l of g.levels) if (l.mesh) blocks.push(l.mesh);
    const total = blocks.reduce((a, m) => a + m.nv, 0),
      { page, base: b0 } = B.alloc(total);
    let at = b0;
    for (const m of blocks) {
      m.at = at;
      B.put(page, at, m);
      at += m.nv;
    }
    base.page = page;
    const lv = (error, idx, off = b0) => ({ error, first: B.addIdx(idx, off), count: idx.length });
    const place = (levels, lo, hi) =>
      add(
        r.flat
          ? { ...base, levels: mono(levels), box: box(lo, hi, pad) }
          : { ...base, levels: mono(levels), lo, hi, inst: r.inst, thin: r.thinI || null },
      );
    r.nLevels = 1;
    if (r.tree) {
      const T = treeOf(r.tree, b0, r.M.idx.length, pad, r.scale);
      r.nLevels = T.top + 1;
      add({ ...base, box: box(r.lo, r.hi, pad), tree: T });
    } else if (r.thin) {
      for (const g of r.thin) {
        place(
          g.levels.map((l) => (l.mesh ? lv(l.error, l.mesh.idx, l.mesh.at) : lv(0, l.idx))),
          g.lo,
          g.hi,
        );
        r.nLevels = Math.max(r.nLevels, g.levels.length);
      }
    } else if (r.parts) {
      for (const it of r.parts) {
        place(
          it.levels.map((l) => lv(l.error, l.idx)),
          it.lo,
          it.hi,
        );
        r.nLevels = Math.max(r.nLevels, it.levels.length);
      }
    } else if (r.authored || r.chain?.length) {
      const L = [lv(0, r.M.idx)];
      for (const l of r.authored || r.chain)
        L.push(l.mesh ? lv(l.error, l.mesh.idx, l.mesh.at) : lv(l.error, l.idx || []));
      r.nLevels = L.length;
      r.errs = L.map((l) => l.error);
      place(L, r.lo, r.hi);
    } else if (r.flat) {
      for (const I of chunks(r.M.f, r.M.idx, 16000)) {
        const [lo, hi] = boundsOf(r.M.f, I);
        place([lv(0, I)], lo, hi);
      }
    } else place([lv(0, r.M.idx)], r.lo, r.hi);
    r.P.srcs.push(r);
  }
  const ext = new Map();
  for (const q of rests) {
    const H = q.H,
      m = H.mesh,
      g = m.geo;
    if (!ext.has(H.h.page)) ext.set(H.h.page, B.external(H.h.pg.vb));
    const rest = {
      rest: true,
      H,
      page: ext.get(H.h.page),
      cull: H.h.wind < 0 ? 0 : cullOf(H.h.wind),
      bias: 1,
      sbias: 1,
      maxDist: m.lod || 0,
      shadow: H.shProvs.size > 0 && m.shadow !== false,
      pad: 0.3,
      claims: q.claims,
    };
    const v0 = H.h.v0;
    if (q.flat) {
      const rec = m.inst ? m.inst.subarray(0, 16) : PLAIN;
      if (q.tree) {
        const [lo, hi] = boundsOf(g.f, q.I);
        add({ ...rest, rec, box: box(lo, hi, 0.5), tree: treeOf(q.tree, v0, q.I.length, 0.5, 1) });
      } else
        for (const C of chunks(g.f, q.I, 16000)) {
          const [lo, hi] = boundsOf(g.f, C);
          add({ ...rest, rec, box: box(lo, hi, 0.5), levels: [{ error: 0, first: B.addIdx(C, v0), count: C.length }] });
        }
    } else {
      const [lo, hi] = boundsOf(g.f, q.I),
        levels = mono([
          { error: 0, first: B.addIdx(q.I, v0), count: q.I.length },
          ...(q.chain || []).map((l) => ({ error: l.error, first: B.addIdx(l.idx, v0), count: l.idx.length })),
        ]);
      for (const ip of q.groups)
        add({ ...rest, claims: ip.claims, lo, hi, inst: ip.inst, levels: levels.map((l) => ({ ...l })) });
    }
  }
  mxCollect(R, B, h); /*geofx-masonry*/
  for (const r of R.srcs) {
    r.group = r.s.group;
    r.M = r.authored = r.thin = r.chain = r.parts = null;
    r.s = null;
    r.rep = null;
    r.C = null;
  }
  R.gpu = B.items.length ? compile(ctx.device, B) : null;
  R.items = B.items;
  R.times.total = Math.round(performance.now() - t00);
  return R;
}

const repList = (s) => [
  ...(Array.isArray(s.replaces) ? s.replaces : s.replaces ? [s.replaces] : []),
  ...(s.hide || []),
];
const isPart = (x) => x && typeof x === 'object' && !x.geo && 'mesh' in x;

const creased = (m, o) => {
  const c = creaseMesh(m.b, m.nv, m.idx, o);
  return meshView(c.buf, c.nv, c.idx);
};

function prepare(r, resolve) {
  const s = r.s;
  let g = s.geo,
    levels = s.levels || [];
  if (!g && levels.length) {
    g = levels[0].geo;
    levels = levels.slice(1);
  } else if (levels.length && levels[0].geo === g) levels = levels.slice(1);
  if (!valid(g)) {
    r.why = 'empty';
    return null;
  }
  for (let i = 0; i < g.ni; i++)
    if (!(g.idx[i] < g.nv)) {
      r.why = 'index out of range';
      return null;
    }
  const flag = s.instanced === true || s.inst === true;
  r.inst = s.inst === true || s.inst === false ? null : packInst(s.inst);
  if (s.inst && typeof s.inst !== 'boolean' && !r.inst) {
    r.why = 'no instances';
    return null;
  }
  if (spins(r.inst)) {
    r.why = 'spin is left to the host';
    return null;
  }
  r.M = copyMesh(g);
  let crease = s.crease;
  if (crease && (s.chain?.length || s.hierarchy || levels.some((l) => !valid(l.geo) && (l.idx || l.indices)))) {
    warn(r.name, 'crease ignored: prebuilt indices refer to the original vertices; use env.crease first');
    crease = null;
  }
  r.C = classify(r.M, r.inst, s);
  const copies = levels.map((l) => (valid(l.geo) ? copyMesh(l.geo) : null));
  if (r.C.mark !== 128 && copies.some((m) => m && windingOf(m) !== r.C.mark)) r.C.mark = 128;
  applyMarks(r.M, r.C);
  if (crease) r.M = creased(r.M, crease);
  [r.lo, r.hi] = boundsOf(r.M.f, null, r.M.nv);
  if (levels.length)
    r.authored = levels.map((l, i) => {
      const error = +(l.error ?? l.err ?? 0);
      if (!copies[i]) return { error, idx: l.idx || l.indices ? Uint32Array.from(l.idx || l.indices) : [] };
      let m = applyMarks(copies[i], r.C);
      if (crease) m = creased(m, crease);
      const [lo, hi] = boundsOf(m.f, null, m.nv);
      for (let a = 0; a < 3; a++) {
        r.lo[a] = Math.min(r.lo[a], lo[a]);
        r.hi[a] = Math.max(r.hi[a], hi[a]);
      }
      return { error, mesh: m };
    });
  r.flat = !r.inst || (r.inst.length === 16 && isIdentity(r.inst));
  r.rec = r.inst && r.flat ? r.inst.slice(0, 16) : PLAIN;
  if (flag) {
    r.flag = true;
    if (r.flat) {
      r.rec = Array.from(r.rec);
      if (r.rec[12] < 0) r.rec[12] = -2;
    } else for (let o = 12; o < r.inst.length; o += 16) if (r.inst[o] < 0) r.inst[o] = -2;
  }
  const n = r.inst ? r.inst.length / 16 : 1;
  r.scale = 1;
  if (r.inst) {
    let a = 0;
    for (let i = 0; i < n; i++) a += instScale(r.inst, i * 16);
    r.scale = a / n || 1;
  }
  r.tris = r.M.idx.length / 3;
  r.n = n;
  [r.wlo, r.whi] = worldBox(r.lo, r.hi, r.flat ? null : r.inst);
  r.shadow = s.shadow === 'lod' || s.shadow === 'none' ? s.shadow : 'base';
  r.rep = [];
  for (const x of repList(s)) {
    const part = isPart(x);
    const ms = resolve(part ? x.mesh : x);
    if (!ms.length) warn(r.name, 'replaces unknown mesh', part ? x.mesh : x);
    for (const mesh of ms) {
      if (mesh.name === 'rock') {
        r.why = 'the rock mesh belongs to the rock path';
        return null;
      }
      if (spins(mesh.inst) || mesh.proxyOnly) {
        r.why = 'replaced mesh is left to the host';
        return null;
      }
      if (!part || x.all || x.instAll) r.rep.push({ mesh, all: true });
      else if (x.instances || x.inst !== undefined) r.rep.push({ mesh, insts: Array.from(x.instances || [x.inst]) });
      else if (x.ranges || x.i0 !== undefined) r.rep.push({ mesh, ranges: x.ranges || [[x.i0, x.i1]] });
      else r.rep.push({ mesh, all: true });
    }
  }
  return r;
}

function hostGroups(h, geo) {
  const G = geo.scene,
    groups = G.compiled?.groups || [],
    out = new Map();
  const byName = new Map();
  for (const m of h.host.keys()) byName.set(m.name, (byName.get(m.name) || 0) + 1);
  const order = [];
  for (const [m, it] of h.host)
    if (!m.proxyOnly)
      order.push({ m, rank: it.page * 1024 + (geo.cfg?.cull ? (it.wind === 0 ? 1 : it.wind === 64 ? 2 : 0) : 0) });
  order.sort((a, b) => a.rank - b.rank);
  const nameOf = new Map();
  for (const m of h.host.keys()) nameOf.set(m.name, m);
  let i = 0,
    exact = true;
  for (const g of groups) {
    const nm = g.tag?.name;
    if (byName.get(nm) === 1) {
      out.set(g, nameOf.get(nm));
      while (i < order.length && order[i].m !== nameOf.get(nm)) i++;
      continue;
    }
    while (i < order.length && order[i].m.name !== nm) i++;
    if (i >= order.length) {
      exact = false;
      break;
    }
    const o = order[i];
    o.used = (o.used || 0) + g.lv[0].count;
    out.set(g, o.m);
    if (o.used >= o.m.geo.ni) i++;
  }
  return exact ? (g) => out.get(g) : (g) => nameOf.get(g.tag?.name);
}

export async function lodcoreAttach(h, A) {
  if (!h) return null;
  try {
    return await attach(h, A);
  } catch (e) {
    console.error('[lodcore] attach failed; base meshes stay.', e);
    return null;
  }
}
async function attach(h, A) {
  const R = await h.ready;
  if (!R) return null;
  const { ctx, ctl, scene } = h,
    E = ctx.engine,
    d = ctx.device,
    { geo, info } = A;
  const api = { R, version: 1 };
  const stats = () => {
    const V = R.gpu?.views.get('main'),
      on = ctl.enabled();
    const o = {
      active: on,
      source: 0,
      unique: 0,
      base: 0,
      drawn: on && V ? V.tris : 0,
      remainder: on && V ? V.restTris : 0,
      calls: on && V ? V.cmds.length : 0,
      on,
      perLevel: V && on ? Array.from(V.perLevel) : [],
      selectMs: V ? +V.ms.toFixed(3) : 0,
      gpuMB: R.gpu ? +(R.gpu.bytes / 1048576).toFixed(1) : 0,
      loadMs: R.times,
      hostPath: geo?.on?.() ? 'geoLod' : 'drawList',
      path: 'cpu',
      dropped: R.dropped.length,
      capped: R.srcs.filter((r) => r.capped).length,
      errors: R.errors,
      providers: {},
      sources: {},
    };
    for (const P of R.provs)
      o.providers[P.name] = { on: !!P.on, buildMs: P.buildMs, sources: P.srcs.length, source: 0, drawn: 0 };
    const per = on && V ? R.gpu.perSource(V) : new Map();
    for (const r of R.srcs) {
      const dr = per.get(r) || 0,
        q = o.providers[r.P.name];
      o.source += r.tris * r.n;
      o.unique += r.tris;
      q.source += r.tris * r.n;
      q.drawn += dr;
      if (r.group !== undefined) {
        const G = (o.sources[r.group] ||= { mode: r.mode, levels: 0, source: 0, drawn: 0, count: 0 });
        G.levels = Math.max(G.levels, r.nLevels);
        if (r.shading) G.shading = r.shading;
        G.source += r.tris * r.n;
        G.drawn += dr;
        G.count++;
      } else
        o.sources[r.name] = {
          mode: r.mode,
          levels: r.nLevels,
          source: r.tris * r.n,
          drawn: dr,
          ...(r.fit ? { coverage: r.fit } : {}),
          ...(r.shading ? { shading: r.shading } : {}),
        };
    }
    o.base = R.baseTris || 0;
    const K = R.gpu?.views.get('key');
    if (K) o.shadowDrawn = on ? K.tris : 0;
    if (R.dropped.length) o.droppedList = R.dropped.slice(0, 20);
    return o;
  };
  if (!R.provs.length) {
    ctl.register('core', { stats });
    return null;
  }
  let pipes = [A.G, A.G, A.G],
    dbgPipe = null,
    dbgCode = null;
  const lazyCw = {};
  if (R.gpu) {
    const jobs = [];
    pipes = [A.G, A.G, A.G, A.G, A.G, A.G];
    const culled = (desc, i) => {
      if (!R.cfg.cull) return null;
      lazyCw[i + 2] = { ...desc, label: 'lodGbuf.cw', primitive: { cullMode: 'back', frontFace: 'cw' } };
      pipes[i + 2] = null;
      return d
        .createRenderPipelineAsync({ ...desc, label: 'lodGbuf.ccw', primitive: { cullMode: 'back', frontFace: 'ccw' } })
        .then((p) => {
          pipes[i + 1] = p;
        })
        .catch((e) => warn('culling pipelines failed', e.message));
    };
    jobs.push(culled(A.gDesc, 0));
    if (R.srcs.some((r) => r.flag)) {
      const fc = A.code && flagShader(A.code);
      if (fc) {
        const mod = ctx.shader(fc, 'lodFlag'),
          desc = {
            ...A.gDesc,
            label: 'lodFlag',
            vertex: { ...A.gDesc.vertex, module: mod },
            fragment: { ...A.gDesc.fragment, module: mod },
          };
        jobs.push(
          d
            .createRenderPipelineAsync(desc)
            .then((p) => {
              pipes[3] = pipes[4] = pipes[5] = p;
              return culled(desc, 3);
            })
            .catch((e) => warn('instanced-flag pipeline failed', e.message)),
        );
      } else warn('instanced flag unsupported by this G-buffer shader');
    }
    dbgCode = A.code && debugShader(A.code);
    await Promise.all(jobs);
  }
  const hidden = [...R.hidden.values()],
    anyShadow = hidden.some((H) => H.shProvs.size) || R.srcs.some((r) => r.shadow === 'lod');
  const live = (it, sh) => {
    if (!it.rest) return it.src.P.on;
    if (!isHidden(it.H, sh)) return false;
    for (const c of it.claims) if (c.P.on && (!sh || c.sh)) return false;
    return true;
  };
  const isHidden = (H, sh) => {
    for (const P of sh ? H.shProvs : H.provs) if (P.on) return true;
    return false;
  };
  let meshOf = null;
  if (geo?.scene && hidden.length) {
    meshOf = hostGroups(h, geo);
    const G = geo.scene,
      inner = G.draw.bind(G);
    let cur = null;
    const mine = (g) => {
      const H = R.hidden.get(meshOf(g));
      return !H || !isHidden(H, cur);
    };
    const chain = (f) => (f ? (g) => f(g) && mine(g) : mine);
    const sel = G.selector;
    if (sel?.run) {
      const run = sel.run.bind(sel);
      sel.run = (v, mode = {}) => run(v, cur === null ? mode : { ...mode, filter: chain(mode.filter) });
    }
    G.draw = (pass, name, spec) => {
      const sh = !!spec.shadow;
      if (!hidden.some((H) => isHidden(H, sh))) return inner(pass, name, spec);
      if (!sel?.run)
        return inner(pass, name, {
          ...spec,
          filter: ((f) => (g) => {
            const H = R.hidden.get(meshOf(g));
            return (!f || f(g)) && (!H || !isHidden(H, sh));
          })(spec.filter),
        });
      cur = sh;
      try {
        return inner(pass, name, spec);
      } finally {
        cur = null;
      }
    };
  }
  for (const H of hidden) {
    const { pg, i0, m } = H.h;
    H.cl = scene.clusters
      .filter((c) => c.page === pg && c.first >= i0 && c.first < i0 + m.geo.ni)
      .map((c) => ({ c, count: c.count }));
  }
  const setClusters = (mode) => {
    for (const H of hidden) {
      const off = mode !== null && isHidden(H, mode);
      for (const q of H.cl) q.c.count = off ? 0 : q.count;
    }
  };
  const sync = () => {
    const all = ctl.enabled();
    let changed = false;
    for (const P of R.provs) {
      const on = !!(all && !(P.p.off && E.off?.has(P.p.off)));
      if (on !== P.on) {
        P.on = on;
        changed = true;
        try {
          P.p.onToggle?.(on, P.env);
        } catch (e) {
          warn('onToggle', e);
        }
      }
    }
    if (changed) {
      api.version++;
      if (geo?.scene) geo.scene.version++;
      if (anyShadow && E.budget?.cache) E.budget.cache.mat = null;
    }
    if (anyShadow && api.se !== ctl.shadowError) {
      api.se = ctl.shadowError;
      if (E.budget?.cache) E.budget.cache.mat = null;
    }
  };
  sync();
  const ensureDbg = () => {
    if (!dbgPipe && dbgCode) {
      const mod = ctx.shader(dbgCode, 'lodDebug');
      dbgPipe = d.createRenderPipeline({
        ...A.gDesc,
        label: 'lodDebug',
        vertex: { ...A.gDesc.vertex, module: mod },
        fragment: { ...A.gDesc.fragment, module: mod },
      });
      dbgCode = null;
    }
    return dbgPipe;
  };
  const mainSpec = (fr) => {
    const f = fr.frame.views;
    return {
      matrix: f.viewProjNJ || f.viewProj,
      height: E.outH || fr.height,
      error: Math.max(0, +ctl.error || 0),
      eye: f.camPos,
      cull: !info.noCull,
      debug: ctl.debug > 0.5 && !!(dbgPipe || dbgCode),
      live,
    };
  };
  const ANY = Float32Array.of(1 / 110, 0, 0, 0, 0, 1 / 110, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const drawMain = (p, fr, V) => {
    A.fgrp(A.gBG).forEach((g, i) => p.setBindGroup(i, g));
    const dbg = ctl.debug > 0.5 ? ensureDbg() : null;
    R.gpu.draw(p, V, (q, c) => {
      if (dbg) {
        q.setPipeline(c < 0 ? A.G : dbg);
        return;
      }
      if (!pipes[c] && lazyCw[c]) {
        pipes[c] = d.createRenderPipeline(lazyCw[c]);
        delete lazyCw[c];
      }
      q.setPipeline(pipes[c] || A.G);
    });
    p.setPipeline(A.G);
  };
  api.pre = (fr) => {
    sync();
    setClusters(null);
    for (const P of R.provs)
      if (P.p.onFrame)
        try {
          P.p.onFrame(fr, P.on, P.env);
        } catch (e) {
          warn('onFrame', e);
        }
  };
  await mxAttach(h, A, api); /*geofx-masonry*/
  api.frame = (enc, fr) => {
    setClusters(false);
    mxFrame(fr);
    api.V = R.gpu && ctl.enabled() ? R.gpu.update('main', mainSpec(fr), api.version) : null;
  };
  api.draw = (p, fr) => {
    setClusters(null);
    if (api.V && !info.hide) drawMain(p, fr, api.V);
    if (api.V) mxDraw(p); /*geofx-masonry*/
  };
  api.shadow = (p, fr, i, known) => {
    sync();
    if (!anyShadow) return;
    setClusters(true);
    if (!R.gpu || !ctl.enabled()) return;
    const f = fr.frame.views;
    const spec =
      i === 0
        ? {
            matrix: known ? f.keyShadowMat : ANY,
            height: known ? E.keyShadowSize || 4096 : E.beamShadowSize || 1024,
            cull: known,
          }
        : { matrix: f['beamShadowMat' + (i - 1)], height: E.beamShadowSize || 1024, cull: true };
    const V = R.gpu.update(
      i === 0 ? (known ? 'key' : 'ext') : 'beam' + i,
      { ...spec, error: Math.max(0, +ctl.shadowError || 0), far: true, shadow: true, live },
      api.version,
    );
    p.setPipeline(A.Sh);
    R.gpu.draw(p, V);
  };
  ctl.register('core', { stats, api });
  return api;
}
