export const LINKS = 8;
export function findLinks(S, head, data) {
  const { ns, E, reach } = S,
    n = head.count,
    F = head.frames,
    K = LINKS,
    A4 = S.attr;
  const nE = Math.ceil(F / E) + 1,
    R = K + 1;
  const nb = new Uint32Array(nE * ns * R).fill(0xffffffff);
  const cell = (head.spacing * reach) / head.qs,
    c2 = cell * cell,
    pref = cell * 0.5;
  const HS = 1 << 16,
    hd = new Int32Array(HS),
    next = new Int32Array(ns);
  const hsh = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (HS - 1);
  const best = new Int32Array(K),
    bd = new Float64Array(K);
  const cx = new Int32Array(ns),
    cy = new Int32Array(ns),
    cz = new Int32Array(ns),
    on = new Uint8Array(ns);
  for (let e = 0; e < nE; e++) {
    const g = Math.min(F - 1, e * E),
      B = g * n * 4;
    on.fill(0);
    let any = 0;
    for (let f = Math.max(0, g - E); f <= Math.min(F - 1, g + E); f++) {
      if (S.live && !S.live[f]) continue;
      for (let k = 0, o = f * ns * 4; k < ns; k++, o += 4)
        if (A4[o]) {
          on[k] = 1;
          any = 1;
        }
    }
    for (let k = 0; k < ns; k++) nb[(e * ns + k) * R + K] = 0;
    if (!any) continue;
    hd.fill(-1);
    for (let k = 0; k < ns; k++) {
      if (!on[k]) continue;
      const o = B + k * 4;
      cx[k] = Math.floor(data[o] / cell);
      cy[k] = Math.floor(data[o + 1] / cell);
      cz[k] = Math.floor(data[o + 2] / cell);
      const h = hsh(cx[k], cy[k], cz[k]);
      next[k] = hd[h];
      hd[h] = k;
    }
    for (let k = 0; k < ns; k++) {
      if (!on[k]) continue;
      const o = B + k * 4,
        x = data[o],
        y = data[o + 1],
        z = data[o + 2];
      best.fill(-1);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            let j = hd[hsh(cx[k] + a, cy[k] + b, cz[k] + c)],
              seen = 0;
            while (j >= 0 && seen++ < 14) {
              if (j !== k) {
                const q = B + j * 4,
                  dx = data[q] - x,
                  dy = data[q + 1] - y,
                  dz = data[q + 2] - z,
                  d = dx * dx + dy * dy + dz * dz;
                if (d < c2 && d > 0) {
                  const s = (dx > 0 ? 1 : 0) | (dy > 0 ? 2 : 0) | (dz > 0 ? 4 : 0);
                  const l = Math.sqrt(d),
                    t = Math.abs(l - pref);
                  if (best[s] < 0 || t < bd[s]) {
                    bd[s] = t;
                    best[s] = j;
                  }
                }
              }
              j = next[j];
            }
          }
      let s2 = 0,
        m = 0;
      const w = (e * ns + k) * R;
      for (let s = 0; s < K; s++) {
        const j = best[s];
        if (j < 0) continue;
        nb[w + s] = j;
        const q = B + j * 4,
          dx = data[q] - x,
          dy = data[q + 1] - y,
          dz = data[q + 2] - z;
        s2 += dx * dx + dy * dy + dz * dz;
        m++;
      }
      const r0 = m ? Math.min(255, Math.round(((Math.sqrt(s2 / m) * head.qs) / head.spacing) * 32)) : 0;
      nb[w + K] = r0 | (1 << 16);
    }
  }
  return { nb, nE, K };
}
