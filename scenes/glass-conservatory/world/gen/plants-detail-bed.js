import * as Fd from './plants-field.js';
import * as Shared from './plants-shared.js';
import {
  Mesh,
  add,
  sub,
  scale,
  madd,
  cross,
  dot,
  norm,
  mix3,
  makeRng,
  clamp,
  mix,
  ss,
  TAU,
  GOLD,
  place,
  leafMat,
} from './plants-flora.js';
import {
  PAL,
  arc,
  spray,
  frond,
  creeper,
  ribbon,
  dia,
  fan,
  vary,
  ylw,
  jit,
  tag,
  tuft,
  grass,
} from './plants-detail-geo.js';

const UP = [0, 1, 0],
  dir = (a, e = 0) => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
const rest = (P, f = 0.015) =>
  P.map((q, i) => (i < 2 || q[1] > f + 0.02 ? q : [q[0], f + 0.02 * Math.exp((q[1] - f - 0.02) * 25), q[2]]));
const still = (m, r, s = 0.7) => {
  m.wind = [0.01, r(), 0, s];
};
const dark = (c, h) => scale(c, 0.45 + 0.85 * h);

const aim = (r, i, lean, k = 0.5) =>
  lean ? Math.PI / 2 + r.gauss() * 0.95 : r() < k ? Math.PI / 2 + r.gauss() * 0.9 : i * GOLD + r() * 0.8;
const root = (r, lean) => {
  const [u, v] = r.inDisc();
  return lean ? [u * 0.2, -0.01, v * 0.07 - 0.06] : [u * 0.15, -0.01, v * 0.15];
};
function fill(m, r, col, n, lean, hmax = 0.08) {
  for (let i = 0; i < n; i++) {
    const [x, z] = r.inDisc(),
      h = r();
    m.wind = [0.01, m.wind[1], 0, 0.8];
    leafMat(m, vary(r, dark(col, h * 0.7), 0.3), 1, 0, 0.5, r(), 0.5, 0.9);
    dia(
      m,
      [x * 0.26, 0.01 + hmax * h, z * (lean ? 0.15 : 0.26)],
      dir(r() * TAU, 0.3),
      add(UP, jit(r, 1)),
      0.065,
      0.018,
      0.5,
      0.1,
      1,
    );
  }
}

