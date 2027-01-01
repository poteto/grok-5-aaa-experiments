import { Mesh, VF, rng, hex, norm, sub, add, mul, cross, mix } from '../../core/mesh.js';
import { MAT } from './geo.js';
import { along } from './wok.js';
import { prep } from './station/prep.js';

const TAU = Math.PI * 2;

export const span = (B, c) => ({
  x0: c.x0 - 0.015,
  x1: c.x1 + 0.02,
  z0: Math.max(c.z0, B.z - 1.35),
  z1: Math.min(c.z1, B.z + 1.35),
  y: c.y,
});

export const RAIL = { x: -3.2, y: 2.45, z0: -5.4, z1: -4.05, box: [-3.45, 1.7, -5.45, -2.95, 2.43, -4.0] };
export function hasRail(mesh) {
  const v = mesh.v;
  let n = 0;
  for (let i = 0; i < mesh.nv; i++) {
    const o = i * VF;
    if (
      Math.abs(v[o] - RAIL.x) < 0.02 &&
      Math.abs(v[o + 1] - RAIL.y) < 0.02 &&
      v[o + 2] < -3.9 &&
      v[o + 2] > -6.8 &&
      ++n > 6
    )
      return true;
  }
  return false;
}

function burner(M, B, well, Y, fwd) {
  const s = (m, c, q) => M.s(MAT[m], c, q);
  const aoFrom = (v0, f) => {
    for (let i = v0; i < M.nv; i++) M.v[i * VF + 15] = f(M.v[i * VF], M.v[i * VF + 1], M.v[i * VF + 2]);
  };
  const top = B.top,
    rr = B.r,
    lip = Math.min(top - 0.012, Y + 0.012);
  let v0 = M.nv;
  s('cast', [0.05, 0.05, 0.05], { wear: 0.5 });
  M.lathe(
    [
      [well + 0.01, Y - 0.005],
      [well + 0.01, Y + 0.004],
      [well + 0.004, lip],
      [rr + 0.004, lip + 0.002],
      [rr - 0.004, lip - 0.004],
      [rr - 0.004, lip - 0.004],
    ],
    96,
    B.x,
    0,
    B.z,
  );
  s('cast', [0.05, 0.05, 0.05], { wear: 0.0, aux: 0.02 });
  M.lathe(
    [
      [rr - 0.004, lip - 0.004],
      [rr - 0.012, top - 0.06],
      [0.13, B.head - 0.03],
      [0.13, B.head - 0.03],
      [0.0, B.head - 0.04],
    ],
    64,
    B.x,
    0,
    B.z,
  );
  aoFrom(v0, (x, y) => Math.max(0.15, Math.min(1, 0.9 + (y - top) * 12)));
  const RB = rng(77),
    fa = Math.atan2(-(fwd ? fwd[2] : 0), fwd ? fwd[0] : 1);
  const lump = (a, k) =>
    Math.sin(a * 7 + k) * 0.5 + Math.sin(a * 17 + k * 2.3) * 0.3 + Math.sin(a * 41 + k * 5.1) * 0.2;
  for (let i = v0; i < M.nv; i++) {
    const o = i * VF,
      dx = M.v[o] - B.x,
      dz = M.v[o + 2] - B.z,
      r = Math.hypot(dx, dz);
    if (r < 0.05 || M.v[o + 1] < lip - 0.03) continue;
    const a = Math.atan2(-dz, dx),
      d = 0.0022 * lump(a, 1.3) + 0.0015 * Math.sin(2 * a + 0.5);
    M.v[o] += (dx / r) * d;
    M.v[o + 2] += (dz / r) * d;
    M.v[o + 1] += 0.0012 * lump(a, 4.1);
  }
  const widths = [0.56, 0.44, 0.6, 0.38, 0.52, 0.47, 0.62, 0.41],
    offs = [0, 0.06, -0.04, 0.08, -0.05, 0.03, -0.07, 0.05];
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * TAU + 0.2 + offs[i],
      w = widths[i];
    const rub = Math.abs(Math.cos(a0 - fa)) ** 3,
      drop = 0.0005 + 0.003 * rub + RB.r(0, 0.0015),
      tilt = RB.r(-0.003, 0.003),
      ph = RB() * 9;
    const chip = RB.r(0.15, 0.85),
      chipD = RB() < 0.6 ? RB.r(0.004, 0.008) : 0.001,
      endc = RB() < 0.5 ? 0 : 1,
      endD = RB.r(0.002, 0.006),
      lean = RB.r(-0.004, 0.004);
    const prof = [
      [well + 0.002, lip - 0.002, 0],
      [rr + 0.016, top - 0.008, 0.5],
      [rr + 0.012, top - 0.003, 0.8],
      [rr + 0.007, top, 1],
      [rr, top + 0.0005, 1],
      [rr - 0.008, top, 1],
      [rr - 0.012, top - 0.004, 0.8],
      [rr - 0.014, lip - 0.01, 0],
    ];
    s('cast', [0.05, 0.05, 0.05], { wear: 0.3 + 0.6 * rub, aux: 0.0 });
    const at = (u, k) => {
      const q = prof[k],
        a = a0 + (u - 0.5) * w,
        e = Math.abs(u * 2 - 1);
      const cut = chipD * Math.exp(-(((u - chip) / 0.07) ** 2)) + endD * Math.exp(-(((u - endc) / 0.12) ** 2));
      const y =
        q[1] + q[2] * (-drop + tilt * (u - 0.5) - cut - 0.0025 * e ** 6 + 0.0012 * lump(a * 2, ph) * (1 - rub * 0.6));
      const r = q[0] + q[2] * (lean + 0.0015 * lump(a * 2, ph + 3)) + (1 - e * e) * 0.001 * (1 - q[2]);
      return [B.x + Math.cos(a) * r, y, B.z - Math.sin(a) * r];
    };
    M.grid(20, prof.length - 1, (u, v) => at(u, Math.round(v * (prof.length - 1))), 0.1, 0.05);
    for (const e of [0, 1]) {
      const P = prof.map((_, k) => at(e, k));
      M.quad(P[0], P[1], P[6], P[7]);
      M.quad(P[1], P[3], P[5], P[6]);
    }
  }
  for (const [c, n] of [
    [0.1, 12],
    [0.9, 7],
    [-0.8, 6],
    [2.6, 4],
  ])
    for (let k = 0; k < n; k++) {
      const a = fa + c + (RB() + RB() - 1) * 0.35,
        r = RB.r(rr + 0.012, well + 0.008),
        sz = 0.002 + 0.007 * RB() ** 2;
      s('cast', [0.05, 0.05, 0.05], { wear: 1, aux: 0 });
      M.sphere(
        B.x + Math.cos(a) * r,
        lip - 0.0005 - Math.max(0, r - well) * 1.2,
        B.z - Math.sin(a) * r,
        sz * RB.r(1, 1.8),
        sz * 0.4,
        sz * RB.r(0.8, 1.5),
        7,
      );
    }
  s('cast', [0.05, 0.05, 0.05], { wear: 0.4, aux: 0.5 });
  M.lathe(
    [
      [0.03, B.head - 0.04],
      [B.headR, B.head - 0.03],
      [B.headR + 0.005, B.head - 0.012],
      [B.headR, B.head - 0.004],
      [0, B.head],
    ],
    40,
    B.x,
    0,
    B.z,
  );
  const jets = [
    [0, 1],
    [0.028, 6],
    [0.056, 12],
  ];
  for (const [r, n] of jets)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r * 20 + RB.r(-0.05, 0.05),
        p = [B.x + Math.cos(a) * r, B.head - 0.004, B.z + Math.sin(a) * r],
        q = add(p, [Math.cos(a) * r * 0.15 + RB.r(-0.002, 0.002), 0.018, Math.sin(a) * r * 0.15 + RB.r(-0.002, 0.002)]);
      s('cast', [0.05, 0.05, 0.05], { wear: 0.5, aux: 0.6 });
      along(
        M,
        p,
        q,
        [
          [0.009, 0],
          [0.008, 0.014],
          [0.006, 0.018],
          [0.004, 0.018],
        ],
        10,
      );
      s('emit', [0.25, 0.4, 1.0], { aux: RB.r(0.3, 0.8) });
      along(
        M,
        p,
        q,
        [
          [0.0045, 0.0185],
          [0, 0.019],
        ],
        8,
      );
    }
  return lip;
}

