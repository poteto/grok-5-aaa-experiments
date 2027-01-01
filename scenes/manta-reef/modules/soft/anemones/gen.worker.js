import { serveWorker } from '../core/worker.js';
import { genCrown } from './crown-gen.js';
import { buildClownMesh } from './clown-mesh.js';

serveWorker((msg) => {
  const transfer = [];
  const crowns = msg.specs.map((s) => {
    const c = genCrown(s);
    transfer.push(c.pts.buffer, c.rad.buffer, c.ao.buffer, c.sc.buffer);
    return c;
  });
  const clown = msg.clown ? buildClownMesh(0.7) : null;
  if (clown) transfer.push(clown.vertices.buffer, clown.indices.buffer);
  return { result: { crowns, clown }, transfer };
});