function moss(m, r, col, q, o, lean) {
  still(m, r, 0.8);
  const n = 9;
  for (let i = 0; i < n; i++) {
    const h = i / (n - 1),
      a = aim(r, i, lean, 0.25),
      L = o.L * r.range(0.8, 1.2),
      p = root(r, lean);
    p[0] *= 0.8;
    p[2] *= 0.8;
    p[1] = 0.01 + h * o.H * 0.55;
    spray(
      m,
      r,
      rest(arc(p, a, L, o.e + r() * 0.35 - (lean ? 0.2 : 0), -0.35, 6, 1.2, r.gauss() * 0.35)),
      add(UP, jit(r, 0.6)),
      L,
      vary(r, dark(col, 0.25 + 0.75 * h), 0.15),
      q ? 5 : 6,
      q && h > 0.45 ? q : 0,
      0.03,
    );
  }
  fill(m, r, col, 36, lean, o.H * 0.5);
}
function fronds(m, r, col, q, o, lean) {
  still(m, r, 0.6);
  const n = o.n;
  for (let i = 0; i < n; i++) {
    const age = 1 - (i / n) * 0.9,
      a = aim(r, i, lean),
      l = o.L * r.range(0.75, 1.2) * (0.85 + 0.2 * age);
    const e0 = mix(1.4, o.e, age) - (lean ? 0.4 : 0) + r.gauss() * 0.15,
      e1 = mix(o.tip, o.tip - 0.6, age) - (lean ? 0.2 : 0) + r.gauss() * 0.3;
    frond(
      m,
      r,
      rest(arc(root(r, lean), a, l, e0, e1, 6, r.range(1.2, 1.7), r.gauss() * 0.4)),
      add(UP, jit(r, 0.55)),
      l,
      vary(r, scale(col, 1.25 - 0.6 * age), 0.22),
      { pairs: Math.round(o.pr * r.range(0.9, 1.1)), q: i < 2 ? 0 : q, pl: o.pl, age, sway: 0.08, st: 0.14 },
    );
  }
  fill(m, r, scale(col, 0.7), 30, lean, 0.12);
}
const at = (P, t) => {
  const n = P.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, f | 0);
  return mix3(P[i], P[i + 1], f - i);
};
function cloud(m, r, col, q, o, lean) {
  still(m, r, 0.6);
  const n = q ? 9 : 8;
  for (let i = 0; i < n; i++) {
    const age = 1 - i / n,
      a = aim(r, i, lean, 0.4),
      l = o.L * r.range(0.75, 1.2),
      c = scale(vary(r, col, 0.2), 1.2 - 0.6 * age),
      up = norm(add([Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6], jit(r, 0.9)));
    const P = rest(
      arc(root(r, lean), a, l, mix(1.5, 1.1, age) - (lean ? 0.35 : 0), mix(0.15, -0.6, age), 6, 1.5, r.gauss() * 0.4),
      0.03,
    );
    if (q) {
      leafMat(m, [0.06, 0.028, 0.016], 0, 0, 0.5, 0.37, 0.2, 0.88);
      ribbon(m, [P[0], P[3], P[6]], up, () => 0.0016, 0.05, null, 0, 0.8);
    }
    for (let j = 0; j < 5; j++) {
      const u = j / 5,
        t = mix(0.3, 0.95, u),
        b = at(P, t),
        T = norm(sub(at(P, t + 0.05), at(P, t - 0.05))),
        S = norm(cross(up, T)),
        N = cross(T, S),
        ln = l * 0.36 * (1 - 0.6 * u);
      const D = norm(madd(scale(S, j & 1 ? 1 : -1), T, 0.9)),
        k = (q ? 4 : 3) - (u > 0.5 ? 1 : 0);
      m.wind = [0.01 + 0.07 * t * t, m.wind[1], 0, 0.6];
      for (let w = 0; w <= k; w++) {
        const v = (w + 0.5) / (k + 0.5),
          s = (q ? 0.022 : 0.028) * r.range(0.85, 1.2);
        leafMat(
          m,
          vary(r, ylw(scale(c, 0.65 + (0.55 * (u + v)) / 2), u * 0.35), 0.35),
          0,
          0,
          age * 0.8,
          r(),
          0.85,
          v < 0.3 ? 0.88 : 1,
        );
        fan(
          m,
          madd(madd(b, D, ln * v), UP, -ln * 0.3 * v * v),
          norm(add(D, add(scale(T, w === k ? 0 : (w & 1) - 0.5), jit(r, 0.8)))),
          norm(add(N, jit(r, 0.9))),
          s,
          s * 0.62,
          q && i > 3 ? 3 : 2,
          1.3,
        );
      }
    }
    m.wind = [0.01, m.wind[1], 0, 0.6];
  }
  fill(m, r, scale(col, 0.65), 20, lean, 0.1);
}
function mead(m, r, col, q, o, lean) {
  if (lean) {
    tuft(m, r, col, q ? 90 : 50, o.L, 1, q ? 4 : 3);
    return fill(m, r, scale(col, 0.8), 24, 1, 0.1);
  }
  still(m, r, 0.6);
  const n = q ? 80 : 46;
  for (let i = 0; i < n; i++) {
    const a = aim(r, i, 0, 0.6),
      [u, v] = r.inDisc(),
      l = o.L * r.range(0.6, 1.25),
      e0 = r.range(0.9, 1.5);
    grass(
      m,
      r,
      rest(
        arc([u * 0.17, -0.02, v * 0.17], a, l, e0, e0 - r.range(1.2, 2.4), q ? 4 : 3, r.range(1, 1.8), r.gauss() * 0.4),
      ),
      vary(r, col, 0.3),
      o.L * 0.016 + 0.0015 + (q ? 0 : 0.001),
      i < 2,
      0.08,
    );
  }
}
function runs(m, r, col, q) {
  still(m, r, 0.8);
  for (let k = 0; k < 6; k++) {
    const L = r.range(0.18, 0.3);
    creeper(
      m,
      r,
      arc(
        [(r() - 0.5) * 0.15, 0.02 + k * 0.004, -0.05],
        Math.PI / 2 + (k / 5 - 0.5) * 2 + r.gauss() * 0.2,
        L,
        0.25,
        -0.25,
        6,
        1,
        r.gauss() * 0.8,
      ),
      UP,
      vary(r, dark(col, 0.4 + 0.1 * k), 0.15),
      q ? 11 : 8,
      q ? 0.036 : 0.04,
      q && k > 2 ? 1 : 0,
      0.03,
    );
  }
}

