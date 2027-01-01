import * as G from './geo.js';
const { T, M, RX, RY, RZ, TAU } = G;
import { pgDep, pgSat } from './l2-paygeo.js';
export { pgDep, pgSat };
const pg = (k, n, a) => (k.pg ? k.pg[n]?.(...a) : ((globalThis.__pgHost ||= k.constructor), false));

/*                                                                 */
export function tieDown(k, u, y, v) {
  if (pg(k, 'tieDown', arguments)) return;
  k.c('hTape', 'y', 0.0105, 0.004, u, y, v, 12, { ch: 0, caps: true });
  k.lathe(
    'hTapeS',
    'y',
    [
      [0.0075, 0],
      [0.0075, 0.001],
      [0.0042, 0.002],
      [0.0038, 0.0038],
      [0, 0.0048],
    ],
    u,
    y + 0.0015,
    v,
    10,
    { crease: 0.7 },
  );
}
/*                                                   */
export function cell(k, m, pts, x0, z0, w, h, r) {
  const g = k.g(m),
    base = g.nv;
  const ou = 40 + (Math.round(w / 0.0005) + 200 * Math.floor(r * 16)) * 0.04 + 0.006,
    ov = 40 + (Math.round(h / 0.0005) + 200 * Math.floor((r * 256) % 16)) * 0.04 + 0.006;
  for (const p of pts) g.vert(p[0], p[1], p[2], 0, 1, 0, ou + (p[0] - x0) * 0.4, ov + (p[2] - z0) * 0.4, 1, 0, 0, -1);
  for (let i = 1; i < pts.length - 1; i++) g.tri(base, base + i, base + i + 1);
}
/*                                               */
export function interconnect(k, x0, x1, z1, y, g) {
  for (const f of [0.25, 0.75]) {
    const x = x0 + (x1 - x0) * f;
    for (const o of [0]) {
      const a = x + o - 0.0028,
        b = x + o + 0.0028,
        yy = y + 0.0005,
        zc = z1 + g;
      k.quad('hBus', [a, yy, z1 - 0.002], [b, yy, z1 - 0.002], [b, yy + 0.0008, zc], [a, yy + 0.0008, zc], [0, 1, 0]);
      k.quad(
        'hBus',
        [a, yy + 0.0008, zc],
        [b, yy + 0.0008, zc],
        [b, yy, z1 + 2 * g + 0.002],
        [a, yy, z1 + 2 * g + 0.002],
        [0, 1, 0],
      );
    }
  }
}
export function helix(k, m, R, r, y0, y1, turns, per = 12, sides = 5) {
  const n = Math.round(turns * per),
    p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = t * turns * TAU;
    p.push([Math.cos(a) * R, y0 + (y1 - y0) * t, Math.sin(a) * R]);
  }
  G.tube(k.g(m), p, r, sides, { caps: false });
}
export function hinge(k, x, y, z, e, pitch) {
  if (pg(k, 'hinge', arguments)) return;
  k.to(x, y, z, () => helix(k, 'hGun', 0.0095, 0.0014, -0.008, 0.008, 4, 8, 4));
  for (const q of [-1, 1]) {
    k.c('hRace', 'y', 0.0112, 0.002, x, y + q * 0.032, z, 12, { ch: 0 });
    k.bolt('hGun', [q, 0, 0], x + q * (pitch / 2 + 0.004), y + q * 0.02, z - e * 0.02, 0.0022);
  }
}
export function holdDown(k, x, y, z, y2) {
  if (pg(k, 'holdDown', arguments)) return;
  k.bolts('hGun', 'x', 0.0125, 6, 0.0018, x + 0.008, y, z);
  k.c('hRace', 'x', 0.011, 0.002, x + 0.009, y, z, 16, { ch: 0 });
  k.c('hThread', 'x', 0.004, 0.008, x + 0.021, y, z, 10, { ch: 0 });
  k.bolts('hGun', 'x', 0.008, 4, 0.0016, x + 0.008, y2, z);
}
export function handleFoot(k, bx, dy, zz, x, hl, e, r) {
  if (pg(k, 'handleFoot', arguments)) return;
  k.bolt('hGun', 'y', bx - 0.005, dy + 0.015, zz + e * 0.011, 0.0035);
  k.bolt('hGun', 'y', bx - 0.005, dy + 0.015, zz - e * 0.011, 0.0035);
  k.b('hGun', 0.002, 0.014, 0.024, bx + 0.0135, dy - 0.004, zz, 0);
  k.c('hAluD', 'z', r * 0.8, 0.004, x, 0, e * (hl + 0.024), 20, { ch: 0.001 });
  k.bolt('hGun', [0, 0, e], x, 0, e * (hl + 0.026), 0.004);
  k.c('hRace', 'z', r + 0.0024, 0.002, x, 0, e * (hl + 0.004), 20, { ch: 0 });
}
export function dish(k, R, Y, f) {
  if (pg(k, 'dish', arguments)) return;
  for (let i = 0; i < 4; i++) k.torus('hBrass', 'y', 0.0105 + i * 0.0018, 0.0009, 0, 0.019 + i * 0.006, 0, 16, 4);
  k.bolts('hAlu', [0, -1, 0], 0.028, 8, 0.0025, 0, -0.026, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5,
      c = Math.cos(a),
      s = Math.sin(a);
    const p0 = [c * R * 0.8, Y(R * 0.8), s * R * 0.8],
      p1 = [c * 0.014, f, s * 0.014];
    k.rod('hAluD', G.lerp3(p0, p1, 0.03), G.lerp3(p0, p1, 0.14), 0.0036, 8);
    k.rod('hAluD', G.lerp3(p0, p1, 0.86), p1, 0.0034, 8);
  }
  k.c('hAluD', 'y', 0.006, 0.006, 0, f + 0.006, 0, 10);
}
export function service(k, w, h) {
  if (pg(k, 'service', arguments)) return;
  for (const u of [-0.22, 0.22]) {
    const x = u * w;
    k.c('hAluD', 'y', 0.014, 0.008, x, 0.022, 0, 6);
    k.c('hBrass', 'y', 0.009, 0.016, x, 0.032, 0, 16);
    k.c('hKnurl', 'y', 0.0115, 0.009, x, 0.042, 0, 18, { ch: 0.001 });
    k.c('hTi', 'y', 0.006, 0.003, x, 0.048, 0, 6);
    k.tube(
      'hAlu',
      [
        [x + 0.011, 0.042, 0],
        [x + 0.017, 0.036, 0.012],
        [x + 0.012, 0.022, 0.02],
        [x, 0.019, 0.02],
      ],
      0.0009,
      4,
      0.006,
    );
  }
  for (const a of [-1, 1])
    for (const b of [-1, 1]) k.bolt('hAlu', 'y', a * (w / 2 - 0.006), 0.018, b * (h / 2 - 0.006), 0.0022);
}
export function satExtras(k, { y1, yb, top, Rg, fw, fh, cz, yc, face, SPEC }) {
  if (pg(k, 'satExtras', arguments)) return;
  k.to(0, y1, 0, () => {
    const R = 0.068;
    k.at(M(T(0.14, 0, 0.15), RX(0.15), RZ(-0.15)), () => {
      k.ring('hAluD', 'y', R + 0.002, R + 0.009, 0.005, 0, 0.112, 0, 40);
      k.bolts('hGun', 'y', R + 0.0062, 12, 0.0018, 0, 0.1145, 0);
      k.ring('hDark', 'y', R - 0.014, R - 0.004, 0.002, 0, 0.105, 0, 32);
      k.ring('hDark', 'y', R - 0.016, R - 0.004, 0.002, 0, 0.085, 0, 32);
    });
    k.at(M(T(-0.09, 0.068, 0.2), RY(-2.3)), () => {
      for (const e of [-1, 1]) {
        k.c('hRace', 'x', 0.009, 0.003, e * 0.036, 0.015, 0, 14, { ch: 0 });
        k.bolt('hGun', [e, 0, 0], e * 0.0375, 0.015, 0, 0.004);
      }
    });
    k.bolts('hAlu', 'y', 0.018, 8, 0.002, -0.09, 0.042, 0.2);
    k.at(M(T(0.17, 0.0, -0.17), RX(-0.45), RZ(-0.45)), () => {
      for (let i = 0; i < 4; i++) {
        const t = 0.25 + i * 0.2,
          r = 0.022 + 0.019 * t;
        k.ring('hDark', 'y', r - 0.005, r + 0.001, 0.0015, 0, 0.05 + 0.07 * t, 0, 24);
      }
    });
    k.bolts('hGun', 'y', 0.023, 6, 0.002, -0.1, 0.049, -0.1);
    for (const [x, z] of [
      [-0.075, -0.015],
      [-0.068, 0.08],
      [-0.082, 0.135],
    ]) {
      k.b('hTapeS', 0.022, 0.004, 0.008, x, 0.027, z, 0.001);
      k.bolt('hGun', 'y', x + 0.008, 0.029, z, 0.002);
    }
    k.b('hTape', 0.012, 0.003, 0.07, -0.1, 0.0375, -0.1, 0);
  });
  for (let i = 0; i < 18; i++) {
    const a = ((i + 0.5) / 18) * TAU + SPEC.clampPhase;
    if (i % 6 === 0 || i % 6 === 5) continue;
    k.at(RY(a), () => k.b('hAluD', 0.003, 0.018, 0.036, Rg.neck + 0.0005, yb + Rg.lip + 0.02, 0, 0));
  }
}

