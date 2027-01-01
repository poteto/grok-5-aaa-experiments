import {
  L,
  Y0,
  SUN_DIR,
  X,
  scale,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  hash,
  noise,
  fbm,
  vary,
  qd,
  tr,
  bx,
  chb,
  bar,
  turn,
  surf,
  piece,
  paint,
  horizon,
  EYE,
  headroom,
} from './arch-outside-core.js';
export const BRICK = [0.155, 0.072, 0.048],
  STONE = [0.27, 0.245, 0.205];

export function run(a, b, y = 0) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz),
    ux = dx / l,
    uz = dz / l;
  return {
    l,
    yaw: Math.atan2(-uz, ux),
    xf: X.basis([ux, 0, uz], [0, 1, 0], [-uz, 0, ux], [a[0], y, a[1]]),
    at: (s, d = 0) => [a[0] + ux * s - uz * d, a[1] + uz * s + ux * d],
  };
}

function panel(m, x0, x1, y0, y1, z, s = 1, du = 2, rows) {
  const n = Math.max(1, Math.ceil((x1 - x0) / du));
  surf(
    m,
    n,
    rows.length - 1,
    (u, v, i, j) => {
      const x = mix(x0, x1, s > 0 ? u : 1 - u),
        y = rows[j];
      return [x, y, z, x, y, 0, 0, s];
    },
    false,
    false,
  );
}

export function wall(O, a, b, h, o = {}) {
  const B = O.get('brick'),
    S = O.get('stone'),
    F = run(a, b, Y0),
    t = (o.t ?? 0.36) / 2,
    r = O.r,
    y = 0;
  const foot = o.foot ?? -0.8,
    bc = BRICK,
    cc = STONE,
    fine = o.fine ?? 1,
    face = o.face ?? 0;
  O.at([B, S], F.xf, () => {
    piece(B, bc, r);
    const rows = y + h > 1.2 ? [foot, 0.6, y + h] : [foot, y + h];
    panel(B, 0, F.l, foot, y + h, t, 1, face < 0 ? 8 : 3, rows);
    panel(B, 0, F.l, foot, y + h, -t, -1, face > 0 ? 8 : 3, rows);
    for (const [x, s] of [
      [0, -1],
      [F.l, 1],
    ])
      qd(B, [x, foot, -t], [x, foot, t], [x, y + h, t], [x, y + h, -t], [s, 0, 0]);
    const seg = fine ? 1.6 : 6,
      n = Math.max(1, Math.round(F.l / seg)),
      e = t + 0.05;
    for (let i = 0; i < n; i++) {
      const u0 = (F.l * i) / n,
        u1 = (F.l * (i + 1)) / n,
        k = r.range(-0.006, 0.006);
      piece(S, vary(cc, r, 0.1, 0.04), r, 0.15, 0.25);
      const Y = y + h + k;
      coping(S, u0, u1, Y, e, i === 0, i === n - 1);
    }
    const bay = o.bay ?? 4.5;
    if (bay) {
      const nb = Math.max(1, Math.round(F.l / bay));
      for (let i = 1; i < nb; i++) {
        const u = clamp((F.l * i) / nb, 0.25, F.l - 0.25);
        for (const s of [1, -1]) {
          if (face && s !== face) continue;
          piece(B, vary(bc, r, 0.05), r);
          const d0 = s * t,
            d1 = s * (t + 0.16);
          bx(B, u - 0.25, foot, Math.min(d0, d1), u + 0.25, y + h - 0.45, Math.max(d0, d1), s > 0 ? 'yYz' : 'yYZ');
          piece(S, vary(cc, r, 0.08), r, 0.15, 0.3);
          qd(
            S,
            [u - 0.28, y + h - 0.45, s * (t + 0.19)],
            [u + 0.28, y + h - 0.45, s * (t + 0.19)],
            [u + 0.28, y + h - 0.25, d0],
            [u - 0.28, y + h - 0.25, d0],
            [0, 1, s],
          );
          qd(
            S,
            [u - 0.28, y + h - 0.53, s * (t + 0.19)],
            [u + 0.28, y + h - 0.53, s * (t + 0.19)],
            [u + 0.28, y + h - 0.45, s * (t + 0.19)],
            [u - 0.28, y + h - 0.45, s * (t + 0.19)],
            [0, 0, s],
          );
          for (const w of [-0.28, 0.28])
            qd(
              S,
              [u + w, y + h - 0.53, d0],
              [u + w, y + h - 0.53, s * (t + 0.19)],
              [u + w, y + h - 0.45, s * (t + 0.19)],
              [u + w, y + h - 0.25, d0],
              [w, 0, 0],
            );
        }
      }
    }
  });
  const c = F.at(F.l / 2);
  O.sh.box(c[0], c[1], F.l / 2, t, h, F.yaw);
  return F;
}
function coping(S, u0, u1, Y, e, c0, c1) {
  const P = [
    [e, -0.03],
    [e, 0.07],
    [0, 0.16],
    [-e, 0.07],
    [-e, -0.03],
  ];
  for (let i = 0; i < 4; i++) {
    const a = P[i],
      b = P[i + 1];
    const n = [0, a[0] - b[0], b[1] - a[1]];
    qd(S, [u0, Y + a[1], a[0]], [u1, Y + a[1], a[0]], [u1, Y + b[1], b[0]], [u0, Y + b[1], b[0]], n);
  }
  qd(S, [u0, Y - 0.03, e], [u1, Y - 0.03, e], [u1, Y - 0.03, e - 0.05], [u0, Y - 0.03, e - 0.05], [0, -1, 0]);
  qd(S, [u0, Y - 0.03, -e], [u1, Y - 0.03, -e], [u1, Y - 0.03, -e + 0.05], [u0, Y - 0.03, -e + 0.05], [0, -1, 0]);
  for (const [x, s, on] of [
    [u0, -1, c0],
    [u1, 1, c1],
  ])
    if (on) {
      qd(S, [x, Y - 0.03, -e], [x, Y - 0.03, e], [x, Y + 0.07, e], [x, Y + 0.07, -e], [s, 0, 0]);
      tr(S, [x, Y + 0.07, -e], [x, Y + 0.07, e], [x, Y + 0.16, 0], [s, 0, 0]);
    }
}

