import { vkc, vkcPieces } from './vkc.js';
import { unpackSource } from './source.js';

const here = async (buf) => unpackSource(await vkc(buf));
let pool = null;

function open() {
  const DecodeWorker =
    (globalThis.__vkLoad && globalThis.__vkLoad.jobs && globalThis.__vkLoad.jobs.real) || globalThis.Worker;
  if (typeof DecodeWorker !== 'function') return null;
  const N = Math.max(1, Math.min(4, ((globalThis.navigator && navigator.hardwareConcurrency) || 4) - 1));
  const P = { lanes: [], Q: [], id: 0, users: 0, dead: false };
  P.close = () => {
    P.dead = true;
    if (pool === P) pool = null;
    for (const l of P.lanes) {
      l.w.terminate();
      if (l.j) {
        clearTimeout(l.j.t);
        l.j.no(new Error('closed'));
      }
      l.j = null;
    }
    for (const j of P.Q.splice(0)) j.no(new Error('closed'));
  };
  const pump = () => {
    while (P.Q.length && !P.dead) {
      let l = P.lanes.find((l) => !l.j);
      if (!l) {
        if (P.lanes.length >= N) return;
        try {
          l = { w: new DecodeWorker(new URL('./decode-worker.js', import.meta.url), { type: 'module' }), j: null };
        } catch {
          return P.close();
        }
        P.lanes.push(l);
        l.w.onmessage = ({ data }) => {
          const j = l.j;
          l.j = null;
          clearTimeout(j.t);
          if (data.err !== undefined) j.no(new Error(data.err));
          else j.ok(data.r);
          pump();
        };
        l.w.onerror = (e) => {
          if (e && e.preventDefault) e.preventDefault();
          P.close();
        };
        l.w.onmessageerror = () => P.close();
      }
      const j = (l.j = P.Q.shift());
      j.t = setTimeout(P.close, 30000);
      try {
        l.w.postMessage({ id: ++P.id, job: j.job }, j.move);
      } catch {
        clearTimeout(j.t);
        return P.close();
      }
    }
  };
  P.run = (job, move = []) =>
    new Promise((ok, no) => {
      if (P.dead) return no(new Error('closed'));
      P.Q.push({ job, move, ok, no });
      pump();
    });
  return P;
}

async function away(P, buf) {
  const parts = vkcPieces(buf, 4e6).sort((a, b) => b.size - a.size);
  const done = await Promise.all(
    parts.map(async (p) => {
      const job = p.job();
      return { i: p.i, dst: p.dst, out: await P.run(job, [job.b.buffer]) };
    }),
  );
  return P.run(
    { buf, done },
    done.map((d) => d.out.buffer),
  );
}

export async function decodeSource(buf) {
  const P = pool || (pool = open());
  if (P) P.users++;
  try {
    buf = await buf;
    if (P && buf instanceof ArrayBuffer) {
      try {
        return await away(P, buf);
      } catch {}
    }
    return await here(buf);
  } finally {
    if (P && --P.users === 0)
      setTimeout(() => {
        if (!P.users && !P.dead) P.close();
      }, 1000);
  }
}
