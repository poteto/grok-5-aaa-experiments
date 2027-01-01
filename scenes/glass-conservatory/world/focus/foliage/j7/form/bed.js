import {
  clamp,
  mix,
  TAU,
  GOLD,
  norm,
  rng,
  seedOf,
  mulM,
  yawM,
  pitchM,
  apM,
  move,
  units,
  keep,
  joined,
  usable,
  light,
  rank,
  gainOf,
} from './util.js';
import { plantAt, wear } from './house.js';
import { regroupMesh } from './crown.js';

export const MASSES = [
  ['fern', -0.45, 5.6, 3.6, 0, 0, 0.2, 1.0, 0.3, [0.52, 0.95]],
  ['broad', -1.45, 5.7, 3.6, 0, 0, -0.15, 1.0, -0.6, [0.54, 1.05]],
  ['broad', -2.25, 4.7, 3.6, 0, 0, 0.2, 1.0, 0.4, [0.52, 0.85]],
  ['shrub', -2.88, 4.56, 0.4, 0, 0, 0.0, 1.0, 0.3],
  ['broad', -2.75, 3.7, 0.3, 0, 0, 0.1, 1.0, 0.2],
  ['broad', 3.64, 4.76, 0.5, 0, 0, 0.2, 1.1, 0.6],
  ['broad', 2.7, 6.1, 0.6, 0.0, 0.0, -0.2, 1.0, -0.5],
  ['broad', 4.0, 6.4, 0.6, 0, 0, -0.2, 1.0, -0.7],
  ['fern', 3.3, 6.6, 0.6, 0, 0, 0.2, 1.0, 0.5],
];

const inZone = (p) => p.root[0] > -3.05 && p.root[0] < 0.2 && p.root[2] > 3.85 && p.root[2] < 7.0;

const habit = (p) =>
  p.kind === 'fern'
    ? 'fern'
    : p.kind === 'shrub'
      ? 'shrub'
      : p.kind === 'broadleaf' && /calathea/.test(p.taxon || p.species || '')
        ? 'broad'
        : null;
const fits = (p) => p.height > 0.3 && p.root[1] < 1 && !p.guests?.length && !(p.tris > 30000);

