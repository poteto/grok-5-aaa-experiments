export function buildOuter(c, base, I, box, CH = 32) {
  const nx = c.nx,
    ny = c.ny;
  const ncx = Math.ceil((nx - 1) / CH),
    ncy = Math.ceil((ny - 1) / CH);
  const inBox = (i, j) => i >= box[0] && i < box[2] && j >= box[1] && j < box[3];
  const count = new Int32Array(ncx * ncy),
    cid = new Int32Array(I.length / 3);
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      e = I[t + 2],
      i0 = Math.min(a % nx, b % nx, e % nx),
      j0 = (Math.min(a, b, e) / nx) | 0;
    if (inBox(i0, j0)) {
      cid[t / 3] = -1;
      continue;
    }
    const q = ((j0 / CH) | 0) * ncx + ((i0 / CH) | 0);
    cid[t / 3] = q;
    count[q] += 3;
    total += 3;
  }
  if (!total) return null;
  let flip = false;
  {
    const a = I[0],
      b = I[1],
      e = I[2];
    const ux = (b % nx) - (a % nx),
      uy = ((b / nx) | 0) - ((a / nx) | 0),
      vx = (e % nx) - (a % nx),
      vy = ((e / nx) | 0) - ((a / nx) | 0);
    flip = ux * vy - uy * vx < 0;
  }
  const start = new Int32Array(ncx * ncy + 1);
  for (let q = 0; q < ncx * ncy; q++) start[q + 1] = start[q] + count[q];
  const fine = new Uint32Array(total),
    fill = start.slice(0, -1);
  for (let t = 0; t < cid.length; t++) {
    const q = cid[t];
    if (q < 0) continue;
    const o = fill[q];
    fine[o] = I[t * 3];
    fine[o + 1] = I[t * 3 + 1];
    fine[o + 2] = I[t * 3 + 2];
    fill[q] += 3;
  }
  const extra = [],
    chunks = [];
  const H = base.H,
    NR = base.NR;
  const coarse = (x0, y0, x1, y1, s) => {
    const out = [],
      id = (i, j) => j * nx + i;
    const tri = (a, b, d) => {
      if (flip) out.push(a, d, b);
      else out.push(a, b, d);
    };
    const ix0 = x0 + s,
      iy0 = y0 + s,
      ix1 = x1 - s,
      iy1 = y1 - s;
    for (let j = iy0; j < iy1; j += s)
      for (let i = ix0; i < ix1; i += s) {
        const p = id(i, j),
          q = id(i + s, j),
          r = id(i, j + s),
          t = id(i + s, j + s);
        if (Math.abs(H[p] - H[t]) < Math.abs(H[q] - H[r])) {
          tri(p, q, t);
          tri(p, t, r);
        } else {
          tri(p, q, r);
          tri(q, t, r);
        }
      }
    const ring = (ax, ay, bx, by, st) => {
      const r = [];
      for (let i = ax; i < bx; i += st) r.push([i, ay]);
      for (let j = ay; j < by; j += st) r.push([bx, j]);
      for (let i = bx; i > ax; i -= st) r.push([i, by]);
      for (let j = by; j > ay; j -= st) r.push([ax, j]);
      r.push([ax, ay]);
      return r;
    };
    const O = ring(x0, y0, x1, y1, 1),
      N = ring(ix0, iy0, ix1, iy1, s);
    const par = (r, ax, ay, bx, by) =>
      r.map(([i, j], k) => {
        const w = bx - ax,
          h = by - ay;
        if (k === r.length - 1) return 4;
        if (j === ay && i < bx) return (i - ax) / w;
        if (i === bx && j < by) return 1 + (j - ay) / h;
        if (j === by && i > ax) return 2 + (bx - i) / w;
        return 3 + (by - j) / h;
      });
    const po = par(O, x0, y0, x1, y1),
      pn = par(N, ix0, iy0, ix1, iy1);
    let a = 0,
      b = 0;
    while (a < O.length - 1 || b < N.length - 1) {
      const A = id(...O[a]),
        B = id(...N[b]);
      if (b === N.length - 1 || (a < O.length - 1 && po[a + 1] <= pn[b + 1])) {
        tri(A, id(...O[a + 1]), B);
        a++;
      } else {
        tri(A, id(...N[b + 1]), B);
        b++;
      }
    }
    return out;
  };
  const deviation = (x0, y0, x1, y1, s) => {
    let sq = 0,
      mx = 0,
      n = 0,
      nd = 0;
    for (let j = y0; j < y1; j += s)
      for (let i = x0; i < x1; i += s) {
        const p = j * nx + i,
          h00 = H[p],
          h10 = H[p + s],
          h01 = H[p + s * nx],
          h11 = H[p + s * nx + s];
        for (let v = 0; v < s; v++)
          for (let u = 0; u < s; u++) {
            if (!u && !v) continue;
            const k = p + v * nx + u,
              fu = u / s,
              fv = v / s;
            const e = Math.abs(H[k] - ((h00 * (1 - fu) + h10 * fu) * (1 - fv) + (h01 * (1 - fu) + h11 * fu) * fv));
            sq += e * e;
            if (e > mx) mx = e;
            n++;
            nd += 1 - (NR[k * 3] * NR[p * 3] + NR[k * 3 + 1] * NR[p * 3 + 1] + NR[k * 3 + 2] * NR[p * 3 + 2]);
          }
      }
    return { rms: Math.sqrt(sq / n), max: mx, nd: nd / n };
  };
  let off = total;
  for (let q = 0; q < ncx * ncy; q++) {
    if (!count[q]) continue;
    const x0 = (q % ncx) * CH,
      y0 = ((q / ncx) | 0) * CH,
      x1 = Math.min(nx - 1, x0 + CH),
      y1 = Math.min(ny - 1, y0 + CH);
    let lo = 1e9,
      hi = -1e9;
    for (let t = start[q]; t < start[q + 1]; t += 3) {
      const h = H[fine[t]];
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    const bb = [1e9, lo - 0.1, 1e9, -1e9, hi + 0.1, -1e9];
    for (const [i, j] of [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ]) {
      const w = c.toWorld(i, j);
      bb[0] = Math.min(bb[0], w[0]);
      bb[3] = Math.max(bb[3], w[0]);
      bb[2] = Math.min(bb[2], w[1]);
      bb[5] = Math.max(bb[5], w[1]);
    }
    const lv = [{ first: start[q], n: count[q], err: 0 }];
    if (count[q] === CH * CH * 6) {
      const cm = c.cell(x0, y0),
        sp = Math.sqrt(cm[0] * cm[1]);
      let prev = 0;
      for (const s of [2, 4]) {
        const d = deviation(x0, y0, x1, y1, s);
        const err = Math.max(
          prev * 1.5,
          Math.min(
            Math.max(Math.min(d.max, Math.max(d.rms * 1.5, d.max * 0.25)), Math.sqrt(Math.max(d.nd, 0)) * sp * s * 0.5),
            sp * s * 0.3,
          ),
          sp * s * 0.1,
        );
        prev = err;
        const l = Uint32Array.from(coarse(x0, y0, x1, y1, s)),
          L_ = { first: 0, n: l.length, err, l };
        (extra[lv.length] ||= []).push(L_);
        lv.push(L_);
      }
    }
    chunks.push({ bb, lv });
  }
  for (const g of extra)
    if (g)
      for (const L_ of g) {
        L_.first = off;
        off += L_.n;
      }
  const all = new Uint32Array(off);
  all.set(fine);
  for (const g of extra)
    if (g)
      for (const L_ of g) {
        all.set(L_.l, L_.first);
        L_.l = null;
      }
  return { indices: all, chunks, total: total / 3 };
}
