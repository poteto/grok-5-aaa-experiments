export const SN = 5,
  SEAT = 7,
  SPAN = 2.5;

export function seat(c, list, out, o0, per, at) {
  const inv = 1 / c.cell;
  const h = (x, z, t) => {
    const u = (x - c.x0) * inv - 0.5,
      v = (z - c.z0) * inv - 0.5,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    const p = c.cellAt(i, j, t),
      q = c.cellAt(i + 1, j, t),
      r = c.cellAt(i, j + 1, t),
      s = c.cellAt(i + 1, j + 1, t);
    return (p + (q - p) * a) * (1 - b) + (r + (s - r) * a) * b;
  };
  let moved = 0;
  list.forEach((k, n) => {
    let t = k.t + 0.8;
    const end = h(k.x, k.z, 1e3);
    if (Math.abs(end - h(k.x, k.z, t)) > 0.015) {
      let w = t;
      for (let s = t; s < t + 12; s += 0.2) if (Math.abs(end - h(k.x, k.z, s)) > 0.015) w = s + 0.2;
      if (w > k.t + 0.8) {
        k.t = Math.max(k.t, w - 0.3);
        moved++;
      }
    }
    t = 1e3;
    const e = k.r * SPAN,
      b = (o0 + n * per + at) * 4;
    for (let j = 0; j < SN; j++)
      for (let i = 0; i < SN; i++)
        out[b + j * SN + i] = h(k.x + ((i / (SN - 1)) * 2 - 1) * e, k.z + ((j / (SN - 1)) * 2 - 1) * e, t);
  });
  return moved;
}
