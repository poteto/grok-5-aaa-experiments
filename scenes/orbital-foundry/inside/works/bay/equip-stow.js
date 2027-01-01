import {
  TAU,
  PI,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  sstep,
  X,
  Y,
  Z,
  T,
  RX,
  RY,
  RZ,
  M,
  basis,
  frameX,
  frameY,
  frameZ,
  rng,
  noise3,
  rrect,
  fillet,
  bez,
  spline,
} from './geo.js';
import * as E0 from './equip-kit.js';
import { REC, kit } from './l2-cloth.js';
import * as L2C from './l2-cloth-stow.js';
const E = E0;
import { RECTS } from './labels.js';

export const along = (p, d, n = Z) => {
  const x = norm(d),
    z = norm(madd(n, x, -dot(n, x)));
  return basis(x, cross(z, x), z, p);
};

export function vessel(g, br, L, shell, cover, lv, seeds) {
  return L2C.vessel(g, br, L, shell, cover, lv, seeds, (t) => vessel0(t, br, L, shell, cover, lv, seeds));
}
function vessel0(g, br, L, shell, cover, lv, seeds) {
  const E = kit(g);
  const hero = lv > 2,
    two = !hero && E.late(g, [0, L / 2, 0]),
    seg = hero ? 56 : 28,
    R = rng(Math.floor(seeds[1] * 1e5) + 1),
    sd = R() * 20;
  const dome = br * 0.8,
    y0 = br * 0.7,
    y1 = L - br * 0.7,
    bands = [L * 0.3, L * 0.7];
  const nd = hero ? 12 : 6,
    A = [[0, 0]],
    B = [];
  for (let i = 1; i <= nd; i++) {
    const a = ((i / nd) * PI) / 2;
    A.push([br * Math.sin(a), dome * (1 - Math.cos(a))]);
  }
  A.push([br, y0 + 0.03]);
  B.push([br, y1 - 0.03]);
  for (let i = 0; i <= nd; i++) {
    const a = ((i / nd) * PI) / 2;
    B.push([br * Math.cos(a), L - dome + dome * Math.sin(a)]);
  }
  g.lathe(shell, A, seg, { crease: 0.8, noEdge: true, exact: true, seed: seeds[0] });
  g.lathe(shell, B, seg, { crease: 0.8, noEdge: true, exact: true, seed: seeds[0] });
  const rc = br + 0.012,
    circ = TAU * rc,
    cells = Math.round(circ / 0.2),
    len2 = y1 - y0,
    v0 = rc - 0.01 + 0.01 * Math.SQRT2 - 0.01,
    eh = len2 + 2 * v0;
  const quilted = /quilt/.test(g.remap?.[cover] || cover);
  const per = hero ? 8 : 4;
  const nu = hero ? cells * per : lv > 1 ? 28 : 20,
    nv = hero ? Math.round((len2 / 0.2) * per) : Math.max(6, Math.round(len2 / (lv > 1 ? 0.08 : 0.15)));
  const seamA = 0.62;
  const tagU = circ / 4,
    tagV = L / 2 - y0,
    tagW = 0.2,
    tagH = tagW / 3;
  const disp = (u, v) => {
    const y = y0 + v,
      a = (u / circ) * TAU;
    let db = 1;
    for (const b of bands) db = Math.min(db, Math.abs(y - b));
    const cinch = Math.exp(-((Math.max(0, db - 0.018) / 0.03) ** 2));
    const edge = Math.min(v, len2 - v),
      hem = sstep(0, 0.05, edge);
    let puff = 0.5,
      cell = 1;
    if (quilted) cell = puff = E.pillow(u, v + v0);
    const nz = noise3(Math.cos(a) * 3 + sd, y * 6, Math.sin(a) * 3);
    const pucker =
      Math.sin(a * 23 + nz * 3) * Math.exp(-(((db - 0.05) / 0.03) ** 2)) * 0.6 +
      Math.sin(a * 31 + sd) * Math.exp(-(((edge - 0.035) / 0.02) ** 2)) * 0.5;
    const under =
      1 - sstep(0, 0.03, Math.max(Math.abs(v - tagV) - tagW / 2 - 0.008, Math.abs(u - tagU) - tagH / 2 - 0.008));
    const clo = lv > 1 ? 1 - sstep(0.015, 0.05, Math.abs(u - (seamA / TAU) * circ)) : 0;
    const free = (1 - cinch) * hem * (1 - under) * (1 - clo);
    return {
      r:
        rc -
        0.003 +
        0.003 * Math.max(under, clo) +
        ((puff - (hero ? 0.5 : 0.75)) * (hero ? 0.017 : 0.024) + nz * (hero ? 0.004 : 0.002)) * free +
        pucker * 0.003 * (1 - under) -
        cinch * 0.004 -
        (1 - hem) * 0.006,
      ao: two ? 1 - (1 - cell) * 0.35 * free - cinch * 0.25 - Math.max(0, -pucker) * 0.1 : 1 - cinch * 0.05,
    };
  };
  const P = (u, v, l = 0) => {
    const a = (u / circ) * TAU,
      q = disp(u, v),
      r = q.r + l;
    return [r * Math.cos(a), y0 + v, r * Math.sin(a)];
  };
  if (quilted)
    E.relief(
      g,
      cover,
      E.lattice(circ, hero ? 0.02 : 0.05).filter(
        (u, i, A) => i === 0 || i === A.length - 1 || u < circ * 0.62 || u > circ * 0.9 || i % 3 === 0,
      ),
      E.lattice(len2, hero ? 0.02 : 0.05, v0),
      (u, v, r) => {
        const a = (u / circ) * TAU,
          q = disp(u, v),
          c = Math.cos(a),
          s = Math.sin(a);
        r[0] = rc * c;
        r[1] = y0 + v;
        r[2] = rc * s;
        r[3] = c;
        r[4] = 0;
        r[5] = s;
        r[6] = q.r - rc;
        r[7] = q.ao;
        r[8] = 0;
      },
      { ew: circ, eh, v0, flip: true, wrap: true, seed: seeds[1], quilt: true, gain: hero ? 1.15 : two ? 2.4 : 1.6 },
    );
  else
    g.grid(
      cover,
      nu,
      nv,
      (i, j) => {
        const u = (i / nu) * circ,
          v = (j / nv) * len2,
          q = disp(u, v);
        const a = (u / circ) * TAU;
        return [q.r * Math.cos(a), y0 + v, q.r * Math.sin(a), u, v + v0, q.ao];
      },
      { ew: circ, eh, flip: true, wrap: true, seed: seeds[1] },
    );
  for (const [y, s] of [
    [y0, 1],
    [y1, -1],
  ])
    g.lathe(
      cover,
      s > 0
        ? [
            [br - 0.002, y - 0.004],
            [rc - 0.01, y],
          ]
        : [
            [rc - 0.01, y],
            [br - 0.002, y + 0.004],
          ],
      seg,
      { exact: true, seed: seeds[1] },
    );
  const bind = (g.remap?.[cover] || cover) === 'quiltD' ? 'webG' : 'web',
    bindS = E.sewn(g, bind);
  const ring = (v, l, n = nu) => Array.from({ length: n + 1 }, (_, i) => P((i / n) * circ, v, l));
  const radial = (i, p) => norm([p[0], 0, p[2]]);
  if (lv > 1) {
    for (const v of [0.012, len2 - 0.012])
      E.webbing(g, bindS, ring(v, 0.003, hero ? 64 : 20), 0.022, radial, 0.003, { lv: hero ? 2 : 1 });
    const su = (seamA / TAU) * circ,
      n = hero ? 30 : 12,
      at = (du, v, l) => P(su + du, v, l);
    g.grid(
      cover,
      2,
      n,
      (i, j) => {
        const v = lerp(0.02, len2 - 0.02, j / n),
          du = (i - 1) * 0.017;
        return [...at(du, v, 0.0045), su + du, v + v0, 0.9];
      },
      { ew: circ, eh, flip: true, seed: seeds[1] },
    );
    for (const s of [-1, 1])
      E.wire(
        g,
        bind,
        Array.from({ length: n + 1 }, (_, i) => at(s * 0.017, lerp(0.02, len2 - 0.02, i / n), 0.0045)),
        0.0018,
        4,
      );
    if (hero) {
      const lace = E.cord(g),
        st = 0.03,
        gw = 0.011;
      const ok = (v) => v < len2 - 0.035 && !bands.some((b) => Math.abs(y0 + v - b) < 0.032);
      const pass = (s, v, over) => {
        const Q = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8,
            bow = Math.sin(t * PI);
          Q.push(
            at(lerp(s, -s, t) * gw, v + st * t, 0.0052 + 0.0022 * Math.sqrt(bow) + (over ? 0.0016 * bow ** 4 : 0)),
          );
        }
        E.wire(g, lace, Q, 0.0011, 6, { up: radial(0, Q[4]) });
      };
      for (let v = 0.04; v < len2 - 0.035; v += st) {
        if (!ok(v)) continue;
        for (const s of [-1, 1]) {
          const q = at(s * gw, v, 0.0046);
          g.at(frameZ(radial(0, q), Y, q), () => {
            E.rev(
              g,
              'anod',
              [
                [0.0038, 0],
                [0.0036, 0.0008],
                [0.003, 0.0012],
                [0.0022, 0.001],
                [0.0019, 0],
              ],
              12,
              0,
              0,
              0,
              { crease: 1.2 },
            );
            E.rev(
              g,
              'dark',
              [
                [0.002, 0.0004],
                [0, 0.0004],
              ],
              8,
            );
          });
        }
        if (ok(v + st)) {
          pass(1, v, true);
          pass(-1, v, false);
        }
      }
    }
  }
  if (REC) REC.ctx = { rc, circ, len2, v0, eh, y0, y1, bands, sd, hero, two, disp, i1: g.ni };
  for (const b of bands) {
    const r0 = br + 0.018,
      s = seeds[2];
    if (lv > 1)
      g.lathe(
        'rubber',
        [
          [rc - 0.01, b - 0.026],
          [rc + 0.002, b - 0.024],
          [rc + 0.002, b + 0.024],
          [rc - 0.01, b + 0.026],
        ],
        seg,
        { exact: true },
      );
    if (lv < 2) {
      g.cyl('mach', r0, b - 0.02, b + 0.02, 28, { caps: false, ch: 0, seed: s });
      continue;
    }
    g.lathe(
      'mach',
      hero
        ? [
            [rc, b - 0.02],
            [r0 - 0.001, b - 0.02],
            [r0 + 0.0012, b - 0.018],
            [r0 + 0.0012, b - 0.014],
            [r0 - 0.0005, b - 0.012],
            [r0 - 0.0005, b + 0.012],
            [r0 + 0.0012, b + 0.014],
            [r0 + 0.0012, b + 0.018],
            [r0 - 0.001, b + 0.02],
            [rc, b + 0.02],
          ]
        : [
            [rc, b - 0.02],
            [r0, b - 0.019],
            [r0, b + 0.019],
            [rc, b + 0.02],
          ],
      seg,
      { exact: true, seed: s },
    );
    const a = 2.25,
      n = [Math.cos(a), 0, Math.sin(a)];
    if (lv > 1)
      g.at(frameZ(n, Y, [n[0] * r0, b, n[2] * r0]), () => {
        E.blk(g, 'machD', 0.11, 0.044, 0.003, 0, 0, -0.002);
        for (const k of [-1, 1]) {
          E.blk(g, 'mach', 0.014, 0.034, 0.02, k * 0.03, 0, 0, 0.002);
          E.rod(g, 'machD', [k * 0.03, -0.02, 0.012], [k * 0.03, 0.02, 0.012], 0.006, 8);
        }
        E.rod(g, 'chrome', [-0.055, 0, 0.012], [0.06, 0, 0.012], 0.0045, 8);
        g.at(M(T(0.037, 0, 0.012), RY(PI / 2)), () => {
          E.rev(
            g,
            'mach',
            [
              [0.011, 0],
              [0.011, 0.002],
              [0.005, 0.002],
            ],
            10,
          );
          E.prism(g, 'mach', 0.009, 0.002, 0.012, 6);
        });
        g.at(M(T(-0.037, 0, 0.012), RY(-PI / 2)), () => E.prism(g, 'mach', 0.009, 0, 0.008, 6));
        if (hero)
          for (let i = 0; i < 4; i++)
            E.rod(g, 'machD', [0.052 + i * 0.002, 0, 0.012], [0.053 + i * 0.002, 0, 0.012], 0.0049, 8, false);
      });
  }
  g.lathe(
    'mach',
    hero
      ? [
          [0.075, L - 0.022],
          [0.072, L - 0.01],
          [0.066, L - 0.004],
          [0.058, L - 0.002],
          [0.05, L - 0.003],
          [0.044, L + 0.002],
          [0.04, L + 0.012],
          [0.04, L + 0.03],
        ]
      : [
          [0.07, L - 0.02],
          [0.068, L - 0.004],
          [0.05, L + 0.004],
          [0.04, L + 0.012],
          [0.04, L + 0.03],
        ],
    hero ? 32 : 12,
    { exact: true },
  );
  g.at(RX(-PI / 2), () => {
    E.prism(g, 'mach', 0.036, L + 0.028, L + 0.05, 6);
    E.rev(
      g,
      'mach',
      [
        [0.02, L + 0.05],
        [0.02, L + 0.065],
        [0, L + 0.065],
      ],
      12,
    );
    if (lv > 1)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        E.screw(g, Math.cos(a) * 0.058, Math.sin(a) * 0.058, L - 0.002, 0.005, 'machD', hero ? 2 : 1);
      }
  });
}

