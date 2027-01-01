import { stoneMaterial, RELIEF_GAIN } from './stone.js';
import { brickMaterial } from './brick.js';
import { rockMaterial } from './rock.js';

export default {
  textures: [
    { name: 'naveStoneFont', h: 'font-h.png', m: 'font-m.png', gain: RELIEF_GAIN, cav: 1.6 },
    { name: 'naveStoneFont2', h: 'font2-h.png', m: 'font2-m.png', gain: 1, cav: 1 },
    { name: 'naveStoneWalls', h: 'walls-h.png', m: 'walls-m.png', gain: 1, cav: 1 },
    { name: 'naveStoneDoor', h: 'door-h.png', m: 'door-m.png', gain: 1, cav: 1 },
    { name: 'naveStoneLime', h: 'lime-h.jpg', m: 'lime-m.jpg', gain: 14, cav: 1.4 },
    { name: 'naveStoneGrow', h: 'grow-h.jpg', m: 'grow-m.jpg', gain: 8, cav: 1.4 },
  ],
  materials(M, { K, tex }) {
    if (tex.naveStoneFont == null) return;
    if (M.stone?.wgsl) M.stone = stoneMaterial(M.stone, K, tex);
    if (M.brick?.wgsl) M.brick = brickMaterial(M.brick, K, tex);
    if (M.rock?.wgsl) M.rock = rockMaterial(M.rock, K, tex);
  },
};
