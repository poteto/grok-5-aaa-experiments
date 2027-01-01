export const RING = { cells: 96, spacing: 0.125, levels: 14, block: 12, coarse: 12 };

export function buildRings() {
  const M = RING.cells,
    V = M + 1,
    B = RING.block,
    C = RING.coarse;
  const verts = new Float32Array(V * V * 2);
  for (let j = 0; j < V; j++)
    for (let i = 0; i < V; i++) {
      verts[(j * V + i) * 2] = i - M / 2;
      verts[(j * V + i) * 2 + 1] = j - M / 2;
    }
  const idx = [],
    sets = [];
  const id = (i, j) => j * V + i;
  const quad = (i, j, w, h) => {
    const a = id(i, j),
      b = a + w,
      c = a + V * h,
      d = c + w;
    if ((i + j) & 1) idx.push(a, c, b, b, c, d);
    else idx.push(a, c, d, a, d, b);
  };
  const cut = (p, q, step) => {
    const o = [p];
    if (step <= 2) {
      for (let k = p + 1; k < q; k++) if (k % step === 0) o.push(k);
    } else {
      const n = Math.max(1, Math.round((q - p) / step));
      for (let k = 1; k < n; k++) o.push(p + Math.round(((q - p) * k) / n));
    }
    o.push(q);
    return o;
  };
  const strip = (O, I, flip) => {
    const tri = (a, b, c) => (flip ? idx.push(a, c, b) : idx.push(a, b, c));
    let o = 0,
      n = 0;
    const no = O.length - 1,
      ni = I.length - 1;
    while (o < no || n < ni) {
      if (n >= ni || (o < no && (o + 0.5) / no <= (n + 0.5) / ni)) {
        tri(O[o], I[n], O[o + 1]);
        o++;
      } else {
        tri(O[o], I[n], I[n + 1]);
        n++;
      }
    }
  };
  const lines = (h) => {
    const out = [0];
    const span = (a, b) => {
      const n = Math.max(1, Math.round((b - a) / B));
      for (let k = 1; k < n; k++) out.push(2 * Math.round((a + ((b - a) * k) / n) / 2));
      out.push(b);
    };
    if (h < 0) span(0, M);
    else {
      span(0, h);
      span(h, h + M / 2);
      span(h + M / 2, M);
    }
    return out;
  };
  const emit = (hx, hz) => {
    const X = lines(hx),
      Z = lines(hz),
      nx = X.length - 1,
      nz = Z.length - 1,
      blocks = [],
      grid = new Int32Array(nx * nz).fill(-1);
    for (let bj = 0; bj < nz; bj++)
      for (let bi = 0; bi < nx; bi++) {
        const i = X[bi],
          j = Z[bj];
        if (hx >= 0 && i >= hx && i < hx + M / 2 && j >= hz && j < hz + M / 2) continue;
        grid[bj * nx + bi] = blocks.length;
        blocks.push({ i, j, bi, bj, w: X[bi + 1] - i, h: Z[bj + 1] - j, x: i - M / 2, z: j - M / 2 });
      }
    const at = (bi, bj) =>
      bi < 0 || bj < 0 || bi >= nx || bj >= nz ? -1 : grid[bj * nx + bi] < 0 ? -2 : grid[bj * nx + bi];
    for (const o of blocks) o.nb = [at(o.bi, o.bj - 1), at(o.bi, o.bj + 1), at(o.bi - 1, o.bj), at(o.bi + 1, o.bj)];
    for (const o of blocks) {
      o.fine = idx.length;
      for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) quad(o.i + i, o.j + j, 1, 1);
      o.fineN = idx.length - o.fine;
      o.coarse = new Uint32Array(16);
      o.coarseN = new Uint32Array(16);
      o.free = o.nb.reduce((m, n, k) => (n >= 0 ? m | (1 << k) : m), 0);
    }
    for (let mask = 0; mask < 16; mask++)
      for (const o of blocks) {
        const key = mask & o.free;
        if (key !== mask) {
          o.coarse[mask] = o.coarse[key];
          o.coarseN[mask] = o.coarseN[key];
          continue;
        }
        o.coarse[mask] = idx.length;
        const st = o.nb.map((n, k) => (n === -1 ? 2 : n === -2 ? 1 : mask & (1 << k) ? 1 : C));
        const i0 = o.i,
          j0 = o.j,
          i1 = i0 + o.w,
          j1 = j0 + o.h;
        const grid4 = (a0, b0, a1, b1) => {
          const cx = cut(a0, a1, C),
            cz = cut(b0, b1, C);
          for (let j = 0; j < cz.length - 1; j++)
            for (let i = 0; i < cx.length - 1; i++) quad(cx[i], cz[j], cx[i + 1] - cx[i], cz[j + 1] - cz[j]);
        };
        if (st.every((s) => s === C)) grid4(i0, j0, i1, j1);
        else {
          const r = 2,
            a0 = i0 + r,
            a1 = i1 - r,
            b0 = j0 + r,
            b1 = j1 - r;
          const cx = cut(a0, a1, C),
            cz = cut(b0, b1, C);
          strip(
            cut(i0, i1, st[0]).map((k) => id(k, j0)),
            cx.map((k) => id(k, b0)),
            false,
          );
          strip(
            cut(i0, i1, st[1]).map((k) => id(k, j1)),
            cx.map((k) => id(k, b1)),
            true,
          );
          strip(
            cut(j0, j1, st[2]).map((k) => id(i0, k)),
            cz.map((k) => id(a0, k)),
            true,
          );
          strip(
            cut(j0, j1, st[3]).map((k) => id(i1, k)),
            cz.map((k) => id(a1, k)),
            false,
          );
          grid4(a0, b0, a1, b1);
        }
        o.coarseN[mask] = idx.length - o.coarse[mask];
      }
    sets.push(blocks);
  };
  emit(-1, -1);
  for (let oz = 0; oz < 2; oz++) for (let ox = 0; ox < 2; ox++) emit(M / 4 + ox, M / 4 + oz);
  return { verts, indices: new Uint32Array(idx), sets };
}

