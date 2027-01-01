//
import { decalUV } from './decals.js';

export class DecalSink {
  constructor(geo, atlas) {
    this.g = geo;
    this.atlas = atlas;
  }
  /*                                                                                                       */
  side(side, x, y, sw, sh, w, key, col = [0.85, 0.83, 0.78], off = 0.004) {
    const r = decalUV(this.atlas, key);
    if (!sh) sh = sw / r.aspect;
    const z = side * (w + off);
    //
    //
    const dir = side > 0 ? 1 : -1;
    const x0 = x - (dir * sw) / 2,
      x1 = x + (dir * sw) / 2;
    const g = this.g;
    g.tint(col[0] ** (1 / 2.2), col[1] ** (1 / 2.2), col[2] ** (1 / 2.2));
    g.col[0] = col[0] * 255;
    g.col[1] = col[1] * 255;
    g.col[2] = col[2] * 255;
    const n = [0, 0, side];
    const a = g.v([x0, y - sh / 2, z], n, r.u0, r.v1),
      b = g.v([x1, y - sh / 2, z], n, r.u1, r.v1);
    const c = g.v([x1, y + sh / 2, z], n, r.u1, r.v0),
      d = g.v([x0, y + sh / 2, z], n, r.u0, r.v0);
    g.quad(a, b, c, d);
  }
  /*                                                                     */
  end(dir, x, y, z, sw, sh, key, col = [0.85, 0.83, 0.78], off = 0.004) {
    const r = decalUV(this.atlas, key);
    if (!sh) sh = sw / r.aspect;
    const g = this.g;
    g.col[0] = col[0] * 255;
    g.col[1] = col[1] * 255;
    g.col[2] = col[2] * 255;
    //
    const s = dir > 0 ? -1 : 1;
    const z0 = z - (s * sw) / 2,
      z1 = z + (s * sw) / 2;
    const X = x + dir * off;
    const n = [dir, 0, 0];
    const a = g.v([X, y - sh / 2, z0], n, r.u0, r.v1),
      b = g.v([X, y - sh / 2, z1], n, r.u1, r.v1);
    const c = g.v([X, y + sh / 2, z1], n, r.u1, r.v0),
      d = g.v([X, y + sh / 2, z0], n, r.u0, r.v0);
    g.quad(a, b, c, d);
  }
}
