import { cl, ss, nrm, dot, sub, add, mul, mad, dist, len, cross, xp, xd } from './math.js';

export const REF = {
  pelvis: [
    [-0.177, 0.321, 0],
    [-0.109, 0.326, 0],
  ],
  spine1: [
    [-0.109, 0.326, 0],
    [-0.041, 0.329, 0],
  ],
  spine2: [
    [-0.041, 0.329, 0],
    [0.026, 0.331, 0],
  ],
  spine3: [
    [0.026, 0.331, 0],
    [0.094, 0.332, 0],
  ],
  chest: [
    [0.094, 0.332, 0],
    [0.162, 0.332, 0],
  ],
  neck1: [
    [0.162, 0.332, 0],
    [0.195, 0.345, 0],
  ],
  neck2: [
    [0.195, 0.345, 0],
    [0.227, 0.362, 0],
  ],
  neck3: [
    [0.227, 0.362, 0],
    [0.258, 0.381, 0],
  ],
  head: [
    [0.258, 0.381, 0],
    [0.414, 0.343, 0],
  ],
  earR1: [
    [0.292, 0.408, 0.035],
    [0.295, 0.444, 0.05],
  ],
  earR2: [
    [0.295, 0.444, 0.05],
    [0.298, 0.488, 0.067],
  ],
  FR_hum: [
    [0.167, 0.297, 0.038],
    [0.102, 0.191, 0.038],
  ],
  FR_rad: [
    [0.102, 0.191, 0.038],
    [0.121, 0.075, 0.036],
  ],
  FR_mc: [
    [0.121, 0.075, 0.036],
    [0.135, 0.019, 0.036],
  ],
  FR_toe: [
    [0.135, 0.019, 0.036],
    [0.173, 0.009, 0.036],
  ],
  HR_fem: [
    [-0.167, 0.316, 0.038],
    [-0.086, 0.215, 0.044],
  ],
  HR_tib: [
    [-0.086, 0.215, 0.044],
    [-0.193, 0.123, 0.038],
  ],
  HR_mt: [
    [-0.193, 0.123, 0.038],
    [-0.171, 0.019, 0.037],
  ],
  HR_toe: [
    [-0.171, 0.019, 0.037],
    [-0.133, 0.009, 0.037],
  ],
  tail2: [
    [-0.269, 0.275, 0],
    [-0.31, 0.247, 0],
  ],
  tail4: [
    [-0.353, 0.221, 0],
    [-0.396, 0.197, 0],
  ],
  tail6: [
    [-0.441, 0.176, 0],
    [-0.487, 0.157, 0],
  ],
  tail7: [
    [-0.487, 0.157, 0],
    [-0.534, 0.14, 0],
  ],
};
const mir = (v) => [v[0], v[1], -v[2]];
for (const k of Object.keys(REF)) {
  const l = k.replace(/^earR/, 'earL').replace(/^([FH])R_/, '$1L_');
  if (l !== k) REF[l] = REF[k].map(mir);
}
export const REF_NOSE = [0.428, 0.345, 0],
  REF_EYE = [0.347, 0.38, 0.023];

export const STATIONS = [
  { id: 'head', bone: 'head', c: [0.33, 0.375, 0], r: 0.055, lag: 0.0, share: 0.8 },
  { id: 'neck', bone: 'neck2', c: [0.215, 0.345, 0], r: 0.07, lag: 0.02, share: 1.25 },
  { id: 'chest', bone: 'chest', c: [0.13, 0.31, 0], r: 0.085, lag: 0.045, share: 1.3 },
  { id: 'mid', bone: 'spine2', c: [0.0, 0.31, 0], r: 0.085, lag: 0.075, share: 0.75 },
  { id: 'rump', bone: 'pelvis', c: [-0.14, 0.31, 0], r: 0.08, lag: 0.105, share: 0.4 },
  { id: 'tail', bone: 'tail4', c: [-0.38, 0.21, 0], r: 0.06, lag: 0.16, share: 0.3 },
];

