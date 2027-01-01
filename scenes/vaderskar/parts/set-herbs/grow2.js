import {
  SPECIES,
  TAU,
  GOLD,
  UP,
  OVATE,
  LANCE,
  PETAL,
  BLADE,
  SPINDLE,
  ROUND,
  M_STEM,
  M_LEAF,
  M_PETAL,
  M_GLOSS,
  M_BLADE,
  M_DRY,
  M_FLESH,
  clamp,
  mix,
  add,
  sub,
  mul,
  mad,
  cross,
  len,
  norm,
  mix3,
  dirAE,
  basis,
  noise,
} from './grow.js';

export const SHAPED = 10,
  HEAD = 11,
  SPRIG = 12;
const ELDER = 0,
  NETTLE = 1,
  DOCK = 2,
  LOBE = 3;

function leaflet(B, p, dir, L, hw, kind, col, o = {}) {
  const R = B.R,
    d = norm(dir),
    up = o.up || UP;
  let sd = cross(d, up);
  if (len(sd) < 1e-3) sd = cross(d, [1, 0, 0.1]);
  sd = norm(sd);
  let nm = cross(sd, d);
  const roll = o.roll ?? R.g(0.3);
  if (roll) {
    const c = Math.cos(roll),
      s = Math.sin(roll);
    const s2 = add(mul(sd, c), mul(nm, s));
    nm = add(mul(nm, c), mul(sd, -s));
    sd = s2;
  }
  const bend = add(add(mul(nm, (o.arch ?? 0.14) * L), mul(sd, (o.curl ?? R.g(0.05)) * L)), [0, (o.lift || 0) * L, 0]);
  const tw = clamp(o.twist ?? R.g(0.35), -0.98, 0.98);
  B.push(
    o.cls ?? 1,
    p,
    mul(d, L),
    hw,
    SHAPED,
    bend,
    o.fold ?? R.r(0.15, 0.4),
    sd,
    kind + 0.5 + tw * 0.5,
    col,
    M_LEAF,
    o.fl ?? 0.02,
  );
}

function head(B, c, n, r, col, o = {}) {
  const h = r * (o.tall || 1);
  B.push(0, mad(c, n, -h), mul(n, 2 * h), r, HEAD, [0, 0, 0], 0, UP, o.kind || 0, col, o.mat ?? M_PETAL, 0);
}
function sprig(B, a, b, hw, col, bloom, bend = [0, 0, 0], cls = 0) {
  B.push(cls, a, sub(b, a), hw, SPRIG, bend, 0, UP, bloom, col, M_LEAF, 0.01);
}
const vary = (R, c, k = 0.12) => [
  c[0] * R.r(1 - k, 1 + k),
  c[1] * R.r(1 - k * 0.6, 1 + k * 0.6),
  c[2] * R.r(1 - k, 1 + k),
];

function elderLeaf(B, e, a, L, col, o = {}) {
  const R = B.R,
    el = o.el ?? R.r(-0.2, 0.3);
  const d = dirAE(a, el);
  let sd = norm(cross(d, UP)),
    nm = cross(sd, d);
  const roll = R.g(0.3),
    c = Math.cos(roll),
    s = Math.sin(roll);
  const s2 = add(mul(sd, c), mul(nm, s));
  nm = add(mul(nm, c), mul(sd, -s));
  sd = s2;
  const wr = R.r(0.3, 0.38),
    cls = o.cls ?? 1,
    droop = R.r(0.1, 0.45),
    tone = mul(col, R.r(0.85, 1.15));
  const one = (at, dd, k) => {
    const l = L * k * R.r(0.85, 1.12);
    leaflet(
      B,
      at,
      norm(add(mad(dd, nm, R.g(0.15)), [0, -droop * R.r(0.5, 1.3), 0])),
      l,
      l * wr,
      R() < 0.1 ? LOBE : ELDER,
      mul(tone, R.r(0.92, 1.08)),
      { up: nm, arch: R.r(0.08, 0.2), cls, roll: R.g(0.25), twist: R.g(0.25) },
    );
  };
  one(e, d, 1.1);
  const form = R();
  for (const sg of [-1, 1]) {
    const out = norm(mad(mul(d, R.r(0.35, 0.7)), sd, sg));
    if (form < 0.4) {
      const q = mad(e, out, L * 0.45);
      one(q, out, 0.95);
      one(q, norm(mad(d, sd, sg * 0.5)), 0.85);
    } else if (form < 0.7) {
      one(mad(e, out, L * 0.12), out, 0.95);
      one(mad(e, d, -L * 0.55), norm(mad(out, d, -0.4)), 0.8);
    } else one(mad(e, out, L * 0.1), out, 1.0);
  }
}

