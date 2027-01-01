export const BODY_LOD = { px: 1.2, ratio: 0.5, levels: 4, minTris: 20000 };

export function makeBodyLod(E, mesh, idx, preCpu) {
  const g = E.g,
    full = { buf: null, n: idx.length, err: 0, tris: idx.length / 3 };
  const api = {
    cur: full,
    levels: [full],
    ms: 0,
    pick() {
      return full;
    },
    dispose() {},
  };
  const build = E.perf?.buildLods;
  if (
    typeof build !== 'function' ||
    !mesh ||
    !mesh.attr0 ||
    mesh.index.length / 3 < BODY_LOD.minTris ||
    E.ctx?.options?.noBodyLod
  )
    return api;
  const t0 = performance.now();
  try {
    if (preCpu?.levels) {
      for (const L of preCpu.levels)
        api.levels.push({
          idx: L.idx,
          buf: g.buf(L.n * 4, GPUBufferUsage.INDEX, L.idx),
          n: L.n,
          err: L.err,
          tris: L.tris,
        });
    } else {
      const n = mesh.count,
        P = mesh.pos,
        A = mesh.attr0,
        attrs = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        attrs[i * 4] = A[i * 4];
        attrs[i * 4 + 1] = A[i * 4 + 1];
        attrs[i * 4 + 2] = mesh.attr2 ? mesh.attr2[i * 4 + 2] : 0;
        attrs[i * 4 + 3] = i;
      }
      const chain = build(
        { positions: P, normals: mesh.nrm, attrs, indices: mesh.index },
        { maxLods: BODY_LOD.levels, ratio: BODY_LOD.ratio, lockBorder: true },
      );
      const rest = idx.subarray(mesh.index.length),
        out = new Uint32Array(idx.length);
      for (const L of chain.slice(1)) {
        if (!L.attrs || !(L.error > 0) || L.indices.length >= mesh.index.length) break;
        const m = L.attrs.length / 4,
          map = new Uint32Array(m);
        for (let i = 0; i < m; i++) {
          const s = Math.round(L.attrs[i * 4 + 3]);
          if (
            !(s >= 0 && s < n) ||
            Math.abs(P[s * 3] - L.positions[i * 3]) > 1e-4 ||
            Math.abs(P[s * 3 + 2] - L.positions[i * 3 + 2]) > 1e-4
          )
            throw new Error('level does not map back');
          map[i] = s;
        }
        for (let i = 0; i < L.indices.length; i++) out[i] = map[L.indices[i]];
        out.set(rest, L.indices.length);
        const k = L.indices.length + rest.length;
        api.levels.push({
          idx: out.slice(0, k),
          buf: g.buf(k * 4, GPUBufferUsage.INDEX, out.subarray(0, k)),
          n: k,
          err: L.error,
          tris: k / 3,
        });
      }
    }
  } catch (e) {
    console.warn('creature: no body levels:', e.message);
    api.levels.slice(1).forEach((l) => l.buf.destroy());
    api.levels.length = 1;
  }
  api.ms = preCpu?.levels ? preCpu.ms : Math.round(performance.now() - t0);
  api.pick = (f) => {
    const b = E.creature?.bounds,
      cam = f?.cam,
      T = f?.T || E.T;
    api.cur = full;
    if (!b || !cam || !T) return full;
    const e = cam.eye,
      c = b.center,
      d = Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]);
    const allow = (BODY_LOD.px * d * 2 * cam.ty) / Math.max(T.h, (T.outH || T.h) * 0.95);
    for (let i = 1; i < api.levels.length && api.levels[i].err <= allow; i++) api.cur = api.levels[i];
    return api.cur;
  };
  api.dispose = () => api.levels.forEach((l) => l.buf?.destroy());
  return api;
}
