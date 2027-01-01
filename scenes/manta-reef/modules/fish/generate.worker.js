import { generateMeshes } from './generate.js';
const g = generateMeshes();
postMessage(g, [g.infoData.buffer, ...g.meshes.flat().flatMap((m) => [m.vertices.buffer, m.indices.buffer])]);
