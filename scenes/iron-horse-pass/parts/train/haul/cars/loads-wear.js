//
//
//
import { K, S, L, tint, sat, sstep, noise2, fbm, lerp, mixc, repaint } from './loads-kit.js';

export const OIL = [0.07, 0.07, 0.072];
export const SOOT = [0.17, 0.168, 0.168];

/*                                                                                                              */
export function oilAt(src, x, y, z) {
  let v = 0;
  for (const [sx, sy, sz, r, run, k] of src) {
    const dx = x - sx,
      dy = y - sy,
      dz = (z - sz) * 0.6;
    if (Math.abs(dx) > r * 1.8 || dy > r * 1.8 || dy < -r - run * 1.3 || Math.abs(dz) > r * 1.5) continue;
    const n = noise2(x * 3.1 + z * 2.3 + sx, y * 3.3 + sy),
      d = Math.sqrt(dx * dx + dy * dy + dz * dz) / r + (n - 0.5) * 0.7;
    let o = sstep(1.25, 0.45, d);
    if (dy < 0 && run > 0) {
      const st = noise2(dx * 7 + dz * 5 + sx * 3, 1.7 + sy),
        w = Math.hypot(dx, dz) / (r * (0.9 - 0.4 * sat(-dy / run)));
      o = Math.max(o, sstep(1.1, 0.4, w) * sstep(run * (0.5 + 0.8 * st), 0, -dy) * (0.55 + 0.6 * st));
    }
    v = Math.max(v, o * k);
  }
  return sat(v);
}
/*                                                                   */
export function oil(g, v0, src, v1 = g.nv) {
  repaint(
    g,
    v0,
    (c, x, y, z, i) => {
      const o = oilAt(src, x, y, z);
      if (o < 0.02) return null;
      const metal = g.M[i * 4 + 1] === K.METAL;
      return mixc(c, metal ? [0.15, 0.145, 0.14] : OIL, o * (metal ? 0.7 : 0.85));
    },
    [K.PAINT, K.GLOSS, K.METAL, K.PLATE],
    v1,
  );
}

/*                                                                                                            */
export function plateX(g, cy, cz, r, x0, x1, a0, a1, col, o = {}) {
  const nu = o.nu || L(g, 6, 4, 2),
    nv = o.nv || L(g, 10, 6, 4),
    f = typeof col === 'function' ? col : () => col;
  S(g, o.kind ?? K.PAINT, f(0.5, 0.5), o.wear ?? 0.4);
  const b = g.nv,
    rag = o.rag || 0;
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const u = i / nu,
        v = j / nv;
      let x = lerp(x0, x1, u),
        a = lerp(a0, a1, v);
      if (rag) {
        //
        const eu = i === 0 ? 1 : i === nu ? -1 : 0,
          ev = j === 0 ? 1 : j === nv ? -1 : 0;
        x += eu * rag * noise2(a * 6 + x0 * 3, i);
        a += ((ev * rag) / r) * noise2(x * 6 + 2, j + a0);
      }
      const ca = Math.cos(a),
        sa = Math.sin(a);
      tint(g, f(u, v, x, a));
      g.v([x, cy + ca * r, cz + sa * r], [0, ca, sa], x, a * r);
    }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const k = b + i * (nv + 1) + j;
      g.quad(k, k + 1, k + nv + 2, k + nv + 1);
    }
  return b;
}

/*                                                                                                               */
export function patchZ(g, x0, x1, y0, y1, z, s, col, o = {}) {
  const nu = o.nu || L(g, 8, 5, 2),
    nv = o.nv || L(g, 8, 5, 2),
    f = typeof col === 'function' ? col : () => col;
  S(g, o.kind ?? K.PAINT, f(0.5, 0.5, (x0 + x1) / 2, (y0 + y1) / 2), o.wear ?? 0.5);
  const b = g.nv,
    inset = o.inset || (() => 0);
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const u = i / nu,
        v = j / nv,
        y = lerp(y0, y1, v),
        e = inset(y),
        x = lerp(x0 + e, x1 - e, u);
      tint(g, f(u, v, x, y));
      g.v([x, y, z], [0, 0, s], x, y);
    }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const k = b + i * (nv + 1) + j;
      g.quad(k, k + 1, k + nv + 2, k + nv + 1);
    }
  return b;
}

/*                                                                                                */
export function wheelWear(g, v0, cx, cy, R, side) {
  repaint(
    g,
    v0,
    (c, x, y) => {
      const dx = x - cx,
        dy = y - cy,
        r = Math.hypot(dx, dy),
        a = Math.atan2(dy, dx) + (side > 0 ? 0 : 1.0);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const n = fbm(ca * 1.6 + r * 1.2 + side * 5, sa * 1.6 + r * 0.8);
      //
      const arc = Math.max(sstep(0.45, 0.9, Math.cos(a - 1.2)), 0.7 * sstep(0.5, 0.9, Math.cos(a - 2.4)));
      const w = sat(arc * (0.75 + 0.8 * (n - 0.4)) + sstep(0.62, 0.75, n) * 0.3) * sstep(0.3, 0.6, r / R + 0.2);
      const q = mixc(c, [0.24, 0.27, 0.31], w * 0.3);
      const fling = noise2(ca * 5 + side, sa * 5 + r),
        o = sstep(0.62 + 0.25 * fling, 0.22, r);
      return mixc(q, OIL, o * 0.5);
    },
    [K.PAINT],
  );
}
