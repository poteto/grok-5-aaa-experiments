import {
  rng,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp3,
  perp,
  rot,
  cone,
  ortho,
  mix,
  sat,
  ss,
  clamp,
  quatFrom,
  ModuleBuilder,
  TreeBuilder,
  growPath,
  vnoise3,
} from './util.js';
import { moduleArea } from './conifer-common.js';
import { growLimbs } from './pine-limbs.js';
import { growClumps, profile, roles, limbTo } from './clumps.js';

export const species = 'pine';
const UP = [0, 1, 0];

function shoot(mb, R, p0, d0, L, o) {
  const n = 4,
    pts = growPath(p0, d0, L, n, 0.004, 0.0022, (t, d) => add(mad(d, o.up, o.lift), mul(R.dir(), 0.08)));
  for (let i = 0; i < n; i++) mb.twig(pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]);
  const bare = o.bare ?? 0.25,
    count = Math.round(L * (1 - bare) * o.dens);
  let az = R() * 6.28;
  const st = R.g() * 0.18;
  for (let k = 0; k < count; k++) {
    const u = bare + ((1 - bare) * (k + R())) / count,
      s = u * n,
      i = Math.min(n - 1, Math.floor(s)),
      f = s - i;
    const p = lerp3(pts[i], pts[i + 1], f),
      d = norm(sub(pts[i + 1], pts[i]));
    az += 2.39996;
    const age = (u - bare) / (1 - bare);
    const tilt = mix(1.15, 0.35, Math.pow(age, 1.6)) + R.g() * 0.12;
    const nl = o.nl * (0.8 + 0.3 * R()) * mix(1, 0.75, ss(0.85, 1, age));
    const nd = cone(d, tilt, az),
      side = norm(cross(nd, d));
    for (const sg of [-1, 1]) {
      const dd = norm(add(mad(nd, side, sg * 0.16), mul(R.dir(), 0.1)));
      mb.leaf(
        mad(p, nd, 0.003),
        mul(dd, nl),
        add(d, mul(o.up, 0.5)),
        o.nw,
        0,
        sat(age * 0.7 + 0.15 + R.g() * 0.12 + (o.tone || 0) + st),
      );
    }
  }
  if (o.cone && R() < o.cone) {
    const p = pts[2],
      d = norm(sub(pts[3], pts[2])),
      cd = norm(add(cone(d, 2.2, R() * 6.28), [0, 0, -0.5]));
    mb.leaf(p, mul(cd, 0.045), d, 0.03, 1, 0.5);
  }
  return pts;
}

function spray(R, name, o) {
  const mb = new ModuleBuilder(name),
    up = o.up || [0, 0, 1];
  const L = o.len,
    n = 5;
  const main = growPath([0, 0, 0], [0, 1, 0], L, n, 0.009, 0.004, (t, d) =>
    add(mad(d, up, o.lift * 0.8), mul(R.dir(), 0.12)),
  );
  const so = { up, lift: o.lift, dens: o.dens, nl: o.nl, nw: o.nw, cone: o.cone, tone: o.tone };
  const cut = 3;
  for (let i = 0; i < cut; i++) mb.twig(main[i], main[i + 1], main[i][3], main[i + 1][3]);
  const endD = norm(sub(main[cut + 1], main[cut]));
  shoot(mb, R, main[cut], endD, L * 0.45, { ...so, bare: 0.1 });
  for (let w = 1; w <= cut; w++) {
    const p = main[w],
      d = norm(sub(main[w + 1], main[w]));
    const cnt = R.i(o.side[0], o.side[1]);
    for (let k = 0; k < cnt; k++) {
      let az = (k / cnt) * 6.283 + R() * 1.2;
      let sd = cone(d, o.spread * R.r(0.8, 1.2), az);
      sd = norm(mad(sd, up, -dot(sd, up) * o.flat + 0.15));
      const sl = L * mix(0.62, 0.36, w / cut) * R.r(0.7, 1.2);
      if (sl > 0.28 && R() < o.fork) {
        const mid = growPath(p, sd, sl * 0.5, 2, 0.005, 0.004, (t, dd) => mad(dd, up, o.lift));
        mb.twig(mid[0], mid[1], 0.005, 0.0045);
        mb.twig(mid[1], mid[2], 0.0045, 0.004);
        const md = norm(sub(mid[2], mid[1]));
        shoot(mb, R, mid[2], md, sl * 0.6, { ...so, bare: 0.15 });
        for (let j = 0; j < 2; j++)
          shoot(mb, R, mid[2], norm(mad(cone(md, 0.8, j * 3.14 + R()), up, 0.3)), sl * 0.42, {
            ...so,
            bare: 0.15,
            cone: 0,
          });
      } else shoot(mb, R, p, sd, sl, { ...so, bare: 0.3 });
    }
  }
  return mb.build({ role: o.role });
}

