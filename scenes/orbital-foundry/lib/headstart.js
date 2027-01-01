import { dataFile } from './l1z.js';

import { JOBS, WEATHER } from './headstart-jobs.js';
import { geoFits, geoInput, geoSignature, geoPrint, geoArrays, holdGeo } from './mesh_geom.js';
export const jobKey = (name, o) => name + '|' + JSON.stringify([o.lod ?? 0, o.seed ?? 1, o.params || {}, !!o.ao]);
const cores = () => (globalThis.navigator && navigator.hardwareConcurrency) || 4;
const off = (v) => v === false || v === 'off';
let H = null;
/*                                    */
export function headStart(config, use = {}, seed = 1) {
  const pc = config.perfConfig || {};
  if (
    H ||
    typeof Worker === 'undefined' ||
    pc.headStart === false ||
    pc.fastLoad === false ||
    pc.lean === false ||
    pc.earlyModels === false
  )
    return null;
  if (
    off(config.preload) ||
    off(use.preload) ||
    config.plan ||
    config.modelAO ||
    off(config.fit) ||
    String(config.lods || [0, 1, 2]) !== '0,1,2'
  )
    return null;
  const geo =
    pc.geoAhead !== false &&
    (use.materials ?? config.materials) === 'next' &&
    !config.reliefMaterials &&
    !config.worldCauses;
  const S = (H = {
    chunks: pc.chunks !== false,
    jobs: new Map(),
    queue: [],
    byId: [],
    workers: [],
    geo,
    seen: new WeakSet(),
    kept: new WeakMap(),
    waits: [],
    open: 0,
    live: true,
    max: Math.max(1, Math.min(pc.workers || 4, cores() - 1)),
  });
  S.stop = () => {
    if (!S.live) return;
    S.live = false;
    if (H === S) H = null;
    globalThis.__weatherEarly?.stop();
    globalThis.__weatherEarly = null;
    for (const w of S.workers) w.terminate();
    for (const j of S.byId) j.end?.(null);
    S.queue.length = 0;
  };
  const pick = (w) => {
    const Q = S.queue;
    if (!Q.length) return -1;
    if (w.yard) {
      const k = Q.findIndex((j) => j.name === 'yard');
      return k < 0 ? 0 : k;
    }
    if (Q[0].name === 'yard' && S.workers.filter((x) => x.yard).length >= 2) {
      const k = Q.findIndex((j) => j.name !== 'yard');
      if (k >= 0) return k;
    }
    return 0;
  };
  const next = (w) => {
    if (w.busy || !S.live) return;
    let j = w.own?.shift();
    if (!j) {
      const k = pick(w);
      if (k < 0) return;
      j = S.queue.splice(k, 1)[0];
    }
    if (j.name === 'yard') w.yard = true;
    w.busy = j;
    try {
      w.postMessage(j.msg());
    } catch {
      w.busy = null;
      j.end(null);
      next(w);
    }
  };
  S.pump = () => {
    for (const w of S.workers) next(w);
  };
  S.grow = (n) => {
    try {
      while (S.live && S.workers.length < Math.min(n, S.max)) {
        const w = new Worker(new URL('./headstart_worker.js', import.meta.url), { type: 'module' });
        S.workers.push(w);
        w.onmessage = ({ data }) => {
          w.busy = null;
          if (data.kept) S.kept.set(data.m, { w, id: data.id, sig: data.sig, nv: data.nv });
          S.byId[data.id]?.end?.(data.m || data.g || null, data);
          next(w);
        };
        w.onerror = w.onmessageerror = (ev) => {
          ev.preventDefault?.();
          S.stop();
        };
      }
    } catch {
      S.stop();
    }
    S.pump();
  };
  S.add = (j) => {
    j.id = S.byId.length;
    S.byId.push(j);
    S.queue.push(j);
    return j;
  };
  for (const [name, lod, seed, params, ao] of JOBS) {
    const o = { lod, seed, params: { ...params }, ao };
    const j = S.add({ name, msg: () => ({ id: j.id, name, o: { ...o, ao: true }, keep: geo }) });
    j.p = new Promise((ok, no) => {
      j.end = (m) => {
        j.end = null;
        m ? ok(m) : no(new Error('head start missed'));
      };
    });
    j.p.catch(() => {});
    S.jobs.set(jobKey(name, o), j);
  }
  if (S.queue.length) S.grow(pc.earlyWorkers || 2);
  if (
    S.live &&
    WEATHER &&
    pc.earlyWeather !== false &&
    !giSaveSkyOff() &&
    (use.sky ?? config.sky) === 'next' &&
    seed === WEATHER.seed
  )
    try {
      const a = { base: new URL('../sky/', import.meta.url).href, ...WEATHER },
        w = new Worker(new URL('../sky/weather_worker.js', import.meta.url), { type: 'module' });
      const p = new Promise((ok) => {
        const end = (v) => {
          w.terminate();
          ok(v);
        };
        w.onmessage = (e) => end(e.data.error ? null : e.data);
        w.onerror = w.onmessageerror = (e) => {
          e.preventDefault?.();
          end(null);
        };
      });
      dataFile('sky/assets/weather-events.bin').then(
        (l1) => w.postMessage({ ...a, l1 }, [l1]),
        () => w.postMessage(a),
      );
      globalThis.__weatherEarly = { key: JSON.stringify(a), p, stop: () => w.terminate() };
    } catch {}
  return S.live ? S : null;
}
import { hiddenSky as giSaveSkyOff } from '../outside/gi/save/sky-switch.js';
export const started = () => H;
/*                                                 */
export function takeEarly(name, o) {
  if (!H?.live) return null;
  const k = jobKey(name, o),
    j = H.jobs.get(k);
  if (!j) return null;
  H.jobs.delete(k);
  if (H.workers.length < H.max && H.queue.length) H.grow(H.max);
  return j.p;
}
/*                                                              */
export function geoAhead(models, min = 9000) {
  const S = H;
  if (!S?.live || !S.geo) return;
  for (const j of S.queue.splice(0)) j.end?.(null);
  const list = [...new Set(models)]
    .filter((m) => !S.seen.has(m) && geoFits(m) && m.mesh.indices.length >= min)
    .sort((a, b) => b.mesh.indices.length - a.mesh.indices.length);
  for (const m of list) {
    S.seen.add(m);
    const sig = geoSignature(m, m.parts),
      print = geoPrint(m.mesh),
      arrays = geoArrays(m);
    let k = S.kept.get(m),
      j;
    if (k && (k.sig !== sig || k.nv !== m.mesh.positions.length)) k = null;
    if (k) {
      j = { id: S.byId.length, msg: () => ({ id: j.id, held: k.id, chunks: S.chunks }) };
      S.byId.push(j);
      (k.w.own ||= []).push(j);
    } else j = S.add({ msg: () => ({ id: j.id, prep: geoInput(m), chunks: S.chunks }) });
    S.open++;
    S.waits.push(
      new Promise((r) => {
        j.end = (g, d) => {
          j.end = null;
          S.open--;
          if (g && (!k || (d.sig === sig && d.print === print))) holdGeo(m, g, sig, print, arrays);
          r();
        };
      }),
    );
  }
  S.grow(Math.min(3, S.queue.length));
}
/*                                                                            */
export async function geoReady(limit = 300) {
  const S = H;
  if (!S) return;
  if (S.open) {
    let t;
    await Promise.race([Promise.all(S.waits), new Promise((r) => (t = setTimeout(r, limit)))]);
    clearTimeout(t);
  }
  S.stop();
}
