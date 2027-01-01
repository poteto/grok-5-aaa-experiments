import {
  MAT,
  TAU,
  clamp,
  mix,
  rng,
  fbm,
  F,
  T,
  rad,
  cat,
  rotY,
  rotZ,
  apply,
  cbox,
  hexa,
  beam,
  lathe,
  rod,
  sweep,
  extrude,
  spline,
  hoop,
  G,
  wrapOnto,
} from './kit.js';
import { family, split, wall, place, courses } from './stone.js';
import { expN, bay, stoneBox, sideProfile, seg } from './fittings.js';

const face = (x, y, z, nx, nz) => rad([x, y, z], Math.atan2(nz, nx));

const lean = (M, y0, off, b) => cat(M, [1, 0, 0, 0, 0, 1, 0, y0, 0, -b, 1, off]);
const tone = (R, k = 1) => {
  const t = (0.96 + R() * 0.08) * k;
  return [t, t, t];
};
const setStone = (g, R, m = MAT.DRESSED, wear = 0.4) =>
  g.set(m, { seed: R(), wear, tint: tone(R, m === MAT.DRESSED ? 0.86 : 1) });

function fams(B) {
  if (B.hf) return B.hf;
  const lv = [0, 0.1, 0.25, 0.4, 0.6, 0.85];
  const tn = [
    [1, 0.98, 0.95],
    [1.03, 1.0, 0.96],
    [0.96, 0.96, 0.96],
  ];
  B.hf = {
    ash: family(
      'ash',
      { w: 1.35, h: 0.6, d: 0.2, ch: 0.025, rough: 0.012, joint: 0.018, tints: tn, sp: 0.07, seed: 31, levels: lv },
      6,
      [0.7, 1.0, 1.3],
    ),
    rock: family(
      'rockface',
      {
        w: 1.7,
        h: 0.8,
        d: 0.3,
        ch: 0.035,
        rough: 0.035,
        margin: 0.08,
        joint: 0.022,
        tints: tn,
        sp: 0.07,
        seed: 32,
        levels: lv,
      },
      6,
      [0.75, 1.15],
    ),
    later: family(
      'later',
      {
        w: 1.2,
        h: 0.5,
        d: 0.2,
        ch: 0.022,
        rough: 0.01,
        joint: 0.016,
        mat: MAT.DRESSED,
        tints: [
          [0.9, 0.86, 0.8],
          [0.93, 0.89, 0.83],
        ],
        sp: 0.07,
        seed: 36,
        levels: lv,
      },
      6,
      [0.8, 1.2],
    ),
    quoin: family(
      'quoin',
      {
        w: 1.0,
        h: 0.6,
        d: 0.6,
        ch: 0.03,
        rough: 0.012,
        mat: MAT.DRESSED,
        tint: [0.86, 0.86, 0.86],
        sides: true,
        sp: 0.09,
        seed: 33,
        levels: [0, 0.2, 0.5],
      },
      3,
      [0.7, 1.15],
    ),
    cope: family(
      'cope',
      {
        w: 1.4,
        h: 0.32,
        d: 1,
        ch: 0.05,
        rough: 0.01,
        mat: MAT.DRESSED,
        tint: [0.86, 0.86, 0.86],
        sides: true,
        back: true,
        sp: 0.12,
        seed: 34,
        levels: [0, 0.2, 0.5],
      },
      3,
      [1],
    ),
    slab: family(
      'slab',
      {
        w: 1.2,
        h: 0.9,
        d: 0.18,
        ch: 0.03,
        rough: 0.015,
        joint: 0.016,
        tints: [
          [0.86, 0.86, 0.86],
          [0.92, 0.91, 0.9],
          [0.82, 0.83, 0.85],
        ],
        sp: 0.1,
        seed: 35,
        levels: [0, 0.15, 0.3, 0.5],
      },
      4,
      [0.8, 1.2],
    ),
    slate: family(
      'slate',
      {
        w: 0.7,
        h: 0.6,
        d: 0.12,
        ch: 0.015,
        rough: 0.008,
        joint: 0.015,
        mat: MAT.SLATE,
        tints: [
          [1, 1, 1],
          [1.25, 1.22, 1.2],
          [1.5, 1.5, 1.5],
        ],
        sp: 0.12,
        seed: 37,
        levels: [0, 0.1, 0.3],
      },
      3,
      [0.8, 1.25],
    ),
    drum: family(
      'drum',
      { w: 1.3, h: 0.65, d: 0.25, ch: 0.03, rough: 0.02, margin: 0.07, bend: 3.8, sp: 0.07, seed: 41, levels: lv },
      6,
      [0.8, 1.2],
    ),
  };
  return B.hf;
}

