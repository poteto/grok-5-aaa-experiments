import { wood, leaf } from '../../../physics/acts/drop-geo.js';
import { lookOf } from './look-switch.js';
import { figDrawer, figMaterial, fallenFig, SPOTS } from './look-fig.js';
import { lookLeaf } from './look-leaf.js';
import { woodLook } from './look-wood.js';
import { LAYOUT } from './layout.js';

export function makeLook(opts = {}) {
  const L = lookOf(opts.look),
    W = woodLook(L.wood),
    draw = figDrawer(L),
    k = opts.tune?.k ?? 1;
  let B = null,
    done = false,
    S = null,
    R = null,
    nFallen = 0;
  const finish = () => {
    if (!done && B) {
      done = true;
      W.bend(B);
    }
  };
  return {
    L,
    skin: figMaterial(L),
    attach(b) {
      B = b;
    },
    wood: (b, ...a) => (done ? wood(b, ...a) : W.wood(b, ...a)),
    leaf: L.leaves ? lookLeaf : leaf,
    finish,
    built(s) {
      S = s;
      finish();
    },
    ran(r) {
      R = r;
    },
    drawFig(b, shape, M, o = {}) {
      const lying = !o.hero && Array.isArray(b.bind) && b.bind[0] === 0;
      if (o.hero || lying) finish();
      if (!lying || !L.fallen) return draw(b, shape, M, o);
      const i = nFallen++,
        spot = (LAYOUT.fallen || SPOTS)[i] || [M[3], M[11]];
      const end = R?.m?.end || [1e9, 0, 1e9],
        trail = (R?.trace || [])
          .filter((q, j) => q.state === 2 && j % 6 === 0 && q.t <= (R.tm?.land ?? 9))
          .map((q) => q.x);
      fallenFig(b, draw, 0.0285 * k, end, trail, S?.ground, opts.gain ?? o.gain ?? 1, spot, i);
      return [M[3], M[7], M[11]];
    },
  };
}

let next = null;
export const state = { now: null, onBegin: null };
export function beginLook(opts) {
  next = state.now = makeLook(opts || {});
  state.onBegin?.(next);
}
export function claim(b) {
  if (next) {
    b.look = next;
    next.attach(b);
    next = null;
  }
}
