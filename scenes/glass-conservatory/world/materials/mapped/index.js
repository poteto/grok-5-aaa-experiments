import bark from './bark.js';
import iron from './iron.js';
import brick from './brick.js';
import clay from './clay.js';
import wood from './wood.js';
import brass from './brass.js';
import rope from './rope.js';
import paint from './paint.js';
import scale from './scale.js';
const MAPPED = { bark, iron, brick, clay, wood, brass, rope, paint, scale };

export async function loadMapped(device) {
  const e = Object.entries(MAPPED),
    t = await Promise.all(e.map(([, m]) => m.textures(device)));
  return Object.fromEntries(e.map(([k], i) => [k, t[i]]));
}
export function applyMapped(M, maps = {}) {
  for (const [k, m] of Object.entries(MAPPED)) {
    const base = M[k] || M.matte;
    M[k] = { ...base, name: k, wgsl: m.edit(base.wgsl) + '\n', ...(maps[k] || {}) };
  }
  return M;
}
