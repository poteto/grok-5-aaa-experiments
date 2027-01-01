export const BUDGET = { scale: 0.8, minPixels: 1280 * 720, shadowRefresh: 60, beamSamples: 8, caps: {}, mipBias: true };

const saved = new WeakMap();

export class Budget {
  constructor(engine, options) {
    this.engine = engine;
    this.cfg = { ...BUDGET, ...(options.budget || {}) };
    this._on = options.upscale !== false;
    this.fixed = options.renderScale !== undefined;
    this.cache = { mat: null, age: 0, n: -1 };
  }
  get enabled() {
    return this._on;
  }
  set enabled(v) {
    v = !!v;
    if (v === this._on) return;
    this._on = v;
    this.cache.mat = null;
    const e = this.engine;
    if (e.outW) {
      const { outW, outH } = e;
      this.toggling = true;
      e.outW = 0;
      e.resize(outW, outH, 1);
      this.toggling = false;
    }
  }
  scaleFor(W, H, requested) {
    if (this.fixed) return requested;
    if (!this._on) return 1;
    return W * H >= this.cfg.minPixels ? this.cfg.scale : 1;
  }
  tune(m) {
    const e = this.engine,
      up = !!e.post?.up?.on,
      c = this.cfg,
      id = m.constructor.id;
    const trim = (o, k, f) => {
      if (!o || typeof o[k] !== 'number') return;
      let s = saved.get(o);
      if (!s) saved.set(o, (s = {}));
      if (up) {
        s[k] ??= o[k];
        o[k] = f(s[k]);
      } else if (k in s) {
        o[k] = s[k];
        delete s[k];
      }
    };
    const caps = m.speed || m.ownBudget ? null : c.caps?.[id];
    for (const k in caps || {})
      for (const o of new Set([m.look || m.params, m.lookOn, m.lookOff])) trim(o, k, (v) => Math.min(v, caps[k]));
    if (id === 'volume' && c.beamSamples)
      for (const o of new Set([m.look, m.lookOn, m.lookOff])) trim(o, 'beamSamples', (v) => Math.min(v, c.beamSamples));
    if (c.mipBias && e.height) trim(m.cfg, 'mipK', (v) => v * (e.height / e.outH));
  }
  reuseKeyShadow(fr, casters) {
    const c = this.cache,
      m = fr.frame.views.keyShadowMat;
    if (!this._on || !this.cfg.shadowRefresh || casters.some((k) => k.dynamicShadow)) return false;
    const ver = casters
      .map((k) => `${k.shadowVersion ?? 0}${k.enabled === false ? 'x' : ''}${k.ready === false ? 'w' : ''}`)
      .join();
    let same = c.mat && fr.historyValid && c.n === casters.length && c.ver === ver && c.age < this.cfg.shadowRefresh;
    if (same)
      for (let i = 0; i < 16; i++)
        if (c.mat[i] !== m[i]) {
          same = false;
          break;
        }
    if (same) {
      c.age++;
      return true;
    }
    c.mat = Float32Array.from(m);
    c.n = casters.length;
    c.ver = ver;
    c.age = 0;
    return false;
  }
}