export function buildKit(seed = 1) {
  const R = rng(seed * 7 + 101);
  const shapes = [
    { name: 'needle', kind: 'needle', aspect: 0.04, fill: 0.85, fold: 0, curl: 0.1 },
    { name: 'cone', kind: 'fruit', aspect: 0.65, fill: 0.75, fold: 0, curl: 0, color: [0.11, 0.085, 0.05] },
  ];
  const base = {
    len: 0.55,
    lift: 0.22,
    dens: 400,
    nl: 0.06,
    nw: 0.0026,
    side: [3, 3],
    spread: 0.9,
    flat: 0.6,
    fork: 0.6,
    cone: 0.04,
    tone: R.g() * 0.05,
  };
  const modules = [
    spray(R, 'full-a', { ...base, role: 'full' }),
    spray(R, 'full-b', { ...base, len: 0.62, role: 'full' }),
    spray(R, 'full-c', { ...base, len: 0.5, side: [3, 4], role: 'full' }),
    spray(R, 'up-a', { ...base, len: 0.5, up: [0, 1, 0.25], lift: 0.15, flat: 0, spread: 0.7, role: 'up', tone: 0.1 }),
    spray(R, 'up-b', { ...base, len: 0.55, up: [0, 1, 0.2], lift: 0.15, flat: 0, spread: 0.75, role: 'up', tone: 0.1 }),
    spray(R, 'flat-a', {
      ...base,
      len: 0.65,
      flat: 0.85,
      lift: 0.2,
      side: [3, 3],
      spread: 1.0,
      role: 'flat',
      tone: -0.1,
    }),
    spray(R, 'flat-b', {
      ...base,
      len: 0.6,
      flat: 0.8,
      lift: 0.22,
      side: [3, 4],
      spread: 1.0,
      role: 'flat',
      tone: -0.08,
    }),
    spray(R, 'thin-a', { ...base, len: 0.6, dens: 360, side: [2, 2], fork: 0.3, role: 'thin', tone: -0.12 }),
    spray(R, 'young-a', {
      ...base,
      len: 0.45,
      up: [0, 0.8, 0.6],
      lift: 0.2,
      flat: 0.2,
      nl: 0.065,
      role: 'young',
      tone: 0.12,
    }),
  ];
  for (const m of modules) m.area = moduleArea(m, shapes);
  return {
    species,
    shapes,
    modules,
    optics: {
      R: [0.098, 0.102, 0.04],
      T: [0.038, 0.044, 0.008],
      Rback: [0.098, 0.102, 0.042],
      rough: 0.6,
      young: [0.124, 0.13, 0.048],
    },
    twigColor: [0.13, 0.09, 0.055],
    wind: { trunkHz: 0.6, limbHz: 1.3, flutterHz: 4, flutter: 0.2, stiff: 0.75 },
  };
}

