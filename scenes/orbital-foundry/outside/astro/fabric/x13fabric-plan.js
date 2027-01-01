const TAU = Math.PI * 2;
/*                                                                                 */
export const EXTRA = { boot: [0, -0.12, 0.45, 0.24], scye: [0, 0.05, 0.82, 0.13] };
const wav = (f, t) => (f.wa ? f.wa * (Math.sin(t * f.k1 + f.p1) + 0.45 * Math.sin(t * f.k2 + f.p2)) : 0);
/*                                                                                */
function trace(f, C) {
  const p = [];
  if (f.shape === 'ring') {
    const n = 160;
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * C;
      p.push([u, f.at + wav(f, u)]);
    }
  } else if (f.shape === 'line')
    for (let i = 0; i <= 24; i++) {
      const v = f.v0 + ((f.v1 - f.v0) * i) / 24,
        s = v - f.v0;
      p.push([f.at + f.sl * s + f.cu * s * s + wav(f, v), v]);
    }
  else if (f.shape === 'arc') {
    const a0 = Math.asin(Math.max(-1, Math.min(1, (f.top - f.cv) / f.rad))),
      a1 = Math.PI - a0,
      sw = TAU - (a1 - a0);
    for (let i = 0; i <= 64; i++) {
      const a = a1 + (i / 64) * sw;
      p.push([f.cu + Math.cos(a) * f.rad, f.cv + Math.sin(a) * f.rad]);
    }
  }
  return p;
}

