import { trimOff, findMod, steadiness, knob, duty } from './hub.js';

const KEY = 'speedWeatherRate';
const SEQ = [
  [0, 0],
  [2, 1],
  [2, 0],
  [0, 1],
  [1, 0],
  [3, 1],
  [3, 0],
  [1, 1],
];
const DEEP = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12].map((i) => [i & 3, i >> 2]);
const BLEND = 0.6,
  FEWER = 0.6;

export function ready(E, S) {
  const w = findMod(E, 'weather'),
    L = w?.layer;
  if (
    !E.weatherRate ||
    !L ||
    L.pat?.[2]?.length !== 4 ||
    typeof L.begin !== 'function' ||
    typeof L.alloc !== 'function' ||
    !L.full ||
    !L.sparse?.g ||
    !L.o?.writable
  ) {
    S.note = 'quarter-rate weather layer not found';
    return;
  }
  const dev = E.device,
    U = GPUTextureUsage,
    st = steadiness(E, { maxMove: 3, maxStep: 1 / 40, settle: 8 });
  let sets = [];
  const drop = () => {
    for (const s of sets)
      if (s) {
        s.tex.forEach((t) => t.destroy());
        for (const k of s.v) w.groups?.delete(k);
      }
    sets = [];
  };
  const build = (i) => {
    if (sets[i]?.gen === L.generation) return sets[i];
    if (sets.some((s) => s && s.gen !== L.generation)) drop();
    const by = i ? 4 : 2,
      W = Math.ceil(L.width / 4),
      H = Math.ceil(L.height / by);
    const tex = Array.from({ length: L.L }, () =>
      dev.createTexture({
        label: 'weatherWide',
        size: [W, H],
        format: 'rgba16float',
        usage: U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC,
      }),
    );
    const v = tex.map((t) => t.createView());
    const g = [0, 1].map((j) =>
      dev.createBindGroup({
        layout: L.pR.layout,
        entries: [{ buffer: L.ub }, L.depthView, L.svc.smp, ...v, ...L.hist[1 - j].v, L.cellDepth, ...L.hist[j].v].map(
          (resource, binding) => ({ binding, resource }),
        ),
      }),
    );
    return (sets[i] = {
      gen: L.generation,
      tex,
      v,
      set: { w: W, h: H, bx: 4, by, v, g, desc: L.sparse.desc },
      pat: [4, by, i ? DEEP : SEQ],
    });
  };
  build(0);
  build(1);
  const begin = L.begin;
  let fewer = false;
  L.begin = function (fr, x) {
    if (!fr || this.begun === fr) return begin.call(this, fr, x);
    fewer = false;
    const V = fr.frame.views,
      sig = [this.W, this.H, E.evo?.version, V.beamOrigin[3] > 0];
    for (const k in w.look) sig.push(w.look[k]);
    if (x?.reactivity > 0.05) sig.push(fr.index);
    const calm = st.step(fr, sig),
      l = E.externalCam?.() ? Math.max(0, S.level - 1) : S.level;
    if (!calm || trimOff(E, KEY) || !duty(st.n, l / 2) || !this.valid || this.sparse.bx !== 2)
      return begin.call(this, fr, x);
    this.sync();
    if (!this.valid) return begin.call(this, fr, x);
    const deep = duty(st.n, l - 2),
      wide = build(deep ? 1 : 0);
    fewer = l > 3;
    const sp = this.sparse,
      pat = this.pat,
      bl = this.cfg.blend;
    this.sparse = wide.set;
    this.pat = wide.pat;
    this.cfg.blend = deep ? 0.7 : BLEND;
    S.used = (S.used || 0) + 1;
    try {
      return begin.call(this, fr, x);
    } finally {
      this.sparse = sp;
      this.pat = pat;
      this.cfg.blend = bl;
    }
  };
  const fast = w.drawFast;
  if (typeof fast === 'function' && w.speed?.stepScale > 0) {
    const own = w.speed,
      less = { ...own };
    w.drawFast = function (enc, fr, ...a) {
      if (!fewer || !(S.level > 3) || this.layer !== L || !fr?.historyValid || this.speed !== own)
        return fast.call(this, enc, fr, ...a);
      const k = 1 - (1 - FEWER) * Math.min(1, S.level - 3);
      less.stepScale = own.stepScale * k;
      less.farScale = own.farScale * k;
      less.beamSamples = own.beamSamples;
      this.speed = less;
      try {
        return fast.call(this, enc, fr, ...a);
      } finally {
        this.speed = own;
      }
    };
  }
  const dispose = L.dispose;
  L.dispose = function (...a) {
    drop();
    return dispose.apply(this, a);
  };
  knob(E, S, {
    name: 'trimWeather',
    saving: KEY,
    weight: 0.6,
    steps: [
      'one texel in 4',
      'one in 8 on half the frames',
      'one texel in 8',
      'one texel in 16',
      'one texel in 16, 60% of the march steps',
    ],
  });
  S.on = true;
  S.note = 'one texel of each 4x2 block per steady frame';
}
