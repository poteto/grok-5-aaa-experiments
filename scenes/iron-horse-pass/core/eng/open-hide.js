//
import { K } from './open-warp.js';
export const HIDE = new Set(['cues.falls', 'cues.spray', 'cues.mist', 'cues.stream', 'cues.wet', 'cues.smoke']);
export const openHidden = (l) => K.on > 0.5 && HIDE.has(l);
