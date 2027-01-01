import * as C from '../../sprays/top-core.js';
import { wood, taper, limb, settle, pad, tress, leafArea, outline } from './grow.js';
import { sculpt, even, soften, carry, angleOf } from './wood.js';
import { pathAt } from './space.js';
import { dressTree } from './vines.js';
const {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  dist,
  noise,
  noise3,
  resample,
  plen,
  TAU,
  GOLD,
  UP,
  at,
  tan,
  jit,
} = C;

function lobeOf(l) {
  if (Array.isArray(l)) {
    const [x, y, z, rx = 1.5, ry, rz, att, via] = l;
    return { c: [x, y, z], e: [rx, ry ?? rx * 0.5, rz ?? rx], att, via, w: 1 };
  }
  const rx = l.r ?? 1.5,
    e = l.e || [l.rx ?? rx, l.ry ?? rx * 0.5, l.rz ?? rx];
  return {
    c: (l.at || l.c).slice(),
    e: e.slice(),
    att: l.att,
    via: l.via,
    w: l.w ?? 1,
    dens: l.dens,
    tone: l.tone,
    group: l.group,
    lead: l.lead,
    from: l.from,
    tiers: l.tiers,
  };
}
const hdir = (a, b) => {
  const x = b[0] - a[0],
    z = b[2] - a[2],
    l = Math.hypot(x, z);
  return l < 1e-3 ? [1, 0, 0] : [x / l, 0, z / l];
};

const pipe = (R, share) => R * Math.pow(clamp(share, 0.01, 1), 1 / 2.4);

