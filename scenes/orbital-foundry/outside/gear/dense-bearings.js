//
//
import { add, mix, clamp, smooth, norm, X, Y, Z, TAU, D2R, rng, noise } from './kit.js';
import { folds2, group, seam } from './dense.js';
import { slots, slotCut } from './dense-helmet.js';

const seg = (k, r) => Math.min(k.hi ? 64 : 48, Math.max(32, Math.round((TAU * r) / (k.hi ? 0.012 : 0.016) / 4) * 4));

/*                                                                            */
function pockets(k, m, r, y0, y1, N, o = {}) {
  if (!k.hi) {
    k.turn(
      m,
      [
        [r, y0],
        [r, y1],
      ],
      seg(k, r),
      { sz: o.sz },
    );
    return;
  }
  const fill = o.fill ?? 0.5,
    wall = 0.07,
    dep = o.d ?? 0.0015,
    L = y1 - y0,
    mg = Math.min(L * 0.18, 0.002),
    e = Math.min(0.0008, L * 0.12);
  const a0 = (o.phase ?? 0) * TAU - Math.PI / N;
  const ss = slots(N, fill, wall);
  //
  const S = [];
  for (let i = 0; i < ss.length - 1; i++) {
    S.push(ss[i]);
    if (i % 5 === 2 && ((TAU * r) / N) * fill > 0.012) S.push((ss[i] + ss[i + 1]) / 2);
  }
  S.push(1);
  k.turned(m, r, y0, y1, (t, y) => dep * slotCut(t, N, fill, wall) * clamp(Math.min(y - y0 - mg, y1 - mg - y) / e), {
    ss: S,
    ys: [y0, y0 + mg, y0 + mg + e, y1 - mg - e, y1 - mg, y1],
    a0,
    a1: a0 + TAU,
    depth: dep,
    cav: 0.4,
    sz: o.sz,
  });
}
/*                                                                     */
function race(k, m, r0, r1, y0, y1, n, sz) {
  const L = y1 - y0,
    g = Math.min(0.0012, (r1 - r0) * 0.3);
  k.turn(
    m,
    [
      [r1 - g, y0],
      [r1, y0 + L * 0.35],
      [r1, y0 + L * 0.65],
      [r1 - g, y1],
    ],
    n,
    { sz, crease: 0.6 },
  );
}
/*               */
const liner = (k, r, y0, y1, n, sz) =>
  k.turn(
    'black',
    [
      [r + 0.006, y1],
      [r, y1],
      [r, y0],
      [r + 0.006, y0],
    ],
    Math.round(n * 0.6),
    { sz },
  );

/*                                    */
function cuff(k, r, y0, y1, flare = 0.01, o = {}) {
  const sz = o.sz || 1,
    C = TAU * r,
    L = Math.abs(y1 - y0),
    R = rng(Math.round(r * 1000 + y1 * 3000));
  const list = [],
    ng = Math.max(3, Math.round(C / 0.08));
  for (let i = 0; i < ng; i++)
    list.push(...group(R, [((i + R() * 0.8) / ng) * C, L * 0.6], 1.57 + (R() - 0.5) * 1.2, L * 1.3, 0.008, 0.0013, 2));
  const F = folds2(list),
    ni = Math.min(k.hi ? 96 : 64, Math.round((C / 0.01) * k.q)),
    nj = Math.max(4, Math.round((L / 0.008) * k.q));
  k.mesh(
    'clothS',
    ni,
    nj,
    (i, j, s, ii) => {
      const v = j / nj,
        a = (i / ni) * TAU,
        u = (i / ni) * C,
        d = v * L;
      const f = F(u, d) + F(u + C, d) + F(u - C, d);
      const rel = (f * smooth(0.006, 0.016, d) + seam(d - 0.008, 0.004, 0.001)) * k.amp;
      const rr =
        r +
        flare * v +
        0.003 * Math.sin(v * Math.PI) +
        0.001 * noise(Math.cos(a) * 3, v * 2, Math.sin(a) * 3) * v +
        rel;
      s.p = [Math.cos(a) * rr, mix(y0, y1, v), Math.sin(a) * rr * sz];
      s.u = (ii / ni) * C;
      s.v = d;
      s.e = Math.abs(d - 0.008);
    },
    { wrap: true, away: [0, (y0 + y1) / 2, 0] },
  );
}

