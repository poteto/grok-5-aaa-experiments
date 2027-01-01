import { geometry, loadPoses } from './lod-geo.js';
const poses = loadPoses();
poses.then(
  () => postMessage({ ready: 1 }),
  () => postMessage({ ready: 1 }),
);
onmessage = async (e) => {
  try {
    const J = e.data,
      t0 = performance.now();
    const G = geometry(J, J.O.thin !== 0 ? await poses : []);
    G.ms = Math.round(performance.now() - t0);
    const bufs = new Set();
    const walk = (v) => {
      if (ArrayBuffer.isView(v)) bufs.add(v.buffer);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const k in v) walk(v[k]);
    };
    walk(G);
    postMessage(G, [...bufs]);
  } catch (err) {
    postMessage({ err: String(err?.stack || err) });
  }
};
