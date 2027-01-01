//

//
export function occluders(meshes, ground) {
  let out = new Float32Array(9 * 65536),
    n = 0;
  const put = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (n + 9 > out.length) {
      const o = new Float32Array(out.length * 2);
      o.set(out);
      out = o;
    }
    out[n++] = ax;
    out[n++] = ay;
    out[n++] = az;
    out[n++] = bx;
    out[n++] = by;
    out[n++] = bz;
    out[n++] = cx;
    out[n++] = cy;
    out[n++] = cz;
  };
  //
  for (const { F, st, I, cell } of meshes) {
    const nv = (F.length / st) | 0,
      inv = 1 / cell;
    let cap = 1024;
    while (cap < Math.min(nv, 300000) * 2) cap *= 2;
    const key = new Float64Array(cap).fill(-1),
      acc = new Float32Array(cap * 4),
      mask = cap - 1,
      id = new Int32Array(nv);
    for (let i = 0; i < nv; i++) {
      const x = F[i * st],
        y = F[i * st + 1],
        z = F[i * st + 2],
        a = Math.floor(x * inv),
        b = Math.floor(y * inv),
        c = Math.floor(z * inv);
      const k = ((a + 8192) * 16384 + (b + 8192)) * 16384 + (c + 8192);
      let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
      h = (h ^ (h >>> 13)) & mask;
      while (key[h] !== -1 && key[h] !== k) h = (h + 1) & mask;
      key[h] = k;
      id[i] = h;
      const o = h * 4;
      acc[o] += x;
      acc[o + 1] += y;
      acc[o + 2] += z;
      acc[o + 3]++;
    }
    for (let h = 0; h < cap; h++)
      if (key[h] !== -1) {
        const o = h * 4,
          w = 1 / acc[o + 3];
        acc[o] *= w;
        acc[o + 1] *= w;
        acc[o + 2] *= w;
      }
    const seen = new Set();
    for (let t = 0; t < I.length; t += 3) {
      let a = id[I[t]],
        b = id[I[t + 1]],
        c = id[I[t + 2]];
      if (a === b || b === c || a === c) continue;
      if (a > b) {
        const q = a;
        a = b;
        b = q;
      }
      if (b > c) {
        const q = b;
        b = c;
        c = q;
      }
      if (a > b) {
        const q = a;
        a = b;
        b = q;
      }
      const k = (a * 131072 + (b & 131071)) * 131072 + (c & 131071);
      if (seen.has(k)) continue;
      seen.add(k);
      a *= 4;
      b *= 4;
      c *= 4;
      put(acc[a], acc[a + 1], acc[a + 2], acc[b], acc[b + 1], acc[b + 2], acc[c], acc[c + 1], acc[c + 2]);
    }
  }
  if (ground?.heightAt) {
    const { lo, hi, cell = 8 } = ground,
      W = Math.ceil((hi[0] - lo[0]) / cell) + 1,
      D = Math.ceil((hi[1] - lo[1]) / cell) + 1,
      H = new Float32Array(W * D);
    for (let j = 0; j < D; j++)
      for (let i = 0; i < W; i++) {
        const x = lo[0] + i * cell,
          z = lo[1] + j * cell;
        H[j * W + i] = ground.covered && ground.covered(x, z) !== null ? NaN : ground.heightAt(x, z) - 1;
      }
    for (let j = 0; j + 1 < D; j++)
      for (let i = 0; i + 1 < W; i++) {
        const a = H[j * W + i],
          b = H[j * W + i + 1],
          c = H[(j + 1) * W + i],
          d = H[(j + 1) * W + i + 1];
        if (a !== a || b !== b || c !== c || d !== d) continue;
        const x = lo[0] + i * cell,
          z = lo[1] + j * cell;
        put(x, a, z, x + cell, b, z, x + cell, d, z + cell);
        put(x, a, z, x + cell, d, z + cell, x, c, z + cell);
      }
  }
  return out.slice(0, n);
}