/*                                                                               */
function latch(k, body, lever, o) {
  const [bw, bh, bd, bz] = o.body,
    [lx, lw, lh, ld, lz] = o.lever,
    [bx, br, bz0] = o.button;
  k.block(body, [0, 0, bz], [bw, bh, bd], 0.004, [
    {
      f: '+z',
      at: [lx, 0],
      half: [Math.min(lw / 2 + 0.002, bw / 2 - lx - 0.005), Math.min(lh / 2 + 0.002, bh / 2 - 0.005)],
      r: 0.004,
      d: 0.002,
    },
  ]);
  const front = lz + ld / 2;
  k.block(
    lever,
    [lx, 0, lz],
    [lw, lh, ld],
    0.0025,
    [-0.5, 0.5].map((t) => ({
      f: '+z',
      at: [t * lw * 0.4 + lw * 0.08, 0],
      half: [lw * 0.13, lh * 0.16],
      r: lh * 0.12,
      d: 0.0012,
    })),
  );
  //
  k.rod(lever, [lx - lw / 2 + 0.004, -lh / 2 - 0.002, lz], [lx - lw / 2 + 0.004, lh / 2 + 0.002, lz], ld * 0.45, 12);
  k.screw([lx - lw / 2 + 0.006, 0, front], Z, Math.min(0.0028, lh * 0.16), o.screw);
  //
  k.on([bx, 0, bz0], Z, () => {
    k.turn(
      body,
      [
        [br + 0.0025, -0.002],
        [br + 0.0025, 0.003],
        [br + 0.0018, 0.0038],
        [br + 0.0006, 0.0038],
        [br + 0.0004, 0],
      ],
      16,
    );
    k.turn(
      'redP',
      [
        [br, 0],
        [br, 0.0048],
        [br * 0.85, 0.006],
        [br * 0.4, 0.0064],
        [0, 0.0065],
      ],
      16,
      { crease: 0.7 },
    );
  });
  for (const e of [-1, 1]) k.screw([-bw / 2 + 0.005, e * (bh / 2 - 0.005), bz + bd / 2], Z, 0.0018, o.screw);
}

export function denseNeckRing(k, o, B) {
  const R = o.r || B.r,
    q = R / B.r,
    ro = B.ro * q,
    n = k.hi ? 80 : 64;
  k.turn(
    'shellG',
    [
      [R - 0.004, -0.03],
      [R + 0.016 * q, -0.03],
      [ro - 0.001, -0.0235],
      [ro, -0.0225],
      [ro, -0.0165],
      [ro - 0.0015, -0.016],
      [ro - 0.0015, -0.012],
      [ro, -0.0115],
      [ro, -0.0065],
      [ro - 0.0006, -0.0055],
      [R + 0.0165, -0.0008],
      [R + 0.0155, 0],
      [R - 0.004, 0],
    ],
    n,
  );
  race(k, 'anod', R, ro + 0.001, -0.016, -0.012, n);
  k.turn(
    'black',
    [
      [R + 0.002, 0.001],
      [R - 0.006, 0.001],
      [R - 0.006, -0.03],
    ],
    48,
  );
  //
  const a0 = -Math.PI / 2 - 0.9,
    a1 = -Math.PI / 2 + 0.9,
    rc = ro + 0.008;
  k.turn(
    'shell',
    [
      [ro - 0.002, -0.026],
      [rc - 0.0012, -0.0245],
      [rc, -0.0233],
      [rc, -0.0175],
      [rc - 0.0012, -0.017],
      [rc - 0.0012, -0.0155],
      [rc, -0.015],
      [rc, -0.0068],
      [rc - 0.0012, -0.0056],
      [ro - 0.002, -0.004],
      [ro - 0.002, -0.026],
    ],
    n,
    { a0, a1 },
  );
  for (const a of [a0 + 0.08, a0 + 0.16, a1 - 0.16, a1 - 0.08, a1 - 0.5, a1 - 0.58]) {
    const d = [Math.cos(a), 0, -Math.sin(a)];
    k.screw([d[0] * rc, -0.011, d[2] * rc], d, 0.0024, 'gun');
  }
  k.rot(Y, -25, () =>
    k.at([0, -0.015, rc], () => {
      latch(k, 'shell', 'alu', {
        body: [0.07, 0.026, 0.02, 0.008],
        lever: [0.012, 0.05, 0.016, 0.008, 0.02],
        button: [-0.024, 0.006, 0.017],
        screw: 'gun',
      });
      k.point('latch', [0, 0, 0.025], Z, Y);
    }),
  );
  k.radial(24, (i) => {
    if (i % 2 || !k.seen(X)) return;
    k.screw([ro, -0.0195, 0], X, 0.0024, 'gun');
    k.screw([ro, -0.009, 0.008], X, 0.0024, 'gun');
  });
  if (o.cuff !== false) cuff(k, ro - 0.006, -0.028, -0.06, 0.012);
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}

