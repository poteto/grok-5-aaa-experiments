import { matId } from './mesh.js';

const KIND = [
  { cone: 0.75, color: [1, 0.78, 0.58], radius: 0.2, reach: 5, dyn: true, keep: true, setK: 0.3, groundK: 0.5 },
  { cone: 0.6, color: [0.8, 0.88, 1.0], radius: 0.15, reach: 4.5, keep: true, shadow: true, setK: 0.2, groundK: 0.5 },
  { cone: 0.7, color: [0.85, 0.88, 1.0], radius: 0.4, reach: 4.5, keep: true, noShadow: true, setK: 0.2 },
];
const FILL = [
  [
    'nearKey',
    [2.3466462711784275, 2.9, -6.559125063111358],
    [-1.5966462711784275, -2.0999999999999996, -0.6408749368886424],
    4.5,
    0,
  ],
  [
    'nearRim',
    [-0.6470061363852131, 2.7, -8.712737206160428],
    [1.397006136385213, -1.5000000000000002, 1.5127372061604278],
    2,
    1,
  ],
  [
    'nearFill',
    [0.25089966301696365, 2.2, -5.0203443268205366],
    [0.49910033698303635, -1.4000000000000001, -2.1796556731794636],
    1.2,
    2,
  ],
  [
    'farKey',
    [0.18870361932772695, 2.9, -10.086221834459035],
    [1.311296380672273, -2.0999999999999996, -1.113778165540964],
    3,
    0,
  ],
  [
    'farRim',
    [2.3456775697733137, 2.7, -13.077452914984102],
    [-0.8456775697733137, -1.5000000000000002, 1.8774529149841026],
    2,
    1,
  ],
  [
    'farFill',
    [2.664047027247399, 2.2, -9.290813126392155],
    [-1.164047027247399, -1.4000000000000001, -1.909186873607844],
    0.7,
    2,
  ],
];

