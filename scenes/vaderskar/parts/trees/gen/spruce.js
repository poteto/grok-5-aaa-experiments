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
import { Shade, pipeRadii, moduleArea } from './conifer-common.js';

export const species = 'spruce';
const UP = [0, 1, 0],
  Z = [0, 0, 1];

function twigN(mb, R, p0, d0, L, o, depth) {
  const n = Math.max(2, Math.round(L / 0.08));
  const pts = growPath(p0, d0, L, n, depth ? 0.0025 : 0.006, 0.0015, (t, d) =>
    add(mad(d, Z, o.droop * (0.5 + t)), mul(R.dir(), 0.06)),
  );
  for (let i = 0; i < n; i++) mb.twig(pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]);
  const cnt = Math.round(L * o.dens);
  for (let k = 0; k < cnt; k++) {
    const u = (k + R()) / cnt;
    if (u < o.bare) continue;
    const s = u * n,
      i = Math.min(n - 1, Math.floor(s)),
      p = lerp3(pts[i], pts[i + 1], s - i),
      d = norm(sub(pts[i + 1], pts[i]));
    let nd = cone(d, R.r(0.6, 1.1), R() * 6.283);
    const dz = dot(nd, Z);
    if (dz < 0) nd = norm(mad(nd, Z, -dz * o.flat * 1.6));
    const nl = o.nl * R.r(0.8, 1.2);
    mb.leaf(
      p,
      mul(nd, nl),
      add(Z, nd),
      o.nw,
      0,
      sat(0.2 + 0.6 * ss(0.5, 1, u) * (depth ? 1 : 0.8) + R.g() * 0.1 + (o.tone || 0)),
    );
  }
  if (depth < 2) {
    const gap = depth ? 0.06 : 0.055;
    let side = 1;
    for (let s = L * (depth ? 0.2 : 0.12); s < L * 0.9; s += gap * R.r(0.7, 1.3)) {
      side = -side;
      if (R() < 0.12) continue;
      const u = s / L,
        f = u * n,
        i = Math.min(n - 1, Math.floor(f)),
        p = lerp3(pts[i], pts[i + 1], f - i),
        d = norm(sub(pts[i + 1], pts[i]));
      let sd = rot(d, ortho(Z, d), side * R.r(0.7, 1.0));
      sd = norm(mad(sd, Z, o.hang * R.r(0.5, 1.3) + R.g() * 0.1));
      const sl = (depth ? L * 0.5 : L * o.wide * (1 - u * 0.75)) * R.r(0.7, 1.2);
      if (sl > 0.04) twigN(mb, R, p, sd, sl, { ...o, bare: 0 }, sl < 0.12 ? 2 : depth + 1);
    }
  }
  return pts;
}

