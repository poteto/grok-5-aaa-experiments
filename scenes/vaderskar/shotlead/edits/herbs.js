export default {
  params: {},
  options: {},
  anchors: {},
  apply({ L, S, shore, meadow, chapel, remove, edit, add, zone, lane }) {
    for (const o of [shore, meadow, chapel]) {
      const [cx, cz] = o.xz(20, 0),
        R = 45;
      zone({ box: [cx - R, cz - R, cx + R, cz + R], fn: (x, z) => o.near(x, z, 45), herbs: 0 });
    }
  },
};