export function labelPad(g, key, x, y, z, w, cover) {
  const Rc = RECTS[key];
  if (!Rc) return;
  E.blk(
    g,
    (g.remap?.[cover] || cover) === 'quiltD' ? 'webG' : 'web',
    w + 0.01,
    w / Rc.aspect + 0.01,
    0.004,
    x,
    y,
    z - 0.0048,
    0.0015,
  );
}

export function flex(g, path, r, lv = 2) {
  E.wire(g, 'braid', path, r, lv > 2 ? 12 : lv > 1 ? 8 : 6);
  for (const [a, b] of [
    [path[0], path[2]],
    [path[path.length - 1], path[path.length - 3]],
  ])
    g.at(frameZ(sub(b, a), Y, a), () => {
      E.prism(g, 'mach', r * 1.7, -0.004, 0.014, 6);
      E.rev(
        g,
        'mach',
        [
          [r * 1.35, 0.014],
          [r * 1.35, 0.022],
          [r * 1.22, 0.024],
          [r * 1.35, 0.026],
          [r * 1.35, 0.034],
          [r * 1.05, 0.038],
        ],
        lv > 2 ? 14 : 8,
      );
    });
}

export function lashing(g, mat, path, w, up, lv, seed, at) {
  L2C.over(g, path, w);
  const P = fillet(path, 0.03, lv > 2 ? 3 : lv > 1 ? 2 : 1);
  E.webbing(g, mat, P, w, (i, p) => up(i, p), 0.004, { lv, both: true, seed });
  const Ls = [0];
  for (let i = 1; i < path.length; i++) Ls.push(Ls[i - 1] + dist(path[i], path[i - 1]));
  const pos = (s) => {
    s = clamp(s, 0, Ls[Ls.length - 1]);
    let i = 0;
    while (i < path.length - 2 && Ls[i + 1] < s) i++;
    return lerp3(path[i], path[i + 1], (s - Ls[i]) / (Ls[i + 1] - Ls[i] || 1));
  };
  const nAt = (s) => {
    const t = norm(sub(pos(s + 0.02), pos(s - 0.02)));
    let n = cross(t, cross(Z, t));
    return dot(n, Z) < 0 ? mul(n, -1) : norm(n);
  };
  const s0 = Ls[clamp(Math.round(at * (path.length - 1)), 1, path.length - 2)];
  const d = norm(sub(pos(s0 + 0.06), pos(s0 - 0.06))),
    n0 = nAt(s0);
  g.at(along(madd(pos(s0), n0, 0.002), d, n0), () => {
    if (w >= 0.044) E.ratchet(g, w, lv, mat);
    else E.camBuckle(g, w, lv, mat);
  });
  const x0 = w >= 0.044 ? 0.07 : w * 0.7,
    x1 = x0 + 0.13;
  if (s0 + x1 < Ls[Ls.length - 1] - 0.08 && nAt(s0 + x1)[2] > 0.6) {
    const Q = [],
      N = [];
    for (let i = 0; i <= 6; i++) {
      const s = s0 + lerp(x0, x1, i / 6),
        n = nAt(s);
      Q.push(madd(pos(s), n, 0.0055));
      N.push(n);
    }
    E.webbing(g, mat, Q, w * 0.95, (i) => N[i], 0.003, { lv: 1 });
    const sk = s0 + x0 + 0.08;
    g.at(along(pos(sk), sub(pos(sk + 0.02), pos(sk - 0.02)), nAt(sk)), () =>
      E.blk(g, 'webD', 0.02, w * 1.08, 0.008, 0, 0, 0.002, 0.001),
    );
    const se = s0 + x1 - 0.008;
    g.at(along(pos(se), sub(pos(se + 0.02), pos(se - 0.02)), nAt(se)), () =>
      E.blk(g, mat, 0.016, w * 0.95, 0.004, 0, 0, 0.006),
    );
  }
  for (const [a, b] of [
    [path[0], path[1]],
    [path[path.length - 1], path[path.length - 2]],
  ]) {
    g.to(a[0], a[1], a[2], () => {
      E.blk(g, 'anod', 0.04, w + 0.03, 0.012, 0, 0, -0.004, 0.003);
      E.rod(g, 'mach', [0, -w / 2 - 0.008, 0.014], [0, w / 2 + 0.008, 0.014], 0.005, 8);
    });
  }
}

