import { BIND, MARKS } from './skel.js';
import { Geo } from './geo.js';
import { AX } from './rig.js';
import { add, sub, mul, mad, dot, cross, len, norm, mix, clamp, lerp, smooth, gauss, TAU } from './util.js';
function helmet(lod) {
  const g = new Geo(),
    nu = lod ? 24 : 64,
    nv = lod ? 14 : 40;
  const C = [0, 1.705, 0.0];
  const shape = (az, el, out = 0) => {
    const ce = Math.cos(el),
      se = Math.sin(el),
      ca = Math.cos(az),
      sa = Math.sin(az);
    let rx = 0.136,
      ry = 0.158,
      rz = ca > 0 ? 0.168 : 0.158;
    const chin = smooth(0.1, -0.7, se) * Math.max(0, ca);
    let x = sa * ce * rx,
      y = se * ry,
      z = ca * ce * rz;
    z += 0.035 * chin * chin + 0.01 * Math.max(0, ca) * gauss(se, 0.1, 0.5);
    y -= 0.03 * chin;
    x *= 1 + 0.04 * gauss(se, 0, 0.5);
    const low = smooth(-0.55, -1.0, se);
    const k = 1 + 0.25 * low * (1 - low);
    x *= k;
    z *= k;
    const d = norm([x, y, z]);
    return [C[0] + x + d[0] * out, C[1] + y + d[1] * out, C[2] + z + d[2] * out];
  };
  const open = (az, el) => {
    const a = Math.atan2(Math.sin(az), Math.cos(az));
    const w = 1.25,
      top = 0.62,
      bot = -0.42 - 0.12 * Math.cos(a);
    const q = Math.pow(Math.abs(a) / w, 3) + Math.pow(Math.abs((el - (top + bot) / 2) / ((top - bot) / 2)), 3);
    return 1 - q;
  };
  const border = (t, grow = 0) => {
    const top = 0.62,
      a0 = t * TAU;
    const ca = Math.cos(a0),
      sa = Math.sin(a0),
      e = 2 / 3;
    const az = 1.25 * Math.sign(ca) * Math.pow(Math.abs(ca), e);
    const bot = -0.42 - 0.12 * Math.cos(az),
      mid = (top + bot) / 2,
      hh = (top - bot) / 2;
    return [az * (1 + grow), mid + hh * Math.sign(sa) * Math.pow(Math.abs(sa), e) * (1 + grow)];
  };
  const midOf = (az) => (0.62 + (-0.42 - 0.12 * Math.cos(az))) / 2;
  g.grid(
    nu,
    nv,
    (i, j, u, v) => {
      const az = u * TAU,
        el = lerp(-1.25, Math.PI / 2, v);
      const o = open(az, el);
      return { p: shape(az, el, -0.01 * smooth(-0.15, 0.3, o)), u: u * 0.9, v: v * 0.45 };
    },
    (i, j, u, v) => (open(u * TAU, lerp(-1.25, Math.PI / 2, v)) > 0.5 ? null : 'shell'),
  );
  const nb = lod ? 32 : 96,
    nr = lod ? 6 : 14;
  g.grid(
    nb,
    nr,
    (i, j, u, v) => {
      const [az, el] = border(u),
        r = 1 - v;
      const a2 = az * r,
        e2 = lerp(0.08, el, r);
      return { p: shape(a2, e2, 0.001 + 0.002 * (1 - r * r)), u: a2 * 0.15, v: e2 * 0.15 };
    },
    'visor',
  );
  const ring = [
    [0.12, -0.004],
    [0.08, 0.004],
    [0.02, 0.005],
    [-0.01, 0.0],
  ];
  g.grid(
    nb,
    ring.length - 1,
    (i, j, u, v) => {
      const [az, el] = border(u, ring[j][0]);
      return { p: shape(az, el, ring[j][1]), u: u, v: v * 0.02 };
    },
    'rubber',
  );
  g.grid(
    nu,
    3,
    (i, j, u, v) => {
      const p = shape(u * TAU, -1.25);
      return [p[0] * (1 - v * 0.999), lerp(p[1], 1.6, v), p[2] * (1 - v * 0.999)];
    },
    'rubber',
    { flip: true },
  );
  for (const sg of [1, -1]) {
    const p = shape(sg * 1.45, -0.55, 0.0);
    g.rbox('shellDark', p, [0.008, 0.016, 0.022]);
    g.blob('metalDark', shape(sg * 1.5, -0.1), [0.008, 0.012, 0.012], { nu: 12, nv: 8 });
  }
  return g.mesh();
}