Object.assign(SPECIES, {
  elder2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.02, ...o });
    const lc = mul(vary(R, o.leaf || [0.09, 0.16, 0.036]), R.r(0.85, 1.15)),
      n = o.n ?? 6,
      cr = o.cr || 0.14,
      L0 = (o.L || 0.13) * R.r(0.85, 1.15);
    let a = R() * TAU;
    const fa = o.face ? Math.atan2(o.face[2], o.face[0]) : 0;
    for (let i = 0; i < n; i++) {
      a += GOLD + R.g(0.4);
      const top = (i + R()) / n,
        h = H * mix(0.55, 1.1, top) * R.r(0.9, 1.1);
      const [dx, dz] = R.disc(cr);
      const e = [p[0] + dx, p[1] + h, p[2] + dz];
      if (i % 3 === 0 || o.edge)
        B.stem([p[0] + dx * 0.4, p[1] - 0.02, p[2] + dz * 0.4], e, 0.003, [0.13, 0.18, 0.06], {
          cls: 0,
          bow: [0, 0.02, 0],
        });
      const young = top > 0.8 && R() < 0.35;
      const c = young
        ? mix3(lc, [lc[0] * 1.3, lc[1] * 1.18, lc[2] * 0.9], 0.7)
        : B.green(lc, R() < 0.05 ? R.r(0.3, 0.6) : 0);
      const show = o.face && R() < 0.4;
      elderLeaf(B, e, show ? fa + R.g(0.9) : a, L0 * (young ? 0.75 : R.r(0.8, 1.25)), c, {
        cls: top > 0.6 && o.fine ? 2 : 1,
        el: young ? R.r(0.2, 0.6) : show ? R.r(-0.6, -0.15) : R.r(-0.25, 0.3),
      });
    }
  },
  nettle2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.025, ...o });
    const lc = vary(R, o.leaf || [0.075, 0.14, 0.035]),
      s = B.stalk(p, H, 0.004, [0.11, 0.14, 0.05], {
        az: o.az,
        lean: o.lean ?? R.r(0.05, 0.35),
        cls: 1,
        bow: R.r(0.02, 0.1),
      });
    let a = R() * TAU;
    const n = R.i(6, 9),
      k = (o.ls || 1) * R.r(0.85, 1.2);
    for (let i = 0; i < n; i++) {
      a += 1.57 + R.g(0.25);
      const u = i / (n - 1),
        L = mix(0.15, 0.07, u * u) * k;
      for (const q of [0, Math.PI])
        leaflet(
          B,
          s.at(mix(0.3, 0.98, u)),
          dirAE(a + q + R.g(0.2), mix(-0.45, 0.55, u) + R.g(0.2)),
          L * R.r(0.85, 1.15),
          L * 0.3,
          NETTLE,
          B.green(lc, i === 0 && R() < 0.4 ? 0.5 : 0),
          { arch: R.r(0.1, 0.22), fold: R.r(0.2, 0.45), cls: 1 },
        );
    }
  },
  dock2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.015, ...o });
    const lc = vary(R, o.leaf || [0.08, 0.14, 0.04]);
    let a = R() * TAU;
    const n = R.i(5, 8);
    for (let i = 0; i < n; i++) {
      a += GOLD + R.g(0.3);
      const L = H * R.r(0.8, 1.3),
        f = i / n;
      leaflet(
        B,
        [p[0], p[1] + 0.03, p[2]],
        dirAE(a, mix(1.1, 0.35, f) + R.g(0.15)),
        L,
        L * R.r(0.16, 0.22),
        DOCK,
        B.green(lc, f > 0.6 && R() < 0.4 ? 0.5 : 0),
        { arch: R.r(0.15, 0.3), fold: R.r(0.25, 0.5), cls: 2, curl: R.g(0.08) },
      );
    }
  },
  blades2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.04, ...o });
    const n = o.n || 14;
    for (let i = 0; i < n; i++) {
      const [dx, dz] = R.disc(0.08),
        a = Math.atan2(dz, dx) + R.g(0.8);
      const c = R() < (o.dry ?? 0.15) ? mul([0.32, 0.26, 0.14], R.r(0.8, 1.1)) : B.green(o.col || [0.09, 0.15, 0.04]);
      B.leaf(
        [p[0] + dx, p[1] - 0.02, p[2] + dz],
        dirAE(a, R.r(0.9, 1.45)),
        H * R.r(0.6, 1.2),
        (o.w || 0.006) * R.r(0.7, 1.3),
        BLADE,
        c,
        { arch: R.r(0.1, 0.3), fold: 0.4, mat: M_BLADE, cls: 1, roll: R.g(0.6), fl: 0.02 },
      );
    }
  },
  sorrel2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.045, ...o });
    const k = (o.k || 1) * R.r(0.85, 1.15),
      ripe = o.ripe ?? R();
    const rust = o.col || [0.22, 0.085, 0.04];
    const fc = mul(
      ripe < 0.2
        ? mix3(rust, [0.18, 0.15, 0.06], R.r(0.35, 0.6))
        : ripe > 0.85
          ? mix3(rust, [0.16, 0.1, 0.07], 0.7)
          : mix3(rust, [0.25, 0.08, 0.05], R() * 0.5),
      R.r(0.8, 1.15),
    );
    const sc = mix3([0.15, 0.14, 0.05], [0.2, 0.09, 0.05], clamp(ripe + R.g(0.2)));
    const az = o.az ?? R() * TAU,
      lean = o.lean ?? R.r(0.03, 0.3),
      nod = R() < 0.15;
    const d = [Math.cos(az), 0, Math.sin(az)],
      side = [-d[2], 0, d[0]];
    const mid = [p[0] + d[0] * lean * H * 0.3, p[1] + H * 0.5, p[2] + d[2] * lean * H * 0.3];
    const top = [
      p[0] + d[0] * lean * H * (nod ? 1.8 : 1.1) + side[0] * R.g(0.05) * H,
      p[1] + H * (nod ? 0.85 : 1),
      p[2] + d[2] * lean * H * (nod ? 1.8 : 1.1) + side[2] * R.g(0.05) * H,
    ];
    const s1 = B.stem(p, mid, 0.003 * k, sc, { bow: mul(side, R.g(0.02) * H), taper: 0.75, cls: 1 });
    const s2 = B.stem(mid, top, 0.0023 * k, sc, {
      bow: add(mul(d, -0.03 * H), [0, nod ? 0.08 * H : 0, 0]),
      taper: 0.5,
      cls: 3,
    });
    const at = (t) => (t < 0.5 ? s1.at(t * 2) : s2.at(t * 2 - 1)),
      dir = (t) => (t < 0.5 ? s1.dir(t * 2) : s2.dir(t * 2 - 1));
    const t0 = R.r(0.5, 0.7),
      full = R.r(0.65, 1.25),
      spread = R.r(0.6, 1.25);
    const hi = B.lod > 0.7 ? 1 : 0.55;
    const beads = (st, a0, n) => {
      for (let j = 0; j < n; j++) {
        if (R() < 0.1) continue;
        const t = mix(a0, 1, (j + R()) / n),
          q = st.at(t),
          dd = norm(add(st.dir(t), R.v(0.9)));
        B.pod(
          q,
          dd,
          0.013 * k * R.r(0.8, 1.2),
          0.005 * k * (hi < 1 ? 1.3 : 1),
          mul(fc, R.r(0.7, 1.25)),
          ripe > 0.85 ? M_DRY : M_PETAL,
        );
      }
    };
    beads({ at: (t) => at(mix(t0, 1, t)), dir: (t) => dir(mix(t0, 1, t)) }, 0.1, Math.round(24 * full * hi));
    const nb = R.i(5, 12);
    let a = R() * TAU;
    for (let i = 0; i < nb; i++) {
      a += GOLD + R.g(0.6);
      const u = (i + R() * 0.8) / nb,
        t = mix(t0, 0.9, u),
        q = at(t),
        tg = dir(t);
      const L = H * mix(0.26, 0.07, u) * R.r(0.6, 1.3);
      const dd = norm(add(mul(tg, R.r(0.8, 1.6)), [Math.cos(a) * 0.6 * spread, 0, Math.sin(a) * 0.6 * spread]));
      const br = B.stem(q, mad(q, dd, L), 0.0014, sc, {
        bow: [Math.cos(a) * L * 0.15, -L * 0.03, Math.sin(a) * L * 0.15],
        cls: 0,
      });
      beads(br, 0.2, Math.max(3, Math.round(17 * full * hi * (1 - u * 0.5))));
    }
    const nl = R.i(2, 5);
    for (let i = 0; i < nl; i++) {
      a += GOLD + R.g(0.5);
      const L = R.r(0.08, 0.15) * k * (1 - i * 0.12);
      leaflet(
        B,
        at(0.04 + i * 0.1 + R() * 0.05),
        dirAE(a, R.r(0.3, 1.0)),
        L,
        L * 0.16,
        DOCK,
        B.green([0.08, 0.12, 0.03], R.r(0.1, 0.6)),
        { arch: 0.2, cls: 1 },
      );
    }
  },
  fringe(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.04, sward: 0.05, ...o });
    const cr = o.cr || 0.2,
      g = o.ground || (() => p[1]),
      n = o.n || 30,
      st = o.stretch || 1.8,
      ca = Math.cos(o.ang || 0),
      sa = Math.sin(o.ang || 0),
      k = o.k || 1;
    const base = o.col || [0.24, 0.09, 0.05];
    for (let i = 0; i < n; i++) {
      let [dx, dz] = R.disc(cr);
      const f = Math.hypot(dx, dz) / cr;
      dx *= st;
      const x = p[0] + dx * ca - dz * sa,
        z = p[2] + dx * sa + dz * ca,
        y = g(x, z) - 0.02;
      const h = H * R.r(0.5, 1.2) * (1 - 0.5 * f),
        a = R() * TAU,
        ln = R.r(0.05, 0.4);
      const e = [x + Math.cos(a) * ln * h, y + h, z + Math.sin(a) * ln * h];
      const c = mul(mix3(base, [0.26, 0.17, 0.08], R() * R()), R.r(0.75, 1.25));
      const s = B.stem([x, y, z], e, 0.0018 * k, [0.18, 0.1, 0.05], { cls: 0, bow: [0, 0, 0] });
      for (let j = 0; j < 4; j++) {
        const t = 0.6 + j * 0.12;
        B.pod(s.at(t), norm(add(s.dir(t), R.v(0.5))), 0.03 * k, 0.007 * k, mul(c, R.r(0.8, 1.2)), M_PETAL);
      }
      if (i % 2 === 0)
        B.leaf(
          [x, y, z],
          dirAE(a + 2, R.r(0.3, 0.9)),
          0.07 * k,
          0.012 * k,
          LANCE,
          B.green([0.1, 0.12, 0.04], R() * 0.5),
          { cls: 0 },
        );
    }
  },
  heather(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.012, sward: 0.06, ...o });
    const cr = o.cr || 0.4,
      g = o.ground || (() => p[1]),
      st = o.stretch || 1.3,
      ca = Math.cos(o.ang || 0),
      sa = Math.sin(o.ang || 0);
    const bloom = o.bloom ?? 0.3,
      k = o.k || 1,
      n = o.n || Math.round(300 * (cr / 0.4) ** 1.5);
    const g0 = vary(R, o.col || [0.11, 0.14, 0.045]);
    const seed = R() * 50;
    for (let i = 0; i < 8; i++) {
      const a = R() * TAU;
      B.stem(
        p,
        [p[0] + Math.cos(a) * cr * 0.6, p[1] + H * 0.5, p[2] + Math.sin(a) * cr * 0.6],
        0.006,
        [0.1, 0.07, 0.05],
        { cls: 0, mat: M_DRY },
      );
    }
    for (let i = 0; i < n; i++) {
      let [dx, dz] = R.disc(cr);
      const a0 = Math.atan2(dz, dx);
      const wob = 0.75 + 0.5 * noise(Math.cos(a0) * 1.5 + seed, Math.sin(a0) * 1.5, 3);
      let f = Math.hypot(dx, dz) / cr;
      dx *= wob * st;
      dz *= wob;
      const wx = dx * ca - dz * sa,
        wz = dx * sa + dz * ca,
        x = p[0] + wx,
        z = p[2] + wz,
        y = g(x, z);
      const lump = noise(x * 4 + seed, z * 4, 8);
      const h = H * Math.sqrt(Math.max(0.05, 1 - f * f)) * (0.65 + 0.7 * lump) * R.r(0.8, 1.15);
      const out = norm([wx + 1e-4, 0, wz]);
      const dead = lump < 0.25 && R() < 0.6;
      const c = dead
        ? mul([0.22, 0.15, 0.09], R.r(0.8, 1.2))
        : mul(mix3(g0, [0.17, 0.13, 0.06], R() * 0.5), R.r(0.8, 1.25));
      const b0 = [x - out[0] * 0.04, y + h * R.r(0.35, 0.65), z - out[2] * 0.04];
      const tip = [
        x + out[0] * h * (0.3 + 0.6 * f) + R.g(0.05),
        y + h + 0.02,
        z + out[2] * h * (0.3 + 0.6 * f) + R.g(0.05),
      ];
      const bl = dead ? 0 : R() < bloom * (0.4 + lump) ? R.r(0.25, 0.45) : 0;
      sprig(B, b0, tip, 0.018 * k * R.r(0.8, 1.3), c, bl, [out[0] * 0.03, 0.02, out[2] * 0.03]);
      for (let j = 0; j < 3; j++) {
        const m = mix3(b0, tip, R.r(0.2, 0.75)),
          a = R() * TAU;
        sprig(
          B,
          m,
          mad(m, dirAE(a, R.r(0.3, 1.2)), R.r(0.05, 0.1) * k),
          0.014 * k,
          mul(c, R.r(0.85, 1.15)),
          j ? 0 : bl * 0.8,
        );
      }
    }
  },
  trefoil(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.02, sward: 0.05, ...o });
    const cr = o.cr || 0.25,
      g = o.ground || (() => p[1]),
      k = o.k || 1,
      n = o.n || 14;
    for (let i = 0; i < n; i++) {
      const a = R() * TAU,
        r = cr * R.r(0.3, 1),
        x = p[0] + Math.cos(a) * r,
        z = p[2] + Math.sin(a) * r,
        y = g(x, z);
      const e = [x, y + H * R.r(0.5, 1.2), z];
      const s = B.stem(p, e, 0.002, [0.1, 0.14, 0.05], { cls: 0, bow: [0, H * 0.4, 0] });
      for (let j = 0; j < 5; j++)
        leaflet(
          B,
          s.at(0.3 + j * 0.15),
          dirAE(a + R.g(1.5), R.r(0, 0.8)),
          0.04 * k,
          0.016 * k,
          ELDER,
          B.green([0.08, 0.14, 0.05]),
          { cls: 0 },
        );
      if (R() < 0.75) {
        const c = mix3([0.7, 0.48, 0.04], [0.62, 0.3, 0.04], R() < 0.25 ? 0.7 : R() * 0.3);
        for (let j = 0; j < 4; j++)
          B.pod(e, dirAE(a + j * 1.6, R.r(0, 0.6)), 0.022 * k, 0.009 * k, mul(c, R.r(0.85, 1.1)), M_PETAL);
      }
    }
  },
  chives2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.03, sward: 0.1, ...o });
    const cr = o.cr || 0.22,
      g = o.ground || (() => p[1]),
      nh = o.nh || 60,
      nl = o.nl || Math.round(nh * 3.2),
      k = o.k || 1;
    const g0 = vary(R, [0.07, 0.14, 0.05], 0.1);
    const col = mix3(o.col || [0.28, 0.17, 0.35], [0.32, 0.19, 0.36], R());
    const st = o.stretch || 1,
      ca = Math.cos(o.ang || 0),
      sa = Math.sin(o.ang || 0);
    const sd0 = R() * 40;
    const spot = (f) => {
      const a = R() * TAU,
        wob = 0.65 + 0.7 * noise(Math.cos(a) * 1.3 + sd0, Math.sin(a) * 1.3, 6),
        dx = Math.cos(a) * f * cr * st * wob,
        dz = Math.sin(a) * f * cr * wob;
      const x = p[0] + dx * ca - dz * sa,
        z = p[2] + dx * sa + dz * ca;
      return [x, clamp(g(x, z), p[1] - 0.25, p[1] + 0.25) - 0.03, z];
    };
    for (let i = 0; i < nl; i++) {
      const f = Math.sqrt(R()),
        b = spot(f),
        a = Math.atan2(b[2] - p[2], b[0] - p[0]) + R.g(0.5);
      const L = H * R.r(0.6, 1.3) * (1 - 0.3 * f),
        e = mix(1.5, 1.0, f) + R.g(0.18);
      const d = dirAE(a, e),
        dry = R() < 0.07;
      B.leaf(b, d, L, 0.0065 * k * R.r(0.8, 1.2), BLADE, dry ? [0.3, 0.25, 0.13] : B.green(g0), {
        arch: R.r(0.05, 0.18),
        fold: 0.5,
        mat: M_BLADE,
        cls: 1,
        roll: R.g(1),
        fl: 0.015,
      });
    }
    for (let i = 0; i < nh; i++) {
      const f = Math.sqrt(R()),
        b = spot(f * 0.9),
        a = Math.atan2(b[2] - p[2], b[0] - p[0]) + R.g(0.4);
      const lump = 0.75 + 0.5 * noise(b[0] * 4 + sd0, b[2] * 4, 4);
      const h = H * (1.0 - 0.4 * f * f) * lump * R.r(0.72, 1.12),
        ln = 0.05 + 0.4 * f * R.r(0.5, 1.3) + R() * 0.08;
      const e = [b[0] + Math.cos(a) * ln * h, b[1] + h, b[2] + Math.sin(a) * ln * h];
      const s = B.stem(b, e, 0.0035 * k, mul(g0, 1.1), {
        cls: 1,
        taper: 0.8,
        bow: [-Math.cos(a) * 0.02, 0.01, -Math.sin(a) * 0.02],
      });
      const nn = s.dir(1),
        q = R(),
        r = R.r(0.019, 0.028) * k;
      if (q < 0.07) {
        B.pod(e, nn, r * 1.4, r * 0.5, mix3(col, [0.4, 0.36, 0.3], 0.5), M_PETAL);
        continue;
      }
      const old = q > 0.93;
      const c = old
        ? mul([0.36, 0.27, 0.25], R.r(0.8, 1.1))
        : mul(mix3(col, [0.4, 0.27, 0.44], R() * 0.45), R.r(0.75, 1.2));
      const cc = mad(e, nn, r * 0.5);
      head(B, cc, nn, r, c, { tall: R.r(1.0, 1.25), mat: old ? M_DRY : M_PETAL });
      for (let j = 0; j < 7; j++) {
        const dd = norm(add(R.v(1), mul(nn, 0.5)));
        B.pod(mad(cc, dd, r * 0.6), dd, r * 0.65, r * 0.22, mul(c, R.r(0.9, 1.2)), old ? M_DRY : M_PETAL);
      }
    }
  },
  thrift2(B, p, H, o = {}) {
    const R = B.R;
    B.root(p, H, { amp: 0.03, sward: 0.06, ...o });
    const cr = o.cr || 0.22,
      g = o.ground || (() => p[1]),
      nh = o.nh || 30,
      k = o.k || 1;
    const g0 = vary(R, [0.06, 0.11, 0.04], 0.1);
    const nb = Math.round(420 * (cr / 0.2) ** 1.5),
      sd0 = R() * 40,
      wob = (a) => 0.7 + 0.6 * noise(Math.cos(a) * 1.3 + sd0, Math.sin(a) * 1.3, 6);
    for (let i = 0; i < nb; i++) {
      const a = R() * TAU,
        f = Math.sqrt(R()),
        e = mix(1.5, 0.15, f) + R.g(0.15);
      const wb = wob(a),
        x = p[0] + Math.cos(a) * cr * 0.75 * f * wb,
        z = p[2] + Math.sin(a) * cr * 0.75 * f * wb,
        y = clamp(g(x, z), p[1] - 0.2, p[1] + 0.2);
      B.leaf(
        [x, y + cr * 0.25 * (1 - f) - 0.02, z],
        dirAE(a + R.g(0.3), e),
        cr * R.r(0.5, 0.8),
        0.006 * k,
        BLADE,
        R() < 0.1 ? [0.27, 0.21, 0.11] : B.green(g0),
        { arch: 0.15, mat: M_BLADE, cls: 1, fl: 0.005 },
      );
    }
    const pink = mix3(o.col || [0.4, 0.21, 0.29], [0.37, 0.22, 0.32], R());
    for (let i = 0; i < nh; i++) {
      const a = i * GOLD + R.g(0.5),
        f = Math.sqrt((i + 0.5) / nh) * R.r(0.8, 1.05),
        wb = wob(a);
      const bx = p[0] + Math.cos(a) * cr * f * 0.8 * wb,
        bz = p[2] + Math.sin(a) * cr * f * 0.8 * wb;
      const b = [bx, clamp(g(bx, bz), p[1] - 0.2, p[1] + 0.2) + cr * 0.25, bz];
      const L = H * R.r(0.6, 1.2) * (0.8 + 0.4 * noise(bx * 5, bz * 5, 2)),
        d = dirAE(a + R.g(0.4), mix(1.45, 1.0, f) + R.g(0.18));
      const e = mad(b, d, L);
      const s = B.stem(b, e, 0.0028 * k, [0.12, 0.15, 0.07], { cls: 1, bow: [0, L * 0.1, 0], taper: 0.9 });
      const nn = norm(mix3(s.dir(1), UP, 0.4)),
        r = R.r(0.019, 0.027) * k,
        old = R() < 0.15;
      const c = old
        ? mul([0.42, 0.32, 0.25], R.r(0.8, 1.1))
        : mul(mix3(pink, [0.5, 0.35, 0.42], R() * 0.4), R.r(0.82, 1.15));
      const cc = mad(e, nn, r * 0.4);
      head(B, cc, nn, r, c, { kind: 1, tall: 0.85, mat: old ? M_DRY : M_PETAL });
      B.pod(mad(e, nn, -r * 0.9), nn, r * 0.9, r * 0.3, [0.3, 0.24, 0.16]);
      for (let j = 0; j < 4; j++) {
        const dd = norm(add(R.v(1), mul(nn, 0.4)));
        B.pod(mad(cc, dd, r * 0.6), dd, r * 0.5, r * 0.24, mul(c, R.r(0.95, 1.2)), old ? M_DRY : M_PETAL);
      }
    }
  },
});
