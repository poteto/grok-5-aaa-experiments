import { unpackSet } from '../kit.js';
import { earlyOf } from './early.js';
import { gunzip, buffers, parallel, helper } from './pool.js';
let G = null,
  job = null,
  go;
const gate = new Promise((r) => {
  go = r;
});
onmessage = async ({ data: m }) => {
  try {
    if (m.op === 'go') {
      go();
      return;
    }
    if (m.op === 'fill') {
      const part = await G.fill(job, m.ids);
      postMessage({ part }, buffers(part));
      return;
    }
    const [g, raw] = await Promise.all([import(m.url), gunzip(m.raw)]);
    G = g;
    if (m.op === 'open') {
      job = await G.open(unpackSet(raw));
      postMessage({});
      return;
    }
    const ms = {},
      Z = unpackSet(raw);
    gate.soft = m.hold === 3;
    const set = await parallel(
      G,
      Z,
      () => helper(m.url, raw),
      typeof Worker === 'undefined' ? 1 : m.n,
      ms,
      m.early
        ? async (j) => {
            const early = await earlyOf(G, Z, j);
            postMessage({ early }, buffers(early));
            return !!early;
          }
        : null,
      m.hold ? gate : null,
    );
    postMessage({ set, ms }, buffers(set));
  } catch (e) {
    postMessage({ err: String((e && e.stack) || e) });
  }
};