function neckRing(lod) {
  const g = new Geo(),
    n = lod ? 20 : 40;
  const rows = [
    [1.505, 0.128, 0.112, 0],
    [1.525, 0.118, 0.108, 0.1],
    [1.545, 0.108, 0.104, 0.3],
    [1.565, 0.102, 0.102, 0.5],
    [1.585, 0.099, 0.104, 0.7],
    [1.61, 0.096, 0.106, 0.9],
    [1.64, 0.088, 0.1, 1],
    [1.66, 0.06, 0.07, 1],
  ];
  const joints = ['chest', 'neck', 'head'],
    index = [],
    weight = [];
  const id = g.grid(
    n,
    rows.length - 1,
    (i, j, u) => {
      const [y, rx, rz] = rows[j],
        t = u * TAU,
        c = Math.cos(t),
        s = Math.sin(t);
      const dip = (1 - j / (rows.length - 1)) * 0.03 * Math.max(0, c);
      return {
        p: [s * rx, y - dip, -0.014 + c * rz + 0.01 * (j / rows.length)],
        u: u * 0.65,
        v: y,
        ao: 1 - 0.4 * smooth(1.56, 1.62, y),
      };
    },
    'suitDark',
  );
  for (let j = 0; j < rows.length; j++)
    for (let i = 0; i <= n; i++) {
      const k = rows[j][3];
      if (k < 0.5) {
        index.push(0, 1, 0, 0);
        weight.push(1 - k * 2, k * 2, 0, 0);
      } else {
        index.push(1, 2, 0, 0);
        weight.push(2 - k * 2, k * 2 - 1, 0, 0);
      }
    }
  return g.mesh({ skin: true, weights: { joints, index: Uint8Array.from(index), weight: Float32Array.from(weight) } });
}
function wrist(s, lod) {
  const g = new Geo(),
    w = BIND['hand' + s],
    d = AX['fore' + s];
  g.lathe(
    'shellDark',
    w,
    d,
    [
      [-0.058, 0.05],
      [-0.056, 0.056],
      [-0.05, 0.057],
      [-0.036, 0.056],
      [-0.032, 0.053],
      [-0.03, 0.048],
    ],
    lod ? 16 : 32,
  );
  g.lathe(
    'metal',
    w,
    d,
    [
      [-0.046, 0.0565],
      [-0.045, 0.058],
      [-0.041, 0.058],
      [-0.04, 0.0565],
    ],
    lod ? 16 : 32,
  );
  return g.mesh();
}
function umbilical(lod) {
  const g = new Geo(),
    p = MARKS.umbilical[1],
    d = norm([-1, 0, 0.25]);
  g.rbox('shellDark', mad(p, d, -0.012), [0.026, 0.06, 0.042], { e: 0.4 });
  g.lathe(
    'metal',
    p,
    d,
    [
      [0, 0.03],
      [0.012, 0.03],
      [0.016, 0.026],
      [0.03, 0.026],
      [0.034, 0.02],
      [0.034, 0],
    ],
    lod ? 12 : 24,
  );
  g.lathe(
    'rubber',
    p,
    d,
    [
      [0.03, 0.019],
      [0.06, 0.017],
      [0.06, 0],
    ],
    12,
  );
  return g.mesh();
}
function tether(lod) {
  const g = new Geo(),
    p = MARKS.tether[1];
  g.rbox('metalDark', [0, p[1] + 0.012, 0.146], [0.03, 0.02, 0.01], { e: 0.4 });
  g.lathe(
    'metal',
    [0, p[1] + 0.012, 0.154],
    [0, 0, 1],
    [
      [-0.004, 0.016],
      [0.006, 0.016],
      [0.008, 0.012],
      [0.008, 0],
    ],
    16,
  );
  return g.mesh();
}
export function gear({ lod = 0 } = {}) {
  return [
    { joint: 'head', name: 'helmet', model: helmet(lod) },
    { joint: 'neck', name: 'neckRing', skin: true, model: neckRing(lod) },
    { joint: 'foreL', name: 'wristL', model: wrist('L', lod) },
    { joint: 'foreR', name: 'wristR', model: wrist('R', lod) },
    { joint: 'thighR', name: 'umbilical', model: umbilical(lod) },
    { joint: 'pelvis', name: 'tether', model: tether(lod) },
  ];
}
