import { decompress } from '../engine/zstd.js';
import { expandRig, expandEnv, expandVis, expandDepth } from './expand.js';

const get = (f) =>
  fetch(new URL('../../assets/gil/' + f, import.meta.url).href)
    .then((r) => {
      if (!r.ok) throw new Error('missing ' + f);
      return r.arrayBuffer();
    })
    .then((b) => decompress(new Uint8Array(b)));
const own = (a) => (a.byteOffset === 0 && a.byteLength === a.buffer.byteLength ? a : a.slice());

export async function unpackAll(meta) {
  const [l0, l1, f0, f1, envb, vb, s0, s1] = await Promise.all(
    ['l0', 'l1', 'f0', 'f1', 'env', 'vis', 'sm0', 'sm1'].map((n) => get(n + '.zst')),
  );
  const t0 = performance.now();
  return {
    rigs: [expandRig(meta, 0, l0), expandRig(meta, 1, l1)],
    f: [own(f0), own(f1)],
    env: expandEnv(envb),
    vis: expandVis(meta, vb),
    sm: [expandDepth(meta, 0, s0), expandDepth(meta, 1, s1)],
    ms: performance.now() - t0,
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) =>
    unpackAll(e.data).then(
      (r) => {
        const list = [...r.f, r.env, ...r.vis, ...r.sm, ...r.rigs.flatMap((x) => [x.A, x.ind, x.cA, x.cB])].map(
          (a) => a.buffer,
        );
        self.postMessage(r, [...new Set(list)]);
      },
      (err) => self.postMessage({ error: String(err?.message || err) }),
    );
}
