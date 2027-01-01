const DIR = '../../focus/surfaces/nave/lead/paver/';

export async function floor(E, parts) {
  const out = new Map(),
    st = E.naveBrickPaver;
  if (!st || E.genOpts?.draft) return out;
  const p = parts.find(
    (q) => q?.name === 'arch-wing-pave' && q.geometry?.uv && q.geometry.index?.length && !q.instances,
  );
  if (!p || (E.naveK?.paver?.strength?.() ?? 1) <= 0.01) return out;
  let got;
  out.set(p, null);
  try {
    const [MS, M, { TABLE }] = await Promise.all(['mesh.js', 'model.js', 'table.js'].map((f) => import(DIR + f)));
    out.set(p, () => {
      if (got !== undefined) return got;
      try {
        const g = p.geometry,
          S = MS.survey(g);
        if (!S.cells.size) return (got = null);
        const T = M.decode(TABLE, st.depth),
          R = MS.moved(g, S, T, MS.bedOf(T, S), st.joint).geometry;
        const P = g.position.slice(),
          I = g.index,
          J = R.index,
          Q = R.position;
        let k = 0;
        for (let t = 0; t < S.mine.length; t++)
          if (S.mine[t]) for (let c = 0; c < 3; c++, k++) P[I[t * 3 + c] * 3 + 1] = Q[J[k] * 3 + 1];
        return (got = { ...g, position: P });
      } catch (e) {
        console.warn('j8 floor: ' + e);
        return (got = null);
      }
    });
  } catch (e) {
    out.delete(p);
  }
  return out;
}
