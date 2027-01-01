import { isLoading } from './loader.js';
import { CONF } from './speed-load-conf.js';
import { mergeSource, mergeDesc, discards, STRIDE } from './speed-load-merge.js';
import { GROUPS } from './speed-load-idle.js';

const HELD = new WeakMap(),
  LONE = new WeakMap(),
  WIDE = new WeakSet(),
  DESC = new WeakMap();
let twinOf = null;
let hooked = false,
  spare = null,
  backLabels = new Map(),
  dev0 = null,
  E0 = null;
const sizes = new WeakMap();
const CALLS = [
  'setBindGroup',
  'setScissorRect',
  'setViewport',
  'setVertexBuffer',
  'setIndexBuffer',
  'setBlendConstant',
  'setStencilReference',
  'draw',
  'drawIndexed',
  'drawIndirect',
  'drawIndexedIndirect',
  'executeBundles',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
  'beginOcclusionQuery',
  'endOcclusionQuery',
  'writeTimestamp',
  'end',
];

function spareView(view, format) {
  const s = sizes.get(view) || [E0.width, E0.height];
  if (!spare || spare.w !== s[0] || spare.h !== s[1] || spare.f !== format) {
    spare?.t.destroy();
    const t = dev0.createTexture({
      label: 'speedLoadSpare',
      size: [s[0], s[1]],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    spare = { w: s[0], h: s[1], f: format, t, v: t.createView() };
  }
  return spare.v;
}

function hookPasses() {
  if (hooked) return;
  hooked = true;
  const C = GPUComputePassEncoder.prototype,
    cset = C.setPipeline;
  C.setPipeline = function (p) {
    const h = HELD.get(p);
    if (h?.dead) {
      this.slDead = true;
      return;
    }
    if (this.slDead) this.slDead = false;
    return cset.call(this, h ? h.get() : p);
  };
  for (const k of ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']) {
    const f = C[k];
    C[k] = function (a, b, c) {
      if (this.slDead) return;
      return k === 'dispatchWorkgroups' ? f.call(this, a, b, c) : f.call(this, a, b);
    };
  }
  for (const K of [GPURenderPassEncoder, globalThis.GPURenderBundleEncoder]) {
    if (!K) continue;
    const P = K.prototype,
      set = P.setPipeline;
    P.setPipeline = function (p) {
      const h = HELD.get(p);
      let r = p;
      if (!h) {
        if (this.slH) this.slH = null;
      } else {
        if (h.dead || (h.skip && h.skip())) {
          this.slH = h;
          return;
        }
        r = h.get();
        this.slH = h.off || h.dead ? h : null;
        if (this.slN && h.own && WIDE.has(r)) {
          r = h.own();
          this.slH = null;
        }
      }
      if (this.slX && !WIDE.has(r) && LONE.has(r)) r = LONE.get(r)();
      return set.call(this, r);
    };
    const di = P.drawIndexed,
      dr = P.draw;
    P.drawIndexed = function (n, c, f, b, i) {
      const h = this.slH;
      if (!h) return di.call(this, n, c, f, b, i);
      if (h.dead || (h.skip && h.skip())) return;
      return di.call(this, n, c, f, b, (i || 0) + h.off);
    };
    P.draw = function (n, c, f, i) {
      const h = this.slH;
      if (!h) return dr.call(this, n, c, f, i);
      if (h.dead || (h.skip && h.skip())) return;
      return dr.call(this, n, c, f, (i || 0) + h.off);
    };
    for (const k of ['drawIndirect', 'drawIndexedIndirect']) {
      const f = P[k];
      P[k] = function (b, o) {
        const h = this.slH;
        if (h) {
          if (h.dead || (h.skip && h.skip())) return;
          if (h.own) {
            set.call(this, h.own());
            this.slH = null;
          }
        }
        return f.call(this, b, o);
      };
    }
  }
  const T = GPUTexture.prototype,
    cv = T.createView;
  T.createView = function (d) {
    const v = cv.call(this, d);
    if (this.usage & 16 && backLabels.size && !d?.baseMipLevel) sizes.set(v, [this.width, this.height]);
    return v;
  };
  const N = GPUCommandEncoder.prototype,
    begin = N.beginRenderPass;
  N.beginRenderPass = function (d) {
    const fmt = d && backLabels.size && backLabels.get(d.label);
    if (!fmt || d.colorAttachments?.length !== 1 || !d.colorAttachments[0] || !d.depthStencilAttachment)
      return begin.call(this, d);
    let real = null;
    const held = [],
      before = [];
    const open = (wide) => {
      const a = d.colorAttachments[0];
      real = begin.call(
        this,
        wide
          ? {
              ...d,
              colorAttachments: [
                a,
                { view: spareView(a.view, fmt), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] },
              ],
            }
          : d,
      );
      if (wide) real.slX = true;
      else real.slN = true;
      for (const [k, x] of held) real[k](...x);
      held.length = 0;
      return real;
    };
    const fits = (p) => {
      const h = HELD.get(p);
      if (h?.dead) return true;
      const r = h ? h.get() : p;
      if (WIDE.has(r) || LONE.has(r)) return true;
      const q = h?.d || DESC.get(p);
      if (q && twinOf) twinOf(r, q);
      return LONE.has(r);
    };
    const P = {
      setPipeline(p) {
        if (real) {
          if (real.slX) fits(p);
          return real.setPipeline(p);
        }
        const h = HELD.get(p);
        if (h && !h.dead && WIDE.has(h.get())) {
          open(before.every(fits));
          return real.setPipeline(p);
        }
        before.push(p);
        held.push(['setPipeline', [p]]);
      },
    };
    for (const k of CALLS)
      P[k] = (...x) => {
        if (real) return real[k](...x);
        if (k === 'end' || k === 'executeBundles') return open(false)[k](...x);
        held.push([k, x]);
      };
    return P;
  };
}

function tap(obj, key, make) {
  const had = Object.hasOwn(obj, key),
    prev = obj[key];
  const mine = make(prev.bind(obj));
  obj[key] = mine;
  return () => {
    if (obj[key] !== mine) return;
    if (had) obj[key] = prev;
    else delete obj[key];
  };
}

const protoOf = (kind) =>
  CONF.typed ? (kind === 'C' ? globalThis.GPUComputePipeline : globalThis.GPURenderPipeline)?.prototype : null;
const stubFor = (h, label) => {
  const s = { slHeld: true, label: label || '', getBindGroupLayout: (i) => h.get().getBindGroupLayout(i) };
  const P = protoOf(h.kind);
  if (P) Object.setPrototypeOf(s, P);
  HELD.set(s, h);
  h.stub = s;
  return s;
};
const adopt = (h, p) => {
  h.real = p;
  if (h.stub) for (const q of Object.keys(p)) h.stub[q] = p[q];
};

const SEEN = new WeakMap();
function report(E, e) {
  const S = SEEN.get(E);
  if (!S) return { active: false, note: 'not loaded' };
  const names = e?.saving ? [e.saving] : Object.keys(CONF.on).filter((k) => CONF.on[k]);
  const one = (n) => {
    if (!S.on(n)) return { active: false, note: CONF.on[n] ? 'switched off' : 'not installed' };
    const st = S.stats;
    switch (n) {
      case 'join-bake': {
        const b = S.bake;
        if (!b) return { active: false, note: 'did not start' };
        return {
          active: b.workers > 0,
          note: `${b.workers} strikes baked in workers${b.fallback ? `, ${b.fallback} on the main thread` : ''}`,
        };
      }
      case 'merge-seam':
        return {
          active: st.merged > 0,
          note: `${st.merged} seams share one pipeline${st.unmerged ? `, ${st.unmerged} kept their own` : ''}`,
        };
      case 'idle-pipes': {
        const n = st.idle.length - st.fallback - st.variant - st.burst;
        return {
          active: n > 0,
          note: `${n} pipelines left for first use${st.built.length ? `; built on demand: ${st.built.join(' ')}` : ''}`,
        };
      }
      case 'idle-fallback':
        return {
          active: st.fallback > 0,
          note: st.fallback ? `${st.fallback} full shaders left for first use` : 'not deferred',
        };
      case 'idle-burst':
        return { active: st.burst > 0, note: `${st.burst} replaced burst pipelines left for first use` };
      case 'idle-variant':
        return { active: st.variant > 0, note: `${st.variant} unused variants left for first use` };
      case 'surge-load':
        return { active: true, note: 'surge compiles both batches together' };
      case 'overlap':
        return {
          active: st.held > 0,
          note: `${st.held} liquid pipelines compiled beside later modules${st.failed.length ? `, failed: ${st.failed.join(' ')}` : ''}`,
        };
      case 'gen-workers': {
        const n = globalThis.__slCache?.stats.gens || 0;
        return { active: n > 0, note: `${n} generators ran in workers` };
      }
      case 'stored': {
        const c = globalThis.__slCache?.stats;
        if (!c) return { active: false, note: 'did not start' };
        return {
          active: c.hits.length > 0,
          note:
            c.hits.length || c.misses.length
              ? `${c.hits.length} stored results used (${c.savedMs} ms of work)${c.misses.length ? `, ${c.misses.length} computed live: ${c.misses.join(' ')}` : ''}`
              : 'nothing recorded',
        };
      }
      case 'fold-only':
        return {
          active: st.spared > 0,
          note: st.spared
            ? `${st.spared} seams compile only their folded copies${st.sparedBack ? `; ${st.sparedBack} needed their originals` : ''}`
            : 'no seam left its originals out',
        };
      case 'fold-early':
        return { active: st.folds > 0, note: `${st.folds} folded seam copies compiled together` };
      case 'ahead': {
        const a = globalThis.__speedLoadAhead?.stats;
        return {
          active: !!a?.used,
          note: a?.used
            ? `${a.used} pipelines compiled ahead`
            : CONF.ahead?.file
              ? 'none used'
              : 'nothing recorded yet',
        };
      }
      case 'no-seam-fold':
        return { active: true, note: 'folded seam copies left out' };
      case 'warm-early':
        return { active: st.warmed > 0, note: `${st.warmed} render pipelines bound ahead of the first frame` };
      default:
        return { active: true, note: 'installed' };
    }
  };
  if (names.length === 1) return one(names[0]);
  const R = names.map((n) => [n, one(n)]);
  return { active: R.some(([, r]) => r.active), note: R.map(([n, r]) => `${n}: ${r.note}`).join('; ') };
}

export function speedLoad(E, dev, options) {
  const o = options || {},
    off = new Set(
      String(o.off || '')
        .split(',')
        .filter(Boolean),
    );
  const on = (n) => !!CONF.on[n] && !off.has('speed-load') && !off.has('speed-load-' + n);
  const stats = {
    idle: [],
    built: [],
    merged: 0,
    unmerged: 0,
    held: 0,
    forced: 0,
    failed: [],
    waitedMs: 0,
    fallback: 0,
    variant: 0,
    burst: 0,
    warmed: 0,
    folds: 0,
    spared: 0,
    sparedBack: 0,
  };
  const S = { on, stats, bake: null };
  SEEN.set(E, S);
  globalThis.speedChecks = { ...globalThis.speedChecks, load: report };
  E.speedLoadSurge = on('surge-load');
  const AH = CONF.ahead ? globalThis.__speedLoadAhead : null;
  if (AH && (!on('ahead') || (!AH.rec && !CONF.ahead.file))) AH.stop();
  if (!Object.keys(CONF.on).some(on)) return;
  if (on('gen-workers') && CONF.gens) {
    import('./speed-load-cache.js').then((c) => c.startGens(CONF.gens, o)).catch(() => {});
  }
  E.speedLoad = stats;
  dev0 = dev;
  E0 = E;
  spare = null;
  backLabels = new Map();
  const merge = on('merge-seam'),
    overlap = on('overlap'),
    idle = on('idle-pipes'),
    variant = on('idle-variant'),
    fallback = on('idle-fallback'),
    warm = on('warm-early'),
    burst = on('idle-burst') && !off.has('speedBurst') && !off.has('speedBurstSplat');
  hookPasses();
  const make = { R: dev.createRenderPipeline.bind(dev), C: dev.createComputePipeline.bind(dev) };
  const U = CONF.under ? globalThis.__speedLoadUnder : null,
    DP = globalThis.GPUDevice?.prototype;
  const KEY = { R: 'createRenderPipelineAsync', C: 'createComputePipelineAsync' };
  const under = (kind) => !!U && !!DP && !!U.raw[KEY[kind]] && !Object.hasOwn(dev, KEY[kind]);
  const below = { R: under('R'), C: under('C') };
  const outerF = { R: dev.createRenderPipelineAsync.bind(dev), C: dev.createComputePipelineAsync.bind(dev) };
  const later = { R: below.R ? U.raw[KEY.R].bind(dev) : outerF.R, C: below.C ? U.raw[KEY.C].bind(dev) : outerF.C };
  const direct = {
    R: below.R ? (d) => DP[KEY.R].call(dev, d) : later.R,
    C: below.C ? (d) => DP[KEY.C].call(dev, d) : later.C,
  };
  const show = (kind, d, p) => {
    if (!below[kind] || DP[KEY[kind]] === U.layer[KEY[kind]]) return Promise.resolve(p);
    const s = (U.show = { k: KEY[kind], p, hit: false });
    let r = null;
    try {
      r = DP[KEY[kind]].call(dev, d);
    } catch {
    } finally {
      U.show = null;
    }
    return s.hit && r?.then
      ? Promise.resolve(r).then(
          () => p,
          () => p,
        )
      : Promise.resolve(p);
  };
  const shown = (kind, d, job) => (below[kind] ? job.then((p) => show(kind, d, p)) : job);
  const want = new Map();
  let ready = null,
    loaded = false;
  if (idle && GROUPS.length) {
    ready = Promise.all([import('../lookdev.js'), import('../core/edit.js'), CONF.sky ? import('../optics.js') : null])
      .then(
        ([a, b, c]) => {
          const DEV = a.DEV,
            SHOT_LIST = b.SHOT_LIST || [],
            OPTICS = c ? c.OPTICS : {};
          const at = (t, g) => (g.startsWith('mods.') ? t?.mods?.[g.slice(5)] : t?.[g]);
          const staged = (g, k) =>
            SHOT_LIST.some((s) => at(s.staging?.tune, g)?.[k] !== undefined && at(s.staging.tune, g)[k] !== 0);
          const zero = (g, k) => at(DEV, g)?.[k] === 0 && !staged(g, k);
          for (const [labels, cond] of GROUPS)
            for (const l of labels) want.set(l, () => cond({ E, device: dev, o, off, DEV, OPTICS, staged, zero }));
        },
        () => {},
      )
      .then(() => {
        loaded = true;
      });
    for (const [labels] of GROUPS) for (const l of labels) want.set(l, null);
  }
  const lazy = (kind, d, name, extra = {}) => {
    const h = {
      real: null,
      d,
      kind,
      name,
      ...extra,
      get() {
        if (!h.real) {
          adopt(h, make[kind](d));
          stats.built.push(name);
        }
        return h.real;
      },
    };
    stats.idle.push(name);
    return stubFor(h, d.label);
  };
  let frames = 0;
  const holds = {};
  if (
    fallback &&
    !o.evoLook &&
    CONF.fallback?.station &&
    o.speedStation === undefined &&
    !off.has('speedStation') &&
    !off.has('speedShade')
  )
    holds.sfShade = () => {
      const f = E.services?.station?.surface?.speed;
      if (!f?.on || E.off.has('speedStation') || E.off.has('speedShade')) return false;
      return frames === 1 ? f.state === 'idle' : f.state === 'building' || f.state === 'ready';
    };
  if (
    fallback &&
    !o.evoLook &&
    CONF.fallback?.sea &&
    !o.speedOcean &&
    !['speed-ocean', 'speed-ocean-fold', 'speed-sea', 'speed-sea-surface-fold'].some((k) => off.has(k))
  )
    holds.parcelSurface = () => {
      const m = E.modules.find((q) => q.speedWrap?.handles?.fold?.folder);
      if (!m || ['speed-ocean', 'speed-ocean-fold', 'speed-sea', 'speed-sea-surface-fold'].some((k) => E.off.has(k)))
        return false;
      const v = m.speedWrap.handles.fold.folder.variants;
      return frames === 1 ? !v.length : v.length > 0 && !v.some((q) => q.failed);
    };
  if (Object.keys(holds).length) {
    const render = E.render,
      own = Object.hasOwn(E, 'render');
    const count = function (...a) {
      frames++;
      if (frames > 2 && E.render === count) {
        if (own) E.render = render;
        else delete E.render;
      }
      return render.apply(this, a);
    };
    E.render = count;
  }
  const FAMS = CONF.fams || [],
    MINE = FAMS.map((f) => 'modules/' + f.dir + '/');
  const HELPER = /^(engine\/|legacy\/kit|modules\/speed-)|\/kit\.js$/;
  const owner = () => {
    const lim = Error.stackTraceLimit;
    Error.stackTraceLimit = 24;
    const st = String(new Error().stack || '');
    Error.stackTraceLimit = lim;
    let via = null;
    for (const x of st.matchAll(/\/src\/([^\s?:)]+)/g)) {
      const p = x[1];
      if (HELPER.test(p)) continue;
      const i = MINE.findIndex((q) => p.startsWith(q));
      if (i < 0) return via;
      const sub = p.slice(MINE[i].length);
      if (!sub.includes('/')) continue;
      if (FAMS[i].burst?.files.includes(sub)) {
        via ||= { i, sub };
        continue;
      }
      return { i, sub };
    }
    return via;
  };
  const code = new WeakMap(),
    size = new WeakMap(),
    batches = new Map();
  if (merge || overlap || warm)
    tap(dev, 'createShaderModule', (f) => (d) => {
      const m = f(d);
      if (m && typeof d?.code === 'string') {
        size.set(m, d.code.length);
        if (merge && d.code.length > 20000 && d.code.includes('fn seamVs(')) code.set(m, d.code);
      }
      return m;
    });
  const sizeOf = (d) => size.get((d.compute || d.fragment || d.vertex)?.module) || 0;
  const W = { list: [], busy: false, go: false, stop: false, views: new Map(), seen: new WeakSet() };
  const wview = (format, slot) => {
    const k = format + slot;
    let t = W.views.get(k);
    if (!t)
      W.views.set(
        k,
        (t = dev.createTexture({
          label: 'speedLoadWarm',
          size: [4, 4],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        })),
      );
    return t.createView();
  };
  const warmNext = () => {
    if (W.busy || !W.go || W.stop) return;
    if (!W.list.length) return;
    W.list.sort((a, b) => b.n - a.n);
    const take = [W.list.shift()];
    while (W.list.length && take.length < 6 && take[0].n < 60000 && W.list[0].n < 60000) take.push(W.list.shift());
    try {
      const enc = dev.createCommandEncoder({ label: 'speedLoadWarm' });
      for (const { p, d } of take) {
        const fm = d.fragment ? [...d.fragment.targets].map((t) => (t ? t.format : null)) : [],
          dp = d.depthStencil?.format;
        const a = {
          colorAttachments: fm.map((f, i) => f && { view: wview(f, i), loadOp: 'clear', storeOp: 'discard' }),
        };
        if (dp)
          a.depthStencilAttachment = {
            view: wview(dp, 'd'),
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
            depthClearValue: 0,
          };
        const q = enc.beginRenderPass(a);
        q.setPipeline(p);
        q.end();
        stats.warmed++;
      }
      dev.queue.submit([enc.finish()]);
      W.busy = true;
      const end = () => {
        W.busy = false;
        if (W.stop) warmEnd();
        else warmNext();
      };
      dev.queue.onSubmittedWorkDone().then(end, end);
    } catch {
      W.stop = true;
      warmEnd();
    }
  };
  const warmEnd = () => {
    W.stop = true;
    W.list.length = 0;
    if (!W.busy) {
      for (const t of W.views.values()) t.destroy();
      W.views.clear();
    }
  };
  const warmAdd = (p, d, n) => {
    if (!warm || W.stop || !p || W.seen.has(p) || HELD.has(p)) return;
    if ((d.multisample?.count ?? 1) !== 1 || d.depthStencil?.format?.includes('stencil')) return;
    if (!d.depthStencil && !(d.fragment && [...d.fragment.targets].some(Boolean))) return;
    W.seen.add(p);
    W.list.push({ p, d, n: n || sizeOf(d) });
    warmNext();
  };
  const queue = [],
    jobs = [];
  let open = true,
    hostBusy = 0,
    busy = 0,
    late = false,
    drain = false,
    timer = 0;
  const limit = () => (drain ? 1e9 : late ? (hostBusy ? 6 : 12) : hostBusy ? 4 : 8);
  const pump = (n = limit()) => {
    clearTimeout(timer);
    timer = 0;
    while (queue.length && busy < n) {
      let k = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].n > queue[k].n) k = i;
      const q = queue.splice(k, 1)[0];
      busy++;
      let job;
      try {
        job = q.start();
      } catch (e) {
        job = Promise.reject(e);
      }
      Promise.resolve(job)
        .then(q.ok, q.no)
        .finally(() => {
          busy--;
          pump();
        });
    }
  };
  const schedule = (start, n) =>
    new Promise((ok, no) => {
      queue.push({ start, ok, no, n });
      if (!timer) timer = setTimeout(pump, late ? 10 : 0);
    });
  const failed = [];
  const take = (h, r) => {
    if (r && r.pipe) {
      h.off = r.off;
      h.own = () => (h.lone ||= lone(make.R(h.d), h.d));
      adopt(h, r.pipe);
      warmAdd(r.pipe, r.d);
    } else {
      adopt(h, r);
      if (h.kind === 'R') warmAdd(r, h.d);
    }
  };
  const hold = (kind, d, start, who) => {
    const h = {
      real: null,
      d,
      kind,
      off: 0,
      who,
      get() {
        if (!h.real) {
          stats.forced++;
          adopt(h, kind === 'R' && merge ? lone(make[kind](d), d) : make[kind](d));
          h.off = 0;
        }
        return h.real;
      },
    };
    stubFor(h, d.label);
    stats.held++;
    jobs.push(
      start.then(
        (r) => {
          if (!h.real) take(h, r);
        },
        (e) => {
          failed.push({ h, e });
          stats.failed.push(d.label || '');
        },
      ),
    );
    return Promise.resolve(h.stub);
  };
  const BACKS = CONF.backPasses || [];
  const isBack = (d) => typeof d?.label === 'string' && BACKS.some((b) => d.label.startsWith(b));
  const twin = (d) => ({
    ...d,
    fragment: {
      ...d.fragment,
      targets: [
        d.fragment.targets[0],
        { format: [...backLabels.values()][0] || d.fragment.targets[0].format, writeMask: 0 },
      ],
    },
  });
  const lone = (p, d) => {
    if (p && d?.fragment?.targets?.length === 1 && d.depthStencil && !LONE.has(p)) {
      let q = null;
      LONE.set(p, () => (q ||= make.R(twin(d))));
    }
    return p;
  };
  if (merge) twinOf = lone;
  const note = (d, job) => {
    if (!merge || !d?.depthStencil || d.fragment?.targets?.length !== 1 || !job?.then) return job;
    return job.then((p) => {
      if (p && typeof p === 'object') DESC.set(p, d);
      return p;
    });
  };
  const build = (mod, B) => {
    if (batches.get(mod) === B) batches.delete(mod);
    const list = B.map((b) => b.d);
    const each = () => {
      stats.unmerged++;
      return list.map((d) => later.R(d).then((p) => lone(p, d)));
    };
    let out = null;
    try {
      const main = list.length > 1 && mergeDesc(list);
      const backs = list.filter((d) => d.fragment?.targets?.length === 1);
      const ok = main && backs.every(isBack);
      const src =
        ok &&
        mergeSource(
          code.get(mod),
          list.map((d) => [d.vertex.entryPoint, d.fragment.entryPoint]),
        );
      if (src) {
        const module = dev.createShaderModule({ label: main.label || 'seamSurface', code: src });
        const D = {
          ...main,
          vertex: { ...main.vertex, module, entryPoint: 'slMvs' },
          fragment: { ...main.fragment, module, entryPoint: 'slMfs' },
        };
        const job = later.R(D);
        const all = job.then(
          (pipe) => {
            stats.merged++;
            WIDE.add(pipe);
            for (const d of backs)
              for (const b of BACKS) if (d.label.startsWith(b)) backLabels.set(b, main.fragment.targets[1].format);
            return list.map((_, k) => ({ pipe, off: k * STRIDE, d: D }));
          },
          () =>
            Promise.allSettled(each()).then((R) =>
              R.map((r) => (r.status === 'fulfilled' ? r.value : { err: r.reason })),
            ),
        );
        out = list.map((_, k) =>
          all.then((R) => {
            if (R[k]?.err) throw R[k].err;
            return R[k];
          }),
        );
      }
    } catch {
      out = null;
    }
    out ||= each();
    B.forEach((b, k) => out[k].then(b.ok, b.no));
  };
  const merged = (d) =>
    new Promise((ok, no) => {
      const mod = d.vertex.module;
      let B = batches.get(mod);
      if (!B) {
        batches.set(mod, (B = []));
        queueMicrotask(() => build(mod, B));
      }
      B.push({ d, ok, no });
    });
  const only =
    on('fold-only') &&
    on('fold-early') &&
    merge &&
    overlap &&
    !o.noWarmup &&
    !o.evoLook &&
    !globalThis.__slRecord &&
    !['speedMore', 'speedMoreSeam'].some((k) => off.has(k));
  const spared = new Map();
  const spare1 = (mod, who) => {
    let G = spared.get(mod);
    if (!G) {
      G = { mod, who, list: [], fold: null, job: null, rec: CONF.only[FAMS[who.i].dir] };
      spared.set(mod, G);
      stats.spared++;
      G.need = () => {
        if (G.job) return G.job;
        stats.sparedBack++;
        const B = [],
          all = [];
        for (const h of G.list)
          all.push(
            new Promise((ok, no) => B.push({ d: h.d, ok, no })).then(
              (r) => {
                if (!h.real) take(h, r);
              },
              (e) => {
                console.warn('[seam] pipeline failed; no cut', e);
                h.dead = true;
              },
            ),
          );
        build(mod, B);
        return (G.job = Promise.all(all));
      };
    }
    return G;
  };
  const spareOne = (d, who) => {
    const G = spare1(d.vertex.module, who),
      name = d.label || 'seam';
    const h = {
      real: null,
      d,
      kind: 'R',
      off: 0,
      who,
      name,
      get() {
        if (!h.real && h.skip()) return null;
        if (!h.real) {
          if (!G.job) {
            G.job = Promise.resolve();
            stats.sparedBack++;
          }
          adopt(h, lone(make.R(d), d));
          h.off = 0;
          stats.built.push(name);
        }
        return h.real;
      },
    };
    h.skip = () => {
      if (h.real || !settling) return false;
      if (G.fold && !G.job && !G.fold.coming() && !(E.evo && E.evo.version <= 1)) {
        G.need();
        G.fold.missed?.();
      }
      return true;
    };
    G.list.push(h);
    stubFor(h, d.label);
    return Promise.resolve(h.stub);
  };
  let settling = only;
  const wrapMerged = (d, r) => {
    if (!r || !r.pipe) {
      warmAdd(r, d);
      return r;
    }
    const h = { real: r.pipe, off: r.off, get: () => r.pipe, own: () => (h.lone ||= lone(make.R(d), d)) };
    warmAdd(r.pipe, r.d);
    return stubFor(h, d.label);
  };
  const variants = [],
    seenV = new Set();
  const parked = [],
    burstDone = new Set();
  const KNOWN = ['pf', 'pa', 'pm', 'bx', 'by', 'pc'];
  const unsure = (m, L, B) => {
    const X = m?.speedBurst;
    if (!X?.on) return true;
    if (X.direct || X.why) return true;
    if (X.pa || !B.replay) return false;
    return L.some((h) => !KNOWN.some((k) => m[k] === h.stub));
  };
  const replaced = (m, p) => {
    const X = m?.speedBurst;
    if (!X?.on) return false;
    if (X.pa) return X.pa === p || (!!X.pc && X.comp === p);
    if (typeof X.draw !== 'function' || !('narrow' in X)) return false;
    return p === m.pf || p === m.pa || (!!X.narrow && p === m.pc) || (!!X.one && (p === m.bx || p === m.by));
  };
  const unpark = (i, m) => {
    burstDone.add(i);
    let keep = false;
    try {
      keep = !!m && unsure(m, parked[i] || [], FAMS[i].burst);
    } catch {
      keep = true;
    }
    for (const h of parked[i] || []) {
      if (h.real) continue;
      if (!keep && replaced(m, h.stub)) {
        stats.burst++;
        stats.idle.push(h.name);
        continue;
      }
      const job = overlap ? schedule(() => later.R(h.d), sizeOf(h.d) * 1.5) : later.R(h.d);
      jobs.push(
        job.then(
          (r) => {
            if (!h.real) take(h, r);
          },
          (e) => {
            failed.push({ h, e });
            stats.failed.push(h.name);
          },
        ),
      );
    }
    parked[i] = [];
  };
  const hostJob = (kind, d, job) => {
    if (!job?.then) return job;
    if (overlap && !drain) {
      hostBusy++;
      const end = () => {
        hostBusy--;
        if (!hostBusy && queue.length && !timer) timer = setTimeout(pump, 30);
      };
      job.then(end, end);
    }
    if (warm && kind === 'R' && late && !W.stop)
      job.then(
        (p) => warmAdd(p, d),
        () => {},
      );
    return job;
  };
  const route = (kind, d) => {
    const name = d?.label || (d?.compute || d?.fragment || d?.vertex)?.module?.label;
    if (kind === 'R' && d?.label && Object.hasOwn(holds, d.label)) {
      const c = holds[d.label];
      const s = lazy(kind, d, name);
      stats.fallback++;
      const h = HELD.get(s);
      h.skip = () => !h.real && frames >= 1 && frames <= 2 && !E.stats.loadMs && !!E.evo && c();
      return show(kind, d, s);
    }
    if (want.has(name)) {
      const one = () => {
        let z = false;
        try {
          z = !!want.get(name)?.();
        } catch {}
        return z ? show(kind, d, lazy(kind, d, name)) : hostJob(kind, d, direct[kind](d));
      };
      return loaded ? one() : ready.then(one);
    }
    let who = null;
    if (FAMS.length && d?.layout && d.layout !== 'auto' && ((overlap && open) || variant)) {
      try {
        who = owner();
      } catch {}
    }
    if (who && variant && kind === 'R') {
      const V = FAMS[who.i].variant;
      if (
        V &&
        who.sub.startsWith('surface/') &&
        d.label === V.label &&
        (V.depth ? !!d.depthStencil : !d.depthStencil) &&
        d.vertex.module &&
        !seenV.has(who.i)
      ) {
        seenV.add(who.i);
        stats.variant++;
        const s = lazy(kind, d, d.label);
        variants.push([HELD.get(s), FAMS[who.i]]);
        return show(kind, d, s);
      }
    }
    const isSeam = merge && kind === 'R' && d?.vertex && code.has(d.vertex.module);
    if (isSeam && warm && AH?.on && !AH.rec && !W.go) {
      W.go = true;
      warmNext();
    }
    if (
      who &&
      burst &&
      open &&
      kind === 'R' &&
      FAMS[who.i].burst &&
      who.sub.startsWith('burst/') &&
      !FAMS[who.i].burst.files.includes(who.sub) &&
      !burstDone.has(who.i)
    ) {
      const h = {
        real: null,
        d,
        kind,
        off: 0,
        who,
        name: d.label || '',
        get() {
          if (!h.real) {
            adopt(h, make.R(d));
            stats.built.push(h.name);
          }
          return h.real;
        },
      };
      stubFor(h, d.label);
      (parked[who.i] ||= []).push(h);
      return show(kind, d, h.stub);
    }
    if (overlap && open && who && FAMS[who.i].hold) {
      if (isSeam && only && who.sub.startsWith('seam/') && CONF.only?.[FAMS[who.i].dir])
        return shown(kind, d, spareOne(d, who));
      if (isSeam) return shown(kind, d, hold(kind, d, merged(d), who));
      return shown(
        kind,
        d,
        hold(
          kind,
          d,
          schedule(() => later[kind](d), sizeOf(d) * (kind === 'R' ? 1.5 : 1)),
          who,
        ),
      );
    }
    if (isSeam)
      return hostJob(
        'S',
        d,
        shown(
          'R',
          d,
          merged(d).then((r) => wrapMerged(d, r)),
        ),
      );
    const job = direct[kind](d);
    return hostJob(kind, d, merge && kind === 'R' && isBack(d) ? job.then((p) => lone(p, d)) : job);
  };
  let settled = false;
  if (on('no-seam-fold')) E.speedLoadFold = { skip: true };
  else if (on('fold-early'))
    E.speedLoadFold = {
      started() {
        stats.folds++;
      },
    };
  if (E.speedLoadFold && on('fold-only')) E.speedLoadFold.keep = true;
  if (only) {
    E.speedLoadFold.only = (mod, dir, sig, fold) => {
      const G = spared.get(mod);
      if (!G || G.fold) return null;
      if (FAMS[G.who.i].dir !== dir || G.rec.sig !== sig()) {
        G.need();
        return null;
      }
      G.fold = fold;
      return {
        fold: G.rec,
        need: G.need,
        get job() {
          return G.job;
        },
      };
    };
    E.speedLoadSettle = async () => {
      delete E.speedLoadSettle;
      await Promise.all((E.modules || []).map((m) => (m.busy?.then ? m.busy : null)));
      for (const G of spared.values()) {
        let ok = false;
        try {
          ok = !!G.fold?.covers();
        } catch {}
        if (!ok) G.need();
      }
      await Promise.all([...spared.values()].map((G) => G.job));
      settling = false;
    };
  }
  if (AH?.on && AH.base) {
    if (AH.rec) {
      const prev = E.speedLoadSettle;
      E.speedLoadSettle = async () => {
        await prev?.();
        AH.stop();
      };
    } else {
      AH.warm = warm ? (p, d, n) => warmAdd(p, d, n) : null;
      AH.start(dev, AH.base, CONF.ahead.file, CONF.ahead.width || 2);
      AH.go();
      const prev = E.speedLoadSettle;
      E.speedLoadSettle = async () => {
        await prev?.();
        AH.stop();
      };
    }
  }
  const after = (d) => {
    if (d?.vertex && code.has(d.vertex.module))
      return shown(
        'R',
        d,
        merged(d).then((r) => wrapMerged(d, r)),
      );
    const job = direct.R(d);
    return isBack(d) ? job.then((p) => lone(p, d)) : job;
  };
  const undo = [
    tap(dev, 'createComputePipelineAsync', (f) => (d) => (isLoading(dev) || !settled ? route('C', d) : f(d))),
  ];
  const undoR = tap(
    dev,
    'createRenderPipelineAsync',
    (f) => (d) => (isLoading(dev) || !settled ? note(d, route('R', d)) : merge ? note(d, after(d)) : f(d)),
  );
  if (!merge) undo.push(undoR);
  E.speedLoadFill = () => {
    if (overlap && late && !drain) pump(busy + 40);
  };
  const goLate = () => {
    FAMS.forEach((f, i) => {
      if (!burstDone.has(i)) unpark(i, null);
    });
    open = false;
    late = true;
    if (queue.length && !timer) timer = setTimeout(pump, 20);
    W.go = true;
    warmNext();
  };
  const load = E.loadModules;
  E.loadModules = async function (mods, ...rest) {
    const s0 = mods.findIndex((m) => m.init && !Array.isArray(m.constructor.needs));
    if (s0 >= 0) {
      const m = mods[s0],
        init = m.init,
        had = Object.hasOwn(m, 'init');
      m.init = function (...a) {
        goLate();
        if (had) m.init = init;
        else delete m.init;
        return init.apply(this, a);
      };
    }
    const lj = s0 >= 0 && mods.some((q) => q?.constructor?.id === 'surge') ? mods[s0] : null;
    const oc = lj && mods.find((q) => q?.constructor?.id === 'ocean');
    if (oc && typeof oc.init === 'function') {
      const ocInit = oc.init,
        ocHad = Object.hasOwn(oc, 'init');
      oc.init = async function (...a) {
        if (ocHad) oc.init = ocInit;
        else delete oc.init;
        const r = await ocInit.apply(this, a);
        if (this.fieldReady)
          Promise.all([this.fieldReady, import('../station/surge/surge.js')])
            .then(([, sg]) => sg.prestartSurgeSolve?.(a[0]))
            .catch(() => {});
        return r;
      };
    }
    if (lj) {
      const ljInit = lj.init;
      lj.init = function (...a) {
        import('../station/surge/surge.js').then((sg) => sg.prestartSurgeSolve?.(a[0])).catch(() => {});
        return ljInit.apply(this, a);
      };
    }
    if (burst)
      FAMS.forEach((f, i) => {
        if (!f.burst) return;
        const m = (f.burst.ids || [f.burst.id]).map((id) => mods.find((q) => q.constructor?.id === id)).find(Boolean);
        if (!m?.init) {
          burstDone.add(i);
          return;
        }
        const init = m.init,
          had = Object.hasOwn(m, 'init');
        m.init = async function (...a) {
          if (had) m.init = init;
          else delete m.init;
          let ok = false;
          try {
            const r = await init.apply(this, a);
            ok = true;
            return r;
          } finally {
            unpark(i, ok ? m : null);
          }
        };
      });
    if (on('stored') || on('gen-workers')) {
      try {
        const c = await import('./speed-load-cache.js');
        if (on('stored')) c.enable();
        if (on('gen-workers') && CONF.gens) c.startGens(CONF.gens, o);
      } catch (e) {
        console.warn('[speed-load] stored results skipped:', e?.message || e);
      }
    }
    let beside = [];
    if (on('join-bake') && CONF.bake) {
      try {
        const bake = await import(CONF.bake);
        bake.start(E, mods);
        S.bake = bake.stats;
        if (CONF.beside) beside = bake.detach(mods, CONF.beside);
      } catch (e) {
        console.warn('[speed-load] join bake skipped:', e?.message || e);
      }
    }
    let r;
    try {
      r = await load.call(this, mods, ...rest);
      if (beside.length) await Promise.all(beside);
    } finally {
      FAMS.forEach((f, i) => {
        if (!burstDone.has(i)) unpark(i, null);
      });
      open = false;
      late = true;
      drain = true;
      pump();
      settled = true;
      if (AH?.rec) AH.rec.late = true;
      AH?.go?.(99);
      W.go = true;
      warmNext();
    }
    for (const G of spared.values()) if (!G.fold) jobs.push(G.need());
    const t = performance.now();
    for (let i = 0; i < jobs.length;) {
      const n = jobs.length;
      await Promise.all(jobs.slice(i));
      i = n;
    }
    stats.waitedMs = Math.round(performance.now() - t);
    const list = E.modules || [];
    for (const { h, e } of failed) {
      if (h.who.sub.startsWith('seam/')) {
        const ids = FAMS[h.who.i].ids,
          seam = list.find((m) => m && ids.includes(m.constructor?.id) && 'origDraw' in m);
        if (seam) {
          console.warn('[seam] pipeline failed; no cut', e);
          if (seam.ringPipe === h.stub) seam.ringPipe = null;
          else if (isBack(h.d) || /seam\/fade/.test(h.who.sub)) seam.fader = null;
          else seam.pipe = null;
          h.dead = true;
          continue;
        }
      }
      h.get();
    }
    await Promise.all(
      variants.map(async ([h, F]) => {
        const m = list.find((q) => q?.constructor?.id === F.variant.id);
        let k = null;
        try {
          k = m && pickVariant(m, F.variant.cut);
        } catch {}
        if (k === F.variant.use) return;
        stats.variant--;
        try {
          adopt(h, await later.R(h.d));
          stats.built.push(h.name);
        } catch {}
      }),
    );
    undo.reverse().forEach((u) => u());
    delete E.loadModules;
    if (warm) {
      const render = E.render,
        own = Object.hasOwn(E, 'render');
      const first = function (...a) {
        warmEnd();
        if (E.render === first) {
          if (own) E.render = render;
          else delete E.render;
        }
        return render.apply(this, a);
      };
      E.render = first;
    }
    return r;
  };
}

function pickVariant(m, cut) {
  const look = m.look?.res,
    r = m.cfg?.res;
  if (look > 0) return look < cut ? 'low' : 'full';
  if (r === undefined || r === null) return 'full';
  if (!Array.isArray(r) || r.length !== 2 || !r.every(Number.isFinite)) return null;
  const q = r.map((v) => Math.round(v * 20) / 20);
  return q.every((v) => v < cut) ? 'low' : q.every((v) => v >= cut) ? 'full' : null;
}
