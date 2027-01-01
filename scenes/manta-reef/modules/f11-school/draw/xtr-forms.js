const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const m3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const k3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const band = (x, c, w, f) => 1 - ss(w - f, w + f, Math.abs(x - c));
function h2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vn(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return mix(mix(h2(i, j), h2(i + 1, j), a), mix(h2(i, j + 1), h2(i + 1, j + 1), a), b);
}

function curve(P) {
  return (x) => {
    const n = P.length;
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (x > P[i + 1][0]) i++;
    const t = (x - P[i][0]) / (P[i + 1][0] - P[i][0]);
    const y0 = P[Math.max(i - 1, 0)][1],
      y1 = P[i][1],
      y2 = P[i + 1][1],
      y3 = P[Math.min(i + 2, n - 1)][1];
    const m1 = i ? (y2 - y0) / (P[i + 1][0] - P[i - 1][0]) : (y2 - y1) / (P[i + 1][0] - P[i][0]);
    const m2 = i + 2 < n ? (y3 - y1) / (P[i + 2][0] - P[i][0]) : (y2 - y1) / (P[i + 1][0] - P[i][0]);
    const d = P[i + 1][0] - P[i][0],
      t2 = t * t,
      t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * d * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * d * m2;
  };
}

const PLANS = {
  fusilier: {
    bl: 0.8,
    D: 0.235,
    W: 0.125,
    at: 0.4,
    ped: 0.062,
    arch: 0.53,
    nose: 0.55,
    span: 0.3,
    fork: 0.62,
    eye: [0.105, 0.18, 0.022],
    gill: 0.27,
    dors: [
      [
        0.32,
        0.86,
        [
          [0, 0.005],
          [0.15, 0.05],
          [0.45, 0.035],
          [0.9, 0.03],
          [1, 0.01],
        ],
      ],
    ],
    anal: [
      [
        0.64,
        0.86,
        [
          [0, 0.005],
          [0.25, 0.035],
          [1, 0.012],
        ],
      ],
    ],
    pect: [0.31, -0.1, 0.17, 0.07],
    scales: 55,
  },
  trevally: {
    bl: 0.79,
    D: 0.265,
    W: 0.11,
    at: 0.38,
    ped: 0.034,
    arch: 0.57,
    nose: 0.62,
    span: 0.34,
    fork: 0.72,
    eye: [0.12, 0.15, 0.024],
    gill: 0.27,
    dors: [
      [
        0.32,
        0.45,
        [
          [0, 0.01],
          [0.3, 0.05],
          [1, 0.01],
        ],
      ],
      [
        0.48,
        0.9,
        [
          [0, 0.03],
          [0.08, 0.12],
          [0.25, 0.05],
          [1, 0.02],
        ],
      ],
    ],
    anal: [
      [
        0.52,
        0.9,
        [
          [0, 0.03],
          [0.1, 0.1],
          [0.28, 0.045],
          [1, 0.02],
        ],
      ],
    ],
    pect: [0.3, -0.05, 0.26, 0.06],
    scales: 80,
  },
  barracuda: {
    bl: 0.85,
    D: 0.125,
    W: 0.095,
    at: 0.55,
    ped: 0.055,
    arch: 0.5,
    nose: 0.25,
    span: 0.22,
    fork: 0.5,
    eye: [0.16, 0.3, 0.016],
    gill: 0.3,
    dors: [
      [
        0.45,
        0.55,
        [
          [0, 0.01],
          [0.2, 0.05],
          [1, 0.01],
        ],
      ],
      [
        0.7,
        0.82,
        [
          [0, 0.02],
          [0.15, 0.065],
          [1, 0.02],
        ],
      ],
    ],
    anal: [
      [
        0.72,
        0.83,
        [
          [0, 0.02],
          [0.15, 0.055],
          [1, 0.02],
        ],
      ],
    ],
    pect: [0.33, -0.1, 0.1, 0.04],
    scales: 90,
  },
  snapper: {
    bl: 0.81,
    D: 0.3,
    W: 0.135,
    at: 0.4,
    ped: 0.095,
    arch: 0.62,
    nose: 0.45,
    span: 0.3,
    fork: 0.28,
    eye: [0.15, 0.3, 0.032],
    gill: 0.32,
    dors: [
      [
        0.32,
        0.88,
        [
          [0, 0.01],
          [0.12, 0.065],
          [0.5, 0.045],
          [0.85, 0.06],
          [1, 0.03],
        ],
      ],
    ],
    anal: [
      [
        0.64,
        0.87,
        [
          [0, 0.01],
          [0.2, 0.06],
          [0.8, 0.055],
          [1, 0.03],
        ],
      ],
    ],
    pect: [0.35, -0.15, 0.2, 0.08],
    scales: 40,
  },
  surgeon: {
    bl: 0.8,
    D: 0.4,
    W: 0.12,
    at: 0.45,
    ped: 0.085,
    arch: 0.52,
    nose: 0.6,
    span: 0.36,
    fork: 0.45,
    eye: [0.17, 0.45, 0.03],
    gill: 0.28,
    dors: [
      [
        0.25,
        0.92,
        [
          [0, 0.02],
          [0.15, 0.08],
          [0.6, 0.09],
          [0.9, 0.1],
          [1, 0.06],
        ],
      ],
    ],
    anal: [
      [
        0.45,
        0.92,
        [
          [0, 0.02],
          [0.15, 0.08],
          [0.85, 0.09],
          [1, 0.06],
        ],
      ],
    ],
    pect: [0.32, -0.1, 0.2, 0.09],
    scales: 70,
  },
  chromis: {
    bl: 0.76,
    D: 0.36,
    W: 0.135,
    at: 0.42,
    ped: 0.1,
    arch: 0.53,
    nose: 0.6,
    span: 0.36,
    fork: 0.55,
    eye: [0.13, 0.25, 0.042],
    gill: 0.29,
    dors: [
      [
        0.28,
        0.88,
        [
          [0, 0.02],
          [0.1, 0.08],
          [0.6, 0.1],
          [0.88, 0.13],
          [1, 0.08],
        ],
      ],
    ],
    anal: [
      [
        0.6,
        0.88,
        [
          [0, 0.02],
          [0.2, 0.1],
          [0.85, 0.12],
          [1, 0.08],
        ],
      ],
    ],
    pect: [0.33, -0.1, 0.2, 0.1],
    scales: 26,
  },
  anthias: {
    bl: 0.74,
    D: 0.27,
    W: 0.12,
    at: 0.4,
    ped: 0.1,
    arch: 0.54,
    nose: 0.55,
    span: 0.36,
    fork: 0.6,
    eye: [0.12, 0.25, 0.038],
    gill: 0.29,
    dors: [
      [
        0.28,
        0.88,
        [
          [0, 0.02],
          [0.1, 0.1],
          [0.5, 0.08],
          [0.88, 0.11],
          [1, 0.08],
        ],
      ],
    ],
    anal: [
      [
        0.6,
        0.88,
        [
          [0, 0.02],
          [0.2, 0.09],
          [0.85, 0.11],
          [1, 0.08],
        ],
      ],
    ],
    pect: [0.33, -0.1, 0.2, 0.09],
    scales: 32,
  },
  damsel: {
    bl: 0.79,
    D: 0.43,
    W: 0.15,
    at: 0.43,
    ped: 0.13,
    arch: 0.52,
    nose: 0.7,
    span: 0.32,
    fork: 0.25,
    eye: [0.14, 0.28, 0.045],
    gill: 0.3,
    dors: [
      [
        0.25,
        0.9,
        [
          [0, 0.02],
          [0.1, 0.08],
          [0.6, 0.1],
          [0.88, 0.12],
          [1, 0.08],
        ],
      ],
    ],
    anal: [
      [
        0.58,
        0.9,
        [
          [0, 0.02],
          [0.2, 0.1],
          [0.85, 0.11],
          [1, 0.08],
        ],
      ],
    ],
    pect: [0.33, -0.1, 0.2, 0.11],
    scales: 26,
  },
  disc: {
    bl: 0.82,
    D: 0.5,
    W: 0.13,
    at: 0.5,
    ped: 0.1,
    arch: 0.52,
    nose: 0.15,
    span: 0.28,
    fork: 0.05,
    eye: [0.2, 0.25, 0.035],
    gill: 0.33,
    yr: 0.5,
    dors: [
      [
        0.28,
        0.93,
        [
          [0, 0.02],
          [0.2, 0.1],
          [0.6, 0.12],
          [0.9, 0.14],
          [1, 0.1],
        ],
      ],
    ],
    anal: [
      [
        0.55,
        0.93,
        [
          [0, 0.02],
          [0.2, 0.11],
          [0.85, 0.13],
          [1, 0.1],
        ],
      ],
    ],
    pect: [0.36, -0.1, 0.18, 0.1],
    scales: 40,
  },
  banner: {
    bl: 0.62,
    D: 0.42,
    W: 0.1,
    at: 0.5,
    ped: 0.08,
    arch: 0.52,
    nose: 0.15,
    span: 0.22,
    fork: 0.05,
    tail: 0.14,
    streamer: [0.36, 0.62],
    eye: [0.2, 0.25, 0.03],
    gill: 0.33,
    yr: 0.5,
    dors: [
      [
        0.4,
        0.93,
        [
          [0, 0.12],
          [0.3, 0.09],
          [0.85, 0.1],
          [1, 0.07],
        ],
      ],
    ],
    anal: [
      [
        0.55,
        0.93,
        [
          [0, 0.02],
          [0.2, 0.1],
          [0.85, 0.11],
          [1, 0.08],
        ],
      ],
    ],
    pect: [0.36, -0.1, 0.14, 0.08],
    scales: 40,
  },
  jack: {
    bl: 0.77,
    D: 0.3,
    W: 0.12,
    at: 0.36,
    ped: 0.034,
    arch: 0.58,
    nose: 0.85,
    span: 0.4,
    fork: 0.8,
    eye: [0.12, 0.15, 0.032],
    gill: 0.28,
    dors: [
      [
        0.32,
        0.45,
        [
          [0, 0.01],
          [0.3, 0.07],
          [1, 0.01],
        ],
      ],
      [
        0.48,
        0.9,
        [
          [0, 0.03],
          [0.1, 0.15],
          [0.3, 0.06],
          [1, 0.02],
        ],
      ],
    ],
    anal: [
      [
        0.52,
        0.9,
        [
          [0, 0.03],
          [0.12, 0.13],
          [0.32, 0.055],
          [1, 0.02],
        ],
      ],
    ],
    pect: [0.3, -0.05, 0.28, 0.07],
    scales: 80,
  },
  emperor: {
    bl: 0.79,
    D: 0.32,
    W: 0.14,
    at: 0.42,
    ped: 0.08,
    arch: 0.62,
    nose: 0.3,
    span: 0.34,
    fork: 0.45,
    eye: [0.17, 0.32, 0.034],
    gill: 0.33,
    dors: [
      [
        0.34,
        0.88,
        [
          [0, 0.01],
          [0.12, 0.09],
          [0.5, 0.065],
          [0.85, 0.085],
          [1, 0.03],
        ],
      ],
    ],
    anal: [
      [
        0.62,
        0.88,
        [
          [0, 0.01],
          [0.2, 0.085],
          [0.8, 0.075],
          [1, 0.03],
        ],
      ],
    ],
    pect: [0.36, -0.15, 0.22, 0.09],
    scales: 40,
  },
  chub: {
    bl: 0.79,
    D: 0.36,
    W: 0.13,
    at: 0.45,
    ped: 0.08,
    arch: 0.54,
    nose: 0.7,
    span: 0.36,
    fork: 0.55,
    eye: [0.13, 0.2, 0.03],
    gill: 0.28,
    dors: [
      [
        0.3,
        0.9,
        [
          [0, 0.01],
          [0.15, 0.07],
          [0.5, 0.06],
          [0.85, 0.08],
          [1, 0.03],
        ],
      ],
    ],
    anal: [
      [
        0.55,
        0.9,
        [
          [0, 0.01],
          [0.2, 0.075],
          [0.85, 0.075],
          [1, 0.03],
        ],
      ],
    ],
    pect: [0.32, -0.1, 0.17, 0.08],
    scales: 50,
  },
  caesio: {
    bl: 0.78,
    D: 0.26,
    W: 0.13,
    at: 0.4,
    ped: 0.06,
    arch: 0.53,
    nose: 0.5,
    span: 0.33,
    fork: 0.72,
    eye: [0.11, 0.18, 0.028],
    gill: 0.27,
    dors: [
      [
        0.32,
        0.86,
        [
          [0, 0.005],
          [0.15, 0.07],
          [0.45, 0.05],
          [0.9, 0.04],
          [1, 0.01],
        ],
      ],
    ],
    anal: [
      [
        0.62,
        0.86,
        [
          [0, 0.005],
          [0.25, 0.05],
          [1, 0.015],
        ],
      ],
    ],
    pect: [0.31, -0.1, 0.18, 0.07],
    scales: 55,
  },
  trigger: {
    bl: 0.76,
    D: 0.36,
    W: 0.12,
    at: 0.45,
    ped: 0.06,
    arch: 0.5,
    nose: 0.1,
    span: 0.4,
    fork: 0.7,
    eye: [0.24, 0.55, 0.026],
    gill: 0.33,
    yr: 0.45,
    dors: [
      [
        0.36,
        0.46,
        [
          [0, 0.01],
          [0.2, 0.07],
          [1, 0.01],
        ],
      ],
      [
        0.52,
        0.9,
        [
          [0, 0.04],
          [0.15, 0.17],
          [0.5, 0.08],
          [1, 0.03],
        ],
      ],
    ],
    anal: [
      [
        0.55,
        0.9,
        [
          [0, 0.04],
          [0.15, 0.15],
          [0.5, 0.07],
          [1, 0.03],
        ],
      ],
    ],
    pect: [0.36, 0.0, 0.12, 0.07],
    scales: 50,
  },
};

