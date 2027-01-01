import {
  TAU,
  PI,
  D2R,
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
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  frameX,
  frameY,
  frameZ,
  wall,
  azp,
  rng,
  rrect,
  bez,
  spline,
} from './geo.js';
import * as GR from './l2-gear.js';
import * as P from './props.js';
import * as ST from './stow.js';
import * as E from './equip-kit.js';
import * as ES from './equip-stow.js';
import { SKIN, FR, RINGS, RING_IN, spans, wrapA } from './shell.js';
import { EXTRA_BERTHS, azOf } from './fixtures.js';
import { legAz, dropAz, routePoints } from './route.js';
const inward = (p) => [-p[0], 0, -p[2]];
const outward = (p) => norm([p[0], 0, p[2]]);
const arcPath = (a0, a1, r, y, step = 6) => {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / step));
  return Array.from({ length: n + 1 }, (_, i) => azp(lerp(a0, a1, i / n), r, y));
};
const segDist = (p, a, b) => {
  const d = sub(b, a),
    w = sub(p, a),
    u = clamp(dot(w, d) / (dot(d, d) || 1));
  return dist(p, madd(a, d, u));
};
const HARN = ['cableW', 'braidW', 'cable', 'cableG', 'cableW', 'cable'];

function zones(L, F) {
  const Zs = [],
    z = (p, hw, y0, y1) => Zs.push([azOf(p), hw, y0, y1]);
  const B = L.berth.at;
  z(B, 10.5, B[1] - 0.8, B[1] + 0.75);
  Zs.push([azOf(B) - 16, 6.5, B[1] - 0.8, B[1] + 0.7]);
  Zs.push([azOf(B) - 5, 20, B[1] - 1.95, B[1] - 0.7]);
  const R = F.rail || L.rail;
  z(R.a, 3, Math.min(R.a[1], R.b[1]) - 0.2, Math.max(R.a[1], R.b[1]) + 0.2);
  const PD = F.pad || L.pad;
  z(PD.at, 8, PD.at[1] - 0.4, PD.at[1] + 0.7);
  if (F.padZone) Zs.push(F.padZone);
  const U = { ...L.umbilical, ...(F.umbilical || {}) };
  for (const k of ['a', 'b']) {
    const s = F.sockets?.[k],
      p = Array.isArray(s) ? s : s?.at || s?.pos || s?.position || U[k];
    if (p && Math.hypot(p[0], p[2]) > 3) z(p, 3.5, p[1] - 0.5, p[1] + 0.3);
  }
  const BH = F.berthHold || L.berth.hold;
  if (BH) z(BH.at, 4, BH.at[1] - 0.4, BH.at[1] + 0.4);
  for (const [a, , y] of EXTRA_BERTHS) Zs.push([a, 9.5, y - 0.65, y + 0.65]);
  Zs.push([dropAz(L), 3.5, 0, 2]);
  Zs.push([legAz(L, F), 3.5, 1.6, Math.min(R.a[1], R.b[1]) + 0.2]);
  Zs.push([d0(L), L.door.half + 11, 0, F.cfg?.leaf ? 9 : 7.4]);
  return Zs;
}
const CHASES = [156, 262];
const d0 = (L) => L.door.az;
export function dress(g, L, F, lights) {
  const r = rng(11),
    Zs = zones(L, F),
    d = L.door;
  E.setViews(F);
  E.reserve(g, 1300000, 4200000);
  for (const c of CHASES) Zs.push([c, 4.5, 0, 9]);
  Zs.push([272, 2.5, 0, 9]);
  const blocked = (a, hw, y0, y1) =>
    Zs.some(([c, w, b0, b1]) => Math.abs(wrapA(a - c)) < w + hw && y1 > b0 && y0 < b1) ||
    (y0 < d.y1 + 0.45 && Math.abs(wrapA(a - d.az)) < d.half + 7 + hw);
  const hero = (a) => {
    const w = wrapA(a);
    return w > -60 || w < -100;
  };
  RINGS.forEach((y, k) => {
    for (const [a0, a1] of [[d.az + d.half + 10, d.az + 360 - d.half - 10]]) {
      const cut = [];
      let segs = [[a0, a1]];
      for (const [c, w, b0, b1] of Zs.slice(0, 1).concat(Zs.filter((q) => q[1] === 9.5)))
        if (y > b0 && y < b1) segs = segs.flatMap(([s0, s1]) => cutSpan(s0, s1, c - w, c + w));
      for (const [s0, s1] of segs) {
        if (s1 - s0 < 8) continue;
        g.mid = !hero((s0 + s1) / 2) && s1 - s0 < 200;
        g.arc(
          'anod',
          [
            [4.08, y + 0.01],
            [4.22, y + 0.01],
            [4.22, y + 0.02],
            [4.08, y + 0.02],
          ],
          s0,
          s1,
        );
        const save = g.mid;
        g.mid = true;
        P.cables(g, arcPath(s0, s1, 4.15, y + 0.02, 5), Y, { r, n: 7, rad: 0.013, raw: true, mats: HARN, every: 0.7 });
        g.tube('steel', arcPath(s0, s1, 4.18, y - 0.08, 5), 0.022, 10);
        g.tube(k % 2 ? 'silver' : 'steel', arcPath(s0, s1, 4.1, y - 0.1, 5), 0.03, 10);
        if (g.hi)
          for (let a = s0 + 3; a < s1; a += 12)
            g.at(wall(a, 4.14, y - 0.09), () => {
              const lv = E.level(g, [0, 0, 0], 0.1);
              E.swap(
                g,
                lv > 1,
                () => g.box('anod', 0.03, 0.1, 0.18, 0, 0.02, 0, 0),
                () =>
                  g.at(basis(X, Z, [0, -1, 0]), () =>
                    ES.twinClamp(
                      g,
                      [
                        [-0.04, -0.01, 0.022],
                        [0.04, 0.01, 0.03],
                      ],
                      -0.08,
                      lv,
                    ),
                  ),
              );
            });
        if (g.hi)
          for (let a = s0 + 9; a < s1 - 3; a += 36)
            g.at(wall(a, 4.14, y - 0.09), () => {
              const lv = E.level(g, [0, 0, 0], 0.1);
              E.extra(g, lv > 1, () => {
                g.to(0, 0.01, -0.04, () => ES.flange(g, 0.022, lv));
                g.to(0.3, -0.01, 0.04, () => ES.flange(g, 0.03, lv));
              });
            });
        g.mid = save;
      }
    }
  });
  g.mid = false;
  CHASES.forEach((a, i) =>
    g.at(wall(a, FR, 0), () => {
      g.mid = i > 0;
      for (const [x, rr, m, key] of [
        [-0.16, 0.07, 'silver', 'lox'],
        [0.04, 0.055, 'steel', 'ch4'],
        [0.17, 0.025, 'steel', null],
      ]) {
        g.rod(m, [x, 0, 0.12], [x, 9, 0.12], rr, 18, { caps: false });
        g.at(T(x, 0, 0.12), () => {
          for (const y of RINGS) {
            g.cyl('anod', rr + 0.015, y - 0.03, y + 0.03, 18, { ch: 0 });
            const lv = E.level(g, [0, y, 0], 0.1);
            E.extra(g, lv, () => {
              g.lathe(
                'rubber',
                [
                  [rr, y - 0.04],
                  [rr + 0.006, y - 0.04],
                  [rr + 0.006, y + 0.04],
                  [rr, y + 0.04],
                ],
                18,
                { exact: true },
              );
              for (const s of [-1, 1]) {
                E.blk(g, 'anod', 0.03, 0.05, 0.02, s * (rr + 0.025), y, -0.01, 0.003);
                E.screw(g, s * (rr + 0.028), y, 0.01, 0.007, 'mach', 1);
              }
            });
          }
        });
        if (g.hi)
          for (const y of [2.7, 6.4]) {
            g.at(T(x, 0, 0.12), () => {
              g.cyl('mach', rr + 0.025, y, y + 0.05, 18);
              const lv = E.level(g, [0, y, 0], 0.1);
              E.extra(g, lv, () => {
                g.lathe(
                  'dark',
                  [
                    [rr + 0.0255, y + 0.022],
                    [rr + 0.0255, y + 0.028],
                  ],
                  18,
                  { exact: true },
                );
                const nb = rr > 0.04 ? 10 : 6;
                for (const [yy, sg] of [
                  [y + 0.05, -1],
                  [y, 1],
                ])
                  g.at(M(T(0, yy, 0), RX((sg * PI) / 2)), () => {
                    for (let j = 0; j < nb; j++) {
                      const q = (j / nb) * TAU;
                      E.prism(
                        g,
                        'machD',
                        0.007,
                        -0.002,
                        0.01,
                        6,
                        Math.cos(q) * (rr + 0.014),
                        Math.sin(q) * (rr + 0.014),
                      );
                    }
                  });
              });
              for (let j = 0; j < 5; j++)
                g.cyl('steelD', rr + 0.012, y + 0.3 + j * 0.025, y + 0.312 + j * 0.025, 18, { ch: 0, caps: false });
            });
          }
      }
      for (const y of RINGS) g.box('steelD', 0.55, 0.06, 0.2, 0, y, 0.02, 0.006);
      if (g.hi) {
        g.box('white', 0.3, 0.11, 0.01, -0.05, 4.5, 0.21, 0);
        P.label(g, i ? 'ch4' : 'lox', -0.05, 4.5, 0.216, 0.28);
        P.valve(g, [0.17, 4.2, 0.12], Y, Z, 0.025, 'red');
      }
      P.cables(
        g,
        [
          [0.28, 0, 0.05],
          [0.28, 3, 0.06],
          [0.27, 6, 0.05],
          [0.28, 9, 0.05],
        ],
        Z,
        { r, n: 6, rad: 0.012, mats: HARN, sub: 8, every: 0.6 },
      );
      g.mid = false;
    }),
  );
  const edges = [0.12, ...RINGS, 8.95];
  const band = (k) => [edges[k] + (k ? 0.17 : 0.1), edges[k + 1] - (k < 4 ? 0.2 : 0.12)];
  const R0 = FR - 0.03;
  const LIGHT = { pal: ['bag', 'bag', 'bagT', 'bagC', 'bag', 'bagS'], web: 'webT', strap: 'webG', acc: 0.12 };
  const DARK = { pal: ['bagK', 'bagD', 'bagK', 'bagG', 'bagB'], web: 'webG', strap: 'webD', frame: 'machD', acc: 0 };
  const DARKMAP = {
    white: 'panelM',
    panel: 'panelM',
    grey: 'darkG',
    greyL: 'grey',
    panelG: 'panelM',
    quilt: 'quiltD',
    plastic: 'plasticG',
    plasticG: 'plasticD',
    alu: 'machD',
    anod: 'machD',
    silver: 'quiltD',
    bag: 'bagK',
    bagT: 'bagD',
    bagC: 'bagK',
    bagS: 'bagG',
    bagQ: 'quiltD',
    cloth: 'clothD',
    webC: 'webG',
  };
  const cams = [...(F.cam?.keys || []).map((k) => k.position), [-0.29, 4.81, -2.66], [-2.17, 3.64, -1.34]];
  const put = (c, yb, w, h, dep, fn, o = {}) => {
    for (const cam of cams)
      if (
        Math.hypot(cam[0], cam[2]) > 2.6 &&
        Math.abs(wrapA(c - azOf(cam))) < 8 + w * 7 &&
        cam[1] > yb - 0.5 &&
        cam[1] < yb + h + 0.5
      ) {
        dep = Math.min(dep, 0.3);
        o = { ...o, loose: 0 };
      }
    const [y0, y1] = [yb, yb + h];
    g.at(wall(c, R0, yb), () => {
      for (const s of [-1, 1])
        for (const t of [0.1, h - 0.1]) {
          const x = s * (w / 2 - 0.08);
          g.bb('steelD', x - 0.025, t - 0.025, Math.min(-0.02, g.wallZ(x, t, -0.3)), x + 0.025, t + 0.025, 0.02, 0);
        }
      g.remap = o.dark ? DARKMAP : null;
      const turn = o.turn || 0;
      if (turn === 2) g.at(M(T(0, h, 0), RZ(PI)), () => fn(g, r, w, h, dep, o));
      else if (turn) g.at(M(T((turn * w) / 2, h / 2, 0), RZ((turn * PI) / 2)), () => fn(g, r, h, w, dep, o));
      else fn(g, r, w, h, dep, o);
      g.remap = null;
      if (g.hi && o.feed !== false) {
        const up = r() < 0.5,
          sx = r() < 0.5 ? -1 : 1,
          x = sx * (w / 2 - 0.15);
        const from = [x, up ? h + 0.22 : -0.25, 0.06],
          to = [x * 0.6, up ? h - 0.1 : 0.1, Math.min(dep, 0.3) * 0.6];
        P.cables(g, [from, add(lerp3(from, to, 0.5), [sx * 0.08, 0, 0.08]), to], Z, {
          r,
          n: g.mid ? 3 : 5,
          rad: 0.011,
          mats: HARN,
          sub: 4,
        });
      }
      if (g.hi && o.rail) {
        const zz = Math.min(dep, 0.6) + 0.08;
        if (o.rail === 'v')
          P.handrail(g, [w / 2 + 0.08, 0.2, zz * 0.7], [w / 2 + 0.08, Math.min(h - 0.15, 1.0), zz * 0.7], X, {
            off: 0.08,
            mat: 'railB',
          });
        else P.handrail(g, [-w / 2 + 0.15, h * 0.5, zz], [w / 2 - 0.15, h * 0.5, zz], Z, { off: 0.1, mat: 'railB' });
      }
    });
  };
  const mass = (a0, a1, k, fam, o = {}) => {
    const [y0, y1] = band(k),
      H = y1 - y0,
      span = (a1 - a0) * D2R * 3.75,
      n = Math.max(1, Math.round(span / (o.w || 1.3)));
    Zs.push([(a0 + a1) / 2, (a1 - a0) / 2, y0, y1]);
    for (let i = 0; i < n; i++) {
      const c = lerp(a0, a1, (i + 0.5) / n),
        w = span / n - 0.08;
      if (g.lod && wrapA(c) > -20 && wrapA(c) < 110) continue;
      const f = Array.isArray(fam) ? fam[i % fam.length] : fam;
      const h = H * (o.hs ? o.hs[i % o.hs.length] : 1),
        dep = (o.d || 0.6) * (i % 2 ? 0.85 : 1);
      put(c, o.top ? y1 - h : y0, w, h, dep, ST[f], {
        ...(o.dark ? DARK : LIGHT),
        ...o,
        turn: o.turns ? o.turns[i % o.turns.length] : 0,
      });
    }
  };
  const quiet = (a0, a1, k, mat) => {
    const [y0, y1] = band(k);
    Zs.push([(a0 + a1) / 2, (a1 - a0) / 2, y0, y1]);
    if (mat) ST.calm(g, r, a0, a1, y0 + 0.05, y1 - 0.05, 4.26, mat);
    if (g.hi) {
      P.cables(g, arcPath(a0 + 1, a1 - 1, 4.14, y0 + 0.3, 4), inward, { r, n: 6, rad: 0.012, raw: true, mats: HARN });
      for (const [dy, rr] of [
        [0.5, 0.02],
        [0.58, 0.014],
      ])
        g.tube('steel', arcPath(a0 + 1, a1 - 1, 4.1, y0 + dy, 4), rr, 10);
      for (let a = a0 + 4; a < a1 - 2; a += 10)
        g.at(wall(a, 4.24, y0 + 0.54), () => {
          const lv = E.level(g, [0, 0, 0.1], 0.1);
          E.swap(
            g,
            lv,
            () => g.box('anod', 0.03, 0.16, 0.16, 0, 0, 0.08, 0),
            () =>
              ES.twinClamp(
                g,
                [
                  [-0.04, 0.14, 0.02],
                  [0.04, 0.14, 0.014],
                ],
                0,
                lv,
              ),
          );
        });
      for (let a = a0 + r.r(6, 12); a < a1 - 5; a += r.r(16, 26))
        g.at(wall(a, 4.14, y0 + 0.3), () => {
          g.box('grey', 0.26, 0.2, 0.1, 0, 0, 0.05, 0.01);
          P.label(g, r.pick(['pwr', 'comm', 'therm']), 0, 0.02, 0.102, 0.18);
          {
            const lv = E.level(g);
            E.extra(g, lv, () => {
              ES.boxFace(g, 0.26, 0.2, 0.1, lv);
              E.bezel(g, 'darkG', 0.25, 0.19, 0, 0, 0.07, 0.008, 0.006);
              for (const s of [-1, 1])
                g.at(M(T(s * 0.13, 0, 0.04), RY((s * PI) / 2)), () => E.connector(g, 0, 0, 0, 0.024, lv));
              g.at(M(T(0, 0.1, 0.03), RX(-PI / 2)), () => E.connector(g, 0, 0, 0, 0.018, lv));
            });
          }
          P.cables(
            g,
            [
              [0, 0.1, 0.01],
              [0.02, 0.5, 0.02],
              [0, y1 - y0 - 0.1, 0.0],
            ],
            Z,
            { r, n: 3, rad: 0.01, mats: HARN, sub: 4 },
          );
        });
    }
  };
  mass(61, 98, 1, ['bagMass', 'lashed'], { w: 1.2, d: 0.55, hs: [0.95, 1], loose: 1, v: 0 });
  mass(52, 100, 0, ['lashed', 'bagMass', 'bayRack'], { w: 1.1, d: 0.55, hs: [0.95, 0.85, 1], loose: 1 });
  mass(125, 150, 1, ['bagMass', 'bagRack'], { w: 1.0, d: 0.55, turns: [0, 1], dark: true });
  quiet(42, 60, 2, null);
  mass(42, 62, 3, ['bagMass', 'equipCluster'], { w: 0.7, d: 0.4, hs: [0.85, 0.7], loose: 0 });
  mass(108, 150, 2, ['avionics', 'copv', 'avionics'], { w: 1.0, d: 0.55, dark: true, hs: [1, 0.9, 1] });
  mass(108, 150, 3, ['copv', 'avionics'], { w: 1.4, d: 0.55, dark: true });
  mass(105, 150, 0, ['copv', 'avionics', 'bagMass'], { w: 1.1, d: 0.55, dark: true });
  mass(162, 211, 1, ['lashed', 'avionics', 'bagMass'], { w: 1.1, d: 0.55, dark: true, hs: [0.85, 1, 0.9] });
  mass(233, 256, 1, ['bayRack', 'bagMass'], { w: 0.8, d: 0.6 });
  quiet(162, 222, 2, 'blanket');
  mass(222, 256, 2, ['bagMass', 'lashed'], { w: 1.1, d: 0.55, v: 1 });
  mass(162, 200, 0, ['copv', 'avionics'], { w: 1.25, d: 0.55, dark: true });
  mass(200, 256, 0, ['bagMass', 'lashed', 'bagMass'], { w: 1.2, d: 0.6, kind: 0, hs: [0.9, 1, 0.8] });
  mass(162, 256, 3, ['bagMass', 'bayRack', 'avionics', 'copv', 'lockers'], {
    w: 1.25,
    d: 0.55,
    hs: [1, 0.8, 1, 0.9, 0.75],
  });
  mass(64, 99, 4, ['bagMass', 'lockers', 'bagMass'], { w: 0.8, d: 0.45, hs: [0.75, 0.8, 0.7], top: true, loose: 0 });
  mass(107, 150, 4, ['bagMass', 'copv', 'bayRack'], { w: 1.0, d: 0.5, dark: true, hs: [1, 0.8, 0.9] });
  for (const [a, y, w, h, fn] of [
    [99, 5.0, 0.45, 1.0, 'bagMass'],
    [99, 4.0, 0.45, 0.8, 'equipCluster'],
    [99, 6.1, 0.45, 0.5, 'equipCluster'],
    [70, 6.45, 0.7, 0.6, 'bagMass'],
    [78, 6.5, 0.5, 0.55, 'equipCluster'],
  ])
    g.at(wall(a, R0, y), () => ST[fn](g, r, w, h, 0.3, { ...LIGHT, loose: 0 }));
  mass(42, 63, 4, ['bagMass', 'equipCluster'], { w: 0.7, d: 0.45, hs: [0.8, 1] });
  if (!F.cfg?.leaf) {
    mass(-27, 27, 4, ['bagMass', 'lashed', 'lockers', 'bagMass'], {
      w: 0.95,
      d: 0.5,
      hs: [0.8, 1, 0.9, 0.75],
      v: 1,
      loose: 1,
    });
    for (const [a, y, fn] of [
      [-15, 5.85, 'bagMass'],
      [-5, 5.85, 'equipCluster'],
      [15, 5.85, 'bagMass'],
      [25, 5.85, 'lashed'],
      [-25, 5.85, 'equipCluster'],
    ])
      g.at(wall(a, R0 - 0.05, y), () => ST[fn](g, r, 0.62, 0.62, 0.3, { ...LIGHT, loose: 0 }));
  }
  quiet(-80, -60, 1, 'blanket');
  mass(-60, -42, 1, ['lashed'], { w: 1.2, d: 0.5, v: 0 });
  mass(-80, -42, 2, ['avionics', 'bagMass', 'avionics'], { w: 0.9, d: 0.55, dark: true, hs: [1, 0.8, 0.9] });
  mass(-85, -42, 0, ['copv', 'bagMass', 'bagMass'], { w: 1.1, d: 0.55, dark: true });
  mass(-80, -42, 3, ['bagMass', 'lashed', 'bagMass'], { w: 1.0, d: 0.55, kind: 1 });
  for (let k = 0; k < edges.length - 1; k++) {
    const [y0, y1] = band(k);
    let a = -180 + r() * 8,
      group = null,
      left = 0,
      dark = false;
    const end = a + 360;
    while (a < end - 6) {
      if (left <= 0) {
        group = pickGroup(r, a, k);
        left = 2 + r.i(3);
        dark = group === 'avionics' || group === 'copv' || group === 'equipCluster' || r() < 0.2;
      }
      left--;
      let w = r.r(0.9, 1.5);
      if (group === 'carrier') w = r.r(1.3, 1.9);
      let hw = w / 2 / 3.75 / D2R,
        c = a + hw,
        Y0 = y0,
        Y1 = y1,
        fn = group;
      if (blocked(c, hw, y0, y1)) {
        let ok = false;
        for (const ww of [w, 0.8, 0.6]) {
          const q = ww / 2 / 3.75 / D2R;
          for (const [f0, f1] of [
            [0, 1],
            [0, 0.6],
            [0.4, 1],
            [0, 0.4],
            [0.6, 1],
          ]) {
            const p0 = lerp(y0, y1, f0),
              p1 = lerp(y0, y1, f1);
            if (!blocked(a + q, q, p0, p1)) {
              w = ww;
              hw = q;
              c = a + q;
              Y0 = p0;
              Y1 = p1;
              ok = true;
              break;
            }
          }
          if (ok) break;
        }
        if (!ok) {
          a += 1.5;
          continue;
        }
        if (w < 0.8 || Y1 - Y0 < 1.1) fn = dark ? 'equipCluster' : 'bagMass';
        else if (fn === 'carrier' || fn === 'toolBoard') fn = 'bagMass';
      }
      const HH = Y1 - Y0;
      if (c + hw > end) break;
      const gap = left === 0 && r() < (k >= 3 ? 0.15 : 0.35) ? r.r(8, 14) : r.r(0.6, 2);
      a = c + hw + gap;
      if (g.lod && wrapA(c) > -20 && wrapA(c) < 110) continue;
      g.mid = !hero(c);
      let h = HH * (r() < 0.6 ? 1 : r.r(0.65, 0.9)),
        dep = r.r(0.45, 0.7);
      if (fn === 'toolBoard') h = Math.max(h, Math.min(HH, 1.3));
      if (fn === 'carrier') {
        h = Math.min(HH, 1.0);
        dep = 0.4;
      }
      if (fn === 'equipCluster') dep = 0.45;
      const yb = Y0 + (HH - h) * r.pick([0, 0, 1, 0.5]);
      const turn =
        (fn === 'bagRack' || fn === 'caseStack' || fn === 'pallet') && r() < 0.4
          ? r() < 0.5
            ? 1
            : -1
          : fn === 'lockers' && r() < 0.3
            ? 2
            : 0;
      const o = { ...(dark ? DARK : LIGHT), dark, turn, v: r.i(3) };
      if (fn === 'bagMass' && r() < 0.12) o.net = dark ? 'webD' : 'webG';
      if (fn === 'bagMass' && !dark) {
        o.pal = r.pick([
          ['bag', 'bag', 'bagT', 'bagC'],
          ['bagC', 'bag', 'bagS'],
          ['bag', 'bagT', 'bagG', 'bag'],
        ]);
        o.web = r.pick(['webT', 'webT', 'webD', 'webB', 'webG']);
        o.strap = r.pick(['webG', 'webD', 'webB', 'webO']);
        o.acc = 0.12;
      }
      if (fn === 'lockers') o.mat = dark ? 'panelD' : 'panel';
      if (r() < 0.25 && fn !== 'carrier' && fn !== 'equipCluster') o.rail = 'v';
      put(c, yb, w, h, dep, ST[fn], o);
      if (g.hi && HH - h > 0.36 && w > 0.7) {
        const yy = yb - Y0 > 0.3 ? Y0 + (yb - Y0) / 2 : yb + h + (Y1 - yb - h) / 2;
        g.at(wall(c + r.r(-2, 2), R0, yy), () => small(g, r, Math.min(0.32, HH - h - 0.1)));
      }
      if (gap > 6 && g.hi && !blocked(a - gap / 2, 3, y0, y1))
        g.at(wall(a - gap / 2, FR, y0 + HH * r.r(0.3, 0.7)), () => g.at(RZ(PI / 2), () => small(g, r, 0.26)));
      g.mid = false;
    }
  }
  const duct = (pts, rad, mat) => {
    const path = spline(pts, g.lod ? 3 : 10);
    let lv = 0;
    for (const p of pts) lv = Math.max(lv, E.level(g, p, 0.3));
    let sd;
    const ties = [];
    E.swap(
      g,
      lv,
      () => duct0(path, rad, mat, (s) => (sd = s)),
      () => {
        for (let i = 6; i < path.length - 4; i += 9) ties.push([path[i], norm(sub(path[i + 1], path[i]))]);
        ES.duct(g, pts, rad, mat, lv, sd, ties);
      },
    );
  };
  const duct0 = (path, rad, mat, keep) => {
    g.tube(mat, path, rad, 16, { caps: false });
    keep(g.seed);
    for (const [p, q] of [
      [path[0], path[1]],
      [path[path.length - 1], path[path.length - 2]],
    ])
      g.rod('anod', p, madd(p, norm(sub(q, p)), 0.08), rad + 0.012, 16);
    if (g.hi)
      for (let i = 6; i < path.length - 4; i += 9) {
        const t = norm(sub(path[i + 1], path[i]));
        g.rod('webD', madd(path[i], t, -0.02), madd(path[i], t, 0.02), rad + 0.006, 16, { caps: false });
      }
  };
  duct(
    [azp(168, 4.04, 4.75), azp(180, 4.04, 4.8), azp(192, 4.04, 5.0), azp(204, 4.04, 5.05), azp(214, 4.04, 4.9)],
    0.075,
    'ductG',
  );
  for (const [a, y] of [
    [168, 4.75],
    [214, 4.9],
  ])
    g.at(wall(a, FR, y), () => {
      g.box('grey', 0.3, 0.34, 0.28, 0, 0, 0.1, 0.015);
      const lv = E.level(g);
      if (g.hi)
        E.swap(
          g,
          lv,
          () => g.box('vent', 0.22, 0.2, 0.01, 0, 0, 0.242, 0),
          () => ES.boxFace(g, 0.3, 0.34, 0.24, lv, [0.22, 0.2, 0]),
        );
    });
  duct(
    [azp(43, 4.08, 4.75), azp(47, 4.08, 4.85), azp(54, 4.08, 5.12), azp(60, 4.1, 5.15), azp(64, 4.15, 5.1)],
    0.075,
    'ductG',
  );
  g.at(wall(64.5, FR, 5.1), () => {
    GR.piece(g, 'enclosure', [0, 0, 0.2], 0.2, () => {
      g.box('grey', 0.24, 0.3, 0.22, 0, 0, 0.1, 0.015);
      const lv = E.level(g);
      E.extra(g, lv, () => ES.boxFace(g, 0.24, 0.3, 0.21, lv, [0.16, 0.18, 0]));
    });
  });
  duct(
    [
      azp(272, 3.8, 0.4),
      azp(271.5, 3.75, 2),
      azp(272.5, 3.75, 3.8),
      azp(271.5, 3.75, 5.5),
      azp(272, 3.75, 7),
      azp(272, 3.8, 8.7),
    ],
    0.08,
    'duct',
  );
  for (const [a, y] of [
    [272, 0.4],
    [272, 8.7],
  ])
    g.at(wall(a, FR, y), () => {
      g.box('grey', 0.36, 0.4, 0.5, 0, 0, 0.22, 0.02);
      const lv = E.level(g);
      if (g.hi)
        E.swap(
          g,
          lv,
          () => g.box('vent', 0.28, 0.3, 0.01, 0, 0, 0.475, 0),
          () => ES.boxFace(g, 0.36, 0.4, 0.47, lv, [0.28, 0.3, 0]),
        );
    });
  g.at(wall(43, FR, 4.75), () => {
    GR.piece(g, 'enclosure', [0, 0, 0.2], 0.2, () => {
      g.box('grey', 0.3, 0.36, 0.26, 0, 0, 0.13, 0.015);
      if (g.hi) {
        const lv = E.level(g);
        E.swap(
          g,
          lv,
          () => g.box('vent', 0.22, 0.2, 0.01, 0, -0.04, 0.262, 0),
          () => ES.boxFace(g, 0.3, 0.36, 0.26, lv, [0.22, 0.2, -0.04]),
        );
        P.label(g, 'vent', 0, 0.12, 0.262, 0.22);
      }
    });
  });
  const route = [
    [3.66, 44, 96],
    [3.66, 108, 140],
    [5.49, 44, 60],
    [5.49, 108, 140],
    [7.32, 108, 140],
    [3.66, 285, 316],
    [1.83, 280, 316],
    [5.49, 170, 215],
    [3.66, 165, 250],
  ];
  for (const [y, a0, a1] of route) {
    const n = Math.max(1, Math.round((a1 - a0) / 14));
    for (let i = 0; i < n; i++) {
      const s0 = lerp(a0, a1, i / n) + 1.2,
        s1 = lerp(a0, a1, (i + 1) / n) - 1.2,
        m = (s0 + s1) / 2;
      P.handrail(g, azp(s0, RING_IN - 0.09, y), azp(s1, RING_IN - 0.09, y), azp(m + 180, 1, 0), {
        off: 0.1,
        mat: 'railY',
        r: 0.018,
      });
    }
  }
  for (const [a, y, lit] of [
    [145, 3.66, 1],
    [245, 3.66, 1],
    [300, 3.66, 1],
    [190, 7.32, 0],
    [-60, 7.32, 0],
  ]) {
    g.at(M(wall(a, RING_IN + 0.02, y + 0.12), RX(0.3)), () => P.workLight(g, 0.45));
    if (lit) lights.push({ position: azp(a, RING_IN - 0.4, y), color: [0.35, 0.34, 0.32], range: 4, radius: 0.3 });
  }
  aftDeck(g, L, F, r);
  fwdDeck(g, L, F, r);
}
function pickGroup(r, a, k) {
  const T1 = [
    ['bagMass', 5],
    ['bagRack', 0.3],
    ['lashed', 1.2],
    ['bayRack', 1],
    ['equipCluster', 1.5],
    ['avionics', 2],
    ['copv', 1.2],
    ['carrier', 1],
    ['pallet', 1.4],
    ['lockers', 1.2],
    ['caseStack', 0.8],
    ['toolBoard', 0.4],
  ];
  let s = r() * T1.reduce((q, t) => q + t[1], 0);
  for (const [n, v] of T1) if ((s -= v) <= 0) return n;
  return 'bagMass';
}
export function cutSpan(s0, s1, c0, c1) {
  const out = [];
  for (const o of [-360, 0, 360]) {
    const a = c0 + o,
      b = c1 + o;
    if (b > s0 && a < s1) {
      if (a > s0) out.push([s0, a]);
      if (b < s1) out.push(...cutSpan(b, s1, c0, c1));
      return out;
    }
  }
  return [[s0, s1]];
}

