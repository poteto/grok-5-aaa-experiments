import { makeGeo } from './geo.js';
import { buildAsset, makeSpec } from './asset.js';
import { inflate, unpackTex } from './tex.js';

export async function runJob(J) {
  if (J.skip) return { out: null, xfer: [] };
  if (J.tex) {
    const t = unpackTex(await inflate(J.tex));
    return { out: t, xfer: [t.data.buffer] };
  }
  const geo = makeGeo(J.geo.kind, J.geo.o),
    spec = ['mass', 'slab', 'erratic'].includes(J.desc.kind) ? undefined : makeSpec(J.desc, geo),
    lods = [],
    xfer = [];
  for (let l = 0; l < (J.lods || 1); l++) {
    const A = buildAsset(J.desc, geo, {
      ...J.opts,
      lod: (J.lod0 || 0) + l,
      spec,
      driftField: l === 0 && J.opts?.driftField,
    });
    if (l > 0) A.blocks = [];
    lods.push(A);
    xfer.push(A.v.buffer, A.i.buffer);
    if (A.drift) xfer.push(A.drift.h.buffer);
  }
  return { out: { kind: J.desc.kind, size: J.desc.size, lods }, xfer };
}

export async function runJobs(jobs, o = {}) {
  const res = new Array(jobs.length),
    done = new Uint8Array(jobs.length);
  const order = jobs.map((j, i) => i).sort((a, b) => (jobs[b].cost || 0) - (jobs[a].cost || 0));
  let next = 0;
  const nw =
    typeof Worker === 'undefined' || o.noWorkers
      ? 0
      : Math.max(0, Math.min(o.workers || 6, (navigator.hardwareConcurrency || 4) - 1, jobs.length));
  const run = () =>
    new Promise((fin) => {
      let w,
        cur = -1;
      const end = () => {
        w?.terminate();
        fin();
      };
      const feed = () => {
        if (next >= order.length) return end();
        cur = order[next++];
        w.postMessage(jobs[cur]);
      };
      try {
        w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => {
          if (e.data.error) {
            console.warn('[rock] worker: ' + e.data.error);
          } else {
            res[cur] = e.data.out;
            done[cur] = 1;
          }
          feed();
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          end();
        };
        feed();
      } catch {
        end();
      }
    });
  await Promise.all(Array.from({ length: nw }, run));
  for (const i of order) if (!done[i]) res[i] = (await runJob(jobs[i])).out;
  return res;
}
