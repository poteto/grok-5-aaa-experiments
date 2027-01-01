const KNOBS = {
  k: 1,
  aperture: 1.4,
  apertureWide: 2.6,
  mid: 0.5,
  calm: 0.05,
  diffusion: 0.25,
  tone: 1,
  ev: 0.04,
  keep: 1,
};

const FINE = {
  zone0: 10,
  zone1: 28,
  midWide: 0.8,
  lod: 1,
  explicit: 1,
  fill: 1,
  depth: 0.85,
  maxCoc: 1.4,
  hold: 0.25,
  near: 1.0,
  layers: 1,
  onset: 0.5,
  bokeh: 0.25,
  glow: 0.4,
  bgClarity: 0.6,
  clarity: 1,
  sharpen: 1,
  bgEv: -0.08,
  bgChroma: -0.04,
  presence: 0.15,
  subjChroma: 0,
  rim: 0.6,
  legs: 0.5,
  toe: 0.5,
  shoulder: 1,
  soft: 1,
  vignette: 0.3,
  grain: 0.8,
  shutter: 1,
  shake: 0.7,
  lut: 1,
  taps: 20,
  ntaps: 12,
  lodk: 1.1,
  debug: 0,
};

let on = true;
export const ext = {
  name: 'lens',
  order: 100,
  knobs: KNOBS,
  replace: {
    async post(r, ctx, api) {
      const [{ create: createBase }, { createChain }] = await Promise.all([
        import('../../modules/post/index.js'),
        import('./chain.js'),
      ]);
      const base = createBase(r, ctx);
      const P = api.params;
      P.o = { ...FINE, ...(ctx.options?.lens || {}) };
      const K = {};
      const sync = () => {
        Object.assign(K, P.o, P);
        K.toe *= P.tone;
        K.shoulder *= P.tone;
        K.soft *= P.tone;
      };
      sync();
      const chain = createChain(r, ctx, base.params, K);
      const live = () => on && P.k > 0;
      let was = null;
      return {
        params: base.params,
        lens: (f) => {
          if (!live()) return base.lens(f);
          sync();
          return chain.lens(f);
        },
        resize(w, h, ow, oh) {
          base.resize(w, h, ow, oh);
          chain.resize(w, h, ow, oh);
        },
        get rigExposure() {
          return base.rigExposure ?? chain.rigExposure;
        },
        get motion() {
          return (live() ? chain : base).motion;
        },
        get mbOn() {
          return (live() ? chain : base).mbOn;
        },
        prepare: () => base.prepare(),
        resetHistory() {
          base.resetHistory();
          chain.resetHistory();
        },
        encode(enc, f, io, out) {
          const l = live();
          if (l !== was) {
            base.resetHistory();
            chain.resetHistory();
            was = l;
          }
          if (l) {
            sync();
            chain.encode(enc, f, io, out);
          } else base.encode(enc, f, io, out);
        },
      };
    },
  },
  off(v) {
    on = v;
  },
};
