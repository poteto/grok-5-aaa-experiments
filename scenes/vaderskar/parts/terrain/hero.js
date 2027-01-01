import { sat, mix, ss, clamp, vnoise, rng, camBasis, project, unproject } from './util.js';

const W = 1600,
  Hh = 722;

const OUTLINE = [
  [-150, 664],
  [0, 658],
  [60, 652],
  [110, 648],
  [160, 640],
  [210, 638],
  [260, 628],
  [300, 620],
  [350, 618],
  [400, 614],
  [450, 608],
  [500, 602],
  [550, 596],
  [600, 584],
  [640, 574],
  [690, 566],
  [730, 568],
  [765, 578],
  [772, 596],
  [790, 610],
  [805, 628],
  [830, 648],
  [860, 660],
  [858, 680],
  [880, 700],
  [895, 740],
];

const JOINTS = [
  {
    p: [
      [150, 668],
      [200, 660],
      [250, 656],
      [300, 652],
      [350, 648],
      [395, 646],
    ],
    w: 0.06,
    d: 0.04,
    step: 0.0,
    fill: 0,
  },
  {
    p: [
      [205, 690],
      [250, 682],
      [300, 676],
      [350, 670],
      [410, 664],
    ],
    w: 0.045,
    d: 0.04,
    step: 0.0,
    fill: 0,
  },
  {
    p: [
      [410, 650],
      [425, 662],
      [440, 678],
      [455, 694],
      [475, 710],
      [495, 740],
    ],
    w: 0.05,
    d: 0.07,
    step: 0.03,
    fill: 1,
  },
  {
    p: [
      [400, 648],
      [450, 640],
      [510, 632],
      [560, 626],
      [610, 618],
      [650, 610],
    ],
    w: 0.05,
    d: 0.07,
    step: 0.03,
    fill: 2,
  },
  {
    p: [
      [590, 722],
      [612, 706],
      [632, 692],
      [648, 678],
      [668, 670],
    ],
    w: 0.04,
    d: 0.06,
    step: 0.02,
    fill: 1,
  },
  {
    p: [
      [60, 668],
      [110, 664],
      [150, 668],
    ],
    w: 0.045,
    d: 0.04,
    step: 0.0,
    fill: 0,
  },
  {
    p: [
      [690, 636],
      [712, 648],
      [735, 664],
      [752, 680],
      [772, 698],
      [790, 724],
    ],
    w: 0.018,
    d: 0.012,
    step: 0.0,
    fill: 0,
  },
  {
    p: [
      [770, 596],
      [788, 612],
      [803, 630],
      [828, 650],
      [852, 662],
      [856, 680],
      [874, 702],
    ],
    w: 0.035,
    d: 0.02,
    step: 0.0,
    fill: 3,
  },
  {
    p: [
      [700, 700],
      [725, 690],
      [752, 680],
    ],
    w: 0.015,
    d: 0.01,
    step: 0.0,
    fill: 0,
  },
  {
    p: [
      [560, 612],
      [600, 606],
      [640, 600],
    ],
    w: 0.025,
    d: 0.04,
    step: 0.015,
    fill: 0,
  },
];

const POCKETS = [
  { c: [535, 672], r: 46, ry: 12, kind: 'turf', n: 3 },
  { c: [565, 706], r: 40, ry: 14, kind: 'turf', n: 4 },
  { c: [488, 676], r: 22, ry: 9, kind: 'turf', n: 1 },
  { c: [165, 684], r: 24, ry: 12, kind: 'turf', n: 2 },
  { c: [440, 640], r: 26, ry: 8, kind: 'turf', n: 1 },
  { c: [622, 656], r: 52, ry: 14, kind: 'rust' },
  { c: [548, 628], r: 34, ry: 9, kind: 'rust' },
  { c: [482, 634], r: 30, ry: 8, kind: 'rust' },
  { c: [212, 678], r: 20, ry: 8, kind: 'rust' },
  { c: [778, 606], r: 10, ry: 8, kind: 'rust' },
  { c: [600, 588], r: 34, ry: 7, kind: 'rust' },
  { c: [836, 652], r: 14, ry: 7, kind: 'rust' },
  { c: [868, 694], r: 11, ry: 10, kind: 'rust' },
  { c: [520, 603], r: 30, ry: 6, kind: 'rust' },
  { c: [330, 662], r: 12, ry: 5, kind: 'moss' },
  { c: [392, 700], r: 13, ry: 6, kind: 'moss' },
  { c: [655, 604], r: 9, ry: 4, kind: 'moss' },
  { c: [830, 700], r: 9, ry: 4, kind: 'moss' },
  { c: [255, 640], r: 11, ry: 4, kind: 'moss' },
  { c: [468, 666], r: 10, ry: 5, kind: 'moss' },
];

