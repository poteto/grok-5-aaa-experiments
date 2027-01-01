//
import { basis, lathe, tube, rod, torus, T, bezier, beam, lerp, TAU, Y, Z } from '../../models/yard-geo.js';
import { VARIANT, ENGINES } from './drive-spec.js';

//
export function bell(R, L, rt, a0, a1) {
  const t0 = Math.tan(a0),
    t1 = Math.tan(a1),
    r0 = rt * 1.12,
    h0 = rt * 0.45;
  const hc = (R - r0 + t0 * h0 - t1 * L) / (t0 - t1),
    rc = r0 + t0 * (hc - h0);
  return (u) => {
    const v = 1 - u;
    return [v * v * r0 + 2 * u * v * rc + u * u * R, v * v * h0 + 2 * u * v * hc + u * u * L];
  };
}

export function buildEngines(p) {
  const regen = VARIANT === 'regen';
  const gO = p.g('dvBell'),
    gI = p.g('dvLiner'),
    gH = p.g('dvHoop'),
    gP = p.g('dvPipe'),
    gK = p.g('dvPump'),
    gF = p.g('dvFrame'),
    gS = p.g('dvStub'),
    gW = p.g('dvWrap');
  ENGINES.forEach(([y, z, R, x, L, rt], k) => {
    const s = R / 6.5,
      N = R > 5 ? 48 : 28;
    const B = bell(R, L, rt, regen ? 0.62 : 0.66, regen ? 0.2 : 0.17);
    const prof = (u0, u1, n, d = 0) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const q = B(lerp(u0, u1, i / n));
        return [q[0] + d, q[1]];
      });
    const at = (r, h, a) => [r * Math.cos(a), h, r * Math.sin(a)];
    const root = x + 470; //
    //
    gO.with(basis(Y, [-1, 0, 0], Z, [x, y, z]), () => {
      //
      const inner = [[0, -rt * 2.6], [rt * 1.5, -rt * 2.4], [rt * 1.5, -rt * 1.3], [rt, 0], ...prof(0, 1, 16)];
      lathe(gI, inner, N, { crease: 1.0, inward: true });
      const split = regen ? 0 : 0.3;
      if (!regen)
        lathe(gS, [[rt * 1.7, -rt * 1.4], [rt + 0.3 * s, 0], ...prof(0, split, 6, 0.3 * s)], N, { crease: 0.8 });
      lathe(gO, [...(regen ? [[rt + 0.3 * s, 0]] : []), ...prof(split, 1, 14, 0.22 * s)], N, { crease: 1.0 });
      //
      const lip = (regen ? 0.42 : 0.3) * Math.max(s, 0.8);
      gH.with(T(0, L - lip * 0.3, 0), () => torus(gH, R + lip * 0.55, lip, N, 8));
      const hoop = (u, hgt, w, g = gH) => {
        const [r, h] = B(u),
          [r2, h2] = B(Math.min(1, u + w / L));
        lathe(
          g,
          [
            [r, h - 0.15 * s],
            [r + hgt, h + 0.1 * s],
            [r2 + hgt, h2],
            [r2, h2 + 0.25 * s],
          ],
          N,
          { crease: 0.4 },
        );
      };
      //
      const out = Math.hypot(y + 3, z) < 1 ? 0.9 : Math.atan2(z, y + 3);
      if (regen) {
        for (const u of [0.16, 0.3, 0.45, 0.6, 0.76, 0.9]) hoop(u, 0.55 * s, 0.5 * s);
        //
        for (const [da, jog, pr] of [
          [-0.55, 0, 0.42],
          [0.75, 0.45, 0.34],
          [2.9, 0, 0.38],
        ]) {
          const pts = [at(3.0 * s, -3.5 * s, out + da), at(3.6 * s, -0.5 * s, out + da)];
          for (let i = 0; i <= 10; i++) {
            const u = 0.08 + (0.86 * i) / 10,
              [r, h] = B(u),
              j = jog * Math.min(1, Math.max(0, (u - 0.42) / 0.14));
            pts.push(at(r + 1.05 * s, h, out + da + j));
          }
          const [r, h] = B(0.97);
          pts.push(at(r + 0.3 * s, h, out + da + jog));
          tube(gP, pts, pr * s, 8);
        }
      } else {
        const [r, h] = B(split);
        gP.with(T(0, h, 0), () => torus(gP, r + 0.75 * s, 0.55 * s, N, 8));
        hoop(0.62, 0.45 * s, 0.5 * s);
        hoop(0.84, 0.3 * s, 0.35 * s, gS);
        //
        const a = out + 0.6;
        tube(
          gP,
          bezier(
            at(3.4 * s, -4 * s, a),
            at(5.2 * s, -2 * s, a),
            at(r + 1.8 * s, h - 3 * s, a + 0.2),
            at(r + 0.6 * s, h, a + 0.25),
            10,
          ),
          0.6 * s,
          8,
        );
      }
      //
      lathe(
        gS,
        [
          [0, -6.2 * s],
          [1.2 * s, -6.0 * s],
          [rt + 1.0 * s, -5.0 * s],
          [rt + 1.1 * s, -4.4 * s],
          [rt + 0.9 * s, -rt * 1.4],
          [rt + 0.3 * s, 0],
        ],
        24,
        { crease: 0.7 },
      );
      lathe(
        gF,
        [
          [1.3 * s, root - 1],
          [1.3 * s, -6.6 * s],
          [1.8 * s, -6.2 * s],
          [1.0 * s, -5.6 * s],
        ],
        12,
      );
      //
      for (const [da, q] of [
        [-1.3, 1],
        [1.7, 0.8],
      ]) {
        const a = out + da,
          c = at(3.5 * s, -3.6 * s, a);
        gK.with(T(c[0], c[1], c[2]), () =>
          lathe(
            gK,
            [
              [0, -2.6 * s],
              [0.9 * s * q, -2.4 * s],
              [1.1 * s * q, -1 * s],
              [1.5 * s * q, -0.6 * s],
              [1.5 * s * q, 0.4 * s],
              [1.0 * s * q, 0.8 * s],
              [0.9 * s * q, 1.8 * s],
              [0, 2.1 * s],
            ],
            14,
            { crease: 0.7 },
          ),
        );
        tube(
          gP,
          bezier(
            at(3.5 * s, -3.6 * s, a),
            at(4.6 * s, -3.4 * s, a + 0.5),
            at(3.8 * s, -5.6 * s, a + 0.8),
            at(1.6 * s, -5.4 * s, a + 0.9),
            8,
          ),
          0.45 * s,
          8,
        );
        tube(
          gW,
          [at(3.5 * s, -6 * s, a), at(3.7 * s, -8 * s, a), at(4.4 * s, root + 3, a), at(4.4 * s, root, a)],
          0.8 * s * q,
          10,
        );
      }
      //
      for (let i = 0; i < 3; i++) {
        const a = out + 0.2 + (i * TAU) / 3;
        rod(gF, at(1.6 * s, -6.4 * s, a), at(6.2 * s, root + 1, a), 0.45 * s, 6);
      }
      for (const da of [0, 1.57]) {
        const [r, h] = B(0.14);
        rod(gP, at(5.2 * s, root + 2, out + da), at(r + 0.2, h, out + da), 0.3 * s, 6);
        rod(
          gK,
          at(5.2 * s, root + 2, out + da),
          at(lerp(5.2 * s, r, 0.5), lerp(root + 2, h, 0.5), out + da),
          0.5 * s,
          8,
          true,
        );
      }
    });
  });
  //
  for (const [y, z, R] of ENGINES) {
    const s = R / 6.5;
    gF.with(basis(Y, [-1, 0, 0], Z, [-474, y, z]), () =>
      lathe(
        gF,
        [
          [5.6 * s, 0],
          [5.6 * s, 3.6],
          [5.0 * s, 4.4],
          [0, 4.4],
        ],
        24,
        { crease: 0.5 },
      ),
    );
  }
  for (let k = 1; k < ENGINES.length; k++) {
    const [y, z] = ENGINES[k],
      [y0, z0] = regen ? ENGINES[0] : [-3, 0];
    beam(gF, [-479, y0, z0], [-477.5, y, z], 1.6, 1.8, 0.2, [-1, 0, 0]);
  }
}