function profile(P) {
  const hd = P.D / 2,
    pd = P.ped / 2,
    a = P.at;
  const n1 = mix(0.3, 0.62, P.nose),
    n2 = mix(0.62, 0.86, P.nose);
  const prof = curve([
    [0, 0.04],
    [a * 0.12, n1],
    [a * 0.4, n2],
    [a, 1],
    [mix(a, 1, 0.45), mix(1, P.ped / P.D, 0.38)],
    [mix(a, 1, 0.8), mix(1, P.ped / P.D, 0.88)],
    [1, P.ped / P.D],
  ]);
  const wid = curve([
    [0, 0.05],
    [0.06, 0.5],
    [0.25, 0.95],
    [0.38, 1],
    [0.65, 0.72],
    [0.88, 0.36],
    [1, 0.26],
  ]);
  const top = (u) => prof(u) * hd * 2 * P.arch,
    bot = (u) => -prof(u) * hd * 2 * (1 - P.arch);
  return { top, bot, wid: (u) => (wid(u) * P.W) / 2, pd };
}

const S = (c, s) => [c[0], c[1], c[2], s];
export const FORMS = [
  {
    name: 'fusilier',
    plan: 'fusilier',
    skin(u, h) {
      const back = ss(0.2, 0.65, h),
        belly = ss(0.0, -0.6, h);
      let c = m3(m3([0.3, 0.38, 0.46], [0.55, 0.55, 0.57], belly), [0.05, 0.11, 0.22], back),
        sv = mix(0.8, 0.2, back);
      const sc = 0.36 - 0.22 * ss(0.5, 1, u),
        on = ss(0.08, 0.2, u);
      const st = band(h, sc, 0.11, 0.05) * on,
        gold = band(h, sc + 0.17, 0.06, 0.04) * on;
      c = m3(c, [0.03, 0.04, 0.07], st * 0.9);
      sv = mix(sv, 0.1, st);
      c = m3(c, [0.55, 0.42, 0.16], gold * 0.7);
      sv = mix(sv, 0.5, gold);
      const ax = ss(0.14, 0.06, Math.hypot((u - 0.33) * 6, h + 0.05));
      c = m3(c, [0.03, 0.03, 0.04], ax * 0.7);
      sv *= 1 - ax * 0.7;
      return S(c, sv);
    },
    fin(k, a, v) {
      if (k === 0) {
        const st = band(Math.abs(a), 0.72, 0.22, 0.08);
        return S(m3([0.22, 0.27, 0.32], [0.03, 0.035, 0.05], st), mix(0.7, 0.97, st));
      }
      return k === 1 ? S([0.08, 0.14, 0.24], 0.6) : S([0.35, 0.38, 0.42], 0.4);
    },
  },
  {
    name: 'yellowback',
    plan: 'fusilier',
    skin(u, h) {
      const back = ss(0.1, 0.6, h),
        belly = ss(-0.1, -0.7, h);
      let c = m3(m3([0.16, 0.26, 0.42], [0.42, 0.44, 0.5], belly), [0.05, 0.12, 0.32], back),
        sv = mix(0.75, 0.45, back);
      const e = mix(0.7, -0.7, ss(0.25, 0.95, u)),
        y = ss(e - 0.1, e + 0.1, h) * ss(0.2, 0.35, u);
      c = m3(c, [0.52, 0.44, 0.24], y);
      sv = mix(sv, 0.4, y);
      return S(c, sv);
    },
    fin(k, a) {
      return k === 0
        ? S([0.5, 0.43, 0.24], 0.92)
        : k === 1
          ? S(m3([0.08, 0.14, 0.3], [0.42, 0.37, 0.22], ss(0.3, 0.6, a)), 0.7)
          : S([0.3, 0.34, 0.42], 0.4);
    },
  },
  {
    name: 'scissor',
    plan: 'fusilier',
    skin(u, h) {
      const back = ss(0.2, 0.65, h),
        belly = ss(0.0, -0.6, h);
      let c = m3(m3([0.22, 0.36, 0.46], [0.52, 0.48, 0.5], belly), [0.06, 0.11, 0.15], back),
        sv = mix(0.8, 0.2, back);
      const st = band(h, 0.45 - 0.3 * ss(0.6, 1, u), 0.06, 0.05) * ss(0.1, 0.25, u);
      c = m3(c, [0.04, 0.05, 0.07], st * 0.8);
      sv = mix(sv, 0.2, st);
      return S(c, sv);
    },
    fin(k, a, v) {
      if (k === 0) {
        const t = ss(0.55, 0.8, v) * ss(0.5, 0.8, Math.abs(a));
        return S(m3([0.25, 0.28, 0.32], [0.03, 0.03, 0.04], t), mix(0.6, 0.95, t));
      }
      return S([0.2, 0.25, 0.3], 0.45);
    },
  },
  {
    name: 'trevally',
    plan: 'trevally',
    skin(u, h) {
      const back = ss(0.3, 0.8, h),
        belly = ss(-0.1, -0.7, h);
      let c = m3(m3([0.4, 0.45, 0.48], [0.55, 0.57, 0.58], belly), [0.12, 0.17, 0.21], back),
        sv = mix(0.9, 0.45, back);
      const ll = band(h, mix(0.4, 0.0, ss(0.35, 0.6, u)), 0.03, 0.03) * ss(0.3, 0.4, u);
      c = m3(c, [0.12, 0.13, 0.14], ll * 0.6);
      const sp = ss(0.12, 0.05, Math.hypot((u - 0.28) * 5, h - 0.35));
      c = m3(c, [0.04, 0.04, 0.05], sp);
      sv *= 1 - sp;
      return S(c, sv);
    },
    fin(k, a, v) {
      return k === 0
        ? S(m3([0.22, 0.23, 0.24], [0.09, 0.1, 0.11], ss(0.2, 0.9, v)), 0.9)
        : S([0.16, 0.17, 0.18], k === 3 ? 0.4 : 0.7);
    },
  },
  {
    name: 'barracuda',
    plan: 'barracuda',
    skin(u, h) {
      const back = ss(0.2, 0.7, h),
        belly = ss(0, -0.6, h);
      let c = m3(m3([0.4, 0.43, 0.45], [0.55, 0.55, 0.55], belly), [0.1, 0.13, 0.15], back),
        sv = mix(0.9, 0.45, back);
      const bar = ss(0.55, 0.8, Math.sin((u * 16 - h * 0.5) * 6.283) * 0.5 + 0.5) * ss(-0.1, 0.3, h) * ss(0.3, 0.4, u);
      c = m3(c, [0.06, 0.07, 0.08], bar * 0.7);
      sv = mix(sv, 0.3, bar * 0.7);
      return S(c, sv);
    },
    fin(k) {
      return S(k === 0 ? [0.12, 0.12, 0.1] : [0.15, 0.16, 0.17], k === 0 ? 0.9 : 0.6);
    },
  },
  {
    name: 'snapper',
    plan: 'snapper',
    skin(u, h) {
      let c = m3([0.58, 0.54, 0.44], [0.66, 0.48, 0.08], ss(-0.65, -0.35, h)),
        sv = 0.25;
      for (let i = 0; i < 4; i++) {
        const st = band(h, 0.62 - i * 0.27 - 0.1 * u, 0.045, 0.03) * ss(0.12, 0.25, u);
        c = m3(c, [0.12, 0.25, 0.45], st * 0.6);
      }
      c = k3(c, mix(1, 0.8, ss(0.5, 1, h)));
      return S(c, sv);
    },
    fin(k) {
      return S([0.55, 0.42, 0.12], k === 3 ? 0.5 : 0.8);
    },
  },
  {
    name: 'surgeon',
    plan: 'surgeon',
    skin(u, h) {
      let c = m3([0.16, 0.14, 0.12], [0.08, 0.075, 0.07], ss(-0.6, 0.7, h));
      c = k3(c, 0.9 + 0.2 * vn(u * 12, h * 20));
      const tb = band(u, 0.93, 0.03, 0.02);
      c = m3(c, [0.45, 0.45, 0.42], tb * 0.8);
      return S(c, 0.12);
    },
    fin(k, a, v) {
      return S(m3([0.08, 0.075, 0.07], [0.1, 0.14, 0.24], ss(0.75, 1, v)), k === 3 ? 0.6 : 0.92);
    },
  },
  {
    name: 'olive',
    plan: 'surgeon',
    skin(u, h) {
      let c = m3([0.42, 0.38, 0.2], [0.26, 0.25, 0.12], ss(-0.6, 0.8, h));
      c = k3(c, 0.92 + 0.16 * vn(u * 10, h * 8));
      return S(c, 0.2);
    },
    fin(k, a, v) {
      return S(m3([0.3, 0.27, 0.12], [0.55, 0.42, 0.1], ss(0.5, 1, v)), k === 3 ? 0.6 : 0.85);
    },
  },
  {
    name: 'chromis',
    plan: 'chromis',
    skin(u, h) {
      let c = m3([0.3, 0.4, 0.38], [0.08, 0.24, 0.26], ss(-0.7, 0.6, h));
      c = k3(c, 0.85 + 0.25 * vn(u * 14, h * 6));
      return S(c, mix(0.2, 0.4, ss(-0.5, 0.5, h)));
    },
    fin(k, a, v) {
      return S(m3([0.14, 0.28, 0.3], [0.1, 0.16, 0.2], k === 0 ? ss(0.6, 1, Math.abs(a)) : v), k === 3 ? 0.35 : 0.7);
    },
  },
  {
    name: 'anthias',
    plan: 'anthias',
    skin(u, h) {
      let c = m3([0.6, 0.38, 0.26], [0.46, 0.2, 0.1], ss(-0.7, 0.7, h));
      const st = band(h, 0.2 - (u - 0.12) * 2.2, 0.06, 0.04) * ss(0.1, 0.15, u) * ss(0.4, 0.3, u);
      c = m3(c, [0.4, 0.25, 0.5], st * 0.7);
      return S(c, 0.2);
    },
    fin(k) {
      return S([0.6, 0.32, 0.16], k === 3 ? 0.4 : 0.7);
    },
  },
  {
    name: 'damsel',
    plan: 'damsel',
    skin(u, h) {
      let c = [0.5, 0.5, 0.48];
      const b = Math.max(
        band(u - h * 0.03, 0.15, 0.06, 0.03),
        band(u - h * 0.05, 0.4, 0.07, 0.03),
        band(u + h * 0.05, 0.78, 0.07, 0.03),
      );
      c = m3(c, [0.04, 0.04, 0.045], b);
      return S(c, 0.15 * (1 - b));
    },
    fin(k) {
      return S([0.05, 0.05, 0.06], k === 3 ? 0.4 : 0.85);
    },
  },
  {
    name: 'sergeant',
    plan: 'damsel',
    skin(u, h) {
      let c = m3([0.48, 0.5, 0.5], [0.55, 0.48, 0.18], ss(0.0, 0.6, h));
      const b = ss(0.6, 0.9, Math.sin(u * 5.5 * 6.283 + 1.0) * 0.5 + 0.5) * ss(0.22, 0.3, u) * ss(-0.8, -0.3, h);
      c = m3(c, [0.05, 0.05, 0.06], b * 0.9);
      return S(c, 0.3 * (1 - b));
    },
    fin(k) {
      return S([0.25, 0.26, 0.26], k === 3 ? 0.4 : 0.7);
    },
  },
  {
    name: 'pyramid',
    plan: 'disc',
    skin(u, h) {
      const w = 0.34 * (1 - (h + 1) / 1.9);
      const tri = (1 - ss(w - 0.03, w + 0.03, Math.abs(u - 0.55))) * ss(0.95, 0.8, h);
      return S(m3([0.07, 0.065, 0.065], [0.5, 0.51, 0.5], tri), 0.1);
    },
    fin(k, a) {
      return k === 0
        ? S([0.4, 0.4, 0.4], 0.6)
        : k === 2
          ? S(m3([0.55, 0.55, 0.53], [0.06, 0.05, 0.05], ss(0.5, 0.7, a)), 0.9)
          : S([0.06, 0.05, 0.05], k === 3 ? 0.5 : 0.92);
    },
  },
  {
    name: 'banner',
    plan: 'banner',
    skin(u, h) {
      const q = u + 0.06 * h;
      let c = m3([0.4, 0.41, 0.41], [0.48, 0.39, 0.16], ss(0.72, 0.85, q) * ss(-0.6, 0.2, h));
      const b = Math.max(band(q, 0.36, 0.08, 0.025), band(q, 0.66, 0.08, 0.025), band(q, 0.2, 0.025, 0.02) * 0.8);
      return S(m3(c, [0.11, 0.11, 0.115], b), 0.1 * (1 - b));
    },
    fin(k, a) {
      if (k === 0) return S([0.55, 0.42, 0.12], 0.9);
      if (k === 1) return S(m3([0.44, 0.45, 0.45], [0.5, 0.4, 0.14], ss(0.4, 0.6, a)), 0.92);
      if (k === 2) return S([0.08, 0.08, 0.085], 0.92);
      return S([0.4, 0.4, 0.4], 0.5);
    },
  },
  {
    name: 'trigger',
    plan: 'trigger',
    skin(u, h) {
      let c = m3([0.1, 0.13, 0.26], [0.05, 0.06, 0.16], ss(-0.7, 0.8, h));
      const ln =
        Math.max(band(h, 0.5 - (0.24 - u) * 2.5, 0.04, 0.03), band(h, 0.3 - (0.24 - u) * 2.0, 0.04, 0.03)) *
        ss(0.26, 0.2, u);
      c = m3(c, [0.25, 0.4, 0.65], ln * 0.8);
      return S(c, 0.3);
    },
    fin(k, a, v) {
      return S(m3([0.06, 0.08, 0.2], [0.25, 0.4, 0.65], ss(0.7, 1, v) * 0.8), k === 3 ? 0.5 : 0.92);
    },
  },
  {
    name: 'jack',
    plan: 'jack',
    skin(u, h) {
      const back = ss(0.2, 0.7, h),
        belly = ss(-0.2, -0.8, h);
      let c = m3(m3([0.4, 0.41, 0.4], [0.52, 0.52, 0.5], belly), [0.08, 0.1, 0.11], back),
        sv = mix(0.85, 0.25, back);
      const ll = band(h, mix(0.4, 0.0, ss(0.35, 0.6, u)), 0.04, 0.03) * ss(0.3, 0.4, u);
      c = m3(c, [0.08, 0.09, 0.09], ll * 0.7);
      sv *= 1 - ll * 0.5;
      const sp = ss(0.14, 0.06, Math.hypot((u - 0.29) * 5, h - 0.4));
      c = m3(c, [0.03, 0.03, 0.04], sp);
      sv *= 1 - sp;
      return S(c, sv);
    },
    fin(k, a, v) {
      return k === 0
        ? S(m3([0.18, 0.19, 0.19], [0.07, 0.08, 0.08], ss(0.2, 0.9, v)), 1.0)
        : S([0.11, 0.12, 0.12], k === 3 ? 0.55 : 0.95);
    },
  },
  {
    name: 'bohar',
    plan: 'emperor',
    skin(u, h) {
      let c = m3([0.44, 0.43, 0.4], [0.13, 0.14, 0.14], ss(-0.5, 0.6, h));
      c = k3(c, 0.92 + 0.16 * Math.sin(h * 30 + u * 6));
      const sp = Math.max(
        ss(0.16, 0.08, Math.hypot((u - 0.5) * 3, h - 0.62)),
        ss(0.14, 0.07, Math.hypot((u - 0.78) * 3, h - 0.6)),
      );
      c = m3(c, [0.55, 0.55, 0.53], sp * 0.8);
      return S(c, mix(0.5, 0.3, ss(0, 0.8, h)));
    },
    fin(k) {
      return S([0.12, 0.12, 0.12], k === 3 ? 0.55 : 0.97);
    },
  },
  {
    name: 'emperor',
    plan: 'emperor',
    skin(u, h) {
      let c = m3([0.46, 0.45, 0.38], [0.17, 0.18, 0.13], ss(-0.6, 0.7, h));
      c = k3(c, 0.9 + 0.2 * vn(u * 14, h * 8));
      c = m3(c, [0.1, 0.1, 0.08], band(u, 0.17, 0.03, 0.03) * ss(-0.2, 0.3, h) * 0.6);
      return S(c, 0.5);
    },
    fin(k, a, v) {
      return S(m3([0.2, 0.2, 0.15], [0.12, 0.12, 0.09], v), k === 3 ? 0.55 : 0.95);
    },
  },
  {
    name: 'tang',
    plan: 'surgeon',
    skin(u, h) {
      let c = m3([0.36, 0.37, 0.36], [0.16, 0.17, 0.17], ss(-0.7, 0.8, h));
      c = k3(c, 0.92 + 0.16 * vn(u * 10, h * 14));
      c = m3(c, [0.08, 0.08, 0.08], band(u, 0.18, 0.04, 0.03) * 0.8);
      c = m3(c, [0.55, 0.55, 0.53], band(u, 0.93, 0.035, 0.02) * 0.9);
      return S(c, 0.3);
    },
    fin(k, a, v) {
      return S(m3([0.14, 0.15, 0.15], [0.3, 0.32, 0.32], ss(0.8, 1, v)), k === 3 ? 0.6 : 0.95);
    },
  },
  {
    name: 'chub',
    plan: 'chub',
    skin(u, h) {
      let c = m3([0.42, 0.42, 0.4], [0.15, 0.16, 0.16], ss(-0.6, 0.8, h));
      c = k3(c, 0.86 + 0.24 * (0.5 + 0.5 * Math.sin(h * 36)));
      return S(c, mix(0.65, 0.4, ss(0.1, 0.8, h)));
    },
    fin(k) {
      return S([0.13, 0.14, 0.14], k === 3 ? 0.55 : 0.95);
    },
  },
  {
    name: 'caesio',
    plan: 'caesio',
    skin(u, h) {
      const back = ss(0.2, 0.65, h),
        belly = ss(0.0, -0.6, h);
      let c = m3(m3([0.36, 0.39, 0.4], [0.52, 0.52, 0.5], belly), [0.09, 0.12, 0.15], back),
        sv = mix(0.8, 0.25, back);
      const st = band(h, 0.36 - 0.22 * ss(0.5, 1, u), 0.1, 0.05) * ss(0.08, 0.2, u);
      c = m3(c, [0.04, 0.05, 0.06], st * 0.85);
      sv = mix(sv, 0.15, st);
      return S(c, sv);
    },
    fin(k, a, v) {
      if (k === 0) {
        const st = band(Math.abs(a), 0.72, 0.24, 0.08);
        return S(m3([0.24, 0.26, 0.27], [0.04, 0.04, 0.05], st), mix(0.85, 1, st));
      }
      return S([0.12, 0.14, 0.16], k === 3 ? 0.5 : 0.85);
    },
  },
  {
    name: 'greenling',
    plan: 'chromis',
    skin(u, h) {
      let c = m3([0.46, 0.48, 0.44], [0.2, 0.27, 0.25], ss(-0.7, 0.6, h));
      c = k3(c, 0.9 + 0.2 * vn(u * 14, h * 6));
      return S(c, 0.5);
    },
    fin(k, a, v) {
      return S(m3([0.26, 0.3, 0.28], [0.12, 0.14, 0.14], k === 0 ? ss(0.6, 1, Math.abs(a)) : v), k === 3 ? 0.4 : 0.85);
    },
  },
  {
    name: 'oliveback',
    plan: 'anthias',
    skin(u, h) {
      const c = m3([0.52, 0.47, 0.38], [0.32, 0.29, 0.2], ss(-0.7, 0.7, h));
      return S(c, 0.4);
    },
    fin(k) {
      return S([0.36, 0.33, 0.25], k === 3 ? 0.4 : 0.85);
    },
  },
  {
    name: 'major',
    plan: 'damsel',
    skin(u, h) {
      let c = m3([0.5, 0.5, 0.48], [0.46, 0.44, 0.32], ss(0.0, 0.6, h));
      const b = ss(0.6, 0.9, Math.sin(u * 5.5 * 6.283 + 1.0) * 0.5 + 0.5) * ss(0.22, 0.3, u) * ss(-0.8, -0.3, h);
      c = m3(c, [0.07, 0.07, 0.07], b * 0.9);
      return S(c, 0.35 * (1 - b));
    },
    fin(k) {
      return S([0.25, 0.25, 0.25], k === 3 ? 0.4 : 0.85);
    },
  },
];
export const FORM = Object.fromEntries(FORMS.map((f, i) => [f.name, i]));