/*                                                                                 */
export function bearing(k, a, x, y, z, r, pin = r * 0.5) {
  if (pg(k, 'bearing', arguments)) return;
  k.on([x, y, z], a, () => {
    k.lathe(
      'hRace',
      'y',
      [
        [r, -0.001],
        [r, 0.005],
        [r * 0.78, 0.005],
      ],
      0,
      0,
      0,
      12,
    );
    k.lathe(
      'hBlack',
      'y',
      [
        [r * 0.8, 0.003],
        [0, 0.003],
      ],
      0,
      0,
      0,
      12,
    );
    k.lathe(
      'hRace',
      'y',
      [
        [pin * 1.35, 0.003],
        [pin * 1.35, 0.0065],
        [0, 0.0065],
      ],
      0,
      0,
      0,
      10,
    );
    k.c('hTi', 'y', pin * 1.15, 0.008, 0, 0.009, 0, 6, { ch: 0 });
    k.c('hThread', 'y', pin * 0.7, 0.006, 0, 0.015, 0, 8, { ch: 0 });
  });
}
/*                                                              */
export function strutEnds(k, a, b, r, e, band) {
  if (pg(k, 'strutEnds', arguments)) return;
  const u = G.norm(G.sub(b, a));
  if (band) {
    k.rod('hGun', G.madd(a, u, e * 2.6), G.madd(a, u, e * 2.6 + 0.018), r * 1.03, 12);
    k.rod('hGun', G.madd(a, u, e * 2.6 + 0.026), G.madd(a, u, e * 2.6 + 0.032), r * 1.03, 12);
  }
  for (const [p, s] of [
    [a, 1],
    [b, -1],
  ]) {
    k.rod('hThread', G.madd(p, u, s * e * 0.1), G.madd(p, u, s * e * 0.72), r * 0.66, 8);
    k.rod('hAluD', G.madd(p, u, s * e * 1.3), G.madd(p, u, s * e * 1.9), r * 1.08, 10);
    k.rod('hGun', G.madd(p, u, s * e * 1.9), G.madd(p, u, s * e * 2.0), r * 1.1, 10);
  }
}
/*                                    */
export function nodeCap(k, p, r) {
  if (pg(k, 'nodeCap', arguments)) return;
  for (const s of [-1, 1]) {
    k.c('hAluD', 'x', r * 0.62, r * 0.3, p[0] + s * r * 0.85, p[1], p[2], 10, { ch: 0 });
    k.bolt('hAlu', [s, 0, 0], p[0] + s * r, p[1], p[2], r * 0.25);
  }
}
export function deck(k, { Rg, PIV, y1, CLAMPS, SPRINGS }) {
  if (pg(k, 'deck', arguments)) return;
  for (const a of CLAMPS)
    k.at(RY(a), () => {
      for (const e of [-1, 1]) {
        bearing(k, [0, 0, e], PIV.r, PIV.y, e * 0.042, 0.017, 0.008);
        k.bolt('hAlu', [0, 0, e], PIV.r - 0.035, y1 + 0.012, e * 0.042, 0.004);
      }
    });
  for (const [x, z] of SPRINGS) k.c('hTi', 'y', 0.046, 0.012, x, y1 - 0.01, z, 14, { ch: 0 });
  k.bolts('hAlu', 'y', 0.09, 8, 0.004, 0, -0.022, 0);
}
export function head(k, { Rg, top, tail, SPRINGS, PADS, CRADLE }) {
  if (pg(k, 'head', arguments)) return;
  for (const [x, z] of SPRINGS) {
    k.c('hTi', 'y', 0.047, 0.014, x, top + 0.012, z, 14, { ch: 0 });
    k.c('hBrass', 'y', 0.016, 0.03, x, top + 0.02, z, 8, { ch: 0 });
  }
  for (let i = 0; i < 20; i++)
    k.at(RY(((i + 0.5) / 20) * TAU), () => {
      if (i % 2) k.bolt('hGun', 'x', Rg.r + 0.045, top - 0.021, 0, 0.005);
      else k.b('hGun', 0.004, 0.014, 0.05, Rg.r + 0.0445, top - 0.021, 0, 0);
    });
  k.c('hAluD', 'y', 0.046, 0.02, 0, tail + 0.33, 0, 20);
  k.c('hAluD', 'y', 0.046, 0.02, 0, tail + 0.08, 0, 20);
  k.c('hRace', 'y', 0.02, top - 0.07 - (tail + 0.33), 0, (top - 0.07 + tail + 0.33) / 2, 0, 14);
  for (let i = 0; i < 8; i++) k.at(RY((i / 8) * TAU), () => k.bolt('hGun', 'x', 0.17, tail + 0.015, 0, 0.006));
  k.ring('hAluD', 'y', 0.168, 0.176, 0.008, 0, tail - 0.006, 0, 40);
  const polar = (r, y, a) => [Math.cos(a) * r, y, -Math.sin(a) * r];
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * TAU + 0.785,
      mid = (tail + top) / 2;
    for (const y of [mid + 0.07, mid - 0.08]) {
      const [x, , z] = polar(0.15, y, a);
      k.c('hAluD', 'y', 0.019, 0.05, x, y, z, 16, { ch: 0.003 });
      for (const s of [-1, 1]) k.c('hGun', 'y', 0.015, 0.008, x, y + s * 0.028, z, 14, { ch: 0 });
    }
    const [x, , z] = polar(0.164, mid, a);
    k.at(M(T(x, mid, z), RY(a)), () => {
      k.b('hGun', 0.05, 0.04, 0.036, 0.004, 0, 0, 0.004);
      k.bolt('hAlu', 'x', 0.029, 0, 0, 0.005);
    });
  }
  for (const P of PADS)
    k.at(RY(-P.a), () => {
      const y = CRADLE.base,
        r = P.r;
      for (let i = 0; i < 5; i++) k.bolt('hGun', 'x', r + P.hr * 0.9 + 0.006, y + 0.012, (i - 2) * P.ht * 0.32, 0.004);
      for (const e of [-1, 1]) {
        for (const s of [-1, 1])
          k.b('hAluD', 0.05, 0.04, 0.006, r + 0.04, y - 0.035, e * P.ht * 0.6 + s * 0.022, 0.002);
        k.c('hRace', 'z', 0.007, 0.058, r + 0.04, y - 0.04, e * P.ht * 0.6, 10, { ch: 0 });
      }
      k.b('hAluD', 0.012, 0.012, P.ht * 1.6, r - 0.02, y - 0.024, 0, 0.002);
    });
}
export function jaw(k, dx, dy, lip) {
  for (const e of [-1, 1]) {
    k.pxy(
      'hGun',
      [
        [0.012, 0.03],
        [0.015, dy + lip + 0.012],
        [0.004, dy + lip + 0.022],
        [-0.004, dy - 0.005],
      ],
      e * 0.0252 - 0.0006,
      e * 0.0252 + 0.0006,
    );
    k.c('hRace', 'z', 0.016, 0.004, 0, 0, e * 0.0265, 20, { ch: 0 });
    k.c('hBlack', 'z', 0.012, 0.005, 0, 0, e * 0.027, 16, { ch: 0 });
    k.c('hTi', 'z', 0.012, 0.004, 0.01, dy + 0.02, e * 0.027, 6, { ch: 0 });
  }
  k.c('hThread', 'y', 0.005, 0.01, dx - 0.008, dy + lip + 0.032, 0, 10, { ch: 0 });
  k.c('hAlu', 'y', 0.009, 0.005, dx - 0.008, dy + lip + 0.031, 0, 6, { ch: 0 });
  k.b('hGun', 0.006, 0.05, 0.03, 0.026, dy - 0.005, 0, 0.002);
}
export function carriage(k, o) {
  const { rx0, rx1, yb, fy, zA, zB, sx, a0, a1, am, hx, py, pz, LV } = o;
  for (const x of [rx0, rx1])
    for (const z of [zA, zB]) {
      for (const e of [-1, 1]) {
        for (const s of [x === rx0 ? -1 : 1]) bearing(k, [s, 0, 0], x + s * 0.06, yb + 0.03, z + e * 0.07, 0.02, 0.009);
        for (const s of [-1, 1]) k.bolt('hAlu', 'y', x + e * 0.045, yb + 0.09, z + s * 0.055, 0.006);
        k.b('hRubber', 0.1, 0.04, 0.012, x, yb + 0.025, z + e * 0.115, 0.002);
      }
    }
  const d = G.sub(a1, a0),
    L = G.len(d),
    u = G.mul(d, 1 / L),
    at = (t) => G.madd(a0, u, t);
  k.on(
    a0,
    u,
    () => {
      k.c('hAluD', 'y', 0.04, 0.03, 0, 0.06, 0, 20);
      k.c('hAluD', 'y', 0.04, 0.03, 0, L * 0.55 - 0.01, 0, 20);
      k.c('hKnurl', 'y', 0.026, 0.025, 0, L * 0.55 + 0.016, 0, 18);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.78;
        k.rod(
          'hTi',
          [Math.cos(a) * 0.037, 0.07, Math.sin(a) * 0.037],
          [Math.cos(a) * 0.037, L * 0.55 - 0.02, Math.sin(a) * 0.037],
          0.004,
          6,
        );
      }
      k.c('hGun', 'y', 0.026, 0.16, 0.068, 0.16, 0, 16);
      k.c('hAluD', 'y', 0.028, 0.02, 0.068, 0.25, 0, 16);
      for (let i = 0; i < 5; i++) k.c('hGun', 'y', 0.03, 0.005, 0.068, 0.11 + i * 0.025, 0, 16, { ch: 0 });
      k.b('hAluD', 0.12, 0.04, 0.06, 0.035, 0.07, 0, 0.006);
      k.c('hTi', 'y', 0.024, 0.02, 0, L - 0.05, 0, 6, { ch: 0 });
    },
    [1, 0, 0],
  );
  const mx = rx1 - 0.16,
    my = fy + 0.02,
    mz = zA + 0.12;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    k.at(M(T(mx, my, mz), RX(a)), () => k.b('hGun', 0.12, 0.01, 0.005, -0.01, 0.053, 0, 0));
  }
  k.bolts('hGun', [-1, 0, 0], 0.04, 6, 0.004, mx - 0.08, my, mz);
  k.c('hAluD', 'x', 0.03, 0.03, mx - 0.095, my, mz, 16);
  const cx = rx1 - 0.14,
    cy = fy + 0.04,
    cz = zB - 0.2;
  k.b('hGreyL', 0.1, 0.006, 0.18, cx, cy + 0.052, cz, 0.002);
  for (const a of [-1, 1])
    for (const b of [-1, 0, 1]) k.bolt('hGun', 'y', cx + a * 0.042, cy + 0.055, cz + b * 0.08, 0.0035);
  for (let i = 0; i < 6; i++) k.b('hAluD', 0.01, 0.07, 0.005, cx + 0.064, cy, cz - 0.06 + i * 0.024, 0);
  for (const o2 of [-0.05, 0.05]) {
    k.c('hAluD', 'x', 0.016, 0.012, cx - 0.065, cy, cz + o2, 16);
    k.c('hKnurl', 'x', 0.014, 0.02, cx - 0.08, cy, cz + o2, 16);
    k.c('hRubber', 'x', 0.01, 0.02, cx - 0.098, cy, cz + o2, 12);
  }
  k.c('hKnurl', 'x', 0.016, 0.02, cx - 0.068, cy, cz, 16);
  k.bolts('hGun', [-1, 0, 0], 0.043, 8, 0.0045, hx - 0.025, py, pz);
  bearing(k, [-1, 0, 0], hx - 0.025, py, pz, 0.026, 0.011);
  k.bolts('hGun', 'x', 0.043, 8, 0.0045, hx + 0.025, py, pz);
  const lo = Math.min(LV.a0, LV.a1) - 0.2,
    hi = Math.max(LV.a0, LV.a1) + 0.2;
  for (let i = 0; i <= 8; i++) {
    const a = lo + ((hi - lo) * i) / 8;
    k.at(M(T(hx + 0.01, py, pz), RX(a)), () => k.b('hGun', 0.014, 0.008, 0.008, 0, 0.132, 0, 0));
  }
}
export function lever(k, LV) {
  const ax = -(LV.grip / 2 + 0.025);
  k.bolts('hAlu', 'x', 0.022, 6, 0.0035, ax + 0.015, 0, 0);
  for (const s of [-1, 1]) k.b('hGun', 0.002, LV.len * 0.5, 0.012, ax + s * 0.0115, LV.len * 0.52, 0, 0);
  k.bolt('hGun', [-1, 0, 0], ax - 0.015, LV.len, 0, 0.007);
}
/*                                                                                            */
export function unwrap(hr, ht, sexp, n = 64) {
  const A = [0];
  let px = hr,
    pt = 0;
  for (let i = 1; i <= n; i++) {
    const a = ((i / n) * Math.PI) / 2,
      x = sexp(Math.cos(a), 3.6) * hr,
      t = sexp(Math.sin(a), 4) * ht;
    A.push(A[i - 1] + Math.hypot(x - px, t - pt));
    px = x;
    pt = t;
  }
  return (a) => {
    const q = ((a % TAU) + TAU) % TAU,
      k = Math.floor(q / (Math.PI / 2)),
      r = q - (k * Math.PI) / 2;
    const s = ((k % 2 ? Math.PI / 2 - r : r) / (Math.PI / 2)) * n,
      i = Math.min(n - 1, Math.floor(s));
    return (A[i] + (A[i + 1] - A[i]) * (s - i)) * (k < 2 ? 1 : -1);
  };
}
/* 
                                                                                                                
                                                                                                          
 */
