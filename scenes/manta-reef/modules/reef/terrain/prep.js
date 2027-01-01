const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function smoothNormals(vf, vs8, nv) {
  const S = 0.4,
    inv = 1 / S,
    X = 256,
    Y = 128,
    HS = 1 << Math.max(17, Math.ceil(Math.log2(nv + 1024)));
  const keys = new Int32Array(HS).fill(-1),
    acc = new Float32Array(HS * 4),
    used = [];
  const slot = (k, make) => {
    let h = (Math.imul(k, 0x9e3779b1) >>> 13) & (HS - 1);
    while (keys[h] !== k) {
      if (keys[h] < 0) {
        if (!make) return -1;
        keys[h] = k;
        used.push(h);
        return h;
      }
      h = (h + 1) & (HS - 1);
    }
    return h;
  };
  const key = (i, j, k) => (k * Y + j) * X + i;
  for (let v = 0; v < nv; v++) {
    const w = v * 8,
      b = v * 32;
    const k = key(Math.floor(vf[w] * inv) + 128, Math.floor(vf[w + 1] * inv) + 100, Math.floor(vf[w + 2] * inv) + 160);
    const h = slot(k, true) * 4;
    acc[h] += vs8[b + 12];
    acc[h + 1] += vs8[b + 13];
    acc[h + 2] += vs8[b + 14];
    acc[h + 3] += 1;
  }
  for (let u = 0; u < used.length; u++) {
    const h = used[u] * 4;
    const c = 1 / (acc[h + 3] * 127);
    acc[h] *= c;
    acc[h + 1] *= c;
    acc[h + 2] *= c;
  }
  const nb = new Int32Array(8);
  let last = -1;
  for (let v = 0; v < nv; v++) {
    const w = v * 8,
      b = v * 32;
    const fx = vf[w] * inv + 127.5,
      fy = vf[w + 1] * inv + 99.5,
      fz = vf[w + 2] * inv + 159.5;
    const i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz),
      u = fx - i,
      t = fy - j,
      s = fz - k;
    const nx = vs8[b + 12] / 127,
      ny = vs8[b + 13] / 127,
      nz = vs8[b + 14] / 127;
    let x = nx * 0.12,
      y = ny * 0.12,
      z = nz * 0.12;
    const k0 = key(i, j, k);
    if (k0 !== last) {
      last = k0;
      for (let c = 0; c < 8; c++) nb[c] = slot(key(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)), false) * 4;
    }
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        d = (c >> 1) & 1,
        e = c >> 2;
      const h = nb[c];
      if (h < 0) continue;
      const f = (a ? u : 1 - u) * (d ? t : 1 - t) * (e ? s : 1 - s);
      x += acc[h] * f;
      y += acc[h + 1] * f;
      z += acc[h + 2] * f;
    }
    let l = Math.sqrt(x * x + y * y + z * z) || 1;
    x /= l;
    y /= l;
    z /= l;
    const dt = x * nx + y * ny + z * nz;
    if (dt < 0.94) {
      const q = Math.min(1, (0.94 - dt) / Math.max(1 - dt, 1e-3));
      x += (nx - x) * q;
      y += (ny - y) * q;
      z += (nz - z) * q;
      l = Math.sqrt(x * x + y * y + z * z) || 1;
      x /= l;
      y /= l;
      z /= l;
    }
    vs8[b + 29] = Math.round(x * 127);
    vs8[b + 30] = Math.round(y * 127);
    vs8[b + 31] = Math.round(z * 127);
  }
}

export function calmCreases(vf, vs8, nv, ib, ni) {
  const acc = new Float32Array(nv * 4);
  for (let t = 0; t < ni; t += 3) {
    const a = ib[t] * 8,
      b = ib[t + 1] * 8,
      c = ib[t + 2] * 8;
    const ux = vf[b] - vf[a],
      uy = vf[b + 1] - vf[a + 1],
      uz = vf[b + 2] - vf[a + 2],
      vx = vf[c] - vf[a],
      vy = vf[c + 1] - vf[a + 1],
      vz = vf[c + 2] - vf[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    for (let k = 0; k < 3; k++) {
      const o = ib[t + k] * 4;
      acc[o] += nx;
      acc[o + 1] += ny;
      acc[o + 2] += nz;
      acc[o + 3] += l;
    }
  }
  for (let v = 0; v < nv; v++) {
    const o = v * 4,
      b = v * 32,
      l = Math.sqrt(acc[o] * acc[o] + acc[o + 1] * acc[o + 1] + acc[o + 2] * acc[o + 2]);
    if (l < 1e-9) {
      vs8[b + 15] = 127;
      continue;
    }
    const fx = acc[o] / l,
      fy = acc[o + 1] / l,
      fz = acc[o + 2] / l;
    const agree = l / acc[o + 3];
    const dn = (fx * vs8[b + 12] + fy * vs8[b + 13] + fz * vs8[b + 14]) / 127;
    vs8[b + 15] = Math.round(127 * (0.35 + 0.65 * clamp01((Math.min(agree, dn + 0.05) - 0.75) / 0.2)));
    let x = vs8[b + 29] / 127,
      y = vs8[b + 30] / 127,
      z = vs8[b + 31] / 127;
    const dp = fx * x + fy * y + fz * z;
    if (dp < 0.9 && dp > 0) {
      const q = clamp01((0.9 - dp) / 0.3) * 0.8;
      x += (fx - x) * q;
      y += (fy - y) * q;
      z += (fz - z) * q;
      const m = Math.sqrt(x * x + y * y + z * z) || 1;
      vs8[b + 29] = Math.round((x / m) * 127);
      vs8[b + 30] = Math.round((y / m) * 127);
      vs8[b + 31] = Math.round((z / m) * 127);
    }
  }
}