const TONES = [
  { c: [270, 664], r: 170, ry: 28, d: -0.26 },
  { c: [400, 630], r: 70, ry: 12, d: -0.2 },
  { c: [70, 670], r: 80, ry: 18, d: -0.22 },
  { c: [230, 672], r: 50, ry: 14, d: -0.15 },
  { c: [715, 690], r: 130, ry: 55, d: 0.36 },
  { c: [690, 600], r: 95, ry: 34, d: 0.3 },
  { c: [540, 612], r: 70, ry: 12, d: 0.2 },
  { c: [640, 640], r: 50, ry: 14, d: 0.15 },
  { c: [320, 714], r: 170, ry: 26, d: -0.12 },
  { c: [360, 634], r: 50, ry: 9, d: 0.35 },
  { c: [480, 620], r: 30, ry: 7, d: 0.25 },
  { c: [800, 660], r: 22, ry: 8, d: -0.2 },
  { c: [655, 630], r: 25, ry: 7, d: -0.18 },
  { c: [270, 660], r: 60, ry: 7, d: 0.3 },
  { c: [340, 652], r: 40, ry: 7, d: 0.3 },
  { c: [200, 660], r: 30, ry: 5, d: 0.25 },
];

const BROKEN = { c: [265, 662], r: 160, ry: 24 };

