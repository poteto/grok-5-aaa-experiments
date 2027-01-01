import * as K from './_kit.js';
import { fit } from './_fit.js';
const HIDE = ['wall'],
  OVER = {};
export const SPECIES = K.SPECIES.filter((s) => !HIDE.includes(s.id) && !s.group).map((s) => ({
  ...s,
  ...(OVER[s.id] || {}),
}));
export async function grow(id, o = {}) {
  const a = { seed: 1, lod: 1, ...o };
  return fit(await K.grow(id, a));
}

export async function install(engine, ctx) {
  const { install } = await import('./_rt.js');
  await install(engine, (await import('./_fam.js')).fam, ctx);
}