function dmgFn(M, H, k = 1) {
  const ex = expN(M[2], M[10]);
  return (x, y) => {
    const p = apply(M, [x, y, 0]);
    const n = fbm(p[0] * 0.18 + 11, p[1] * 0.3, p[2] * 0.18, 2);
    return clamp(((n - 0.52) * 3.2 + ex * 0.45 - (y / H) * 0.3) * k, 0, 0.9) * 0.85;
  };
}

function footDepth(B, M, len, off = 1) {
  let lo = 0;
  for (let i = 0; i <= 6; i++) {
    const p = apply(M, [(len * i) / 6, 0, off]);
    lo = Math.min(lo, B.ground(p[0], p[2]) - p[1]);
  }
  return clamp(1.2 - lo, 2.5, 14);
}

function batterWall(B, R, fam, M, len, y0, y1, offAt, o = {}) {
  const b = (offAt(y0) - offAt(y1)) / (y1 - y0),
    LM = lean(M, 0, offAt(0), b),
    ch = o.ch ?? fam.h;
  const gl = o.gl ?? 1,
    gr = o.gr ?? 1,
    cs = courses(R, y1 - y0, ch, 0.1).map(([p, q]) => [p + y0, q + y0]);
  const holes = (o.gaps || []).map(([a, c]) => ({ x0: a, x1: c, y0: -99, y1: 99 }));
  wall(B, fam, R, LM, len, y1, holes, {
    cs,
    wjit: 0.3,
    jit: 0.01,
    tilt: 0,
    avg: o.avg,
    dmg: o.dmg ?? dmgFn(M, 5),
    span: (p, q) => {
      const e = Math.max(0, offAt((p + q) / 2)) - 0.03;
      return [-e * gl, len + e * gr];
    },
  });
  if (o.core !== false && !holes.length)
    B.g.at(M, (g) => {
      g.set(MAT.GRANITE, { seed: 0.4, cavity: 0.3, ao: 0.7 });
      const a = Math.max(0, offAt(y0)) - 0.08,
        c = Math.max(0, offAt(y1)) - 0.08,
        ins = 1.2;
      const oa = offAt(y0) - 0.1,
        ob = offAt(y1) - 0.1;
      hexa(
        g,
        [
          [-a * gl, y0, -ins],
          [len + a * gr, y0, -ins],
          [-c * gl, y1, -ins],
          [len + c * gr, y1, -ins],
          [-a * gl, y0, oa],
          [len + a * gr, y0, oa],
          [-c * gl, y1, ob],
          [len + c * gr, y1, ob],
        ],
        0,
        16,
      );
    });
}

function footing(B, R, M, len, proj, top = 0, o = {}) {
  const fd = footDepth(B, M, len, proj);
  batterWall(B, R, fams(B).rock, M, len, -fd, top, (y) => proj + Math.max(0, top - y) * 0.08, {
    ...o,
    ch: 1.0,
    avg: 2.0,
    dmg: () => 0.2,
  });
}