export function burnerFit(B, deck = 0.904) {
  const lip = Math.min(B.top - 0.012, deck + 0.012);
  return {
    x: B.x,
    z: B.z,
    top: B.top,
    ring: B.r,
    outer: B.well + 0.01,
    hole: B.well,
    lip,
    deck,
    bottom: B.head - 0.06,
    head: B.head,
    well: [
      [B.r - 0.004, lip],
      [B.r - 0.012, B.top - 0.06],
      [0.13, B.head - 0.03],
      [0, B.head - 0.04],
    ],
  };
}
export function burnerMesh(drive, layout, o = {}) {
  const B = drive.burner,
    M = new Mesh(1 << 13),
    c = layout?.stall?.counter;
  const Y = Number.isFinite(o.deck) ? o.deck : (c ? c.y : 0.9) + 0.004,
    well = B.well;
  const lip = burner(M, B, well, Y, drive.fwd);
  if (o.shell !== 0) {
    M.s(MAT.cast, [0.05, 0.05, 0.05], { wear: 0.6 });
    M.lathe(
      [
        [0, B.head - 0.06],
        [0.14, B.head - 0.055],
        [0.142, B.head - 0.03],
        [B.r, B.top - 0.065],
        [well + 0.01, Y - 0.005],
      ],
      64,
      B.x,
      0,
      B.z,
    );
  }
  return M;
}

