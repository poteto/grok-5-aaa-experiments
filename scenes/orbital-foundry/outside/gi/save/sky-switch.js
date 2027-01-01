export const SAVE_SKY = { on: true };
import { GI_STRENGTH as GI_S } from '../out-a/strength.js';
export function hiddenSky(config = {}) {
  const G = globalThis,
    c = G.__cfg || {};
  if (!(c.giSaveSky ?? c.giSave ?? SAVE_SKY.on) || +(c.giStrength ?? GI_S) === 0) return false;
  return !(config.detailTile || c.darkSky === false || G.__darkSkyOff || c.skyStage || G.__lightBake);
}
