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
  hash,
} from './util.js';
import { Shade, pipeRadii, moduleArea } from './conifer-common.js';
const UP = [0, 1, 0],
  Z = [0, 0, 1];

function leafShape(name, o) {
  return {
    name,
    kind: 'leaf',
    aspect: o.aspect,
    fill: o.fill || 0.62,
    fold: o.fold ?? 0.15,
    curl: o.curl ?? -0.1,
    texel(u, v) {
      const au = Math.abs(u);
      let w = o.prof(v);
      const teeth = o.teeth || 0;
      if (teeth) {
        const f = (v * teeth + (u > 0 ? 0.3 : 0)) % 1;
        w *= 1 - 0.1 * f * ss(0.1, 0.3, v);
      }
      if (o.notch && v > 0.85) w *= 1;
      if (au > w) return null;
      if (o.notch && v > 1 - o.notch * (1 - au / 0.5)) return null;
      const nv = o.veins || 7;
      const k = v * nv - au * 1.6;
      const f = Math.abs(k - Math.floor(k) - 0.5) * 2;
      const vein = Math.max(1 - ss(0.0, 0.06, au), (1 - ss(0.0, 0.18, 1 - f)) * 0.7);
      const h = 0.5 + 0.3 * (1 - f) * (1 - au) - 0.3 * vein;
      return [sat(h), vein, sat(0.5 + 0.2 * (hash(Math.floor(u * 6), Math.floor(v * 8), 3) - 0.5) + 0.1 * au)];
    },
  };
}
const ovate =
  (pk, sh = 0.8) =>
  (v) => {
    const t = v < pk ? v / pk : (1 - v) / (1 - pk);
    return Math.pow(Math.sin(sat(t) * 1.5708), sh) * 0.98;
  };

const SP = {
  birch: {
    shape: leafShape('birch', { aspect: 0.75, prof: ovate(0.35, 0.9), teeth: 14, veins: 7 }),
    ll: 0.055,
    lw: 0.042,
    hang: 1,
    optics: {
      R: [0.06, 0.095, 0.035],
      T: [0.075, 0.105, 0.012],
      Rback: [0.09, 0.12, 0.07],
      rough: 0.45,
      young: [0.09, 0.13, 0.04],
    },
    twig: [0.07, 0.045, 0.035],
    wind: { trunkHz: 0.4, limbHz: 0.9, flutterHz: 6, flutter: 1, stiff: 0.35 },
    stems: [1, 2],
    wr: 0.42,
    cr: 0.7,
    rise: 0.9,
    droop: 0.25,
    dens: 2.6,
    dbh: 0.02,
    vars: [
      [5, 0.2, 0.3, 0.2],
      [10, 0.6, 0.3, 0.2],
      [13, 0.8, 0.2, 0.7],
      [8, 0.6, 0.8, 0.2],
      [11, 0.7, 0.4, 0.5],
    ],
  },
  rowan: {
    shape: leafShape('rowan', { aspect: 0.36, prof: ovate(0.45, 0.7), teeth: 10, veins: 9, fill: 0.68 }),
    ll: 0.05,
    lw: 0.018,
    pinnate: 1,
    optics: {
      R: [0.05, 0.08, 0.032],
      T: [0.06, 0.085, 0.01],
      Rback: [0.09, 0.11, 0.08],
      rough: 0.5,
      young: [0.08, 0.11, 0.04],
    },
    twig: [0.1, 0.075, 0.06],
    wind: { trunkHz: 0.6, limbHz: 1.3, flutterHz: 5, flutter: 0.7, stiff: 0.5 },
    stems: [2, 4],
    wr: 0.6,
    cr: 0.75,
    rise: 1.0,
    droop: 0.05,
    dens: 5,
    dbh: 0.022,
    fruit: [0.45, 0.07, 0.015],
    vars: [
      [3, 0.2, 0.3, 0.2],
      [5.5, 0.6, 0.4, 0.2],
      [7, 0.8, 0.3, 0.5],
      [4.5, 0.7, 0.9, 0.1],
    ],
  },
  alder: {
    shape: leafShape('alder', {
      aspect: 0.85,
      prof: (v) => Math.pow(Math.sin(sat(v < 0.6 ? v / 0.6 : 1 - (v - 0.6) / 0.5) * 1.5708), 0.6) * 0.98,
      teeth: 12,
      veins: 7,
      notch: 0.06,
      fill: 0.7,
    }),
    ll: 0.075,
    lw: 0.064,
    optics: {
      R: [0.04, 0.068, 0.028],
      T: [0.045, 0.07, 0.008],
      Rback: [0.07, 0.095, 0.06],
      rough: 0.35,
      young: [0.07, 0.1, 0.035],
    },
    twig: [0.08, 0.06, 0.05],
    wind: { trunkHz: 0.45, limbHz: 1.1, flutterHz: 5, flutter: 0.6, stiff: 0.55 },
    stems: [1, 3],
    wr: 0.5,
    cr: 0.75,
    rise: 0.6,
    droop: 0.08,
    dens: 2.4,
    dbh: 0.024,
    fruit: [0.06, 0.04, 0.025],
    vars: [
      [5, 0.25, 0.3, 0.3],
      [9, 0.6, 0.3, 0.3],
      [11, 0.8, 0.2, 0.7],
      [7, 0.7, 0.7, 0.3],
      [8, 0.6, 0.4, 0.1],
    ],
  },
};

