export function buildStandLight(trees, sunDir, opts = {}) {
  const t0 = performance.now();
  const L = [sunDir[0], sunDir[1], sunDir[2]];
  const hl = Math.hypot(L[0], L[2]);
  const U = hl > 1e-4 ? [-L[2] / hl, 0, L[0] / hl] : [1, 0, 0];
  let V = [L[1] * U[2] - L[2] * U[1], L[2] * U[0] - L[0] * U[2], L[0] * U[1] - L[1] * U[0]];
  if (V[1] < 0) V = V.map((x) => -x);
  const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
  if (!trees.length)
    return { data: new Uint8Array([255]), dims: [1, 1, 1], U, V, L, lo: [0, 0, 0], size: [1, 1, 1], ms: 0 };
  let ext = 20;
  for (const t of trees) ext = Math.max(ext, Math.abs(t.x), Math.abs(t.z));
  ext = Math.min(ext + 4, 100);
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const x of [-ext, ext])
    for (const y of [-3, 22])
      for (const z of [-ext, ext]) {
        const c = [dot(U, x, y, z), dot(V, x, y, z), dot(L, x, y, z)];
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], c[k]);
          hi[k] = Math.max(hi[k], c[k]);
        }
      }
  const du = opts.du || 0.4,
    dv = opts.dv || 0.75,
    dw = opts.dw || 2.5;
  const NU = Math.ceil((hi[0] - lo[0]) / du),
    NV = Math.ceil((hi[1] - lo[1]) / dv),
    NW = Math.ceil((hi[2] - lo[2]) / dw);
  const plane = NU * NV;
  const sig = new Float32Array(plane * NW);
  const spread = opts.spread ?? 4;
  const stemK = opts.stemK ?? 1.2;
  const crownK = opts.crownK ?? 0.3;
  const memory = opts.memory ?? 40;
  const splat = (row, fu, r, k) => {
    const inv = du / r,
      n = Math.ceil(2 / inv),
      c = Math.floor(fu);
    const i0 = Math.max(0, c - n),
      i1 = Math.min(NU - 1, c + n + 1);
    for (let i = i0; i <= i1; i++) {
      const d = (i - fu) * inv;
      sig[row + i] += k * Math.exp(-d * d);
    }
  };
  const dy = dv * 0.5;
  for (const t of trees) {
    const h = t.h || 12,
      tr = t.r || 0.15,
      y0 = t.y || 0;
    if (h < 3 || Math.abs(t.x) > ext || Math.abs(t.z) > ext) continue;
    const cr = Math.max(0.8, (t.crownR || h * 0.17) * 0.8);
    const clump = t.kind === 'clump' || t.kind === 'downy' ? 1.8 : 1;
    const rad = Math.max(du, Math.min(opts.maxRad ?? 1.6, tr * spread * clump));
    const cb = h * 0.38,
      cy = (cb + h) / 2,
      ry = (h - cb) / 2;
    for (let y = -2.5; y < h; y += dy) {
      const py = y0 + y;
      const iv = Math.floor((dot(V, t.x, py, t.z) - lo[1]) / dv);
      const iw = Math.floor((dot(L, t.x, py, t.z) - lo[2]) / dw);
      if (iv < 0 || iv >= NV || iw < 0 || iw >= NW) continue;
      const fu = (dot(U, t.x, py, t.z) - lo[0]) / du - 0.5;
      const row = (iw * NV + iv) * NU;
      splat(row, fu, rad * (1 - (0.5 * Math.max(y, 0)) / h), 0.5 * stemK);
      const e = (y - cy) / ry;
      if (Math.abs(e) < 1) {
        const q = Math.sqrt(1 - e * e);
        splat(row, fu, Math.max(du, cr * q * 0.8), 0.5 * crownK * q);
      }
    }
  }
  const decay = memory > 0 ? Math.exp(-dw / memory) : 1;
  const tau = new Float32Array(plane);
  for (let l = NW - 1; l >= 0; l--) {
    const o = l * plane;
    for (let k = 0; k < plane; k++) {
      tau[k] = tau[k] * decay + sig[o + k];
      sig[o + k] = tau[k];
    }
  }
  const samples = [];
  for (let x = -ext * 0.7; x <= ext * 0.7; x += 3.1)
    for (let z = -ext * 0.7; z <= ext * 0.7; z += 3.1) {
      const i = Math.floor((dot(U, x, 1, z) - lo[0]) / du),
        j = Math.floor((dot(V, x, 1, z) - lo[1]) / dv),
        l = Math.floor((dot(L, x, 1, z) - lo[2]) / dw);
      samples.push(sig[(l * NV + j) * NU + i]);
    }
  samples.sort((a, b) => a - b);
  const med = samples[samples.length >> 1] || 1;
  const kT = (opts.median ?? 0.9) / Math.max(med, 1e-3);
  const out = new Uint8Array(plane * NW);
  const local = opts.local ?? 0.5,
    R = Math.max(1, Math.round((opts.localR ?? 3) / du));
  const pre = new Float32Array(NU + 1);
  for (let r0 = 0; r0 < out.length; r0 += NU) {
    for (let i = 0; i < NU; i++) pre[i + 1] = pre[i] + sig[r0 + i];
    for (let i = 0; i < NU; i++) {
      const a = Math.max(0, i - R),
        b = Math.min(NU, i + R + 1);
      const m = ((pre[b] - pre[a]) / (b - a)) * kT;
      const x = sig[r0 + i] * kT;
      const y = Math.max(0, x + local * ((x - m) * 1.5 - 0.5 * (m - 0.9)));
      out[r0 + i] = (255 * Math.exp(-y) + 0.5) | 0;
    }
  }
  return { data: out, dims: [NU, NV, NW], U, V, L, lo, size: [NU * du, NV * dv, NW * dw], ms: performance.now() - t0 };
}

export function standLightTexture(device, vol) {
  const tex = device.createTexture({
    size: vol.dims,
    dimension: '3d',
    format: 'r8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'standLight',
  });
  device.queue.writeTexture(
    { texture: tex },
    vol.data,
    { bytesPerRow: vol.dims[0], rowsPerImage: vol.dims[1] },
    vol.dims,
  );
  return tex;
}
