import { Shaders } from './shaders.js';
import { paceWarmer } from '../../engine/up/load/pace.js';

const STAGES = ['vertex', 'fragment', 'compute'];
const noop = () => {};
const WIDTH = 8;

class Idle {
  constructor(B, kind, desc) {
    this.B = B;
    this.kind = kind;
    this.desc = desc;
    this.label = desc.label || '';
    this.pipe = null;
  }
  now() {
    if (!this.pipe) {
      this.pipe = this.B.o[this.kind](this.desc);
      this.desc = null;
      this.B.stats.woken = (this.B.stats.woken || 0) + 1;
      (this.B.stats.woke ||= []).push(this.label);
    }
    return this.pipe;
  }
  getBindGroupLayout(i) {
    return this.now().getBindGroupLayout(i);
  }
}
let hooked = false;
const bound = new WeakSet();
function hook() {
  if (hooked) return;
  hooked = true;
  for (const C of [GPURenderPassEncoder, GPUComputePassEncoder, GPURenderBundleEncoder]) {
    const P = C.prototype,
      sp = P.setPipeline;
    P.setPipeline = function (p) {
      const r = p instanceof Idle ? p.now() : p;
      const o = r?.job?.pipe || r?.pipe || r;
      if (o) bound.add(o);
      return sp.call(this, r);
    };
  }
}

async function bindRest(B, list) {
  const d = B.d,
    T = new Map();
  const target = (format, S, i) => {
    const k = format + S + ':' + i;
    let v = T.get(k);
    if (!v) {
      const t = d.createTexture({ size: [1, 1], format, sampleCount: S, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      T.set(k, (v = { t, v: t.createView() }));
    }
    return v.v;
  };
  let n = 0;
  d.pushErrorScope('validation');
  try {
    const e = d.createCommandEncoder();
    for (const { pipe, c } of list) {
      if (!pipe || bound.has(pipe)) continue;
      const ts = Array.from(c.fragment?.targets || []);
      if (ts.some((t) => !t) || /stencil/.test(c.depthStencil?.format || '')) continue;
      const S = c.multisample?.count || 1;
      const pass = {
        colorAttachments: ts.map((t, i) => ({ view: target(t.format, S, i), loadOp: 'clear', storeOp: 'discard' })),
      };
      if (c.depthStencil)
        pass.depthStencilAttachment = {
          view: target(c.depthStencil.format, S, 'd'),
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
          depthClearValue: 0,
        };
      if (!ts.length && !c.depthStencil) continue;
      const p = e.beginRenderPass(pass);
      p.setPipeline(pipe);
      p.end();
      n++;
    }
    d.queue.submit([e.finish()]);
  } catch (e) {}
  d.popErrorScope().catch(noop);
  await d.queue.onSubmittedWorkDone().catch(noop);
  for (const { t } of T.values()) t.destroy();
  return n;
}

export function fits(rec, features) {
  return !!rec?.pipes && rec.features.every((f) => features.has(f)) && rec.features.length === features.size;
}

export function startEarly(B, rec, tune = {}) {
  const d = B.d,
    S = (B.shaders = new Shaders(d, B.o, rec));
  B.stats.shaders = S.stats;
  let width = +tune.fastw || WIDTH;
  const queue = [];
  let busy = 0;
  const pump = () => {
    let sent = false;
    while (busy < width && queue.length) {
      const j = queue.shift();
      if (j.go) {
        j.go();
        sent = true;
      }
    }
    if (sent) B.kick();
  };
  B.schedule = (j, start) =>
    new Promise((res, rej) => {
      j.go = () => {
        j.go = null;
        busy++;
        start()
          .then(res, rej)
          .finally(() => {
            busy--;
            pump();
          });
      };
      j.cancel = () => rej(new Error('dropped'));
      queue.push(j);
    });
  B.hurry = (j) => {
    if (j.go) {
      j.go();
      B.kick();
    }
  };
  B.onAsync = (j) => {
    if (j.go && j.blocks) B.hurry(j);
  };
  B.hurryAll = () => {
    if (!B.crashed) width = Math.max(width, Math.min(12, width + 4));
    pump();
  };
  S.onCrash = () => {
    B.crashed = true;
    width = 2;
  };
  B.dropQueued = () => {
    for (const j of queue.splice(0))
      if (j.go) {
        if (j.used) j.go();
        else {
          j.go = null;
          j.dropped = true;
          j.cancel?.();
        }
      }
  };
  const M = new Map(),
    G = [],
    L = [];
  const mod = (i, label) => {
    const k = i + '|' + label;
    let m = M.get(k);
    if (!m) {
      M.set(k, (m = S.recorded(rec.raw[i], label)));
      B.ids.set(m, 'S' + rec.raw[i]);
    }
    return m;
  };
  const bgl = (g) => (g == null ? null : (G[g] ||= d.createBindGroupLayout(rec.bgl[g])));
  const build = (p) => {
    const x = { ...p.d };
    if (p.l) x.label = p.l;
    for (const s of STAGES) if (x[s]) x[s] = { ...x[s], module: mod(x[s].module, p.l || '') };
    if (x.layout?.pl != null) {
      const i = x.layout.pl;
      x.layout = L[i] ||= d.createPipelineLayout({ bindGroupLayouts: rec.pl[i].map(bgl) });
    }
    return x;
  };
  const kind = (p) => (p.c ? 'createComputePipeline' : 'createRenderPipeline');
  paceWarmer(B, +tune.fasts || 4);
  d.pushErrorScope('validation');
  B.fastEarly = true;
  hook();
  const rest = [];
  try {
    for (const p of rec.pipes) {
      try {
        const j = B.preheat(kind(p), build(p));
        j.early = true;
        j.blocks = !!p.b;
        const r = { pipe: null, c: p.d };
        if (!p.c) rest.push(r);
        j.promise.then((x) => {
          r.pipe = x;
        }, noop);
      } catch (e) {}
    }
    if (rec.idle?.length) {
      const idle = new Set(rec.idle.map((p) => B.key(kind(p), build(p)))),
        made = new Map();
      B.idleFor = (k, key, desc) => {
        if (!idle.has(key) || B.jobs.has(key)) return null;
        let p = made.get(key);
        if (!p) {
          made.set(key, (p = new Idle(B, k, desc)));
          B.stats.idle = (B.stats.idle || 0) + 1;
        }
        return p;
      };
    }
  } finally {
    B.fastEarly = false;
    d.popErrorScope().catch(noop);
  }
  pump();
  B.bindRest = async () => {
    const n = await bindRest(B, rest);
    rest.length = 0;
    B.stats.boundRest = n;
  };
  B.direct = (k, desc) => {
    const base = k.replace('Async', '');
    if (B.idleFor) {
      const p = B.idleFor(base, B.key(base, desc), desc);
      if (p) return Promise.resolve(p);
    }
    if (B.on) return B._job(base, desc, true).promise;
    const j = B.jobs.get(B.key(base, desc));
    if (j?.kept) {
      j.kept = false;
      B.stats.unused--;
      B.stats.hits++;
    }
    return j?.pipe ? Promise.resolve(j.pipe) : B.o[k](desc);
  };
  return S;
}
