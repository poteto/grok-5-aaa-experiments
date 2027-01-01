const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

onmessage = (e) => {
  const { k, N, S, LV, H, C, ux, uz, rise, CH, canopyK } = e.data;
  const samp = (A, E, x, z) => {
    const u = clamp((x / E + 0.5) * N - 0.5, 0, N - 1.001),
      v = clamp((z / E + 0.5) * N - 0.5, 0, N - 1.001);
    const i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      q = j * N + i;
    return (A[q] * (1 - fu) + A[q + 1] * fu) * (1 - fv) + (A[q + N] * (1 - fu) + A[q + N + 1] * fu) * fv;
  };
  const pick = (x, z, k0) => {
    const r = Math.max(Math.abs(x), Math.abs(z)) * 2;
    let m = k0;
    while (m < 2 && r > LV[m] * 0.98) m++;
    return m;
  };
  const Hat = (x, z, k0) => {
    const m = pick(x, z, k0);
    return samp(H[m], LV[m], x, z);
  };
  const Cat = (x, z, k0) => {
    const m = pick(x, z, k0);
    return samp(C[m], LV[m], x, z);
  };
  const E = LV[k],
    cell = E / S,
    skyR = [40, 300, 2500][k];
  const dirs = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.3;
    dirs.push([Math.cos(a), Math.sin(a)]);
  }
  const sky = new Float32Array(S * S),
    cs = new Float32Array(S * S);
  const reach = Math.min(400, (CH * 1.6) / rise),
    st = Math.max(cell, reach / 28);
  for (let j = 0; j < S; j++) {
    const z = ((j + 0.5) / S - 0.5) * E;
    for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S - 0.5) * E,
        h = samp(H[k], E, x, z),
        q = j * S + i;
      let v = 0;
      for (let d = 0; d < 8; d++) {
        const dx = dirs[d][0],
          dz = dirs[d][1];
        let m = 0;
        for (let s = 1; s <= 8; s++) {
          const r = skyR * (s / 8) * (s / 8) + cell;
          const t = (Hat(x + dx * r, z + dz * r, k) - h) / r;
          if (t > m) m = t;
        }
        v += 1 / (1 + m * m);
      }
      sky[q] = v / 8;
      let tau = 0;
      for (let r = st * 0.5; r < reach; r += st) {
        const px = x + ux * r,
          pz = z + uz * r,
          y = h + r * rise - Hat(px, pz, k);
        if (y < CH) tau += Cat(px, pz, k) * st * (y < 0 ? 1 : 1 - 0.6 * ss(CH * 0.5, CH, y));
      }
      cs[q] = Math.exp(-tau * canopyK);
    }
  }
  postMessage({ k, sky, cs }, [sky.buffer, cs.buffer]);
};
