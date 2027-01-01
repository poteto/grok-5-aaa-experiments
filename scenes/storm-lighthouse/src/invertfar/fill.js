const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function fill(m, { face, lift, swell, wide = 1 }) {
  const a = (face * Math.PI) / 180,
    rx = Math.sin(a),
    rz = -Math.cos(a),
    top = m.hi[1],
    { f, nv, s } = m;
  const tOf = (v) => (f[v * 6] - m.cx) * rx + (f[v * 6 + 2] - m.cz) * rz;
  let L = 1;
  for (let v = 0; v < nv; v++) if (f[v * 6 + 1] > 0) L = Math.max(L, Math.abs(tOf(v)));
  const NB = 32,
    sky = new Float32Array(NB),
    bin = (t) => Math.min(NB - 1, Math.max(0, Math.floor((t / L + 1) * 0.5 * NB)));
  for (let v = 0; v < nv; v++) {
    const b = bin(tOf(v));
    sky[b] = Math.max(sky[b], f[v * 6 + 1]);
  }
  const sm = new Float32Array(NB);
  for (let b = 0; b < NB; b++) {
    let q = 0,
      w = 0;
    for (let d = -3; d <= 3; d++) {
      const k = b + d;
      if (k >= 0 && k < NB) {
        q += sky[k] * (4 - Math.abs(d));
        w += 4 - Math.abs(d);
      }
    }
    sm[b] = q / w;
  }
  const at = (t) => {
    const u = Math.min(NB - 1.001, Math.max(0, (t / L + 1) * 0.5 * NB - 0.5)),
      b = u | 0;
    return sm[b] + (sm[b + 1] - sm[b]) * (u - b);
  };
  for (let v = 0; v < nv; v++) {
    const o = v * 6,
      y = f[o + 1];
    if (y <= 0) continue;
    const t = tOf(v),
      e = Math.max(at(t), top * 0.3);
    const g = 1 + lift * (top / e - 1) * (1 - ss(0.7, 1.05, Math.abs(t) / L));
    const u = Math.min(1, y / top),
      Y = 1 - Math.pow(1 - u, g);
    f[o + 1] = top * Math.pow(Math.min(1, Y), swell);
    const k = (wide - 1) * t;
    f[o] += rx * k;
    f[o + 2] += rz * k;
    const b = v * 24,
      nx = s[b + 12],
      ny = s[b + 13] / Math.max(0.6, (f[o + 1] / y) * swell),
      nz = s[b + 14],
      l = 127 / (Math.hypot(nx, ny, nz) || 1);
    s[b + 12] = Math.round(nx * l);
    s[b + 13] = Math.round(ny * l);
    s[b + 14] = Math.round(nz * l);
  }
}

export const FILL = [
  { face: -48, lift: 0.2, swell: 0.95, wide: 1.0 },
  null,
  { face: 103, lift: 0.35, swell: 0.9, wide: 1.0 },
];