export function buildKit(seed = 1) {
  const R = rng(seed * 13 + 7);
  const shapes = [
    { name: 'needle', kind: 'needle', aspect: 0.1, fill: 0.85, fold: 0, curl: 0.05 },
    { name: 'cone', kind: 'fruit', aspect: 0.3, fill: 0.8, fold: 0, curl: 0, color: [0.13, 0.075, 0.04] },
  ];
  const mk = (name, role, L, o) => {
    const mb = new ModuleBuilder(name);
    const pts = twigN(
      mb,
      R,
      [0, 0, 0],
      [0, 1, 0],
      L,
      { droop: -0.03, dens: 520, nl: 0.024, nw: 0.003, flat: 0.7, hang: -0.1, wide: 0.45, bare: 0.15, ...o },
      0,
    );
    if (o.cones)
      for (let i = 0; i < 2; i++) {
        const p = pts[pts.length - 2 - i];
        mb.leaf(p, [R.g() * 0.02, 0.02, -0.12], [0, 1, 0], 0.038, 1, 0.5);
      }
    const m = mb.build({ role });
    m.area = moduleArea(m, shapes);
    return m;
  };
  const modules = [
    mk('plate-a', 'full', 0.8, {}),
    mk('plate-b', 'full', 0.9, { wide: 0.5 }),
    mk('plate-c', 'full', 0.7, { hang: -0.3 }),
    mk('comb-a', 'comb', 0.85, { hang: -1.1, droop: -0.12, wide: 0.6, flat: 0.2 }),
    mk('comb-b', 'comb', 0.75, { hang: -0.9, droop: -0.1, wide: 0.55, flat: 0.2 }),
    mk('top-a', 'top', 0.5, { flat: 0.2, hang: 0.2, droop: 0.05, tone: 0.12, dens: 650 }),
    mk('top-b', 'top', 0.55, { flat: 0.2, hang: 0.1, droop: 0.03, tone: 0.1, cones: 1 }),
    mk('shade-a', 'shade', 0.7, { dens: 380, flat: 1, tone: -0.15, wide: 0.5 }),
  ];
  return {
    species,
    shapes,
    modules,
    optics: {
      R: [0.066, 0.084, 0.038],
      T: [0.024, 0.032, 0.008],
      Rback: [0.066, 0.084, 0.038],
      rough: 0.5,
      young: [0.09, 0.112, 0.044],
    },
    twigColor: [0.13, 0.085, 0.055],
    wind: { trunkHz: 0.35, limbHz: 1.0, flutterHz: 3.5, flutter: 0.15, stiff: 0.75 },
  };
}

export const variants = [
  { id: 'young', height: 4.5, age: 0.2, exposure: 0.2, crowd: 0.2 },
  { id: 'open', height: 11, age: 0.6, exposure: 0.3, crowd: 0.1 },
  { id: 'mid', height: 8, age: 0.4, exposure: 0.3, crowd: 0.4 },
  { id: 'stand', height: 13.5, age: 0.8, exposure: 0.2, crowd: 0.7 },
  { id: 'stand-b', height: 12, age: 0.7, exposure: 0.4, crowd: 0.5 },
];

