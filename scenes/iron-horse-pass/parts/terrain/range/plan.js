//
import { SH, SV } from './frame.js';
import { KINDS } from './massif.js';
import { SUMMITS, polar, troughZ } from '../../../world/geo/country.js';
const R3 = (x, z, y) => [-x / SH, z / SH, y / SV];
function across(az, r, pts) {
  //
  const a = (az * Math.PI) / 180,
    rx = Math.cos(a),
    rz = Math.sin(a),
    tx = -rz,
    tz = rx;
  return pts.map(([t, o, y]) => R3(rx * (r + o) + tx * t, rz * (r + o) + tz * t, y));
}
const at = (az, r, t = 0, o = 0) => across(az, r, [[t, o, 0]])[0].slice(0, 2);
const inward = (az, turn) => {
  const a = (az * Math.PI) / 180 + Math.PI + turn;
  return [-Math.cos(a), Math.sin(a)];
};
const bowl = (az, r, t, o, rad, fl, turn = 0) => [...at(az, r, t, o), rad / SH, fl / SV, ...inward(az, turn)];
function shoe(az, r, t, o, rad, y, turn = 0, span = 1.9) {
  const [x, z, rr, , ix, iz] = bowl(az, r, t, o, rad, 0, turn),
    P = [];
  for (let q = -3; q <= 3; q++) {
    const a = (q / 3) * span,
      c = Math.cos(a),
      s = Math.sin(a),
      bx = -ix,
      bz = -iz;
    P.push([
      x + (bx * c - bz * s) * rr,
      z + (bx * s + bz * c) * rr,
      y / SV - 300 * Math.pow(Math.abs(q) / 3, 1.6) + (q === 1 ? 80 : 0),
    ]);
  }
  return P;
}
const peak = (az, r, y, rot, nA, o, t = 0, d = 0) => [...at(az, r, t, d), y / SV, rot, nA, o];
const look = {
  horn: { tone: 0.3, warm: 0.25, snow: 0, glac: 0.6 },
  ice: { tone: 0.5, warm: 0.35, snow: -200, glac: 1.0 },
  saw: { tone: 0.15, warm: 0.1, snow: -20, glac: 0.5 },
  ridge: { tone: 0.45, warm: 0.45, snow: -180, glac: 0.7 },
  tower: { tone: 0.8, warm: 0.75, snow: 50, glac: 0.3 },
  scarp: { tone: 0.6, warm: 0.6, snow: -20, glac: 0.5 },
};
const GSX = -Math.cos((132 * Math.PI) / 180),
  GSZ = Math.sin((132 * Math.PI) / 180); //
