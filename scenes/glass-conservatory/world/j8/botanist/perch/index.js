import { Out, VS, rng, clamp, ss, nrm, dot } from './core.js';
import { readPlant } from './read.js';
import { plan, emit, pinCost } from './fern.js';
import { release } from './pinnule.js';
import { planLeaf, emitLeaf, leafCost } from './leaf.js';
import { measureSeen, packSeen, unpackSeen } from './seen.js';
import { SEEN } from './seen-data.js';
import { skyField } from './light.js';

const PLANTS = [
  {
    id: 'ev-perch',
    close: 70000,
    film: 36000,
    leaves: [14000, 6000],
    min: 4000,
    form: 0.9,
    trim: [1.7, 1.5, 1.6],
    leafTrim: [1.35, 1.32, 1.3],
    lift: 0.1,
    o: { tr: 1.25, thin: 0, uneven: 1.5, slim: 0.1, bow: 14, twist: 0.6, bias: 0.25, fold: 0.45 },
  },
  {
    id: 'fern-57',
    close: 90000,
    film: 34000,
    min: 8000,
    most: 3,
    form: 1,
    trim: [1.12, 1.06, 0.98],
    o: {
      minPitch: 0.008,
      pitch: 1.15,
      asp: 0.92,
      thin: 0.2,
      regain: 0.9,
      slim: 0.1,
      bow: 14,
      twist: 0.6,
      bias: 0.4,
      fold: 0.5,
      loose: 1.2,
    },
  },
  {
    id: 'fern-60',
    film: 28000,
    min: 4000,
    form: 1.05,
    trim: [1.7, 1.45, 1.5],
    lift: 0.1,
    o: {
      tr: 1.15,
      thin: 0.15,
      regain: 0.9,
      slim: 0.1,
      bow: 14,
      twist: 0.6,
      bias: 0.3,
      fold: 0.45,
      rise: 9,
      minPitch: 0.0075,
      pitch: 1.1,
      asp: 0.92,
      loose: 1.3,
      sickle: 0.09,
    },
  },
  {
    id: 'fern-772',
    close: 52000,
    film: 20000,
    min: 3000,
    form: 0.8,
    trim: [1.06, 1.02, 0.97],
    o: {
      minPitch: 0.0085,
      pitch: 1.15,
      thin: 0,
      slim: 0.08,
      bow: 13,
      twist: 0.55,
      bias: 0.1,
      fold: 0.45,
      reach: 1.0,
      fill: 0.9,
      loose: 1.3,
    },
  },
];

const ONE = [1, 1, 1];
const topOf = (g, t0, t1) => {
  let m = -1e9;
  for (let t = t0; t < t1; t++) {
    const y = g.position[g.index[t] * 3 + 1];
    if (y > m) m = y;
  }
  return m;
};

