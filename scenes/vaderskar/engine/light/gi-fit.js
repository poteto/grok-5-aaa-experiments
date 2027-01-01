export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const desat = (c, s) => {
  const l = lum(c);
  return [0, 1, 2].map((k) => Math.max(0, l + (c[k] - l) * s));
};

export const UP = [0, 0.07, 0.15, 0.25, 0.37, 0.5, 0.65, 0.82, 1];
export const DN = [-1, -0.6, -0.3, -0.12, 0];

export function shEval(sh, [x, y, z], sat = 1) {
  const b = [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y),
  ];
  const o = [0, 0, 0];
  for (let i = 0; i < 9; i++) {
    const c = [sh[i * 4], sh[i * 4 + 1], sh[i * 4 + 2]],
      l = lum(c);
    for (let k = 0; k < 3; k++) o[k] += (l + (c[k] - l) * sat) * b[i];
  }
  return o.map((v) => Math.max(v, 0));
}

export function skyProfile(sky, sat = 0.5) {
  const P = [];
  for (let i = 0; i < 8; i++) {
    const a = [0, 0, 0];
    let n = 0;
    for (let s = 0; s < 4; s++)
      for (let j = 0; j < 24; j++) {
        const y = UP[i] + ((UP[i + 1] - UP[i]) * (s + 0.5)) / 4,
          r = Math.sqrt(1 - y * y),
          t = (j / 24) * 6.2832;
        const c = desat(sky.radiance([r * Math.cos(t), Math.max(y, 0.01), r * Math.sin(t)]), sat);
        for (let k = 0; k < 3; k++) a[k] += Number.isFinite(c[k]) ? c[k] : 0;
        n++;
      }
    P.push(a.map((v) => v / n));
  }
  return P;
}

function solve(A, B) {
  const k = A.length,
    M = A.map((r, i) => [...r, ...B[i]]),
    m = B[0].length;
  for (let i = 0; i < k; i++) {
    let p = i;
    for (let j = i + 1; j < k; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    const d = M[i][i] || 1e-12;
    for (let c = i; c < k + m; c++) M[i][c] /= d;
    for (let j = 0; j < k; j++)
      if (j !== i) {
        const f = M[j][i];
        if (f) for (let c = i; c < k + m; c++) M[j][c] -= f * M[i][c];
      }
  }
  return M.map((r) => r.slice(k));
}

export function buildFit(profile, mixw = 0.7) {
  let tot = 0;
  for (let i = 0; i < 8; i++) tot += lum(profile[i]) * (UP[i + 1] - UP[i]);
  const mean = tot || 1;
  const W = profile.map((c) => 1 - mixw + (mixw * lum(c)) / mean);
  const S = [];
  for (const [el, w] of [
    [0.02, 1],
    [0.3, 1],
    [0.6, 1.3],
    [0.9, 1.5],
    [1.2, 1.5],
  ])
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      S.push({ n: [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], w });
    }
  const NA = 64,
    SUB = 4;
  const resp = (n, b, phi) => {
    let s = 0;
    const cx = Math.cos(phi),
      cz = Math.sin(phi),
      h = n[0] * cx + n[2] * cz;
    for (let i = 0; i < SUB; i++) {
      const y = UP[b] + ((UP[b + 1] - UP[b]) * (i + 0.5)) / SUB,
        r = Math.sqrt(1 - y * y);
      s += Math.max(0, h * r + n[1] * y);
    }
    return (s / SUB) * (UP[b + 1] - UP[b]) * W[b];
  };
  const up = [0, 1, 0];
  let I0up = 0;
  const Ru = [];
  for (let b = 0; b < 8; b++) {
    Ru.push(resp(up, b, 0));
    I0up += Ru[b] * 2 * Math.PI;
  }
  const basis = (n) => [n[0], n[2], 1 - n[1] * n[1], n[0] * n[0] - n[2] * n[2], 2 * n[0] * n[2]];
  const A = Array.from({ length: 5 }, () => new Array(5).fill(0));
  for (const s of S) {
    s.b = basis(s.n);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) A[i][j] += s.w * s.b[i] * s.b[j];
  }
  const B = Array.from({ length: 5 }, () => new Array(8).fill(0));
  for (const s of S) {
    let I0 = 0;
    for (let b = 0; b < 8; b++)
      for (let k = 0; k < NA; k++) I0 += resp(s.n, b, (k / NA) * 2 * Math.PI) * ((2 * Math.PI) / NA);
    for (let b = 0; b < 8; b++) {
      const y = resp(s.n, b, 0) / I0 - Ru[b] / I0up;
      for (let i = 0; i < 5; i++) B[i][b] += s.w * s.b[i] * y;
    }
  }
  const X = solve(A, B);
  const K = W.map((_, b) => [Ru[b] / I0up, X[0][b], X[2][b], X[3][b]]);
  let q0 = 0;
  for (const k of K) q0 += k[2];
  for (const k of K) k[2] -= q0 * k[0];
  const open = [0, 0, 0];
  for (let b = 0; b < 8; b++) for (let k = 0; k < 3; k++) open[k] += profile[b][k] * (Ru[b] / W[b]);
  const lo = lum(open) || 1,
    oc = open.map((v) => v / lo);
  const hiC = profile[7],
    lh = lum(hiC) || 1;
  let axis = hiC.map((v, k) => v / lh / Math.max(oc[k], 1e-4) - 1);
  const al = Math.hypot(...axis) || 1;
  axis = axis.map((v) => v / al);
  const C = profile.map((c, b) => {
    const l = lum(c) || 1;
    let t = 0;
    for (let k = 0; k < 3; k++) t += (c[k] / l / Math.max(oc[k], 1e-4) - 1) * axis[k];
    return t;
  });
  let c0 = 0;
  for (let b = 0; b < 8; b++) c0 += C[b] * K[b][0] * 2 * Math.PI;
  return { W, K, C: C.map((c) => c - c0), axis, profile };
}

