export const CH = 16;

export function decodeCells(src, n, levels) {
  const c = new Uint8Array(n * CH);
  for (let k = 0; k < CH; k++) {
    const b = k * n;
    let v = 0;
    for (const L of levels) {
      const rel = k === 1 || (k >= 2 && k < 6 && !L.tex);
      for (let i = L.c0, e = L.c0 + L.nc; i < e; i++) {
        v = ((rel ? c[i * CH] : v) + src[b + i]) & 255;
        c[i * CH + k] = v;
      }
    }
  }
  return c;
}

export function fill(H, occ, cm, cells, passes = 3) {
  const nb = H.bricks,
    N = nb * 64,
    core = new Uint8Array(N * 16),
    st = new Uint8Array(N);
  const tables = [],
    where = new Int32Array(nb * 4);
  let k = 0,
    ci = 0;
  H.levels.forEach((L, l) => {
    const [bx, by, bz] = L.b,
      T = new Int32Array(bx * by * bz).fill(-1);
    tables.push(T);
    for (let i = 0; i < T.length; i++) {
      const q = L.off + i;
      if (!(occ[q >> 3] & (128 >> (q & 7)))) continue;
      T[i] = k;
      where[k * 4] = i % bx;
      where[k * 4 + 1] = ((i / bx) | 0) % by;
      where[k * 4 + 2] = (i / (bx * by)) | 0;
      where[k * 4 + 3] = l;
      for (let c = 0; c < 64; c++)
        if (cm[k * 8 + (c >> 3)] & (1 << (c & 7))) {
          const o = (k * 64 + c) * 16,
            s = ci * CH;
          for (let j = 0; j < CH; j++) core[o + j] = cells[s + j];
          st[k * 64 + c] = 1;
          ci++;
        }
      k++;
    }
  });
  const D = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ],
    S = [1, 1, 4, 4, 16, 16];
  const nbr = new Int32Array(nb * 6).fill(-1);
  for (k = 0; k < nb; k++) {
    const [bx, by, bz] = H.levels[where[k * 4 + 3]].b,
      T = tables[where[k * 4 + 3]];
    for (let d = 0; d < 6; d++) {
      const x = where[k * 4] + D[d][0],
        y = where[k * 4 + 1] + D[d][1],
        z = where[k * 4 + 2] + D[d][2];
      if (x >= 0 && y >= 0 && z >= 0 && x < bx && y < by && z < bz) nbr[k * 6 + d] = T[x + bx * (y + by * z)];
    }
  }
  const inner = new Int8Array(64 * 6),
    cross = new Int8Array(64 * 6);
  for (let c = 0; c < 64; c++) {
    const p = [c & 3, (c >> 2) & 3, c >> 4];
    for (let d = 0; d < 6; d++) {
      const a = d >> 1,
        sg = d & 1 ? -1 : 1,
        v = p[a] + sg;
      if (v >= 0 && v < 4) {
        inner[c * 6 + d] = sg * S[d];
        cross[c * 6 + d] = 0;
      } else {
        inner[c * 6 + d] = 0;
        cross[c * 6 + d] = -sg * 3 * S[d];
      }
    }
  }
  let todo = new Int32Array(N),
    nt = 0;
  for (let i = 0; i < N; i++) if (!st[i]) todo[nt++] = i;
  const next = new Int32Array(nt),
    acc = new Int32Array(CH),
    nb6 = new Int32Array(6);
  for (let p = 1; p <= passes && nt; p++) {
    let nn = 0;
    for (let t = 0; t < nt; t++) {
      const i = todo[t],
        c = i & 63,
        b = i >> 6;
      let cnt = 0;
      for (let d = 0; d < 6; d++) {
        const o = inner[c * 6 + d];
        let j;
        if (o) j = i + o;
        else {
          const q = nbr[b * 6 + d];
          if (q < 0) continue;
          j = q * 64 + c + cross[c * 6 + d];
        }
        const s = st[j];
        if (s && s <= p) nb6[cnt++] = j * 16;
      }
      if (!cnt) {
        next[nn++] = i;
        continue;
      }
      const o = i * 16;
      if (cnt === 1) {
        const s = nb6[0];
        for (let j = 0; j < CH; j++) core[o + j] = core[s + j];
      } else {
        for (let j = 0; j < CH; j++) {
          let a = cnt >> 1;
          for (let m = 0; m < cnt; m++) a += core[nb6[m] + j];
          core[o + j] = (a / cnt) | 0;
        }
      }
      st[i] = p + 1;
    }
    todo.set(next.subarray(0, nn));
    nt = nn;
  }
  const mean = new Uint8Array(nb * CH),
    has = new Uint8Array(nb);
  for (k = 0; k < nb; k++) {
    acc.fill(0);
    let cnt = 0;
    for (let c = 0; c < 64; c++)
      if (st[k * 64 + c]) {
        cnt++;
        for (let j = 0; j < CH; j++) acc[j] += core[(k * 64 + c) * 16 + j];
      }
    if (cnt) {
      has[k] = 1;
      for (let j = 0; j < CH; j++) mean[k * CH + j] = (acc[j] / cnt) | 0;
    }
  }
  for (k = 0; k < nb; k++)
    if (!has[k])
      for (let d = 0; d < 6; d++) {
        const q = nbr[k * 6 + d];
        if (q >= 0 && has[q] === 1) {
          mean.copyWithin(k * CH, q * CH, q * CH + CH);
          has[k] = 2;
          break;
        }
      }
  for (let t = 0; t < nt; t++) {
    const i = todo[t],
      b = (i >> 6) * CH;
    for (let j = 0; j < CH; j++) core[i * 16 + j] = mean[b + j];
  }
  return { core, tables, where, has };
}

export function atlasOf(H, F, AW, AH, AD) {
  const W = AW * 20,
    Hh = AH * 5,
    P = AW * 5,
    out = new Uint32Array(W * Hh * AD * 5),
    src = new Uint32Array(F.core.buffer);
  const map = new Int32Array(8);
  for (let k = 0; k < H.bricks; k++) {
    const [bx, by, bz] = H.levels[F.where[k * 4 + 3]].b,
      T = F.tables[F.where[k * 4 + 3]],
      x0 = F.where[k * 4],
      y0 = F.where[k * 4 + 1],
      z0 = F.where[k * 4 + 2];
    const ax = k % AW,
      ay = ((k / AW) | 0) % AH,
      az = (k / (AW * AH)) | 0;
    for (let o = 0; o < 8; o++) {
      const x = x0 + (o & 1),
        y = y0 + ((o >> 1) & 1),
        z = z0 + (o >> 2);
      map[o] = x < bx && y < by && z < bz ? T[x + bx * (y + by * z)] : -1;
    }
    for (let z = 0; z < 5; z++)
      for (let y = 0; y < 5; y++) {
        let a = ((az * 5 + z) * Hh + ay * 5 + y) * W + ax * 5;
        for (let x = 0; x < 5; x++, a++) {
          const o = (x >> 2) | ((y >> 2) << 1) | ((z >> 2) << 2);
          let s;
          if (map[o] >= 0) s = map[o] * 64 + (x & 3) + (y & 3) * 4 + (z & 3) * 16;
          else s = k * 64 + (x > 3 ? 3 : x) + (y > 3 ? 3 : y) * 4 + (z > 3 ? 3 : z) * 16;
          s *= 4;
          out[a] = src[s];
          out[a + P] = src[s + 1];
          out[a + 2 * P] = src[s + 2];
          out[a + 3 * P] = src[s + 3];
        }
      }
  }
  return out;
}