export function estateWall(O, northTo, southTo, h = 3.4, o = {}) {
  const x = L.x0 - 0.25,
    zA = L.wz0 - 0.3,
    zB = L.z1 + 0.3;
  for (const [z, s, to] of [
    [zA, -1, northTo],
    [zB, 1, southTo],
  ]) {
    const steps = [
      [0, 1.3, L.wallTop - 1.6],
      [1.3, 2.6, L.wallTop - 3.0],
      [2.6, Math.abs(to - z), h],
    ];
    for (const [a, b, hh] of steps) {
      if (b <= a) continue;
      const p = [x, z + s * a],
        q = [x, z + s * b];
      wall(O, s > 0 ? p : q, s > 0 ? q : p, Math.max(hh, h), {
        t: 0.5,
        bay: b - a > 5 ? 4.5 : 0,
        face: -1,
        fine: o.fine ?? 0,
        foot: o.foot,
      });
    }
  }
}

export function urn(S, x, y, z, s = 1, seg = 14) {
  const P = [
    [0.2, 0],
    [0.2, 0.06, 1],
    [0.13, 0.09],
    [0.08, 0.15],
    [0.13, 0.19],
    [0.12, 0.22, 1],
    [0.26, 0.32],
    [0.31, 0.43],
    [0.28, 0.52],
    [0.27, 0.62],
    [0.34, 0.7, 1],
    [0.35, 0.74, 1],
    [0.3, 0.75, 1],
    [0.25, 0.68],
    [0, 0.68],
  ];
  if (seg < 10) {
    turn(
      S,
      x,
      y,
      z,
      [
        [0.2, 0],
        [0.1, 0.15],
        [0.31, 0.42],
        [0.27, 0.6],
        [0.35, 0.72],
        [0, 0.72],
      ].map(([a, b]) => [a * s, b * s]),
      seg,
    );
    return;
  }
  chb(S, x - 0.22 * s, y, z - 0.22 * s, x + 0.22 * s, y + 0.07 * s, z + 0.22 * s, 0.015);
  turn(
    S,
    x,
    y + 0.06 * s,
    z,
    P.map(([a, b, c]) => [a * s, b * s, c]),
    seg,
    {
      bump: seg >= 14 ? (a, py) => (py > 0.25 * s && py < 0.5 * s ? 1 + 0.05 * Math.cos((a * seg) / 2) : 1) : undefined,
      fn: (i, py, m) => {
        m.ao = i > 11 ? 0.6 : 1;
      },
    },
  );
  S.ao = 1;
  for (const d of [1, -1]) {
    const p = (a, b) => [x + d * a * s, y + (b + 0.06) * s, z];
    bar(S, p(0.27, 0.45), p(0.42, 0.56), 0.05 * s, 0.05 * s, [0, 0, 1], 3);
    bar(S, p(0.42, 0.56), p(0.4, 0.7), 0.05 * s, 0.05 * s, [0, 0, 1], 3);
    bar(S, p(0.4, 0.7), p(0.3, 0.71), 0.05 * s, 0.05 * s, [0, 0, 1], 3);
  }
}

