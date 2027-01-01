export default {
  params: {},
  options: {},
  anchors: {},
  apply({ L, S, shore, meadow, chapel, remove, edit, add, zone, lane }) {
    const [x, z] = shore.xz(20, 0);
    zone({ x, z, r: 26, soft: 4, grassCap: 0.45, scrub: 0.3, dry: 0.6 });
    const [cx, cz] = shore.xz(12, -2);
    zone({ x: cx, z: cz, r: 14, soft: 2, scrub: 0 });
    const [fx, fz] = shore.xz(9, -3);
    zone({ x: fx, z: fz, r: 5, soft: 2, grassCap: 0.28 });
    const [bx, bz] = shore.xz(23.5, 3);
    zone({ x: bx, z: bz, r: 5, soft: 2, grassCap: 0.25 });
  },
};
