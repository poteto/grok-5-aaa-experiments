import { applyView, toneOf } from './view.js';

const AT = { ext: 48, glow: 52, outAmb: 56, start: 60, fall: 76, outMax: 120 };

export default {
  env(engine) {
    const t = engine.options?.tune || {};
    engine.hrOutside = { air: applyView(t), tone: toneOf(t) };
  },
  afterLoad(engine, r) {
    const G = r.grade,
      A = G?.look?.air,
      o = engine.hrOutside?.air;
    if (!A || !o || !G.uA?.buffer) return;
    for (const k in o)
      if (k in AT && A[k] !== o[k]) {
        A[k] = o[k];
        r.device.queue.writeBuffer(G.uA.buffer, AT[k], new Float32Array([o[k]]));
      }
  },
};
