export const NB = 11;

export function makeGrid(n) {
  return {
    head: new Int32Array(1024),
    cnt: new Int32Array(1024),
    order: new Int32Array(n),
    cid: new Int32Array(n),
    Q: new Float64Array(n * 8),
    nx: 1,
    ny: 1,
    nz: 1,
    box: new Float64Array(4),
  };
}

export function buildGrid(G, n, cs, P, V, W) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < n * 3; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  let nx, ny, nz;
  for (;;) {
    nx = Math.floor((x1 - x0) / cs) + 1;
    ny = Math.floor((y1 - y0) / cs) + 1;
    nz = Math.floor((z1 - z0) / cs) + 1;
    if (nx * ny * nz <= 131072) break;
    cs *= 1.5;
  }
  const nc = nx * ny * nz;
  if (G.head.length < nc + 1) {
    G.head = new Int32Array(nc + 8192);
    G.cnt = new Int32Array(nc + 8192);
  }
  G.nx = nx;
  G.ny = ny;
  G.nz = nz;
  G.box[0] = x0;
  G.box[1] = y0;
  G.box[2] = z0;
  G.box[3] = cs;
  const { head, cnt, order, cid, Q } = G;
  const ics = 1 / cs;
  for (let c = 0; c <= nc; c++) head[c] = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.min(nx - 1, ((P[i * 3] - x0) * ics) | 0),
      b = Math.min(nz - 1, ((P[i * 3 + 2] - z0) * ics) | 0),
      c3 = Math.min(ny - 1, ((P[i * 3 + 1] - y0) * ics) | 0);
    const c = a + nx * (b + nz * c3);
    cid[i] = c;
    head[c + 1]++;
  }
  for (let c = 0; c < nc; c++) {
    head[c + 1] += head[c];
    cnt[c] = head[c];
  }
  for (let i = 0; i < n; i++) {
    const o = cnt[cid[i]]++,
      q = o * 8,
      j = i * 3;
    order[o] = i;
    Q[q] = P[j];
    Q[q + 1] = P[j + 1];
    Q[q + 2] = P[j + 2];
    Q[q + 3] = V[j];
    Q[q + 4] = V[j + 1];
    Q[q + 5] = V[j + 2];
    Q[q + 6] = W[i];
    Q[q + 7] = 0;
  }
}

