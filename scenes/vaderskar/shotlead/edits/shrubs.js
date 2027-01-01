export default {
  params: {},
  options: {},
  anchors: {},
  apply({ L, S, shore, meadow, chapel, remove, edit, add, zone, lane }) {
    for (const q of S.zones) if (q.grass !== undefined && q.grass < 0.3 && !q.by) q.by = 'ground';
    remove('s16', 's8');
    for (const [s, reach] of [
      [meadow, 60],
      [chapel, 55],
      [shore, 50],
    ]) {
      const [cx, , cz] = s.cam.position,
        R = reach + 10;
      zone({ box: [cx - R, cz - R, cx + R, cz + R], fn: (x, z) => (s.near(x, z, reach) > 0.3 ? 1 : 0), shrubs: 0 });
    }
  },
};