function band(B, R, M, len, y, prof, ext = 0, avg = 1.6) {
  B.g.at(M, (g) => {
    let x = -ext;
    for (const w of split(R, len + 2 * ext, avg, 0.2)) {
      setStone(g, R, MAT.DRESSED, 0.5);
      sideProfile(
        g,
        prof.map(([z, v]) => [z, y + v]),
        x + 0.006,
        x + w - 0.006,
        0.02,
      );
      x += w;
    }
  });
}
const CORDON = [
  [-0.5, -0.1],
  [0.1, -0.1],
  [0.2, 0],
  [0.22, 0.1],
  [0.18, 0.2],
  [0.05, 0.26],
  [-0.5, 0.26],
];
const CORNICE = [
  [-0.6, -0.45],
  [0.04, -0.45],
  [0.1, -0.32],
  [0.26, -0.2],
  [0.3, -0.14],
  [0.3, 0],
  [-0.8, 0],
];

function elevation(B, R, M, len, H, ops, o = {}) {
  const hf = fams(B),
    fam = o.fam ?? hf.ash,
    tal = o.tal ?? 1.6,
    out = tal * (o.batter ?? 0.28);
  const holes = ops.map((q) => ({ x0: q.x - q.W / 2, x1: q.x + q.W / 2, y0: q.y, y1: q.y + q.H }));
  const base = tal > 0 ? tal : 0;
  const snaps = holes.flatMap((q) => [q.y0 - base, q.y1 - base]);
  const cs = courses(R, H - base, fam.h, 0.12, snaps).map(([a, b]) => [a + base, b + base]);
  wall(B, fam, R, M, len, H, holes, { cs, wjit: 0.3, jit: 0.008, dmg: dmgFn(M, H) });
  const gaps = ops.filter((q) => q.y < tal - 0.05).map((q) => [q.x - q.W / 2 + 0.2, q.x + q.W / 2 - 0.2]);
  if (tal > 0) {
    batterWall(B, R, hf.rock, M, len, 0, tal, (y) => (tal - y) * (out / tal), {
      gaps,
      core: !gaps.length,
      ch: tal / 2,
    });
    let x = -0.25;
    for (const [a, b] of [...gaps, [len + 0.25, len + 0.25]]) {
      if (a - x > 0.5) band(B, R, cat(M, T(x, 0, 0)), a - x, tal - 0.26, CORDON);
      x = b;
    }
  }
  if (o.foot !== false) footing(B, R, M, len, out, 0);
  for (const q of ops)
    B.g.at(cat(M, T(q.x, q.y, 0)), (g) => {
      const r = bay(g, R, {
        depth: 1.0,
        arch: true,
        proud: 0.06,
        bars: 'wood',
        courses: cs.filter(([a]) => a >= q.y - 0.01 && a < q.y + q.H - 0.01).map(([a, b]) => [a - q.y, b - q.y]),
        fill: fam === hf.later ? MAT.DRESSED : MAT.GRANITE,
        ...q,
      });
      if (q.kind === 'lit' || q.lit) B.W.light(apply(g.xf, r.out), [1, 0.6, 0.3], q.power ?? 0.8, 10);
      if (q.y < tal - 0.05 && q.y >= 0)
        for (const s of [-1, 1]) {
          const n = Math.max(1, Math.round((tal + 0.2) / 0.6));
          for (let i = 0; i < n; i++) {
            const a = -q.y - 0.5 + ((tal + 0.7) * i) / n;
            stoneBox(
              g,
              R,
              s * (q.w / 2 + 0.3),
              a + 0.01,
              -0.5,
              s * (q.W / 2 + 0.25),
              a + (tal + 0.7) / n - 0.01,
              out + 0.05 - i * 0.08,
            );
          }
          g.set(MAT.GRANITE);
          cbox(g, (s * q.w) / 2, -q.y - 0.5, -1.0, (s * q.W) / 2, 0, 0.2, 0);
        }
      if (q.steps && q.y > 0.05) {
        const n = Math.ceil(q.y / 0.22);
        for (let i = 0; i < n; i++)
          stoneBox(g, R, -q.w / 2 - 0.3, -q.y - 0.5, -0.3, q.w / 2 + 0.3, -(i * q.y) / n, 0.6 + i * 0.38, 0.025);
      }
    });
  if (o.quoins !== false)
    cs.forEach(([a, b], i) => {
      const w = i % 2 ? 0.65 : 1.1;
      for (const s of [0, 1]) {
        if (holes.some((q) => (a + b) / 2 > q.y0 && (a + b) / 2 < q.y1 && (s ? q.x1 > len - w : q.x0 < w))) continue;
        if ((s ? o.gr : o.gl) === 0) continue;
        place(B.bins, hf.quoin, R, M, s ? len - w / 2 + 0.03 : w / 2 - 0.03, a, w, b - a, 0.2 * R(), {
          z: 0.035,
          jit: 0.004,
          tilt: 0,
        });
      }
    });
  if (o.cornice !== false) band(B, R, M, len, H, CORNICE, 0.3);
}
const sidesOf = (M, Lx, Lz) => ({
  s: [cat(M, T(-Lx / 2, 0, Lz / 2)), Lx],
  n: [cat(M, cat(T(Lx / 2, 0, -Lz / 2), rotY(Math.PI))), Lx],
  e: [cat(M, cat(T(Lx / 2, 0, Lz / 2), rotY(Math.PI / 2))), Lz],
  w: [cat(M, cat(T(-Lx / 2, 0, -Lz / 2), rotY(-Math.PI / 2))), Lz],
});

