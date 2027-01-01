import './lib.js';

export const TILES = [];
for (let i = 0; i < 12; i++) TILES.push([(i % 8) * 128, (i >> 3) * 256, 128, 256]);
for (let i = 0; i < 8; i++) TILES.push([512 + (i % 4) * 128, 256 + (i >> 2) * 128, 128, 128]);
for (let i = 0; i < 4; i++) TILES.push([i * 256, 512, 256, 512]);
export const TAG = 1000;
export const tagFor = (tile, look = 0) => TAG + tile + 32 * look;