export const variants = [
  {
    id: 'sapling',
    height: 3.6,
    age: 0.1,
    exposure: 0.3,
    crowd: 0.2,
    cr: 0.88,
    w: 0.55,
    env: [0.85, 0.8, 0.1],
    n: 16,
    pad: 0.8,
  },
  {
    id: 'young',
    height: 6.5,
    age: 0.25,
    exposure: 0.3,
    crowd: 0.35,
    cr: 0.82,
    w: 0.42,
    env: [0.8, 0.8, 0.15],
    n: 24,
    pad: 0.75,
  },
  {
    id: 'spire',
    height: 12,
    age: 0.45,
    exposure: 0.3,
    crowd: 0.6,
    cr: 0.72,
    w: 0.3,
    env: [0.75, 0.85, 0.25],
    n: 30,
    pad: 0.7,
    depth: 1.3,
  },
  {
    id: 'spire-b',
    height: 10,
    age: 0.5,
    exposure: 0.4,
    crowd: 0.5,
    cr: 0.7,
    w: 0.36,
    env: [0.7, 0.75, 0.3],
    n: 26,
    pad: 0.7,
    depth: 1.4,
  },
  {
    id: 'mid',
    height: 9,
    age: 0.6,
    exposure: 0.35,
    crowd: 0.5,
    cr: 0.7,
    w: 0.46,
    env: [0.6, 0.55, 0.3],
    n: 24,
    pad: 0.6,
  },
  {
    id: 'mid-b',
    height: 10.5,
    age: 0.7,
    exposure: 0.3,
    crowd: 0.55,
    cr: 0.65,
    w: 0.44,
    env: [0.55, 0.5, 0.35],
    n: 24,
    pad: 0.58,
  },
  {
    id: 'stand',
    height: 12.5,
    age: 0.75,
    exposure: 0.2,
    crowd: 0.8,
    cr: 0.55,
    w: 0.36,
    env: [0.55, 0.5, 0.35],
    n: 22,
    pad: 0.6,
  },
  {
    id: 'edge',
    height: 8,
    age: 0.7,
    exposure: 0.45,
    crowd: 0.3,
    cr: 0.78,
    w: 0.58,
    env: [0.6, 0.5, 0.25],
    n: 24,
    pad: 0.58,
  },
  {
    id: 'open',
    height: 9.5,
    age: 0.85,
    exposure: 0.45,
    crowd: 0.05,
    cr: 0.8,
    w: 0.66,
    env: [0.55, 0.45, 0.3],
    n: 26,
    pad: 0.55,
    sep: 1.25,
  },
  {
    id: 'rock',
    height: 6,
    age: 0.85,
    exposure: 0.6,
    crowd: 0.15,
    cr: 0.82,
    w: 0.8,
    env: [0.5, 0.4, 0.25],
    n: 20,
    pad: 0.55,
  },
  {
    id: 'coastal',
    height: 6.5,
    age: 0.9,
    exposure: 0.9,
    crowd: 0.1,
    cr: 0.75,
    w: 0.75,
    env: [0.45, 0.4, 0.3],
    n: 16,
    pad: 0.5,
    sep: 1.3,
  },
  {
    id: 'veteran',
    height: 11,
    age: 1.0,
    exposure: 0.5,
    crowd: 0.3,
    cr: 0.68,
    w: 0.62,
    env: [0.45, 0.38, 0.35],
    n: 24,
    pad: 0.52,
    sep: 1.25,
  },
  {
    id: 'snag',
    height: 7,
    age: 1.0,
    exposure: 0.6,
    crowd: 0.3,
    cr: 0.6,
    w: 0.5,
    env: [0.5, 0.4, 0.3],
    n: 9,
    pad: 0.5,
    dead: 1,
  },
];

const over = (V, P, k) => (V.over ? { ...P, ...V.over(P, k) } : P);