export function denseShoulder(k, o, B) {
  const R = o.r || B.r,
    t = B.ro - B.r,
    h = B.h,
    ro = R + t,
    n = seg(k, ro),
    ru = R + t * 0.85;
  k.turn(
    'aluS',
    [
      [R, -h / 2],
      [ro - 0.001, -h / 2],
      [ro, -h / 2 + 0.001],
      [ro, -0.018],
    ],
    n,
  );
  pockets(k, 'aluS', ro, -0.018, -0.0075, 16, { fill: 0.5, d: 0.0018, phase: 1 / 32 });
  k.turn(
    'aluS',
    [
      [ro, -0.0075],
      [ro, -0.0065],
      [ro - 0.001, -0.0055],
      [R + t * 0.6, -0.004],
      [R + t * 0.6, 0.004],
      [ru - 0.001, 0.0055],
      [ru, 0.0065],
      [ru, 0.008],
    ],
    n,
  );
  pockets(k, 'aluS', ru, 0.008, 0.018, 24, { fill: 0.55, d: 0.0014 });
  k.turn(
    'aluS',
    [
      [ru, 0.018],
      [ru, h / 2 - 0.001],
      [ru - 0.001, h / 2],
      [R, h / 2],
    ],
    n,
  );
  race(k, 'gun', R, R + t * 0.7, -0.0035, 0.0035, n);
  liner(k, R - 0.004, -h / 2, h / 2, n);
  k.radial(16, () => k.screw([ro, -0.0128, 0], X, 0.003));
  for (let i = 0; i < 3; i++)
    k.rot(Y, i * 120 + 30, () => {
      k.block('anod', [ro, -h * 0.1, 0], [0.01, 0.02, 0.04], 0.0025, [
        { f: '+x', at: [0, 0], half: [0.005, 0.008], r: 0.003, d: 0.002 },
      ]);
      for (const e of [-1, 1]) k.screw([ro + 0.005, -h * 0.1, e * 0.014], X, 0.0025);
    });
  if (o.cuff !== false) {
    cuff(k, R + t * 0.8, h / 2 - 0.004, h / 2 + 0.03, 0.004);
    cuff(k, ro - 0.002, -h / 2 + 0.004, -h / 2 - 0.025, 0.015);
  }
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}