export function gather(plants, o) {
  const P = plants.filter((p) => habit(p) && fits(p));
  let G;
  if (o.hero)
    G = MASSES.map(([kind, x, z, r, dx, dz, tone, size, hue, place]) => ({
      kind,
      at: [x, z],
      r,
      shift: [dx, dz],
      tone,
      size,
      hue,
      place,
      l: [],
    }));
  else {
    G = [];
    for (const p of P.slice().sort((a, b) => b.height * b.radius - a.height * a.radius)) {
      const s = o.cam.at(p.root[0], p.root[1] + p.height * 0.6, p.root[2]);
      if (!s || s[0] < 0.05 || s[0] > 0.95 || s[1] < 0.3 || s[1] > 0.9 || G.length >= 10) continue;
      if (G.some((g) => Math.hypot(g.at[0] - p.root[0], g.at[1] - p.root[2]) < 0.9)) continue;
      G.push({
        kind: habit(p),
        at: [p.root[0], p.root[2]],
        r: 0.7,
        shift: [0, 0],
        tone: G.length & 1 ? -0.2 : 0.2,
        hue: G.length & 1 ? -0.6 : 0.6,
        size: 1,
        l: [],
      });
    }
  }
  for (const p of P) {
    let best = null,
      bd = 1;
    const h = habit(p),
      zone = o.hero && h !== 'shrub' && inZone(p);
    for (const g of G) {
      if (g.kind !== h || !!g.place !== !!zone) continue;
      const d = Math.hypot(p.root[0] - g.at[0], p.root[2] - g.at[1]) / g.r;
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    if (best) best.l.push(p);
  }
  for (const h of ['fern', 'broad']) {
    const Z = G.filter((g) => g.place && g.kind === h);
    if (Z.length < 2) continue;
    const L = Z.flatMap((g) => g.l).sort((a, b) => b.root[0] - a.root[0]),
      w = (p) => p.tris || p.radius * p.radius * p.height,
      tot = L.reduce((s, p) => s + w(p), 0);
    Z.sort((a, b) => b.at[0] - a.at[0]);
    for (const g of Z) g.l = [];
    let acc = 0;
    for (const p of L) {
      const i = Math.min(Z.length - 1, Math.floor(((acc + w(p) / 2) / tot) * Z.length));
      acc += w(p);
      Z[i].l.push(p);
    }
  }
  return G.filter((g) => g.l.length);
}

export function read(H, g) {
  const M = [];
  for (const p of g.l) {
    const parts = H.partsOf(p);
    if (!parts.length) continue;
    const rest = parts.filter((q) => !usable(q));
    if (rest.some((q) => !q.wood && q.mat !== 'bark')) continue;
    if (rest.reduce((s, q) => s + q.geometry.index.length / 3, 0) > 600) continue;
    const L = parts.filter(usable);
    if (!L.length) continue;
    const coded = !!L[0].occlCoded;
    if (L.some((q) => !!q.occlCoded !== coded) || (M.length && coded !== !!M[0].part.occlCoded)) continue;
    if (g.kind === 'shrub') {
      M.push({ p, part: joined(H, parts), rest });
      continue;
    }
    const part = { ...L[0] };
    delete part.botInst;
    delete part.wood;
    let U = [];
    for (const q of L) {
      const V = units(H, q.geometry);
      if (!V) {
        U = null;
        break;
      }
      for (const u of V) U.push(u);
    }
    if (!U) continue;
    let A = 0;
    for (const u of U) A += u.A;
    if (!(A > 0)) continue;
    const F = [];
    for (const u of U) {
      const dx = u.c[0] - p.root[0],
        dz = u.c[2] - p.root[2];
      u.far = Math.hypot(dx, dz);
      u.az = Math.atan2(dz, dx);
      u.m = M.length;
      const P = u.g.position;
      let top = 0,
        far = 0;
      if (!(u.A > 0)) {
        u.core = true;
        continue;
      }
      const st = Math.max(1, (u.v1 - u.v0) >> 4);
      for (let v = u.v0; v <= u.v1; v += st) {
        top = Math.max(top, P[v * 3 + 1] - p.root[1]);
        far = Math.max(far, Math.hypot(P[v * 3] - p.root[0], P[v * 3 + 2] - p.root[2]));
      }
      u.top = top;
      u.reach = far;
      u.core = !(u.A > 0) || u.reach < 0.2 || u.A < A * 0.004;
      if (!u.core) F.push(u);
    }
    if (F.length < 3) continue;
    M.push({ p, part, rest, U, F, A });
  }
  return M;
}

export function regroup(H, g, M, o) {
  const K = o.K,
    bold = o.bold,
    k = Math.min(1.25, bold),
    r = rng(seedOf(g.at[0], g.at[1]));
  if (g.kind === 'shrub') {
    const out = [];
    for (const m of M) {
      const R = regroupMesh(H, m.p, [m.part], { ...o, hero: false, shrub: g.tone });
      if (R) out.push(...R.parts, ...m.rest);
      else out.push(m.part, ...m.rest);
    }
    return { parts: out };
  }
  const fern = g.kind === 'fern',
    pre = fern ? 'n' : 'b';
  let A = 0;
  const c = [0, 0, 0];
  let H0 = 0,
    R0 = 0;
  for (const m of M) A += m.A;
  for (const m of M) {
    for (let i = 0; i < 3; i++) c[i] += (m.p.root[i] * m.A) / A;
    H0 = Math.max(H0, m.p.height);
    R0 = Math.max(R0, m.p.radius);
  }
  let spread = 0;
  for (const m of M) spread += (Math.hypot(m.p.root[0] - c[0], m.p.root[2] - c[2]) * m.A) / A;
  const pl = g.place,
    hold = Math.min(1, k);
  const root = pl
    ? [mix(c[0], g.at[0], 0.4 + 0.6 * hold), c[1], mix(c[2], g.at[1], 0.4 + 0.6 * hold)]
    : [c[0] + g.shift[0] * k, c[1], c[2] + g.shift[1] * k];
  const gy = H.ground(root[0], root[2]),
    g0 = H.ground(c[0], c[2]);
  if (Number.isFinite(gy) && Number.isFinite(g0)) root[1] += clamp(gy - g0, -0.2, 0.2);
  let ex = o.cam.e[0] - root[0],
    ez = o.cam.e[2] - root[2];
  const el = Math.hypot(ex, ez) || 1;
  ex /= el;
  ez /= el;
  const all = M.flatMap((m) => m.F);
  const grow = 1 + (K(pre + 'sz', pl ? (fern ? 1.05 : 1.05) : fern ? 1.05 : 1.08) - 1) * k * g.size;
  const capR = (pl ? pl[0] * K('lw', 1) : R0 + spread * 0.8) * K(pre + 'r', 1.08),
    capH = (pl ? pl[1] * K('lh', 1) : H0) * K(pre + 'h', pl ? 1 : 1.08);
  let meanA = 0;
  for (const u of all) meanA += u.A;
  meanA /= all.length;
  const draws = new Map(),
    at0 = [root[0], root[1] + capH * 0.6, root[2]];
  for (const u of all) {
    const E = u.g.extra,
      v = u.lv * 4,
      z = E[v + 2],
      zi = Math.floor(z + 1e-4);
    let D = draws.get(zi & 31);
    if (!D) draws.set(zi & 31, (D = plantAt(zi & 31, at0)));
    const worn = E[v] - Math.floor(E[v] + 0.005) > 0.05 || E[v + 1] > 0.6 || wear(D, z - zi, E[v + 1], zi >> 5) > 0;
    u.key = (u.A / meanA) ** 0.3 * r.r(0.5, 1.5) * (worn ? 0.4 : 1) * (fern ? clamp((u.nb / 70) ** 0.7, 0.6, 1.4) : 1);
  }
  all.sort((a, b) => b.key - a.key);
  const pick = [];
  let got = 0;
  const want = Math.min(
    A * K(pre + 'area', pl ? (fern ? 1.1 : 1.05) : fern ? 1.1 : 1.1),
    pl ? capR * capR * K(pre + 'dens', fern ? 20 : 34) : 1e9,
  );
  for (const u of all) {
    if (got >= want * 0.97) break;
    const lead = 1 - got / want;
    let s = grow * mix(0.92, 1.08, lead) * clamp((meanA / u.A) ** 0.15, 0.9, 1.15) * r.r(0.92, 1.08);
    if (!pl) s = Math.min(s, Math.max(1, (capR * 1.15) / u.reach), Math.max(1, (capH * 1.1) / Math.max(0.1, u.top)));
    u.s = s;
    pick.push(u);
    got += u.A * s * s;
  }
  pick.sort((a, b) => b.A * b.s * b.s - a.A * a.s * a.s);
  const fix = clamp(Math.sqrt(want / got), 0.9, 1.08);
  for (const u of pick) u.s *= fix;
  const n = pick.length,
    off = (pl ? 0.3 : spread) * K(pre + 'spread', fern ? 0.5 : 0.5) + 0.03;
  const right = [ez, -ex];
  const ph = r() * TAU,
    lobes = 3,
    e = Math.min(1, k),
    fanK = K(pre + 'fan', fern ? 0.2 : 0.3) * e,
    tiltK = Math.min(1.2, k) * K(pre + 'tilt', 1);
  for (const u of pick) u.up = (u.c[1] - M[u.m].p.root[1]) / (u.far + 0.1);
  const byUp = pick.slice().sort((a, b) => b.up - a.up);
  byUp.forEach((u, i) => (u.t = (i + 0.5) / n));
  const crowns =
    pl && fern
      ? [
          [0, -0.1, 1.1],
          [-0.4, 0.3, 0.85],
          [0.4, 0.4, 0.9],
          [0.1, -0.7, 1.0],
        ].map(([a, f, h]) => [
          root[0] + (right[0] * a + ex * f) * capR,
          root[1],
          root[2] + (right[1] * a + ez * f) * capR,
          h,
        ])
      : null;
  if (pl && !fern) dome(H, pick, M, root, right, [ex, ez], capR, capH, r, o);
  else
    pick.forEach((u, i) => {
      const t = u.t;
      let az = ph + i * GOLD + r.g(0.22);
      if (fern) {
        const sideA = Math.atan2(right[1], right[0]);
        let d2 = Math.atan2(Math.sin(2 * (sideA - az)), Math.cos(2 * (sideA - az))) / 2;
        az += d2 * (crowns ? 0.2 : 0.35);
      }
      const fan = (Math.round(((az - ph) / TAU) * lobes) / lobes) * TAU + ph,
        da = Math.atan2(Math.sin(fan - az), Math.cos(fan - az));
      az += da * fanK;
      const hx = Math.cos(az),
        hz = Math.sin(az),
        front = hx * ex + hz * ez;
      const tilt = ((fern ? mix(0.1, -0.05, t) : mix(0.06, -0.1, t)) - 0.12 * Math.max(0, front) + r.g(0.05)) * tiltK;
      const d = off * mix(0.4, 1.5, t) * r.r(0.6, 1.3);
      const across = hx * right[0] + hz * right[1];
      const src = M[u.m].p.root,
        cr = crowns ? crowns[i % 7 < 3 ? 0 : 1 + ((i % 7) % 3)] : root;
      let M3 = mulM(pitchM(hx, hz, tilt), yawM(az - u.az));
      let at = [
        cr[0] + right[0] * across * d * 1.2 + ex * front * d * 0.8,
        root[1],
        cr[2] + right[1] * across * d * 1.2 + ez * front * d * 0.8,
      ];
      if (e < 1) {
        const w = 0.4 + 0.6 * e;
        at = [0, 1, 2].map((j) => mix(src[j], at[j], w));
        M3 = mulM(pitchM(hx, hz, tilt), yawM(Math.atan2(Math.sin(az - u.az), Math.cos(az - u.az)) * w));
      }
      const lim = capH * (cr[3] || 1) * mix(1.05, fern ? 0.9 : 0.8, t) * (1 - 0.12 * Math.max(0, front));
      const top = (u.top * Math.cos(tilt) + u.reach * 0.6 * Math.sin(tilt)) * u.s,
        sy = clamp(lim / Math.max(0.1, top), 0.7, 1);
      const rel = [u.c[0] - src[0], u.c[1] - src[1], u.c[2] - src[2]];
      const tipAt = (s, a) => {
        const q = apM(M3, rel[0], rel[1], rel[2]);
        return [a[0] + q[0] * s, a[1] + q[1] * s * sy, a[2] + q[2] * s];
      };
      const bad = (s, a) => {
        const q = tipAt(s * 1.5, a),
          q2 = tipAt(s, a);
        return H.blocked(q[0], q[1], q[2]) || H.blocked(q2[0], q2[1], q2[2]) || (o.keepOut && o.keepOut(q));
      };
      if (bad(u.s, at)) {
        for (let j = 0; j < 6 && bad(u.s, at); j++) {
          const a2 = az + (j & 1 ? 1 : -1) * (0.5 + 0.4 * j);
          M3 = mulM(pitchM(Math.cos(a2), Math.sin(a2), tilt), yawM(a2 - u.az));
        }
        if (bad(u.s, at)) {
          if (crowns) {
            at = root.slice();
            u.s *= 0.8;
          } else {
            M3 = yawM(0);
            at = src.slice();
            u.s = Math.min(u.s, 1);
          }
        }
      }
      move(u.g, u.v0, u.v1, src, M3, u.s, at, sy);
      u.nc = tipAt(u.s, at);
      u.A *= u.s * u.s * (0.5 + 0.5 * sy);
    });
  let y0 = 1e9,
    y1 = -1e9,
    Rm = 0.2;
  for (const u of pick) {
    y0 = Math.min(y0, u.nc[1]);
    y1 = Math.max(y1, u.nc[1]);
    Rm = Math.max(Rm, Math.hypot(u.nc[0] - root[0], u.nc[2] - root[2]));
  }
  const sunX = o.sun[0] * right[0] + o.sun[2] * right[1];
  if (pl) y0 = mix(y0, y1, K('lfoot', 0.1));
  const kx = 0.35 * clamp(sunX, -1, 1),
    lo = K('llo', -0.6) * bold,
    hi = K('lhi', 0.65) * bold;
  const rawAt = (x, y, z) => {
    const dx = (x - root[0]) / Rm,
      dz = (z - root[2]) / Rm,
      hy = Math.max(-0.3, (y - y0) / (y1 - y0 || 1)),
      ac = dx * right[0] + dz * right[1];
    return hy * 1.6 - 0.8 * Math.abs(ac - kx);
  };
  for (const u of pick) {
    const dx = (u.nc[0] - root[0]) / Rm,
      dz = (u.nc[2] - root[2]) / Rm,
      hy = (u.nc[1] - y0) / (y1 - y0 || 1);
    const fr = dx * ex + dz * ez;
    u.raw = rawAt(u.nc[0], u.nc[1], u.nc[2]) + 0.15 * fr + 0.2 * (0.5 - u.t) + r.g(fern ? 0.3 : 0.15);
    u.hue = (g.hue || 0) * K('lhue', 1.3) * Math.min(1.2, k);
    u.tgt = norm([dx * 0.8, 0.9 + hy * 0.5, dz * 0.8]);
    u.w = pl ? 0.5 + 0.8 * clamp(hy) + 0.4 * Math.max(0, fr) : 0.6 + 0.6 * hy + 0.3 * Math.max(0, fr);
  }
  rank(pick, K('lpiv', 0.42), 1.3);
  const tone = g.tone * K('ltone', 1.6) * bold,
    amp = K('lamp', 1.4);
  for (const u of pick) u.G = gainOf(u.e, lo, hi) * amp;
  const S = pick.map((u) => u.raw).sort((a, b) => a - b),
    q = (f) => S[Math.min(S.length - 1, Math.floor(f * S.length))];
  const r0 = q(0.15),
    r1 = q(0.75) + 1e-3,
    along = K(pre + 'along', fern ? 0.25 : 0.15);
  const field =
    along > 0 ? (x, y, z) => gainOf(clamp(((rawAt(x, y, z) - r0) / (r1 - r0)) * 2 - 1, -1, 1), lo, hi) * amp : null;
  light(H, pick, {
    alb: K('lalb', 1.0),
    tr: 0.3,
    gain: Math.exp(tone) * K('lgain', 1.0) * (fern ? K('ngain', 0.8) : K('bgain', 0.95)),
    ch: fern ? [K('nred', 0.92), 1.0, K('nblue', 0.6)] : null,
    trGain: fern ? K('ntr', 1.2) : 1,
    bias: tone + K('lbias', 0) + (pl ? (fern ? K('nbias', -0.2) : K('bbias', -0.05)) : 0),
    calm: 0.45,
    even: 0.4,
    lean: K(pre + 'lean', fern ? 0 : 0.25) * Math.min(1, k),
    field,
    along,
  });
  const out = [],
    lead = M.reduce((a, b) => (b.A > a.A ? b : a));
  const kept = new Set(pick);
  let phase = null;
  {
    const W = lead.part.geometry.wind;
    for (let i = 1; i < W.length; i += 4)
      if (W[i] > 0) {
        phase = W[i];
        break;
      }
  }
  const L = [];
  for (const m of M)
    for (const u of m.U) {
      if (kept.has(u)) L.push(u);
      else if (u.core && m === lead) {
        move(u.g, u.v0, u.v1, m.p.root, yawM(0), 1, root);
        L.push(u);
      }
    }
  const geo = keep(L);
  if (phase != null) {
    const W = geo.wind;
    for (let i = 0; i < W.length; i += 4) if (W[i] > 0 || W[i + 2] > 0) W[i + 1] = phase;
  }
  out.push({ ...lead.part, geometry: geo, hrPlant: { ...(lead.part.hrPlant || {}), root: root.slice() } });
  for (const q of lead.rest) {
    move(q.geometry, 0, q.geometry.position.length / 3 - 1, lead.p.root, yawM(0), 1, root);
    out.push(q);
  }
  return {
    parts: out,
    info: {
      n: M.length,
      fronds: n,
      of: all.length,
      A0: +A.toFixed(2),
      A: +pick.reduce((s, u) => s + u.A, 0).toFixed(2),
    },
  };
}

function dome(H, pick, M, root, right, eye, W, Ht, r, o) {
  const K = o.K,
    deep = K('ldeep', 1.2),
    foot = K('bfoot', 0.5),
    ph = r() * TAU,
    skew = r.g(0.12),
    raise = K('bup', 0.3);
  const inner = 0.9,
    lowY = 0.4,
    topY = 0.9;
  pick.forEach((u, i) => {
    const src = M[u.m].p.root,
      t = u.t,
      az = ph + i * GOLD + r.g(0.25);
    const rad = Math.sqrt(0.08 + 0.92 * t) * inner * r.r(0.75, 1.25);
    const ca = Math.cos(az),
      sa = Math.sin(az);
    const lump = 1 + 0.2 * Math.sin(az * 2 + ph) + 0.1 * Math.sin(az * 3 - ph);
    const X = (ca * rad * lump + skew * (1 - t)) * W,
      Z = sa * rad * W * deep;
    const Y = Ht * mix(topY, lowY, t ** 1.2) * r.r(0.85, 1.12) * (1 - 0.1 * Math.max(0, sa));
    const fx = X * foot + r.g(0.04),
      fz = Z * foot + r.g(0.04);
    const base = [u.o[0], src[1], u.o[2]],
      rel = [u.c[0] - base[0], u.c[1] - base[1], u.c[2] - base[2]];
    const h0 = Math.hypot(rel[0], rel[2]),
      el0 = Math.atan2(rel[1], h0),
      L0 = Math.hypot(h0, rel[1]) || 0.1,
      az0 = Math.atan2(rel[2], rel[0]);
    const dx = X - fx,
      dz = Z - fz;
    let wx = right[0] * dx + eye[0] * dz,
      wz = right[1] * dx + eye[1] * dz;
    let h1 = Math.hypot(wx, wz);
    if (h1 < 0.03) {
      wx = Math.cos(az0) * 0.03;
      wz = Math.sin(az0) * 0.03;
      h1 = 0.03;
    }
    const az1 = Math.atan2(wz, wx),
      el1 = Math.atan2(Y, h1),
      tilt = clamp(el1 - el0, -0.15, raise);
    const M3 = mulM(pitchM(wx / h1, wz / h1, tilt), yawM(az1 - az0));
    const q = apM(M3, rel[0], rel[1], rel[2]);
    const s = clamp(mix(u.s, Math.hypot(h1, Y) / L0, 0.4), u.s * 0.8, u.s * 1.15);
    const sy = clamp(Y / Math.max(0.05, q[1] * s), 0.85, 1.25);
    const tx = root[0] + right[0] * X + eye[0] * Z,
      tz = root[2] + right[1] * X + eye[1] * Z;
    let at = [tx - q[0] * s, root[1], tz - q[2] * s];
    const tip = (a) => [a[0] + q[0] * s, a[1] + q[1] * s * sy, a[2] + q[2] * s];
    const bad = (a) => {
      const c = tip(a),
        f = [a[0] + q[0] * s * 1.5, a[1] + q[1] * s * sy * 1.3, a[2] + q[2] * s * 1.5];
      return H.blocked(c[0], c[1], c[2]) || H.blocked(f[0], f[1], f[2]) || (o.keepOut && o.keepOut(f));
    };
    for (let j = 0; j < 5 && bad(at); j++)
      at = [
        mix(at[0], root[0] - q[0] * s, 0.35) - eye[0] * 0.1,
        at[1],
        mix(at[2], root[2] - q[2] * s, 0.35) - eye[1] * 0.1,
      ];
    move(u.g, u.v0, u.v1, base, M3, s, at, sy);
    u.nc = tip(at);
    u.A *= s * s * (0.5 + 0.5 * sy);
  });
}
