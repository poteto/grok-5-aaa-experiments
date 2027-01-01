export const CLIP_M = 128;
export const CLIP_S0 = 1 / 32;
export const CLIP_LEVELS = 9;

export const CLIP_TILE = 16;
export function buildClipmapGrids() {
  const M = CLIP_M,
    T = CLIP_TILE,
    NT = M / T;
  const verts = new Float32Array((M + 1) * (M + 1) * 2);
  for (let j = 0; j <= M; j++)
    for (let i = 0; i <= M; i++) {
      const o = (j * (M + 1) + i) * 2;
      verts[o] = i;
      verts[o + 1] = j;
    }
  const idx = [];
  const ranges = {};
  const emit = (hole) => {
    const tiles = [];
    for (let tj = 0; tj < NT; tj++)
      for (let ti = 0; ti < NT; ti++) {
        const first = idx.length;
        for (let j = tj * T; j < tj * T + T; j++)
          for (let i = ti * T; i < ti * T + T; i++) {
            if (hole && i >= hole[0] && i < hole[0] + M / 2 && j >= hole[1] && j < hole[1] + M / 2) continue;
            const a = j * (M + 1) + i,
              b = a + 1,
              c = a + M + 1,
              d = c + 1;
            idx.push(a, c, d, a, d, b);
          }
        if (idx.length > first)
          tiles.push({ first, count: idx.length - first, i0: ti * T, j0: tj * T, i1: ti * T + T, j1: tj * T + T });
      }
    return tiles;
  };
  ranges.full = emit(null);
  for (let oy = -1; oy <= 1; oy++)
    for (let ox = -1; ox <= 1; ox++) ranges[`${ox},${oy}`] = emit([M / 4 + ox, M / 4 + oy]);
  return { verts, indices: new Uint32Array(idx), ranges };
}

export function placeLevels(camX, camZ, out) {
  const M = CLIP_M;
  let prev = null;
  for (let l = 0; l < CLIP_LEVELS; l++) {
    const s = CLIP_S0 * 2 ** l;
    const snap = s * 2;
    const cx = Math.round(camX / snap) * snap,
      cz = Math.round(camZ / snap) * snap;
    const ox = cx - (M / 2) * s,
      oz = cz - (M / 2) * s;
    const L = out[l] || (out[l] = {});
    L.ox = ox;
    L.oz = oz;
    L.s = s;
    L.l = l;
    if (prev) {
      const hx = Math.round((prev.ox - ox) / s) - M / 4,
        hz = Math.round((prev.oz - oz) / s) - M / 4;
      L.hole = `${hx},${hz}`;
    } else L.hole = 'full';
    prev = L;
  }
  return out;
}
