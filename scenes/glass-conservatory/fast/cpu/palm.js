import { canWork, track, afterGens } from './job.js';

let pool = null;
export function warmPalms(lib, n = 3) {
  if (pool || !canWork()) return;
  const P = (pool = []);
  afterGens().then(() => {
    if (pool === P) open(lib, n);
  });
}
function open(lib, n) {
  const k = Math.min(n, Math.max(1, (navigator.hardwareConcurrency || 4) - 3));
  for (let i = 0; i < k; i++)
    try {
      const w = { w: new Worker(new URL('./palm-worker.js', import.meta.url), { type: 'module' }), ready: false };
      w.end = track(() => {
        w.dead = true;
        w.ready = false;
        w.w.terminate();
        w.fail?.();
      });
      w.w.onmessage = (e) => {
        w.probe = e.data;
        w.ready = !!e.data;
      };
      w.w.onerror = (e) => {
        e.preventDefault?.();
        w.end();
      };
      lib
        .then((D) => {
          if (!w.dead) w.w.postMessage({ D });
        })
        .catch(() => w.end());
      pool.push(w);
    } catch {}
}
export function dropPalms() {
  if (pool) for (const w of pool) w.end();
  pool = null;
}

export async function growAll(plans, here, probe, meanwhile) {
  const out = new Array(plans.length),
    now = pool?.some((w) => w.ready) ? probe() : null;
  const W = (pool || []).filter(
    (w) => w.ready && w.probe.length === now.length && now.every((v, i) => Object.is(v, w.probe[i])),
  );
  if (!W.length || plans.length < 6) {
    dropPalms();
    meanwhile();
    for (let i = 0; i < plans.length; i++) out[i] = await here(plans[i]);
    return out;
  }
  const bins = Array.from({ length: W.length + 1 }, () => ({ L: [], c: 0 }));
  for (const i of plans.map((_, i) => i).sort((a, b) => plans[b].fit.budget - plans[a].fit.budget)) {
    let b = bins[0];
    for (const q of bins) if (q.c < b.c) b = q;
    b.L.push(i);
    b.c += plans[i].fit.budget;
  }
  const jobs = W.map(
    (w, k) =>
      new Promise((res) => {
        const L = bins[k + 1].L;
        w.fail = () => res();
        w.w.onmessage = (e) => {
          if (e.data)
            L.forEach((i, j) => {
              out[i] = e.data[j];
            });
          res();
        };
        w.w.onerror = (e) => {
          e.preventDefault?.();
          res();
        };
        w.w.onmessageerror = res;
        try {
          w.w.postMessage({
            plans: L.map((i) => {
              const { sp, seed, lod, height, fit, site } = plans[i];
              return { sp, seed, lod, height, fit, site };
            }),
          });
        } catch {
          res();
        }
      }),
  );
  try {
    meanwhile();
    for (const i of bins[0].L) out[i] = await here(plans[i]);
    await Promise.all(jobs);
  } finally {
    dropPalms();
  }
  for (let i = 0; i < plans.length; i++) out[i] ||= await here(plans[i]);
  return out;
}