function small(g, r, s) {
  const k = r.i(5),
    w = s * r.r(1.3, 2);
  g.box('anod', w + 0.06, 0.04, 0.03, 0, 0, 0.0, 0);
  if (k === 0) g.to(0, 0, 0.16, () => P.unit(g, w, s, 0.14, { r }));
  else if (k === 1)
    g.at(M(T(-w / 2, 0, 0.1), RZ(-PI / 2)), () =>
      P.bottle(g, 0.07, w - 0.15, r.pick(['white', 'carbon']), { gauge: false, mount: 0.04, band: 'green' }),
    );
  else if (k === 2)
    g.to(0, 0, 0.12, () => P.bag(g, w, s, 0.2, { r, mat: r.pick(['bag', 'bagT', 'bagG']), web: 'webD', back: false }));
  else if (k === 3)
    g.at(RX(PI / 2), () => {
      g.cyl('machD', 0.03, 0, 0.14, 10);
      for (let i = 0; i < 4; i++)
        g.at(T(0, 0.04 + i * 0.025, 0), () => g.torus(i % 2 ? 'cable' : 'cableW', s * 0.4, 0.014, 20, 6));
    });
  else {
    GR.piece(g, 'enclosure', [0, 0, 0.16], 0.2, () => {
      g.box('panelG', w, s, 0.14, 0, 0, 0.09, 0.01);
      P.label(g, r.pick(['pwr', 'comm', 'emerg', 'vent', 'therm']), 0, 0.03, 0.162, Math.min(0.24, w * 0.7));
      const lv = E.level(g);
      E.swap(
        g,
        lv,
        () => g.box('ledG', 0.012, 0.012, 0.005, w * 0.3, -s * 0.3, 0.162, 0),
        () => {
          E.lamp(g, 'ledG', w * 0.3, -s * 0.3, 0.16, 0.007, lv);
          ES.boxFace(g, w, s, 0.16, lv);
        },
      );
    });
  }
}

