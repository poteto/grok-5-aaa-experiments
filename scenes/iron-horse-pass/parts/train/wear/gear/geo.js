import { Geo, I3, roundPath } from '../../model/geo.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { brass, copper, iron, paint, along, union, nut } from '../../model/locoKit.js';
import { CYL, FIT, WT } from './map.js';
import { heft } from './heft.js';
const on = (C, x, v, o = 0) => {
  const a = v / C.r,
    r = C.r + o;
  return [x - L.cyl, C.y - Math.sin(a) * r, C.z + Math.cos(a) * r];
};
const nrm = (C, v) => [0, -Math.sin(v / C.r), Math.cos(v / C.r)];
function feeds(g) {
  const hex = { minSeg: 6, crease: 20 };
  for (const [x, v] of FIT.feeds)
    along(g, on(CYL, x, v), nrm(CYL, v), () => {
      paint(g, WT.fit);
      g.lathe(
        [
          [0.04, -0.01],
          [0.04, 0.008, 1],
          [0.03, 0.014, 1],
          [0, 0.014],
        ],
        12,
      );
      brass(g, 1, WT.fit);
      g.lathe(
        [
          [0.026, 0.01],
          [0.026, 0.03, 1],
          [0.018, 0.034, 1],
          [0.018, 0.05],
        ],
        6,
        hex,
      );
      g.lathe(
        [
          [0.016, 0.045],
          [0.024, 0.055],
          [0.024, 0.07],
          [0.016, 0.08, 1],
          [0.016, 0.095, 1],
          [0, 0.1],
        ],
        12,
      );
    });
  const [tx, tv] = FIT.tee,
    o = 0.062,
    [[x0, v0], [x1, v1]] = FIT.feeds;
  copper(g, WT.pipe);
  g.tube(
    roundPath(
      [
        on(CYL, -0.47, tv - 0.05, 0.0),
        on(CYL, -0.44, tv - 0.02, 0.03),
        on(CYL, tx, tv, 0.03),
        on(CYL, x1 - 0.1, tv, 0.03),
        on(CYL, x1 - 0.07, v1, o),
        on(CYL, x1, v1, o),
      ],
      0.03,
      4,
    ),
    0.008,
    8,
  );
  g.tube(roundPath([on(CYL, tx + 0.02, tv, 0.03), on(CYL, x0 - 0.05, v0, o), on(CYL, x0, v0, o)], 0.02, 4), 0.008, 8);
  brass(g, 1, WT.fit);
  along(g, on(CYL, tx + 0.02, tv, 0.03), [1, 0, 0], () => g.cyl(0.016, -0.025, 0.025, 6, hex));
  for (const x of [x0 + 0.05, x1 - 0.05]) union(g, on(CYL, x, v0, o), [1, 0, 0], 0.009);
  iron(g, WT.fit);
  for (const x of [-0.08, 0.06])
    along(g, on(CYL, x, tv), nrm(CYL, tv), () => g.box([0, 0.02, 0], [0.016, 0.045, 0.05], 0.003));
}
export function finish(g, v, l, decals) {
  if (v !== 0) return;
  if (l <= 1) heft(g);
  if (l !== 0 || globalThis.WEAR_GEAR_BAKE) return;
  const f = new Geo(0);
  f.ao(0.9);
  f.sides(() => feeds(f));
  g.append(f);
}