function body(B, R, M, Lx, Lz, H, ops, o = {}) {
  const S = sidesOf(M, Lx, Lz);
  for (const k in S) if (ops[k] !== null) elevation(B, R, S[k][0], S[k][1], H, ops[k] || [], { ...o, ...(o[k] || {}) });
  let fd = 5;
  for (const k in S) fd = Math.max(fd, footDepth(B, S[k][0], S[k][1], 0.5));
  B.g.at(M, (g) => {
    const i = Math.min(1.7, Lz / 3);
    g.set(MAT.GRANITE, { cavity: 0.5, ao: 0.4 });
    cbox(g, -Lx / 2 + i, -fd, -Lz / 2 + i, Lx / 2 - i, H - 0.05, Lz / 2 - i, 0);
    cbox(g, -Lx / 2 + 0.1, -fd, -Lz / 2 + 0.1, Lx / 2 - 0.1, -0.05, Lz / 2 - 0.1, 0);
  });
  return S;
}

function infill(B, R, M, len, H, rise, hAt, fam) {
  fam = fam ?? fams(B).ash;
  for (let y = 0; y < rise - 0.15; y += 0.5) {
    const hh = Math.min(0.5, rise - y),
      m = y + hh;
    let a = 0,
      b = len;
    while (a < len && hAt(a) < m) a += 0.05;
    while (b > a && hAt(b) < m) b -= 0.05;
    if (b - a < 0.25) break;
    wall(B, fam, R, M, len, hh, [], { cs: [[H + y, H + y + hh]], span: () => [a, b], dmg: dmgFn(M, H + rise) });
  }
  B.g.at(M, (g) => {
    g.set(MAT.GRANITE, { seed: R(), ao: 0.85 });
    const p = [[0, H - 0.2]];
    for (let i = 0; i <= 24; i++) {
      const x = (len * i) / 24;
      p.push([x, H + Math.max(0, hAt(x))]);
    }
    p.push([len, H - 0.2]);
    extrude(g, p, -0.7, -0.07);
  });
}

