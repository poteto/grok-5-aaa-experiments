export const MOVING = ['barrel', 'centre', 'third', 'fourth', 'escape', 'pallet', 'cock', 'balance'];
const xf = (m, p, dy, o = [0, 0, 0]) => {
  for (let j = 0; j < 3; j++) o[j] = m[j] * p[0] + m[4 + j] * p[1] + m[8 + j] * p[2] + m[12 + j];
  o[1] += dy;
  return o;
};
export function makeJewels(m, dy) {
  const N = m.nodes,
    rest = N.map((n) => Float32Array.from(n.world));
  const jewels = m.parts
    .filter((p) => p.jewel)
    .map((p) => {
      const j = p.jewel;
      let at = [0, 0, 0],
        r = j.radius;
      if (j.shape === 'prism') {
        const a = p.mesh.positions,
          lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9];
        for (let i = 0; i < a.length; i++) {
          lo[i % 3] = Math.min(lo[i % 3], a[i]);
          hi[i % 3] = Math.max(hi[i % 3], a[i]);
        }
        at = [(lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2];
        r = Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2;
      }
      let b = p.node;
      while (b > 0 && !MOVING.includes(N[b].name)) b = N[b].parent;
      return {
        ...j,
        name: p.name,
        shape: j.shape,
        position: xf(rest[p.node], at, dy),
        rest: xf(rest[p.node], at, dy),
        normal: [0, 1, 0],
        radius: r,
        thickness: j.thickness,
        sinkRadius: j.sinkRadius || 0,
        node: null,
        assetNode: p.node,
        local: at,
        body: b > 0 ? N[b].name : 'frame',
        moving: b > 0,
      };
    });
  const live = jewels.filter((j) => j.moving && j.shape !== 'prism');
  return {
    jewels: jewels.filter((j) => j.shape !== 'prism'),
    track() {
      for (const j of live) {
        const w = N[j.assetNode].world;
        xf(w, j.local, dy, j.position);
        for (let k = 0; k < 3; k++) j.normal[k] = w[k] * 0 + w[4 + k] * 1 + w[8 + k] * 0;
      }
    },
  };
}
