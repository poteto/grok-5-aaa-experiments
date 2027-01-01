import { Mesh, frame } from './kit.js';
import * as P from './props.js';

const BLUE = [0.05, 0.075, 0.11],
  GREY = [0.13, 0.135, 0.135],
  RED = [0.17, 0.055, 0.04];
const ORANGE = [0.34, 0.085, 0.03],
  HEMP = [0.2, 0.17, 0.12],
  LINE = [0.06, 0.1, 0.14],
  NETC = [0.09, 0.085, 0.075];

function on(D, seed) {
  const M = new Mesh(seed),
    m = D.m;
  M.F = { o: [m[12], m[13], m[14]], x: [m[0], m[1], m[2]], y: [0, 1, 0], z: [m[8], m[9], m[10]] };
  M.put = (x, z, yaw, fn, lift = 0) => {
    const y = D.at(x, z) - 0.004;
    M.floor = m[13] + y;
    M.at(frame([x, y + lift, z], yaw), fn);
    M.floor = null;
    return y;
  };
  M.y = (x, z) => D.at(x, z);
  return M;
}
const Q = Math.PI / 2;

export function build(decks) {
  const out = [];
  if (decks['boathouse-h1']) {
    const M = on(decks['boathouse-h1'], 11),
      y = M.y(3.2, 0);
    P.lean(M, [3.35, y, 1.4], [2.86, y + 2.2, 1.3], 2.35, P.PINE, null, [1, 0, 0]);
    P.lean(M, [3.5, y, 1.72], [2.86, y + 2.2, 1.55], 2.3, [0.2, 0.155, 0.11], null, [1, 0, 0.5]);
    M.put(4.1, 1.15, 0.4, () =>
      P.coil(M, HEMP, 0.22, 9, 0.015, [
        [0.3, 0, 0.15],
        [0.55, 0, 0.05],
      ]),
    );
    out.push(M);
  }
  if (decks['boathouse-h2']) {
    const M = on(decks['boathouse-h2'], 23),
      y = M.y(2, 3.5);
    M.put(3.75, 1.45, Q, () => P.stack(M, [GREY, BLUE, GREY, GREY]));
    M.put(3.72, 2.15, Q + 0.1, () => P.stack(M, [BLUE, BLUE], { fill: NETC }));
    M.put(3.6, 3.2, 0.08, () => P.stack(M, [BLUE, GREY, BLUE], { turn: 0.2 }));
    M.put(2.95, 3.2, -0.1, () => P.stack(M, [GREY, RED], { fill: NETC }));
    M.put(2.3, 3.75, 0.7, () => P.buoy(M, ORANGE, 0.19));
    M.put(1.75, 3.95, 0.3, () =>
      P.coil(M, LINE, 0.2, 6, 0.014, [
        [0.3, 0.02, 0.05],
        [0.4, 0.15, 0.12],
      ]),
    );
    M.at(frame([3.0, y + 1.75, 0.95], 0), () => P.hank(M, HEMP, 0.55));
    out.push(M);
  }
  if (decks.jetty4) {
    const M = on(decks.jetty4, 37);
    M.put(1.25, -1.2, 0.1, () => P.stack(M, [BLUE, GREY, BLUE], { turn: 0.15 }));
    M.put(1.95, -1.25, -0.08, () => P.stack(M, [GREY, GREY], { fill: NETC }));
    M.put(1.6, -0.6, 0.35, () => P.crate(M, RED));
    M.put(2.5, -0.75, 0.2, () =>
      P.coil(M, HEMP, 0.24, 9, 0.016, [
        [0.3, 0.02, 0.2],
        [0.6, 0.02, 0.15],
        [0.8, 0.02, 0.35],
      ]),
    );
    out.push(M);
  }
  return out;
}
