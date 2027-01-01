let shared = null;

function poolSize(cores) {
  return Math.max(1, Math.min(6, cores - 1, Math.max(3, cores >> 1)));
}
export function getPool(n) {
  if (!shared) shared = new Pool(n || poolSize(navigator.hardwareConcurrency || 4));
  return shared;
}
export function disposePool(only) {
  if (shared && (!only || only === shared)) {
    shared.dispose();
    shared = null;
  }
}

const AHEAD = 2500;

class Pool {
  constructor(n) {
    this.n = n;
    this.workers = [];
    this.idle = [];
    this.queue = [];
    this.later = [];
    this.seq = 0;
    this.pending = new Map();
    this.ok = typeof Worker !== 'undefined';
    if (this.ok) {
      try {
        for (let i = 0; i < n; i++) {
          const w = new Worker(new URL('./pool.worker.js', import.meta.url), { type: 'module' });
          w.onmessage = (e) => this._done(w, e.data);
          w.load = 0;
          w.held = 0;
          w.kinds = new Set();
          w.onerror = (e) => {
            console.error('reef worker error', e.message || e);
          };
          this.workers.push(w);
          this.idle.push(w);
        }
      } catch (e) {
        console.warn('reef: workers unavailable, using main thread', e);
        this.ok = false;
      }
    }
  }
  run(url, payload, transfer = [], after, later = false, env, back = false, kind) {
    if (!this.ok)
      return import(url)
        .then((m) => m.run(env ? { ...payload, env } : payload))
        .then((r) => (r && r.__transfer ? r.result : r));
    return new Promise((resolve, reject) => {
      const job = { id: ++this.seq, url, payload, transfer, after, resolve, reject, env, back };
      if (later === 'first') {
        let k = 0;
        while (k < this.queue.length && this.queue[k].first) k++;
        job.first = true;
        this.queue.splice(k, 0, job);
      } else if (typeof later === 'number') {
        job.cost = Math.max(1, later || 0);
        job.kind = kind;
        this.later.push(job);
        if (!this.soon) {
          this.soon = true;
          queueMicrotask(() => {
            this.soon = false;
            this._pump();
          });
        }
        return;
      } else (later ? this.later : this.queue).push(job);
      this._pump();
    });
  }
  prime(urls) {
    const list = urls.filter(Boolean);
    for (const w of this.workers) w.postMessage({ prime: list });
  }
  map(url, payloads, after, later) {
    return Promise.all(payloads.map((p) => this.run(url, p, [], after, later)));
  }
  _send(w, job) {
    this.pending.set(job.id, job);
    if (job.env && w.env !== job.env) {
      w.env = job.env;
      job.payload = { ...job.payload, env: job.env };
    }
    w.postMessage(
      {
        id: job.id,
        url: job.url,
        payload: job.payload,
        after: job.after,
        back: job.back ? job.transfer.slice() : null,
        ahead: !!job.cost,
      },
      job.transfer,
    );
  }
  _pump() {
    while (this.idle.length && (this.queue.length || (this.later.length && !this.later[0].cost))) {
      const w = this.idle.pop();
      this._send(w, this.queue.length ? this.queue.shift() : this.later.shift());
    }
    if (this.queue.length || !this.later.length || !this.workers.length) return;
    let all = 0;
    for (const j of this.later) all += j.cost || 0;
    for (const w of this.workers) all += w.load;
    const most = Math.min(AHEAD, all / this.workers.length / 2);
    while (this.later.length && this.later[0].cost) {
      let w = this.workers[0];
      for (const o of this.workers) if (o.load < w.load) w = o;
      if (w.held && w.load >= most) break;
      const job = this.later.splice(this._pick(w), 1)[0];
      if (job.kind) w.kinds.add(job.kind);
      w.load += job.cost;
      w.held++;
      this._send(w, job);
    }
  }
  _pick(w) {
    const L = this.later;
    if (!L[0].kind || L.length < 8) return 0;
    for (let i = 0; i < L.length && i < 40; i++) {
      const k = L[i].kind;
      if (!L[i].cost) break;
      if (w.kinds.has(k) || !this.workers.some((o) => o.kinds.has(k))) return i;
    }
    return 0;
  }
  _done(w, msg) {
    const job = this.pending.get(msg.id);
    this.pending.delete(msg.id);
    if (job.cost) {
      w.load -= job.cost;
      if (!--w.held) w.load = 0;
    } else this.idle.push(w);
    if (msg.error) {
      const e = new Error(msg.error);
      e.back = msg.back;
      job.reject(e);
    } else job.resolve(msg.result);
    this._pump();
  }
  dispose() {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.idle = [];
  }
}

export function transfer(result, list) {
  return { __transfer: true, result, transfer: list };
}
