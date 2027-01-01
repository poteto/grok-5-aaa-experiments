/*bk:*/ import { briskDrain as __bdrain } from './core/eng/brisk-drain.js';
/*kb*/ /*bk:*/ import __bln from './core/eng/brisk-lean.js';
/*kb*/ /*bk:*/ import __bgpu from './core/eng/brisk-gpu.js';
/*kb*/ /*bk:*/ import './core/eng/brisk-forest-flite.js';
/*kb*/ import './core/eng/brisk-trim-fmem.js';
/*bk:*/ import __bv from './core/eng/brisk-mem-vram.js';
/*kb*/ /*bk:*/ import __bmem from './core/eng/brisk-mem.js';
/*kb*/ import './core/eng/brisk-trim-tail.js';
import './core/eng/brisk-trim-exact.js';
import { gate as __btGate } from './core/eng/brisk-trim.js';
import * as __onpath from './core/eng/onpath.js';
import { dustInput as __dustInput } from './core/eng/dustplan.js';
import * as __adapt from './core/eng/adapt.js';
import * as __stale from './core/lit/stale.js';
import * as layout from './layout.js';
import { shotCamera } from './shots.js';
import { played } from './vista/open-cam.js';
import { createDevice, Engine, makeBuffer, shader, HAS_MAT_BINDING, DYN_LAYERS } from './core/engine.js';
import { COMMON_WGSL } from './core/common.js';
import { joinLit } from './core/eng/joinlit.js';
import { decodeLight, fallbackLight, decList } from './core/light.js';
import { gunzip, unpack } from './core/util.js';
import { readColumns } from './core/eng/columns.js';
import { freeLook } from './core/eng/freelook.js';
import * as PJ from './parts.js';
import * as MATS from './lib/materials/index.js';
import { swiftGen } from './core/eng/swift-gen.js';
import { standinTrainApi } from './core/trainstub.js';
import { physAhead, unchanged } from './core/eng/physahead.js';
import { measureSeen } from './core/eng/seen.js';
import { xLoad, xPrepare } from './core/x/index.js';
import { swiftPipes } from './core/eng/swift-pipes.js';
import { installWgslPrune } from './core/eng/wgsl-prune.js';
import { bcWarm } from './core/eng/brisk-forest-bc.js';
import { aheadQueue } from './core/eng/ahead.js';

