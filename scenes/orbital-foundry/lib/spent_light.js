import { part } from './spent.js';
part(({ eng, G, M, assets, step, drop, count, share, tally }) => {
  // The shadow hook holds the lighting's inputs. The solve that read them is over.
  step('lighting', () => {
    const H = G.__outsideShadow,
      d = H?.raw?.desc;
    if (!d || H.asked || d.keep || d.debug || G.__lightBake) return;
    for (const v of Object.values(d.merged || {})) count(v);
    count(d.solids);
    Promise.resolve(d.ahead?.()).then(
      (r) => {
        let b = 0;
        for (const v of [r?.G?.u, r?.bvh?.nodes, r?.bvh?.prims, r?.C?.table, r?.C?.entries]) b += v?.byteLength || 0;
        M.layout = Math.round(b / 1048576);
      },
      () => {},
    );
    d.solids = d.meshes = d.merged = d.ahead = null;
  });
});