//
export function groundNear(boxes, world, cell = 3, pad = 12) {
  if (!world?.heightAt) return new Float32Array(0);
  const key = (i, j) => (i + 32768) * 65536 + (j + 32768),
    cells = new Set(),
    H = new Map();
  for (const b of boxes)
    for (let j = Math.floor((b.lo[2] - pad) / cell); j <= Math.floor((b.hi[2] + pad) / cell); j++)
      for (let i = Math.floor((b.lo[0] - pad) / cell); i <= Math.floor((b.hi[0] + pad) / cell); i++)
        cells.add(key(i, j));
  if (cells.size > 14000) return groundNear(boxes, world, cell * 2, pad);
  const h = (i, j) => {
    const k = key(i, j);
    let v = H.get(k);
    if (v === undefined) {
      const x = i * cell,
        z = j * cell;
      v = world.covered && world.covered(x, z) !== null ? NaN : world.heightAt(x, z) - 0.4;
      H.set(k, v);
    }
    return v;
  };
  const out = new Float32Array(cells.size * 18);
  let n = 0;
  for (const k of cells) {
    const i = Math.floor(k / 65536) - 32768,
      j = (k % 65536) - 32768,
      a = h(i, j),
      b = h(i + 1, j),
      c = h(i, j + 1),
      d = h(i + 1, j + 1);
    if (a !== a || b !== b || c !== c || d !== d) continue;
    const x = i * cell,
      z = j * cell;
    out.set([x, a, z, x + cell, b, z, x + cell, d, z + cell, x, a, z, x + cell, d, z + cell, x, c, z + cell], n);
    n += 18;
  }
  return out.subarray(0, n);
}

//
export function depthMap(T, V, W = 192, H = 108) {
  const Z = new Float32Array(W * H).fill(1e9);
  const px = V.p[0],
    py = V.p[1],
    pz = V.p[2],
    fx = V.f[0],
    fy = V.f[1],
    fz = V.f[2],
    rx = V.r[0],
    ry = V.r[1],
    rz = V.r[2],
    ux = V.u[0],
    uy = V.u[1],
    uz = V.u[2];
  const hw = W / 2,
    hh = H / 2,
    sx = hw / V.tx,
    sy = hh / V.ty;
  for (let i = 0; i < T.length; i += 9) {
    let dx = T[i] - px,
      dy = T[i + 1] - py,
      dz = T[i + 2] - pz;
    const z0 = dx * fx + dy * fy + dz * fz;
    if (z0 < 0.5) continue;
    const i0 = 1 / z0,
      x0 = hw + (dx * rx + dy * ry + dz * rz) * i0 * sx,
      y0 = hh + (dx * ux + dy * uy + dz * uz) * i0 * sy;
    dx = T[i + 3] - px;
    dy = T[i + 4] - py;
    dz = T[i + 5] - pz;
    const z1 = dx * fx + dy * fy + dz * fz;
    if (z1 < 0.5) continue;
    const i1 = 1 / z1,
      x1 = hw + (dx * rx + dy * ry + dz * rz) * i1 * sx,
      y1 = hh + (dx * ux + dy * uy + dz * uz) * i1 * sy;
    dx = T[i + 6] - px;
    dy = T[i + 7] - py;
    dz = T[i + 8] - pz;
    const z2 = dx * fx + dy * fy + dz * fz;
    if (z2 < 0.5) continue;
    const i2 = 1 / z2,
      x2 = hw + (dx * rx + dy * ry + dz * rz) * i2 * sx,
      y2 = hh + (dx * ux + dy * uy + dz * uz) * i2 * sy;
    let a0 = Math.floor(Math.min(x0, x1, x2)),
      a1 = Math.floor(Math.max(x0, x1, x2)),
      b0 = Math.floor(Math.min(y0, y1, y2)),
      b1 = Math.floor(Math.max(y0, y1, y2));
    if (a1 < 0 || b1 < 0 || a0 >= W || b0 >= H) continue;
    if (a0 < 0) a0 = 0;
    if (b0 < 0) b0 = 0;
    if (a1 >= W) a1 = W - 1;
    if (b1 >= H) b1 = H - 1;
    if (a1 - a0 <= 1 && b1 - b0 <= 1) {
      const z = (z0 + z1 + z2) / 3;
      for (let y = b0; y <= b1; y++)
        for (let x = a0; x <= a1; x++) {
          const o = y * W + x;
          if (z < Z[o]) Z[o] = z;
        }
      continue;
    }
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area > -1e-6 && area < 1e-6) continue;
    const ia = 1 / area,
      A0 = (y1 - y2) * ia,
      B0 = (x2 - x1) * ia,
      A1 = (y2 - y0) * ia,
      B1 = (x0 - x2) * ia;
    for (let y = b0; y <= b1; y++) {
      const cy = y + 0.5,
        cx = a0 + 0.5;
      let w0 = A0 * (cx - x1) + B0 * (cy - y1),
        w1 = A1 * (cx - x2) + B1 * (cy - y2);
      for (let x = a0, o = y * W + a0; x <= a1; x++, o++, w0 += A0, w1 += A1) {
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = 1 / (w0 * i0 + w1 * i1 + w2 * i2);
        if (z < Z[o]) Z[o] = z;
      }
    }
  }
  //
  const C = Z.slice(),
    R = new Float32Array(W * H),
    M = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1, o = y * W + 1; x < W - 1; x++, o++) {
      const a = Math.max(Z[o - 1], Z[o + 1]),
        b = Math.max(Z[o - W], Z[o + W]),
        m = Math.min(a, b);
      if (m < Z[o]) C[o] = m;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0, o = y * W; x < W; x++, o++) R[o] = Math.max(C[o], x ? C[o - 1] : 0, x < W - 1 ? C[o + 1] : 0);
  for (let y = 0; y < H; y++)
    for (let x = 0, o = y * W; x < W; x++, o++) M[o] = Math.max(R[o], y ? R[o - W] : 0, y < H - 1 ? R[o + W] : 0);
  return { Z, M, W, H, sx, sy, V };
}

