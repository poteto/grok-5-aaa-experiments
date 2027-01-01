const cache = new Map();
let worker = null,
  seq = 0,
  fetching = 0,
  broken = false;
const jobs = new Map();

const inline = (ab) => import('./tex-codec.js').then((m) => m.decodeTex(ab));

function stop() {
  if (worker) worker.terminate();
  worker = null;
}
const idle = () => {
  if (!jobs.size && !fetching) stop();
};
function start() {
  if (worker || broken || typeof Worker === 'undefined') return;
  try {
    {
      worker = new Worker(new URL('./tex-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const j = jobs.get(data.id);
        if (!j) return;
        jobs.delete(data.id);
        idle();
        if (data.error) j.bad(new Error(data.error));
        else {
          j.ok({ w: data.w, h: data.h, data: data.data });
        }
      };
      worker.onerror = worker.onmessageerror = (e) => {
        e.preventDefault?.();
        broken = true;
        stop();
        for (const j of jobs.values()) inline(j.ab).then(j.ok, j.bad);
        jobs.clear();
      };
    }
  } catch {
    worker = null;
    broken = true;
  }
}
function decode(ab) {
  start();
  if (!worker) return inline(ab);
  return new Promise((ok, bad) => {
    const id = ++seq;
    jobs.set(id, { ok, bad, ab });
    worker.postMessage({ id, ab });
  });
}

export const ROCK_URL = new URL('../../assets/rock/wall.bin', import.meta.url).href;
export const CRUST_URL = new URL('../../assets/rock/crust-packed.bin', import.meta.url).href;

export function loadTex(url) {
  let p = cache.get(url);
  if (!p) {
    start();
    fetching++;
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`tex: ${r.status} ${url}`);
        return r.arrayBuffer();
      })
      .then(
        (ab) => {
          fetching--;
          return decode(ab);
        },
        (e) => {
          fetching--;
          idle();
          throw e;
        },
      );
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}
export function releaseTex(url) {
  cache.delete(url);
}
