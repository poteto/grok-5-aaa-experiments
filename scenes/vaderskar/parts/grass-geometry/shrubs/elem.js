export const K_LEAF = 0,
  K_TWIG = 1,
  K_NEEDLE = 2,
  K_CARD = 3;

export function octDec(e, o) {
  let u = ((e & 255) / 255) * 2 - 1,
    v = (((e >> 8) & 255) / 255) * 2 - 1;
  const y = 1 - Math.abs(u) - Math.abs(v);
  if (y < 0) {
    const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1),
      b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1);
    u = a;
    v = b;
  }
  const l = Math.hypot(u, y, v) || 1;
  o[0] = u / l;
  o[1] = y / l;
  o[2] = v / l;
  return o;
}

export function refSide(d, o) {
  let x = d[2],
    z = -d[0];
  const l = Math.hypot(x, z);
  if (l < 1e-3) {
    o[0] = 1;
    o[1] = 0;
    o[2] = 0;
  } else {
    o[0] = x / l;
    o[1] = 0;
    o[2] = z / l;
  }
  return o;
}
export const lenDec = (b) => 0.004 * Math.pow(500, b / 255);
