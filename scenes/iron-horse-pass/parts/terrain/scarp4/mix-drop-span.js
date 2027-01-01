//
//
const LIP = {
  stock: [
    [4.535, -51.733],
    [46.602, -56.83],
  ],
  curtain: [
    [4.245, -49.082],
    [45.21, -53.298],
  ],
};

/* 
                                                                                                              
                                                                            
 */
export function pinSpan(C, j, i0, i1, kind) {
  const o = 4 * j,
    cx = C.fr[o],
    cz = C.fr[o + 1],
    fx = C.fr[o + 2],
    fz = C.fr[o + 3];
  if (Math.abs(cz + 52) > 8 || Math.abs(cx - 25) > 12 || Math.abs(C.level[j] + 70) > 2) return [i0, i1];
  const col = ([x, z]) =>
    Math.min(C.NX - 2, Math.max(1, Math.round(((x - cx) * fz - (z - cz) * fx + C.W / 2) / C.dx - 0.5)));
  const a = col(LIP[kind][0]),
    b = col(LIP[kind][1]);
  if (Math.abs(a - i0) * C.dx < 0.9 && Math.abs(b - i1) * C.dx < 0.9) return [i0, i1];
  return [a, b];
}