export function gatePier(O, body, S, x, g, z, w = 0.8, h = 2.6, col = BRICK) {
  const a = w / 2;
  piece(body, col, O.r);
  bx(body, x - a, g - 0.6, z - a, x + a, g + h, z + a, 'yY');
  piece(S, STONE, O.r, 0.1, 0.2);
  chb(S, x - a - 0.06, g - 0.6, z - a - 0.06, x + a + 0.06, g + 0.4, z + a + 0.06);
  for (let y = 0.8; y < h - 0.3; y += 0.55)
    bx(S, x - a - 0.025, g + y, z - a - 0.025, x + a + 0.025, g + y + 0.2, z + a + 0.025);
  bx(S, x - a - 0.05, g + h, z - a - 0.05, x + a + 0.05, g + h + 0.1, z + a + 0.05, '');
  chb(S, x - a - 0.12, g + h + 0.1, z - a - 0.12, x + a + 0.12, g + h + 0.26, z + a + 0.12, 0.04);
  qd(
    S,
    [x - a - 0.12, g + h + 0.1, z - a - 0.12],
    [x + a + 0.12, g + h + 0.1, z - a - 0.12],
    [x + a + 0.12, g + h + 0.1, z + a + 0.12],
    [x - a - 0.12, g + h + 0.1, z + a + 0.12],
    [0, -1, 0],
  );
  O.sh.box(x, z, a, a, h);
  return g + h + 0.26;
}

export function gatedWall(O, M, a, b, h, at, gw = 1.4) {
  const F = run(a, b, Y0),
    B = O.get('brick'),
    S = O.get('stone');
  wall(O, a, F.at(at - gw - 0.4), h, { face: 1 });
  wall(O, F.at(at + gw + 0.4), b, h, { face: 1 });
  for (const s of [-1, 1]) {
    const p = F.at(at + s * (gw + 0.4)),
      t = gatePier(O, B, S, p[0], Y0, p[1], 0.8, Math.max(2.5, h + 0.5));
    piece(S, STONE, O.r, 0.1, 0.25);
    urn(S, p[0], t, p[1], 0.95, 16);
  }
  M.xf = F.xf;
  ironGate(M, at - gw, at + gw, 2.4);
  M.xf = null;
}

