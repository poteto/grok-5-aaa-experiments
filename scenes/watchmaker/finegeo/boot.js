import { PARTS } from './parts.js';
import { FAMILIES } from './fam/list.js';
import { splice } from './core/splice.js';
import { HOOKS as LEVERS } from './levers.js';

const G = globalThis;

G.__fgUnder = (put) =>
  function (sh, s) {
    return put.call(this, sh, splice(s));
  };
G.__fgEarly = () => new URL('./early.js', import.meta.url);
const query = (() => {
  try {
    return new URLSearchParams(G.location ? G.location.search : '');
  } catch (e) {
    return new URLSearchParams('');
  }
})();
export const ON = query.get('finegeo') !== '0' && typeof Worker === 'function';

const HOOKS = {
  '/vforge/load/boot.js': [
    [
      'export function spawn(early) {',
      'const Worker = function (u, o) { return new globalThis.Worker(globalThis.__fgEarly ? globalThis.__fgEarly(u) : u, o); };\nexport function spawn(early) {',
    ],
  ],
  '/vforge/load/probe.js': [
    [
      'probe = P.shaderSource = function (sh, src) {',
      'if (globalThis.__fgUnder) native = globalThis.__fgUnder(native);\nprobe = P.shaderSource = function (sh, src) {',
    ],
  ],
  '/vlod/runtime.js': [
    [
      "const solvedOff = (A, shot) => chosen(A, shot) === 'off'",
      "const solvedOff = (A, shot) => !A.desc.always && chosen(A, shot) === 'off'",
    ],
  ],
  '/fast/save/start.js': [
    [
      "'heavy', 'loadSave'",
      "'heavy', 'loadSave', 'q', 'reserve', 'capture', 'k', 'budget', 'finegeo', 'finetex', 'fgpool', 'fgwait', 'res'",
    ],
  ],
};
const parts = [];
for (const [k, l] of Object.entries(LEVERS)) (HOOKS[k] ||= []).push(...l);
if (ON)
  for (const p of PARTS) {
    try {
      const m = await import(p);
      parts.push({ ...m, id: p.split('/')[1] });
      for (const [k, l] of Object.entries(m.HOOKS || {})) (HOOKS[k] ||= []).push(...l);
    } catch (e) {
      console.warn('[finegeo] ' + p + ': ' + e.message);
    }
  }

export function hook(mods) {
  if (!ON) return;
  G.__fgMods = mods.map((m) => [m[0], m[1]]);
  for (const m of mods) {
    const l = HOOKS[m[0]];
    if (!l) continue;
    for (const [a, b] of l) if (m[1].includes(a)) m[1] = m[1].replace(a, () => b);
  }
}

const waits = (o) => {
  const w = query.get('fgwait');
  if (w !== null) return w !== '0';
  return !!(o.capture || (query.has('capture') && query.get('capture') !== '0') || query.get('q') !== null);
};
const PATIENCE = 1500;

let job = null;
function work(only) {
  const root = new URL('./', import.meta.url).href,
    base = G.__wmBase || new URL('../', import.meta.url).href;
  return new Promise((ok) => {
    let w;
    const end = (v) => {
      clearTimeout(t);
      if (w) w.terminate();
      ok(v);
    };
    const t = setTimeout(() => end({ error: 'timeout' }), 30000);
    try {
      w = new Worker(root + 'core/worker.js', { type: 'module' });
      w.onmessage = (e) => {
        if (e.data.warn) console.warn('[finegeo] ' + e.data.warn);
        else end(e.data.out || { error: e.data.error });
      };
      w.onerror = (e) => {
        e.preventDefault && e.preventDefault();
        end({ error: e.message || 'worker failed' });
      };
      w.postMessage({ base, root, opts: { only }, mods: G.__fgMods || null });
      G.__fgMods = null;
    } catch (e) {
      end({ error: e.message });
    }
  });
}
export function begin() {
  if (job) return job;
  const only = query.get('finegeo') && query.get('finegeo') !== '1' ? query.get('finegeo').split(',') : null;
  const t0 = performance.now();
  job = work(only).then((out) => {
    out.wallMs = performance.now() - t0;
    return out;
  });
  return job;
}

export function wrap(mount) {
  if (!ON) return mount;
  return async function (canvas, options = {}) {
    const plain = !(
      options.vlod === false ||
      options.only ||
      options.perf === 'bake' ||
      (options.skip && options.skip.length)
    );
    let j = null;
    const later = plain && !waits(options),
      off = query.get('fgwait') === '0';
    const only = query.get('finegeo') && query.get('finegeo') !== '1' ? query.get('finegeo').split(',') : null;
    const fams = FAMILIES.map((f) => f.replace(/\.js$/, '')).filter((f) => !only || only.includes(f));
    if (plain && !off) {
      try {
        j = begin();
        if (!later) for (const p of parts) if (p.start) p.start(options);
      } catch (e) {
        console.warn('[finegeo] ' + e.message);
      }
    }
    const ctrl = await mount(canvas, options);
    if (plain)
      try {
        await (
          await import('./index.js')
        ).install(ctrl, options, later ? { begin, fams, patience: off ? 0 : PATIENCE } : j, parts, query);
      } catch (e) {
        console.warn('[finegeo] off: ' + ((e && e.message) || e));
      }
    job = null;
    return ctrl;
  };
}