export function tree(T, spec) {
  const W = T.W,
    sp0 = T.SP[spec.sp || spec.species || 'fig'] || T.SP.fig;
  const sp = { ...sp0, tree: true, ...(spec.leaf || {}) };
  if (spec.size) sp.L *= spec.size;
  if (spec.bark) sp.bark = spec.bark;
  if (spec.barkStyle != null) {
    sp.style = spec.barkStyle;
    sp.uvk = spec.barkScale ?? (sp.style === 0 ? 1.6 : 1);
  } else if (spec.barkScale) sp.uvk = spec.barkScale;
  if (spec.moss != null) sp.moss = spec.moss;
  let root = spec.at || spec.root || spec.trunk?.[0];
  if (root.length === 2) root = [root[0], W.ground(root[0], root[1]), root[1]];
  const [rx, gy, rz] = root,
    r = (T.rng = C.makeRng(spec.seed ?? Math.abs(Math.round(rx * 131 + rz * 977)) + 17));
  const given = spec.at && spec.at.length === 3;
  const gOff = given ? gy - W.gfast(rx, rz) : 0;
  const gnd = (x, z) => (spec.flat ? gy : W.gfast(x, z) + gOff);
  const gn = spec.gnarl ?? 1;
  let H = spec.h ?? 7;
  let lobes = (spec.lobes || []).map(lobeOf);
  if (!lobes.length) {
    const cr = spec.spread ?? H * 0.48,
      lean = spec.lean || [0, 0],
      n = 6,
      a0 = r() * TAU;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1),
        a = a0 + i * 2.5 + (r() - 0.5) * 0.4,
        last = i === n - 1;
      const d = last ? cr * 0.1 : cr * mix(0.78, 0.55, u) * (0.9 + 0.2 * r()),
        s = cr * (last ? 0.55 : mix(0.42, 0.46, u) * (0.9 + 0.2 * r()));
      lobes.push({
        c: [
          rx + lean[0] * (0.6 + 0.4 * u) + Math.cos(a) * d,
          gy + H * (last ? 0.94 : mix(0.55, 0.84, u) + (r() - 0.5) * 0.04),
          rz + lean[1] * (0.6 + 0.4 * u) + Math.sin(a) * d,
        ],
        e: [s, s * 0.3, s],
        w: 1,
        tiers: 1,
      });
    }
  }
  if (spec.adapt && W.sun) {
    const share = (l) => {
      let k = 0;
      for (let i = 0; i < 27; i++) {
        const a = i * GOLD,
          q = Math.sqrt((i + 0.5) / 27),
          h = ((i * 0.618) % 1) * 1.4 - 0.7;
        if (W.light(l.c[0] + Math.cos(a) * q * l.e[0], l.c[1] + h * l.e[1], l.c[2] + Math.sin(a) * q * l.e[2]) > 0) k++;
      }
      return k / 27;
    };
    for (const l of lobes) l.share = share(l);
    let kept = lobes.filter((l) => l.share > 0.4);
    if (!kept.length) kept = [lobes.slice().sort((a, b) => b.share - a.share)[0]];
    const all = lobes.length;
    lobes = kept;
    for (const l of lobes) l.w *= 0.4 + 0.6 * l.share;
    spec = { ...spec, budget: spec.budget && spec.budget * Math.max(0.5, lobes.length / all) };
  }
  for (const l of lobes) l.area = Math.PI * (l.e[0] * l.e[2] * 0.6 + (l.e[0] + l.e[2]) * 0.5 * l.e[1] * 0.4) * l.w;
  const total = lobes.reduce((s, l) => s + l.area, 0);
  const cen = [0, 1, 2].map((j) => lobes.reduce((s, l) => s + l.c[j] * l.area, 0) / total);
  let y0 = 99,
    y1 = -99;
  for (const l of lobes) {
    y0 = Math.min(y0, l.c[1] - l.e[1]);
    y1 = Math.max(y1, l.c[1] + l.e[1]);
  }
  H = y1 - gy;
  const floor = spec.floor ?? 2.2,
    head = spec.head ?? 2.4,
    usePath = spec.path !== false && !given;
  const low = (x, y, z) => {
    const g = gnd(x, z);
    let d = y - g - floor;
    if (usePath && y - g < head + 0.3) d = Math.min(d, Math.max(y - g - head, pathAt(x, z) - 0.1));
    return d;
  };
  const free = (x, y, z) => Math.min(W.leaf(x, y, z), low(x, y, z));
  const room = (x, y, z) => Math.min(W.wood(x, y, z), W.light(x, y, z) + (spec.cross ?? 0.45));
  const hang = (x, y, z) => Math.min(W.leaf(x, y, z), y - gnd(x, z) - (spec.hangFloor ?? 1.8));
  T.free = free;
  for (const l of lobes) {
    const pad0 = Math.min(...l.e) * 0.45;
    l.c = spec.adapt ? settle(free, l.c, pad0 * 0.6, 5, 0.15) : settle(free, l.c, pad0, 12, 0.25);
  }
  const girth = spec.girth ?? 1;
  const R0 = (spec.r ?? clamp(0.026 * H + 0.022 * Math.sqrt(total), 0.15, 0.45)) * girth;
  let P;
  if (spec.trunk) {
    P = spec.trunk.map((p) => p.slice());
    P[0] = [rx, gy - 0.3, rz];
    const Q = even(resample(P, 30), 0.6, 12),
      a = r() * TAU,
      amp = 0.08 * gn;
    P = Q.map((p, i) => {
      const e = Math.sin((i / (Q.length - 1)) * Math.PI) * amp,
        w = Math.sin(i * 1.7 + a);
      return [p[0] + Math.cos(a) * e * w, p[1], p[2] + Math.sin(a) * e * w];
    });
  } else {
    const fork = spec.fork ?? clamp((y0 - gy) * 0.62, 1.6, H * 0.45),
      lean = spec.lean || [(cen[0] - rx) * 0.3, (cen[2] - rz) * 0.3];
    const top = spec.top || [rx + lean[0], gy + fork, rz + lean[1]],
      a = r() * TAU,
      amp = (0.03 + 0.02 * (top[1] - gy)) * gn,
      sx = Math.cos(a) * amp,
      sz = Math.sin(a) * amp;
    P = [[rx, gy - 0.3, rz]];
    for (let i = 1; i <= 6; i++) {
      const t = i / 6,
        e = Math.sin(t * Math.PI * 1.6) * Math.sin(t * Math.PI) * 1.3,
        e2 = Math.sin(t * Math.PI) * 0.6;
      const q = mix3([rx, gy, rz], top, t);
      P.push([q[0] + sx * e - sz * e2, q[1], q[2] + sz * e + sx * e2]);
    }
    P[1] = mix3(P[1], [rx, P[1][1], rz], 0.5);
  }
  let tr = even(resample(P, 40), 0.1, 60),
    TL = plen(tr);
  const order = lobes.slice().sort((a, b) => a.c[1] - b.c[1]);
  order.forEach((l, i) => {
    if (l.att == null) l.att = lobes.length === 1 ? 1 : mix(0.68, 1, i / (lobes.length - 1));
  });
  const groups = [],
    leads = spec.leads || {};
  for (const l of order.slice().reverse()) {
    const a = at(tr, l.att),
      d = norm(sub(l.c, a));
    let g =
      l.lead != null
        ? groups.find((g) => g.lead === l.lead)
        : l.via
          ? null
          : groups.find(
              (g) =>
                !g.via &&
                g.lead == null &&
                (l.group != null
                  ? g.key === l.group
                  : g.key == null && dot(g.d, d) > 0.8 && dist(a, l.c) > 2.2 && g.far > 2.2),
            );
    if (!g)
      groups.push((g = { d, a, att: l.att, ls: [], w: 0, far: dist(a, l.c), via: l.via, key: l.group, lead: l.lead }));
    g.ls.push(l);
    g.w += l.area;
  }
  for (const g of groups) g.r = clamp(pipe(R0, g.w / total), R0 * 0.36, R0 * 0.75);
  const forkOf = (g) => {
    const gc = [0, 1, 2].map((j) => g.ls.reduce((s, l) => s + l.c[j] * l.area, 0) / g.w),
      near = Math.min(...g.ls.map((l) => dist(g.a, l.c)));
    return settle(room, madd(g.a, norm(sub(gc, g.a)), near * 0.55), 0.3);
  };
  if (
    groups.length === 1 &&
    groups[0].ls.length > 1 &&
    groups[0].lead == null &&
    !spec.trunk &&
    !spec.top &&
    spec.fork == null
  ) {
    const g = groups[0],
      fk = forkOf(g),
      e = tr[tr.length - 1];
    if (fk[1] > e[1] + 0.2 && dist(e, fk) < 3.5) {
      const up = limb(T, e, fk, room, {
        d0: tan(tr, 1),
        lift: 0.03,
        pad: Math.min(0.25, R0),
        wob: 0.02,
        gnarl: gn * 0.5,
      });
      tr = even(soften(even(tr.concat(up.slice(1)), 0.15, 80), 3), 0.1, 80);
      TL = plen(tr);
      Object.assign(g, { a: tr[tr.length - 1], att: 1, merged: true, r: R0 * 0.78 });
    }
  }
  const left = (t) => {
    let w = 1;
    for (const g of groups) if (g.att < 1) w -= (g.w / total) * ss(g.att - 0.02, g.att + 0.2, t);
    return Math.max(0.75, Math.pow(Math.max(0, w), 1 / 2.4));
  };
  const taperK = groups[0]?.merged ? 0.78 : 0.92,
    rad = (t) => R0 * left(t) * mix(1.08, taperK, t) * (1 + 0.22 * Math.exp(-Math.max(0, t * TL - 0.3) / (R0 * 1.8)));
  const ref = [1, 0, 0],
    F0 = carry(tr, ref),
    fr = (t) => F0[Math.round(clamp(t) * (F0.length - 1))];
  const nroot = spec.roots ?? 6,
    nfin = Math.max(nroot, 0) || 5,
    fins = [],
    ridges = [];
  const flute = spec.flute ?? 1;
  for (let i = 0; i < nfin; i++) {
    const a = ((i + (r() - 0.5) * 0.5) / nfin) * TAU,
      k = 0.7 + 0.6 * r();
    fins.push({ a, k });
    ridges.push({
      fin: true,
      a,
      s: 0.3,
      dir: 1,
      len: (1.0 + 1.3 * r()) * (0.6 + R0 * 1.4),
      w: 0.26 + 0.1 * r(),
      h: 0.95 * k * flute * Math.min(1.2, spec.rootLen ?? 1),
      tw: (r() - 0.5) * 0.25,
    });
  }
  for (const g of groups) {
    const f = fr(g.att);
    ridges.push({
      a: angleOf(f, g.d),
      s: f.s,
      dir: -1,
      len: 0.8 + R0 * 3,
      w: 0.45,
      h: 0.3 * flute,
      tw: (r() - 0.5) * 0.4,
    });
  }
  const heirG = groups.find((g) => !g.merged && g.att > 0.97 && g.ls.length > 1 && dot(g.d, tan(tr, 1)) > 0.6);
  const capL = R0 * (heirG ? 1.2 : 0.6),
    trunkPath = tr.concat([madd(tr[tr.length - 1], tan(tr, 1), capL)]),
    tk = TL / (TL + capL);
  const detail = spec.detail ?? 1;
  const body = sculpt(
    T,
    trunkPath,
    (t) => (t < tk ? rad(t / tk) : rad(1) * mix(1, heirG ? 0.55 : 0.4, Math.pow((t - tk) / (1 - tk), 1.3))),
    sp,
    {
      ref,
      seg: Math.round(clamp(R0 * 160, 32, 60) * Math.min(1, detail)),
      step: clamp(R0 * 0.15, 0.045, 0.058) / detail,
      max: 90,
      flute: 0.32 * flute,
      nf: 7 + ((r() * 3) | 0),
      gnarl: gn,
      ridges,
      swell: groups.filter((g) => g.att < 0.97).map((g) => [g.att * TL - 0.1, 0.05]),
      knots: Math.round(3 + TL * 1.5),
      ground: gy,
      twist: (r() - 0.5) * 0.6,
      holdUV: true,
    },
  );
  const onTrunk = (t, a, off) => body.surf(t * tk, a, off);
  for (let i = 0; i < nroot; i++) {
    const fn = fins[i % fins.length],
      f = F0[2],
      ca = Math.cos(fn.a),
      sa = Math.sin(fn.a);
    let aa = Math.atan2(f.A[2] * ca + f.B[2] * sa, f.A[0] * ca + f.B[0] * sa);
    const l = R0 * (2.5 + 2.5 * r()) * fn.k * (spec.rootLen ?? 1),
      pts = [];
    for (let k = 0; k <= 8; k++) {
      const u = k / 8,
        d = R0 * 0.5 + l * u;
      aa += (r() - 0.5) * 0.3 * u;
      const x = rx + Math.cos(aa) * d,
        z = rz + Math.sin(aa) * d;
      if (k > 2 && W.shell(x, gnd(x, z) + 0.3, z) < 0) break;
      pts.push([x, gnd(x, z) + R0 * 0.8 * fn.k * (1 - u) ** 3 - 0.05 - (k === 8 ? 0.12 : 0), z]);
    }
    if (pts.length > 3)
      sculpt(T, resample(pts, 12), (t) => R0 * mix(0.3, 0.06, Math.pow(t, 0.7)), sp, {
        seg: 10,
        step: 0.09,
        flat: 0.7,
        flute: 0.15,
        moss: 0.4,
        ao: 0.85,
        ground: gy,
        knots: 1,
        gnarl: gn,
      });
  }
  const nst = spec.strands ?? (sp.fig ? (spec.sp === 'banyan' ? 9 : 4) : 0);
  for (let k = 0; k < nst; k++) {
    const a0 = ((k + r() * 0.8) / nst) * TAU,
      top = 0.45 + 0.53 * r(),
      tw = (r() - 0.5) * 2.4,
      rr = R0 * (0.09 + 0.14 * r() * r() + 0.03),
      pts = [],
      ph = r() * 6;
    const foot = onTrunk(0.3 / TL, a0, 0),
      out = hdir([rx, 0, rz], foot);
    pts.push([foot[0] + out[0] * R0 * 0.6, gy - 0.15, foot[2] + out[2] * R0 * 0.6]);
    for (let i = 0; i <= 18; i++) {
      const u = i / 18,
        t = mix(0.35 / TL, top, u),
        a = a0 + tw * u + 0.16 * Math.sin(u * 7 + ph);
      pts.push(
        onTrunk(t, a, rr * mix(-0.25 + 0.35 * Math.sin(u * 6 + ph), -2.0, ss(0.4, 1, u)) + (i === 0 ? R0 * 0.15 : 0)),
      );
    }
    sculpt(T, soften(even(pts, 0.08), 3), (t) => rr * mix(1.4, 0.3, t), sp, {
      seg: 8,
      step: 0.1,
      flute: 0.12,
      moss: 0.2,
      ao: 0.9,
      ground: gy,
      knots: 1,
      col: sp.bark.map((v) => v * 1.05),
    });
  }
  const limbs = [],
    anchors = T.anchors;
  const addLimb = (pts, r0, r1, lvl) => {
    const o = { pts, r0, r1, lvl, L: plen(pts), tree: spec.id };
    limbs.push(o);
    for (let i = 1; i < pts.length; i += 2)
      anchors.push({ p: pts[i], r: mix(r0, r1, i / (pts.length - 1)), sp, free, lvl, tree: spec.id });
    return o;
  };
  const heavy = (pts, rf, o = {}) => {
    const R = rf(0);
    return sculpt(T, pts, rf, sp, {
      seg: Math.round(clamp(R * 110, 8, 20) * Math.min(1, detail)),
      step: clamp(R * 0.9, 0.12, 0.2),
      max: 60,
      collar: 0.3,
      flute: 0.2,
      nf: 5,
      gnarl: gn * 1.2,
      flat: 0.1,
      knots: Math.round(plen(pts) * 1.2 * gn),
      ...o,
    });
  };
  const stubs = (pts, rf, n) => {
    for (let i = 0; i < n; i++) {
      const t = 0.25 + 0.5 * r(),
        p = at(pts, t),
        R = rf(t);
      if (R < 0.06) continue;
      const d = jit(r, norm(add(tan(pts, t), [r() - 0.5, 0.3, r() - 0.5])), 1.8),
        e = madd(p, d, R + 0.15 + 0.3 * r());
      if (room(...e) < 0.1) continue;
      sculpt(T, [p, mix3(p, e, 0.5), e], (u) => R * mix(0.5, 0.3, u), sp, {
        seg: 10,
        step: 0.06,
        collar: 0.4,
        knots: 0,
      });
    }
  };
  const budget = (spec.budget ?? (total * (spec.lai ?? 7)) / leafArea(sp)) * (spec.dens ?? 1) * T.dens;
  const c00 = T.K.count,
    crown = [];
  const thick = spec.thick ?? 1;
  for (const g of groups) {
    const rg = g.r;
    let src = null;
    if (!g.merged && (g.ls.length > 1 || g.lead != null)) {
      const way = leads[g.lead];
      const fk = way ? way[way.length - 1] : forkOf(g);
      src = limb(T, g.a, fk, room, {
        d0: norm(mix3(tan(tr, g.att), norm(sub(fk, g.a)), 0.5)),
        lift: 0.08,
        pad: Math.min(0.25, rg),
        via: way ? way.slice(0, -1) : null,
        gnarl: gn,
        wob: 0.03,
      });
      g.ls.forEach((l, li) => {
        l.ts = l.from ?? (li ? 0.65 + 0.35 * r() : 1);
      });
      const SL = plen(src),
        rf = (t) => {
          let w = 1;
          for (const l of g.ls) if (l.ts < 0.98) w -= (l.area / g.w) * ss(l.ts - 0.03, l.ts + 0.05, t);
          return rg * Math.max(0.6, Math.pow(Math.max(0, w), 1 / 2.4)) * mix(1.05, 0.9, t);
        };
      if (g === heirG) {
        const a0 = at(tr, Math.max(0, 1 - (R0 * 1.5) / TL)),
          path = [a0, ...src, madd(fk, tan(src, 1), rg * 0.6)],
          PL = plen(path),
          o0 = dist(a0, src[0]);
        heavy(
          path,
          (t) => {
            const s = (t * PL - o0) / SL;
            return mix(rad(1) * 0.97, rf(clamp(s)), ss(0, 0.5, s)) * (t > 0.97 ? 0.7 : 1);
          },
          { collar: 0, flute: 0.28, nf: 6, flat: 0.04, swell: g.ls.map((l) => [o0 + l.ts * SL, 0.1]) },
        );
      } else
        heavy(src.concat([madd(fk, tan(src, 1), rg * 0.6)]), (t) => rf(t) * (t > 0.97 ? 0.7 : 1), {
          swell: g.ls.map((l) => [l.ts * SL, 0.12]),
        });
      stubs(src, rf, gn ? 1 : 0);
      addLimb(src, rg, rg * 0.8, 0);
    }
    g.ls.forEach((l, li) => {
      const ts = src ? l.ts : g.merged ? (li ? 1 - (0.5 * r()) / TL : 1) : g.att,
        a = src ? at(src, ts) : g.merged ? at(tr, ts) : g.a,
        d0 = src ? tan(src, ts) : tan(tr, ts);
      const rl = src || g.merged ? clamp(pipe(rg, l.area / g.w), rg * 0.45, rg * 0.85) : rg;
      const dirH = hdir(a, l.c),
        Rh = Math.sqrt(l.e[0] * l.e[2]);
      const depth = clamp(Rh * (sp.thick ?? 0.3) * thick * 1.2, 0.2, 0.6);
      const nt = l.tiers ?? spec.tiers ?? clamp(Math.round((2 * l.e[1]) / (depth * 2.6)), 1, 3);
      const tiers = [];
      for (let i = 0; i < nt; i++) {
        const u = nt === 1 ? 0.5 : i / (nt - 1),
          th = nt === 1 ? clamp(Math.max(depth, l.e[1] * 0.7 * thick), 0.2, Math.max(0.28, Rh * 0.42)) : depth;
        const y = nt === 1 ? l.c[1] - th * 0.5 : mix(l.c[1] - l.e[1] * 0.8, l.c[1] + l.e[1] * 0.85 - th, u);
        const sc = nt === 1 ? 1 : mix(0.95, 0.7, u) * (0.92 + 0.12 * r());
        const sh = nt === 1 ? 0 : (i & 1 ? 1 : -1) * 0.35,
          along = nt === 1 ? 0 : mix(0.2, -0.2, u);
        const c = [
          l.c[0] + (-dirH[2] * sh + dirH[0] * along) * l.e[0],
          y,
          l.c[2] + (dirH[0] * sh + dirH[2] * along) * l.e[2],
        ];
        tiers.push({ c, e: [l.e[0] * sc, th, l.e[2] * sc] });
      }
      const t0 = tiers[0],
        back = 0.4;
      let hub = [t0.c[0] - dirH[0] * t0.e[0] * back, t0.c[1] - 0.12 - rl * 0.5, t0.c[2] - dirH[2] * t0.e[2] * back];
      hub = settle(room, hub, 0.15);
      const main = limb(T, a, hub, room, {
        d0: norm(mix3(d0, norm(sub(hub, a)), 0.6)),
        lift: spec.lift ?? 0.04,
        arch: hub[1] > a[1] ? 0.8 : 0,
        pad: Math.min(0.2, rl + 0.03),
        via: l.via,
        wob: 0.03,
        gnarl: gn,
        reach: spec.adapt ? 0.6 : undefined,
      });
      const tl = tiers[nt - 1];
      const end =
        nt === 1
          ? settle(room, [t0.c[0] + dirH[0] * t0.e[0] * 0.4, t0.c[1] - 0.04, t0.c[2] + dirH[2] * t0.e[2] * 0.4], 0.1)
          : settle(room, [tl.c[0], tl.c[1] - 0.08, tl.c[2]], 0.1);
      const ext = limb(T, hub, end, room, { d0: tan(main, 1), lift: 0.03, search: false, n: 8, wob: 0.04 });
      const full = even(soften(even(main.concat(ext.slice(1)), 0.15, 80), 1), 0.2, 60),
        th = plen(main) / plen(full);
      const rf = (t) =>
        t < th
          ? rl * mix(1.05, 0.62, Math.pow(t / th, 0.8))
          : mix(rl * 0.62, Math.max(0.012, rl * 0.15), Math.pow((t - th) / (1 - th), 0.8));
      heavy(full, rf, { swell: [[th * plen(full), 0.15]], fadeEnd: true });
      if (r() < 0.7 * gn && spec.stubs !== false) stubs(main, (t) => rf(t * th), 1);
      addLimb(full, rl, 0.03, 0).rf = rf;
      crown.push({ l, full, th, hub, rl, dirH, tiers, rf });
    });
  }
  const gapK = spec.gaps ?? 0.45,
    cs = spec.clump ?? 1.1;
  for (const { l, full, th, hub, rl, dirH, tiers, rf } of crown) {
    const lb = ((budget * l.area) / total) * (l.dens ?? 1),
      ta = tiers.reduce((s, q) => s + q.e[0] * q.e[2], 0);
    const net = [{ pts: full, t0: Math.max(0.3, th - 0.2), r: rl * 0.7 }];
    tiers.forEach((q, ti) => {
      const R = Math.sqrt(q.e[0] * q.e[2]),
        area = Math.PI * q.e[0] * q.e[2];
      const nc = clamp(Math.round(area / (cs * cs * 2.6)), 1, 7),
        subs = [];
      if (nc === 1) subs.push({ c: q.c, e: q.e });
      else {
        const a0 = Math.atan2(dirH[2], dirH[0]) + (r() - 0.5),
          s = clamp(1.25 / Math.sqrt(nc) + 0.12, 0.45, 0.75) * mix(1.08, 0.9, gapK);
        for (let i = 0; i < nc; i++) {
          const a = a0 + ((i + (r() - 0.5) * 0.4) / nc) * TAU,
            d = (1 - s) * 1.05 + 0.05,
            k = s * (0.88 + 0.24 * r());
          subs.push({
            c: [
              q.c[0] + Math.cos(a) * q.e[0] * d,
              q.c[1] + ((i % 2) - 0.5) * q.e[1] * (0.5 + gapK) + (r() - 0.5) * 0.1,
              q.c[2] + Math.sin(a) * q.e[2] * d,
            ],
            e: [q.e[0] * k, q.e[1] * 0.85, q.e[2] * k],
          });
        }
      }
      const sa = subs.reduce((s, b) => s + b.e[0] * b.e[2], 0);
      for (const b of subs) {
        if (free(b.c[0], b.c[1] + b.e[1] * 0.4, b.c[2]) < 0.05) {
          const m = settle(free, [b.c[0], b.c[1] + b.e[1] * 0.4, b.c[2]], 0.15, 6);
          b.c = [m[0], m[1] - b.e[1] * 0.4, m[2]];
        }
        if (free(b.c[0], b.c[1] + b.e[1] * 0.4, b.c[2]) < -0.1) continue;
        const dh = hdir(hub, b.c),
          bR = Math.sqrt(b.e[0] * b.e[2]);
        const foot = [b.c[0] - dh[0] * b.e[0] * 0.3, b.c[1] - 0.06, b.c[2] - dh[2] * b.e[2] * 0.3];
        let bn = null,
          bt = 0,
          bd = 1e9;
        for (const nb of net)
          for (let t = nb.t0; t <= 1.001; t += 0.05) {
            const p = at(nb.pts, t),
              d = dist(p, foot) + (p[1] > foot[1] ? (p[1] - foot[1]) * 2 : 0) + (nb.pts === full ? 0 : 0.2);
            if (d < bd) {
              bd = d;
              bn = nb;
              bt = t;
            }
          }
        const a = at(bn.pts, bt),
          ra = bn.pts === full ? rf(bt) : bn.r;
        let rb = clamp(Math.min(ra * 0.8, 0.022 + bR * 0.05), 0.016, 0.12),
          from = a;
        if (dist(a, foot) > 0.25) {
          const br = limb(T, a, foot, room, {
            d0: tan(bn.pts, bt),
            lift: 0.06,
            arch: foot[1] > a[1] + 0.2 ? 0.7 : 0,
            wob: 0.05,
            gnarl: gn * 0.8,
            pad: 0.04,
            from: 1,
          });
          wood(T, br, taper(rb * 1.1, rb * 0.55), 0, sp, 0, { collar: 0.3, knots: 0 });
          addLimb(br, rb, rb * 0.55, 1);
          net.push({ pts: br, t0: 0.35, r: rb * 0.8 });
          from = foot;
        }
        const hi = clamp((b.c[1] - y0) / Math.max(0.5, y1 - y0)),
          out = hdir(cen, b.c),
          sw = W.shadeW(b.c[0], b.c[1], b.c[2]);
        const sunF = clamp(dot(out, W.fr.S) * 0.5 + 0.5);
        const tone = (l.tone ?? spec.tone ?? 0.38) + 0.14 * (hi - 0.5) + 0.06 * (sunF - 0.5) + (r() - 0.5) * 0.1;
        const n = ((((lb * (q.e[0] * q.e[2])) / ta) * (b.e[0] * b.e[2])) / sa) * (1 + sw * 0.6);
        const dip = (spec.dip ?? 0.1) * (0.5 + r());
        pad(T, from, b.c, b.e, sp, n, {
          free,
          tone,
          shade: mix(0.88, 1, hi),
          gap: gapK * 0.4 * (1 - sw),
          k: spec.k ?? 1,
          tilt: [-dh[0] * dip, -dh[2] * dip],
          rmax: Math.max(0.015, rb * 0.6),
          wk: 1.3,
        });
      }
    });
  }
  const spots = (list, n, t0, t1) => {
    const cand = [];
    for (const o of list)
      for (let t = t0; t <= t1; t += 0.1) {
        const p = at(o.pts, t);
        let d = 0;
        while (d < 2.5 && hang(p[0], p[1] - 0.2 - d, p[2]) > 0) d += 0.25;
        if (d > 0.7) cand.push({ o, t, p, s: d + r() * 0.8 - Math.max(0, p[1] - cen[1]) });
      }
    const out = [];
    cand.sort((a, b) => b.s - a.s);
    for (const c of cand) {
      if (out.length >= n) break;
      if (out.every((q) => dist(q.p, c.p) > 1.6)) out.push(c);
    }
    return out;
  };
  const lows = limbs.filter((o) => o.L > 0.8 && o.lvl === 0);
  const weep = { ...sp, arr: 'spiral', fwd: 0.5, droop: 0.7, flex: 0.5, n: 40, L: sp.L * 0.75, jit: 0.6, miss: 0.1 };
  const nh = spec.hang ?? 1;
  const hs = Array.isArray(nh)
    ? nh
        .map((h) => {
          const q = h.at || h;
          let b = null,
            bd = 1e9;
          for (const o of limbs)
            for (let t = 0.1; t <= 1; t += 0.05) {
              const p = at(o.pts, t),
                d = dist(p, q);
              if (d < bd) {
                bd = d;
                b = { o, t, p, h };
              }
            }
          return b;
        })
        .filter(Boolean)
    : spots(lows, nh, 0.45, 0.85);
  for (const { o, t, p, h } of hs) {
    const D = h?.drop ?? (spec.drop ?? 1.4) * (0.85 + 0.3 * r()),
      T0 = tan(o.pts, t);
    tress(T, p, [-T0[2], 0, T0[0]], D, h?.n ?? 6 + ((r() * 3) | 0), weep, {
      free: hang,
      reach: 0.15,
      splay: 0.14,
      side: 0.5,
      tone: 0.36,
      at: (v) => at(o.pts, clamp(t + (v * 0.35) / o.L)),
    });
  }
  const na = spec.aerial ?? (sp.fig ? (spec.sp === 'banyan' ? 2 : 1) : 0);
  for (const { o, t } of spots(
    lows.filter((o) => o.r0 > 0.08),
    na,
    0.3,
    0.7,
  )) {
    const D = 1.2 + 1.4 * r(),
      n = 5 + ((r() * 5) | 0);
    for (let j = 0; j < n; j++) {
      const v = r() + r() - 1,
        p = at(o.pts, clamp(t + (v * 0.25) / o.L)),
        d = D * (1 - 0.6 * Math.abs(v)) * (0.7 + 0.4 * r()),
        pts = [p],
        ph = r() * 6;
      p[0] += (r() - 0.5) * o.r0;
      p[2] += (r() - 0.5) * o.r0;
      for (let k = 1; k <= 10; k++) {
        const q = [p[0] + 0.025 * Math.sin(k * 0.7 + ph), p[1] - (d * k) / 10, p[2] + 0.025 * Math.cos(k * 0.6 + ph)];
        if (hang(...q) < 0) break;
        pts.push(q);
      }
      if (pts.length > 3)
        wood(T, pts, j === 0 ? 0.016 : 0.005 + 0.007 * r(), 0.003, sp, j === 0 ? 6 : 4, {
          col: sp.rootc || [0.1, 0.08, 0.06],
          style: 2,
        });
    }
  }
  if (spec.dress) dressTree(T, tr, rad, limbs, spec.dress, free);
  const res = {
    id: spec.id,
    trunk: tr,
    rad,
    limbs,
    sp,
    leaves: T.K.count - c00,
    root: [rx, gy, rz],
    free,
    hang,
    dress: spec.dress,
  };
  T.trees.push(res);
  return res;
}
