import { precompile, sideWarm, gunzip, hash } from './pipes.js';
import { runAhead } from './jobs.js';
import { createCache } from './pool.js';
import { prefetch } from './assets.js';
import { preloadTex } from './tex.js';
import { PLAN } from './plan.js';

const STEPS = PLAN.steps || {};
const RealWorker = globalThis.Worker;
const url = (f) => new URL('./data/' + f, import.meta.url);
export async function fetchData(f) {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return gunzip(await r.arrayBuffer());
}
const fetchJSON = async (f) => JSON.parse(new TextDecoder().decode(await fetchData(f)));
const quiet = (p) => {
  p.catch(() => {});
  return p;
};

function switches(options) {
  const on = {};
  for (const k of Object.keys(STEPS)) on[k] = true;
  const cfg = { ...(PLAN.cfg || {}) };
  let all = true;
  const apply = (v) => {
    if (v === undefined || v === null || v === '') return;
    if (v === false || v === 0 || v === '0' || v === 'off' || v === 'false') {
      all = false;
      return;
    }
    if (typeof v === 'string') {
      for (const t of v.split(',')) {
        const m = /^(-?)([\w.]+)(?:=(.*))?$/.exec(t.trim());
        if (!m) continue;
        if (m[3] !== undefined) cfg[m[2]] = isNaN(+m[3]) ? m[3] : +m[3];
        else on[m[2]] = !m[1];
      }
      return;
    }
    if (typeof v === 'object')
      for (const k in v) {
        if (typeof v[k] === 'boolean') on[k] = v[k];
        else cfg[k] = v[k];
      }
  };
  try {
    if (globalThis.location?.search) apply(new URLSearchParams(location.search).get('load'));
  } catch {}
  apply(options?.load);
  return { all, on, cfg };
}

const RESHAPE = ['parts', 'without', 'use', 'registry', 'layoutModule', 'quality', 'terrainRes', 'library', 'layout'];

const PLAIN = new Set([
  'autoplay',
  'debug',
  'capture',
  'seed',
  'width',
  'height',
  'dpr',
  'renderOnSet',
  'deferPipelines',
  'load',
  'noOverlay',
  'viewSuns',
  'parallelLoad',
  'sunStart',
  'scale',
  'warmShots',
  'resume',
  'checkLoops',
  'dspeed',
  'dspeedLoad',
  'dspeedTrees',
  'dspeedEngine',
  'dspeedLight',
  'dspeedCuts',
  'dspeedLoad2',
  'perf',
]);
const sig = (v) => {
  try {
    return v === undefined || v === null || v === '' ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  } catch {
    return '?';
  }
};
export function shapeOf(options = {}) {
  const o = {};
  for (const k of Object.keys(options).sort()) {
    if (PLAIN.has(k)) continue;
    const s = sig(options[k]);
    if (s) o[k] = s;
  }
  return o;
}

const byHost = new WeakMap();
let current = null;

