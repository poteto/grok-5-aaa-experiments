import { massBinding, massWatch } from './leaf/mass.js';
import { KNOBS, NVEC } from './leaf/params.js';
export default {
  name: 'leaf',
  bindings(dev, lt, eng) {
    const ub = dev.createBuffer({ size: NVEC * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const U = new Float32Array(NVEC * 4);
    KNOBS.forEach(([, v], i) => (U[i] = v));
    dev.queue.writeBuffer(ub, 0, U);
    eng.xLeaf = { ub, U };
    return [{ binding: 30, layout: { buffer: {} }, resource: { buffer: ub } }, massBinding(dev, eng)];
  },
  init(eng) {
    const X = eng.xLeaf,
      P = eng.params,
      dev = eng.device;
    massWatch(eng);
    KNOBS.forEach(([k, v], i) =>
      P.watch('leaf.' + k, v, (x) => {
        if (X.U[i] !== Math.fround(x)) {
          X.U[i] = x;
          dev.queue.writeBuffer(X.ub, 0, X.U);
        }
      }),
    );
    const sw = ['leaf.on', 'leaf.far'].map((k) => {
      const o = { v: 1 };
      P.watch(k, 1, (x) => (o.v = x));
      return o;
    });
    return {
      frameUniform(U, fr) {
        U[212] = sw[0].v;
        U[213] = sw[1].v;
        U[214] = fr?.pxScale ? fr.pxScale / (fr.outHeight || 1080) : 1.4;
      },
      dispose() {
        X.ub.destroy();
      },
    };
  },
};
