//
//
//
//
import { MAT, SHAPE, CL, sub, mul, mad, dot, clamp, lerp, sstep, rng, hash1 as shash, UP } from './kit.js';
import { skinGreat } from './spanskin.js';

//
const hash1 = (i) => shash(i) + 0.5;
const noise1 = (x) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return lerp(hash1(i), hash1(i + 1), u);
};
const noise2 = (x, y, k = 0) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash1(a * 7919 + b * 104729 + k * 1299709 + 50000);
  return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v);
};

//
export const WXD = {
  skin: 0,
  trace: 0,
  ownDepth: 0,
  young: 0,
  backTone: 1,
  cool: 0.1,
  skinGain: 1.0,
  wxTone: 1.02, //
  wxSilver: 0.6, //
  wxSpread: 0.26, //
  wxGang: 0.11, //
  wxPatch: 0.27, //
  wxRepair: 0.035, //
  wxOdd: 0.025, //
  wxCap: 1.5, //
  wxClose: 1, //
  wxShade: 1.3, //
};

const MINOR = new Set(['brace', 'sway', 'girt', 'sash', 'strut', 'knee', 'strain', 'counter', 'web']);
const MAJOR = new Set(['post', 'batter', 'sill', 'cap', 'endpost', 'diagonal', 'bolster', 'raker', 'thrust']);
const RUNS = new Set(['chord', 'tie', 'stringer', 'jack']);
const DECK = new Set(['decktie', 'dap', 'plank', 'guard', 'handrail', 'railpost', 'floor', 'proxy']);
const isFrame = (p) =>
  p.mat === MAT.WOOD &&
  p.role &&
  !p.track &&
  !p.lineside &&
  !DECK.has(p.role) &&
  (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE);

//
function locator(K) {
  const cache = new Map();
  return (p, s) => {
    const k = Math.round(s);
    let q = cache.get(k);
    if (!q) cache.set(k, (q = { o: K.C(k, 0, 0), R: K.R_(k), H: K.H_(k), g: K.Y(k + 1) - K.Y(k) }));
    const d = sub(p, q.o),
      ds = dot(d, q.H);
    return [k + ds, dot(d, q.R), d[1] - ds * q.g];
  };
}