const sideOf = (f) => (f.shape === 'ring' ? f.dir : f.shape === 'line' ? -f.dir : -f.dir);
export function sewn(L, lay) {
  const { role, side, C, b0, b1, J } = lay,
    sg = side ? -1 : 1,
    out = [];
  const U = (a) => ((((a / TAU) % 1) + 1) % 1) * C;
  const add = (kind, o) => out.push({ kind, ...o });
  for (const f of lay.feats) {
    if (
      !['ring', 'line', 'arc'].includes(f.shape) ||
      f.name === 'collar' ||
      (role === 'arm' && f.name === 'bearing-top')
    )
      continue;
    const path = trace(f, C),
      s = sideOf(f);
    if (f.kind === 'seam' && f.shape !== 'line')
      add('seam', { path, s, w: f.width, h: 0.0012, closed: f.shape === 'ring', pk: 0.6 });
    else if (f.kind === 'hem')
      add('hem', { path, s, w: Math.min(f.width, 0.03), h: 0.0012, closed: f.shape === 'ring', pk: 0.9 });
  }
  const ring = (v) => [
    [0, v],
    [C / 2, v],
    [C, v],
  ];
  if (role === 'torso') {
    const T = L.torso,
      y0 = b0;
    const P = (x, y) => [U(-T.u0 * T.dir) + x * T.dir, y];
    const M = (k, pts) => pts.map(([x, y]) => P(k * x, y));
    const S = (k) => k * T.dir;
    add('flap', {
      path: M(1, [
        [-0.4, y0 + 0.05],
        [0, y0 + 0.05],
        [0.4, y0 + 0.05],
      ]),
      s: T.dir,
      w: 0.075,
      h: 0.0035,
      rows: 2,
      mid: true,
      pk: 1,
    });
    add('flap', {
      path: M(1, [
        [0.105, y0 + 0.135],
        [0.108, y0 + 0.045],
      ]),
      s: T.dir,
      w: 0.04,
      h: 0.0028,
      rows: 1,
      pk: 0.6,
    });
    add('flap', { path: ring(0.5), s: 1, w: 0.022, h: 0.0026, rows: 2, pk: 1.2, closed: true });
    add('flap', {
      path: M(1, [
        [0.015, 0.45],
        [0.07, 0.442],
        [0.125, 0.425],
      ]),
      s: T.dir,
      w: 0.035,
      h: 0.0042,
      rows: 2,
      pk: 1,
      shade: 1.6,
    });
    add('zip', {
      path: M(-1, [
        [0.025, 0.478],
        [0.06, 0.465],
        [0.095, 0.44],
      ]),
      s: -T.dir,
      w: 0.026,
      h: 0.0035,
    });
    add('flap', {
      path: M(-1, [
        [0.16, 0.42],
        [0.18, 0.35],
      ]),
      s: -T.dir,
      w: 0.032,
      h: 0.0035,
      rows: 1,
      pk: 1,
    });
    add('flap', {
      path: M(1, [
        [0.15, 0.48],
        [0.17, 0.41],
        [0.19, 0.33],
      ]),
      s: T.dir,
      w: 0.035,
      h: 0.004,
      rows: 2,
      pk: 1,
      shade: 1.5,
    });
    for (const k of [-1, 1]) {
      add('seam', {
        path: M(k, [
          [0.07, 0.535],
          [0.105, 0.47],
          [0.125, 0.4],
          [0.15, 0.33],
          [0.2, 0.285],
          [0.27, 0.262],
        ]),
        s: S(k),
        w: 0.014,
        h: 0.0026,
        pk: 1.3,
      });
      add('zip', {
        path: M(k, [
          [0.385, 0.47],
          [0.39, 0.36],
          [0.38, y0 + 0.14],
        ]),
        s: S(k),
        w: 0.03,
        h: 0.0035,
      });
      add('web', {
        path: M(k, [
          [0.165, y0 + 0.125],
          [0.168, y0 + 0.035],
        ]),
        w: 0.025,
        h: 0.003,
        tab: true,
      });
      add('rub', { at: P(k * 0.17, y0 + 0.08), r: [0.05, 0.035], a: 0.3 * k, n: 7, g: 0.8 });
      add('rub', { at: P(k * 0.27, 0.28), r: [0.05, 0.03], a: 0.4, n: 5, g: 0.6 });
    }
    const pulls = [
      [0.12, 0.29, 0.5, 0.11, 0.0034, 0.15],
      [0.13, 0.31, 0.95, 0.08, 0.0026, -0.1],
      [0.11, 0.43, 0.7, 0.09, 0.003, 0.12],
      [0.1, 0.42, 0.2, 0.1, 0.0032, 0.15],
      [-0.085, 0.44, 2.9, 0.08, 0.0028, -0.15],
      [0.17, 0.25, 1.1, 0.07, 0.0024, 0.1],
      [0.26, 0.27, 2.2, 0.1, 0.0032, -0.15],
      [0.3, 0.28, 1.2, 0.08, 0.0024, 0.1],
      [-0.12, 0.285, 2.75, 0.13, 0.0038, -0.12],
      [-0.125, 0.3, 2.3, 0.07, 0.0024, 0.1],
      [-0.1, 0.44, 2.0, 0.08, 0.0028, -0.1],
      [-0.16, 0.25, 1.9, 0.09, 0.0028, 0.15],
      [-0.27, 0.27, 0.8, 0.12, 0.0034, 0.12],
      [-0.31, 0.27, 2.1, 0.06, 0.0022, 0],
      [0.02, 0.27, 0.25, 0.1, 0.0026, 0.1],
      [-0.03, 0.265, 2.95, 0.08, 0.0022, -0.1],
    ];
    for (const [x, y, a, len, h, bend] of pulls)
      add('pull', { at: P(x, y), a: T.dir > 0 ? a : Math.PI - a, len, h, bend: bend * T.dir, w: 0.008 });
  } else if (role === 'arm') {
    const A = L.arm,
      o = U((sg * Math.PI) / 2),
      B = A.bearing,
      E = A.end;
    const P = (x, y) => [o + sg * x, y];
    const M = (pts) => pts.map(([x, y]) => P(x, y));
    const ang = (a) => (sg > 0 ? a : Math.PI - a);
    add('flap', { path: ring(B - 0.012), s: -1, w: 0.022, h: 0.0022, rows: 1, pk: 1.4, closed: true });
    add('flap', {
      path: M([
        [-0.18, -0.04],
        [-0.07, -0.012],
        [0.03, 0.004],
        [0.17, -0.02],
      ]),
      s: -sg,
      w: 0.05,
      h: 0.0055,
      rows: 1,
      pk: 0.8,
      shade: 2.2,
    });
    add('flap', {
      path: M([
        [0.085, 0.0],
        [0.08, 0.06],
        [0.085, 0.125],
      ]),
      s: -sg,
      w: 0.045,
      h: 0.0055,
      rows: 1,
      pk: 0.8,
      shade: 2.2,
    });
    add('flap', { path: ring(b0), s: 1, w: 0.035, h: 0.005, rows: 1, pk: 0.8, closed: true, shade: 2 });
    add('hem', { path: ring(E - 0.03), s: 1, w: 0.016, h: 0.0018, closed: true, pk: 1 });
    const pulls = side
      ? [
          [0.05, 0.1, -0.6, 0.07, 0.0026, 0.15],
          [-0.05, 0.1, -2.7, 0.06, 0.0022, -0.1],
          [0.06, 0.165, -1.9, 0.05, 0.002, 0.1],
          [-0.02, -0.05, -0.3, 0.09, 0.0028, 0.1],
        ]
      : [
          [0.052, 0.098, -0.9, 0.08, 0.003, 0.15],
          [0.055, 0.07, -0.2, 0.06, 0.0022, -0.12],
          [-0.05, 0.03, -2.4, 0.06, 0.0024, 0.1],
          [0.06, 0.165, -1.2, 0.05, 0.0022, 0.1],
          [0.03, -0.055, 3.0, 0.1, 0.003, 0.12],
          [0.06, -0.05, 0.25, 0.07, 0.0024, -0.1],
        ];
    for (const [x, y, a, len, h, bend] of pulls)
      add('pull', { at: P(x, y), a: ang(a), len, h, bend: bend * sg, w: 0.007 });
    const back = U(A.crook + Math.PI);
    add('rub', { at: [back - sg * 0.05, E - 0.05], r: [0.08, 0.03], a: 0.2, n: 9, g: 0.9 });
    add('rub', { at: [back + sg * 0.02, J + 0.02], r: [0.06, 0.04], a: 0.4, n: 7, g: 0.7 });
    add('keep', { rect: lay.patches[0]?.rect, round: lay.patches[0]?.round });
  } else if (role === 'leg') {
    const G = L.leg,
      fr = U(G.crook + Math.PI),
      hem = G.hem;
    const P = (x, y) => [fr + sg * x, y];
    const M = (pts) => pts.map(([x, y]) => P(x, y));
    const ang = (a) => (sg > 0 ? a : Math.PI - a);
    add('flap', { path: ring(0.2), s: -1, w: 0.055, h: 0.006, rows: 1, pk: 0.8, closed: true, shade: 2.2 });
    add('flap', { path: ring(b0 + 0.006), s: -1, w: 0.055, h: 0.0065, rows: 1, pk: 0.8, closed: true, shade: 2.6 });
    add('web', { path: ring(b0 + 0.055), w: 0.04, h: 0.006, closed: true, tone: 1.0 });
    add('flap', {
      path: M([
        [-0.2, J - 0.02],
        [-0.06, J + 0.02],
        [0.08, J + 0.03],
        [0.24, J - 0.01],
      ]),
      s: -sg,
      w: 0.05,
      h: 0.007,
      rows: 1,
      pk: 0.6,
      shade: 3,
    });
    add('flap', { path: ring(b1 + 0.004), s: -1, w: 0.05, h: 0.0065, rows: 1, pk: 0.8, closed: true, shade: 2.6 });
    add('flap', {
      path: M([
        [0.07, b1 + 0.01],
        [0.085, 0.66],
        [0.09, hem - 0.08],
      ]),
      s: -sg,
      w: 0.055,
      h: 0.006,
      rows: 1,
      pk: 0.6,
      shade: 2,
    });
    add('web', { path: ring(hem - 0.06), w: 0.036, h: 0.005, closed: true, tone: 0.7 });
    const pulls = side
      ? [
          [0.2, 0.06, -2.6, 0.1, 0.0034, 0.15],
          [0.29, 0.14, 0.4, 0.07, 0.0026, -0.1],
          [-0.16, 0.03, 0.5, 0.14, 0.0036, 0.12],
          [0.17, 0.4, 2.7, 0.1, 0.0028, 0.15],
          [0.07, 0.63, 0.5, 0.09, 0.003, -0.1],
          [-0.1, 0.68, 2.9, 0.08, 0.0026, 0.1],
        ]
      : [
          [0.2, 0.13, 2.8, 0.11, 0.0034, -0.12],
          [0.3, 0.06, -0.5, 0.08, 0.0026, 0.1],
          [-0.17, 0.05, 0.35, 0.12, 0.0034, 0.15],
          [-0.15, 0.08, 0.7, 0.07, 0.0024, 0],
          [0.17, 0.47, 2.75, 0.11, 0.003, -0.15],
          [0.09, 0.68, -0.3, 0.08, 0.0028, 0.12],
          [-0.1, 0.64, 2.6, 0.1, 0.003, 0.1],
        ];
    for (const [x, y, a, len, h, bend] of pulls)
      add('pull', { at: P(x, y), a: ang(a), len, h, bend: bend * sg, w: 0.011 });
    add('rub', { at: P(0.03, J + 0.01), r: [0.08, 0.06], a: 0.3 * sg, n: 12, g: 1 });
    add('rub', { at: P(0.05, J + 0.2), r: [0.06, 0.05], a: 0.5, n: 7, g: 0.8 });
    add('rub', { at: P(0.08, hem - 0.02), r: [0.16, 0.025], a: 0.1, n: 10, g: 0.9 });
  } else if (role === 'brief') {
    const P = (x, y) => [x, y];
    add('flap', { path: ring(0.2), s: -1, w: 0.04, h: 0.005, rows: 2, pk: 1.2, closed: true, shade: 1.8 });
    for (const k of [-1, 1]) {
      add('web', { path: [P(k * 0.16, b0 + 0.01), P(k * 0.165, b0 + 0.1)], w: 0.026, h: 0.003, tab: true });
      add('pull', {
        at: P(k * 0.165, b0 + 0.1),
        a: k > 0 ? 0.7 : 2.2,
        len: k > 0 ? 0.12 : 0.09,
        h: 0.003,
        bend: 0.15,
        w: 0.01,
      });
      add('pull', {
        at: P(k * 0.16, b0 + 0.1),
        a: k > 0 ? 1.5 : 1.7,
        len: k > 0 ? 0.07 : 0.1,
        h: 0.0024,
        bend: -0.1,
        w: 0.009,
      });
      add('rub', { at: P(k * 0.16, 0.1), r: [0.06, 0.04], a: 0.4 * k, n: 6, g: 0.8 });
    }
  } else if (role === 'boot') {
    const P = (x, y) => [0.225 + x, y];
    for (const k of [-1, 1]) {
      add('seam', {
        path: [P(k * 0.05, -0.02), P(k * 0.065, 0.05), P(k * 0.085, 0.11), P(k * 0.1, 0.17)],
        s: -k,
        w: 0.012,
        h: 0.003,
        pk: 1.2,
      });
      add('pull', {
        at: P(k * 0.07, 0.06),
        a: k > 0 ? 0.3 : 2.7,
        len: k > 0 ? 0.06 : 0.045,
        h: 0.0025,
        bend: 0.15,
        w: 0.007,
      });
      add('rub', { at: P(k * 0.11, 0.06), r: [0.03, 0.08], a: 1.57, n: 9, g: 1 });
    }
    add('flap', {
      path: [P(-0.09, 0.15), P(0, 0.142), P(0.09, 0.15)],
      s: 1,
      w: 0.02,
      h: 0.003,
      rows: 1,
      pk: 1,
      shade: 1.3,
    });
    add('rub', { at: P(0.01, 0.15), r: [0.07, 0.02], a: 0, n: 8, g: 1 });
    add('rub', { at: P(0, -0.05), r: [0.1, 0.02], a: 0, n: 6, g: 0.7 });
    add('rub', { at: P(0, 0.2), r: [0.1, 0.03], a: 0, n: 9, g: 1 });
    add('rub', { at: P(0, -0.09), r: [0.12, 0.03], a: 0, n: 9, g: 1 });
  } else if (role === 'scye') {
    add('flap', { path: ring(0.108), s: -1, w: 0.016, h: 0.0028, rows: 1, pk: 1.2, closed: true, shade: 1.2 });
  }
  return out;
}