const onDeck = (x, y, z, s, rot) => M(T(x, y, z), RY(rot), RX(s > 0 ? -PI / 2 : PI / 2));
function aftDeck(g, L, F, r) {
  const D = L.deployer.rails,
    U = F.sockets?.b ? [99, 0, 99] : (F.umbilical || L.umbilical).b,
    FT = (F.feet || L.feet).at,
    ff = F.feetFoot || FT;
  const RT = F.route || routePoints(L, F),
    ways = [RT.deck].map((w) => w.map((p) => [p[0], 0, p[2]]));
  const onWay = (x, z, m) => ways.some((way) => way.some((p, i) => i && segDist([x, 0, z], way[i - 1], p) < 0.35 + m));
  const free = (x, z, m) =>
    !onWay(x, z, m) &&
    Math.hypot(x - ff[0], z - ff[2]) > 0.3 + m &&
    !(x > Math.min(...D.x) - 0.75 - m && x < Math.max(...D.x) + 0.75 + m && z > D.z0 - 0.5 - m) &&
    Math.hypot(x - U[0], z - U[2]) > 0.5 + m &&
    Math.hypot(x - FT[0], z - FT[2]) > 0.6 + m &&
    !(z > 2.6 - m && Math.abs(x) < 2.6);
  const LIGHT = { pal: ['bag', 'bag', 'bagT'], web: 'webT' },
    DARK = { pal: ['bagK', 'bagD'], web: 'webG', strap: 'webD', frame: 'machD' };
  const groups = [
    [50, 95, 2.9, 'bagMass', LIGHT],
    [100, 150, 2.95, 'copv', {}],
    [165, 215, 2.9, 'bagMass', { ...LIGHT, net: 'webG' }],
    [230, 270, 2.95, 'avionics', {}],
    [285, 310, 3.0, 'bagMass', DARK],
  ];
  for (const [a0, a1, rr, fn, o] of groups) {
    const n = Math.round((a1 - a0) / 18);
    for (let i = 0; i < n; i++) {
      const a = lerp(a0, a1, (i + 0.5) / n),
        p = azp(a, rr, 0);
      if (!free(p[0], p[2], 0.1) || onWay(p[0], p[2], 0.4)) continue;
      const w = ((a1 - a0) / n) * D2R * rr - 0.06,
        h = 0.8;
      g.mid = false;
      g.at(M(onDeck(p[0], 0.02, p[2], 1, a * D2R), T(0, -h / 2, 0)), () => ST[fn](g, r, w, h, 0.4, o));
    }
  }
  g.mid = false;
  for (const [x, z, rot, fn, w, h, o] of [
    [1.5, -0.75, 1.2, 'bagMass', 1.2, 0.8, LIGHT],
    [0.2, -1.6, 0.1, 'pallet', 1.3, 0.9, { kind: 1 }],
    [-1.5, -1.1, 0.9, 'avionics', 1.1, 0.8, {}],
    [2.2, -1.9, 0.8, 'bagMass', 0.9, 0.7, { ...LIGHT, net: 'webG' }],
  ])
    if (!onWay(x, z, 0.4)) g.at(M(onDeck(x, 0.02, z, 1, rot), T(0, -h / 2, 0)), () => ST[fn](g, r, w, h, 0.4, o));
  g.mid = true;
  for (const a of [70, 125, 200, 250, 300]) {
    P.cables(g, [azp(a, 0.9, 0.03), azp(a + 4, 2, 0.03), azp(a, 3.2, 0.03), azp(a, 4.1, 0.1)], Y, {
      r,
      n: 5,
      rad: 0.014,
      mats: HARN,
    });
    g.rod('steel', azp(a + 6, 1.0, 0.07), azp(a + 6, 4.2, 0.07), 0.025, 10);
    for (let q = 1.4; q < 4; q += 0.9) {
      const p = azp(a + 6, q, 0.07),
        lv = E.level(g, p, 0.1);
      E.extra(g, lv, () => {
        g.at(frameY(azp(a + 6, 1, 0), p), () => E.pipeClamp(g, 0.025, lv));
        g.box('anod', 0.04, 0.04, 0.04, p[0], 0.03, p[2], 0);
      });
    }
  }
  g.mid = false;
  g.cyl('mach', 0.55, 0, 0.05, 48);
  g.cyl('panelG', 0.45, 0.05, 0.07, 40);
  if (g.hi) {
    for (let i = 0; i < 12; i++)
      g.at(M(RY((i / 12) * TAU), T(0.5, 0.05, 0), RX(-PI / 2)), () => P.bolt(g, 0, 0, 0, 0.012));
    for (const [x, z, t] of [
      [-0.6, 0.0, 0],
      [-2.4, 1.7, 1.2],
      [0.7, 3.5, 1.5],
    ])
      if (Math.hypot(x, z) > 0.7)
        g.at(onDeck(x, 0.02, z, 1, t), () => {
          P.footLoop(g, -0.15, 0, 0, 'webB', PI / 2);
          P.footLoop(g, 0.15, 0, 0, 'webB', PI / 2);
        });
    g.at(onDeck(1.3, 0.03, 3.5, 1, 0.3), () => P.label(g, 'big0', 0, 0, 0, 0.6));
    for (const x of [Math.min(...D.x) - 0.65, Math.max(...D.x) + 0.65])
      g.box('haz', 0.06, 0.006, 3.2, x, 0.025, 2.2, 0);
  }
}
function fwdDeck(g, L, F, r) {
  const H = L.hatch.at,
    y = L.bay.y1,
    [w0, w1] = (F.route || routePoints(L, F)).upper.map((p) => [p[0], y, p[2]]);
  for (let a = 0; a < 360; a += r.r(15, 22))
    for (const rr of [1.4, 2.5, 3.5]) {
      const p = azp(a + rr * 20, rr, y);
      if (Math.hypot(p[0] - H[0], p[2] - H[2]) < 1.6 || segDist(p, w0, w1) < 0.8) continue;
      if (rr < 2 && r() < 0.3) continue;
      g.mid = true;
      const w = r.r(0.7, 1.0),
        h = 0.7,
        k = r();
      g.at(M(onDeck(p[0], y - 0.02, p[2], -1, (a + rr * 20) * D2R), T(0, -h / 2, 0)), () =>
        k < 0.4
          ? ST.bagMass(g, r, w, h, 0.35, { acc: 0.15, pal: ['bag', 'bagC', 'bagT'] })
          : k < 0.65
            ? ST.equipCluster(g, r, w, h, 0.3)
            : k < 0.85
              ? ST.lashed(g, r, w, h, 0.35)
              : ST.lockers(g, r, w, h, 0.3),
      );
    }
  g.mid = true;
  for (const a of [200, 260, 320, 20])
    P.cables(g, [azp(a, 0.6, y - 0.03), azp(a + 5, 2.2, y - 0.03), azp(a, 4.1, y - 0.1)], [0, -1, 0], {
      r,
      n: 5,
      rad: 0.014,
      mats: HARN,
    });
  g.mid = false;
  g.at(M(T(0, y, 0), RX(PI)), () => {
    g.cyl('mach', 0.5, 0, 0.05, 40);
    g.cyl('panelG', 0.4, 0.05, 0.07, 32);
  });
  if (g.hi) {
    g.at(onDeck(H[0] - 1.15, y - 0.03, H[2], -1, 0), () => P.label(g, 'airlock', 0, 0, 0, 0.5));
  }
}