export function beginLoad(options = {}, look) {
  try {
    return begin(options || {});
  } catch (e) {
    console.warn('load accelerators off: ' + e);
    return null;
  }
}
function begin(options) {
  const rec = globalThis.__vkLoadRec;
  const { all, on, cfg } = switches(options);
  const stats = { version: PLAN.version, steps: {} };
  const L = {
    stats,
    on,
    cfg,
    plan: PLAN,
    data: {},
    parts: null,
    active: all && !rec,
    reshaped: [],
    other: [],
    watchable: true,
    shape: shapeOf(options),
    options,
  };
  globalThis.__vkLoad = current = L;
  if (rec) {
    L.rec = rec;
    stats.off = 'recording';
    if (globalThis.__memoRec) L.cache = createCache({ rec: globalThis.__memoRec, workers: { Real: RealWorker } });
    return L;
  }
  if (!all) {
    stats.off = 'switched off';
    return L;
  }
  const baked = PLAN.shape || {};
  for (const k of new Set([...Object.keys(baked), ...Object.keys(L.shape)]))
    if ((baked[k] || '') !== (L.shape[k] || '')) (RESHAPE.includes(k) ? L.reshaped : L.other).push(k);
  if (options.sunStart && L.other.length === 1 && L.other[0] === 'sun' && !baked.sun) {
    L.other = [];
  }
  const st = stats.steps,
    want = (L.want = (k) => on[k] && STEPS[k]);
  const guard = (k, f) => {
    try {
      f();
    } catch (e) {
      st[k] = { error: String(e?.message || e) };
    }
  };
  if (want('pipes')) {
    if (L.reshaped.length) st.pipes = { off: 'options ' + L.reshaped.join(',') };
    else {
      L.data.pipes = quiet(fetchJSON(STEPS.pipes.file));
      if (cfg.side !== 0)
        L.side = sideWarm(url(STEPS.pipes.file), {
          Real: RealWorker,
          width: cfg.width,
          binds: cfg.binds,
          hold: cfg.hold,
        });
    }
  }
  L.later = () => {
    L.later = null;
    if (want('jobs') && !L.reshaped.length && typeof RealWorker === 'function')
      guard('jobs', () => {
        L.jobs = runAhead(quiet(fetchData(STEPS.jobs.file)), { workers: cfg.workers });
        st.jobs = L.jobs.stats;
      });
    if (want('assets') && !L.reshaped.length)
      guard('assets', () => {
        L.assets = prefetch(STEPS.assets.list || []);
        st.assets = L.assets.stats;
      });
    if (STEPS.memo)
      guard('memo', () => {
        L.cache = createCache({
          data: want('memo') && STEPS.memo.file ? quiet(fetchData(STEPS.memo.file)) : null,
          workers: { Real: RealWorker, size: cfg.pool },
          useAhead: !L.reshaped.length,
        });
        st.memo = L.cache.stats;
      });
  };
  return L;
}

export function loadParts(L, parts) {
  if (!L) return;
  try {
    L.parts = parts.map((p) => p.name);
    if (L.active && PLAN.parts && L.parts.join() !== PLAN.parts.join()) {
      L.reshaped = [...L.reshaped, 'parts'];
      L.side?.stop();
      L.side = null;
    }
    L.later?.();
  } catch {}
}

export function loadDevice(L, host) {
  if (!L) return;
  try {
    byHost.set(host, L);
    L.host = host;
    L.later?.();
    host.own?.(() => dispose(L));
    if (L.rec) {
      L.rec.device?.(host, L);
      return;
    }
    if (!L.active || !host.device) return;
    const st = L.stats.steps;
    if (L.data.pipes) {
      if (L.reshaped.length) st.pipes = { off: 'options ' + L.reshaped.join(',') };
      else {
        const c = L.cfg;
        L.pipes = precompile(host.device, L.data.pipes, {
          width: c.width,
          burst: L.other.length ? 6 : c.burst,
          binds: c.binds,
          hold: c.hold,
          info: c.info,
          later: c.later,
          side: L.side,
        });
        st.pipes = L.pipes.stats;
        L.data.pipes = null;
      }
    }
  } catch (e) {
    L.stats.error = String(e?.message || e);
  }
}

