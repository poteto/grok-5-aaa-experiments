export function vkMarcher(H, P, src, { x0, z0, n, cell }) {
  const T = 16,
    m = Math.ceil(n / T),
    top = new Float64Array(m * m);
  let all = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = H[j * n + i];
      if (!Number.isFinite(h)) return null;
      const q = ((j / T) | 0) * m + ((i / T) | 0);
      if (h > top[q]) top[q] = h;
      if (h > all) all = h;
    }
  const ds = [];
  for (let d = 2; d < 420; d += Math.max(0.4, d * 0.012)) ds.push(d);
  const D = Float64Array.from(ds),
    nd = D.length;
  const x1 = x0 + n * cell,
    z1 = z0 + n * cell,
    tw = T * cell,
    E = 1e-6;
  const J = new Int32Array(850);
  for (let q = 0, s = 0; q < 850; q++) {
    while (s < nd && D[s] < q / 2) s++;
    J[q] = s;
  }
  return function march(v) {
    const C = v.cam.position,
      cx = C[0],
      cy = C[1],
      cz = C[2];
    for (let b = 60; b <= 400; b += b < 240 ? 1 : 4) {
      const low = (b & 3) === 0;
      for (let a = -16; a <= 336; a++) {
        const r = v.ray(a / 320, b / 400),
          rx = r[0],
          ry = r[1],
          rz = r[2];
        if (ry > 0.08) continue;
        let t0 = -Infinity,
          t1 = Infinity;
        if (rx !== 0) {
          const p = (x0 - cx) / rx,
            q = (x1 - cx) / rx;
          t0 = Math.max(t0, Math.min(p, q));
          t1 = Math.min(t1, Math.max(p, q));
        } else if (cx < x0 - 1 || cx > x1 + 1) t1 = -Infinity;
        if (rz !== 0) {
          const p = (z0 - cz) / rz,
            q = (z1 - cz) / rz;
          t0 = Math.max(t0, Math.min(p, q));
          t1 = Math.min(t1, Math.max(p, q));
        } else if (cz < z0 - 1 || cz > z1 + 1) t1 = -Infinity;
        if (t0 > t1 + 1 || t1 < 1 || t0 > 421) continue;
        t1 += 1;
        let s = 0;
        while (s < nd) {
          const d = D[s];
          if (d > t1) break;
          const x = cx + rx * d,
            y = cy + ry * d,
            z = cz + rz * d;
          const i = Math.floor((x - x0) / cell),
            j = Math.floor((z - z0) / cell);
          if (i < 0 || j < 0 || i >= n || j >= n) {
            const h = src.heightAt(x, z);
            if (y <= Math.max(0, h)) break;
            s++;
            continue;
          }
          const gap = low ? (d < 90 ? 2.5 : 0.6) : 0;
          const ti = i >> 4,
            tj = j >> 4,
            M = top[tj * m + ti];
          if (y - M > gap + E) {
            const lim = (low ? 2.5 : 0) + E;
            let e = t1;
            if (y - all > lim) {
              if (ry < 0) e = Math.min(e, (all + lim - cy) / ry);
            } else {
              if (rx > 0) e = Math.min(e, (x0 + (ti + 1) * tw - cx) / rx);
              else if (rx < 0) e = Math.min(e, (x0 + ti * tw - cx) / rx);
              if (rz > 0) e = Math.min(e, (z0 + (tj + 1) * tw - cz) / rz);
              else if (rz < 0) e = Math.min(e, (z0 + tj * tw - cz) / rz);
              if (ry < 0) e = Math.min(e, (M + gap + E - cy) / ry);
            }
            e -= 1e-4;
            s++;
            if (e > 0) {
              const j2 = J[Math.min(849, (e * 2) | 0)];
              if (j2 > s) s = j2;
            }
            while (s < nd && D[s] < e) s++;
            continue;
          }
          const k = j * n + i,
            h = H[k];
          if (h > 0 && y - h < (d < 90 ? 2.5 : 0.6) && low) P[k] = 1;
          if (y <= Math.max(0, h)) {
            if (h > -0.2) P[k] = 1;
            break;
          }
          s++;
        }
      }
    }
  };
}
