import { decodeChunk, joinChunks } from './knots.js';
import { readModel, decodeTracks } from './tracks.js';
import { decodeVol } from './vol.js';

export const isCoded = (b) => b.length > 8 && b[0] === 70 && b[1] === 65 && b[2] === 76 && b[3] === 49;
const stats = (globalThis.__fastAssets ||= { ms: 0, wall: 0, workers: 0, inline: 0 });

const queue = [],
  pool = [];
let seq = 0,
  t0 = 0,
  broken = false,
  scheduled = false;
const limit = () => Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
const inline = (j) =>
  j.kind === 'k'
    ? decodeChunk(j.b, j.T, j.c)
    : j.kind === 't'
      ? decodeTracks(j.b, readModel(j.m), j.T.rc, j.c)
      : decodeVol(j.b, j.nb, j.nk, j.H);
function runInline(j) {
  const t = performance.now();
  try {
    const r = inline(j);
    stats.inline++;
    stats.ms += performance.now() - t;
    j.done(r);
  } catch (e) {
    j.fail(e);
  }
}
function pump() {
  if (!broken)
    while (queue.length > pool.filter((w) => !w.job).length && pool.length < limit()) {
      let w;
      try {
        w = new Worker(new URL('./liquid-worker.js', import.meta.url), { type: 'module' });
      } catch {
        broken = true;
        break;
      }
      const s = { w, job: null };
      const fail = (e) => {
        e?.preventDefault?.();
        broken = true;
        w.terminate();
        pool.splice(pool.indexOf(s), 1);
        if (s.job) {
          const j = s.job;
          s.job = null;
          queue.unshift(j);
        }
        pump();
      };
      w.onerror = fail;
      w.onmessageerror = fail;
      w.onmessage = ({ data }) => {
        const j = s.job;
        s.job = null;
        if (j) {
          if (data.r) {
            stats.ms += data.ms;
            j.done(data.r);
          } else runInline(j);
        }
        pump();
      };
      pool.push(s);
      stats.workers++;
    }
  for (const s of pool)
    if (!s.job && queue.length) {
      const j = queue.shift(),
        b = j.b.slice();
      s.job = j;
      try {
        s.w.postMessage({ id: ++seq, kind: j.kind, b, m: j.m, T: j.T, c: j.c, nb: j.nb, nk: j.nk, H: j.H }, [b.buffer]);
      } catch {
        s.job = null;
        runInline(j);
      }
    }
  if (broken) {
    while (queue.length) runInline(queue.shift());
  }
  if (!queue.length)
    for (let i = pool.length - 1; i >= 0; i--)
      if (!pool[i].job) {
        pool[i].w.terminate();
        pool.splice(i, 1);
      }
  if (!pool.length && !queue.length && t0) {
    stats.wall += performance.now() - t0;
    t0 = 0;
  }
}
function run(j) {
  return new Promise((done, fail) => {
    if (typeof Worker !== 'function') broken = true;
    if (!t0) t0 = performance.now();
    const job = { ...j, done, fail };
    if (j.kind !== 'v') queue.unshift(job);
    else queue.push(job);
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        pump();
      });
    }
  });
}

export async function unpackLiquid(b) {
  const n = new DataView(b.buffer, b.byteOffset, 8).getUint32(4, true);
  const H = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))),
    body = b.subarray(8 + n);
  if (H.kind === 'v') return run({ kind: 'v', b: body, nb: H.nb, nk: H.nk, H: H.H });
  if (H.kind === 't') {
    const m = new Uint8Array(
      await new Response(
        new Blob([body.subarray(0, H.model)]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
      ).arrayBuffer(),
    );
    const T = { rc: H.rc, count: H.count, knots: H.knots };
    return joinChunks(
      await Promise.all(H.rc.map(([o, l], c) => run({ kind: 't', b: body.subarray(o, o + l), m, T, c }))),
      T,
    );
  }
  const T = { rc: H.rc, gq: H.gq, count: H.count, knots: H.knots };
  return joinChunks(
    await Promise.all(H.rc.map(([o, l], c) => run({ kind: 'k', b: body.subarray(o, o + l), T, c }))),
    T,
  );
}
