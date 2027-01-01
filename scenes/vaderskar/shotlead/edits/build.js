const toW = (b, x, z) => {
  const c = Math.cos(b.rotY || 0),
    s = Math.sin(b.rotY || 0);
  return [b.x + c * x + s * z, b.z - s * x + c * z];
};
export default {
  params: {},
  options: { buildings: { debug: true } },
  anchors: {},
  apply({ L, zone }) {
    const ch = L.buildings.find((b) => b.id === 'chapel');
    if (ch) {
      const pts = [
        [-4.1, -2],
        [-4.1, 4.9],
        [-1.7, 4.9],
        [-1.7, 8.9],
        [0, 9.6],
        [1.6, 8.9],
        [1.6, 4.9],
        [4, 4.9],
      ].map((p) => toW(ch, ...p));
      zone({ pts, r: 0.7, soft: 1.2, grassCap: 0.12, cap: 0.15, herbs: 0.2, shrubs: 0 });
    }
  },
};
