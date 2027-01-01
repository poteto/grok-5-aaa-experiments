const RHO = {
  wheel: 8.5,
  barrel: 8.5,
  brass: 8.5,
  balance: 8.5,
  gold: 13.5,
  clamp: 8.5,
  cock: 8.7,
  bridge: 8.7,
  bridgeText: 8.7,
  plate: 8.7,
  plateRim: 8.7,
  ruby: 3.98,
  wood: 0.65,
};
const rho = (mat) => (RHO[mat] ?? 7.85) * 1e-3;
export function weighPrism(L, mat, outer, holes, h0, h1) {
  let A = 0,
    X = 0,
    Y = 0,
    XX = 0,
    YY = 0,
    XY = 0;
  const add = (p, sign) => {
    let a = 0,
      x = 0,
      y = 0,
      xx = 0,
      yy = 0,
      xy = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const [x0, y0] = p[i],
        [x1, y1] = p[(i + 1) % n],
        c = x0 * y1 - x1 * y0;
      a += c / 2;
      x += (c * (x0 + x1)) / 6;
      y += (c * (y0 + y1)) / 6;
      xx += (c * (x0 * x0 + x0 * x1 + x1 * x1)) / 12;
      yy += (c * (y0 * y0 + y0 * y1 + y1 * y1)) / 12;
      xy += (c * (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0)) / 24;
    }
    const s = (a < 0 ? -1 : 1) * sign;
    A += s * a;
    X += s * x;
    Y += s * y;
    XX += s * xx;
    YY += s * yy;
    XY += s * xy;
  };
  add(outer, 1);
  for (const h of holes) add(h, -1);
  const t = h1 - h0;
  if (!(A > 1e-9) || t <= 0) return;
  const k = t * rho(mat);
  L.push({
    m: A * k,
    x: X / A,
    y: Y / A,
    h: (h0 + h1) / 2,
    xx: (XX - (X * X) / A) * k,
    yy: (YY - (Y * Y) / A) * k,
    hh: (A * k * t * t) / 12,
    xy: (XY - (X * Y) / A) * k,
  });
}
export function weighDisc(L, mat, at, r, h0, h1) {
  const t = h1 - h0,
    m = Math.PI * r * r * t * rho(mat);
  L.push({
    m,
    x: at[0],
    y: at[1],
    h: (h0 + h1) / 2,
    xx: (m * r * r) / 4,
    yy: (m * r * r) / 4,
    hh: (m * t * t) / 12,
    xy: 0,
  });
}
export function weighRev(L, mat, P, at) {
  let V = 0,
    Hc = 0,
    R2 = 0,
    H2 = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    const dh = b[1] - a[1];
    if (!dh) continue;
    for (let k = 0; k < 4; k++) {
      const u = (k + 0.5) / 4,
        r = a[0] + (b[0] - a[0]) * u,
        h = a[1] + dh * u,
        dv = (Math.PI * r * r * dh) / 4;
      V += dv;
      Hc += dv * h;
      R2 += (dv * r * r) / 2;
      H2 += dv * (h * h + (dh * dh) / 192);
    }
  }
  const s = V < 0 ? -1 : 1;
  if (Math.abs(V) < 1e-9) return;
  const k = rho(mat),
    hc = Hc / V;
  L.push({
    m: s * V * k,
    x: at[0],
    y: at[1],
    h: hc,
    xx: (s * R2 * k) / 2,
    yy: (s * R2 * k) / 2,
    hh: Math.max(0, s * (H2 - hc * Hc)) * k,
    xy: 0,
  });
}
export function weighAppend(L, sub, xf) {
  for (const e of sub) {
    const [x, y, h] = xf.point(e.x, e.y, e.h);
    const dX = xf.dir(1, 0, 0),
      dY = xf.dir(0, 1, 0),
      dH = xf.dir(0, 0, 1);
    const q = (i, j) =>
      e.xx * dX[i] * dX[j] + e.yy * dY[i] * dY[j] + e.hh * dH[i] * dH[j] + e.xy * (dX[i] * dY[j] + dY[i] * dX[j]);
    L.push({ m: e.m, x, y, h, xx: q(0, 0), yy: q(1, 1), hh: q(2, 2), xy: q(0, 1) });
  }
}
export function weighTotal(L) {
  let m = 0,
    x = 0,
    y = 0,
    h = 0;
  for (const e of L) {
    m += e.m;
    x += e.m * e.x;
    y += e.m * e.y;
    h += e.m * e.h;
  }
  x /= m;
  y /= m;
  h /= m;
  let xx = 0,
    yy = 0,
    hh = 0;
  for (const e of L) {
    xx += e.xx + e.m * (e.x - x) ** 2;
    yy += e.yy + e.m * (e.y - y) ** 2;
    hh += e.hh + e.m * (e.h - h) ** 2;
  }
  return { mass: m, com: [x, h, -y], axis: xx + yy + m * (x * x + y * y), inertia: [yy + hh, xx + yy, xx + hh] };
}
