import { decodeTiledWebP } from './zstd.js';

export const decodeFoam = (buf) => decodeTiledWebP(buf, 1024, 1024);
export const decodeLensFoam = (buf) => decodeTiledWebP(buf, 1024, 1024);
export const decodeFlow = (buf) => decodeTiledWebP(buf, 40, 16 * 768);
