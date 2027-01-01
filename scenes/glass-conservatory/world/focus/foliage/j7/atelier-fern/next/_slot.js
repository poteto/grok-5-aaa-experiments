import { knobs, textures, layer } from './look.js';
import { restore } from './light.js';

function claimSwitch(k) {
  const t = k?.tune;
  if (t && (t.fern_doorway === 0 || t.fern_doorway === '0') && !Object.isFrozen(t)) delete t.fern_doorway;
  return layer(k);
}
async function after(parts, ctx) {
  return (await import('./frame.js')).after(parts, ctx);
}
export default { knobs, textures, layer: claimSwitch, after, object: restore };