export function neighbours(G, n, Rn, dsep, dmin, pers, wave, waveAtt, out, phase) {
  const { head, order, cid, Q, nx, ny, nz } = G;
  const R2 = Rn * Rn,
    iR2 = 1 / R2,
    dmin2 = dmin * dmin,
    idm = 1 / dmin;
  for (let o = 0; o < n; o++) {
    const i = order[o],
      q = o << 3;
    const px = Q[q],
      py = Q[q + 1],
      pz = Q[q + 2],
      vx = Q[q + 3],
      vz = Q[q + 5];
    const sp2 = vx * vx + vz * vz + 1e-6,
      isp = 1 / Math.sqrt(sp2),
      hx = vx * isp,
      hz = vz * isp;
    const c = cid[i],
      ci = c % nx,
      rest = (c - ci) / nx,
      cj = rest % nz,
      ck = (rest - cj) / nz;
    const ia = ci > 0 ? ci - 1 : 0,
      ib = ci < nx - 1 ? ci + 1 : nx - 1;
    const ja = cj > 0 ? cj - 1 : 0,
      jb = cj < nz - 1 ? cj + 1 : nz - 1;
    const ka = ck > 0 ? ck - 1 : 0,
      kb = ck < ny - 1 ? ck + 1 : ny - 1;
    let cand = 0;
    for (let k = ka; k <= kb; k++)
      for (let j = ja; j <= jb; j++) {
        const row = nx * (j + nz * k);
        cand += head[row + ib + 1] - head[row + ia];
      }
    const stride = cand > 60 ? 1 + ((cand / 40) | 0) : 1;
    const dS = dsep * pers[i] * (1 - 0.4 * wave[i]),
      idS = 1 / dS;
    let sx = 0,
      sy = 0,
      sz = 0,
      ax = 0,
      ay = 0,
      az = 0,
      aw = 1e-9,
      mx = 0,
      my = 0,
      mz = 0,
      nn = 0,
      wm = 0;
    const phaseOff = (o * 7 + phase * 3) % stride;
    const box = G.box,
      cs = box[3];
    const fx = px - box[0] - ci * cs,
      fy = py - box[1] - ck * cs,
      fz = pz - box[2] - cj * cs;
    for (let k = ka; k <= kb; k++)
      for (let j = ja; j <= jb; j++) {
        const row = nx * (j + nz * k),
          e0 = head[row + ia] << 3,
          e1 = head[row + ib + 1] << 3;
        const gy = k < ck ? fy : k > ck ? cs - fy : 0,
          gz = j < cj ? fz : j > cj ? cs - fz : 0;
        if (gy < dmin && gz < dmin) {
          const ca = head[row + (fx < dmin ? ia : ci)] << 3,
            cb = head[row + (fx > cs - dmin ? ib : ci) + 1] << 3;
          for (let r = ca; r < cb; r += 8) {
            const dx = Q[r] - px,
              dy = Q[r + 1] - py,
              dz = Q[r + 2] - pz,
              d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < dmin2 && r !== q) {
              const d = Math.sqrt(d2 + 1e-10),
                ww = ((1 - d * idm) * 1.6) / d;
              sx -= dx * ww;
              sy -= dy * ww;
              sz -= dz * ww;
            }
          }
        }
        for (let r = e0 + (phaseOff << 3) * (e1 - e0 > 24 ? 1 : 0); r < e1; r += stride << 3) {
          const dx = Q[r] - px,
            dy = Q[r + 1] - py,
            dz = Q[r + 2] - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= R2 || r === q) continue;
          const d = Math.sqrt(d2 + 1e-10),
            id = 1 / d;
          const fa = dx * hx + dz * hz,
            da = Math.sqrt((d2 - fa * fa) * 1.1 + fa * fa * 0.7 + 1e-10);
          if (da < dS) {
            const w = 1 - da * idS,
              ww = (w * w * 1.5 + w * 0.5) * id * stride;
            sx -= dx * ww;
            sy -= dy * ww;
            sz -= dz * ww;
          }
          const ux = Q[r + 3],
            uy = Q[r + 4],
            uz = Q[r + 5],
            wj = Q[r + 6];
          let w = (0.65 + 0.5 * fa * id) * (1.1 - d2 * iR2) + wj * 0.8;
          if (ux * ux + uz * uz > sp2) w *= 1.2;
          ax += ux * w;
          ay += uy * w;
          az += uz * w;
          aw += w;
          mx += dx;
          my += dy;
          mz += dz;
          nn++;
          if (wj > wm) {
            const v = wj - d * waveAtt;
            if (v > wm) wm = v;
          }
        }
      }
    const b = i * NB,
      inn = nn ? 1 / nn : 0,
      iw = 1 / aw,
      sm = stride > 1 ? 0.5 : 0;
    out[b] = sx * (1 - sm * 0.6) + out[b] * sm * 0.6;
    out[b + 1] = sy * (1 - sm * 0.6) + out[b + 1] * sm * 0.6;
    out[b + 2] = sz * (1 - sm * 0.6) + out[b + 2] * sm * 0.6;
    out[b + 3] = ax * iw;
    out[b + 4] = ay * iw;
    out[b + 5] = az * iw;
    out[b + 6] = mx * inn * (1 - sm) + out[b + 6] * sm;
    out[b + 7] = my * inn * (1 - sm) + out[b + 7] * sm;
    out[b + 8] = mz * inn * (1 - sm) + out[b + 8] * sm;
    out[b + 9] = nn * stride;
    out[b + 10] = wm;
  }
}
