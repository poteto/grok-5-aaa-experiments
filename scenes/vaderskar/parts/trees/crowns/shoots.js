import {
  rng,
  clamp,
  sat,
  mix,
  ss,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  rot,
  cone,
  ortho,
  lerp3,
  ModuleBuilder,
} from '../gen/util.js';
import { blade, outlineFn, twigPath, jit, inclined, tuftSplit, TAU, GOLD } from '../gen/broadleaf-leaf.js';

const DEG = Math.PI / 180;

export function aspenShapes() {
  const base = {
    aspect: 1.02,
    veins: 5,
    teeth: 9,
    depth: 0.07,
    vAng: 0.42,
    vCurve: 0.45,
    v0: 0.02,
    v1: 0.7,
    t0: 0.12,
    fold: 0.08,
    curl: -0.06,
    quilt: 0.1,
    wave: 0.06,
    fade: 0.5,
    veinTone: 0.1,
  };
  return [
    blade({ ...base, name: 'aspen_a', prof: outlineFn(0.46, 2.3, 0.5, 1.9, 0.62), seed: 31 }),
    blade({
      ...base,
      name: 'aspen_b',
      aspect: 0.94,
      prof: outlineFn(0.42, 2.4, 0.5, 1.7, 0.8),
      seed: 32,
      asym: 0.05,
      teeth: 11,
    }),
    blade({
      ...base,
      name: 'aspen_c',
      aspect: 0.82,
      prof: outlineFn(0.36, 2.4, 0.55, 1.5, 1.2),
      seed: 33,
      teeth: 14,
      depth: 0.05,
      wave: 0.02,
    }),
  ];
}
export function willowShapes() {
  const base = {
    aspect: 0.56,
    veins: 8,
    teeth: 10,
    depth: 0.025,
    vAng: 0.3,
    vCurve: 0.5,
    v0: 0.05,
    v1: 0.85,
    t0: 0.15,
    fold: 0.16,
    curl: -0.14,
    quilt: 0.32,
    wave: 0.05,
    fade: 0.4,
    veinTone: 0.08,
    tert: 1.4,
  };
  return [
    blade({ ...base, name: 'willow_a', prof: outlineFn(0.5, 2.0, 0.62, 1.8, 0.85), seed: 41, bend: 0.05 }),
    blade({
      ...base,
      name: 'willow_b',
      aspect: 0.62,
      prof: outlineFn(0.56, 1.9, 0.68, 2.0, 0.7),
      seed: 42,
      asym: 0.06,
    }),
    blade({
      ...base,
      name: 'willow_c',
      aspect: 0.48,
      prof: outlineFn(0.46, 2.0, 0.62, 1.7, 1.0),
      seed: 43,
      bend: -0.07,
    }),
  ];
}

export function finish(mb, shapes, extra = {}) {
  const L = mb.L,
    n = L.length / 12;
  let area = 0,
    cx = 0,
    cy = 0,
    cz = 0,
    w = 0,
    tone = 0;
  for (let i = 0; i < L.length; i += 12) {
    const s = shapes[L[i + 10]],
      a = Math.hypot(L[i + 3], L[i + 4], L[i + 5]) * L[i + 9] * (s.fill ?? 0.7) + 1e-9;
    cx += (L[i] + L[i + 3] / 2) * a;
    cy += (L[i + 1] + L[i + 4] / 2) * a;
    cz += (L[i + 2] + L[i + 5] / 2) * a;
    w += a;
    tone += L[i + 11] * a;
    if (s.kind !== 'fruit') area += a;
  }
  const needle = shapes[0].kind === 'needle';
  const ts = tuftSplit(L, shapes, needle ? 0.36 : 0.34, 4);
  let sil = 0;
  for (const p of ts.parts) {
    if (needle) p.sil = p.area * 0.46;
    else if (extra.loose) p.sil *= 1.3;
    else {
      const cov = p.sil / (4.41 * p.r * p.r);
      if (cov < 0.2 && !extra.loose) p.sil *= Math.min(2.1, 0.2 / Math.max(cov, 0.02));
    }
    sil += p.sil;
  }
  return mb.build({
    area,
    center: [cx / w, cy / w, cz / w],
    tufts: ts.n,
    parts: ts.parts,
    silA: sil,
    tone: tone / w,
    n,
    crown: 1,
    ...extra,
  });
}

