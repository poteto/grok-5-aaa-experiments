//
import { K, S, B, piece, nutSq, extrudeX, shade, mixc, lerp } from './loads-kit.js';

export const BLOCK = [0.58, 0.46, 0.34];
const wood = (g, R, k = 1) =>
  S(g, K.WOOD, shade(mixc(BLOCK, [0.42, 0.4, 0.37], R() * 0.6), (0.88 + R() * 0.24) * k), 0.8);
const iron = (g) => S(g, K.IRON, [0.13, 0.12, 0.115], 0.6);

/*                                 */
export function baulk(g, R, x0, y0, z0, x1, y1, z1) {
  const ax = Math.abs(x1 - x0),
    ay = Math.abs(y1 - y0),
    az = Math.abs(z1 - z0),
    grain = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  wood(g, R);
  piece(g, () => B(g, x0, y0, z0, x1, y1, z1, g.lod ? 0 : 0.015, { grain, uvOff: R() * 7 }), [x0, y0, z0]);
}
/*                                                  */
export function prismZ(g, R, poly, z0, z1, k = 1) {
  wood(g, R, k);
  piece(g, () => g.extrude(poly, Math.min(z0, z1), Math.max(z0, z1), g.lod ? 0 : 0.01), [poly[0][0], poly[0][1], z0]);
}
/*                                                 */
export function prismX(g, R, poly, x0, x1, k = 1) {
  wood(g, R, k);
  piece(g, () => extrudeX(g, poly, Math.min(x0, x1), Math.max(x0, x1), g.lod ? 0 : 0.01), [x0, poly[0][1], poly[0][0]]);
}
/* 
                                                                                                                 
                                                                                                         
 */
export function tangentChock(cu, cv, r, k, y0, out, top, ang = 0.75, umin = 0.05) {
  const nu = Math.cos(ang),
    nv = -Math.sin(ang); //
  const pu = nu * r,
    pv = cv + nv * r;
  const uAt = (y) => pu + ((y - pv) * -nv) / nu; //
  const yt = Math.min(top, pv + ((out - pu) * nu) / -nv - 0.06);
  let u0 = uAt(y0),
    yb = y0;
  if (u0 < umin) {
    u0 = umin;
    yb = pv + ((u0 - pu) * nu) / -nv;
  }
  const P = [
    [u0, y0],
    [out, y0],
    [out, yt],
    [uAt(yt), yt],
  ];
  if (yb > y0 + 0.005) P.push([u0, yb]);
  return P.map(([u, y]) => [cu + k * u, y]);
}
/*                                                         */
export function strutX(g, R, foot, head, w, x0, x1) {
  const dz = head[0] - foot[0],
    dy = head[1] - foot[1],
    h = ((w / 2) * Math.hypot(dz, dy)) / Math.abs(dy);
  prismX(
    g,
    R,
    [
      [foot[0] - h, foot[1]],
      [foot[0] + h, foot[1]],
      [head[0] + h, head[1]],
      [head[0] - h, head[1]],
    ],
    x0,
    x1,
  );
}
/*                                                  */
export function strapZ(g, x, y0, y1, z, s, w = 0.1) {
  if (g.lod === 2) return;
  iron(g);
  B(g, x - w / 2, y0, z, x + w / 2, y1, z + s * 0.015, 0);
  const n = Math.max(2, Math.round((y1 - y0) / 0.2));
  for (let i = 0; i < n; i++) {
    const y = lerp(y0 + 0.05, y1 - 0.05, i / (n - 1));
    S(g, K.IRON, [0.36, 0.33, 0.3], 0.6);
    if (g.lod)
      B(g, x - 0.026, y - 0.026, z + s * 0.015, x + 0.026, y + 0.026, z + s * 0.04, 0, { skip: s > 0 ? '-z' : '+z' });
    else nutSq(g, [x, y, z + s * 0.015], [0, 0, s], 0.032);
  }
}
/*                                                               */
export function stackZ(g, R, x0, x1, y, n, t, z0, z1, step = 0) {
  for (let i = 0; i < n; i++) baulk(g, R, x0 + i * step, y + i * t, z0, x1 - i * step, y + (i + 1) * t, z1);
  return y + n * t;
}
/*                                            */
export function wedge(g, R, x0, x1, y, h, z0, z1) {
  prismZ(
    g,
    R,
    [
      [x0, y],
      [x1, y],
      [x1, y + h],
      [x0, y + h * 0.25],
    ],
    z0,
    z1,
    1.25,
  );
}
/* 
                                                                                                      
                                             
 */
export function cradle(cu, cv, r, k, y0, out, top, a0 = 1.0, a1 = 0.6, umin = 0.3) {
  const am = (a0 + a1) / 2,
    ym = cv - (r / Math.cos((a0 - a1) / 2)) * Math.sin(am);
  const lo = tangentChock(cu, cv, r, k, y0, out, ym, a0, umin);
  const hi = tangentChock(cu, cv, r, k, ym, out, top, a1, umin);
  //
  const h = hi[2][1] - ym;
  hi[2] = [hi[2][0], ym + h * 0.45];
  hi.splice(3, 0, [lerp(hi[2][0], hi[3][0], 0.6), ym + h]);
  return [lo, hi];
}
/*                                                  */
export function strapX(g, z, y0, y1, x, s, w = 0.09) {
  if (g.lod === 2) return;
  iron(g);
  B(g, x, y0, z - w / 2, x + s * 0.015, y1, z + w / 2, 0);
  const n = Math.max(2, Math.round((y1 - y0) / 0.2));
  for (let i = 0; i < n; i++) {
    const y = lerp(y0 + 0.06, y1 - 0.06, i / (n - 1));
    B(g, x + s * 0.015, y - 0.025, z - 0.025, x + s * 0.04, y + 0.025, z + 0.025, 0, { skip: s > 0 ? '-x' : '+x' });
  }
}