export function growTree(kit, V, seed = 1) {
  const R = rng(seed * 977 + Math.round(V.height * 131) + Math.round(V.age * 57));
  const H = V.height,
    age = V.age,
    ex = V.exposure,
    cr = V.crowd,
    dead = V.dead || 0;
  const ro = roles(kit),
    pick = (r) => R.pick(ro[r]);
  const ratio = V.cr ?? clamp(mix(0.9, 0.72, age) - 0.2 * cr, 0.4, 0.95);
  const base = H * (1 - ratio),
    rad = H * (V.w ?? mix(0.6, 0.38, cr)) * 0.5;
  const wind = ss(0.35, 1, ex),
    old = ss(0.5, 1, age);
  const dbh = H * mix(0.018, 0.026, age) * mix(1.1, 0.85, cr) * mix(1, 1.2, ex);
  const lean = H * (0.02 + 0.16 * wind * wind + 0.02 * R());
  const env = profile(...(V.env || [0.6, 0.55, 0.3]));
  const flatTop = ss(0.6, 0.4, (V.env || [0.6, 0.5])[1]);
  const topY = dead ? H * 0.85 : H - 0.25 - 0.3 * flatTop;
  const stems = [{ base: [0, 0], top: [lean, topY, R.g() * 0.2], r: dbh * 0.5, rec: 1.8 }];
  const n = V.n || 22,
    ch = H - base;
  const cr0 = clamp(Math.sqrt((2 * rad * ch) / n) * 0.95, 0.35, 1.5);
  const gapA = R() * 6.283,
    gapU = R.r(0.25, 0.7);
  const T =
    !dead && age < 0.8
      ? growLimbs(kit, V, R, V.limbs)
      : growClumps(
          kit,
          R,
          over(
            V,
            {
              H,
              stems,
              base,
              env,
              rad,
              dead,
              clumps: n,
              clumpR: [cr0 * 0.6, cr0 * 1.35],
              clumpY: V.pad ?? 0.6,
              sep: V.sep ?? mix(1.05, 1.25, age),
              clumpScale: (u) => mix(1.1, 0.65, u * u),
              inset: 0.7,
              fill: 0.7,
              stretch: 1.35,
              through: 0.3,
              tie: 0.6,
              asym: 0.12 + 0.15 * R(),
              asymA: wind > 0.3 ? R.g() * 0.4 : undefined,
              noise: 0.2 + 0.2 * age,
              wind,
              roof: wind > 0.4 ? (x) => H * (1.03 - 0.3 * wind * sat(0.5 - x / (rad * 2))) : null,
              skip: (c, u, a) =>
                age > 0.4 &&
                Math.abs(Math.atan2(Math.sin(a - gapA), Math.cos(a - gapA))) < 0.8 &&
                Math.abs(u - gapU) < 0.13,
              wig: 0.012 + 0.03 * ex + 0.015 * age,
              smooth: 2,
              tipR: clamp(rad * mix(0.3, 0.45, flatTop), 0.3, 1.1),
              tipY: mix(1.5, 0.7, flatTop),
              tipK: 0.9,
              rise: (u) => mix(mix(0.25, -0.05, age), 0.7, u),
              bow: (u) => mix(mix(0.04, -0.08, age), 0.05, u),
              wob: 0.04 + 0.08 * age,
              under: 0.3,
              share: cr0 * 1.3,
              limbK: mix(0.009, 0.016, age),
              depth: (q) => (V.depth ?? 1.5) * 0.85 * mix(0.9, 1.05, q.u),
              omega: 0.3,
              scale: clamp(0.85 + H * 0.03, 0.9, 1.2),
              maxInst: 560,
              shell: 0.6,
              lump: 0.6,
              hollow: 0.4,
              inner: 0.5,
              toneVar: 0.12,
              minY: 0.4,
              place: (c, R) => {
                const up = c.o[1];
                let role =
                  age < 0.3
                    ? R() < 0.5
                      ? 'young'
                      : 'full'
                    : (c.q.tip && R() < 0.6) || (up > 0.6 && R() < 0.2)
                      ? 'up'
                      : up < -0.1
                        ? R() < 0.4
                          ? 'thin'
                          : 'flat'
                        : R() < 0.45
                          ? 'flat'
                          : 'full';
                const h = norm([c.out[0], 0, c.out[2]]);
                const dir =
                  role === 'up'
                    ? norm([h[0] * 0.6, 1, h[2] * 0.6])
                    : norm([h[0], role === 'young' ? 0.45 : role === 'flat' ? 0.0 : 0.2 + 0.25 * c.u, h[2]]);
                return { mod: pick(role), dir, up: role === 'up' ? h : UP, j: 0.35, flex: 0.6 };
              },
              wood: (tb, stems, onStem, C, R) => {
                const t0 = stems[0].bi;
                if (age > 0.3)
                  for (let y = Math.max(1.0, base * 0.4); y < base + 0.3; y += R.r(0.35, 0.7)) {
                    const p = onStem(stems[0], y);
                    for (let k = R.i(1, 3); k > 0; k--) {
                      const a = R() * 6.283,
                        L = R.r(0.25, 1.1) * (H / 10 + 0.3);
                      tb.branch(
                        growPath(p, norm([Math.cos(a), R.r(-0.3, 0.2), Math.sin(a)]), L, 3, 0.02, 0.006, () =>
                          add([Math.cos(a), -0.25, Math.sin(a)], mul(R.dir(), 0.3)),
                        ),
                        t0,
                        1,
                        { dead: 1, minR: 0.012 + L * 0.012 },
                      );
                    }
                  }
                if (dead)
                  for (const q of C) {
                    const e = tb.at(q.bi, 1).p;
                    for (let k = 0; k < 3; k++)
                      tb.branch(
                        limbTo(R, e, add(e, [R.g() * 0.8, R.r(-0.2, 0.8), R.g() * 0.8]), { wob: 0.15 }),
                        q.bi,
                        2,
                        { dead: 1, minR: 0.02 },
                      );
                  }
              },
              pipe: 0.0075 * (dbh / (H * 0.024)),
              tipRad: 0.005,
              flare: 0.3 + 0.2 * ex,
            },
            { cr0, pick },
          ),
        );
  if (ex > 0.5 || age > 0.8) {
    const r0 = T.branches[0].pts[7];
    for (let i = 0, m = R.i(3, 5); i < m; i++) {
      const a = i * 1.4 + R(),
        L = R.r(0.4, 1.0) * (r0 / 0.15);
      const pts = growPath(
        [0, 0.12, 0],
        norm([Math.cos(a), -0.15, Math.sin(a)]),
        L,
        5,
        r0 * 0.45,
        r0 * 0.08,
        (t, d) => [d[0] + R.g() * 0.3, -0.12 - 0.2 * t, d[2] + R.g() * 0.3],
      );
      T.branches.push({ pts: new Float32Array(pts.flat()), parent: 0, order: 1, dead, len: L, root: 1 });
    }
  }
  T.variant = V.id;
  return T;
}
