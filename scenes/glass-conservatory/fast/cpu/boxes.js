const inBox = (b, x, y, z) => x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5];
const GRIDS = new WeakMap();
const N = 24;

function gridOf(L) {
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const { box: b } of L) {
    if (!(Number.isFinite(b[0]) && Number.isFinite(b[2]) && Number.isFinite(b[3]) && Number.isFinite(b[5])))
      return { n: L.length, plain: true };
    if (b[0] < x0) x0 = b[0];
    if (b[2] < z0) z0 = b[2];
    if (b[3] > x1) x1 = b[3];
    if (b[5] > z1) z1 = b[5];
  }
  if (!(x1 > x0 && z1 > z0)) return { n: L.length, plain: true };
  const sx = N / (x1 - x0),
    sz = N / (z1 - z0),
    cells = new Array(N * N).fill(null);
  const at = (v) => (v < 0 ? 0 : v >= N ? N - 1 : Math.floor(v));
  for (const q of L) {
    const b = q.box,
      i0 = at((b[0] - x0) * sx),
      i1 = at((b[3] - x0) * sx),
      j0 = at((b[2] - z0) * sz),
      j1 = at((b[5] - z0) * sz);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (cells[j * N + i] ||= []).push(q);
  }
  return { n: L.length, x0, z0, x1, z1, sx, sz, cells };
}

export function anyIn(L, x, y, z) {
  if (L.length > 12) {
    let G = GRIDS.get(L);
    if (!G || G.n !== L.length) GRIDS.set(L, (G = gridOf(L)));
    if (!G.plain) {
      if (!(x >= G.x0 && z >= G.z0 && x <= G.x1 && z <= G.z1)) return false;
      let i = Math.floor((x - G.x0) * G.sx),
        j = Math.floor((z - G.z0) * G.sz);
      if (i >= N) i = N - 1;
      if (j >= N) j = N - 1;
      const C = G.cells[j * N + i];
      if (!C) return false;
      for (let k = 0; k < C.length; k++) {
        const q = C[k];
        if (inBox(q.box, x, y, z) && q.in(x, y, z)) return true;
      }
      return false;
    }
  }
  for (let i = 0; i < L.length; i++) if (inBox(L[i].box, x, y, z) && L[i].in(x, y, z)) return true;
  return false;
}