export function ironGate(M, u0, u1, h, col = [0.02, 0.024, 0.022]) {
  piece(M, col);
  const n = Math.round((u1 - u0) / 0.14);
  for (let i = 0; i <= n; i++) {
    const u = mix(u0, u1, i / n),
      t = Math.abs((i / n) * 2 - 1),
      top = h * (0.75 + 0.25 * (1 - t) ** 2) + (i % 2) * 0.06;
    bar(M, [u, 0.05, 0], [u, top, 0], i % n === 0 || i === n >> 1 ? 0.07 : 0.03, 0.03, [0, 0, 1], 3);
    tr(M, [u - 0.04, top - 0.02, 0], [u + 0.04, top - 0.02, 0], [u, top + 0.12, 0], [0, 0, 1]);
    tr(M, [u - 0.04, top - 0.02, -0.001], [u + 0.04, top - 0.02, -0.001], [u, top + 0.12, -0.001], [0, 0, -1]);
  }
  for (const y of [0.15, 0.5, h * 0.7]) bx(M, u0, y, -0.025, u1, y + 0.05, 0.025, '');
}

export function ridge(M, o) {
  M.painted = true;
  const { R, a0, a1, crest, air, seed = 1, base = -20, trees = 0 } = o,
    step = o.step ?? 1.2,
    n = Math.ceil((a1 - a0) / step);
  const C = [EYE[0], EYE[2]],
    dark = o.tone || [0.55, 0.62, 0.42];
  const pos = (az, rr) => {
    const a = (az * Math.PI) / 180;
    return [C[0] + Math.sin(a) * rr, C[1] - Math.cos(a) * rr];
  };
  const top = [];
  const rows = [0, 0.45, 0.7, 0.86, 1];
  for (let i = 0; i <= n; i++) {
    const az = mix(a0, a1, i / n),
      [x, z] = pos(az, R),
      u = (az * R * Math.PI) / 180;
    let y = crest(az) + (fbm(u * 0.012, seed, seed, 3) - 0.5) * (o.rough ?? 8);
    if (trees) {
      const g = ss(0.3, 0.55, noise(u * 0.02, 7, seed) + (o.cover ?? 0.2));
      const ph = i / 3 + noise(u * 0.03, 1, seed) * 3,
        cell = Math.floor(ph),
        f = ph - cell;
      y += trees * g * (0.5 + (0.4 + hash(cell, seed, 3)) * Math.sin(f * Math.PI));
    }
    if (a1 - a0 < 360) y = mix(base, y, ss(0, 8, Math.min(i, n - i) * step));
    top.push(Math.min(y, headroom(x, z, 0)));
  }
  const depth = o.depth ?? 60;
  surf(
    M,
    n,
    rows.length - 1,
    (u, v, i, j) => {
      const az = mix(a0, a1, i / n),
        t = rows[j],
        rr = R - depth * (1 - t) + (noise(az * 0.2, j, seed) - 0.5) * depth * 0.5 * (1 - t),
        [x, z] = pos(az, rr),
        um = az * R * 0.01745;
      const y = mix(base, top[i], t),
        a = (az * Math.PI) / 180,
        nn = norm([-Math.sin(a) * 0.45 + SUN_DIR[0] * 0.35, 0.85, Math.cos(a) * 0.45 + SUN_DIR[2] * 0.35]);
      const slope = (top[Math.min(n, i + 3)] - top[Math.max(0, i - 3)]) / (6 * step * R * 0.01745);
      const tang = [Math.cos(a), 0, Math.sin(a)],
        lit = clamp(
          0.9 -
            slope * 2.5 * (tang[0] * SUN_DIR[0] + tang[2] * SUN_DIR[2]) +
            (fbm(um * 0.03, t * 3, seed + 5, 3) - 0.5) * 1.1,
          0.45,
          1.5,
        );
      const wd = o.wood ? ss(0.47, 0.6, fbm(um * 0.018, t * 2.2, seed + 9, 2) + (t - 0.7) * 0.3) : 0;
      const land = scale(o.wood ? mix3(dark, o.wood, wd) : dark, lit * (0.88 + 0.24 * hash(i, j, seed)));
      const sky = horizon(x, z),
        k = clamp(air + (o.mist ?? 0.25) * (1 - t) ** 1.5, 0, 0.97);
      M.col = paint(mix3(land, scale(sky, o.skyK ?? 0.85), k), nn);
      M.ao = 1;
      M.ex = [0, 0, 0, 0.3];
      M.wind = [0, 0, 0, 0];
      return [x, y, z, um, y, ...nn];
    },
    false,
    false,
  );
}
