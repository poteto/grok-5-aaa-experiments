//
//

//
//
export const OPEN = {
  top: 47,
  side: 76,
  lean: 0.1,
  corner: 0.05,
  sag: -0.16,
  R: 0.165,
  bind: 0.02,
  lip: 0.006,
  seam: 0.07,
  cross: 0.27,
  pivot: [98, -12],
};

const D2R = Math.PI / 180;
const BN = [Math.cos(OPEN.top * D2R), -Math.sin(OPEN.top * D2R)];
/*                                                                                                                    */
export function openDist(d) {
  const az = Math.abs(Math.atan2(d[0], d[2]));
  const qt = Math.asin(Math.max(-1, Math.min(1, d[1] * BN[0] + d[2] * BN[1] + OPEN.sag * d[0] * d[0]))) * OPEN.R;
  const qs =
    (az - OPEN.side * D2R - OPEN.lean * Math.max(-d[1], 0)) * Math.sqrt(Math.max(1 - d[1] * d[1], 0.05)) * OPEN.R;
  const rc = OPEN.corner,
    a = qt + rc,
    b = qs + rc;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - rc;
}

//
//
export const CROWN = [
  [-0.064, -0.06, 0.03, -0.005, 0.009, 0.0032],
  [0.064, 0.05, -0.02, 0.105, 0.009, 0.003],
  [0.062, 0.085, 0.01, 0.115, 0.007, 0.002],
  [-0.062, 0.17, 0.035, 0.2, 0.009, 0.0026],
  [0.125, -0.03, 0.078, 0.02, 0.008, 0.0028],
  [-0.125, 0.0, -0.08, -0.05, 0.008, 0.0026],
  [0.125, 0.1, 0.08, 0.15, 0.008, 0.0024],
  [-0.125, 0.12, -0.08, 0.16, 0.008, 0.0024],
];
//
export const FLANK = {
  1: [
    [-0.055, -0.015, -0.135, 0.03, 0.009, 0.0032],
    [-0.05, -0.055, -0.12, -0.085, 0.009, 0.003],
    [-0.03, -0.07, -0.06, -0.12, 0.008, 0.0024],
    [-0.07, 0.07, -0.125, 0.095, 0.007, 0.002],
  ],
  '-1': [
    [-0.058, -0.03, -0.135, -0.01, 0.009, 0.003],
    [-0.045, -0.065, -0.1, -0.11, 0.009, 0.0028],
    [-0.045, 0.0, -0.1, 0.06, 0.008, 0.0024],
    [-0.065, -0.045, -0.11, -0.055, 0.006, 0.0018],
  ],
};
//
export const PACK_SIDE = {
  1: [
    [-0.13, 0.165, -0.2, 0.11, 0.011, 0.004],
    [-0.075, 0.17, -0.03, 0.12, 0.01, 0.003],
    [-0.13, 0.235, -0.19, 0.3, 0.01, 0.003],
    [-0.125, 0.045, -0.04, -0.01, 0.012, 0.0045],
    [-0.125, 0.075, -0.06, 0.1, 0.009, 0.003],
    [-0.07, -0.03, -0.13, -0.09, 0.011, 0.004],
    [-0.125, -0.135, -0.06, -0.2, 0.012, 0.0045],
    [-0.12, -0.16, -0.08, -0.2, 0.008, 0.0025],
    [-0.125, -0.285, -0.07, -0.24, 0.011, 0.004],
    [-0.2, 0.0, -0.17, -0.07, 0.009, 0.003],
  ],
  '-1': [
    [-0.135, 0.17, -0.2, 0.13, 0.011, 0.004],
    [-0.08, 0.235, -0.03, 0.29, 0.01, 0.003],
    [-0.08, 0.165, -0.05, 0.1, 0.01, 0.003],
    [-0.125, 0.05, -0.05, 0.01, 0.012, 0.0045],
    [-0.06, -0.02, -0.12, -0.1, 0.012, 0.0045],
    [-0.07, -0.05, -0.1, -0.09, 0.008, 0.0025],
    [-0.125, -0.13, -0.07, -0.21, 0.012, 0.004],
    [-0.125, -0.29, -0.065, -0.25, 0.011, 0.004],
    [-0.2, -0.18, -0.18, -0.25, 0.009, 0.003],
  ],
};
export const PACK_FRONT = [
  [0.25, 0.2, 0.15, 0.27, 0.012, 0.0045],
  [0.25, 0.17, 0.18, 0.2, 0.009, 0.003],
  [-0.25, 0.21, -0.16, 0.25, 0.012, 0.0045],
  [0.19, 0.35, 0.13, 0.29, 0.01, 0.0035],
  [-0.19, 0.34, -0.13, 0.3, 0.01, 0.003],
  [0.08, 0.2, -0.04, 0.24, 0.011, 0.003],
  [-0.26, 0.1, -0.17, 0.15, 0.011, 0.004],
  [0.26, 0.08, 0.19, 0.14, 0.011, 0.0035],
];
export const PACK_BACK = [
  [0.155, 0.12, 0.25, 0.07, 0.012, 0.0045],
  [0.155, 0.08, 0.22, 0.05, 0.009, 0.003],
  [0.155, -0.08, 0.25, -0.03, 0.012, 0.0045],
  [0.155, -0.18, 0.23, -0.2, 0.01, 0.0035],
  [-0.155, 0.14, -0.24, 0.18, 0.011, 0.004],
  [-0.155, 0.0, -0.25, -0.06, 0.012, 0.0045],
  [-0.155, -0.04, -0.22, -0.08, 0.009, 0.003],
  [-0.155, -0.15, -0.24, -0.11, 0.011, 0.004],
  [0.04, -0.25, 0.2, -0.33, 0.012, 0.004],
  [0.02, -0.27, -0.14, -0.34, 0.012, 0.004],
  [-0.24, -0.25, -0.12, -0.29, 0.01, 0.003],
  [0.25, 0.23, 0.18, 0.19, 0.011, 0.0035],
  [-0.25, 0.23, -0.19, 0.2, 0.011, 0.0035],
];
//
export const CHEST = [
  [-0.15, -0.098, -0.108, -0.07, 0.007, 0.002],
  [-0.15, -0.05, -0.115, -0.06, 0.006, 0.0016],
  [0.162, 0.022, 0.14, 0.014, 0.005, 0.0015],
  [0.09, -0.092, 0.115, -0.082, 0.005, 0.0015],
];
//
export const CHEST_SIDE = [
  [0.11, 0.02, 0.085, 0.0, 0.006, 0.002],
  [0.11, -0.09, 0.08, -0.065, 0.007, 0.0024],
  [0.02, -0.09, 0.04, -0.06, 0.006, 0.002],
  [0.015, 0.02, 0.04, 0.0, 0.006, 0.002],
];

