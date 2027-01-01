//
//
import {
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
  cbox,
  box,
  rod,
  tube,
  cyl,
  lathe,
  beam,
  torus,
  sphere,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  dot,
  neg,
  lerp3,
  dist,
  frameX,
  frameY,
  frameZ,
  rotAxis,
  xfD,
  TAU,
  X,
  Y,
  Z,
} from './yard-geo.js';
import { pier, boxTruss, girder, taper, collar, strut, tone } from './yard-truss.js';
import { KEEL, keelBottom, keelHalf } from './yard-dock.js';
import { pressureModule, POWER } from './yard-dockfit.js';
import { equipName } from './yard-greebles.js';
import * as P from './yard-parts.js';
import { LAYOUT_SUN } from './yard-base.js';

const PI = Math.PI;
//
export const SUN_REF = LAYOUT_SUN.slice();

//
export function wingFrame(axis, normal, o) {
  const x = norm(axis);
  const z = norm(sub(normal, mul(x, dot(normal, x))));
  return basis(x, cross(z, x), z, o);
}
//
export function edgeOnNormal(axis, park = 0) {
  //
  let n = cross(norm(axis), SUN_REF);
  if (n[1] < 0) n = neg(n);
  const level = norm(sub(Y, mul(norm(axis), dot(Y, norm(axis)))));
  n = norm(madd(n, level, 0.35));
  return xfD(rotAxis(axis, park), n);
}
//
export function sunFacingNormal(axis, park = 0) {
  const n = norm(sub(SUN_REF, mul(norm(axis), dot(SUN_REF, norm(axis)))));
  return xfD(rotAxis(axis, park), n);
}

