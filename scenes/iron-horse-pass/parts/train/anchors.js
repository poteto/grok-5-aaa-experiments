//
//
import { LOCO as L, ANCHORS as A } from './model/locoSpec.js';
import { FLAP } from './model/flap.js';

const unit = (d) => {
  const l = Math.hypot(...d);
  return d.map((v) => +(v / l).toFixed(4));
};
const cocks = [],
  sanders = [];
for (const side of [1, -1]) {
  const k = side > 0 ? 'R' : 'L';
  cocks.push({ pos: A[`cock${k}F`], dir: unit([0.6, -0.22, side * 0.75]), side, end: 'front' });
  cocks.push({ pos: A[`cock${k}B`], dir: unit([0.3, -0.22, side * 0.75]), side, end: 'rear' });
  [L.drivers[0], L.drivers[2]].forEach((d, i) =>
    sanders.push({
      pos: A[`sand${k}${i + 1}`],
      dir: [...L.sandDir],
      contact: [-d, 0, side * 0.75],
      side,
      driver: i ? 2 : 0,
    }),
  );
}
const stove = [-7.65, 4.5, 0.6];

export const TRAIN_ANCHORS = {
  ...A,
  stack: A.stack,
  stackRadius: L.stackBore,
  cockFrontR: A.cockRF,
  cockRearR: A.cockRB,
  cockFrontL: A.cockLF,
  cockRearL: A.cockLB,
  sandR: A.sandR1,
  sandL: A.sandL1,
  cocks,
  sanders,
  cabooseStack: Object.assign([...stove], { carrier: 8 }),
  cabooseStove: Object.assign([...stove], { carrier: 8 }),
  flap: Object.assign(
    FLAP.origin.map((x, k) => +(x + 0.5 * (FLAP.u[k] + FLAP.v[k])).toFixed(3)),
    { carrier: FLAP.carrier },
  ),
  carriers: { flap: FLAP.carrier, cabooseStack: 8, cabooseStove: 8 },
};