/*                                                                                       */
export function prepareSpan(K) {
  const { W, D } = K,
    loc = locator(K),
    R = rng(19061);
  const frame = W.parts.filter(isFrame);
  //
  for (const p of frame) {
    p.wxAt = loc(p.c, p.s);
    p.wxEnv = p.env || null;
  }
  //
  if (D.wxGeoBolts !== 1) {
    let n = 0;
    for (const p of W.parts) {
      if (p.mat === MAT.IRON && p.shape === SHAPE.BOLT && p.host && isFrame(p.host)) continue;
      W.parts[n++] = p;
    }
    W.parts.length = n;
  }
  //
  const cand = frame.filter((p) => (MINOR.has(p.role) || MAJOR.has(p.role)) && p.L > 1.2 && !p.onto);
  const want = Math.round(cand.length * D.wxRepair);
  const inCamp = [];
  for (const p of cand) {
    const [s, , up] = p.wxAt,
      k = (K.CAP_BOT - up) / K.PITCH;
    const camp = p.camp || (K.campAt ? K.campAt(s, Math.floor(k)) : 0);
    if (camp && !p.wxEnv?.truss && !p.wxEnv?.tower) inCamp.push({ p, camp, k });
  }
  //
  inCamp.sort((a, b) => a.p.wxAt[0] - b.p.wxAt[0]);
  const groups = [];
  for (const c of inCamp) {
    let g = groups[groups.length - 1];
    if (!g || c.p.wxAt[0] - g.last > 8) groups.push((g = { list: [], last: 0, camp: c.camp }));
    g.list.push(c);
    g.last = c.p.wxAt[0];
  }
  const ranked = [];
  groups.forEach((g, gi) => {
    let cs = 0,
      ck = 0;
    for (const c of g.list) {
      cs += c.p.wxAt[0];
      ck += c.k;
    }
    cs /= g.list.length;
    ck /= g.list.length;
    g.s = cs;
    g.k = ck;
    for (const c of g.list) {
      const p = c.p,
        [s, l] = p.wxAt;
      const r = hash1(Math.floor(p.seed * 1e7));
      const d = Math.hypot((s - cs) / 9, (c.k - ck) / 2) + (noise2(s / 5, c.k / 1.2, gi) - 0.5) * 0.8;
      const w =
        -d +
        1.5 * r +
        (MINOR.has(p.role) ? 0.5 : p.role === 'batter' ? 0.1 : -0.6) +
        (l > 0.5 ? 0.6 : 0) -
        (p.inner ? 1.2 : 0);
      ranked.push([w, p, g]);
    }
  });
  ranked.sort((a, b) => b[0] - a[0]);
  for (const [, p, g] of ranked.slice(0, want)) p.renewed = g.camp === 2 ? 0.8 : 0.6;
  //
  for (const p of cand)
    if (
      !p.renewed &&
      MINOR.has(p.role) &&
      !p.inner &&
      !p.wxEnv?.truss &&
      !p.wxEnv?.tower &&
      p.wxAt[1] > 0.5 &&
      hash1(Math.floor(p.seed * 3e6) + 77) < (D.wxOdd ?? 0.05)
    )
      p.renewed = 0.45 + 0.25 * hash1(Math.floor(p.seed * 5e6) + 9);
  //
  for (const p of frame) if (p.onto && !p.renewed) p.renewed = 0.3;
  //
  const iron = (host, c, A, N, l, t, w, o = {}) =>
    W.part(SHAPE.TIE, MAT.IRON, mad(c, A, -l / 2), A, N, l, t / 2, w / 2, {
      cl: CL.MID,
      keep: K.KEEP2,
      small: 1,
      s: host.s,
      vis1: 1,
      seed: R(),
      host,
      cast: 1,
      shadow: false,
      still: 1,
      quiet: 1,
      flex: host.flex,
      ...o,
    });
  const wood = (host, role, a, b, w, d, hint, o = {}) => {
    const m = K.M(role, a, b, w, d, hint, {
      s: host.s,
      env: host.wxEnv,
      camp: host.camp,
      lot: host.lot,
      skip: 1,
      flex: host.flex,
      seed: R(),
      renewed: host.renewed || 0.7,
      ...o,
    });
    if (m) {
      m.wxAt = loc(m.c, m.s);
      m.wxEnv = host.wxEnv;
    }
    return m;
  };
  const outFace = (p, dir) => {
    const a = dot(p.ay, dir),
      b = dot(p.az, dir);
    return Math.abs(a) >= Math.abs(b)
      ? { n: mul(p.ay, Math.sign(a) || 1), h: p.hy, w: p.hz }
      : { n: mul(p.az, Math.sign(b) || 1), h: p.hz, w: p.hy };
  };
  const at = (p, x) => mad(p.o, p.ax, x);
  const band = (p, x, w = 0.14) => iron(p, at(p, x), p.ax, p.ay, w, p.hy * 2 + 0.06, p.hz * 2 + 0.06);
  const plate = (p, x, f, l, w) => iron(p, mad(at(p, x), f.n, f.h + 0.02), p.ax, f.n, l, 0.05, w);
  const scab = (p, x, f, l, w, t = 0.09) => {
    const c = mad(at(p, x), f.n, f.h + t / 2 - 0.005);
    return wood(p, 'block', mad(c, p.ax, -l / 2), mad(c, p.ax, l / 2), t, w, f.n, {
      flat: 1,
      onto: 1,
      cl: CL.MID,
      keep: K.KEEP2,
      shape: SHAPE.TIE,
      renewed: Math.max(0.5, p.renewed || 0),
    });
  };
  let added = 0,
    sisters = 0;
  for (const p of frame) {
    if (!K.close(p.s) || p.wxAt[2] < -34 || p.onto) continue;
    const [s, l, up] = p.wxAt,
      Rt = K.R_(s),
      H = K.H_(s),
      tower = p.wxEnv?.tower,
      truss = p.wxEnv?.truss;
    const r = hash1(Math.floor(p.seed * 7e6) + 5);
    const near = groups.find((g) => Math.abs(g.s - s) < 9 && Math.abs(g.k - (K.CAP_BOT - up) / K.PITCH) < 2.2);
    if (p.role === 'batter' && !p.inner && !tower && l > 0 && p.L > 2.5 && near) {
      if (r < 0.2 && sisters < 6 && (K.CAP_BOT - up) / K.PITCH < 5) {
        //
        const inward = mul(Rt, -1),
          f = outFace(p, inward),
          off = f.h + 0.13;
        const a = mad(p.o, inward, off),
          b = mad(at(p, p.L), inward, off);
        wood(p, 'post', a, b, 0.28, 0.25, H, { cut0: UP, cut1: UP, shape: SHAPE.TIE, renewed: 0.7 });
        for (const u of [0.25, 0.75])
          iron(p, mad(at(p, p.L * u), inward, 0.13), p.ax, H, 0.14, p.hy * 2 + 0.06, f.h * 2 + 0.32);
        sisters++;
        added++;
      } else if (r < 0.5) {
        //
        plate(p, p.L * 0.5, outFace(p, H), 1.6, 0.18);
        band(p, p.L * 0.5 - 0.95);
        band(p, p.L * 0.5 + 0.95);
        added++;
      }
    } else if (
      MINOR.has(p.role) &&
      p.flat &&
      l > 0 &&
      near &&
      p.L > 2.5 &&
      (p.role === 'brace' || p.role === 'girt') &&
      r < 0.24
    ) {
      const f = outFace(p, Rt);
      if (r < 0.1) plate(p, p.L * R.r(0.25, 0.75), f, 1.2, f.w * 1.2);
      else scab(p, p.L * R.r(0.25, 0.75), f, 1.5, f.w * 1.75);
      added++;
    }
    //
    if (tower && p.role === 'batter' && l > 0 && p.L > 2.5 && r < 0.15) band(p, p.L * 0.5, 0.16);
  }
  //
  const girts = frame.filter(
    (p) => p.role === 'girt' && p.flat && !p.wxEnv?.tower && K.close(p.s) && p.wxAt[1] > 0 && p.wxAt[2] > -34,
  );
  const ends = new Map(),
    key = (s, y) => Math.round(s) + ':' + Math.round(y * 4);
  for (const g of girts) ends.set(key(g.wxAt[0] - g.L / 2, g.wxAt[2]), g);
  for (const g of girts) {
    const nx = ends.get(key(g.wxAt[0] + g.L / 2, g.wxAt[2]));
    if (!nx || nx === g) continue;
    if (Math.hypot(...sub(nx.o, at(g, g.L))) > 0.1) continue;
    const f = outFace(g, K.R_(g.s));
    if (R() < 0.5) {
      plate(g, g.L, f, 1.1, f.w * 1.1);
      added++;
    }
  }
  K.wxStats = {
    cand: cand.length,
    renewed: Math.min(want, ranked.length),
    repairs: added,
    groups: groups.map((g) => Math.round(g.s)),
  };
  W.flex = null;
}