/*                                                                                                                         */
export function creaseProfile(t) {
  if (t < -2.6 || t > 1.8) return 0;
  if (t < 0) {
    const a = 1 + t / 2.6;
    return a * a * (1.6 - 0.6 * a);
  }
  if (t < 0.7) {
    const a = t / 0.7;
    return 1 - 1.45 * a * (2 - a) * 0.5 - 1.45 * a * 0.5;
  }
  const a = 1 - (t - 0.7) / 1.1;
  return -0.45 * a * a;
}
export function creasesOf(list) {
  const L = list.map(([x0, y0, x1, y1, w, h]) => {
    const dx = x1 - x0,
      dy = y1 - y0,
      l = Math.hypot(dx, dy);
    return { x0, y0, ux: dx / l, uy: dy / l, l, w, h };
  });
  return (x, y, widen = 1) => {
    let s = 0;
    for (const c of L) {
      const qx = x - c.x0,
        qy = y - c.y0,
        a = (qx * c.ux + qy * c.uy) / c.l;
      if (a <= 0 || a >= 1) continue;
      const env = Math.min(1, a / 0.15) * (1 - a) ** 0.8 * 1.15;
      const t = (qy * c.ux - qx * c.uy) / (c.w * widen * (0.6 + 0.5 * Math.min(1, env)));
      s += c.h * Math.min(1, env) * creaseProfile(t);
    }
    return s;
  };
}

const f = (v) => (+v).toFixed(5);
const call = (list) =>
  list
    .map(
      (c) =>
        `  o += gw_crease(p, vec2f(${f(c[0])}, ${f(c[1])}), vec2f(${f(c[2])}, ${f(c[3])}), ${f(c[4])}, ${f(c[5])}, fw);`,
    )
    .join('\n');
//
const fn = (n, list) =>
  `fn ${n}(p: vec2f, fw: f32) -> vec3f { var o = vec3f(0.0);\n  if (fw > 0.016) { return o; }\n${call(list)}\n  return o; }`;