export function cover({ hr, ht, H, hOf, rOf, sexp }) {
  const N = 200,
    S = [0];
  for (let i = 1; i <= N; i++) {
    const a = (i - 1) / N,
      b = i / N;
    S.push(S[i - 1] + Math.hypot((rOf(b) - rOf(a)) * hr, (hOf(b) - hOf(a)) * H));
  }
  const sb = S[Math.round((0.2 / 0.76) * 0.66 * N)],
    top = Math.round((S[N] - sb + 0.087) / 0.06) * 0.06;
  const V = S.map((s) => (s < sb ? (s / sb) * 0.087 : 0.087 + ((s - sb) / (S[N] - sb)) * (top - 0.087)));
  const arc = unwrap(hr, ht, sexp),
    half = arc(Math.PI / 2);
  return (v, a) => {
    const r = rOf(v),
      ca = sexp(Math.cos(a), 3.6),
      sa = sexp(Math.sin(a), 4),
      x = Math.abs(ca) * r;
    let k = N;
    while (k > N * 0.66 && rOf(k / N) < x) k--;
    const w = Math.min(1, Math.max(0, (v - 0.6) / 0.25)),
      i = Math.round(v * N);
    const side = arc(a) * r,
      flat = sa * r * ht;
    const u = side + (flat - side) * w;
    return [u, V[i] + (Math.max(V[i], V[k]) - V[i]) * w, 0.01 + (half - Math.abs(arc(a))) * r + w];
  };
}
/*                                                                                     */
export function chamfers(g, out, vo) {
  const { v, i, ni } = g,
    VS = G.VS,
    P = (k) => [v[k * VS], v[k * VS + 1], v[k * VS + 2]];
  out.fill(0, vo, vo + g.nv);
  for (let t = 0; t < ni; t += 3) {
    const a = i[t],
      b = i[t + 1],
      c = i[t + 2];
    if (!(v[a * VS + 13] > 0.5 && v[b * VS + 13] > 0.5 && v[c * VS + 13] > 0.5)) continue;
    const A = P(a),
      B = P(b),
      C = P(c),
      e1 = G.sub(B, A),
      e2 = G.sub(C, A),
      e3 = G.sub(C, B);
    const L = Math.max(G.len(e1), G.len(e2), G.len(e3)),
      w = G.len(G.cross(e1, e2)) / Math.max(L, 1e-9);
    if (w < 0.006) out[vo + a] = out[vo + b] = out[vo + c] = 1;
  }
}
