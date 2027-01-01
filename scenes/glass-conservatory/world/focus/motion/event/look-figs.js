import * as F from './figlook.js';
import { state } from './look.js';
export * from './figlook.js';

export let FIGSKIN = F.FIGSKIN;
state.onBegin = (L) => {
  FIGSKIN = L.skin;
};
export const drawFig = (B, ...a) => (B.look ? B.look.drawFig(B, ...a) : F.drawFig(B, ...a));
