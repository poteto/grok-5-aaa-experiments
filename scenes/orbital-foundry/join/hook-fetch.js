//
//
//
import * as Z from '../lib/l1zlist.js';

//
const FILES = [
  'join-fast/pipes/pipes.bin',
  'join-fast/motion/setup.bin',
  'join-fast/gpu/kern.bin',
  'join-fast/gpu/cubes.bin',
  'join-fast/motion/motion.bin',
  'join-fast/cull/cull.bin',
  'works/stage/far/assets/detail.bin',
  'works/stage/far/assets/noise.bin',
  'works/stage/far/assets/atmo.bin',
  'works/crew/soft/foil-field.bin',
  'lighting/gi/in-a/data/work.bin',
  'lighting/gi/in-a/data/work2.bin',
  'lighting/gi/in-refl/refl.bin',
  'works/crew/l2-suittex-mask.bin',
  'join-trim/light.bin',
];
//
const IN_WORKER = new Set([]);
const POLL = 100,
  QUIET = 3000,
  KEY = '__joinFetch';

const root = new URL('../', import.meta.url).href,
  inside = root + 'inside/';
let F = null;

const off = (v) => v === false || v === 'off' || v === 'false' || v === 0;

export function setup(ctx) {
  const G = globalThis,
    o = ctx.cfg?.opt || {};
  F = null;
  if (off(o.fetch) || typeof G.fetch !== 'function' || !G.__l1z?.at || G.__l1opt?.nopre) return;
  if ((ctx.plan?.start || 'with') === 'with') return;
  const t0 = performance.now(),
    ms = () => Math.round(performance.now() - t0);
  const st = (G[KEY] = { startMs: null, endMs: null, files: 0, MB: 0, served: 0, failed: 0 });
  const f = (F = { st, held: new Map(), ctl: new AbortController(), timer: 0, over: false });
  Object.defineProperty(ctx, KEY, { value: f, configurable: true });
  const raw = G.fetch.bind(G);
  const idle = () => !f.over && !ctx.state().started && !ctx.state().disposed;
  const lent = ctx.cfg?.share?.gpu?.length ? ctx.cfg.share.earth || {} : {};
  const todo = FILES.filter(
    (p) => !['weather', 'detail'].some((k) => lent[k] && p === `works/stage/far/assets/${k}.bin`),
  );
  let bytes = 0;
  //
  const go = () => {
    st.startMs = ms();
    Promise.all(
      todo.map((p) => {
        const url = inside + p;
        const job = raw(url, { signal: f.ctl.signal, priority: 'low' })
          .then((r) => {
            if (!r.ok) throw new Error(url + ' ' + r.status);
            return r.blob();
          })
          .then(
            (b) => {
              st.files++;
              bytes += b.size;
              st.MB = +(bytes / 1e6).toFixed(1);
              return b;
            },
            () => {
              st.failed++;
              f.held.delete(url);
              return null;
            },
          );
        if (!IN_WORKER.has(p)) f.held.set(url, job);
        return job;
      }),
    ).then(() => {
      st.endMs = ms();
    });
  };
  const skip = new Set(Z.SKIP || []),
    ORDER = (Z.ORDER || []).filter((p) => !skip.has(p)),
    late = new Set(Z.LATE || []),
    coded = new Set(Z.CODED || []);
  const first = ORDER.filter((p) => !late.has(p));
  let seen = -1,
    since = 0;
  const look = () => {
    if (!idle()) return;
    const at = G.__l1z.at,
      asked = G.__trimAsked;
    //
    const got = (p) => at[p] !== undefined || (late.has(p) && !coded.has(p) && !!asked?.has(root + p));
    if (ORDER.every(got)) return go();
    if (first.every(got)) {
      const n = Object.keys(at).length,
        now = performance.now();
      if (n !== seen) {
        seen = n;
        since = now;
      }
      if (now - since > QUIET || G.__loadGuard?.done?.includes('scene')) return go();
    }
    f.timer = setTimeout(look, POLL);
  };
  f.timer = setTimeout(look, POLL);
}

/*                                                                                       */
export function beforeMount(win, cfg, opts, r) {
  const f = r?.outer?.[KEY];
  if (!f || f.over || !f.held.size || win !== globalThis) return;
  const raw = win.fetch;
  win.fetch = function (u, o) {
    if (o === undefined && f.held.size) {
      const s = typeof u === 'string' ? u : u?.href;
      if (typeof s === 'string' && s.endsWith('.bin')) {
        let url = null;
        try {
          url = new URL(s, win.location.href).href;
        } catch {}
        const job = url && f.held.get(url);
        if (job)
          return job.then((b) => {
            if (!b) return raw.call(win, u);
            f.st.served++;
            return new win.Response(b, {
              status: 200,
              headers: { 'content-type': 'application/octet-stream', 'content-length': String(b.size) },
            });
          });
      }
    }
    return arguments.length > 1 ? raw.call(win, u, o) : raw.call(win, u);
  };
}

function end() {
  if (!F) return;
  F.over = true;
  clearTimeout(F.timer);
  F.held.clear();
  F.ctl.abort();
}
export function intReady() {
  end();
}
export function dispose() {
  end();
  F = null;
}
export function stats() {
  return F ? { ...F.st } : { off: true };
}
