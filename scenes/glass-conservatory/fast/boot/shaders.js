import { hashCode } from './pipes.js';

const STAGES = ['vertex', 'fragment', 'compute'];
const KINDS = ['createRenderPipeline', 'createComputePipeline'];
const TRANSIENT = /XPC|interrupted|MTLCompilerService|compiler encountered|timed out/i;
const noop = () => {};
const crashed = (e) =>
  e?.reason === 'internal' || (e?.reason !== 'validation' && TRANSIENT.test(String(e?.message || e)));

export class Handle {
  constructor(S, code, label, hash) {
    this.S = S;
    this.code = code;
    this.label = label || '';
    this.hash = hash;
  }
  getCompilationInfo() {
    return Promise.resolve({ messages: [] });
  }
}

export class Shaders {
  constructor(device, o, rec) {
    this.d = device;
    this.rec = rec;
    this.make = o.createShaderModule;
    this.hashes = new Map();
    this.real = new Map();
    this.src = new Map();
    this.orig = new Map();
    this.back = new Map();
    this.stats = { trimmed: 0, other: 0, retried: 0, rescued: 0 };
    this.misses = [];
    this.alone = Promise.resolve();
    this.dead = new Map();
    this.mid = new WeakMap();
    this.n = 0;
    for (const k of KINDS) {
      const sync = o[k],
        async = o[k + 'Async'];
      o[k] = (desc) => sync(this.resolve(desc));
      o[k + 'Async'] = (desc) => {
        const r = this.resolve(desc),
          st = r.fragment || r.compute || r.vertex,
          key = this.ids(st.module) + (st.entryPoint || '');
        if (this.dead.has(key)) return Promise.reject(this.dead.get(key));
        const rescue = (e) => {
          const back = r !== desc && this.untrim(desc);
          if (back) {
            this.stats.rescued++;
            return async(back).catch(() => {
              throw e;
            });
          }
          throw e;
        };
        return async(r).catch((e) => {
          if (!crashed(e)) return rescue(e);
          this.stats.retried++;
          this.onCrash?.();
          const again = this.alone.then(() => {
            if (this.dead.has(key)) throw this.dead.get(key);
            return new Promise((ok) => setTimeout(ok, 300))
              .then(() => async(r))
              .catch((e2) => {
                if (crashed(e2)) {
                  try {
                    e2.fastCrashed = true;
                  } catch (x) {
                    /* frozen */
                  }
                  this.dead.set(key, e2);
                }
                throw e2;
              });
          });
          this.alone = again.catch(noop);
          return again.catch((e2) => {
            if (e2?.fastCrashed) throw e2;
            return rescue(e2);
          });
        });
      };
    }
  }
  ids(m) {
    let i = this.mid.get(m);
    if (!i) this.mid.set(m, (i = ++this.n));
    return i;
  }
  hash(code) {
    let h = this.hashes.get(code);
    if (!h) this.hashes.set(code, (h = hashCode(code)));
    return h;
  }
  handle(desc) {
    const code = desc?.code;
    if (typeof code !== 'string') return null;
    const h = this.hash(code);
    if (!this.rec.raws.has(h)) return null;
    if (!this.orig.has(h)) this.orig.set(h, code);
    return new Handle(this, code, desc.label, h);
  }
  recorded(hash, label) {
    return new Handle(this, null, label, hash);
  }
  raw(h) {
    let m = this.back.get(h.hash);
    if (!m) {
      const code = h.code ?? this.orig.get(h.hash);
      if (code == null) return null;
      this.d.pushErrorScope('validation');
      m = this.make({ code, label: h.label });
      this.d.popErrorScope().catch(noop);
      this.back.set(h.hash, m);
      this.src.set(m, code);
    }
    return m;
  }
  stored(i, label) {
    let m = this.real.get(i);
    if (!m) {
      const code = this.rec.code(i);
      this.d.pushErrorScope('validation');
      m = this.make({ code, label });
      this.d.popErrorScope().catch(noop);
      this.real.set(i, m);
      this.src.set(m, code);
    }
    return m;
  }
  untrim(desc) {
    const out = { ...desc };
    for (const s of STAGES) {
      const h = desc[s]?.module;
      if (h instanceof Handle) {
        const m = this.raw(h);
        if (!m) return null;
        out[s] = { ...desc[s], module: m };
      }
    }
    return out;
  }
  resolve(desc) {
    if (!desc) return desc;
    let out = desc;
    for (const s of STAGES) {
      const st = desc[s],
        h = st?.module;
      if (!(h instanceof Handle)) continue;
      if (out === desc) out = { ...desc };
      let eps = '';
      for (const q of STAGES) {
        const t = desc[q];
        if (t && t.module instanceof Handle && t.module.hash === h.hash) eps += (eps ? ',' : '') + (t.entryPoint || '');
      }
      const i = this.rec.known.get(h.hash + '|' + eps);
      let m;
      if (i !== undefined) {
        m = this.stored(i, h.label);
        this.stats.trimmed++;
      } else {
        m = this.raw(h);
        this.stats.other++;
        if (this.misses.length < 30) this.misses.push(String(desc.label || h.label).slice(0, 30) + '/' + eps);
      }
      out[s] = { ...st, module: m };
    }
    return out;
  }
  release() {
    this.hashes.clear();
  }
}
