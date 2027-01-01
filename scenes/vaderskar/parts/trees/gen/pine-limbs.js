import {
  add,
  sub,
  mul,
  mad,
  len,
  norm,
  rot,
  ortho,
  mix,
  sat,
  ss,
  clamp,
  quatFrom,
  qrot,
  TreeBuilder,
  growPath,
  vnoise3,
} from './util.js';
import { pipeRadii } from './conifer-common.js';
import { modInfo, roles, profile } from './clumps.js';

const UP = [0, 1, 0],
  TAU = 6.283185307;

export function growLimbs(kit, V, R, K = {}) {
  const H = V.height,
    age = V.age,
    ex = V.exposure,
    cr = V.crowd;
  const tb = new TreeBuilder(kit.species),
    info = modInfo(kit),
    ro = roles(kit),
    pick = (r) => R.pick(ro[r]);
  const ns = R.i(1, 999);
  const base = H * (1 - (V.cr ?? 0.7)),
    rad = H * (V.w ?? 0.45) * 0.5 * (K.wide ?? 1.15),
    ch = H - base;
  const wind = ss(0.35, 1, ex),
    old = ss(0.45, 1, age);
  const dbh = H * mix(0.018, 0.026, age) * mix(1.1, 0.85, cr) * mix(1, 1.2, ex);
  const E0 = V.env || [0.6, 0.55, 0.3],
    env = profile(E0[0], Math.max(E0[1], K.taper ?? mix(0.9, 0.75, old)), E0[2]);
  const flatTop = ss(0.6, 0.4, E0[1]);
  const lean = H * (0.02 + 0.16 * wind * wind + 0.02 * R()),
    topY = H - 0.3 - 0.5 * flatTop,
    wig = 0.01 + 0.03 * ex + 0.015 * age;
  const nT = clamp(Math.round(H * 1.8), 8, 24),
    trunk = [],
    ph = R() * TAU,
    lz = R.g() * 0.25;
  let kx = 0,
    kz = 0;
  for (let i = 0; i <= nT; i++) {
    const t = i / nT,
      e = 1 - Math.pow(1 - t, 1.8),
      s = Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.8) * (i ? 1 : 0);
    if (R() < 0.3) {
      kx = R.g() * wig * H * 0.4;
      kz = R.g() * wig * H * 0.4;
    }
    trunk.push([
      lean * e + (kx + Math.sin(t * 5 + ph) * wig * H * 0.4) * s,
      mix(-0.35, topY, t),
      lz * e + (kz + Math.cos(t * 4 + ph) * wig * H * 0.4) * s,
      0.1,
    ]);
  }
  for (let it = 0; it < 2; it++)
    for (let i = 1; i < nT; i++)
      for (const q of [0, 2]) trunk[i][q] = (trunk[i - 1][q] + 2 * trunk[i][q] + trunk[i + 1][q]) / 4;
  const t0 = tb.branch(trunk, -1, 0, { minR: dbh * 0.5 });
  const onT = (y) => tb.at(t0, sat((y + 0.35) / (topY + 0.35))).p;
  const asymA = wind > 0.3 ? R.g() * 0.4 : R() * TAU,
    asym = 0.12 + 0.15 * R(),
    nz = (K.noise ?? 0.25) + 0.2 * age;
  const reach = (a, u) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    let k = 1 + asym * Math.cos(a - asymA) + nz * 2 * (vnoise3(c * 1.2 + 3, s * 1.2 + 3, u * 2.5, ns) - 0.5);
    if (wind) k *= c > 0 ? 1 + wind * 0.5 * c : 1 + wind * 0.75 * c;
    return clamp(k, 0.35, 1.5);
  };
  const roof = wind > 0.4 ? (x) => H * (1.03 - 0.3 * wind * sat(0.5 - x / (rad * 2))) : () => 1e9;
  const gapA = R() * TAU,
    gapU = R.r(0.25, 0.7);
  const ms = clamp(0.8 + H * 0.03, 0.85, 1.15) * (K.scale ?? 1);
  const sites = [];
  const crook = 0.05 + 0.12 * age + 0.08 * ex;
  const limb = (parent, p, tgt, order, sag, minR) => {
    const d = sub(tgt, p),
      L = len(d),
      n = clamp(Math.round(L / 0.4), 2, 7),
      side = ortho(R.dir(), norm(d)),
      sw = R.g() * 0.06 * L;
    const pts = [];
    let w = [0, 0, 0];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        s = Math.sin(t * Math.PI);
      w = mad(mul(w, 0.6), R.dir(), crook * L * 0.35);
      let q = mad(mad(mad(p, d, t), UP, -sag * L * s), side, sw * s);
      if (i && i < n) q = mad(q, w, s);
      pts.push([q[0], q[1], q[2], 0.02]);
    }
    return { bi: tb.branch(pts, parent, order, { minR }), L };
  };
  const step = (K.step ?? 0.24) * ms;
  const dress = (b, from, u, g) => {
    const cnt = Math.max(1, Math.round((b.L * (1 - from)) / step));
    for (let i = 0; i < cnt; i++)
      sites.push({ bi: b.bi, t: mix(from, 0.92, (i + R()) / cnt), u, g, end: 0, sg: i % 2 ? 1 : -1 });
    sites.push({ bi: b.bi, t: 0.95, u, g, end: 1, sg: 0 });
  };
  const inter = clamp(mix(0.3, 0.42, age) * clamp(H / 9, 0.75, 1.2), 0.24, 0.5) * (K.inter ?? 1);
  let y = Math.max(0.5, base),
    wa = R() * TAU;
  while (y < topY - 0.2) {
    const u = sat((y - base) / ch),
      p = onT(y);
    const nb = age < 0.5 ? R.i(3, 5) : R.i(2, 4);
    wa += 1.3 + R();
    for (let k = 0; k < nb; k++) {
      const a = wa + (k / nb) * TAU + R.g() * 0.3;
      const da = Math.abs(Math.atan2(Math.sin(a - gapA), Math.cos(a - gapA)));
      let keep = mix(0.95, 0.75, old) * (K.keep ?? 1);
      if (age > 0.4 && da < 0.8 && Math.abs(u - gapU) < 0.12) keep *= 0.3;
      if (R() > keep) continue;
      const el = mix(mix(0.3, 0.05, age), mix(0.85, 0.55, flatTop), Math.pow(u, 1.2)) + R.g() * 0.1;
      const lv = R.r(0.7, 1.18) * (R() < 0.12 ? 1.2 : 1);
      let L = rad * env(u) * reach(a, u) * lv * (K.inset ?? 0.92);
      const rise = Math.tan(el) * L;
      const u2 = sat((y + rise * (K.climb ?? 1) - base) / ch);
      L = Math.max(0.25, Math.min(L, rad * env(u2) * reach(a, u) * lv * 1.1 * (K.inset ?? 0.92) + 0.1));
      const dy = Math.min(Math.tan(el) * L, Math.max(0.1, H - 0.2 - y));
      const tgt = [p[0] + Math.cos(a) * L, y + dy, p[2] + Math.sin(a) * L];
      tgt[1] = Math.min(tgt[1], Math.max(y - 0.2, roof(tgt[0])));
      const g = { tone: R.g() * (K.toneVar ?? 0.07), vig: R.r(0.7, 1.3) };
      const b = limb(
        t0,
        p,
        tgt,
        1,
        mix(0.03, 0.12, age) * (1 - u * 0.6) * R.r(0.6, 1.4),
        L * mix(0.01, 0.018, age) + 0.006,
      );
      const from = mix(0.22, 0.42, age) * (K.from ?? 1) * (1 - 0.5 * u);
      dress(b, from, u, g);
      const nk = Math.floor(b.L / ((K.kidStep ?? 0.38) * ms));
      for (let j = 0; j < nk; j++) {
        const tt = mix(Math.max(0.25, from - 0.1), 0.85, (j + R()) / nk),
          q = tb.at(b.bi, tt);
        for (const sg of R() < 0.55 ? [-1, 1] : [R() < 0.5 ? -1 : 1]) {
          const sd = norm(mad(rot(q.d, ortho(UP, q.d), sg * R.r(0.6, 1.05)), UP, R.r(0.0, 0.4)));
          const sl = clamp(b.L * (1 - tt) * R.r(0.55, 0.95) + 0.15, 0.25, 1.8);
          const c = limb(b.bi, q.p, mad(q.p, sd, sl), 2, 0.05, 0.006);
          dress(c, 0.25, u, g);
        }
      }
    }
    y += inter * R.r(0.7, 1.35) * (old > 0.3 && R() < 0.15 ? 1.7 : 1);
  }
  const lg = { tone: 0.08, vig: 1.2 };
  for (let yy = topY - 1.2 * ms; yy < topY; yy += 0.18)
    sites.push({ bi: t0, t: sat((yy + 0.35) / (topY + 0.35)), u: 1, g: lg, end: 0, sg: 1, lead: 1 });
  sites.push({ bi: t0, t: 1, u: 1, g: lg, end: 1, sg: 0, lead: 1 });
  const avg = (info.reduce((s, m) => s + m.area, 0) / info.length) * ms * ms;
  let vol = 0;
  for (let i = 0; i < 10; i++) vol += (env((i + 0.5) / 10) * rad * 2 * ch) / 10;
  const want = ((K.depth ?? 2.6) * mix(1.5, 1, ss(4, 10, H)) * (V.depth ? V.depth / 1.5 : 1) * vol) / 0.3 / avg;
  const cap = K.maxInst ?? 540,
    boost = want > cap ? Math.sqrt(want / cap) : 1,
    n = Math.min(want, cap);
  const cs = K.clumpScale ?? 0.8,
    cw = (K.clumpW ?? 0.45) + 0.5 * old;
  for (const s of sites) {
    s.q = tb.at(s.bi, s.t);
    const p = s.q.p;
    const c = vnoise3(p[0] * cs, p[1] * cs * 1.4, p[2] * cs, ns + 7);
    s.merit =
      (s.end ? 0.35 : 0) +
      s.t * 0.4 +
      (c - 0.5) * 2 * cw +
      (s.g.vig - 1) * 0.8 +
      R() * 0.5 +
      (s.lead ? 2 : 0) -
      (K.tipThin ?? 0.6) * ss(0.7, 1, sat((p[1] - base) / ch));
  }
  sites.sort((a, b) => b.merit - a.merit);
  const reps = Math.max(1, Math.ceil(n / Math.max(1, sites.length)));
  let placed = 0;
  for (let r = 0; r < reps; r++)
    for (const s of sites) {
      if (placed >= n) break;
      const { p, d } = s.q;
      let role,
        dir,
        up = UP;
      if (s.lead) {
        const a = R() * TAU,
          h = [Math.cos(a), 0, Math.sin(a)];
        role = 'up';
        dir = s.end ? UP : norm([h[0] * 0.7, 1, h[2] * 0.7]);
        up = h;
      } else {
        role =
          age < 0.3
            ? R() < 0.5
              ? 'young'
              : 'full'
            : s.u > 0.8 && R() < 0.4
              ? 'up'
              : s.t < 0.5
                ? R() < 0.5
                  ? 'thin'
                  : 'flat'
                : R() < 0.45
                  ? 'flat'
                  : 'full';
        dir = s.end && !r ? d : rot(d, ortho(UP, d), (r % 2 ? -s.sg || 1 : s.sg || -1) * R.r(0.5, 1.1));
        dir = norm(
          add(
            mad(dir, UP, role === 'up' ? 0.6 : role === 'young' ? 0.3 : role === 'flat' ? 0 : 0.15),
            mul(R.dir(), 0.3),
          ),
        );
        if (role === 'up') up = norm([d[0], 0.1, d[2]]);
      }
      const mod = pick(role),
        m = info[mod];
      const pu = sat((p[1] - base) / ch);
      const sc = ms * boost * R.r(0.8, 1.2) * mix(1, K.tipS ?? 0.55, ss(K.tipFrom ?? 0.6, 1, pu));
      const qt = quatFrom(dir, up, R.g() * 0.3);
      const org = mad(p, qrot(qt, m.c), -(s.end ? 0.6 : 0.3) * sc);
      tb.place(
        mod,
        org,
        qt,
        sc,
        s.bi,
        sat(0.5 + s.g.tone + (s.u - 0.5) * 0.15 + (s.t - 0.6) * 0.25 + R.g() * 0.07),
        0.6,
      );
      placed++;
    }
  if (age > 0.3)
    for (let yy = Math.max(1.0, base * 0.4); yy < base + 0.3; yy += R.r(0.35, 0.7)) {
      const p = onT(yy);
      for (let k = R.i(1, 3); k > 0; k--) {
        const a = R() * TAU,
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
  pipeRadii(tb, { tip: 0.005, k: 0.0075 * (dbh / (H * 0.024)), exp: 2.4, flare: 0.3 + 0.2 * ex });
  return tb.build({});
}