export function lamps(S) {
  const o = S.opts.lamps || {};
  const k = (n, d) => o[n] ?? d;
  const W = S.layout.stall.wok;
  if (S.kitchen)
    S.emitters = S.emitters.filter(
      (e) => e.keep || !(e.pos && Math.abs(e.pos[0] + 1.07) < 0.1 && Math.abs(e.pos[2] + 4.42) < 0.1),
    );
  S.emitters.sort((a, b) => (b.keep ? 1 : 0) - (a.keep ? 1 : 0));
  for (const l of S.lights) {
    if (l.role === 'key') {
      l.dyn = true;
    }
    if (l.role === 'key' && k('tight', 1)) {
      l.dir = [W[0] - l.pos[0], W[1] - l.pos[1] - 0.1, W[2] - l.pos[2]];
      l.cone = k('cone', 0.7);
    }
    if (l.role === 'neon' && l.color[1] > l.color[0] && l.color[1] > l.color[2]) l.power *= 0.4;
    if (l.role === 'neon') {
      const m = (l.color[0] + l.color[1] + l.color[2]) / 3;
      l.color = l.color.map((c) => c + (m - c) * k('neonMute', 0.2));
      l.power *= k('neon', 0.85);
    }
    if ((l.role === 'stall' || l.role === 'key' || l.role === 'street') && l.color[0] > l.color[2])
      l.color = l.color.map((c) => c + (1 - c) * k('white', 0.2));
    if (l.role === 'stall' && l.pos[0] < 0.5 && l.pos[2] > -7 && l.pos[2] < 0)
      l.power *= k('stall', 1.3) * (l.pos[0] < -3.5 ? k('deep', 0.5) : 1);
    if (l.role === 'stall' && l.pos[0] < 0.5 && (l.pos[2] > -1.2 || (l.pos[0] > -0.2 && l.pos[2] > -7)))
      l.power *= k('near', 0.75);
    if (l.role === 'stall' && l.pos[2] < -7) {
      const band = Math.sin(l.pos[2] * 0.55 + (l.pos[0] > 1.5 ? 2.0 : 0));
      l.power *= band > 0.3 ? 2.6 : 0.25;
    }
  }
  const v = S.mesh.v,
    SIGN = matId('sign'),
    LAN = matId('lantern'),
    EM = matId('emit'),
    G = matId('ground');
  const skip = new Set([
    SIGN,
    LAN,
    EM,
    G,
    matId('glass'),
    matId('clear'),
    matId('decal'),
    matId('steel'),
    matId('plain'),
  ]);
  const lift = k('lift', 0.95),
    sg = k('sign', 2.1),
    lg = k('lantern', 1.8),
    eg = k('emit', 1.6);
  for (let i = 0; i < S.mesh.nv; i++) {
    const b = i * 16,
      m = v[b + 11];
    if (m === SIGN) v[b + 14] *= sg;
    else if (m === LAN) v[b + 14] *= lg;
    else if (m === EM && v[b + 14] < 8) v[b + 14] *= eg;
    else if (!skip.has(m) && lift !== 1)
      for (let c = 0; c < 3; c++) v[b + 8 + c] = 0.9 * Math.pow(Math.min(1, v[b + 8 + c] / 0.9), lift);
  }
  for (const h of S.holos) h.gain = (h.gain ?? 1) * k('holo', 0.65);
  if (k('back', 10) > 0)
    S.light({
      pos: [1.8, 4.6, -27],
      dir: [0, -0.25, 1],
      cone: 0.6,
      color: [0.75, 0.85, 1.0],
      power: k('back', 10),
      radius: 0.4,
      role: 'fill',
      reach: 0,
    });
  if (k('wall', 1.3) > 0)
    S.light({
      pos: [-2.3, 2.3, -3.6],
      dir: [-1, -0.35, 0],
      cone: 0.95,
      color: [1, 0.74, 0.5],
      power: k('wall', 1.3),
      radius: 0.2,
      role: 'stall',
      reach: 3.5,
    });
  if (k('rim', 1.0) > 0)
    S.light({
      keep: true,
      pos: [-2.1, 2.2, -5.0],
      dir: [0.3, -0.5, 1],
      cone: 0.6,
      color: [1, 0.7, 0.45],
      power: k('rim', 1.0),
      radius: 0.1,
      role: 'fill',
    });
  if (k('side', 1.6) > 0)
    S.light({
      pos: [-1.0, 2.25, -5.3],
      dir: [-0.6, -0.95, 1.8],
      cone: 0.6,
      color: [1, 0.8, 0.62],
      power: k('side', 1.6),
      radius: 0.2,
      role: 'fill',
      reach: 4.5,
      keep: true,
      dyn: true,
      setK: 0.3,
    });
  for (const [x, z, c, g] of [
    [-0.6, -13.2, [1, 0.8, 0.6], 1],
    [3.4, -16.5, [0.85, 0.92, 1], 0.9],
    [-0.4, -19.5, [1, 0.78, 0.58], 1],
  ])
    if (k('lane', 0.6) > 0)
      S.light({
        pos: [x, 2.9, z],
        dir: [1.4 - x, -1.8, 0.6],
        cone: 0.85,
        color: c,
        power: k('lane', 0.6) * g,
        radius: 0.4,
        role: 'fill',
        reach: 5,
        keep: true,
        noShadow: true,
        setK: 0.25,
      });
  for (const l of S.lights)
    if (l.role === 'stall' && l.power > 4 && l.pos[0] < -1.5 && l.pos[2] < -9 && l.pos[2] > -11.5)
      l.power *= k('kitchen', 0.7);
  for (const l of S.lights)
    if (l.role === 'stall' && l.pos[0] > -1.2 && l.pos[0] < 0.5 && l.pos[2] < -9.5 && l.pos[2] > -11.5)
      l.groundK = k('patch', 0.35);
  for (const [n, pos, dir, power, i] of FILL) {
    const { cone, color, ...rest } = KIND[i];
    S.light({ pos: [...pos], dir: [...dir], cone, color: [...color], power: k(n, power), role: 'fill', ...rest });
  }
}