export function growTree(kit, V, seed = 1) {
  const R = rng(seed * 571 + Math.round(V.height * 77));
  const tb = new TreeBuilder(species);
  const H = V.height,
    age = V.age,
    cr = V.crowd,
    ex = V.exposure,
    ns = R.i(1, 999);
  const roles = {};
  kit.modules.forEach((m, i) => (roles[m.role] ||= []).push(i));
  const crownRatio = clamp(mix(0.97, 0.7, cr) - 0.08 * age + R.g() * 0.05, 0.45, 0.97),
    cb = H * (1 - crownRatio);
  const maxR = H * mix(0.2, 0.14, cr) * mix(1.25, 1, ss(4, 12, H));
  const nT = Math.round(H * 1.5);
  const trunk = growPath([0, -0.4, 0], [0.02 * ex, 1, 0], H + 0.4, nT, 0.2, 0.01, (t, d) =>
    add(lerp3(d, [0.03 * ex, 1, 0], 0.5), mul(R.dir(), 0.03)),
  );
  const dbh = H * 0.024;
  const t0 = tb.branch(trunk, -1, 0, { minR: dbh * 0.5 });
  const bl = tb.branches[t0].len;
  const asymA = R() * 6.283,
    comb = R.r(0.2, 0.9) * ss(0.3, 0.8, age);
  const ms = clamp(0.7 + H * 0.04, 0.8, 1.3);
  const sites = [];
  for (let y = 1; y < cb; y += R.r(0.3, 0.6))
    for (let k = 0; k < 3; k++) {
      const a = R() * 6.283,
        s = tb.at(t0, (y + 0.4) / bl),
        L = R.r(0.3, 1.2);
      tb.branch(
        growPath(s.p, norm([Math.cos(a), -0.3, Math.sin(a)]), L, 2, 0.015, 0.004, (t, d) => add(d, mul(R.dir(), 0.2))),
        t0,
        1,
        { dead: 1, minR: 0.014 },
      );
    }
  let y = Math.max(cb, 0.4);
  const lost = [R() * 6.283, R.r(0.2, 0.6)];
  while (y < H - 0.3) {
    const u = sat((y - cb) / (H - cb)),
      s = tb.at(t0, (y + 0.4) / bl);
    const env = Math.pow(1 - u, 0.8) * mix(1, ss(-0.3, 0.25, u), cr);
    const nb = R.i(3, 5),
      wa = R() * 6.283;
    for (let k = 0; k < nb; k++) {
      const a = wa + (k / nb) * 6.283 + R.g() * 0.25;
      const da = Math.abs(Math.atan2(Math.sin(a - lost[0]), Math.cos(a - lost[1 - 1])));
      let vg = (1 + 0.18 * Math.cos(a - asymA)) * R.r(0.8, 1.15) * (1 - 0.3 * ex * sat(-Math.cos(a)));
      if (da < 0.7 && Math.abs(u - lost[1]) < 0.1 && age > 0.4) {
        if (R() < 0.7) continue;
        vg *= 0.6;
      }
      const L = Math.max(0.3, maxR * env * vg * 1.1);
      const el = mix(-0.15, 0.6, Math.pow(u, 1.5)) + R.g() * 0.08;
      const droop = mix(0.22, 0.02, u) * mix(0.6, 1.2, age);
      const pts = growPath(
        s.p,
        norm([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]),
        L,
        5,
        0.03,
        0.005,
        (t, d) => add(mad(d, UP, t < 0.6 ? -droop : 0.25 * (1 - u * 0.5)), mul(R.dir(), 0.05)),
      );
      const bi = tb.branch(pts, t0, 1, { minR: L * 0.013 });
      const cnt = Math.max(1, Math.round(L / (0.4 * ms)));
      for (let i = 0; i <= cnt; i++)
        sites.push({ bi, t: i === cnt ? 0.8 : mix(0.3, 0.8, i / cnt), u, end: i === cnt, L });
    }
    y += mix(0.42, 0.55, age) * R.r(0.75, 1.3) * clamp(H / 10, 0.7, 1.1);
  }
  const top = tb.at(t0, 1);
  tb.place(roles.top[0], mad(top.p, UP, -0.5), quatFrom(UP, [1, 0, 0]), ms, t0, 0.8, 0.5);
  const target = clamp(H * H * 3.2, 60, 800) * mix(1.8, 1, ss(4, 10, H));
  const all = [];
  for (const s of sites) {
    const q = tb.at(s.bi, s.t);
    const reps = s.end ? 1 : 2;
    for (let r = 0; r < reps; r++)
      all.push({ ...s, q, r, merit: s.t + 0.5 * vnoise3(q.p[0], q.p[1], q.p[2], ns) + R() * 0.4 });
  }
  all.sort((a, b) => b.merit - a.merit);
  for (const s of all.slice(0, target)) {
    const { p, d } = s.q;
    const dir = s.end ? d : norm(mad(rot(d, ortho(UP, d), (s.r ? 1 : -1) * R.r(0.6, 1.0)), UP, -0.1));
    const role = s.u > 0.78 ? 'top' : s.t < 0.45 ? 'shade' : R() < comb ? 'comb' : 'full';
    const sc = ms * R.r(0.85, 1.2) * clamp(s.L / 1.2, 0.6, 1.1);
    tb.place(
      R.pick(roles[role]),
      p,
      quatFrom(dir, UP, R.g() * 0.25),
      sc,
      s.bi,
      sat(0.3 + 0.4 * s.t + R.g() * 0.1),
      0.4 + 0.6 * s.t,
    );
  }
  pipeRadii(tb, { tip: 0.005, k: 0.009, exp: 2.4, flare: 0.5 });
  return tb.build({ variant: V.id });
}