export function placeRings(x, z, base, out, off = 0) {
  const pick = [];
  for (let l = 0; l < RING.levels; l++) {
    const s = RING.spacing * 2 ** (l + base),
      q = 2 * s,
      o = off + l * 4;
    out[o] = Math.floor(x / q) * q;
    out[o + 1] = Math.floor(z / q) * q;
    out[o + 2] = s;
    out[o + 3] = l;
    if (l === 0) pick.push(0);
    else pick.push(1 + Math.round((out[o - 4] - out[o]) / s) + 2 * Math.round((out[o - 3] - out[o + 1]) / s));
  }
  return pick;
}

export function reliefMask(fld, reach, spots = []) {
  const N = fld.N,
    W = N + 1,
    cell = fld.ext / N,
    S = new Int32Array(W * W);
  for (let j = 0; j < N; j++) {
    let row = 0;
    for (let i = 0; i < N; i++) {
      const d = fld.data[(j * N + i) * 4 + 1];
      let on = Math.abs(d) < reach;
      if (!on && Math.abs(d) < 32)
        for (const [x, z, r] of spots)
          if (Math.hypot(fld.x0 + (i + 0.5) * cell - x, fld.z0 + (j + 0.5) * cell - z) < r + cell) {
            on = true;
            break;
          }
      row += on ? 1 : 0;
      S[(j + 1) * W + i + 1] = S[j * W + i + 1] + row;
    }
  }
  const x1f = fld.x0 + fld.ext,
    z1f = fld.z0 + fld.ext;
  return (x0, z0, x1, z1) => {
    if (x0 < fld.x0 || z0 < fld.z0 || x1 > x1f || z1 > z1f) {
      const cl = (v, a, b) => Math.min(b - cell, Math.max(a, v));
      if (x1 < fld.x0 - 80 || z1 < fld.z0 - 80 || x0 > x1f + 80 || z0 > z1f + 80) return false;
      x0 = cl(x0, fld.x0, x1f);
      x1 = cl(x1, fld.x0, x1f);
      z0 = cl(z0, fld.z0, z1f);
      z1 = cl(z1, fld.z0, z1f);
    }
    const i0 = Math.max(0, Math.floor((x0 - fld.x0) / cell) - 1),
      j0 = Math.max(0, Math.floor((z0 - fld.z0) / cell) - 1);
    const i1 = Math.min(N, Math.ceil((x1 - fld.x0) / cell) + 1),
      j1 = Math.min(N, Math.ceil((z1 - fld.z0) / cell) + 1);
    return S[j1 * W + i1] - S[j0 * W + i1] - S[j1 * W + i0] + S[j0 * W + i0] > 0;
  };
}

const kind = new Uint8Array(256);

export function selectBlocks(mesh, pick, U, off, planes, cam, moves, list) {
  let n = 0;
  for (let l = 0; l < RING.levels; l++) {
    const o = off + l * 4,
      cx = U[o],
      cz = U[o + 1],
      s = U[o + 2];
    if (s > 600) break;
    const blocks = mesh.sets[pick[l]];
    for (let q = 0; q < blocks.length; q++) {
      const b = blocks[q];
      const x0 = cx + b.x * s,
        z0 = cz + b.z * s,
        w = b.w * s,
        h = b.h * s;
      if (planes) {
        const mx = x0 + w / 2,
          mz = z0 + h / 2,
          rx = w / 2 + s,
          rz = h / 2 + s;
        const far = Math.hypot(mx - cam[0], mz - cam[2]) + rx + rz;
        const drop = (far * far) / 1.2742e7,
          my = -drop / 2,
          ry = drop / 2 + 1 + far * 0.005;
        let out = false;
        for (let k = 0; k < planes.length; k++) {
          const p = planes[k];
          if (
            p[0] * mx + p[1] * my + p[2] * mz + p[3] <
            -(rx * Math.abs(p[0]) + rz * Math.abs(p[2]) + ry * Math.abs(p[1]))
          ) {
            out = true;
            break;
          }
        }
        if (out) {
          kind[q] = 0;
          continue;
        }
      }
      kind[q] = !moves || (s < 3 && moves(x0 - s, z0 - s, x0 + w + s, z0 + h + s)) ? 1 : 2;
    }
    for (let want = 1; want <= 2; want++)
      for (let q = 0; q < blocks.length; q++) {
        if (kind[q] !== want) continue;
        const b = blocks[q];
        let first = b.fine,
          cnt = b.fineN;
        if (want === 2) {
          let m = 0;
          for (let k = 0; k < 4; k++) if (b.nb[k] >= 0 && kind[b.nb[k]] === 1) m |= 1 << k;
          first = b.coarse[m];
          cnt = b.coarseN[m];
        }
        if (n && list[n - 1] === l && list[n - 3] + list[n - 2] === first) list[n - 2] += cnt;
        else {
          list[n++] = first;
          list[n++] = cnt;
          list[n++] = l;
        }
      }
  }
  return n;
}