function roof(B, R, M, S, Lx, Lz, H, prof, o = {}) {
  const hf = fams(B),
    half = Lz / 2 + (o.over ?? 0.1),
    rowW = o.row ?? 0.85;
  const pts = [];
  let acc = 0;
  const zs = [];
  for (let i = 0; i <= 100; i++) {
    const z = mix(-half, half, i / 100),
      y = prof(z);
    if (i) acc += Math.hypot(z - zs[i - 1][0], y - zs[i - 1][1]);
    zs.push([z, y, acc]);
  }
  const at = (s) => {
    let i = 1;
    while (i < 100 && zs[i][2] < s) i++;
    const [a, b, c] = zs[i - 1],
      [d, e, f] = zs[i],
      t = (s - c) / (f - c || 1);
    return [mix(a, d, t), mix(b, e, t)];
  };
  const n = Math.max(2, Math.round(acc / rowW));
  for (let i = 0; i <= n; i++) pts.push(at((acc * i) / n));
  const inset = o.inset ?? 0.5;
  let maxH = 0;
  for (const z of zs) maxH = Math.max(maxH, z[1]);
  for (let i = 0; i < n; i++) {
    const [z0, y0] = pts[i],
      [z1, y1] = pts[i + 1],
      l = Math.hypot(z1 - z0, y1 - y0),
      Y = [0, (y1 - y0) / l, (z1 - z0) / l],
      Z = [0, Y[2], -Y[1]];
    let x = -Lx / 2 + inset;
    for (const w of split(R, Lx - 2 * inset, (o.fam ?? hf.slab).w, 0.3)) {
      place(
        B.bins,
        o.fam ?? hf.slab,
        R,
        cat(M, F([-1, 0, 0], Y, Z, [x + w / 2, H + y0, z0])),
        0,
        0,
        w,
        l + 0.04,
        R() * 0.3,
        { jit: 0.008, tilt: 0 },
      );
      x += w;
    }
  }
  infill(B, R, S.e[0], Lz, H, maxH, (x) => prof(Lz / 2 - x) - 0.05, o.wallFam);
  infill(B, R, S.w[0], Lz, H, maxH, (x) => prof(x - Lz / 2) - 0.05, o.wallFam);
  B.g.at(M, (g) => {
    g.set(MAT.MORTAR, { cavity: 0.6, ao: 0.7, tint: [0.9, 0.9, 0.9] });
    sideProfile(
      g,
      [[-half, H - 0.4], ...zs.filter((_, i) => i % 4 === 0).map(([z, y]) => [z, H + y - 0.06]), [half, H - 0.4]],
      -Lx / 2 + 0.4,
      Lx / 2 - 0.4,
    );
    const strip = (x0, x1, lift, th) => {
      const m = Math.max(4, Math.round(acc / 1.0));
      for (let i = 0; i < m; i++) {
        const [za, ya] = at((acc * i) / m + 0.006),
          [zb, yb] = at((acc * (i + 1)) / m - 0.006),
          P = (x, z, y) => [x, H + y, z];
        setStone(g, R, MAT.DRESSED, 0.55);
        hexa(
          g,
          [
            P(x0, za, ya - th),
            P(x1, za, ya - th),
            P(x0, za, ya + lift),
            P(x1, za, ya + lift),
            P(x0, zb, yb - th),
            P(x1, zb, yb - th),
            P(x0, zb, yb + lift),
            P(x1, zb, yb + lift),
          ],
          0.025,
        );
      }
    };
    for (const s of [-1, 1]) strip(s * (Lx / 2 - inset - 0.05), s * (Lx / 2 + 0.2), o.lip ?? 0.3, 0.45);
    for (const r of o.ribs || []) strip(r - 0.28, r + 0.28, 0.22, 0.2);
  });
}
const vault = (Lz, rise) => {
  const hs = Lz / 2,
    rr = (hs * hs + rise * rise) / (2 * rise);
  return (z) => {
    const d = Math.min(Math.abs(z), rr - 0.01);
    return rise - rr + Math.sqrt(rr * rr - d * d);
  };
};
const pitch = (Lz, rise) => (z) => rise * (1 - Math.abs(z) / (Lz / 2));

