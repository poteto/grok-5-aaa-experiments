import * as G from '../teams/geometry/share.js';

export function defaultKind(st) {
  if (typeof st.world?.info?.surfaceKind === 'function') return st.world.info.surfaceKind;
  if (G.surfaceKind) return G.surfaceKind;
  return (x, z) => (st.ground.at(x, z) - st.rockHeight(x, z) > 0.6 ? 1 : 0);
}

export function collisionFrom(st, own = {}) {
  const height = (x, z) => st.top.at(x, z);
  const o = {
    height,
    kind: defaultKind(st),
    sdf:
      typeof st.world?.info?.sdf === 'function'
        ? st.world.info.sdf
        : G.solidSDF
          ? (x, y, z) => G.solidSDF(x, y, z, (a, b) => st.ground.at(a, b))
          : (x, y, z) => y - height(x, z),
  };
  Object.assign(o, own);
  if (!o.grid) {
    let g = null;
    Object.defineProperty(o, 'grid', {
      enumerable: true,
      configurable: true,
      get() {
        if (g) return g;
        if (typeof st.world?.info?.collision === 'function') return (g = st.world.info.collision(0.5));
        const { n, ext, data } = st.ground,
          cell = (2 * ext) / n,
          kind = new Uint8Array(n * n);
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) kind[j * n + i] = o.kind(-ext + (i + 0.5) * cell, -ext + (j + 0.5) * cell);
        return (g = { x0: -ext, z0: -ext, nx: n, nz: n, cell, heights: data, kind });
      },
      set(v) {
        g = v;
      },
    });
  }
  return o;
}
