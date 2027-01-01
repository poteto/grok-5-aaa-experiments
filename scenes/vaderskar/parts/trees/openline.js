import { rng, clamp, vnoise } from './gen/util.js';

export const OPEN_CFG = {
  bundles: 0.06,
  bundleKeep: 1,
  crisp: 1,
  close: 0.06,
  closeKeep: 0.35,
  closeTufts: 1,
  closeRear: 0.6,
  closeGain: 0.84,
  closeSheen: 0.4,
  closeAgg: 0.15,
  closeUnder: 0.4,
  closeRearGain: 0.9,
  closeWarm: 0.98,
  bake: { coh: 0.7, clump: 0.75, form: 0.45, sharp: 0.7 },
  cOn: 1,
  cGain: 0.93,
  cCov: 1.05,
  cSoft: 0.2,
  cVar: 1.3,
  cHue: 1.3,
  cCalm: 1,
};

const SWAP = {
  'birch/open': 'set-birch-a',
  'birch/clump': 'set-birch-b',
  'birch/tl-birch-oval': 'set-birch-d',
  'birch/tl-birch-spire': 'set-birch-c',
  'aspen/tl-aspen-tall': 'set-aspen-a',
  'alder/tl-alder-cone': 'set-alder-a',
  'rowan/tl-rowan-round': 'set-rowan-a',
  'pine/mid-b': 'set-pine-a',
  'pine/spire-b': 'set-pine-b',
  'pine/tl-pine-old': 'set-pine-b',
};

const LEAFY = [
  ['birch', 'set-birch-b'],
  ['aspen', 'set-aspen-b'],
  ['birch', 'set-birch-a'],
  ['alder', 'set-alder-b'],
  ['rowan', 'set-rowan-b'],
];

const HARBOUR = { 'alder/tl-alder-dome-2': ['alder/broad', 1.05], 'birch/tl-birch-oval': ['birch/open', 1.25] };

const REAR = {
  'alder/tl-alder-mass': ['alder/broad', 1.05],
  'alder/tl-alder-mass-2': ['alder/open', 1.0],
  'birch/tl-birch-group': ['birch/clump', 1.45],
  'aspen/tl-aspen-group-2': ['birch/open', 1.3],
  'aspen/tl-aspen-group': ['birch/clump', 1.3],
  'pine/sapling': ['alder/young', 1.0],
};

const SLIMMER = [
  'pine/spire',
  'pine/spire-b',
  'pine/tl-pine-spire',
  'pine/mid-b',
  'pine/stand',
  'birch/tl-birch-spire',
  'birch/tl-birch-spire-b',
  'pine/tl-pine-old',
];

export function swap(t, m, h = t.h, w = t.w || 1) {
  const a = ((t.turn & 3) * Math.PI) / 2 + (t.jit || 0),
    c = Math.cos(a),
    sn = Math.sin(a),
    cx = t.cx ?? t.x,
    cz = t.cz ?? t.z;
  t.m = m.index;
  t.s = h / m.H;
  t.w = w;
  t.h = h;
  t.r = m.cr * t.s * w;
  t.sp = m.species;
  const mx = m.cx * t.s * w,
    mz = m.cz * t.s * w;
  t.x = cx - (c * mx - sn * mz);
  t.z = cz - (sn * mx + c * mz);
  t.cx = cx;
  t.cz = cz;
  return t;
}