function sums(M, t0, t1) {
  const d = M.d,
    I = M.I,
    s = [0, 0, 0, 0, 0],
    st = t1 - t0 > 9000 ? 15 : 3;
  for (let t = t0; t < t1; t += st) {
    const a = I[t] * VS,
      b = I[t + 1] * VS,
      c = I[t + 2] * VS;
    const ux = d[b] - d[a],
      uy = d[b + 1] - d[a + 1],
      uz = d[b + 2] - d[a + 2],
      vx = d[c] - d[a],
      vy = d[c + 1] - d[a + 1],
      vz = d[c + 2] - d[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      w = Math.sqrt(x * x + y * y + z * z) / 6;
    s[0] += (d[a + 8] + d[b + 8] + d[c + 8]) * w;
    s[1] += (d[a + 9] + d[b + 9] + d[c + 9]) * w;
    s[2] += (d[a + 10] + d[b + 10] + d[c + 10]) * w;
    s[3] += Math.exp((d[a + 11] + d[b + 11] + d[c + 11]) / 3) * w * 3;
    s[4] += w * 3;
  }
  return s;
}

function cap(M, v0, top) {
  const d = M.d;
  let m = -1e9,
    lo = 1e9;
  for (let i = v0; i < M.n; i++) {
    const y = d[i * VS + 1];
    if (y > m) m = y;
    if (y < lo) lo = y;
  }
  if (m <= top) return;
  const k0 = top - Math.min(0.04, (top - lo) * 0.4),
    s = (top - k0) / (m - k0);
  for (let i = v0; i < M.n; i++) {
    const o = i * VS + 1;
    if (d[o] > k0) d[o] = k0 + (d[o] - k0) * s;
  }
}

function spend(units, budget, worth) {
  let used = 0;
  const C = [];
  for (const u of units) {
    used += u.cost(u.gr);
    for (let g = u.gr - 1; g >= u.best; g--) {
      const c = Math.max(1, u.cost(g) - u.cost(g + 1));
      C.push({ u, g, c, v: (u.val * worth[g]) / c });
    }
  }
  C.sort((a, b) => b.v - a.v);
  for (const q of C)
    if (q.u.gr === q.g + 1 && used + q.c <= budget) {
      q.u.gr = q.g;
      used += q.c;
    }
  return used;
}

function seen(K, set, n) {
  const cams = [6.3, 7.2, 8, 8.8, 9.7].map((t) => ({ c: K.cam(t), w: 0.2 }));
  if (K.views?.['v-butterfly'])
    for (const s of [1.75, 2.2, 2.6, 3]) cams.push({ c: K.close('v-butterfly', s), w: 0.25, isNear: true });
  return measureSeen(set, n, cams, 256);
}

export default {
  async build(K) {
    try {
      grow(K);
    } finally {
      release();
    }
  },
};
function grow(K) {
  const t0 = performance.now(),
    occ = K.k('occ', 1),
    scale = K.k('budget', 1),
    only = K.k('n', PLANTS.length);
  const cav = 0.12 * occ,
    veins = K.k('veins', 1),
    relief = K.k('relief', 1),
    spread = K.k('spread', 1),
    formK = K.k('form', 1),
    toneK = K.k('tone', 1);
  const set = [];
  let n = 0;
  for (const cfg of PLANTS.slice(0, only)) {
    const p = K.get(cfg.id);
    if (!p?.geo) continue;
    const g = p.geo,
      R = readPlant(g),
      owner = new Int32Array(g.index.length / 3).fill(-1);
    for (const F of R.fronds)
      for (const G of F.groups) {
        G.id = n++;
        owner.fill(G.id, G.t0 / 3, G.t1 / 3);
      }
    for (const l of R.leaves) {
      l.id = n++;
      owner.fill(l.id, l.t0 / 3, l.t1 / 3);
    }
    set.push({ cfg, p, g, R, owner, step: g.index.length > 90000 ? 2 : 1 });
  }
  if (!set.length) return;
  const key = set.map((s) => s.cfg.id + ':' + s.g.index.length).join() + ':' + n;
  const S = SEEN.key === key && !K.k('live', 0) ? unpackSeen(SEEN.a) : seen(K, set, n);
  if (K.keepSeen) {
    K.keepSeen({ key, a: packSeen(S) });
    return;
  }
  const report = {};
  set.forEach(({ cfg, p, g, R }, pi) => {
    const r = rng(101 + pi * 17),
      ev = !!p.ev,
      form = cfg.form * formK;
    const F = R.fronds.map((f) => {
      let px = 0,
        near = 0,
        mm = Infinity;
      const d = [0, 0, 0];
      for (const G of f.groups) {
        px += S.px[G.id];
        near += S.near[G.id];
        if (S.mm[G.id] < mm) mm = S.mm[G.id];
        for (let k = 0; k < 3; k++) d[k] += S.dir[G.id * 3 + k];
      }
      return { f, px, near, mm, face: px + near > 0 ? Math.abs(dot(nrm(d), f.n)) : 1 };
    });
    const live = F.filter((q) => q.px >= cfg.min)
      .sort((a, b) => b.px - a.px)
      .slice(0, cfg.most ?? 9);
    const tv = live.map(() => [r.s(1), r.s(1)]),
      m0 = [0, 0];
    let wa = 0;
    live.forEach((q, i) => {
      m0[0] += tv[i][0] * q.px;
      m0[1] += tv[i][1] * q.px;
      wa += q.px;
    });
    const plans = live.map((q, i) => {
      const a = (tv[i][0] - m0[0] / wa) * 0.1 * spread,
        h = (tv[i][1] - m0[1] / wa) * 0.04 * spread;
      const calmK = Math.round((0.55 + 0.45 * ss(0.2, 0.7, q.face)) * 5) / 5;
      let mm = K.footprint(q.f.c[0], q.f.c[1], q.f.c[2], { close: false, margin: 0.15 });
      if (!(mm < 9)) mm = q.mm < 9 ? q.mm : 0.8;
      const lit = K.lit ? K.lit(q.f.c[0], q.f.c[1], q.f.c[2]) : 1;
      const P = plan(q.f, {
        droop: r.r(0.8, 1.2),
        ...cfg.o,
        mid: form,
        px: clamp(mm, 0.6, 1.2) / 1000,
        shade: 0.5 + 0.5 * clamp(lit),
        seed: 7 + pi * 31 + i,
        kind: 'athyrium',
        tone: [(1 + a) * (1 + h), 1 + a, (1 + a) * (1 - h)],
        cav,
        relief: +(relief * (0.6 + 0.4 * calmK)).toFixed(2),
        calmK,
        hang: 0.5 + 0.5 * calmK,
        veins: ev ? K.k('evveins', 0) : veins,
        curl: 0,
        wear: i % 3 === 1 ? 0.3 : 0,
        tr: (cfg.o.tr ?? 1) * (1 + a * 0.8),
        area: (cfg.o.area ?? 1) * K.k('area', 1),
      });
      return { ...q, P, mm, top: topOf(g, q.f.t0, q.f.t1), gr: [] };
    });
    const LV = [
      { name: 'film', err: 0.0008, budget: cfg.film * scale },
      { name: 'far', err: 0.002 },
    ];
    if (cfg.close) LV.unshift({ name: 'close', err: 0, budget: cfg.close * scale });
    const fi = cfg.close ? 1 : 0,
      fixed = plans.length * 250;
    {
      const units = [];
      for (const q of plans)
        q.P.pins.forEach((Q, k) => {
          const id = Q.p.G.id;
          const val = (S.px[id] + q.px * 0.02 + 30) * (0.8 / clamp(q.mm, 0.6, 1.5));
          units.push({ q, k, gr: S.px[id] < 60 ? 4 : 3, best: Q.solid ? 2 : 1, val, cost: (gr) => pinCost(Q, gr) });
        });
      LV[fi].spent = spend(units, LV[fi].budget - fixed, [0.3, 1, 3, 6]) + fixed;
      for (const q of plans) q.gr[fi] = [];
      for (const u of units) u.q.gr[fi][u.k] = u.gr;
      for (const q of plans) q.gr[fi + 1] = q.gr[fi].map((gr) => Math.min(4, Math.max(3, gr + 1)));
      LV[fi + 1].spent = LV[fi].spent * 0.4;
      if (fi) {
        for (const u of units) {
          const Q = u.q.P.pins[u.k],
            id = Q.p.G.id,
            v = S.near[id] + u.q.near * 0.02;
          u.val = v + 1;
          u.best = v < 150 ? u.gr : Q.solid ? 2 : 0;
        }
        LV[0].spent = spend(units, LV[0].budget - fixed, [0.6, 1.5, 3, 6]) + fixed;
        for (const q of plans) q.gr[0] = [];
        for (const u of units) u.q.gr[0][u.k] = u.gr;
      }
    }
    const leaves = [];
    if (R.leaves.length && cfg.leaves && fi) {
      const wt = (l) => S.px[l.id] + S.near[l.id],
        L = R.leaves
          .filter((l) => wt(l) > 250)
          .sort((a, b) => wt(b) - wt(a))
          .slice(0, 80);
      for (const l of L) {
        const a = r.s(0.05) * spread,
          P = planLeaf(g, l, {
            seed: 900 + l.i,
            cav,
            vee: 1 + 0.35 * form,
            twist: 1 + 0.5 * form,
            sag: 1 + 0.4 * form,
            quilt: K.k('quilt', 1),
            tone: [1 + a, 1 + a, 1 + a],
          });
        if (P) leaves.push({ l, P, top: P.top, gr: 3, best: 1, val: S.px[l.id] + 1, cost: leafCost, G: [] });
      }
      LV[1].spent += spend(leaves, cfg.leaves[1] * scale, [0.5, 1, 2.5, 4]);
      for (const q of leaves) {
        q.G[1] = q.gr;
        q.G[2] = 4;
        q.val = S.near[q.l.id] + S.px[q.l.id] * 0.1 + 1;
        q.best = S.near[q.l.id] > 100 ? 0 : q.gr;
      }
      LV[0].spent += spend(leaves, cfg.leaves[0] * scale, [0.8, 1.5, 2.5, 4]);
      for (const q of leaves) q.G[0] = q.gr;
    }
    if (!plans.length && !leaves.length) return;
    const done = new Set();
    for (const q of plans) for (const c of q.f.cs) done.add(c.i);
    for (const q of leaves) done.add(q.l.i);
    const back = [],
      whole = K.k('whole', 1);
    if (!ev)
      for (const q of F)
        if (!live.includes(q) && q.f.tris > 1500) {
          q.f.rough = q.px <= 1500;
          const P = plan(q.f, {
            strips: q.f.rough,
            seed: 300 + back.length,
            kind: 'athyrium',
            cav,
            veins,
            minPitch: 0.012,
            pitch: 1.5,
            scales: 0,
            event: -1,
            lobes: q.px > 1500 ? 8 : q.px > 300 ? 6 : 2,
          });
          back.push({ f: q.f, P, px: q.px, top: topOf(g, q.f.t0, q.f.t1) });
          for (const c of q.f.cs) done.add(c.i);
        }
    const amt = 0.18 * occ * K.k('sky', 1),
      sky = amt > 0 ? skyField(g) : null;
    let kept = 0;
    for (const c of R.C) if (!done.has(c.i)) kept += c.hi - c.lo + 1;
    const levels = LV.map((lv, li) => {
      const M = new Out(Math.ceil(kept + lv.spent * 1.15 + back.length * 1200) + 4096),
        map = new Int32Array(g.position.length / 3).fill(-1);
      for (const c of R.C) if (!done.has(c.i)) M.copy(g, c.t0, c.t1, map);
      const finish = (q, v0, i0, want, wantG, comp, trim = ONE) => {
        cap(M, v0, q.top);
        const d = M.d;
        if (sky) {
          let a = 0;
          for (let o = v0 * VS, e = M.n * VS, i = 0; o < e; o += VS, i++) {
            if (!(i & 3)) a = amt * sky(d[o], d[o + 1], d[o + 2]);
            d[o + 11] += a;
          }
        }
        const s = sums(M, i0, M.ni);
        if (s[4] <= 0) return;
        const c = [s[0] / s[4], s[1] / s[4], s[2] / s[4]];
        if (!q.mean)
          q.mean = [0, 1, 2]
            .map((i) => c[i] * clamp((want[i] * comp[i]) / c[i], 0.7, 1.4) * toneK * trim[i])
            .concat(wantG);
        const dg = q.mean[3] - Math.log(s[3] / s[4]),
          k0 = q.mean[0] / c[0],
          k1 = q.mean[1] / c[1],
          k2 = q.mean[2] / c[2];
        for (let o = v0 * VS, e = M.n * VS; o < e; o += VS) {
          d[o + 8] *= k0;
          d[o + 9] *= k1;
          d[o + 10] *= k2;
          d[o + 11] += dg;
        }
      };
      const far = lv.name === 'far';
      for (const q of back) {
        if (!far && q.f.rough && whole) {
          for (const c of q.f.cs) M.copy(g, c.t0, c.t1, map);
          continue;
        }
        const v0 = M.n,
          i0 = M.ni;
        emit(M, q.P, { grade: !far && !q.f.rough ? 4 : 5, keep: 0.4 });
        finish(q, v0, i0, q.f.col, q.f.gain, [1, 1, 1]);
      }
      for (const q of plans) {
        const v0 = M.n,
          i0 = M.ni,
          G = q.gr[li],
          base = Math.min(...G);
        q.P.pins.forEach((Q, k) => {
          Q.grade = G[k] - base;
        });
        emit(M, q.P, { grade: base, merge: far ? 2 : 1, keep: far ? 0.45 : li === fi ? 0.35 : 0.3 });
        finish(q, v0, i0, q.f.col, q.f.gain + (cfg.lift || 0), q.P.o.tone, cfg.trim);
      }
      for (const q of leaves) {
        const v0 = M.n,
          i0 = M.ni;
        emitLeaf(M, q.P, q.G[li]);
        finish(q, v0, i0, q.l.col, q.l.gain, q.P.tone, cfg.leafTrim);
      }
      return { err: lv.err, geo: M.build(g) };
    });
    K.replace(p, { levels, film: fi });
    report[cfg.id] = { fronds: plans.length + '/' + F.length, leaves: leaves.length + '/' + R.leaves.length };
  });
  K.stat({ perch: report, gen: Math.round(performance.now() - t0) });
}