function simpleLeaf(mb, shapes, R, o, p, hd, sky, out, L, tone, incl) {
  const si = o.shapes[(R() * o.shapes.length) | 0];
  const f = inclined(
    hd,
    sky,
    clamp((incl + R.g() * (o.inclSD ?? 16)) * DEG, 0.05, 1.5),
    R() < (o.hangP ?? 0.6) ? -1 : 1,
    R.g() * (o.twist ?? 0.35),
  );
  let d = f.d;
  if (o.along) d = norm(mad(d, hd, o.along));
  const n = norm(mad(f.n, out, o.outK ?? 0.25));
  const pet = (o.pet ?? 0.25) * L;
  const b = mad(p, d, pet);
  if (o.petGeo) mb.twig(p, b, 0.0009, 0.0007);
  mb.leaf(b, mul(d, L), n, L * shapes[si].aspect * R.r(0.93, 1.07), si, sat(tone));
}

function pinnateLeaf(mb, shapes, R, o, p, hd, sky, out, L, tone, incl) {
  const u2 = norm(mad(sky, out, o.outK ?? 0.45));
  const f = inclined(
    hd,
    u2,
    clamp((incl + R.g() * (o.inclSD ?? 14)) * DEG, 0.05, 1.4),
    R() < (o.hangP ?? 0.55) ? -1 : 1,
    R.g() * 0.3,
  );
  const d = f.d,
    n = ortho(f.n, d),
    side = cross(d, n);
  const pairs = o.pairs || 5,
    ll = L * 0.34,
    arch = R.r(0.2, 0.45),
    rach = L - ll * 0.8;
  const si = o.shapes[(R() * o.shapes.length) | 0],
    fold = R.r(0.05, 0.35),
    asp = shapes[si].aspect * (o.wk || 1.1);
  const at = (t) => mad(mad(p, d, rach * t), n, -arch * rach * t * t * 0.6),
    tan = (t) => norm(mad(d, n, -arch * 1.2 * t));
  mb.twig(p, at(0.85), 0.0015, 0.0009);
  for (let i = 0; i < pairs; i++) {
    const q = i / (pairs - 1),
      t = mix(0.16, 0.93, q),
      b = at(t),
      tg = tan(t),
      nn = ortho(n, tg),
      ang = mix(1.3, 0.95, q) + R.g() * 0.08;
    const l = ll * (0.8 + 0.2 * Math.sin(Math.PI * (0.15 + q * 0.8)));
    for (const s of [-1, 1])
      mb.leaf(
        b,
        mul(
          norm(
            add(
              add(mul(tg, Math.cos(ang)), mul(side, s * Math.sin(ang))),
              mul(nn, fold * (1 - q * 0.5) - 0.12 + R.g() * 0.1),
            ),
          ),
          l,
        ),
        mad(nn, tg, R.g() * 0.25 - 0.15),
        l * asp,
        si,
        sat(tone + R.g() * 0.03),
      );
  }
  mb.leaf(at(1), mul(tan(1), ll), n, ll * asp, si, sat(tone));
}

