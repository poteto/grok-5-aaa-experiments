import { runJob } from './jobs.js';
import { takeAhead, dropAhead } from './ahead.js';
export function openPool(ctx) {
  const on = typeof Worker !== 'undefined' && !ctx.baking && ctx.device;
  const count = on ? Math.max(0, Math.min(5, (navigator.hardwareConcurrency || 2) - 1)) : 0;
  if (!count) return null;
  const W = [],
    Q = [],
    jobs = [];
  const wake = (b) => {
    const f = b.wake;
    b.wake = null;
    f?.();
  };
  const finish = (p, r) => {
    if (p.done) return;
    p.done = true;
    p.r = r;
    if (--p.batch.left === 0) wake(p.batch);
  };
  const take = () => {
    while (Q.length) {
      const p = Q.shift();
      if (!p.done) {
        p.out = true;
        return p;
      }
    }
    return null;
  };
  const kill = (w) => {
    if (w.dead) return;
    w.dead = true;
    w.w.terminate();
    for (const p of w.cur)
      if (!p.done) {
        p.out = false;
        Q.unshift(p);
      }
    for (const p of w.cur) wake(p.batch);
    w.cur = [];
  };
  const feed = (w) => {
    if (w.dead || !w.up || w.cur.length) return;
    const n = Math.max(1, Math.min(6, Math.floor(Q.length / (2 * count))));
    for (let i = 0; i < n; i++) {
      const p = take();
      if (!p) break;
      w.cur.push(p);
    }
    if (!w.cur.length) return;
    try {
      w.w.postMessage({ ids: w.cur.map((p) => p.id), jobs: w.cur.map((p) => p.job) });
    } catch {
      kill(w);
    }
  };
  for (let i = 0; i < count; i++) {
    try {
      const w = {
        w: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
        up: false,
        dead: false,
        cur: [],
      };
      w.w.onmessage = ({ data }) => {
        if (w.dead) return;
        if (data.err) return kill(w);
        if (data.up) w.up = true;
        else {
          data.ids.forEach((id, k) => finish(jobs[id], data.rs[k]));
          w.cur = [];
        }
        feed(w);
      };
      w.w.onerror = w.w.onmessageerror = (e) => {
        e?.preventDefault?.();
        kill(w);
      };
      W.push(w);
    } catch {
      break;
    }
  }
  const tick = () =>
    new Promise((r) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => {
        c.port1.close();
        r();
      };
      c.port2.postMessage(0);
    });
  return {
    start(list, front = false) {
      const batch = { left: list.length, wake: null };
      const ps = list.map((job) => {
        const p = { id: jobs.length, job, batch, done: false, out: false };
        jobs.push(p);
        const e = takeAhead(job);
        if (e) {
          if (e.done) finish(p, e.r);
          else {
            p.out = true;
            e.ok = (r) => finish(p, r);
            e.fail = () => {
              p.out = false;
              Q.unshift(p);
              W.forEach(feed);
              wake(batch);
            };
          }
        }
        return p;
      });
      const todo = ps.filter((p) => !p.done && !p.out);
      if (front) Q.unshift(...todo);
      else Q.push(...todo);
      W.forEach(feed);
      return async () => {
        let t = performance.now(),
          at = ps.length - 1;
        while (batch.left > 0) {
          while (at >= 0 && (ps[at].done || ps[at].out)) at--;
          if (at >= 0) {
            const p = ps[at--];
            finish(p, runJob(p.job));
            if (performance.now() - t > 8) {
              await tick();
              t = performance.now();
            }
            continue;
          }
          const back = ps.find((x) => !x.done && !x.out);
          if (back) {
            finish(back, runJob(back.job));
            continue;
          }
          await new Promise((r) => {
            batch.wake = r;
          });
        }
        return ps.map((p) => p.r);
      };
    },
    close() {
      dropAhead();
      for (const w of W) {
        w.dead = true;
        w.w.terminate();
      }
      W.length = Q.length = jobs.length = 0;
    },
  };
}
