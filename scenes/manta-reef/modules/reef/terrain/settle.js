import { sstep, makeLattice, lnoise, hash3 } from './common.js';
import { colonyMap } from './projection.js';
import { scatterCluster, AWORDS } from './growth.js';

export function growthEnv(vb, ib, sdf, coral, colonies, macro, seed) {
  const lat = makeLattice(seed + 77);
  return {
    vb,
    vf: new Float32Array(vb.buffer),
    vs8: new Int8Array(vb.buffer),
    ib,
    sdf,
    coral,
    seed,
    zone: (x, y, z) => sstep(-0.5, 0.5, lnoise(lat, x * 1.3, y * 1.3, z * 1.3)),
    cover: colonyMap(colonies, macro),
  };
}

export function settleChunk(env, d) {
  const { vb, vf, vs8, coral } = env,
    free = new Uint8Array(d.nv);
  for (let i = 0; i < d.nv; i++) {
    const w = (d.v0 + i) * 8,
      b = w * 4;
    let cur = vb[b + 22];
    if (cur) {
      const cd = coral(
        vf[w] + vs8[b + 12] * (0.06 / 127),
        vf[w + 1] + vs8[b + 13] * (0.06 / 127),
        vf[w + 2] + vs8[b + 14] * (0.06 / 127),
      );
      if (cd < 0.25) {
        const k = Math.round(sstep(0.03, 0.25, cd) * 255);
        if (k < cur) vb[b + 22] = cur = k;
      }
    }
    free[i] = cur;
  }
  const nc = d.cl.length / 6,
    G = [],
    count = new Uint16Array(nc);
  let n = 0;
  for (let c = 0; c < nc; c++) {
    const e0 = d.first + d.cl[c * 6] * 3;
    const g = scatterCluster(env, e0, e0 + d.cl[c * 6 + 1] * 3, hash3(d.id, c, 7, env.seed), 45);
    G.push(g);
    count[c] = g.n;
    n += g.n;
  }
  const W = new Uint32Array(n * AWORDS),
    form = new Uint8Array(n);
  let o = 0;
  for (const g of G) {
    W.set(g.W, o * AWORDS);
    form.set(g.form, o);
    o += g.n;
  }
  return { count, W, form, free };
}

const NONE = { n: 0 };
export function unpackGrowth({ count, W, form }) {
  const out = new Array(count.length);
  let o = 0;
  for (let c = 0; c < count.length; c++) {
    const n = count[c];
    if (!n) {
      out[c] = NONE;
      continue;
    }
    const w = W.subarray(o * AWORDS, (o + n) * AWORDS);
    out[c] = { n, W: w, F: new Float32Array(w.buffer, w.byteOffset, w.length), form: form.subarray(o, o + n) };
    o += n;
  }
  return out;
}