export function tieDown(g, mat, a, b, w, lv, seed, up = Z) {
  L2C.over(g, [a, b], w);
  const d = norm(sub(b, a)),
    L = dist(a, b);
  E.webbing(g, mat, [a, lerp3(a, b, 0.5), madd(b, d, -0.03)], w, up, 0.004, { lv, both: true, seed });
  g.at(along(lerp3(a, b, 0.45), d, up), () => {
    E.camBuckle(g, w, lv, mat);
  });
  g.at(along(madd(b, d, -0.05), d, up), () => E.endFit(g, w, lv));
  if (lv > 1)
    g.at(along(madd(a, d, 0.02), d, up), () => {
      E.tack(g, mat, w, -0.01, 0.003);
      E.tack(g, mat, w, 0.012, 0.003);
    });
}

export function stud(g, x, y, z) {
  E.blk(g, 'anod', 0.06, 0.03, 0.008, x, y, z, 0.002);
  E.rev(
    g,
    'machD',
    [
      [0.009, 0.008],
      [0.009, 0.018],
      [0, 0.02],
    ],
    8,
    x + 0.015,
    y,
    z,
  );
}

export function corner(g, x, y, z, sx, sy, mat = 'anod', lv = 2) {
  const s = 0.09,
    t = 0.036;
  g.to(x, y, 0, () => {
    g.plate(
      mat,
      [
        [0, 0],
        [sx * s, 0],
        [sx * s, sy * t],
        [sx * t, sy * s],
        [0, sy * s],
      ],
      z,
      z + 0.005,
      lv > 1 ? 0.0012 : 0,
    );
    for (const [a, b] of [
      [t / 2, t / 2],
      [s - 0.02, t / 2],
      [t / 2, s - 0.02],
    ])
      E.screw(g, sx * a, sy * b, z + 0.005, 0.005, 'mach', lv > 2 ? 2 : 1);
  });
}

