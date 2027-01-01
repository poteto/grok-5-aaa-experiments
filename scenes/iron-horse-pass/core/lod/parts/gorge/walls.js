//
//

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
export const refAt = (c, x, y) => {
  x = cl(x, 0, c.n - 1.001);
  y = cl(y, 0, c.ny - 1.001);
  const i = x | 0,
    j = y | 0,
    u = x - i,
    v = y - j,
    k = j * c.n + i,
    r = c.ref;
  return (r[k] * (1 - u) + r[k + 1] * u) * (1 - v) + (r[k + c.n] * (1 - u) + r[k + c.n + 1] * u) * v;
};
export const depthAt = (S, c, Wl, x, y) =>
  Math.max(0.3, refAt(c, x, y) + c.gain * S.at(Wl.u0 + cl(x, 0.15, c.n - 1.15), Wl.v0 + cl(y, 0.15, Wl.h - 0.15), 1));

//
export function findWalls(S, pc, FR) {
  const n = pc.pos.length / 3,
    of = new Int8Array(n).fill(-1),
    W = [],
    GW = Math.ceil(S.Wm) + 1,
    GH = Math.ceil(S.Hm) + 1,
    cell = new Int8Array(GW * GH).fill(-1);
  for (const c of S.crag) {
    const K = FR.WALLS.find((w) => w.name === c.name && !c.join);
    const Wl = K
      ? { ...K }
      : c.u0 !== undefined && c.v0 !== undefined
        ? { name: c.name, u0: c.u0, v0: c.v0, h: c.ny - 1, y0: c.y0, found: true }
        : null;
    if (!Wl || !c.ref || !c.span || c.n < 8) continue;
    const id = W.length;
    W.push({ c, Wl, vs: [] });
    for (let j = Math.floor(Wl.v0); j <= Math.min(GH - 1, Wl.v0 + Wl.h); j++)
      for (let i = Math.floor(Wl.u0); i <= Math.min(GW - 1, Wl.u0 + c.n - 1); i++)
        if (cell[j * GW + i] < 0) cell[j * GW + i] = id;
  }
  for (let v = 0; v < n; v++) {
    const i = Math.floor(pc.uv[v * 2]),
      j = Math.floor(pc.uv[v * 2 + 1]);
    if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
    const id = cell[j * GW + i];
    if (id >= 0) W[id].vs.push(v);
  }
  for (const [id, w] of W.entries()) {
    const { c, Wl, vs } = w,
      nc = c.n,
      nr = Math.ceil(Wl.h) + 1;
    w.built = new Uint8Array(nc * nr);
    w.wet = new Float32Array(nc * nr);
    if (vs.length < 200) {
      w.none = true;
      continue;
    }
    const P = pc.pos,
      U = pc.uv;
    if (Wl.found && Wl.y0 === undefined) {
      const s = [];
      for (let q = 0; q < vs.length; q += Math.max(1, vs.length >> 8)) {
        const v = vs[q];
        s.push(P[v * 3 + 1] - (U[v * 2 + 1] - Wl.v0));
      }
      s.sort((a, b) => a - b);
      Wl.y0 = s[s.length >> 1];
    }
    //
    let mine = vs.filter((v) => Math.abs(P[v * 3 + 1] - (U[v * 2 + 1] - Wl.v0) - Wl.y0) < 0.3);
    if (mine.length < vs.length * 0.3) mine = vs;
    if (Wl.found) {
      if (mine.length < 200) {
        w.none = true;
        continue;
      }
      const A = new Float64Array(nc * 5);
      for (const v of mine) {
        const x = U[v * 2] - Wl.u0,
          y = U[v * 2 + 1] - Wl.v0,
          i = cl(Math.round(x), 0, nc - 1);
        if (Math.abs(x - i) > 0.13) continue;
        let nx = pc.dir[v * 2],
          nz = pc.dir[v * 2 + 1];
        const l = Math.hypot(nx, nz) || 1;
        nx /= l;
        nz /= l;
        const d = depthAt(S, c, Wl, x, y),
          o = i * 5;
        A[o] += P[v * 3] - nx * d;
        A[o + 1] += P[v * 3 + 2] - nz * d;
        A[o + 2] += nx;
        A[o + 3] += nz;
        A[o + 4]++;
      }
      const col = [];
      for (let i = 0; i < nc; i++) if (A[i * 5 + 4]) col.push(i);
      if (col.length < 4) {
        w.none = true;
        continue;
      }
      const at = (i, q) => A[i * 5 + q] / A[i * 5 + 4],
        m = Math.round((nc - 1) / 0.25) + 1,
        Fr = {
          n: m,
          step: 0.25,
          len: nc - 1,
          X: new Float32Array(m),
          Z: new Float32Array(m),
          NX: new Float32Array(m),
          NZ: new Float32Array(m),
        };
      for (let k = 0, s = 0; k < m; k++) {
        const x = k * 0.25;
        while (s < col.length - 2 && col[s + 1] < x) s++;
        const a = col[s],
          b = col[s + 1],
          t = (x - a) / (b - a),
          L = (q) => at(a, q) + (at(b, q) - at(a, q)) * t;
        Fr.X[k] = L(0);
        Fr.Z[k] = L(1);
        const nx = L(2),
          nz = L(3),
          l = Math.hypot(nx, nz) || 1;
        Fr.NX[k] = nx / l;
        Fr.NZ[k] = nz / l;
      }
      w.Fr = Fr;
    } else w.Fr = FR.frameOf(Wl, 0.25);
    for (const v of mine) {
      of[v] = id;
      const i = cl(Math.round(U[v * 2] - Wl.u0), 0, nc - 1),
        j = cl(Math.round(U[v * 2 + 1] - Wl.v0), 0, nr - 1),
        k = j * nc + i;
      w.built[k] = 1;
      w.wet[k] = Math.max(w.wet[k], pc.lit[v * 4 + 3] / 255);
    }
    //
    const span = Float32Array.from(c.span);
    for (let i = 0; i < nc; i++) {
      let lo = -1,
        hi = -1;
      for (let j = 0; j < nr; j++)
        if (w.built[j * nc + i]) {
          if (lo < 0) lo = j;
          hi = j;
        }
      if (lo < 0) {
        if (i > 0 && i < nc - 1) span[i * 2 + 1] = span[i * 2];
        continue;
      }
      if (lo > span[i * 2] + 1) span[i * 2] = lo;
      if (hi < span[i * 2 + 1] - 1) span[i * 2 + 1] = hi;
    }
    w.c = { ...c, span };
    w.vs = null;
  }
  return { W, of };
}
