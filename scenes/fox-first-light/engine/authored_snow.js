import { simulate } from '../modules/snow/sim.js';

onmessage = ({ data: J }) => {
  const { args, times, size, mats, probes, x0, z0, cs, gw, gh, grid, pre } = J;
  const slot = new Map(times.map((t, i) => [t, i]));
  let n = 0;
  const pre2 = new Map(args.preEvents.map((e, i) => [e.x + ',' + e.z, pre[i]]));
  const matrices = (t) => {
    const i = slot.get(t);
    if (i === undefined) throw new Error('time');
    return mats.subarray(i * size, (i + 1) * size);
  };
  const height = (x, z) => {
    if (n < probes.length) return probes[n++];
    const i = Math.round(((x - x0) / cs - 0.5) / 4),
      j = Math.round(((z - z0) / cs - 0.5) / 4);
    if (i >= 0 && j >= 0 && i < gw && j < gh && x === x0 + (i * 4 + 0.5) * cs && z === z0 + (j * 4 + 0.5) * cs)
      return grid[j * gw + i];
    const h = pre2.get(x + ',' + z);
    if (h === undefined) throw new Error('height');
    return h;
  };
  try {
    const c = simulate({ ...args, matrices, height }),
      out = {};
    for (const k in c) if (typeof c[k] !== 'function') out[k] = c[k];
    postMessage(
      out,
      Object.values(out)
        .filter((v) => ArrayBuffer.isView(v))
        .map((v) => v.buffer)
        .filter((b, i, a) => a.indexOf(b) === i),
    );
  } catch (e) {
    postMessage(null);
  }
};