export const STROKES = [
  { t: 12.425, sg: -1, w: 0.55 },
  { t: 12.525, sg: 1, w: 1.5 },
  { t: 12.64, sg: -1, w: 1.15 },
  { t: 12.74, sg: 1, w: 1.0 },
  { t: 12.84, sg: -1, w: 0.65 },
  { t: 12.94, sg: 1, w: 0.4 },
];
export const T_IN = 10.95,
  T_OUT = 11.75;

export const groupOf = (b) =>
  /^(head|jaw|eye|lid)/.test(b)
    ? 0
    : /^ear/.test(b)
      ? /L/.test(b)
        ? 2
        : 1
      : /^F[RL]_(rad|mc|toe)/.test(b)
        ? b[1] === 'R'
          ? 3
          : 4
        : /^H[RL]_(tib|mt|toe)/.test(b)
          ? b[1] === 'R'
            ? 5
            : 6
          : /^tail/.test(b)
            ? 7
            : 8;

function rotTo(a, b) {
  const v = cross(a, b),
    c = dot(a, b);
  if (c > 0.99999) return (p) => p;
  if (c < -0.9999) return (p) => mul(p, -1);
  const k = 1 / (1 + c);
  return (p) => add(add(mul(p, c), cross(v, p)), mul(v, dot(v, p) * k));
}

export function fitter(rig, marks) {
  const I = Object.fromEntries(rig.map((b, i) => [b.name, i]));
  const get = (n) => (I[n] != null ? rig[I[n]] : null);
  let scale = 1;
  if (get('pelvis') && get('head'))
    scale = cl(dist(get('pelvis').head, get('head').head) / dist(REF.pelvis[0], REF.head[0]), 0.5, 2);
  const cache = {};
  const of = (n) => {
    if (cache[n]) return cache[n];
    let name = n,
      R = REF[n],
      L = get(n);
    if (!L) {
      name = /^tail/.test(n)
        ? rig.filter((b) => /^tail/.test(b.name)).pop()?.name
        : /^ear/.test(n)
          ? 'head'
          : rig[0].name;
      L = get(name) || rig[0];
      R = REF[name] || REF.pelvis;
    }
    const ra = sub(R[1], R[0]),
      la = sub(L.tail, L.head);
    const rot = rotTo(nrm(ra), nrm(la));
    const s =
      /^head/.test(n) && marks?.nose
        ? cl(dist(L.head, marks.nose) / dist(R[0], REF_NOSE), 0.6 * scale, 1.5 * scale)
        : scale;
    const rot2 = /^head/.test(n) && marks?.nose ? rotTo(nrm(sub(REF_NOSE, R[0])), nrm(sub(marks.nose, L.head))) : rot;
    return (cache[n] = { i: I[name] ?? 0, s, p: (p) => add(L.head, mul(rot2(sub(p, R[0])), s)), d: (d) => rot2(d) });
  };
  return { I, scale, of };
}

export function fit(rig, marks, tufts) {
  const F = fitter(rig, marks);
  const G = tufts.map((q) => groupOf(q.bone || ''));
  const stations = STATIONS.map((s) => {
    const f = F.of(s.bone);
    return { ...s, b: f.i, c: f.p(s.c), r: s.r * f.s };
  });
  const hf = F.of('head');
  return {
    stations,
    G,
    scale: F.scale,
    eye: hf.p(REF_EYE),
    nose: marks?.nose || hf.p(REF_NOSE),
    I: F.I,
    fit: F,
    head: hf.p([0.335, 0.385, 0]),
    face: hf.p([0.36, 0.37, 0]),
    hb: hf.i,
  };
}

export function rigFromTufts(names, tufts) {
  const C = {};
  for (const q of tufts) {
    const c = (C[q.bone] ||= [0, 0, 0, 0]);
    c[0] += q.root[0];
    c[1] += q.root[1];
    c[2] += q.root[2];
    c[3]++;
  }
  return names.map((name) => {
    const R = REF[name] || REF.chest,
      c = C[name];
    let d = [0, 0, 0];
    if (c && REF[name]) {
      const mid = mul(add(R[0], R[1]), 0.5),
        o = sub([c[0] / c[3], c[1] / c[3], c[2] / c[3]], mid);
      d = o.map((v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.05));
    }
    return { name, head: add(R[0], d), tail: add(R[1], d) };
  });
}