export function denseArm(k, o, B) {
  const R = o.r || B.r,
    t = B.ro - B.r,
    h = B.h,
    ro = R + t,
    n = seg(k, ro);
  k.turn(
    'alu',
    [
      [R, -h / 2],
      [ro - 0.001, -h / 2],
      [ro, -h / 2 + 0.001],
    ],
    n,
  );
  pockets(k, 'alu', ro, -h / 2 + 0.001, -0.005, 18, { fill: 0.6, d: 0.0014 });
  k.turn(
    'alu',
    [
      [ro, -0.005],
      [ro, -0.0045],
      [ro - 0.0008, -0.0037],
      [R + t * 0.5, -0.0025],
      [R + t * 0.5, 0.0025],
      [ro - 0.0008, 0.0037],
      [ro, 0.0045],
      [ro, 0.005],
    ],
    n,
  );
  pockets(k, 'alu', ro, 0.005, h / 2 - 0.001, 18, { fill: 0.6, d: 0.0014, phase: 1 / 36 });
  k.turn(
    'alu',
    [
      [ro, h / 2 - 0.001],
      [ro - 0.001, h / 2],
      [R, h / 2],
      [R, -h / 2],
    ],
    n,
  );
  race(k, 'gun', R - 0.003, R + t * 0.65, -0.003, 0.003, n);
  k.radial(6, () => k.screw([ro, 0.0095, 0], X, 0.0022, 'gun'), 0);
  if (o.cuff !== false) {
    cuff(k, ro - 0.002, h / 2 - 0.003, h / 2 + 0.02, 0.002);
    cuff(k, ro - 0.002, -h / 2 + 0.003, -h / 2 - 0.02, 0.004);
  }
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}

export function denseWrist(k, o, B) {
  const R = o.r || B.r,
    t = B.ro - B.r,
    ro = R + t,
    n = seg(k, ro),
    col = o.ring || 'blue';
  k.turn(
    'alu',
    [
      [R, -0.026],
      [R + t * 0.7, -0.026],
      [ro - 0.0008, -0.0208],
      [ro, -0.0198],
      [ro, -0.0185],
      [ro - 0.001, -0.018],
      [ro - 0.001, -0.006],
      [ro, -0.0055],
      [ro, -0.0042],
      [R + t * 0.75, -0.0008],
      [R + t * 0.7, 0],
      [R, 0],
    ],
    n,
  );
  //
  const rr = ro + 0.0015;
  k.turn(
    col,
    [
      [ro - 0.0015, -0.016],
      [rr - 0.0008, -0.016],
      [rr, -0.0152],
      [rr, -0.0138],
      [rr - 0.0008, -0.0134],
      [rr - 0.0008, -0.0126],
      [rr, -0.0122],
      [rr, -0.0088],
      [rr - 0.0008, -0.008],
      [ro - 0.0015, -0.008],
    ],
    n,
  );
  //
  const rs = R + t * 0.9;
  k.turn(
    'steel',
    [
      [R, 0.001],
      [R + t * 0.8, 0.001],
      [rs - 0.0006, 0.0035],
      [rs - 0.0014, 0.0042],
      [rs - 0.0014, 0.0052],
      [rs, 0.006],
    ],
    n,
  );
  pockets(k, 'steel', rs, 0.006, 0.015, 12, { fill: 0.6, d: 0.0012 });
  k.turn(
    'steel',
    [
      [rs, 0.015],
      [rs, 0.016],
      [rs - 0.0008, 0.0175],
      [R + t * 0.55, 0.0235],
      [R + t * 0.5, 0.024],
      [R, 0.024],
    ],
    n,
  );
  liner(k, R - 0.003, -0.026, 0.024, n);
  for (let i = 0; i < 3; i++)
    k.rot(Y, i * 120, () => {
      k.block('anod', [0, -0.012, ro + 0.002], [0.026, 0.016, 0.008], 0.002, [
        { f: '+z', at: [0, 0], half: [0.01, 0.006], r: 0.002, d: 0.0015 },
      ]);
      //
      k.box('knurl', [0, -0.012, ro + 0.006], [0.018, 0.011, 0.003], 0.001);
      for (let j = -3; j <= 3; j++) k.box('knurl', [j * 0.0025, -0.012, ro + 0.008], [0.0015, 0.0095, 0.0022], 0);
    });
  if (o.cuff !== false) cuff(k, R + t * 0.7, -0.024, -0.05, 0.008);
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}