export function softBox(g, mat, w, h, d, cx, cy, cz, lv, seed, hold) {
  const H = [w / 2, h / 2, d / 2],
    rad = Math.min(0.03, Math.min(w, h, d) * 0.25),
    res = lv > 2 ? 0.025 : 0.05;
  const real = g.remap?.[mat] || mat,
    quilted = /quilt/.test(real),
    sd = seed * 30,
    two = lv < 3 && E.late(g, [cx, cy, cz]);
  const faces = [
    [2, 1],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
  ];
  for (const [a, s] of faces) {
    let i = (a + 1) % 3,
      j = (a + 2) % 3;
    if (H[j] > H[i]) [i, j] = [j, i];
    const n0 = [0, 0, 0],
      du = [0, 0, 0];
    n0[a] = s;
    du[i] = 1;
    const dv = cross(n0, du),
      sg = dv[j];
    const c = [0, 0, 0];
    c[a] = s * H[a];
    const see = E.facing(g, [cx + c[0], cy + c[1], cz + c[2]], n0, -0.3);
    const st = see ? res : 0.1,
      W = 2 * (H[i] - rad),
      Hh = 2 * (H[j] - rad);
    const lat = (L, k) => [-rad, -rad * 0.4, ...E.lattice(L, st).map((x) => x), L + rad * 0.4, L + rad];
    E.relief(
      g,
      mat,
      lat(W),
      lat(Hh),
      (u, v, r) => {
        const p = [0, 0, 0];
        p[a] = s * H[a];
        p[i] = u - W / 2;
        p[j] = sg * (v - Hh / 2);
        const q = p.map((x, k) => clamp(x, -H[k] + rad, H[k] - rad)),
          n = norm(sub(p, q));
        let f = see ? sstep(-0.01, 0.05, Math.min(u, v, W - u, Hh - v)) : 0;
        if (hold && a === 2)
          f *= sstep(0, 0.04, Math.max(Math.abs(p[0] - hold[0]) - hold[2], Math.abs(p[1] - hold[1]) - hold[3]));
        const cc = quilted ? E.pillow(u, v) : 1;
        const nz = f ? noise3(p[0] * 7 + sd, p[1] * 7, p[2] * 7) : 0;
        const o = madd(q, n, rad);
        r[0] = o[0] + cx;
        r[1] = o[1] + cy;
        r[2] = o[2] + cz;
        r[3] = n[0];
        r[4] = n[1];
        r[5] = n[2];
        r[6] = f * ((quilted ? cc * 0.014 - 0.005 : 0) + nz * 0.004);
        r[7] = 1 - (1 - cc) * (two ? 0.32 : 0) * f;
        r[8] = 0;
      },
      { ew: W, eh: Hh, seed, quilt: true, gain: lv > 2 ? 1.3 : two ? 2.4 : 1.6 },
    );
  }
  if (lv > 1) {
    const bind = real === 'quiltD' ? 'webG' : 'web',
      k = rad * 0.29;
    const Q = rrect(w - k * 2, h - k * 2, rad, 3, cx, cy).map(([x, y]) => [x, y, cz + H[2] - k]);
    Q.push(Q[0]);
    E.wire(g, bind, Q, 0.004, 5);
  }
}