//
//
export function defineRadWing(kit, name, L, H, o = {}) {
  const strips = o.strips || 3,
    n = o.n || 8;
  const mat = o.mat || 'sRad';
  kit.define(
    name,
    (p, lod) => {
      const g = p.g(mat),
        gf = p.g('yAlu'),
        gj = p.g('yTrussNode'),
        gp = p.g('yAluDark'),
        gw = p.g('yBeta');
      const gap = 0.8;
      const sh = (H - gap * (strips - 1)) / strips;
      const x0 = 4.5;
      const pw = (L - x0) / n;
      //
      gj.with(RZ(-PI / 2), () => {
        cyl(gj, 1.5, -1.2, 1.4, lod ? 12 : 24, { ch: 0.12 });
        cyl(gp, 1.7, 0.2, 0.6, lod ? 12 : 24, { ch: 0.05 });
      });
      cbox(gj, 2.4, 3.4, 2.6, 0.15, [2.4, 0, 0]);
      //
      cbox(gj, 1.0, H + 0.6, 1.2, 0.08, [x0 - 0.6, 0, 0]);
      for (const s of [-1, 1]) rod(gp, [3.2, s * 1.2, 0.9], [x0 - 0.6, s * (H / 2 - 0.5), 0.9], 0.18, lod ? 5 : 8);
      for (let k = 0; k < strips; k++) {
        const yc = -H / 2 + sh / 2 + k * (sh + gap);
        //
        for (const s of [-1, 1])
          rod(gp, [x0 - 0.6, yc + s * (sh / 2 - 0.15), -0.35], [L, yc + s * (sh / 2 - 0.15), -0.35], 0.13, lod ? 4 : 8);
        for (let i = 0; i < n; i++) {
          const xa = x0 + i * pw,
            xc = xa + pw / 2;
          const fold = (i % 2 ? 1 : -1) * 0.05;
          g.with(M(T(xc, yc, 0), RY(fold)), () => {
            //
            if (mat === 'sRad') {
              //
              const v0 = g.nv,
                row = Math.min(3, Math.floor((i / n) * 4)),
                col = (k * 3 + ((i * 7) >> 1)) % 4;
              box(g, pw - 0.3, sh - 0.5, 0.14);
              for (let z = v0; z < g.nv; z++) {
                const fu = Math.min(1, Math.max(0, (g.v[z * 16] - xc) / (pw - 0.3) + 0.5)),
                  fv = Math.min(1, Math.max(0, (g.v[z * 16 + 1] - yc) / (sh - 0.5) + 0.5));
                g.v[z * 16 + 6] = (col + 0.01 + fu * 0.98) * 8.4;
                g.v[z * 16 + 7] = (row + 0.01 + fv * 0.98) * 6.9;
              }
            } else {
              g.uvOff = [(pw - 0.3) / 2, (sh - 0.5) / 2];
              cbox(g, pw - 0.3, sh - 0.5, 0.14, lod ? 0 : 0.03, [0, 0, 0]);
              g.uvOff = [0, 0];
            }
            if (lod === 0) {
              for (const s of [-1, 1]) box(gf, pw - 0.25, 0.16, 0.26, [0, s * (sh / 2 - 0.3), 0]);
              for (const s of [-1, 1]) box(gf, 0.16, sh - 0.5, 0.26, [s * (pw / 2 - 0.2), 0, 0]);
            } else if (lod === 1) {
              for (const s of [-1, 1]) box(gf, pw - 0.25, 0.16, 0.26, [0, s * (sh / 2 - 0.3), 0]);
            }
          });
          //
          if (lod < 2) {
            rod(gj, [xa, yc - sh / 2 + 0.3, 0], [xa, yc + sh / 2 - 0.3, 0], 0.11, lod ? 4 : 6);
            if (lod === 0)
              for (const s of [-1, 1])
                tube(
                  gw,
                  [
                    [xa - 0.5, yc + s * (sh / 2 - 0.15), -0.35],
                    [xa, yc + s * (sh / 2 - 0.15), -0.7],
                    [xa + 0.5, yc + s * (sh / 2 - 0.15), -0.35],
                  ],
                  0.1,
                  5,
                );
          }
          //
          if (lod < 2) {
            const zs = -0.75;
            rod(gf, [xa, yc - sh * 0.3, zs], [xa + pw, yc + sh * 0.3, zs], 0.06, 4);
            rod(gf, [xa, yc + sh * 0.3, zs - 0.1], [xa + pw, yc - sh * 0.3, zs - 0.1], 0.06, 4);
            if (lod === 0) cbox(gj, 0.3, 0.3, 0.3, 0.03, [xc, yc, zs - 0.05]);
          }
        }
        //
        cbox(gf, 0.4, sh, 0.5, 0.05, [L + 0.1, yc, 0]);
      }
      //
      if (lod < 2) rod(gj, [L + 0.1, -H / 2, -0.4], [L + 0.1, H / 2, -0.4], 0.12, 6);
    },
    { lods: 3, lodDist: [160, 600] },
  );
}

//

//
export function buildRadiators(ctx) {
  const { kit, rand } = ctx;
  defineRadWing(kit, 'radWing', 80, 28, { strips: 3, n: 9 });
  ctx.anchors.radiators = [];
  const mast = (name, mount, root, axis, normal, sweep = [0, 0, 0]) => {
    kit.merge(
      T(0, 0, 0),
      (p) => {
        pier(p, mount, root, 7, 7, 5, 5, { chord: 'dChord', bay: 7, clad: [] });
        cbox(p.g('dJoint'), 7, 7, 7, 0.8, root);
        cbox(p.g('dModule'), 6, 6, 6, 0.5, lerp3(mount, root, 0.55));
        const side = norm(cross(norm(sub(root, mount)), axis));
        for (const e of [-1, 1]) rod(p.g('dChord'), madd(mount, side, e * 4), madd(root, side, e * 3), 0.5, 8);
      },
      { at: root },
    );
    for (const e of [-1, 1]) {
      const a = norm(add(mul(norm(axis), e), sweep)),
        n = norm(normal);
      kit.place(name, wingFrame(a, n, madd(root, a, 4)), { seed: rand() });
      ctx.anchors.radiators.push({ root, axis: a, normal: n });
    }
  };
  const { x, y, z } = POWER;
  mast('radWing', [x, y - 6, z - 4], [x, y - 24, z - 24], [1, 0, -0.25], [0.1, 0.75, 0.65], [0, -0.15, -0.7]);
}