/*                                                          */
export function weatherSpan(W, E, wx) {
  const K = E.K,
    D = K.D,
    loc = locator(K);
  const bents = [...(K.near || []), ...(K.far || [])].sort((a, b) => a.s - b.s);
  const footAt = (s) => {
    let lo = 0,
      hi = bents.length - 1;
    if (hi < 0) return -40;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (bents[m].s < s) lo = m;
      else hi = m;
    }
    const a = bents[lo],
      b = bents[hi];
    return lerp(a.foot ?? a.base, b.foot ?? b.base, clamp((s - a.s) / Math.max(0.1, b.s - a.s)));
  };
  const TL = D.towerLen ?? 5.6;
  //
  const cuts = [K.X0 - 10];
  {
    const R = rng(77);
    while (cuts[cuts.length - 1] < K.X1 + 20) cuts.push(cuts[cuts.length - 1] + R.r(16, 34));
  }
  const gangAt = (s) => {
    let i = 0;
    while (i < cuts.length - 2 && cuts[i + 1] < s) i++;
    return i;
  };
  //
  const gangT = cuts.map((_, i) => (i % 2 ? 1 : -1) * (0.5 + 0.5 * hash1(i * 7 + 1)));
  const gangS = cuts.map((_, i) => (i % 3 === 1 ? -1 : 1) * (0.4 + 0.6 * hash1(i * 7 + 2)));
  //
  const raw = (s, d) => noise2(s / 17 + 3.1, d / 13 + 1.7, 1) * 0.7 + noise2(s / 7, d / 7, 2) * 0.3;
  const dist = [];
  for (let s = K.X0; s < K.X1; s += 3) for (let d = 0; d < 40; d += 3) dist.push(raw(s, d));
  dist.sort((a, b) => a - b);
  const patchAt = (s, d) => {
    const v = raw(s, d);
    let lo = 0,
      hi = dist.length - 1;
    while (hi > lo) {
      const m = (lo + hi) >> 1;
      if (dist[m] < v) lo = m + 1;
      else hi = m;
    }
    return (lo / dist.length) * 2 - 1;
  };
  //
  const groupOf = new Map();
  let gi = 0,
    prev = 0;
  for (const b of [...(K.bays || [])].sort((a, c) => a.A.s - c.A.s)) {
    if (!prev || !b.pat) gi++;
    prev = b.pat;
    for (let s = Math.floor(b.A.s); s <= b.B.s; s++) groupOf.set(s, gi);
  }
  for (const p of wx.mem || []) {
    if (!p.shade || p.role === 'decktie' || p.role === 'floor') continue;
    const [s, l, up] = p.wxAt || loc(p.c, p.s),
      env = p.wxEnv;
    const zone =
      p.zone || (s > K.T0 && s < K.T1 ? 'truss' : s > K.T0 - TL - 0.5 && s < K.T1 + TL + 0.5 ? 'tower' : 'bent');
    p.zone = zone;
    const hwAt = (y) =>
      env?.hw && env !== K.envBent
        ? env.hw(y)
        : zone === 'truss'
          ? (K.span?.TG ?? 2.2)
          : K.ubAt
            ? K.ubAt(s, y)
            : K.ub(y);
    const hw = hwAt(up),
      grow = zone === 'truss' ? 0 : clamp((hwAt(up - 1) - hwAt(up + 1)) / 2, 0, 0.4);
    const depth = Math.max(0, -up),
      above = zone === 'truss' ? 20 : Math.max(0, up - footAt(s));
    const shade = K.shadeAt ? K.shadeAt(s, up) : 0;
    const Q = rng(Math.floor(p.seed * 1e7) + 3),
      u = Q(),
      z = (u + Q() + Q() - 1.5) * 2,
      r1 = Q(),
      r2 = Q();
    //
    const g = gangAt(s + (noise1(depth * 0.2) - 0.5) * 6),
      gt = gangT[g],
      gs = gangS[g];
    const grp = groupOf.get(Math.floor(s)) ?? 0,
      storey = Math.floor(Math.max(0, K.CAP_BOT - up) / (K.PITCH * 1.5));
    const lt = (hash1(grp * 31 + storey * 7 + 900) - 0.5) * 2,
      ls = (hash1(grp * 17 + storey * 5 + 300) - 0.5) * 2;
    //
    const patch = patchAt(s, depth);
    const runoff = sstep(0.6, 0.85, noise1(s / 7 + 40)) * (1 - sstep(4, 22, depth));
    const minor = MINOR.has(p.role) || !!p.flat,
      run = RUNS.has(p.role);
    const sp = run ? D.wxSpread * 0.5 : minor ? D.wxSpread : D.wxSpread * 0.75;
    let tone =
      D.wxTone *
      Math.exp(sp * z + (minor ? 0.15 * sstep(0.9, 1, u) : 0) + D.wxGang * gt + 0.08 * lt + D.wxPatch * patch);
    let silver = D.wxSilver + 0.09 * gs + 0.08 * ls + 0.16 * patch + 0.09 * z + (r2 - 0.5) * 0.42;
    //
    if (minor) {
      tone *= 1.06;
      silver += 0.03;
    } else if (p.role === 'sill' || p.role === 'cap') {
      tone *= 0.84;
      silver -= 0.14;
    } else if (MAJOR.has(p.role)) {
      tone *= 0.88;
      silver -= 0.12;
    }
    if (run) {
      tone *= 0.88;
      silver -= 0.08;
    }
    if (p.role === 'counter' || p.role === 'lateral' || p.role === 'swayframe') {
      tone *= 0.8;
      silver -= 0.15;
    }
    if (p.onto) silver -= 0.25;
    tone *= 1 - 0.25 * runoff;
    silver -= 0.2 * runoff;
    //
    const damp = clamp(1 - above / 9) * 0.8 + 0.5 * sstep(12, 40, depth) + 0.3 * shade;
    tone *= 1 - 0.35 * clamp(damp);
    silver -= 0.25 * clamp(damp) + 0.12 * shade;
    if (zone === 'truss') tone = lerp(tone, D.wxTone, 0.5) * (D.wxTruss ?? 1.25);
    const young = p.renewed || 0;
    if (young) {
      tone = lerp(tone, D.wxTone * (minor ? 1.3 : 1.12) * (0.9 + 0.2 * r1), young);
      silver = lerp(silver, 0.25, young);
    }
    const given = (p.gain || 1) * lerp(1, (p.tone || 1) * (env?.tone || 1), 0.7);
    //
    tone *= given > 1.15 && zone !== 'bent' ? 1.15 + (given - 1.15) * 0.5 : given;
    if (zone === 'tower' && minor) {
      tone *= 0.95;
      silver -= 0.04;
    }
    const cap = D.wxCap * (zone === 'truss' ? 1.15 : 1);
    if (tone > cap) tone = cap + (tone - cap) * 0.3;
    tone *= lerp(1, D.wxShade, shade);
    silver += 0.6 * ((p.silver || 0) + (env?.silver || 0));
    if (p.low) p.wear = Math.max(p.wear || 0, 0.75 + 0.25 * r1);
    p.shade = clamp(tone, 0.3, 2.4 + shade);
    p.patina = clamp(silver, 0.02, 1);
    p.young = young;
    p.renew = 0;
    p.fresh = 0;
    p.cheap = 1;
    if (p.role !== 'bolster') p.creo = (p.creo || 0) * 0.6;
    p.wx = { hw, grow, above, damp: clamp(damp), shade, zone, s, l, up };
  }
  if (K.wxHook) K.wxHook(W, E, wx);
  for (const p of W.parts)
    if (p.of?.shade) {
      p.shade = p.of.shade;
      p.patina = p.of.patina;
      p.young = p.of.young;
      p.wx = p.of.wx;
      p.cheap = 1;
    }
  skinGreat(W, K);
  for (const p of W.parts) if (p.wxEnv !== undefined) p.wxEnv = null;
  if (K.wxStats) wx.stats.span = K.wxStats;
  return wx;
}