function spray(R, S, name, o) {
  const mb = new ModuleBuilder(name);
  const leafAt = (p, d, az, tone) => {
    let ld = norm(add(cone(d, R.r(0.6, 1.1), az), [0, 0, S.hang ? -0.5 : -0.1]));
    const s = R.r(0.75, 1.2);
    if (S.pinnate) {
      const L = 0.17 * s,
        side = norm(cross(ld, Z)),
        nrm = norm(cross(side, ld));
      const e = mad(mad(p, ld, L), Z, -0.03);
      mb.twig(p, e, 0.0015, 0.001);
      for (let i = 0; i < 6; i++) {
        const q = lerp3(p, e, 0.2 + i * 0.14);
        for (const sg of [-1, 1])
          mb.leaf(
            q,
            mul(norm(add(mad(mul(side, sg), ld, 0.5), mul(R.dir(), 0.15))), S.ll * s),
            add(nrm, mul(R.dir(), 0.3)),
            S.lw * s,
            0,
            tone,
          );
      }
      mb.leaf(e, mul(ld, S.ll * s), nrm, S.lw * s, 0, tone);
    } else {
      const n = norm(add(add(Z, mul(R.dir(), 0.7)), [0, 0.2, 0]));
      mb.leaf(mad(p, ld, 0.012), mul(ld, S.ll * s), n, S.lw * s, 0, sat(tone + R.g() * 0.12));
    }
  };
  const twig = (p0, d0, L, depth) => {
    const n = 5,
      pts = growPath(p0, d0, L, n, depth ? 0.003 : 0.006, 0.0015, (t, d) =>
        add(mad(d, Z, -o.droop * (0.4 + t)), mul(R.dir(), 0.15)),
      );
    for (let i = 0; i < n; i++) mb.twig(pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]);
    const cnt = Math.round(L * o.dens);
    let az = R() * 6;
    for (let k = 0; k < cnt; k++) {
      const u = mix(o.from, 1, (k + R()) / cnt),
        f = u * n,
        i = Math.min(n - 1, Math.floor(f));
      az += 2.4;
      leafAt(lerp3(pts[i], pts[i + 1], f - i), norm(sub(pts[i + 1], pts[i])), az, 0.3 + 0.4 * u);
    }
    if (depth < 1)
      for (let k = 0; k < o.kids; k++) {
        const i = 1 + Math.floor(R() * (n - 1)),
          d = norm(sub(pts[i + 1], pts[i]));
        let sd = rot(d, ortho(Z, d), (k % 2 ? 1 : -1) * R.r(0.5, 0.9));
        sd = norm(mad(sd, Z, R.g() * 0.35));
        twig(pts[i], sd, L * R.r(0.45, 0.75), depth + 1);
      }
    if (o.fruit && depth === 0) {
      const c = mad(pts[n], Z, -0.04);
      for (let k = 0; k < o.fruit; k++) {
        const q = add(c, mul(R.dir(), 0.035 * R()));
        const fs = S.pinnate ? 0.011 : 0.016;
        mb.leaf(q, [0, 0, -fs], [1, 0, 0], fs * 0.9, 1, 0.5);
      }
    }
  };
  twig([0, 0, 0], [0, 1, 0], o.len, 0);
  return mb.build({ role: o.role || 'full' });
}