function curtain(B, R, M, a, b, h, o = {}) {
  const th = o.th ?? 1.4,
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    len = Math.hypot(dx, dz),
    ux = dx / len,
    uz = dz / len,
    bat = o.batter ?? 0.18,
    fam = o.fam ?? fams(B).ash;
  const A = cat(M, face(a[0] - (uz * th) / 2, 0, a[1] + (ux * th) / 2, -uz, ux)),
    C = cat(M, face(b[0] + (uz * th) / 2, 0, b[1] - (ux * th) / 2, uz, -ux));
  const fd = footDepth(B, A, len, 1);
  batterWall(B, R, fam, A, len, 0, h, (y) => (h - y) * bat, { gl: 0.2, gr: 0.2, ch: h / Math.round(h / 0.65) });
  batterWall(B, R, fam, C, len, 0, h, () => 0, { gl: 0, gr: 0, ch: h / Math.round(h / 0.65), dmg: () => 0.05 });
  footing(B, R, A, len, h * bat, 0, { gl: 0.5, gr: 0.5 });
  const bt = h * bat;
  B.g.at(A, (g) => {
    g.set(MAT.GRANITE, { seed: 0.37, ao: 0.9 });
    hexa(
      g,
      [
        [0, -fd, -th + 0.1],
        [len, -fd, -th + 0.1],
        [0, h, -th + 0.1],
        [len, h, -th + 0.1],
        [0, -fd, bt - 0.1],
        [len, -fd, bt - 0.1],
        [0, h, -0.1],
        [len, h, -0.1],
      ],
      0,
    );
  });
  let x = 0;
  for (const w of split(R, len, 1.4, 0.2)) {
    place(B.bins, fams(B).cope, R, A, x + w / 2, h, w, 0.32, R() * 0.4, {
      z: 0.12,
      sz: th + 0.24,
      jit: 0.005,
      tilt: 0,
    });
    x += w;
  }
}
function pier(B, R, M, x, z, w, h, o = {}) {
  const P = cat(M, T(x, 0, z));
  for (const k in sidesOf(P, w, w)) {
    const [S] = sidesOf(P, w, w)[k];
    batterWall(B, R, o.fam ?? fams(B).rock, S, w, 0, h, (y) => (h - y) * 0.08);
    footing(B, R, S, w, h * 0.08, 0);
  }
  B.g.at(P, (g) => {
    g.set(MAT.GRANITE);
    cbox(g, -w / 2 + 0.1, -1, -w / 2 + 0.1, w / 2 - 0.1, h, w / 2 - 0.1, 0);
    setStone(g, R, MAT.DRESSED, 0.6);
    const e = w / 2 + 0.15;
    cbox(g, -e, h, -e, e, h + 0.25, e, 0.05);
    const f = w / 2;
    hexa(
      g,
      [
        [-f, h + 0.25, -f],
        [f, h + 0.25, -f],
        [-0.3, h + 0.45, -0.3],
        [0.3, h + 0.45, -0.3],
        [-f, h + 0.25, f],
        [f, h + 0.25, f],
        [-0.3, h + 0.45, 0.3],
        [0.3, h + 0.45, 0.3],
      ],
      0.03,
      4,
    );
  });
}