export function twinClamp(g, lines, back, lv = 2, mat = 'anod') {
  const ys = lines.map((l) => l[0]),
    y0 = Math.min(...ys) - 0.04,
    y1 = Math.max(...ys) + 0.04;
  blk2(g, mat, 0.03, y1 - y0, 0.012, 0, (y0 + y1) / 2, back);
  for (const [y, z, r] of lines) {
    g.at(M(T(0, y, z), RZ(PI / 2)), () => {
      const n = lv > 1 ? 16 : 10;
      g.lathe(
        'rubberG',
        [
          [r, -0.018],
          [r + 0.004, -0.018],
          [r + 0.004, 0.018],
          [r, 0.018],
        ],
        n,
        { exact: true },
      );
      g.lathe(
        mat,
        [
          [r + 0.004, -0.014],
          [r + 0.008, -0.014],
          [r + 0.008, 0.014],
          [r + 0.004, 0.014],
        ],
        n,
        { exact: true },
      );
    });
    g.box(mat, 0.026, Math.min(0.02, r), z - r - back + 0.004, 0, y, (z - r + back) / 2, 0);
  }
  if (lv > 1) for (const y of [y0 + 0.012, y1 - 0.012]) E.screw(g, 0, y, back + 0.012, 0.006, 'mach', lv > 2 ? 2 : 1);
}
function blk2(g, m, w, h, d, x, y, z) {
  E.blk(g, m, w, h, d, x, y, z, 0.002);
}

