export async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf;
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export function buffers(v) {
  const T = new Set(),
    seen = new Set();
  const walk = (x) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (x instanceof ArrayBuffer) {
      T.add(x);
      return;
    }
    if (ArrayBuffer.isView(x)) {
      if (x.buffer instanceof ArrayBuffer && x.buffer.byteLength) T.add(x.buffer);
      return;
    }
    if (x instanceof Map) {
      for (const e of x.values()) walk(e);
      return;
    }
    for (const k in x) walk(x[k]);
  };
  walk(v);
  return [...T];
}
export function batches(plan, n = 12) {
  const L = plan
    .map((p, i) => ({ id: p.id, cost: Math.max(0, +p.cost || 0), i }))
    .sort((a, b) => b.cost - a.cost || a.i - b.i);
  const out = Array.from({ length: Math.min(n, L.length) }, () => ({ ids: [], cost: 0 }));
  for (const p of L) {
    let b = out[0];
    for (const q of out) if (q.cost < b.cost) b = q;
    b.ids.push(p.id);
    b.cost += p.cost || 1e-9;
  }
  return out.sort((a, b) => b.cost - a.cost);
}
export const defaultWorkers = () => Math.max(2, Math.min(4, (globalThis.navigator?.hardwareConcurrency || 6) - 2));
export async function serial(G, Z, ms = {}, onOpen) {
  let t = performance.now();
  const lap = (k) => {
    const n = performance.now();
    ms[k] = Math.round(n - t);
    t = n;
  };
  const job = await G.open(Z);
  lap('open');
  if (onOpen) await onOpen(job);
  const B = batches(await G.plan(job));
  lap('plan');
  const parts = [];
  for (const b of B) parts.push(await G.fill(job, b.ids));
  lap('fill');
  const set = await G.close(job, parts);
  lap('close');
  ms.workers = 0;
  ms.batches = B.length;
  return set;
}
export function helper(url, raw) {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let wait = null,
    dead = null;
  const fail = (e) => {
    dead = e;
    if (wait) {
      const f = wait;
      wait = null;
      f[1](e);
    }
  };
  w.onmessage = ({ data }) => {
    const f = wait;
    wait = null;
    if (data.err) {
      dead = new Error(data.err);
      f?.[1](dead);
    } else f?.[0](data);
  };
  w.onerror = (e) => {
    e.preventDefault?.();
    fail(new Error(e.message || 'worker failed'));
  };
  w.onmessageerror = () => fail(new Error('worker message unreadable'));
  const ask = (m) =>
    new Promise((res, rej) => {
      if (dead) return rej(dead);
      wait = [res, rej];
      try {
        w.postMessage(m);
      } catch (e) {
        wait = null;
        rej(e);
      }
    });
  const ready = ask({ op: 'open', url, raw });
  ready.catch(() => {});
  return {
    ready,
    fill: (ids) => ask({ op: 'fill', ids }).then((d) => d.part),
    stop: () => {
      w.terminate();
      fail(new Error('stopped'));
    },
  };
}
export async function parallel(G, Z, spawn, n, ms = {}, onOpen, gate) {
  let t = performance.now();
  const lap = (k) => {
    const e = performance.now();
    ms[k] = Math.round(e - t);
    t = e;
  };
  const H = [],
    hire = () => {
      for (let i = 1; i < n; i++)
        try {
          H.push(spawn());
        } catch (e) {
          break;
        }
    };
  if (!gate) hire();
  try {
    const job = await G.open(Z);
    lap('open');
    const free = onOpen ? await onOpen(job) : false;
    const soft = gate && free && gate.soft;
    if (gate && !soft) {
      if (free) {
        await gate;
        lap('held');
      }
      hire();
    }
    const B = batches(await G.plan(job));
    lap('plan');
    const parts = new Array(B.length),
      queue = B.map((_, i) => i);
    let left = B.length,
      finish;
    const all = new Promise((r) => {
      finish = r;
      if (!left) r();
    });
    const done = (i, p) => {
      parts[i] = p;
      if (--left === 0) finish();
    };
    let local = false,
      localErr = null;
    const runLocal = async () => {
      if (local) return;
      local = true;
      try {
        while (queue.length) {
          const i = queue.shift();
          done(i, await G.fill(job, B[i].ids));
          await new Promise((r) => setTimeout(r, 0));
        }
      } catch (e) {
        localErr = e;
        finish();
      }
      local = false;
    };
    let alive = 0;
    const runHelper = async (h) => {
      alive++;
      try {
        await h.ready;
        while (queue.length && !localErr) {
          const i = queue.shift();
          try {
            const p = await h.fill(B[i].ids);
            ms.helped = (ms.helped || 0) + 1;
            done(i, p);
          } catch (e) {
            queue.unshift(i);
            ms.failed = (ms.failed || 0) + 1;
            runLocal();
            break;
          }
        }
      } catch (e) {
        ms.failed = (ms.failed || 0) + 1;
      }
      alive--;
      h.stop();
      if (queue.length && !localErr) runLocal();
    };
    if (soft)
      gate.then(() => {
        ms.held = Math.round(performance.now() - t);
        if (queue.length > 1 && !localErr) {
          hire();
          for (const h of H) runHelper(h);
        }
      });
    else for (const h of H) runHelper(h);
    runLocal();
    await all;
    if (localErr) throw localErr;
    lap('fill');
    for (const h of H) h.stop();
    const set = await G.close(job, parts);
    lap('close');
    ms.workers = H.length + 1;
    ms.batches = B.length;
    return set;
  } finally {
    for (const h of H) h.stop();
  }
}
