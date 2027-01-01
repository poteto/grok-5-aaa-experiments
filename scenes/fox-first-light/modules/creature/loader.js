export const GEN = { strands: 260000, seed: 1 };
let pending = null;
export function startGeneration(o = {}) {
  if (pending) return pending;
  const opt = { ...GEN, ...o };
  const main = async () => (await import('./load.js')).generate(opt);
  pending = new Promise((res) => {
    let w;
    try {
      w = globalThis.__fxWorker?.(opt) || new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch (e) {
      res(main());
      return;
    }
    w.onmessage = (e) => {
      w.terminate();
      if (e.data.error) {
        console.warn('[hero] worker failed, retrying on main thread', e.data.error);
        res(main());
      } else res(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate();
      console.warn('[hero] worker error', e.message);
      res(main());
    };
    w.postMessage(opt);
  });
  pending.catch(() => {});
  return pending;
}
export function takeGeneration() {
  const p = startGeneration();
  pending = null;
  const X = globalThis.__foxInst;
  return X?.keep ? p.then((g) => X.keep(g)) : p;
}