const tone = (c, t) =>
  t > 0
    ? [c[0] * (1 + 0.38 * t), c[1] * (1 + 0.28 * t), c[2] * (1 - 0.05 * t)]
    : [c[0] * (1 + 0.4 * t), c[1] * (1 + 0.25 * t), c[2] * (1 - 0.15 * t)];
const MOSS = [moss, 21, { L: 0.22, H: 0.15, e: 0.3 }],
  TALLMOSS = [moss, 21, { L: 0.28, H: 0.26, e: 1.05 }];
const GRASS = [mead, 16, { L: 0.36 }],
  MAID = [cloud, 10, { L: 0.3 }];
const PLUME = [fronds, 8, { L: 0.38, n: 6, e: 1.1, tip: 0.05, pr: 16, pl: 0.2 }],
  ARCH = [fronds, 8, { L: 0.36, n: 7, e: 0.85, tip: -0.25, pr: 13, pl: 0.25 }];

const HAB = [
  {
    f: MOSS,
    c: tone(PAL.sela[2], -0.5),
    h: 0.18,
    k: 0.15,
    f2: ARCH,
    c2: tone(PAL.fern[2], -0.3),
    cr: 0.3,
    sun: -0.2,
    tn: 0.2,
  },
  {
    f: PLUME,
    c: tone(PAL.fern[0], 0.55),
    h: 0.42,
    k: 0.26,
    f2: TALLMOSS,
    c2: tone(PAL.sela[1], 0.6),
    cr: 0.15,
    sun: 0.4,
    tn: 0.9,
  },
  {
    f: GRASS,
    c: tone(PAL.sedge[1], -0.1),
    h: 0.3,
    k: 0.24,
    f2: MOSS,
    c2: tone(PAL.sela[0], 0.1),
    cr: 0,
    sun: 0.8,
    tn: 0.55,
  },
  {
    f: MAID,
    c: tone(PAL.lace[1], 0.1),
    h: 0.27,
    k: 0.2,
    f2: MOSS,
    c2: tone(PAL.sela[1], 0.2),
    cr: 0.3,
    sun: -0.5,
    tn: 0.7,
  },
  {
    f: ARCH,
    c: tone(PAL.fern[2], -0.8),
    h: 0.32,
    k: 0.23,
    f2: MOSS,
    c2: tone(PAL.sela[2], -0.6),
    cr: 0.2,
    sun: -0.6,
    tn: 0.05,
  },
  {
    f: TALLMOSS,
    c: tone(PAL.sela[1], 0.8),
    h: 0.32,
    k: 0.21,
    f2: PLUME,
    c2: tone(PAL.fern[1], 0.3),
    cr: 0.35,
    sun: 0.3,
    tn: 1,
  },
];
function forms(BANK, fl) {
  let s = 41000;
  const def = (k, F, col, lean, nv = 2) => {
    for (const q of [0, 1])
      for (let v = 0; v < nv; v++) {
        const sd = (s += 31 + v);
        BANK[`m${q}${k}_${v}`] = {
          make: (m) => {
            const v0 = m.n;
            F[0](m, makeRng(sd), scale(col, v ? 1.06 : 0.95), q, F[2], lean);
            tag(m, v0, F[1], sd % 32, fl);
          },
        };
      }
  };
  HAB.forEach((H, i) => {
    def('a' + i, H.f, H.c, 0);
    def('b' + i, H.f2, H.c2, 0, 1);
    def('e' + i, H.f, H.c, 1);
    const fc = mix3(scale(H.c, 0.85), H.c2, 0.4);
    def('c' + i, [runs, 13, {}], fc, 1, 1);
    def('s' + i, MOSS, fc, 1, 1);
  });
}