export function formCode() {
  const r = (v) => f(v * D2R);
  return /* wgsl */ `
const gw_bind = ${f(OPEN.bind)};
fn gw_open(d: vec3f) -> f32 {
  let az = abs(atan2(d.x, d.z));
  let qt = asin(clamp(d.y * ${f(BN[0])} + d.z * ${f(BN[1])} + ${f(OPEN.sag)} * d.x * d.x, -1.0, 1.0)) * ${f(OPEN.R)};
  let qs = (az - ${r(OPEN.side)} - ${f(OPEN.lean)} * max(-d.y, 0.0)) * sqrt(max(1.0 - d.y * d.y, 0.05)) * ${f(OPEN.R)};
  let q = vec2f(qt, qs) + ${f(OPEN.corner)};
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - ${f(OPEN.corner)};
}
//                                                             
fn gw_crease(p: vec2f, a: vec2f, b: vec2f, w0: f32, h: f32, fw: f32) -> vec3f {
  let e = b - a; let l = length(e); let u = e / l; let v = vec2f(-u.y, u.x);
  let q = p - a; let s = dot(q, u) / l; let x = dot(q, v);
  let wm = max(w0 * 1.1, fw * 1.2);
  if (s <= 0.0 || s >= 1.0 || x < -2.6 * wm || x > 1.8 * wm) { return vec3f(0.0); }
  let env = min(1.0, min(1.0, s / 0.15) * pow(1.0 - s, 0.8) * 1.15);
  let w = max(w0 * (0.6 + 0.5 * env), fw * 1.2);
  let t = x / w;
  if (t < -2.6 || t > 1.8) { return vec3f(0.0); }
  var y = 0.0; var g = 0.0;
  if (t < 0.0) { let k = 1.0 + t / 2.6; y = k * k * (1.6 - 0.6 * k); g = (3.2 * k - 1.8 * k * k) / 2.6; }
  else if (t < 0.7) { let k = t / 0.7; y = 1.0 - 1.45 * (k * (2.0 - k) * 0.5 + k * 0.5); g = -1.45 * ((1.0 - k) + 0.5) / 0.7; }
  else { let k = 1.0 - (t - 0.7) / 1.1; y = -0.45 * k * k; g = 0.9 * k / 1.1; }
  let k2 = h * env;
  return vec3f(y * k2, v * (g * k2 / w));
}
${fn('gw_crown', CROWN)}
${fn('gw_flankL', FLANK[1])}
${fn('gw_flankR', FLANK[-1])}
${fn('gw_sideL', PACK_SIDE[1])}
${fn('gw_sideR', PACK_SIDE[-1])}
${fn('gw_pfront', PACK_FRONT)}
${fn('gw_pback', PACK_BACK)}
${fn('gw_chest', CHEST)}
${fn('gw_chestS', CHEST_SIDE)}
`;
}

/*                                                                                       */
export function openGrad(d) {
  const e = 0.003,
    n3 = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
  const g = [0, 1, 2].map((i) => {
    const a = d.slice(),
      b = d.slice();
    a[i] += e;
    b[i] -= e;
    return (openDist(n3(a)) - openDist(n3(b))) / (2 * e);
  });
  const k = g[0] * d[0] + g[1] * d[1] + g[2] * d[2],
    t = [g[0] - k * d[0], g[1] - k * d[1], g[2] - k * d[2]];
  return { g: n3(t), l: Math.hypot(t[0], t[1], t[2]) || OPEN.R };
}
/*                                                           */
export function openAt(d, g, s) {
  let a = Math.atan(s / OPEN.R),
    q = d;
  for (let i = 0; i < 4; i++) {
    const c = Math.cos(a),
      n = Math.sin(a);
    q = [d[0] * c + g[0] * n, d[1] * c + g[1] * n, d[2] * c + g[2] * n];
    a += (s - openDist(q)) / OPEN.R;
  }
  const c = Math.cos(a),
    n = Math.sin(a);
  return [d[0] * c + g[0] * n, d[1] * c + g[1] * n, d[2] * c + g[2] * n];
}
/*                                                                                          */
export function openEdge(n, low = -58) {
  const ax = [0, -0.25, 0.9682],
    uy = [0, 0.9682, 0.25],
    M = 360,
    P = [];
  for (let i = 0; i <= M; i++) {
    //
    const b = (250 - (i / M) * 320) * D2R,
      rad = [Math.cos(b), uy[1] * Math.sin(b), uy[2] * Math.sin(b)];
    const at = (th) => [
      rad[0] * Math.sin(th),
      ax[1] * Math.cos(th) + rad[1] * Math.sin(th),
      ax[2] * Math.cos(th) + rad[2] * Math.sin(th),
    ];
    let lo = 0.1,
      hi = 2.6;
    for (let k = 0; k < 24; k++) {
      const m = (lo + hi) / 2;
      if (openDist(at(m)) < 0) lo = m;
      else hi = m;
    }
    P.push(at((lo + hi) / 2));
  }
  const keep = P.filter((d) => Math.asin(d[1]) / D2R > low);
  const S = [0];
  for (let i = 1; i < keep.length; i++)
    S.push(
      S[i - 1] + Math.hypot(keep[i][0] - keep[i - 1][0], keep[i][1] - keep[i - 1][1], keep[i][2] - keep[i - 1][2]),
    );
  const out = [],
    L = S[S.length - 1];
  let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < keep.length - 1 && S[j] < s) j++;
    const t = (s - S[j - 1]) / (S[j] - S[j - 1] || 1);
    let d = keep[j - 1].map((v, q) => v + (keep[j][q] - v) * t);
    const m = Math.hypot(...d);
    d = d.map((v) => v / m);
    const { g } = openGrad(d);
    out.push({ d, g, s: s * OPEN.R });
  }
  return out;
}