export function spray(R, shapes, name, o) {
  const mb = new ModuleBuilder(name),
    sky = norm(o.sky || [0, 0.6, 0.8]);
  const L0 = o.len || 0.6,
    r0 = o.r0 || 0.005,
    bend = o.bend ?? 0,
    flat = o.flat ?? 0.3,
    wobA = o.wob ?? 0.12;
  const shoots = [];
  const grow = (p, d, L, r, lvl) => {
    const n = lvl === 0 ? 4 : lvl === 1 ? 3 : 2,
      wob = R.dir(),
      bk = bend * R.r(0.6, 1.4) * (lvl ? 1.2 : 0.8);
    const zig = o.zig || 0,
      za = perp(norm(d));
    const path = twigPath(mb, p, d, L, n, r, r * 0.45, (t, dd, q, i) => {
      let e = add(mad(dd, sky, ((bk * (bend < 0 ? 0.5 + t : 0.6 + 0.8 * t)) / n) * 1.6), mul(wob, wobA));
      if (zig) e = mad(e, za, (i & 1 ? 1 : -1) * zig);
      return norm(e);
    });
    const s = { path, L, lvl, tone: R.g() * (o.shootTone ?? 0.05), k: R.r(0.8, 1.2) };
    shoots.push(s);
    return s;
  };
  const child = (A, az, ang) => {
    let d = cone(A.d, ang, az);
    d = norm(mad(d, [0, 0, 1], -d[2] * flat));
    if (o.kidLift) d = norm(mad(d, sky, o.kidLift));
    return d;
  };
  const main = grow([0, 0, 0], jit(R, [0, 1, 0], 0.06), L0, r0, 0);
  const nk = o.kids ?? 6;
  let az = R() * TAU;
  const from = o.from ?? 0.15,
    to = o.to ?? 0.85;
  for (let i = 0; i < nk; i++) {
    const t = mix(from, to, Math.pow((i + R.r(0.1, 0.9)) / nk, o.kidBias ?? 1)),
      A = main.path.at(t);
    az += (o.kidPhyllo || GOLD) + R.r(-0.4, 0.4);
    const d = child(A, az, (o.angle ?? 0.8) * R.r(0.75, 1.25) * mix(1.1, 0.8, t));
    const L =
      (o.kidLen || 0.3) *
      mix(o.kidTaper?.[0] ?? 1.15, o.kidTaper?.[1] ?? 0.6, (t - from) / (to - from)) *
      R.r(0.7, 1.25);
    const kid = grow(A.p, d, L, r0 * 0.62, 1);
    const ng = Math.floor((o.grand ?? 2) * R.r(0.6, 1.4) + 0.5);
    let gaz = R() * TAU;
    for (let j = 0; j < ng; j++) {
      const u = mix(o.gFrom ?? 0.25, 0.85, (j + R()) / ng),
        B = kid.path.at(u);
      gaz += GOLD + R.r(-0.5, 0.5);
      grow(
        B.p,
        child(B, gaz, (o.gAngle ?? o.angle ?? 0.8) * R.r(0.7, 1.2)),
        (o.grandLen || 0.14) * R.r(0.65, 1.35),
        r0 * 0.4,
        2,
      );
    }
  }
  let ctr = [0, 0, 0];
  for (const s of shoots) ctr = add(ctr, s.path.at(0.6).p);
  ctr = mul(ctr, 1 / shoots.length);
  const leaf = o.pinnate ? pinnateLeaf : simpleLeaf;
  const phyllo = o.phyllo || GOLD,
    mode = o.mode || 'along';
  const sh0 = shapes[o.shapes[0]],
    one = o.pinnate
      ? ((o.pairs || 5) * 2 + 1) * (0.34 * o.size) ** 2 * sh0.aspect * (o.wk || 1.1) * sh0.fill * 0.85
      : o.size * o.size * sh0.aspect * sh0.fill;
  const want = (o.area || 0.7) / one;
  const span = (s) => s.L * (1 - (s.lvl === 0 ? (o.leafFrom ?? 0.3) : s.lvl === 1 ? (o.kidFrom ?? 0.15) : 0.05));
  let tot = 0;
  for (const s of shoots) tot += mode === 'rosette' ? (s.lvl === 0 ? 1.3 : 1) * s.k : span(s) * s.k;
  let carry = R();
  for (const s of shoots) {
    carry += (want * (mode === 'rosette' ? (s.lvl === 0 ? 1.3 : 1) * s.k : span(s) * s.k)) / tot;
    let cnt = Math.floor(carry);
    carry -= cnt;
    if (!cnt) continue;
    const t0 = 1 - span(s) / s.L;
    let a = R() * TAU;
    const per = mode === 'rosette' ? cnt : o.per || 1;
    const nodes = Math.max(1, Math.round(cnt / per));
    for (let k = 0; k < nodes; k++) {
      let t;
      if (mode === 'rosette') t = 1;
      else {
        const u = (k + R.r(0.2, 0.8)) / nodes;
        t = mix(t0, 1, o.tipBias ? 1 - Math.pow(1 - u, o.tipBias) : u);
      }
      const A = s.path.at(t);
      a += phyllo + R.r(-0.3, 0.3);
      const m = mode === 'rosette' ? cnt : Math.max(1, Math.round(per + R.r(-0.5, 0.5)));
      for (let q = 0; q < m; q++) {
        const f = m > 1 ? q / (m - 1) : 0.5;
        let P = A.p,
          radial;
        if (mode === 'rosette') {
          P = s.path.at(1 - (o.crowd ?? 0.25) * (1 - f) * Math.min(1, 0.3 / s.L)).p;
          radial = cone(A.d, mix(1.25, 0.45, f) + R.g() * 0.15, a + q * phyllo);
        } else radial = cone(A.d, (o.leafAng ?? 1.05) + R.g() * 0.15, a + q * (mode === 'spur' ? 1.7 : phyllo));
        const out = norm(sub(mad(P, radial, 0.08), ctr));
        const hd = norm(mad(radial, out, o.outward ?? 0.3));
        let L = o.size * clamp(1 + R.g() * 0.14, 0.72, 1.28);
        if (mode === 'rosette') L *= mix(1.05, 0.8, f);
        else if (t > 0.88) L *= 0.85;
        const tone =
          0.5 +
          (o.tone || 0) +
          (mode === 'rosette' ? 0 : (t - 0.62) * (o.grad ?? 0.14)) +
          (s.lvl - 1.4) * 0.03 +
          s.tone +
          R.g() * 0.04 +
          (mode === 'rosette' ? (f - 0.5) * 0.12 : 0);
        leaf(mb, shapes, R, o, P, hd, sky, out, L, tone, (o.incl ?? 45) + (mode === 'rosette' ? (f - 0.5) * 20 : 0));
      }
    }
  }
  if (o.extra) o.extra(mb, R, shoots, sky);
  return finish(mb, shapes, { role: 'tl-' + o.role, kind: o.role, sky, loose: o.loose });
}

