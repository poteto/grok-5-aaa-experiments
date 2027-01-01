import { SPARE, ALONG, SUPERSEDED, PASSES, spareOn } from './spare.js';

export const labelOf = (desc) =>
  String(desc.label || (desc.fragment || desc.compute || desc.vertex)?.module?.label || '');
export const explicit = (desc) => !!desc?.layout && desc.layout !== 'auto';

class Idle {
  constructor(B, kind, desc) {
    this.B = B;
    this.kind = kind;
    this.desc = desc;
    this.label = labelOf(desc);
    this.pipe = null;
  }
  now() {
    if (!this.pipe) {
      this.pipe = this.B.o[this.kind](this.desc);
      this.desc = null;
      this.B.stats.spdWoken = (this.B.stats.spdWoken || 0) + 1;
      (this.B.stats.woke ||= []).push(this.label);
    }
    return this.pipe;
  }
  wake(job) {
    if (this.pipe || this.woken || !this.B.on) return;
    this.woken = true;
    job(this.kind, this.desc, true).promise.then(
      (p) => {
        this.pipe ||= p;
        this.desc = null;
      },
      () => {},
    );
  }
  getBindGroupLayout(i) {
    return this.now().getBindGroupLayout(i);
  }
}

let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  for (const C of [GPURenderPassEncoder, GPUComputePassEncoder, GPURenderBundleEncoder]) {
    const P = C.prototype,
      sp = P.setPipeline;
    P.setPipeline = function (p) {
      return sp.call(this, p instanceof Idle ? p.now() : p);
    };
  }
}

export function turns(done) {
  let cur = null;
  return (label, item) => {
    if (!cur) {
      const c = (cur = { labels: new Set(), items: [] });
      queueMicrotask(() => {
        cur = null;
        done(c.labels, c.items);
      });
    }
    if (label) cur.labels.add(label);
    if (item) cur.items.push(item);
  };
}

const off = () => {
  try {
    const q = new URLSearchParams(location.search);
    return q.get('t.spd_idle') === '0' || q.has('t.only') || q.has('t.draft');
  } catch (e) {
    return false;
  }
};

const plain = () => {
  try {
    for (const [k] of new URLSearchParams(location.search)) if (k.startsWith('t.')) return false;
    return true;
  } catch (e) {
    return false;
  }
};

export function holdIdle(B, list) {
  if (!list || !Object.keys(list).length || globalThis.__spdRecord || off()) return;
  hook();
  const d = B.d,
    made = new Map(),
    job = B._job.bind(B);
  const own = (o, l) => Object.prototype.hasOwnProperty.call(o, l);
  const spare = spareOn(),
    asked = new Set(),
    waiting = [];
  list = Object.fromEntries(Object.entries(list).filter(([l]) => spare || !own(SPARE, l)));
  if (spare) for (const l in ALONG) if (own(list, ALONG[l]) && !own(list, l)) list[l] = [];
  const passes = new Set();
  if (spare && plain())
    for (const l of PASSES)
      if (!own(list, l)) {
        list[l] = [];
        passes.add(l);
      }
  const held = (kind, l) => own(list, l) && !(kind === 'createComputePipeline' && passes.has(l));
  const turn = turns((labels, items) => {
    for (const p of items) if (!list[p.label].every((l) => labels.has(l))) p.wake(job);
  });
  B.spdAsked = (l) => {
    asked.add(l);
    turn(l);
  };
  if (spare) {
    const finish = B.finish.bind(B);
    B.finish = () => {
      for (const p of waiting.splice(0)) if (!asked.has(SPARE[p.label])) p.wake(job);
      return finish();
    };
  }
  const idle = (kind, desc) => {
    const l = labelOf(desc);
    if (!B.on) {
      if (
        !spare ||
        !own(SUPERSEDED, l) ||
        !own(list, l) ||
        !explicit(desc) ||
        ![...B.jobs.values()].some((j) => j.kept && j.label === SUPERSEDED[l])
      )
        return null;
      const k = B.key(kind, desc);
      if (B.jobs.has(k)) return null;
      let p = made.get(k);
      if (!p) {
        made.set(k, (p = new Idle(B, kind, desc)));
        B.stats.spdIdle = (B.stats.spdIdle || 0) + 1;
      }
      return p;
    }
    if (!held(kind, l) || !explicit(desc)) {
      asked.add(l);
      turn(l);
      return null;
    }
    const k = B.key(kind, desc);
    if (B.jobs.has(k)) {
      asked.add(l);
      turn(l);
      return null;
    }
    let p = made.get(k);
    if (!p) {
      made.set(k, (p = new Idle(B, kind, desc)));
      B.stats.spdIdle = (B.stats.spdIdle || 0) + 1;
      if (own(SPARE, l)) waiting.push(p);
    }
    turn(l, p);
    return p;
  };
  for (const kind of ['createRenderPipeline', 'createComputePipeline']) {
    const sync = d[kind],
      async = d[kind + 'Async'];
    d[kind] = (desc) => idle(kind, desc) || sync(desc);
    d[kind + 'Async'] = (desc) => {
      const p = idle(kind, desc);
      return p ? Promise.resolve(p) : async(desc);
    };
  }
  const pre = B.preheat.bind(B),
    none = { promise: Promise.resolve(null), done: Promise.resolve() };
  B.preheat = (kind, desc) => (!B.fastEarly && explicit(desc) && held(kind, labelOf(desc)) ? none : pre(kind, desc));
}
