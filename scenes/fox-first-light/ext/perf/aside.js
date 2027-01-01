const jobs = new Map();

export function buffers(v, out = new Set(), seen = new Set()) {
  if (!v || typeof v !== 'object' || seen.has(v)) return out;
  seen.add(v);
  if (ArrayBuffer.isView(v)) {
    if (v.buffer instanceof ArrayBuffer) out.add(v.buffer);
  } else for (const k in v) if (typeof v[k] === 'object') buffers(v[k], out, seen);
  return out;
}

export const canAside = (o) =>
  typeof Worker !== 'undefined' && !o?.noWorkers && (globalThis.navigator?.hardwareConcurrency || 4) >= 4;

export function start(name, task, arg, key = '') {
  const p = new Promise((res) => {
    let w;
    const end = (v) => {
      w?.terminate();
      res(v);
    };
    try {
      w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        if (e.data?.error) console.warn(`[perf] ${task}: ${e.data.error}`);
        end(e.data?.result ?? null);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        console.warn(`[perf] ${task}: ${e.message || 'worker failed'}`);
        end(null);
      };
      w.onmessageerror = () => end(null);
      w.postMessage({ task, arg });
    } catch (e) {
      end(null);
    }
  });
  jobs.set(name, { p, key });
  return p;
}

export async function take(name, key = '') {
  const j = jobs.get(name);
  if (!j) return null;
  jobs.delete(name);
  return j.key === key ? j.p : null;
}
export const started = (name) => jobs.has(name);