export function loadCtx(E, p, ctx) {
  const L = byHost.get(E?.host) || current;
  if (!L) return;
  try {
    if (L.rec) L.rec.part?.(E, p, ctx);
    else L.watch?.(E, p, ctx);
    if (L.tex && L.parts) {
      const i = L.parts.indexOf(STEPS.tex.part);
      if (i >= 0 && L.parts.indexOf(p.name) >= i - (L.texAfter ? 2 : 1)) L.tex.begin();
      if (L.texAfter && !L.cfg.tex && L.parts.indexOf(p.name) >= i) L.tex.widen(12);
    }
    if (L.pipes && p.name === STEPS.tex?.part && !L.reshaped.length && L.pipes.behind()) {
      const H = [L.pipes, L.tex].filter(Boolean);
      ctx.calm = {
        pause: () => Promise.all(H.map((h) => h.pause(2500))).catch(() => {}),
        resume: () => {
          for (const h of H) h.resume();
        },
      };
    }
    if (L.pipes)
      L.pipes.part(
        STEPS.pipes.idle?.[p.name] || 0,
        STEPS.pipes.prelude ? hash(E.wgsl?.shared || '') === STEPS.pipes.prelude : true,
      );
    const base =
      p.mod?.url ||
      new URL(p.standin ? `../../standin/${p.slot}.js` : `../../parts/${p.name}/index.js`, import.meta.url).href;
    const cache = (L.cache ||= createCache({ workers: { Real: RealWorker } }));
    if (!('memo' in ctx)) {
      let fixed = null;
      const env = () => {
        if (fixed === null) {
          fixed = `${ctx.seed}/${ctx.quality}`;
          try {
            const x = JSON.stringify([ctx.layers || 0, { ...(ctx.params || {}) }]);
            if (x !== '[0,{}]') fixed += '/' + hash(x);
          } catch {}
        }
        return p.readSun && E?.sunName && E.sunName !== 'default' ? fixed + '/' + E.sunName : fixed;
      };
      ctx.memo = cache.memoFor(p.name, env);
    }
    if (!('pool' in ctx)) {
      const P0 = cache.poolFor(p.name, base),
        u0 = ctx.url,
        views = new Map();
      Object.defineProperty(ctx, 'pool', {
        enumerable: true,
        configurable: true,
        get() {
          const u = this && this !== ctx ? this.url : null;
          if (typeof u !== 'function' || u === u0) return P0;
          let v = views.get(u);
          if (!v) {
            try {
              v = cache.poolFor(p.name, (rel) => u(rel));
            } catch {
              v = P0;
            }
            views.set(u, v);
          }
          return v;
        },
        set(v) {
          Object.defineProperty(this, 'pool', { value: v, enumerable: true, configurable: true, writable: true });
        },
      });
    }
    const A = L.assets,
      R = L.rec && globalThis.__assetsRec;
    if ((A || R) && ctx.load) {
      const abs = (rel) => new URL(rel, base).href;
      const l0 = ctx.load,
        t0 = ctx.loadText,
        j0 = ctx.loadJSON;
      const ahead = (rel) => {
        if (R) {
          R.load(abs(rel));
          return null;
        }
        return A.inflated(abs(rel));
      };
      const text = (b) => new TextDecoder().decode(b);
      ctx.load = (rel) => {
        const q = ahead(rel);
        return q ? q.catch(() => l0(rel)) : l0(rel);
      };
      ctx.loadText = (rel) => {
        const q = ahead(rel);
        return q ? q.then(text, () => t0(rel)) : t0(rel);
      };
      ctx.loadJSON = (rel) => {
        const q = ahead(rel);
        return q ? q.then(text, () => t0(rel)).then((x) => JSON.parse(x)) : j0(rel);
      };
    }
  } catch (e) {
    L.stats.error = String(e?.message || e);
  }
}

export function loadReady(E) {
  const L = byHost.get(E?.host) || current;
  if (!L) return undefined;
  try {
    if (L.rec) globalThis.__texRec?.ready(E);
    else if (L.active && L.want('tex') && !L.reshaped.length && !L.other.length && !L.tex) {
      const k = L.parts ? L.parts.indexOf('set-lod') : -1;
      L.texAfter = !!L.jobs && STEPS.tex.lead > 500 && k >= 0 && L.parts.indexOf(STEPS.tex.part) > k + 2;
      L.tex = preloadTex(E.tex, STEPS.tex.list || [], {
        width: L.cfg.tex,
        lib: E.shared?.materials,
        ...(L.jobs &&
          STEPS.tex.lead > 500 &&
          (L.texAfter ? { after: 60000 } : { after: STEPS.tex.lead, when: L.jobs.drained })),
      });
      if (L.tex) L.stats.steps.tex = L.tex.stats;
    }
  } catch (e) {
    L.stats.steps.tex = { error: String(e?.message || e) };
  }
  return L.cache ? L.cache.ready : undefined;
}

function stop(L) {
  for (const k of ['pipes', 'jobs', 'assets', 'tex', 'cache'])
    try {
      L[k]?.done();
    } catch {}
  try {
    L.side?.stop();
  } catch {}
}
function dispose(L) {
  stop(L);
  try {
    L.cache?.dispose();
  } catch {}
  if (current === L) current = null;
}

export function endLoad(L, ctl) {
  if (!L) return;
  try {
    L.rec?.done?.(ctl, L);
  } catch (e) {
    console.warn('load recorder: ' + e);
  }
  stop(L);
  if (ctl) ctl.loadStats = () => L.stats;
}
export function loadStats(E) {
  return (byHost.get(E?.host) || globalThis.__vkLoad)?.stats;
}
