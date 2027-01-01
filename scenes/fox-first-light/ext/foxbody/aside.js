import * as FXX from './fx.js';
import { index, snap, unchanged, decode, apply } from './graph.js';

const at = (p) => new URL('../../modules/' + p, import.meta.url).href;
export const SHARED = ['forge/groomk/knobs.js', 'decorate/look/params.js', 'creature/fix/tailroot.js'];
let on = false,
  W = null,
  shared = null;
export const report = {};

export async function settings() {
  const out = {};
  for (const f of SHARED) {
    let m;
    try {
      m = await import(at(f));
    } catch {
      continue;
    }
    for (const k in m) {
      const v = m[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) out[f + ':' + k] = v;
    }
  }
  return out;
}

export function armAside() {
  if (on || typeof Worker === 'undefined') return;
  try {
    W = new Worker(new URL('./asidew.js', import.meta.url), { type: 'module' });
  } catch {
    return;
  }
  W.onerror = (e) => {
    e.preventDefault?.();
    stop('worker error');
  };
  on = true;
  settings().then(
    (s) => {
      shared = s;
    },
    () => stop('settings unknown'),
  );
}
function stop(why) {
  if (why) report.aside = why;
  try {
    W?.terminate();
  } catch {}
  W = null;
  on = false;
}

globalThis.__fxPack = 1;
globalThis.__fxLook = () => FXX.fxLook();
export function aside(spec, o, look) {
  for (const c of FXX.FX || [])
    if (c.pack) {
      let r = null;
      try {
        r = c.pack(spec, o, look);
      } catch (e) {
        console.warn('[fx pack]', e);
      }
      if (r) {
        stop();
        report.aside = 'part';
        return r;
      }
    }
  if (!on || !W) return null;
  if (!shared) {
    stop('settings not loaded');
    return null;
  }
  if (o.poseform === false || o.lookLive || !spec?.coat?.count || !FXX.FX?.some((c) => c.forms)) {
    stop('not needed');
    return null;
  }
  const t0 = performance.now();
  let G, S, job, set0;
  try {
    G = index(spec);
    const { fx, ...copy } = spec;
    const w = W;
    job = new Promise((res) => {
      w.onmessage = (e) => res(e.data);
      w.onerror = (e) => {
        e.preventDefault?.();
        res({ err: 'worker error' });
      };
      w.onmessageerror = () => res({ err: 'unreadable reply' });
    });
    set0 = JSON.stringify(shared);
    w.postMessage({ spec: copy, o, look: o.look !== false ? look : null, set: shared });
    S = snap(G);
  } catch (e) {
    stop(String(e?.message || e));
    return null;
  }
  report.send = Math.round(performance.now() - t0);
  return async (form) => {
    try {
      const t1 = performance.now();
      if (!unchanged(G, S) || JSON.stringify(shared) !== set0) {
        stop('shapes edited the specimen');
        return null;
      }
      S = null;
      report.check = Math.round(performance.now() - t1);
      let tm;
      const r = await Promise.race([
        job,
        new Promise((res) => {
          tm = setTimeout(() => res({ err: 'timed out' }), 15000);
        }),
      ]);
      clearTimeout(tm);
      report.wait = Math.round(performance.now() - t1);
      if (!r || r.err) {
        stop(r?.err || 'no reply');
        return null;
      }
      if (r.n !== G.list.length) {
        stop('graph mismatch');
        return null;
      }
      const top = decode(r.E, G),
        P = top[r.p];
      P.form = form;
      if (P.look && r.ownSet) P.look.set = look;
      apply(r.C, top, G);
      report.aside = 'used';
      report.pack = r.ms;
      stop();
      return P;
    } catch (e) {
      stop(String(e?.message || e));
      return null;
    }
  };
}