function stack(B, R, M, w, d, h, o = {}) {
  const fam = o.fam ?? fams(B).ash,
    S = sidesOf(M, w, d),
    bt = o.batter ?? 0.04;
  for (const k in S) if (o.foot) footing(B, R, S[k][0], S[k][1], h * bt, 0);
  for (const k in S)
    batterWall(B, R, fam, S[k][0], S[k][1], 0, h, (y) => (h - y) * bt, { ch: 0.5, avg: 0.9, dmg: () => 0.05 });
  B.g.at(M, (g) => {
    g.set(MAT.GRANITE);
    cbox(g, -w / 2 + 0.1, 0, -d / 2 + 0.1, w / 2 - 0.1, h + 0.01, d / 2 - 0.1, 0);
    setStone(g, R, MAT.DRESSED, 0.6);
    cbox(g, -w / 2 - 0.12, h - 0.7, -d / 2 - 0.12, w / 2 + 0.12, h - 0.45, d / 2 + 0.12, 0.03);
    cbox(g, -w / 2 - 0.22, h, -d / 2 - 0.22, w / 2 + 0.22, h + 0.2, d / 2 + 0.22, 0.04);
    cbox(g, -w / 2 - 0.05, h + 0.2, -d / 2 - 0.05, w / 2 + 0.05, h + 0.4, d / 2 + 0.05, 0.06);
    if (o.cowl) {
      for (const sx of [-1, 1])
        cbox(g, sx * (w / 2 - 0.1), h + 0.4, -d / 2 + 0.1, sx * (w / 2 - 0.45), h + 1.0, d / 2 - 0.1, 0.03);
      g.set(MAT.MORTAR, { cavity: 1, ao: 0.15 });
      cbox(g, -w / 2 + 0.4, h + 0.4, -0.1, w / 2 - 0.4, h + 1.0, 0.1, 0);
      setStone(g, R, MAT.DRESSED, 0.6);
      cbox(g, -w / 2 - 0.05, h + 1.0, -d / 2 - 0.05, w / 2 + 0.05, h + 1.25, d / 2 + 0.05, 0.04);
    } else
      for (const sx of o.flues ?? [-0.4, 0.4]) {
        g.set(MAT.IRON, { wear: 0.6 });
        lathe(
          g,
          [
            [0.28, h + 0.4],
            [0.22, h + 0.6],
            [0.2, h + 1.2],
            [0.27, h + 1.25],
            [0.27, h + 1.38],
            [0.15, h + 1.38],
            [0.15, h + 0.9, 1, 0, 0.2],
            [0, h + 0.9],
          ],
          14,
          { x: sx },
        );
      }
  });
}
function buttress(B, R, M, x, h, out = 1.3, w = 1.2) {
  B.g.at(cat(M, T(x, 0, 0)), (g) => {
    const n = Math.round(h / 0.8),
      hh = h / n;
    let y = -3;
    const o = (yy) => mix(out, 0.45, clamp(yy / h));
    for (let i = -1; i < n; i++) {
      const y1 = (i + 1) * hh;
      setStone(g, R, MAT.GRANITE, 0.45);
      hexa(
        g,
        [
          [-w / 2, y, -0.5],
          [w / 2, y, -0.5],
          [-w / 2, y1 - 0.015, -0.5],
          [w / 2, y1 - 0.015, -0.5],
          [-w / 2, y, o(y)],
          [w / 2, y, o(y)],
          [-w / 2, y1 - 0.015, o(y1)],
          [w / 2, y1 - 0.015, o(y1)],
        ],
        0.035,
        16,
      );
      y = y1;
    }
    setStone(g, R, MAT.DRESSED, 0.6);
    sideProfile(
      g,
      [
        [-0.4, h],
        [0.52, h],
        [0.52, h + 0.12],
        [-0.4, h + 0.8],
      ],
      -w / 2 - 0.06,
      w / 2 + 0.06,
      0.03,
    );
  });
}