export const STRIDE = 14;
export const LODS = [
  { nu: 22, nv: 14, nf: 10, nm: 8, pect: true },
  { nu: 12, nv: 8, nf: 8, nm: 5, pect: true },
  { nu: 7, nv: 6, nf: 4, nm: 2, pect: false },
];

function tailLen(P, a) {
  const x = Math.abs(a),
    f = P.fork;
  return mix(1 - f * 0.75, 1, Math.pow(x, mix(1.6, 1.1, f))) * (1 - 0.04 * ss(0.92, 1, x));
}

export function buildMesh(planName, lod) {
  const P = PLANS[planName],
    G = profile(P),
    Q = LODS[lod],
    V = [],
    I = [];
  let n = 0;
  const vert = (x, y, s, nx, ny, nz, h, flex, part, a = 0, v = 0, side = 0) => {
    V.push(x, y, 0.5 - s, nx, ny, nz, s, h, flex, part, a, v, side, 0);
    return n++;
  };
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  const pt = (u, th) => {
    const c = Math.cos(th),
      sn = Math.sin(th),
      t = G.top(u),
      b = G.bot(u),
      mid = (t + b) / 2,
      r = (t - b) / 2;
    const w = G.wid(u) * (1 - 0.18 * c);
    return [w * Math.sign(sn) * Math.pow(Math.abs(sn), 0.9), mid + r * c, u * P.bl];
  };
  const rows = [];
  for (let i = 0; i <= Q.nu; i++) {
    const q = i / Q.nu,
      u = mix(q, q * q * (1.6 - 0.6 * q), 0.5) * 0.999 + 0.0005;
    const row = [];
    for (let j = 0; j < Q.nv; j++) {
      const th = (j / Q.nv) * Math.PI * 2,
        p = pt(u, th);
      const e = 0.01,
        p1 = pt(Math.min(u + e, 1), th),
        p0 = pt(Math.max(u - e, 0), th),
        q1 = pt(u, th + 0.05),
        q0 = pt(u, th - 0.05);
      const A = [p1[0] - p0[0], p1[1] - p0[1], -(p1[2] - p0[2]) * 1],
        B = [q1[0] - q0[0], q1[1] - q0[1], 0];
      let nx = B[1] * A[2] - B[2] * A[1],
        ny = B[2] * A[0] - B[0] * A[2],
        nz = B[0] * A[1] - B[1] * A[0];
      const mid = (G.top(u) + G.bot(u)) / 2;
      if (nx * p[0] + ny * (p[1] - mid) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      row.push(vert(p[0], p[1], p[2], nx / l, ny / l, nz / l, Math.cos(th), 0, 0, 0, 0, Math.sin(th)));
    }
    rows.push(row);
  }
  for (let i = 0; i < Q.nu; i++)
    for (let j = 0; j < Q.nv; j++) {
      const k = (j + 1) % Q.nv;
      quad(rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]);
    }
  if (P.streamer) {
    const [u0, len] = P.streamer,
      sb = u0 * P.bl,
      yb = G.top(u0) - 0.01,
      ns = lod === 2 ? 4 : 8,
      cols = [];
    for (let i = 0; i <= ns; i++) {
      const v = i / ns,
        s = sb + len * Math.pow(v, 1.3) * 1.2,
        y = yb + len * 0.42 * Math.sin(v * 1.9),
        w = mix(0.09, 0.022, Math.pow(v, 0.7)) + (lod === 2 ? 0.015 : 0);
      cols.push([
        vert(0, y + w * 0.5 * v + 0.0, s - w * 0.5 * (1 - v), 1, 0, 0, 1, v, 5, 0, v),
        vert(0, y - w * 0.5 * v, s + w * 0.5 * (1 - v) + w * 0.3, 1, 0, 0, 1, v, 5, 1, v),
      ]);
    }
    for (let i = 0; i < ns; i++) quad(cols[i][0], cols[i + 1][0], cols[i + 1][1], cols[i][1]);
  }
  const ns0 = I.length;
  const s0 = P.bl - 0.02,
    L = P.tail ? P.tail + 0.02 : 1 - s0,
    midT = (G.top(1) + G.bot(1)) / 2,
    nseg = lod === 2 ? 1 : 3,
    tr = [];
  for (let i = 0; i <= Q.nf; i++) {
    const a = (i / Q.nf) * 2 - 1,
      len = tailLen(P, a),
      col = [];
    for (let j = 0; j <= nseg; j++) {
      const v = j / nseg,
        d = v * len;
      const y = midT + a * mix(G.pd * 0.95, P.span / 2, Math.pow(d, 0.8));
      col.push(vert(0, y, s0 + d * L, 1, 0, 0, a, v, 1, a, v));
    }
    tr.push(col);
  }
  for (let i = 0; i < Q.nf; i++)
    for (let j = 0; j < nseg; j++) quad(tr[i][j], tr[i + 1][j], tr[i + 1][j + 1], tr[i][j + 1]);
  const med = (list, sg, part) => {
    for (const [u0, u1, hp] of list) {
      if (lod === 2 && u1 - u0 < 0.2) continue;
      const H = curve(hp),
        cols = [];
      for (let i = 0; i <= Q.nm; i++) {
        const a = i / Q.nm,
          u = mix(u0, u1, a),
          base = sg > 0 ? G.top(u) : G.bot(u),
          h = Math.max(H(a), 0.005);
        const rake = h * mix(0.5, 0.9, a);
        cols.push([
          vert(0, base - sg * 0.01, u * P.bl, 1, 0, 0, sg, 0, part, a, 0),
          vert(0, base + sg * h, u * P.bl + rake, 1, 0, 0, sg, 1, part, a, 1),
        ]);
      }
      for (let i = 0; i < Q.nm; i++) quad(cols[i][0], cols[i + 1][0], cols[i + 1][1], cols[i][1]);
    }
  };
  med(P.dors, 1, 2);
  med(P.anal, -1, 3);
  if (Q.pect) {
    const [u, h, len, wd] = P.pect,
      t = G.top(u),
      b = G.bot(u),
      y = (t + b) / 2 + (h * (t - b)) / 2,
      x = G.wid(u) * 0.92,
      s = u * P.bl;
    for (const sd of [1, -1]) {
      const r0 = vert(sd * x, y + wd * 0.25, s, sd, 0, 0, h, 0, 4, 0, 0, sd),
        r1 = vert(sd * x, y - wd * 0.25, s + 0.01, sd, 0, 0, h, 0, 4, 1, 0, sd);
      const m0 = vert(sd * (x + 0.01), y + wd * 0.45, s + len * 0.55, sd, 0, 0, h, 0.55, 4, 0, 0.55, sd),
        m1 = vert(sd * (x + 0.01), y - wd * 0.6, s + len * 0.5, sd, 0, 0, h, 0.5, 4, 1, 0.5, sd);
      const e0 = vert(sd * (x + 0.015), y + wd * 0.2, s + len, sd, 0, 0, h, 1, 4, 0.2, 1, sd),
        e1 = vert(sd * (x + 0.015), y - wd * 0.45, s + len * 0.85, sd, 0, 0, h, 0.85, 4, 0.8, 1, sd);
      quad(r0, m0, m1, r1);
      quad(m0, e0, e1, m1);
    }
  }
  return { V, I, n, nb: ns0 };
}