export const fresnel = (s, cap = 0.75) => 0.02 + (cap - 0.02) * Math.pow(1 - Math.min(1, Math.max(0, s)), 5);

export function seaRadiance(profile, s) {
  const out = [0, 0, 0];
  let wsum = 0;
  for (const o of [-0.06, 0, 0.06, 0.12]) {
    const y = Math.min(0.99, Math.max(0.02, s + o));
    let b = 0;
    while (b < 7 && y > UP[b + 1]) b++;
    const F = fresnel(y);
    for (let k = 0; k < 3; k++) out[k] += F * profile[b][k];
    wsum++;
  }
  return out.map((v) => v / wsum);
}

export function buildBounceFit() {
  const bins = [];
  for (let i = 0; i < 8; i++) bins.push([UP[i], UP[i + 1]]);
  for (let i = 0; i < 4; i++) bins.push([DN[i], DN[i + 1]]);
  const S = [
    { n: [0, 1, 0], w: 6 },
    { n: [0, -1, 0], w: 1 },
  ];
  for (const [el, w] of [
    [-1.0, 0.4],
    [-0.5, 0.6],
    [0, 1.2],
    [0.4, 1.5],
    [0.8, 1.5],
    [1.2, 1.5],
  ])
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      S.push({ n: [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], w });
    }
  const basis = (n) => [1, n[0], n[1], n[2], n[1] * n[1]];
  const A = Array.from({ length: 5 }, () => new Array(5).fill(0)),
    B = Array.from({ length: 5 }, () => new Array(12).fill(0));
  for (const s of S) {
    const b = basis(s.n);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) A[i][j] += s.w * b[i] * b[j];
    bins.forEach(([y0, y1], k) => {
      let r = 0;
      const SUB = 8;
      for (let i = 0; i < SUB; i++) {
        const y = y0 + ((y1 - y0) * (i + 0.5)) / SUB;
        r += Math.max(0, s.n[0] * Math.sqrt(1 - y * y) + s.n[1] * y);
      }
      r = ((r / SUB) * (y1 - y0)) / Math.PI;
      for (let i = 0; i < 5; i++) B[i][k] += s.w * b[i] * r;
    });
  }
  const X = solve(A, B);
  return bins.map((_, k) => [X[0][k], X[1][k], X[2][k], X[4][k]]);
}
