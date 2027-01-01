let shared = null;

export function getPool(n) {
  if (!shared) shared = new Pool(n || Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)));
  return shared;
}
export function disposePool() {
  if (shared) {
    shared.dispose();
    shared = null;
  }
}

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
          w.onerror = (e) => {
            console.error('surge worker error', e.message || e);
          };
          this.workers.push(w);
          this.idle.push(w);
        }
      } catch (e) {
        console.warn('surge: workers unavailable, using main thread', e);
        this.ok = false;
      }
    }
  }
  run(url, payload, transfer = [], after, later = false) {
    if (!this.ok) return import(url).then((m) => m.run(payload)).then((r) => (r && r.__transfer ? r.result : r));
    return new Promise((resolve, reject) => {
      (later ? this.later : this.queue).push({ id: ++this.seq, url, payload, transfer, after, resolve, reject });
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
  _pump() {
    while (this.idle.length && (this.queue.length || this.later.length)) {
      const w = this.idle.pop();
      const job = this.queue.length ? this.queue.shift() : this.later.shift();
      this.pending.set(job.id, job);
      w.postMessage({ id: job.id, url: job.url, payload: job.payload, after: job.after }, job.transfer);
    }
  }
  _done(w, msg) {
    const job = this.pending.get(msg.id);
    this.pending.delete(msg.id);
    this.idle.push(w);
    if (msg.error) job.reject(new Error(msg.error));
    else job.resolve(msg.result);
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
