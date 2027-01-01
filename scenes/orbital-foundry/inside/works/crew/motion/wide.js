import * as m from './math.js';
import { pelvisFor, chestOf } from './rig.js';
import { path, spin } from './path.js';
import { handTrack } from './hands.js';
import { DEP, withHands, emit, bake, keepReach } from './body.js';
const { add, madd, qlook, Z, Y } = m;
/*                                                                                 */
export function buildWide(E = 1, take) {
  const rx = DEP.rails.x[1],
    ry = DEP.rails.y + 0.075;
  const rail = (z) => [rx, ry, z];
  const b0 = [rx + 0.3, ry + 0.5, 3.05],
    b1 = [rx + 0.25, ry + 0.45, 3.5 + 0.15 * E];
  const bP = path([
    { t: 0, p: b0 },
    { t: 0.5, p: madd(b0, Z, -0.06 * E) },
    { t: 1.7, p: b1 },
    { t: 4, p: add(b1, [-0.05, -0.06, 0.08]) },
  ]);
  const q0 = qlook([-0.3, 0.7, 0.65], [-0.6, -0.6, 0.5]),
    q1 = qlook([-0.5, 0.75, 0.3], [-0.8, -0.6, 0.1]);
  const bQ = spin([
    { t: 0, q: q0 },
    { t: 1.8, q: qlook([-0.4, 0.75, 0.5], [-0.7, -0.6, 0.3]) },
    { t: 3.0, q: q1 },
    { t: 4, q: q1 },
  ]);
  const specB = (t) => {
    const q = bQ(t),
      bend = [0.2, 0.15 * Math.sin(t * 1.2) * E, 0];
    return {
      pos: pelvisFor(bP(t), q, bend),
      quat: q,
      bend,
      look: rail(3.8),
      foot: {
        L: { hip: 0.7 + 0.15 * Math.sin(t * 1.1), knee: 0.9, out: 0.15 },
        R: { hip: 0.5 + 0.15 * Math.sin(t * 1.1 - 0.8), knee: 0.75, out: 0.12 },
      },
    };
  };
  const shw = (c, k) => add(c.pos, m.qrot(c.quat, [0.2 * k, 0.165, 0]));
  const shift = bake(
    (t) => {
      const c = chestOf(specB(t));
      return keepReach(
        [
          [shw(c, 1), rail(t < 1.85 ? 3.3 : 3.85)],
          [shw(c, -1), rail(3.4)],
        ],
        0.4,
        0.56,
      );
    },
    4,
    30,
    6,
  );
  const placed = (t) => {
    const s = specB(t);
    s.pos = add(s.pos, shift(t));
    return s;
  };
  const ch = (t) => chestOf(placed(t));
  const H = (z, t0, t1) => ({ t0, t1, on: 'frame', at: rail(z), axis: Z, ref: Y, r: 0.025 });
  const tr = {
    L: handTrack('L', [H(3.3, -1, 1.6), H(3.85, 2.1, 9)], ch, undefined, { T: 4 }),
    R: handTrack('R', [H(3.4, -1, 9)], ch, undefined, { T: 4 }),
  };
  const settle = (t) => 0.3 * take.info.tP0 * m.bump(0, 4, t);
  function sample(t) {
    const o = take.sample(settle(t));
    const contacts = o.contacts.filter((c) => c.who === 'a');
    const b = emit(withHands(placed(t), tr, t), 'b', contacts);
    return { a: o.a, b, sat: o.sat, deployer: { slide: 0, clamp: 0, lever: 0 }, contacts };
  }
  return { sample };
}
