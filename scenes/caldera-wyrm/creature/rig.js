const B = [];
const add = (name, parent, head, tail, r0, r1) => B.push({ name, parent, head, tail, r: [r0, r1] });
const chain = (prefix, parent, pts, rs) => {
  let p = parent;
  for (let i = 0; i < pts.length - 1; i++) {
    const n = prefix + (i + 1);
    add(n, p, pts[i], pts[i + 1], rs[i], rs[i + 1]);
    p = n;
  }
};
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const curve = (a, c, b, n) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    o.push(lerp3(lerp3(a, c, u), lerp3(c, b, u), u));
  }
  return o;
};

add('pelvis', null, [0, 0.0, 0.9], [0, 0.05, 2.7], 1.05, 1.0);
add('spine', 'pelvis', [0, 0.0, 0.9], [0, 0.0, -0.7], 1.05, 1.3);
add('chest', 'spine', [0, 0.0, -0.7], [0, 0.1, -2.7], 1.3, 1.25);
add('belly', 'spine', [0, -0.9, 0.4], [0, -1.2, -1.4], 0.9, 1.0);

chain(
  'neck',
  'chest',
  curve([0, 0.35, -2.7], [0, 0.45, -5.4], [0, 1.0, -7.5], 7),
  [1.15, 1.0, 0.88, 0.79, 0.73, 0.69, 0.66, 0.64],
);
add('throat', 'neck2', [0, -0.25, -3.6], [0, -0.05, -5.6], 0.55, 0.45);
add('head', 'neck7', [0, 1.0, -7.5], [0, 0.75, -10.4], 0.7, 0.35);
add('jaw', 'head', [0, 0.62, -7.75], [0, 0.38, -10.2], 0.4, 0.2);
add('eyeL', 'head', [-0.56, 1.22, -8.35], [-0.8, 1.22, -8.5], 0.11, 0.11);
add('eyeR', 'head', [0.56, 1.22, -8.35], [0.8, 1.22, -8.5], 0.11, 0.11);

{
  const pts = [],
    rs = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    pts.push([0, 0.05 - 0.5 * u * u, 2.7 + 12.8 * u]);
    rs.push(1.0 * Math.pow(1 - u, 1.25) + 0.06);
  }
  chain('tail', 'pelvis', pts, rs);
}

export const WING = {
  S: [1.3, 0.85, -1.9],
  E: [3.85, 0.85, -0.75],
  W: [7.2, 0.85, -3.35],
  F: [
    [
      [10.9, 0.85, -3.55],
      [14.2, 0.85, -3.0],
      [17.0, 0.85, -1.7],
    ],
    [
      [10.6, 0.85, -1.75],
      [13.5, 0.85, 0.25],
      [15.7, 0.85, 2.55],
    ],
    [
      [9.25, 0.85, -0.7],
      [10.85, 0.85, 2.05],
      [11.9, 0.85, 4.75],
    ],
    [
      [7.75, 0.85, -0.55],
      [8.05, 0.85, 2.1],
      [8.0, 0.85, 4.55],
    ],
  ],
};

for (const [s, k] of [
  ['L', -1],
  ['R', 1],
]) {
  const m = (p) => [p[0] * k, p[1], p[2]];
  add('humerus' + s, 'chest', m(WING.S), m(WING.E), 0.62, 0.4);
  add('forearm' + s, 'humerus' + s, m(WING.E), m(WING.W), 0.4, 0.3);
  add('wrist' + s, 'forearm' + s, m(WING.W), m([7.75, 0.85, -3.5]), 0.36, 0.25);
  add('claw' + s, 'wrist' + s, m([7.3, 0.85, -3.6]), m([7.75, 0.85, -4.9]), 0.2, 0.06);
  WING.F.forEach((f, i) => {
    const pts = [WING.W, ...f],
      rr = [0.2 - i * 0.015, 0.14 - i * 0.01, 0.09 - i * 0.006, 0.025];
    let p = 'wrist' + s;
    for (let j = 0; j < 3; j++) {
      const n = `f${i + 1}${'abc'[j]}${s}`;
      add(n, p, m(pts[j]), m(pts[j + 1]), rr[j], rr[j + 1]);
      p = n;
    }
  });
  add('thigh' + s, 'pelvis', m([0.95, -0.1, 2.15]), m([1.6, -2.1, 1.05]), 0.8, 0.45);
  add('shin' + s, 'thigh' + s, m([1.6, -2.1, 1.05]), m([1.8, -3.85, 2.35]), 0.45, 0.26);
  add('foot' + s, 'shin' + s, m([1.8, -3.85, 2.35]), m([1.85, -4.5, 1.75]), 0.27, 0.27);
  add('toes' + s, 'foot' + s, m([1.85, -4.5, 1.75]), m([1.9, -4.62, 0.45]), 0.2, 0.08);
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const BONES = B.map((b, i) => ({
  i,
  name: b.name,
  parent: b.parent ? B.findIndex((q) => q.name === b.parent) : -1,
  head: b.head.map(r4),
  tail: b.tail.map(r4),
  r: b.r.map(r4),
}));
export const BI = Object.fromEntries(BONES.map((b) => [b.name, b.i]));
export const SOLE_Y = -4.72;

export const WING2D = {
  box: [-0.5, -4.5, 18, 11],
  S: [1.3, -1.9],
  E: [3.85, -0.75],
  W: [7.2, -3.35],
  F: WING.F.map((f) => f.map((p) => [p[0], p[2]])),
  root: [1.0, -2.0],
  flank: [1.05, 0.2],
  hip: [1.2, 2.2],
  knee: [2.3, 4.0],
  ankle: [3.3, 5.3],
  neckAttach: [0.75, -3.9],
  propatagium: [4.6, -3.25],
  scallop: [0.16, 0.18, 0.2, 0.24],
};