const { PARTS, HAS_LIGHT } = PJ;
const assetURL = (n) => new URL('./assets/' + n, import.meta.url);
const DIRECT_ASSETS = new Set([
  'forest-ascent-crowns.bin',
  'forest-ascent-memory.bin',
  'forest-brisk-grown.bin',
  'forest-brisk-kept.bin',
  'fx-jets.bin',
  'materials-swift-pipes.bin',
  'span-wood-c.bin',
  'terrain-brisk-land.bin',
  'terrain-chasm-wear.bin',
  'terrain-flint-chisel-lite.bin',
  'terrain-flint-cliff-blocks.bin',
  'terrain-flint-early.bin',
  'terrain-land-range.bin',
  'terrain-shelf-rock.bin',
  'train-freight-corner.bin',
  'train-freight-mesh.bin',
  'train-freight-tex.bin',
  'train-haul-ao.bin',
  'train-haul-car.bin',
  'train-haul-loco-surf.bin',
  'train-haul-tex.bin',
  'train-loco-ao.bin',
  'train-loco-surf.bin',
  'train-wear-body.bin',
  'train-wear-freight-surf.bin',
  'train-wear-gear-surf.bin',
  'train-wear-mach-ao.bin',
  'works-chasm-skin.bin',
  'works-timber.bin',
]);
async function fetchAsset(name, optional = false) {
  const r = await fetch(assetURL(name)).catch((e) => {
    if (optional) return null;
    throw e;
  });
  if (!r || !r.ok) {
    if (optional) return null;
    throw new Error('failed to load ' + name);
  }
  return gunzip(await r.arrayBuffer());
}
const DURATION = layout.DURATION;
const fin = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export async function mount(canvas, options = {}) {
  const t0 = performance.now();
  const inGallery = typeof window !== 'undefined' && (!!window.__gallery || canvas?.id === 'gallery-canvas');
  const query = new URLSearchParams(
    inGallery ? '' : (options.query ?? (typeof location !== 'undefined' ? location.search : '')),
  );
  __btGate(query, options, inGallery, PARTS);
  const rawCache = new Map();
  const origFetch = typeof window !== 'undefined' ? window.fetch : null;
  if (origFetch && !window.__ihpFetchWrap) {
    window.__ihpFetchWrap = rawCache;
    window.fetch = function (u, init) {
      const url = typeof u === 'string' ? u : u && (u.url || u.href);
      if (!init && url && (/\/assets\/[^/?]+\.bin$/.test(url) || /\/parts\/terrain\/ledge\/mat-rock\.bin$/.test(url))) {
        const c = window.__ihpFetchWrap;
        if (c) {
          let p = c.get(url);
          if (!p) {
            p = origFetch
              .call(this, u)
              .then(async (r) =>
                r.ok ? { ok: true, status: r.status, buf: await r.arrayBuffer() } : { ok: false, status: r.status },
              );
            p.catch(() => c.delete(url));
            c.set(url, p);
          }
          return p.then((x) => new Response(x.ok ? x.buf.slice(0) : null, { status: x.status }));
        }
      }
      return origFetch.apply(this, arguments);
    };
  }
  const pre = new Map();
  if (!query.has('noprefetch')) {
    const PRIO = (a) => {
      if (
        a === 'materials-swift-pipes.bin' ||
        a === 'terrain-brisk-land.bin' ||
        a === 'terrain-land-range.bin' ||
        a === 'terrain-flint-early.bin'
      )
        return 0;
      if (a.startsWith('light')) return 1;
      if (
        a === 'terrain-flint-chisel-lite.bin' ||
        a.startsWith('terrain-') ||
        a.startsWith('alps-') ||
        a === '__mat-rock'
      )
        return 2;
      if (a.startsWith('works-') || a === 'span-wood-c.bin') return 3;
      if (a.startsWith('forest-') || a.startsWith('cover-')) return 4;
      return 5;
    };
    const list = [
      ...(PJ.ASSETS || []).filter(
        (a) =>
          !/ref/.test(a) &&
          a !== 'terrain-shelf-rock.bin' &&
          a !== 'fx-jets.bin' &&
          !(a === 'light.bin' && query.has('nolight')),
      ),
      '__mat-rock',
    ].sort((a, b) => PRIO(a) - PRIO(b));
    let qi = 0;
    const SLOTS = 4;
    const pumpPre = () => {
      while (qi < list.length) {
        const a = list[qi++];
        if (a === '__mat-rock' || DIRECT_ASSETS.has(a)) {
          const u =
            a === '__mat-rock' ? new URL('./parts/terrain/ledge/mat-rock.bin', import.meta.url).href : assetURL(a).href;
          if (!rawCache.has(u)) {
            const p = origFetch(u).then(async (r) =>
              r.ok ? { ok: true, status: r.status, buf: await r.arrayBuffer() } : { ok: false, status: r.status },
            );
            p.catch(() => rawCache.delete(u));
            rawCache.set(u, p);
            return p.then(pumpPre, pumpPre);
          }
        } else {
          const p = fetchAsset(a, true).catch(() => null);
          pre.set(a, p);
          return p.then(pumpPre, pumpPre);
        }
      }
    };
    for (let s = 0; s < SLOTS; s++) pumpPre();
  }
  const loadAsset = async (name, optional = false) => {
    const p = pre.get(name);
    if (!p) return fetchAsset(name, optional);
    pre.delete(name);
    return (await p) || fetchAsset(name, optional);
  };
  const mods = new Map(
    PARTS.map(([n, l]) => {
      const m = Promise.resolve().then(l);
      m.catch(() => {});
      return [n, m];
    }),
  );
  /*bk:%20%20const%20lightP%20%3D%20HAS_LIGHT%20%26%26%20!query.has('nolight')%20%3F%20loadAsset('light.bin'%2C%20true)%20%3A%20Promise.resolve(null)%3B%0A*/ const lightP =
    __bmem.once('lightbin', HAS_LIGHT && !query.has('nolight') ? loadAsset('light.bin', true) : Promise.resolve(null));
  /*kb*/ lightP.catch(() => {});
  //
  const overlapOn = !query.has('nooverlap');
  const skipP = (n) =>
    (query.get('without') || '').split(',').includes(n) ||
    (query.has('only') && !query.get('only').split(',').includes(n));
  if (overlapOn && !options.baking)
    for (const [n, m] of mods)
      if (n === 'terrain' || n === 'physics' || !skipP(n))
        m.then((x) => x.default?.preload?.({ layout, query, seed: options.seed ?? 1 })).catch(() => {});
  const dev = await createDevice();
  installWgslPrune(dev, query, options);
  bcWarm(dev);
  /*bk:*/ __bln.dev(dev);
  /*kb*/ /*bk:*/ __bv.dev(dev, MATS, query); /*kb*/
  const swPipes = swiftPipes(dev, query, options);
  try {
    return await boot();
  } catch (e) {
    dev.destroy();
    throw e instanceof Error ? e : new Error(String(e));
  }
  async function boot() {
    const eng = new Engine(canvas, dev, query);
    /*bk:*/ __bln.attach(eng);
    /*kb*/ /*bk:*/ __bgpu.attach(eng); /*kb*/
    eng.isolate =
      !inGallery && !!(options.isolate || options.debug || (query.has('isolate') && query.get('isolate') !== '0'));
    eng.params.strict = !inGallery;
    eng.baking = !!options.baking;
    eng.quality = query.get('q') === 'ref' || options.quality === 'ref' ? 'ref' : 'live';
    const only = query.get('only')?.split(','),
      without = (query.get('without') || '').split(',');
    joinLit(eng, COMMON_WGSL, shader);
    const W = options.width || canvas.clientWidth || 1280,
      H = options.height || canvas.clientHeight || 720,
      dpr = options.dpr || 1;
    const use = PARTS.filter(
      ([name]) =>
        name === 'terrain' || name === 'physics' || !(without.includes(name) || (only && !only.includes(name))),
    );
    const bakes = {};
    const later = [];
    const bakeP = new Map(use.filter((p) => p[2]).map(([n]) => [n, loadAsset(n + '-bake.bin', true)]));
    const setOwner = (n) => {
      eng.owner = n;
      eng.params.owner = n || 'engine';
    };
    const getBake = (owner, name) => {
      const b = bakes[owner];
      if (!b || !b[name]) return null;
      const ch = b[name + '#c'];
      const r = decList(b[name]);
      const n = r.length / 4,
        o = new Float32Array(n * ch);
      for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) o[i * ch + c] = ch === 1 ? r[i * 4 + 3] : r[i * 4 + c];
      return o;
    };
    const track = (p) => {
      const q = Promise.resolve(p);
      q.catch(() => {});
      eng.pending.push(q);
      return p;
    };
    const owned = (owner) => {
      const who = () => owner || eng.owner;
      const defer = (fn, desc) => {
        const h = { owner: who() };
        later.push({
          owner: h.owner,
          run: () => {
            const o = eng.owner;
            eng.owner = h.owner;
            const real = eng[fn](desc);
            eng.owner = o;
            Object.assign(h, real);
            proxy(h, real);
          },
        });
        return h;
      };
      const now = (fn, desc) => {
        const o = eng.owner;
        eng.owner = who();
        try {
          return eng[fn](desc);
        } finally {
          eng.owner = o;
        }
      };
      const withP = (f) => {
        const o = eng.params.owner;
        eng.params.owner = who() || 'engine';
        try {
          return f();
        } finally {
          eng.params.owner = o;
        }
      };
      return {
        param: (k, def) =>
          eng.params.m.has(k) ? eng.params.read(k, def, who() || 'engine') : withP(() => eng.params.read(k, def)),
        watch: (k, def, cb, meta) => withP(() => eng.params.watch(k, def, cb, meta)),
        addDrawable: (desc) => (eng.bgl ? now('addDrawable', desc) : defer('addDrawable', desc)),
        addMesh: (desc) => {
          if (desc.transforms && !desc.transforms.length) return { setTransforms() {} };
          return eng.bgl ? now('addMesh', desc) : defer('addMesh', desc);
        },
        getBake: (name) => getBake(who(), name),
        loadBake: (name) => getBake(who(), name),
        compute: async (code, label = 'compute', entryPoint = 'main', pl = 'auto') => {
          const o = who() || 'engine',
            t1 = performance.now();
          const pipe = await dev.createComputePipelineAsync({
            label: `${o}:${label}`,
            layout: pl,
            compute: { module: await shader(dev, code, label), entryPoint },
          });
          eng.compileTimes.push({ owner: o, label, kind: 'compute', ms: Math.round(performance.now() - t1) });
          return pipe;
        },
        timing: (name) => eng.prof.tw(`${who()}.${name}`),
      };
    };
    const ctx = {
      device: dev,
      layout,
      quality: eng.quality,
      physics: null,
      physicsInputs: [],
      seed: options.seed ?? 1,
      dev: !inGallery,
      contributePhysics: (fn) => ctx.physicsInputs.push(fn),
      query,
      options,
      engine: eng,
      loadAsset,
      unpack,
      /*bk:columns%3A%20readColumns%2C*/ columns: readColumns.for ? readColumns.for(query) : readColumns,
      /*kb*/ baking: !!options.baking,
      params: eng.params,
      failures: eng.failures,
      track,
      features: {
        motion: true,
        meshPrev: true,
        liveParams: true,
        lens: true,
        particles: true,
        volumeOcclusion: true,
        preTransparent: true,
        columns: true,
        timing: true,
        isolate: true,
        overlap: true,
        startEarly: true,
        nearShadow: DYN_LAYERS > 1,
        matBinding: HAS_MAT_BINDING,
      },
      materials: null,
      matBound: false,
      commonWGSL: COMMON_WGSL,
      buffer: (data, usage) => makeBuffer(dev, data, usage),
      shader: (c, l) => shader(dev, c, l),
      ...owned(''),
      //
      ensureEngine: (grids) => startEngine(grids),
    };
    eng.ctx = ctx;
    //
    const owns = new Map();
    const pctx = (n) => {
      const own = owned(n);
      owns.set(n, own);
      return new Proxy(ctx, { get: (o, k) => (typeof k === 'string' && Object.hasOwn(own, k) ? own[k] : o[k]) });
    };
    const ctxs = new Map();
    for (const [n] of PARTS) ctxs.set(n, pctx(n));
    const matP =
      typeof MATS.makeMatTextures === 'function'
        ? Promise.resolve()
            .then(
              () =>
                /*bk:swiftGen(MATS.makeMatTextures%2C%20dev%2C%20ctx)*/ swiftGen(
                  __bv.tiles(MATS.makeMatTextures),
                  dev,
                  ctx,
                ) /*kb*/,
            )
            .catch((e) => {
              if (!eng.isolate) throw e;
              eng.fail('materials', 'init', e);
              return null;
            })
        : Promise.resolve(null);
    matP.catch(() => {});
    let light;
    const xP = xLoad(eng, loadAsset);
    const lb = await lightP;
    {
      const P = lb ? unpack(lb) : null;
      light = P ? await __stale.lightLoaded(ctx, P, decodeLight(P), PJ.ASSETS || []) : null;
    }
    const tm0 = performance.now();
    ctx.materials = eng.mat = (await matP) || null;
    eng.loadTimes.materials = Math.round(performance.now() - tm0);
    ctx.matBound = !!(HAS_MAT_BINDING && ctx.materials?.view);
    const startEngine = async (grids) => {
      if (eng.bgl) return;
      light = xPrepare(light || fallbackLight(__adapt.gridsFor(ctx, grids)), eng);
      eng.sunE = light.sunE;
      ctx.sunE = light.sunE;
      eng.init(light);
      ctx.frameBGL = eng.bgl;
      /*bk:ctx.sceneBGL%20%3D%20eng.tbgl%3B*/ ctx.sceneBGL = eng.tbgl;
      light = __bmem.light(light, eng); /*kb*/
      for (const f of later.splice(0)) f.run();
    };
    await xP;
    if (light) await startEngine();
    eng.loadTimes.engine = Math.round(performance.now() - t0) - eng.loadTimes.materials;
    if (!PARTS.some((p) => p[0] === 'physics')) ctx.train = standinTrainApi();
    const guard = async (name, stage, fn) => {
      if (!eng.isolate) return fn();
      try {
        return await fn();
      } catch (e) {
        eng.fail(name, stage, e);
        return FAIL;
      }
    };
    const FAIL = {};
    const tmod = performance.now();
    const loaded = new Map();
    await Promise.all(
      PARTS.map(async ([n]) => {
        const m = await guard(n, 'import', () => mods.get(n));
        loaded.set(n, m === FAIL ? null : m.default);
        if (bakeP.has(n)) {
          const b = await bakeP.get(n);
          if (b) bakes[n] = unpack(b);
        }
      }),
    );
    eng.loadStages.modules = Math.round(performance.now() - tmod);
    const addSpecs = () => {
      if (ctx.baking) return;
      const i = PARTS.findIndex((p) => p[0] === 'physics');
      for (const [n2] of PARTS.slice(i + 1)) {
        const m2 = loaded.get(n2);
        if (m2?.physicsSpec)
          ctx.physicsInputs.push((d) =>
            guard(n2, 'physicsSpec', () => m2.physicsSpec(d, ctxs.get(n2))).then((r) => (r === FAIL ? undefined : r)),
          );
      }
      ctx.physicsInputs.push(__dustInput(ctx));
    };
    const clear = (name) => {
      eng.drawables = eng.drawables.filter((d) => d.owner !== name);
      for (let i = later.length - 1; i >= 0; i--) if (later[i].owner === name) later.splice(i, 1);
    };
    const order = (n) => PARTS.findIndex((p) => p[0] === n);
    const initPart = async (name, state) => {
      setOwner(name);
      const c = ctxs.get(name),
        ts = performance.now();
      const nIn = ctx.physicsInputs.length;
      let inst = null;
      if (loaded.get(name)) {
        let r = await guard(name, 'init', () =>
          name === 'physics' && eng.physicsBuilt ? eng.physicsBuilt.r : loaded.get(name).init(c, state),
        );
        if (r !== FAIL && eng.isolate) {
          await Promise.all(eng.drawables.filter((d) => d.owner === name).map((d) => d.job));
          const bad = eng.drawables.find((d) => d.owner === name && d.error);
          if (bad) r = FAIL;
        }
        if (r === FAIL) {
          clear(name);
          if (name !== 'physics') ctx.physicsInputs.length = nIn;
        } else inst = r || {};
      }
      if (!inst) {
        const f = PJ.FALLBACK?.[name];
        if (f) {
          inst = (await (await f()).default.init(c)) || {};
          inst.standin = true;
          if (eng.isolate) await eng.flush();
        } else if (name === 'terrain')
          throw new Error('terrain failed: ' + eng.failures.map((x) => x.error).join('\n'));
        else inst = { failed: true };
        if (name === 'physics') {
          ctx.physics = null;
          ctx.train = standinTrainApi();
        }
      }
      inst.name = name;
      eng.parts.push(inst);
      eng.parts.sort((a, b) => order(a.name) - order(b.name));
      eng.loadTimes[name] = (eng.loadTimes[name] || 0) + Math.round(performance.now() - ts);
      await __adapt.afterPart(ctx, name, inst);
      if (!eng.bgl) await startEngine(ctx.terrain.grids);
      await __stale.afterPart(ctx, name, inst);
      if (!ctx.train && name === 'physics') ctx.train = standinTrainApi();
    };
    const pi = use.findIndex((p) => p[0] === 'physics');
    const mid = pi > 0 ? use.slice(1, pi).map((p) => p[0]) : [];
    const overlap =
      !ctx.baking &&
      pi > 0 &&
      mid.some((n) => loaded.get(n)?.preparePhysics) &&
      mid.every((n) => loaded.get(n)?.preparePhysics || loaded.get(n)?.physicsFree) &&
      overlapOn;
    //
    //
    //
    //
    //
    //
    //
    //
    //
    const par = overlapOn && !ctx.baking && !eng.isolate && pi > 0;
    const after = pi >= 0 ? use.slice(pi + 1).map((p) => p[0]) : [];
    const quiet = (p) => {
      p.catch(() => {});
      return p;
    };
    let release;
    if (par)
      ctx.afterPhysics = new Promise((r) => {
        release = r;
      });
    const flying = new Map(),
      lates = new Map();
    const launch = (when) => {
      if (par)
        for (const n of after)
          if (
            (loaded.get(n)?.startEarly === when || (when === 'static' && loaded.get(n)?.startEarly === 'engine')) &&
            !flying.has(n)
          )
            flying.set(n, quiet(initPart(n)));
    };
    const late = (p) => {
      if (!lates.has(p)) {
        setOwner(p.name);
        const a = performance.now();
        lates.set(
          p,
          quiet(
            (async () => {
              if ((await guard(p.name, 'lateInit', () => p.lateInit(ctxs.get(p.name)))) === FAIL) {
                p.failed = true;
                clear(p.name);
              }
              eng.loadStages[p.name + '.lateInit'] = Math.round(performance.now() - a);
            })(),
          ),
        );
      }
      return lates.get(p);
    };
    //
    const ready = new Set();
    const launchLate = (when) => {
      if (!par) return;
      ready.add(when);
      for (const p of eng.parts) if (p.lateInit && !p.standin && ready.has(loaded.get(p.name)?.lateAfter)) late(p);
    };
    let aheadQ = null;
    const lanes = new Map();
    const early = par && eng.bgl ? after.filter((n) => loaded.get(n)?.startEarly === 'engine') : [];
    if (early.length) {
      aheadQ = aheadQueue(dev);
      for (const n of early) {
        const r0 = loaded.get(n).aheadRank || 0,
          L = aheadQ.lane(n, r0),
          own = owns.get(n),
          add = own.addDrawable,
          comp = own.compute;
        lanes.set(n, L);
        own.ahead = true;
        own.shader = (c, l, first) => shader(dev, c, l).then((m) => L.mark(m, first === true ? -100 : r0));
        own.compute = (code, label = 'compute', entryPoint = 'main', pl = 'auto') =>
          L.free
            ? comp(code, label, entryPoint, pl)
            : own
                .shader(code, label)
                .then((module) =>
                  dev.createComputePipelineAsync({
                    label: `${n}:${label}`,
                    layout: pl,
                    compute: { module, entryPoint },
                  }),
                );
        own.addDrawable = (desc) => {
          L.mark(desc.bindGroupLayout);
          return add(desc);
        };
        //
        own.preheat = (desc) => {
          if (L.free || !desc.bindGroupLayout) return;
          L.mark(desc.bindGroupLayout);
          const dr = add({ ...desc, draw: () => {} });
          const i = eng.drawables.indexOf(dr);
          if (i >= 0) eng.drawables.splice(i, 1);
          const j = eng.pending.indexOf(dr.job);
          if (j >= 0) eng.pending.splice(j, 1);
        };
      }
      //
      for (const n of early.sort((a, b) => (loaded.get(a).aheadRank || 0) - (loaded.get(b).aheadRank || 0)))
        flying.set(n, quiet(initPart(n)));
    }
    if (par || overlap) await initPart(use[0][0]);
    launch('terrain');
    if (overlap) {
      const st = {};
      for (const n of mid) {
        setOwner(n);
        const tp = performance.now();
        const r = await guard(n, 'preparePhysics', async () => loaded.get(n).preparePhysics?.(ctxs.get(n)));
        eng.loadTimes[n] = eng.loadStages[n + '.preparePhysics'] = Math.round(performance.now() - tp);
        if (r === FAIL) {
          clear(n);
          loaded.set(n, null);
        } else st[n] = r;
      }
      setOwner('physics');
      addSpecs();
      const ph = initPart('physics');
      ph.catch(() => {});
      launch('static');
      for (const n of mid) await initPart(n, st[n]);
      await ph;
    } else {
      //
      const PA = par
        ? physAhead(ctx, {
            mid,
            loaded: (n) => loaded.get(n),
            specs: addSpecs,
            init: (view) => {
              const own = owned('physics');
              return loaded
                .get('physics')
                .init(
                  new Proxy(view, { get: (o, k) => (typeof k === 'string' && Object.hasOwn(own, k) ? own[k] : o[k]) }),
                );
            },
          })
        : null;
      let cur = '';
      if (PA) ctx.physicsReady = (list, keys) => PA.ready(cur, list && keys ? unchanged(list, keys) : undefined);
      for (const [n] of pi >= 0 ? use.slice(par ? 1 : 0, pi + 1) : use) {
        if (n === 'physics') {
          let ph;
          if (PA)
            ph = quiet(
              PA.join().then((o) => {
                if (!o) addSpecs();
                else eng.physicsBuilt = o;
                return initPart(n).finally(() => {
                  delete eng.physicsBuilt;
                });
              }),
            );
          else {
            addSpecs();
            ph = quiet(initPart(n));
          }
          launch('static');
          await ph;
        } else {
          cur = n;
          PA?.before(n);
          await initPart(n);
        }
      }
    }
    if (par) {
      eng.train = ctx.train;
      aheadQ?.releaseAll();
      release();
      launch('physics');
      launchLate('physics');
    }
    for (const n of after) {
      lanes.get(n)?.release();
      await (flying.get(n) || initPart(n));
      launchLate(n);
    }
    aheadQ?.releaseAll();
    const tl = performance.now();
    eng.train = ctx.train;
    if (par) for (const p of eng.parts) if (p.lateInit && !loaded.get(p.name)?.lateLast) late(p);
    await eng.postP;
    const te = performance.now();
    eng.loadStages.post = Math.round(te - tl);
    await Promise.all(lates.values());
    for (const p of eng.parts) if (p.lateInit) await late(p);
    setOwner('');
    const tf = performance.now();
    eng.loadStages.lateInit = Math.round(tf - te);
    await eng.flush();
    aheadQ?.close();
    const tg0 = performance.now();
    eng.loadStages.flush = Math.round(tg0 - tf);
    eng.drawables.sort((a, b) => (a.order || 0) - (b.order || 0) || order(a.owner) - order(b.owner));
    eng.resize(W * dpr, H * dpr);
    if (ctx.materials?.ready) await ctx.materials.ready;
    await __stale.finish(ctx);
    eng.bakeStaticShadows();
    await eng.ext?.xReady?.();
    await dev.queue.onSubmittedWorkDone();
    eng.loadStages.shadows = Math.round(performance.now() - tg0);
    {
      const ts = performance.now();
      await measureSeen(eng, ctx);
      eng.loadStages.seen = Math.round(performance.now() - ts);
    }
    eng.loadTimes.finish = Math.round(performance.now() - tl);
    /*bk:*/ await __bgpu.end(ctx, eng);
    /*kb*/ /*bk:*/ await __bln.end(ctx, eng);
    /*kb*/ swPipes.done();
    /*bk:pre.clear()%3B*/ pre.clear();
    rawCache.clear();
    if (typeof window !== 'undefined' && window.__ihpFetchWrap === rawCache) window.__ihpFetchWrap = null;
    __bmem.end(ctx, eng); /*kb*/
    let time = 0,
      camOv = null,
      playing = false,
      raf = 0,
      last = 0,
      ms = 16.7,
      disposed = false,
      gen = 0;
    /*bk:*/ await __bdrain(dev, query, options);
    /*kb*/ const loadMs = performance.now() - t0;
    const clampT = (t) => Math.min(DURATION, Math.max(0, +t || 0));
    const cam = (t) => played(t, shotCamera(t, ctx.train));
    const keepLook = query.get('freelook') === '0' || query.has('cmp');
    const cur = () => {
      if (!camOv) return cam(time);
      const a = cam(time);
      return keepLook
        ? { ...camOv, exposure: a.exposure, shutter: a.shutter ?? 1 / 120, grade: a.grade }
        : freeLook(camOv, a, time);
    };
    const frame = () => {
      if (!disposed) eng.render(time, __onpath.adopt(eng, time, cur()));
    };
    const loop = (now) => {
      if (!playing) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      ms += (dt * 1000 - ms) * 0.1;
      time = (time + dt) % DURATION;
      frame();
      raf = requestAnimationFrame(loop);
    };
    const ctrl = {
      duration: DURATION,
      setTime(t) {
        time = clampT(t);
        gen++;
        if (options.renderOnSet) frame();
      },
      setCamera(c) {
        gen++;
        if (!c || !c.position || !c.target) {
          camOv = null;
          return;
        }
        const p = Array.from(c.position).slice(0, 3).map(Number),
          q = Array.from(c.target).slice(0, 3).map(Number);
        if (p.length < 3 || q.length < 3 || ![...p, ...q].every(Number.isFinite)) return;
        const dist = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (dist < 1e-4) q[2] -= 1;
        const fd = fin(c.focusDistance) ? c.focusDistance : fin(c.focusDist) ? c.focusDist : undefined;
        const ap = fin(c.aperture) ? c.aperture : c.fStop;
        camOv = {
          override: true,
          shutter: 1 / 120,
          aperture: fin(ap) ? Math.max(ap, 8) : 11,
          focusDistance: fd ?? Math.max(dist, 0.5),
          position: p,
          target: q,
          fovY: fin(c.fovY) ? Math.min(150, Math.max(2, c.fovY)) : 40,
        };
      },
      getCamera(t = time) {
        const c = cam(clampT(t));
        const p = Array.from(c.position),
          q = Array.from(c.target);
        return {
          position: p,
          target: q,
          fovY: c.fovY,
          focusDistance: fin(c.focusDistance) ? c.focusDistance : Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]),
          aperture: c.aperture || 5.6,
        };
      },
      play() {
        if (!playing && !disposed) {
          playing = true;
          last = 0;
          raf = requestAnimationFrame(loop);
        }
      },
      pause() {
        playing = false;
        cancelAnimationFrame(raf);
      },
      renderFrame: frame,
      async settle(n = 16) {
        const g = gen,
          N = Math.min(64, Math.max(0, n | 0));
        for (let i = 0; i < N && !disposed && g === gen; i++) {
          frame();
          if (i % 4 === 3) await dev.queue.onSubmittedWorkDone();
        }
      },
      resize(w, h, r = 1) {
        if (disposed || !(w > 0 && h > 0)) return;
        gen++;
        r = r > 0 ? r : 1;
        eng.resize(w * r, h * r);
      },
      stats: () => ({
        fps: 1000 / ms,
        frameMs: ms,
        loadMs,
        ...(eng.failures.length ? { failures: eng.failures.slice() } : {}),
        ...(eng.errors?.length ? { errors: eng.errors.slice() } : {}),
      }),
      dispose() {
        if (disposed) return;
        ctrl.pause();
        disposed = true;
        for (const p of eng.parts)
          try {
            p.dispose?.();
          } catch (e) {
            console.warn(e);
          }
        try {
          eng.ext?.dispose?.();
          eng.resolve?.dispose?.();
          ctx.materials?.dispose?.();
        } catch (e) {
          console.warn(e);
        }
        dev.destroy();
      },
    };
    if (!inGallery) ctrl.params = eng.params;
    const errors = [];
    dev.addEventListener('uncapturederror', (e) => {
      if (errors.length < 20) errors.push(String(e.error.message).slice(0, 800));
    });
    dev.lost.then((i) => {
      if (!disposed) errors.push('device lost: ' + i.message);
    });
    eng.errors = errors;
    if (options.onEngine) options.onEngine(eng, ctx);
    if (options.expose || query.has('expose')) globalThis.__baked = { eng, ctx };
    if (options.autoplay) ctrl.play();
    return ctrl;
  }
}
//
function proxy(h, real) {
  for (const k of ['hidden', 'pipe', 'spipe'])
    Object.defineProperty(h, k, {
      get: () => real[k],
      set: (v) => {
        real[k] = v;
      },
      enumerable: true,
      configurable: true,
    });
}