export function openLine({ out, kept, n1, n2, nLead, models, S, opt }) {
  const by = new Map(models.map((m) => [m.species + '/' + m.v.id, m]));
  const key = (t) => {
    const m = models[t.m];
    return m.species + '/' + m.v.id;
  };
  const R = rng(977),
    C = S.shots.chapel;
  const pine = out.find((t) => t.tag === 'shorePine'),
    pm = by.get('pine/set-shore-pine');
  if (pine && pm) Object.assign(pine, { m: pm.index, expo: 1.1 });
  for (const [k, id, hk, wk] of [
    ['rowan/open', 'rowan/set-rowan-loose', 0.88, 1.15],
    ['birch/twin', 'birch/set-birch-loose', 0.9, 1.3],
  ]) {
    const t = out.slice(0, n1).find((t) => key(t) === k),
      m = by.get(id);
    if (t && m) swap(t, m, t.h * hk, t.w * wk);
  }
  const res = out.slice(0, n1),
    held = [];
  const pale = (t, sp) => {
    const k = opt.pale ?? 0.04;
    t.tint = Math.min(1.3, (t.tint ?? 0.5) + (sp === 'pine' ? k * 0.4 : k));
    t.hue = Math.min(1, (t.hue ?? 0.5) + (opt.warm ?? 0.05));
  };
  const take = (t, lead) => {
    const k = key(t),
      sp = models[t.m].species;
    let m = SWAP[k] && by.get(sp + '/' + SWAP[k]);
    if (!lead && sp === 'pine' && R() < (opt.leafy ?? 0.45)) {
      const [s2, id] = R.pick(LEAFY);
      m = by.get(s2 + '/' + id);
      if (m) t.tint = s2 === 'alder' ? 0.5 : R.r(0.6, 1);
    }
    if (m) swap(t, m, t.h, (t.w || 1) * (m.species === 'pine' ? 1 : 0.95));
    pale(t, models[t.m].species);
    t.baked = 1;
    held.push(t);
    res.push(t);
  };
  const line = out.slice(n1, n2);
  line.slice(0, nLead).forEach((t) => take(t, true));
  const gap = opt.gap ?? 0.5;
  const proj = (t) => {
    const p = C.project([t.cx ?? t.x, t.y + t.h * 0.7, t.cz ?? t.z]);
    return { u: p[0], v: p[1], d: p[2], w: t.r / ((p[2] * 2 * C.t * 16) / 9) };
  };
  const crowdOf = (P, p) => {
    let c = 0;
    for (const q of P) if (Math.abs(q.u - p.u) < (q.w + p.w) * gap && Math.abs(q.v - p.v) < 0.06) c++;
    return c;
  };
  const P = held.map(proj);
  const body = line
    .slice(nLead)
    .map((t) => [t, proj(t)])
    .sort((a, b) => a[1].d - b[1].d);
  for (const [t, p] of body) {
    const crowd = crowdOf(P, p);
    if (crowd >= 4 || (crowd >= 2 && R() < (opt.thin ?? 0.4))) continue;
    P.push(p);
    take(t, false);
  }
  for (let i = n2; i < out.length; i++) res.push(out[i]);
  const Hb = opt.fly === 0 ? null : S.shots.harbour,
    Q = rng(4243),
    slim = SLIMMER.map((k) => by.get(k)).filter(Boolean);
  const rear = [];
  for (const t of kept) {
    const p = proj(t);
    if (p.d > 100 && p.d < 320 && p.u > -0.2 && p.u < 1.2 && !t.hero) {
      if (crowdOf(P, p) >= 4 && t.h > 4 && R() < 0.5) continue;
      P.push(p);
      pale(t, models[t.m].species);
    } else if (Hb && !t.hero) {
      const at = [t.cx ?? t.x, t.y + t.h * 0.6, t.cz ?? t.z],
        q = Hb.project(at),
        hb = (opt.harbour || HARBOUR)[key(t)];
      if (hb && q[2] > 40 && q[2] < 100 && q[0] > -0.1 && q[0] < 0.3) {
        const m = by.get(hb[0]);
        if (m) {
          swap(t, m, t.h, (t.w || 1) * hb[1]);
          t.close = 'harbour';
        }
      } else {
        if (!t.tag && !S.sees(at, t.r + 2, 3000)) vary(t, models[t.m], slim, Q, opt);
        const top = Hb.project([at[0], t.y + t.h * 0.8, at[2]]);
        if (t.h > 4 && top[2] > 60 && top[2] < 115 && top[0] > 0 && top[0] < 0.36 && top[1] < 0.41 && REAR[key(t)])
          rear.push([top[2], t]);
      }
    }
    res.push(t);
  }
  rear.sort((a, b) => a[0] - b[0]);
  for (const [, t] of rear.slice(0, opt.rear ?? 5)) {
    const to = REAR[key(t)],
      m = by.get(to[0]);
    if (m) {
      swap(t, m, t.h, (t.w || 1) * to[1]);
      t.close = 'harbour';
      t.rear = 1;
    }
  }
  return res;
}

function vary(t, m, slim, Q, opt) {
  const a = Q(),
    b = Q(),
    c = Q(),
    d = Q();
  if (m.dead || t.h < 3) return;
  const k = opt.vary ?? 1,
    grp = vnoise(t.x / 30 + 50, t.z / 30 + 50, 11) - 0.5;
  const round = /dome|mass|round|bush|oval|group/.test(m.v.id) || m.v.id === 'tl-willow-low';
  if (round && t.h > 5 && slim.length && a < (opt.slim ?? 0.22) * (1 + grp * 2)) {
    const s = slim[Math.floor(b * slim.length)];
    swap(t, s, t.h * (1.05 + 0.25 * c), 1 + 0.2 * d);
    return;
  }
  const hk = 1 + k * ((b - 0.5) * 0.3 + grp * 0.2),
    wk = 1 + k * (c - 0.55) * 0.3;
  swap(t, m, Math.max(2.5, t.h * hk), clamp((t.w || 1) * wk, 0.7, 1.4));
}