export function flange(g, r, lv = 2) {
  g.at(RY(PI / 2), () => {
    const n = lv > 1 ? 16 : 10;
    E.rev(
      g,
      'mach',
      [
        [r, -0.04],
        [r * 1.15, -0.03],
        [r * 1.2, -0.014],
        [r * 1.6, -0.012],
        [r * 1.6, -0.002],
        [r * 1.4, 0],
        [r * 1.6, 0.002],
        [r * 1.6, 0.012],
        [r * 1.2, 0.014],
        [r * 1.15, 0.03],
        [r, 0.04],
      ],
      n,
    );
    if (lv > 1)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        E.prism(g, 'machD', r * 0.13, 0.012, 0.02, 6, Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4);
      }
  });
}

export function duct(g, pts, rad, mat, lv, seed, ties) {
  let path = spline(pts, 16);
  if (lv > 1) {
    const fine = spline(pts, 60),
      Ls = [0];
    for (let i = 1; i < fine.length; i++) Ls.push(Ls[i - 1] + dist(fine[i], fine[i - 1]));
    const tot = Ls[Ls.length - 1],
      at = (s) => {
        let lo = 0,
          hi = Ls.length - 1;
        while (hi - lo > 1) {
          const m = (lo + hi) >> 1;
          if (Ls[m] < s) lo = m;
          else hi = m;
        }
        return lerp3(fine[lo], fine[hi], clamp((s - Ls[lo]) / (Ls[hi] - Ls[lo] || 1)));
      };
    const Q = [at(0)],
      Rr = [rad - 0.003];
    for (let s = 0.00625; s < tot - 0.04; s += 0.05)
      for (const [o, k] of [
        [0, 1],
        [0.012, 0.45],
        [0.025, 0],
        [0.038, 0.45],
      ]) {
        Q.push(at(s + o));
        Rr.push(rad - 0.004 + 0.008 * k);
      }
    Q.push(at(tot));
    Rr.push(rad - 0.003);
    let i = -1;
    g.tube(mat, Q, () => Rr[clamp(i++, 0, Rr.length - 1)], 16, { caps: false, seed });
  } else g.tube(mat, path, rad, 20, { caps: false, seed });
  const n = path.length;
  for (const [p, q] of [
    [path[0], path[2]],
    [path[n - 1], path[n - 3]],
  ])
    g.at(frameZ(sub(q, p), Y, p), () => {
      E.rev(
        g,
        'anod',
        [
          [0, 0],
          [rad + 0.012, 0],
          [rad + 0.012, 0.05],
          [rad + 0.004, 0.056],
        ],
        24,
      );
      E.rev(
        g,
        'rubberG',
        [
          [rad + 0.004, 0.05],
          [rad + 0.005, 0.1],
          [rad, 0.105],
        ],
        24,
      );
      E.rev(
        g,
        'mach',
        [
          [rad + 0.005, 0.07],
          [rad + 0.008, 0.071],
          [rad + 0.008, 0.085],
          [rad + 0.005, 0.086],
        ],
        24,
      );
      g.at(M(T(0, rad + 0.008, 0.078), RX(-PI / 2)), () => {
        E.blk(g, 'mach', 0.03, 0.02, 0.012, 0, 0, -0.002, 0.002);
        g.at(M(T(0.015, 0, 0.005), RY(PI / 2)), () => E.prism(g, 'machD', 0.006, 0, 0.008, 6));
      });
    });
  for (const [p, t] of ties)
    g.at(frameZ(t, Y, p), () => {
      E.rev(
        g,
        'webD',
        [
          [rad, -0.02],
          [rad + 0.006, -0.018],
          [rad + 0.006, 0.018],
          [rad, 0.02],
        ],
        24,
      );
      const w = g.world([0, 0, 0]),
        inward = norm([-w[0], 0, -w[2]]);
      let best = 0,
        bd = -2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU,
          q = sub(g.world([Math.cos(a), Math.sin(a), 0]), w),
          dd = dot(q, inward);
        if (dd > bd) {
          bd = dd;
          best = a;
        }
      }
      g.at(M(RZ(best), T(rad + 0.006, 0, 0), RY(PI / 2), RZ(PI / 2)), () => E.camBuckle(g, 0.036, lv));
      const gap = 4.3 - Math.hypot(w[0], w[2]) - rad;
      if (gap > 0.02 && gap < 0.6)
        g.at(M(RZ(best + PI), T(rad, 0, 0)), () => {
          g.box('webD', gap, 0.006, 0.036, gap / 2, 0, 0, 0);
          g.box('anod', 0.012, 0.06, 0.06, gap - 0.006, 0, 0, 0);
        });
    });
}

export function boxFace(g, w, h, z, lv, vent) {
  E.screws4(g, w - 0.04, h - 0.04, z, 0.006, 'mach', lv > 2 ? 3 : 1);
  if (vent) E.grille(g, vent[0], vent[1], 0, vent[2], z, lv, 'grey');
}