export function makeSpecies(name) {
  const S = SP[name];
  const buildKit = (seed = 1) => {
    const R = rng(seed * 31 + name.length * 7 + name.charCodeAt(0));
    const shapes = [S.shape];
    if (S.fruit)
      shapes.push({ name: 'fruit', kind: 'fruit', aspect: 0.9, fill: 0.78, fold: 0, curl: 0, color: S.fruit });
    const b = S.hang
      ? { len: 0.9, droop: 0.35, dens: 50, kids: 5, from: 0.15 }
      : S.pinnate
        ? { len: 0.5, droop: 0.05, dens: 16, kids: 3, from: 0.4 }
        : { len: 0.6, droop: 0.08, dens: 40, kids: 4, from: 0.2 };
    const modules = [
      spray(R, S, 'a', b),
      spray(R, S, 'b', { ...b, len: b.len * 1.15 }),
      spray(R, S, 'c', { ...b, len: b.len * 0.85, kids: b.kids + 1 }),
      spray(R, S, 'd', { ...b, dens: b.dens * 0.6, kids: Math.max(2, b.kids - 2), role: 'thin' }),
    ];
    if (S.fruit) modules.push(spray(R, S, 'f', { ...b, fruit: S.pinnate ? 18 : 5, role: 'fruit' }));
    for (const m of modules) m.area = moduleArea(m, shapes);
    return { species: name, shapes, modules, optics: S.optics, twigColor: S.twig, wind: S.wind };
  };
  const variants = S.vars.map(([height, age, exposure, crowd], i) => ({ id: name + i, height, age, exposure, crowd }));
  const growTree = (kit, V, seed = 1) => {
    const R = rng(seed * 313 + Math.round(V.height * 91) + name.charCodeAt(1));
    const tb = new TreeBuilder(name),
      H = V.height,
      ex = V.exposure,
      cr = V.crowd,
      ns = R.i(1, 999);
    const nst = R.i(S.stems[0], S.stems[1]);
    const maxR = H * S.wr * 0.5 * mix(1.15, 0.75, cr),
      cb = H * (1 - S.cr * mix(1.1, 0.8, cr));
    const sites = [];
    const limb = (parent, p, d, L, order) => {
      const n = clamp(Math.round(L / 0.4), 3, 7);
      const pts = growPath(p, d, L, n, 0.05, 0.01, (t, dd, q) => {
        let x = add(dd, mul(R.dir(), 0.22));
        x = mad(x, UP, 0.08 * S.rise - S.droop * t * t * (order > 1 ? 2.5 : 1));
        x = mad(x, [1, 0, 0], 0.12 * ex);
        return x;
      });
      const bi = tb.branch(pts, parent, order, { minR: L * 0.012 });
      if (order < 3 && L > 0.7) {
        const k = Math.round(L / (order === 1 ? 0.55 : 0.6));
        for (let i = 0; i < k; i++) {
          const t = mix(0.3, 0.95, (i + R()) / k),
            q = tb.at(bi, t);
          limb(
            bi,
            q.p,
            norm(mad(cone(q.d, R.r(0.5, 0.9), R() * 6.283), UP, 0.25)),
            L * mix(0.6, 0.3, t) * R.r(0.7, 1.3),
            order + 1,
          );
        }
      }
      const m = Math.max(1, Math.round(L / 0.4));
      for (let i = 0; i <= m; i++) {
        const t = mix(order === 1 ? 0.5 : 0.2, 1, i / m);
        if (order > 1 || t > 0.6) sites.push({ bi, t, q: tb.at(bi, t) });
      }
    };
    for (let s = 0; s < nst; s++) {
      const a = (s / nst) * 6.283 + R(),
        sp = nst > 1 ? R.r(0.12, 0.3) : 0.03,
        h = H * (s ? R.r(0.7, 0.95) : 1) * 0.92;
      const d0 = norm([Math.cos(a) * sp + 0.2 * ex, 1, Math.sin(a) * sp]);
      const pts = growPath(
        [Math.cos(a) * 0.08 * (nst > 1), -0.4, Math.sin(a) * 0.08 * (nst > 1)],
        d0,
        h + 0.4,
        12,
        0.1,
        0.01,
        (t, d) => add(lerp3(d, norm([d0[0] * 0.6 + 0.15 * ex * t, 1, d0[2] * 0.6]), 0.15), mul(R.dir(), 0.07)),
      );
      const bi = tb.branch(pts, -1, 0, { minR: ((H * S.dbh * 0.5) / Math.sqrt(nst)) * 1.2 });
      const nl = Math.round((h * 1.6) / Math.sqrt(nst));
      for (let i = 0; i < nl; i++) {
        const u = (i + R()) / nl,
          y = mix(cb, h, u),
          q = tb.at(bi, (y + 0.4) / (h + 0.4));
        let az = i * 2.4 + R();
        if (nst > 1 && R() < 0.7) az = a + R.g() * 1.2;
        const env = Math.sin(Math.PI * (0.15 + 0.8 * u));
        let L = maxR * (0.35 + 0.8 * env) * R.r(0.7, 1.25) * (1 - 0.4 * ex * sat(-Math.cos(az))) * (nst > 1 ? 0.85 : 1);
        limb(bi, q.p, norm([Math.cos(az), S.rise * R.r(0.6, 1.4) + u * 0.5, Math.sin(az)]), Math.max(0.5, L * 1.15), 1);
      }
      sites.push({ bi, t: 1, q: tb.at(bi, 1) });
    }
    sites.sort((p, q) => q.q.p[1] - p.q.p[1]);
    const sh = new Shade(Math.max(0.4, H / 16));
    for (const s of sites) {
      s.l = sh.light(s.q.p);
      s.merit = s.l * (0.5 + vnoise3(s.q.p[0] * 0.6, s.q.p[1] * 0.6, s.q.p[2] * 0.6, ns)) + R() * 0.3;
      if (s.merit > 0.4) sh.add(s.q.p, 0.5);
    }
    sites.sort((p, q) => q.merit - p.merit);
    const target = clamp(H * H * S.dens * mix(1.8, 1, ss(3, 10, H)), 60, 900);
    const ms = clamp(0.8 + H * 0.04, 0.9, 1.35);
    let c = 0;
    for (let rep = 0; rep < 3 && c < target; rep++)
      for (const s of sites) {
        if (c >= target) break;
        if (rep && s.merit < 0.5) break;
        const fr = S.fruit && R() < 0.12;
        const mi = fr ? 4 : s.l < 0.4 ? 3 : R.i(0, 2);
        let d = norm(add(s.q.d, mul(R.dir(), 0.5 + rep * 0.3)));
        if (S.hang) d = norm([d[0], d[1] * 0.3 - 0.2, d[2]]);
        tb.place(
          mi,
          s.q.p,
          quatFrom(d, UP, R.g() * 0.4),
          ms * R.r(0.8, 1.2),
          s.bi,
          sat(0.3 + 0.4 * s.l + R.g() * 0.12),
          1,
        );
        c++;
      }
    pipeRadii(tb, { tip: 0.005, k: 0.009, exp: 2.3, flare: 0.3 });
    return tb.build({ variant: V.id });
  };
  return { species: name, buildKit, variants, growTree };
}
