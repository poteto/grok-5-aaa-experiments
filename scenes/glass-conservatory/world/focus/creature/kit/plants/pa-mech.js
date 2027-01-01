import { add, sub, mul, mad, dot, cross, len, norm, vmix } from './pa-mesh.js';

export const G = 9.81;
export const PHYS = {
  E: 280e6,
  Eold: 580e6,
  Ewood: 2e9,
  rho: 800,
  leaf: 0.25,
  petal: 0.2,
  rhoPetal: 900,
  Efloret: 8e6,
  EIleaf: 3.5e-5,
  damp: 0.25,
  dampLeaf: 0.13,
  dampHead: 0.15,
  dampFloret: 0.15,
  twist: 1.3,
};
export const EI = (r, E) => (E * Math.PI * r ** 4) / 4;

export function segEI(r0, r1, E) {
  let c = 0;
  for (let i = 0; i < 8; i++) c += 1 / EI(r0 + ((r1 - r0) * (i + 0.5)) / 8, E);
  return 8 / c;
}
export const stemMass = (r0, r1, l) => ((Math.PI * l * (r0 * r0 + r0 * r1 + r1 * r1)) / 3) * PHYS.rho;

export function hinge(B, ei, l, I) {
  B.EI = ei;
  B.k = (3 * ei) / l;
  B.hz = Math.sqrt(B.k / Math.max(I, 1e-12)) / (2 * Math.PI);
  return B;
}

function give(B, tq) {
  const ax = norm(sub(B.tail, B.head)),
    tw = dot(tq, ax);
  return mad(mul(tq, 1 / B.k), ax, (tw * (PHYS.twist - 1)) / B.k);
}

export function deflect(bones, set, b, p, F) {
  const th = new Map();
  let u = [0, 0, 0];
  for (let i = b; i >= 0 && set.has(i); i = bones[i].parent) {
    const B = bones[i],
      t = give(B, cross(sub(p, B.head), F));
    th.set(i, t);
    u = add(u, cross(t, sub(p, B.head)));
  }
  return { th, u };
}

export function mode(bones, root, set, dir) {
  const sub_ = [],
    up = new Map();
  up.set(root, set.has(root) ? [root] : []);
  sub_.push(root);
  for (let i = root + 1; i < bones.length; i++) {
    const p = up.get(bones[i].parent);
    if (!p) continue;
    sub_.push(i);
    up.set(i, set.has(i) ? [...p, i] : p);
  }
  const com = new Map(sub_.map((i) => [i, vmix(bones[i].head, bones[i].tail, 0.5)]));
  let f = new Map(sub_.map((i) => [i, mul(dir, bones[i].mass)])),
    res = null;
  for (let it = 0; it < 14; it++) {
    const tq = new Map();
    for (const i of set) tq.set(i, [0, 0, 0]);
    for (const i of sub_)
      for (const j of up.get(i)) tq.set(j, add(tq.get(j), cross(sub(com.get(i), bones[j].head), f.get(i))));
    const th = new Map();
    let W = 0;
    for (const i of set) {
      const t = give(bones[i], tq.get(i));
      th.set(i, t);
      W += dot(t, tq.get(i));
    }
    let T = 0,
      um = 0;
    const U = new Map();
    for (const i of sub_) {
      let u = [0, 0, 0];
      for (const j of up.get(i)) u = add(u, cross(th.get(j), sub(com.get(i), bones[j].head)));
      U.set(i, u);
      T += bones[i].mass * dot(u, u);
      um = Math.max(um, dot(u, u));
    }
    if (!(W > 0) || !(T > 0)) return null;
    res = { hz: Math.sqrt(W / T) / (2 * Math.PI), meff: T / um, th, U };
    const s = 1 / Math.sqrt(um);
    f = new Map(sub_.map((i) => [i, mul(U.get(i), bones[i].mass * s)]));
  }
  let M = 0;
  for (const i of sub_) M += bones[i].mass;
  res.mass = M;
  return res;
}

export function beam(pts, ei, p, F) {
  let u = [0, 0, 0],
    th = [0, 0, 0];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      d = sub(b, a),
      l = len(d);
    if (l < 1e-9) continue;
    const m = vmix(a, b, 0.5),
      arm = sub(p, m),
      tq = cross(arm, F),
      ax = mul(d, 1 / l),
      c = l / ei(i);
    const t = mad(mul(tq, c), ax, dot(tq, ax) * (PHYS.twist - 1) * c);
    u = add(u, cross(t, arm));
    th = add(th, t);
  }
  return { u, th };
}

export function rayleigh(bones, root, set, b, p, F) {
  const { th, u } = deflect(bones, set, b, p, F),
    um = dot(u, u),
    A = new Map();
  let T = 0,
    M = 0;
  for (let i = root; i < bones.length; i++) {
    const B = bones[i];
    let acc;
    if (i === root) acc = [];
    else {
      const q = A.get(B.parent);
      if (!q) continue;
      acc = q;
    }
    if (th.has(i)) acc = [...acc, i];
    A.set(i, acc);
    const c = vmix(B.head, B.tail, 0.5);
    let d = [0, 0, 0];
    for (const j of acc) d = add(d, cross(th.get(j), sub(c, bones[j].head)));
    T += B.mass * dot(d, d);
    M += B.mass;
  }
  return { hz: Math.sqrt(dot(F, u) / T) / (2 * Math.PI), meff: T / um, mass: M, u, th };
}