//
export function visible(D, dx, dy, dz, zf, r, slack = 3) {
  const V = D.V,
    x = ((dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / zf) * D.sx + D.W / 2,
    y = ((dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / zf) * D.sy + D.H / 2;
  const lim = zf - r - slack - zf * 0.03,
    e = (r / zf) * D.sx;
  if (lim <= 0) return true;
  const a0 = Math.max(0, Math.floor(x - e)),
    a1 = Math.min(D.W - 1, Math.floor(x + e)),
    b0 = Math.max(0, Math.floor(y - e)),
    b1 = Math.min(D.H - 1, Math.floor(y + e));
  if (a0 > a1 || b0 > b1) return true;
  const st = Math.max(1, Math.floor((a1 - a0) / 6));
  for (let j = b0; j <= b1; j += st) for (let i = a0; i <= a1; i += st) if (D.M[j * D.W + i] >= lim) return true;
  return st > 1 && (D.M[b1 * D.W + a1] >= lim || D.M[b0 * D.W + a1] >= lim || D.M[b1 * D.W + a0] >= lim);
}

//
export function anyVisible(D, S, o, n, e, slack) {
  const V = D.V,
    p = V.p,
    f = V.f,
    r = V.r,
    u = V.u,
    W = D.W,
    H = D.H,
    M = D.M;
  for (let i = o, end = o + n * 3; i < end; i += 3) {
    const dx = S[i] - p[0],
      dy = S[i + 1] - p[1],
      dz = S[i + 2] - p[2],
      zf = dx * f[0] + dy * f[1] + dz * f[2];
    if (zf < 1 + e) return true;
    const iz = 1 / zf,
      x = (dx * r[0] + dy * r[1] + dz * r[2]) * iz * D.sx + W / 2,
      y = (dx * u[0] + dy * u[1] + dz * u[2]) * iz * D.sy + H / 2,
      q = e * iz * D.sx;
    if (x < -q || y < -q || x > W + q || y > H + q) continue;
    const lim = zf - slack - zf * 0.01;
    const a0 = Math.max(0, Math.floor(x - q)),
      a1 = Math.min(W - 1, Math.floor(x + q)),
      b0 = Math.max(0, Math.floor(y - q)),
      b1 = Math.min(H - 1, Math.floor(y + q));
    if (
      M[b0 * W + a0] >= lim ||
      M[b1 * W + a1] >= lim ||
      M[b0 * W + a1] >= lim ||
      M[b1 * W + a0] >= lim ||
      M[((b0 + b1) >> 1) * W + ((a0 + a1) >> 1)] >= lim
    )
      return true;
  }
  return false;
}

//
export function basisOf(m, p) {
  const row = (i) => [m[i], m[4 + i], m[8 + i]];
  const f = row(3),
    r = row(0),
    u = row(1),
    fl = Math.hypot(...f) || 1,
    rl = Math.hypot(...r) || 1,
    ul = Math.hypot(...u) || 1;
  return { p, f: f.map((v) => v / fl), r: r.map((v) => v / rl), u: u.map((v) => v / ul), tx: fl / rl, ty: fl / ul };
}