export function stationMesh(drive, layout, o = {}) {
  const B = drive.burner,
    S = span(B, layout.stall.counter),
    M = new Mesh(1 << 17),
    R = rng(31);
  const Y = S.y + 0.004,
    { x0, x1, z0, z1 } = S;
  const s = (m, c, q) => M.s(MAT[m], c, q);
  const jit = (c, k = 0.15) => {
    const f = 1 + (R() - 0.5) * 2 * k;
    return (typeof c === 'string' ? hex(c) : c).map((v) => v * f);
  };
  const STEEL = [0.46, 0.45, 0.43];
  const aoFrom = (v0, f) => {
    for (let i = v0; i < M.nv; i++) M.v[i * VF + 15] = f(M.v[i * VF], M.v[i * VF + 1], M.v[i * VF + 2]);
  };
  const well = Math.min(B.well, B.x - x0 - 0.004),
    gut = x1 - 0.075;
  s('range', [0.5, 0.48, 0.46], { wear: 0.5, wet: 0.5 });
  const NU = 128,
    rays = [];
  for (let i = 0; i < NU; i++) {
    const t = (i / NU) * TAU,
      dx = Math.cos(t),
      dz = Math.sin(t);
    const kx = Math.abs(dx) > 1e-6 ? (dx > 0 ? gut - B.x : x0 - B.x) / dx : 1e9,
      kz = Math.abs(dz) > 1e-6 ? (dz > 0 ? z1 - B.z : z0 - B.z) / dz : 1e9,
      k = Math.min(kx, kz);
    rays.push({
      dx,
      dz,
      k,
      ex: kx < kz ? (dx > 0 ? gut : x0) : B.x + dx * k,
      ez: kx < kz ? B.z + dz * k : dz > 0 ? z1 : z0,
    });
  }
  for (const [cx, cz] of [
    [gut, z1],
    [x0, z1],
    [x0, z0],
    [gut, z0],
  ]) {
    const a = (Math.atan2(cz - B.z, cx - B.x) + TAU) % TAU,
      k = Math.hypot(cx - B.x, cz - B.z);
    rays[Math.round((a / TAU) * NU) % NU] = { dx: (cx - B.x) / k, dz: (cz - B.z) / k, k, ex: cx, ez: cz };
  }
  const deckY = (x, z, r) => {
    const e = Math.min(1, Math.max(0, (gut - x) / Math.min(0.12, Math.max(1e-3, gut - B.x - well)))),
      ease = e * e * (3 - 2 * e);
    return Y + ease * (0.0012 * Math.sin(x * 9 + z * 5) * Math.sin(z * 7) - 0.004 * Math.max(0, 1 - (r - well) / 0.3));
  };
  M.grid(
    NU,
    16,
    (u, v) => {
      const q = rays[Math.round(u * NU) % NU],
        r = mix(well, q.k, v * v),
        x = v === 1 ? q.ex : B.x + q.dx * r,
        z = v === 1 ? q.ez : B.z + q.dz * r;
      return [x, deckY(x, z, r), z];
    },
    1,
    1,
    true,
  );
  s('range', [0.45, 0.43, 0.4], { wear: 0.5, wet: 0.8 });
  {
    const edge = rays
        .filter((q) => q.ex === gut)
        .map((q) => q.ez)
        .sort((a, b) => b - a),
      n = edge.length - 1;
    M.grid(n, 1, (u, v) => [gut, Y - 0.03 * v, edge[Math.round(u * n)]], z1 - z0, 0.03);
  }
  M.quad([x1 - 0.02, Y, z0], [x1 - 0.02, Y, z1], [x1 - 0.02, Y - 0.03, z1], [x1 - 0.02, Y - 0.03, z0]);
  M.box(x1 - 0.02, Y - 0.06, z0, x1, Y + 0.006, z1, 0.004);
  M.box(x0, Y - 0.06, z0, x0 + 0.012, Y - 0.001, z1, 0.003);
  {
    const edge = rays.filter((q) => q.ex === x0).sort((a, b) => a.ez - b.ez),
      n = edge.length - 1;
    M.grid(
      n,
      1,
      (u, v) => {
        const q = edge[Math.round(u * n)];
        return v ? [x0 + 0.001, Y - 0.012, q.ez] : [x0, deckY(x0, q.ez, q.k), q.ez];
      },
      z1 - z0,
      0.012,
    );
  }
  for (const z of [z0, z1 - 0.012]) M.box(x0, Y - 0.06, z, x1, Y + 0.003, z + 0.012, 0.003);
  s('liquid', [0.05, 0.04, 0.03], { aux: 0.3 });
  M.quad([gut, Y - 0.018, z1], [x1 - 0.02, Y - 0.018, z1], [x1 - 0.02, Y - 0.018, z0], [gut, Y - 0.018, z0]);
  s('steel', [0.4, 0.38, 0.35], { wear: 1, aux: 0.35 });
  for (let z = B.z - 0.2; z < B.z + 0.2; z += 0.03) M.box(gut, Y - 0.01, z, x1 - 0.02, Y - 0.006, z + 0.01);
  M.box(gut + 0.025, Y - 0.014, B.z - 0.2, gut + 0.031, Y - 0.007, B.z + 0.2);
  s('iron', [0.15, 0.14, 0.13], { wear: 0.8 });
  for (const z of [B.z - 0.5, B.z + 0.5]) M.box(x0, Y - 0.002, z - 0.004, gut, Y + 0.0025, z + 0.004);
  burner(M, B, well, Y, drive.fwd);
  s('iron', [0.14, 0.13, 0.12], { wear: 0.7 });
  M.rod([x0 - 0.02, 0.72, B.z - 0.45], [x0 - 0.02, 0.72, B.z + 0.45], 0.014, 12);
  s('brass', [1, 1, 1], { wear: 0.8 });
  M.at([x0 - 0.02, 0.72, B.z + 0.12]);
  M.sphere(0, 0, 0, 0.024, 0.024, 0.03, 14);
  M.pop();
  s('steel', [0.45, 0.43, 0.4], { wear: 0.8 });
  M.rod([x0 - 0.03, 0.72, B.z + 0.12], [x0 - 0.07, 0.56, B.z + 0.16], 0.007, 8);
  M.box(x0 - 0.085, 0.5, B.z + 0.11, x0 - 0.07, 0.58, B.z + 0.21, 0.005);
  s('rubber', [0.35, 0.12, 0.03]);
  M.tube(
    [
      [x0 - 0.02, 0.72, B.z - 0.45],
      [x0 - 0.01, 0.6, B.z - 0.55],
      [x0 + 0.05, 0.4, B.z - 0.6],
      [x0 + 0.1, 0.2, B.z - 0.62],
    ],
    0.011,
    10,
  );
  const put = (dx, dz, r, h, f, ry = R() * TAU, y = Y) => {
    const x = B.x + dx,
      z = B.z + dz;
    if (x - r * 0.6 < x0 || x + r * 0.6 > x1 || z < z0 + r * 0.5 || z > z1 - r * 0.5) return false;
    M.at([x, y, z], ry);
    const a = M.nv;
    f();
    aoFrom(a, (px, py) => 0.55 + 0.45 * Math.min(1, Math.max(0, (py - y) / 0.03)));
    M.pop();
    return true;
  };
  const shell = (prof, seg = 40, th = 0.0015) => {
    M.lathe(prof, seg);
    const inn = prof
      .slice()
      .reverse()
      .map(([r, y], i) => [Math.max(0, r - th), i === prof.length - 1 ? y + th * 2 : y]);
    M.lathe([prof[prof.length - 1], inn[0]], seg);
    M.lathe(inn, seg);
  };
  const disc = (r, y, seg = 32) =>
    M.lathe(
      [
        [r, y],
        [0, y],
      ],
      seg,
    );
  const rim = (r, y, w = 0.002, seg = 40) => {
    const p = [];
    for (let i = 0; i <= seg; i++) p.push([Math.cos((i / seg) * TAU) * r, y, Math.sin((i / seg) * TAU) * r]);
    M.tube(p, w, 6);
  };
  const spoon = (a, b, c = STEEL) => {
    s('steel', c, { wear: 0.8, aux: 0.3 });
    const d = sub(b, a),
      L = Math.hypot(...d),
      ax = mul(d, 1 / L),
      x = norm(cross(ax, [0, 1, 0.01])),
      y = cross(x, ax);
    M.grid(
      2,
      10,
      (u, v) => {
        const w = (0.004 + 0.006 * v) * (u * 2 - 1),
          hook = Math.max(0, v - 0.85) * 0.12;
        return add(
          add(a, mul(ax, v * L - hook * 0.5)),
          add(mul(x, w), mul(y, -hook + 0.0015 * (1 - Math.abs(u * 2 - 1)))),
        );
      },
      0.02,
      L,
    );
    M.grid(
      12,
      4,
      (u, v) => {
        const t = u * TAU;
        return [a[0] + Math.cos(t) * 0.02 * v, a[1] + 0.008 * v * v, a[2] + Math.sin(t) * 0.026 * v];
      },
      0.1,
      0.02,
      true,
    );
  };
  const tin = (r, h, sauce, fill = 0.8, withSpoon = true) => {
    s('steel', jit([0.42, 0.4, 0.37]), { wear: 1, aux: 0.34 });
    shell(
      [
        [0, 0],
        [r, 0],
        [r, 0],
        [r, h * 0.5],
        [r * 1.01, h * 0.52],
        [r, h * 0.54],
        [r, h],
      ],
      40,
    );
    rim(r, h, 0.0025);
    rim(r, 0.004, 0.002);
    s('liquid', sauce);
    disc(r - 0.001, h * fill);
    s(
      'liquid',
      sauce.map((c) => c * 0.8),
    );
    const n = 3 + R.i(5);
    for (let i = 0; i < n; i++) {
      const a = R() * TAU,
        l = h * R.r(0.15, 0.9),
        w = R.r(0.0015, 0.0035),
        p = [];
      for (let k = 0; k <= 6; k++) {
        const aa = a + 0.03 * Math.sin(k * 1.3 + i);
        p.push([Math.cos(aa) * (r + 0.0005), h - (l * k) / 6, Math.sin(aa) * (r + 0.0005)]);
      }
      M.tube(p, (u) => w * (1 - 0.4 * Math.sin(u * 3)) * (u > 0.95 ? 0.6 : 1), 6);
    }
    if (withSpoon) spoon([r * 0.4, h * fill - 0.004, 0], [-r * 1.5, h + 0.06, 0.01]);
  };
  const bowlProf = (r, h) => {
    const p = [
      [0, 0.006],
      [r * 0.45, 0.006],
      [r * 0.45, 0],
      [r * 0.5, 0],
      [r * 0.52, 0.01],
    ];
    for (let i = 1; i <= 8; i++) {
      const u = i / 8;
      p.push([r * (0.52 + 0.48 * Math.sin(u * 1.5708)), 0.01 + (h - 0.01) * (1 - Math.cos(u * 1.5708))]);
    }
    return p;
  };
  const bowl = (r, h, c = '#9a9488', band = '#2c3c5a') => {
    s('glaze', c, { wear: 0.5 });
    shell(bowlProf(r, h), 40, 0.004);
    s('glaze', band, { wear: 0.3 });
    M.lathe(
      [
        [r * 0.975, h * 0.86],
        [r * 1.003, h * 0.95],
      ],
      40,
    );
  };
  const steelBowl = (r, h) => {
    s('steel', jit(STEEL, 0.1), { wear: 0.7, aux: 0.28 });
    const p = [[0, 0]];
    for (let i = 1; i <= 10; i++) {
      const u = (i / 10) * 1.5708;
      p.push([r * Math.sin(u), h * (1 - Math.cos(u))]);
    }
    p.push([r + 0.008, h + 0.002]);
    shell(p, 48);
  };
  const pan = (w, l, h, fillF) => {
    s('steel', jit(STEEL, 0.1), { wear: 0.8, aux: 0.3 });
    const ins = 0.012;
    const ring = (a, b, y) => [
        [-a, y, -b],
        [a, y, -b],
        [a, y, b],
        [-a, y, b],
      ],
      A = ring(w / 2 - ins, l / 2 - ins, 0),
      Bq = ring(w / 2, l / 2, h),
      C = ring(w / 2 + 0.012, l / 2 + 0.012, h);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      M.quad(A[j], A[i], Bq[i], Bq[j]);
      M.quad(Bq[i], Bq[j], C[j], C[i]);
      M.rod(C[i], C[j], 0.003, 6);
    }
    M.quad(A[0], A[1], A[2], A[3]);
    fillF(w / 2 - 0.01, l / 2 - 0.01, h * 0.6);
  };
  const bottle = (h, r, glass, cap, label) => {
    const p = [
      [0, 0],
      [r * 0.9, 0],
      [r, 0.01],
      [r, h * 0.55],
      [r * 0.92, h * 0.63],
      [r * 0.45, h * 0.76],
      [r * 0.36, h * 0.82],
      [r * 0.36, h * 0.92],
    ];
    s('glass', glass, { wear: 0.6 });
    M.lathe(p, 28);
    s('plastic', cap, { wear: 0.5 });
    M.lathe(
      [
        [r * 0.4, h * 0.9],
        [r * 0.42, h * 0.91],
        [r * 0.42, h],
        [r * 0.38, h + 0.004],
        [0, h + 0.004],
      ],
      20,
    );
    if (label) {
      s('paper', label, { wear: 0.8 });
      M.lathe(
        [
          [r + 0.0008, h * 0.14],
          [r + 0.0008, h * 0.48],
        ],
        28,
      );
      s('paper', '#7a1c14', { wear: 0.6 });
      M.lathe(
        [
          [r + 0.0012, h * 0.26],
          [r + 0.0012, h * 0.36],
        ],
        28,
      );
    }
  };
  const squeeze = (h, r, c, cap) => {
    s('plastic', c, { wear: 0.7, wet: 0.4 });
    M.lathe(
      [
        [0, 0],
        [r * 0.95, 0],
        [r, 0.008],
        [r * 0.97, h * 0.4],
        [r, h * 0.75],
        [r * 0.6, h * 0.82],
      ],
      24,
    );
    s('plastic', cap, { wear: 0.5 });
    M.lathe(
      [
        [r * 0.62, h * 0.81],
        [r * 0.62, h * 0.87],
        [r * 0.25, h * 0.9],
        [0.003, h],
        [0, h],
      ],
      16,
    );
  };
  const jar = (r, h, c) => {
    s('glass', c, { wear: 0.7 });
    M.lathe(
      [
        [0, 0],
        [r, 0],
        [r, 0],
        [r, h * 0.85],
        [r * 0.85, h * 0.92],
        [r * 0.85, h],
      ],
      28,
    );
    s('liquid', c);
    disc(r * 0.84, h * 0.8);
    rim(r * 0.85, h, 0.003, 28);
    spoon([0, h * 0.8, 0], [r * 1.3, h + 0.06, 0]);
  };
  const utensilPot = () => {
    s('steel', [0.45, 0.43, 0.4], { wear: 1, aux: 0.35 });
    shell(
      [
        [0, 0],
        [0.065, 0],
        [0.065, 0],
        [0.07, 0.16],
      ],
      36,
    );
    rim(0.07, 0.16, 0.003);
    s('liquid', [0.08, 0.07, 0.05]);
    disc(0.068, 0.12);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.3 + 0.3,
        b = [-Math.cos(a) * 0.03, 0.03, -Math.sin(a) * 0.03],
        e = [Math.cos(a) * R.r(0.13, 0.18), R.r(0.26, 0.32), Math.sin(a) * R.r(0.13, 0.18)],
        m = [0, 1, 2].map((k) => mix(b[k], e[k], 0.6));
      s('steel', STEEL, { wear: 0.7, aux: 0.25 });
      M.rod(b, m, 0.005, 8);
      s('wood', jit('#6a4a30'), { wear: 0.8 });
      along(
        M,
        m,
        e,
        [
          [0.008, 0],
          [0.012, 0.01],
          [0.013, 0.12],
          [0.008, 0.135],
          [0, 0.137],
        ],
        12,
      );
    }
  };
  const stockpot = (r, h) => {
    s('steel', [0.42, 0.4, 0.37], { wear: 1, aux: 0.38 });
    shell(
      [
        [0, 0],
        [r, 0],
        [r, 0],
        [r, h],
      ],
      56,
      0.003,
    );
    rim(r, h, 0.004, 56);
    s('cast', [0.05, 0.05, 0.05], { wear: 0.6 });
    M.grid(
      56,
      6,
      (u, v) => {
        const a = u * TAU,
          hh = h * (0.12 + 0.1 * Math.sin(a * 5) * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 13));
        return [Math.cos(a) * (r + 0.0012 - 0.003 * v * v), hh * v, -Math.sin(a) * (r + 0.0012 - 0.003 * v * v)];
      },
      1,
      0.1,
      true,
    );
    s('steel', [0.4, 0.38, 0.35], { wear: 1, aux: 0.4 });
    rim(r + 0.001, h * 0.55, 0.003, 56);
    rim(r + 0.001, 0.01, 0.003, 56);
    s('liquid', [0.22, 0.13, 0.05], { aux: 0.25 });
    disc(r - 0.003, h * 0.82, 40);
    for (let i = 0; i < 14; i++) {
      const a = R() * TAU,
        q = R() * r * 0.8;
      s('raw', R.pick(['#4a6a20', '#c8b890', '#8a5a20']), { wet: 1 });
      M.sphere(Math.cos(a) * q, h * 0.82, Math.sin(a) * q, 0.012, 0.004, 0.008, 6);
    }
    s('steel', [0.4, 0.38, 0.35], { wear: 1 });
    for (const k of [-1, 1])
      M.tube(
        [
          [k * r, h * 0.85, -0.04],
          [k * (r + 0.04), h * 0.87, -0.035],
          [k * (r + 0.04), h * 0.87, 0.035],
          [k * r, h * 0.85, 0.04],
        ],
        0.006,
        8,
      );
    M.rod([0.02, h * 0.6, 0], [-r - 0.03, h + 0.1, 0.05], 0.006, 8);
    M.tube(
      [
        [-r - 0.03, h + 0.1, 0.05],
        [-r - 0.05, h + 0.12, 0.055],
        [-r - 0.07, h + 0.1, 0.06],
      ],
      0.005,
      6,
    );
  };
  const rag = (w, c) => {
    s('cloth', c, { wear: 0.9 });
    const ph = R() * 9;
    M.grid(
      24,
      20,
      (u, v) => {
        const x = (u - 0.5) * w * 1.4,
          z = (v - 0.5) * w,
          e = Math.sin(u * 3.14) * Math.sin(v * 3.14);
        return [
          x + 0.015 * Math.sin(v * 5 + ph),
          0.003 + 0.012 * e * (0.5 + 0.5 * Math.sin(u * 9 + ph + v * 4)) + 0.006 * e * Math.sin(v * 8 + u * 3),
          z + 0.015 * Math.sin(u * 4 + ph),
        ];
      },
      w,
      w,
    );
  };
  const stack = (n, r) => {
    let ox = 0,
      oz = 0;
    for (let i = 0; i < n; i++) {
      ox += R.r(-0.008, 0.01);
      oz += R.r(-0.008, 0.008);
      M.at([ox, i * 0.022, oz], R() * TAU, R.r(-0.04, 0.04), R.r(-0.04, 0.04));
      bowl(
        r * R.r(0.97, 1.02),
        r * 0.6,
        R.pick(['#9a9488', '#8f8a80', '#a39a88']),
        R.pick(['#2c3c5a', '#2c3c5a', '#6a2018']),
      );
      M.pop();
    }
  };
  const tap = () => {
    s('steel', [0.5, 0.48, 0.45], { wear: 0.9, aux: 0.3 });
    M.cyl(0, 0, 0, 0.022, 0.02, 20);
    const p = [
      [0, 0, 0],
      [0, 0.2, 0],
    ];
    for (let i = 1; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      p.push([-0.07 + Math.cos(a) * 0.07, 0.2 + Math.sin(a) * 0.06, 0]);
    }
    p.push([-0.14, 0.17, 0]);
    M.tube(p, 0.01, 12, true);
    s('brass', [1, 1, 1], { wear: 0.8 });
    M.sphere(0, 0.06, 0, 0.02, 0.025, 0.02, 14);
    s('plastic', '#7a2018', { wear: 0.7 });
    M.box(-0.006, 0.055, 0.015, 0.006, 0.067, 0.08, 0.003);
  };
  const lid = (r) => {
    s('steel', jit(STEEL, 0.1), { wear: 0.8, aux: 0.3 });
    M.lathe(
      [
        [r, 0],
        [r, 0.004],
        [r * 0.8, 0.012],
        [r * 0.4, 0.022],
        [0, 0.025],
      ],
      40,
    );
    rim(r, 0.003, 0.002);
    s('plastic', '#1c1a18', { wear: 0.6 });
    M.lathe(
      [
        [0.012, 0.024],
        [0.008, 0.035],
        [0.018, 0.045],
        [0, 0.048],
      ],
      16,
    );
  };
  const pot = (r, h, withLid) => {
    s('steel', jit([0.44, 0.42, 0.4]), { wear: 1, aux: 0.35 });
    shell(
      [
        [0, 0],
        [r, 0],
        [r, 0],
        [r, h],
      ],
      44,
      0.002,
    );
    rim(r, h, 0.003, 44);
    for (const k of [-1, 1])
      M.tube(
        [
          [k * r, h * 0.8, -0.03],
          [k * (r + 0.03), h * 0.82, -0.025],
          [k * (r + 0.03), h * 0.82, 0.025],
          [k * r, h * 0.8, 0.03],
        ],
        0.005,
        6,
      );
    if (withLid) {
      M.at([0.01, h, 0], 0, 0.05);
      lid(r * 1.02);
      M.pop();
    } else {
      s('liquid', [0.15, 0.09, 0.04], { aux: 0.2 });
      disc(r - 0.002, h * 0.75);
    }
  };
  const chopsticks = () => {
    s('steel', STEEL, { wear: 0.8, aux: 0.3 });
    shell(
      [
        [0, 0],
        [0.035, 0],
        [0.035, 0],
        [0.04, 0.11],
      ],
      24,
    );
    for (let i = 0; i < 24; i++) {
      const a = R() * TAU,
        q = R() * 0.025;
      s('wood', jit('#a88858'), { wear: 0.3 });
      M.rod(
        [Math.cos(a) * q, 0.01, Math.sin(a) * q],
        [Math.cos(a) * (q + 0.03), 0.24, Math.sin(a) * (q + 0.03)],
        0.003,
        5,
      );
    }
  };
  const Q = prep(M, R),
    taken = [];
  const set = (dx, dz, r, h, f, ry = R() * TAU, y = Y) => {
    for (let k = 0; k < 40; k++) {
      const a = k * 2.4,
        d = k ? 0.015 + k * 0.006 : 0,
        px = dx + Math.cos(a) * d * 0.6,
        pz = dz + Math.sin(a) * d;
      if (taken.some((q) => Math.hypot(q[0] - px, q[1] - pz) < (q[2] + r) * 0.92)) continue;
      if (Math.hypot(px, pz) < well + r + 0.03 || B.x + px + r * 0.7 > gut) continue;
      if (put(px, pz, r, h, f, ry, y)) {
        taken.push([px, pz, r]);
        return [px, pz];
      }
    }
    return null;
  };
  put(0.415, -0.46, 0.03, 0.26, tap, 0.5);
  taken.push([0.415, -0.46, 0.05]);
  const sauces = [
    [0.03, 0.015, 0.008],
    [0.14, 0.08, 0.02],
    [0.1, 0.02, 0.008],
    [0.08, 0.03, 0.015],
    [0.2, 0.18, 0.14],
    [0.1, 0.05, 0.02],
  ];
  const MIX = { scallion: 6, chili: 2, carrot: 3, onion: 3, garlic: 2, ginger: 1 };
  set(
    0.2,
    0.45,
    0.085,
    0.09,
    () => {
      steelBowl(0.088, 0.05);
      Q.fill(0.08, 0.032, 0.045, MIX, 260, {
        rim: 0.05,
        over: 5,
        overK: ['scallion', 'carrot'],
        dir: 2.6,
        k: 1.05,
        under: '#3a3020',
      });
    },
    0.4,
  );
  set(-0.12, 0.5, 0.06, 0.16, () => tin(0.058, 0.1, sauces[0], 0.8, true), 2.0);
  set(-0.02, 0.6, 0.05, 0.14, () => jar(0.045, 0.09, [0.06, 0.025, 0.012]));
  set(-0.14, 0.64, 0.045, 0.12, () => tin(0.042, 0.06, sauces[1], 0.6, false));
  set(-0.06, 0.74, 0.07, 0.14, () => {
    Q.tub(0.07, 0.09, '#4a3a2c', [0.12, 0.05, 0.02]);
    spoon([0.02, 0.06, 0], [-0.1, 0.15, 0.02]);
  });
  set(-0.15, 0.84, 0.04, 0.24, () => squeeze(0.2, 0.033, '#6a5c40', '#5a2018'));
  set(-0.08, 0.9, 0.04, 0.26, () => bottle(0.24, 0.034, [0.1, 0.035, 0.01], '#a08820', '#a89068'));
  set(0.27, 0.66, 0.06, 0.06, () => {
    bowl(0.062, 0.036, '#8a8478', '#3a3028');
    Q.fill(0.052, 0.02, 0.022, { garlic: 5, ginger: 3 }, 50, { rim: 0.036, over: 1, under: '#5a4c34' });
  });
  set(0.1, 0.7, 0.05, 0.05, () => {
    steelBowl(0.055, 0.032);
    Q.fill(0.046, 0.016, 0.02, { chili: 4, pod: 1 }, 36, {
      rim: 0.032,
      over: 2,
      overK: ['pod'],
      under: '#3a0c06',
      k: 0.9,
    });
  });
  set(
    0.2,
    0.9,
    0.13,
    0.1,
    () =>
      pan(0.2, 0.26, 0.06, (a, b, y) =>
        Q.fillBox(a, b, y - 0.01, 0.05, { leaf: 6, scallion: 2 }, 150, { under: '#1c2a10', k: 0.8 }),
      ),
    0.45,
  );
  set(-0.07, 1.08, 0.11, 0.1, () => {
    steelBowl(0.11, 0.06);
    Q.noodles(0.1, 0.03, 0.04, 220, [0.42, 0.3, 0.14], { rim: 0.06 });
  });
  set(
    0.22,
    1.2,
    0.11,
    0.1,
    () =>
      pan(0.18, 0.22, 0.065, (a, b, y) =>
        Q.fillBox(a, b, y - 0.01, 0.04, { meat: 5, onion: 1 }, 70, { under: '#2a0e0a' }),
      ),
    -0.35,
  );
  set(-0.12, 1.27, 0.08, 0.2, () => stack(4, 0.08));
  set(-0.02, -0.52, 0.1, 0.08, () => {
    bowl(0.1, 0.06);
    M.at([0.012, 0.02, -0.008], 1, 0.12, 0.05);
    bowl(0.098, 0.06, '#a39c8c', '#2c3c5a');
    M.pop();
  });
  set(0.21, -0.62, 0.1, 0.1, () => {
    bowl(0.1, 0.06, '#a8a090', '#6a2018');
    Q.noodles(0.088, 0.035, 0.045, 170, [0.3, 0.16, 0.06], { rim: 0.06, wet: 0.9 });
    for (let i = 0; i < 26; i++) {
      const a = R() * TAU,
        q = Math.sqrt(R()) * 0.06;
      Q.piece(
        R.pick(['scallion', 'ring', 'ring', 'carrot', 'meat', 'chili']),
        [Math.cos(a) * q + 0.01, 0.075 - q * 0.3, Math.sin(a) * q],
        0.9,
      );
    }
  });
  set(-0.13, -0.72, 0.08, 0.34, utensilPot);
  set(0.12, -0.93, 0.16, 0.3, () => {
    s('cast', [0.05, 0.05, 0.05], { wear: 0.6 });
    M.lathe(
      [
        [0.15, 0],
        [0.15, 0.04],
        [0.12, 0.05],
        [0, 0.05],
      ],
      32,
    );
    M.at([0, 0.05, 0]);
    stockpot(0.15, 0.24);
    M.pop();
  });
  set(0.03, -0.7, 0.045, 0.12, () => Q.cup(0.04, 0.09, '#7a7468'));
  set(-0.14, -0.9, 0.04, 0.28, () => bottle(0.27, 0.036, [0.12, 0.04, 0.01], '#7a1c14', '#a89068'));
  set(-0.15, -1.0, 0.04, 0.26, () => bottle(0.22, 0.036, [0.5, 0.32, 0.06], '#a08020', '#4a6a3a'));
  set(-0.08, -1.08, 0.045, 0.14, () => Q.can(0.042, 0.11, '#7a2a1a'));
  set(-0.15, -1.13, 0.04, 0.22, () => squeeze(0.22, 0.035, '#6a1a10', '#2a4a2a'));
  set(-0.1, -1.25, 0.08, 0.2, () => pot(0.09, 0.13, true));
  set(0.22, -1.22, 0.1, 0.2, () => stack(5, 0.09));
  set(0.05, -1.22, 0.05, 0.25, chopsticks);
  set(0.27, -0.38, 0.055, 0.05, () => {
    steelBowl(0.058, 0.032);
    Q.fill(0.05, 0.016, 0.025, { sprout: 6, scallion: 1 }, 110, { rim: 0.032, over: 4, under: '#5a5440', k: 0.8 });
  });
  set(
    0.3,
    -0.14,
    0.05,
    0.04,
    () => {
      s('steel', STEEL, { wear: 0.8, aux: 0.3 });
      M.grid(
        16,
        4,
        (u, v) => {
          const t = u * TAU;
          return [Math.cos(t) * 0.03 * v, 0.012 * v * v + 0.002, Math.sin(t) * 0.04 * v];
        },
        0.1,
        0.03,
        true,
      );
      spoon([0, 0.004, 0], [0.02, 0.012, 0.2]);
    },
    0.3,
  );
  const loose = (dx, dz, r, f, ry = R() * TAU) => {
    const x = B.x + dx,
      z = B.z + dz;
    if (x - r * 0.5 < x0 || x + r * 0.5 > gut || z < z0 || z > z1 || Math.hypot(dx, dz) < well + 0.04) return;
    M.at([x, Y, z], ry);
    f();
    M.pop();
  };
  loose(0.08, 0.34, 0.08, () => rag(0.11, '#5e584c'), 0.8);
  loose(0.0, 0.4, 0.05, () => {
    Q.piece('pod', [0, 0.006, 0], 1, 0.1);
    Q.piece('pod', [0.02, 0.007, 0.03], 0.9, 0.1);
    Q.piece('garlic', [-0.03, 0.006, 0.02], 1, 0.1);
  });
  loose(0.04, 0.84, 0.08, () => Q.tongs(), 1.9);
  loose(0.3, -0.8, 0.1, () => {
    M.at([0, 0.0, 0], 0, 0.05);
    lid(0.08);
    M.pop();
  });
  for (let i = 0; i < 34; i++) {
    const c = R.pick([
        [0.2, 0.45],
        [0.2, 0.45],
        [0.27, -0.38],
        [0.2, 0.9],
        [0.1, 0.7],
      ]),
      a = R() * TAU,
      d = R.r(0.1, 0.24),
      dx = c[0] + Math.cos(a) * d,
      dz = c[1] + Math.sin(a) * d;
    if (taken.some((q) => Math.hypot(q[0] - dx, q[1] - dz) < q[2] * 0.8)) continue;
    loose(dx, dz, 0.02, () =>
      Q.piece(R.pick(['scallion', 'ring', 'carrot', 'sprout', 'onion', 'garlic', 'ring']), [0, 0.004, 0], 0.8, 0.15),
    );
  }
  for (const [dx, dz, r, c] of [
    [-0.05, 0.47, 0.03, sauces[0]],
    [0.06, 0.58, 0.02, [0.1, 0.03, 0.01]],
    [-0.1, 0.58, 0.035, sauces[0]],
    [0.05, -0.62, 0.03, sauces[5]],
    [-0.1, -0.4, 0.025, sauces[0]],
    [0.0, 0.82, 0.03, sauces[3]],
  ])
    Q.spill(B.x + dx, Y + 0.0018, B.z + dz, r, c, R.r(1, 1.8));
  for (let i = 0; i < 40; i++) {
    const a = R() * TAU,
      d = well + R.r(0.04, 0.3),
      x = B.x + Math.cos(a) * d,
      z = B.z + Math.sin(a) * d;
    if (x < x0 + 0.02 || x > gut - 0.02) continue;
    Q.spill(x, Y + 0.0016, z, R.r(0.002, 0.008), R.pick([sauces[0], sauces[1], sauces[5]]), R.r(1, 2.5));
  }
  if (o.rail) {
    const hang = (z, ry, f) => {
      M.at([RAIL.x, RAIL.y, z], ry);
      s('steel', [0.4, 0.38, 0.36], { wear: 0.8, aux: 0.35 });
      M.tube(
        [
          [0, -0.05, 0.0],
          [0, -0.02, 0.016],
          [0, 0.012, 0.014],
          [0, 0.018, 0],
          [0, 0.008, -0.016],
          [0, -0.01, -0.016],
        ],
        0.003,
        6,
      );
      f();
      M.pop();
    };
    const dish = (r, dep, y, out, inn) => {
      M.at([0, y, -dep * 0.5], 0, Math.PI / 2);
      const p = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        p.push([r * u, dep * u * u]);
      }
      out();
      M.lathe(p, 56);
      inn();
      M.lathe(
        p
          .slice()
          .reverse()
          .map(([a, b]) => [a * 0.995, b + 0.003]),
        56,
      );
      s('steel', [0.3, 0.28, 0.26], { wear: 1, aux: 0.4 });
      rim(r, dep + 0.001, 0.003, 56);
      M.pop();
    };
    const handle = (L, wood = 0.12) => {
      s('steel', [0.4, 0.38, 0.36], { wear: 0.9, aux: 0.35 });
      M.rod([0, -0.04, 0], [0, -L, 0], 0.006, 10);
      if (wood) {
        s('wood', jit('#5a3c26'), { wear: 0.9 });
        along(
          M,
          [0, -0.06, 0],
          [0, -0.06 - wood, 0],
          [
            [0.008, 0],
            [0.013, 0.01],
            [0.014, wood - 0.01],
            [0.008, wood],
          ],
          14,
        );
      }
    };
    const steelO = () => s('steel', [0.3, 0.28, 0.26], { wear: 1, aux: 0.38 });
    hang(-4.25, 1.2, () => {
      handle(0.24, 0.14);
      dish(
        0.17,
        0.08,
        -0.4,
        () => s('steel', [0.2, 0.17, 0.14], { wear: 1, aux: 0.42 }),
        () => s('steel', [0.16, 0.14, 0.12], { wear: 1, aux: 0.4 }),
      );
    });
    hang(-4.62, 1.7, () => {
      handle(0.34, 0);
      dish(0.055, 0.035, -0.39, steelO, steelO);
    });
    hang(-4.8, 1.4, () => {
      handle(0.3, 0.12);
      s('steel', [0.4, 0.38, 0.36], { wear: 0.9, aux: 0.32 });
      M.grid(
        8,
        8,
        (u, v) => {
          const w = 0.02 + 0.035 * Math.min(1, v * 2.5);
          return [(u * 2 - 1) * w, -0.3 - v * 0.11, 0.012 * (u * 2 - 1) ** 2 + 0.01 * v];
        },
        0.1,
        0.1,
      );
    });
    hang(-5.05, 1.9, () => {
      handle(0.28, 0.1);
      s('brass', [1, 1, 1], { wear: 1 });
      M.at([0, -0.37, 0], 0, Math.PI / 2);
      const r = 0.09;
      rim(r, 0.035, 0.003, 40);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU,
          p = [];
        for (let k = 0; k <= 6; k++) {
          const u = k / 6;
          p.push([Math.cos(a) * r * u, 0.035 * u * u, Math.sin(a) * r * u]);
        }
        M.tube(p, 0.0015, 4);
      }
      for (let k = 1; k < 7; k++) rim((r * k) / 7, 0.035 * (k / 7) ** 2, 0.0015, 32);
      M.pop();
    });
    hang(-5.3, 1.5, () => {
      handle(0.36, 0.1);
      dish(0.06, 0.04, -0.415, steelO, steelO);
    });
  }
  for (let i = 0; i < (o.debris ?? 110); i++) {
    const a = R() * TAU,
      r = well + 0.03 + R() ** 1.5 * 0.4,
      x = B.x + Math.cos(a) * r,
      z = B.z + Math.sin(a) * r;
    if (x < x0 + 0.02 || x > gut - 0.01) continue;
    const k = R(),
      y = Y + 0.001;
    if (k < 0.03) {
      s('raw', jit(r < 0.32 ? [0.07, 0.04, 0.02] : [0.2, 0.11, 0.04], 0.3), { wet: 0.4 });
      const p = [];
      let h = R() * TAU,
        px = x,
        pz = z,
        tr = R.r(-0.3, 0.3);
      const n = 6 + R.i(8);
      for (let j = 0; j < n; j++) {
        p.push([px, y, pz]);
        tr = tr * 0.8 + R.r(-0.12, 0.12);
        h += tr;
        px += Math.cos(h) * 0.006;
        pz += Math.sin(h) * 0.006;
      }
      M.tube(p, 0.0016, 5);
    } else if (k < 0.12) {
      s('raw', jit(R.pick(['#6a6048', '#2e4018', '#603010']), 0.3), { wet: 0.5 });
      const h = R() * TAU;
      M.tube(
        [
          [x, y, z],
          [x + Math.cos(h) * 0.015, y + 0.001, z + Math.sin(h) * 0.015],
          [x + Math.cos(h + 0.3) * 0.03, y, z + Math.sin(h + 0.3) * 0.03],
        ],
        0.0016,
        4,
      );
    } else {
      s('raw', jit([0.05, 0.035, 0.025], 0.5), { wet: 0.2 });
      const q = R.r(0.001, 0.0035);
      M.sphere(x, y - 0.001, z, q, q * 0.4, q * R.r(0.6, 1.4), 5);
    }
  }
  return M;
}