export function denseWaist(k, o, B) {
  const R = o.r || B.r,
    sz = o.sz || B.sz,
    t = B.ro - B.r,
    h = B.h,
    ro = R + t,
    ru = R + t * 0.9,
    n = k.hi ? 80 : 64,
    E = { sz };
  k.turn(
    'aluS',
    [
      [R, -h / 2],
      [ro - 0.0012, -h / 2],
      [ro, -h / 2 + 0.0012],
      [ro, -0.027],
    ],
    n,
    E,
  );
  pockets(k, 'aluS', ro, -0.027, -0.009, 28, { fill: 0.65, d: 0.0025, sz });
  k.turn(
    'aluS',
    [
      [ro, -0.009],
      [ro, -0.0068],
      [ro - 0.001, -0.0056],
      [R + t * 0.6, -0.0035],
      [R + t * 0.6, 0.0045],
      [ru - 0.001, 0.007],
      [ru, 0.008],
      [ru, 0.011],
    ],
    n,
    E,
  );
  pockets(k, 'aluS', ru, 0.011, 0.027, 20, { fill: 0.6, d: 0.002, sz, phase: 0.15 / TAU - 0.25 + 1 / 40 });
  k.turn(
    'aluS',
    [
      [ru, 0.027],
      [ru, h / 2 - 0.0012],
      [ru - 0.0012, h / 2],
      [R, h / 2],
    ],
    n,
    E,
  );
  race(k, 'gun', R - 0.004, R + t * 0.7, -0.004, 0.005, n, sz);
  liner(k, R - 0.005, -h / 2, h / 2, n, sz);
  const at = (a, rr) => [Math.sin(a) * rr, 0, Math.cos(a) * rr * sz];
  const nAt = (a) => [Math.sin(a) * sz, 0, Math.cos(a)];
  k.face(add(at(0, ro), [0, -0.016, 0]), Z, () => {
    latch(k, 'alu', 'anod', {
      body: [0.11, 0.03, 0.02, 0.008],
      lever: [0.02, 0.08, 0.018, 0.01, 0.022],
      button: [-0.04, 0.007, 0.017],
      screw: 'steel',
    });
    k.point('latch', [0, 0, 0.03], Z, Y);
  });
  for (const s of [-1, 1]) {
    const own = o.rings && [o.rings[0] * s, o.rings[1], o.rings[2]];
    if (own) k.point(s > 0 ? 'tetherL' : 'tetherR', own, norm([s, 0, 1]), Y);
    const a = s * 62 * D2R;
    k.face(add(at(a, ro), [0, -0.012, 0]), nAt(a), () => {
      k.block('aluS', [0, 0, 0.006], [0.05, 0.04, 0.016], 0.004, [
        { f: '+z', at: [0, 0], half: [0.015, 0.006], r: 0.003, d: 0.003 },
      ]);
      k.screws([0, 0, 0.014], Z, X, Y, 0.018, 0.013, 0.0028);
      k.rod('steel', [-0.016, 0, 0.016], [0.016, 0, 0.016], 0.003, 12);
      //
      k.box('web', [0, 0.0022, 0.03], [0.026, 0.0026, 0.036], 0.001);
      k.box('web', [0, -0.0022, 0.03], [0.026, 0.0026, 0.036], 0.001);
      k.loop('steel', [0, 0, 0.045], X, Z, 0.05, 0.04, 0.0045);
      if (!own) k.point(s > 0 ? 'tetherL' : 'tetherR', [0, 0, 0.085], Z, Y);
    });
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + 0.15;
    k.screw(add(at(a, ru), [0, 0.019, 0]), nAt(a), 0.003);
  }
  if (o.cuff !== false) {
    cuff(k, R + t * 0.85, h / 2 - 0.004, h / 2 + 0.03, 0.006, { sz });
    cuff(k, ro - 0.003, -h / 2 + 0.004, -h / 2 - 0.03, 0.008, { sz });
  }
  k.point('center', [0, 0, 0], Y, Z, { r: R, rz: R * sz });
}
