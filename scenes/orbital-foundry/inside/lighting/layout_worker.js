import '../join-share/files.js';
import { arrange, arrangeCells } from './layout.js';
import { buildBVH } from './geom.js';
onmessage = ({ data: d }) => {
  const G = { u: d.u, f: new Float32Array(d.u.buffer), n: d.n };
  if (d.job === 'bvh') {
    const bvh = buildBVH(G);
    postMessage({ bvh }, [bvh.nodes.buffer, bvh.prims.buffer]);
    return;
  }
  if (d.job === 'cells') {
    const r = arrangeCells(G, d.desc, d.entries);
    postMessage(r, [r.C.table.buffer, r.C.entries.buffer]);
    return;
  }
  const r = arrange(G, d.desc, d.entries, undefined, !!d.ref);
  postMessage(r, [r.bvh.nodes.buffer, r.bvh.prims.buffer, r.C.table.buffer, r.C.entries.buffer]);
};
