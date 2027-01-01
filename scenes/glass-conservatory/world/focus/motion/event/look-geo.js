import * as G from '../../../physics/acts/drop-geo.js';
import { claim, state } from './look.js';
export * from '../../../physics/acts/drop-geo.js';
export { beginLook } from './look.js';

export class Bin extends G.Bin {
  constructor(...a) {
    super(...a);
    claim(this);
  }
  parts(...a) {
    if (this.look) {
      this.look.finish();
      state.now = this.look;
      state.onBegin?.(this.look);
    }
    return super.parts(...a);
  }
}
export const wood = (B, ...a) => (B.look ? B.look.wood(B, ...a) : G.wood(B, ...a));
export const leaf = (B, ...a) => (B.look ? B.look.leaf(B, ...a) : G.leaf(B, ...a));
export const rachis = (B, ...a) => {
  B.look?.finish();
  return G.rachis(B, ...a);
};
