import * as shade from './shade.wgsl.js';
import * as leaf from './leaf.wgsl.js';
import * as gloss from './gloss.wgsl.js';
import * as air from './air.wgsl.js';
export const X_WGSL = [shade, leaf, gloss, air].map((m) => m.WGSL || '').join('\n');
