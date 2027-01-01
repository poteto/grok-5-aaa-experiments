//
import { SET } from '../set.js';
import { SUN_DIR } from '../../../../world/sun.js';
import { MODS } from './mods.js';

//
export const KEPT = { conifer: [0, 2, 3, 4, 6, 8, 9, 10, 11, 12, 14, 16, 20, 22, 23, 28] };
export const keptOf = (m) =>
  MODS[m].MODELS.length <= (MODS[m].CFG?.max ?? 16) ? MODS[m].MODELS.map((_, i) => i) : KEPT[m] || null;
let A = null;
const key = (j) => j.m + j.i + ':' + j.sunEl;
const end = (w) => {
  if (w.dead) return;
  w.dead = true;
  w.terminate();
  if (w.cur) {
    A?.map.delete(w.cur.key);
    w.cur.ok(null);
    w.cur = null;
  }
};
export function dropEarly() {
  if (!A) return;
  const st = A;
  clearTimeout(st.timer);
  st.Q.length = 0;
  st.W.forEach(end);
  A = null;
}

export function startEarlyCrowns() {
  if (A) return;
  start();
}
function start() {
  const q = new URLSearchParams(location.search),
    hc = navigator.hardwareConcurrency || 2,
    on = (k, d = 1) => +(q.get(k) ?? d) > 0;
  if (
    hc < 4 ||
    q.has('nooverlap') ||
    q.has('fcmax') ||
    q.get('q') === 'ref' ||
    !on('fc') ||
    !on('fsecond') ||
    !on('fcearly')
  )
    return;
  const sunEl = Math.asin(SUN_DIR[1]),
    Q = [],
    L = Object.keys(MODS)
      .filter((m) => MODS[m].ON && on('fc_' + m, SET[m]))
      .map((m) => [m, keptOf(m) || []]);
  for (let i = 0; i < 32; i++) for (const [m, l] of L) if (i < l.length) Q.push({ k: 'close', m, i: l[i], sunEl });
  if (!Q.length) return;
  const st = (A = { map: new Map(), Q, W: [], timer: setTimeout(dropEarly, 90000) });
  const feed = (w) => {
    const j = Q.shift();
    if (!j) return end(w);
    const e = (w.cur = { key: key(j) });
    e.p = new Promise((r) => (e.ok = r));
    st.map.set(e.key, e);
    w.postMessage(j);
  };
  for (let i = 0; i < Math.min(2, Math.max(1, hc - 3)); i++)
    try {
      const w = new Worker(new URL('./earlyw.js', import.meta.url), { type: 'module' });
      st.W.push(w);
      w.onmessage = ({ data }) => {
        if (w.dead) return;
        w.cur.ok(data);
        w.cur = null;
        feed(w);
      };
      w.onerror = w.onmessageerror = (e) => {
        e?.preventDefault?.();
        Q.length = 0;
        end(w);
      };
      feed(w);
    } catch {
      break;
    }
}
if (typeof window !== 'undefined' && typeof Worker !== 'undefined' && !window.__gallery) start();

//
export function takeEarly(jobs, pool) {
  if (!A) return pool.start(jobs, true);
  A.Q.length = 0;
  const got = jobs.map((j) => {
      const k = key(j),
        e = A.map.get(k);
      A.map.delete(k);
      return e;
    }),
    rest = jobs.filter((j, i) => !got[i]);
  const wait = rest.length ? pool.start(rest, true) : async () => [];
  return async () => {
    const r = await wait();
    let n = 0;
    return Promise.all(
      jobs.map((j, i) =>
        got[i]
          ? got[i].p.then(
              (x) =>
                x ||
                pool
                  .start([j], true)()
                  .then((a) => a[0]),
            )
          : r[n++],
      ),
    );
  };
}
