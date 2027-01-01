//
import { sampleWGSL, EMIT, TIE } from './gen.js';

const all = new WeakMap();

export function kernels(ctx) {
  const d = ctx.device;
  let K = all.get(d);
  if (K) return K;
  const S = (binding, type = 'read-only-storage') => ({ binding, visibility: 4, buffer: { type } });
  const TX = (binding, dim = '2d') => ({
    binding,
    visibility: 4,
    texture: { sampleType: 'float', viewDimension: dim },
  });
  const head = [S(0, 'uniform'), S(1), S(2), S(3), S(4)];
  const L1 = d.createBindGroupLayout({
    entries: [
      ...head,
      S(5, 'storage'),
      TX(6),
      TX(7),
      TX(8),
      TX(9),
      { binding: 10, visibility: 4, sampler: {} },
      S(11, 'storage'),
      S(12, 'storage'),
    ],
  });
  const LR = d.createBindGroupLayout({
    entries: [
      S(0, 'uniform'),
      { binding: 1, visibility: 4, sampler: {} },
      TX(2, '2d-array'),
      TX(3, '2d-array'),
      TX(4, '2d-array'),
    ],
  });
  const L2 = d.createBindGroupLayout({ entries: [...head, S(5), S(6), S(7), S(8, 'storage'), S(9, 'storage'), S(10)] });
  const P1 = d.createPipelineLayout({ bindGroupLayouts: [L1, LR] }),
    P2 = d.createPipelineLayout({ bindGroupLayouts: [L2] });
  const made = new Map();
  const once = (key, make) => {
    let p = made.get(key);
    if (!p) {
      made.set(key, (p = make()));
      p.catch(() => {
        if (made.get(key) === p) made.delete(key);
      });
    }
    return p;
  };
  //
  const build = (code, list, layout) => {
    if (!ctx.shader) return Promise.all(list.map(([label, entry]) => ctx.compute(code, label, entry, layout)));
    const E = ctx.engine,
      t0 = performance.now();
    return Promise.resolve()
      .then(() => ctx.shader(code, list[0][0]))
      .then((module) =>
        Promise.all(
          list.map(async ([label, entryPoint]) => {
            const p = await d.createComputePipelineAsync({
              label: 'terrain:' + label,
              layout,
              compute: { module, entryPoint },
            });
            E?.compileTimes?.push({ owner: 'terrain', label, kind: 'compute', ms: Math.round(performance.now() - t0) });
            return p;
          }),
        ),
      );
  };
  K = {
    L1,
    LR,
    L2,
    emit: () => once('emit', () => build(EMIT, [['lod-emit', 'emit']], P2).then((r) => r[0])),
    tie: () => once('tie', () => build(TIE, [['lod-tie', 'tie']], P1).then((r) => r[0])),
    of: (name, wgsl) =>
      once('r' + wgsl, () =>
        build(
          sampleWGSL(wgsl),
          [
            ['lod-build-' + name, 'build'],
            ['lod-settle-' + name, 'settle'],
          ],
          P1,
        ),
      ),
  };
  all.set(d, K);
  return K;
}