function needleShoot(mb, R, p0, d0, L, o) {
  const n = 3,
    pts = [p0];
  let p = p0,
    d = norm(d0);
  for (let i = 1; i <= n; i++) {
    d = norm(add(mad(d, o.sky, o.lift), mul(R.dir(), 0.08)));
    const q = mad(p, d, L / n);
    mb.twig(p, q, mix(0.0045, 0.0025, (i - 1) / n), mix(0.0045, 0.0025, i / n));
    pts.push(q);
    p = q;
  }
  const bare = o.bare ?? 0.2,
    count = Math.max(6, Math.round(L * (1 - bare) * o.dens));
  let az = R() * TAU;
  const st = R.g() * 0.08;
  for (let k = 0; k < count; k++) {
    const age = (k + R()) / count,
      u = bare + (1 - bare) * age,
      s = u * n,
      i = Math.min(n - 1, Math.floor(s));
    const q = lerp3(pts[i], pts[i + 1], s - i),
      dd = norm(sub(pts[i + 1], pts[i]));
    az += GOLD;
    const yr = (age * 2.5) % 1;
    const tilt = mix(1.2, 0.4, Math.pow(age, 1.5)) + R.g() * 0.12;
    const nl = o.nl * (0.85 + 0.25 * R()) * (0.8 + 0.25 * Math.sin(Math.PI * yr)) * mix(1, 0.8, ss(0.85, 1, age));
    const nd = cone(dd, tilt, az),
      side = norm(cross(nd, dd));
    for (const sg of [-1, 1]) {
      const e = norm(add(mad(nd, side, sg * 0.17), mul(R.dir(), 0.1)));
      mb.leaf(
        mad(q, nd, 0.003),
        mul(e, nl),
        add(dd, mul(o.sky, 0.5)),
        o.nw,
        0,
        sat(0.5 + (age - 0.5) * 0.4 + R.g() * 0.05 + (o.tone || 0) + st),
      );
    }
  }
  return pts;
}