//
function local(az, r, y) {
  const [cx, cz] = at(az, r),
    L = Math.hypot(cx, cz),
    ox = cx / L,
    oz = cz / L;
  const [rx, rz] = at(az, r, 125, 0),
    tx = (rx - cx) / 100,
    tz = (rz - cz) / 100;
  const Y = y / SV;
  const P = (t, o, h) => [cx + tx * t + ox * o, cz + tz * t + oz * o, h];
  const D = (dt, dd) => [tx * dt + ox * dd, tz * dt + oz * dd];
  const ang = (dt, dd) => {
    const d = D(dt, dd);
    return Math.atan2(d[1], d[0]);
  };
  const line = (rows) => rows.map(([t, o, k]) => P(t, o, Y * k));
  const bowlN = (t, o, rad, k, dt, dd) => {
    const [x, z] = P(t, o, 0),
      d = D(dt, dd),
      l = Math.hypot(...d);
    return [x, z, rad, Y * k, d[0] / l, d[1] / l];
  };
  const shoeN = (t, o, rad, k, dt, dd, span = 1.9, fall = 330) => {
    const [x, z, , , ix, iz] = bowlN(t, o, rad, 0, dt, dd),
      Q = [];
    for (let q = -3; q <= 3; q++) {
      const a = (q / 3) * span,
        c = Math.cos(a),
        s = Math.sin(a),
        bx = -ix,
        bz = -iz;
      Q.push([
        x + (bx * c - bz * s) * rad,
        z + (bx * s + bz * c) * rad,
        Y * k - fall * Math.pow(Math.abs(q) / 3, 1.6) + (q === 1 ? 90 : 0),
      ]);
    }
    return Q;
  };
  const pk = (t, o, k, dirs, opt) => {
    const [x, z] = P(t, o, 0);
    return [x, z, Y * k, 0, dirs.length, { angs: dirs.map((d) => ang(...d)), ...opt }];
  };
  //
  const arm = (rows, sa, sb, o = {}) => {
    const Q = line(rows),
      A = rows[0],
      B = rows[rows.length - 1];
    const dt = B[0] - A[0],
      dd = B[1] - A[1];
    let nt = -dd,
      no = dt;
    if (Math.abs(dt) > 1.5 * Math.abs(dd) ? no > 0 : nt > 0) {
      nt = -nt;
      no = -no;
    }
    const [nx, nz] = D(nt, no),
      a = Q[0],
      b = Q[Q.length - 1],
      pos = -(b[1] - a[1]) * nx + (b[0] - a[0]) * nz > 0;
    return { P: Q, sL: pos ? sa : sb, sR: pos ? sb : sa, ...o };
  };
  //
  const blade = (rows, lit, dark) => {
    const Q = line(rows),
      a = Q[0],
      b = Q[Q.length - 1],
      f = -(b[1] - a[1]) * GSX + (b[0] - a[0]) * GSZ > 0;
    return f ? [Q, lit, dark] : [Q, dark, lit];
  };
  return { Y, P, D, line, bowlN, shoeN, pk, arm, blade };
}
//
//
function horn(az, r, y) {
  const { Y, line, arm, blade } = local(az, r, y);
  const K = (k, d, f) => k - (d * f) / Y;
  //
  const back = (t, o, k, len, f, ang = -133) => {
    const a = (ang * Math.PI) / 180,
      dt = Math.sin(a),
      dd = -Math.cos(a);
    return [
      [0, 0, 0],
      [0.25, -15, 0.02],
      [0.55, 15, 0.0],
      [0.8, -10, 0.025],
      [1, 0, 0.02],
    ]
      .map(([u, w, dip]) => [t + dt * len * u - dd * w, o + dd * len * u + dt * w, K(k, len * u, f) - dip])
      .concat([[t + dt * (len + 500), o + dd * (len + 500), K(k, len + 900, f)]]);
  };
  return {
    fixed: 1,
    name: 'horn',
    kind: 'horn',
    tone: 0.35,
    warm: 0.5,
    snow: 250,
    glac: 0.7,
    coul: 1,
    s: 1.6,
    s2: 1.6,
    armS: 1.5,
    knee: 1000,
    low: 0.9,
    flute: 0.6,
    face: 0.75,
    rib: 340,
    ribS: 1.8,
    ribFall: 0.7,
    sub: 0.6,
    tooth: 80,
    pitch: 260,
    walls: [
      blade(back(150, -200, 1.07, 2000, 0.25), 2.0, 1.8),
      blade(
        [
          [150, -200, 1.07],
          [250, -900, K(1.07, 700, 0.85)],
          [350, -1700, K(1.07, 1600, 0.85)],
        ],
        2.1,
        2.3,
      ),
    ],
    arms: [
      arm(
        [
          [100, -100, 1.02],
          [350, -150, 0.9],
          [550, 100, 0.82],
          [850, 0, 0.86],
          [1100, -150, 0.76],
          [1500, 100, 0.79],
          [1900, 200, 0.7],
          [2400, 400, 0.62],
        ],
        1.8,
        1.6,
        { tooth: 130 },
      ),
      arm(
        [
          [350, -150, 0.9],
          [600, -700, 0.78],
          [900, -1400, 0.55],
        ],
        1.5,
        2.0,
      ),
      arm(
        [
          [1100, -150, 0.76],
          [1200, -700, 0.68],
          [1500, -1300, 0.5],
        ],
        1.5,
        2.0,
      ),
      arm(
        [
          [-1300, 900, 0.8],
          [-2000, 1200, 0.74],
          [-2800, 1600, 0.6],
        ],
        1.4,
        1.6,
      ),
      arm(
        [
          [1300, -100, 0.81],
          [1500, -700, 0.66],
        ],
        1.4,
        2.0,
      ),
    ],
    lines: [
      line([
        [-3200, 2200, 0.56],
        [-2500, 1900, 0.64],
        [-1500, 1500, 0.74],
      ]),
    ],
    cirques: [],
  };
}
//
function wall(az, r, y) {
  const { line, bowlN, arm } = local(az, r, y);
  return {
    fixed: 1,
    name: 'stepped wall',
    kind: 'ridge',
    tone: 0.25,
    warm: 0.35,
    snow: 0,
    glac: 0.6,
    coul: 1,
    s: 1.7,
    s2: 1.6,
    knee: 700,
    low: 0.9,
    ribMin: 500,
    floor: 250,
    tooth: 130,
    pitch: 240,
    rib: 260,
    ribS: 1.9,
    ribFall: 0.65,
    sub: 0.8,
    flute: 1,
    face: 0.15,
    lines: [
      line([
        [-2300, 500, 0.62],
        [-1500, 300, 0.7],
        [-1000, 100, 0.8],
        [-650, 200, 0.76],
        [-300, 50, 0.92],
        [0, 0, 1.07],
        [300, 100, 0.95],
        [700, 250, 0.86],
        [1000, 200, 0.9],
        [1400, 400, 0.77],
        [1800, 350, 0.74],
        [2300, 600, 0.6],
      ]),
    ],
    arms: [
      arm(
        [
          [0, 0, 1.06],
          [150, -350, 0.9],
          [350, -900, 0.72],
          [500, -1500, 0.5],
        ],
        1.25,
        1.9,
      ),
      arm(
        [
          [-1000, 100, 0.79],
          [-900, -400, 0.68],
          [-750, -1000, 0.5],
        ],
        1.3,
        1.9,
      ),
      arm(
        [
          [1000, 200, 0.89],
          [1150, -300, 0.75],
          [1300, -1000, 0.52],
        ],
        1.3,
        1.9,
      ),
    ],
    cirques: [bowlN(-480, -450, 300, 0.62, 0.2, -1)],
  };
}
//
function north(az, r, y) {
  const { line, shoeN, bowlN, arm, blade } = local(az, r, y);
  return {
    fixed: 1,
    name: 'cirque massif',
    kind: 'ice',
    tone: 0.3,
    warm: 0.35,
    snow: -60,
    glac: 1,
    coul: 1,
    s: 1.25,
    s2: 1.35,
    knee: 750,
    low: 0.85,
    flute: 0.75,
    face: 0.4,
    rib: 420,
    ribS: 1.5,
    ribFall: 0.6,
    sub: 0.5,
    tooth: 90,
    pitch: 300,
    lines: [
      shoeN(-750, -700, 580, 0.8, -0.35, -1),
      line([
        [-1500, 0, 0.5],
        [-1300, -150, 0.62],
        [-1080, -50, 0.73],
        [-800, 100, 0.81],
        [-450, 50, 0.9],
        [0, 0, 1.07],
        [250, 60, 1.0],
        [450, 150, 0.8],
        [950, 300, 0.72],
        [1400, 150, 0.76],
        [2500, 400, 0.68],
      ]),
    ],
    walls: [
      blade(
        [
          [0, 0, 1.08],
          [250, -300, 0.95],
          [550, -650, 0.86],
          [1000, -1100, 0.68],
        ],
        1.2,
        2.8,
      ),
    ],
    arms: [
      arm(
        [
          [850, -950, 0.73],
          [1200, -1400, 0.62],
          [1300, -1900, 0.45],
        ],
        1.2,
        1.9,
        { tooth: 40 },
      ),
      arm(
        [
          [1400, 150, 0.81],
          [1700, -300, 0.7],
          [2100, -900, 0.5],
        ],
        1.2,
        2.0,
      ),
      arm(
        [
          [0, 0, 1.06],
          [100, 600, 0.88],
          [0, 1200, 0.7],
        ],
        1.3,
        1.3,
      ),
    ],
    cirques: [bowlN(-750, -700, 450, 0.58, -0.35, -1)],
  };
}
function build([name, az, r, y, kind], i) {
  if (name === 'horn') return horn(az, r, y);
  if (name === 'cirque massif') return north(az, r, y);
  if (name === 'stepped wall') return wall(az, r, y);
  const m = { name, kind, ...look[kind] },
    k = (v) => y * (az < 0 ? 0.3 + 0.7 * v : v),
    w = 0.9 + 0.2 * (i % 3);
  const inw = (az * Math.PI) / 180 + Math.PI,
    fwd = Math.atan2(Math.sin(inw), -Math.cos(inw));
  if (az < 0) {
    const K = KINDS[kind];
    Object.assign(m, { s: K.s * 1.2, s2: K.s2 * 1.2, ribS: K.ribS * 1.15, knee: K.knee * 1.4, ribMin: 700 });
    m.tone *= 0.55;
  }
  if (kind === 'horn') {
    m.peaks = [
      peak(az, r, y, 0, 4, {
        s: 1.5,
        len: 1500,
        fall: 0.7,
        angs: i ? undefined : [fwd + 0.5, fwd + 2.1, fwd + 3.6, fwd + 5.2],
      }),
    ];
    m.lines = [
      across(az, r, [
        [-2400 * w, 300, k(0.55)],
        [-1300, 100, k(0.68)],
        [-600, 0, k(0.72)],
        [0, 0, k(0.9)],
        [700, 150, k(0.7)],
        [1600 * w, 500, k(0.64)],
      ]),
    ];
  } else if (kind === 'ice') {
    m.lines = [
      shoe(az, r, 0, 0, 850, y * 0.97, 0.3),
      across(az, r, [
        [-2400, 600, k(0.72)],
        [-1000, 600, k(0.92)],
        [100, 950, k(1.02)],
        [1200, 700, k(0.9)],
        [2300, 800, k(0.72)],
      ]),
    ];
    m.cirques = [bowl(az, r, 0, 0, 640, y * 0.68, 0.3)];
  } else if (kind === 'saw') {
    m.lines = [
      across(az, r, [
        [-1800, 200, k(0.7)],
        [-800, -100, k(0.92)],
        [200, 0, k(0.97)],
        [1200, -200, k(0.9)],
        [2200, 300, k(0.72)],
      ]),
    ];
  } else if (kind === 'tower') {
    m.peaks = [-350, 350, 900].map((t, q) =>
      peak(az, r, y - q * 130, 0.3 + q, 3, { s: 2.0, len: 600, fall: 0.78 }, t, q * 80),
    );
    m.lines = [
      across(az, r, [
        [-1400, 100, k(0.62)],
        [-300, 0, k(0.82)],
        [900, 0, k(0.75)],
        [1600, 200, k(0.6)],
      ]),
    ];
  } else if (kind === 'ridge') {
    m.peaks = [
      peak(az, r, y, 0.4 + i, 4, { s: 1.35, len: 1100 }, -500),
      peak(az, r, y * 0.9, 1.1, 3, { s: 1.3, len: 1000 }, 900, 200),
    ];
    m.lines = [
      across(az, r, [
        [-1700, 300, k(0.6)],
        [-500, 0, k(0.9)],
        [200, 150, k(0.72)],
        [900, 200, k(0.85)],
        [1900, 400, k(0.6)],
      ]),
    ];
  } else
    m.lines = [
      across(az, r, [
        [-1700, 0, k(0.7)],
        [-600, -200, k(0.95)],
        [600, 0, k(1.0)],
        [1600, 300, k(0.8)],
      ]),
    ];
  return m;
}
export const HIGH = SUMMITS.map(build);
//
for (let i = 0, W = SUMMITS.slice(1, 7).sort((a, b) => a[1] - b[1]); i < W.length - 1; i++) {
  const a = W[i],
    b = W[i + 1],
    k = 0.6,
    pt = (u, dr, f) => {
      const az = a[1] + (b[1] - a[1]) * u,
        r = a[2] + (b[2] - a[2]) * u + dr,
        [x, z] = polar(az, r);
      return R3(x, z, Math.min(a[3], b[3]) * f);
    };
  HIGH.push({
    fixed: 1,
    name: 'j' + i,
    kind: i % 2 ? 'saw' : 'ridge',
    ...look.ridge,
    tone: 0.25,
    snow: 0,
    lines: [[pt(0.1, 200, k + 0.08), pt(0.5, 500, k), pt(0.9, 200, k + 0.08)]],
  });
}

