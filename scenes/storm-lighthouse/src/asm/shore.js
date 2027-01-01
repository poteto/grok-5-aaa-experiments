import { H } from './ground.js';
const n = 512,
  ext = 128,
  k = n / (2 * ext);
export const asmShore = (host) => (x, z) => {
  const i = Math.floor((x + ext) * k),
    j = Math.floor((z + ext) * k);
  return i >= 0 && j >= 0 && i < n && j < n ? H[j * n + i] * 0.01 : host(x, z);
};
export function asmFollow(ctx, st) {
  const G = st?.ground,
    T = st?.top;
  if (!G?.data || G.n !== n || Math.abs(G.ext - ext) > 1e-3) return;
  const g = Float32Array.from(H, (v) => v * 0.01),
    t = new Float32Array(g.length);
  for (let i = 0; i < g.length; i++) t[i] = T?.data && T.data[i] > G.data[i] + 0.05 ? Math.max(g[i], T.data[i]) : g[i];
  const grid = (data, old) => ({
    ...old,
    n,
    ext,
    data,
    at(x, z) {
      const i = Math.floor((x + ext) * k),
        j = Math.floor((z + ext) * k);
      return i >= 0 && j >= 0 && i < n && j < n ? data[j * n + i] : old.at(x, z);
    },
  });
  const ground = grid(g, G),
    top = grid(t, T || G);
  st.hostGround = G;
  st.hostTop = T;
  st.ground = ground;
  st.top = top;
  if (ctx.services.world) ctx.services.world.height = (x, z) => top.at(x, z);
  const C = st.collision;
  if (C) {
    const height = (x, z) => top.at(x, z);
    const c = {
      ...Object.fromEntries(
        Object.entries(Object.getOwnPropertyDescriptors(C))
          .filter(([, d]) => 'value' in d)
          .map(([q, d]) => [q, d.value]),
      ),
      height,
      sdf: (x, y, z) => y - height(x, z),
    };
    let made = null;
    Object.defineProperty(c, 'grid', {
      enumerable: true,
      configurable: true,
      set(v) {
        made = v;
      },
      get() {
        if (made) return made;
        let o = null;
        try {
          o = C.grid;
        } catch {}
        if (o?.heights) {
          const h = new Float32Array(o.nx * o.nz);
          for (let j = 0; j < o.nz; j++)
            for (let i = 0; i < o.nx; i++)
              h[j * o.nx + i] = ground.at(o.x0 + (i + 0.5) * o.cell, o.z0 + (j + 0.5) * o.cell);
          made = { ...o, heights: h };
        } else made = { x0: -ext, z0: -ext, nx: n, nz: n, cell: 1 / k, heights: g, kind: new Uint8Array(n * n) };
        return made;
      },
    });
    st.collision = c;
  }
}