export function pineSpray(R, shapes, name, o) {
  const mb = new ModuleBuilder(name),
    sky = norm(o.sky || [0, 0.2, 1]);
  const so = { sky, lift: o.lift ?? 0.3, dens: o.dens ?? 330, nl: o.nl ?? 0.062, nw: o.nw ?? 0.003, tone: o.tone || 0 };
  const L = o.len || 0.6,
    whorls = o.whorls || 3;
  const main = twigPath(mb, [0, 0, 0], [0, 1, 0], L * 0.7, whorls, 0.01, 0.005, (t, d) =>
    norm(add(mad(d, sky, so.lift * 0.5), mul(R.dir(), 0.1))),
  );
  const E = main.at(1);
  needleShoot(mb, R, E.p, E.d, o.shoot * 1.15, { ...so, bare: 0.1 });
  for (let w = 1; w <= whorls; w++) {
    const A = main.at(w / whorls),
      cnt = R.i(o.side[0], o.side[1]),
      a0 = R() * TAU;
    for (let k = 0; k < cnt; k++) {
      let sd = cone(A.d, (o.spread ?? 0.95) * R.r(0.8, 1.2), a0 + (k / cnt) * TAU + R.r(-0.4, 0.4));
      sd = norm(mad(sd, sky, -dot(sd, sky) * (o.flat ?? 0.6) + 0.1));
      const sl = (o.reach || 0.3) * mix(1.15, 0.55, (w - 1) / Math.max(1, whorls - 1)) * R.r(0.7, 1.25);
      if (sl > 0.12) {
        const mid = twigPath(mb, A.p, sd, sl, 2, 0.006, 0.0045, (t, dd) => norm(mad(dd, sky, so.lift * 0.6)));
        const M = mid.at(1);
        needleShoot(mb, R, M.p, M.d, o.shoot * R.r(0.85, 1.15), { ...so, bare: 0.15 });
        const nf = o.fork ?? 2;
        for (let j = 0; j < nf; j++)
          needleShoot(mb, R, M.p, norm(mad(cone(M.d, 0.85, j * Math.PI + R()), sky, 0.35)), o.shoot * R.r(0.6, 0.9), {
            ...so,
            bare: 0.15,
          });
      } else needleShoot(mb, R, A.p, sd, sl + o.shoot * 0.7, { ...so, bare: 0.3 });
    }
  }
  return finish(mb, shapes, { role: 'tl-' + o.role, kind: o.role, sky });
}

const pick3 = (shapes, base = 0) => {
  const l = [];
  shapes.forEach((s, i) => {
    if (i >= base && s.kind === 'leaf' && !/worn/.test(s.name)) l.push(i);
  });
  return l.length ? l : [0];
};

const body = (R, shapes, b, m, tip, wisp, alt = {}) => [
  spray(R, shapes, 'tl_a', { ...b, ...m, role: 'mid', tone: 0.16 }),
  spray(R, shapes, 'tl_b', {
    ...b,
    ...m,
    role: 'mid',
    tone: -0.16,
    len: m.len * 0.9,
    kidLen: m.kidLen * 1.12,
    angle: m.angle * 1.15,
  }),
  spray(R, shapes, 'tl_c', { ...b, ...m, role: 'mid', tone: 0.0, len: m.len * 1.08, ...alt }),
  spray(R, shapes, 'tl_tip', { ...b, ...m, role: 'tip', sky: [0, 0.92, 0.4], flat: 0, tone: 0.2, extra: null, ...tip }),
  spray(R, shapes, 'tl_wisp', {
    ...b,
    ...m,
    role: 'wisp',
    sky: [0, 0.6, 0.8],
    flat: 0.2,
    tone: 0.1,
    extra: null,
    ...wisp,
  }),
];