export function bedGrowth(K) {
  const {
      C,
      B,
      env,
      SF,
      WL,
      BANK,
      smp,
      fM,
      fI,
      fQ,
      drift,
      care,
      slope,
      flyD,
      edgePt,
      inset,
      ok,
      bedOk,
      fontFree,
      lie,
      grad,
      taken,
      hull,
      tally,
      full,
      shop,
    } = K,
    H = SF.H,
    R = makeRng(C.seed + 505);
  forms(BANK, C.flutter);
  const A1 = Math.min(1, C.amount),
    capE = C.budget * (C.share.edge || 0) * A1 * 0.95,
    capS = C.budget * (C.share.sward || 0) * A1;
  let uE = 0,
    uS = 0;
  const air = [],
    cap3 = (a, b, r0, r1) => {
      const d = sub(b, a),
        l2 = dot(d, d) || 1e-6;
      air.push((x, y, z) => {
        const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2);
        return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - mix(r0, r1, t);
      });
    };
  for (const s of Shared.sites()) {
    const c = s.center,
      k = s.kind;
    if (!c || k === 'hang') continue;
    const hh = Math.min(0.5, ((s.frameWidth || 1.6) * 9) / 32),
      w = clamp((s.show?.radius || s.radius || 0.4) + 0.25, 0.45, 0.7);
    if (s.eye) {
      const o = s.eye,
        D = Math.hypot(c[0] - o[0], c[2] - o[2]);
      if (D > 0.3) {
        const fx = (c[0] - o[0]) / D,
          fz = (c[2] - o[2]) / D,
          sl = (c[1] - o[1]) / D;
        air.push((x, y, z) => {
          const dx = x - o[0],
            dz = z - o[2],
            t = dx * fx + dz * fz,
            q = Math.max(0.25, t / D),
            dy = y - o[1] - sl * t;
          return Math.max(
            -t,
            t - D - 0.8,
            Math.abs(dz * fx - dx * fz) - w * q - 0.1,
            Math.max(-dy - hh * q, dy * 0.6 - 0.6),
          );
        });
      }
    }
    if (k === 'float' || k === 'fall') {
      cap3(s.from || c, s.to || c, 0.7, 0.7);
      if (s.anchor) cap3(s.anchor, s.from || c, 0.4, 0.4);
      continue;
    }
    if (k === 'contact') {
      air.push(flyD);
      continue;
    }
    const base = Math.min(c[1] - hh, (s.to || c)[1] - 0.25),
      rad = clamp((s.radius || 0.5) * 0.8, 0.3, 0.6);
    air.push((x, y, z) => Math.max(Math.hypot(x - c[0], z - c[2]) - rad, base - y));
    for (const p of [s.from, s.to]) if (p) cap3(p, c, 0.22, 0.3);
  }
  const free = (x, y, z) => {
    let d = Fd.sightD(x, y, z, 0, true);
    for (const f of air) d = Math.min(d, f(x, y, z));
    return d;
  };
  const roofs = new Map(),
    roof = (x, z) => {
      const i = Math.round(x * 6),
        j = Math.round(z * 6),
        k = i * 4099 + j;
      let h = roofs.get(k);
      if (h !== undefined) return h;
      const px = i / 6,
        pz = j / 6,
        y = Math.max(0, H(px, pz));
      h = 0.8;
      while (
        h > 0.13 &&
        (free(px, y + h, pz) < 0.05 || Fd.camD(px, y + h, pz) < C.camKeep + 0.2 || Fd.spaceD(px, y + h, pz) < 0.08)
      )
        h -= 0.06;
      if (C.siteFlat <= 0 && flyD(px, y + 0.2, pz) < 0.25) h = 0;
      roofs.set(k, h);
      return h;
    };
  const size = {},
    dim = (k) =>
      size[k] ||
      (size[k] = (() => {
        const m = new Mesh(1024);
        BANK[k].make(m);
        const g = m.build().position,
          Y = [];
        let fz = 0;
        for (let i = 0; i < g.length; i += 3) {
          Y.push(g[i + 1]);
          fz = Math.max(fz, g[i + 2]);
        }
        Y.sort((a, b) => a - b);
        return { h: Math.max(0.05, Y[(Y.length * 0.93) | 0]), z: Math.max(0.1, fz) };
      })());
  const grow = (key, X, tn) => {
    const x = X[3],
      y = X[7],
      z = X[11],
      pz0 = Fd.pd(x, z);
    if (pz0 < 1 || Fd.camD(x, y, z) < C.camKeep + 1 || free(x, y + 0.4, z) < 0.8)
      for (const [a, b, c] of hull(key)) {
        const h = X[4] * a + X[5] * b + X[6] * c,
          px = X[0] * a + X[1] * b + X[2] * c + x,
          pz = X[8] * a + X[9] * b + X[10] * c + z;
        if (
          (pz0 < 1 && Fd.pd(px, pz) < (h > 0.05 ? 0.02 - C.limit : -C.limit - 0.14)) ||
          (h > 0.16 && free(px, y + h, pz) < -0.03) ||
          Fd.camD(px, y + h, pz) < C.camKeep + 0.06
        )
          return 0;
      }
    const u0 = B.used;
    B.phase = R();
    B.inst(key, BANK[key].make, X, { tint: clamp(tn * 0.6 + 0.2 + (R() - 0.5) * 0.4), wet: 0 });
    return B.used - u0;
  };
  const wk = (env.views || [])
      .filter((v) => v.wide)
      .map((v) => v.tanv)
      .sort((a, b) => a - b),
    lens = wk.length ? clamp(wk[wk.length >> 1] / 0.337, 0.8, 1.6) : 1;
  const real = (x, z) => Fd.viewD(x, 0.2, z, -1, 1.25) / lens,
    seen = (x, z) => Math.min(real(x, z), 3 + 1.2 * Fd.camD(x, 0.2, z), 3.5 + 2 * Fd.spaceD(x, 1.0, z));
  const ground = (x, z, m) =>
    Fd.pd(x, z) > m &&
    Fd.wd(x, z) > 0.32 &&
    H(x, z) > WL + 0.12 &&
    SF.rock(x, z) < 0.3 &&
    slope(x, z, 0.15) < 0.4 &&
    fontFree(x, H(x, z), z) > 0.2 &&
    bedOk(x, z, 0.08) &&
    roof(x, z) > 0;
  const [bx0, bz0, bx1, bz1] = env.bounds,
    z0 = Math.max(bz0, shop),
    cells = [],
    spc = 0.22,
    LN = Math.max(1.5, C.stretch);
  for (let z = z0; z < bz1; z += spc)
    for (let x = bx0; x < bx1; x += spc) {
      const px = x + R() * spc,
        pz = z + R() * spc,
        p = Fd.pd(px, pz);
      if (p > 0.18 && p < 3.5) cells.push([px, pz, p, seen(px, pz)]);
    }
  const lobes = [],
    order = cells
      .filter((c) => c[2] > 0.45 && c[2] < 1.3)
      .map((c) => [R(), c])
      .sort((a, b) => a[0] - b[0])
      .map((c) => c[1]);
  for (const [x, z] of order) {
    if (lobes.some((o) => Math.hypot(x - o.x, z - o.z) < o.l) || !ground(x, z, 0.3)) continue;
    const g = grad(Fd.pd, x, z);
    lobes.push({
      x,
      z,
      l: LN * R.range(0.8, 1.25),
      tx: -g[1],
      tz: g[0],
      gx: g[0],
      gz: g[1],
      crest: R.range(-0.3, 0.3),
      yaw: R() < 0.5 ? 0 : Math.PI,
      w: R.range(0.9, 1.12),
    });
  }
  if (!lobes.length) return 0;
  const far = (o, x, z) => {
    const dx = x - o.x,
      dz = z - o.z,
      a = (dx * o.tx + dz * o.tz) / o.l,
      b = (dx * o.gx + dz * o.gz) / o.l;
    return Math.hypot(a, b * (b < 0 ? 1.8 : 0.9));
  };
  const count = HAB.map(() => 0);
  for (const o of lobes) {
    const I = smp(fI, o.x, o.z),
      mo = smp(fM, o.x, o.z),
      top = roof(o.x, o.z);
    let best = -99;
    HAB.forEach((T, i) => {
      let s =
        R() * 0.8 +
        T.sun * (I - 0.5) * 1.5 -
        T.sun * (mo - 0.6) -
        0.55 * count[i] -
        (i === 1 ? 0.3 : 0) -
        2.5 * Math.max(0, T.h - top);
      for (const n of lobes)
        if (n.i !== undefined && Math.hypot(n.x - o.x, n.z - o.z) < LN * 1.8) {
          const U = HAB[n.i];
          s -=
            n.i === i
              ? 6
              : (U.f[0] === T.f[0] ? 0.6 : 0) +
                (Math.abs(U.tn - T.tn) < 0.3 ? 0.5 : 0) +
                (Math.abs(U.h - T.h) < 0.05 ? 0.4 : 0);
        }
      if (s > best) {
        best = s;
        o.i = i;
      }
    });
    count[o.i]++;
  }
  const owner = (x, z) => {
    let A = lobes[0],
      fa = 99,
      Z = null,
      fb = 99;
    const wob = (drift(x, z, 301, 1.1) - 0.5) * 0.3;
    for (const o of lobes) {
      const d = far(o, x, z) + (o.i & 1 ? wob : -wob);
      if (d < fa) {
        Z = A;
        fb = fa;
        A = o;
        fa = d;
      } else if (d < fb) {
        Z = o;
        fb = d;
      }
    }
    const seam = fb < 99 ? 1 - ss(0, 0.2, fb - fa) : 0,
      O = R() < seam * 0.4 ? Z : A,
      al = ((x - O.x) * O.tx + (z - O.z) * O.tz) / O.l - O.crest;
    return [O, Math.exp(-al * al * 6), seam];
  };
  const pickK = (f, vd, lim, nv) => `m${vd < lim ? 1 : 0}${f}_${nv > 1 && R() < 0.5 ? 1 : 0}`;
  const tE = taken(0.25),
    tC = taken(0.25),
    NE = Math.round(8000 * C.edge * C.amount),
    kerb = [],
    lip = C.limit * Math.min(1, C.creep / 0.16);
  for (let i = 0; i < NE; i++) {
    const d0 = R.range(0.05, 0.28),
      [x, z] = edgePt(d0, R()),
      ins = inset(),
      d = Fd.pd(x, z) + ins;
    if (Math.abs(d - d0) < 0.04 && Fd.wd(x, z) > 0.45) {
      const vd = seen(x, z);
      kerb.push([x, z, d, vd, Math.min(vd, 20) + R() * 4, ins]);
    }
  }
  kerb.sort((a, b) => a[4] - b[4]);
  for (const [x, z, d, vd, , ins] of kerb) {
    if (uE > capE) break;
    const y = Math.max(H(x, z), 0),
      big = 1 + 0.3 * ss(4, 11, vd);
    if (
      !bedOk(x, z, 0.02) ||
      (SF.rock(x, z) > 0.2 && H(x, z) > 0.06) ||
      !ok(x, y, z, 0.3, 0.2) ||
      fontFree(x, y, z) < 0.2
    )
      continue;
    const top = roof(x, z);
    if (top <= 0) continue;
    const run = d < 0.14;
    if (!(run ? tC : tE)(x, z, ((run ? 0.3 : 0.24) + 0.1 * ss(5, 12, vd)) * big)) continue;
    const [o, sw] = owner(x, z),
      T = HAB[o.i],
      cr = clamp(care(x, z)),
      g = grad(Fd.pd, x, z),
      an = Math.atan2(-g[1], -g[0]) + R.gauss() * 0.35,
      fw = [Math.cos(an), 0, Math.sin(an)];
    const kind = run ? (R() < T.cr ? 'c' : T.f[0] === mead && R() < 0.4 ? 'e' : 's') : 'e',
      f = kind + o.i,
      rv = real(x, z),
      nx = kind === 'e' ? 2 : 1;
    const key = pickK(f, rv > 50 ? vd + 3 : rv, run ? 4.5 : 6, nx),
      D = dim(`m0${f}_0`),
      vig = (0.75 + 0.5 * sw) * (0.8 + 0.4 * drift(x, z, 55, 0.9)) * (1 - 0.25 * cr) * R.range(0.85, 1.15);
    const out = lip * clamp(0.35 + 0.9 * (vig - 0.6) + (run ? 0.25 : 0), 0.3, 1) + (run ? 0.06 : 0),
      reach = clamp((d - ins + out) / D.z, 0.5, 1.4);
    const sx = (run ? 1.25 : 1.15) * big * C.size,
      ht = Math.min(top * 0.9, (run ? 0.1 + 0.25 * T.k : T.k) * C.bedH * vig * o.w * big),
      sy = kind === 'c' ? 1 : clamp(ht / D.h, 0.55, 1.4);
    let u = grow(key, place([x, y - 0.005 + (kind === 'c' ? 0.012 : 0), z], fw, UP, [sx, sy, reach]), T.tn);
    if (!u)
      u = grow(
        key,
        place([x + g[0] * 0.05, y - 0.01, z + g[1] * 0.05], fw, UP, [sx * 0.85, sy * 0.8, reach * 0.72]),
        T.tn,
      );
    if (u) {
      tally('edge', u);
      uE += u;
    }
  }
  const lim = capS + Math.max(0, capE - uE) * (C.edge > 0 ? 0.9 : 0);
  const list = cells
      .map((c) => [
        ...c,
        -ss(16, 3, c[3]) -
          0.25 * smp(fQ, c[0], c[1]) +
          0.3 * Math.min(2.5, Math.min(c[2], Fd.wd(c[0], c[1]) - 0.2)) +
          R() * 0.25,
      ])
      .sort((a, b) => a[4] - b[4]),
    tS = taken(0.3);
  for (const [x, z, p, vd] of list) {
    if (uS > lim || C.sward <= 0 || full() > C.budget - 14000) break;
    if (R() > C.sward * C.amount || !ground(x, z, 0.18)) continue;
    const y = H(x, z);
    if (!ok(x, y, z, 0.25, 0.12)) continue;
    const [o, sw, seam] = owner(x, z),
      T = HAB[o.i],
      two = R() < 0.22,
      F = (two ? T.f2 : T.f)[0],
      f = (two ? 'b' : 'a') + o.i,
      D = dim(`m0${f}_0`),
      rv = real(x, z),
      big = 1 + 0.35 * ss(5, 11, vd);
    if (!tS(x, z, (F === fronds ? 0.25 : 0.22) * big * (1 + 0.3 * ss(1.2, 2.5, p)))) continue;
    const rise = mix(T.k, T.h, ss(0.2, 1.1, p)),
      ht = Math.min(
        roof(x, z) * 0.88,
        rise *
          C.bedH *
          o.w *
          (two ? (F === moss ? 0.75 : 1) : 1) *
          (0.72 + 0.5 * sw) *
          (1 - 0.15 * seam) *
          R.range(0.85, 1.15) *
          (0.5 + 0.5 * big),
      );
    const key = pickK(f, rv > 50 ? vd + 3 : rv, 5, two ? 1 : 2),
      s = Math.max(
        0.65,
        Math.min(
          (F === fronds ? 1.0 : 1.2) * R.range(0.92, 1.12) * big * C.size,
          (p + 0.18) / 0.34,
          (Fd.wd(x, z) + 0.05) / 0.3,
        ),
      ),
      sy = clamp(ht / D.h, s * 0.6, s * 1.45);
    const yaw = -Math.atan2(o.tz, o.tx) + Math.PI / 2 + o.yaw + R.gauss() * 0.6;
    let u = grow(key, lie(x, y - 0.015, z, yaw, s, sy, 0.18), T.tn);
    if (!u) u = grow(key, lie(x, y - 0.015, z, yaw, s * 0.72, sy * 0.75, 0.18), T.tn);
    if (u) {
      tally('sward', u);
      uS += u;
    }
  }
  return lobes.length;
}