//
[
  [-146, 8400, 1350, 'saw'],
  [-108, 8600, 1300, 'ice'],
  [-72, 8800, 1700, 'ridge'],
  [-48, 8800, 1600, 'ice'],
  [-26, 9000, 1500, 'ridge'],
  [46, 9800, 1150, 'ridge'],
  [82, 9800, 1250, 'saw'],
  [122, 9800, 1000, 'ridge'],
  [-176, 8600, 1550, 'saw'],
].forEach(([az, r, y, kind], i) =>
  HIGH.push({
    name: 'b' + i,
    kind,
    ...look[kind],
    lines: [
      across(az, r, [
        [-2400, 0, y * 0.85],
        [200, 0, y],
        [2400, 0, y * 0.85],
      ]),
    ],
  }),
);

//
const FORE = [
  //
  [
    [900, -450, 60],
    [1600, -700, 130],
    [2600, -1000, 220],
    [3800, -1600, 360],
  ],
  [
    [2400, -300, 120],
    [3400, -300, 190],
    [4400, -700, 270],
  ],
  [
    [2200, -2800, 280],
    [2600, -3600, 400],
  ],
  [
    [3600, -2000, 300],
    [4600, -2600, 420],
  ],
  [
    [-5800, 0, 400],
    [-6600, 500, 500],
  ],
  //
  [
    [800, 2700, -100],
    [600, 3600, 200],
    [900, 4800, 500],
  ],
  [
    [-800, 3300, 0],
    [-500, 4500, 350],
    [-700, 5800, 600],
  ],
  [
    [4800, 3000, -50],
    [5600, 4200, 350],
  ],
  [
    [-2500, 6000, 100],
    [-2000, 7400, 500],
  ],
];
export const MASSIFS = FORE.map((L, i) => ({
  name: 'f' + i,
  lines: [L.map(([x, z, y]) => R3(x, z, y))],
  s: 0.55 + 0.07 * (i % 3),
  s2: 0.48 + 0.08 * ((i + 1) % 3),
  prof: 0.85,
  rock: 1.15,
  hard: 0.6,
  tone: 0.35 + 0.05 * (i % 4),
  snow: 0,
  glac: 0.2,
  serr: 25,
  branch: 2,
  fore: 1,
}));