export const TW = 256,
  TH = 128,
  YR = 0.36;
export function planInfo(planName) {
  const P = PLANS[planName],
    G = profile(P),
    [u, h] = P.pect,
    t = G.top(u),
    b = G.bot(u);
  return {
    bl: P.bl,
    D: P.D,
    yr: P.yr || YR,
    pect: [G.wid(u) * 0.92, (t + b) / 2 + (h * (t - b)) / 2, 0.5 - u * P.bl, P.pect[2]],
  };
}

export function paintForm(F, A, B, off) {
  const P = PLANS[F.plan],
    G = profile(P),
    s0 = P.bl - 0.02,
    L = P.tail ? P.tail + 0.02 : 1 - s0,
    yr = P.yr || YR,
    midT = (G.top(1) + G.bot(1)) / 2;
  const fins = [
    ...P.dors.map((f) => [...f.slice(0, 2), curve(f[2]), 1]),
    ...P.anal.map((f) => [...f.slice(0, 2), curve(f[2]), -1]),
  ];
  const [eu, eh, er] = P.eye,
    et = G.top(eu),
    eb = G.bot(eu),
    ey = (et + eb) / 2 + (eh * (et - eb)) / 2,
    es = eu * P.bl;
  const enc = (x) => Math.round(Math.sqrt(cl(x, 0, 1)) * 255),
    by = (x) => Math.round(cl(x, 0, 1) * 255);
  for (let px = 0; px < TW; px++) {
    const s = (px + 0.5) / TW,
      u = cl(s / P.bl, 0, 1),
      t = G.top(u),
      b = G.bot(u),
      mid = (t + b) / 2,
      r = Math.max((t - b) / 2, 1e-3);
    for (let py = 0; py < TH; py++) {
      const y = yr - ((py + 0.5) / TH) * 2 * yr,
        h = cl((y - mid) / r, -1, 1),
        o = off + (py * TW + px) * 4;
      let c,
        op = 1,
        nx = 0,
        ny = 0,
        body = 0;
      const inBody = s <= P.bl && y <= t + 0.004 && y >= b - 0.004;
      if (inBody) {
        c = F.skin(u, h);
        body = 1;
        const q = s * P.scales,
          w = y * P.scales * 1.15,
          row = Math.floor(w),
          qq = q + (row & 1) * 0.5,
          colI = Math.floor(qq);
        const fx = qq - colI,
          fy = w - row - 0.5,
          rnd = h2(colI + 17, row + 91),
          rnd2 = h2(colI + 5, row + 7);
        const on = ss(P.gill, P.gill + 0.08, u);
        const rim = ss(0.7, 1.0, fx + Math.abs(fy) * 0.5);
        const k = 1 + on * ((rnd - 0.5) * 0.12 - rim * 0.1);
        c = [c[0] * k, c[1] * k, c[2] * k, c[3] * (1 - on * rim * 0.2)];
        nx = on * ((fx - 0.5) * 0.5 + (rnd - 0.5) * 0.5);
        ny = on * (fy * 0.5 + (rnd2 - 0.5) * 0.5);
        const gu = P.gill + 0.04 * (1 - h * h) - 0.02 * h,
          gd = (u - gu) * P.bl;
        const slit = Math.exp(-(gd * gd) / 0.00004) * ss(0.6, 0.2, h) * ss(-0.9, -0.5, h);
        const cover = ss(-0.06, 0, gd) * (gd < 0 ? 1 : 0);
        c = [
          c[0] * (1 - 0.3 * slit),
          c[1] * (1 - 0.3 * slit),
          c[2] * (1 - 0.3 * slit),
          cl(c[3] + 0.1 * cover - 0.4 * slit, 0, 1),
        ];
        nx += cover * 0.4 - slit * 0.6;
        const mh = -0.1 - u * 1.5,
          mo = Math.exp(-(((h - mh) / 0.06) ** 2)) * ss(0.1, 0.06, u);
        c = [c[0] * (1 - 0.6 * mo), c[1] * (1 - 0.6 * mo), c[2] * (1 - 0.6 * mo), c[3] * (1 - mo)];
        const dx = (s - es) / er,
          dy = (y - ey) / er,
          d = Math.hypot(dx, dy);
        if (d < 1.25) {
          const ring = ss(1.2, 1.0, d),
            iris = ss(1.05, 0.9, d),
            pup = ss(0.74, 0.6, d);
          let e = m3(c, [0.05, 0.05, 0.05], ring * 0.5);
          e = m3(e, k3(m3(c, [0.3, 0.29, 0.25], 0.6), 1 - 0.5 * cl(dy, 0, 1)), iris);
          e = m3(e, [0.008, 0.008, 0.01], pup);
          c = [e[0], e[1], e[2], mix(mix(c[3], 0.4, iris), 0.0, pup)];
          if (d < 1) {
            nx = dx * 0.8;
            ny = dy * 0.8;
          }
        }
      } else {
        let f = null;
        if (s > s0) {
          const d = (s - s0) / L,
            half = mix(G.pd * 0.95, P.span / 2, Math.pow(cl(d, 0, 1), 0.8)),
            a = cl((y - midT) / half, -1, 1);
          const v = cl(d / tailLen(P, a), 0, 1);
          f = F.fin(0, a, v);
          const ray = 0.5 + 0.5 * Math.sin(a * 40);
          op = f[3] * mix(1, 0.8, v) * (0.9 + 0.1 * ray);
          f = [f[0] * (0.9 + 0.15 * ray), f[1] * (0.9 + 0.15 * ray), f[2] * (0.9 + 0.15 * ray)];
        } else {
          const sg = y > mid ? 1 : -1;
          let best = null,
            bd = 1e9;
          for (const q of fins) {
            if (q[3] !== sg) continue;
            const dd = Math.max(q[0] - u, u - q[1] - 0.08, 0);
            if (dd < bd) {
              bd = dd;
              best = q;
            }
          }
          const a = best ? cl((u - best[0]) / (best[1] - best[0]), 0, 1) : 0.5,
            hh = best ? Math.max(best[2](a), 0.02) : 0.05;
          const v = cl((sg > 0 ? y - t : b - y) / hh, 0, 1);
          f = F.fin(sg > 0 ? 1 : 2, a, v);
          const ray = 0.5 + 0.5 * Math.sin((s - v * 0.05) * 260);
          op = f[3] * mix(1, 0.7, v) * (0.88 + 0.12 * ray);
        }
        const root = s > s0 ? ss(0.25, 0, (s - s0) / L) : ss(0.02, 0, y > mid ? y - t : b - y);
        const bc = F.skin(u, h);
        c = [...m3(f, bc, root * 0.7), bc[3] * root * 0.6];
        op = mix(op, 1, root);
      }
      A[o] = enc(c[0]);
      A[o + 1] = enc(c[1]);
      A[o + 2] = enc(c[2]);
      A[o + 3] = by(c[3]);
      B[o] = by(nx * 0.5 + 0.5);
      B[o + 1] = by(ny * 0.5 + 0.5);
      B[o + 2] = by(op);
      B[o + 3] = body * 255;
    }
  }
}

export function buildAll() {
  const plans = [...new Set(FORMS.map((f) => f.plan))];
  const V = [],
    I = [],
    ranges = [];
  let base = 0;
  for (const p of plans) {
    const r = [];
    for (let l = 0; l < LODS.length; l++) {
      const m = buildMesh(p, l);
      r.push([I.length, m.I.length, m.nb]);
      for (const x of m.V) V.push(x);
      for (const i of m.I) I.push(i + base);
      base += m.n;
    }
    ranges.push(r);
  }
  const sz = TW * TH * 4,
    A = new Uint8Array(sz * FORMS.length),
    B = new Uint8Array(sz * FORMS.length);
  FORMS.forEach((F, i) => paintForm(F, A, B, i * sz));
  const info = FORMS.map((F) => {
    const pi = planInfo(F.plan),
      pf = F.fin(3, 0.5, 0.5);
    return { plan: plans.indexOf(F.plan), ...pi, pf };
  });
  return { V: new Float32Array(V), I: new Uint32Array(I), ranges, A, B, info };
}