export const KITS = {
  birch(R, shapes) {
    const b = {
      shapes: pick3(shapes),
      mode: 'spur',
      per: 2.2,
      size: 0.07,
      pet: 0.3,
      incl: 55,
      inclSD: 16,
      hangP: 0.8,
      r0: 0.004,
      zig: 0.06,
      outK: 0.25,
      twist: 0.45,
    };
    const hang = {
      ...b,
      role: 'hang',
      sky: [0, -0.75, 0.65],
      len: 0.85,
      kids: 6,
      kidLen: 0.5,
      kidTaper: [1.2, 0.7],
      grand: 1.5,
      grandLen: 0.25,
      angle: 0.5,
      gAngle: 0.5,
      flat: 0.55,
      bend: -0.5,
      area: 0.7,
      from: 0.05,
      to: 0.7,
      leafFrom: 0.15,
    };
    const m = {
      ...b,
      role: 'mid',
      sky: [0, 0.5, 0.87],
      len: 0.65,
      kids: 8,
      kidLen: 0.36,
      grand: 2,
      grandLen: 0.18,
      angle: 0.8,
      flat: 0.25,
      bend: -0.4,
      area: 0.85,
      incl: 48,
      hangP: 0.65,
    };
    return [
      spray(R, shapes, 'tl_hang_a', { ...hang, tone: 0.14 }),
      spray(R, shapes, 'tl_hang_b', { ...hang, tone: -0.16, len: 0.75, kidLen: 0.55, angle: 0.65 }),
      spray(R, shapes, 'tl_mid_a', { ...m, tone: 0.14 }),
      spray(R, shapes, 'tl_mid_b', { ...m, tone: -0.14, sky: [0, 0.2, 1], bend: -0.8, flat: 0.35 }),
      spray(R, shapes, 'tl_tip', {
        ...b,
        role: 'tip',
        mode: 'along',
        per: 1.3,
        sky: [0, 0.9, 0.45],
        len: 0.7,
        kids: 5,
        kidLen: 0.2,
        grand: 0,
        angle: 0.55,
        flat: 0,
        bend: 0.1,
        area: 0.3,
        tone: 0.2,
        incl: 62,
        hangP: 0.55,
        size: 0.066,
      }),
      spray(R, shapes, 'tl_wisp', {
        ...b,
        role: 'wisp',
        sky: [0, 0.5, 0.87],
        len: 0.75,
        kids: 5,
        kidLen: 0.18,
        grand: 0,
        angle: 0.6,
        flat: 0.2,
        bend: -0.35,
        area: 0.3,
        tone: 0.1,
        leafFrom: 0.2,
      }),
    ];
  },
  aspen(R, shapes) {
    const b = {
      shapes: pick3(shapes),
      mode: 'rosette',
      size: 0.072,
      pet: 0.6,
      incl: 55,
      inclSD: 18,
      hangP: 0.75,
      r0: 0.007,
      crowd: 0.45,
      outK: 0.25,
      twist: 0.6,
      zig: 0.08,
    };
    const m = {
      sky: [0, 0.6, 0.8],
      len: 0.6,
      kids: 9,
      kidLen: 0.32,
      grand: 4,
      grandLen: 0.13,
      angle: 0.85,
      gAngle: 0.9,
      flat: 0.25,
      bend: 0.35,
      area: 0.95,
      from: 0.15,
      to: 0.9,
    };
    return body(
      R,
      shapes,
      b,
      m,
      { len: 0.7, kids: 7, kidLen: 0.16, grand: 1, angle: 0.6, area: 0.4, incl: 62 },
      { len: 0.75, kids: 8, kidLen: 0.15, grand: 1, grandLen: 0.08, angle: 0.7, area: 0.4 },
      { bend: 0.1, sky: [0, 0.3, 1] },
    );
  },
  alder(R, shapes) {
    const b = {
      shapes: pick3(shapes),
      mode: 'along',
      per: 1,
      phyllo: 2.094,
      kidPhyllo: 2.3,
      size: 0.09,
      pet: 0.2,
      incl: 38,
      inclSD: 16,
      hangP: 0.55,
      r0: 0.007,
      outK: 0.3,
      tipBias: 1.2,
    };
    const m = {
      sky: [0, 0.5, 0.87],
      len: 0.7,
      kids: 8,
      kidLen: 0.38,
      grand: 3,
      grandLen: 0.18,
      angle: 0.9,
      flat: 0.35,
      bend: 0.2,
      area: 1.3,
    };
    const cone = shapes.findIndex((s) => s.kind === 'fruit');
    const cones =
      cone < 0
        ? null
        : (mb, R, shoots, sky) => {
            for (let i = 0; i < 2; i++) {
              const A = shoots[1 + ((R() * (shoots.length - 1)) | 0)].path.at(0.5);
              for (let k = 0; k < 4; k++) {
                const cd = norm(mad(cone2(A.d, k), sky, -0.8));
                mb.leaf(mad(A.p, cd, 0.03), mul(cd, 0.022), perp(cd), 0.014, cone, 0.5);
              }
            }
          };
    return body(
      R,
      shapes,
      b,
      m,
      { len: 0.7, kids: 6, kidLen: 0.2, grand: 1, grandLen: 0.1, angle: 0.65, area: 0.5, incl: 50 },
      { len: 0.8, kids: 6, kidLen: 0.2, grand: 1, grandLen: 0.1, angle: 0.7, area: 0.5, leafFrom: 0.2 },
      { sky: [0, 0.15, 1], flat: 0.55, bend: 0.0, incl: 32, angle: 1.0, extra: cones },
    );
  },
  rowan(R, shapes) {
    const b = {
      shapes: pick3(shapes),
      pinnate: 1,
      pairs: 5,
      mode: 'rosette',
      size: 0.22,
      incl: 38,
      inclSD: 15,
      hangP: 0.55,
      r0: 0.007,
      crowd: 0.4,
      outK: 0.5,
      outward: 0.5,
    };
    const m = {
      sky: [0, 0.65, 0.75],
      len: 0.45,
      kids: 6,
      kidLen: 0.24,
      grand: 1,
      grandLen: 0.1,
      angle: 0.85,
      flat: 0.25,
      bend: 0.3,
      area: 0.75,
      from: 0.25,
      to: 0.85,
    };
    return body(
      R,
      shapes,
      b,
      m,
      { len: 0.55, kids: 3, kidLen: 0.1, grand: 0, angle: 0.5, area: 0.3, incl: 48, crowd: 0.6 },
      { len: 0.6, kids: 3, kidLen: 0.1, grand: 0, angle: 0.55, area: 0.3, crowd: 0.6 },
      { sky: [0, 0.4, 0.9], bend: 0.0 },
    );
  },
  willow(R, shapes) {
    const b = {
      shapes: pick3(shapes),
      mode: 'along',
      per: 1,
      size: 0.095,
      pet: 0.12,
      incl: 45,
      inclSD: 16,
      hangP: 0.4,
      r0: 0.006,
      outK: 0.3,
      along: 0.35,
      leafAng: 0.9,
      wob: 0.07,
    };
    const m = {
      sky: [0, 0.75, 0.65],
      len: 0.75,
      kids: 7,
      kidLen: 0.42,
      kidTaper: [1.1, 0.7],
      grand: 2,
      grandLen: 0.2,
      angle: 0.6,
      gAngle: 0.7,
      flat: 0.2,
      bend: 0.15,
      area: 1.15,
      from: 0.1,
      to: 0.75,
    };
    return body(
      R,
      shapes,
      b,
      m,
      { len: 0.75, kids: 4, kidLen: 0.25, grand: 0, angle: 0.4, area: 0.45, incl: 55 },
      { len: 0.8, kids: 4, kidLen: 0.22, grand: 0, angle: 0.45, area: 0.45 },
      { sky: [0, 0.4, 0.9], bend: -0.2, angle: 0.8, hangP: 0.6 },
    );
  },
  pine(R, shapes) {
    const b = {
      role: 'mid',
      len: 0.6,
      whorls: 3,
      side: [3, 4],
      reach: 0.26,
      shoot: 0.17,
      fork: 2,
      lift: 0.35,
      flat: 0.7,
      spread: 1.0,
      sky: [0, 0.15, 1],
    };
    return [
      pineSpray(R, shapes, 'tl_a', { ...b, tone: 0.15 }),
      pineSpray(R, shapes, 'tl_b', { ...b, tone: -0.16, len: 0.55, reach: 0.3, sky: [0, 0.35, 1], flat: 0.5 }),
      pineSpray(R, shapes, 'tl_c', { ...b, tone: 0, len: 0.65, reach: 0.24, side: [3, 3], shoot: 0.2 }),
      pineSpray(R, shapes, 'tl_tip', {
        ...b,
        role: 'tip',
        sky: [0, 0.95, 0.3],
        len: 0.55,
        flat: 0,
        spread: 0.7,
        lift: 0.2,
        reach: 0.14,
        side: [3, 3],
        fork: 1,
        tone: 0.18,
      }),
      pineSpray(R, shapes, 'tl_wisp', {
        ...b,
        role: 'wisp',
        len: 0.7,
        reach: 0.12,
        side: [2, 3],
        fork: 1,
        shoot: 0.2,
        tone: 0.08,
      }),
    ];
  },
};
const cone2 = (d, k) => cone(d, 0.8, k * 1.7);
