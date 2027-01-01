import floor from './floor.js';
import bark from './bark.js';
import masonry from './masonry.js';
import leaf from './leaf.js';
import lean from './lean.js';
export const FAMILIES = [floor, bark, masonry, leaf, lean];
export const POOL = 40;

for (const F of FAMILIES) for (const c of F.charts || []) if (!c.tile) c.budget ??= 380;
