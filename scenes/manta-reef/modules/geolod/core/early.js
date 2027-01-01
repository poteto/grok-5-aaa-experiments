import { compileAhead } from '../../reef/finetex/baker.js';
export function compileEarly(engine, options) {
  if (options?.finetex === false || options?.finetex?.on === false || !engine.device) return;
  try {
    compileAhead(engine.device);
  } catch (e) {
    console.warn('early compile left out:', e);
  }
}
