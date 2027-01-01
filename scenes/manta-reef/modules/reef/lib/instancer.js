export function frustumPlanes(m, out = new Float32Array(24)) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = r(0),
    r1 = r(1),
    r2 = r(2),
    r3 = r(3);
  const pl = [
    r3.map((v, i) => v + r0[i]),
    r3.map((v, i) => v - r0[i]),
    r3.map((v, i) => v + r1[i]),
    r3.map((v, i) => v - r1[i]),
    r3.map((v, i) => v - r2[i]),
    r2,
  ];
  for (let k = 0; k < 6; k++) {
    const p = pl[k];
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let j = 0; j < 4; j++) out[k * 4 + j] = p[j] / l;
  }
  return out;
}
export function sphereVisible(pl, x, y, z, r) {
  for (let k = 0; k < 6; k++)
    if (pl[k * 4] * x + pl[k * 4 + 1] * y + pl[k * 4 + 2] * z + pl[k * 4 + 3] < -r) return false;
  return true;
}
