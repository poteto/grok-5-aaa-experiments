export function measureSeen(items, n, cams, W = 240) {
  const H = Math.round((W * 9) / 16),
    Z = new Float32Array(W * H),
    ID = new Int32Array(W * H);
  const dir = new Float32Array(n * 3),
    px = new Float64Array(n),
    mm = new Float64Array(n).fill(Infinity),
    near = new Float64Array(n),
    cnt = new Float32Array(n);
  const bufs = items.map((it) => new Float32Array(it.g.position.length));
  const sph = items.map((it) => {
    const P = it.g.position,
      b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i += 21)
      for (let k = 0; k < 3; k++) {
        const v = P[i + k];
        if (v < b[k]) b[k] = v;
        if (v > b[k + 3]) b[k + 3] = v;
      }
    return [
      (b[0] + b[3]) / 2,
      (b[1] + b[4]) / 2,
      (b[2] + b[5]) / 2,
      Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 0.1,
    ];
  });
  for (const { c, w, isNear } of cams) {
    Z.fill(Infinity);
    ID.fill(-1);
    const e = c.e,
      f = c.f,
      r = c.r,
      u = c.u,
      ky = (0.5 * H) / c.tv,
      kx = ky;
    items.forEach((it, k) => {
      const P = it.g.position,
        I = it.g.index,
        S = bufs[k],
        own = it.owner,
        sp = sph[k];
      {
        const a = sp[0] - e[0],
          b = sp[1] - e[1],
          d = sp[2] - e[2],
          q = a * f[0] + b * f[1] + d * f[2],
          R = sp[3];
        if (
          q < -R ||
          Math.abs(a * r[0] + b * r[1] + d * r[2]) > q * c.tv * 1.8 + R * 1.2 ||
          Math.abs(a * u[0] + b * u[1] + d * u[2]) > q * c.tv + R * 1.2
        )
          return;
      }
      const step = it.step || 1;
      for (let i = 0; i < P.length; i += 3) {
        const a = P[i] - e[0],
          b = P[i + 1] - e[1],
          d = P[i + 2] - e[2],
          q = a * f[0] + b * f[1] + d * f[2];
        S[i + 2] = q;
        if (q < 0.05) continue;
        const s = kx / q;
        S[i] = W / 2 + (a * r[0] + b * r[1] + d * r[2]) * s;
        S[i + 1] = H / 2 - ((a * u[0] + b * u[1] + d * u[2]) * ky) / q;
      }
      for (let t = 0, ti = 0; t < I.length; t += 3 * step, ti += step) {
        const A = I[t] * 3,
          B = I[t + 1] * 3,
          C = I[t + 2] * 3,
          za = S[A + 2],
          zb = S[B + 2],
          zc = S[C + 2];
        if (za < 0.05 || zb < 0.05 || zc < 0.05) continue;
        const ax = S[A],
          ay = S[A + 1],
          bx = S[B],
          by = S[B + 1],
          cx = S[C],
          cy = S[C + 1];
        let x0 = Math.ceil(Math.min(ax, bx, cx) - 0.5),
          x1 = Math.floor(Math.max(ax, bx, cx) - 0.5),
          y0 = Math.ceil(Math.min(ay, by, cy) - 0.5),
          y1 = Math.floor(Math.max(ay, by, cy) - 0.5);
        const o = own ? own[ti] : -1;
        if (x1 < x0 || y1 < y0) {
          if (o < 0 || (step === 1 && ti & 3)) continue;
          const x = ((ax + bx + cx) / 3) | 0,
            y = ((ay + by + cy) / 3) | 0;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const q = y * W + x;
          if (za < Z[q]) {
            Z[q] = za;
            ID[q] = o;
          }
          continue;
        }
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 >= W) x1 = W - 1;
        if (y1 >= H) y1 = H - 1;
        if (x1 < x0 || y1 < y0) continue;
        const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (det > -1e-9 && det < 1e-9) continue;
        const id = 1 / det;
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const X = x + 0.5 - ax,
              Y = y + 0.5 - ay,
              p = (X * (cy - ay) - (cx - ax) * Y) * id,
              s = ((bx - ax) * Y - X * (by - ay)) * id;
            if (p < 0 || s < 0 || p + s > 1) continue;
            const z = za + (zb - za) * p + (zc - za) * s,
              q = y * W + x;
            if (z < Z[q]) {
              Z[q] = z;
              ID[q] = o;
            }
          }
      }
    });
    cnt.fill(0);
    const sc = (1920 / W) ** 2;
    for (let q = 0; q < Z.length; q++) {
      const o = ID[q];
      if (o < 0) continue;
      cnt[o]++;
      if (cnt[o] === 2) {
        const m = c.mm(Z[q]);
        if (m < mm[o]) mm[o] = m;
      }
    }
    for (let o = 0; o < n; o++)
      if (cnt[o]) {
        const q = cnt[o] * sc * w;
        dir[o * 3] -= f[0] * q;
        dir[o * 3 + 1] -= f[1] * q;
        dir[o * 3 + 2] -= f[2] * q;
        if (isNear) near[o] += q;
        else px[o] += q;
      }
  }
  return { px, mm, near, dir };
}

export function packSeen(S) {
  const o = [];
  for (let i = 0; i < S.px.length; i++) {
    const p = S.px[i] + S.near[i];
    if (p < 1) {
      o.push(0);
      continue;
    }
    o.push([
      Math.round(S.px[i]),
      S.mm[i] < 9 ? Math.round(S.mm[i] * 1000) : 0,
      ...[0, 1, 2].map((k) => Math.round((S.dir[i * 3 + k] / p) * 100)),
      Math.round(S.near[i]),
    ]);
  }
  return JSON.stringify(o);
}
export function unpackSeen(str) {
  const A = JSON.parse(str),
    n = A.length,
    S = {
      px: new Float64Array(n),
      mm: new Float64Array(n).fill(Infinity),
      near: new Float64Array(n),
      dir: new Float32Array(n * 3),
    };
  A.forEach((a, i) => {
    if (!a) return;
    S.px[i] = a[0];
    S.near[i] = a[5];
    if (a[1]) S.mm[i] = a[1] / 1000;
    for (let k = 0; k < 3; k++) S.dir[i * 3 + k] = (a[2 + k] / 100) * (a[0] + a[5]);
  });
  return S;
}