function passage(B, R, a, b, w = 3.4, o = {}) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    len = Math.hypot(dx, dz),
    rise = b[1] - a[1],
    M = face(a[0], a[1], a[2], dx / len, dz / len),
    hf = fams(B);
  const n = o.bays ?? Math.max(1, Math.round(Math.abs(rise) / 1.5)),
    bl = len / n,
    H = o.h ?? 3.1,
    prof = pitch(w, o.rise ?? 1.35);
  let lo = 0;
  for (let i = 0; i <= 12; i++)
    for (const s of [-1, 1]) {
      const p = apply(M, [(s * w) / 2, 0, (len * i) / 12]);
      lo = Math.min(lo, B.ground(p[0], p[2]) - p[1]);
    }
  const fd = clamp(1.5 - lo, 3, 14);
  for (let i = 0; i < n; i++) {
    const fl = n === 1 ? 0 : (rise * (i + 0.5)) / n,
      top = Math.max(fl + H, i === n - 1 ? rise + H - 0.6 : -99);
    const BM = cat(M, cat(T(0, 0, (i + 0.5) * bl), rotY(-Math.PI / 2))),
      S = sidesOf(BM, bl, w);
    const lift = top - H;
    for (const [k, s] of [
      ['s', -1],
      ['n', 1],
    ]) {
      const F0 = cat(S[k][0], T(0, lift, 0)),
        lit = o.lit && i % 2 === (o.litPhase ?? 0);
      const ops =
        bl > 2.4 && i < n - 1
          ? [
              {
                x: bl / 2,
                y: 0.9,
                W: 1.7,
                H: 1.8,
                w: 0.7,
                h: 1.2,
                sill: 0.25,
                kind: lit && (s === o.lit || o.lit === 2) ? 'lit' : 'dark',
                grille: true,
                ring: 0.28,
                depth: 0.6,
                power: 0.5,
              },
            ]
          : [];
      elevation(B, R, F0, bl, H, ops, { tal: 0, foot: false, quoins: false, fam: hf.ash });
      batterWall(B, R, hf.rock, S[k][0], bl, -fd, lift, (y) => 0.1 + Math.max(0, lift - y) * 0.04, {
        gl: 0,
        gr: 0,
        ch: 1.0,
        avg: 1.8,
        dmg: () => 0.1,
      });
    }
    B.g.at(BM, (g) => {
      g.set(MAT.GRANITE, { seed: 0.3 });
      cbox(g, -bl / 2, -fd, -w / 2 + 0.1, bl / 2, lift, w / 2 - 0.1, 0);
      cbox(g, -bl / 2, lift, -w / 2 + 1.0, bl / 2, top, w / 2 - 1.0, 0);
      cbox(g, -bl / 2, top - 0.3, -w / 2 + 0.1, bl / 2, top, w / 2 - 0.1, 0);
      cbox(g, -bl / 2 + 0.1, lift, -w / 2 + 0.1, -bl / 2 + 0.6, top, w / 2 - 0.1, 0);
      cbox(g, bl / 2 - 0.6, lift, -w / 2 + 0.1, bl / 2 - 0.1, top, w / 2 - 0.1, 0);
    });
    const tall = (k) => {
      const hh = k ? Math.min(9, top + fd) : 2.4;
      return courses(R, hh, k ? 0.8 : 0.6, 0).map(([p, q]) => [p + top - hh, q + top - hh]);
    };
    for (const k of ['e', 'w'])
      wall(B, hf.ash, R, S[k][0], w, top, [], {
        cs: tall(k === 'e' ? i === n - 1 : i === 0),
        dmg: () => 0.05,
        jit: 0.005,
      });
    roof(B, R, BM, S, bl, w, top, prof, {
      fam: o.slate ? hf.slate : hf.slab,
      row: o.slate ? 0.55 : 0.8,
      over: 0.15,
      inset: 0.45,
      lip: 0.25,
    });
  }
}

const WIN = (x, kind, o = {}) => ({ x, y: 1.9, W: 2.3, H: 2.8, w: 1.2, h: 2.0, sill: 0.3, kind, ...o });
const SLIT = (x, kind, o = {}) => ({
  x,
  y: 2.2,
  W: 1.9,
  H: 2.3,
  w: 0.8,
  h: 1.5,
  sill: 0.3,
  kind,
  depth: 1.1,
  ring: 0.3,
  ...o,
});
const DOOR = (x, o = {}) => ({
  x,
  y: 0.4,
  W: 3.0,
  H: 3.9,
  w: 1.7,
  h: 3.0,
  sill: 0,
  kind: 'door',
  steps: true,
  ring: 0.42,
  ...o,
});
export {
  fams,
  footDepth,
  face,
  batterWall,
  footing,
  band,
  CORDON,
  sidesOf,
  body,
  roof,
  vault,
  pitch,
  curtain,
  pier,
  stack,
  buttress,
  passage,
  WIN,
  SLIT,
  DOOR,
  setStone,
};
