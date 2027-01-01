import { buffers } from './aside.js';

const TASKS = {
  async body({ seed, form }) {
    const { buildSkeleton } = await import('../../modules/fox/skeleton.js');
    const { buildBody } = await import('../../modules/fox/body.js');
    const skel = buildSkeleton();
    globalThis.__foxForm = form;
    const b = buildBody(skel, seed);
    return {
      vertexCount: b.vertexCount,
      data: b.data,
      depth: b.pelt.depth,
      skinIndex: b.skinIndex,
      skinWeight: b.skinWeight,
      indices: b.indices,
      fit: b.fit,
    };
  },
};

self.onmessage = async ({ data: { task, arg } }) => {
  try {
    const result = await TASKS[task](arg);
    self.postMessage({ result }, [...buffers(result)]);
  } catch (err) {
    self.postMessage({ error: String(err?.stack || err) });
  }
};
