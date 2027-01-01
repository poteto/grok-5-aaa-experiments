import { prepFor, valid, lodMode, SKIP_MATS } from './prepare.js';
import { repair } from './repair.js';
import { signature, indexStamp, holdStamps } from './clusters.js';
import { bounds } from '../geometry.js';
import { PERF } from './config.js';
import { serve } from '../spd/load/cache-clusters.js';

const FIELDS = ['position', 'normal', 'uv', 'color', 'wind', 'extra', 'index'];

export async function refresh(parts, asObject, draft) {
  if (!PERF.gpuScene || draft || typeof Worker === 'undefined') return parts;
  let jobs = [];
  const free = holdStamps();
  for (const p of parts) {
    const g = p.geometry;
    if (!g || !g.index || SKIP_MATS.has(p.mat) || (p.dlod && p.dlod.opt)) continue;
    let o;
    try {
      o = asObject(p);
    } catch (e) {
      continue;
    }
    if (
      !o ||
      o.layer === 'glass' ||
      o.layer === 'water' ||
      o.dynamic ||
      o.soft ||
      o.noCull ||
      o.bounds ||
      o.ownPipeline ||
      o.material?.vertexWgsl
    )
      continue;
    const n = o.instances ? o.instances.length / 16 : 1,
      K = p.perf;
    if (valid(K, g, n, o)) continue;
    const mode = lodMode(o),
      lod = mode > 0;
    if (K && K.lod === lod && !!K.hard === (mode === 2) && n === 1 && g.index instanceof Uint32Array) {
      let F = null;
      try {
        F = repair(K, g);
      } catch (e) {
        F = null;
      }
      if (F) {
        F.bb = bounds(g);
        F.sig = signature(g);
        F.istamp = indexStamp(g);
        p.perf = F;
        continue;
      }
    }
    if (
      (n <= 1 && g.index.length < 3 * PERF.minTris) ||
      (!o.inertRig && (o.noLod || o.rig || g.skin || o.skin)) ||
      !g.normal
    )
      continue;
    const G = {};
    for (const k of FIELDS) if (g[k]) G[k] = g[k];
    jobs.push({
      p,
      x: {
        geometry: G,
        ...(mode === 2 ? { hardLod: true } : { lod }),
        instances: n > 1 ? new Float32Array(32) : undefined,
      },
      cost: g.index.length * (lod ? 8 : 1),
    });
  }
  free();
  if (jobs.length)
    jobs = await serve(jobs, (x, d) => {
      const done = holdStamps();
      try {
        return prepFor(x, d);
      } finally {
        done();
      }
    });
  if (!jobs.length) return parts;
  jobs.sort((a, b) => b.cost - a.cost);
  const total = jobs.reduce((a, j) => a + j.cost, 0);
  const nw = Math.min(jobs.length, Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)));
  const here = (j) => {
    try {
      const K = prepFor(j.x, false);
      if (K) j.p.perf = K;
    } catch (e) {}
  };
  if (nw < 2 || total < 600000) {
    jobs.forEach(here);
    return parts;
  }
  let next = 0;
  const open = new Set(),
    pool = [];
  await new Promise((done) => {
    let live = nw,
      over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      pool.forEach((w) => w.terminate());
      done();
    };
    const timer = setTimeout(end, 8000);
    const feed = (w) => {
      if (over) return;
      if (next >= jobs.length) {
        if (--live === 0) end();
        return;
      }
      const i = next++;
      open.add(i);
      w.postMessage({ i, x: jobs[i].x });
    };
    try {
      for (let k = 0; k < nw; k++) {
        const w = new Worker(new URL('./prep-worker.js', import.meta.url), { type: 'module' });
        pool.push(w);
        w.onmessage = ({ data }) => {
          if (over) return;
          open.delete(data.i);
          if (data.K) jobs[data.i].p.perf = data.K;
          else here(jobs[data.i]);
          feed(w);
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          end();
        };
        feed(w);
      }
    } catch (e) {
      end();
    }
  });
  for (const i of open) here(jobs[i]);
  for (; next < jobs.length; next++) here(jobs[next]);
  return parts;
}
