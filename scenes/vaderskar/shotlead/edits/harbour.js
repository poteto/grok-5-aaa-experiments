const eastOf = (x0, pts, R, soft) => ({
  box: [
    x0,
    Math.min(...pts.map((p) => p[1])) - R - soft,
    Math.max(...pts.map((p) => p[0])) + R + soft,
    Math.max(...pts.map((p) => p[1])) + R + soft,
  ],
  fn: (x, z) => {
    if (x < x0) return 0;
    let d = 1e9;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i],
        ex = pts[i + 1][0] - ax,
        ez = pts[i + 1][1] - az,
        t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
    }
    return Math.max(0, Math.min(1, 1 - (d - R) / soft));
  },
});

export default {
  params: {},
  options: {},
  anchors: {},
  apply({ remove, zone }) {
    remove('flagpole1');
    zone({
      ...eastOf(
        79,
        [
          [82, -128],
          [88, -116],
          [90, -104],
        ],
        7,
        2,
      ),
      shrubs: 0,
      scrub: 0.25,
    });
    zone({ x: 93.5, z: -127, r: 5, soft: 2, shrubs: 0, scrub: 0.3 });
    zone({
      pts: [
        [83, -124],
        [87, -114],
        [88, -104],
      ],
      r: 5,
      soft: 3,
      dry: 0.35,
    });
  },
};
