//
import { unpackSet } from '../kit.js';
import { gunzip, serial, defaultWorkers } from './pool.js';
import { earlyOf } from './early.js';
export const LIVE = ['chisel'];
const asset = (n) => new URL(`../../../../assets/${n}`, import.meta.url);
const genURL = (o) => new URL(`../${o}/lite.js`, import.meta.url).href;
const runs = new Map();
async function get(n, probe) {
  try {
    const r = await fetch(asset(n));
    if (!r.ok) return null;
    if (probe) {
      r.body?.cancel?.().catch(() => {});
      return true;
    }
    return await r.arrayBuffer();
  } catch (e) {
    return null;
  }
}
async function pick(o, mode) {
  if (!mode) return null;
  return get(`terrain-flint-${o}-lite.bin`);
}
function lead(url, raw, n, onEarly, gate) {
  return new Promise((res, rej) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const end = (f, v) => {
      w.terminate();
      f(v);
    };
    w.onmessage = ({ data }) =>
      'early' in data ? onEarly(data.early) : data.err ? end(rej, new Error(data.err)) : end(res, data);
    w.onerror = (e) => {
      e.preventDefault?.();
      end(rej, new Error(e.message || 'worker failed'));
    };
    w.onmessageerror = () => end(rej, new Error('worker message unreadable'));
    w.postMessage({ op: 'run', url, raw, n, early: !!onEarly, hold: gate ? gate.mode || 1 : 0 });
    gate?.then(() => w.postMessage({ op: 'go' }));
  });
}
export async function generate(o, raw, n = defaultWorkers(), onEarly, gate) {
  const url = genURL(o),
    t0 = performance.now();
  let r = null,
    told = !onEarly;
  const tell = (e) => {
    if (!told) {
      told = true;
      onEarly(e);
    }
  };
  if (n > 0 && typeof Worker !== 'undefined')
    try {
      r = await lead(url, raw, n, onEarly ? tell : null, gate);
    } catch (e) {
      console.warn(`flint: ${o} chart workers failed, filling on the main thread`, (e && e.message) || e);
    }
  if (!r) {
    const ms = {},
      G = await import(url),
      Z = unpackSet(await gunzip(raw));
    r = {
      set: await serial(
        G,
        Z,
        ms,
        told
          ? null
          : async (j) => {
              const e = await earlyOf(G, Z, j);
              tell(e);
              if (e) await new Promise((q) => setTimeout(q, 0));
            },
      ),
      ms,
    };
  }
  tell(null);
  r.ms.total = Math.round(performance.now() - t0);
  return r;
}
export function start(o, { mode = -1, n, hold } = {}) {
  let R = runs.get(o);
  if (!R || R.mode !== mode) {
    let tell, go;
    R = {
      mode,
      t0: performance.now(),
      early: new Promise((r) => {
        tell = r;
      }),
    };
    const gate = hold
      ? new Promise((r) => {
          go = r;
          setTimeout(r, 15000);
        })
      : null;
    if (gate) gate.mode = hold;
    R.go = () => go?.();
    const raw = LIVE.includes(o) ? pick(o, mode) : Promise.resolve(null);
    R.has = raw.then(Boolean);
    R.p = raw.then((b) => (b ? generate(o, b, n ?? defaultWorkers(), tell, gate) : null));
    R.p.then(
      () => tell(null),
      () => tell(null),
    );
    runs.set(o, R);
  }
  return R;
}
export function take(o, opt) {
  const R = start(o, { ...opt, hold: false });
  runs.delete(o);
  R.asked = performance.now();
  if (opt.hold !== 2) R.go();
  R.done = R.p.then((r) => {
    if (r) {
      r.ms.ahead = Math.round(R.asked - R.t0);
      console.log(`flint: ${o} charts ${JSON.stringify(r.ms)}`);
    }
    return r;
  });
  R.done.catch(() => {});
  return R;
}
