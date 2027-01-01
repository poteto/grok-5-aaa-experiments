export default {
  params: {},
  options: {},
  anchors: {},
  apply({ L, S, shore, meadow, chapel, remove, edit, add, zone, lane }) {
    for (const q of S.zones) {
      if (q.grass === undefined && q.grassCap === undefined) continue;
      const cx = (q.box[0] + q.box[2]) / 2,
        cz = (q.box[1] + q.box[3]) / 2;
      if (meadow.near(cx, cz, 70) > 0 || chapel.near(cx, cz, 70) > 0) q.fromGround = true;
    }
  },
};
