const S2 = Math.SQRT1_2;
const along = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
const sh = [0.205, 1.455, -0.015],
  ad = [S2, -S2, 0];
const el = along(sh, ad, 0.3),
  wr = along(el, ad, 0.265),
  palm = along(wr, ad, 0.09);
const mid = [
  ['pelvis', null, [0, 1.0, 0]],
  ['spine', 'pelvis', [0, 1.12, -0.01]],
  ['chest', 'spine', [0, 1.29, -0.015]],
  ['neck', 'chest', [0, 1.52, -0.02]],
  ['head', 'neck', [0, 1.615, -0.005]],
];
const side = [
  ['clav', 'chest', [0.035, 1.46, 0.0]],
  ['arm', 'clav', sh],
  ['fore', 'arm', el],
  ['hand', 'fore', wr],
  ['thigh', 'pelvis', [0.1, 0.955, 0]],
  ['shin', 'thigh', [0.115, 0.525, 0.015]],
  ['foot', 'shin', [0.125, 0.095, -0.025]],
  ['toe', 'foot', [0.13, 0.03, 0.115]],
];
const names = new Set(side.map((s) => s[0]));
/*                                                                                          */
export const JOINTS = [...mid];
for (const [s, k] of [
  ['L', 1],
  ['R', -1],
])
  for (const [n, p, q] of side) JOINTS.push([n + s, names.has(p) ? p + s : p, [q[0] * k, q[1], q[2]]]);
export const BIND = Object.fromEntries(JOINTS.map((j) => [j[0], j[2]]));
export const PARENT = Object.fromEntries(JOINTS.map((j) => [j[0], j[1]]));
/*                                                        */
export const MARKS = {
  eye: ['head', [0, 1.7, 0.1]],
  crown: ['head', [0, 1.86, 0]],
  gripL: ['handL', palm],
  gripR: ['handR', [-palm[0], palm[1], palm[2]]],
  soleL: ['footL', [0.128, 0, 0.05]],
  soleR: ['footR', [-0.128, 0, 0.05]],
  umbilical: ['thighR', [-0.215, 0.86, 0.03]],
  tether: ['pelvis', [0, 1.0, 0.16]],
  chest: ['chest', [0, 1.36, 0.15]],
};
/*                                                                       */
export const RADII = {
  helmet: [0.135, 0.155, 0.16],
  neck: 0.085,
  chest: [0.19, 0.14],
  waist: [0.165, 0.125],
  hips: [0.185, 0.135],
  arm: 0.068,
  fore: 0.058,
  wrist: 0.046,
  thigh: 0.1,
  shin: 0.072,
  ankle: 0.062,
};

export const QI = [0, 0, 0, 1];
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qaxis = (ax, a) => {
  const l = Math.hypot(...ax) || 1,
    s = Math.sin(a / 2) / l;
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)];
};
export const qrot = (q, v) => {
  const [x, y, z, w] = q,
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
export const qslerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  let ka = 1 - t,
    kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d),
      sn = Math.sin(th);
    ka = Math.sin(ka * th) / sn;
    kb = Math.sin(t * th) / sn;
  }
  const o = [0, 1, 2, 3].map((i) => a[i] * ka + b[i] * kb * s),
    l = Math.hypot(...o);
  return o.map((v) => v / l);
};
export const m4 = (p, q) => {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + w * z),
    2 * (x * z - w * y),
    0,
    2 * (x * y - w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z + w * x),
    0,
    2 * (x * z + w * y),
    2 * (y * z - w * x),
    1 - 2 * (x * x + y * y),
    0,
    p[0],
    p[1],
    p[2],
    1,
  ];
};

export function solve(pose) {
  const joint = {},
    skin = {};
  for (const [n, p, b] of JOINTS) {
    let pos, quat;
    const r = pose.rot?.[n] || QI;
    if (!p) {
      pos = pose.pos || b;
      quat = qmul(pose.quat || QI, r);
    } else {
      const P = joint[p],
        pb = BIND[p],
        o = qrot(P.quat, [b[0] - pb[0], b[1] - pb[1], b[2] - pb[2]]);
      pos = [P.pos[0] + o[0], P.pos[1] + o[1], P.pos[2] + o[2]];
      quat = qmul(P.quat, r);
    }
    joint[n] = { pos, quat };
    const o = qrot(quat, b);
    skin[n] = m4([pos[0] - o[0], pos[1] - o[1], pos[2] - o[2]], quat);
  }
  const point = (j, v) => {
    const m = skin[j];
    return [0, 1, 2].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i]);
  };
  return { joint, skin, point, at: (k) => point(MARKS[k][0], MARKS[k][1]) };
}