function segDist(px, py, ax, ay, bx, by) {
  const ex = bx - ax,
    ey = by - ay;
  let t = ((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - ax - ex * t,
    dy = py - ay - ey * t;
  return Math.sqrt(dx * dx + dy * dy);
}
function polySD(px, py, P) {
  let d = 1e9,
    inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const ax = P[j][0],
      ay = P[j][1],
      bx = P[i][0],
      by = P[i][1];
    const e = segDist(px, py, ax, ay, bx, by);
    if (e < d) d = e;
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? d : -d;
}

export function makeHero(L, ctl) {
  const v = L.views && L.views.v4;
  if (!v) return null;
  const B = camBasis(v);
  const LIFT = 0.06;
  const H = (x, z) => L.height(x, z) + LIFT * 0.5;
  const ground = (px, py) => unproject(B, px / W, py / Hh, H, 60);
  const centre = ground(450, 660);
  if (!centre) return null;
  const mpp = (p) => (Math.hypot(p[0] - B.P[0], p[1] - B.P[1], p[2] - B.P[2]) * 2 * B.t) / Hh;
  const fx = B.f[0],
    fz = B.f[2],
    fl = Math.hypot(fx, fz),
    Fx = fx / fl,
    Fz = fz / fl,
    Rx = -Fz,
    Rz = Fx;
  const dC = Math.hypot(centre[0] - B.P[0], centre[2] - B.P[2]);
  const outW = [];
  const clampG = (px, py) => {
    let p = ground(px, py);
    const lim = dC * 1.9;
    if (!p || Math.hypot(p[0] - B.P[0], p[2] - B.P[2]) > lim) {
      const a = ((px / W) * 2 - 1) * B.t * B.aspect;
      const dx = Fx + Rx * a,
        dz = Fz + Rz * a,
        l = Math.hypot(dx, dz);
      p = [B.P[0] + (dx / l) * lim, 0, B.P[2] + (dz / l) * lim];
    }
    return [p[0], p[2]];
  };
  for (const [px, py] of OUTLINE) outW.push(clampG(px, Math.min(py, 740)));
  const last = outW[outW.length - 1],
    first = outW[0];
  outW.push([last[0] - Fx * 8, last[1] - Fz * 8], [first[0] - Fx * 8, first[1] - Fz * 8]);
  const radius = 14;
  const SN = 280,
    sc = (radius * 2) / SN,
    sx0 = centre[0] - radius,
    sz0 = centre[2] - radius,
    SD = new Float32Array(SN * SN);
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) SD[j * SN + i] = polySD(sx0 + i * sc, sz0 + j * sc, outW);
  const sdAt = sdSampler(SN, sc, sx0, sz0, SD);
  const joints = JOINTS.map((J) => ({ ...J, w3: J.p.map(([a, b]) => ground(a, b)).filter(Boolean) })).filter(
    (J) => J.w3.length > 1,
  );
  for (const J of joints) {
    const e = 1.1;
    J.bb = [
      Math.min(...J.w3.map((p) => p[0])) - e,
      Math.min(...J.w3.map((p) => p[2])) - e,
      Math.max(...J.w3.map((p) => p[0])) + e,
      Math.max(...J.w3.map((p) => p[2])) + e,
    ];
    const a = J.w3[0],
      b = J.w3[J.w3.length - 1],
      ex = b[0] - a[0],
      ez = b[2] - a[2];
    const cx = (a[0] + b[0]) / 2 - B.P[0],
      cz = (a[2] + b[2]) / 2 - B.P[2];
    J.far = ex * cz - ez * cx > 0 ? 1 : -1;
  }
  const toW = (o) => {
    const p = ground(o.c[0], o.c[1]);
    return p ? { ...o, x: p[0], z: p[2], R: o.r * mpp(p) } : null;
  };
  const pockets = POCKETS.map(toW).filter(Boolean);
  {
    const R0 = rng(77);
    for (const p of pockets) {
      p.lobes = [];
      const n = p.kind === 'moss' ? 2 : 5;
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
        p.lobes.push({
          c: [p.c[0] + t * p.r * 0.6 + (R0() - 0.5) * p.r * 0.3, p.c[1] + (R0() - 0.5) * p.ry * 0.9],
          r: p.r * (0.35 + R0() * 0.3),
          ry: p.ry * (0.55 + R0() * 0.5),
        });
      }
    }
  }
  const R = rng(4711);
  const inPocket = (p, s = 0.8) => {
    const a = R() * 6.283,
      r = Math.sqrt(R()) * s;
    return ground(p.c[0] + Math.cos(a) * r * p.r, p.c[1] + Math.sin(a) * r * p.ry);
  };
  const spots = [];
  for (const p of pockets) {
    if (p.kind === 'turf')
      for (let i = 0; i < p.n; i++) {
        const t = p.n > 1 ? ((i / (p.n - 1)) * 2 - 1) * 0.6 : 0;
        const g = ground(p.c[0] + (t + (R() - 0.5) * 0.25) * p.r, p.c[1] + (R() - 0.5) * p.ry * 0.8);
        if (g)
          spots.push({
            x: g[0],
            z: g[2],
            R: 0.03 + R() * 0.04,
            kind: 'turf',
            big: i === p.n >> 1 ? 1.25 : 0.75 + R() * 0.35,
          });
      }
    else if (p.kind === 'moss') {
      const n = 1 + ((R() * 2.5) | 0);
      for (let i = 0; i < n; i++) {
        const g = inPocket(p, 0.8);
        if (g) spots.push({ x: g[0], z: g[2], R: p.R * (0.5 + R() * 0.5), kind: 'moss' });
      }
    } else
      for (const l of p.lobes)
        for (let i = 0; i < 2; i++) {
          const g = inPocket(l, 0.7);
          if (g) spots.push({ x: g[0], z: g[2], R: 0.07 + R() * 0.06, kind: 'rust' });
        }
  }
  for (const J of joints)
    if (J.fill === 3)
      for (let i = 0; i < J.w3.length - 1; i++)
        for (let q = 0; q < 2; q++) {
          const a = J.w3[i],
            b = J.w3[i + 1],
            t = R();
          spots.push({ x: mix(a[0], b[0], t), z: mix(a[2], b[2], t), R: 0.06 + R() * 0.05, kind: 'rust' });
        }
  for (const J of joints)
    if (J.fill === 1)
      for (let i = 0; i < J.w3.length - 1; i++)
        if (R() < 0.35) {
          const a = J.w3[i],
            b = J.w3[i + 1],
            t = R();
          spots.push({ x: mix(a[0], b[0], t), z: mix(a[2], b[2], t), R: 0.04 + R() * 0.03, kind: 'turf' });
        }
  const flakes = [];
  const rows = [
    [100, 664, 400, 646, 0.035],
    [130, 671, 410, 655, 0.025],
    [170, 678, 415, 663, 0.015],
    [220, 683, 420, 670, 0.005],
  ];
  for (const [ax, ay, bx, by, up] of rows) {
    let t = R() * 0.05;
    while (t < 1) {
      const size = 0.05 + 0.15 * Math.pow(R(), 1.8),
        px = mix(ax, bx, t),
        py = mix(ay, by, t) + (R() - 0.5) * 6;
      const g = ground(px, py);
      t += (((size * 2) / 0.0075) * (0.6 + R() * 0.7)) / (bx - ax);
      if (!g || sdAt(g[0], g[2]) < 0.05 || R() < 0.15) continue;
      flakes.push({
        x: g[0],
        z: g[2],
        size,
        up: up * (0.6 + R() * 0.8),
        lift: 0.4 + R() * 0.8,
        yaw: Math.atan2(Rz, Rx) + (R() - 0.5) * 0.7,
        seed: (R() * 1e9) | 0,
      });
      const n = 2 + ((R() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const q = ground(px + (R() - 0.5) * size * 300, py + 1 + R() * 5);
        if (!q || sdAt(q[0], q[2]) < 0.05) continue;
        flakes.push({
          x: q[0],
          z: q[2],
          size: 0.02 + 0.06 * Math.pow(R(), 2),
          up: up * 0.5,
          lift: R(),
          yaw: Math.atan2(Rz, Rx) + (R() - 0.5) * 1.6,
          seed: (R() * 1e9) | 0,
        });
      }
    }
  }
  flakes.sort((a, b) => b.size - a.size);
  const state = { B, LIFT, centre, Fx, Fz, radius, SN, sc, sx0, sz0, SD, joints, pockets };
  const apply = heroApply(state, ctl);
  return { apply, state, centre, spots, joints, flakes, radius, fwd: [Fx, Fz] };
}

function sdSampler(SN, sc, sx0, sz0, SD) {
  const sdAt = (x, z) => {
    const a = clamp((x - sx0) / sc, 0, SN - 1.001),
      b = clamp((z - sz0) / sc, 0, SN - 1.001),
      i = a | 0,
      j = b | 0,
      u = a - i,
      w = b - j,
      k = j * SN + i;
    return (SD[k] * (1 - u) + SD[k + 1] * u) * (1 - w) + (SD[k + SN] * (1 - u) + SD[k + SN + 1] * u) * w;
  };
  return sdAt;
}

export function heroApply({ B, LIFT, centre, Fx, Fz, radius, SN, sc, sx0, sz0, SD, joints, pockets }, ctl) {
  const sdAt = sdSampler(SN, sc, sx0, sz0, SD);
  const pr = [0, 0, 0];
  const fell = (o, qx, qy) => {
    const a = (qx - o.c[0]) / o.r,
      b = (qy - o.c[1]) / o.ry;
    return a * a + b * b > 9 ? 3 : Math.sqrt(a * a + b * b);
  };
  const bands = (list, lim) => {
    const B = [],
      lo = -4096,
      st = 16,
      nb = 512;
    for (let b = 0; b < nb; b++) {
      const y0 = lo + b * st,
        y1 = y0 + st;
      B.push(
        list.filter((o) => {
          const e = Math.abs(o.ry) * (lim + 0.01) + 1;
          return o.c[1] + e >= y0 && o.c[1] - e <= y1;
        }),
      );
    }
    return (y) => {
      const b = Math.floor((y - lo) / st);
      return b >= 0 && b < nb ? B[b] : list;
    };
  };
  const pocketsAt = bands(pockets, 2.0),
    tonesAt = bands(TONES, 2.2);
  function apply(x, z, o, base) {
    const ddx = x - centre[0],
      ddz = z - centre[2],
      dc2 = ddx * ddx + ddz * ddz;
    if (dc2 > radius * radius) return;
    const wgt = 1 - ss(radius * 0.6, radius, Math.sqrt(dc2));
    const sd0 = sdAt(x, z);
    const front = ss(-1, 1.5, (x - B.P[0]) * Fx + (z - B.P[2]) * Fz + 1.5);
    const k = wgt * front;
    if (k <= 0) return;
    project(B, x, base + LIFT * 0.5, z, pr);
    if (pr[2] < 0.5) pr[1] = 10;
    const qx = pr[0] * W,
      qy = pr[1] * Hh;
    const n1 = vnoise(x * 1.7, z * 1.7, 11) - 0.5,
      n3 = vnoise(x * 0.6, z * 0.6, 13) - 0.5;
    const lim = ctl.at(ctl.lim, x, z);
    o.path = mix(o.path, o.path * 0.15, k);
    if (pr[1] < 2) o.dry = mix(o.dry, o.dry * 0.5, k * ss(780, 900, qx));
    if (sd0 < -6.5) {
      o.h = mix(o.h, base + clamp(-0.04 + 0.03 * n3 + 0.012 * n1, -lim, lim), k);
      return;
    }
    const n2 = vnoise(x * 6, z * 6, 12) - 0.5,
      n4 = vnoise(x * 3.1, z * 3.1, 14) - 0.5,
      n5 = vnoise(x * 14, z * 14, 15) - 0.5;
    const sd = sd0 + n1 * 0.3 + n2 * 0.12;
    let field = clamp(sd * 0.5, -0.5, 0.5);
    let hgt = LIFT - 0.1 * (1 - ss(-0.4, 0.8, sd)) + 0.03 * n3 + 0.012 * n1;
    let moss = 0,
      rust = ss(0.2, 0.06, Math.abs(sd + 0.02)) * ss(-0.05, 0.2, n1 + n3 * 0.6 + n4 * 0.5),
      tone = 0.5 + n3 * 0.15 + n1 * 0.12 + n4 * 0.08;
    let cut = 0,
      stp = 0;
    const wx = x + n2 * 0.05 + n1 * 0.12,
      wz = z + n2 * 0.05 - n1 * 0.1;
    for (let q = 0; q < joints.length; q++) {
      const J = joints[q],
        bb = J.bb;
      if (wx < bb[0] || wz < bb[1] || wx > bb[2] || wz > bb[3]) continue;
      let d = 1e9,
        side = 0;
      const P = J.w3;
      const thin = J.w < 0.02,
        jx = thin ? x + n2 * 0.03 + n4 * 0.03 : wx,
        jz = thin ? z - n2 * 0.03 + n4 * 0.03 : wz;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0],
          az = P[i][2],
          ex = P[i + 1][0] - ax,
          ez = P[i + 1][2] - az;
        let t = ((jx - ax) * ex + (jz - az) * ez) / (ex * ex + ez * ez || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ux = jx - ax - ex * t,
          uz = jz - az - ez * t,
          e = Math.sqrt(ux * ux + uz * uz);
        if (e < d) {
          d = e;
          side = (ex * (jz - az) - ez * (jx - ax)) * J.far;
        }
      }
      if (d > 1.0) continue;
      const tap = ss(
        0,
        0.6,
        Math.min(Math.hypot(wx - P[0][0], wz - P[0][2]), Math.hypot(wx - P[P.length - 1][0], wz - P[P.length - 1][2])),
      );
      if (J.fill === 3) {
        const rw = J.w * (0.5 + 0.5 * tap) * (1.1 + n4 * 1.4 + n1 * 1.0);
        rust = Math.max(
          rust,
          (1 - ss(rw * 0.5, rw * 1.6 + 0.03, d + n2 * 0.06 + n5 * 0.04)) * ss(-0.35, -0.1, n4 + n1),
        );
        continue;
      }
      const w = J.w * (0.3 + 0.7 * tap) * (1 + n4 * 1.2);
      const c = 1 - ss(w * 0.4, w * 1.3 + 0.04, d);
      cut = Math.max(cut, c * J.d * (0.4 + 0.6 * tap));
      if (J.step) stp += (side > 0 ? 0.5 : -0.5) * J.step * tap * (1 - ss(0.1, 0.9, d));
      hgt -= 0.015 * (1 - ss(0, w * 4 + 0.2, d));
      if (J.fill === 1) {
        field = Math.min(field, (d - w * 1.1 + n5 * 0.04) * 2.0);
        rust = Math.max(
          rust,
          (1 - ss(w * 0.8, w * 2 + 0.03, d + n2 * 0.06 + n5 * 0.05)) * ss(-0.2, 0.15, n1 + n4 * 0.6),
        );
      } else if (J.fill === 2) {
        rust = Math.max(rust, (1 - ss(w, w * 2.2, d)) * ss(-0.3, 0.1, n1 + n4 * 0.5));
        field = Math.min(field, (d - w * 0.7) * 2.5);
      } else if (thin) tone -= (0.45 + n4 * 0.3) * (1 - ss(w * 0.4, w + 0.025, d));
      else {
        tone -= 0.5 * (1 - ss(w * 0.6, w * 1.6 + 0.03, d));
      }
    }
    const pk = pocketsAt(qy);
    for (let c = 0; c < pk.length; c++) {
      const p = pk[c];
      const e0 = fell(p, qx, qy);
      if (e0 > 2.0) continue;
      let e = 3;
      for (let a = 0; a < p.lobes.length; a++) {
        const q = fell(p.lobes[a], qx, qy);
        if (q < e) e = q;
      }
      e += n2 * 0.6 + n4 * 0.5 + n5 * 0.45;
      if (p.kind === 'turf') {
        field = Math.min(field, (e - 0.85) * 0.45);
        rust = Math.max(rust, 0.8 * (1 - ss(0.8, 1.15, e)) * ss(0.0, 0.25, n1 + n4 * 0.5));
        cut = Math.max(cut, 0.05 * (1 - ss(0.5, 1.3, e)));
      } else if (p.kind === 'rust') {
        rust = Math.max(rust, 1 - ss(0.6, 1.3, e));
        field = Math.min(field, (e - 0.5) * 0.45);
      } else moss = Math.max(moss, 0.55 * (1 - ss(0.3, 1.0, e + n2 * 0.6)));
    }
    const tz = tonesAt(qy);
    for (let c = 0; c < tz.length; c++) {
      const t = tz[c],
        e0 = fell(t, qx, qy);
      if (e0 > 2.2) continue;
      const e = e0 + n1 * 0.45 + n4 * 0.4 + n2 * 0.2;
      if (e < 1.4) tone += t.d * (1 - ss(0.5, 1.35, e));
    }
    const b0 = fell(BROKEN, qx, qy);
    if (b0 < 2) {
      const brk = 1 - ss(0.5, 1.1, b0 + n1 * 0.4);
      hgt -= 0.04 * brk;
      tone -= 0.15 * brk * ss(-0.1, 0.2, n4);
    }
    const target = base + clamp(hgt + stp - cut, -lim, lim);
    o.h = mix(o.h, target, k);
    const near = 1 - ss(2.5, 6, -sd);
    o.rock = mix(o.rock, field, k * (sd > 0 ? 1 : near));
    const kk = k * near;
    o.tone = mix(o.tone, sat(tone), kk);
    o.moss = mix(o.moss, moss, kk);
    o.rust = mix(o.rust, sat(rust), kk);
    o.soil *= 1 - kk;
    if (sd > -0.2) o.dry = mix(o.dry, sat(0.9 + n1 * 0.4), k * ss(-0.2, 0.05, sd));
  }
  return apply;
}
